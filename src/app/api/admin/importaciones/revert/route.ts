import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { registrarAccion } from "@/lib/audit";

/**
 * POST /api/admin/importaciones/revert  — { batchId }
 *
 * REVERSIÓN SEGURA del lote importado: borra ÚNICAMENTE las inscripciones
 * con importBatchId = lote (las que creó ESA carga del archivo), libera sus
 * dorsales (la numeración se calcula sobre las filas vivas: al borrar el
 * lote los números quedan libres otra vez) y deja la tumba histórica del
 * lote con status REVERTED. JAMÁS borra inscripciones manuales, del flujo
 * público, de otros eventos ni de otros lotes.
 */
export async function POST(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    const batchId = String(body?.batchId || "");
    if (!batchId) {
      return NextResponse.json({ error: "Falta el lote (batchId)" }, { status: 400 });
    }

    const batch = await db.importBatch.findUnique({ where: { id: batchId } });
    if (!batch) {
      return NextResponse.json({ error: "Lote no encontrado" }, { status: 404 });
    }
    if (batch.status !== "APPLIED") {
      return NextResponse.json(
        { error: "Este lote ya fue revertido" },
        { status: 409 }
      );
    }

    // Solo las filas de ESTE lote (índice Registration.importBatchId)
    const deleted = await db.registration.deleteMany({
      where: { importBatchId: batch.id },
    });

    const now = new Date();
    // Hora de VENEZUELA explícita: el server/serverless corre en UTC y
    // toLocaleString("es-VE") sin timeZone imprimía la hora UTC (desfase de
    // 4 h) en la etiqueta REVERTIDO del historial — corregido: siempre se
    // formatea en America/Caracas.
    const fechaVE = now.toLocaleString("es-VE", { timeZone: "America/Caracas" });
    await db.importBatch.update({
      where: { id: batch.id },
      data: {
        status: "REVERTED",
        revertedAt: now,
        notes: `${batch.notes ? batch.notes + " | " : ""}REVERTIDO ${fechaVE} (hora Venezuela): ${deleted.count} inscripciones eliminadas (dorsales liberados).`,
      },
    });

    await registrarAccion({
      action: "lote_revertido",
      entity: "ImportBatch",
      entityId: batch.id,
      eventId: batch.eventId,
      detail: {
        archivo: batch.filename || "",
        inscripcionesEliminadas: deleted.count,
        fechaVE,
      },
    });

    return NextResponse.json({ ok: true, reverted: deleted.count });
  } catch (err) {
    console.error("[API importaciones revert] Error:", err);
    return NextResponse.json(
      { error: "Error al revertir el lote" },
      { status: 500 }
    );
  }
}
