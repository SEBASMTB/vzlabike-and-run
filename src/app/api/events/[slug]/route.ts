import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";

// Nunca cachear: el evento se edita desde el admin y la web pública debe
// reflejar los cambios al instante (sin caché de build ni de CDN).
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    // Solo el evento (sin incluir la relación registrations completa para
    // evitar errores de tipos con imágenes base64); el conteo de inscritos
    // se obtiene en una consulta aparte y se expone como registrationCount
    // para que la página pública calcule los cupos disponibles reales.
    const event = await db.event.findUnique({
      where: { slug },
    });

    if (!event) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    let registrationCount = 0;
    try {
      registrationCount = await db.registration.count({
        where: { eventId: event.id },
      });
    } catch {
      registrationCount = 0;
    }

    // Seguridad: los correos del cliente/organizador (notificationEmails)
    // JAMÁS se exponen por la API pública; solo el admin los lee vía
    // /api/admin/events/[id].
    const { notificationEmails: _hiddenEmails, ...publicEvent } = event;

    return NextResponse.json(
      { ...publicEvent, registrationCount },
      { headers: { "Cache-Control": "no-store, must-revalidate" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Error al obtener evento" },
      { status: 500 }
    );
  }
}
