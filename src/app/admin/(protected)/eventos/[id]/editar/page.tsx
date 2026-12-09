import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import EventEditPage from "./EventEditPage";
import { computeTakenByDistance } from "@/lib/distances";
import { ensureLegacyDistanceTabs } from "@/lib/legacy-distances";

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

  // Serialize dates for client component
  const eventData = {
    ...event,
    date: event.date.toISOString(),
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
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
      event.distances.map((d) => d.id)
    );
  } catch {
    takenByDistance = new Map();
  }

  return (
    <EventEditPage
      eventData={eventData as Record<string, unknown>}
      categories={event.categoryList.map((cat) => ({
        id: cat.id,
        name: cat.name,
        minAge: cat.minAge,
        maxAge: cat.maxAge,
        gender: cat.gender,
        distanceKm: cat.distanceKm,
        price: cat.price,
        bibStart: cat.bibStart,
        bibEnd: cat.bibEnd,
        // Clave del bloque compartido (mismo lote entre varias categorías)
        bibSharedKey: cat.bibSharedKey ?? null,
        // Modalidad de la fila (individual/dupla) — sin esto, editar el evento
        // reescribiría las categorías DUPLA a INDIVIDUAL al guardar
        modality: cat.modality === "DUPLA" ? "DUPLA" : "INDIVIDUAL",
        // Pestaña de distancia a la que pertenece (null = general)
        distanceId: cat.distanceId,
        // Categoría Discapacidad de su pestaña (Task B)
        isDiscapacidad: cat.isDiscapacidad === true,
      }))}
      distances={event.distances.map((d) => ({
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
