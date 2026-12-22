import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { invalidateEventsCache } from "@/lib/events-cache";
import { isDiscapacidadCategory } from "@/lib/discapacidad";

/**
 * CLONACIÓN DE EVENTOS — POST /api/admin/events/[id]/clone
 *
 * Duplica la ESTRUCTURA Y CONFIGURACIÓN del evento en un nuevo registro
 * independiente (propia fila, propio slug, propia inscripción):
 *  ✔ Información general (título, descripción, fecha, sede, disciplina, precios)
 *  ✔ Distancias (pestañas con cupo/precio/moneda/bloque de dorsales propios)
 *  ✔ Categorías (con sus lotes de dorsales bibStart/bibEnd y orden)
 *  ✔ Formularios creados (config del wizard: cuentas de destino de pago del
 *    Paso 3, licencia federativa, modo de cálculo de edad, intervalos, guía
 *    de jersey…)
 *  ✔ Kits (franela: modo/precio/imagen, contenido detallado del kit)
 *  ✔ Banners / croquis (imagen principal, banner, banner horizontal, banner
 *    vertical móvil, enlaces de recorridos PlotARoute, afiches de premios,
 *    logos de patrocinadores, reglamento y su PDF)
 *  ✔ Estructura de lotes de dorsales/cajas (bibBoxSize + cortes Desde–Hasta)
 *  ✔ Cronograma y reglamento (texto)
 *
 *  ✘ JAMÁS copia: inscripciones (Registration), pagos (PaymentRecord),
 *    resultados ni productos de tienda — el clon nace SIN inscritos.
 *
 * El clon nace INACTIVO/BORRADOR (published = 0): invisible al público
 * (cartelera, detalle y registro responden 404) y 100% editable en el panel,
 * donde el switch «Activo» lo publica con un clic. También nace con estado
 * «upcoming», SIN destacar en portada y SIN ventana de inscripción ni correos
 * de copia heredados (parten limpios: los configura el organizador al
 * activarlo).
 */

/** Slug seguro: minúsculas, sin acentos, solo [a-z0-9-], sin guiones de borde */
function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

// Sufijos del clonado previo (título «X (Copia)» / slug «x-copia[-2]») se
// eliminan antes de componer los nuevos, para que clonar un clon nunca
// produzca «X (Copia) (Copia)» ni «x-copia-copia».
const TITLE_COPY_RE = /\s*\(Copia(?:\s+\d+)?\)\s*$/i;
const SLUG_COPY_RE = /-copia(?:-\d+)?$/;

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { id } = await params;

    const source = await db.event.findUnique({ where: { id } });
    if (!source) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    // ── Estructura a duplicar: distancias (pestañas) y categorías ──
    const [sourceDistances, sourceCategories] = await Promise.all([
      db.eventDistance.findMany({
        where: { eventId: id },
        orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
      }),
      db.category.findMany({
        where: { eventId: id },
        orderBy: [{ sortOrder: "asc" }, { minAge: "asc" }],
      }),
    ]);

    // ── Slug único para el clon: «x-copia», «x-copia-2», «x-copia-3»… ──
    const baseSlug = slugify(source.slug.replace(SLUG_COPY_RE, "") + "-copia");
    let slug = baseSlug;
    for (let n = 2; n <= 50; n++) {
      const taken = await db.event.findUnique({
        where: { slug },
        select: { id: true },
      });
      if (!taken) break;
      slug = `${baseSlug}-${n}`;
      if (n === 50) {
        return NextResponse.json(
          { error: "No se pudo generar un slug único para el clon" },
          { status: 409 }
        );
      }
    }

    // ── Creación del clon (transacción: evento + distancias + categorías) ──
    const created = await db.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: {
          // --- Identificación (título marcado como copia, fecha/sede intactas) ---
          title: `${source.title.replace(TITLE_COPY_RE, "")} (Copia)`,
          slug,
          sportType: source.sportType,
          date: source.date,
          location: source.location,

          // --- Descripción y media (banners/croquis) ---
          description: source.description,
          distance: source.distance,
          imageUrl: source.imageUrl,
          bannerImage: source.bannerImage,
          bannerHorizontalUrl: source.bannerHorizontalUrl,
          bannerVerticalUrl: source.bannerVerticalUrl,

          // --- Kit / franela ---
          hasShirtOption: source.hasShirtOption,
          shirtPrice: source.shirtPrice,
          hasShirt: source.hasShirt,
          shirtImage: source.shirtImage,
          kitInfoDetails: source.kitInfoDetails,
          kitInfo: source.kitInfo,

          // --- Precios y capacidad ---
          price: source.price,
          priceBs: source.priceBs,
          maxParticipants: source.maxParticipants,
          currency: source.currency,

          // --- Formularios creados (config del wizard) ---
          paymentAccounts: source.paymentAccounts,
          // Métodos y pasarelas habilitados PARA ESTE EVENTO (selección
          // manual): parte de la configuración — el clon nace con la misma
          // selección que el original
          paymentMethodsEnabled: source.paymentMethodsEnabled,
          // Tallas de franela/prenda habilitadas POR EVENTO (Módulo 6):
          // parte de la configuración del kit — el clon nace igual al original
          shirtSizesEnabled: source.shirtSizesEnabled,
          requiresFederationLicense: source.requiresFederationLicense,
          includesJersey: source.includesJersey,
          hasJerseyGuide: source.hasJerseyGuide,
          categories: source.categories, // legacy JSON (modo clásico)
          ageCalcMode: source.ageCalcMode,
          categoryInterval: source.categoryInterval,

          // --- Estructura de lotes de dorsales/cajas ---
          bibBoxSize: source.bibBoxSize,
          bibBoxCuts: source.bibBoxCuts,

          // --- Contenido redactado ---
          cronograma: source.cronograma,
          routeLinks: source.routeLinks,
          // Mapas / Recorridos (croquis por distancia o general): parte de la
          // CONFIGURACIÓN del evento — se clonan junto con banners/croquis
          routeMaps: source.routeMaps,
          prizes: source.prizes,
          prizesImages: source.prizesImages,
          rules: source.rules,
          rulesFile: source.rulesFile,
          sponsors: source.sponsors,
          sponsorsLogos: source.sponsorsLogos,
          organizer: source.organizer,

          // --- Ciclo de vida: el clon nace LIMPIO e INACTIVO ---
          status: "upcoming",
          featured: false,
          published: false, // BORRADOR: invisible al público hasta activarlo
          notificationEmails: "", // sin correos heredados: se configuran al activar
          registrationOpensAt: null,
          registrationClosesAt: null,
          registrationForceOpen: false,
        },
      });

      // --- Pestañas de distancia (mismo orden y config) ---
      const distanceIdMap = new Map<string, string>();
      for (const d of sourceDistances) {
        const nd = await tx.eventDistance.create({
          data: {
            eventId: event.id,
            label: d.label,
            modalidad: d.modalidad,
            distanceKm: d.distanceKm,
            isRecreativa: d.isRecreativa,
            maxParticipants: d.maxParticipants,
            price: d.price,
            priceBs: d.priceBs,
            currency: d.currency,
            sortOrder: d.sortOrder,
            active: d.active,
            discapacidadEnabled: d.discapacidadEnabled,
            bibBlockSize: d.bibBlockSize,
          },
        });
        distanceIdMap.set(d.id, nd.id);
      }

      // --- Categorías (con sus lotes de dorsales bibStart/bibEnd) ---
      for (const c of sourceCategories) {
        await tx.category.create({
          data: {
            eventId: event.id,
            name: c.name,
            minAge: c.minAge,
            maxAge: c.maxAge,
            gender: c.gender,
            distanceKm: c.distanceKm,
            modality: c.modality,
            // Tolerante: filas legacy «SILLA» se clonan YA marcadas
            isDiscapacidad: isDiscapacidadCategory(c),
            price: c.price,
            bibStart: c.bibStart,
            bibEnd: c.bibEnd,
            kitCaja: c.kitCaja, // columna dormante: se conserva por fidelidad
            sortOrder: c.sortOrder,
            distanceId: c.distanceId
              ? distanceIdMap.get(c.distanceId) ?? null
              : null,
          },
        });
      }

      // --- Mapas / Recorridos: remapear distanceId a las pestañas del CLON ---
      // Los croquis del ORIGINAL apuntan a sus pestañas por ID; el clon crea
      // pestañas NUEVAS (distanceIdMap), así que cada mapa asociado a una
      // distancia se reenlaza a la pestaña homónima del clon — mismo remapeo
      // que reciben las categorías. Sin esto, los mapas del clon quedarían
      // huérfanos y la ficha los mostraría como «mapa general» (perdería la
      // etiqueta de distancia). Los mapas generales (null) quedan como están.
      try {
        const original = JSON.parse(source.routeMaps || "[]");
        if (Array.isArray(original) && original.length > 0) {
          const remapped = JSON.stringify(
            original.map((m: Record<string, unknown>) => ({
              ...m,
              distanceId: m.distanceId
                ? distanceIdMap.get(String(m.distanceId)) || null
                : null,
            }))
          );
          if (remapped !== (source.routeMaps || "[]")) {
            const safeCloneId = event.id.replace(/'/g, "''");
            await tx.$executeRawUnsafe(
              `UPDATE Event SET "routeMaps" = '${remapped.replace(/'/g, "''")}' WHERE id = '${safeCloneId}'`
            );
          }
        }
      } catch {
        // JSON corrupto en la fuente → el clon no copia basura: queda "[]"
        await tx.$executeRawUnsafe(
          `UPDATE Event SET "routeMaps" = '[]' WHERE id = '${event.id.replace(/'/g, "''")}'`
        );
      }

      return event;
    });

    // La cartelera pública y el panel deben reflejar el nuevo evento de inmediato
    invalidateEventsCache();

    return NextResponse.json(
      {
        success: true,
        event: {
          id: created.id,
          title: created.title,
          slug: created.slug,
          published: false,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[CLONE EVENT] Error:", error);
    return NextResponse.json(
      { error: "Error al clonar el evento", detail: String(error).substring(0, 300) },
      { status: 500 }
    );
  }
}
