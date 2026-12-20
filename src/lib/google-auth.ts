/**
 * ============================================================
 * «Continuar con Google» — OAuth 2.0 (Authorization Code) sin librerías.
 *
 * Flujo:
 *  1. GET /api/auth/google/inicio → 302 a accounts.google.com con un
 *     `state` firmado (HMAC, anti-CSRF). El mismo state se deja en una
 *     cookie httpOnly (doble envío) y el callback exige que coincidan.
 *  2. Google vuelve a /api/auth/google/callback?code&state → verificamos
 *     state (cookie ↔ parámetro ↔ firma ↔ vigencia 10 min), canjeamos el
 *     code por un access_token y consultamos el perfil (userinfo).
 *  3. Resolución de la cuenta SIN duplicar y SIN cambios de esquema:
 *     - Correo coincide con una cuenta EXISTENTE (incluidas las fichas
 *       pre-creadas por el importador masivo con passwordHash=""):
 *       la sesión entra a ESA MISMA ficha — su historial, cédula y
 *       runnerId quedan intactos. Google solo autoriza correos
 *       verificados (email_verified), así que el acceso es legítimo.
 *       Si la cuenta estaba pendiente de confirmar correo, el acceso
 *       vía Google la deja confirmada (probó el buzón).
 *     - Correo NUEVO → cuenta limpia (emailVerified=true, contraseña
 *       aleatoria inadivinable; el atleta puede crear una después con
 *       «¿Olvidaste tu contraseña?»).
 *     - Cuenta RESTRINGIDA (blocked) → rechazada con mensaje claro.
 *
 * Variables de entorno (Vercel Production/Preview + redeploy):
 *  - GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET (servidor, secretas)
 *  - NEXT_PUBLIC_GOOGLE_CLIENT_ID (build-time; hace visible el botón)
 *
 * El redirect_uri que debe registrarse en Google Cloud Console es:
 *   {origen}/api/auth/google/callback
 *
 * GOOGLE_TOKEN_URL / GOOGLE_USERINFO_URL permiten apuntar el canje a un
 * servidor de pruebas (E2E local); por defecto son los oficiales de Google.
 * ============================================================
 */

import crypto from "crypto";
import { hmacSign, hmacVerify } from "@/lib/token-hmac";
import { safeInternalRedirect } from "@/lib/magic-link";
import type { PrismaClient } from "@prisma/client";

const TOKEN_SECRET =
  process.env.AUTH_SECRET ||
  process.env.TOKEN_SECRET ||
  "vzlabike-admin-secret-key";

const STATE_PURPOSE = "vbr-oauth-state";
/** Vigencia del state: 10 minutos (el consentimiento de Google es rápido). */
export const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export const GOOGLE_AUTH_URL =
  "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL =
  process.env.GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token";
export const GOOGLE_USERINFO_URL =
  process.env.GOOGLE_USERINFO_URL ||
  "https://openidconnect.googleapis.com/v1/userinfo";

export function googleConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );
}

/** Cookie httpOnly del doble envío anti-CSRF (inicio ↔ callback). */
export const OAUTH_STATE_COOKIE = "vbr_oauth_state";

/** Botón visible solo si el client id público está horneado en el build. */
export const GOOGLE_ENABLED_CLIENT = Boolean(
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
);

export interface OAuthStatePayload {
  /** purpose fijo: aísla el state de los demás tokens HMAC */
  p: typeof STATE_PURPOSE;
  /** nonce aleatorio (unicidad por intento) */
  n: string;
  /** destino interno tras el login (ruta "/…" validada) */
  redirect: string;
  /** expiración (segundos UNIX) */
  exp: number;
}

/** Crea el state firmado y su destino interno saneado. */
export function createOAuthState(
  redirect: string | null | undefined,
  now: Date = new Date()
): { state: string; redirect: string } {
  const safe = safeInternalRedirect(redirect);
  const payload: OAuthStatePayload = {
    p: STATE_PURPOSE,
    n: crypto.randomBytes(16).toString("base64url"),
    redirect: safe,
    exp: Math.floor((now.getTime() + OAUTH_STATE_TTL_MS) / 1000),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return { state: `${body}.${hmacSign(body, TOKEN_SECRET)}`, redirect: safe };
}

/** Verifica el state (firma + purpose + vigencia). */
export function verifyOAuthState(state: string): OAuthStatePayload | null {
  const parts = state.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  if (!hmacVerify(parts[0], parts[1], TOKEN_SECRET)) return null;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[0], "base64url").toString("utf-8")
    ) as OAuthStatePayload;
    if (payload.p !== STATE_PURPOSE) return null;
    if (typeof payload.exp !== "number") return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

/** URL de consentimiento de Google con el redirect_uri canónico. */
export function buildGoogleAuthUrl(
  clientId: string,
  redirectUri: string,
  state: string
): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    // Siempre preguntar la cuenta: evita colar una sesión de Gmail equivocada
    prompt: "select_account",
    include_granted_scopes: "true",
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export interface GoogleProfile {
  email: string;
  /** Nombre de pila completo tal como lo da Google ("Juan Pérez") */
  name: string;
  /** id único de la cuenta Google (no se persiste: resolución por correo) */
  sub: string;
}

/**
 * Canjea el código por access_token y pide el perfil.
 * email_verified=false → null (nunca entrar con un correo no verificado).
 */
export async function exchangeGoogleCode(
  code: string,
  redirectUri: string
): Promise<GoogleProfile | null> {
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || "";

  try {
    const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
      cache: "no-store",
    });
    if (!tokenRes.ok) {
      console.error(
        "[google] canje de código rechazado:",
        (await tokenRes.text().catch(() => "")).slice(0, 300)
      );
      return null;
    }
    const tokenData = (await tokenRes.json().catch(() => null)) as {
      access_token?: string;
    } | null;
    const accessToken = tokenData?.access_token;
    if (!accessToken) return null;

    const uiRes = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!uiRes.ok) {
      console.error("[google] userinfo rechazado:", uiRes.status);
      return null;
    }
    const ui = (await uiRes.json().catch(() => null)) as {
      email?: string;
      email_verified?: boolean;
      name?: string;
      sub?: string;
    } | null;

    if (!ui?.email || !ui.sub || ui.email_verified !== true) return null;
    return {
      email: ui.email.trim().toLowerCase(),
      name: (ui.name || "").trim(),
      sub: ui.sub,
    };
  } catch (err) {
    console.error("[google] error de red contra Google:", err);
    return null;
  }
}

export interface GoogleResolvedUser {
  id: string;
  email: string;
  nombre: string;
  role: string;
  runnerId: string | null;
  /** La cuenta existía (importador u otra) → no se creó nada nuevo */
  existing: boolean;
}

/**
 * Búsqueda por correo EXACTA primero y luego SIN distinción de mayúsculas
 * (SQLite no soporta mode:"insensitive" en Prisma). Esto evita duplicar
 * fichas pre-creadas por el importador con variantes de capitalización.
 */
export async function findUserByEmailFlexible(
  prisma: PrismaClient,
  email: string
): Promise<Record<string, unknown> | null> {
  const exact = (await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      nombre: true,
      role: true,
      runnerId: true,
      emailVerified: true,
      blocked: true,
      passwordHash: true,
    },
  })) as Record<string, unknown> | null;
  if (exact) return exact;

  const rows = (await prisma.$queryRaw`
    SELECT "id", "email", "nombre", "role", "runnerId", "emailVerified", "blocked", "passwordHash"
    FROM "User" WHERE lower("email") = ${email.toLowerCase()} LIMIT 1
  `) as Record<string, unknown>[];
  return rows.length > 0 ? rows[0] : null;
}
