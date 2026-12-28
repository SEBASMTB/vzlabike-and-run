"use client";

import EventFormPage from "../../nuevo/EventFormPage";
import { utcToCaracasDatetimeLocal } from "@/lib/registration-window";
import { isDiscapacidadCategory } from "@/lib/discapacidad";

interface EventEditPageProps {
  eventData: Record<string, unknown>;
  categories: Array<{
    id: string;
    name: string;
    minAge: number;
    maxAge: number;
    gender: string;
    distanceKm: number | null;
    price: number;
    bibStart?: number | null;
    bibEnd?: number | null;
    distanceId?: string | null; // Pestaña de distancia (null = general)
    isDiscapacidad?: boolean; // Categoría Discapacidad (Task B)
    modality?: string; // Modalidad de la fila: INDIVIDUAL | DUPLA
  }>;
  distances?: Array<{
    id: string;
    label: string;
    modalidad?: string; // Modalidad/disciplina de la pestaña ('' = la del evento)
    distanceKm: number | null;
    isRecreativa: boolean;
    maxParticipants: number;
    price: number;
    priceBs: number;
    currency?: string; // Moneda de la pestaña ('' = hereda del evento)
    active: boolean;
    sortOrder?: number;
    taken?: number; // Inscripciones vivas de esta distancia
    discapacidadEnabled?: boolean; // Categoría Discapacidad activada (Task B)
    bibBlockSize?: number | null; // Tamaño de bloque/lote de dorsales (null = hereda global)
  }>;
}

export default function EventEditPage({
  eventData,
  categories,
  distances,
}: EventEditPageProps) {
  // Map event data to form data format
  const initialData = {
    title: String(eventData.title || ""),
    slug: String(eventData.slug || ""),
    sportType: String(eventData.sportType || "running"),
    date: eventData.date
      ? new Date(eventData.date as string).toISOString().split("T")[0]
      : "",
    location: String(eventData.location || ""),
    description: String(eventData.description || ""),
    distance: String(eventData.distance || ""),
    imageUrl: String(eventData.imageUrl || ""),
    bannerImage: String(eventData.bannerImage || ""),
    bannerHorizontalUrl: String(eventData.bannerHorizontalUrl || ""),
    bannerVerticalUrl: String(eventData.bannerVerticalUrl || ""),
    hasShirtOption: String(eventData.hasShirtOption || "OPTIONAL"),
    shirtPrice: eventData.shirtPrice != null ? String(eventData.shirtPrice) : "",
    hasShirt: Boolean(eventData.hasShirt),
    shirtImage: String(eventData.shirtImage || ""),
    kitInfoDetails: String(eventData.kitInfoDetails || ""),
    price: String(eventData.price ?? 0),
    priceBs: String(eventData.priceBs ?? 0),
    // Moneda base del evento (tasa BCV): 'USD' | 'EUR' | 'COP'
    currency:
      String(eventData.currency || "USD").toUpperCase() === "EUR"
        ? "EUR"
        : String(eventData.currency || "USD").toUpperCase() === "COP"
          ? "COP"
          : "USD",
    maxParticipants: String(eventData.maxParticipants ?? 500),
    requiresFederationLicense: Boolean(eventData.requiresFederationLicense),
    ageCalcMode: String(eventData.ageCalcMode || "calendar_year"),
    categoryInterval: String(eventData.categoryInterval || "10"),
    status: String(eventData.status || "upcoming"),
    featured: Boolean(eventData.featured),
    organizer: String(eventData.organizer || ""),
    prizes: String(eventData.prizes || ""),
    prizesImages: String(eventData.prizesImages || "[]"),
    rules: String(eventData.rules || ""),
    rulesFile: String(eventData.rulesFile || ""),
    kitInfo: String(eventData.kitInfo || ""),
    sponsors: String(eventData.sponsors || ""),
    sponsorsLogos: String(eventData.sponsorsLogos || "[]"),
    paymentAccounts: String(eventData.paymentAccounts || "[]"),
    // Métodos y pasarelas habilitados PARA ESTE EVENTO (selección manual del
    // organizador): JSON array de ids; "" = legado sin selección explícita
    // (el formulario lo prellena con todos: es el estado efectivo actual)
    paymentMethodsEnabled: String(eventData.paymentMethodsEnabled || ""),
    // Tallas de franela/prenda habilitadas POR EVENTO (Módulo 6 · Kit):
    // JSON canónico del catálogo maestro; "" = legado sin configuración
    // (el editor lo respeta tal cual: el fallback clásico depende del tipo
    // de prenda y fijar tallas es decisión del organizador)
    shirtSizesEnabled: String(eventData.shirtSizesEnabled || ""),
    bibBoxSize: String(eventData.bibBoxSize ?? 100),
    // Cortes de caja definidos por el organizador (Desde/Hasta por caja,
    // JSON en Event.bibBoxCuts): vacío/corrupto → "[]" = derivar por tamaño
    bibBoxCuts: String(eventData.bibBoxCuts || "[]"),
    includesJersey:
      Boolean(eventData.includesJersey) || Boolean(eventData.hasJerseyGuide),
    // Copia de inscripción al correo del cliente/organizador (Resend)
    notificationEmails: String(eventData.notificationEmails || ""),
    // Ventana de inscripción: UTC guardado → datetime-local hora Caracas
    registrationOpensAt: utcToCaracasDatetimeLocal(
      eventData.registrationOpensAt as string | Date | null | undefined
    ),
    registrationClosesAt: utcToCaracasDatetimeLocal(
      eventData.registrationClosesAt as string | Date | null | undefined
    ),
    registrationForceOpen:
      Boolean(eventData.registrationForceOpen) ||
      eventData.registrationForceOpen === 1,
    // ── Cupos / agotamiento ──
    // Interruptor manual «Cupos agotados» (SQLite puede traer 0/1)
    soldOutManual:
      Boolean(eventData.soldOutManual) || eventData.soldOutManual === 1,
    // Imagen de aviso «Cupos agotados» del evento (data URL base64)
    soldOutImage: String(eventData.soldOutImage || ""),
    // ── Cupos AL PÚBLICO (SQLite puede traer 0/1 y NULL = reales) ──
    showQuotaBar:
      eventData.showQuotaBar === undefined
        ? true
        : Boolean(eventData.showQuotaBar),
    publicSpotsRemaining:
      eventData.publicSpotsRemaining === null ||
      eventData.publicSpotsRemaining === undefined
        ? ""
        : String(eventData.publicSpotsRemaining),
    publicSpotsMax:
      eventData.publicSpotsMax === null || eventData.publicSpotsMax === undefined
        ? ""
        : String(eventData.publicSpotsMax),
    showParticipantsList:
      eventData.showParticipantsList === undefined
        ? true
        : Boolean(eventData.showParticipantsList),
    // Enlaces de recorrido (PlotARoute): JSON array [{label, url}]
    routeLinks: String(eventData.routeLinks || "[]"),
    // Mapas / Recorridos (croquis por distancia o general): JSON array
    // [{id, distanceId, title, note, image}]
    routeMaps: String(eventData.routeMaps || "[]"),
    // Cronograma del evento (programa del día): JSON [{hora, titulo, detalle}]
    cronograma: String(eventData.cronograma || "[]"),
  };

  // Pestañas de distancia guardadas: la KEY de la pestaña es el ID real de BD
  // (así las categorías existentes enlazan por distanceId sin transformaciones)
  const initialDistances = (distances || []).map((d, i) => ({
    key: String(d.id),
    id: String(d.id),
    label: String(d.label || ""),
    // Modalidad/disciplina libre de la pestaña (Triatlón, Duatlón…)
    modalidad: String(d.modalidad || ""),
    km: d.distanceKm != null ? String(d.distanceKm) : "",
    isRecreativa: Boolean(d.isRecreativa),
    maxParticipants: String(d.maxParticipants ?? 0),
    price: String(d.price ?? 0),
    priceBs: String(d.priceBs ?? 0),
    currency:
      ["EUR", "USD", "COP"].includes(
        String(d.currency || "").toUpperCase()
      )
        ? String(d.currency || "").toUpperCase()
        : "",
    active: d.active !== false,
    taken: Number(d.taken || 0),
    // Categoría Discapacidad activada en esta pestaña (Task B)
    discapacidad: d.discapacidadEnabled === true,
    // Tamaño de bloque/lote de dorsales de la pestaña ('' = hereda global)
    bibBlockSize: d.bibBlockSize != null ? String(d.bibBlockSize) : "",
    categoryCount: (distances || []).length
      ? categories.filter((c) => c.distanceId === d.id).length
      : 0,
    sortOrder: d.sortOrder ?? i,
  }));

  const initialCategories = categories.map((cat) => ({
    id: cat.id,
    name: cat.name,
    minAge: cat.minAge,
    maxAge: cat.maxAge,
    // Género explícito: "" (datos legacy sin género) se muestra como MIXTO
    // en el editor — el organizador lo corrige con un clic en la fila.
    gender: cat.gender === "M" || cat.gender === "F" ? cat.gender : "MIXTO",
    distanceKm: cat.distanceKm != null ? String(cat.distanceKm) : "",
    price: String(cat.price),
    bibStart: cat.bibStart != null ? String(cat.bibStart) : "",
    bibEnd: cat.bibEnd != null ? String(cat.bibEnd) : "",
    // La CAJA de retiro NO se elige por categoría (campo kitCaja retirado):
    // se resuelve por el corte Desde–Hasta de cada caja al aprobar
    // La pestaña de la categoría es su distanceId real ("" = general)
    distanceKey: cat.distanceId ? String(cat.distanceId) : "",
    // Categoría Discapacidad de su pestaña (Task B) — TOLERANTE: el marcador
    // O el nombre («15 - 99 SILLA» legacy): el generador pinta el badge morado
    // y al guardar el panel persiste el marcador (self-heal sin tocar la BD)
    isDiscapacidad: isDiscapacidadCategory(cat),
    // Modalidad editable en la tabla (individual/dupla)
    modality: cat.modality === "DUPLA" ? "DUPLA" : "INDIVIDUAL",
  }));

  return (
    <EventFormPage
      mode="edit"
      eventId={String(eventData.id)}
      initialData={initialData}
      initialCategories={initialCategories}
      initialDistances={initialDistances}
    />
  );
}
