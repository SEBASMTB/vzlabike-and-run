import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  auditarCategorias,
  type CategoriaAuditLite,
  type FilaAuditoria,
} from "@/lib/bib-auditoria";

/**
 * GET /api/admin/importaciones/auditoria?eventId=…[&batchId=…]
 *
 * VISTA DE AUDITORÍA POR CATEGORÍA dentro de cada lote/evento (flujo 2 pasos
 * de cargas masivas / lotes preestablecidos). Resumen DINÁMICO según las
 * categorías configuradas en el panel de ESE evento:
 *  - rango preestablecido (Category.bibStart–bibEnd)
 *  - total de inscritos y dorsales (asignados / sin dorsal)
 *  - estado del dorsal (BORRADOR en revisión / BIB_APROBADO / flujo normal)
 *  - estado del correo (PENDIENTE / ENVIADO / ERROR / SIN_CORREO)
 *  - alertas automáticas: dorsal duplicado, fuera de rango, edad
 *    inconsistente por año calendario, correo inválido
 *
 * Con batchId filtra SOLO las filas de ese lote; sin él audita el evento
 * completo (todas las categorías con todas sus inscripciones activas).
 * SOLO LECTURA: jamás muta inscripciones ni estados.
 *
 * Devuelve además la lista de lotes del evento para el filtro del panel.
 */
export async function GET(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const url = new URL(request.url);
    const eventId = String(url.searchParams.get("eventId") || "");
    const batchId = String(url.searchParams.get("batchId") || "");
    if (!eventId) {
      return NextResponse.json({ error: "Falta el evento (eventId)" }, { status: 400 });
    }

    const [event, categories, batches] = await Promise.all([
      db.event.findUnique({
        where: { id: eventId },
        select: { id: true, title: true, date: true, ageCalcMode: true },
      }),
      db.category.findMany({
        where: { eventId },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          minAge: true,
          maxAge: true,
          gender: true,
          distanceId: true,
          bibStart: true,
          bibEnd: true,
          isDiscapacidad: true,
        },
      }),
      db.importBatch.findMany({
        where: { eventId },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          filename: true,
          createdAt: true,
          status: true,
          insertedRows: true,
          skippedRows: true,
          holdReview: true,
        },
      }),
    ]);

    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    const regs = await db.registration.findMany({
      where: {
        eventId,
        ...(batchId ? { importBatchId: batchId } : {}),
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        dateOfBirth: true,
        gender: true,
        bibNumber: true,
        categoryId: true,
        category: true,
        status: true,
        bibStatus: true,
        notificationStatus: true,
        importBatchId: true,
      },
    });

    const filas: FilaAuditoria[] = regs.map((r) => ({
      id: r.id,
      firstName: r.firstName || "",
      lastName: r.lastName || "",
      email: r.email || "",
      dateOfBirth: r.dateOfBirth || "",
      gender: r.gender || "",
      bibNumber: typeof r.bibNumber === "number" ? r.bibNumber : null,
      categoryId: r.categoryId || null,
      category: r.category || "",
      status: String(r.status || "").toUpperCase(),
      bibStatus: String(r.bibStatus || "").toUpperCase(),
      notificationStatus: String(r.notificationStatus || "").toUpperCase(),
      importBatchId: r.importBatchId || null,
    }));

    const categoriasLite: CategoriaAuditLite[] = categories.map((c) => ({
      id: c.id,
      name: c.name,
      minAge: c.minAge,
      maxAge: c.maxAge,
      gender: c.gender || "",
      distanceId: c.distanceId || null,
      bibStart: typeof c.bibStart === "number" ? c.bibStart : null,
      bibEnd: typeof c.bibEnd === "number" ? c.bibEnd : null,
      isDiscapacidad: c.isDiscapacidad === true,
    }));

    const auditoria = auditarCategorias(filas, categoriasLite, {
      eventDate: event.date,
      ageCalcMode: event.ageCalcMode,
    });

    const lote = batchId
      ? batches.find((b) => b.id === batchId) || null
      : null;

    return NextResponse.json({
      event: {
        id: event.id,
        title: event.title,
        date: event.date,
        ageCalcMode: event.ageCalcMode,
      },
      lote,
      lotes: batches,
      ...auditoria,
      generadoAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[API importaciones auditoria] Error:", err);
    return NextResponse.json(
      { error: "Error al calcular la auditoría del evento" },
      { status: 500 }
    );
  }
}
