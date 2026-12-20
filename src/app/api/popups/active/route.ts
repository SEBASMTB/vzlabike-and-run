import { db } from "@/lib/db";
import { NextResponse } from "next/server";

// La lista de pop-ups activos puede cambiar en cualquier momento desde el
// panel admin (Admin → Pop-ups): la respuesta pública nunca se cachea.
export const dynamic = "force-dynamic";

/**
 * GET /api/popups/active
 *
 * Pop-ups VISIBLES para el sitio público: activos y dentro de su vigencia
 * programada (startAt/endAt, null = sin límite por ese extremo). Ordenados
 * del más reciente al más antiguo; el componente <SitePopup /> muestra el
 * primero que el visitante no haya cerrado todavía.
 *
 * PÚBLICO (sin auth): solo devuelve contenido de marketing — nunca expone
 * datos de usuarios ni configuración sensible.
 */
export async function GET() {
  try {
    await db; // garantiza init/DDL de BD también en desarrollo
    const now = new Date();

    const popups = await db.popup.findMany({
      where: {
        active: true,
        AND: [
          { OR: [{ startAt: null }, { startAt: { lte: now } }] },
          { OR: [{ endAt: null }, { endAt: { gte: now } }] },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: {
        id: true,
        title: true,
        message: true,
        imageUrl: true,
        primaryText: true,
        primaryUrl: true,
        secondaryText: true,
        secondaryUrl: true,
        audience: true,
        updatedAt: true,
        // Fondo configurable del cuadro (validado/normalizado al guardar)
        bgType: true,
        bgColor: true,
        bgGradient: true,
        bgImageUrl: true,
        bgOverlay: true,
      },
    });

    return NextResponse.json(
      { popups },
      { headers: { "Cache-Control": "no-store, must-revalidate" } }
    );
  } catch (err) {
    console.error("[API popups/active] Error:", err);
    // Degradación elegante: sin pop-up, el sitio sigue funcionando igual
    return NextResponse.json({ popups: [] });
  }
}
