import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import EventEditPage from "./EventEditPage";
import { computeTakenByDistance } from "@/lib/distances";
import { ensureLegacyDistanceTabs } from "@/lib/legacy-distances";
import { isDiscapacidadCategory } from "@/lib/discapacidad";

/**
 * Serializa fechas de forma tolerante para el cliente. Si el dato llega
 * vacío, corrupto o en un formato inesperado (BD histórica, import manual,
 * driver), devuelve época en vez de lanzar y tumbar el Server Component
 * con "An error occurred in the Server Components render".
 */
function safeIso(value: unknown): string {
  try {
    const date =
      value instanceof Date ? value : value != null ? new Date(String(value)) : null;
    return date && !Number.isNaN(date.getTime())
      ? date.toISOString()
      : new Date(0).toISOString();
  } catch {
    return new Date(0).toISOString();
  }
}

export default async function EditarEventoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  // Migración automática de eventos legacy (distancias en texto plano
  // "6K, 10K, 21K" sin pestañas): al abrir el editor, las pestañas ya
  // existen y el módulo de distancias/categorías aparece completo.
  await ensureLegacyDistanceTabs(id);

  const event = await db.event.findUnique({
    where: { id },
    include: {
      categoryList: {
        // Orden manual del organizador (sortOrder) primero; desempate estable
        orderBy: [{ sortOrder: "asc" }, { gender: "asc" }, { minAge: "asc" }],
      },
      // Pestañas de distancia (módulo de distancias 1–42 km / recreativa)
      distances: {
        orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
      },
    },
  });

  if (!event) {
    notFound();
  }

  // Serialize dates for client component (tolerante a valores nulos/inesperados)
  const eventData = {
    ...event,
    date: safeIso(event.date),
    createdAt: safeIso(event.createdAt),
    updatedAt: safeIso(event.updatedAt),
  };

  // Cupos vivos por distancia (mismo criterio que el resto del sistema:
  // inscripciones directas + vía categorías de la distancia)
  let takenByDistance = new Map<string, number>();
  try {
    const [catRows, regRows] = await Promise.all([
      db.category.findMany({
        where: { eventId: id },
        select: { id: true, distanceId: true },
      }),
      db.registration.findMany({
        where: { eventId: id },
        select: { distanceId: true, categoryId: true },
      }),
    ]);
    takenByDistance = computeTakenByDistance(
      regRows,
      catRows,
      (event.distances ?? []).map((d) => d.id)
    );
  } catch {
    takenByDistance = new Map();
  }

  return (
    <EventEditPage
      eventData={eventData as Record<string, unknown>}
      categories={(event.categoryList ?? []).map((cat) => ({
        id: cat.id,
        name: cat.name ?? "",
        minAge: typeof cat.minAge === "number" ? cat.minAge : 0,
        maxAge: typeof cat.maxAge === "number" ? cat.maxAge : 99,
        gender: cat.gender ?? "MIXTO",
        distanceKm: cat.distanceKm,
        price: cat.price,
        bibStart: cat.bibStart,
        bibEnd: cat.bibEnd,
        // La CAJA de retiro NO viaja por categoría (campo kitCaja retirado):
        // se resuelve por el corte Desde–Hasta de cada caja al aprobar
        // Modalidad de la fila (individual/dupla) — sin esto, editar el evento
        // reescribiría las categorías DUPLA a INDIVIDUAL al guardar
        modality: cat.modality === "DUPLA" ? "DUPLA" : "INDIVIDUAL",
        // Pestaña de distancia a la que pertenece (null = general)
        distanceId: cat.distanceId,
        // Categoría Discapacidad de su pestaña (Task B) — tolerante:
        // marcador O nombre («15 - 99 SILLA» legacy)
        isDiscapacidad: isDiscapacidadCategory(cat),
      }))}
      distances={(event.distances ?? []).map((d) => ({
        id: d.id,
        label: d.label,
        // Modalidad/disciplina libre de la pestaña (Triatlón, Duatlón…)
        modalidad: (d as { modalidad?: string }).modalidad || "",
        distanceKm: d.distanceKm,
        isRecreativa: d.isRecreativa,
        maxParticipants: d.maxParticipants,
        price: d.price,
        priceBs: d.priceBs,
        // Moneda de la pestaña ('' = hereda la del evento)
        currency: (d as { currency?: string }).currency || "",
        active: d.active,
        // Categoría Discapacidad habilitada en esta pestaña (Task B)
        discapacidadEnabled: d.discapacidadEnabled === true,
        // Tamaño de bloque/lote de dorsales de la pestaña (null = hereda global)
        bibBlockSize: (d as { bibBlockSize?: number | null }).bibBlockSize ?? null,
        sortOrder: d.sortOrder,
        taken: takenByDistance.get(d.id) || 0,
      }))}
    />
  );
}
