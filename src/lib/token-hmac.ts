/**
 * ============================================================
 * Firma HMAC-SHA256 de tokens de sesión (admin y atletas).
 *
 * Antes el "token" era `SECRETO.payload`: el secreto viajaba DENTRO
 * del token y el fallback de desarrollo era público, así que quien
 * conociera el repo podía forjar una sesión completa.
 *
 * Ahora el token es `payload.firma`, donde firma = HMAC-SHA256(payload, secreto):
 * el secreto ya no viaja en el token y la firma es irrefabricable sin él.
 *
 * Solo para runtime Node (route handlers y Server Components).
 * El middleware (edge) usa su propia verificación WebCrypto con el
 * mismo formato y secreto — ver middleware.ts.
 * ============================================================
 */

import crypto from "crypto";

/** Firma el cuerpo base64url del payload. */
export function hmacSign(data: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(data).digest("base64url");
}

/** Comparación en tiempo constante de la firma esperada vs recibida. */
export function hmacVerify(data: string, signature: string, secret: string): boolean {
  try {
    const expected = Buffer.from(hmacSign(data, secret), "utf-8");
    const received = Buffer.from(signature, "utf-8");
    if (expected.length !== received.length) return false;
    return crypto.timingSafeEqual(expected, received);
  } catch {
    return false;
  }
}
