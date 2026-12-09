/**
 * ============================================================
 * GET /api/events/[slug]/reglamento/pdf
 *
 * DESCARGA DIRECTA en PDF del Reglamento Oficial del evento,
 * generado AUTOMÁTICAMENTE según la disciplina del evento
 * (running → RUNNING/ATLETISMO · cycling → CICLISMO/DMTB) con
 * las cláusulas oficiales de Venezuela Bike and Run. Si el
 * organizador cargó texto propio (event.rules) se AÑADE al final.
 *
 * Público (sin datos personales): igual que la página del evento.
 * Content-Disposition: attachment → descarga directa.
 * ============================================================
 */

import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { generateReglamentoDocument } from "@/lib/reglamento";
import { buildDocumentPdf } from "@/lib/pdf";

interface RouteParams {
  params: Promise<{ slug: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { slug } = await params;
    const event = await db.event.findUnique({ where: { slug } });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    // Reglamento automático por disciplina + cláusulas propias del organizador
    const autoText = generateReglamentoDocument({
      title: event.title,
      date: event.date,
      location: event.location,
      organizer: event.organizer,
      sportType: event.sportType,
    });
    const customRules = (event.rules || "").trim();
    const documentText = customRules
      ? `${autoText}\n\n${"CLÁUSULAS PROPIAS DEL ORGANIZADOR (complementarias)"}\n${customRules}`
      : autoText;

    const pdfBytes = await buildDocumentPdf({
      docTitle: `Reglamento Oficial — ${event.title}`,
      text: documentText,
    });

    const filename = `reglamento-${event.slug}.pdf`;

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error(`[API reglamento-pdf] Error:`, err);
    return NextResponse.json(
      { error: "No se pudo generar el PDF del reglamento" },
      { status: 500 }
    );
  }
}

export const dynamic = "force-dynamic";
