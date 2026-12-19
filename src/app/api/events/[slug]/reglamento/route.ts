/**
 * ============================================================
 * GET /api/events/[slug]/reglamento
 *
 * TEXTO del Reglamento General de Competencia del evento en JSON:
 *   { texto, version, actualizado }
 *
 * - `texto`:   documento íntegro generado AUTOMÁTICAMENTE para el
 *              evento (Artículos 1–12 por disciplina + ficha técnica
 *              con sus distancias/categorías/cronograma reales +
 *              cláusulas propias del organizador al final).
 * - `version`: huella sha256 (16 hex) del texto — la versión exacta
 *              que el wizard muestra y que la inscripción guarda en
 *              su snapshot de auditoría.
 *
 * Público (sin datos personales), igual que el PDF del reglamento.
 * La ficha pública lo consume para renderizar la sección Reglamento
 * de CADA evento con sus datos propios sin perder los artículos base.
 * ============================================================
 */

import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { composeReglamentoEvento } from "@/lib/reglamento-documento";

interface RouteParams {
  params: Promise<{ slug: string }>;
}

export async function GET(
  _request: NextRequest,
  { params }: RouteParams
) {
  try {
    const { slug } = await params;
    const event = await db.event.findUnique({
      where: { slug },
      select: {
        id: true,
        title: true,
        date: true,
        location: true,
        organizer: true,
        sportType: true,
        rules: true,
        updatedAt: true,
      },
    });
    if (!event) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    const { texto, version, fichaIncluida } = await composeReglamentoEvento(event);

    return NextResponse.json(
      {
        texto,
        version,
        fichaIncluida,
        actualizado: event.updatedAt?.toISOString() ?? null,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error(`[API reglamento] Error:`, err);
    return NextResponse.json(
      { error: "No se pudo generar el reglamento" },
      { status: 500 }
    );
  }
}

export const dynamic = "force-dynamic";
