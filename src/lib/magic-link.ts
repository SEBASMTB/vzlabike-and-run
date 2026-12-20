/**
 * ============================================================
 * Enlace de ACCESO SIN CONTRASEÑA («Iniciar sesión sin contraseña»)
 *
 * El usuario escribe su correo en el bloque «O CONTINÚA CON», recibe un
 * enlace por correo y al abrirlo queda con sesión iniciada (cookie
 * vbr_user_token de 30 días, la misma de siempre).
 *
 * Diseño de seguridad (stateless, sin cambios de esquema de BD):
 * - Token: base64url(JSON {p, sub, redirect, exp}).firma — HMAC-SHA256 con
 *   TOKEN_SECRET (el mismo secreto de las sesiones). La firma es
 *   irrefabricable sin el secreto y `p` (purpose) evita que un token de
 *   otro flujo (verificación, recuperación, OAuth) valga aquí.
 * - Vigencia CORTA: 15 minutos (es un acceso directo, no un flujo largo).
 * - Viaja SOLO por correo al buzón del titular: quien lo abra demuestra
 *   el control del buzón, por eso el consumo CONFIRMA el correo
 *   (emailVerified=true) de cuentas pendientes.
 * - El destino `redirect` va DENTRO del payload firmado (no manipulable)
 *   y al consumirlo se revalida con el mismo criterio anti open-redirect
 *   del resto de la app (solo rutas internas "/…" sin "//" ni "://").
 * - Anti-enumeración: el endpoint de solicitud responde SIEMPRE igual,
 *   exista o no el correo.
 * ============================================================
 */

import { hmacSign, hmacVerify } from "@/lib/token-hmac";

/** Secreto compartido con las sesiones de atleta (src/lib/user-auth.ts). */
const TOKEN_SECRET =
  process.env.AUTH_SECRET ||
  process.env.TOKEN_SECRET ||
  "vzlabike-admin-secret-key";

/** Vigencia del enlace de acceso: 15 minutos (en ms). */
export const MAGIC_LOGIN_TTL_MS = 15 * 60 * 1000;

const PURPOSE = "vbr-magic-login";

export interface MagicLoginPayload {
  /** purpose fijo: aísla este token de los demás flujos HMAC */
  p: typeof PURPOSE;
  /** id del User destinatario */
  sub: string;
  /** destino interno tras consumir (ruta "/…" validada) */
  redirect: string;
  /** expiración (segundos UNIX) */
  exp: number;
}

/**
 * Solo rutas internas (mismo criterio que /iniciar-sesion): empieza con "/"
 * y no empieza con "//" ni contiene "://". Cualquier otra cosa → "/".
 */
export function safeInternalRedirect(raw: string | null | undefined): string {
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

/** Construye el token firmado para un usuario y destino interno. */
export function createMagicLoginToken(
  userId: string,
  redirect: string,
  now: Date = new Date()
): string {
  const payload: MagicLoginPayload = {
    p: PURPOSE,
    sub: userId,
    redirect: safeInternalRedirect(redirect),
    exp: Math.floor((now.getTime() + MAGIC_LOGIN_TTL_MS) / 1000),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${hmacSign(body, TOKEN_SECRET)}`;
}

/**
 * Verifica el token del enlace. Devuelve el payload válido o null
 * (firma inválida, purpose ajeno o enlace expirado).
 */
export function verifyMagicLoginToken(
  token: string
): MagicLoginPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  if (!hmacVerify(parts[0], parts[1], TOKEN_SECRET)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(parts[0], "base64url").toString("utf-8")
    ) as MagicLoginPayload;
    if (payload.p !== PURPOSE || !payload.sub) return null;
    if (typeof payload.exp !== "number") return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}
