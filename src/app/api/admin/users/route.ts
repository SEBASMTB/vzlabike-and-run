import { db, getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

/**
 * API: /api/admin/users  (solo admin)
 *
 * GET → RÉCORD COMPLETO de las cuentas de la comunidad (User) para el panel
 *       "Usuarios": datos de la cuenta (correo, nombre visible, rol, fecha de
 *       registro, estado de verificación, estado de restricción blocked) +
 *       ficha del atleta vinculado (tipo y número de documento, nombre
 *       completo, fecha de nacimiento, género, contactos, domicilio, talla,
 *       equipo) + conteo de inscripciones. Nunca incluye passwordHash ni
 *       datos médicos.
 *       ?q= filtra por correo, nombre, cédula o documento del atleta
 *       (contiene, sin distinguir mayúsculas).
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
            {
              runner: {
                OR: [
                  { cedula: { contains: q } },
                  { nombres: { contains: q } },
                  { apellidos: { contains: q } },
                ],
              },
            },
          ],
        }
      : undefined;

    const [users, total] = await Promise.all([
      db.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          nombre: true,
          role: true,
          createdAt: true,
          emailVerified: true,
          blocked: true,
          blockedReason: true,
          runnerId: true,
          runner: {
            select: {
              cedula: true,
              documentType: true,
              nombres: true,
              apellidos: true,
              fechaNacimiento: true,
              genero: true,
              email: true,
              telefono: true,
              pais: true,
              estado: true,
              ciudad: true,
              team: true,
              tallaFranela: true,
              _count: { select: { registrations: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
      db.user.count({ where }),
    ]);

    return NextResponse.json({ ok: true, total, users });
  } catch (err) {
    console.error("[API admin users] GET error:", err);
    return NextResponse.json(
      { error: "Error al cargar los usuarios" },
      { status: 500 }
    );
  }
}
