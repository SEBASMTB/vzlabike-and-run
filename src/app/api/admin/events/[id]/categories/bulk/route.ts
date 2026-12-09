import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";

/**
 * POST /api/admin/events/[id]/categories/bulk
 *
 * Sync de categorías de un evento usando el modelo Prisma Category.
 *
 * UPSERT POR IDENTIDAD (name + gender + minAge + maxAge): las categorías que
 * ya existen se ACTUALIZAN conservando su ID — así las inscripciones que
 * apuntan a esas categorías (Registration.categoryId) NO se rompen al editar
 * el evento desde el panel. Solo se crean las nuevas y se eliminan las que
 * ya no vienen en el payload.
 *
 * Body: {
 *   categories: Array<{
 *     id?: string;        // ID real de la fila ya guardada (edición libre:
 *                         // la fila se ACTUALIZA en su lugar aunque cambien
 *                         // nombre/edades — no se recrea ni rompe inscripciones)
 *     name: string;
 *     minAge: number;
 *     maxAge: number;
 *     gender: string;  // M, F, MIXTO (texto libre desde el panel)
 *     distanceKm?: number;
 *     distanceId?: string | null; // Pestaña de distancia (módulo de distancias)
 *     price?: number;
 *     bibStart?: number | null;  // Lote de dorsales: inicio (opcional)
 *     bibEnd?: number | null;    // Lote de dorsales: fin (opcional)
 *     // Cada categoría usa su PROPIO tramo correlativo bibStart–bibEnd (el
 *     // motor toma el primer número libre dentro del tramo al aprobar);
 *     // tramos consecutivos pueden compartir la misma caja física de entrega.
 *     kitCaja?: number | null;   // Caja de retiro del kit ELEGIDA MANUALMENTE
 *                                // por el organizador (ordinal libre: Caja 1,
 *                                // Caja 2…). null = sin elegir; los generadores
 *                                // y plantillas NUNCA la pre-llenan y el sistema
 *                                // no la deriva ni la reescribe por su cuenta.
 *     orden?: number;            // Orden manual (visual) → sortOrder
 *     isDiscapacidad?: boolean;  // Categoría Discapacidad de la pestaña (Task B)
 *     modality?: string;         // Modalidad de la fila: INDIVIDUAL | DUPLA
 *   }>
 * }
 *
 * La identidad de upsert ahora incluye la pestaña de distancia: la MISMA
 * categoría (nombre/edad/género) puede existir en DOS distancias distintas
 * del mismo evento (ej. "Libre M" en 21K y en 42K) sin chocar. Las categorías
 * generales del evento (sin distanceId) conservan la identidad histórica.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id: eventId } = await params;
    const body = await request.json();
    const { categories } = body;

    if (!Array.isArray(categories) || categories.length === 0) {
      return NextResponse.json(
        { error: "Se requiere un array de categorías" },
        { status: 400 }
      );
    }

    // Verify event exists
    const event = await db.event.findUnique({ where: { id: eventId } });
    if (!event) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    // Solo distancias propias del evento (protección contra ids ajenos)
    const ownedDistanceIds = new Set(
      (
        await db.eventDistance
          .findMany({ where: { eventId }, select: { id: true } })
          .catch(() => [])
      ).map((d) => d.id)
    );

    const cleanBib = (v: unknown): number | null =>
      v != null && Number.isFinite(Number(v)) && Number(v) > 0
        ? Number(v)
        : null;

    // Upsert por identidad dentro de una transacción
    const result = await db.$transaction(async (tx) => {
      const existing = await tx.category.findMany({ where: { eventId } });
      const byIdentity = new Map(
        existing.map((c) => [
          `${c.distanceId ?? ""}|${(c.name || "").trim().toUpperCase()}|${c.gender}|${c.minAge}|${c.maxAge}`,
          c,
        ])
      );

      const keptIds = new Set<string>();
      let updatedCount = 0;
      let createdCount = 0;

      // Mapa por ID real: el panel envía el id de cada fila ya guardada, así
      // EDITAR libremente (renombrar, cambiar rangos, género, modalidad…)
      // actualiza la MISMA fila en lugar de crear otra y borrar la original.
      const byId = new Map(existing.map((c) => [c.id, c]));

      for (const cat of categories) {
        // distanceId solo se acepta si pertenece al evento; "" = general
        const distanceId =
          typeof cat.distanceId === "string" && ownedDistanceIds.has(cat.distanceId)
            ? cat.distanceId
            : null;
        const key = `${distanceId ?? ""}|${String(cat.name || "").trim().toUpperCase()}|${cat.gender}|${cat.minAge}|${cat.maxAge}`;
        // 1) Por ID real (fila ya guardada que el organizador editó); solo
        //    si el id pertenece a ESTE evento. 2) Fallback por identidad para
        //    filas nuevas y clientes antiguos sin id.
        const matchById =
          typeof cat.id === "string" && cat.id && byId.get(cat.id)
            ? byId.get(cat.id)
            : null;
        const match = matchById ?? byIdentity.get(key);

        const data = {
          name: cat.name,
          minAge: cat.minAge,
          maxAge: cat.maxAge,
          gender: cat.gender || "M",
          distanceKm: cat.distanceKm ?? null,
          distanceId,
          price: cat.price ?? event.price ?? 0,
          bibStart: cleanBib(cat.bibStart),
          bibEnd: cleanBib(cat.bibEnd),
          // Caja de retiro ELEGIDA manualmente (ordinal libre). Si el campo no
          // viene (cliente antiguo con JS en caché) se conserva el valor de la
          // fila — un guardado no debe borrar la caja elegida por error.
          kitCaja:
            cat.kitCaja === undefined
              ? matchById?.kitCaja ?? match?.kitCaja ?? null
              : cleanBib(cat.kitCaja),
          // Modalidad (individual/dupla): se acepta el valor del panel; si el
          // campo no viene (cliente antiguo) se conserva el de la fila.
          modality:
            cat.modality === "DUPLA" || cat.modality === "INDIVIDUAL"
              ? cat.modality
              : matchById?.modality === "DUPLA" || match?.modality === "DUPLA"
                ? "DUPLA"
                : "INDIVIDUAL",
          // Discapacidad: solo true si viene explícitamente. Si el campo NO
          // viene (cliente antiguo con JS en caché) se conserva el valor de la
          // fila existente — un guardado no debe apagar la categoría por error.
          isDiscapacidad:
            cat.isDiscapacidad === undefined
              ? match?.isDiscapacidad === true
              : cat.isDiscapacidad === true,
          // Orden manual del organizador (drag & drop / ↑↓ en el panel).
          // Índice seguro: si no viene, se mantiene al final del listado.
          sortOrder:
            Number.isFinite(Number(cat.orden)) && Number(cat.orden) >= 0
              ? Math.floor(Number(cat.orden))
              : categories.indexOf(cat) + 1000,
        };

        if (match) {
          // Conservar el ID: las inscripciones siguen apuntando aquí
          await tx.category.update({ where: { id: match.id }, data });
          keptIds.add(match.id);
          updatedCount++;
        } else {
          const created = await tx.category.create({
            data: { eventId, ...data },
          });
          keptIds.add(created.id);
          createdCount++;
        }
      }

      // Eliminar solo las categorías que ya NO vienen en el payload
      const removed = await tx.category.deleteMany({
        where: { eventId, id: { notIn: [...keptIds] } },
      });

      const newCategories = await tx.category.findMany({
        where: { eventId },
        // El orden manual (sortOrder) manda; el resto es un desempate estable
        orderBy: [{ sortOrder: "asc" }, { gender: "asc" }, { minAge: "asc" }],
      });

      return {
        count: newCategories.length,
        updated: updatedCount,
        created: createdCount,
        removed: removed.count,
        categories: newCategories,
      };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error("[API] Error in bulk category creation:", error);
    return NextResponse.json(
      { error: "Error al crear categorías" },
      { status: 500 }
    );
  }
}
