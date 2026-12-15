import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

/**
 * PUT    /api/admin/popups/[id]  — edita un pop-up (incluye el toggle activo)
 * DELETE /api/admin/popups/[id]  — elimina un pop-up
 *
 * Panel Admin → Pop-ups. Mismas validaciones que el POST de la colección.
 */

const AUDIENCES = ["all", "guests"];

function normUrl(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  if (/^https?:\/\//i.test(raw)) return raw;
  return "";
}

function parseDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = new Date(String(value));
  return isNaN(d.getTime()) ? null : d;
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const { id } = await params;
    const existing = await db.popup.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Pop-up no encontrado" }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
    }

    // Toggle rápido: solo cambia el switch "activo"
    if (body.__toggleActive === true) {
      const updated = await db.popup.update({
        where: { id },
        data: { active: !existing.active },
      });
      return NextResponse.json({ popup: updated });
    }

    const title = String(body.title ?? "").trim();
    if (!title) {
      return NextResponse.json(
        { error: "El título es obligatorio" },
        { status: 400 }
      );
    }

    const audience = AUDIENCES.includes(String(body.audience)) ? String(body.audience) : "all";
    const imageUrl = String(body.imageUrl ?? "");
    if (imageUrl.length > 3_500_000) {
      return NextResponse.json(
        { error: "La imagen es demasiado grande (máximo ~2.5 MB)" },
        { status: 413 }
      );
    }

    const popup = await db.popup.update({
      where: { id },
      data: {
        title,
        message: String(body.message ?? "").trim(),
        imageUrl,
        primaryText: String(body.primaryText ?? "").trim(),
        primaryUrl: normUrl(body.primaryUrl),
        secondaryText: String(body.secondaryText ?? "").trim(),
        secondaryUrl: normUrl(body.secondaryUrl),
        audience,
        active: Boolean(body.active),
        startAt: parseDate(body.startAt),
        endAt: parseDate(body.endAt),
      },
    });

    return NextResponse.json({ popup });
  } catch (err) {
    console.error("[API admin popups PUT] Error:", err);
    return NextResponse.json(
      { error: "Error al guardar el pop-up" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const { id } = await params;
    const existing = await db.popup.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Pop-up no encontrado" }, { status: 404 });
    }
    await db.popup.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[API admin popups DELETE] Error:", err);
    return NextResponse.json(
      { error: "Error al eliminar el pop-up" },
      { status: 500 }
    );
  }
}
