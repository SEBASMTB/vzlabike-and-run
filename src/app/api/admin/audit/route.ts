/**
 * GET /api/admin/audit — RASTRO DE ACCIONES DE ADMIN (solo lectura)
 *
 * Registros de auditoría más recientes primero. Filtros opcionales:
 *   - eventId   → solo las acciones de ese evento
 *   - action    → solo una acción (dorsal_manual, lote_revertido…)
 *   - limit     → máx. entradas (default 100, tope 500)
 *
 * La tabla es inmutable por diseño (solo INSERT desde registrarAccion);
 * esta ruta JAMÁS escribe ni borra.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get("eventId");
    const action = searchParams.get("action");
    const limit = Math.min(
      Math.max(parseInt(searchParams.get("limit") || "100", 10) || 100, 1),
      500
    );

    const where: Record<string, unknown> = {};
    if (eventId) where.eventId = eventId;
    if (action) where.action = action;

    const entries = await db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    // Nombres de eventos para pintar el selector del panel sin otra consulta
    const eventIds = [...new Set(entries.map((e) => e.eventId).filter(Boolean))] as string[];
    const events = eventIds.length
      ? await db.event.findMany({
          where: { id: { in: eventIds } },
          select: { id: true, title: true, slug: true },
        })
      : [];

    return NextResponse.json({
      entries: entries.map((e) => ({
        id: e.id,
        createdAt: e.createdAt,
        actor: e.actor,
        action: e.action,
        entity: e.entity,
        entityId: e.entityId,
        eventId: e.eventId,
        eventTitle:
          events.find((ev) => ev.id === e.eventId)?.title || null,
        detail: e.detail ? safeParse(e.detail) : null,
      })),
      total: entries.length,
    });
  } catch (err) {
    console.error("[API admin audit] Error:", err);
    return NextResponse.json(
      { error: "Error al consultar la auditoría", detail: String(err).substring(0, 200) },
      { status: 500 }
    );
  }
}

function safeParse(raw: string): Record<string, unknown> | null {
  try {
    return JSON.parse(raw);
  } catch {
    return { texto: raw };
  }
}
