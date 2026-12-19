import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { sendImportNotificationEmail } from "@/lib/email";
import { siteOriginFromRequest } from "@/lib/site-url";
import { generateResetToken, hashResetToken, resetTokenExpiry } from "@/lib/password-reset";

/**
 * POST /api/admin/registrations/notificar
 *
 * Envío CONTROLADO del correo de confirmación masiva, UNA inscripción por
 * llamada. El panel lo invoca en bucle (lote de 50 con pausa de 1–2 s entre
 * envíos) para no saturar el límite de Resend ni caer en spam.
 *
 * - Solo envía si el atleta tiene correo válido; actualiza SIEMPRE el estado
 *   por fila (notificationStatus: ENVIADO con fecha / ERROR con motivo) para
 *   que el organizador vea quién ya recibió el correo y nadie reciba dos
 *   veces el mismo (reintento sobre una fila ENVIADO → 409 sin reenviar).
 * - Si la cuenta del atleta fue importada SIN CONTRASEÑA (passwordHash=""),
 *   el correo incluye el ENLACE OPCIONAL de activación: token de recuperación
 *   estándar (1 h, un solo uso, en BD solo el hash) → /restablecer-contrasena
 *   para que cree su contraseña y entre a ver su ficha e inscripción.
 *
 * Body: { id: string }
 */
export async function POST(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    const id = String(body?.id || "");
    if (!id) {
      return NextResponse.json(
        { error: "Falta el id de la inscripción" },
        { status: 400 }
      );
    }

    const regFull = await db.registration.findUnique({ where: { id } });
    if (!regFull) {
      return NextResponse.json(
        { error: "Inscripción no encontrada" },
        { status: 404 }
      );
    }

    if (!regFull.email || !regFull.email.includes("@")) {
      await db.registration.update({
        where: { id },
        data: {
          notificationStatus: "SIN_CORREO",
          notificationError: "Sin correo válido en el registro",
        },
      });
      return NextResponse.json(
        { ok: false, status: "SIN_CORREO", error: "El atleta no tiene correo registrado" },
        { status: 400 }
      );
    }

    // No reenviar a quien ya recibió el correo (protección anti doble envío)
    if (String(regFull.notificationStatus || "") === "ENVIADO") {
      return NextResponse.json(
        {
          ok: false,
          status: "ENVIADO",
          error: "Este correo ya fue enviado antes (no se duplica)",
          alreadySent: true,
        },
        { status: 409 }
      );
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
      },
    });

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
      const origin = (
        process.env.NEXT_PUBLIC_BASE_URL ||
        siteOriginFromRequest(request) ||
        ""
      ).replace(/\/$/, "");
      if (origin) {
        activationUrl = `${origin}/restablecer-contrasena?token=${encodeURIComponent(token)}`;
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
      eventDistance: regFull.distanceLabel || event?.distance || null,
      categoryName,
      bibNumber: regFull.bibNumber,
      shirtSize: regFull.shirtSize || null,
      eventSlug: event?.slug || null,
      activationUrl,
      siteUrl: siteOriginFromRequest(request),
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
      return NextResponse.json({ ok: true, status: "ENVIADO" });
    }

    await db.registration.update({
      where: { id },
      data: {
        notificationStatus: "ERROR",
        notificationError: (result.error || "Error desconocido").slice(0, 200),
      },
    });
    return NextResponse.json(
      { ok: false, status: "ERROR", error: result.error || "No se pudo enviar" },
      { status: 502 }
    );
  } catch (err) {
    console.error("[API admin registrations notificar] Error:", err);
    return NextResponse.json(
      { error: "Error al enviar la notificación" },
      { status: 500 }
    );
  }
}
