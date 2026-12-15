import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { computeTakenByDistance, computeDistanceSlots } from "@/lib/distances";
import { ensureLegacyDistanceTabs } from "@/lib/legacy-distances";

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

    // ── BORRADOR (clonación de eventos): published = 0 → invisible al público ──
    // El clon nace inactivo y NO se puede abrir por URL directa: el detalle
    // responde exactamente igual que un evento inexistente (404, sin revelar
    // que existe). El admin lo edita vía /api/admin/events/[id] y lo publica
    // con el switch «Activo» del panel — en ese momento vuelve a servirse aquí.
    if (!event.published) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    // Migración automática de eventos legacy (distancias en texto plano
    // "6K, 10K, 21K" sin pestañas): crea las pestañas la primera vez para
    // que el formulario público muestre el selector de distancia.
    await ensureLegacyDistanceTabs(event.id);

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
    // Igualmente los patrocinadores (sponsors / sponsorsLogos): son la
    // cartera de clientes y NO se exponen al público (ni en pantalla ni en
    // el JSON). La base de datos y el panel admin siguen intactos — el
    // editor lee/escribe vía /api/admin/events/[id] y la carga server-side.
    const {
      notificationEmails: _hiddenEmails,
      sponsors: _hiddenSponsors,
      sponsorsLogos: _hiddenSponsorsLogos,
      ...publicEvent
    } = event;

    // ── Pestañas de distancia (módulo de distancias 1–42 km / recreativa) ──
    // Solo activas, con cupos VIVOS por distancia (inscripciones directas +
    // vía sus categorías) y flag "agotada". Campos 100% públicos: nada de
    // datos sensibles ni correos del organizador.
    let distances: Array<Record<string, unknown>> = [];
    try {
      const [distRows, catRows, regRows] = await Promise.all([
        db.eventDistance.findMany({
          where: { eventId: event.id, active: true },
          orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
        }),
        db.category.findMany({
          where: { eventId: event.id },
          select: { id: true, distanceId: true },
        }),
        db.registration.findMany({
          where: { eventId: event.id },
          select: { distanceId: true, categoryId: true },
        }),
      ]);
      const taken = computeTakenByDistance(
        regRows,
        catRows,
        distRows.map((d) => d.id)
      );
      distances = distRows.map((d) => {
        const slots = computeDistanceSlots(d.maxParticipants, taken.get(d.id) || 0);
        return {
          id: d.id,
          label: d.label,
          distanceKm: d.distanceKm,
          isRecreativa: d.isRecreativa,
          maxParticipants: d.maxParticipants,
          price: d.price,
          priceBs: d.priceBs,
          // Moneda de la pestaña ('' = hereda la del evento): 'USD' | 'EUR'
          currency: d.currency || "",
          taken: slots.taken,
          remaining: slots.remaining,
          soldOut: slots.soldOut,
          categoryCount: catRows.filter((c) => c.distanceId === d.id).length,
        };
      });
    } catch {
      distances = [];
    }

    return NextResponse.json(
      { ...publicEvent, registrationCount, distances },
      { headers: { "Cache-Control": "no-store, must-revalidate" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Error al obtener evento" },
      { status: 500 }
    );
  }
}
