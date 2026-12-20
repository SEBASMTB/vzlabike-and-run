/**
 * GET /api/auth/google/inicio?redirect=/ruta-interna
 *
 * Paso 1 de «Continuar con Google»: 302 al consentimiento de Google con
 * un `state` firmado (HMAC, 10 min). El state también se deja en una
 * cookie httpOnly `vbr_oauth_state` (doble envío anti-CSRF): el callback
 * exige que la cookie y el parámetro coincidan exactamente.
 *
 * Sin GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET configuradas responde 503 con
 * un mensaje claro (despliegue sin variables — nunca un botón muerto).
 */
import { NextRequest, NextResponse } from "next/server";
import { siteOriginFromRequest } from "@/lib/site-url";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import {
  googleConfigured,
  createOAuthState,
  buildGoogleAuthUrl,
  OAUTH_STATE_COOKIE,
} from "@/lib/google-auth";

export async function GET(request: NextRequest) {
  const limit = rateLimit(request, RATE_LIMITS.general);
  if (!limit.success) {
    return NextResponse.json(
      { error: "Demasiados intentos. Espera unos minutos." },
      { status: 429 }
    );
  }

  if (!googleConfigured()) {
    return NextResponse.json(
      {
        error:
          "El acceso con Google aún no está activado en este entorno: faltan las variables GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET. Usa tu correo y contraseña, o el enlace «Iniciar sesión sin contraseña».",
      },
      { status: 503 }
    );
  }

  const origin =
    siteOriginFromRequest(request) ||
    process.env.APP_BASE_URL ||
    process.env.SITE_URL ||
    "https://vzlabikeandrun.com";
  const redirectUri = `${origin}/api/auth/google/callback`;

  const { state, redirect } = createOAuthState(
    request.nextUrl.searchParams.get("redirect")
  );

  const authUrl = buildGoogleAuthUrl(
    process.env.GOOGLE_CLIENT_ID || "",
    redirectUri,
    state
  );

  const response = new NextResponse(null, {
    status: 302,
    headers: { Location: authUrl },
  });
  // Cookie doble envío: 10 min (misma vigencia del state), httpOnly
  response.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(10 * 60),
  });
  return response;
}
