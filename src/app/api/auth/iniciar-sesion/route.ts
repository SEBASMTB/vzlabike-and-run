/**
 * POST /api/auth/iniciar-sesion
 *
 * Inicio de sesión de la comunidad con correo + contraseña.
 * Al validar, crea la cookie de sesión (vbr_user_token, 30 días).
 * Si el usuario tiene Runner vinculado, /api/auth/me desplegará
 * su ficha e historial automáticamente.
 */
import { NextRequest, NextResponse } from "next/server";
import { db, getDb } from "@/lib/db";
import {
  createUserToken,
  normalizeCedula,
  setSessionCookie,
  verifyPassword,
} from "@/lib/user-auth";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  try {
    // Límite dedicado ANTI FUERZA BRUTA: 10 intentos/min por IP
    // (antes usaba el límite general de 60/min, demasiado permisivo)
    const limit = rateLimit(request, RATE_LIMITS.userAuth);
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

    const identificador = String(body.email || "").trim();
    const password = String(body.password || "");

    if (!identificador || !password) {
      return NextResponse.json(
        { error: "Correo (o cédula) y contraseña son obligatorios" },
        { status: 400 }
      );
    }

    // Identificador: correo (contiene @) O cédula (búsqueda vía Runner vinculado)
    let user: {
      id: string;
      email: string;
      nombre: string;
      passwordHash: string;
      emailVerified: boolean;
    } | null = null;

    if (identificador.includes("@")) {
      const email = identificador.toLowerCase();
      user = await db.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          nombre: true,
          passwordHash: true,
          emailVerified: true,
        },
      });
    } else {
      const cedula = normalizeCedula(identificador);
      if (cedula.length >= 5) {
        const byRunner = await db.user.findFirst({
          where: { runner: { cedula } },
          select: {
            id: true,
            email: true,
            nombre: true,
            passwordHash: true,
            emailVerified: true,
          },
        });
        user = byRunner;
      }
    }

    // Mensaje genérico: no revelar si el identificador existe o no
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json(
        { error: "Correo/cédula o contraseña incorrectos" },
        { status: 401 }
      );
    }

    // ── BLOQUEO hasta confirmar el correo ──
    // Cuentas creadas con el flujo nuevo quedan emailVerified=false hasta
    // pulsar «Confirmar mi cuenta» del correo (enlace de 24 h). El mensaje
    // incluye needsVerification=true para que el login muestre «Reenviar
    // enlace». Las cuentas ANTERIORES a la verificación (DEFAULT true) y las
    // creadas por el panel entran sin cambios.
    if (!user.emailVerified) {
      return NextResponse.json(
        {
          error:
            "Tu cuenta aún no está confirmada: te enviamos un enlace «Confirmar mi cuenta» a tu correo (revisa también spam/promociones). El enlace dura 24 horas.",
          needsVerification: true,
        },
        { status: 403 }
      );
    }

    const token = createUserToken(user.id);
    const response = NextResponse.json({
      ok: true,
      user: { id: user.id, email: user.email, nombre: user.nombre },
    });
    return setSessionCookie(response, token);
  } catch (err) {
    console.error("[auth/iniciar-sesion]", err);
    return NextResponse.json(
      { error: "No pudimos iniciar sesión. Intenta de nuevo." },
      { status: 500 }
    );
  }
}
