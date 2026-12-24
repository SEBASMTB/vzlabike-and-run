import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assignBibForRegistration, effectiveBoxSize } from "@/lib/bib-assignment";
import { bibBoxLabelFor, parseBibBoxCuts } from "@/lib/payment-accounts";
import { sendApprovalEmail, sendRejectionEmail } from "@/lib/email";
import { distanciaCorreoDeInscripcion } from "@/lib/notificar-registro";
import { APP_BASE_URL, waiverPdfUrlFor } from "@/lib/waiver";
import { reglamentoPdfUrlFor } from "@/lib/reglamento";
import { siteOriginFromRequest } from "@/lib/site-url";
import { registrarAccion, nombreRegistro } from "@/lib/audit";

/** Envía el correo de aprobación; jamás bloquea ni lanza. siteUrl = origen
 *  público real de la petición (para que los PDF y «Ver detalles del evento»
 *  del correo apunten al dominio que sirvió la aprobación) */
async function notifyApproval(regId: string, siteUrl?: string): Promise<{
  emailSent?: boolean;
  emailSkipped?: boolean;
  emailError?: string;
  emailSentTo?: string;
}> {
  try {
    const reg = await db.registration.findUnique({ where: { id: regId } });
    if (!reg) return {};
    const event = await db.event.findUnique({ where: { id: reg.eventId } });
    let categoryName: string | null = reg.category || null;
    if (reg.categoryId) {
      try {
        const cat = await db.category.findUnique({
          where: { id: reg.categoryId },
          select: { name: true },
        });
        if (cat) categoryName = cat.name;
      } catch {}
    }
    const result = await sendApprovalEmail({
      firstName: reg.firstName,
      lastName: reg.lastName,
      email: reg.email || "",
      eventTitle: event?.title || "",
      eventDate: event?.date ? String(event.date) : null,
      eventLocation: event?.location || null,
      // UN CORREO = UNA INSCRIPCIÓN REAL: la modalidad de ESTA fila (la
      // lista completa del evento, ej. «6K, 10K, 21K», ya no se cuela)
      eventDistance: await distanciaCorreoDeInscripcion(reg, event?.distance),
      categoryName,
      bibNumber: reg.bibNumber,
      bibBoxLabel: reg.bibBoxLabel || null,
      eventSlug: event?.slug || null,
      // Disciplina del evento: cycling → el correo lleva la guía de
      // cronometraje de ciclismo (chip en el manubrio + devolución/$50)
      eventSportType: event?.sportType || null,
      // Paquete automático de aprobación: liberación YA RELLENADA (atleta/dupla
      // + evento + fecha) lista para imprimir y reglamento del evento — con el
      // origen real de la petición; sin él, APP_BASE_URL (fallback del deployment)
      waiverUrl: event?.slug
        ? waiverPdfUrlFor(siteUrl || APP_BASE_URL, event.slug, reg.id)
        : null,
      reglamentoUrl: event?.slug
        ? reglamentoPdfUrlFor(siteUrl || APP_BASE_URL, event.slug)
        : null,
      siteUrl,
    });
    return {
      emailSent: result.sent,
      emailSkipped: result.skipped,
      emailError: result.error,
      emailSentTo: result.sent ? reg.email : undefined,
    };
  } catch (err) {
    console.error("[API admin registrations PATCH] notifyApproval error:", err);
    return { emailError: "fallo al preparar el correo" };
  }
}

/** Envía el correo de rechazo (motivo + cómo corregir); jamás bloquea ni lanza */
async function notifyRejection(regId: string): Promise<{
  emailSent?: boolean;
  emailSkipped?: boolean;
  emailError?: string;
  emailSentTo?: string;
}> {
  try {
    const reg = await db.registration.findUnique({ where: { id: regId } });
    if (!reg) return {};
    const event = await db.event.findUnique({ where: { id: reg.eventId } });
    let categoryName: string | null = reg.category || null;
    if (reg.categoryId) {
      try {
        const cat = await db.category.findUnique({
          where: { id: reg.categoryId },
          select: { name: true },
        });
        if (cat) categoryName = cat.name;
      } catch {}
    }
    const result = await sendRejectionEmail({
      firstName: reg.firstName,
      lastName: reg.lastName,
      email: reg.email || "",
      eventTitle: event?.title || "",
      eventDate: event?.date ? String(event.date) : null,
      eventLocation: event?.location || null,
      // UN CORREO = UNA INSCRIPCIÓN REAL (misma regla que la aprobación)
      eventDistance: await distanciaCorreoDeInscripcion(reg, event?.distance),
      categoryName,
      rejectReason: reg.rejectReason || "",
      eventSlug: event?.slug || null,
    });
    return {
      emailSent: result.sent,
      emailSkipped: result.skipped,
      emailError: result.error,
      emailSentTo: result.sent ? reg.email : undefined,
    };
  } catch (err) {
    console.error("[API admin registrations PATCH] notifyRejection error:", err);
    return { emailError: "fallo al preparar el correo" };
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;

    const registration = await db.registration.findUnique({
      where: { id },
      include: {
        event: {
          select: {
            id: true,
            title: true,
            slug: true,
            date: true,
            location: true,
            price: true,
          },
        },
      },
    });

    if (!registration) {
      return NextResponse.json(
        { error: "Inscripción no encontrada" },
        { status: 404 }
      );
    }

    return NextResponse.json(registration);
  } catch {
    return NextResponse.json(
      { error: "Error al obtener inscripción" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;
    const body = await request.json();

    const registration = await db.registration.update({
      where: { id },
      data: {
        firstName: body.firstName,
        lastName: body.lastName,
        email: body.email,
        phone: body.phone,
        idNumber: body.idNumber,
        gender: body.gender,
        dateOfBirth: body.dateOfBirth,
        shirtSize: body.shirtSize,
        category: body.category,
        team: body.team,
        emergencyContact: body.emergencyContact,
        emergencyPhone: body.emergencyPhone,
        paymentMethod: body.paymentMethod,
        paymentRef: body.paymentRef,
        status: body.status,
        waiverAccepted: body.waiverAccepted,
        bibNumber: body.bibNumber,
      },
    });

    await registrarAccion({
      action: "edicion_inscripcion",
      entity: "Registration",
      entityId: id,
      eventId: registration.eventId,
      detail: {
        corredor: nombreRegistro(registration),
        campos: Object.keys(body || {}).filter((k) => k !== "paymentProof").slice(0, 12),
        categoria: registration.category || null,
        dorsal: registration.bibNumber,
      },
    });

    return NextResponse.json(registration);
  } catch {
    return NextResponse.json(
      { error: "Error al actualizar inscripción" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;

    // Verificar que existe antes de borrar (para dar 404 claro)
    const existing = await db.registration.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Inscripción no encontrada" },
        { status: 404 }
      );
    }

    await db.registration.delete({ where: { id } });

    await registrarAccion({
      action: "eliminacion_inscripcion",
      entity: "Registration",
      entityId: id,
      eventId: existing.eventId,
      detail: {
        corredor: nombreRegistro(existing),
        cedula: existing.idNumber || "",
        dorsalLiberado: existing.bibNumber,
        estadoAntes: existing.status,
      },
    });

    return NextResponse.json({ ok: true, deletedId: id });
  } catch {
    return NextResponse.json(
      { error: "Error al eliminar inscripción" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;
    const body = await request.json();
    // Dominio público desde el que el organizador aprobó: los enlaces del correo
    // (PDFs + detalles del evento) deben apuntar AL MISMO sitio
    const emailSiteUrl = siteOriginFromRequest(request);

    const data: Record<string, unknown> = {};
    if (body.status !== undefined) data.status = body.status;

    const newStatus = typeof body.status === "string" ? body.status.toUpperCase() : null;

    // ── Rechazo: motivo obligatorio + liberar dorsal ──
    if (newStatus === "REJECTED") {
      const reason = String(body.rejectReason ?? "").trim();
      if (!reason) {
        return NextResponse.json(
          { error: "El motivo del rechazo es obligatorio" },
          { status: 400 }
        );
      }
      data.rejectReason = reason;
    }

    const existing = await db.registration.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Inscripción no encontrada" },
        { status: 404 }
      );
    }

    // Cambios de estado que LIBERAN el dorsal (nunca queman números):
    // REJECTED y la reversibilidad Aprobado → Pendiente. Al devolver a
    // Pendiente el dorsal queda LIBRE para las demás asignaciones y su caja
    // se limpia (sin rastros de la aprobación anterior); también se borra un
    // motivo de rechazo viejo para no arrastrarlo a una re-aprobación. Al
    // volver a APROBAR, el motor asigna el primer número libre del lote de su
    // categoría y se dispara de nuevo el correo de aprobación con ese dorsal.
    if (newStatus === "REJECTED" || newStatus === "PENDING") {
      data.bibNumber = null;
      data.bibBoxLabel = "";
      if (newStatus === "PENDING") data.rejectReason = "";
    }

    if (body.bibNumber !== undefined) {
      // Dorsal manual del organizador (asignar/reservar número bajo a un
      // corredor puntual — ej. destacado de Máster en carreras sin Élite).
      // Se guarda YA en bibNumber: el número queda BLOQUEADO para las demás
      // asignaciones (el takenSet del motor lo respeta) y al aprobar la
      // inscripción se CONFIRMA ese número sin pasar por el lote automático.
      const manualBib = body.bibNumber === null ? null : Number(body.bibNumber);
      if (manualBib != null && (!Number.isFinite(manualBib) || Math.round(manualBib) < 1 || manualBib > 99999)) {
        return NextResponse.json(
          { error: "Dorsal inválido — debe ser un número entre 1 y 99999" },
          { status: 400 }
        );
      }
      if (manualBib != null) {
        // Anti-colisión: el número no puede estar ya tomado por OTRA
        // inscripción de ESTE evento (asignada o reservada). Jamás se
        // duplica un dorsal aunque la BD no tenga el índice único.
        const rounded = Math.round(manualBib);
        const clash = await db.registration
          .findFirst({
            where: {
              eventId: existing.eventId,
              bibNumber: rounded,
              id: { not: id },
            },
            select: { firstName: true, lastName: true, category: true, status: true },
          })
          .catch(() => null);
        if (clash) {
          const who =
            [clash.firstName, clash.lastName].filter(Boolean).join(" ") ||
            "otro corredor";
          return NextResponse.json(
            {
              error: `El dorsal #${rounded} ya está tomado por ${who}${
                clash.category ? ` (${clash.category})` : ""
              }. Elige otro número o libera el dorsal de esa inscripción.`,
            },
            { status: 409 }
          );
        }
        let event: {
          bibBoxSize?: number | null;
          bibBoxCuts?: string | null;
        } | null = null;
        try {
          event = await db.event.findUnique({
            where: { id: existing.eventId },
            select: { bibBoxSize: true, bibBoxCuts: true },
          });
        } catch {}
        // Tamaño de caja EFECTIVO de la pestaña de la categoría (para el
        // fallback clásico sin cortes; la caja se resuelve por cortes)
        let manualDistanceId: string | null | undefined = null;
        if (existing.categoryId) {
          try {
            const catRow = await db.category.findUnique({
              where: { id: existing.categoryId },
              select: { distanceId: true },
            });
            manualDistanceId = catRow?.distanceId ?? null;
          } catch {}
        }
        data.bibNumber = rounded;
        // Tamaño de caja EFECTIVO (pestaña de la categoría → evento → 100):
        // la capacidad es configurable por evento/pestaña y el dorsal manual
        // usa el MISMO criterio que la aprobación automática (bib-assignment).
        const manualBoxSize = await effectiveBoxSize(
          manualDistanceId,
          event?.bibBoxSize || 100
        );
        // CORTES definidos por el organizador: el número fijado a mano
        // resuelve su caja EXCLUSIVAMENTE por el corte donde caiga (igual
        // que al aprobar) — la caja NO se elige por categoría. Sin cortes →
        // etiqueta clásica por tamaño.
        const manualCuts = parseBibBoxCuts(event?.bibBoxCuts);
        data.bibBoxLabel = bibBoxLabelFor(rounded, manualBoxSize, manualCuts);
      } else {
        data.bibNumber = null;
        data.bibBoxLabel = "";
      }
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json(
        { error: "No se proporcionaron campos para actualizar" },
        { status: 400 }
      );
    }

    const registration = await db.registration.update({
      where: { id },
      data,
    });

    // ── AUDITORÍA: dorsal manual fijado a mano y cambios de estado ──
    if (body.bibNumber !== undefined) {
      await registrarAccion({
        action: "dorsal_manual",
        entity: "Registration",
        entityId: id,
        eventId: existing.eventId,
        detail: {
          corredor: nombreRegistro(existing),
          dorsalAntes: existing.bibNumber,
          dorsalNuevo: registration.bibNumber,
          caja: registration.bibBoxLabel || "",
        },
      });
    }
    if (
      newStatus &&
      String(existing.status || "").toUpperCase() !== newStatus
    ) {
      await registrarAccion({
        action: "estado_inscripcion",
        entity: "Registration",
        entityId: id,
        eventId: existing.eventId,
        detail: {
          corredor: nombreRegistro(registration),
          estadoAntes: existing.status,
          estadoNuevo: registration.status,
          motivoRechazo: registration.rejectReason || undefined,
          dorsal: registration.bibNumber,
        },
      });
    }

    // ── Aprobación: asignación atómica del dorsal (lote de la categoría) ──
    if (newStatus === "APPROVED" && registration.bibNumber == null) {
      const assigned = await assignBibForRegistration(registration.id);
      if (assigned.bibNumber != null) {
        // Correo automático al corredor (dorsal + caja + evento), nunca bloquea
        const email = await notifyApproval(registration.id, emailSiteUrl);
        return NextResponse.json({
          ...registration,
          bibNumber: assigned.bibNumber,
          bibBoxLabel: assigned.bibBoxLabel,
          bibAssigned: true,
          ...email,
        });
      }
      // Aprobado sin dorsal (lote lleno): correo avisando que va "en asignación"
      const email = await notifyApproval(registration.id, emailSiteUrl);
      return NextResponse.json({
        ...registration,
        bibNumber: null,
        bibBoxLabel: null,
        bibAssigned: false,
        bibWarning: assigned.reason || "No se pudo asignar dorsal",
        ...email,
      });
    }

    // Aprobación de una inscripción que ya tenía dorsal (dorsal manual
    // reservado de antes, o re-aprobada): RE-RESOLVER la caja según los
    // cortes preestablecidos VIGENTES (Desde/Hasta por caja) y notificar
    // dorsal + caja frescos al corredor si antes NO estaba aprobada
    if (
      newStatus === "APPROVED" &&
      String(existing.status || "").toUpperCase() !== "APPROVED"
    ) {
      const refreshed = await assignBibForRegistration(registration.id);
      const email = await notifyApproval(registration.id, emailSiteUrl);
      return NextResponse.json({
        ...registration,
        bibNumber: refreshed.bibNumber ?? registration.bibNumber,
        bibBoxLabel: refreshed.bibBoxLabel ?? registration.bibBoxLabel,
        ...email,
      });
    }

    // ── Rechazo: correo automático con el motivo y cómo corregir ──
    // Solo en la transición real a REJECTED (no re-envía si ya estaba rechazada)
    if (
      newStatus === "REJECTED" &&
      String(existing.status || "").toUpperCase() !== "REJECTED"
    ) {
      const email = await notifyRejection(registration.id);
      return NextResponse.json({
        ...registration,
        rejectReason: registration.rejectReason,
        ...email,
      });
    }

    return NextResponse.json(registration);
  } catch (err) {
    console.error("[API admin registrations PATCH] Error:", err);
    return NextResponse.json(
      { error: "Error al actualizar inscripción" },
      { status: 500 }
    );
  }
}
