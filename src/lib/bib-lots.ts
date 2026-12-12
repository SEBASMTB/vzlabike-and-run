/**
 * Lotes de dorsales por categoría — helpers PUROS compartidos
 * entre el panel admin (EventFormPage, cliente) y el motor de
 * asignación (bib-assignment.ts, servidor).
 *
 * REGLA DEL ORGANIZADOR (2026-11-25):
 * 1. Los números más bajos (1, 2, 3…) son SIEMPRE para ÉLITE
 *    (masculino y femenino), luego Juvenil, y de ahí en orden
 *    correlativo de MENOR edad a MAYOR edad (Sub-23/Libre →
 *    Máster A → Máster B → Máster C…).
 * 2. Un corredor SOLO recibe números dentro del lote de su
 *    categoría — jamás el #1 ni números de otras categorías.
 * 3. Cada categoría reserva un MARGEN de 10 números adicionales
 *    para las inscripciones presenciales del sábado, sin cruzar
 *    rangos entre categorías.
 */

/** Margen reservado por categoría para inscripciones del sábado en sitio */
export const RESERVA_PRESENCIAL = 10;

export interface LotCategoryLike {
  id?: string;
  name?: string | null;
  minAge?: number | null;
  gender?: string | null;
}

/**
 * Prioridad de orden para lotes correlativos:
 *   0 → Élite (masculino y femenino)
 *   1 → Juvenil / Junior
 *   2+ → resto por edad mínima ascendente (menor → mayor)
 * Empates (misma edad mínima): orden estable de la configuración.
 */
export function bibLotPriority(cat: LotCategoryLike): number {
  const name = (cat.name || "").toUpperCase();
  if (name.includes("ÉLITE") || name.includes("ELITE")) return 0;
  if (name.includes("JUVENIL") || name.includes("JUNIOR")) return 1;
  return 2 + Math.min(cat.minAge ?? 99, 80) / 100;
}

/** Ordena categorías: Élite → Juvenil → menor a mayor edad (estable) */
export function sortCategoriesByLotPriority<T extends LotCategoryLike>(
  cats: T[]
): T[] {
  return [...cats].sort((a, b) => bibLotPriority(a) - bibLotPriority(b));
}

/**
 * Palabras clave de MODALIDAD de un nombre ("CAMINATA 5K" → ["CAMINATA"],
 * "10K SILLA RUEDAS" → ["SILLA", "RUEDAS"], "CARRERA 10K" → ["CARRERA"]):
 * segmentos de letras (3+, con acentos) sin números ni unidades de distancia.
 *
 * Puente para inscripciones de una PESTAÑA VACÍA (el organizador no dejó
 * ninguna categoría en ella): la fila de su modalidad puede vivir en OTRA
 * pestaña ("15 - 99 CAMINATA", "15 - 99 SILLA") y se encuentra comparando
 * estas palabras clave — nunca por edad/género, que no definen modalidad.
 */
export function modalityTokens(name: string | null | undefined): string[] {
  return (name || "")
    .toUpperCase()
    .split(/[^A-ZÁÉÍÓÚÜÑ]+/)
    .filter((t) => t.length >= 3 && !/\d/.test(t));
}

export interface OrderedLot<T extends LotCategoryLike> {
  cat: T; // referencia al objeto original (mismo orden de memoria)
  start: number;
  end: number;
}

// ============================================================
// Bloques LIMPIOS alineados a cajas (módulo unificado de dorsales)
// ============================================================

/**
 * Último dorsal de la CAJA FÍSICA que contiene `n`, con cajas de `size`
 * números. Mismo criterio que el servidor (`bibBoxLabel` en
 * payment-accounts): con 100 → caja 1: 1–99, caja 2: 100–199…; con 150 →
 * caja 1: 1–149, caja 2: 150–299…
 */
export function boxEndOf(n: number, size: number): number {
  const s = size > 0 ? Math.floor(size) : 100;
  if (n < s) return s - 1;
  return (Math.floor(n / s) + 1) * s - 1;
}

export interface CleanBlock {
  start: number;
  end: number;
}

/**
 * Reparte `count` bloques CORRELATIVOS y alineados a cajas empezando en
 * `start`: cada categoría recibe un rango que VIVE EN UNA SOLA CAJA
 * (nunca parte una caja en varios rangos ni cruza el borde de caja).
 *
 * Ejemplos (size 100):
 *   start 1  → 1–99, 100–199, 200–299…
 *   start 50 → 50–99, 100–199, 200–299…   (la 1ª es el resto de su caja)
 *   start 100 → 100–199, 200–299…
 * Ejemplos (size 150):
 *   start 1 → 1–149, 150–299, 300–449…
 */
export function computeBoxAlignedBlocks(
  start: number,
  size: number,
  count: number
): CleanBlock[] {
  const s0 = Math.max(1, Math.floor(start) || 1);
  const blocks: CleanBlock[] = [];
  let cursor = s0;
  for (let i = 0; i < Math.max(0, Math.floor(count)); i++) {
    const end = Math.max(cursor, boxEndOf(cursor, size));
    blocks.push({ start: cursor, end });
    cursor = end + 1;
  }
  return blocks;
}

/**
 * Calcula los lotes correlativos del evento en el orden canónico
 * (Élite → Juvenil → menor a mayor edad), con bloque base
 * `total / nCategorías` + MARGEN de reserva por categoría.
 *
 * Devuelve la lista ORDENADA con la referencia original de cada
 * categoría, para que tanto el panel (índices locales) como el
 * servidor (cat.id) puedan mapear el lote a su categoría.
 */
export function computeOrderedLotRanges<T extends LotCategoryLike>(
  cats: T[],
  totalParticipants: number,
  reserva: number = RESERVA_PRESENCIAL
): OrderedLot<T>[] {
  if (cats.length === 0) return [];

  const base = Math.max(
    1,
    Math.floor((totalParticipants || 500) / cats.length)
  );
  const block = base + Math.max(0, reserva);

  const sorted = sortCategoriesByLotPriority(cats);
  let cursor = 1;
  return sorted.map((cat) => {
    const lot = { cat, start: cursor, end: cursor + block - 1 };
    cursor += block;
    return lot;
  });
}
