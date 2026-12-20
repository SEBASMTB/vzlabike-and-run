/**
 * ============================================================
 * Tokens de VERIFICACIÓN DE CORREO ELECTRÓNICO (Crear Cuenta)
 *
 * Mismo diseño de seguridad que password-reset.ts:
 * - Token crudo: 32 bytes de crypto.randomBytes, base64url. SOLO vive en
 *   el enlace enviado por correo (nunca se guarda en la BD).
 * - En la BD se guarda el hash SHA-256 (tokenHash): una fuga de la base
 *   de datos no permite usar los enlaces.
 * - Vigencia: 24 horas (expiresAt).
 * - Un solo uso: al confirmarse el correo se marca usedAt.
 * - Al pedir un nuevo enlace se invalidan los anteriores sin usar
 *   del mismo usuario (updateMany usedAt).
 * ============================================================
 */

import crypto from "crypto";

/** Vigencia del token de verificación: 24 horas (en ms). */
export const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

/** Token crudo aleatorio (32 bytes → ~43 caracteres base64url). */
export function generateVerificationToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/** Hash SHA-256 hex del token — esto es lo único que se guarda en la BD. */
export function hashVerificationToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

/** Fecha de expiración (Date) a partir de ahora + 24 horas. */
export function verificationTokenExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + VERIFY_TOKEN_TTL_MS);
}
