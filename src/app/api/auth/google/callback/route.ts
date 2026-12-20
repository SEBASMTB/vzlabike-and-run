/**
 * GET /api/auth/google/callback?code=…&state=…
 *
 * Paso 2 de «Continuar con Google»: verifica el state (cookie ↔ parámetro
 * ↔ firma ↔ vigencia), canjea el code, lee el perfil y entra a la cuenta.
 *
 * Reglas de resolución (SIN duplicar atletas, SIN cambios de esquema):
 * - Correo de una cuenta EXISTENTE → sesión en ESA MISMA ficha: historial,
 *   cédula y runnerId intactos (incluidas las fichas pre-creadas por el
 *   importador masivo con passwordHash=""). Google solo devuelve correos
 *   email_verified, así que el acceso es legítimo.
 * - Cuenta pendiente de confirmar correo → queda confirmada (probó el
 *   buzón desde el consentimiento de Google).
 * - Cuenta RESTRINGIDA (blocked) → rechazada con mensaje claro, sin sesión.
 * - Correo NUEVO → cuenta limpia con contraseña aleatoria inadivinable
 *   (el atleta puede crear la suya luego con «¿Olvidaste tu contraseña?»).
 *
 * Errores → /iniciar-sesion?google=error (o ?google=bloqueada).
 */
import { NextRequest, NextResponse } from "next/server";
import { db, getDb } from "@/lib/db";
import {
  createUserToken,
  sessionCookieOptions,
  hashPassword,
} from "@/lib/user-auth";
import { siteOriginFromRequest } from "@/lib/site-url";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import crypto from "crypto";
import {
  OAUTH_STATE_COOKIE,
  verifyOAuthState,
  exchangeGoogleCode,
  findUserByEmailFlexible,
} from "@/lib/google-auth";

function redirectResponse(target: string): NextResponse {
  return new NextResponse(null, {
    status: 302,
    headers: { Location: target },
  });
}

export async function GET(request: NextRequest) {
  const limit = rateLimit(request, RATE_LIMITS.general);
  if (!limit.success) {
    return redirectResponse("/iniciar-sesion?google=error");
  }

  const code = request.nextUrl.searchParams.get("code") || "";
  const state = request.nextUrl.searchParams.get("state") || "";
  const cookieState = request.cookies.get(OAUTH_STATE_COOKIE)?.value || "";

  // ── State: parámetro y cookie deben existir y ser IDÉNTICOS ──
  // Sin cookie (p. ej. petición directa sin pasar por /inicio) o con
  // mismatch → rechazo inmediato (anti-CSRF / anti-falsificación).
  if (!code || !state || !cookieState || state !== cookieState) {
    return redirectResponse("/iniciar-sesion?google=error");
  }
  const payload = verifyOAuthState(state);
  if (!payload) {
    return redirectResponse("/iniciar-sesion?google=expirado");
  }

  const origin =
    siteOriginFromRequest(request) ||
    process.env.APP_BASE_URL ||
    process.env.SITE_URL ||
    "https://vzlabikeandrun.com";

  const profile = await exchangeGoogleCode(
    code,
    `${origin}/api/auth/google/callback`
  );
  if (!profile) {
    return redirectResponse("/iniciar-sesion?google=error");
  }

  try {
    await getDb();

    const existing = (await findUserByEmailFlexible(
      db,
      profile.email
    )) as {
      id: string;
      email: string;
      nombre: string;
      role: string;
      runnerId: string | null;
      emailVerified: boolean;
      blocked: boolean;
      passwordHash: string;
    } | null;

    let userId: string;
    let target: string;

    if (existing) {
      // ── Cuenta RESTRINGIDA: mensaje claro, sin sesión ──
      if (existing.blocked) {
        return redirectResponse("/iniciar-sesion?google=bloqueada");
      }

      userId = existing.id;
      target = payload.redirect;

      // El consentimiento de Google demostró el control del buzón:
      // las cuentas pendientes de confirmar quedan confirmadas.
      if (!existing.emailVerified) {
        await db.user.update({
          where: { id: existing.id },
          data: { emailVerified: true },
        });
      }
    } else {
      // ── Correo NUEVO → cuenta limpia ──
      // Contraseña aleatoria de 48 bytes (scrypt): nadie la conoce y el
      // intento de contraseña falla con el mensaje normal; el dueño puede
      // crear la suya cuando quiera con «¿Olvidaste tu contraseña?».
      const randomPassword = crypto.randomBytes(48).toString("hex");
      const created = await db.user.create({
        data: {
          email: profile.email,
          passwordHash: hashPassword(randomPassword),
          nombre: profile.name || profile.email.split("@")[0],
          role: "user",
          // Google solo entrega correos verificados
          emailVerified: true,
        },
        select: { id: true },
      });
      userId = created.id;
      target = safeRedirectOrHome(payload.redirect);
    }

    const tokenSession = createUserToken(userId);
    const response = redirectResponse(target);
    response.cookies.set(
      "vbr_user_token",
      tokenSession,
      sessionCookieOptions()
    );
    // El state de un solo uso: se limpia para evitar reuso del par cookies+url
    response.cookies.set(OAUTH_STATE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (err) {
    console.error("[auth/google/callback]", err);
    return redirectResponse("/iniciar-sesion?google=error");
  }
}

/** Destino interno ya validado al firmar; revalidado por si acaso. */
function safeRedirectOrHome(raw: string): string {
  if (
    raw &&
    raw.startsWith("/") &&
    !raw.startsWith("//") &&
    !raw.includes("://")
  ) {
    return raw;
  }
  return "/";
}
