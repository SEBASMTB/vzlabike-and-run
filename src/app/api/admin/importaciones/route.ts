import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

/**
 * GET /api/admin/importaciones[?eventId=…]
 *
 * Historial de lotes de importación masiva del panel (más reciente primero).
 * Cada lote queda vinculado a su evento para poder revertirlo desde el
 * panel sin tocar la tabla general ni otros eventos/registros.
 */
export async function GET(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const eventId = request.nextUrl.searchParams.get("eventId") || "";
    const batches = await db.importBatch.findMany({
      where: eventId ? { eventId } : undefined,
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        event: { select: { id: true, title: true, slug: true } },
        _count: { select: { registrations: true } },
      },
    });

    return NextResponse.json({
      batches: batches.map((b) => ({
        id: b.id,
        eventId: b.eventId,
        eventTitle: b.event?.title || "",
        eventSlug: b.event?.slug || "",
        filename: b.filename,
        totalRows: b.totalRows,
        insertedRows: b.insertedRows,
        skippedRows: b.skippedRows,
        status: b.status,
        notes: b.notes,
        revertedAt: b.revertedAt,
        createdAt: b.createdAt,
        currentRows: b._count.registrations,
      })),
    });
  } catch (err) {
    console.error("[API importaciones GET] Error:", err);
    return NextResponse.json(
      { error: "Error al cargar el historial de importaciones" },
      { status: 500 }
    );
  }
}
