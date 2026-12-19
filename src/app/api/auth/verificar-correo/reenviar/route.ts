/**
 * POST /api/auth/verificar-correo/reenviar
 *
 * Reenvía el enlace «Confirmar mi cuenta» al correo indicado. Lo usan:
 * - La pantalla «Confirma tu correo» tras registrarse (botón Reenviar enlace).
 * - El aviso de login bloqueado (403 needsVerification).
 *
 * Comportamiento:
 * - Si el usuario existe y su correo sigue SIN confirmar: se invalidan sus
 *   tokens anteriores sin usar y se genera + envía uno nuevo (24 h).
 * - RESPUESTA GENÉRICA exista o no el correo, esté o no confirmado
 *   (anti-enumeración: no se revela qué correos tienen cuenta).
 * - Rate limit dedicado: 5 solicitudes / 15 min por IP.
 */
import { NextRequest, NextResponse } from "next/server";
import { db, getDb } from "@/lib/db";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { verifyTurnstile, turnstileErrorResponse } from "@/lib/turnstile";
import {
  generateVerificationToken,
  hashVerificationToken,
  verificationTokenExpiry,
} from "@/lib/email-verification";
import { sendEmailVerificationEmail } from "@/lib/email";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Mensaje público (no revela si el correo existe ni su estado). */
function publicMessage(): string {
  if (process.env.RESEND_API_KEY) {
    return "Si tu cuenta está pendiente de confirmación, te enviamos un enlace nuevo a tu correo. Revisa tu bandeja de entrada (y spam). El enlace expira en 24 horas.";
  }
  return "El envío de correos está en configuración. Intenta de nuevo en unos minutos o contáctanos por WhatsApp si el problema persiste.";
}

export async function POST(request: NextRequest) {
  try {
    // Anti abuso de envíos: 5 reenvíos / 15 min por IP
    const limit = rateLimit(request, RATE_LIMITS.emailVerificationResend);
    if (!limit.success) {
      return NextResponse.json(
        { error: "Demasiadas solicitudes. Espera unos minutos e intenta de nuevo." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
      );
    }

    // Asegura init/DDL de BD también en desarrollo (crea EmailVerificationToken)
    await getDb();

    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
    }

    // ── Verificación humana OBLIGATORIA (Cloudflare Turnstile) ──
    // El rechazo por captcha NO revela si el correo tiene cuenta (el
    // mensaje es el mismo para todos): la respuesta genérica anti-enumeración
    // se mantiene intacta para solicitudes con captcha válido.
    const turnstile = await verifyTurnstile(request, body.captchaToken);
    if (!turnstile.ok) {
      return turnstileErrorResponse(turnstile);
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
      select: { id: true, email: true, nombre: true, emailVerified: true },
    });

    let devVerificationUrl: string | undefined;

    // SOLO si la cuenta existe y sigue sin confirmar se genera y envía un
    // enlace nuevo (las cuentas ya verificadas o inexistentes NO reciben
    // correo: evita el vector de spam/molestias con cuentas ajenas).
    if (user && !user.emailVerified) {
      // Invalida los enlaces anteriores sin usar del mismo usuario
      await db.emailVerificationToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      const token = generateVerificationToken();
      await db.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash: hashVerificationToken(token),
          expiresAt: verificationTokenExpiry(),
        },
      });

      // Origen real de la request (en Vercel es la URL pública del deploy);
      // NEXT_PUBLIC_BASE_URL tiene prioridad si está configurado.
      const origin =
        process.env.NEXT_PUBLIC_BASE_URL || new URL(request.url).origin;
      const verificationUrl = `${origin.replace(/\/$/, "")}/verificar-correo?token=${encodeURIComponent(token)}`;

      const mail = await sendEmailVerificationEmail({
        email: user.email,
        nombre: user.nombre,
        verificationUrl,
      });
      if (!mail.sent) {
        console.error(
          `[auth/verificar-correo/reenviar] correo NO enviado a ${email} (${mail.error || "desconocido"}). Enlace de respaldo: ${verificationUrl}`
        );
        // SOLO desarrollo/E2E (NODE_ENV !== "production") con el servicio de
        // correo sin configurar. En producción JAMÁS se expone el token.
        if (process.env.NODE_ENV !== "production") {
          devVerificationUrl = verificationUrl;
        }
      }
    }

    // Respuesta genérica en TODOS los casos (anti-enumeración)
    const response = NextResponse.json({
      ok: true,
      message: publicMessage(),
      ...(devVerificationUrl ? { devVerificationUrl } : {}),
    });
    return response;
  } catch (err) {
    console.error("[auth/verificar-correo/reenviar]", err);
    return NextResponse.json(
      { error: "No pudimos procesar la solicitud. Intenta de nuevo." },
      { status: 500 }
    );
  }
}
