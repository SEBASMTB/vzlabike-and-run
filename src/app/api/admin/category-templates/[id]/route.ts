import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

/**
 * API: /api/admin/category-templates/[id]  (solo admin)
 *
 *  DELETE → elimina una plantilla guardada (las categorías YA aplicadas a un
 *           evento NO se tocan: la plantilla es solo la "receta" reutilizable).
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;

    const existing = await db.categoryTemplate.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Plantilla no encontrada" },
        { status: 404 }
      );
    }

    await db.categoryTemplate.delete({ where: { id } });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[API admin category-templates] DELETE error:", err);
    return NextResponse.json(
      { error: "Error al eliminar la plantilla" },
      { status: 500 }
    );
  }
}
