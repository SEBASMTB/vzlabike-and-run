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
 *     name: string;
 *     minAge: number;
 *     maxAge: number;
 *     gender: string;  // M, F, MIXTO
 *     distanceKm?: number;
 *     distanceId?: string | null; // Pestaña de distancia (módulo de distancias)
 *     price?: number;
 *     bibStart?: number | null;  // Lote de dorsales: inicio (opcional)
 *     bibEnd?: number | null;    // Lote de dorsales: fin (opcional)
 *     orden?: number;            // Orden manual (visual) → sortOrder
 *     isDiscapacidad?: boolean;  // Categoría Discapacidad de la pestaña (Task B)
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

      for (const cat of categories) {
        // distanceId solo se acepta si pertenece al evento; "" = general
        const distanceId =
          typeof cat.distanceId === "string" && ownedDistanceIds.has(cat.distanceId)
            ? cat.distanceId
            : null;
        const key = `${distanceId ?? ""}|${String(cat.name || "").trim().toUpperCase()}|${cat.gender}|${cat.minAge}|${cat.maxAge}`;
        const match = byIdentity.get(key);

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
