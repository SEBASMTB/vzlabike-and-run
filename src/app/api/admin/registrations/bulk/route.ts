import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assignBibForRegistration } from "@/lib/bib-assignment";
import { sendApprovalEmail, sendRejectionEmail } from "@/lib/email";
import { distanciaCorreoDeInscripcion } from "@/lib/notificar-registro";
import { APP_BASE_URL, waiverPdfUrlFor } from "@/lib/waiver";
import { reglamentoPdfUrlFor } from "@/lib/reglamento";
import { siteOriginFromRequest } from "@/lib/site-url";

/** Correo de aprobación por inscripción; jamás lanza. siteUrl = origen
 *  público real de la petición (los PDF del correo apuntan al dominio que
 *  sirvió la aprobación) */
async function notifyApprovalSafe(
  regId: string,
  siteUrl?: string
): Promise<boolean> {
  try {
    const reg = await db.registration.findUnique({ where: { id: regId } });
    if (!reg?.email) return false;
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
      email: reg.email,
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
      // Paquete automático: liberación rellenada + reglamento (idéntico al
      // envío individual del PATCH) — con el origen real de la petición;
      // sin él, APP_BASE_URL (fallback del deployment)
      waiverUrl: event?.slug
        ? waiverPdfUrlFor(siteUrl || APP_BASE_URL, event.slug, reg.id)
        : null,
      reglamentoUrl: event?.slug
        ? reglamentoPdfUrlFor(siteUrl || APP_BASE_URL, event.slug)
        : null,
      siteUrl,
    });
    return result.sent;
  } catch {
    return false;
  }
}

/** Correo de rechazo por inscripción; jamás lanza */
async function notifyRejectionSafe(regId: string): Promise<boolean> {
  try {
    const reg = await db.registration.findUnique({ where: { id: regId } });
    if (!reg?.email) return false;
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
      email: reg.email,
      eventTitle: event?.title || "",
      eventDate: event?.date ? String(event.date) : null,
      eventLocation: event?.location || null,
      // UN CORREO = UNA INSCRIPCIÓN REAL (misma regla que la aprobación)
      eventDistance: await distanciaCorreoDeInscripcion(reg, event?.distance),
      categoryName,
      rejectReason: reg.rejectReason || "",
      eventSlug: event?.slug || null,
    });
    return result.sent;
  } catch {
    return false;
  }
}

/**
 * POST /api/admin/registrations/bulk
 *
 * Acciones masivas sobre inscripciones del panel admin:
 *   - approve: aprueba cada inscripción y asigna dorsal + caja de forma
 *     atómica (lote de la categoría de cada corredor). El correo de
 *     aprobación SOLO se envía cuando el panel lo pide de forma explícita
 *     (body.notify = true) — desde la mejora «Separar Confirmar de Enviar
 *     correo», el flujo de confirmación en masa NO envía correos por sí
 *     mismo: los envía después el botón «Enviar notificaciones» por lotes
 *     de 50 con pausa entre cada envío.
 *   - reject: rechaza con motivo obligatorio, libera el dorsal y envía el
 *     correo de rechazo al corredor (motivo + cómo corregir/reportar pago).
 *   - delete: elimina permanentemente.
 *   - delete-scope: ELIMINACIÓN POR LOTES según el estado dentro de UN
 *     evento concreto (Pendientes / Aprobadas / Rechazadas / Todas). Cuenta
 *     dentro de la transacción y, si el organizador confirmó un número
 *     distinto al actual (expectedCount), aborta con 409 para que revise de
 *     nuevo — nunca borra más de lo que se le mostró.
 *
 * Body: { action: "approve" | "reject" | "delete" | "delete-scope", ids?: string[], reason?: string, eventId?: string, status?: "PENDING" | "APPROVED" | "REJECTED" | "ALL", expectedCount?: number }
 */

/** Estados válidos del borrado por lotes */
const DELETE_SCOPES = ["PENDING", "APPROVED", "REJECTED", "ALL"] as const;
type DeleteScope = (typeof DELETE_SCOPES)[number];

/** Conteo por estado (LOWER, mismo criterio del listado del panel) de un
 *  evento. Con el estado "ALL" o sin estado devuelve el total del evento. */
async function countByScope(
  eventId: string,
  scope?: DeleteScope
): Promise<number> {
  if (!scope || scope === "ALL") {
    const rows = await db.$queryRaw`SELECT COUNT(*) as count FROM Registration WHERE eventId = ${eventId}`;
    return Number((rows as Array<{ count: number | bigint }>)[0]?.count || 0);
  }
  const rows = await db.$queryRaw`SELECT COUNT(*) as count FROM Registration WHERE eventId = ${eventId} AND LOWER(status) = LOWER(${scope})`;
  return Number((rows as Array<{ count: number | bigint }>)[0]?.count || 0);
}

/** GET /api/admin/registrations/bulk?eventId=…
 *
 * Conteos por estado del evento (para el diálogo «Eliminar por lotes»):
 * muestra al organizador EXACTAMENTE cuántas inscripciones borraría cada
 * lote antes de pedirle la confirmación. */
export async function GET(request: NextRequest) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { searchParams } = new URL(request.url);
    const eventId = String(searchParams.get("eventId") || "").trim();
    if (!eventId) {
      return NextResponse.json(
        { error: "eventId es obligatorio" },
        { status: 400 }
      );
    }

    const event = await db.event.findUnique({
      where: { id: eventId },
      select: { id: true, title: true },
    });
    if (!event) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    const [pending, approved, rejected, all] = await Promise.all([
      countByScope(eventId, "PENDING"),
      countByScope(eventId, "APPROVED"),
      countByScope(eventId, "REJECTED"),
      countByScope(eventId, "ALL"),
    ]);

    return NextResponse.json({
      event: { id: event.id, title: event.title },
      counts: { PENDING: pending, APPROVED: approved, REJECTED: rejected, ALL: all },
    });
  } catch (err) {
    console.error("[API admin registrations bulk GET] Error:", err);
    return NextResponse.json(
      { error: "Error al contar inscripciones" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const body = await request.json();
    // Dominio público desde el que el organizador ejecuta la acción: los PDF
    // del correo de aprobación masiva deben apuntar AL MISMO sitio
    const emailSiteUrl = siteOriginFromRequest(request);
    const action = String(body.action || "");
    const ids: string[] = Array.isArray(body.ids) ? body.ids.map(String) : [];

    if (!["approve", "reject", "delete", "delete-scope"].includes(action)) {
      return NextResponse.json({ error: "Acción no válida" }, { status: 400 });
    }

    // ── delete-scope: eliminación por lotes según estado en UN evento ──
    if (action === "delete-scope") {
      const eventId = String(body.eventId || "").trim();
      const scope = String(body.status || "").toUpperCase() as DeleteScope;
      if (!eventId) {
        return NextResponse.json(
          { error: "eventId es obligatorio para el borrado por lotes" },
          { status: 400 }
        );
      }
      if (!DELETE_SCOPES.includes(scope)) {
        return NextResponse.json(
          { error: "Estado del lote no válido (PENDING, APPROVED, REJECTED o ALL)" },
          { status: 400 }
        );
      }
      const event = await db.event.findUnique({
        where: { id: eventId },
        select: { id: true },
      });
      if (!event) {
        return NextResponse.json(
          { error: "Evento no encontrado" },
          { status: 404 }
        );
      }
      // El organizador confirmó una cantidad exacta: si la BD ya no coincide
      // (alguien inscribió/borró algo entre la vista previa y el clic), se
      // aborta SIN BORRAR NADA — re-abre el diálogo y confirma de nuevo.
      const expectedCount =
        typeof body.expectedCount === "number"
          ? Math.trunc(body.expectedCount)
          : null;

      const deleted = await db.$transaction(async (tx) => {
        let current = 0;
        if (!scope || scope === "ALL") {
          const rows = await tx.$queryRaw`SELECT COUNT(*) as count FROM Registration WHERE eventId = ${eventId}`;
          current = Number((rows as Array<{ count: number | bigint }>)[0]?.count || 0);
        } else {
          const rows = await tx.$queryRaw`SELECT COUNT(*) as count FROM Registration WHERE eventId = ${eventId} AND LOWER(status) = LOWER(${scope})`;
          current = Number((rows as Array<{ count: number | bigint }>)[0]?.count || 0);
        }
        if (expectedCount != null && current !== expectedCount) {
          return { deleted: -1, current };
        }
        if (!scope || scope === "ALL") {
          await tx.$executeRaw`DELETE FROM Registration WHERE eventId = ${eventId}`;
        } else {
          await tx.$executeRaw`DELETE FROM Registration WHERE eventId = ${eventId} AND LOWER(status) = LOWER(${scope})`;
        }
        return { deleted: current, current };
      });

      if (deleted.deleted < 0) {
        return NextResponse.json(
          {
            error: `El número de inscripciones cambió (ahora hay ${deleted.current}). Revisa los conteos y vuelve a confirmar.`,
            currentCount: deleted.current,
          },
          { status: 409 }
        );
      }
      // El borrado libera los dorsales de esas filas (el número vuelve al
      // lote disponible) y los cupos se recalculan solos: los contadores del
      // panel y el mapa de dorsales se refrescan con la siguiente carga.
      return NextResponse.json({
        action,
        ok: true,
        deleted: deleted.deleted,
        scope,
      });
    }

    if (ids.length === 0) {
      return NextResponse.json(
        { error: "Selecciona al menos una inscripción" },
        { status: 400 }
      );
    }

    if (action === "reject") {
      const reason = String(body.reason ?? "").trim();
      if (!reason) {
        return NextResponse.json(
          { error: "El motivo del rechazo es obligatorio" },
          { status: 400 }
        );
      }

      const results = { ok: 0, fail: 0, emailsSent: 0 };
      for (const id of ids) {
        try {
          const existing = await db.registration.findUnique({ where: { id } });
          if (!existing) {
            results.fail++;
            continue;
          }
          const data: Record<string, unknown> = {
            status: "REJECTED",
            rejectReason: reason,
          };
          if (existing.bibNumber != null) {
            data.bibNumber = null;
            data.bibBoxLabel = "";
          }
          await db.registration.update({ where: { id }, data });
          results.ok++;
          // Correo al corredor solo en la transición real a REJECTED
          if (String(existing.status || "").toUpperCase() !== "REJECTED") {
            if (await notifyRejectionSafe(id)) results.emailsSent++;
          }
        } catch {
          results.fail++;
        }
      }
      return NextResponse.json({ action, ...results });
    }

    if (action === "delete") {
      const results = await db.$transaction(async (tx) => {
        let ok = 0;
        let fail = 0;
        for (const id of ids) {
          try {
            await tx.registration.delete({ where: { id } });
            ok++;
          } catch {
            fail++;
          }
        }
        return { ok, fail };
      });
      return NextResponse.json({ action, ...results });
    }

    // ── approve: secuencial para que los lotes no choquen entre sí ──
    // El correo de aprobación SOLO cuando el panel pide notify=true
    // (separación «Confirmar» ≠ «Enviar correo»); el rechazo conserva su
    // correo propio porque informa el motivo.
    const notifyEmails = body.notify === true;
    const approved: Array<{ id: string; bibNumber: number | null; bibBoxLabel: string | null; emailSent: boolean }> = [];
    const failed: Array<{ id: string; error: string }> = [];
    let emailsSent = 0;
    for (const id of ids) {
      try {
        const existing = await db.registration.findUnique({ where: { id } });
        if (!existing) {
          failed.push({ id, error: "No encontrada" });
          continue;
        }
        const wasApproved =
          String(existing.status || "").toUpperCase() === "APPROVED";
        await db.registration.update({
          where: { id },
          data: { status: "APPROVED" },
        });
        const assigned = await assignBibForRegistration(id);
        // Correo al corredor solo con notify=true y en transiciones nuevas
        const emailSent =
          notifyEmails && !wasApproved
            ? await notifyApprovalSafe(id, emailSiteUrl)
            : false;
        if (emailSent) emailsSent++;
        approved.push({
          id,
          bibNumber: assigned.bibNumber,
          bibBoxLabel: assigned.bibBoxLabel,
          emailSent,
        });
        if (assigned.bibNumber == null) {
          failed.push({ id, error: assigned.reason || "Sin dorsal" });
        }
      } catch (err) {
        failed.push({ id, error: String(err).slice(0, 120) });
      }
    }

    return NextResponse.json({ action: "approve", approved, failed, emailsSent });
  } catch (err) {
    console.error("[API admin registrations bulk] Error:", err);
    return NextResponse.json(
      { error: "Error en la acción masiva" },
      { status: 500 }
    );
  }
}
