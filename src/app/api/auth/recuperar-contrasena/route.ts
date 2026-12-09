/**
 * POST /api/auth/recuperar-contrasena
 *
 * Paso 1 del flujo "¿Olvidaste tu contraseña?":
 * - Recibe { email }.
 * - Si el correo existe: genera un token (32 bytes base64url), guarda SOLO su
 *   hash SHA-256 en PasswordResetToken (vigencia 1 h) y envía el enlace
 *   /restablecer-contrasena?token=… por correo con Resend.
 * - Solicitar uno nuevo invalida los tokens anteriores sin usar del usuario.
 * - RESPUESTA IDÉNTICA exista o no el correo (anti-enumeración).
 * - Sin RESEND_API_KEY: el mensaje público indica claramente que el envío de
 *   correos está en configuración y que un administrador puede asignar una
 *   clave temporal desde el panel de usuarios.
 */
import { NextRequest, NextResponse } from "next/server";
import { db, getDb } from "@/lib/db";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import {
  generateResetToken,
  hashResetToken,
  resetTokenExpiry,
} from "@/lib/password-reset";
import { sendPasswordResetEmail } from "@/lib/email";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Mensaje público (no revela si el correo existe). */
function publicMessage(): string {
  if (process.env.RESEND_API_KEY) {
    return "Si tu correo está registrado, te enviamos un enlace para crear una nueva contraseña. Revisa tu bandeja de entrada (y spam). El enlace expira en 1 hora.";
  }
  return "El envío de correos está en configuración. Si tu correo está registrado, un administrador puede asignarte una contraseña temporal — contáctanos por WhatsApp o con el organizador del evento.";
}

export async function POST(request: NextRequest) {
  try {
    // Anti abuso: 5 solicitudes / 15 min por IP
    const limit = rateLimit(request, RATE_LIMITS.passwordRecovery);
    if (!limit.success) {
      return NextResponse.json(
        { error: "Demasiadas solicitudes. Espera unos minutos e intenta de nuevo." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
      );
    }

    // Asegura init/DDL de BD también en desarrollo (crea PasswordResetToken)
    await getDb();

    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
    }

    const email = String(body.email || "").trim().toLowerCase();
    if (!email || !EMAIL_RE.test(email)) {
      return NextResponse.json(
        { error: "Escribe un correo electrónico válido" },
        { status: 400 }
      );
    }

    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, email: true, nombre: true },
    });

    if (user) {
      // Invalida tokens anteriores sin usar del mismo usuario
      await db.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      // Token crudo solo en el enlace; en BD únicamente el hash SHA-256
      const token = generateResetToken();
      await db.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashResetToken(token),
          expiresAt: resetTokenExpiry(),
        },
      });

      // Origen real de la request (en Vercel es la URL pública del deploy);
      // NEXT_PUBLIC_BASE_URL tiene prioridad si está configurado.
      const origin =
        process.env.NEXT_PUBLIC_BASE_URL || new URL(request.url).origin;
      const resetUrl = `${origin.replace(/\/$/, "")}/restablecer-contrasena?token=${encodeURIComponent(token)}`;

      const mail = await sendPasswordResetEmail({
        email: user.email,
        nombre: user.nombre,
        resetUrl,
      });
      if (!mail.sent && !mail.skipped) {
        console.error("[auth/recuperar-contrasena] fallo de envío:", mail.error);
      }
    }

    // Respuesta idéntica exista o no el correo (anti-enumeración)
    return NextResponse.json({ ok: true, message: publicMessage() });
  } catch (err) {
    console.error("[auth/recuperar-contrasena]", err);
    return NextResponse.json(
      { error: "No pudimos procesar la solicitud. Intenta de nuevo." },
      { status: 500 }
    );
  }
}
