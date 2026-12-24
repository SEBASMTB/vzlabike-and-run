/**
 * Lógica COMPARTIDA del envío CONTROLADO del correo de confirmación masiva
 * («Ya estás confirmado»), UNA inscripción por invocación.
 *
 * Usada por DOS rutas con exactamente el MISMO comportamiento por fila:
 * - POST /api/admin/registrations/notificar      (1 id por llamada)
 * - POST /api/admin/registrations/notificar-bulk (pequeño bloque con pausa)
 *
 * Garantías (idénticas al comportamiento histórico de /notificar):
 * - Solo envía si el atleta tiene correo válido; actualiza SIEMPRE el estado
 *   por fila (notificationStatus: ENVIADO con fecha / ERROR con motivo /
 *   SIN_CORREO) para que nadie reciba dos veces el mismo correo (reintento
 *   sobre una fila ENVIADO → alreadySent).
 * - Cuenta importada SIN CONTRASEÑA (passwordHash="") → el correo incluye el
 *   ENLACE OPCIONAL de activación (token de recuperación estándar, 1 h, un
 *   solo uso, en BD solo el hash).
 * - PLANTILLA POR DISCIPLINA + PAQUETE COMPLETO: el correo respeta
 *   Event.sportType — ciclismo/MTB (cycling/mtb/ciclismo/mtb-ruta) recibe las
 *   INSTRUCCIONES DE CRONOMETRAJE DE CICLISMO (chip RFID en la parte trasera
 *   del número de manubrio) + DEVOLUCIÓN OBLIGATORIA y PENALIZACIÓN de $50
 *   USD; running recibe la MISMA guía de chip (empeine/trenzas) del flujo
 *   web. AMBAS disciplinas llevan ahora la nota de retiro de kit con su caja,
 *   la liberación de responsabilidad YA RELLENADA (PDF) y el reglamento
 *   (PDF) — igual que la aprobación individual del flujo web/app.
 */
import { db } from "@/lib/db";
import { distanciaUnicaDeEvento, sendImportNotificationEmail } from "@/lib/email";
import { siteOriginFromRequest } from "@/lib/site-url";
import {
  generateResetToken,
  hashResetToken,
  resetTokenExpiry,
} from "@/lib/password-reset";
// PDF de la LIBERACIÓN YA RELLENADA y del REGLAMENTO del evento: la
// confirmación masiva lleva el MISMO paquete de documentos que la aprobación
// individual del flujo web/app.
import { APP_BASE_URL, waiverPdfUrlFor } from "@/lib/waiver";
import { reglamentoPdfUrlFor } from "@/lib/reglamento";
import type { NextRequest } from "next/server";

export interface NotificarResultado {
  ok: boolean;
  status: string;
  error?: string;
  /** true → la fila ya estaba ENVIADO antes (NO se reenvía, sin castigo) */
  alreadySent?: boolean;
}

/** Resultado → código HTTP que /notificar devuelve (compatibilidad exacta) */
export function httpStatusDeNotificar(r: NotificarResultado): number {
  if (r.ok) return 200;
  if (r.alreadySent) return 409;
  if (r.status === "SIN_CORREO") return 400;
  return 502;
}

/** Origen público real de la petición (con fallback a la env del deployment) */
export function siteUrlDeNotificar(request: NextRequest): string {
  return (
    process.env.NEXT_PUBLIC_BASE_URL ||
    siteOriginFromRequest(request) ||
    ""
  ).replace(/\/$/, "");
}

/**
 * UN CORREO = UNA INSCRIPCIÓN REAL — la «Modalidad» que muestra el correo es
 * la de ESTA inscripción, nunca la lista completa del evento.
 *
 * Cascada determinista (compartida por la confirmación masiva, la aprobación
 * y el rechazo):
 *  (1) la etiqueta congelada de la inscripción (Registration.distanceLabel);
 *  (2) la pestaña real de su distanceId (filas legadas sin etiqueta);
 *  (3) el texto Event.distance SOLO si describe UNA sola modalidad — si el
 *      organizador lo llenó con la lista completa («6K, 10K, 21K») se devuelve
 *      null y la plantilla OMITE la línea: varias filas que comparten correo
 *      (pruebas/familiares) ya no reciben correos que «suman» modalidades.
 */
export async function distanciaCorreoDeInscripcion(
  reg: { distanceLabel?: string | null; distanceId?: string | null },
  eventDistanceFallback?: string | null
): Promise<string | null> {
  if (reg.distanceLabel) return reg.distanceLabel;
  if (reg.distanceId) {
    try {
      const dist = await db.eventDistance.findUnique({
        where: { id: reg.distanceId },
        select: { label: true },
      });
      if (dist?.label) return dist.label;
    } catch {
      // pestaña eliminada → seguimos con el respaldo del evento
    }
  }
  return distanciaUnicaDeEvento(eventDistanceFallback);
}

/** Envía el correo de confirmación a UNA inscripción y actualiza su estado. */
export async function enviarNotificacionRegistro(
  id: string,
  siteUrl: string
): Promise<NotificarResultado> {
  const regFull = await db.registration.findUnique({ where: { id } });
  if (!regFull) {
    return { ok: false, status: "NO_ENCONTRADA", error: "Inscripción no encontrada" };
  }

  if (!regFull.email || !regFull.email.includes("@")) {
    await db.registration.update({
      where: { id },
      data: {
        notificationStatus: "SIN_CORREO",
        notificationError: "Sin correo válido en el registro",
      },
    });
    return {
      ok: false,
      status: "SIN_CORREO",
      error: "El atleta no tiene correo registrado",
    };
  }

  // No reenviar a quien ya recibió el correo (protección anti doble envío)
  if (String(regFull.notificationStatus || "") === "ENVIADO") {
    return {
      ok: false,
      status: "ENVIADO",
      error: "Este correo ya fue enviado antes (no se duplica)",
      alreadySent: true,
    };
  }

  const event = await db.event.findUnique({
    where: { id: regFull.eventId },
    select: {
      id: true,
      title: true,
      slug: true,
      date: true,
      location: true,
      distance: true,
      // Disciplina del evento → plantilla del correo (ciclismo/MTB vs running)
      sportType: true,
    },
  });

  // UN CORREO = UNA INSCRIPCIÓN REAL — ver distanciaCorreoDeInscripcion()
  const eventDistanceCorreo = await distanciaCorreoDeInscripcion(
    regFull,
    event?.distance
  );

  // Cuenta del atleta (por correo): ¿fue importada SIN contraseña?
  let activationUrl: string | null = null;
  const account = await db.user.findUnique({
    where: { email: regFull.email.toLowerCase() },
    select: { id: true, passwordHash: true, blocked: true },
  });
  if (account && !account.blocked && account.passwordHash === "") {
    // Token de activación (flujo estándar de recuperación, 1 h, un solo uso)
    await db.passwordResetToken.updateMany({
      where: { userId: account.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    const token = generateResetToken();
    await db.passwordResetToken.create({
      data: {
        userId: account.id,
        tokenHash: hashResetToken(token),
        expiresAt: resetTokenExpiry(),
      },
    });
    if (siteUrl) {
      activationUrl = `${siteUrl}/restablecer-contrasena?token=${encodeURIComponent(token)}`;
    }
  }

  let categoryName: string | null = regFull.category || null;
  if (regFull.categoryId) {
    const cat = await db.category.findUnique({
      where: { id: regFull.categoryId },
      select: { name: true },
    });
    if (cat) categoryName = cat.name;
  }

  const result = await sendImportNotificationEmail({
    firstName: regFull.firstName,
    lastName: regFull.lastName,
    email: regFull.email,
    eventTitle: event?.title || "",
    eventDate: event?.date ? String(event.date) : null,
    eventLocation: event?.location || null,
    eventDistance: eventDistanceCorreo,
    categoryName,
    bibNumber: regFull.bibNumber,
    shirtSize: regFull.shirtSize || null,
    eventSlug: event?.slug || null,
    // Caja de retiro del kit: la MISMA etiqueta persistida por el motor de
    // dorsales (bib-assignment) — igual que en el correo de aprobación web.
    bibBoxLabel: regFull.bibBoxLabel || null,
    // Paquete de documentos COMPLETO (igual que el flujo web/app):
    // liberación de responsabilidad YA RELLENADA con los datos de ESTA
    // inscripción + reglamento del evento, ambos PDF de descarga directa.
    waiverUrl: event?.slug
      ? waiverPdfUrlFor(siteUrl || APP_BASE_URL, event.slug, regFull.id)
      : null,
    reglamentoUrl: event?.slug
      ? reglamentoPdfUrlFor(siteUrl || APP_BASE_URL, event.slug)
      : null,
    // Plantilla según la DISCIPLINA del evento (running vs ciclismo/MTB)
    eventSportType: event?.sportType || null,
    activationUrl,
    siteUrl: siteUrl || undefined,
  });

  if (result.sent) {
    await db.registration.update({
      where: { id },
      data: {
        notificationStatus: "ENVIADO",
        notificationSentAt: new Date(),
        notificationError: "",
      },
    });
    return { ok: true, status: "ENVIADO" };
  }

  await db.registration.update({
    where: { id },
    data: {
      notificationStatus: "ERROR",
      notificationError: (result.error || "Error desconocido").slice(0, 200),
    },
  });
  return {
    ok: false,
    status: "ERROR",
    error: result.error || "No se pudo enviar",
  };
}
