/**
 * GET /api/auth/verificar-correo?token=…
 *
 * Confirma el correo electrónico de una cuenta recién registrada (el enlace
 * «Confirmar mi cuenta» enviado por correo). Marca el token como usado
 * (un solo uso) y activa la cuenta (emailVerified=true) para que el usuario
 * pueda iniciar sesión.
 *
 * Seguridad:
 * - En la BD solo existe el hash SHA-256 del token (el crudo vive únicamente
 *   en el enlace del correo): una fuga de BD no permite verificar cuentas.
 * - Vigencia 24 h; un solo uso (usedAt). Los enlaces reenviados INVALIDAN
 *   los anteriores sin usar (reenviar → updateMany usedAt).
 * - Rate limit dedicado 10/15 min por IP (anti fuerza bruta de tokens).
 */
import { NextRequest, NextResponse } from "next/server";
import { db, getDb } from "@/lib/db";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { hashVerificationToken } from "@/lib/email-verification";

export async function GET(request: NextRequest) {
  try {
    // Anti fuerza bruta de tokens (son de 32 bytes aleatorios, esto es cinturón
    // y tirantes: sin límite tampoco sería adivinable en 15 minutos)
    const limit = rateLimit(request, RATE_LIMITS.emailVerification);
    if (!limit.success) {
      return NextResponse.json(
        { error: "Demasiadas solicitudes. Espera unos minutos e intenta de nuevo." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
      );
    }

    // Asegura init/DDL de BD también en desarrollo (crea EmailVerificationToken)
    await getDb();

    const token = request.nextUrl.searchParams.get("token")?.trim() || "";
    if (!token) {
      return NextResponse.json(
        { error: "El enlace de confirmación llegó sin datos. Inicia sesión con tu correo y contraseña: si tu cuenta sigue sin confirmar, te ofreceremos enviarte un enlace nuevo." },
        { status: 400 }
      );
    }

    // Buscar el token VIGENTE por su hash (el crudo nunca se guarda)
    const record = await db.emailVerificationToken.findUnique({
      where: { tokenHash: hashVerificationToken(token) },
      select: { id: true, userId: true, expiresAt: true, usedAt: true },
    });

    if (!record) {
      return NextResponse.json(
        { error: "El enlace de confirmación no es válido. Inicia sesión con tu correo y contraseña: si tu cuenta sigue sin confirmar, te ofreceremos enviarte un enlace nuevo." },
        { status: 400 }
      );
    }

    if (record.usedAt) {
      // ¿Se consumió por CONFIRMACIÓN o fue INVALIDADO al pedirse un enlace
      // nuevo? El estado de la cuenta lo distingue (mismo usedAt para ambos).
      const owner = await db.user.findUnique({
        where: { id: record.userId },
        select: { emailVerified: true },
      });
      return NextResponse.json(
        {
          error: owner?.emailVerified
            ? "Este enlace ya fue usado y tu correo ya está confirmado. Inicia sesión con tu correo y contraseña."
            : "Este enlace fue invalidado (se generó uno nuevo al pedir otro reenvío). Inicia sesión con tu correo y contraseña: si tu cuenta sigue sin confirmar, te ofreceremos enviarte un enlace nuevo.",
        },
        { status: 400 }
      );
    }

    if (record.expiresAt.getTime() < Date.now()) {
      return NextResponse.json(
        { error: "El enlace de confirmación expiró (dura 24 horas). Inicia sesión con tu correo y contraseña: si tu cuenta sigue sin confirmar, te ofreceremos enviarte un enlace nuevo." },
        { status: 400 }
      );
    }

    // Confirmar: token consumido + cuenta verificada. Dos escrituras
    // secuenciales (estilo del resto del código, sin $transaction con el
    // adaptador libsql): si el proceso muriera entre ambas, el usuario pide
    // «Reenviar enlace» y obtiene uno nuevo — sin riesgo de bloqueo.
    await db.emailVerificationToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    });
    await db.user.update({
      where: { id: record.userId },
      data: { emailVerified: true },
    });

    const user = await db.user.findUnique({
      where: { id: record.userId },
      select: { email: true, nombre: true },
    });

    return NextResponse.json({
      ok: true,
      email: user?.email || null,
      nombre: user?.nombre || null,
    });
  } catch (err) {
    console.error("[auth/verificar-correo]", err);
    return NextResponse.json(
      { error: "No pudimos confirmar tu correo. Intenta de nuevo." },
      { status: 500 }
    );
  }
}
