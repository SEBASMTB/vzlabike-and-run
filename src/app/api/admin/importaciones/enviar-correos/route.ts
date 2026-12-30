import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { correoValido } from "@/lib/bib-auditoria";

/**
 * GET /api/admin/importaciones/enviar-correos?eventId=…[&batchId=…][&categoryId=…]
 *
 * SELECCIÓN para el PASO EXPLÍCITO de «Enviar correos» del flujo 2 pasos
 * (cargas masivas / lotes preestablecidos). NO envía nada: devuelve el
 * CONTEO EXACTO para la confirmación del panel y la lista de ids que la UI
 * manda al remitente EXISTENTE (/api/admin/registrations/notificar-bulk,
 * bloques de 5 con pausa anti rate-limit de Resend).
 *
 * Reglas de selección (idempotencia y blindaje):
 *  - SOLO filas activas (status ≠ REJECTED) del evento (+lote/categoría).
 *  - EXCLUYE ya ENVIADOS: jamás se reenvía a quien ya recibió su correo
 *    (doble protección: aquí y en enviarNotificacionRegistro → alreadySent).
 *  - EXCLUYE los BORRADOR: en el flujo 2 pasos su correo queda RETENIDO
 *    hasta que el organizador apruebe sus dorsales (bibStatus='BIB_APROBADO').
 *  - EXCLUYE sin correo válido (@): nunca entran a la cola de envío.
 *  - Las filas con ERROR previo SÍ vuelven a entrar (reintentar solo
 *    fallidos) — el estado por fila (notificationSentAt/notificationError)
 *    queda actualizado por el remitente.
 *
 * Respuesta: { ids, total, yaEnviados, retenidos, sinCorreo, erroresPrevios }
 */
export async function GET(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const url = new URL(request.url);
    const eventId = String(url.searchParams.get("eventId") || "");
    const batchId = String(url.searchParams.get("batchId") || "");
    const categoryId = String(url.searchParams.get("categoryId") || "");
    if (!eventId) {
      return NextResponse.json({ error: "Falta el evento (eventId)" }, { status: 400 });
    }

    const event = await db.event.findUnique({
      where: { id: eventId },
      select: { id: true, title: true },
    });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    const regs = await db.registration.findMany({
      where: {
        eventId,
        ...(batchId ? { importBatchId: batchId } : {}),
        ...(categoryId ? { categoryId } : {}),
        status: { not: "REJECTED" },
      },
      select: {
        id: true,
        email: true,
        notificationStatus: true,
        bibStatus: true,
      },
    });

    const ids: string[] = [];
    let yaEnviados = 0;
    let retenidos = 0;
    let sinCorreo = 0;
    let erroresPrevios = 0;

    for (const r of regs) {
      const st = String(r.notificationStatus || "").toUpperCase();
      const bibSt = String(r.bibStatus || "").toUpperCase();
      if (st === "ENVIADO") {
        yaEnviados++;
        continue;
      }
      if (bibSt === "BORRADOR") {
        retenidos++;
        continue;
      }
      if (!correoValido(r.email || "")) {
        sinCorreo++;
        continue;
      }
      if (st === "ERROR") erroresPrevios++;
      ids.push(r.id);
    }

    return NextResponse.json({
      event: { id: event.id, title: event.title },
      alcance: regs.length,
      ids,
      total: ids.length,
      yaEnviados,
      retenidos,
      sinCorreo,
      erroresPrevios,
    });
  } catch (err) {
    console.error("[API importaciones enviar-correos] Error:", err);
    return NextResponse.json(
      { error: "Error al preparar el envío de correos" },
      { status: 500 }
    );
  }
}
