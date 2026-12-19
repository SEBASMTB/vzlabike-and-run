/**
 * Módulo Discapacidad — categoría para personas con discapacidad por distancia
 *
 * Reglas (Task B, sobre las reglas de aislamiento por pestaña de Task A):
 *  - El organizador ACTIVA la categoría Discapacidad de forma independiente en
 *    cada pestaña de distancia (EventDistance.discapacidadEnabled).
 *  - Al activarla, el formulario del evento garantiza UNA categoría marcada
 *    `isDiscapacidad` en esa pestaña (nombre "Discapacidad", género MIXTO,
 *    rango 0–99, precio de la pestaña, sin lote de dorsales). El organizador
 *    puede editarla, clonarla para hacer variantes M/F o cambiar su precio.
 *  - El wizard público SOLO ofrece la casilla "Persona con discapacidad" cuando
 *    la distancia elegida la tiene habilitada. Sin marcarla, las categorías
 *    Discapacidad NUNCA entran en el pool normal (nadie cae en ellas por error).
 *  - La fecha de nacimiento y la edad REALES se conservan intactas: la categoría
 *    tiene rango 0–99 precisamente para no tener que ajustar edades.
 *  - Registration.discapacidad es el marcador explícito (independiente del
 *    nombre de la categoría): identifica a la persona aunque el organizador
 *    renombre o elimine la categoría después.
 *
 * Helpers PUROS (sin BD): compartidos por el wizard, los endpoints de registro,
 * el panel admin y los tests.
 */

export const DISCAPACIDAD_CATEGORY_NAME = "Discapacidad";

/** Texto público de la casilla (una sola fuente para wizard, correos y admin) */
export const DISCAPACIDAD_LABEL = "Persona con discapacidad";

export interface DiscapacidadCategoryLike {
  id?: string;
  name: string;
  gender?: string | null;
  minAge?: number | null;
  maxAge?: number | null;
  price?: number | null;
  isDiscapacidad?: boolean | null;
  distanceId?: string | null;
}

/**
 * ¿El NOMBRE de la fila corresponde a Discapacidad / Silla de ruedas?
 *
 * Tolerancia con filas históricas o creadas a mano que llegaron SIN el
 * marcador isDiscapacidad (caso real: «15 - 99 SILLA» M/F de Divina Pastora
 * frente a «SILLA DE RUEDAS M/F» de San Sebastián que sí lo traen). Sin esto
 * la fila entra al pool NORMAL: el formulario no muestra la casilla, el
 * generador no pinta el badge morado y un corredor de 74 años puede caer en
 * la categoría SILLA en vez de su categoría por edad. El nombre normalizado
 * (minúsculas, sin acentos) manda igual que el marcador.
 */
export function isDiscapacidadCategoryName(name: unknown): boolean {
  const n = String(name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!n) return false;
  if (n.includes("discapacidad")) return true;
  // «silla» como palabra completa: «15 - 99 SILLA», «SILLA DE RUEDAS M»,
  // «10K Silla de Ruedas»… pero NO «sillita», ni «Caminata» (no contiene)
  return /(^|[^a-z])silla([^a-z]|$)/.test(n);
}

/** ¿La categoría es Discapacidad? (marcador explícito O nombre SILLA/Discapacidad) */
export function isDiscapacidadCategory(
  c: { isDiscapacidad?: boolean | null; name?: unknown } | null | undefined
): boolean {
  if (c?.isDiscapacidad === true) return true;
  return isDiscapacidadCategoryName(c?.name);
}

/**
 * Separa un listado de categorías en las marcadas Discapacidad y las normales.
 * Un corredor que NO declaró discapacidad solo ve las normales; uno que sí la
 * declaró solo ve las Discapacidad de su pestaña (regla de UNA categoría).
 */
export function splitByDiscapacidad<T extends object>(
  categories: T[]
): { discapacidad: T[]; normales: T[] } {
  const discapacidad: T[] = [];
  const normales: T[] = [];
  for (const c of categories) {
    if (isDiscapacidadCategory(c)) discapacidad.push(c);
    else normales.push(c);
  }
  return { discapacidad, normales };
}

/**
 * Elige UNA categoría Discapacidad para el género del corredor:
 *  1. género exacto (M o F), si existe;
 *  2. si no, MIXTO / sin género (categoría abierta).
 * Con varias del mismo tipo, gana el rango de edad más amplio (más general).
 * Devuelve null si no hay ninguna categoría Discapacidad en la lista.
 */
export function pickDiscapacidadCategory<T extends object>(
  categories: T[],
  gender: string
): T | null {
  const g = String(gender || "").toUpperCase();
  type Row = { gender?: string | null; minAge?: number | null; maxAge?: number | null };
  const asRow = (c: T): Row => c as unknown as Row;
  const pool = categories.filter((c) => isDiscapacidadCategory(c));
  if (pool.length === 0) return null;
  const exact = pool.filter((c) => {
    const r = asRow(c);
    return String(r.gender || "").toUpperCase() === g && (g === "M" || g === "F");
  });
  const candidates = exact.length > 0 ? exact : pool;
  return [...candidates].sort((a, b) => {
    const ra = asRow(a);
    const rb = asRow(b);
    return (rb.maxAge ?? 99) - (rb.minAge ?? 0) - ((ra.maxAge ?? 99) - (ra.minAge ?? 0));
  })[0];
}

/**
 * ¿Puede una inscripción declarar discapacidad en esta distancia?
 * Solo si la distancia existe y tiene la categoría habilitada. Sin distancia
 * elegida (modo clásico) o con el toggle apagado → false (el servidor rechaza
 * con mensaje claro, el wizard nunca muestra la casilla).
 */
export function canRegisterDiscapacidad(
  distance: { discapacidadEnabled?: boolean | null } | null | undefined,
  discapacidad: unknown
): boolean {
  if (discapacidad !== true) return false;
  return distance?.discapacidadEnabled === true;
}

/**
 * Fila por defecto que el formulario admin garantiza al activar el toggle de
 * una pestaña (el organizador la edita después si quiere variantes M/F).
 */
export function defaultDiscapacidadRow(price: number | string | null | undefined) {
  return {
    name: DISCAPACIDAD_CATEGORY_NAME,
    gender: "MIXTO",
    minAge: 0,
    maxAge: 99,
    price: String(price ?? 0),
    isDiscapacidad: true,
  };
}

/**
 * Pool efectivo de categorías para un corredor dentro de SU pestaña.
 *  - Sin discapacidad declarada → se excluyen las Discapacidad (nadie cae en
 *    ellas sin marcar la casilla).
 *  - Con discapacidad declarada → solo las Discapacidad de esa pestaña.
 */
export function poolForRunner<T extends object>(
  categoriesOfDistance: T[],
  discapacidad: boolean
): T[] {
  const { discapacidad: d, normales } = splitByDiscapacidad(categoriesOfDistance);
  return discapacidad ? d : normales;
}

/**
 * Valación server-side del combo (distancia, discapacidad) → mensaje de error o null.
 * Se usa en el registro público y en el registro grupal.
 */
export function discapacidadRejectionMessage(
  distance: { label?: string; discapacidadEnabled?: boolean | null } | null | undefined,
  discapacidad: unknown
): string | null {
  if (discapacidad !== true) return null;
  if (!distance) {
    return "La categoría Discapacidad solo está disponible al elegir una distancia que la tenga habilitada.";
  }
  if (distance.discapacidadEnabled !== true) {
    return `La distancia "${distance.label || "elegida"}" no tiene la categoría Discapacidad habilitada.`;
  }
  return null;
}
