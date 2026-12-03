/**
 * POST /api/auth/restablecer-contrasena
 *
 * Paso 2 del flujo "¿Olvidaste tu contraseña?" (desde el enlace del correo):
 * - Recibe { token, password }.
 * - Valida el token contra el hash SHA-256 guardado (vigencia 1 h, un solo
 *   uso). Mensaje genérico si es inválido/expirado/usado.
 * - Guarda la nueva contraseña cifrada (scrypt, mismo esquema del registro).
 * - Marca el token como usado (usedAt) e invalida cualquier otro token
 *   pendiente del usuario.
 */
import { NextRequest, NextResponse } from "next/server";
import { db, getDb } from "@/lib/db";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { hashPassword } from "@/lib/user-auth";
import { hashResetToken } from "@/lib/password-reset";

const INVALID_MSG =
  "El enlace no es válido o ya expiró. Solicita uno nuevo en «¿Olvidaste tu contraseña?».";

export async function POST(request: NextRequest) {
  try {
    // Anti fuerza bruta de tokens: 10 intentos / 15 min por IP
    const limit = rateLimit(request, RATE_LIMITS.passwordReset);
    if (!limit.success) {
      return NextResponse.json(
        { error: "Demasiados intentos. Espera unos minutos." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
      );
    }

    // Asegura init/DDL de BD también en desarrollo
    await getDb();

    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
    }

    const token = String(body.token || "").trim();
    const password = String(body.password || "");

    if (!token) {
      return NextResponse.json({ error: INVALID_MSG }, { status: 400 });
    }
    // Misma regla mínima que el registro (src/app/api/auth/registrarse)
    if (password.length < 6) {
      return NextResponse.json(
        { error: "La contraseña debe tener al menos 6 caracteres" },
        { status: 400 }
      );
    }

    // Busca el token por su hash (el crudo nunca se guardó)
    const record = await db.passwordResetToken.findUnique({
      where: { tokenHash: hashResetToken(token) },
      select: { id: true, userId: true, expiresAt: true, usedAt: true },
    });

    const now = new Date();
    if (!record || record.usedAt || record.expiresAt < now) {
      return NextResponse.json({ error: INVALID_MSG }, { status: 400 });
    }

    // Nueva contraseña cifrada con el mismo esquema del registro (scrypt)
    await db.user.update({
      where: { id: record.userId },
      data: { passwordHash: hashPassword(password), updatedAt: now },
    });

    // Token consumido + cualquier otro pendiente del usuario queda invalidado
    await db.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: now },
    });
    await db.passwordResetToken.updateMany({
      where: { userId: record.userId, usedAt: null },
      data: { usedAt: now },
    });

    return NextResponse.json({
      ok: true,
      message: "Contraseña actualizada. Ya puedes iniciar sesión con tu nueva contraseña.",
    });
  } catch (err) {
    console.error("[auth/restablecer-contrasena]", err);
    return NextResponse.json(
      { error: "No pudimos restablecer la contraseña. Intenta de nuevo." },
      { status: 500 }
    );
  }
}
