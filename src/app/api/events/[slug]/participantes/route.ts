/**
 * GET /api/events/[slug]/participantes
 *
 * Lista pública de participantes inscritos de un evento (para publicar).
 * Devuelve SOLO datos aptos para publicación: dorsal, nombre, categoría,
 * equipo, estado/provincia, ciudad y estado de la inscripción.
 * Nunca expone cédula, email, teléfono ni datos de contacto de emergencia.
 * Oculta las inscripciones REJECTED (no publicables) y ordena por dorsal.
 *
 * Nunca cachear: los dorsales cambian al aprobar inscripciones en el admin.
 */
export const dynamic = "force-dynamic";

import { db } from "@/lib/db";
import { quotaWhere } from "@/lib/quotas";
import { NextRequest, NextResponse } from "next/server";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;

    const event = await db.event.findUnique({
      where: { slug },
      select: {
        id: true,
        title: true,
        slug: true,
        date: true,
        location: true,
        distance: true,
        maxParticipants: true,
        status: true,
        // Interruptores/números «al público» configurados en el panel: la
        // tarjeta de cupos de ESTA página lee EXACTAMENTE la misma
        // configuración que la tarjeta del evento (showQuotaBar gobierna la
        // visibilidad; publicSpotsRemaining/publicSpotsMax son los números
        // «de vitrina» editables a mano, NULL = mostrar los reales).
        showQuotaBar: true,
        publicSpotsRemaining: true,
        publicSpotsMax: true,
        // Interruptor del organizador: ocultar la lista pública de inscritos
        // (el enlace «Ver lista de inscritos» desaparece de la ficha y esta
        // API responde 403). La vista de administrador NUNCA se afecta (el
        // panel lee la BD directamente por otra ruta). null/true = visible.
        showParticipantsList: true,
      },
    });

    if (!event) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    // ── Lista OCULTADA por el organizador (showParticipantsList = false) ──
    // El interruptor del panel no solo esconde el enlace en la ficha: la
    // lista deja de servirse por completo (nadie la abre por URL directa).
    // Prisma devuelve el BOOLEAN tipado (true/false); se acepta también la
    // forma numérica por robustez ante lecturas raw (SQLite 0/1).
    const listaVisible = (event.showParticipantsList as unknown) !== false;
    if (!listaVisible) {
      return NextResponse.json(
        { error: "La lista de inscritos de este evento no está disponible." },
        { status: 403 }
      );
    }

    // Solo inscripciones publicables (pendientes y aprobadas)
    const regs = await db.registration.findMany({
      where: {
        eventId: event.id,
        status: { in: ["PENDING", "APPROVED", "pending", "approved", "confirmed"] },
      },
      select: {
        id: true,
        bibNumber: true,
        bibBoxLabel: true,
        firstName: true,
        lastName: true,
        category: true,
        categoryId: true,
        team: true,
        club: true,
        estado: true,
        ciudad: true,
        status: true,
        createdAt: true,
      },
    });

    // Resolver nombres de categoría en BD en una sola consulta
    let catNames = new Map<string, string>();
    try {
      const cats = await db.category.findMany({
        where: { eventId: event.id },
        select: { id: true, name: true },
      });
      catNames = new Map(cats.map((c) => [c.id, c.name]));
    } catch {
      // fallback: usar el nombre legacy en texto
    }

    const statusLabel = (s: string): string => {
      const n = String(s || "").toUpperCase();
      if (n === "APPROVED" || n === "CONFIRMED") return "CONFIRMADO";
      return "PENDIENTE";
    };

    const participants = regs
      .map((r) => ({
        bib: r.bibNumber,
        caja: r.bibBoxLabel || "",
        firstName: r.firstName || "",
        lastName: r.lastName || "",
        category: (r.categoryId && catNames.get(r.categoryId)) || r.category || "",
        team: r.team || r.club || "",
        estado: r.estado || "",
        ciudad: r.ciudad || "",
        status: statusLabel(r.status),
        createdAt: r.createdAt,
      }))
      .sort((a, b) => {
        // Con dorsal primero (asc); sin dorsal al final por fecha de inscripción
        if (a.bib != null && b.bib != null) return a.bib - b.bib;
        if (a.bib != null) return -1;
        if (b.bib != null) return 1;
        return (
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
      })
      .map(({ createdAt: _createdAt, ...rest }) => rest);

    const confirmed = participants.filter((p) => p.status === "CONFIRMADO").length;

    // ── CUPOS AL PÚBLICO: MISMO estado y MISMO valor que la tarjeta ──
    // La tarjeta del evento muestra la barra/contador gobernada por
    // showQuotaBar con los números «de vitrina» (publicSpotsRemaining /
    // publicSpotsMax) o los reales si el organizador no fija ninguno. El
    // recuadro de cupos de la lista de inscritos lee EXACTAMENTE la misma
    // configuración del admin (mismo estado, mismo número) — y cuando el
    // organizador apaga el contador, el cliente esconde aquí la tarjeta
    // «Cupos libres» y el bloque «Quedan N cupos disponibles».
    // El conteo REAL (quotaTaken/maxParticipants) queda INTACTO para el
    // admin y el cronometraje (Chrone Score / RACE RESULT 14).
    const showQuotaBar = (event.showQuotaBar as unknown) !== false;

    // Cupo ocupado REAL con el MISMO criterio de la ficha pública
    // (quotaWhere: APPROVED + PENDING — REJECTED libera cupo de inmediato).
    let quotaTaken = participants.length;
    try {
      quotaTaken = await db.registration.count({
        where: quotaWhere(event.id),
      });
    } catch {
      // fallback: el total publicado de esta lista
    }
    const realRemaining = Math.max(0, event.maxParticipants - quotaTaken);

    // Números «de vitrina»: los del panel si existen; si no, los reales
    // (misma fórmula que EventDetailPage — nunca divergen).
    const cuposShown =
      event.publicSpotsRemaining != null &&
      Number.isFinite(Number(event.publicSpotsRemaining))
        ? Math.max(0, Math.floor(Number(event.publicSpotsRemaining)))
        : realRemaining;
    const cuposMaxShown =
      event.publicSpotsMax != null &&
      Number.isFinite(Number(event.publicSpotsMax)) &&
      Number(event.publicSpotsMax) > 0
        ? Math.floor(Number(event.publicSpotsMax))
        : event.maxParticipants;

    return NextResponse.json(
      {
        event: {
          title: event.title,
          slug: event.slug,
          date: event.date,
          location: event.location,
          distance: event.distance,
          maxParticipants: event.maxParticipants,
          status: event.status,
        },
        stats: {
          total: participants.length,
          confirmed,
          pending: participants.length - confirmed,
          // «Cupos disponibles» que ve el público — el MISMO valor que la
          // tarjeta del evento (vitrina del admin o reales por defecto).
          cupos: cuposShown,
          cuposMax: cuposMaxShown,
        },
        // Interruptor del panel: el cliente esconde el contador de cupos
        // (tarjeta «Cupos libres» + bloque «Quedan N cupos…») si está apagado.
        showQuotaBar,
        participants,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
        },
      }
    );
  } catch (err) {
    console.error("[API participantes] Error:", err);
    return NextResponse.json(
      { error: "Error al obtener la lista de participantes" },
      { status: 500 }
    );
  }
}
