import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  esDataUrl,
  guardarComprobante,
  listarComprobantes,
  modoAlmacenamiento,
  prefijoComprobantes,
  urlPerteneceAEvento,
  eliminarComprobantes,
} from "@/lib/comprobante-storage";

export const maxDuration = 60;

/**
 * GET /api/admin/events/[id]/comprobantes
 *
 * ESTADO del almacenamiento de comprobantes del evento (para la sección
 * «Comprobantes de pago» del editor):
 * - modo:         blob | memoria(E2E) | inline (storage sin configurar)
 * - conArchivo:   filas con archivo en el storage (URL del prefijo)
 * - legacyBase64: filas que TODAVÍA guardan la imagen en base64 dentro de
 *                 la BD (legado anterior al storage) — migrables
 * - archivados:   filas cuyo comprobante ya fue eliminado por la limpieza
 * - bytesLegacy:  tamaño aproximado que ocupa el base64 legado en la BD
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;

    const event = await db.event.findUnique({ where: { id }, select: { id: true, title: true } });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    const filas = await db.registration.findMany({
      where: { eventId: id, paymentProofUrl: { not: null } },
      select: { paymentProofUrl: true, proofArchived: true },
    });

    let conArchivo = 0;
    let legacyBase64 = 0;
    let archivados = 0;
    let bytesLegacy = 0;
    for (const f of filas) {
      const url = f.paymentProofUrl || "";
      if (f.proofArchived) archivados += 1;
      if (esDataUrl(url)) {
        legacyBase64 += 1;
        if (!f.proofArchived) bytesLegacy += Math.round((url.length * 3) / 4);
      } else if (urlPerteneceAEvento(url, id) && !f.proofArchived) {
        // Archivo vivo en el storage de este evento (las archivadas conservan
        // la URL como rastro de auditoría pero su ARCHIVO ya fue borrado)
        conArchivo += 1;
      }
    }

    return NextResponse.json({
      modo: modoAlmacenamiento(),
      prefijo: prefijoComprobantes(id),
      conArchivo,
      legacyBase64,
      archivados,
      bytesLegacy,
      total: filas.length,
    });
  } catch (err) {
    console.error("[API admin comprobantes GET] Error:", err);
    return NextResponse.json(
      { error: "Error al consultar el estado de los comprobantes" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/events/[id]/comprobantes  — dos acciones según `action`:
 *
 * action=limpiar («Eliminar comprobantes de este evento»):
 *  1. borra FÍSICAMENTE todos los archivos en /comprobantes/{eventId}/ del
 *     storage (Vercel Blob list+del con el prefijo del evento);
 *  2. ARCHIVA las filas del evento (proofArchived=1) y LIBERA el espacio
 *     legado poniendo paymentProofUrl=NULL en las que aún guardaban base64;
 *  3. NUNCA toca registros de atletas, referencias, montos, métodos ni el
 *     estado de verificación (APPROVED/PENDING/REJECTED intactos).
 *    Idempotente: una segunda pasada reporta 0.
 *
 * action=migrar: mueve el base64 legado de ESTE evento al storage
 *  (/comprobantes/{eventId}/) y actualiza las filas con la URL — requiere
 *  storage configurado (400 con mensaje claro si no).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const action = String((body as { action?: string }).action || "limpiar");

    const event = await db.event.findUnique({ where: { id }, select: { id: true, title: true } });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    const modo = modoAlmacenamiento();

    if (action === "migrar") {
      if (modo === "inline") {
        return NextResponse.json(
          {
            error:
              "Almacenamiento de archivos no configurado: conecta Vercel Blob (BLOB_READ_WRITE_TOKEN) y reintenta. Mientras tanto no se movió nada.",
          },
          { status: 400 }
        );
      }
      const filas = await db.registration.findMany({
        where: { eventId: id, paymentProofUrl: { not: null }, proofArchived: false },
        select: { id: true, paymentProofUrl: true },
      });
      let migradas = 0;
      let bytesLiberados = 0;
      let errores = 0;
      for (const fila of filas) {
        const url = fila.paymentProofUrl || "";
        if (!esDataUrl(url)) continue;
        const guardado = await guardarComprobante(id, url);
        if (guardado.almacenamiento === "inline") {
          errores += 1;
          continue;
        }
        await db.registration.update({
          where: { id: fila.id },
          data: { paymentProofUrl: guardado.url },
        });
        bytesLiberados += Math.round((url.length * 3) / 4);
        migradas += 1;
      }
      return NextResponse.json({
        ok: true,
        action: "migrar",
        migradas,
        errores,
        bytesLiberados,
        modo,
      });
    }

    // ── action=limpiar (por defecto) ──
    // 1) archivos físicos del storage en la carpeta del evento
    const { urls } = await listarComprobantes(id);
    const archivosBorrados = await eliminarComprobantes(urls);

    // 2) filas del evento: archivar TODAS las que tenían comprobante y
    //    liberar el base64 legado (espacio en la BD)
    const filas = await db.registration.findMany({
      where: { eventId: id, paymentProofUrl: { not: null }, proofArchived: false },
      select: { id: true, paymentProofUrl: true },
    });
    let filasArchivadas = 0;
    for (const fila of filas) {
      const url = fila.paymentProofUrl || "";
      const esDeEsteEvento = urlPerteneceAEvento(url, id) || esDataUrl(url);
      if (!esDeEsteEvento) continue;
      await db.registration.update({
        where: { id: fila.id },
        data: {
          proofArchived: true,
          // El base64 legado se LIBERA de la BD (nunca debe vivir ahí);
          // la URL del storage se conserva como rastro de auditoría.
          paymentProofUrl: esDataUrl(url) ? null : url,
        },
      });
      filasArchivadas += 1;
    }

    return NextResponse.json({
      ok: true,
      action: "limpiar",
      archivosBorrados,
      filasArchivadas,
      modo,
    });
  } catch (err) {
    console.error("[API admin comprobantes POST] Error:", err);
    return NextResponse.json(
      { error: "Error al procesar los comprobantes del evento" },
      { status: 500 }
    );
  }
}
