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
 * renombra ni elimina categorías y jamás toca categoryId ni las
 * inscripciones ya asignadas.
 *
 * Body: { ids: string[] } — IDs de categoría en el orden visual deseado
 * (de arriba hacia abajo). Las categorías del evento que no vengan en el
 * array conservan su orden relativo al final (desempate estable).
 *
 * OPCIÓN ADITIVA (2026-12-02) — asignación automática de lotes de dorsales:
 * Body puede incluir `lots?: Array<{ id: string; bibStart: number; bibEnd: number; kitCaja?: number | null }>.
 * Si viene, en la MISMA transacción del orden se actualiza SOLO bibStart/bibEnd
 * de cada categoría POR SU ID (validando: pertenecen al evento, enteros ≥ 1 y
 * bibEnd ≥ bibStart). Las entradas inválidas se ignoran. Las llamadas antiguas
 * que solo envían { ids } no cambian de comportamiento.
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

    // Lotes de dorsales opcional (asignación automática por bloques):
    // mismas garantías que el orden — solo IDs propios del evento y solo
    // los campos bibStart/bibEnd. Entradas inválidas → se ignoran.
    const lotsRaw: unknown = body?.lots;
    const cleanLotNumber = (v: unknown): number | null => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
    };
    const lotOps: ReturnType<typeof db.category.update>[] = [];
    if (Array.isArray(lotsRaw)) {
      for (const raw of lotsRaw) {
        const lot = raw as {
          id?: unknown;
          bibStart?: unknown;
          bibEnd?: unknown;
          kitCaja?: unknown;
        };
        const cid = lot?.id;
        const s = cleanLotNumber(lot?.bibStart);
        const e = cleanLotNumber(lot?.bibEnd);
        if (
          typeof cid === "string" &&
          owned.has(cid) &&
          s != null &&
          e != null &&
          e >= s
        ) {
          // kitCaja OPCIONAL dentro del mismo update atómico: la caja de
          // retiro ELEGIDA por el organizador (ordinal libre) viaja con el
          // lote — solo se toca si la entrada la trae explícitamente.
          // Mismas garantías: ID propio del evento y entero ≥ 1 o null.
          const hasKit = lot.kitCaja !== undefined;
          const k = hasKit ? cleanLotNumber(lot.kitCaja) : null;
          lotOps.push(
            db.category.update({
              where: { id: cid },
              data: {
                bibStart: s,
                bibEnd: e,
                ...(hasKit ? { kitCaja: k } : {}),
              },
            })
          );
        }
      }
    }

    const updated = await db.$transaction([
      ...finalOrder.map((categoryId, idx) =>
        db.category.update({
          where: { id: categoryId },
          data: { sortOrder: idx },
        })
      ),
      ...lotOps,
    ]);

    return NextResponse.json({
      updated: updated.length,
      order: finalOrder,
      lotsUpdated: lotOps.length,
    });
  } catch (error) {
    console.error("[API] Error reordering categories:", error);
    return NextResponse.json(
      { error: "Error al reordenar categorías" },
      { status: 500 }
    );
  }
}
