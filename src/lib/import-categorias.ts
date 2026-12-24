/**
 * Categorización automática por fecha de nacimiento para la importación
 * masiva de inscritos (Excel/CSV) — Media Maratón Internacional de San
 * Sebastián y cualquier evento del panel.
 *
 * El texto de categoría que traiga el archivo (export de WordPress u otro
 * sistema) se IGNORA para el cálculo por edad: la edad del atleta se calcula
 * con su fecha de nacimiento y se ubica en la categoría por rango de edad
 * YA CREADA en el panel (15–18, 30–34, etc.), respetando el género y la
 * pestaña de distancia cuando la categoría pertenece a una.
 *
 * Excepciones que NO dependen de la edad (Élite, Silla de Ruedas, Caminata…):
 * si el archivo trae una columna de categoría especial cuyo texto coincide
 * con una categoría real del evento, esa categoría manda sobre el cálculo
 * por edad. También puede ajustarse a mano después desde el panel.
 */

import { isDiscapacidadCategory } from "@/lib/discapacidad";

// ── Normalización de texto (sin acentos, minúsculas) ─────────────────────────

export function normTexto(s: string): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\s._\-]+/g, " ")
    .replace(/[^a-z0-9 ]/g, "")
    .trim();
}

// ── Edad según la fecha de nacimiento y el modo del evento ──────────────────

export interface AgeCalcContext {
  /** Fecha del evento (DateTime de BD o ISO) */
  eventDate: Date | string;
  /** 'calendar_year' (default del evento) | 'event_date' (edad al día del evento) */
  ageCalcMode?: string | null;
}

/**
 * Edad del atleta en el evento:
 *  - calendar_year (modo clásico de la app): año del evento − año de nacimiento.
 *  - event_date: edad cumplida al día del evento (World Athletics).
 * Fecha de nacimiento en formato 'YYYY-MM-DD' (la que produce import-parse).
 */
export function calcularEdad(
  dateOfBirth: string,
  ctx: AgeCalcContext
): number | null {
  const bd = String(dateOfBirth ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bd);
  if (!m) return null;
  const birth = new Date(`${bd}T12:00:00Z`);
  if (Number.isNaN(birth.getTime())) return null;

  const event =
    typeof ctx.eventDate === "string"
      ? new Date(ctx.eventDate)
      : ctx.eventDate;
  const ref = Number.isNaN(event.getTime()) ? new Date() : event;

  const yearDiff = ref.getUTCFullYear() - birth.getUTCFullYear();
  if (ctx.ageCalcMode === "event_date") {
    // ¿Ya cumplió antes del día del evento?
    const beforeBirthday =
      ref.getUTCMonth() < birth.getUTCMonth() ||
      (ref.getUTCMonth() === birth.getUTCMonth() &&
        ref.getUTCDate() < birth.getUTCDate());
    return Math.max(0, yearDiff - (beforeBirthday ? 1 : 0));
  }
  // calendar_year (default): la edad que el atleta tendrá EN EL AÑO del evento
  return Math.max(0, yearDiff);
}

// ── Resolución de categoría ──────────────────────────────────────────────────

export interface CategoryLite {
  id: string;
  name: string;
  minAge: number;
  maxAge: number;
  gender: string; // 'M' | 'F' | 'MIXTO' (texto libre en el panel)
  distanceId: string | null;
  isDiscapacidad?: boolean;
}

export interface CategoriaResuelta {
  categoryId: string | null;
  categoryName: string; // texto para Registration.category (snapshot)
  /** 'especial' (texto del archivo casó con una categoría real) | 'edad' | '' */
  mode: "especial" | "edad" | "";
  /** Explicación breve para la vista previa del panel */
  detalle: string;
  /** Motivo cuando el texto de Categoría del archivo CASÓ con una categoría
   *  real pero fue DESCARTADA por género/edad incompatible con la fila real
   *  (null = no hubo descarte). El snapshot de la inscripción NO debe
   *  guardar ese texto cruzado — la categoría por edad y género manda. */
  specialRechazadaMotivo?: string | null;
}

interface ResolveArgs {
  categories: CategoryLite[];
  age: number | null;
  gender: string; // 'M' | 'F' | ''
  distanceId: string | null;
  /** Texto de la columna Categoría del archivo (opcional; Élite, Silla… ) */
  specialText?: string;
}

/** Género de la categoría compatible con el atleta. */
function genderMatch(catGender: string, athleteGender: string): boolean {
  const cg = String(catGender ?? "").trim().toUpperCase();
  const ag = String(athleteGender ?? "").trim().toUpperCase();
  if (!cg || cg === "MIXTO" || cg === "X") return true;
  if (!ag) return true; // atleta sin género → no bloquear por género
  return cg === ag;
}

/**
 * ¿La categoría es una BANDA DE EDAD REAL (ej. «JUVENIL (15-18)», «LIBRE
 * (19-29)», «MÁSTER 40-49»)? Las filas especiales de las pestañas («ÉLITE»,
 * «15 - 99 SILLA», «15 - 99 CAMINATA») se configuran con rangos AMPLIOS
 * (0-99 / 12-99 / 15-99) que no definen edad: esas quedan exentas del
 * control de edad del texto del archivo. Umbral: ancho ≤ 60 años y tope
 * razonable (< 999).
 */
function esBandaEdadReal(cat: CategoryLite): boolean {
  const min = Number.isFinite(cat.minAge) ? cat.minAge : 0;
  const max =
    cat.maxAge == null || cat.maxAge >= 999 ? 999 : cat.maxAge;
  if (max >= 999) return false;
  return max - min <= 60;
}

/** Empareja la pestaña: categorías de SU distancia primero, luego generales. */
function distanceScore(cat: CategoryLite, distanceId: string | null): number {
  if (cat.distanceId && distanceId && cat.distanceId === distanceId) return 2;
  if (!cat.distanceId) return 1; // categoría general del evento
  return 0; // pertenece a OTRA pestaña
}

/**
 * Resuelve la categoría del atleta:
 * 1. Si specialText coincide (nombre normalizado) con una categoría real → esa.
 * 2. Si no, edad + género dentro del rango de una categoría (minAge ≤ edad ≤
 *    maxAge), priorizando las de SU pestaña de distancia y el rango más ajustado.
 */
export function resolverCategoria(args: ResolveArgs): CategoriaResuelta {
  const { categories, age, gender, distanceId } = args;
  const special = normTexto(args.specialText ?? "");

  // 1. Categoría especial del archivo (Élite, Silla de Ruedas, Caminata…)
  //    GÉNERO Y EDAD REALES MANDAN SIEMPRE: el texto de la columna Categoría
  //    JAMÁS cruza al atleta con una categoría del género contrario ni de un
  //    rango de edad incompatible con su fecha de nacimiento (caso real San
  //    Sebastián: «JUVENIL (15-18) F» del archivo para un Masculino de 13
  //    años → se guardó JUVENIL F y tomó dorsal del lote de 10K). Si el texto
  //    casó con una categoría real pero es INCOMPATIBLE, se DESCARTA y manda
  //    el cálculo por edad y género — el motivo queda escrito en el detalle
  //    para la vista previa/auditoría.
  let rechazoEspecial: string | null = null;
  if (special) {
    const byName = categories
      .filter((c) => normTexto(c.name) === special)
      .sort((a, b) => distanceScore(b, distanceId) - distanceScore(a, distanceId));
    const cat = byName[0];
    if (cat) {
      const cg = String(cat.gender ?? "").trim().toUpperCase();
      const ag = String(gender ?? "").trim().toUpperCase();
      const generoIncompatible =
        !!cg && cg !== "MIXTO" && cg !== "X" && !!ag && cg !== ag;
      // Control de edad SOLO contra bandas de edad reales («JUVENIL (15-18)»,
      // «LIBRE (19-29)»): las filas especiales de pestaña («ÉLITE», «15 - 99
      // SILLA», «15 - 99 CAMINATA») tienen rangos amplios que NO definen edad
      // y quedan exentas — el importador de Silla/Caminata sigue igual.
      const edadIncompatible =
        esBandaEdadReal(cat) &&
        age !== null &&
        (age < cat.minAge || age > cat.maxAge);
      if (!generoIncompatible && !edadIncompatible) {
        return {
          categoryId: cat.id,
          categoryName: cat.name,
          mode: "especial",
          detalle: `Categoría especial del archivo: ${cat.name}`,
        };
      }
      rechazoEspecial = generoIncompatible
        ? `La categoría del archivo "${cat.name}" (género ${cat.gender || "s/g"}) no corresponde al género real de la fila (${ag || "sin género"})`
        : `La categoría del archivo "${cat.name}" (${cat.minAge}–${cat.maxAge}) no corresponde a la edad real de la fila (${age} años)`;
    }
  }

  // 2. Por edad y género
  if (age === null) {
    return {
      categoryId: null,
      categoryName: rechazoEspecial ? "" : args.specialText ?? "",
      mode: "",
      specialRechazadaMotivo: rechazoEspecial,
      detalle: rechazoEspecial
        ? `${rechazoEspecial} — sin fecha de nacimiento válida: sin categoría automática`
        : "Sin fecha de nacimiento válida: sin categoría automática",
    };
  }

  // Pool NORMAL: sin las filas Discapacidad (marcadas O por nombre
  // «SILLA» legacy — misma regla que wizard y register). Si el evento SOLO
  // tiene filas Discapacidad, esas son los candidatos.
  const normales = categories.filter((c) => !isDiscapacidadCategory(c));
  const poolEdad = normales.length > 0 ? normales : categories;
  const candidatos = poolEdad.filter(
    (c) => age >= c.minAge && age <= c.maxAge && genderMatch(c.gender, gender)
  );
  if (candidatos.length === 0) {
    return {
      categoryId: null,
      categoryName: rechazoEspecial ? "" : args.specialText ?? "",
      mode: "",
      specialRechazadaMotivo: rechazoEspecial,
      detalle: rechazoEspecial
        ? `${rechazoEspecial} · Edad ${age} sin categoría por rango en el evento`
        : `Edad ${age} sin categoría por rango en el evento`,
    };
  }
  // Pestaña propia primero; a igualdad, el rango de edad MÁS AJUSTADO
  // (evita que un rango amplio 0–99 tape al específico 30–34).
  const mejor = candidatos.sort((a, b) => {
    const d = distanceScore(b, distanceId) - distanceScore(a, distanceId);
    if (d !== 0) return d;
    const wa = a.maxAge - a.minAge;
    const wb = b.maxAge - b.minAge;
    if (wa !== wb) return wa - wb;
    return a.minAge - b.minAge;
  })[0];

  const porGenero =
    mejor.gender && mejor.gender.toUpperCase() !== "MIXTO"
      ? ` · género ${mejor.gender.toUpperCase()}`
      : "";
  return {
    categoryId: mejor.id,
    categoryName: mejor.name,
    mode: "edad",
    specialRechazadaMotivo: rechazoEspecial,
    detalle: rechazoEspecial
      ? `${rechazoEspecial} · por edad y género: Edad ${age} → ${mejor.name}${porGenero}`
      : `Edad ${age} → ${mejor.name}${porGenero}`,
  };
}

// ── AUDITORÍA PREVIA — ¿el dorsal previsto cae en el TRAMO de su categoría? ──

export interface RangoVerdict {
  /** true = dentro del tramo · false = fuera · null = sin veredicto
   *  (sin categoría, sin dorsal previsto o categoría sin tramo Desde–Hasta) */
  match: boolean | null;
  /** Motivo legible cuando match === false (mostrar en la vista previa) */
  nota: string | null;
}

/**
 * Verificación por fila de la AUDITORÍA PREVIA A CARGA REAL: el dorsal
 * previsto (columna Dorsal del archivo o correlativo del lote inicial) debe
 * caer dentro del tramo Desde–Hasta de la categoría asignada — igual que el
 * motor del panel lo respetaría al aprobar. Solo hay veredicto cuando la
 * categoría tiene tramo propio configurado (bibStart/bibEnd) y la fila tiene
 * dorsal previsto: sin tramo no hay regla que violar (lote correlativo
 * deliberado) y sin dorsal no hay nada que verificar.
 */
export function verificarRangoDorsal(
  cat: { bibStart?: number | null; bibEnd?: number | null } | null,
  dorsal: number | null
): RangoVerdict {
  if (!cat || dorsal == null) return { match: null, nota: null };
  const start = cat.bibStart;
  const end = cat.bibEnd;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    (start as number) < 1 ||
    (end as number) < (start as number)
  ) {
    return { match: null, nota: null }; // sin tramo propio → sin veredicto
  }
  if (dorsal >= (start as number) && dorsal <= (end as number)) {
    return { match: true, nota: null };
  }
  return {
    match: false,
    nota: `El dorsal #${dorsal} queda FUERA del tramo de la categoría asignada (${start}–${end})`,
  };
}
