/**
 * ============================================================
 * Tokens de recuperación de contraseña ("¿Olvidaste tu contraseña?")
 *
 * Diseño de seguridad:
 * - Token crudo: 32 bytes de crypto.randomBytes, base64url. SOLO vive en
 *   el enlace enviado por correo (nunca se guarda en la BD).
 * - En la BD se guarda el hash SHA-256 (tokenHash): una fuga de la base
 *   de datos no permite usar los enlaces.
 * - Vigencia: 1 hora (expiresAt).
 * - Un solo uso: al consumirse se marca usedAt.
 * - Al solicitar un nuevo token se invalidan los anteriores sin usar
 *   del mismo usuario (updateMany usedAt).
 * ============================================================
 */

import crypto from "crypto";

/** Vigencia del token de recuperación: 1 hora (en ms). */
export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

/** Token crudo aleatorio (32 bytes → ~43 caracteres base64url). */
export function generateResetToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/** Hash SHA-256 hex del token — esto es lo único que se guarda en la BD. */
export function hashResetToken(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

/** Fecha de expiración (Date) a partir de ahora + 1 hora. */
export function resetTokenExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + RESET_TOKEN_TTL_MS);
}

/** Contraseña temporal legible para asignación manual del admin (8 chars). */
export function generateTemporaryPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sin 0/O/1/I (evita confusión al leerla)
  const bytes = crypto.randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}
