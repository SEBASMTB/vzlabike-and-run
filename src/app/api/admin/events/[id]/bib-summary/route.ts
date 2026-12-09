import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

/**
 * GET /api/admin/events/[id]/bib-summary
 *
 * Resumen LIGERO de la ocupación real de dorsales del evento, para la
 * "Disposición de los lotes" del generador de categorías:
 * - taken:    todos los bibNumber ya tomados (asignados al aprobar y los
 *             reservados manualmente por el organizador)
 * - reserved: los números tomados por inscripciones aún PENDIENTES
 *             (reserva manual de números bajos pendiente de aprobación)
 *
 * Con estas dos listas el panel calcula por bloque/lote: asignados,
 * reservados y libres (el número real se asigna al aprobar).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;

    const rows = await db.registration.findMany({
      where: { eventId: id, bibNumber: { not: null } },
      select: { bibNumber: true, status: true },
    });

    const takenSet = new Set<number>();
    const reservedSet = new Set<number>();
    for (const r of rows) {
      const n = r.bibNumber as number;
      takenSet.add(n);
      if (String(r.status || "").toUpperCase() === "PENDING") {
        reservedSet.add(n);
      }
    }

    return NextResponse.json({
      taken: [...takenSet].sort((a, b) => a - b),
      reserved: [...reservedSet].sort((a, b) => a - b),
    });
  } catch (err) {
    console.error("[API admin events bib-summary] GET error:", err);
    return NextResponse.json(
      { error: "Error al obtener el resumen de dorsales" },
      { status: 500 }
    );
  }
}
