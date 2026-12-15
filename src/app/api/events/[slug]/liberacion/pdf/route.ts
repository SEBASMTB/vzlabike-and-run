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
import { generateWaiverDocument } from "@/lib/waiver";
import { disciplinaLabel, loadWaiverContext } from "@/lib/waiver-doc";
import { buildDocumentPdf } from "@/lib/pdf";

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

    const documentText = generateWaiverDocument({
      event: {
        title: event.title,
        date: event.date,
        organizer: event.organizer || "VzlaBike and Run®",
        location: event.location,
        disciplina: disciplinaLabel(event.sportType),
      },
      athlete: ctx.athlete,
      partner: ctx.partner,
      isDupla: ctx.isDupla,
    });

    const pdfBytes = await buildDocumentPdf({
      docTitle: `Declaración de Liberación de Responsabilidad — ${event.title}`,
      text: documentText,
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
