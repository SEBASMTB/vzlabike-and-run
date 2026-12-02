/**
 * API: /api/cron/bcv-rates  (GET)
 *
 * Actualización DIARIA de las tasas oficiales del BCV (USD y EUR).
 * Vercel Cron la invoca una vez al día (ver `vercel.json`); también puede
 * invocarla cualquier cliente autorizado.
 *
 * SEGURIDAD (una de las dos):
 *  - Si CRON_SECRET está configurado: exige header
 *    `Authorization: Bearer <CRON_SECRET>` (Vercel lo envía solo).
 *  - Si NO está configurado: permite la llamada sin auth — el endpoint solo
 *    refresca datos públicos (las mismas tasas que sirve /api/bcv-rate) y el
 *    propio servicio limita la frecuencia de consultas externas.
 *
 * Respuesta: { ok, updated: ['USD','EUR'], rates: {...}, errors: [] }
 */

import { NextRequest, NextResponse } from "next/server";
import { refreshBcvRates, getBcvRates } from "@/lib/bcv";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = request.headers.get("authorization") || "";
    const bearer = auth.replace(/^Bearer\s+/i, "").trim();
    const querySecret = new URL(request.url).searchParams.get("secret") || "";
    if (bearer !== secret && querySecret !== secret) {
      return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    }
  }

  const result = await refreshBcvRates();
  const snap = await getBcvRates();

  return NextResponse.json({
    ok: result.updated.length > 0 || (!snap.USD && !snap.EUR),
    updated: result.updated,
    errors: result.errors,
    rates: {
      USD: snap.USD?.rate ?? null,
      EUR: snap.EUR?.rate ?? null,
    },
    sources: {
      USD: snap.USD?.source ?? null,
      EUR: snap.EUR?.source ?? null,
    },
    fetchedAt: {
      USD: snap.USD?.fetchedAt ?? null,
      EUR: snap.EUR?.fetchedAt ?? null,
    },
  });
}
