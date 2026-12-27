/**
 * Categorías deportivas VzlaBike and Run®
 *
 * Soporta dos intervalos de edad:
 *   - "10": cada 10 años (ej: 20-29, 30-39, 40-49)
 *   - "5":  cada 5 años (ej: 20-24, 25-29, 30-34, 35-39, 40-44)
 *
 * Todas las categorías incluyen campo `gender`:
 *   - "M": Categoría Masculina (Varones)
 *   - "F": Categoría Femenina (Damas)
 *   - undefined: Categoría Abierta (ambos géneros)
 */

export interface CategoryOption {
  value: string;
  label: string;
  minAge: number;
  maxAge: number;
  gender?: string; // "M", "F", o undefined (mixto/abierto)
  profile?: "competitivo" | "recreativo"; // for MTB category filtering
}

// ============================================================
// MTB Profile-based category options
// ============================================================

export interface MTBCategoryOptions {
  suggested: CategoryOption;        // The auto-assigned category (most specific by age)
  eligible: CategoryOption[];       // ALL categories the user can choose from
  message: string;                  // Human-readable explanation
}

/**
 * For MTB events: returns the suggested category + all eligible options.
 *
 * Rules:
 * 1. Auto-assign by age & gender (competitivo categories)
 * 2. Élite: masculino ≥ 19 (always available as option)
 * 3. 100 Kilos: masculino only (always available as option)
 * 4. Recreativo: masculino ≥ 25 only (Femenino does NOT see this)
 * 5. Dupla Familiar, Dupla Mixta, Seguridad: always available
 * 6. Femenino: NO Recreativo, NO 100 Kilos, NO E-bike
 *    (E-bike SOLO masculino — regla La Ruta de la Campaña Admirable)
 */
export function getMTBCategoryOptions(
  age: number,
  categories: CategoryOption[],
  gender?: string
): MTBCategoryOptions {
  const normalizedGender = normalizeGender(gender);
  const isMale = normalizedGender === "M";
  const isFemale = normalizedGender === "F";
  const eligible: CategoryOption[] = [];

  // 1. Find the competitivo category that matches age + gender (the "suggested")
  let suggested: CategoryOption | null = null;
  const competitivoByAge = categories.filter(
    (cat) => cat.profile === "competitivo" && age >= cat.minAge && age <= cat.maxAge &&
      (!cat.gender || cat.gender.toUpperCase() === normalizedGender)
  );
  competitivoByAge.sort((a, b) => (a.maxAge - a.minAge) - (b.maxAge - b.minAge));
  if (competitivoByAge.length > 0) {
    suggested = competitivoByAge[0];
    // Add the suggested (not Élite as suggested — only if it's an age-specific category)
    if (suggested.value !== "MTB-ELI-M") {
      eligible.push(suggested);
    }
  }

  // 2. Élite Masculino: available if male AND age ≥ 19 (manual override, not auto-suggested)
  if (isMale && age >= 19) {
    const elite = categories.find(c => c.value === "MTB-ELI-M");
    if (elite && !eligible.find(e => e.value === "MTB-ELI-M")) {
      eligible.push(elite);
    }
  }

  // 3. 100 Kilos Masculino: available only for males (any age, manual override)
  if (isMale) {
    const cien = categories.find(c => c.value === "MTB-100-M");
    if (cien) eligible.push(cien);
  }

  // 4. Recreativo Masculino: ONLY male AND age ≥ 25 (Femenino does NOT see this)
  if (isMale && age >= 25) {
    const rec = categories.find(c => c.value === "MTB-REC-M");
    if (rec) eligible.push(rec);
  }

  // 5. Special categories (always available for anyone regardless of gender)
  //    EXCEPTO E-bike: SOLO masculino (regla La Ruta de la Campaña Admirable —
  //    una dama jamás ve ni puede elegir E-bike).
  const specialCodes = ["MTB-DUP-FAM", "MTB-DUP-MIX", "MTB-SEG"];
  for (const code of specialCodes) {
    const special = categories.find(c => c.value === code);
    if (special) eligible.push(special);
  }
  if (isMale) {
    const ebike = categories.find(c => c.value === "MTB-EBK");
    if (ebike) eligible.push(ebike);
  }

  // Build message
  const suggestedLabel = suggested
    ? (suggested.value === "MTB-ELI-M" ? "Élite Masculino" : suggested.label)
    : "Sin categoría asignada";
  const hasOptions = eligible.length > 1;
  const message = hasOptions
    ? `Basado en tu edad, te corresponde ${suggestedLabel}, pero puedes cambiarla si participas en 100kg, Recreativo o categorías especiales.`
    : `Tu categoría asignada es ${suggestedLabel}.`;

  return {
    suggested: suggested || eligible[0] || categories[0],
    eligible,
    message,
  };
}

// ============================================================
// CATEGORÍAS ALTERNATIVAS — MTB/CICLISMO
// (La Ruta de la Campaña Admirable · vzlabikeandrun.com)
//
// El corredor SIEMPRE ve su categoría por edad (auto-asignada) y además el
// formulario le muestra «Otras categorías disponibles para ti»: filas
// ESPECIALES del evento que puede ELEGIR como alternativa sin tocar la
// categoría guardada en BD/Turso ni los reportes de cronometraje (la
// selección cae en el MISMO campo categoryId de la inscripción).
//
// Reglas oficiales:
//   MASCULINO (Caballeros) — base por edad + alternativas:
//     · Recreativo: desde los 25 años en adelante.
//     · 100 kg: criterio de peso AUTO-DECLARADO por el corredor (solo varones).
//     · E-bike: SOLO masculino — jamás se ofrece ni se acepta en femenino.
//     · Organismos de seguridad: personal de seguridad (auto-declarado).
//   FEMENINO (Damas) — base por edad: Sport 15-29 · Máster A 30-39 ·
//     Máster 40+ (filas del evento) + alternativa Organismos de seguridad
//     en cualquier rango. SIN E-bike, SIN Recreativo, SIN 100 kg.
// ============================================================

export type TipoCategoriaMTBEspecial =
  | "recreativo"
  | "cien_kg"
  | "ebike"
  | "seguridad";

/** Normaliza un nombre para detectar patrones: minúsculas y sin acentos. */
function normalizarNombreCategoria(name: string): string {
  return (name || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Detecta si el NOMBRE de una fila de categoría es una categoría especial
 * seleccionable como alternativa. Data-driven: funciona con las filas reales
 * del evento en BD/Turso sin importar cómo las nombró el organizador.
 * Orden de detección: seguridad → e-bike → 100 kg → recreativo.
 */
export function tipoCategoriaEspecialMTB(
  name: string
): TipoCategoriaMTBEspecial | null {
  const n = normalizarNombreCategoria(name);
  if (!n) return null;
  if (
    /(organismo|seguridad|policia|guardia nacional|fuerzas armadas|militar|bombero)/.test(
      n
    )
  ) {
    return "seguridad";
  }
  if (/(e-?\s?bike|ebike|bicicleta electrica|bici electrica)/.test(n)) {
    return "ebike";
  }
  if (/(100\s*-?\s*(kg|kilo)|cien\s*kilo)/.test(n)) {
    return "cien_kg";
  }
  if (/recreativ/.test(n)) {
    return "recreativo";
  }
  return null;
}

/**
 * EDAD EN TEXTO — singular correcto: «1 año», «N años». Compartida por el
 * wizard público y los endpoints de registro para que NINGÚN mensaje diga
 * «1 años» (carreras infantiles configuradas desde el panel empiezan en 1).
 */
export function edadTexto(n: number | null | undefined): string {
  if (n === null || n === undefined || n === "") return "—";
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  return v === 1 ? "1 año" : `${v} años`;
}

/**
 * Rango de edad DINÁMICO de un evento a partir de SUS categorías del panel
 * (fuente única de verdad). El organizador crea una carrera infantil (desde
 * 4 o 6 años) o solo para mayores de 15 y el formulario se adapta SOLO:
 * ningún valor quemado en el código. Filas con maxAge 0 o ≥100 cuentan como
 * abiertas (999). `hasCats=false` → el evento no configuró categorías: el
 * llamador decide el fallback (el servidor conserva su piso legado de 5).
 */
export interface RangoEdadEvento {
  /** Piso dinámico (menor minAge de las filas). 0 = sin piso configurado. */
  minAge: number;
  /** Techo dinámico (mayor maxAge efectivo). 999 = sin techo configurado. */
  maxAge: number;
  /** ¿Se pudo derivar de filas reales del evento? */
  hasCats: boolean;
}

export function rangoEdadDesdeCategorias(
  rows: Array<{ minAge: number; maxAge: number }>
): RangoEdadEvento {
  const validas = (rows || []).filter(
    (r) => Number.isFinite(r?.minAge) && Number.isFinite(r?.maxAge)
  );
  if (validas.length === 0) {
    return { minAge: 0, maxAge: 999, hasCats: false };
  }
  const minAge = Math.min(...validas.map((r) => Math.max(0, r.minAge)));
  const maxAge = Math.max(
    ...validas.map((r) => (r.maxAge === 0 || r.maxAge >= 100 ? 999 : r.maxAge))
  );
  return { minAge, maxAge, hasCats: true };
}

/**
 * Nota visible en el formulario para cada tipo de categoría alternativa.
 * GOBERNADA POR LA FILA del panel: si la fila trae rango/género explícitos
 * se muestran ellos; si no, el texto histórico del evento.
 */
export function notaAlternativaMTB(
  tipo: TipoCategoriaMTBEspecial,
  rowMinAge?: number,
  rowMaxAge?: number,
  rowGender?: string
): string {
  const rgRaw = (rowGender || "").toUpperCase();
  const genero =
    rgRaw === "M"
      ? "Varones"
      : rgRaw === "F"
        ? "Damas"
        : rowGender !== undefined
          ? "Mixto"
          : null;
  const rangoEdad =
    Number.isFinite(rowMinAge) && (rowMinAge as number) > 0
      ? `Desde ${edadTexto(rowMinAge)}`
      : null;
  switch (tipo) {
    case "recreativo":
      return [
        rangoEdad || "Desde 25 años",
        genero || "Varones",
      ].join(" · ");
    case "cien_kg":
      return rangoEdad
        ? `${rangoEdad} · ${genero || "Varones"} · peso auto-declarado`
        : "Ciclista de más de 100 kg (auto-declarado)";
    case "ebike":
      return rangoEdad
        ? `${rangoEdad} · ${genero || "solo masculino"}`
        : "Bicicleta eléctrica · solo masculino";
    case "seguridad":
      return rangoEdad
        ? `${rangoEdad} · ${genero || "Mixto"} · personal de seguridad (auto-declarado)`
        : "Personal de organismos de seguridad (auto-declarado)";
  }
}

/**
 * Regla de negocio de cada alternativa — la MISMA en cliente (qué se muestra)
 * y servidor (qué se acepta), para que la vista previa y el guardado jamás
 * diverjan.
 *
 * GOBERNADA POR LA CONFIGURACIÓN DEL PANEL (fuente única de verdad):
 *  - GÉNERO: si la fila trae M/F, la fila manda (el organizador puede crear
 *    «E-Bike Femenino» y sale para damas). Fila mixta/abierta → el fallback
 *    histórico del tipo (Recreativo/100 kg/E-bike solo masculino, Seguridad
 *    cualquier género).
 *  - EDAD: si la fila trae rango explícito (minAge > 0 / maxAge entre 1 y 99),
 *    la fila manda. Sin rango → fallback histórico (Recreativo ≥25, el resto
 *    sin regla de edad propia).
 *
 * @param tipo      tipo especial detectado por nombre
 * @param age       edad de competencia del corredor
 * @param gender    género del corredor (M/F/…)
 * @param rowGender género de la FILA del evento ("" = mixta/abierta)
 * @param rowMinAge edad mínima configurada de la fila (0 = sin rango)
 * @param rowMaxAge edad máxima configurada de la fila (0/≥100 = abierta)
 */
export function validarReglaAlternativaMTB(
  tipo: TipoCategoriaMTBEspecial,
  age: number,
  gender: string | undefined,
  rowGender?: string,
  rowMinAge?: number,
  rowMaxAge?: number
): { ok: boolean; error?: string } {
  const g = normalizeGender(gender);
  // Género de la FILA: solo M/F son restrictivos. «»/«MIXTO»/«MIX»/«ALL» =
  // fila ABIERTA del panel (cualquier género). `undefined` (fila no hallada —
  // llamadas legacy sin fila) conserva el fallback histórico del tipo.
  const rgRaw = normalizeGender(rowGender);
  const rg = rgRaw === "M" || rgRaw === "F" ? rgRaw : undefined;
  const filaAbierta = rowGender !== undefined && !rg;
  // ── GÉNERO: la fila manda cuando trae M/F; fallback histórico solo sin fila ──
  if (rg && g && rg !== g) {
    // La fila es de un género concreto y el corredor no es: el mensaje cita
    // el género de la fila («masculino»/«femenino») para que el motivo sea
    // claro aunque el organizador haya creado variantes nuevas.
    return {
      ok: false,
      error: `Esta categoría está disponible solo para ${
        rg === "M" ? "masculino" : "femenino"
      }.`,
    };
  }
  if (!rg && !filaAbierta) {
    if (tipo === "recreativo" && g !== "M") {
      return { ok: false, error: "Recreativo solo está disponible en masculino." };
    }
    if (tipo === "cien_kg" && g !== "M") {
      return { ok: false, error: "100 kg solo está disponible en masculino." };
    }
    if (tipo === "ebike" && g !== "M") {
      return { ok: false, error: "E-Bike solo está disponible en masculino." };
    }
    // «seguridad»: cualquier género (M o F), sin regla de género propia.
  }
  // ── EDAD: la fila manda cuando trae rango explícito; fallback histórico ──
  const minFila =
    Number.isFinite(rowMinAge) && (rowMinAge as number) > 0
      ? (rowMinAge as number)
      : tipo === "recreativo"
        ? 25
        : 0;
  const maxFila =
    Number.isFinite(rowMaxAge) &&
    (rowMaxAge as number) > 0 &&
    (rowMaxAge as number) < 100
      ? (rowMaxAge as number)
      : 999;
  if (age < minFila) {
    const nombreTipo =
      tipo === "recreativo"
        ? "Recreativo"
        : tipo === "cien_kg"
          ? "100 kg"
          : tipo === "ebike"
            ? "E-Bike"
            : "Organismos de Seguridad";
    return {
      ok: false,
      error: `${nombreTipo} está disponible desde ${edadTexto(minFila)} en adelante.`,
    };
  }
  if (maxFila < 999 && age > maxFila) {
    return {
      ok: false,
      error: `Esta categoría está disponible hasta ${edadTexto(maxFila)}.`,
    };
  }
  return { ok: true };
}

/** Forma mínima de fila de categoría para el filtro de alternativas. */
export interface FilaCategoriaBasica {
  id: string;
  name: string;
  gender: string;
  minAge: number;
  maxAge: number;
  isDiscapacidad?: boolean;
  modality?: string;
}

/**
 * Devuelve las filas del pool que el corredor puede elegir como ALTERNATIVA
 * a su categoría por edad. Excluye por diseño: Discapacidad (flujo aparte con
 * casilla), duplas (modalidad compartida con selector propio) y filas
 * sintéticas (nunca llevan nombre especial). Aplica la regla de género/edad
 * de cada tipo — instantáneo ante cualquier cambio de edad o sexo porque el
 * wizard lo recalcula en un useMemo.
 */
export function filtrarAlternativasMTB<T extends FilaCategoriaBasica>(
  pool: T[],
  age: number,
  genero: string
): T[] {
  const g = normalizeGender(genero);
  if (!g || !Number.isFinite(age)) return [];
  const out: T[] = [];
  for (const row of pool) {
    if (row.isDiscapacidad) continue;
    if ((row.modality || "").toUpperCase() === "DUPLA") continue;
    const tipo = tipoCategoriaEspecialMTB(row.name);
    if (!tipo) continue;
    // La FILA del panel manda: su género y su rango de edad cruzan con el
    // corredor (fallback histórico del tipo si la fila no trae rango).
    const regla = validarReglaAlternativaMTB(
      tipo,
      age,
      genero,
      row.gender,
      row.minAge,
      row.maxAge
    );
    if (!regla.ok) continue;
    out.push(row);
  }
  return out;
}

/**
 * Validación genérica (no MTB-preset): la categoría debe existir en la lista
 * servida al wizard (BD o estándar del deporte) y corresponder a edad y género.
 */
export function validateGenericCategory(
  categoryValue: string,
  age: number,
  categories: CategoryOption[],
  gender?: string
): { valid: boolean; error?: string } {
  const selectedCat = categories.find((c) => {
    const catCode = categoryValue.includes(" - ")
      ? categoryValue.split(" - ")[0].trim()
      : categoryValue.trim();
    return (
      c.value === catCode ||
      c.value === categoryValue ||
      c.label === categoryValue
    );
  });

  if (!selectedCat) {
    return { valid: false, error: "La categoría seleccionada no es válida para este evento." };
  }

  const ng = normalizeGender(gender);
  if (selectedCat.gender && ng && selectedCat.gender.toUpperCase() !== ng) {
    return { valid: false, error: "Esta categoría no corresponde a tu género." };
  }

  if (age < selectedCat.minAge || age > selectedCat.maxAge) {
    return { valid: false, error: "La categoría seleccionada no corresponde a tu edad." };
  }

  return { valid: true };
}

/**
 * Validates that a selected MTB category is in the eligible list.
 * Now validates against the full eligible list from getMTBCategoryOptions.
 */
export function validateMTBCategory(
  categoryValue: string,
  age: number,
  categories: CategoryOption[],
  gender?: string,
  profile?: string
): { valid: boolean; error?: string } {
  // Parse categoryValue: format is "MTB-ELI-M - Élite Masculino (Libre)"
  const catCode = categoryValue.includes(" - ") ? categoryValue.split(" - ")[0].trim() : categoryValue.trim();

  // Find the category in the list (por código, por valor o por nombre/etiqueta —
  // el wizard envía el nombre visible de la categoría)
  const selectedCat = categories.find((c) => {
    const fullValue = `${c.value} - ${c.label}`;
    return c.value === catCode || c.value === categoryValue || fullValue === categoryValue || c.label === categoryValue;
  });

  if (!selectedCat) {
    return { valid: false, error: "La categoría seleccionada no es válida para este evento." };
  }

  // Get eligible categories and check if selected is among them
  const mtbOpts = getMTBCategoryOptions(age, categories, gender);
  const isEligible = mtbOpts.eligible.find(c => c.value === selectedCat.value);
  if (!isEligible) {
    return { valid: false, error: "La categoría seleccionada no está disponible para tu edad y género." };
  }

  // Special categories: skip age check (E-bike, Duplas, Seguridad, Élite, 100kg)
  const skipAgeCheck = ["MTB-DUP-FAM", "MTB-DUP-MIX", "MTB-EBK", "MTB-SEG", "MTB-ELI-M", "MTB-100-M"];
  if (skipAgeCheck.includes(selectedCat.value)) {
    return { valid: true };
  }

  // For gender-specific categories, verify gender
  if (selectedCat.gender) {
    const ng = normalizeGender(gender);
    if (ng && selectedCat.gender.toUpperCase() !== ng) {
      return { valid: false, error: "Esta categoría no corresponde a tu género." };
    }
  }

  // Check age range for regular categories
  if (age < selectedCat.minAge || age > selectedCat.maxAge) {
    return { valid: false, error: "La categoría seleccionada no corresponde a tu edad." };
  }

  return { valid: true };
}

// ============================================================
// Helpers
// ============================================================

function makePair(
  prefix: string,
  name: string,
  minAge: number,
  maxAge: number,
  profile?: "competitivo" | "recreativo"
): CategoryOption[] {
  const range = minAge === 999 ? "70+" : `${minAge}-${maxAge}`;
  return [
    { value: `${prefix}-M`, label: `${name} Varones (${range})`, minAge, maxAge, gender: "M", profile },
    { value: `${prefix}-F`, label: `${name} Damas (${range})`, minAge, maxAge, gender: "F", profile },
  ];
}

function ageLabel(maxAge: number): string {
  return maxAge >= 999 ? "70+" : `${maxAge - 9}-${maxAge}`;
}

function ageLabel5(maxAge: number): string {
  return maxAge >= 999 ? "70+" : `${maxAge - 4}-${maxAge}`;
}

// ============================================================
// Generadores dinámicos por intervalo (5 o 10 años)
// ============================================================

/** Running / Carrera / Atletismo */
function generateRunning(interval: "5" | "10"): CategoryOption[] {
  const cats: CategoryOption[] = [];
  // Juvenil fijo 16-19
  cats.push(...makePair("RUN-JUV", "Juvenil", 16, 19));

  if (interval === "10") {
    cats.push(...makePair("RUN-LIB", "Libre", 20, 29));
    cats.push(...makePair("RUN-SMA", "Sub-Máster", 30, 39));
    cats.push(...makePair("RUN-MAA", "Máster A", 40, 49));
    cats.push(...makePair("RUN-MAB", "Máster B", 50, 59));
    cats.push(...makePair("RUN-MAC", "Máster C", 60, 69));
    cats.push(...makePair("RUN-PLU", "Plus", 70, 999));
  } else {
    // Cada 5 años: 20-24, 25-29, 30-34, ..., 65-69, 70+
    let start = 20;
    let idx = 0;
    const names5 = ["Libre A", "Libre B", "Sub-Máster A", "Sub-Máster B", "Máster A", "Máster B", "Máster C", "Máster D", "Máster E", "Máster F", "Plus"];
    while (start < 70) {
      const end = Math.min(start + (interval === "5" ? 4 : 9), start <= 60 ? start + (interval === "5" ? 4 : 9) : 999);
      const name = names5[idx] || `Grupo ${idx}`;
      cats.push(...makePair(`RUN-G${idx}`, name, start, end < 70 ? end : 999));
      start = end + 1;
      idx++;
    }
    cats.push(...makePair("RUN-PLU", "Plus", 70, 999));
  }

  return cats;
}

/** MTB / Ciclismo de Montaña — VzlaBike and Run® 16 categorías estándar */
function generateMTB(interval: "5" | "10"): CategoryOption[] {
  const cats: CategoryOption[] = [];

  if (interval === "10") {
    // === MASCULINO — competitivo ===
    cats.push({ value: "MTB-JUV-M", label: "Juvenil Masculino (15-18)", minAge: 15, maxAge: 18, gender: "M", profile: "competitivo" });
    cats.push({ value: "MTB-SEN-M", label: "Senior Masculino (19-29)", minAge: 19, maxAge: 29, gender: "M", profile: "competitivo" });
    cats.push({ value: "MTB-MAA-M", label: "Máster A Masculino (30-39)", minAge: 30, maxAge: 39, gender: "M", profile: "competitivo" });
    cats.push({ value: "MTB-MAB-M", label: "Máster B Masculino (40-49)", minAge: 40, maxAge: 49, gender: "M", profile: "competitivo" });
    cats.push({ value: "MTB-MAC-M", label: "Máster C Masculino (50-59)", minAge: 50, maxAge: 59, gender: "M", profile: "competitivo" });
    cats.push({ value: "MTB-MAD-M", label: "Máster D Masculino (60+)", minAge: 60, maxAge: 999, gender: "M", profile: "competitivo" });
    // Especiales Masculino — recreativo
    cats.push({ value: "MTB-ELI-M", label: "Élite Masculino (Libre)", minAge: 19, maxAge: 999, gender: "M", profile: "competitivo" });
    cats.push({ value: "MTB-100-M", label: "100 Kilos Masculino (Libre)", minAge: 15, maxAge: 999, gender: "M", profile: "recreativo" });
    cats.push({ value: "MTB-REC-M", label: "Recreativo Masculino (25+)", minAge: 25, maxAge: 999, gender: "M", profile: "recreativo" });
    // === FEMENINO — competitivo ===
    cats.push({ value: "MTB-SPO-F", label: "Femenino Sport (15-29)", minAge: 15, maxAge: 29, gender: "F", profile: "competitivo" });
    cats.push({ value: "MTB-MAA-F", label: "Máster A Femenino (30-39)", minAge: 30, maxAge: 39, gender: "F", profile: "competitivo" });
    cats.push({ value: "MTB-MAB-F", label: "Máster B Femenino (40+)", minAge: 40, maxAge: 999, gender: "F", profile: "competitivo" });
    // === ESPECIALES (abierto) ===
    cats.push({ value: "MTB-DUP-FAM", label: "Dupla Familiar (Libre)", minAge: 15, maxAge: 999, profile: "recreativo" });
    cats.push({ value: "MTB-DUP-MIX", label: "Dupla Mixta (Libre)", minAge: 15, maxAge: 999, profile: "recreativo" });
    cats.push({ value: "MTB-EBK", label: "E-Bike (Libre)", minAge: 15, maxAge: 999, profile: "recreativo" });
    cats.push({ value: "MTB-SEG", label: "Organismos de Seguridad del Estado (Libre)", minAge: 18, maxAge: 999, profile: "recreativo" });
  } else {
    // Cada 5 años
    // VARONES - competitivo
    cats.push({ value: "MTB-JUV-M", label: "Juvenil Varones (15-18)", minAge: 15, maxAge: 18, gender: "M", profile: "competitivo" });
    cats.push({ value: "MTB-ELI-M", label: "Élite Varones (19-24)", minAge: 19, maxAge: 24, gender: "M", profile: "competitivo" });
    cats.push({ value: "MTB-SMA-M", label: "Sub-Élite Varones (25-29)", minAge: 25, maxAge: 29, gender: "M", profile: "competitivo" });
    let start = 30;
    let idx = 1;
    while (start < 70) {
      const end = Math.min(start + 4, 69);
      cats.push({ value: `MTB-MA${idx}-M`, label: `Máster ${idx} Varones (${start}-${end})`, minAge: start, maxAge: end, gender: "M", profile: "competitivo" });
      start = end + 1;
      idx++;
    }
    // Recreativo
    cats.push({ value: "MTB-REC-M", label: "Recreativo Varones (25+)", minAge: 25, maxAge: 999, gender: "M", profile: "recreativo" });
    // DAMAS - competitivo
    cats.push({ value: "MTB-SPO-F", label: "Sport Femenino (15-24)", minAge: 15, maxAge: 24, gender: "F", profile: "competitivo" });
    cats.push({ value: "MTB-SMA-F", label: "Sub-Sport Femenino (25-29)", minAge: 25, maxAge: 29, gender: "F", profile: "competitivo" });
    start = 30; idx = 1;
    while (start < 70) {
      const end = Math.min(start + 4, 69);
      cats.push({ value: `MTB-MA${idx}-F`, label: `Máster ${idx} Damas (${start}-${end})`, minAge: start, maxAge: end, gender: "F", profile: "competitivo" });
      start = end + 1;
      idx++;
    }
  }

  return cats;
}

/** Trekking / Trail Running */
function generateTrekking(interval: "5" | "10"): CategoryOption[] {
  const cats: CategoryOption[] = [];
  cats.push(...makePair("TRK-JUV", "Juvenil", 16, 19));

  if (interval === "10") {
    cats.push(...makePair("TRK-LIB", "Libre", 20, 29));
    cats.push(...makePair("TRK-M1", "Máster 1", 30, 39));
    cats.push(...makePair("TRK-M2", "Máster 2", 40, 49));
    cats.push(...makePair("TRK-M3", "Máster 3", 50, 59));
    cats.push(...makePair("TRK-LEY", "Leyendas", 60, 999));
  } else {
    let start = 20; let idx = 0;
    while (start < 70) {
      const end = Math.min(start + 4, 999);
      cats.push(...makePair(`TRK-G${idx}`, `Grupo ${idx}`, start, end));
      start = end + 1;
      idx++;
    }
    cats.push(...makePair("TRK-LEY", "Leyendas", 70, 999));
  }

  return cats;
}

/** Triatlón / Duatlón / Acuatlón (misma estructura) */
function generateMultiSport(prefix: string, interval: "5" | "10"): CategoryOption[] {
  const cats: CategoryOption[] = [];
  cats.push(...makePair(`${prefix}-JUN`, "Junior", 16, 19));

  if (interval === "10") {
    cats.push(...makePair(`${prefix}-A`, "Grupo A", 20, 29));
    cats.push(...makePair(`${prefix}-B`, "Grupo B", 30, 39));
    cats.push(...makePair(`${prefix}-C`, "Grupo C", 40, 49));
    cats.push(...makePair(`${prefix}-D`, "Grupo D", 50, 59));
    cats.push(...makePair(`${prefix}-E`, "Grupo E", 60, 999));
  } else {
    let start = 20; let idx = 0;
    const letters = "ABCDEFGHIJKLMNOPQRSTUVW";
    while (start < 70) {
      const end = Math.min(start + 4, 999);
      const letter = letters[idx] || `${idx}`;
      cats.push(...makePair(`${prefix}-${letter}`, `Grupo ${letter}`, start, end));
      start = end + 1;
      idx++;
    }
  }

  return cats;
}

/** Virtual */
function generateVirtual(interval: "5" | "10"): CategoryOption[] {
  // Usa la misma lógica que Running
  return generateRunning(interval).map((c) => ({
    ...c,
    value: c.value.replace("RUN-", "VIR-"),
    label: c.label,
  }));
}

/** Recreativo (siempre igual) */
function generateRecreativo(): CategoryOption[] {
  return makePair("REC-LIB", "Libre", 25, 999);
}

/** Seguridad (siempre igual) */
function generateSeguridad(): CategoryOption[] {
  return [
    { value: "SEG-V1", label: "Varones 15-29 años", minAge: 15, maxAge: 29, gender: "M" },
    { value: "SEG-V2", label: "Varones 30-39 años", minAge: 30, maxAge: 39, gender: "M" },
    { value: "SEG-V3", label: "Varones 40+ años", minAge: 40, maxAge: 999, gender: "M" },
    { value: "SEG-D1", label: "Damas 15-29 años", minAge: 15, maxAge: 29, gender: "F" },
    { value: "SEG-D2", label: "Damas 30-39 años", minAge: 30, maxAge: 39, gender: "F" },
    { value: "SEG-D3", label: "Damas 40+ años", minAge: 40, maxAge: 999, gender: "F" },
  ];
}

// ============================================================
// Función principal: obtiene categorías por deporte e intervalo
// ============================================================

/**
 * Obtiene categorías para un deporte e intervalo de edad.
 * @param sportType - running, mtb, trekking, triathlon, duathlon, aquathlon, virtual, recreativo, seguridad, trail
 * @param interval  - "10" (cada 10 años) o "5" (cada 5 años). Default: "10"
 */
export function getCategoriesForSport(
  sportType: string,
  interval: "5" | "10" = "10"
): CategoryOption[] {
  switch (sportType) {
    case "running":    return generateRunning(interval);
    case "mtb":        return generateMTB(interval);
    case "mtb-ruta":   return [];  // Categorías en blanco — el administrador las crea manualmente
    case "trekking":   return generateTrekking(interval);
    case "trail":      return generateTrekking(interval);
    case "triathlon":  return generateMultiSport("TRI", interval);
    case "duathlon":   return generateMultiSport("DUA", interval);
    case "aquathlon":  return generateMultiSport("AQU", interval);
    case "virtual":    return generateVirtual(interval);
    case "recreativo": return generateRecreativo();
    case "seguridad":  return generateSeguridad();
    default:           return generateRunning(interval);
  }
}

// ============================================================
// PRESETS de categorías por tipo de deporte
// Cada preset tiene nombre, descripción y categorías predefinidas
// ============================================================

export interface CategoryPreset {
  id: string;            // identificador único (ej: "mtb-culata")
  label: string;         // nombre visible (ej: "MTB - Desafío a La Culata")
  description: string;   // descripción corta
  sportType: string;     // tipo de deporte principal
  categories: CategoryOption[];
}

/** Presets disponibles por tipo de deporte */
const CATEGORY_PRESETS: CategoryPreset[] = [
  {
    id: "mtb-culata",
    label: "MTB - Desafío a La Culata",
    description: "16 categorías estándar MTB (7M + 3EspecialesM + 3F + 4Especiales)",
    sportType: "mtb",
    categories: generateMTB("10"),
  },
  {
    id: "running-campana",
    label: "Ruta - Campaña Admirable",
    description: "Categorías de ruta/carrera para la Campaña Admirable",
    sportType: "running",
    categories: generateRunning("10"),
  },
  {
    id: "running-cumbre",
    label: "Ruta - Reto a la Cumbre",
    description: "Categorías de ruta para el Reto a la Cumbre",
    sportType: "running",
    categories: generateRunning("10"),
  },
  {
    id: "mtb-general",
    label: "MTB - General (10 años)",
    description: "Categorías MTB genéricas cada 10 años",
    sportType: "mtb",
    categories: generateMTB("10"),
  },
  {
    id: "mtb-ruta-blank",
    label: "MTB + Ruta - Categorías en Blanco (crear manualmente)",
    description: "Sin categorías predefinidas — crea las tuyas con el formulario personalizado",
    sportType: "mtb-ruta",
    categories: [],
  },
  {
    id: "mtb-5yr",
    label: "MTB - General (5 años)",
    description: "Categorías MTB genéricas cada 5 años",
    sportType: "mtb",
    categories: generateMTB("5"),
  },
  {
    id: "running-general",
    label: "Running - General (10 años)",
    description: "Categorías de carrera genéricas cada 10 años",
    sportType: "running",
    categories: generateRunning("10"),
  },
  {
    id: "running-5yr",
    label: "Running - General (5 años)",
    description: "Categorías de carrera genéricas cada 5 años",
    sportType: "running",
    categories: generateRunning("5"),
  },
  {
    id: "trail-general",
    label: "Trail / Trekking",
    description: "Categorías Trail Running / Trekking",
    sportType: "trail",
    categories: generateTrekking("10"),
  },
  {
    id: "triathlon-general",
    label: "Triatlón",
    description: "Categorías de Triatlón / Duatlón / Acuatlón",
    sportType: "triathlon",
    categories: generateMultiSport("TRI", "10"),
  },
  {
    id: "virtual-general",
    label: "Virtual",
    description: "Categorías de evento virtual",
    sportType: "virtual",
    categories: generateVirtual("10"),
  },
];

/**
 * Obtiene todos los presets disponibles para un tipo de deporte dado.
 * Si sportType está vacío, devuelve todos.
 */
export function getCategoryPresets(sportType?: string): CategoryPreset[] {
  if (!sportType) return CATEGORY_PRESETS;
  return CATEGORY_PRESETS.filter(p => p.sportType === sportType);
}

/**
 * Obtiene un preset específico por ID.
 */
export function getCategoryPresetById(presetId: string): CategoryPreset | undefined {
  return CATEGORY_PRESETS.find(p => p.id === presetId);
}

/**
 * Obtiene el primer preset (por defecto) para un tipo de deporte.
 */
export function getDefaultPreset(sportType: string): CategoryPreset | undefined {
  return CATEGORY_PRESETS.find(p => p.sportType === sportType);
}

/**
 * Obtiene categorías por deporte (compatibilidad con versiones anteriores)
 */
export function getCategoriesByGender(sportType: string): {
  male: CategoryOption[];
  female: CategoryOption[];
  open: CategoryOption[];
} {
  const cats = getCategoriesForSport(sportType, "10");
  return {
    male: cats.filter((c) => c.gender === "M"),
    female: cats.filter((c) => c.gender === "F"),
    open: cats.filter((c) => !c.gender),
  };
}

export function getAllCategories(): CategoryOption[] {
  const all: CategoryOption[] = [];
  const seen = new Set<string>();
  for (const sport of ["running", "mtb", "trekking", "triathlon", "duathlon", "aquathlon", "virtual", "recreativo", "seguridad"]) {
    for (const cat of getCategoriesForSport(sport, "10")) {
      if (!seen.has(cat.value)) {
        seen.add(cat.value);
        all.push(cat);
      }
    }
  }
  return all;
}

// ============================================================
// Cálculo de edad
// ============================================================

export function calculateAge(
  dateOfBirth: string,
  eventDate: string | Date,
  mode: string = "calendar_year"
): number {
  let birthDay: number, birthMonth: number, birthYear: number;

  if (dateOfBirth.includes("/")) {
    const parts = dateOfBirth.split("/");
    if (parts.length !== 3) return 0;
    birthDay = parseInt(parts[0], 10);
    birthMonth = parseInt(parts[1], 10);
    birthYear = parseInt(parts[2], 10);
  } else if (dateOfBirth.includes("-")) {
    const parts = dateOfBirth.split("-");
    if (parts.length !== 3) return 0;
    birthYear = parseInt(parts[0], 10);
    birthMonth = parseInt(parts[1], 10);
    birthDay = parseInt(parts[2], 10);
  } else {
    return 0;
  }

  if (isNaN(birthDay) || isNaN(birthMonth) || isNaN(birthYear)) return 0;

  const evtDate = typeof eventDate === "string" ? new Date(eventDate) : eventDate;

  if (mode === "calendar_year") {
    return evtDate.getFullYear() - birthYear;
  }

  let age = evtDate.getFullYear() - birthYear;
  const monthDiff = evtDate.getMonth() - (birthMonth - 1);
  if (monthDiff < 0 || (monthDiff === 0 && evtDate.getDate() < birthDay)) {
    age--;
  }
  return age;
}

// ============================================================
// Género
// ============================================================

export function normalizeGender(gender?: string): string | undefined {
  if (!gender) return undefined;
  const g = gender.toUpperCase();
  if (g === "M" || g === "MALE" || g === "MASCULINO") return "M";
  if (g === "F" || g === "FEMALE" || g === "FEMENINO") return "F";
  return g;
}

// ============================================================
// Asignación de categoría (la más específica)
// ============================================================

export function assignCategory(
  age: number,
  sportType: string = "running",
  gender?: string
): CategoryOption | null {
  const categories = getCategoriesForSport(sportType, "10");
  return assignCategoryFromList(age, categories, gender);
}

export function assignCategoryFromList(
  age: number,
  categories: CategoryOption[],
  gender?: string
): CategoryOption | null {
  if (!categories || categories.length === 0) return null;
  const normalizedGender = normalizeGender(gender);

  let genderFiltered: CategoryOption[];
  if (normalizedGender) {
    genderFiltered = categories.filter(
      (cat) => !cat.gender || cat.gender.toUpperCase() === normalizedGender
    );
  } else {
    genderFiltered = categories;
  }

  const sorted = [...genderFiltered].sort(
    (a, b) => (a.maxAge - a.minAge) - (b.maxAge - b.minAge)
  );

  for (const cat of sorted) {
    if (age >= cat.minAge && age <= cat.maxAge) {
      return cat;
    }
  }

  return sorted[0] || null;
}

// ============================================================
// NOVEDAD: Obtener TODAS las categorías elegibles
// Devuelve la más específica como "sugerida" y las demás como "opcionales"
// ============================================================

export interface CategorySuggestion {
  suggested: CategoryOption | null;      // La más específica (auto-asignada)
  eligible: CategoryOption[];            // Todas las categorías donde el participante califica
}

/**
 * Retorna TODAS las categorías en las que un participante es elegible.
 * La primera es la "sugerida" (más específica), las demás son opcionales.
 *
 * Ejemplo: un hombre de 28 años en MTB podría calificar para:
 *   - Sugerida: Élite Varones (19-29)  → la más específica
 *   - Opcionales: Recreativo Varones (25+), E-Bike (Abierta), 100 kg+ (Abierta)
 */
export function getEligibleCategories(
  age: number,
  categories: CategoryOption[],
  gender?: string
): CategorySuggestion {
  const normalizedGender = normalizeGender(gender);

  // Filtrar por género
  let genderFiltered: CategoryOption[];
  if (normalizedGender) {
    genderFiltered = categories.filter(
      (cat) => !cat.gender || cat.gender.toUpperCase() === normalizedGender
    );
  } else {
    genderFiltered = [...categories];
  }

  // Encontrar todas las categorías donde la edad está dentro del rango
  const eligible = genderFiltered.filter(
    (cat) => age >= cat.minAge && age <= cat.maxAge
  );

  // Ordenar por especificidad (rango más pequeño primero)
  eligible.sort((a, b) => (a.maxAge - a.minAge) - (b.maxAge - b.minAge));

  // La primera es la sugerida
  const suggested = eligible.length > 0 ? eligible[0] : null;

  return { suggested, eligible };
}

// ============================================================
// Utilidades
// ============================================================

export function filterCategoriesByGender(
  categories: CategoryOption[],
  gender?: string
): CategoryOption[] {
  const normalizedGender = normalizeGender(gender);
  if (!normalizedGender) return categories;
  return categories.filter(
    (cat) => !cat.gender || cat.gender.toUpperCase() === normalizedGender
  );
}

export function parseEventCategories(
  categoriesStr: string | null | undefined,
  sportType: string = "running"
): CategoryOption[] {
  // If no categories string, return empty array — no auto-fallback
  if (!categoriesStr || !categoriesStr.trim()) {
    return [];
  }

  try {
    const parsed = JSON.parse(categoriesStr);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((c) => ({
        value: c.value || "",
        label: c.label || "",
        minAge: Number(c.minAge) || 0,
        maxAge: Number(c.maxAge) || 999,
        gender: c.gender || undefined,
        profile: c.profile || undefined,
      }));
    }
  } catch {
    // No es JSON
  }

  const values = categoriesStr.split(",").map((s) => s.trim()).filter(Boolean);
  if (values.length === 0) {
    return [];
  }

  const allPresets = getAllCategories();
  const matched: CategoryOption[] = [];
  for (const val of values) {
    const found = allPresets.find((c) => c.value === val);
    if (found) matched.push(found);
  }

  // If CSV values didn't match any preset, return empty (not a fallback)
  return matched.length > 0 ? matched : [];
}

export function serializeEventCategories(categories: CategoryOption[]): string {
  return JSON.stringify(
    categories.map((c) => ({
      value: c.value,
      label: c.label,
      minAge: c.minAge,
      maxAge: c.maxAge,
      gender: c.gender || undefined,
      profile: c.profile || undefined,
    }))
  );
}

export function parseDateDDMMYYYY(dateStr: string): Date | null {
  const parts = dateStr.split("/");
  if (parts.length !== 3) return null;
  const day = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const year = parseInt(parts[2], 10);
  if (isNaN(day) || isNaN(month) || isNaN(year)) return null;
  return new Date(year, month - 1, day);
}
