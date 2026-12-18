"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { MapPin, Calendar, Ruler, Users, ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CountdownTimer } from "./CountdownTimer";
import { formatEventDate } from "@/lib/date-utils";
import { useLanguage } from "@/lib/i18n";
import { safeImageSrc, eventImageUrl } from "@/lib/image-src";
import {
  currencySymbol,
  currencyLabel,
  bsDisplay,
  formatBs,
  type BcvRatesLite,
} from "@/lib/currency-display";

export interface EventCardProps {
  id: string;
  title: string;
  slug: string;
  description: string;
  date: string;
  location: string;
  distance: string;
  category: string;
  imageUrl: string;
  price: number;
  /** Moneda base del evento (tasa BCV): 'USD' | 'EUR' | 'COP' — la tarjeta
      SIEMPRE muestra el símbolo/etiqueta de ESTA moneda (€10 EUR, $25 USD). */
  currency?: string;
  /** Precio Bs (referencia) guardado en el admin — respaldo cuando la tasa
      BCV del día no está disponible. */
  priceBs?: number | null;
  /** Snapshot de tasas BCV que adjunta /api/events (≈ Bs. automático). */
  bcv?: BcvRatesLite | null;
  featured?: boolean;
  sportType?: string;
  bannerImage?: string;
  ageCalcMode?: string;
  categories?: string;
  hasShirt?: boolean;
  /** La lista pública (/api/events) no envía las imágenes base64 por peso,
      pero marca hasImage=1 cuando el evento tiene imagen/banner subido en el
      admin; la tarjeta la sirve /api/events/[slug]/image. */
  hasImage?: boolean | number;
  /** El evento tiene banner VERTICAL (móvil) guardado — la lista lo marca con
      hasBannerVertical y en pantallas < md la tarjeta lo muestra vía
      /api/events/[slug]/image?variant=vertical. */
  hasBannerVertical?: boolean | number;
  /** updatedAt del evento para invalidar la caché de la imagen al editarla */
  imageVersion?: string;
  onRegister?: (event: EventCardProps) => void;
}

const categoryColors: Record<string, string> = {
  Carrera: "bg-red-100 text-red-700 border-red-200",
  Triatlon: "bg-emerald-100 text-emerald-700 border-emerald-200",
  Triatlón: "bg-emerald-100 text-emerald-700 border-emerald-200",
  Virtual: "bg-violet-100 text-violet-700 border-violet-200",
  MTB: "bg-amber-100 text-amber-700 border-amber-200",
};

const categoryGradients: Record<string, string> = {
  Carrera: "from-red-500 to-red-500",
  Triatlon: "from-emerald-500 to-teal-500",
  Triatlón: "from-emerald-500 to-teal-500",
  Virtual: "from-violet-500 to-purple-500",
  MTB: "from-amber-500 to-yellow-500",
};

/**
 * Etiqueta de categoría para las tarjetas: el modelo Event NO tiene columna
 * `category` (solo sportType) y la lista pública /api/events no la envía —
 * sin esto el Badge de la tarjeta sale VACÍO. Deriva la etiqueta del
 * sportType; fallback "Carrera" (el rojo de marca).
 */
export function sportTypeToCategory(
  sportType?: string | null
): string {
  const s = String(sportType || "").toLowerCase();
  if (s === "mtb" || s === "cycling") return "MTB";
  if (s === "triathlon" || s === "triatlon") return "Triatlón";
  if (s === "virtual") return "Virtual";
  return "Carrera"; // running, trail y cualquier otro
}

function formatDate(dateStr: string): string {
  return formatEventDate(dateStr, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function EventCard({
  id,
  slug,
  title,
  description,
  date,
  location,
  distance,
  category,
  imageUrl,
  price,
  currency,
  priceBs,
  bcv,
  featured,
  sportType,
  bannerImage,
  ageCalcMode,
  categories,
  hasShirt,
  hasImage,
  hasBannerVertical,
  imageVersion,
  onRegister,
}: EventCardProps) {
  const router = useRouter();
  const { t } = useLanguage();
  const gradientClass = categoryGradients[category] || "from-red-500 to-red-500";
  const colorClass = categoryColors[category] || "bg-red-100 text-red-700";

  // Ciclo de vida: evento finalizado (fecha ya pasada) → cinta sobre la imagen,
  // sin cuenta regresiva y con CTA de consulta. La cartelera pública lo oculta
  // automáticamente 5 días después (lo hace la API /api/events).
  const isFinished = new Date(date).getTime() <= Date.now();

  // ── Precio en la MONEDA BASE configurada del evento (€10 EUR, $25 USD,
  //    $5 COP) + equivalente en Bolívares con la tasa BCV del día (auto) o
  //    el Precio Bs (referencia) guardado como respaldo. ──
  const priceSymbol = currencySymbol(currency);
  const priceLabel = currencyLabel(currency);
  const bsInfo = bsDisplay(price, currency, bcv, priceBs);

  const eventData: EventCardProps = {
    id,
    slug,
    title,
    description: description || "",
    date,
    location,
    distance,
    category,
    imageUrl,
    price,
    currency,
    priceBs,
    bcv,
    featured,
    sportType,
    bannerImage,
    ageCalcMode,
    categories,
    hasShirt,
    hasImage,
    hasBannerVertical,
    imageVersion,
  };

  // Imagen de la tarjeta: prop directa (bannerImage/imageUrl) o, si la lista
  // solo marcó hasImage (JSON liviano sin base64), el endpoint dedicado.
  // safeImageSrc ignora el literal "null" guardado en la BD; eventImageUrl
  // codifica el slug (espacios rompían srcSet en móvil → 404).
  const inlineImage = safeImageSrc(bannerImage) || safeImageSrc(imageUrl);
  const cardImageSrc = inlineImage
    ? inlineImage
    : hasImage
    ? eventImageUrl(slug, "main", imageVersion)
    : null;
  // Banner VERTICAL (móvil): en pantallas < md la tarjeta lo muestra (si la
  // lista lo marcó) en lugar del principal — mismo endpoint, ?variant=vertical.
  const verticalSrc = hasBannerVertical
    ? eventImageUrl(slug, "vertical", imageVersion)
    : null;
  // Fallback visible: si la imagen de la tarjeta no carga (URL rota / red),
  // se pinta el gradiente de la categoría en su lugar — nunca un hueco gris.
  const [cardImgFailed, setCardImgFailed] = useState(false);
  const cardHasImage = Boolean((cardImageSrc || verticalSrc) && !cardImgFailed);

  return (
    <motion.div
      whileHover={{ y: -4 }}
      transition={{ duration: 0.2 }}
      className="group bg-card rounded-2xl overflow-hidden border shadow-sm hover:shadow-xl transition-all duration-300 cursor-pointer"
      onClick={() => router.push(`/eventos/${slug}`)}
    >
      {/* Image Header — en móvil (< md) muestra el banner VERTICAL del evento
          cuando está guardado (hasBannerVertical); en md+ el principal. */}
      <div className="relative h-48 overflow-hidden">
        {cardHasImage ? (
          <picture>
            {verticalSrc && cardImageSrc && (
              <source media="(max-width: 767px)" srcSet={verticalSrc} />
            )}
            <img
              src={(cardImageSrc || verticalSrc) as string}
              alt={title}
              className={`w-full h-full object-cover ${
                verticalSrc
                  ? cardImageSrc
                    ? "object-top md:object-center"
                    : "object-top"
                  : ""
              } group-hover:scale-105 transition-transform duration-500`}
              loading="lazy"
              decoding="async"
              onError={() => setCardImgFailed(true)}
            />
          </picture>
        ) : (
          <div className={`w-full h-full bg-gradient-to-br ${gradientClass}`} />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />

        {/* Category Badge */}
        <Badge
          className={`absolute top-3 left-3 ${colorClass} border font-medium`}
        >
          {category}
        </Badge>

        {/* Featured Badge (oculto en eventos finalizados: ahí manda la cinta) */}
        {featured && !isFinished && (
          <Badge className="absolute top-3 right-3 bg-red-500 text-white border-0 font-medium">
            {t("eventcard.destacado")}
          </Badge>
        )}

        {/* Cinta de evento finalizado sobre la imagen */}
        {isFinished && (
          <div className="absolute top-3 -right-9 rotate-45 bg-gray-900 text-white text-[11px] font-bold uppercase tracking-widest px-10 py-1 shadow-lg">
            {t("eventcard.finalizado")}
          </div>
        )}

        {/* Distance */}
        <div className="absolute bottom-3 right-3 bg-white/90 backdrop-blur-sm rounded-lg px-3 py-1.5 flex items-center gap-1.5">
          <Ruler className="size-4 text-red-600" />
          <span className="text-sm font-bold text-foreground">{distance}</span>
        </div>
      </div>

      {/* Content */}
      <div className="p-5">
        <h3 className="text-xl font-bold text-foreground mb-2 line-clamp-1">
          {title}
        </h3>

        <div className="space-y-2 mb-4">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Calendar className="size-4 shrink-0" />
            <span className="text-sm">{formatDate(date)}</span>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <MapPin className="size-4 shrink-0" />
            <span className="text-sm line-clamp-1">{location}</span>
          </div>
        </div>

        {/* Countdown / estado finalizado */}
        <div className="mb-4">
          {isFinished ? (
            <div className="rounded-lg bg-gray-100 border border-gray-200 px-3 py-2 text-sm font-semibold text-muted-foreground">
              {t("eventcard.finalizadoAviso")}
            </div>
          ) : (
            <CountdownTimer targetDate={date} compact />
          )}
        </div>

        {/* Price & CTA */}
        <div className="flex items-center justify-between pt-4 border-t">
          <div>
            <span className="text-sm text-muted-foreground">{t("eventcard.desde")}</span>
            <div className="text-2xl font-bold text-foreground">
              {priceSymbol}{price.toFixed(0)}
              <span className="text-sm font-normal text-muted-foreground ml-1">{priceLabel}</span>
            </div>
            {bsInfo && (
              <div className="text-[11px] text-muted-foreground mt-0.5">
                {bsInfo.kind === "auto"
                  ? `≈ Bs. ${formatBs(bsInfo.bs)} · ${t("bcv.tasaDia")}`
                  : `Bs. ${formatBs(bsInfo.bs)} (${t("bcv.referencia")})`}
              </div>
            )}
          </div>
          <Button
            size="lg"
            className="gradient-primary text-white border-0 hover:opacity-90"
          >
            {isFinished ? t("eventcard.verEvento") : t("eventcard.inscribirme")}
            <ArrowRight className="size-4" />
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
