/**
 * DELETE /api/auth/mi-cuenta — "Dar de baja mi cuenta"
 *
 * Permite a un usuario de la comunidad eliminar SU PROPIA cuenta de forma
 * permanente desde Mi Perfil → Mi Cuenta. Requiere sesión válida y la
 * contraseña de la cuenta (evita borrados accidentales o por sesión ajena).
 *
 * Qué se elimina:
 *  - La fila User (acceso, nombre mostrado, vinculación con Runner).
 *  - Sus PasswordResetToken (limpieza explícita, sin depender del cascade).
 *
 * Qué SE CONSERVA (intacto):
 *  - Runner vinculado: es el historial deportivo por cédula del atleta.
 *  - Registration: son datos de organización del evento (snapshots con
 *    nombre/email propios; el panel admin sigue gestionándolos).
 *  - El acceso al panel admin: es independiente (ADMIN_PASSWORD), nunca
 *    depende de esta tabla.
 *
 * Sin correos: la baja es silenciosa (no forma parte del flujo de emails).
 * Respuesta: cookie de sesión eliminada; el token previo queda inútil
 * automáticamente (getSessionUser valida contra BD y el usuario ya no existe).
 */
import { NextRequest, NextResponse } from "next/server";
import { db, getDb } from "@/lib/db";
import {
  getSessionUser,
  verifyPassword,
  clearSessionCookie,
} from "@/lib/user-auth";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export async function DELETE(request: NextRequest) {
  try {
    // Anti abuso: acción destructiva, 5 por 15 min por IP
    const limit = rateLimit(request, RATE_LIMITS.accountDeletion);
    if (!limit.success) {
      return NextResponse.json(
        { error: "Demasiadas solicitudes. Espera unos minutos e intenta de nuevo." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
      );
    }

    // Asegura init/DDL de BD también en desarrollo
    await getDb();

    const session = await getSessionUser(request);
    if (!session) {
      return NextResponse.json(
        { error: "Debes iniciar sesión" },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    const password = typeof body?.password === "string" ? body.password : "";
    if (!password) {
      return NextResponse.json(
        { error: "Escribe tu contraseña para confirmar la baja" },
        { status: 400 }
      );
    }

    const user = await db.user.findUnique({ where: { id: session.id } });
    if (!user) {
      return NextResponse.json(
        { error: "Debes iniciar sesión" },
        { status: 401 }
      );
    }

    // Confirmación por contraseña: sin ella no se borra nada
    if (!verifyPassword(password, user.passwordHash)) {
      return NextResponse.json(
        {
          error:
            "Contraseña incorrecta. La cuenta NO fue eliminada — verifica e intenta de nuevo.",
        },
        { status: 400 }
      );
    }

    // 1) Tokens de recuperación del usuario (limpieza explícita)
    await db.passwordResetToken.deleteMany({ where: { userId: user.id } });

    // 2) La cuenta. Runner e inscripciones se conservan (historial deportivo).
    await db.user.delete({ where: { id: user.id } });

    const response = NextResponse.json({
      ok: true,
      message:
        "Tu cuenta ha sido dada de baja. Tus inscripciones e historial deportivo permanecen en los eventos.",
    });
    // Cierra la sesión: sin cookie, sin token, sin cuenta
    return clearSessionCookie(response);
  } catch (err) {
    console.error("[auth/mi-cuenta DELETE]", err);
    return NextResponse.json(
      { error: "No pudimos dar de baja la cuenta. Intenta de nuevo." },
      { status: 500 }
    );
  }
}
