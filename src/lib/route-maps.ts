/**
 * Mapas / Recorridos — croquis de rutas del evento (imagen por distancia o
 * general del evento), con título y nota corta visibles en la ficha pública.
 *
 * Persistencia: Event.routeMaps (TEXT) como JSON array ordenado:
 *   [{ id, distanceId: null|<EventDistance.id>, title, note, image }]
 *  - distanceId null → mapa GENERAL del evento.
 *  - image → data:image/* (base64 comprimido en el navegador) o http(s).
 *  - "[]" = sin mapas → la ficha pública no pinta la sección (compatibilidad
 *    total con eventos anteriores; los banners/hero quedan intactos: esto es
 *    una sección de contenido propia, nunca mezclada con las cabeceras).
 */

/** Forma normalizada de un mapa de recorrido. */
export interface RouteMapRow {
  id: string;
  distanceId: string | null;
  title: string;
  note: string;
  image: string;
}

const MAX_MAPS = 12; // tope duro de mapas por evento
const MAX_TITLE = 120;
const MAX_NOTE = 300;
const MAX_IMAGE_CHARS = 8_000_000; // ~6MB de base64: margen sobre la compresión del navegador

function uid(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID().slice(0, 12);
    }
  } catch {}
  return `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function isImageValue(v: string): boolean {
  return v.startsWith("data:image/") || /^https?:\/\//i.test(v);
}

/**
 * Normaliza la entrada del panel a un JSON array canónico y seguro:
 *  - Descarta filas sin imagen utilizable (sin imagen no hay mapa).
 *  - Regenera ids vacíos/duplicados para que la ficha pública tenga keys
 *    estables y el organizador pueda reordenar sin perder filas.
 *  - Recorta título/nota y caps de tamaño (nunca basura ni payloads absurdos).
 * Entrada inválida → "[]" (nunca rompe el guardado del evento).
 */
export function normalizeRouteMaps(value: unknown): string {
  let parsed: unknown;
  if (typeof value === "string") {
    if (!value.trim()) return "[]";
    try {
      parsed = JSON.parse(value);
    } catch {
      return "[]";
    }
  } else {
    parsed = value;
  }
  if (!Array.isArray(parsed)) return "[]";

  const seen = new Set<string>();
  const clean: RouteMapRow[] = [];
  for (const raw of parsed.slice(0, MAX_MAPS)) {
    const row = (raw ?? {}) as Record<string, unknown>;
    const image = String(row.image ?? "").trim();
    if (!image || !isImageValue(image) || image.length > MAX_IMAGE_CHARS) continue;

    let id = String(row.id ?? "").trim().slice(0, 64);
    if (!id || seen.has(id)) id = uid();
    seen.add(id);

    const distanceIdRaw = String(row.distanceId ?? "").trim().slice(0, 64);
    clean.push({
      id,
      // null = mapa general del evento (sin pestaña asociada)
      distanceId: distanceIdRaw || null,
      title: String(row.title ?? "").trim().slice(0, MAX_TITLE),
      note: String(row.note ?? "").trim().slice(0, MAX_NOTE),
      image,
    });
  }
  return JSON.stringify(clean);
}

/**
 * Parser defensivo para el FRONTEND público: JSON corrupto o filas sin
 * imagen → se omiten. Devuelve filas ya saneadas (id siempre presente).
 */
export function parseRouteMaps(value: unknown): RouteMapRow[] {
  let parsed: unknown;
  if (typeof value !== "string") return [];
  try {
    parsed = JSON.parse(value || "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: RouteMapRow[] = [];
  for (const raw of parsed.slice(0, MAX_MAPS)) {
    const row = (raw ?? {}) as Record<string, unknown>;
    const image = String(row.image ?? "").trim();
    if (!image || !isImageValue(image)) continue;
    out.push({
      id: String(row.id ?? "").trim().slice(0, 64) || uid(),
      distanceId: String(row.distanceId ?? "").trim() || null,
      title: String(row.title ?? "").trim().slice(0, MAX_TITLE),
      note: String(row.note ?? "").trim().slice(0, MAX_NOTE),
      image,
    });
  }
  return out;
}
