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
  if (special) {
    const byName = categories
      .filter((c) => normTexto(c.name) === special)
      .sort((a, b) => distanceScore(b, distanceId) - distanceScore(a, distanceId));
    const cat = byName[0];
    if (cat) {
      return {
        categoryId: cat.id,
        categoryName: cat.name,
        mode: "especial",
        detalle: `Categoría especial del archivo: ${cat.name}`,
      };
    }
  }

  // 2. Por edad y género
  if (age === null) {
    return {
      categoryId: null,
      categoryName: args.specialText ?? "",
      mode: "",
      detalle: "Sin fecha de nacimiento válida: sin categoría automática",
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
      categoryName: args.specialText ?? "",
      mode: "",
      detalle: `Edad ${age} sin categoría por rango en el evento`,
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
    detalle: `Edad ${age} → ${mejor.name}${porGenero}`,
  };
}
