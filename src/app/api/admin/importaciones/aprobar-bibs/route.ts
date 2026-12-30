import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assignBibForRegistration } from "@/lib/bib-assignment";
import { registrarAccion } from "@/lib/audit";
import { comprimirNumeros } from "@/lib/bib-auditoria";

/**
 * POST /api/admin/importaciones/aprobar-bibs
 *
 * APROBACIÓN DE DORSALES POR CATEGORÍA O POR LOTE — paso 2 del flujo de
 * cargas masivas / lotes preestablecidos. Aprueba los dorsales del alcance
 * (evento completo / un lote / UNA categoría) SIN tocar ni enviar correos:
 *
 *  - Cada fila del alcance: si le falta dorsal, el MOTOR del panel
 *    (assignBibForRegistration) le asigna el primer libre del tramo
 *    preestablecido de SU categoría (mismo motor de la aprobación web).
 *  - Las filas con dorsal quedan bibStatus='BIB_APROBADO' + bibApprovedAt:
 *    su numeración queda CONGELADA en el audit log (una entrada por
 *    categoría con la lista compacta de números aprobados).
 *  - NUNCA cambia Registration.status, notificationStatus ni los números ya
 *    asignados; jamás toca filas fuera del alcance (las demás categorías del
 *    evento siguen su flujo sin bloquearse).
 *  - Idempotente: las filas ya BIB_APROBADO se saltan (re-ejecutar no
 *    duplica la aprobación ni la numeración).
 *
 * Body: { eventId, batchId?, categoryId?, expectedCount? }
 *  - expectedCount (opcional): si no coincide con el alcance real → 409 sin
 *    tocar nada (protección contra carreras de dos sesiones del panel).
 */
export async function POST(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    const eventId = String(body?.eventId || "");
    const batchId = String(body?.batchId || "");
    const categoryId = String(body?.categoryId || "");
    const expectedCount = Number(body?.expectedCount);
    if (!eventId) {
      return NextResponse.json({ error: "Falta el evento (eventId)" }, { status: 400 });
    }

    const event = await db.event.findUnique({
      where: { id: eventId },
      select: { id: true, title: true },
    });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }
    if (batchId) {
      const batch = await db.importBatch.findUnique({ where: { id: batchId } });
      if (!batch || batch.eventId !== eventId) {
        return NextResponse.json(
          { error: "El lote no existe o pertenece a otro evento" },
          { status: 404 }
        );
      }
    }

    // ── Alcance: filas activas del evento (+lote/categoría) aún no aprobadas ──
    const scope = await db.registration.findMany({
      where: {
        eventId,
        ...(batchId ? { importBatchId: batchId } : {}),
        ...(categoryId ? { categoryId } : {}),
        status: { not: "REJECTED" },
        // Idempotencia: ya aprobadas quedan fuera (re-ejecutar no re-aprueba)
        bibStatus: { not: "BIB_APROBADO" },
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        bibNumber: true,
        categoryId: true,
        bibStatus: true,
      },
    });

    if (
      Number.isFinite(expectedCount) &&
      expectedCount > 0 &&
      expectedCount !== scope.length
    ) {
      return NextResponse.json(
        {
          error: `El alcance cambió: esperabas ${expectedCount} fila(s) y hay ${scope.length}. Revisa la auditoría y vuelve a intentar.`,
          alcance: scope.length,
        },
        { status: 409 }
      );
    }

    // Nombres de categoría del evento (para el audit log y la respuesta)
    const cats = await db.category.findMany({
      where: { eventId },
      select: { id: true, name: true, bibStart: true, bibEnd: true },
    });
    const catName = new Map(cats.map((c) => [c.id, c.name]));

    // ── Asignación de dorsales faltantes con el MOTOR del panel ──
    let sinDorsal = 0;
    for (const row of scope) {
      if (typeof row.bibNumber === "number") continue;
      try {
        const assigned = await assignBibForRegistration(row.id);
        if (assigned.bibNumber != null) {
          row.bibNumber = assigned.bibNumber;
        } else {
          sinDorsal++;
        }
      } catch (err) {
        sinDorsal++;
        console.error(
          "[API aprobar-bibs] sin dorsal para",
          row.id,
          String(err).slice(0, 120)
        );
      }
    }

    // ── Congelar numeración: BIB_APROBADO + bibApprovedAt ──
    const aprobables = scope.filter((r) => typeof r.bibNumber === "number");
    const now = new Date();
    for (const row of aprobables) {
      await db.registration.update({
        where: { id: row.id },
        data: { bibStatus: "BIB_APROBADO", bibApprovedAt: now },
      });
    }

    // ── Audit log: UNA entrada por categoría con su numeración congelada ──
    const porCategoria = new Map<string, typeof aprobables>();
    for (const row of aprobables) {
      const key = row.categoryId || "__SIN_CAT__";
      const arr = porCategoria.get(key) || [];
      arr.push(row);
      porCategoria.set(key, arr);
    }
    const categoriasResp: Array<{
      categoryId: string;
      nombre: string;
      aprobados: number;
      sinDorsal: number;
      desde: number | null;
      hasta: number | null;
      numeros: string;
    }> = [];
    let totalSinDorsalPorCat = 0;
    for (const [catId, rows] of porCategoria) {
      const nums = rows.map((r) => r.bibNumber as number);
      const sinDorsalCat = sinDorsalPorCategoria(scope, catId, rows.length);
      totalSinDorsalPorCat += sinDorsalCat;
      const nombre =
        catId === "__SIN_CAT__"
          ? "Sin categoría asignada"
          : catName.get(catId) || "(categoría eliminada)";
      const catInfo = cats.find((c) => c.id === catId) || null;
      const numeros = comprimirNumeros(nums);
      categoriasResp.push({
        categoryId: catId,
        nombre,
        aprobados: rows.length,
        sinDorsal: sinDorsalCat,
        desde: nums.length ? Math.min(...nums) : null,
        hasta: nums.length ? Math.max(...nums) : null,
        numeros,
      });
      await registrarAccion({
        action: "dorsal_aprobado",
        entity: catId === "__SIN_CAT__" ? "Registration" : "Category",
        entityId: catId === "__SIN_CAT__" ? null : catId,
        eventId,
        detail: {
          evento: event.title,
          categoria: nombre,
          lote: batchId || "todo el evento",
          aprobados: rows.length,
          rango:
            nums.length > 0
              ? `${Math.min(...nums)}–${Math.max(...nums)}`
              : "",
          numeros,
          // La numeración aprobada queda CONGELADA aquí (solo INSERT)
          congeladaEn: now.toISOString(),
        },
      });
    }

    return NextResponse.json({
      aprobados: aprobables.length,
      sinDorsal: totalSinDorsalPorCat || sinDorsal,
      alcance: scope.length,
      categorias: categoriasResp,
    });
  } catch (err) {
    console.error("[API importaciones aprobar-bibs] Error:", err);
    return NextResponse.json(
      { error: "Error al aprobar los dorsales" },
      { status: 500 }
    );
  }
}

/** Filas del alcance de esa categoría que quedaron SIN dorsal (lote lleno). */
function sinDorsalPorCategoria(
  scope: Array<{ id: string; categoryId: string | null; bibNumber: number | null }>,
  catId: string,
  aprobados: number
): number {
  const delScope = scope.filter(
    (r) => (r.categoryId || "__SIN_CAT__") === catId
  );
  return delScope.length - aprobados;
}
