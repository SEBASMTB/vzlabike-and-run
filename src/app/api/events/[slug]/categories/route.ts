import { getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getCategoriesForSport } from "@/lib/categories";
import { computeTakenByDistance, computeDistanceSlots } from "@/lib/distances";
import { QUOTA_ACTIVE_STATUSES } from "@/lib/quotas";
import { ensureLegacyDistanceTabs } from "@/lib/legacy-distances";
import { isDiscapacidadCategory } from "@/lib/discapacidad";

// Nunca cachear: el organizador reordena/agrega categorías en el admin y el
// wizard debe mostrar el nuevo orden al instante.
export const dynamic = "force-dynamic";

/**
 * GET /api/events/[slug]/categories
 *
 * Fuente única de verdad: tabla `Category` (modelo Prisma) — las categorías
 * que el organizador define en el formulario del evento (bulk).
 *
 * Si el evento NO tiene categorías definidas en BD, se sirven automáticamente
 * las categorías estándar del deporte (lib/categories) para que la
 * inscripción nunca se bloquee. Esto cubre eventos creados antes de
 * configurar sus categorías.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const db = await getDb();

    const event = await db.event.findUnique({
      where: { slug },
      select: {
        id: true,
        title: true,
        sportType: true,
        ageCalcMode: true,
        date: true,
        price: true,
      },
    });

    if (!event) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    // Migración automática de eventos legacy (distancias en texto plano
    // "6K, 10K, 21K" sin pestañas): crea las pestañas la primera vez para
    // que el wizard muestre el selector de distancia con sus cupos vivos.
    await ensureLegacyDistanceTabs(event.id);

    // 1) Categorías definidas por el organizador (base de datos).
    //    El orden manual (sortOrder, drag & drop del panel) manda; el resto
    //    es un desempate estable para datos antiguos sin orden guardado.
    const [dbCategories, distRows, regRows] = await Promise.all([
      db.category.findMany({
        where: { eventId: event.id },
        orderBy: [{ sortOrder: "asc" }, { gender: "asc" }, { minAge: "asc" }],
      }),
      // Pestañas de distancia del evento (módulo de distancias 1–42 km /
      // recreativa). Solo activas para el público; con cupos VIVOS por
      // distancia y flag "agotada" para deshabilitar la pestaña en el wizard.
      db.eventDistance
        .findMany({
          where: { eventId: event.id, active: true },
          orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
        })
        .catch(() => []),
      db.registration
        .findMany({
          where: {
            eventId: event.id,
            // Cupos VIVOS: solo APPROVED + PENDING (rechazadas liberaron)
            status: { in: QUOTA_ACTIVE_STATUSES },
          },
          select: { distanceId: true, categoryId: true },
        })
        .catch(() => []),
    ]);

    // Cupos vivos por distancia (directos + vía categorías de la distancia)
    const takenByDistance = computeTakenByDistance(
      regRows,
      dbCategories.map((c) => ({ id: c.id, distanceId: c.distanceId })),
      distRows.map((d) => d.id)
    );

    // ── Silla de ruedas / Discapacidad: validación DINÁMICA por pestaña ──
    // La casilla «Persona con discapacidad» solo se muestra en las pestañas
    // donde el organizador creó REALMENTE una categoría Discapacidad
    // (isDiscapacidad=true enlazada a ESA pestaña) además de tener el toggle
    // de la pestaña activado. Así el corredor ve la opción ÚNICAMENTE en la
    // modalidad que la tiene configurada (ej. solo en 10K, nunca en 6K ni
    // 21K), aunque quede algún toggle encendido a medias de ediciones
    // anteriores en pestañas sin la categoría. Una categoría Discapacidad
    // GENERAL del evento (sin pestaña) aplica a todas; y en eventos legacy
    // sin categorías en BD (fallback de defaults) el toggle manda solo, como
    // siempre. La detección es TOLERANTE: filas históricas creadas a mano
    // sin el marcador (ej. «15 - 99 SILLA») cuentan por su nombre igual que
    // las marcadas — es la misma regla que aplican el wizard y el servidor.
    const tabsConCatDiscapacidad = new Set(
      dbCategories
        .filter((c) => isDiscapacidadCategory(c) && c.distanceId)
        .map((c) => c.distanceId as string)
    );
    const hayCatDiscapacidadGeneral = dbCategories.some(
      (c) => isDiscapacidadCategory(c) && !c.distanceId
    );
    const discapacidadVisiblePorTab = (tabId: string): boolean =>
      dbCategories.length === 0 ||
      hayCatDiscapacidadGeneral ||
      tabsConCatDiscapacidad.has(tabId);

    const publicDistances = distRows.map((d) => {
      const slots = computeDistanceSlots(d.maxParticipants, takenByDistance.get(d.id) || 0);
      return {
        id: d.id,
        label: d.label,
        // Modalidad/disciplina de la pestaña ("Triatlón", "Duatlón"…; '' = la
        // del evento) — el wizard la muestra como badge y la elige PRIMERO
        modalidad: (d as { modalidad?: string }).modalidad || "",
        distanceKm: d.distanceKm,
        isRecreativa: d.isRecreativa,
        maxParticipants: d.maxParticipants,
        price: d.price,
        priceBs: d.priceBs,
        // Moneda de la pestaña ('' = hereda del evento): 'USD' | 'EUR'
        currency: (d as { currency?: string }).currency || "",
        // Categoría Discapacidad habilitada en ESTA pestaña → el wizard muestra
        // la casilla "Persona con discapacidad" solo si es true. Validación
        // dinámica: true = toggle activado Y existe la categoría Discapacidad
        // configurada en esta pestaña (o general del evento).
        discapacidad:
          d.discapacidadEnabled === true && discapacidadVisiblePorTab(d.id),
        taken: slots.taken,
        remaining: slots.remaining,
        soldOut: slots.soldOut,
        categoryCount: dbCategories.filter((c) => c.distanceId === d.id).length,
      };
    });

    let categories: Array<{
      id: string;
      name: string;
      gender: string;
      minAge: number;
      maxAge: number;
      price: number;
      distanceId: string | null;
      // Categoría Discapacidad de su pestaña (solo se asigna si el corredor la declara)
      isDiscapacidad: boolean;
      // Modalidad definida por el organizador en el panel: INDIVIDUAL | DUPLA
      modality: string;
    }>;
    let source: "db" | "defaults";

    if (dbCategories.length > 0) {
      source = "db";
      categories = dbCategories.map((c) => ({
        id: c.id,
        name: c.name,
        // "MIXTO" → "" (mixto/abierto, compatible con cualquier género)
        gender: c.gender === "M" || c.gender === "F" ? c.gender : "",
        minAge: c.minAge,
        maxAge: c.maxAge,
        price: c.price,
        // Pestaña de distancia a la que pertenece (null = general del evento)
        distanceId: c.distanceId ?? null,
        // Tolerante: el marcador O el nombre («15 - 99 SILLA» legacy) — el
        // wizard y el generador del panel reciben el mismo criterio
        isDiscapacidad: isDiscapacidadCategory(c),
        // Modalidad editable por el organizador (individual/dupla)
        modality: (c as { modality?: string }).modality === "DUPLA" ? "DUPLA" : "INDIVIDUAL",
      }));
    } else {
      // 2) Fallback: categorías estándar del deporte
      source = "defaults";
      const sportCats = getCategoriesForSport(event.sportType || "running");

      categories = (sportCats.length > 0
        ? sportCats
        : [
            // Última red: una categoría abierta por género (nunca bloquea)
            { value: "GENERAL-M", label: "General Varones", minAge: 0, maxAge: 999, gender: "M" },
            { value: "GENERAL-F", label: "General Damas", minAge: 0, maxAge: 999, gender: "F" },
          ]
      ).map((c) => ({
        id: c.value,
        name: c.label,
        gender: c.gender || "",
        minAge: c.minAge,
        maxAge: c.maxAge,
        price: event.price || 0,
        distanceId: null,
        isDiscapacidad: false,
        modality: "INDIVIDUAL",
      }));
    }

    return NextResponse.json(
      {
        categories,
        // Pestañas de distancia con cupos vivos (vacío = modo clásico sin
        // distancias; el wizard NO muestra el selector en ese caso)
        distances: publicDistances,
        ageCalcMode: event.ageCalcMode || "calendar_year",
        sportType: event.sportType,
        eventDate: event.date,
        source,
      },
      { headers: { "Cache-Control": "no-store, must-revalidate" } }
    );
  } catch (err) {
    console.error("[API categories] Error:", err);
    return NextResponse.json(
      { error: "Error al obtener categorías" },
      { status: 500 }
    );
  }
}
