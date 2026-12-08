/**
 * Módulo de Distancias del Evento (pestañas de DISTANCIAS LIBRES)
 *
 * Helpers PUROS compartidos entre el panel admin y los endpoints:
 *  - Cada distancia = una pestaña independiente con cupo y precio propios.
 *  - DISTANCIAS LIBRES: el organizador escribe cualquier nombre ("1 Milla",
 *    "2K", "3K", "6K", "10K", "21K", "50K", el que quiera) SIN lista cerrada
 *    ni menú predefinido. Los km son OPCIONALES en toda pestaña (útiles para
 *    ordenar/mostrar; la etiqueta es lo que ve el público) y, si se escriben,
 *    se acepta cualquier valor positivo (cota anti-typo: 999 km).
 *  - "Agotada" se calcula por distancia: inscripciones de ESA distancia
 *    >= maxParticipants (con maxParticipants > 0). El cupo global del
 *    evento sigue aplicando como techo adicional (compatibilidad).
 *  - Sin filas de distancias en un evento, todo funciona como siempre
 *    (modo clásico con categorías globales) — cero breaking.
 */

/** Cota anti-typo para el campo km (una pestaña puede quedarse sin km) */
export const MAX_DISTANCE_KM_INPUT = 999;

/** Redondeo estándar del km escrito (2 decimales máx., ej. 1 Milla ≈ 1.61) */
export function normalizeDistanceKm(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > MAX_DISTANCE_KM_INPUT) {
    return null;
  }
  return Math.round(n * 100) / 100; // dos decimales máx. (ej. 1.61)
}

export interface DistanceLike {
  id?: string;
  label: string;
  distanceKm: number | null;
  isRecreativa?: boolean;
  maxParticipants?: number | null;
  price?: number | null;
  priceBs?: number | null;
  active?: boolean;
  sortOrder?: number | null;
  /** Moneda de la pestaña ('' = hereda del evento): 'USD' | 'EUR' | 'COP' */
  currency?: string | null;
  /** Categoría Discapacidad habilitada en esta pestaña */
  discapacidadEnabled?: boolean | null;
  /**
   * Tamaño del bloque/lote de dorsales de la pestaña (10/20/100/150/200/300
   * o el valor libre que escriba el organizador).
   * null = hereda el tamaño global del evento (Event.bibBoxSize).
   */
  bibBlockSize?: number | null;
}

/** Etiqueta estándar a partir de los km: 21 → "21K", 5.5 → "5.5K" */
export function distanceLabelFromKm(km: number): string {
  const clean = Number.isInteger(km) ? String(km) : String(km).replace(/\.0$/, "");
  return `${clean}K`;
}

/** Normaliza la moneda de una pestaña: 'USD' | 'EUR' | 'COP' | '' (hereda) */
export function normalizeDistanceCurrency(v: unknown): string {
  const s = String(v ?? "").trim().toUpperCase();
  return s === "USD" || s === "EUR" || s === "COP" ? s : "";
}

/**
 * Normaliza el tamaño de bloque/lote de dorsales de una pestaña:
 * entero ≥ 1 (cota anti-typo 100000). Vacío/inválido → null (hereda el
 * tamaño global del evento: Event.bibBoxSize).
 */
export function normalizeBibBlockSize(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n) || n < 1 || n > 100000) return null;
  return n;
}

export interface DistanceValidationResult {
  ok: boolean;
  error?: string;
  /** Filas normalizadas listas para BD (solo si ok) */
  rows?: Array<{
    label: string;
    // Modalidad/disciplina libre de la pestaña ("Triatlón", "Duatlón"…)
    modalidad: string;
    distanceKm: number | null;
    isRecreativa: boolean;
    maxParticipants: number;
    price: number;
    priceBs: number;
    active: boolean;
    currency: string;
    /** Categoría Discapacidad habilitada en esta pestaña (independiente) */
    discapacidadEnabled: boolean;
    /** Tamaño de bloque/lote de dorsales de la pestaña (null = hereda global) */
    bibBlockSize: number | null;
  }>;
}

/**
 * Valida y normaliza el payload de distancias del formulario del evento.
 * Reglas (DISTANCIAS LIBRES — sin lista cerrada):
 *  - label requerido (máx. 60 caracteres) y único dentro del evento:
 *    cualquier nombre que el organizador escriba ("1 Milla", "2K", "6K"…).
 *  - distanceKm OPCIONAL en TODAS las pestañas (competitivas incluidas);
 *    si viene, cualquier valor positivo hasta la cota anti-typo.
 *  - maxParticipants ≥ 0 (0 = sin límite propio).
 */
export function validateDistancesPayload(
  distances: unknown
): DistanceValidationResult {
  if (distances == null) return { ok: true, rows: [] };
  if (!Array.isArray(distances)) {
    return { ok: false, error: "El campo 'distances' debe ser un array" };
  }

  const rows: NonNullable<DistanceValidationResult["rows"]> = [];
  const seenLabels = new Set<string>();

  for (let i = 0; i < distances.length; i++) {
    const raw = distances[i] as Record<string, unknown>;
    const label = String(raw?.label ?? "").trim().slice(0, 60);
    if (!label) {
      return { ok: false, error: `La distancia #${i + 1} necesita un nombre/etiqueta` };
    }
    const key = label.toUpperCase();
    if (seenLabels.has(key)) {
      return { ok: false, error: `Hay distancias con nombre repetido: "${label}"` };
    }
    seenLabels.add(key);

    const km = normalizeDistanceKm(raw?.distanceKm);
    const isRecreativa = raw?.isRecreativa === true || raw?.isRecreativa === 1;
    // DISTANCIAS LIBRES: el km es opcional en toda pestaña (la etiqueta es
    // lo que ve el público); si viene inválido se normaliza a null y nunca
    // bloquea el guardado.

    const maxP = Math.max(0, Math.floor(Number(raw?.maxParticipants) || 0));
    rows.push({
      label,
      // Modalidad/disciplina libre (texto corto; vacío = la del evento)
      modalidad: String(raw?.modalidad ?? "").trim().slice(0, 60),
      distanceKm: km,
      isRecreativa,
      maxParticipants: maxP,
      price: Math.max(0, Number(raw?.price) || 0),
      priceBs: Math.max(0, Number(raw?.priceBs) || 0),
      active: raw?.active !== false && raw?.active !== 0,
      currency: normalizeDistanceCurrency(raw?.currency),
      // Discapacidad: se activa por pestaña (true solo si viene explícitamente)
      discapacidadEnabled: raw?.discapacidadEnabled === true || raw?.discapacidadEnabled === 1,
      // Tamaño de bloque/lote de dorsales de la pestaña: entero ≥ 1;
      // ausente/inválido → null (hereda el tamaño global del evento).
      bibBlockSize: normalizeBibBlockSize(raw?.bibBlockSize),
    });
  }

  return { ok: true, rows };
}

/** Resultado de cupo de una distancia para la UI pública/admin */
export interface DistanceSlotsInfo {
  max: number | null; // null = sin límite propio
  taken: number;
  remaining: number | null; // null = ilimitados
  soldOut: boolean;
}

/**
 * Calcula los cupos vivos de una distancia a partir del conteo de
 * inscripciones (mismo criterio que el cupo global del evento: se cuenta
 * toda inscripción existente del evento).
 * maxParticipants 0 → sin límite propio (nunca agotada por sí sola).
 */
export function computeDistanceSlots(
  maxParticipants: number | null | undefined,
  taken: number
): DistanceSlotsInfo {
  const max = maxParticipants && maxParticipants > 0 ? maxParticipants : null;
  if (max == null) {
    return { max: null, taken, remaining: null, soldOut: false };
  }
  const remaining = Math.max(0, max - taken);
  return { max, taken, remaining, soldOut: remaining <= 0 };
}

/**
 * Mapa distanceId → ids de sus categorías, a partir de la lista de
 * categorías del evento (cada una puede llevar distanceId).
 */
export function categoryIdsByDistance(
  categories: Array<{ id: string; distanceId?: string | null }>
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const c of categories) {
    if (!c.distanceId) continue;
    if (!map.has(c.distanceId)) map.set(c.distanceId, new Set());
    map.get(c.distanceId)!.add(c.id);
  }
  return map;
}

/**
 * Conteo de inscripciones por distancia: suma las inscripciones que
 * apuntan DIRECTAMENTE a la distancia (distanceId) y las que apuntan a
 * categorías de esa distancia (categoryId) — cubre registros legacy.
 */
export function computeTakenByDistance(
  registrations: Array<{ distanceId?: string | null; categoryId?: string | null }>,
  categories: Array<{ id: string; distanceId?: string | null }>,
  distanceIds: string[]
): Map<string, number> {
  const catIdsByDist = categoryIdsByDistance(categories);
  const taken = new Map<string, number>(distanceIds.map((id) => [id, 0]));
  for (const r of registrations) {
    if (r.distanceId && taken.has(r.distanceId)) {
      taken.set(r.distanceId, (taken.get(r.distanceId) || 0) + 1);
      continue;
    }
    if (r.categoryId) {
      for (const [distId, catIds] of catIdsByDist) {
        if (catIds.has(r.categoryId) && taken.has(distId)) {
          taken.set(distId, (taken.get(distId) || 0) + 1);
          break;
        }
      }
    }
  }
  return taken;
}
