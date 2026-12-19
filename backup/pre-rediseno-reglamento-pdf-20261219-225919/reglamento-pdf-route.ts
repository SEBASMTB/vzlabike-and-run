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
import { composeReglamentoEvento } from "@/lib/reglamento-documento";
import { buildDocumentPdf, type PdfHeaderImages } from "@/lib/pdf";
import { loadVbrLogo, loadEventThumb } from "@/lib/pdf-images";
import { siteOriginFromRequest } from "@/lib/site-url";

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

    // Reglamento automático por disciplina + ficha técnica del evento real
    // + cláusulas propias del organizador — TODO por el compositor único
    // (reglamento-documento.ts), el mismo que usa la ficha pública y el
    // snapshot de auditoría de las inscripciones: página, PDF y snapshot
    // muestran SIEMPRE el mismo documento. Degradación elegante garantizada:
    // si la ficha falla, el documento base se genera igual.
    const { texto: documentText } = await composeReglamentoEvento({
      id: event.id,
      title: event.title,
      date: event.date,
      location: event.location,
      organizer: event.organizer,
      sportType: event.sportType,
      rules: event.rules,
    });

    // MEMBRETE: logo VBR + miniatura del evento (bannerImage/imageUrl). Si
    // cualquier imagen falla el PDF sigue generándose igual que siempre —
    // degradación elegante, jamás un botón muerto en el correo.
    let headerImages: PdfHeaderImages | null = null;
    try {
      const [logo, thumb] = await Promise.all([
        loadVbrLogo(),
        loadEventThumb(event.imageUrl, event.bannerImage, siteOriginFromRequest(request)),
      ]);
      if (logo || thumb) headerImages = { logo, thumb };
    } catch {}

    const pdfBytes = await buildDocumentPdf({
      docTitle: `Reglamento Oficial — ${event.title}`,
      text: documentText,
      headerImages,
    });

    const pdfBuffer = Buffer.from(pdfBytes);

    const filename = `reglamento-${event.slug}.pdf`;

    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(pdfBuffer.length),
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
