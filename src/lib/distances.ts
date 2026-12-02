/**
 * Módulo de Distancias del Evento (pestañas 1–42 km / recreativa)
 *
 * Helpers PUROS compartidos entre el panel admin y los endpoints:
 *  - Cada distancia = una pestaña independiente con cupo y precio propios.
 *  - Rango de km permitido: 1 a 42 (cualquier decimal dentro del rango,
 *    SIN menú cerrado). Las recreativas/caminatas pueden omitir el km.
 *  - "Agotada" se calcula por distancia: inscripciones de ESA distancia
 *    >= maxParticipants (con maxParticipants > 0). El cupo global del
 *    evento sigue aplicando como techo adicional (compatibilidad).
 *  - Sin filas de distancias en un evento, todo funciona como siempre
 *    (modo clásico con categorías globales) — cero breaking.
 */

/** Límite del rango de distancias competitivas (km) */
export const MAX_DISTANCE_KM = 42;
export const MIN_DISTANCE_KM = 1;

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
  /** Moneda de la pestaña ('' = hereda del evento): 'USD' | 'EUR' */
  currency?: string | null;
}

/**
 * Normaliza y valida los km de una distancia.
 * Acepta número o string numérico; devuelve null si es inválido
 * (fuera del rango 1–42, NaN o ≤ 0). Las recreativas pueden ser null.
 */
export function normalizeDistanceKm(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < MIN_DISTANCE_KM || n > MAX_DISTANCE_KM) {
    return null;
  }
  return Math.round(n * 10) / 10; // un decimal máx. (ej. 21.5)
}

/** Etiqueta estándar a partir de los km: 21 → "21K", 5.5 → "5.5K" */
export function distanceLabelFromKm(km: number): string {
  const clean = Number.isInteger(km) ? String(km) : String(km).replace(/\.0$/, "");
  return `${clean}K`;
}

/** Normaliza la moneda de una pestaña: 'USD' | 'EUR' | '' (hereda del evento) */
export function normalizeDistanceCurrency(v: unknown): string {
  const s = String(v ?? "").trim().toUpperCase();
  return s === "USD" || s === "EUR" ? s : "";
}

export interface DistanceValidationResult {
  ok: boolean;
  error?: string;
  /** Filas normalizadas listas para BD (solo si ok) */
  rows?: Array<{
    label: string;
    distanceKm: number | null;
    isRecreativa: boolean;
    maxParticipants: number;
    price: number;
    priceBs: number;
    active: boolean;
    currency: string;
  }>;
}

/**
 * Valida y normaliza el payload de distancias del formulario del evento.
 * Reglas:
 *  - label requerido (máx. 60 caracteres) y único dentro del evento.
 *  - Si NO es recreativa, distanceKm es obligatorio y debe estar en 1–42.
 *  - Si es recreativa, distanceKm es opcional (pero si viene, 1–42).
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
    if (km == null && !isRecreativa) {
      return {
        ok: false,
        error: `"${label}": la distancia debe estar entre ${MIN_DISTANCE_KM} y ${MAX_DISTANCE_KM} km`,
      };
    }

    const maxP = Math.max(0, Math.floor(Number(raw?.maxParticipants) || 0));
    rows.push({
      label,
      distanceKm: km,
      isRecreativa,
      maxParticipants: maxP,
      price: Math.max(0, Number(raw?.price) || 0),
      priceBs: Math.max(0, Number(raw?.priceBs) || 0),
      active: raw?.active !== false && raw?.active !== 0,
      currency: normalizeDistanceCurrency(raw?.currency),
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
