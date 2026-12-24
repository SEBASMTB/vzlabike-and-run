/**
 * POST /api/auth/recuperar-contrasena
 *
 * Paso 1 del flujo "¿Olvidaste tu contraseña?" (y de la ACTIVACIÓN de
 * cuentas importadas sin contraseña):
 * - Recibe { email } — ACEPTA CORREO O CÉDULA: un atleta importado que solo
 *   recuerda su documento puede pedir el enlace para crear su contraseña.
 *   Con cédula se resuelve vía el Runner vinculado (usuario importado).
 * - Si la cuenta existe: genera un token (32 bytes base64url), guarda SOLO su
 *   hash SHA-256 en PasswordResetToken (vigencia 1 h) y envía el enlace
 *   /restablecer-contrasena?token=… por correo con Resend.
 * - Solicitar uno nuevo invalida los tokens anteriores sin usar del usuario.
 * - RESPUESTA IDÉNTICA exista o no el correo/cédula (anti-enumeración).
 * - Sin RESEND_API_KEY: el mensaje público indica claramente que el envío de
 *   correos está en configuración y que un administrador puede asignar una
 *   clave temporal desde el panel de usuarios.
 */
import { NextRequest, NextResponse } from "next/server";
import { db, getDb } from "@/lib/db";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { verifyTurnstile, turnstileErrorResponse } from "@/lib/turnstile";
import { cedulaLookupVariants } from "@/lib/cedula";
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

    // Verificación humana OBLIGATORIA (Cloudflare Turnstile): este endpoint
    // ENVÍA correos, mismo estándar que registro/reenvío/dupla/grupo. Con
    // TURNSTILE_SECRET_KEY configurada el token es obligatorio (fail-closed
    // en producción); sin clave (dev/E2E) degrada controlado sin romper.
    // El body se lee UNA sola vez (el stream no se puede re-consumir).
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
    }
    const turnstile = await verifyTurnstile(request, body.captchaToken);
    if (!turnstile.ok) return turnstileErrorResponse(turnstile);

    // Asegura init/DDL de BD también en desarrollo (crea PasswordResetToken)
    await getDb();

    const identificador = String(body.email || body.identificador || "")
      .trim();
    const esCorreo = identificador.includes("@");
    if (
      !identificador ||
      (esCorreo && !EMAIL_RE.test(identificador))
    ) {
      return NextResponse.json(
        { error: "Escribe tu correo electrónico o tu número de cédula" },
        { status: 400 }
      );
    }

    // Cuenta destino: por correo, o por cédula vía el Runner vinculado
    let user: { id: string; email: string; nombre: string } | null = null;
    if (esCorreo) {
      user = await db.user.findUnique({
        where: { email: identificador.toLowerCase() },
        select: { id: true, email: true, nombre: true },
      });
    } else {
      // Cédula: búsqueda TOLERANTE por variantes (importados guardados con
      // dígitos pelados; el usuario puede escribir V-89123456 u otros formatos)
      const variants = cedulaLookupVariants(identificador);
      if (variants.length > 0) {
        user = await db.user.findFirst({
          where: { runner: { cedula: { in: variants } } },
          select: { id: true, email: true, nombre: true },
        });
      }
    }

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
