/**
 * POST /api/auth/acceso-sin-contrasena
 *
 * «Iniciar sesión sin contraseña» — envía por correo un enlace que
 * inicia la sesión al abrirlo (15 min de vigencia).
 *
 * Seguridad:
 * - Rate limit de auth (10/min por IP) + Cloudflare Turnstile obligatorio
 *   en producción (fail-closed, mismo estándar que registro/inscripciones).
 * - Respuesta GENÉRICA siempre (anti-enumeración): no revela si el correo
 *   existe. Las cuentas restringidas (blocked) NO reciben enlace.
 * - El enlace se construye sobre el MISMO origen público de la petición
 *   (siteOriginFromRequest), igual que el resto de los correos.
 */
import { NextRequest, NextResponse } from "next/server";
import { db, getDb } from "@/lib/db";
import { siteOriginFromRequest } from "@/lib/site-url";
import { verifyTurnstile, turnstileErrorResponse } from "@/lib/turnstile";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { createMagicLoginToken } from "@/lib/magic-link";
import { sendMagicLoginEmail } from "@/lib/email";

const GENERIC_OK =
  "Si tu correo está registrado y tu cuenta está activa, te enviamos un enlace para entrar sin contraseña (revisa spam/promociones). Expira en 15 minutos.";

export async function POST(request: NextRequest) {
  try {
    // Anti abuso: mismo límite que el login (10/min por IP)
    const limit = rateLimit(request, RATE_LIMITS.userAuth);
    if (!limit.success) {
      return NextResponse.json(
        { error: "Demasiados intentos. Espera unos minutos." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
      );
    }

    // Verificación humana OBLIGATORIA (Cloudflare Turnstile) — es un
    // endpoint que dispara correos: sin token válido no envía nada.
    const body = await request.json().catch(() => null);
    const turnstile = await verifyTurnstile(request, body?.captchaToken);
    if (!turnstile.ok) {
      return turnstileErrorResponse(turnstile);
    }

    const emailRaw = String(body?.email || "").trim();
    if (!emailRaw.includes("@")) {
      return NextResponse.json(
        { error: "Escribe tu correo electrónico para recibir el enlace." },
        { status: 400 }
      );
    }

    await getDb();

    // Búsqueda exacta + tolerante a mayúsculas (fichas pre-creadas)
    const email = emailRaw.toLowerCase();
    let user = await db.user.findUnique({
      where: { email },
      select: { id: true, email: true, nombre: true, blocked: true },
    });
    if (!user) {
      const rows = await db.$queryRaw<{
        id: string;
        email: string;
        nombre: string;
        blocked: boolean;
      }[]>`
        SELECT "id", "email", "nombre", "blocked"
        FROM "User" WHERE lower("email") = ${email} LIMIT 1
      `;
      user = rows.length > 0 ? rows[0] : null;
    }

    if (user && !user.blocked) {
      const origin =
        siteOriginFromRequest(request) ||
        process.env.APP_BASE_URL ||
        process.env.SITE_URL ||
        "https://vzlabikeandrun.com";
      const token = createMagicLoginToken(user.id, "/", new Date());
      const loginUrl = `${origin}/api/auth/acceso-sin-contrasena/confirmar?token=${encodeURIComponent(token)}`;
      await sendMagicLoginEmail({
        email: user.email,
        nombre: user.nombre,
        loginUrl,
      });
    }

    // Respuesta idéntica exista o no la cuenta (anti-enumeración)
    return NextResponse.json({ ok: true, message: GENERIC_OK });
  } catch (err) {
    console.error("[auth/acceso-sin-contrasena]", err);
    return NextResponse.json(
      { error: "No pudimos procesar la solicitud. Intenta de nuevo." },
      { status: 500 }
    );
  }
}
