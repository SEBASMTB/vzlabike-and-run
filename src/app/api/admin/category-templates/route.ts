import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

/**
 * API: /api/admin/category-templates  (solo admin)
 *
 * Plantillas de categorías GUARDADAS por el organizador — reutilizables en
 * futuros eventos o distancias sin volver a armarlas desde cero.
 *
 *  GET   → { templates: [{ id, name, sportType, rowCount, rows, updatedAt }] }
 *  POST  → body { name, sportType?, rows: [{name,minAge,maxAge,gender,distanceKm,price,modality?,isDiscapacidad?}] }
 *
 * Las filas se guardan SIN lotes de dorsales ni ids: al aplicar una plantilla
 * SOLO se escriben las categorías de la pestaña/distance activa del evento
 * destino (aislamiento por pestaña) — nunca afecta a otras distancias.
 */

interface TemplateRowInput {
  name?: unknown;
  minAge?: unknown;
  maxAge?: unknown;
  gender?: unknown;
  distanceKm?: unknown;
  price?: unknown;
  /** Modalidad de la fila: 'INDIVIDUAL' | 'DUPLA' (se conserva al aplicar) */
  modality?: unknown;
  /** Categoría Discapacidad (Task B): se conserva en la plantilla para que al
   *  aplicarla la pestaña vuelva a tener su fila Discapacidad. */
  isDiscapacidad?: unknown;
}

interface NormalizedRow {
  name: string;
  minAge: number;
  maxAge: number;
  gender: string;
  distanceKm: string;
  price: string;
  modality?: string;
  isDiscapacidad?: boolean;
}

/** Valida y normaliza una fila de plantilla (estricto, sin basura histórica) */
function normalizeRow(r: TemplateRowInput): NormalizedRow | null {
  if (!r || typeof r.name !== "string" || !r.name.trim()) return null;
  const minAge = Number(r.minAge);
  const maxAge = Number(r.maxAge);
  if (!Number.isFinite(minAge) || !Number.isFinite(maxAge)) return null;
  const min = Math.max(0, Math.min(120, Math.round(minAge)));
  const maxRaw = Math.max(min, Math.round(Number.isFinite(maxAge) ? maxAge : 99));
  const max = Math.min(999, maxRaw);
  // Género de texto LIBRE (M, F, MIXTO o el texto del organizador): la
  // plantilla conserva lo escrito — nunca lo reescribe a MIXTO.
  const gender =
    typeof r.gender === "string" && r.gender.trim()
      ? r.gender.trim().slice(0, 24)
      : "MIXTO";
  const distanceKm =
    r.distanceKm === null || r.distanceKm === undefined ? "" : String(r.distanceKm);
  const price = r.price === null || r.price === undefined ? "0" : String(r.price);
  const modality = r.modality === "DUPLA" ? "DUPLA" : undefined;
  return {
    name: r.name.trim().slice(0, 80),
    minAge: min,
    maxAge: max,
    gender,
    distanceKm,
    price,
    ...(modality ? { modality } : {}),
    ...(r.isDiscapacidad === true ? { isDiscapacidad: true } : {}),
  };
}

// GET - Listar plantillas guardadas (más recientes primero)
export async function GET(request: NextRequest) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const templates = await db.categoryTemplate.findMany({
      orderBy: { updatedAt: "desc" },
    });

    return NextResponse.json({
      templates: templates.map((t) => {
        let rows: NormalizedRow[] = [];
        try {
          const parsed = JSON.parse(t.rowsJson || "[]");
          if (Array.isArray(parsed)) {
            rows = parsed
              .map((r) => normalizeRow(r as TemplateRowInput))
              .filter((r): r is NormalizedRow => r !== null);
          }
        } catch {
          rows = [];
        }
        return {
          id: t.id,
          name: t.name,
          sportType: t.sportType,
          rowCount: rows.length,
          rows,
          updatedAt: t.updatedAt,
        };
      }),
    });
  } catch (err) {
    console.error("[API admin category-templates] GET error:", err);
    return NextResponse.json(
      { error: "Error al obtener las plantillas" },
      { status: 500 }
    );
  }
}

// POST - Guardar la pestaña actual como plantilla reutilizable
export async function POST(request: NextRequest) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const body = await request.json();
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    if (!name) {
      return NextResponse.json(
        { error: "El nombre de la plantilla es obligatorio" },
        { status: 400 }
      );
    }

    const rawRows: TemplateRowInput[] = Array.isArray(body?.rows) ? body.rows : [];
    const rows = rawRows
      .map((r) => normalizeRow(r))
      .filter((r): r is NormalizedRow => r !== null);
    if (rows.length === 0) {
      return NextResponse.json(
        { error: "La plantilla necesita al menos una categoría válida" },
        { status: 400 }
      );
    }

    const sportType =
      typeof body?.sportType === "string" && body.sportType.trim()
        ? body.sportType.trim()
        : "running";

    const created = await db.categoryTemplate.create({
      data: {
        name: name.slice(0, 60),
        sportType,
        rowsJson: JSON.stringify(rows),
      },
    });

    return NextResponse.json({
      template: {
        id: created.id,
        name: created.name,
        sportType: created.sportType,
        rowCount: rows.length,
        rows,
        updatedAt: created.updatedAt,
      },
    });
  } catch (err) {
    console.error("[API admin category-templates] POST error:", err);
    return NextResponse.json(
      { error: "Error al guardar la plantilla" },
      { status: 500 }
    );
  }
}
