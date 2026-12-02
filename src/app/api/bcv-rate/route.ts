/**
 * API: /api/bcv-rate
 *
 * Tasas oficiales del BCV (Banco Central de Venezuela) para calcular
 * Bolívares. Sirve AMBAS divisas (USD y EUR) desde la tabla BcvRate:
 *
 *  - Se actualiza sola a diario (cron + refresh perezoso al leer).
 *  - El admin puede fijar una tasa a mano como respaldo (source = 'manual').
 *  - Si la fuente externa falla, se conserva la última tasa guardada.
 *
 * GET /api/bcv-rate
 * Response: {
 *   rate: number,          // ← legacy: tasa USD (compatibilidad wizard actual)
 *   date: string,          // ← legacy
 *   source: string,        // ← legacy
 *   rates: { USD: number, EUR: number },   // montos por divisa
 *   usd:  { rate, source, fetchedAt },
 *   eur:  { rate, source, fetchedAt },
 * }
 */

import { NextResponse } from "next/server";
import { getBcvRates } from "@/lib/bcv";

export const dynamic = "force-dynamic";

export async function GET() {
  const snap = await getBcvRates();
  const usd = snap.USD;
  const eur = snap.EUR;

  // Campos legacy (el wizard histórico leía data.rate = USD)
  const legacyRate = usd && usd.rate > 0 ? usd.rate : 0;
  const legacySource =
    usd?.source ||
    (eur?.source ? `${eur.source} (USD no disponible)` : "No disponible");

  return NextResponse.json(
    {
      // legacy
      rate: legacyRate,
      date: usd?.fetchedAt || eur?.fetchedAt || new Date().toISOString(),
      source: legacySource,
      // nuevas: ambas divisas
      rates: {
        USD: usd && usd.rate > 0 ? usd.rate : null,
        EUR: eur && eur.rate > 0 ? eur.rate : null,
      },
      usd: usd,
      eur: eur,
      timestamp: Date.now(),
    },
    { headers: { "Cache-Control": "no-store, must-revalidate" } }
  );
}
