import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { normalizeBibStartImport } from "@/lib/import-parse";

/**
 * Lote/rango INICIAL de dorsales de las importaciones masivas, GUARDADO POR
 * EVENTO (Event.importBibStart): cada evento conserva y respeta su rango
 * configurado en todas sus cargas — sin ceros a la izquierda (se normaliza a
 * entero ≥ 1), sin saltos raros y sin huecos al revertir.
 *
 * GET  /api/admin/importaciones/config?eventId=… → { eventId, bibStart }
 *      bibStart null = sin lote configurado (automático).
 * POST /api/admin/importaciones/config { eventId, bibStart: number|string|null }
 *      bibStart null/vacío → limpia la configuración (vuelve a automático).
 */
export async function GET(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const eventId = request.nextUrl.searchParams.get("eventId") || "";
    if (!eventId) {
      return NextResponse.json({ error: "Falta el eventId" }, { status: 400 });
    }
    const event = await db.event.findUnique({
      where: { id: eventId },
      select: { id: true, importBibStart: true },
    });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }
    return NextResponse.json({
      eventId: event.id,
      bibStart: normalizeBibStartImport(event.importBibStart),
    });
  } catch (err) {
    console.error("[API importaciones config GET] Error:", err);
    return NextResponse.json(
      { error: "Error al leer la configuración del lote" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    const eventId = String(body?.eventId || "");
    if (!eventId) {
      return NextResponse.json({ error: "Falta el eventId" }, { status: 400 });
    }
    // undefined = no tocar; null/""/0/… = limpiar; número/string = normalizar
    const bibStart =
      body?.bibStart === undefined
        ? undefined
        : normalizeBibStartImport(body?.bibStart);

    const event = await db.event.findUnique({
      where: { id: eventId },
      select: { id: true },
    });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    await db.event.update({
      where: { id: eventId },
      data: { importBibStart: bibStart ?? null },
    });

    return NextResponse.json({ ok: true, eventId, bibStart: bibStart ?? null });
  } catch (err) {
    console.error("[API importaciones config POST] Error:", err);
    return NextResponse.json(
      { error: "Error al guardar la configuración del lote" },
      { status: 500 }
    );
  }
}
