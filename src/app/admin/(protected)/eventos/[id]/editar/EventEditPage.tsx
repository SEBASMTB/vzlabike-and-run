"use client";

import EventFormPage from "../../nuevo/EventFormPage";
import { utcToCaracasDatetimeLocal } from "@/lib/registration-window";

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
  }>;
}

export default function EventEditPage({ eventData, categories }: EventEditPageProps) {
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
    bibBoxSize: String(eventData.bibBoxSize ?? 100),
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
  };

  const initialCategories = categories.map((cat) => ({
    id: cat.id,
    name: cat.name,
    minAge: cat.minAge,
    maxAge: cat.maxAge,
    gender: cat.gender,
    distanceKm: cat.distanceKm != null ? String(cat.distanceKm) : "",
    price: String(cat.price),
    bibStart: cat.bibStart != null ? String(cat.bibStart) : "",
    bibEnd: cat.bibEnd != null ? String(cat.bibEnd) : "",
  }));

  return (
    <EventFormPage
      mode="edit"
      eventId={String(eventData.id)}
      initialData={initialData}
      initialCategories={initialCategories}
    />
  );
}
