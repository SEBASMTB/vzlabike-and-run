import { db, getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { registrarAccion } from "@/lib/audit";

/**
 * API: /api/admin/cotizaciones  (protegida — requireAuth)
 *
 * Panel de solicitudes de presupuesto («Contacto» + wizard «Cotiza tu
 * Evento») — la ALERTA limpia que pide el organizador:
 *  - GET  → lista de solicitudes (más nuevas primero) + `unread` (badge del
 *    sidebar). `?resumen=1` devuelve SOLO { unread } para el badge (barato).
 *  - POST → { id, action } con action = "read" | "unread" | "delete".
 *    El borrado queda en el AUDIT LOG (una fila por solicitud eliminada con
 *    su contenido) — las lecturas no ensucian el log.
 *
 * SOLO LEE/ACTUALIZA QuoteRequest — jamás toca eventos, inscripciones ni
 * pagos. El flujo de contacto y /api/cotizar quedan intactos.
 */

export async function GET(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    await getDb();
    const url = new URL(request.url);
    const soloResumen = url.searchParams.get("resumen") === "1";

    // Badge del sidebar: SOLO el contador de sin leer (barato y sin datos)
    if (soloResumen) {
      const unread = await db.quoteRequest.count({ where: { isRead: false } });
      return NextResponse.json({ unread });
    }

    const rows = await db.quoteRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 300,
    });

    return NextResponse.json({
      total: rows.length,
      unread: rows.filter((r) => !r.isRead).length,
      solicitudes: rows.map((r) => ({
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        name: r.name,
        email: r.email,
        phone: r.phone,
        asunto: r.asunto,
        message: r.message,
        // Campos del formulario de contacto (comerciales)
        cedula: r.cedula,
        rifEmpresa: r.rifEmpresa,
        fechaEstimada: r.fechaEstimada,
        ciudad: r.ciudad,
        disciplina: r.disciplina,
        cantidadAtletas: r.cantidadAtletas,
        eventoSlug: r.eventoSlug,
        eventoNombre: r.eventoNombre,
        // Campos del wizard «Cotiza tu Evento» (aditivos)
        recorrido: r.recorrido,
        chips: r.chips,
        extras: r.extras,
        // Estado
        isRead: r.isRead,
        emailStatus: r.emailStatus,
        emailError: r.emailError,
      })),
    });
  } catch (err) {
    console.error("[API admin cotizaciones] GET error:", err);
    return NextResponse.json(
      { error: "Error al cargar las cotizaciones" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    await getDb();
    const body = await request.json().catch(() => null);
    const id = String(body?.id || "");
    const action = String(body?.action || "");

    if (!id) {
      return NextResponse.json({ error: "Falta el id" }, { status: 400 });
    }
    const row = await db.quoteRequest.findUnique({ where: { id } });
    if (!row) {
      return NextResponse.json(
        { error: "La solicitud no existe" },
        { status: 404 }
      );
    }

    if (action === "read" || action === "unread") {
      await db.quoteRequest.update({
        where: { id },
        data: { isRead: action === "read" },
      });
      return NextResponse.json({ ok: true, isRead: action === "read" });
    }

    if (action === "delete") {
      await db.quoteRequest.delete({ where: { id } });
      // El borrado queda registrado en el audit log (inmutable) con el
      // contenido de la solicitud eliminada — trazabilidad total.
      await registrarAccion({
        action: "cotizacion_eliminada",
        entity: "QuoteRequest",
        entityId: id,
        detail: {
          nombre: row.name,
          correo: row.email,
          asunto: row.asunto,
          fecha: row.createdAt.toISOString(),
          mensaje: String(row.message || "").slice(0, 400),
        },
      });
      return NextResponse.json({ ok: true, deleted: id });
    }

    return NextResponse.json({ error: "Acción no válida" }, { status: 400 });
  } catch (err) {
    console.error("[API admin cotizaciones] POST error:", err);
    return NextResponse.json(
      { error: "Error al procesar la solicitud" },
      { status: 500 }
    );
  }
}
