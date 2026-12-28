"use client";

import { useState, useMemo, useEffect, useRef, type SyntheticEvent } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import { formatEventDateLong } from "@/lib/date-utils";
import { safeImageSrc, eventImageUrl } from "@/lib/image-src";
import { useLanguage } from "@/lib/i18n";
import {
  evaluateRegistrationWindow,
  type RegistrationWindowInfo,
} from "@/lib/registration-window";
import { JerseySizeGuide } from "@/components/JerseySizeGuide";
import {
  Calendar,
  MapPin,
  Clock,
  Users,
  Trophy,
  Medal,
  Shirt,
  BookOpen,
  ArrowRight,
  Tag,
  Star,
  Info,
  Shield,
  Package,
  Gift,
  Timer,
  ScrollText,
  FileText,
  Droplets,
  Apple,
  Car,
  GraduationCap,
  CreditCard,
  Bike,
  Backpack,
  Flame,
  Sparkles,
  Heart,
  Target,
  Camera,
  BarChart3,
  Radio,
  Zap,
  Activity,
  ExternalLink,
  Route as RouteIcon,
  Flag,
  Music,
  CalendarDays,
  ImageOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { CountdownTimer } from "@/components/CountdownTimer";
import { BibLookupWidget } from "@/components/BibLookupWidget";
import { SponsorsCarousel } from "@/components/SponsorsCarousel";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { renderInfoGeneral } from "@/lib/info-general";
import { ReglamentoEventoSection } from "@/components/ReglamentoEventoSection";
import { parseCronograma } from "@/lib/cronograma";
import { parseRouteMaps } from "@/lib/route-maps";
import { parsePaymentMethodsEnabled } from "@/lib/payment-accounts";
import {
  currencySymbol,
  currencyLabel,
  bsDisplay,
  formatBs,
  type BcvRatesLite,
} from "@/lib/currency-display";

// ============================================================
// Interfaces
// ============================================================

interface EventData {
  id: string;
  title: string;
  slug: string;
  description: string;
  date: string;
  location: string;
  distance: string;
  category: string;
  imageUrl: string;
  bannerImage: string;
  /** Banner VERTICAL (móvil) guardado desde el panel (data: o http(s)) — la
      API pública del detalle envía el valor completo; en pantallas < md el
      hero lo muestra en lugar del banner principal. */
  bannerVerticalUrl?: string | null;
  price: number;
  priceBs: number;
  /** Moneda base del evento (tasa BCV): 'USD' | 'EUR' | 'COP' */
  currency?: string;
  /** Snapshot de tasas BCV adjunto por /api/events/[slug] — el ≈ Bs.
      de la ficha se calcula con la tasa del día de ESTA divisa. */
  bcv?: BcvRatesLite | null;
  status: string;
  maxParticipants: number;
  eventTime: string;
  featured: boolean;
  organizer: string;
  prizes: string;
  prizesImages?: string;        // JSON array de base64
  rules: string;
  rulesFile?: string;           // base64 PDF/imagen
  kitInfo: string;
  kitInfoDetails?: string;      // contenido detallado del kit
  shirtImage?: string;          // base64 imagen franela
  sponsors: string;
  sponsorsLogos?: string;       // JSON array de {logo, name, url}
  sportType: string;
  ageCalcMode: string;
  categoryInterval: number;
  registrationCount: number;
  /** CUPO REAL ocupado (aprobadas + pendientes en revisión) — anti-sobreventa.
      Las rechazadas/eliminadas LIBERAN cupo; si falta (respaldo) usa el total. */
  quotaTaken?: number;
  /** Interruptor manual «Cupos agotados» del organizador (cierre inmediato) */
  soldOutManual?: boolean;
  /** Cupos AL PÚBLICO (config del panel): barra/contador visibles al público.
      El conteo REAL y el agotamiento del botón nunca dependen de esto. */
  showQuotaBar?: boolean;
  /** Número de cupos disponibles que ve el público (null = el real) — SOLO visual */
  publicSpotsRemaining?: number | null;
  /** Cupo máximo total que ve el público (null = el real) — SOLO visual */
  publicSpotsMax?: number | null;
  /** Enlace público «Ver lista de inscritos (N)» visible (la página /inscritos
      también se bloquea server-side). La vista admin nunca se afecta. */
  showParticipantsList?: boolean;
  hasShirt: boolean;
  includesJersey?: boolean;   // El evento incluye maillot/jersey (Ajuste FIT)
  hasJerseyGuide?: boolean;   // Mostrar la guía ilustrada de tallas del jersey
  paymentAccounts?: string;
  // Métodos y pasarelas de pago habilitados PARA ESTE EVENTO (selección
  // manual del organizador): JSON array de ids — "" = legado sin selección
  paymentMethodsEnabled?: string;
  categories: string;
  // Ventana de inscripción autoprogramada (hora America/Caracas)
  registrationOpensAt?: string | null;
  registrationClosesAt?: string | null;
  registrationForceOpen?: boolean;
  // Enlaces de recorrido (PlotARoute): JSON array de {label, url}
  routeLinks?: string;
  // Mapas / Recorridos (croquis por distancia o general del evento): JSON
  // array de {id, distanceId, title, note, image} — sección propia de la
  // ficha, NUNCA mezclada con los banners/hero
  routeMaps?: string;
  // OPTIMIZACIÓN MÓVIL: true mientras el contenido pesado (franela, premios,
  // archivo de reglamento, mapas) sigue llegando por /api/events/[slug]/media
  _mediaPending?: boolean;
  // Cronograma del evento (programa del día): { fecha, bloques } con línea
  // de tiempo — tolera el formato anterior (lista plana → un bloque único)
  cronograma?: string;
  // Pestañas de distancia (módulo de distancias 1–42 km / recreativa) con
  // cupos vivos y flag "agotada" por distancia — vacío = modo clásico
  distances?: Array<{
    id: string;
    label: string;
    distanceKm: number | null;
    isRecreativa?: boolean;
    maxParticipants: number;
    price: number;
    priceBs?: number;
    /** Moneda de la pestaña ('' = hereda del evento): 'USD' | 'EUR' */
    currency?: string;
    taken?: number;
    remaining?: number | null;
    soldOut?: boolean;
  }>;
}

interface CategoryOption {
  value: string;
  label: string;
  minAge: number;
  maxAge: number;
}

interface EventDetailPageProps {
  event: EventData;
  categories: CategoryOption[];
}

// ── Patrocinadores (cartera de clientes) ──────────────────────────────────
// OCULTO en la web pública: los logos y el texto de patrocinadores dejan de
// mostrarse para no exponer la cartera de clientes a la competencia. La base
// de datos y el panel admin siguen INTACTOS (el editor de patrocinadores del
// formulario de eventos y los campos sponsors/sponsorsLogos no se tocan).
// Para volver a mostrarlos: poner esta constante en true Y quitar
// sponsors/sponsorsLogos de la lista de campos ocultos en
// src/app/api/events/[slug]/route.ts (el endpoint público también los
// oculta para que no viajen en el JSON).
const MOSTRAR_PATROCINADORES_EN_PUBLICO = false;

// ============================================================
// Kit Visual Parser — auto-detect items and assign icons
// ============================================================

interface KitItem {
  label: string;
  icon: React.ReactNode;
  gradient: string;
}

const KIT_PATTERNS: { regex: RegExp; icon: React.ReactNode; gradient: string; defaultLabel?: string }[] = [
  { regex: /jersey|franela|camiseta|remera|playera|shirt/i, icon: <Shirt className="size-7" />, gradient: "from-red-500 to-rose-600" },
  { regex: /chip|cronometr|timing|dorsal|bib|n.mero/i, icon: <Timer className="size-7" />, gradient: "from-emerald-500 to-green-600" },
  { regex: /medalla/i, icon: <Medal className="size-7" />, gradient: "from-amber-500 to-yellow-600" },
  { regex: /certificado|diploma/i, icon: <ScrollText className="size-7" />, gradient: "from-blue-500 to-indigo-600" },
  { regex: /tula|mochila|bolsa|malet.n/i, icon: <Backpack className="size-7" />, gradient: "from-purple-500 to-violet-600" },
  { regex: /agua|hidrataci.n|bebida/i, icon: <Droplets className="size-7" />, gradient: "from-cyan-500 to-teal-600" },
  { regex: /alimento|snack|comida|fruta|avituallamiento/i, icon: <Apple className="size-7" />, gradient: "from-orange-500 to-amber-600" },
  { regex: /patrocinante|regalo|obsequio|gift|sorpresa/i, icon: <Gift className="size-7" />, gradient: "from-pink-500 to-fuchsia-600" },
  { regex: /gorra|gorro/i, icon: <GraduationCap className="size-7" />, gradient: "from-slate-500 to-gray-600" },
  { regex: /casco/i, icon: <Shield className="size-7" />, gradient: "from-zinc-500 to-neutral-600" },
  { regex: /carro\s*escoba|sag\s*vehicle|camioneta/i, icon: <Car className="size-7" />, gradient: "from-sky-500 to-blue-600" },
  { regex: /llavero|llave/i, icon: <CreditCard className="size-7" />, gradient: "from-stone-500 to-neutral-600" },
  { regex: /toalla/i, icon: <Sparkles className="size-7" />, gradient: "from-teal-500 to-cyan-600" },
  { regex: /bici|bicicleta/i, icon: <Bike className="size-7" />, gradient: "from-lime-500 to-green-600" },
  { regex: /foto|fotograf/i, icon: <Camera className="size-7" />, gradient: "from-indigo-500 to-purple-600" },
  { regex: /masaje|recuperaci.n/i, icon: <Heart className="size-7" />, gradient: "from-rose-500 to-pink-600" },
  { regex: /troph?eo|copa/i, icon: <Trophy className="size-7" />, gradient: "from-yellow-500 to-amber-600" },
];

function parseKitItems(text: string): KitItem[] {
  // Split by newlines first, then by bullets, then by commas
  const rawItems = text
    .split(/\n/)
    .flatMap(line => {
      // Check if line has bullets/numbered items
      const parts = line.split(/[•\-\*]\s*/);
      return parts.length > 1 ? parts : [line];
    })
    .map(s => s.trim())
    .filter(Boolean);

  // If only one line and it has commas, split by comma
  let items = rawItems;
  if (items.length <= 1 && text.includes(",")) {
    items = text.split(",").map(s => s.trim()).filter(Boolean);
  }

  return items.map(item => {
    for (const pattern of KIT_PATTERNS) {
      if (pattern.regex.test(item)) {
        return { label: item, icon: pattern.icon, gradient: pattern.gradient };
      }
    }
    // Default icon for unrecognized items
    return { label: item, icon: <Package className="size-7" />, gradient: "from-gray-500 to-slate-600" };
  });
}

// ============================================================
// Prizes Visual Parser — detect positions and structure
// ============================================================

interface PrizeItem {
  label: string;
  position?: number; // 1, 2, 3
  icon: React.ReactNode;
  accentColor: string;
  borderColor: string;
  bgColor: string;
  iconBg: string;
  textColor: string;
}

function parsePrizes(text: string): PrizeItem[] {
  const lines = text
    .split(/\n/)
    .map(s => s.trim())
    .filter(Boolean);

  return lines.map(line => {
    const lower = line.toLowerCase();
    let position: number | undefined;
    let icon = <Trophy className="size-5" />;
    let accentColor = "text-amber-600";
    let borderColor = "border-amber-200";
    let bgColor = "bg-gradient-to-br from-amber-50 to-yellow-50";
    let iconBg = "bg-amber-100";
    let textColor = "text-amber-900";

    if (/1.er|primer|1ro|1.o|primero|1\.|oro|gold/i.test(lower)) {
      position = 1;
      icon = <Trophy className="size-5" />;
      accentColor = "text-amber-500";
      borderColor = "border-amber-300";
      bgColor = "bg-gradient-to-br from-amber-50 to-yellow-50";
      iconBg = "bg-amber-200";
      textColor = "text-amber-900";
    } else if (/2.do|segundo|2ro|2\.|plata|silver/i.test(lower)) {
      position = 2;
      icon = <Medal className="size-5" />;
      accentColor = "text-gray-400";
      borderColor = "border-gray-300";
      bgColor = "bg-gradient-to-br from-gray-50 to-slate-100";
      iconBg = "bg-gray-200";
      textColor = "text-gray-700";
    } else if (/3.er|tercer|3ro|3\.|bronce|bronze/i.test(lower)) {
      position = 3;
      icon = <Medal className="size-5" />;
      accentColor = "text-orange-600";
      borderColor = "border-orange-200";
      bgColor = "bg-gradient-to-br from-orange-50 to-amber-50";
      iconBg = "bg-orange-200";
      textColor = "text-orange-900";
    } else if (/trofeo|copa|premio/i.test(lower)) {
      icon = <Trophy className="size-5" />;
      accentColor = "text-yellow-500";
      borderColor = "border-yellow-200";
      bgColor = "bg-gradient-to-br from-yellow-50 to-amber-50";
      iconBg = "bg-yellow-100";
      textColor = "text-yellow-900";
    } else if (/medall|podio/i.test(lower)) {
      icon = <Medal className="size-5" />;
      accentColor = "text-blue-500";
      borderColor = "border-blue-200";
      bgColor = "bg-gradient-to-br from-blue-50 to-indigo-50";
      iconBg = "bg-blue-100";
      textColor = "text-blue-900";
    } else if (/efectivo|dinero|cash|bs\b|usd|\$|premio.*econ/i.test(lower)) {
      icon = <Target className="size-5" />;
      accentColor = "text-green-500";
      borderColor = "border-green-200";
      bgColor = "bg-gradient-to-br from-green-50 to-emerald-50";
      iconBg = "bg-green-100";
      textColor = "text-green-900";
    }

    return { label: line, position, icon, accentColor, borderColor, bgColor, iconBg, textColor };
  });
}

// ============================================================
// Constants
// ============================================================

const sportTypeLabels: Record<string, string> = {
  running: "Running / Carrera",
  mtb: "Ciclismo MTB",
  triathlon: "Triatlón",
  trekking: "Trekking",
  virtual: "Virtual",
  duathlon: "Duatlón",
  aquathlon: "Acuatlón",
  trail: "Trail Running",
  recreativo: "Recreativo (Tiempo Protegido)",
  seguridad: "Organismos de Seguridad",
  other: "Otro",
  "mtb-ruta": "MTB + Ruta (Combinado)",
};

const sportTypeColors: Record<string, string> = {
  running: "bg-red-100 text-red-700 border-red-200",
  mtb: "bg-amber-100 text-amber-700 border-amber-200",
  triathlon: "bg-emerald-100 text-emerald-700 border-emerald-200",
  trekking: "bg-green-100 text-green-700 border-green-200",
  virtual: "bg-violet-100 text-violet-700 border-violet-200",
  duathlon: "bg-blue-100 text-blue-700 border-blue-200",
  aquathlon: "bg-cyan-100 text-cyan-700 border-cyan-200",
  trail: "bg-orange-100 text-orange-700 border-orange-200",
  recreativo: "bg-pink-100 text-pink-700 border-pink-200",
  seguridad: "bg-slate-100 text-slate-700 border-slate-200",
  other: "bg-gray-100 text-gray-700 border-gray-200",
  "mtb-ruta": "bg-gradient-to-r from-amber-100 to-red-100 text-red-700 border-red-200",
};

const detailIcons: Record<string, { icon: React.ReactNode; color: string }> = {
  distance: { icon: <Target className="size-5" />, color: "text-red-500" },
  sport: { icon: <Flame className="size-5" />, color: "text-orange-500" },
  location: { icon: <MapPin className="size-5" />, color: "text-blue-500" },
  organizer: { icon: <Users className="size-5" />, color: "text-purple-500" },
  participants: { icon: <Users className="size-5" />, color: "text-green-500" },
  ageCalc: { icon: <Calendar className="size-5" />, color: "text-teal-500" },
};

function formatDateFull(dateStr: string, lang?: "es" | "en"): string {
  return formatEventDateLong(dateStr, lang);
}

// ============================================================
// Animation variants
// ============================================================

const container = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.08 },
  },
};

const item = {
  hidden: { opacity: 0, y: 16, scale: 0.95 },
  show: { opacity: 1, y: 0, scale: 1 },
};

// ============================================================
// Main Component
// ============================================================

export function EventDetailPage({ event, categories }: EventDetailPageProps) {
  const { t, lang } = useLanguage();
  // Cupo REAL (anti-sobreventa): solo cuentan APPROVED + PENDING (la API ya
  // filtra). Las rechazadas/eliminadas liberaron su cupo — el “Quedan X de Y”
  // y el bloqueo por agotamiento coinciden SIEMPRE con el backend.
  const quotaOccupied =
    typeof event.quotaTaken === "number" ? event.quotaTaken : event.registrationCount;
  const spotsLeft = event.maxParticipants - quotaOccupied;
  // Agotado REAL o cierre MANUAL del organizador (bloquea de una vez)
  const soldOut = spotsLeft <= 0 || event.soldOutManual === true;

  // ── Cupos AL PÚBLICO (config editable del panel) ──
  // showQuotaBar: la barra y el contador «Cupos disponibles» pueden OCULTARSE
  // al público (switch del panel). showParticipantsList: igual para el enlace
  // «Ver lista de inscritos». Los NÚMEROS pueden ser editados a mano
  // (publicSpotsRemaining/publicSpotsMax) para crear urgencia — SOLO son
  // visuales: el agotamiento real del botón y la validación del servidor
  // siguen usando quotaTaken/maxParticipants (el conteo real de la BD queda
  // intacto para el admin y el cronometraje).
  const showQuotaBar = event.showQuotaBar !== false;
  const showParticipantsList = event.showParticipantsList !== false;
  const spotsRemainingShown =
    event.publicSpotsRemaining != null &&
    Number.isFinite(Number(event.publicSpotsRemaining))
      ? Math.max(0, Math.floor(Number(event.publicSpotsRemaining)))
      : spotsLeft;
  const spotsMaxShown =
    event.publicSpotsMax != null &&
    Number.isFinite(Number(event.publicSpotsMax)) &&
    Number(event.publicSpotsMax) > 0
      ? Math.floor(Number(event.publicSpotsMax))
      : event.maxParticipants;
  // Ocupación mostrada (para la barra) derivada de los números mostrados:
  // max − remaining = ocupados «visibles» — coherente con lo que se lee arriba.
  const quotaOccupiedShown = Math.max(
    0,
    Math.min(spotsMaxShown, spotsMaxShown - spotsRemainingShown)
  );

  // Ventana de inscripción: se evalúa en el cliente (post-mount) para evitar
  // mismatch de hidratación; se re-chequea cada 60 s para que la apertura/
  // cierre programado se refleje solo en la página abierta.
  const [win, setWin] = useState<RegistrationWindowInfo | null>(null);
  useEffect(() => {
    const evaluate = () =>
      setWin(
        evaluateRegistrationWindow(
          {
            registrationOpensAt: event.registrationOpensAt,
            registrationClosesAt: event.registrationClosesAt,
            registrationForceOpen: event.registrationForceOpen,
          },
          new Date(),
          lang // el aviso se muestra en el idioma activo (solo el mensaje)
        )
      );
    evaluate();
    const t = setInterval(evaluate, 60_000);
    return () => clearInterval(t);
  }, [event.registrationOpensAt, event.registrationClosesAt, event.registrationForceOpen, lang]);

  const windowClosed = Boolean(win && win.hasWindow && !win.isOpen);

  // Estado de la traducción EN del contenido authored (ver bloque completo
  // más abajo). Declarado aquí porque las memos de kit/premios lo consumen.
  const [tx, setTx] = useState<Record<string, string>>({});

  /** Texto traducido (EN activo y traducción disponible) o el original. */
  const txs = (key: string, original: string): string => tx[key] || original;

  // Etiqueta de disciplina traducida (cae en i18n con fallback al original)
  const sportLabel = (s: string): string =>
    sportTypeLabels[s] ? t(`detalle.sport.${s}`) : txs("category", event.category) || s;

  const kitItems = useMemo(
    () => (event.kitInfo ? parseKitItems(txs("kit", event.kitInfo)) : []),
    [event.kitInfo, tx]
  );
  const prizeItems = useMemo(
    () => (event.prizes ? parsePrizes(txs("prizes", event.prizes)) : []),
    [event.prizes, tx]
  );

  // Enlaces de recorrido (PlotARoute): JSON [{label, url}] → un botón por
  // enlace (target="_blank"). Solo URL http(s); sin enlaces no se muestra nada.
  const routeLinks = useMemo(() => {
    try {
      const parsed = JSON.parse(event.routeLinks || "[]");
      if (!Array.isArray(parsed)) return [] as Array<{ label: string; url: string }>;
      return parsed
        .map((r: { label?: unknown; url?: unknown }) => ({
          label: String(r?.label || "").trim(),
          url: String(r?.url || "").trim(),
        }))
        .filter((r) => /^https?:\/\//i.test(r.url));
    } catch {
      return [] as Array<{ label: string; url: string }>;
    }
  }, [event.routeLinks]);

  // Cronograma del evento (programa del día): { fecha, bloques } con línea
  // de tiempo — tolera el formato anterior (lista plana → un bloque único).
  // Vacío/corrupto → bloques [] → la sección no se pinta (compatibilidad).
  const cronograma = useMemo(() => parseCronograma(event.cronograma), [event.cronograma]);

  // Mapas / Recorridos: JSON [{id, distanceId, title, note, image}] → filas
  // saneadas (parseRouteMaps descarta JSON corrupto y filas sin imagen).
  // Vacío → la sección no se pinta (compatibilidad con eventos anteriores).
  const routeMaps = useMemo(
    () => parseRouteMaps(event.routeMaps),
    [event.routeMaps]
  );

  // Métodos y pasarelas habilitados PARA ESTE EVENTO (selección manual del
  // organizador): la vista previa de la ficha muestra SOLO esos — un evento
  // sin selección explícita (legados, "") conserva la lista de siempre.
  const paymentMethodBadges = useMemo(() => {
    const enabled = parsePaymentMethodsEnabled(event.paymentMethodsEnabled);
    const all = [
      { id: "binance", label: "Binance" },
      { id: "zelle", label: "Zelle" },
      { id: "movil", label: t("detalle.pagoMovil") },
      { id: "transferencia", label: t("detalle.transferencia") },
    ];
    const filtered =
      enabled.length === 0
        ? all
        : all.filter((b) => enabled.includes(b.id));
    return filtered;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event.paymentMethodsEnabled, lang]);
  // Etiqueta de la pestaña de distancia asociada al mapa (traducida si EN;
  // las claves dist{i} de txItems van por índice de event.distances).
  const routeMapDistanceLabel = (distanceId: string | null): string => {
    if (!distanceId) return "";
    const dists = event.distances || [];
    const idx = dists.findIndex((d) => d.id === distanceId);
    if (idx < 0) return "";
    return txs(`dist${idx}`, dists[idx].label);
  };
  // Ícono por tipo de actividad (general/salida/música/premiación)
  const cronogramaIcono = (tipo: string) => {
    switch (tipo) {
      case "salida":
        return Flag;
      case "musica":
        return Music;
      case "premiacion":
        return Trophy;
      default:
        return Clock;
    }
  };
  // Fecha del cronograma en texto largo según el idioma activo:
  // es-VE "domingo, 7 de junio de 2026" · en-US "Sunday, June 7, 2026"
  const cronogramaFechaDisplay = (iso: string): string => {
    const d = new Date(`${iso}T12:00:00.000Z`);
    if (isNaN(d.getTime())) return iso;
    const s = d.toLocaleDateString(lang === "en" ? "en-US" : "es-VE", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };

  // ============================================================
  // Traducción EN del CONTENIDO REDACTADO del evento (cacheada/guardada)
  // ============================================================
  // La descripción, etapas, kit, premios, reglas, cronograma, recorridos,
  // distancias y categorías son texto authored por el organizador en la BD:
  // no viven en el diccionario. Cuando el idioma activo es EN se envían a
  // /api/translate — traducción automática CACHEADA en la tabla
  // TranslationCache (cada texto se traduce UNA vez y se sirve guardado) — y
  // la salida se pinta en su lugar. Garantías del servicio: los nombres
  // propios (Venezuela Bike and Run, Active Evolution, MangoCenter, Divina
  // Pastora…) se verifican tras traducir y todo campo que los altere vuelve
  // al original en español. Si la red falla, la página simplemente sigue en
  // español (como hasta ahora). ES/idioma por defecto: NUNCA se traduce ni
  // se llama al endpoint.

  // Textos authored a traducir (claves estables por posición para cronograma/
  // recorridos/distancias/categorías)
  const txItems = useMemo(() => {
    const items: Record<string, string> = {};
    const add = (key: string, value?: string | null) => {
      const s = String(value ?? "").trim();
      if (s) items[key] = s;
    };
    add("desc", event.description);          // Información General (texto o HTML del editor)
    add("kit", event.kitInfo);               // tarjetas visuales del kit
    add("kitDet", event.kitInfoDetails);     // contenido detallado del kit
    add("prizes", event.prizes);             // premios (líneas authored)
    add("distance", event.distance);         // distancia principal
    add("category", event.category);         // categoría authored (fallback de disciplina)
    add("rules", (event.rules || "").trim()); // reglamento custom del panel
    cronograma.bloques.forEach((b, bi) => {
      add(`cro_b${bi}`, b.titulo);
      b.items.forEach((it, ii) => {
        add(`cro_b${bi}_i${ii}_t`, it.titulo);
        add(`cro_b${bi}_i${ii}_d`, it.detalle);
      });
    });
    routeLinks.forEach((r, i) => add(`route${i}`, r.label));
    routeMaps.forEach((m, i) => {
      add(`map${i}_t`, m.title);
      add(`map${i}_n`, m.note);
    });
    event.distances?.forEach((d, i) => add(`dist${i}`, d.label));
    categories.forEach((c, i) => add(`cat${i}`, c.label));
    return items;
  }, [event, cronograma, routeLinks, routeMaps, categories]);

  useEffect(() => {
    if (lang !== "en") {
      setTx({});
      return;
    }
    const keys = Object.keys(txItems);
    if (keys.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ to: "en", items: txItems }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          out?: Record<string, string>;
        } | null;
        if (!cancelled && res.ok && data?.ok && data.out) {
          setTx(data.out);
        }
      } catch {
        // sin traducción → la página sigue en español (fallback elegante)
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lang, txItems]);

  // Banners del hero: el VERTICAL (móvil) guardado en el panel y el principal
  // (bannerImage/imageUrl, con el vertical como último respaldo). Normalizados
  // a string una sola vez: <img src> no acepta null/undefined tipados.
  // safeImageSrc SANEAN basura histórica de la BD (el literal "null" guardado
  // como string era truthy → en móvil el <picture><source srcSet="null">
  // pedía GET /null → 404 → banner invisible SOLO en el celular).
  const verticalBanner = safeImageSrc(event.bannerVerticalUrl);
  const mainBannerSrc =
    safeImageSrc(event.bannerImage) ||
    safeImageSrc(event.imageUrl) ||
    safeImageSrc(event.bannerVerticalUrl);

  // ── Fallback visible / aviso de carga del banner ──
  // loading: velo pulsante mientras baja la imagen; error: aviso claro
  // (icono + texto) si la URL falló en el navegador — nunca un banner en
  // blanco sin explicación. verticalFailed recae al principal cuando el
  // vertical elegido por <source> no cargó (reintento en el mismo render).
  const [bannerStatus, setBannerStatus] = useState<"loading" | "ok" | "error">(
    "loading"
  );
  const [verticalFailed, setVerticalFailed] = useState(false);
  const bannerImgRef = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    // La URL del banner cambió (evento distinto / saneo distinto) → reintentar
    setBannerStatus("loading");
    setVerticalFailed(false);
    // Imagen YA COMPLETA al montar (cacheada / carga mas rapida que la
    // hidratacion): el evento onLoad puede no dispararse nunca y el velo
    // de carga quedaria pulsando eternamente sobre una imagen ya bien.
    // complete+naturalWidth>0 = cargada; complete+naturalWidth==0 = fallo.
    const el = bannerImgRef.current;
    if (el && el.complete) {
      if (el.naturalWidth > 0) setBannerStatus("ok");
      else setBannerStatus("error");
    }
  }, [mainBannerSrc, verticalBanner]);
  const onBannerImgLoad = () => setBannerStatus("ok");
  const onBannerImgError = (e: SyntheticEvent<HTMLImageElement>) => {
    const failedUrl = e.currentTarget.currentSrc || e.currentTarget.src || "";
    // Falló el VERTICAL elegido por <source media=(max-width:767px)> y existe
    // un principal distinto → reintentar con el principal (una sola vez).
    if (
      verticalBanner &&
      mainBannerSrc &&
      verticalBanner !== mainBannerSrc &&
      failedUrl.includes("variant=vertical")
    ) {
      setVerticalFailed(true);
      return;
    }
    setBannerStatus("error");
  };

  return (
    <div className="min-h-screen flex flex-col bg-white">
      {/* Header — mismo que la página principal */}
      <Header />

      {/* Banner — en móvil (< md) muestra el banner VERTICAL guardado del
          evento (si existe); en md+ el principal. Desde la optimización
          móvil los banners llegan como URLs cacheables del endpoint /image
          (sin data: URIs, cuyas comas rompen srcset): con <picture><source
          media> el celular descarga SOLO el vertical y la PC SOLO el
          principal — antes ambas imágenes se bajaban siempre. */}
      <div className="relative pt-16 md:pt-20">
        {mainBannerSrc ? (
          /* En pantallas CORTAS (laptops ~720–800px de alto a 100 %) el banner
             baja a 320px y el contenido sube (pt-6) para que la tarjeta de
             inscripción — con el botón «Inscribirse» — entre completa en
             pantalla al abrir. Teléfonos y monitores altos no cambian. */
          <div className="relative h-[280px] sm:h-[350px] md:h-[420px] md:[@media(max-height:820px)]:h-[320px] w-full overflow-hidden">
            {verticalBanner && !verticalBanner.startsWith("data:") && !verticalFailed ? (
              <picture>
                <source
                  media="(max-width: 767px)"
                  srcSet={verticalBanner}
                />
                <img
                  ref={bannerImgRef}
                  src={mainBannerSrc}
                  alt={event.title}
                  className="w-full h-full object-cover"
                  fetchPriority="high"
                  decoding="async"
                  onLoad={onBannerImgLoad}
                  onError={onBannerImgError}
                />
              </picture>
            ) : (
              <>
                {verticalBanner && (
                  <img
                    src={verticalBanner}
                    alt={event.title}
                    className="absolute inset-0 w-full h-full object-cover object-top md:hidden"
                    fetchPriority="high"
                    decoding="async"
                    onLoad={onBannerImgLoad}
                    onError={onBannerImgError}
                  />
                )}
                <img
                  src={mainBannerSrc}
                  alt={event.title}
                  className={`w-full h-full object-cover ${
                    verticalBanner ? "hidden md:block" : ""
                  }`}
                  fetchPriority="high"
                  decoding="async"
                  onLoad={onBannerImgLoad}
                  onError={onBannerImgError}
                />
              </>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
            {/* Fallback visible: skeleton mientras carga / aviso claro si la
                imagen falló (móvil y PC, sobre el gradiente = contraste). */}
            {bannerStatus !== "ok" && (
              <div className="absolute inset-0 flex items-center justify-center">
                {bannerStatus === "error" ? (
                  <div className="flex flex-col items-center gap-2 rounded-2xl bg-black/60 backdrop-blur-sm border border-white/20 px-5 py-4 text-white max-w-[85%] text-center">
                    <ImageOff className="size-6 shrink-0 opacity-90" aria-hidden="true" />
                    <p className="text-sm sm:text-base font-semibold leading-snug">
                      No se pudo cargar la imagen del evento
                    </p>
                    <p className="text-xs sm:text-sm opacity-80 leading-snug">
                      La información sigue disponible abajo.
                    </p>
                  </div>
                ) : (
                  <div
                    className="w-full h-full bg-gray-900/50 animate-pulse"
                    aria-hidden="true"
                  />
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="relative h-[280px] sm:h-[350px] md:h-[420px] md:[@media(max-height:820px)]:h-[320px] w-full gradient-primary">
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
          </div>
        )}

        {/* Content over banner */}
        <div className="absolute bottom-0 left-0 right-0">
          <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pb-8">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
              className="space-y-3"
            >
              <div className="flex flex-wrap gap-2">
                <Badge className={sportTypeColors[event.sportType] || sportTypeColors.other}>
                  {sportLabel(event.sportType)}
                </Badge>
                {event.featured && (
                  <Badge className="bg-red-500 text-white border-0">
                    <Star className="size-3 mr-1" /> {t("eventos.destacado")}
                  </Badge>
                )}
                {event.status === "active" && (
                  <Badge className="bg-green-500 text-white border-0">
                    {t("detalle.inscripcionesAbiertas")}
                  </Badge>
                )}
              </div>

              <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white">
                {event.title}
              </h1>

              <div className="flex flex-wrap items-center gap-4 text-white/90">
                <span className="flex items-center gap-1.5">
                  <Calendar className="size-4" />
                  {formatDateFull(event.date, lang)}
                </span>
                {event.eventTime && (
                  <span className="flex items-center gap-1.5">
                    <Clock className="size-4" />
                    {event.eventTime}
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <MapPin className="size-4" />
                  {event.location}
                </span>
              </div>
            </motion.div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-10 md:[@media(max-height:820px)]:pt-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Left Column - Event Info */}
            <div className="lg:col-span-2 space-y-8">
              {/* Countdown */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
                className="bg-gradient-to-br from-gray-50 to-gray-100/50 rounded-2xl p-6 border border-gray-200/50"
              >
                <p className="text-sm font-medium text-muted-foreground mb-3">
                  {t("detalle.cuentaRegresiva")}
                </p>
                <CountdownTimer targetDate={event.date} />
              </motion.div>

              {/* Description */}
              {event.description && (
                <motion.section
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
                  transition={{ delay: 0.1 }}
                >
                  <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-4">
                    <Info className="size-5 text-red-500" />
                    {t("detalle.infoGeneral")}
                  </h2>
                  <div className="bg-gradient-to-br from-white to-gray-50/80 rounded-2xl p-6 border border-gray-200/50">
                    <div
                      className="max-w-none text-sm text-muted-foreground leading-relaxed [&_p]:my-2.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_ul]:my-2.5 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-1 [&_h2]:my-4 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-foreground [&_h3]:my-3 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-foreground [&_strong]:font-semibold [&_strong]:text-foreground [&_b]:font-semibold [&_b]:text-foreground [&_em]:italic [&_u]:underline"
                      dangerouslySetInnerHTML={{ __html: renderInfoGeneral(txs("desc", event.description)) }}
                    />
                  </div>
                </motion.section>
              )}

              {/* Event Details Grid — Enhanced with icons */}
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
                transition={{ delay: 0.15 }}
              >
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-4">
                  <Calendar className="size-5 text-red-500" />
                  {t("detalle.detallesTitulo")}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm hover:shadow-md transition-shadow group">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-xl bg-red-50 text-red-500 group-hover:scale-110 transition-transform">
                        <Target className="size-5" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">{t("detalle.distancias")}</p>
                        <p className="font-semibold text-foreground">{txs("distance", event.distance)}</p>
                      </div>
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm hover:shadow-md transition-shadow group">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-xl bg-orange-50 text-orange-500 group-hover:scale-110 transition-transform">
                        <Flame className="size-5" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">{t("detalle.disciplina")}</p>
                        <p className="font-semibold text-foreground">
                          {sportLabel(event.sportType)}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm hover:shadow-md transition-shadow group">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-xl bg-blue-50 text-blue-500 group-hover:scale-110 transition-transform">
                        <MapPin className="size-5" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">{t("detalle.lugar")}</p>
                        <p className="font-semibold text-foreground">{event.location}</p>
                      </div>
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm hover:shadow-md transition-shadow group">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-xl bg-purple-50 text-purple-500 group-hover:scale-110 transition-transform">
                        <Users className="size-5" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">{t("detalle.organizador")}</p>
                        <p className="font-semibold text-foreground">{event.organizer || "VzlaBike and Run®"}</p>
                      </div>
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm hover:shadow-md transition-shadow group">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-xl bg-green-50 text-green-500 group-hover:scale-110 transition-transform">
                        <Users className="size-5" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">{t("detalle.participantes")}</p>
                        <p className="font-semibold text-foreground">
                          {quotaOccupied} / {event.maxParticipants}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="bg-white rounded-2xl p-5 border border-gray-100 shadow-sm hover:shadow-md transition-shadow group">
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-xl bg-teal-50 text-teal-500 group-hover:scale-110 transition-transform">
                        <Calendar className="size-5" />
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">{t("detalle.calculoEdad")}</p>
                        <p className="font-semibold text-foreground">
                          {event.ageCalcMode === "calendar_year"
                            ? t("detalle.edadCalendario")
                            : t("detalle.edadDiaEvento")}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.section>

              {/* Distancias del evento (pestañas) — solo si el organizador
                  las configuró. Cupos vivos y "Agotada" por distancia. */}
              {event.distances && event.distances.length > 0 && (
                <motion.section
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
                  transition={{ delay: 0.16 }}
                >
                  <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-4">
                    <Target className="size-5 text-red-500" />
                    {t("detalle.distanciasCupos")}
                  </h2>
                  <p className="text-sm text-muted-foreground mb-4">
                    {t("detalle.distanciasNota")}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {event.distances.map((d, di) => {
                      const remaining =
                        d.remaining != null
                          ? d.remaining
                          : d.maxParticipants > 0
                            ? Math.max(0, d.maxParticipants - (d.taken || 0))
                            : null;
                      const soldOut = d.soldOut || (remaining != null && remaining <= 0);
                      return (
                        <div
                          key={d.id}
                          className={`rounded-2xl border p-4 shadow-sm transition-shadow hover:shadow-md ${
                            soldOut
                              ? "bg-red-50/60 border-red-200"
                              : "bg-white border-gray-100"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-bold text-foreground flex items-center gap-2 flex-wrap">
                                {txs(`dist${di}`, d.label)}
                                {d.isRecreativa && (
                                  <span className="text-[10px] font-semibold uppercase text-purple-600 bg-purple-50 border border-purple-200 rounded px-1.5 py-0.5">
                                    {t("detalle.recreativa")}
                                  </span>
                                )}
                              </p>
                              <p className="text-xs text-muted-foreground mt-0.5">
                                {d.distanceKm != null ? `${d.distanceKm} km` : t("detalle.caminata")}
                              </p>
                            </div>
                            {soldOut ? (
                              <span className="shrink-0 text-[10px] font-bold uppercase text-white bg-red-600 rounded-full px-2.5 py-1">
                                {t("detalle.agotada")}
                              </span>
                            ) : (
                              <p className="shrink-0 text-right">
                                <span className="text-base font-bold text-red-600">
                                  {currencySymbol(d.currency || event.currency)}
                                  {(d.price ?? 0).toFixed(2)}
                                </span>
                                <span className="block text-[10px] uppercase text-gray-400">
                                  {currencyLabel(d.currency || event.currency)}
                                </span>
                                {/* ≈ Bs. de esta pestaña con la tasa BCV del día
                                    de SU moneda (o el priceBs guardado) */}
                                {(() => {
                                  const tabBs = bsDisplay(
                                    d.price,
                                    d.currency || event.currency,
                                    event.bcv ?? null,
                                    d.priceBs
                                  );
                                  if (!tabBs) return null;
                                  return (
                                    <span className="block text-[10px] text-gray-500 mt-0.5">
                                      {tabBs.kind === "auto"
                                        ? `≈ Bs. ${formatBs(tabBs.bs)}`
                                        : `Bs. ${formatBs(tabBs.bs)} (${t("bcv.referencia")})`}
                                    </span>
                                  );
                                })()}
                              </p>
                            )}
                          </div>
                          <p
                            className={`mt-3 text-xs font-medium ${
                              soldOut
                                ? "text-red-600"
                                : remaining != null
                                  ? "text-emerald-700"
                                  : "text-gray-400"
                            }`}
                          >
                            {soldOut
                              ? t("detalle.cupoCompleto").replace("{n}", String(d.maxParticipants))
                              : remaining != null
                                ? t("detalle.cuposRestantes")
                                    .replace("{r}", String(remaining))
                                    .replace("{m}", String(d.maxParticipants))
                                : t("detalle.cupoSinLimite")}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </motion.section>
              )}

              {/* Categories — only show if admin explicitly created them */}
              {categories.length > 0 && (
                <motion.section
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
                  transition={{ delay: 0.2 }}
                >
                  <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-4">
                    <Tag className="size-5 text-red-500" />
                    {t("detalle.categoriasTitulo")}
                  </h2>
                  <p className="text-sm text-muted-foreground mb-4">
                    {t("detalle.categoriasNota")}{" "}
                    <strong>{sportLabel(event.sportType)}</strong>
                    {t("detalle.categoriasNotaFin")}
                  </p>
                  <motion.div
                    className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3"
                    variants={container}
                    initial="hidden"
                    animate="show"
                  >
                    {categories.map((cat, ci) => (
                      <motion.div
                        key={cat.value}
                        variants={item}
                        className="bg-white rounded-xl border p-3 text-center hover:border-red-300 hover:shadow-md transition-all cursor-default"
                      >
                        <p className="text-[10px] font-mono text-red-500 font-bold">{cat.value}</p>
                        <p className="font-semibold text-sm text-foreground mt-0.5">{txs(`cat${ci}`, cat.label)}</p>
                      </motion.div>
                    ))}
                  </motion.div>
                </motion.section>
              )}

              {/* ========== MAPAS / RECORRIDOS — croquis por distancia (o
                  general) en una sección PROPIA de contenido: nunca mezclada
                  con los banners/hero. Sin mapas → no se pinta nada. ========== */}
              {routeMaps.length > 0 && (
                <motion.section
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
                  transition={{ delay: 0.16 }}
                >
                  <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-1">
                    <RouteIcon className="size-5 text-red-500" />
                    {t("detalle.mapasTitulo")}
                  </h2>
                  <p className="text-sm text-muted-foreground mb-4">
                    {t("detalle.mapasNota")}
                  </p>
                  <div
                    className={`grid gap-4 ${
                      routeMaps.length > 1 ? "sm:grid-cols-2" : ""
                    }`}
                  >
                    {routeMaps.map((m, i) => {
                      const distLabel = routeMapDistanceLabel(m.distanceId);
                      const titulo =
                        txs(`map${i}_t`, m.title) ||
                        distLabel ||
                        t("detalle.mapasGeneral");
                      return (
                        <figure
                          key={m.id || i}
                          className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden"
                        >
                          <img
                            src={m.image}
                            alt={titulo}
                            className="w-full h-auto bg-gray-50"
                            loading="lazy"
                          />
                          <figcaption className="p-4">
                            <p className="font-semibold text-foreground text-sm sm:text-base flex items-center gap-1.5">
                              <RouteIcon className="size-4 text-red-500 shrink-0" />
                              <span className="truncate">{titulo}</span>
                            </p>
                            {m.note && (
                              <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
                                {txs(`map${i}_n`, m.note)}
                              </p>
                            )}
                            {m.title && distLabel && (
                              <p className="mt-1 text-xs text-muted-foreground">
                                {distLabel}
                              </p>
                            )}
                          </figcaption>
                        </figure>
                      );
                    })}
                  </div>
                </motion.section>
              )}

              {/* ========== CRONOGRAMA DEL EVENTO — tarjetas por bloques con línea de tiempo ========== */}
              {cronograma.bloques.length > 0 && (
                <motion.section
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
                  transition={{ delay: 0.18 }}
                >
                  <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-1">
                    <Clock className="size-5 text-red-500" />
                    {t("detalle.cronogramaTitulo")}
                  </h2>
                  {cronograma.fecha && (
                    <p className="text-sm text-muted-foreground mb-4 flex items-center gap-1.5">
                      <CalendarDays className="size-4 text-red-500" />
                      {cronogramaFechaDisplay(cronograma.fecha)}
                    </p>
                  )}
                  <div
                    className={`grid gap-4 ${
                      cronograma.bloques.length > 1 ? "md:grid-cols-2" : ""
                    }`}
                  >
                    {cronograma.bloques.map((bloque, bi) => (
                      <div
                        key={bloque.id}
                        className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden"
                      >
                        {/* Encabezado del bloque con su color */}
                        <div
                          className="px-4 py-3"
                          style={{ backgroundColor: bloque.color }}
                        >
                          <h3 className="text-white font-bold text-sm sm:text-base flex items-center gap-2">
                            <span className="inline-block size-2 rounded-full bg-white/80" />
                            {txs(`cro_b${bi}`, bloque.titulo)}
                          </h3>
                        </div>
                        {/* Línea de tiempo: hora a la izquierda, punto con ícono y actividad a la derecha */}
                        <div className="p-4 sm:p-5">
                          <ol>
                            {bloque.items.map((item, i) => {
                              const Icono = cronogramaIcono(item.tipo);
                              const ultimo = i === bloque.items.length - 1;
                              return (
                                <li
                                  key={i}
                                  className="relative flex gap-3 sm:gap-4 pb-5 last:pb-0"
                                >
                                  {/* Hora destacada a la izquierda */}
                                  <div className="w-16 sm:w-24 shrink-0 pt-1 text-right">
                                    <span className="block font-mono font-bold text-[13px] sm:text-sm text-foreground leading-tight">
                                      {item.hora || "—"}
                                    </span>
                                  </div>
                                  {/* Punto con ícono + línea vertical de conexión */}
                                  <div className="relative flex flex-col items-center shrink-0">
                                    <span
                                      className="relative z-10 flex size-7 sm:size-8 items-center justify-center rounded-full text-white shrink-0"
                                      style={{ backgroundColor: bloque.color }}
                                    >
                                      <Icono className="size-3.5 sm:size-4" />
                                    </span>
                                    {!ultimo && (
                                      <span
                                        className="absolute top-8 sm:top-9 bottom-0 w-[2px]"
                                        style={{ backgroundColor: `${bloque.color}33` }}
                                      />
                                    )}
                                  </div>
                                  {/* Actividad */}
                                  <div className="flex-1 pt-1 min-w-0">
                                    <p className="font-semibold text-foreground text-sm sm:text-base leading-snug">
                                      {txs(`cro_b${bi}_i${i}_t`, item.titulo) || t("detalle.actividadDefault")}
                                    </p>
                                    {item.detalle && (
                                      <p className="mt-0.5 text-sm text-muted-foreground leading-relaxed">
                                        {txs(`cro_b${bi}_i${i}_d`, item.detalle)}
                                      </p>
                                    )}
                                  </div>
                                </li>
                              );
                            })}
                          </ol>
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.section>
              )}

              {/* ========== FOTO OFICIAL DE LA FRANELA ========== */}
              {event.shirtImage && (
                <motion.section
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                >
                  <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-4">
                    <Shirt className="size-5 text-red-500" />
                    {t("detalle.franelaTitulo")}
                  </h2>
                  <div className="bg-white rounded-2xl border p-6 flex flex-col sm:flex-row gap-6 items-center">
                    <img
                      src={event.shirtImage}
                      alt="Franela oficial"
                      className="w-full sm:w-64 h-auto rounded-xl object-contain"
                      loading="lazy"
                      decoding="async"
                    />
                    {event.kitInfoDetails && (
                      <div className="flex-1">
                        <h3 className="font-semibold text-foreground mb-2">{t("detalle.kitContenido")}</h3>
                        <p className="text-sm text-muted-foreground whitespace-pre-line">
                          {txs("kitDet", event.kitInfoDetails)}
                        </p>
                      </div>
                    )}
                  </div>
                </motion.section>
              )}

              {/* ========== GUÍA DE TALLAS DEL JERSEY / MAILLOT (AJUSTE FIT) ========== */}
              {(event.hasJerseyGuide || event.includesJersey) && (
                <motion.section
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  id="guia-tallas-jersey"
                >
                  <JerseySizeGuide className="bg-white rounded-2xl border p-6" />
                </motion.section>
              )}

              {/* ========== KIT DETAILS (solo texto, sin imagen) ========== */}
              {/* _mediaPending: mientras la media llega por segundo plano no se
                  pinta el fallback — evita el parpadeo si hay franela. */}
              {!event.shirtImage && !event._mediaPending && event.kitInfoDetails && (
                <motion.section
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                >
                  <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-4">
                    <Package className="size-5 text-red-500" />
                    {t("detalle.kitContenido")}
                  </h2>
                  <div className="bg-white rounded-2xl border p-6">
                    <p className="text-sm text-muted-foreground whitespace-pre-line">
                      {txs("kitDet", event.kitInfoDetails)}
                    </p>
                  </div>
                </motion.section>
              )}

              {/* ========== KIT DE PARTICIPANTE — VISUAL CARDS ========== */}
              {kitItems.length > 0 && (
                <motion.section
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
                  transition={{ delay: 0.25 }}
                >
                  <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-2">
                    <Shirt className="size-5 text-red-500" />
                    {t("detalle.kitTitulo")}
                  </h2>
                  <p className="text-sm text-muted-foreground mb-5">
                    {t("detalle.kitNota")}
                  </p>
                  <motion.div
                    className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4"
                    variants={container}
                    initial="hidden"
                    animate="show"
                  >
                    {kitItems.map((kit, idx) => (
                      <motion.div
                        key={idx}
                        variants={item}
                        className="relative group cursor-default"
                      >
                        <div className="bg-white rounded-2xl border border-gray-100 p-4 hover:shadow-lg transition-all duration-300 hover:-translate-y-1">
                          {/* Icon with gradient background */}
                          <div className={`w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br ${kit.gradient} flex items-center justify-center text-white mb-3 group-hover:scale-110 transition-transform duration-300 shadow-md`}>
                            {kit.icon}
                          </div>
                          {/* Label */}
                          <p className="text-xs font-medium text-center text-foreground leading-tight">
                            {kit.label}
                          </p>
                        </div>
                      </motion.div>
                    ))}
                  </motion.div>
                </motion.section>
              )}

              {/* ========== PREMIOS — VISUAL CARDS ========== */}
              {prizeItems.length > 0 && (
                <motion.section
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
                  transition={{ delay: 0.3 }}
                >
                  <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-2">
                    <Trophy className="size-5 text-yellow-500" />
                    {t("detalle.premiosTitulo")}
                  </h2>
                  <p className="text-sm text-muted-foreground mb-5">
                    {t("detalle.premiosNota")}
                  </p>

                  {/* Podium for top 3 */}
                  {prizeItems.some(p => p.position) ? (
                    <div className="space-y-4">
                      {/* Top 3 podium cards */}
                      {prizeItems.filter(p => p.position).length >= 2 && (
                        <div className="flex flex-col sm:flex-row gap-3 items-stretch">
                          {[...prizeItems.filter(p => p.position).sort((a, b) => (a.position || 99) - (b.position || 99))].map((prize, idx) => (
                            <motion.div
                              key={idx}
                              initial={{ opacity: 0, y: 20 }}
                              whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
                              transition={{ delay: 0.3 + idx * 0.1 }}
                              className={`flex-1 ${prize.position === 1 ? "sm:order-2" : prize.position === 2 ? "sm:order-1" : "sm:order-3"}`}
                            >
                              <div className={`${prize.bgColor} rounded-2xl p-5 border ${prize.borderColor} h-full relative overflow-hidden`}>
                                {/* Position badge */}
                                <div className={`absolute top-3 right-3 ${prize.iconBg} rounded-full w-8 h-8 flex items-center justify-center ${prize.accentColor} font-bold text-sm`}>
                                  {prize.position}
                                </div>
                                {/* Icon */}
                                <div className={`${prize.iconBg} w-12 h-12 rounded-xl flex items-center justify-center ${prize.accentColor} mb-3`}>
                                  {prize.icon}
                                </div>
                                <p className={`font-semibold text-sm ${prize.textColor} leading-snug`}>
                                  {prize.label}
                                </p>
                                {prize.position === 1 && (
                                  <div className="absolute -bottom-1 -right-1 opacity-10">
                                    <Trophy className="size-24 text-amber-500" />
                                  </div>
                                )}
                              </div>
                            </motion.div>
                          ))}
                        </div>
                      )}

                      {/* Remaining prizes (non-positioned or if no podium) */}
                      {prizeItems.filter(p => !p.position || prizeItems.filter(pp => pp.position).length < 2).length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {prizeItems
                            .filter(p => !p.position || prizeItems.filter(pp => pp.position).length < 2)
                            .map((prize, idx) => (
                            <motion.div
                              key={idx}
                              initial={{ opacity: 0, x: idx % 2 === 0 ? -10 : 10 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ delay: 0.35 + idx * 0.05 }}
                            >
                              <div className={`${prize.bgColor} rounded-xl p-4 border ${prize.borderColor} flex items-start gap-3 hover:shadow-md transition-shadow`}>
                                <div className={`${prize.iconBg} w-10 h-10 rounded-lg flex items-center justify-center ${prize.accentColor} shrink-0`}>
                                  {prize.icon}
                                </div>
                                <p className={`text-sm font-medium ${prize.textColor} leading-snug`}>
                                  {prize.label}
                                </p>
                              </div>
                            </motion.div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    /* No positions detected — show as elegant list */
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {prizeItems.map((prize, idx) => (
                        <motion.div
                          key={idx}
                          initial={{ opacity: 0, x: idx % 2 === 0 ? -10 : 10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: 0.3 + idx * 0.05 }}
                        >
                          <div className={`${prize.bgColor} rounded-xl p-4 border ${prize.borderColor} flex items-start gap-3 hover:shadow-md transition-shadow`}>
                            <div className={`${prize.iconBg} w-10 h-10 rounded-lg flex items-center justify-center ${prize.accentColor} shrink-0`}>
                              {prize.icon}
                            </div>
                            <p className={`text-sm font-medium ${prize.textColor} leading-snug`}>
                              {prize.label}
                            </p>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </motion.section>
              )}

              {/* Prize Images Gallery */}
              {event.prizesImages && (() => {
                try {
                  const imgs = JSON.parse(event.prizesImages);
                  if (!Array.isArray(imgs) || imgs.length === 0) return null;
                  return (
                    <motion.section
                      initial={{ opacity: 0, y: 10 }}
                      whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
                      transition={{ delay: 0.32 }}
                    >
                      <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-4">
                        <Camera className="size-5 text-yellow-500" />
                        {t("detalle.afichesTitulo")}
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {imgs.map((img: string, idx: number) => (
                          <motion.div
                            key={idx}
                            initial={{ opacity: 0, scale: 0.95 }}
                            whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true, amount: 0.2 }}
                            transition={{ delay: 0.35 + idx * 0.1 }}
                            className="rounded-xl overflow-hidden border border-gray-200 shadow-sm hover:shadow-md transition-shadow"
                          >
                            <img
                              src={img}
                              alt={`Afich de premios ${idx + 1}`}
                              className="w-full h-auto object-contain bg-gray-50"
                              loading="lazy"
                              decoding="async"
                            />
                          </motion.div>
                        ))}
                      </div>
                    </motion.section>
                  );
                } catch { return null; }
              })()}

              {/* ── REGLAMENTO GENERAL DE COMPETENCIA (DINÁMICO POR EVENTO):
                  TODO evento renderiza automáticamente su reglamento — la
                  plantilla base (Artículos 1–12 por disciplina) con las
                  VARIABLES AUTOMÁTICAS del evento (nombre, fecha, lugar,
                  organizador/aliado, ficha técnica con distancias, cupos,
                  cronograma y ventana, cláusula de franelas y vigencia) y
                  las cláusulas propias del organizador DENTRO del documento
                  (complementarias). Mismo documento que el PDF oficial y el
                  que el wizard hace aceptar (snapshot por inscripción).
                  Los datos propios de cada evento SIN perder los artículos
                  base; degradación elegante si la API falla. ── */}
              <ReglamentoEventoSection
                slug={event.slug}
                customRules={(event.rules || "").trim()}
                rulesFile={event.rulesFile || null}
                tituloSeccion={t("detalle.reglasTitulo")}
                etiquetaPdfOficial={
                  lang === "en" ? "Download official PDF" : "Descargar PDF oficial"
                }
                etiquetaArchivo={t("detalle.reglamentoArchivo")}
                etiquetaLeerTodo={lang === "en" ? "Read full regulations" : "Leer reglamento completo"}
                etiquetaContraer={lang === "en" ? "Collapse" : "Contraer"}
                etiquetaVersion={lang === "en" ? "Regulation version" : "Versión del reglamento"}
                etiquetaError={
                  lang === "en"
                    ? "The automatic document could not be loaded at this moment — the organizer's clauses are shown below."
                    : "No se pudo cargar el documento automático en este momento — se muestran las cláusulas del organizador."
                }
              />

              {/* Sponsors — Carrusel de logos + texto (OCULTO en público:
                  la cartera de clientes no se expone; ver
                  MOSTRAR_PATROCINADORES_EN_PUBLICO) */}
              {MOSTRAR_PATROCINADORES_EN_PUBLICO &&
                (event.sponsorsLogos || event.sponsors) && (
                <motion.section
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
                  transition={{ delay: 0.4 }}
                >
                  <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-4">
                    <Star className="size-5 text-red-500" />
                    Patrocinadores
                  </h2>

                  {/* Carrusel animado de logos */}
                  {event.sponsorsLogos && (() => {
                    try {
                      const logos = JSON.parse(event.sponsorsLogos);
                      if (!Array.isArray(logos) || logos.length === 0) return null;
                      return <SponsorsCarousel sponsorsLogos={event.sponsorsLogos} />;
                    } catch { return null; }
                  })()}

                  {/* Texto adicional de patrocinadores */}
                  {event.sponsors && (
                    <div className="mt-4 bg-gradient-to-br from-gray-50 to-gray-100/50 rounded-2xl p-6 border border-gray-200/50">
                      <div className="prose prose-sm max-w-none text-muted-foreground whitespace-pre-line leading-relaxed">
                        {event.sponsors}
                      </div>
                    </div>
                  )}
                </motion.section>
              )}

              {/* Resultados Section */}
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }}
                transition={{ delay: 0.45 }}
              >
                <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-4">
                  <BarChart3 className="size-5 text-red-500" />
                  {t("detalle.resultadosTitulo")}
                </h2>
                <div className="relative overflow-hidden rounded-2xl border border-white/10">
                  {/* Dark gradient background matching VBRWorks portal */}
                  <div className="bg-gradient-to-br from-[#0B0D17] via-[#111827] to-[#0B0D17] p-6 sm:p-8">
                    {/* Subtle grid pattern overlay */}
                    <div className="absolute inset-0 opacity-[0.03]" style={{
                      backgroundImage: 'linear-gradient(rgba(255,255,255,.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.1) 1px, transparent 1px)',
                      backgroundSize: '40px 40px'
                    }} />

                    <div className="relative z-10">
                      {/* Header with branding */}
                      <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
                            <Trophy className="size-5 text-red-400" />
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-white font-bold text-sm tracking-wide">VBRWorks</span>
                              <span className="text-white/30 font-light text-xs">®</span>
                            </div>
                            <p className="text-white/40 text-xs">{t("detalle.plataformaResultados")}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 px-2.5 py-1 bg-green-500/10 border border-green-500/20 rounded-full">
                          <Activity className="size-3 text-green-400 animate-pulse" />
                          <span className="text-[10px] font-medium text-green-400">{t("detalle.enLinea")}</span>
                        </div>
                      </div>

                      {/* Event info strip */}
                      <div className="flex flex-wrap items-center gap-3 mb-6 text-xs">
                        <div className="flex items-center gap-1.5 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5">
                          <Calendar className="size-3.5 text-white/40" />
                          <span className="text-white/60">{formatDateFull(event.date, lang)}</span>
                        </div>
                        <div className="flex items-center gap-1.5 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5">
                          <MapPin className="size-3.5 text-white/40" />
                          <span className="text-white/60">{event.location}</span>
                        </div>
                        {event.sportType && (
                          <div className="flex items-center gap-1.5 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5">
                            <Bike className="size-3.5 text-white/40" />
                            <span className="text-white/60">{event.sportType === 'cycling' ? t("detalle.sportCiclismo") : event.sportType === 'running' ? t("detalle.sportRunning") : t("detalle.sportMulti")}</span>
                          </div>
                        )}
                      </div>

                      {/* Feature cards */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
                        {[
                          { icon: <Radio className="size-4" />, label: t("detalle.resCronoL"), desc: t("detalle.resCronoD") },
                          { icon: <Zap className="size-4" />, label: t("detalle.resVivoL"), desc: t("detalle.resVivoD") },
                          { icon: <BarChart3 className="size-4" />, label: t("detalle.resStatsL"), desc: t("detalle.resStatsD") },
                          { icon: <Users className="size-4" />, label: t("detalle.resClasL"), desc: t("detalle.resClasD") },
                        ].map((f) => (
                          <div
                            key={f.label}
                            className="bg-white/[0.04] border border-white/[0.08] rounded-xl p-3 text-center hover:bg-white/[0.07] hover:border-white/[0.15] transition-all duration-300 group"
                          >
                            <div className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-red-500/10 mb-2 group-hover:bg-red-500/20 transition-colors">
                              <span className="text-red-400">{f.icon}</span>
                            </div>
                            <p className="text-white text-xs font-medium mb-0.5">{f.label}</p>
                            <p className="text-white/30 text-[10px]">{f.desc}</p>
                          </div>
                        ))}
                      </div>

                      {/* CTA Button */}
                      <div className="flex flex-col sm:flex-row items-center gap-3">
                        <a
                          href="https://vbr-results.vercel.app"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400 text-white font-semibold text-sm rounded-xl px-6 py-3 transition-all duration-300 hover:shadow-lg hover:shadow-red-500/25 hover:-translate-y-0.5"
                        >
                          <BarChart3 className="size-4" />
                          {t("detalle.verResultados")}
                          <ExternalLink className="size-3.5" />
                        </a>
                        <p className="text-white/25 text-[11px]">
                          {t("detalle.resultadosPor")}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.section>
            </div>

            {/* Right Column - Registration Sidebar */}
            {/* En móvil/tablet (grid de 1 columna) el orden del DOM manda:
                PRIMERO toda la información general del evento y DESPUÉS la
                tarjeta de inscripción (sin order-*: nada reordena aquí).
                En PC (lg) la tarjeta vuelve a su columna derecha fija
                (lg:order-none restaura el orden del DOM). */}
            <div className="lg:col-span-1 lg:order-none">
              {/* Sticky seguro en laptops: cuando la tarjeta es más alta que la
                  pantalla (viewport ≤ 820px de alto en desktop), se limita a la
                  altura visible y hace scroll INTERNO — nada queda cortado por
                  debajo del borde de la ventana y el botón (ahora arriba) nunca
                  se pierde. En pantallas altas no cambia nada. */}
              <div className="sticky top-24 space-y-4 lg:[@media(max-height:820px)]:max-h-[calc(100vh-7rem)] lg:[@media(max-height:820px)]:overflow-y-auto">
                {/* Price Card */}
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true, amount: 0.2 }}
                  className="bg-white rounded-2xl border shadow-lg overflow-hidden"
                >
                  {/* Price Header */}
                  <div className="gradient-primary p-6 lg:p-5 text-white text-center">
                    <p className="text-sm opacity-90 mb-1">{t("detalle.inversion")}</p>
                    <div className="flex items-center justify-center gap-3">
                      <div>
                        <span className="text-4xl font-bold">
                          {currencySymbol(event.currency)}
                          {event.price.toFixed(0)}
                        </span>
                        <span className="text-sm opacity-80 ml-1">
                          {currencyLabel(event.currency)}
                        </span>
                      </div>
                    </div>
                    {/* Equivalente en Bolívares: AUTO con la tasa BCV del día
                        de la moneda base (se actualiza solo — el organizador
                        no tiene que tocar el campo manual) o, si la tasa no
                        está disponible, el Precio Bs (referencia) guardado. */}
                    {(() => {
                      const bs = bsDisplay(
                        event.price,
                        event.currency,
                        event.bcv ?? null,
                        event.priceBs
                      );
                      if (!bs) return null;
                      return (
                        <p className="text-sm opacity-80 mt-1">
                          {bs.kind === "auto"
                            ? `≈ Bs. ${formatBs(bs.bs)} · ${t("bcv.tasaDia")}`
                            : `Bs. ${formatBs(bs.bs)} (${t("bcv.referencia")})`}
                        </p>
                      );
                    })()}
                  </div>

                  {/* En desktop (lg+) el botón «Inscribirse» pasa ARRIBA del
                      cuerpo (justo bajo el precio) — siempre visible al abrir
                      en laptops, nunca cortado por el borde inferior; la info
                      (fecha/lugar, cupos y Busca tu dorsal) queda debajo. En
                      móvil el orden del DOM — que ya funciona bien — se
                      conserva intacto (solo se reordena con lg:order-*). */}
                  <div className="p-6 lg:p-5 space-y-4 lg:flex lg:flex-col lg:gap-4 lg:space-y-0">
                    {/* Quick info */}
                    <div className="space-y-2 text-sm lg:order-4">
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Calendar className="size-4 shrink-0" />
                        <span>{formatDateFull(event.date, lang)}</span>
                      </div>
                      {event.eventTime && (
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <Clock className="size-4 shrink-0" />
                          <span>{event.eventTime}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <MapPin className="size-4 shrink-0" />
                        <span>{event.location}</span>
                      </div>
                    </div>

                    <Separator className="lg:order-5" />

                    {/* Spots — barra/contador controlables por el organizador
                        (showQuotaBar) y números editables (creación de
                        urgencia): el conteo REAL de la BD queda intacto para
                        el admin y el cronometraje; el bloqueo del botón
                        sigue siendo SIEMPRE el real. */}
                    <div className="space-y-1 lg:order-6">
                      {showQuotaBar && (
                        <>
                          <div className="flex items-center justify-between text-sm">
                            <span className="text-muted-foreground">{t("detalle.cuposDisponibles")}</span>
                            <span className={soldOut ? "text-red-600 font-semibold" : spotsRemainingShown <= 10 ? "text-red-600 font-semibold" : "font-medium"}>
                              {spotsRemainingShown > 0 ? spotsRemainingShown : 0} {t("detalle.de")} {spotsMaxShown}
                            </span>
                          </div>
                          <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                            <div
                              className="h-full gradient-primary rounded-full transition-all duration-500"
                              style={{ width: `${Math.min((quotaOccupiedShown / spotsMaxShown) * 100, 100)}%` }}
                            />
                          </div>
                          {/* Sin cierre manual: aviso de pocos/ningún cupo según
                              el número MOSTRADO (así trabaja la urgencia que el
                              organizador configura); con cierre manual, el
                              aviso vive en el bloque de agotamiento de abajo. */}
                          {!event.soldOutManual && spotsRemainingShown <= 10 && spotsRemainingShown > 0 && (
                            <p className="text-xs text-red-500 font-medium">
                              {t("detalle.pocosCupos")}
                            </p>
                          )}
                          {!event.soldOutManual && spotsRemainingShown <= 0 && (
                            <p className="text-xs text-red-500 font-medium">
                              {t("detalle.cuposAgotados")}
                            </p>
                          )}
                        </>
                      )}
                      {/* Enlace «Ver lista de inscritos» — interruptor
                          independiente del panel (showParticipantsList); la
                          página /inscritos también se bloquea server-side. */}
                      {showParticipantsList && (
                        <Link
                          href={`/eventos/${event.slug}/inscritos`}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:text-red-700 mt-1"
                        >
                          <Users className="size-3.5" />
                          {t("detalle.verInscritos")} ({event.registrationCount})
                        </Link>
                      )}

                      {/* Consulta de dorsal + caja de retiro */}
                      <div className="mt-3">
                        <BibLookupWidget slug={event.slug} />
                      </div>
                    </div>

                    <Separator className="lg:order-7" />

                    {/* Register Button */}
                    {/* Aviso de la ventana programada (hora Venezuela) */}
                    {win && win.hasWindow && win.message && (
                      <div
                        className={
                          windowClosed
                            ? "rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 mb-3 lg:order-1 lg:mb-0"
                            : win.state === "before"
                              ? "rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 mb-3 lg:order-1 lg:mb-0"
                              : "rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700 mb-3 lg:order-1 lg:mb-0"
                        }
                        role="status"
                      >
                        {win.message}
                      </div>
                    )}
                    {event.status === "cancelled" ? (
                      <Button disabled className="w-full lg:order-2" size="lg">
                        {t("detalle.eventoCancelado")}
                      </Button>
                    ) : windowClosed ? (
                      <Button disabled className="w-full lg:order-2" size="lg">
                        {win?.state === "before"
                          ? t("detalle.inscProximamente")
                          : t("detalle.inscCerradas")}
                      </Button>
                    ) : soldOut ? (
                      /* CUPOS AGOTADOS (real o cierre manual): bloque con la
                         imagen configurada por el organizador (o respaldo VBR)
                         + nota clara + botón bloqueado. */
                      <div className="lg:order-2 space-y-3">
                        <div className="overflow-hidden rounded-xl border-2 border-red-300 bg-gray-50 shadow-sm">
                          {/* Imagen del evento (1200×630 recomendado); sin
                              imagen configurada → 404 → respaldo VBR. */}
                          <img
                            src={eventImageUrl(event.slug, "soldout")}
                            alt="Cupos agotados"
                            loading="lazy"
                            className="w-full aspect-[1200/630] object-cover"
                            onError={(e) => {
                              const img = e.currentTarget;
                              if (!img.src.endsWith("/cupos-agotados-default.svg")) {
                                img.src = "/cupos-agotados-default.svg";
                              }
                            }}
                          />
                        </div>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                          {event.soldOutManual
                            ? t("detalle.cuposAgotadosManual")
                            : t("detalle.cuposAgotadosNota")}
                        </p>
                        <Button
                          disabled
                          className="w-full text-white border-0 h-11"
                          size="lg"
                          style={{
                            // ROJO SÓLIDO ALTO CONTRASTE (inline gana siempre:
                            // el disabled:opacity-50 global nunca lo apaga)
                            background: "linear-gradient(135deg, #B91C1C 0%, #DC2626 100%)",
                            opacity: 1,
                          }}
                        >
                          {t("detalle.cuposAgotados")}
                        </Button>
                      </div>
                    ) : (
                      <Link href={`/eventos/${event.slug}/inscribirse`} className="block lg:order-2">
                        <Button
                          className="w-full gradient-primary text-white border-0 hover:opacity-90"
                          size="lg"
                        >
                          {t("detalle.inscribirme")}
                          <ArrowRight className="size-4 ml-2" />
                        </Button>
                      </Link>
                    )}

                    {/* Enlaces de recorrido (PlotARoute) — un botón por enlace;
                        se abre en pestaña nueva. Oculto si el evento no tiene. */}
                    {routeLinks.length > 0 && (
                      <div className="space-y-2 lg:order-8">
                        {routeLinks.map((r, i) => (
                          <a
                            key={i}
                            href={r.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-center gap-2 w-full rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-sm px-4 py-2.5 transition-colors"
                          >
                            <RouteIcon className="size-4 shrink-0" />
                            <span className="truncate">{txs(`route${i}`, r.label) || t("detalle.verRecorrido")}</span>
                            <ExternalLink className="size-3.5 shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}

                    <p className="text-xs text-center text-muted-foreground lg:order-3">
                      {t("detalle.aceptaLiberacion")}
                    </p>
                  </div>
                </motion.div>

                {/* Payment Methods Preview — SOLO los métodos habilitados
                    para ESTE evento (selección manual del organizador en el
                    panel); sin selección explícita (legados) = lista de
                    siempre. Si la selección explícita no deja ninguno de la
                    vista previa, el bloque no se pinta. */}
                {paymentMethodBadges.length > 0 && (
                  <div className="bg-gray-50 rounded-xl p-4 border">
                    <p className="text-xs font-medium text-muted-foreground mb-2">
                      {t("detalle.metodosPago")}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {paymentMethodBadges.map((b) => (
                        <Badge key={b.id} variant="outline" className="text-xs">
                          {b.label}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer — mismo que la página principal */}
      <Footer />
      <WhatsAppButton />
    </div>
  );
}
