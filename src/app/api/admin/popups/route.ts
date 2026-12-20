import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { normalizePopupBgInput } from "@/lib/popup-bg";

/**
 * GET  /api/admin/popups  — lista TODOS los pop-ups (activos e inactivos)
 * POST /api/admin/popups  — crea un pop-up
 *
 * Panel Admin → Pop-ups. Título obligatorio; los enlaces pueden ser rutas
 * internas ("/registrarse") o URLs completas (https://…). Fechas ISO o null.
 */

const AUDIENCES = ["all", "guests"];

function normUrl(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  // Solo rutas internas de la propia web o URLs http(s) — nunca javascript:
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  if (/^https?:\/\//i.test(raw)) return raw;
  return "";
}

function parseDate(value: unknown): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = new Date(String(value));
  return isNaN(d.getTime()) ? null : d;
}

export async function GET(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const popups = await db.popup.findMany({
      orderBy: [{ createdAt: "desc" }],
    });
    return NextResponse.json({ popups });
  } catch (err) {
    console.error("[API admin popups GET] Error:", err);
    return NextResponse.json(
      { error: "Error al cargar los pop-ups" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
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
    // Tope de seguridad: la imagen viaja como data URI/URL en el JSON
    if (imageUrl.length > 3_500_000) {
      return NextResponse.json(
        { error: "La imagen es demasiado grande (máximo ~2.5 MB)" },
        { status: 413 }
      );
    }
    // Fondo configurable del cuadro: SIEMPRE normalizado (tipo válido, color
    // hex, preset conocido, imagen dentro del tope, overlay 25–85). Jamás CSS
    // libre — la normalización puede degradar a 'none' si algo no es válido.
    if (String(body.bgImageUrl ?? "").length > 3_500_000) {
      return NextResponse.json(
        { error: "La imagen de fondo es demasiado grande (máximo ~2.5 MB)" },
        { status: 413 }
      );
    }
    const bg = normalizePopupBgInput(body);

    const popup = await db.popup.create({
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
        bgType: bg.bgType,
        bgColor: bg.bgColor,
        bgGradient: bg.bgGradient,
        bgImageUrl: bg.bgImageUrl,
        bgOverlay: bg.bgOverlay,
      },
    });

    return NextResponse.json({ popup }, { status: 201 });
  } catch (err) {
    console.error("[API admin popups POST] Error:", err);
    return NextResponse.json(
      { error: "Error al crear el pop-up" },
      { status: 500 }
    );
  }
}
