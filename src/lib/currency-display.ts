/**
 * Helpers de MONEDA para la UI pública (client-safe)
 * ===================================================
 *
 * Archivo 100% independiente de la BD y de módulos de servidor:
 * los componentes cliente (EventCard, catálogo /eventos, diálogo de
 * detalle, ficha del evento) importan SOLO esto. La infraestructura de
 * tasas vive en src/lib/bcv.ts (server) y llega al cliente como el
 * snapshot `bcv` adjuntado por /api/events y /api/events/[slug].
 *
 * Reglas de presentación acordadas con el organizador:
 *  1. La tarjeta/ficha respeta SIEMPRE la moneda base configurada en el
 *     admin del evento (EUR → €10 EUR, USD → $25 USD, COP → $5 COP).
 *  2. Debajo del precio se muestra el equivalente en Bolívares:
 *     - AUTO (preferente): precio × tasa BCV del día de ESA moneda
 *       (se actualiza solo, sin tocar el campo manual del admin).
 *     - MANUAL (respaldo): si la tasa no está disponible y el evento
 *       tiene Precio Bs (referencia) > 0 guardado, se muestra ese valor
 *       marcado como «referencia».
 *     - Si no hay ninguno de los dos, no se pinta línea alguna.
 */

/** Monedas soportadas por el panel (misma lista que BcvRate) */
export const DISPLAY_CURRENCIES = ["USD", "EUR", "COP"] as const;

/** Símbolo y etiqueta por divisa (duplicado ligero client-safe de CURRENCY_META) */
const META: Record<string, { symbol: string; label: string }> = {
  USD: { symbol: "$", label: "USD" },
  EUR: { symbol: "€", label: "EUR" },
  COP: { symbol: "$", label: "COP" },
};

/** Símbolo correcto para la moneda base del evento ("$" para USD/COP, "€" EUR) */
export function currencySymbol(code?: string | null): string {
  const key = String(code || "").toUpperCase();
  return META[key]?.symbol ?? "$";
}

/** Etiqueta de la divisa (USD / EUR / COP); desconocida → USD (compatibilidad) */
export function currencyLabel(code?: string | null): string {
  const key = String(code || "").toUpperCase();
  return (META[key]?.label as string) || "USD";
}

/** Snapshot de tasas BCV que adjuntan las APIs públicas (montos por divisa) */
export interface BcvRatesLite {
  USD?: number | null;
  EUR?: number | null;
  COP?: number | null;
  /** Fecha ISO de la última actualización de la tasa (informativo) */
  fetchedAt?: string | null;
  source?: string | null;
}

/** Extrae de forma tolerante el snapshot `bcv` que llega en el JSON de la API */
export function parseBcvLite(value: unknown): BcvRatesLite | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const num = (x: unknown): number | null => {
    const n = typeof x === "string" ? Number(x.replace(",", ".")) : Number(x);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const out: BcvRatesLite = {
    USD: num(v.USD),
    EUR: num(v.EUR),
    COP: num(v.COP),
    fetchedAt: typeof v.fetchedAt === "string" ? v.fetchedAt : null,
    source: typeof v.source === "string" ? v.source : null,
  };
  return out;
}

/** Tasa BCV vigente para una divisa (null si no hay dato) */
export function rateFor(
  code: string | null | undefined,
  bcv?: BcvRatesLite | null
): number | null {
  if (!bcv) return null;
  const key = String(code || "USD").toUpperCase();
  const raw = (bcv as Record<string, unknown>)[key];
  const n = typeof raw === "string" ? Number(raw.replace(",", ".")) : Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Monto en Bolívares a mostrar para un precio en su divisa base.
 *  - kind "auto":    tasa BCV del día (preferente, se actualiza sola)
 *  - kind "manual":  Precio Bs (referencia) del admin (solo cuando no hay tasa)
 * Devuelve null cuando no hay nada honesto que mostrar.
 */
export function bsDisplay(
  price: number | null | undefined,
  currency: string | null | undefined,
  bcv?: BcvRatesLite | null,
  /** Precio Bs (referencia) guardado en el evento (respaldo sin tasa) */
  manualPriceBs?: number | null
): { bs: number; kind: "auto" | "manual" } | null {
  const p = Number(price);
  if (!Number.isFinite(p) || p <= 0) return null;
  const rate = rateFor(currency, bcv);
  if (rate != null && rate > 0) {
    return { bs: Math.round(p * rate * 100) / 100, kind: "auto" };
  }
  const m = Number(manualPriceBs);
  if (Number.isFinite(m) && m > 0) {
    return { bs: m, kind: "manual" };
  }
  return null;
}

/**
 * Formatea un monto en Bolívares al estilo venezolano (1.234,56).
 * Intl es-VE en el navegador y Node con ICU completo; fallback manual
 * si el entorno no trae el locale (nunca lanza).
 */
export function formatBs(n: number): string {
  const v = Math.round(n * 100) / 100;
  try {
    return new Intl.NumberFormat("es-VE", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(v);
  } catch {
    const fixed = v.toFixed(2);
    const [ent, dec] = fixed.split(".");
    const miles = ent.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return `${miles},${dec}`;
  }
}
