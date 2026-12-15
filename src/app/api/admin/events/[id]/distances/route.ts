import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { validateDistancesPayload, computeTakenByDistance } from "@/lib/distances";

/**
 * GET /api/admin/events/[id]/distances
 *
 * Lectura SIMPLE de las PESTAÑAS DE DISTANCIA/MODALIDAD del evento (las
 * mismas que el organizador crea y edita aquí con el POST de abajo).
 * Alimenta el filtro y el orden "Por modalidad" del Listado de inscritos
 * del panel: si el evento tiene distintas distancias o modalidades, el
 * listado se puede filtrar/ordenar por cada una, SIEMPRE sincronizado con
 * lo configurado en el evento.
 *
 * Solo consulta: no altera pestañas, precios, cupos ni nada del flujo.
 * Respuesta: { distances: [{ id, label, modalidad, active, sortOrder }] }
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id: eventId } = await params;

    const event = await db.event.findUnique({
      where: { id: eventId },
      select: { id: true },
    });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    const rows = await db.eventDistance.findMany({
      where: { eventId },
      orderBy: [{ sortOrder: "asc" }],
      select: {
        id: true,
        label: true,
        modalidad: true,
        sortOrder: true,
        active: true,
      },
    });

    return NextResponse.json({
      distances: rows.map((d) => ({
        id: d.id,
        label: d.label,
        modalidad: d.modalidad || "",
        active: d.active,
        sortOrder: d.sortOrder,
      })),
    });
  } catch (error) {
    console.error("[API distances] GET error:", error);
    return NextResponse.json(
      { error: "Error al obtener las distancias" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/events/[id]/distances
 *
 * Guarda las PESTAÑAS DE DISTANCIA del evento (módulo definitivo de
 * creación/edición). SEGURIDAD DE DATOS:
 *
 *  - UPSERT POR ID: las filas con `id` propia del evento se ACTUALIZAN
 *    conservando su ID; las que llegan sin id se CREAN. Nunca se tocan
 *    inscripciones ni categorías.
 *  - BORRADO PROTEGIDO: solo se elimina lo que venga explícitamente en
 *    `deleteIds`, y únicamente si la distancia NO tiene inscripciones
 *    asociadas (directas o vía sus categorías). Si tiene, se conserva y
 *    se reporta en `keptWithRegistrations` — jamás se pierde un registro.
 *  - Las categorías que apuntaban a una distancia eliminada quedan con
 *    distanceId NULL (vuelven al modo general) — no se borran.
 *
 * Body: {
 *   distances: Array<{ id?, tempKey?, label, distanceKm?, isRecreativa?,
 *                      maxParticipants?, price?, priceBs?, active?, sortOrder?,
 *                      discapacidadEnabled?, bibBlockSize? }>,
 *   deleteIds?: string[]
 * }
 * Respuesta: { distances: [{ id, tempKey, label, ... }], deleted: number,
 *              keptWithRegistrations: string[] }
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

    const event = await db.event.findUnique({ where: { id: eventId } });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    const validation = validateDistancesPayload(body?.distances);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    const rows = validation.rows || [];

    // IDs actuales del evento (protección contra ids ajenos)
    const existing = await db.eventDistance.findMany({ where: { eventId } });
    const ownedIds = new Set(existing.map((d) => d.id));
    // Valor guardado del toggle Discapacidad por distancia: si un cliente viejo
    // (JS en caché) no envía el campo, se CONSERVA el actual en vez de apagarlo.
    const savedDiscapacidad = new Map(
      existing.map((d) => [d.id, d.discapacidadEnabled === true])
    );

    const deleteIds: string[] = Array.isArray(body?.deleteIds)
      ? (body.deleteIds as unknown[]).filter(
          (v): v is string => typeof v === "string" && ownedIds.has(v)
        )
      : [];

    // ── Borrado protegido: solo distancias SIN inscripciones ──
    const keptWithRegistrations: string[] = [];
    let deleted = 0;
    if (deleteIds.length > 0) {
      const [categories, regs] = await Promise.all([
        db.category.findMany({
          where: { eventId, distanceId: { in: deleteIds } },
          select: { id: true, distanceId: true },
        }),
        db.registration.findMany({
          where: { eventId },
          select: { distanceId: true, categoryId: true },
        }),
      ]);
      const taken = computeTakenByDistance(regs, categories, deleteIds);
      const deletable: string[] = [];
      for (const distId of deleteIds) {
        if ((taken.get(distId) || 0) > 0) {
          keptWithRegistrations.push(distId);
        } else {
          deletable.push(distId);
        }
      }
      if (deletable.length > 0) {
        // Las categorías vuelven al modo general (no se pierden)
        await db.category.updateMany({
          where: { eventId, distanceId: { in: deletable } },
          data: { distanceId: null },
        });
        deleted = await db.eventDistance
          .deleteMany({ where: { eventId, id: { in: deletable } } })
          .then((r) => r.count);
      }
    }

    // ── Upsert en transacción (orden = sortOrder del payload) ──
    const payloadRows = Array.isArray(body?.distances)
      ? (body.distances as Array<Record<string, unknown>>)
      : [];
    const safeEventId = eventId.replace(/'/g, "''");

    const saved = await db.$transaction(async (tx) => {
      const out: Array<Record<string, unknown>> = [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const raw = payloadRows[i] || {};
        const data = {
          label: row.label,
          // Modalidad/disciplina libre de la pestaña (Triatlón, Duatlón…)
          modalidad: row.modalidad,
          distanceKm: row.distanceKm,
          isRecreativa: row.isRecreativa,
          maxParticipants: row.maxParticipants,
          price: row.price,
          priceBs: row.priceBs,
          active: row.active,
          currency: row.currency, // '' = hereda la moneda del evento
          // Tamaño de bloque/lote de dorsales de la pestaña (null = hereda
          // el tamaño global Event.bibBoxSize)
          bibBlockSize: row.bibBlockSize,
          sortOrder: i,
        };
        const rawId = typeof raw.id === "string" ? raw.id : null;
        const tempKey = typeof raw.tempKey === "string" ? raw.tempKey : null;

        if (rawId && ownedIds.has(rawId)) {
          // Discapacidad: ausente en el payload (cliente viejo) → se conserva
          const discapacidadEnabled =
            raw.discapacidadEnabled === undefined
              ? savedDiscapacidad.get(rawId) === true
              : row.discapacidadEnabled;
          const updated = await tx.eventDistance.update({
            where: { id: rawId },
            data: { ...data, discapacidadEnabled },
          });
          out.push({ ...serializeDistance(updated), tempKey });
        } else {
          const created = await tx.eventDistance.create({
            data: { eventId, ...data, discapacidadEnabled: row.discapacidadEnabled },
          });
          out.push({ ...serializeDistance(created), tempKey });
        }
      }

      return out;
    });

    // Mantener los sortOrder de distancias fuera del payload detrás de las nuevas
    if (saved.length > 0) {
      const savedIdList = saved
        .map((s) => `'${String((s as { id: string }).id).replace(/'/g, "''")}'`)
        .join(", ");
      await db
        .$executeRawUnsafe(
          `UPDATE "EventDistance" SET "sortOrder" = ${rows.length} WHERE "eventId" = '${safeEventId}' AND "sortOrder" >= ${rows.length} AND "id" NOT IN (${savedIdList})`
        )
        .catch(() => {});
    }

    return NextResponse.json(
      {
        distances: saved,
        deleted,
        keptWithRegistrations,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[API distances] Error:", error);
    return NextResponse.json(
      { error: "Error al guardar las distancias", detail: String(error).slice(0, 200) },
      { status: 500 }
    );
  }
}

function serializeDistance(d: {
  id: string;
  label: string;
  modalidad?: string | null;
  distanceKm: number | null;
  isRecreativa: boolean;
  maxParticipants: number;
  price: number;
  priceBs: number;
  active: boolean;
  sortOrder: number;
  currency?: string | null;
  discapacidadEnabled?: boolean | null;
  bibBlockSize?: number | null;
}) {
  return {
    id: d.id,
    label: d.label,
    // Modalidad/disciplina de la pestaña (vacío = la del evento)
    modalidad: d.modalidad || "",
    distanceKm: d.distanceKm,
    isRecreativa: d.isRecreativa,
    maxParticipants: d.maxParticipants,
    price: d.price,
    priceBs: d.priceBs,
    active: d.active,
    sortOrder: d.sortOrder,
    currency: d.currency || "", // '' = hereda la moneda del evento
    // Categoría Discapacidad habilitada en esta pestaña
    discapacidad: d.discapacidadEnabled === true,
    // Tamaño de bloque/lote de dorsales de la pestaña (null = hereda global)
    bibBlockSize: d.bibBlockSize ?? null,
  };
}
