import { db, getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

/**
 * API: /api/admin/users  (solo admin)
 *
 * GET → lista de cuentas de la comunidad (User) para el panel "Usuarios".
 *       Nunca incluye passwordHash ni datos sensibles.
 *       ?q= filtra por correo o nombre (contiene, sin distinguir mayúsculas).
 */
export async function GET(request: NextRequest) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    // Asegura init/DDL (crea PasswordResetToken si falta) también en dev
    await getDb();

    const q = request.nextUrl.searchParams.get("q")?.trim() || "";
    const where = q
      ? {
          OR: [
            { email: { contains: q } },
            { nombre: { contains: q } },
          ],
        }
      : undefined;

    const users = await db.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        nombre: true,
        role: true,
        createdAt: true,
        runnerId: true,
        runner: { select: { cedula: true, nombres: true, apellidos: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 500,
    });

    return NextResponse.json({ ok: true, users });
  } catch (err) {
    console.error("[API admin users] GET error:", err);
    return NextResponse.json(
      { error: "Error al cargar los usuarios" },
      { status: 500 }
    );
  }
}
