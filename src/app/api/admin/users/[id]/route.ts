import { db, getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { hashPassword } from "@/lib/user-auth";
import { generateTemporaryPassword } from "@/lib/password-reset";

/**
 * API: /api/admin/users/[id]  (solo admin)
 *
 * PATCH → asignar/restablecer la contraseña de una cuenta de la comunidad
 *         (flujo "¿Olvidaste tu contraseña?" cuando RESEND_API_KEY aún no
 *         está configurada, o cuando el organizador prefiere hacerlo a mano).
 *
 * Body: { newPassword?: string }
 * - Si newPassword viene vacío/ausente → se genera una clave temporal
 *   legible (8 caracteres, sin 0/O/1/I) y se devuelve en la respuesta para
 *   que el admin pueda compartirla. Se muestra UNA sola vez.
 * - La clave se guarda cifrada (scrypt, mismo esquema del registro).
 * - Se invalidan los tokens de recuperación pendientes del usuario.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    await getDb();

    const { id } = await params;
    const body = await request.json().catch(() => ({}));

    const user = await db.user.findUnique({ where: { id }, select: { id: true, email: true } });
    if (!user) {
      return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
    }

    const provided = String(body?.newPassword || "");
    let temporaryPassword: string | null = null;

    if (provided) {
      // Misma regla mínima que el registro
      if (provided.length < 6) {
        return NextResponse.json(
          { error: "La contraseña debe tener al menos 6 caracteres" },
          { status: 400 }
        );
      }
    } else {
      temporaryPassword = generateTemporaryPassword();
    }

    const finalPassword = provided || temporaryPassword!;

    await db.user.update({
      where: { id },
      data: { passwordHash: hashPassword(finalPassword), updatedAt: new Date() },
    });

    // Higiene: invalida cualquier token de recuperación pendiente del usuario
    await db.passwordResetToken.updateMany({
      where: { userId: id, usedAt: null },
      data: { usedAt: new Date() },
    });

    console.log(`[API admin users] contraseña asignada por admin a ${user.email}`);

    return NextResponse.json({
      ok: true,
      // Solo se devuelve cuando el admin NO la escribió (clave generada):
      // la ve una sola vez aquí, nunca vuelve a estar disponible.
      temporaryPassword,
    });
  } catch (err) {
    console.error("[API admin users] PATCH error:", err);
    return NextResponse.json(
      { error: "Error al actualizar la contraseña" },
      { status: 500 }
    );
  }
}
