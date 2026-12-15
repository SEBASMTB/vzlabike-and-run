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
import { buildDocumentPdf, type PdfHeaderImages } from "@/lib/pdf";
import { loadEventFicha, buildEventFichaText } from "@/lib/event-ficha";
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

    // Reglamento automático por disciplina + cláusulas propias del organizador
    // + FICHA TÉCNICA DEL EVENTO (distancias, categorías, cronograma y ventana
    // de inscripciones tomadas de la BD real — sin datos personales). Si la
    // ficha falla por cualquier motivo, el PDF sigue generándose igual que
    // siempre (degradación elegante, jamás un botón muerto en el correo).
    let fichaText = "";
    try {
      fichaText = buildEventFichaText(await loadEventFicha(event.id));
    } catch {}
    const autoText = generateReglamentoDocument(
      {
        title: event.title,
        date: event.date,
        location: event.location,
        organizer: event.organizer,
        sportType: event.sportType,
      },
      "es", // el PDF descargable SIEMPRE en español (igual que el resto del papel)
      fichaText || undefined
    );
    const customRules = (event.rules || "").trim();
    const documentText = customRules
      ? `${autoText}\n\n${"CLÁUSULAS PROPIAS DEL ORGANIZADOR (complementarias)"}\n${customRules}`
      : autoText;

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
