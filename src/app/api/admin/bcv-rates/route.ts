/**
 * API: /api/admin/bcv-rates  (solo admin)
 *
 * Gestión de las tasas oficiales del BCV (respaldo manual del admin):
 *
 *  GET   → { rates: { USD: {...}, EUR: {...}, COP: {...} } }
 *  PUT   → body { currency: 'USD'|'EUR'|'COP', rate: number }  — fija la tasa a
 *          mano (source = 'manual'). Respaldo cuando la API externa falla
 *          o el organizador quiere una tasa especial.
 *  POST  → body { action: 'refresh', force?: boolean } — consulta las
 *          fuentes externas AHORA y guarda. force=true pisa también el
 *          respaldo manual.
 */

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  BCV_CURRENCIES,
  getBcvRates,
  refreshBcvRates,
  setManualRate,
  type BcvCurrency,
} from "@/lib/bcv";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;
  const snap = await getBcvRates();
  return NextResponse.json({ rates: snap, currencies: BCV_CURRENCIES });
}

export async function PUT(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;
  try {
    const body = await request.json();
    const currency = String(body?.currency || "").toUpperCase();
    if (!(BCV_CURRENCIES as readonly string[]).includes(currency)) {
      return NextResponse.json(
        { error: "Divisa inválida: usa USD, EUR o COP" },
        { status: 400 }
      );
    }
    const rate = Number(body?.rate);
    if (!Number.isFinite(rate) || rate <= 0 || rate > 100000) {
      return NextResponse.json(
        { error: "Tasa inválida: debe ser un número positivo" },
        { status: 400 }
      );
    }
    const saved = await setManualRate(currency as BcvCurrency, rate);
    return NextResponse.json({ ok: true, rate: saved });
  } catch (err) {
    return NextResponse.json(
      { error: "Error al guardar la tasa", detail: String(err).slice(0, 200) },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;
  try {
    const body = await request.json().catch(() => ({}));
    if (String(body?.action || "") !== "refresh") {
      return NextResponse.json(
        { error: "Acción no soportada (usa action='refresh')" },
        { status: 400 }
      );
    }
    const result = await refreshBcvRates({ force: body?.force === true });
    const snap = await getBcvRates();
    return NextResponse.json({
      ok: result.updated.length > 0,
      updated: result.updated,
      errors: result.errors,
      rates: snap,
    });
  } catch (err) {
    return NextResponse.json(
      { error: "Error al actualizar las tasas", detail: String(err).slice(0, 200) },
      { status: 500 }
    );
  }
}
