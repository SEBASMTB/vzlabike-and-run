import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { computeTakenByDistance, computeDistanceSlots } from "@/lib/distances";
import { quotaWhere, QUOTA_ACTIVE_STATUSES, isManualSoldOut } from "@/lib/quotas";
import { ensureLegacyDistanceTabs } from "@/lib/legacy-distances";
import { getBcvRates } from "@/lib/bcv";
import { safeImageSrc, eventImageUrl } from "@/lib/image-src";
import { fixKnownTypos } from "@/lib/ortografia";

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

    // Total de inscripciones (todas) — lo usa el enlace «Ver inscritos (N)».
    let registrationCount = 0;
    try {
      registrationCount = await db.registration.count({
        where: { eventId: event.id },
      });
    } catch {
      registrationCount = 0;
    }

    // CUPO OCUPADO REAL (anti-sobreventa): solo APPROVED + PENDING.
    // Las REJECTED (y las eliminadas) LIBERAN cupo de inmediato; con este
    // conteo la ficha pública muestra los cupos disponibles reales y el
    // bloqueo por agotamiento coincide SIEMPRE con lo que valida la API de
    // inscripción en el servidor.
    let quotaTaken = 0;
    try {
      quotaTaken = await db.registration.count({
        where: quotaWhere(event.id),
      });
    } catch {
      quotaTaken = 0;
    }

    // Seguridad: los correos del cliente/organizador (notificationEmails)
    // JAMÁS se exponen por la API pública; solo el admin los lee vía
    // /api/admin/events/[id].
    // Igualmente los patrocinadores (sponsors / sponsorsLogos): son la
    // cartera de clientes y NO se exponen al público (ni en pantalla ni en
    // el JSON). La base de datos y el panel admin siguen intactos — el
    // editor lee/escribe vía /api/admin/events/[id] y la carga server-side.
    //
    // ── OPTIMIZACIÓN MÓVIL del detalle del evento ──
    // Antes este JSON llevaba TODAS las imágenes base64 (banner, franela,
    // premios, mapas, reglamento): en celular había que descargar megas de
    // JSON antes de poder pintar el primer contenido. Ahora:
    //  1) los banners se sirven como URLs binarias cacheables vía
    //     /api/events/[slug]/image (misma vía que ya usan las tarjetas);
    //  2) los campos pesados de abajo del todo (franela, premios, archivo
    //     de reglamento, mapas) viajan aparte en /api/events/[slug]/media,
    //     que el cliente carga en segundo plano tras el primer render.
    // El panel admin y la ficha pública siguen leyendo TODO desde la BD
    // directamente — este recorte solo afecta a la entrega por red.
    const {
      notificationEmails: _hiddenEmails,
      sponsors: _hiddenSponsors,
      sponsorsLogos: _hiddenSponsorsLogos,
      ...publicEvent
    } = event;

    const isDataUri = (s?: string | null) => !!s && s.startsWith("data:");
    const version = event.updatedAt ? String(event.updatedAt.getTime()) : "0";
    // Slug SIEMPRE codificado: slugs históricos con espacio ("…de-san
    // sebastian") generaban URLs que ROMPÍAN el parser de srcSet en móvil
    // (el espacio separa candidatas) → 404 del banner vertical.
    const imageUrlFor = (variant: string) =>
      eventImageUrl(event.slug, variant, version);

    // Saneo de literales "null"/"undefined" guardados en la BD por guardados
    // antiguos del panel: como string son truthy y la ficha pública los
    // montaba como URL real (GET /null → 404 → banner invisible en móvil).
    publicEvent.bannerImage = safeImageSrc(publicEvent.bannerImage);
    publicEvent.imageUrl = safeImageSrc(publicEvent.imageUrl);
    publicEvent.bannerHorizontalUrl = safeImageSrc(publicEvent.bannerHorizontalUrl);
    publicEvent.bannerVerticalUrl = safeImageSrc(publicEvent.bannerVerticalUrl);

    // Ortografía CONOCIDA corregida en lectura (BD sin tocar): la marca de
    // la casa escrita "VENEZUELABIKEANDRUM" y la ciudad pegada "SANCRISTOBAL"
    // (evento San Sebastián) se muestran ya correctas en la ficha pública.
    publicEvent.organizer = fixKnownTypos(publicEvent.organizer);
    publicEvent.location = fixKnownTypos(publicEvent.location);

    // Banner principal (bannerImage || imageUrl en el endpoint de imagen):
    // ambos campos apuntan a la MISMA URL cacheable (una sola descarga).
    if (isDataUri(publicEvent.bannerImage) || isDataUri(publicEvent.imageUrl)) {
      const mainUrl = imageUrlFor("main");
      publicEvent.bannerImage = isDataUri(publicEvent.bannerImage)
        ? mainUrl
        : publicEvent.bannerImage;
      publicEvent.imageUrl = isDataUri(publicEvent.imageUrl)
        ? mainUrl
        : publicEvent.imageUrl;
    }
    if (isDataUri(publicEvent.bannerHorizontalUrl)) {
      publicEvent.bannerHorizontalUrl = imageUrlFor("horizontal");
    }
    if (isDataUri(publicEvent.bannerVerticalUrl)) {
      publicEvent.bannerVerticalUrl = imageUrlFor("vertical");
    }
    // Campos pesados → endpoint /media (el cliente los fusiona al llegar)
    publicEvent.shirtImage = "";
    publicEvent.prizesImages = "[]";
    publicEvent.rulesFile = "";
    publicEvent.routeMaps = "[]";
    // Imagen «Cupos agotados» configurada por el organizador: base64 pesado,
    // se sirve cacheable por /api/events/[slug]/image?variant=soldout (igual
    // que los banners); en el JSON solo viaja el flag del cierre manual.
    publicEvent.soldOutImage = "";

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
          where: {
            eventId: event.id,
            // Cupos VIVOS por distancia: solo APPROVED + PENDING (las
            // rechazadas ya liberaron su cupo)
            status: { in: QUOTA_ACTIVE_STATUSES },
          },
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

    // ── Snapshot de tasas BCV (≈ Bs. automático con la tasa del día) ──
    // ADITIVO: la ficha pública calcula el equivalente en Bolívares del
    // precio en la moneda base del evento (y de cada pestaña) con la tasa
    // vigente de ESA divisa. Si la tabla no existe o falla, nulls y la UI
    // degrada elegante (muestra solo el precio en la divisa base).
    let bcv: {
      USD: number | null;
      EUR: number | null;
      COP: number | null;
      fetchedAt: string | null;
      source: string | null;
    } | null = null;
    try {
      const rates = await getBcvRates();
      bcv = {
        USD: rates.USD && rates.USD.rate > 0 ? rates.USD.rate : null,
        EUR: rates.EUR && rates.EUR.rate > 0 ? rates.EUR.rate : null,
        COP: rates.COP && rates.COP.rate > 0 ? rates.COP.rate : null,
        fetchedAt:
          rates.USD?.fetchedAt || rates.EUR?.fetchedAt || rates.COP?.fetchedAt || null,
        source: rates.USD?.source || rates.EUR?.source || rates.COP?.source || null,
      };
    } catch {
      bcv = null;
    }

    return NextResponse.json(
      {
        ...publicEvent,
        registrationCount,
        quotaTaken,
        soldOutManual: isManualSoldOut(event.soldOutManual),
        distances,
        bcv,
      },
      { headers: { "Cache-Control": "no-store, must-revalidate" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Error al obtener evento" },
      { status: 500 }
    );
  }
}
