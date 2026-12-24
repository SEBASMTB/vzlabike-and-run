import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { registrarAccion } from "@/lib/audit";

/**
 * POST /api/admin/importaciones/eliminar — { batchId, eventId }
 *
 * ELIMINAR UN LOTE DEL HISTORIAL (limpiar la lista de «Importaciones
 * masivas») con AISLAMIENTO POR EVENTO y SIN tocar inscripciones:
 *
 *  Guardas (en orden, todas obligatorias):
 *   1. El lote DEBE pertenecer al evento ACTUAL del panel (batch.eventId ===
 *      eventId) — un lote de otro evento jamás se elimina desde aquí.
 *   2. El lote DEBE tener 0 inscripciones activas (ninguna fila de
 *      Registration apunta a este importBatchId). Si aún tiene filas, el
 *      organizador debe REVERTIRLO primero (eso borra las inscripciones del
 *      lote, libera dorsales y deja la tumba REVERTED) — eliminar la tumba
 *      NO borra datos.
 *   3. Solo se elimina la FILA DEL HISTORIAL (ImportBatch): jamás toca
 *      inscripciones manuales, del flujo público, de otros eventos ni de
 *      otros lotes — por diseño no puede: no ejecuta ningún delete de
 *      Registration.
 *
 * El panel pide confirmación antes de llamar (el API es la segunda barrera).
 */
export async function POST(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    const batchId = String(body?.batchId || "");
    const eventId = String(body?.eventId || "");
    if (!batchId) {
      return NextResponse.json({ error: "Falta el lote (batchId)" }, { status: 400 });
    }
    if (!eventId) {
      return NextResponse.json(
        { error: "Falta el evento actual (eventId) — selecciona el evento del lote" },
        { status: 400 }
      );
    }

    const batch = await db.importBatch.findUnique({ where: { id: batchId } });
    if (!batch) {
      return NextResponse.json({ error: "Lote no encontrado" }, { status: 404 });
    }

    // GUARD 1 · Aislamiento por evento: solo lotes del evento ACTUAL
    if (batch.eventId !== eventId) {
      return NextResponse.json(
        {
          error:
            "Este lote pertenece a OTRO evento — cámbiate al evento del lote en el selector para poder eliminarlo del historial",
        },
        { status: 409 }
      );
    }

    // GUARD 2 · 0 inscripciones activas: si aún tiene filas, revertir primero
    const activas = await db.registration.count({
      where: { importBatchId: batch.id },
    });
    if (activas > 0) {
      return NextResponse.json(
        {
          error: `El lote aún tiene ${activas} inscripción(es) activa(s) — reviértelo primero (eso elimina sus inscripciones y libera los dorsales); después podrás eliminar esta entrada del historial`,
        },
        { status: 409 }
      );
    }

    // Solo la fila del historial — ningún delete de Registration existe aquí
    await db.importBatch.delete({ where: { id: batch.id } });

    await registrarAccion({
      action: "lote_eliminado",
      entity: "ImportBatch",
      entityId: batch.id,
      eventId: batch.eventId,
      detail: {
        archivo: batch.filename || "",
        filasOriginales: batch.insertedRows,
        estadoAntes: batch.status,
      },
    });

    return NextResponse.json({ ok: true, deletedId: batch.id });
  } catch (err) {
    console.error("[API importaciones eliminar] Error:", err);
    return NextResponse.json(
      { error: "Error al eliminar el lote del historial" },
      { status: 500 }
    );
  }
}
