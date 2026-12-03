import { db } from "@/lib/db";

/**
 * Migración automática de eventos "legacy" al módulo de pestañas.
 *
 * Contexto: los eventos creados antes del módulo de distancias guardaban
 * sus distancias como TEXTO PLANO en `Event.distance` (ej. "6K, 10K, 21K"),
 * sin filas en la tabla `EventDistance`. Con esa forma el formulario público
 * no muestra el selector de distancia ni el admin las pestañas por distancia
 * (ambos aparecen solo cuando el evento TIENE pestañas).
 *
 * `ensureLegacyDistanceTabs` convierte ese texto en pestañas REALES la
 * primera vez que el evento se carga (público o admin). Es IDEMPOTENTE y
 * conservador:
 *  - Solo actúa si el evento tiene CERO pestañas.
 *  - Solo si el texto contiene 2+ distancias separadas por coma / ";" / "/"
 *    (los eventos de una sola distancia siguen en modo clásico, como hoy).
 *  - Cada pestaña hereda el precio y la moneda del evento, cupo propio 0
 *    (sin límite propio → aplica el cupo global) y queda activa.
 *  - Las categorías existentes NO se tocan: quedan como generales y cada
 *    pestaña las usa como respaldo hasta que el organizador cree las suyas.
 *  - Cualquier error se traga (nunca rompe el GET que la invoca).
 */

/** Máximo de pestañas a crear desde el texto legacy (cota anti-basura) */
const MAX_LEGACY_TABS = 12;

export interface LegacyDistanceLabel {
  label: string;
  km: number | null;
}

/** Extrae "21" de "21K" / "21.5k" / "21,5" — null si no hay número válido */
function kmFromLabel(label: string): number | null {
  const m = label.match(/(\d+(?:[.,]\d+)?)\s*k/i) || label.match(/^(\d+(?:[.,]\d+)?)$/);
  if (!m) return null;
  // DISTANCIAS LIBRES: sin tope de 42 — "50K", "100K", ultras… cualquier
  // km positivo es válido (cota anti-typo 999 igual que distances.ts).
  const km = Math.round(parseFloat(m[1].replace(",", ".")) * 100) / 100;
  if (!Number.isFinite(km) || km <= 0 || km > 999) return null;
  return km;
}

/**
 * Parsea el texto legacy de distancias ("6K, 10K, 21K") a etiquetas.
 * Separadores: coma, punto y coma, barra y " y " (ej. "5K y 10K").
 * Deduplica sin importar mayúsculas y recorta a MAX_LEGACY_TABS.
 */
export function parseLegacyDistanceLabels(raw: string | null | undefined): LegacyDistanceLabel[] {
  const text = String(raw ?? "").trim();
  if (!text) return [];
  const seen = new Set<string>();
  const out: LegacyDistanceLabel[] = [];
  for (const piece of text.split(/[,;/]+|\s+y\s+/i)) {
    const label = piece.trim();
    if (!label || label.length > 60) continue;
    const key = label.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label, km: kmFromLabel(label) });
    if (out.length >= MAX_LEGACY_TABS) break;
  }
  return out;
}

/**
 * Crea las pestañas de distancia para un evento legacy (si aplica).
 * Devuelve true SOLO si creó pestañas en esta llamada.
 */
export async function ensureLegacyDistanceTabs(eventId: string): Promise<boolean> {
  try {
    const event = await db.event.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        distance: true,
        price: true,
        priceBs: true,
      },
    });
    if (!event) return false;

    const existing = await db.eventDistance.count({ where: { eventId } });
    if (existing > 0) return false; // ya tiene pestañas: nada que migrar

    const labels = parseLegacyDistanceLabels(event.distance);
    // Con 0 o 1 distancia el evento sigue en modo clásico (una sola
    // distancia general) — NO se crean pestañas, cero cambio de conducta.
    if (labels.length < 2) return false;

    // Re-chequeo dentro de la transacción (dos GET simultáneos no duplican)
    let created = false;
    await db.$transaction(async (tx) => {
      const again = await tx.eventDistance.count({ where: { eventId } });
      if (again > 0) return;
      await tx.eventDistance.createMany({
        data: labels.map((l, i) => ({
          eventId,
          label: l.label,
          distanceKm: l.km,
          isRecreativa: false,
          maxParticipants: 0, // sin límite propio: aplica el cupo global
          price: event.price ?? 0, // hereda el precio del evento
          priceBs: event.priceBs ?? 0,
          currency: "", // hereda la moneda del evento
          sortOrder: i,
          active: true,
        })),
      });
      created = true;
    });
    return created;
  } catch {
    // Nunca rompe el flujo que la invoca (GET público o página admin)
    return false;
  }
}
