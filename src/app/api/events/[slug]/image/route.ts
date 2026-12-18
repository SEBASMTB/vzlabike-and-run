import { getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/events/[slug]/image?variant=main|horizontal|vertical|soldout
 *
 * Sirve la imagen principal / banner / «Cupos agotados» del evento guardada
 * en la base de datos (data URL base64 subida desde el panel admin) como
 * respuesta binaria con cabeceras de caché, para que las TARJETAS de la web
 * pública puedan mostrar la imagen sin tener que descargar el JSON completo
 * de eventos (que excluye las imágenes base64 por peso).
 *
 * variant:
 *   - main (default): bannerImage || imageUrl
 *   - horizontal:     bannerHorizontalUrl
 *   - vertical:       bannerVerticalUrl
 *   - soldout:        soldOutImage (aviso «Cupos agotados» del organizador)
 *
 * 404 si el evento no tiene imagen para la variante pedida (el público usa
 * ese 404 para caer al respaldo por defecto de VBR).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const variant = request.nextUrl.searchParams.get("variant") || "main";

    const db = await getDb();
    const event = await db.event.findUnique({
      where: { slug },
      select: {
        imageUrl: true,
        bannerImage: true,
        bannerHorizontalUrl: true,
        bannerVerticalUrl: true,
        soldOutImage: true,
      },
    });

    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    const raw =
      variant === "horizontal"
        ? event.bannerHorizontalUrl
        : variant === "vertical"
        ? event.bannerVerticalUrl
        : variant === "soldout"
        ? event.soldOutImage
        : event.bannerImage || event.imageUrl;

    if (!raw || !raw.startsWith("data:")) {
      return NextResponse.json(
        { error: "El evento no tiene imagen" },
        { status: 404 }
      );
    }

    // data:[<mime>][;base64],<data>  (sin flag /s para compatibilidad ES2017)
    const match = /^data:([^;,]+)(;base64)?,([\s\S]*)$/.exec(raw);
    if (!match) {
      return NextResponse.json({ error: "Formato de imagen inválido" }, { status: 422 });
    }
    const mime = match[1];
    const isBase64 = match[2] === ";base64";
    const body: Buffer = isBase64
      ? Buffer.from(match[3], "base64")
      : Buffer.from(decodeURIComponent(match[3]), "utf8");

    return new NextResponse(new Uint8Array(body), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Length": String(body.length),
        // Caché corta en CDN para que los cambios del admin se vean rápido,
        // pero suficientemente larga para no recargar la BD en cada visita.
        "Cache-Control": "public, max-age=60, stale-while-revalidate=86400",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch (err) {
    console.error("[API event image] Error:", err);
    return NextResponse.json(
      { error: "Error al obtener la imagen del evento" },
      { status: 500 }
    );
  }
}
