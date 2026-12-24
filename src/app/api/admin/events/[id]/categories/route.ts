import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { parseBibBoxCuts } from "@/lib/payment-accounts";
import { registrarAccion } from "@/lib/audit";

/**
 * Gestión de categorías de un evento — FUENTE ÚNICA: modelo Prisma `Category`.
 *
 * Las categorías que se creen aquí son exactamente las que consume el
 * endpoint público /api/events/[slug]/categories y el wizard de inscripción.
 */

// GET - Listar categorías del evento
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;

    const event = await db.event.findUnique({ where: { id } });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    const categories = await db.category.findMany({
      where: { eventId: id },
      orderBy: [{ gender: "asc" }, { minAge: "asc" }],
    });

    // Tamaño de caja EFECTIVO de cada categoría (pestaña de distancia →
    // tamaño global del evento → 100). La capacidad de caja es CONFIGURABLE
    // por evento (Event.bibBoxSize) y por pestaña (EventDistance.bibBlockSize)
    // con valor libre — nunca queda quemada a 100/150. El panel de
    // inscripciones consume este campo para el mapa de dorsales/cajas sin
    // recalcular por su cuenta; el resto de clientes lo ignora (compatible).
    const distRows = await db.eventDistance.findMany({
      where: { eventId: id },
      // label = la MODALIDAD/distancia de la pestaña (CARRERA 10K, CAMINATA 5K,
      // 10K SILLA RUEDAS…): viaja a cada categoría para que el mapa
      // "Disposición de los dorsales" del panel muestre de qué modalidad es
      // cada tramo — con modalidades que comparten nombres de categoría
      // (Libre, General…) el organizador distingue de un vistazo qué caja
      // entrega a cuál. bibBlockSize alimenta el tamaño efectivo (intacto).
      select: { id: true, bibBlockSize: true, label: true },
    });
    const distSize = new Map(
      distRows.map((d) => [d.id, d.bibBlockSize ?? null])
    );
    const distLabel = new Map(
      distRows.map((d) => [d.id, (d as { label?: string | null }).label || ""])
    );
    const globalSize =
      ((event as unknown as { bibBoxSize?: number | null }).bibBoxSize ?? 0) > 0
        ? Number((event as unknown as { bibBoxSize: number }).bibBoxSize)
        : 100;
    const withBoxSize = categories.map((c) => ({
      ...c,
      bibBoxSize:
        (c.distanceId ? distSize.get(c.distanceId) : null) || globalSize,
      // Modalidad/distancia de la pestaña de la categoría ('' = sin pestaña):
      // etiqueta legible para el mapa del panel — solo consulta, no altera
      // asignación, resolución de caja ni nada del flujo.
      distanceLabel: c.distanceId
        ? distLabel.get(c.distanceId) || ""
        : "",
      // CORTES de caja definidos por el organizador (Desde/Hasta por caja,
      // JSON en Event.bibBoxCuts): los adjunta a cada categoría para que el
      // mapa "Disposición de los dorsales" del panel etiquete con los
      // ordinales de los cortes (misma fuente que la aprobación). Array
      // vacío = sin cortes → etiqueta clásica por tamaño. El evento es el
      // MISMO para todas las filas (la numeración es global por evento).
      bibBoxCuts: parseBibBoxCuts(
        (event as unknown as { bibBoxCuts?: string | null }).bibBoxCuts
      ),
    }));

    return NextResponse.json(withBoxSize);
  } catch (err) {
    console.error("[API admin categories] GET error:", err);
    return NextResponse.json(
      { error: "Error al obtener categorías" },
      { status: 500 }
    );
  }
}

// POST - Crear una categoría
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;
    const body = await request.json();

    const {
      name,
      gender = "",
      minAge = 0,
      maxAge = 999,
      distanceKm = null,
      price,
    } = body;

    if (!name) {
      return NextResponse.json(
        { error: "El nombre de la categoría es requerido" },
        { status: 400 }
      );
    }

    const event = await db.event.findUnique({ where: { id } });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    const created = await db.category.create({
      data: {
        eventId: id,
        name,
        minAge: Number(minAge) || 0,
        maxAge: Number(maxAge) || 999,
        gender: gender || "MIXTO",
        distanceKm: distanceKm != null ? Number(distanceKm) : null,
        price: price != null ? Number(price) : event.price || 0,
      },
    });

    await registrarAccion({
      action: "categoria_creada",
      entity: "Category",
      entityId: created.id,
      eventId: id,
      detail: { nombre: created.name, genero: created.gender, minAge: created.minAge, maxAge: created.maxAge },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    console.error("[API admin categories] POST error:", err);
    return NextResponse.json(
      { error: "Error al crear categoría" },
      { status: 500 }
    );
  }
}

// PUT - Actualizar una categoría (body.categoryId + campos a cambiar)
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id: eventId } = await params;
    const body = await request.json();
    const { categoryId, name, gender, minAge, maxAge, distanceKm, price, bibStart, bibEnd } = body;

    if (!categoryId) {
      return NextResponse.json(
        { error: "categoryId es requerido" },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {};
    if (name !== undefined) data.name = name;
    if (gender !== undefined) data.gender = gender || "MIXTO";
    if (minAge !== undefined) data.minAge = Number(minAge) || 0;
    if (maxAge !== undefined) data.maxAge = Number(maxAge) || 999;
    if (distanceKm !== undefined)
      data.distanceKm = distanceKm != null ? Number(distanceKm) : null;
    if (price !== undefined) data.price = Number(price) || 0;
    // Lote de dorsales: enteros positivos → número; vacío/0/negativo → NULL
    if (bibStart !== undefined)
      data.bibStart =
        bibStart != null && Number.isFinite(Number(bibStart)) && Number(bibStart) > 0
          ? Math.round(Number(bibStart))
          : null;
    if (bibEnd !== undefined)
      data.bibEnd =
        bibEnd != null && Number.isFinite(Number(bibEnd)) && Number(bibEnd) > 0
          ? Math.round(Number(bibEnd))
          : null;

    const previa = await db.category.findUnique({ where: { id: categoryId } });
    await db.category.updateMany({
      where: { id: categoryId, eventId },
      data,
    });

    await registrarAccion({
      action: "categoria_editada",
      entity: "Category",
      entityId: categoryId,
      eventId,
      detail: {
        nombre: previa?.name || "",
        cambios: data,
        // El lote Desde–Hasta es el cambio delicado (define los tramos de
        // dorsales): se registra el antes y el después SIEMPRE.
        loteAntes: previa ? { bibStart: previa.bibStart, bibEnd: previa.bibEnd } : null,
        loteDespues: { bibStart: data.bibStart ?? previa?.bibStart ?? null, bibEnd: data.bibEnd ?? previa?.bibEnd ?? null },
      },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[API admin categories] PUT error:", err);
    return NextResponse.json(
      { error: "Error al actualizar categoría" },
      { status: 500 }
    );
  }
}

// DELETE - Eliminar una categoría (?categoryId=)
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id: eventId } = await params;
    const { searchParams } = new URL(request.url);
    const categoryId = searchParams.get("categoryId");

    if (!categoryId) {
      return NextResponse.json(
        { error: "categoryId es requerido" },
        { status: 400 }
      );
    }

    const previa = await db.category.findUnique({ where: { id: categoryId } });
    await db.category.deleteMany({
      where: { id: categoryId, eventId },
    });

    await registrarAccion({
      action: "categoria_eliminada",
      entity: "Category",
      entityId: categoryId,
      eventId,
      detail: { nombre: previa?.name || "", lote: previa ? { bibStart: previa.bibStart, bibEnd: previa.bibEnd } : null },
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[API admin categories] DELETE error:", err);
    return NextResponse.json(
      { error: "Error al eliminar categoría" },
      { status: 500 }
    );
  }
}
