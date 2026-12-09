/**
 * Servicio de tasas oficiales del BCV (Banco Central de Venezuela)
 * ================================================================
 *
 * - Una fila por divisa en la tabla BcvRate (USD / EUR / COP).
 *   COP (Peso colombiano) NO tiene fuente automática: el organizador fija
 *   su tasa COP→Bs a mano (respaldo manual) — el cobo en Colombia es
 *   directo en COP y la tasa solo sirve para mostrar el equivalente en Bs.
 * - ACTUALIZACIÓN DIARIA AUTOMÁTICA:
 *    1. Cron de Vercel (`vercel.json`) → GET /api/cron/bcv-rates una vez al día.
 *    2. Refresh PEREZOSO: al leer las tasas, si la fila tiene más de ~20 h
 *       (o no existe) se lanza una actualización best-effort en segundo plano
 *       (a lo sumo 1 intento por hora por instancia — ver throttle).
 * - RESPALDO MANUAL: el admin fija la tasa a mano (source = 'manual');
 *       se usa la tasa guardada SIEMPRE, así el monto no cambia a mitad del día
 *       aunque la API externa parpadee.
 * - DEGRADACIÓN ELEGANTE: si todas las fuentes externas fallan, se conservan
 *       las tasas guardadas (nunca se borran ni se ponen a cero).
 *
 * Fuentes (en orden):
 *   1. https://ve.dolarapi.com/v1/dolares/oficial  (USD oficial BCV)
 *   2. https://ve.dolarapi.com/v1/euros/oficial    (EUR oficial BCV)
 *   3. https://bcv-api.deno.dev/                   (solo USD, respaldo)
 *   4. https://pydolarve.org/api/v1/dollar?page=bcv (USD+EUR, respaldo)
 */

import { db } from "@/lib/db";
import { after as scheduleAfterResponse } from "next/server";

export const BCV_CURRENCIES = ["USD", "EUR", "COP"] as const;
export type BcvCurrency = (typeof BCV_CURRENCIES)[number];

/** Divisas con fuente automática (el cron las actualiza a diario).
 *  COP es solo manual: no hay API pública estable COP→Bs del BCV. */
const AUTO_CURRENCIES: BcvCurrency[] = ["USD", "EUR"];

/** Símbolo y etiqueta por divisa (UI pública/admin) */
export const CURRENCY_META: Record<
  string,
  { symbol: string; label: string; plural: string }
> = {
  USD: { symbol: "$", label: "USD", plural: "Dólares (USD)" },
  EUR: { symbol: "€", label: "EUR", plural: "Euros (EUR)" },
  COP: { symbol: "$", label: "COP", plural: "Pesos colombianos (COP)" },
};

/** Edades de la tasa guardada a partir de las cuales se refresca */
const STALE_MS = 20 * 60 * 60 * 1000; // 20 h
/** Separación mínima entre intentos de refresh (throttle por instancia) */
const MIN_ATTEMPT_MS = 60 * 60 * 1000; // 1 h
const FETCH_TIMEOUT_MS = 6500;

export interface BcvRateInfo {
  currency: string;
  rate: number;
  source: string;
  fetchedAt: string; // ISO
}

export interface BcvRatesSnapshot {
  USD: BcvRateInfo | null;
  EUR: BcvRateInfo | null;
  COP: BcvRateInfo | null;
}

// Throttle en memoria de la instancia (serverless: por contenedor caliente)
const globalForBcv = globalThis as unknown as {
  __vbrBcvLastAttempt?: number;
  __vbrBcvRefreshing?: Promise<unknown> | null;
};

// ── Fuentes externas ────────────────────────────────────────────────

interface ExternalQuote {
  usd: number | null;
  eur: number | null;
  source: string;
}

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-store",
    headers: { accept: "application/json" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
  return res.json();
}

function toPositiveNumber(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v);
  return Number.isFinite(n) && n > 0 && n < 100000 ? n : null;
}

/** dolarapi.com — espejo de las tasas oficiales del BCV (USD y EUR) */
async function fromDolarApi(): Promise<ExternalQuote> {
  const [usdRes, eurRes] = await Promise.allSettled([
    fetchJson("https://ve.dolarapi.com/v1/dolares/oficial"),
    fetchJson("https://ve.dolarapi.com/v1/euros/oficial"),
  ]);
  const pick = (r: PromiseSettledResult<unknown>): number | null => {
    if (r.status !== "fulfilled") return null;
    const d = r.value as { promedio?: unknown; venta?: unknown; rate?: unknown };
    return toPositiveNumber(d?.promedio) ?? toPositiveNumber(d?.venta) ?? toPositiveNumber(d?.rate);
  };
  const usd = pick(usdRes);
  const eur = pick(eurRes);
  if (usd == null && eur == null) throw new Error("dolarapi sin datos");
  return { usd, eur, source: "auto:ve.dolarapi.com (BCV oficial)" };
}

/** bcv-api.deno.dev — respaldo histórico (solo USD) */
async function fromDenoBcv(): Promise<ExternalQuote> {
  const data = (await fetchJson("https://bcv-api.deno.dev/")) as {
    usd?: { rate?: unknown };
    rate?: unknown;
    dolar?: { referencial_rate?: unknown };
  };
  const usd =
    toPositiveNumber(data?.usd?.rate) ??
    toPositiveNumber(data?.rate) ??
    toPositiveNumber(data?.dolar?.referencial_rate);
  if (usd == null) throw new Error("bcv-api.deno.dev sin datos");
  return { usd, eur: null, source: "auto:bcv-api.deno.dev (BCV)" };
}

/** pydolarve.org — respaldo con EUR incluido */
async function fromPyDolarVe(): Promise<ExternalQuote> {
  const data = (await fetchJson(
    "https://pydolarve.org/api/v1/dollar?page=bcv"
  )) as {
    monitors?: Record<
      string,
      { price?: unknown; price_old?: unknown }
    >;
  };
  const usd =
    toPositiveNumber(data?.monitors?.usd?.price) ??
    toPositiveNumber(data?.monitors?.dolar?.price);
  const eur =
    toPositiveNumber(data?.monitors?.eur?.price) ??
    toPositiveNumber(data?.monitors?.euro?.price);
  if (usd == null && eur == null) throw new Error("pydolarve sin datos");
  return { usd, eur, source: "auto:pydolarve.org (BCV)" };
}

/** Consulta las fuentes en orden hasta obtener al menos una divisa */
async function fetchExternalQuotes(): Promise<ExternalQuote[]> {
  const sources = [fromDolarApi, fromDenoBcv, fromPyDolarVe];
  const quotes: ExternalQuote[] = [];
  for (const src of sources) {
    try {
      quotes.push(await src());
      // Con dolarapi (fuente primaria) ya tenemos USD y EUR oficiales
      if (quotes[0]?.usd != null && quotes[0]?.eur != null) break;
    } catch {
      // siguiente fuente
    }
  }
  return quotes;
}

// ── Persistencia ────────────────────────────────────────────────────

function normalizeCurrency(v: unknown): BcvCurrency | null {
  const s = String(v || "").toUpperCase();
  return (BCV_CURRENCIES as readonly string[]).includes(s) ? (s as BcvCurrency) : null;
}

/** Redondeo oficial a 2 decimales (monto exacto en Bolívares) */
export function roundBs(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/**
 * Guarda (upsert) las tasas. Nunca pisa una fila con valores inválidos
 * ni pone a cero una tasa ya guardada.
 */
async function persistQuotes(quotes: ExternalQuote[]): Promise<{
  updated: string[];
  errors: string[];
}> {
  const updated: string[] = [];
  const errors: string[] = [];
  for (const q of quotes) {
    const entries: Array<[BcvCurrency, number]> = [];
    if (q.usd != null) entries.push(["USD", q.usd]);
    if (q.eur != null) entries.push(["EUR", q.eur]);
    for (const [currency, rate] of entries) {
      const existing = await db.bcvRate.findUnique({ where: { currency } });
      // Si la fila actual es un respaldo MANUAL reciente (<48 h), no la pisa el auto
      const manualLock =
        existing?.source === "manual" &&
        existing.fetchedAt &&
        Date.now() - new Date(existing.fetchedAt).getTime() < 48 * 60 * 60 * 1000;
      if (manualLock) continue;
      if (existing) {
        await db.bcvRate.update({
          where: { currency },
          data: { rate, source: q.source, fetchedAt: new Date() },
        });
      } else {
        await db.bcvRate.create({
          data: { currency, rate, source: q.source, fetchedAt: new Date() },
        });
      }
      updated.push(currency);
    }
  }
  return { updated, errors };
}

/**
 * Consulta las fuentes externas y guarda las tasas. Best-effort:
 * devuelve las divisas actualizadas y los errores por fuente.
 */
export async function refreshBcvRates(options?: {
  force?: boolean; // ignora el lock manual del admin
}): Promise<{ updated: string[]; errors: string[] }> {
  const quotes = await fetchExternalQuotes();
  if (quotes.length === 0) {
    return { updated: [], errors: ["Todas las fuentes de tasas fallaron"] };
  }
  // force = botón "Actualizar ahora" del admin: pisa también el respaldo manual
  return options?.force ? persistForced(quotes) : persistQuotes(quotes);
}

/** Variante que pisa también el respaldo manual (botón "Actualizar ahora") */
async function persistForced(quotes: ExternalQuote[]): Promise<{
  updated: string[];
  errors: string[];
}> {
  const updated: string[] = [];
  const errors: string[] = [];
  for (const q of quotes) {
    if (q.usd != null) {
      await db.bcvRate.upsert({
        where: { currency: "USD" },
        update: { rate: q.usd, source: q.source, fetchedAt: new Date() },
        create: { currency: "USD", rate: q.usd, source: q.source, fetchedAt: new Date() },
      });
      updated.push("USD");
    }
    if (q.eur != null) {
      await db.bcvRate.upsert({
        where: { currency: "EUR" },
        update: { rate: q.eur, source: q.source, fetchedAt: new Date() },
        create: { currency: "EUR", rate: q.eur, source: q.source, fetchedAt: new Date() },
      });
      updated.push("EUR");
    }
  }
  return { updated, errors };
}

/** Tasa guardada para una divisa (sin refrescar) */
export async function getStoredRate(
  currency: BcvCurrency
): Promise<BcvRateInfo | null> {
  try {
    const row = await db.bcvRate.findUnique({ where: { currency } });
    if (!row) return null;
    return {
      currency: row.currency,
      rate: row.rate,
      source: row.source,
      fetchedAt: new Date(row.fetchedAt).toISOString(),
    };
  } catch {
    return null;
  }
}

/** Lanza el refresh si las tasas están viejas (throttle 1 h por instancia) */
function maybeRefreshInBackground(rows: BcvRateInfo[]): void {
  const now = Date.now();
  const last = globalForBcv.__vbrBcvLastAttempt || 0;
  if (now - last < MIN_ATTEMPT_MS) return;
  // Solo las divisas AUTO (USD/EUR) cuentan para el staleness: COP es
  // manual y su fila puede no existir sin que eso indique tasa vieja.
  const autoRows = rows.filter((r) =>
    AUTO_CURRENCIES.includes(r.currency as BcvCurrency)
  );
  const stale = autoRows.length < AUTO_CURRENCIES.length ||
    autoRows.some((r) => now - new Date(r.fetchedAt).getTime() > STALE_MS);
  if (!stale) return;
  globalForBcv.__vbrBcvLastAttempt = now;
  const inflight =
    globalForBcv.__vbrBcvRefreshing ||
    refreshBcvRates()
      .catch(() => {})
      .finally(() => {
        globalForBcv.__vbrBcvRefreshing = null;
      });
  globalForBcv.__vbrBcvRefreshing = inflight;
  // En serverless (Vercel) el proceso se congela justo después de responder:
  // un fire-and-forget simple MUERE antes de terminar y el refresh se pierde.
  // `after()` (Next 15+) registra el trabajo para que el runtime lo espere;
  // fuera de un request (scripts, dev sin request scope) lanza → caemos al
  // fire-and-forget clásico, que sí funciona en un servidor Node local.
  try {
    scheduleAfterResponse(() => inflight);
  } catch {
    void inflight;
  }
}

/** Snapshot de tasas guardadas (refresca en segundo plano si están viejas) */
export async function getBcvRates(): Promise<BcvRatesSnapshot> {
  let rows: BcvRateInfo[] = [];
  try {
    const dbRows = await db.bcvRate.findMany();
    rows = dbRows.map((r) => ({
      currency: r.currency,
      rate: r.rate,
      source: r.source,
      fetchedAt: new Date(r.fetchedAt).toISOString(),
    }));
  } catch {
    rows = [];
  }
  const byCur = new Map(rows.map((r) => [r.currency, r]));
  const snapshot: BcvRatesSnapshot = {
    USD: byCur.get("USD") || null,
    EUR: byCur.get("EUR") || null,
    COP: byCur.get("COP") || null,
  };
  maybeRefreshInBackground(rows);
  return snapshot;
}

/**
 * Tasa efectiva para calcular Bolívares de una divisa.
 * Devuelve null si nunca se pudo obtener (la UI muestra "no disponible").
 */
export async function getRateFor(
  currency: string | null | undefined
): Promise<BcvRateInfo | null> {
  const cur = normalizeCurrency(currency) || "USD";
  return getStoredRate(cur);
}

/**
 * Moneda efectiva de una inscripción: la de la distancia elegida
 * ('' = hereda) o la del evento. Fallback USD (compatibilidad total).
 */
export function resolveEffectiveCurrency(
  eventCurrency: string | null | undefined,
  distanceCurrency: string | null | undefined
): BcvCurrency {
  const d = normalizeCurrency(distanceCurrency);
  if (d) return d;
  const e = normalizeCurrency(eventCurrency);
  return e || "USD";
}

/**
 * Calcula los montos congelados de una inscripción (server-side):
 *   - total en la divisa base
 *   - tasa BCV aplicada (guardada en BD)
 *   - monto EXACTO en Bolívares redondeado a 2 decimales
 * Si no hay tasa guardada, usa la que envíe el cliente (mejor esfuerzo)
 * y marca la fuente como 'client'. Nunca lanza: una inscripción no puede
 * fallar por la tasa.
 */
export async function computeRegistrationAmounts(params: {
  eventCurrency: string | null | undefined;
  distanceCurrency: string | null | undefined;
  /** Total en la divisa base (precio categoría/distancia/evento + extras) */
  baseTotal: number;
  /** Tasa que trae el cliente como último recurso */
  clientRate?: number | null;
}): Promise<{
  total: number;
  currency: string;
  rate: number;
  totalBs: number;
}> {
  const currency = resolveEffectiveCurrency(
    params.eventCurrency,
    params.distanceCurrency
  );
  const total = roundBs(Math.max(0, Number(params.baseTotal) || 0));
  const stored = await getRateFor(currency).catch(() => null);
  let rate =
    stored && stored.rate > 0 ? stored.rate : Number(params.clientRate) || 0;
  if (rate <= 0) rate = 0;
  const totalBs = rate > 0 ? roundBs(total * rate) : 0;
  return { total, currency, rate, totalBs };
}

/** Fija la tasa a mano (respaldo del admin) */
export async function setManualRate(
  currency: BcvCurrency,
  rate: number
): Promise<BcvRateInfo> {
  const clean = roundBs(Math.max(0, Number(rate) || 0));
  const row = await db.bcvRate.upsert({
    where: { currency },
    update: { rate: clean, source: "manual", fetchedAt: new Date() },
    create: { currency, rate: clean, source: "manual", fetchedAt: new Date() },
  });
  return {
    currency: row.currency,
    rate: row.rate,
    source: row.source,
    fetchedAt: new Date(row.fetchedAt).toISOString(),
  };
}
