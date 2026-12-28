import { getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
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
import { validateDistancesPayload } from "@/lib/distances";
import {
  getEventsCache,
  setEventsCache,
  invalidateEventsCache,
  isEventsCacheFresh,
} from "@/lib/events-cache";
import { getBcvRates } from "@/lib/bcv";
import { fixKnownTypos } from "@/lib/ortografia";

// SIEMPRE dinamico: la cartelera cambia con cada guardado del panel y la
// respuesta se auto-cachea por red con su propio Cache-Control. Sin esto,
// un build local puede prerenderizar el handler como ESTATICO (JSON de
// build-time sin X-Cache) y servir [] aunque la BD tenga eventos.
export const dynamic = "force-dynamic";

export { invalidateEventsCache };

/** Serializa BigInt (COUNT(*) del adaptador libSQL) a Number para JSON */
function stringifySafe(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    typeof v === "bigint" ? Number(v) : v
  );
}

interface BcvRatesPublic {
  USD: number | null;
  EUR: number | null;
  COP: number | null;
  fetchedAt: string | null;
  source: string | null;
}

/**
 * Adjunta el snapshot de tasas BCV (USD/EUR/COP) a cada evento de la lista.
 * 100% ADITIVO: agrega la clave `bcv` a cada fila — nadie que consuma la
 * lista se rompe por el campo extra. Las tarjetas/fichas calculan el
 * «≈ Bs.» con la tasa del día de la moneda base de CADA evento.
 * Si la tabla BcvRate no existe o falla, bcv queda en nulls (la UI degrada
 * elegante y no pinta la línea de Bolívares).
 */
async function attachBcvSnapshot(
  rows: unknown
): Promise<Array<Record<string, unknown> & { bcv: BcvRatesPublic }>> {
  let snap: BcvRatesPublic = {
    USD: null,
    EUR: null,
    COP: null,
    fetchedAt: null,
    source: null,
  };
  try {
    const rates = await getBcvRates();
    snap = {
      USD: rates.USD && rates.USD.rate > 0 ? rates.USD.rate : null,
      EUR: rates.EUR && rates.EUR.rate > 0 ? rates.EUR.rate : null,
      COP: rates.COP && rates.COP.rate > 0 ? rates.COP.rate : null,
      fetchedAt:
        rates.USD?.fetchedAt || rates.EUR?.fetchedAt || rates.COP?.fetchedAt || null,
      source: rates.USD?.source || rates.EUR?.source || rates.COP?.source || null,
    };
  } catch {
    // degradación elegante: snapshot vacío, la UI no pinta Bs
  }
  const list = Array.isArray(rows)
    ? (rows as Array<Record<string, unknown>>)
    : [];
  return list.map((e) => ({ ...e, bcv: snap }));
}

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

export async function GET(request: NextRequest) {
  try {
    // ?fresh=1 → admin/internal consumers: bypass in-memory cache AND edge cache
    const fresh = request.nextUrl.searchParams.get("fresh") === "1";
    const now = Date.now();

    if (fresh) {
      // fresh=1 es la vista COMPLETA del panel (incluye BORRADOS de la
      // clonación): requiere sesión admin. Sin esta autenticación, cualquiera
      // podía listar los eventos en borrador (no publicados) con un simple
      // ?fresh=1 — el panel la llama same-origin y ya envía la cookie.
      const authError = requireAuth(request);
      if (authError) return authError;
      const db = await getDb();
      const events = await db.$queryRawUnsafe(
        `SELECT id, title, slug, sportType, date, location, distance,
                description, price, priceBs, currency, status, featured, hasShirt,
                hasShirtOption, shirtPrice, categoryInterval, ageCalcMode,
                organizer, maxParticipants, requiresFederationLicense,
                published,
                -- Tallas de franela/prenda habilitadas POR EVENTO (Módulo 6):
                -- el panel (filtro de tallas / inscripción rápida) necesita
                -- la configuración del evento; "" = legado sin configurar
                COALESCE("shirtSizesEnabled", '') AS "shirtSizesEnabled",
                -- Prenda maillot/jersey: define el fallback clásico de tallas
                COALESCE("includesJersey", 0) AS "includesJersey",
                -- Interruptor manual «Cupos agotados» (panel lo alterna con PUT)
                COALESCE("soldOutManual", 0) AS soldOutManual,
                -- Cupos AL PÚBLICO: el panel necesita la configuración para
                -- editarla (barra visible + números que ve el público +
                -- enlace de inscritos). El conteo real sigue intacto abajo.
                COALESCE("showQuotaBar", 1) AS "showQuotaBar",
                "publicSpotsRemaining",
                "publicSpotsMax",
                COALESCE("showParticipantsList", 1) AS "showParticipantsList",
                (SELECT COUNT(*) FROM Registration r WHERE r.eventId = Event.id) AS registrationCount,
                -- Cupo REAL (anti-sobreventa): solo APPROVED + PENDING
                (SELECT COUNT(*) FROM Registration r WHERE r.eventId = Event.id AND r.status IN ('APPROVED','PENDING')) AS quotaTaken,
                (CASE WHEN COALESCE(imageUrl,'') LIKE 'data:%' OR COALESCE(bannerImage,'') LIKE 'data:%'
                      OR COALESCE(bannerHorizontalUrl,'') LIKE 'data:%' THEN 1 ELSE 0 END) AS hasImage,
                (CASE WHEN COALESCE(bannerVerticalUrl,'') LIKE 'data:%' THEN 1 ELSE 0 END) AS hasBannerVertical,
                createdAt, updatedAt
         FROM Event
         ORDER BY date ASC`
      );
      // Snapshot de tasas BCV adjunto a cada fila (ADITIVO — el panel lo
      // usa para previsualizar el ≈ Bs de cada evento con la tasa del día).
      const bcvFresh = await attachBcvSnapshot(events);
      return new NextResponse(stringifySafe(bcvFresh), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store, must-revalidate",
          "X-Cache": "FRESH",
        },
      });
    }

    // Return cached response if still fresh
    if (isEventsCacheFresh(now)) {
      return new NextResponse(getEventsCache()!.data, {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30",
          "X-Cache": "HIT",
        },
      });
    }

    const db = await getDb();
    // Use raw SQL to select ONLY lightweight fields (exclude base64 images)
    // This reduces response from 2.3MB to ~50KB
    // SOLO eventos ACTIVOS (published=1): los clones nacen como BORRADOR
    // (published=0) y NO aparecen en la cartelera pública hasta que el admin
    // los active con el switch «Activo» del panel. COALESCE blinda eventos
    // viejos aún sin columna rellenada. El panel admin (?fresh=1) sigue
    // viéndolo TODO sin filtro.
    const events = await db.$queryRawUnsafe(
      `SELECT id, title, slug, sportType, date, location, distance,
              description, price, priceBs, currency, status, featured, hasShirt,
              hasShirtOption, shirtPrice, categoryInterval, ageCalcMode,
              organizer, maxParticipants, requiresFederationLicense,
              (SELECT COUNT(*) FROM Registration r WHERE r.eventId = Event.id) AS registrationCount,
              (CASE WHEN COALESCE(imageUrl,'') LIKE 'data:%' OR COALESCE(bannerImage,'') LIKE 'data:%'
                    OR COALESCE(bannerHorizontalUrl,'') LIKE 'data:%' THEN 1 ELSE 0 END) AS hasImage,
              (CASE WHEN COALESCE(bannerVerticalUrl,'') LIKE 'data:%' THEN 1 ELSE 0 END) AS hasBannerVertical,
              createdAt, updatedAt
       FROM Event
       WHERE COALESCE("published", 1) = 1
       ORDER BY date ASC`
    );

    // Ciclo de vida de eventos finalizados (solo cartelera pública):
    // - finished=1 cuando la fecha del evento ya pasó → la tarjeta muestra la
    //   cinta "Finalizado" durante hasta 5 días después del evento.
    // - Tras 5 días de finalizado el evento se OCULTA de la cartelera pública
    //   (el admin sigue viéndolo todo vía ?fresh=1, que no se filtra).
    const FINISHED_HIDE_AFTER_MS = 5 * 24 * 60 * 60 * 1000; // 5 días
    const nowMs = Date.now();
    const eventList = Array.isArray(events) ? (events as Array<Record<string, unknown>>) : [];
    const publicEvents = eventList
      .map((e): Record<string, unknown> & { finished: number } => {
        const t = new Date(String(e.date ?? "")).getTime();
        // Ortografía conocida en lectura (la tarjeta pública muestra location):
        // "SANCRISTOBAL" pegado y "VENEZUELABIKEANDRUM" se muestran corregidos.
        return {
          ...e,
          location: fixKnownTypos(e.location as string | null),
          organizer: fixKnownTypos(e.organizer as string | null),
          finished: Number.isFinite(t) && t <= nowMs ? 1 : 0,
        };
      })
      .filter((e) => {
        const t = new Date(String(e.date ?? "")).getTime();
        // Fecha inválida nunca se oculta; finalizado hace >5 días sí.
        return !Number.isFinite(t) || nowMs - t <= FINISHED_HIDE_AFTER_MS;
      });

    // Snapshot de tasas BCV para las tarjetas (≈ Bs. con la tasa del día,
    // USD/EUR según la moneda base de cada evento — ver currency-display.ts).
    const withBcv = await attachBcvSnapshot(publicEvents);

    const data = stringifySafe(withBcv);

    // Store in cache
    setEventsCache(data, now);

    return new NextResponse(data, {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30",
        "X-Cache": "MISS",
      },
    });
  } catch (err) {
    console.error("[API /events] Error:", err);
    return NextResponse.json(
      { error: "Error al obtener eventos", detail: String(err) },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const body = await request.json();
    const {
      title, slug, description, date, location, distance, category,
      sportType, imageUrl, bannerImage, price, priceBs, currency,
      maxParticipants, featured, status,
      organizer, prizes, rules, kitInfo, sponsors, categories,
      ageCalcMode, categoryInterval, hasShirt, hasShirtOption, shirtPrice,
      requiresFederationLicense, bannerHorizontalUrl, bannerVerticalUrl,
      shirtImage, kitInfoDetails, prizesImages, rulesFile, sponsorsLogos,
      paymentAccounts, bibBoxSize,
      // Métodos y pasarelas de pago habilitados PARA ESTE EVENTO (selección
      // manual del organizador): JSON array de ids
      paymentMethodsEnabled,
      // Tallas de franela/prenda habilitadas POR EVENTO (Módulo 6 · Kit)
      shirtSizesEnabled,
      // Cortes de caja definidos por el organizador (Desde/Hasta por caja)
      bibBoxCuts,
      includesJersey, hasJerseyGuide,
      // Copia de inscripción al correo del cliente/organizador (Resend)
      notificationEmails,
      // Ventana de inscripción autoprogramada (hora America/Caracas)
      registrationOpensAt, registrationClosesAt, registrationForceOpen,
      // ── Cupos / agotamiento ── interruptor manual + imagen de aviso
      soldOutManual, soldOutImage,
      // ── Cupos AL PÚBLICO ── barra/contador visibles + números que ve el
      // público (null = reales) + enlace de inscritos visible
      showQuotaBar, publicSpotsRemaining, publicSpotsMax, showParticipantsList,
      // Enlaces de recorrido (PlotARoute): JSON array [{label, url}]
      routeLinks,
      // Mapas / Recorridos (croquis por distancia o general): JSON array
      // [{id, distanceId, title, note, image}]
      routeMaps,
      // Cronograma del evento (programa del día): JSON [{hora, titulo, detalle}]
      cronograma,
      // Pestañas de distancia (módulo de distancias 1–42 km / recreativa)
      distances,
    } = body;

    if (!title || !slug || !date || !location || !distance || !category) {
      return NextResponse.json(
        { error: "Faltan campos requeridos" },
        { status: 400 }
      );
    }

    const db = await getDb();

    // Selección manual de métodos de pago: un evento que COBRA exige al
    // menos un método habilitado (el corredor necesita saber por dónde
    // pagar); uno GRATUITO puede quedar sin ninguno. Defensa en profundidad:
    // la validación también corre en el formulario del panel.
    const enabledMethods = parsePaymentMethodsEnabled(paymentMethodsEnabled);
    if (
      eventPayloadChargesMoney({
        price,
        priceBs,
        shirtPrice,
        hasShirtOption,
        distances,
      }) &&
      enabledMethods.length === 0
    ) {
      return NextResponse.json(
        {
          error:
            "Selecciona al menos un método o pasarela de pago para este evento (sección 3 · Datos de pago). Solo un evento gratuito puede guardarse sin ninguno.",
        },
        { status: 400 }
      );
    }

    // Validar las distancias ANTES de crear el evento (evita eventos a medias)
    const distValidation = validateDistancesPayload(distances);
    if (!distValidation.ok) {
      return NextResponse.json(
        { error: distValidation.error },
        { status: 400 }
      );
    }

    const event = await db.$transaction(async (tx) => {
      const created = await tx.event.create({
        data: {
          title,
          slug,
          description: description || "",
        // date-only ("2027-02-14") → mediodía UTC (evita desfase de un día)
        date: normalizeEventDate(date),
        location,
        distance,
        sportType: sportType || category || "running",
        imageUrl: imageUrl || "",
        bannerImage: bannerImage || "",
        bannerHorizontalUrl: bannerHorizontalUrl || null,
        bannerVerticalUrl: bannerVerticalUrl || null,
        hasShirtOption: hasShirtOption || "OPTIONAL",
        shirtPrice: shirtPrice != null ? shirtPrice : 0,
        shirtImage: shirtImage || "",
        kitInfoDetails: kitInfoDetails || "",
        price: price || 0,
        priceBs: priceBs || 0,
        // Moneda base de los precios (tasa BCV): 'USD' | 'EUR' | 'COP' (default USD)
        currency: currency === "EUR" || currency === "COP" ? currency : "USD",
        maxParticipants: maxParticipants || 500,
        // ── Cupos / agotamiento ──
        soldOutManual: soldOutManual === true || soldOutManual === 1,
        soldOutImage: soldOutImage || "",
        // ── Cupos AL PÚBLICO (visualización editable en el panel) ──
        // El conteo REAL de inscripciones y el cupo máximo real NUNCA
        // dependen de estos campos: solo controlan lo que ve el público.
        // null = «mostrar los números reales» (comportamiento por defecto).
        showQuotaBar: showQuotaBar === false || showQuotaBar === 0 ? false : true,
        publicSpotsRemaining:
          publicSpotsRemaining === null || publicSpotsRemaining === ""
            ? null
            : Number.isFinite(Number(publicSpotsRemaining)) && Number(publicSpotsRemaining) >= 0
              ? Math.floor(Number(publicSpotsRemaining))
              : null,
        publicSpotsMax:
          publicSpotsMax === null || publicSpotsMax === ""
            ? null
            : Number.isFinite(Number(publicSpotsMax)) && Number(publicSpotsMax) >= 0
              ? Math.floor(Number(publicSpotsMax))
              : null,
        showParticipantsList: showParticipantsList === false || showParticipantsList === 0 ? false : true,
        featured: featured || false,
        status: status || "upcoming",
        organizer: organizer || "",
        prizes: prizes || "",
        prizesImages: prizesImages || "[]",
        rules: rules || "",
        rulesFile: rulesFile || "",
        kitInfo: kitInfo || "",
        sponsors: sponsors || "",
        sponsorsLogos: sponsorsLogos || "[]",
        categories: categories || "",
        ageCalcMode: ageCalcMode || "calendar_year",
        categoryInterval: categoryInterval || "10",
        hasShirt: hasShirt !== false,
        requiresFederationLicense: requiresFederationLicense || false,
        // Cuentas de destino de pago del evento (JSON array)
        paymentAccounts: paymentAccounts || "[]",
        // Métodos y pasarelas habilitados PARA ESTE EVENTO: JSON canónico
        // validado (ids conocidos, sin duplicados); "" = sin selección
        // explícita (legado)
        paymentMethodsEnabled: normalizePaymentMethodsEnabled(
          paymentMethodsEnabled
        ),
        // Tallas habilitadas POR EVENTO: JSON canónico del catálogo maestro
        // ("" = sin configuración → el público usa el fallback clásico)
        shirtSizesEnabled: serializeShirtSizesEnabled(shirtSizesEnabled),
        // Tamaño del bloque de cajas físicas (100 o 150)
        bibBoxSize: bibBoxSize != null && Number(bibBoxSize) > 0 ? Number(bibBoxSize) : 100,
        // Cortes de caja definidos por el organizador (JSON canónico validado;
        // "[]" = sin cortes → etiqueta clásica por tamaño de bloque)
        bibBoxCuts: serializeBibBoxCuts(bibBoxCuts),
        // Maillot / Jersey (Ajuste FIT): incluir jersey + guía ilustrada de tallas
        includesJersey: includesJersey === true || includesJersey === 1,
        hasJerseyGuide: hasJerseyGuide === true || hasJerseyGuide === 1 || includesJersey === true || includesJersey === 1,
        // Correos del cliente/organizador para copia de cada inscripción
        notificationEmails: normalizeNotificationEmails(
          typeof notificationEmails === "string" ? notificationEmails : ""
        ),
        // Ventana de inscripción: el admin escribe hora Caracas (datetime-local)
        // → se guarda UTC; si llega ISO absoluto (con Z) se respeta tal cual.
        // null/inválido → sin ventana (inscripción siempre abierta).
        registrationOpensAt: parseWindowValueToUtc(registrationOpensAt),
        registrationClosesAt: parseWindowValueToUtc(registrationClosesAt),
        registrationForceOpen: registrationForceOpen === true || registrationForceOpen === 1,
        // Enlaces de recorrido (PlotARoute) — JSON array [{label, url}]
        routeLinks: normalizeRouteLinks(routeLinks),
        // Mapas / Recorridos — JSON canónico validado (filas sin imagen fuera)
        routeMaps: normalizeRouteMaps(routeMaps),
        // Cronograma del evento — JSON canónico validado [{hora, titulo, detalle}]
        cronograma: normalizeCronograma(cronograma),
        },
      });

      // Pestañas de distancia del evento (módulo de distancias)
      if (distValidation.rows && distValidation.rows.length > 0) {
        for (let i = 0; i < distValidation.rows.length; i++) {
          await tx.eventDistance.create({
            data: { eventId: created.id, ...distValidation.rows[i], sortOrder: i },
          });
        }
      }

      return created;
    });

    // Invalidate cache when new event is created
    invalidateEventsCache();

    return NextResponse.json(event, { status: 201 });
  } catch (err) {
    console.error("Error creating event:", err);
    return NextResponse.json(
      { error: "Error al crear evento", detail: String(err) },
      { status: 500 }
    );
  }
}
