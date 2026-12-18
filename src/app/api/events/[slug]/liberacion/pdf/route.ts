/**
 * ============================================================
 * GET /api/events/[slug]/liberacion/pdf
 *
 * DESCARGA DIRECTA en PDF de la Declaración de Liberación de
 * Responsabilidad del evento (generada automáticamente).
 *
 * - Sin parámetros: plantilla del evento (datos y fecha reales).
 * - ?reg=<id>&t=<firma HMAC>: documento PRE-RELLENADO con los
 *   datos del atleta (y compañero/a de dupla) + modalidad/
 *   distancia, categoría y dorsal cuando están asignados.
 *   Sin firma válida se sirve la plantilla (nunca datos personales).
 *
 * Content-Disposition: attachment → el navegador DESCARGA el PDF
 * en lugar de abrirlo (botón "descarga directa" en correo y portal).
 * ============================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { generateWaiverCompactDocument } from "@/lib/waiver";
import { disciplinaLabel, loadWaiverContext } from "@/lib/waiver-doc";
import { buildWaiverLetterPdf, type PdfHeaderImages } from "@/lib/pdf";
import {
  loadWaiverLogoBlack,
  loadAnniversarySeal,
} from "@/lib/pdf-images";
import { fixKnownTypos } from "@/lib/ortografia";

interface RouteParams {
  params: Promise<{ slug: string }>;
}

export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { slug } = await params;
    const reg = request.nextUrl.searchParams.get("reg") || undefined;
    const t = request.nextUrl.searchParams.get("t") || undefined;

    const ctx = await loadWaiverContext(slug, reg, t);
    if (!ctx.event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }
    const event = ctx.event;

    const documentText = generateWaiverCompactDocument({
      event: {
        title: event.title,
        date: event.date,
        organizer: fixKnownTypos(event.organizer) || "Venezuela Bike and Run",
        location: fixKnownTypos(event.location),
        disciplina: disciplinaLabel(event.sportType),
      },
      athlete: ctx.athlete,
      partner: ctx.partner,
      isDupla: ctx.isDupla,
    });

    // MEMBRETE LEGAL (una hoja carta): logo VBR en NEGRO a la izquierda +
    // sello dorado «25 Anniversary» a la derecha (assets del repo). Si
    // cualquier imagen falla se genera el PDF igual, sin membrete — jamás
    // un botón muerto en el correo.
    let headerImages: PdfHeaderImages | null = null;
    try {
      const [logo, seal] = await Promise.all([
        loadWaiverLogoBlack(),
        loadAnniversarySeal(),
      ]);
      if (logo || seal) headerImages = { logo, thumb: seal };
    } catch {}

    // UNA HOJA CARTA con fuente de máquina de escribir (Courier) en todo
    // el documento y el título CENTRADO bajo el membrete — el generador
    // auto-ajusta el tamaño hasta que el documento cabe en 1 sola página.
    const pdfBytes = await buildWaiverLetterPdf({
      text: documentText,
      docTitle: "Declaración de Liberación de Responsabilidad",
      headerImages,
    });

    const pdfBuffer = Buffer.from(pdfBytes);

    const suffix = ctx.athlete ? (ctx.isDupla ? "-dupla" : "-atleta") : "";
    const filename = `liberacion-${event.slug}${suffix}.pdf`;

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
    console.error(`[API liberacion-pdf] Error:`, err);
    return NextResponse.json(
      { error: "No se pudo generar el PDF de la liberación" },
      { status: 500 }
    );
  }
}

export const dynamic = "force-dynamic";
