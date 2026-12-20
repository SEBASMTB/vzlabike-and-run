/**
 * GET /api/auth/acceso-sin-contrasena/confirmar?token=…
 *
 * Consumo del enlace «Iniciar sesión sin contraseña»: valida el token
 * HMAC (15 min), confirma el correo de cuentas pendientes (quien abre el
 * enlace demuestra el control del buzón), crea la sesión de 30 días y
 * redirige al destino interno firmado en el payload.
 *
 * Errores → redirigen a /iniciar-sesion?magic=expirado (mensaje amable,
 * sin detalles internos) o ?magic=bloqueada para cuentas restringidas.
 */
import { NextRequest, NextResponse } from "next/server";
import { db, getDb } from "@/lib/db";
import { createUserToken, sessionCookieOptions } from "@/lib/user-auth";
import { verifyMagicLoginToken, safeInternalRedirect } from "@/lib/magic-link";

function redirectResponse(target: string): NextResponse {
  return new NextResponse(null, {
    status: 302,
    headers: { Location: target },
  });
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") || "";
  const payload = token ? verifyMagicLoginToken(token) : null;

  if (!payload) {
    return redirectResponse("/iniciar-sesion?magic=expirado");
  }

  try {
    await getDb();
    const user = await db.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        nombre: true,
        emailVerified: true,
        blocked: true,
      },
    });

    if (!user) {
      return redirectResponse("/iniciar-sesion?magic=expirado");
    }

    // Cuenta restringida: mensaje claro, sin sesión
    if (user.blocked) {
      return redirectResponse("/iniciar-sesion?magic=bloqueada");
    }

    // El enlace llegó al buzón del titular → el correo queda confirmado
    if (!user.emailVerified) {
      await db.user.update({
        where: { id: user.id },
        data: { emailVerified: true },
      });
    }

    const target = safeInternalRedirect(payload.redirect);
    const tokenSession = createUserToken(user.id);
    const response = redirectResponse(target);
    // Cookie en la respuesta de redirección (302): httpOnly, 30 días
    response.cookies.set(
      "vbr_user_token",
      tokenSession,
      sessionCookieOptions()
    );
    return response;
  } catch (err) {
    console.error("[auth/acceso-sin-contrasena/confirmar]", err);
    return redirectResponse("/iniciar-sesion?magic=expirado");
  }
}
