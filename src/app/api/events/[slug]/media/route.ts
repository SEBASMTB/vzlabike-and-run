import { db } from "@/lib/db";
import { NextResponse } from "next/server";

// El contenido de media se edita desde el panel admin: sin caché para que
// los cambios se vean al instante (igual que /api/events/[slug]).
export const dynamic = "force-dynamic";

/**
 * GET /api/events/[slug]/media
 *
 * Campos PESADOS del evento (imágenes base64 dentro del JSON): franela,
 * galería de premios, archivo del reglamento y mapas/recorridos.
 *
 * Forma parte de la optimización móvil del detalle del evento: la llamada
 * principal /api/events/[slug] ya NO lleva estos blobs (antes el celular
 * tenía que descargar TODOS los base64 antes de pintar nada); el cliente
 * pinta la página con la respuesta ligera y completa el contenido de media
 * con esta llamada en segundo plano.
 *
 * PÚBLICO: solo contenido ya visible en la página del evento.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const event = await db.event.findUnique({
      where: { slug },
      select: {
        published: true,
        shirtImage: true,
        prizesImages: true,
        rulesFile: true,
        routeMaps: true,
      },
    });

    // Borrador: misma respuesta que un evento inexistente (404)
    if (!event || !event.published) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    return NextResponse.json(
      {
        shirtImage: event.shirtImage || "",
        prizesImages: event.prizesImages || "[]",
        rulesFile: event.rulesFile || "",
        routeMaps: event.routeMaps || "[]",
      },
      { headers: { "Cache-Control": "no-store, must-revalidate" } }
    );
  } catch (err) {
    console.error("[API event media] Error:", err);
    return NextResponse.json(
      { error: "Error al obtener el contenido del evento" },
      { status: 500 }
    );
  }
}
