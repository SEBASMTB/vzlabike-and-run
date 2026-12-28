import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { invalidateEventsCache } from "@/lib/events-cache";
import { normalizeEventDate } from "@/lib/date-utils";
import {
  normalizeNotificationEmails,
  parseWindowValueToUtc,
} from "@/lib/registration-window";
import { serializeBibBoxCuts } from "@/lib/payment-accounts";
import {
  normalizePaymentMethodsEnabled,
  parsePaymentMethodsEnabled,
  eventPayloadChargesMoney,
} from "@/lib/payment-accounts";
import { serializeShirtSizesEnabled } from "@/lib/shirt-sizes";
import { normalizeCronograma } from "@/lib/cronograma";
import { normalizeRouteMaps } from "@/lib/route-maps";
import { computeTakenByDistance } from "@/lib/distances";
import { QUOTA_ACTIVE_STATUSES } from "@/lib/quotas";

/**
 * Enlaces de recorrido (PlotARoute): normaliza la entrada a un JSON array
 * [{ label, url }] válido. Añade https:// si falta el esquema, recorta
 * longitudes y descarta filas sin URL utilizable. Entrada inválida → "[]".
 */
function normalizeRouteLinks(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "[]";
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return "[]";
    const clean = parsed
      .map((r) => {
        let url = String((r as Record<string, unknown>)?.url || "")
          .trim()
          .slice(0, 500);
        if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
        return {
          label: String((r as Record<string, unknown>)?.label || "")
            .trim()
            .slice(0, 80),
          url,
        };
      })
      .filter((r) => /^https?:\/\//i.test(r.url));
    return JSON.stringify(clean);
  } catch {
    return "[]";
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;

    const event = await db.event.findUnique({
      where: { id },
      include: {
        _count: {
          select: { registrations: true },
        },
        categoryList: {
          orderBy: [{ gender: 'asc' }, { minAge: 'asc' }],
        },
      },
    });

    if (!event) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    // ── Distancias (pestañas) con cupos vivos por distancia ──
    let distances: Array<Record<string, unknown>> = [];
    try {
      const [distRows, catRows, regs] = await Promise.all([
        db.eventDistance.findMany({
          where: { eventId: id },
          orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
        }),
        db.category.findMany({
          where: { eventId: id },
          select: { id: true, distanceId: true },
        }),
        db.registration.findMany({
          where: {
            eventId: id,
            // Cupos VIVOS que ve el admin: solo APPROVED + PENDING (las
            // rechazadas/eliminadas liberaron su cupo)
            status: { in: QUOTA_ACTIVE_STATUSES },
          },
          select: { distanceId: true, categoryId: true },
        }),
      ]);
      const taken = computeTakenByDistance(
        regs,
        catRows,
        distRows.map((d) => d.id)
      );
      distances = distRows.map((d) => ({
        ...d,
        taken: taken.get(d.id) || 0,
        categoryCount: catRows.filter((c) => c.distanceId === d.id).length,
      }));
    } catch {
      distances = [];
    }

    return NextResponse.json({
      ...event,
      registrationCount: event._count.registrations,
      distances,
    });
  } catch {
    return NextResponse.json(
      { error: "Error al obtener evento" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;
    const safeId = id.replace(/'/g, "''");
    const body = await request.json();

    // Use raw SQL to avoid Prisma type mismatch issues
    // Build SET clause dynamically
    const fields: string[] = [];
    const values: any[] = [];

    const fieldMap: Record<string, string> = {
      title: "title",
      slug: "slug",
      description: "description",
      location: "location",
      distance: "distance",
      sportType: "sportType",
      imageUrl: "imageUrl",
      bannerImage: "bannerImage",
      bannerHorizontalUrl: "bannerHorizontalUrl",
      bannerVerticalUrl: "bannerVerticalUrl",
      hasShirtOption: "hasShirtOption",
      shirtImage: "shirtImage",
      kitInfoDetails: "kitInfoDetails",
      price: "price",
      priceBs: "priceBs",
      // Moneda base de los precios (tasa BCV): 'USD' | 'EUR'
      currency: "currency",
      status: "status",
      // Publicación (clonación): 1 = activo/visible al público, 0 = BORRADOR.
      // El switch «Activo» del panel lo alterna con un clic; el borrador queda
      // oculto en cartelera/detalle/registro públicos (404) sin borrarse nada.
      published: "published",
      maxParticipants: "maxParticipants",
      featured: "featured",
      organizer: "organizer",
      prizes: "prizes",
      prizesImages: "prizesImages",
      rules: "rules",
      rulesFile: "rulesFile",
      kitInfo: "kitInfo",
      sponsors: "sponsors",
      sponsorsLogos: "sponsorsLogos",
      categories: "categories",
      ageCalcMode: "ageCalcMode",
      categoryInterval: "categoryInterval",
      hasShirt: "hasShirt",
      requiresFederationLicense: "requiresFederationLicense",
      paymentAccounts: "paymentAccounts",
      // Métodos y pasarelas de pago habilitados PARA ESTE EVENTO (selección
      // manual del organizador): JSON array de ids
      paymentMethodsEnabled: "paymentMethodsEnabled",
      // Tallas de franela/prenda habilitadas POR EVENTO (Módulo 6 · Kit):
      // JSON canónico del catálogo maestro; "" = legado sin configuración
      shirtSizesEnabled: "shirtSizesEnabled",
      bibBoxSize: "bibBoxSize",
      // Cortes de caja definidos por el organizador (Desde/Hasta por caja);
      // siempre se persiste JSON canónico validado — jamás basura en la BD
      bibBoxCuts: "bibBoxCuts",
      includesJersey: "includesJersey",
      hasJerseyGuide: "hasJerseyGuide",
      // Copia de inscripción al correo del cliente/organizador (Resend)
      notificationEmails: "notificationEmails",
      // Ventana de inscripción: apertura manual (forzar) — booleano 0/1
      registrationForceOpen: "registrationForceOpen",
      // ── Cupos / agotamiento ──
      // Interruptor manual «Cupos agotados»: cierra la inscripción de una
      // vez (botón y backend) aunque queden cupos libres. Booleano 0/1.
      soldOutManual: "soldOutManual",
      // Imagen de aviso «Cupos agotados» por evento (base64 data URL subida
      // desde el panel; sin ella el público muestra el respaldo de VBR).
      soldOutImage: "soldOutImage",
      // ── Cupos AL PÚBLICO (visualización editable desde el panel) ──
      // El conteo REAL de inscripciones y el cupo máximo real NUNCA cambian:
      // estos switches/números solo controlan lo que ve el público.
      // publicSpotsRemaining/publicSpotsMax NO van aquí: admiten NULL
      // («mostrar los reales») y se manejan en el bloque dedicado de abajo.
      showQuotaBar: "showQuotaBar",
      showParticipantsList: "showParticipantsList",
      // Enlaces de recorrido (PlotARoute): JSON array [{label, url}]
      routeLinks: "routeLinks",
      // Cronograma del evento: JSON array [{hora, titulo, detalle}]
      cronograma: "cronograma",
      // Mapas / Recorridos (croquis por distancia o general): JSON array
      // [{id, distanceId, title, note, image}] — siempre JSON canónico validado
      routeMaps: "routeMaps",
    };

    for (const [key, col] of Object.entries(fieldMap)) {
      if (body[key] !== undefined) {
        let val = body[key];
        // Campos de imagen: el literal STRING "null"/"undefined" es basura de
        // guardados antiguos del panel (era truthy → la ficha pública lo
        // montaba como URL real y en móvil pedía GET /null → 404 → banner
        // invisible). NUNCA volver a persistirlo: se guarda "" (vacío).
        if (
          key === "imageUrl" ||
          key === "bannerImage" ||
          key === "bannerHorizontalUrl" ||
          key === "bannerVerticalUrl" ||
          key === "soldOutImage" ||
          key === "shirtImage"
        ) {
          if (
            typeof val === "string" &&
            ["null", "undefined"].includes(val.trim().toLowerCase())
          ) {
            val = "";
          }
        }
        // notificationEmails se normaliza (valida formato, deduplica)
        if (key === "notificationEmails") {
          val = normalizeNotificationEmails(String(val || ""));
        }
        // Enlaces de recorrido (PlotARoute): siempre JSON array válido
        if (key === "routeLinks") {
          val = normalizeRouteLinks(val);
        }
        // Cronograma del evento: siempre JSON canónico validado
        if (key === "cronograma") {
          val = normalizeCronograma(val);
        }
        // Mapas / Recorridos: siempre JSON array canónico (filas sin imagen
        // descartadas, ids únicos, título/nota recortados)
        if (key === "routeMaps") {
          val = normalizeRouteMaps(val);
        }
        // Cortes de caja: string/array → JSON canónico de enteros validados
        if (key === "bibBoxCuts") {
          val = serializeBibBoxCuts(val);
        }
        // Métodos/pasarelas habilitados: JSON canónico (ids conocidos, sin
        // duplicados); "" = sin selección explícita
        if (key === "paymentMethodsEnabled") {
          val = normalizePaymentMethodsEnabled(
            typeof val === "string" ? val : Array.isArray(val) ? (val as string[]) : ""
          );
        }
        // Tallas habilitadas del evento: JSON canónico del catálogo maestro
        // (valores desconocidos/legados descartados; "" = sin configuración)
        if (key === "shirtSizesEnabled") {
          val = serializeShirtSizesEnabled(
            typeof val === "string" ? val : Array.isArray(val) ? (val as string[]) : ""
          );
        }
        fields.push(`"${col}" = ?`);
        // Convert booleans to 0/1 for SQLite
        if (typeof val === "boolean") val = val ? 1 : 0;
        // Convert numbers to ensure they're not BigInt
        if (typeof val === "number") val = Number(val);
        values.push(val);
      }
    }

    // Ventana de inscripción (autoprogramación, hora America/Caracas):
    // el admin escribe hora local Caracas (datetime-local) → se guarda en UTC
    // (ISO). Si el payload ya viene en ISO absoluto (con Z/offset) se respeta
    // tal cual — jamás se borra una ventana configurada por llegar en otro
    // formato. Vacío/inválido → NULL = sin límite (inscripción siempre abierta).
    // El sentinel `values.push(null)` mantiene los índices fields/values
    // alineados: los fragments "= NULL" no consumen placeholder "?".
    for (const key of ["registrationOpensAt", "registrationClosesAt"] as const) {
      if (body[key] !== undefined) {
        const parsed = parseWindowValueToUtc(body[key]);
        if (parsed) {
          fields.push(`"${key}" = ?`);
          values.push(parsed.toISOString());
        } else {
          fields.push(`"${key}" = NULL`);
          values.push(null);
        }
      }
    }

    // Handle date separately (date-only → mediodía UTC, evita desfase de un día)
    if (body.date) {
      fields.push(`"date" = ?`);
      values.push(normalizeEventDate(body.date).toISOString());
    }

    // Selección manual de métodos de pago: si el payload trae la selección
    // VACÍA para un evento que COBRA, se rechaza — el corredor público
    // necesita al menos un canal para pagar. Un evento gratuito sí puede
    // quedar sin métodos. El cobro se evalúa contra el evento REAL: los
    // precios que trae el payload; y si el payload no los trae (p. ej. un
    // PUT parcial), contra los valores GUARDADOS (precio del evento, prenda
    // opcional con costo y pestañas de distancia con precio). Si el payload
    // no trae el campo (p. ej. el switch «Activo» del panel, que solo
    // alterna published), NO se valida: workflows existentes intactos.
    if (body.paymentMethodsEnabled !== undefined) {
      const enabledMethods = parsePaymentMethodsEnabled(
        body.paymentMethodsEnabled
      );
      // Precio efectivo: payload o, en su defecto, el valor guardado
      let effPrice = body.price;
      let effPriceBs = body.priceBs;
      let effShirtPrice = body.shirtPrice;
      let effHasShirtOption = body.hasShirtOption;
      if (
        effPrice === undefined ||
        effPriceBs === undefined ||
        effShirtPrice === undefined ||
        effHasShirtOption === undefined
      ) {
        const current = (await db.$queryRawUnsafe(
          `SELECT price, priceBs, shirtPrice, hasShirtOption FROM Event WHERE id = '${safeId}'`
        )) as Array<Record<string, unknown>>;
        const row =
          Array.isArray(current) && current.length > 0 ? current[0] : null;
        if (row) {
          if (effPrice === undefined) effPrice = row.price;
          if (effPriceBs === undefined) effPriceBs = row.priceBs;
          if (effShirtPrice === undefined) effShirtPrice = row.shirtPrice;
          if (effHasShirtOption === undefined)
            effHasShirtOption = row.hasShirtOption;
        }
      }
      const charges =
        eventPayloadChargesMoney({
          price: effPrice,
          priceBs: effPriceBs,
          shirtPrice: effShirtPrice,
          hasShirtOption: effHasShirtOption,
          distances: Array.isArray(body.distances) ? body.distances : null,
        }) ||
        // Las pestañas de distancia viven en su propio endpoint (el PUT del
        // formulario no las trae): si el evento tiene ALGUNA con precio,
        // también es un evento de pago. Se consulta solo cuando el payload
        // no trae distancias que ya cubra la verificación anterior.
        (!Array.isArray(body.distances) &&
          (await (async () => {
            const rows = (await db.$queryRawUnsafe(
              `SELECT COALESCE(MAX("price"),0) AS maxPrice, COALESCE(MAX("priceBs"),0) AS maxPriceBs FROM "EventDistance" WHERE "eventId" = '${safeId}'`
            )) as Array<Record<string, unknown>>;
            const r = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
            return !!(r && (Number(r.maxPrice) > 0 || Number(r.maxPriceBs) > 0));
          })()));
      if (charges && enabledMethods.length === 0) {
        return NextResponse.json(
          {
            error:
              "Selecciona al menos un método o pasarela de pago para este evento (sección 3 · Datos de pago). Solo un evento gratuito puede guardarse sin ninguno.",
          },
          { status: 400 }
        );
      }
    }

    // Handle shirtPrice (ensure not null)
    if (body.shirtPrice !== undefined) {
      fields.push(`"shirtPrice" = ?`);
      values.push(body.shirtPrice != null ? Number(body.shirtPrice) : 0);
    }

    // ── Cupos AL PÚBLICO: números que ve el público (NULL = reales) ──
    // Se manejan FUERA del fieldMap porque admiten NULL — el interpolador
    // del SET convierte cada value a string citado ('null' no es NULL en
    // SQLite), así que un null real va como fragmento "= NULL" sin "?"
    // (mismo patrón de la ventana de inscripción: sentinel alinea índices).
    // VALIDACIÓN: entero ≥ 0 (o vacío/null = mostrar los reales). Un valor
    // inválido se ignora silenciosamente para no romper guardados existentes.
    for (const key of ["publicSpotsRemaining", "publicSpotsMax"] as const) {
      if (body[key] !== undefined) {
        const raw = body[key];
        const n =
          raw === null || raw === "" || raw === undefined
            ? null
            : Number(raw);
        if (n === null) {
          fields.push(`"${key}" = NULL`);
          values.push(null); // sentinel: mantiene fields/values alineados
        } else if (Number.isFinite(n) && n >= 0) {
          fields.push(`"${key}" = ?`);
          values.push(Math.floor(n));
        }
        // valor inválido (negativo, NaN, texto): se ignora — la BD conserva
        // el valor anterior y el guardado del resto de campos sigue OK.
      }
    }

    // Add updatedAt
    fields.push(`"updatedAt" = ?`);
    values.push(new Date().toISOString());

    if (fields.length > 0) {
      // Use string interpolation (libSQL adapter doesn't support params)
      // Fragmentos sin "?" (p. ej. "registrationOpensAt" = NULL) se usan
      // tal cual; cada field tiene su value paralelo (sentinel si no aplica).
      const setClause = fields
        .map((f, i) =>
          f.includes("?")
            ? f.replace("?", `'${String(values[i]).replace(/'/g, "''")}'`)
            : f
        )
        .join(", ");
      await db.$executeRawUnsafe(
        `UPDATE Event SET ${setClause} WHERE id = '${safeId}'`
      );
      // Keep the public events list cache consistent after edits
      invalidateEventsCache();
    }

    // Return the updated event
    const updated = await db.$queryRawUnsafe(
      `SELECT * FROM Event WHERE id = '${safeId}'`
    );

    const result = Array.isArray(updated) && updated.length > 0 ? updated[0] : { id, success: true };
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: "Error al actualizar evento", detail: String(error).substring(0, 300) },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;
    const safeId = id.replace(/'/g, "''");

    // Use raw SQL with string interpolation (libSQL adapter doesn't support params)
    await db.$executeRawUnsafe(
      `DELETE FROM Registration WHERE eventId = '${safeId}'`
    );

    try {
      await db.$executeRawUnsafe(
        `DELETE FROM Category WHERE eventId = '${safeId}'`
      );
    } catch {}

    await db.$executeRawUnsafe(
      `DELETE FROM Event WHERE id = '${safeId}'`
    );

    // Keep the public events list cache consistent after deletions
    invalidateEventsCache();

    // Verify deletion
    const remaining = await db.$queryRawUnsafe(
      `SELECT COUNT(*) as count FROM Event WHERE id = '${safeId}'`
    ) as any[];

    if (Number(remaining[0]?.count || 0) > 0) {
      return NextResponse.json(
        { error: "No se pudo eliminar el evento" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: "Error al eliminar evento", detail: String(error).substring(0, 200) },
      { status: 500 }
    );
  }
}
