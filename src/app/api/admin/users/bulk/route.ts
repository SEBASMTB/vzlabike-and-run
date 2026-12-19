import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { cedulaLookupVariants } from "@/lib/cedula";

/**
 * POST /api/admin/users/bulk  (solo admin)
 *
 * BLOQUEAR / DESBLOQUEAR cuentas de la comunidad en masa:
 *  - Por selección: ids de User.
 *  - Por cédula: cedulas del atleta vinculado (Runner).
 *
 * Una cuenta BLOQUEADA no puede iniciar sesión ni registrarse: recibe un
 * mensaje claro y profesional con el motivo y el contacto del organizador.
 * Las sesiones existentes mueren solas en el siguiente guard de sesión
 * (getSessionUser trata blocked=true como sin sesión). Jamás bloquea cuentas
 * admin (protección contra auto-cierre del panel).
 *
 * Body: { action: "bloquear" | "desbloquear", ids?: string[], cedulas?: string[], reason?: string }
 */
export async function POST(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    await db.$queryRaw`SELECT 1`; // asegura init/DDL (columna blocked) también en dev
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
    }

    const action = String(body.action || "");
    if (!["bloquear", "desbloquear"].includes(action)) {
      return NextResponse.json(
        { error: "Acción no válida (bloquear | desbloquear)" },
        { status: 400 }
      );
    }

    const ids: string[] = Array.isArray(body.ids) ? body.ids.map(String).filter(Boolean) : [];
    // Cédulas: se resuelven TOLERANTEMENTE por variantes de formato (los
    // importados guardan dígitos pelados; el admin puede escribir V-89123456)
    const cedulaVariantsList = Array.isArray(body.cedulas)
      ? [
          ...new Set(
            (body.cedulas as unknown[])
              .flatMap((c) => cedulaLookupVariants(String(c ?? "")))
              .filter(Boolean)
          ),
        ]
      : [];

    if (ids.length === 0 && cedulaVariantsList.length === 0) {
      return NextResponse.json(
        { error: "Selecciona al menos una cuenta (ids o cédulas)" },
        { status: 400 }
      );
    }

    // Resolver cuentas por ids y por cédulas del Runner vinculado
    const targets = await db.user.findMany({
      where: {
        OR: [
          ...(ids.length > 0 ? [{ id: { in: ids } }] : []),
          ...(cedulaVariantsList.length > 0
            ? [{ runner: { cedula: { in: cedulaVariantsList } } }]
            : []),
        ],
      },
      select: { id: true, email: true, nombre: true, role: true, blocked: true },
    });

    if (targets.length === 0) {
      return NextResponse.json(
        { error: "No se encontró ninguna cuenta con esos datos" },
        { status: 404 }
      );
    }

    const blocked = action === "bloquear";
    const reason = blocked ? String(body.reason || "Restringida por el organizador").slice(0, 200) : "";

    // Protección: nunca bloquear cuentas admin
    const bloqueables = blocked ? targets.filter((u) => u.role !== "admin") : targets;
    const protegidas = targets.length - bloqueables.length;

    let ok = 0;
    for (const u of bloqueables) {
      try {
        await db.user.update({
          where: { id: u.id },
          data: {
            blocked,
            blockedReason: blocked ? reason : null,
            updatedAt: new Date(),
          },
        });
        ok++;
      } catch {
        // fila a fila: un fallo no aborta el lote
      }
    }

    return NextResponse.json({
      action,
      ok,
      fail: bloqueables.length - ok,
      protegidas,
      targets: bloqueables.map((u) => ({ id: u.id, email: u.email, nombre: u.nombre })),
    });
  } catch (err) {
    console.error("[API admin users bulk] Error:", err);
    return NextResponse.json(
      { error: "Error en la acción masiva de usuarios" },
      { status: 500 }
    );
  }
}
