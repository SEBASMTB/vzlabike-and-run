import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

/**
 * POST /api/admin/events/[id]/categories/reorder
 *
 * Orden manual y persistente de la tabla de categorías del panel admin
 * (drag & drop y botones ↑/↓).
 *
 * SEGURIDAD DE DATOS — este endpoint SOLO actualiza la columna `sortOrder`
 * de cada categoría, buscándola POR SU ID dentro del evento. Nunca crea,
 * renombra ni elimina categorías, y jamás toca categoryId, los lotes de
 * dorsales (bibStart/bibEnd) ni las inscripciones ya asignadas.
 *
 * Body: { ids: string[] } — IDs de categoría en el orden visual deseado
 * (de arriba hacia abajo). Las categorías del evento que no vengan en el
 * array conservan su orden relativo al final (desempate estable).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id: eventId } = await params;
    const body = await request.json();
    const ids: unknown = body?.ids;

    if (!Array.isArray(ids) || ids.some((v) => typeof v !== "string")) {
      return NextResponse.json(
        { error: "Se requiere un array de IDs de categoría" },
        { status: 400 }
      );
    }

    const event = await db.event.findUnique({ where: { id: eventId } });
    if (!event) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    // Solo categorías que pertenecen al evento (protección contra IDs ajenos)
    const owned = new Set(
      (
        await db.category.findMany({
          where: { eventId },
          select: { id: true },
        })
      ).map((c) => c.id)
    );

    const orderedIds = (ids as string[]).filter((v) => owned.has(v));

    // Las que no vinieron en el payload quedan después, en su orden previo
    const rest = (
      await db.category.findMany({
        where: { eventId, id: { notIn: orderedIds.length ? orderedIds : [""] } },
        orderBy: [{ sortOrder: "asc" }, { gender: "asc" }, { minAge: "asc" }],
        select: { id: true },
      })
    ).map((c) => c.id);

    const finalOrder = [...orderedIds, ...rest];

    const updated = await db.$transaction(
      finalOrder.map((categoryId, idx) =>
        db.category.update({
          where: { id: categoryId },
          data: { sortOrder: idx },
        })
      )
    );

    return NextResponse.json({
      updated: updated.length,
      order: finalOrder,
    });
  } catch (error) {
    console.error("[API] Error reordering categories:", error);
    return NextResponse.json(
      { error: "Error al reordenar categorías" },
      { status: 500 }
    );
  }
}
