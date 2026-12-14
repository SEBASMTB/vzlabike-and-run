import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { translateTexts } from "@/lib/translate";

export const dynamic = "force-dynamic";

/**
 * POST /api/translate — traducción automática CACHEADA del contenido
 * redactado de los eventos (descripción/etapas/kit/premios/reglas/cronograma)
 * para la vista EN del detalle. Pública (la usa la página del evento en el
 * cliente), rate-limited por IP y con topes duros de tamaño.
 *
 * Body: { to?: "en", items: { [clave]: texto } }
 * Resp: { ok: true, out: { [clave]: textoTraducido | textoOriginal } }
 *
 * Garantías: los NOMBRES PROPIOS (Venezuela Bike and Run, Active Evolution,
 * MangoCenter, Divina Pastora…) se protegen ANTES de traducir (el servicio
 * recibe tokens [[n]] y jamás ve el nombre — «Divina Pastora» nunca sale como
 * «Divine Shepherdess») y se verifican tras traducir: cualquier campo que los
 * altere vuelve al original en español. Fallos de red → originales.
 * No toca pagos, bancos, tasas, dorsales ni correos: solo lectura pública.
 */

const MAX_ITEMS = 150;
const MAX_TOTAL_CHARS = 80_000;

export async function POST(request: NextRequest) {
  try {
    const limit = rateLimit(request, {
      windowMs: 60,
      maxRequests: 30,
      keyPrefix: "translate",
    });
    if (!limit.success) {
      return NextResponse.json(
        { error: "Too many requests" },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
      );
    }

    const body = (await request.json().catch(() => null)) as {
      to?: string;
      items?: Record<string, unknown>;
    } | null;

    const to = "en"; // destino fijo: la vista EN es el único consumidor hoy

    const items = body?.items;

    if (!items || typeof items !== "object" || Array.isArray(items)) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    // Sanitizado de entradas: solo strings, topes de cantidad y tamaño
    const clean: Record<string, string> = {};
    let total = 0;
    let count = 0;
    for (const [key, value] of Object.entries(items)) {
      if (typeof value !== "string") continue;
      if (key.length > 80) return NextResponse.json({ error: "Key too long" }, { status: 400 });
      if (count >= MAX_ITEMS || total + value.length > MAX_TOTAL_CHARS) break;
      clean[key] = value;
      count++;
      total += value.length;
    }

    if (count === 0) {
      return NextResponse.json({ ok: true, out: {} });
    }

    const result = await translateTexts(clean, to);
    return NextResponse.json({ ok: true, out: result.out });
  } catch (err) {
    console.error("[API translate] Error:", err);
    return NextResponse.json({ error: "Translation failed" }, { status: 500 });
  }
}
