"use client";

import { useState, useEffect, useMemo, useRef, useCallback, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Save, ArrowLeft, Sparkles, Plus, Trash2, Info, Shirt, Image as ImageIcon, Trophy, FileText, Package, HandCoins, UploadCloud, Users, Bike, Activity, Zap, Radio, Hash, Landmark, CreditCard, GripVertical, ArrowUp, ArrowDown, Bookmark, Copy, Clock, Mail, Route as RouteIcon, MapPin, TrendingUp, RefreshCw, Calculator, Accessibility, ChevronDown, Archive, HardDrive } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";
import { Button } from "@/components/ui/button";
import {
  parseCronograma,
  CRONOGRAMA_COLORES,
  CRONOGRAMA_TIPOS,
  type CronogramaVista,
} from "@/lib/cronograma";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import RichInfoEditor from "@/components/RichInfoEditor";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FileUpload } from "@/components/ui/file-upload";
import { EventWebPreview } from "@/components/admin/EventWebPreview";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";
import {
  accountLabel,
  PAYMENT_METHOD_LABELS,
  type PaymentAccount,
  parseBibBoxCuts,
  serializeBibBoxCuts,
  bibBoxBloquesRangeLabel,
  bibBoxCutsRangeLabel,
  bibBoxCajasSummary,
  ENABLED_PAYMENT_METHOD_IDS,
  parsePaymentMethodsEnabled,
  normalizePaymentMethodsEnabled,
} from "@/lib/payment-accounts";
import {
  SHIRT_SIZES_MASTER,
  parseShirtSizesEnabled,
  serializeShirtSizesEnabled,
  fallbackShirtSizeValues,
} from "@/lib/shirt-sizes";
import {
  getCategoryPresets,
  type CategoryPreset,
  type CategoryOption,
} from "@/lib/categories";
import {
  computeBoxAlignedBlocks,
} from "@/lib/bib-lots";
import {
  MAX_DISTANCE_KM_INPUT,
} from "@/lib/distances";
import {
  defaultDiscapacidadRow,
  DISCAPACIDAD_LABEL,
  isDiscapacidadCategory,
  isDiscapacidadCategoryName,
} from "@/lib/discapacidad";

// ============================================================
// Types
// ============================================================

/**
 * Fila de plantilla GUARDADA (biblioteca reutilizable). Sin ids ni lotes de
 * dorsales: al aplicar la plantilla los dorsales se reparten después con
 * "Dorsales y Cajas" en el evento destino. La modalidad (individual/dupla)
 * viaja con la fila para que la plantilla reconstruya también las duplas.
 */
interface TemplateRow {
  name: string;
  minAge: number;
  maxAge: number;
  gender: string;
  distanceKm: string;
  price: string;
  /** Modalidad de la fila: 'INDIVIDUAL' | 'DUPLA' (default INDIVIDUAL) */
  modality?: string;
  /** La fila es la categoría Discapacidad de la pestaña (Task B) */
  isDiscapacidad?: boolean;
}

/**
 * Plantilla personalizada guardada por el organizador (biblioteca global).
 * Aplicarla SOLO escribe las categorías de la pestaña/distance activa del
 * evento actual — nunca toca otras pestañas ni otros eventos.
 */
interface SavedTemplate {
  id: string;
  name: string;
  sportType: string;
  rowCount: number;
  rows: TemplateRow[];
  updatedAt: string;
}

interface CategoryRow {
  id?: string; // existing ID for edit mode
  name: string;
  minAge: number;
  maxAge: number;
  gender: string; // M, F, MIXTO (texto libre en la fila)
  distanceKm: string;
  price: string;
  bibStart: string; // Lote de dorsales: inicio (vacío = sin lote)
  bibEnd: string;   // Lote de dorsales: fin
  /**
   * Pestaña de distancia a la que pertenece (módulo de distancias).
   * "" = categoría general del evento (modo clásico sin distancias).
   * En modo edición usa el ID REAL de la distancia; al crear usa la key
   * temporal de la pestaña y se resuelve al guardar el evento.
   */
  distanceKey?: string;
  /** Categoría Discapacidad (personas con discapacidad) de su pestaña — Task B */
  isDiscapacidad?: boolean;
  /** Modalidad de la fila: 'INDIVIDUAL' | 'DUPLA' (editable libremente) */
  modality?: string;
}

/**
 * Pestaña de distancia (módulo definitivo de creación/edición de eventos).
 * Cada distancia (1–42 km o recreativa/caminata) es una pestaña con cupo,
 * precio y categorías PROPIOS. `key` es estable dentro del formulario
 * (en edición = ID real de BD; al crear = key temporal "d1", "d2"…).
 */
interface DistanceTab {
  key: string;
  id?: string;              // ID real en BD (edición / tras guardar)
  label: string;            // "21K", "5K", "Caminata 3K"…
  // Modalidad/disciplina de la pestaña (texto libre: "Triatlón", "Duatlón",
  // "Acuatlón", "Carrera"…). Un evento puede combinar varias; vacío = la
  // disciplina general del evento.
  modalidad: string;
  km: string;               // 1–42 (vacío permitido solo en recreativa)
  isRecreativa: boolean;    // Recreativa / caminata
  maxParticipants: string;  // Cupo propio (0 = sin límite propio)
  price: string;            // Precio de la distancia (en su moneda)
  priceBs: string;          // Precio Bs de la distancia (referencia)
  currency: string;         // Moneda de la pestaña: '' = hereda del evento
  active: boolean;          // Visible al público
  taken: number;            // Inscripciones vivas (edición)
  categoryCount?: number;   // Categorías de la pestaña
  /** Categoría Discapacidad habilitada en ESTA pestaña (Task B) */
  discapacidad: boolean;
  /** Tamaño del bloque/lote de dorsales de esta pestaña ('' = hereda el general) */
  bibBlockSize: string;
}

interface EventFormData {
  title: string;
  slug: string;
  sportType: string;
  date: string;
  location: string;
  description: string;
  distance: string;
  imageUrl: string;
  bannerImage: string;
  bannerHorizontalUrl: string;
  bannerVerticalUrl: string;
  hasShirtOption: string;
  shirtPrice: string;
  hasShirt: boolean;
  /**
   * Prenda ÚNICA del kit (Módulo 6): "franela" | "maillot" | "ninguna".
   * Rige el único bloque de prenda del formulario público — nunca franela
   * y maillot a la vez. Al guardar se mapea a los campos de BD:
   *  - franela  → hasShirt=true, includesJersey=false
   *  - maillot  → hasShirt=true, includesJersey=true (guía Ajuste FIT)
   *  - ninguna  → hasShirt=false, hasShirtOption="NONE", includesJersey=false
   * La opción (Incluida/Opcional) y el precio por prenda siguen en
   * hasShirtOption y shirtPrice y aplican al tipo elegido.
   */
  kitGarment: "franela" | "maillot" | "ninguna";
  shirtImage: string;          // base64 image of shirt
  kitInfoDetails: string;      // detailed kit contents
  price: string;
  priceBs: string;
  currency: string;             // Moneda base del evento (tasa BCV): USD | EUR
  maxParticipants: string;
  requiresFederationLicense: boolean;
  ageCalcMode: string;
  categoryInterval: string;
  status: string;
  featured: boolean;
  organizer: string;
  prizes: string;
  prizesImages: string;        // JSON array of base64 images
  rules: string;
  rulesFile: string;           // base64 PDF/image of rules
  kitInfo: string;
  sponsors: string;
  sponsorsLogos: string;       // JSON array of {logo, name, url}
  paymentAccounts: string;     // JSON array de cuentas de destino de pago
  /** Métodos y pasarelas habilitados PARA ESTE EVENTO (selección manual del
      organizador): JSON array de ids. "" = sin selección explícita (legado) */
  paymentMethodsEnabled: string;
  /** Tallas de franela/prenda habilitadas POR EVENTO (Módulo 6 · Kit):
      JSON canónico del catálogo maestro; "" = sin configuración (legado →
      el público usa el fallback clásico franela XS–XXL / maillot XS–3XL) */
  shirtSizesEnabled: string;
  bibBoxSize: string;          // Capacidad de cada caja física — CONFIGURABLE por evento: presets (10/20/100/150/200/300) o VALOR LIBRE (ej. 120); nunca quemada a 100/150
  bibBoxCuts: string;          // CORTES DE CAJA definidos por el organizador (Desde/Hasta por caja): JSON [{start,end}] → Caja 1 = 1–150, Caja 2 = 151–300…; "[]" = derivar por tamaño de bloque
  includesJersey: boolean;     // El evento incluye maillot/jersey (Ajuste FIT)
  notificationEmails: string;      // Correos del cliente/organizador (coma)
  registrationOpensAt: string;     // datetime-local, hora America/Caracas
  registrationClosesAt: string;    // datetime-local, hora America/Caracas
  registrationForceOpen: boolean;  // Abrir/forzar inscripción manualmente
  // ── Cupos / agotamiento ──
  soldOutManual: boolean;          // Interruptor manual «Cupos agotados»
  soldOutImage: string;            // Imagen de aviso «Cupos agotados» (base64)
  // ── Cupos AL PÚBLICO (visualización editable; el conteo REAL de la BD y
  //    el cupo máximo real NUNCA cambian — solo lo que ve el público) ──
  showQuotaBar: boolean;           // Barra/contador «Cupos disponibles» público
  publicSpotsRemaining: string;    // Disponibles que ve el público ("" = real)
  publicSpotsMax: string;          // Máximo que ve el público ("" = real)
  showParticipantsList: boolean;   // Enlace «Ver lista de inscritos» público
  routeLinks: string;              // JSON array de {label, url} — enlaces de recorrido (PlotARoute)
  routeMaps: string;               // JSON array de {id, distanceId, title, note, image} — mapas/recorridos (croquis por distancia o general)
  cronograma: string;              // JSON array ordenado de {hora, titulo, detalle} — programa del día
}

interface EventFormPageProps {
  mode: "create" | "edit";
  eventId?: string;
  initialData?: Partial<EventFormData>;
  initialCategories?: CategoryRow[];
  initialDistances?: Array<DistanceTab & { sortOrder?: number }>;
}

const fadeUp = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.3 },
};

const defaultFormData: EventFormData = {
  title: "",
  slug: "",
  sportType: "running",
  date: "",
  location: "",
  description: "",
  distance: "",
  imageUrl: "",
  bannerImage: "",
  bannerHorizontalUrl: "",
  bannerVerticalUrl: "",
  hasShirtOption: "OPTIONAL",
  shirtPrice: "",
  hasShirt: true,
  kitGarment: "franela",
  shirtImage: "",
  kitInfoDetails: "",
  price: "0",
  priceBs: "0",
  currency: "USD",              // Moneda base a tasa BCV (USD | EUR)
  maxParticipants: "500",
  requiresFederationLicense: false,
  ageCalcMode: "calendar_year",
  categoryInterval: "10",
  status: "upcoming",
  featured: false,
  organizer: "",
  prizes: "",
  prizesImages: "[]",
  rules: "",
  rulesFile: "",
  kitInfo: "",
  sponsors: "",
  sponsorsLogos: "[]",
  paymentAccounts: "[]",
  paymentMethodsEnabled: "",
  shirtSizesEnabled: "",
  bibBoxSize: "100",
  bibBoxCuts: "[]",
  includesJersey: false,
  notificationEmails: "",
  registrationOpensAt: "",
  registrationClosesAt: "",
  registrationForceOpen: false,
  // Cupos / agotamiento: por defecto abierto y con respaldo visual de VBR
  soldOutManual: false,
  // Cupos al público: por defecto todo visible con los números reales
  showQuotaBar: true,
  publicSpotsRemaining: "",
  publicSpotsMax: "",
  showParticipantsList: true,
  soldOutImage: "",
  routeLinks: "[]",
  routeMaps: "[]",
  cronograma: "[]",
};

/**
 * Valida que los lotes de dorsales sean rangos válidos y que los TRAMOS
 * correlativos de categorías DISTINTAS no pisen los mismos números (cada
 * categoría necesita su propio tramo Desde–Hasta exclusivo para que el
 * motor asigne sin mezclar). Compartir la CAJA FÍSICA de entrega entre
 * tramos consecutivos (Libre M 1–30 · Libre F 31–50… dentro de la Caja 1)
 * es PERFECTAMENTE VÁLIDO y NO genera alerta — solo un solapamiento real
 * de números (1–30 y 20–40) se rechaza. Devuelve null si todo bien.
 */
function bibOverlapError(categories: CategoryRow[]): string | null {
  const ranges = categories
    .filter((c) => c.bibStart !== "" && c.bibEnd !== "")
    .map((c) => ({
      name: c.name || "(sin nombre)",
      s: parseInt(c.bibStart),
      e: parseInt(c.bibEnd),
    }));

  for (const r of ranges) {
    if (isNaN(r.s) || isNaN(r.e) || r.s < 1 || r.e < r.s) {
      return `Rango de dorsales inválido en "${r.name}" — el inicial debe ser ≥ 1 y el final ≥ inicial`;
    }
  }

  const sorted = [...ranges].sort((a, b) => a.s - b.s);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].s <= sorted[i - 1].e) {
      return `Lotes superpuestos: ${sorted[i - 1].name} (${sorted[i - 1].s}–${sorted[i - 1].e}) y ${sorted[i].name} (${sorted[i].s}–${sorted[i].e})`;
    }
  }
  return null;
}

/**
 * INDICADOR EN VIVO DE DORSALES LIBRES: recorre los tramos Desde–Hasta
 * válidos de TODAS las categorías y devuelve los números que QUEDAN SIN
 * CUBRIR — el hueco antes del primer tramo (ej. 1–50 si el primero empieza
 * en 51) y los huecos entre tramos (Libre M 1–30 y Libre F 40–60 →
 * 31–39 libre) — más `tail`, el primer número libre "de ahí en adelante"
 * (todo lo que supera el tramo más alto aún no está asignado).
 * Compartir la CAJA FÍSICA nunca genera hueco: solo importa si los números
 * están cubiertos por algún tramo o no. Las filas incompletas/inválidas se
 * ignoran aquí (el error visible lo muestra bibOverlapError); sin tramos
 * válidos devuelve covered=0 y la franja del indicador no se renderiza.
 */
function bibFreeGaps(categories: CategoryRow[]): {
  gaps: { s: number; e: number }[];
  tail: number; // primer número libre tras lo ya cubierto
  covered: number; // total de números cubiertos por tramos válidos
} {
  const ranges = categories
    .filter((c) => c.bibStart !== "" && c.bibEnd !== "")
    .map((c) => ({ s: parseInt(c.bibStart, 10), e: parseInt(c.bibEnd, 10) }))
    .filter(
      (r) =>
        Number.isFinite(r.s) && Number.isFinite(r.e) && r.s >= 1 && r.e >= r.s
    )
    .sort((a, b) => a.s - b.s);

  if (ranges.length === 0) return { gaps: [], tail: 1, covered: 0 };

  const gaps: { s: number; e: number }[] = [];
  let cursor = 1; // los dorsales empiezan en 1
  let covered = 0;
  for (const r of ranges) {
    if (r.s > cursor) gaps.push({ s: cursor, e: r.s - 1 });
    // Números de este tramo ya contados (solo pasa si hay solape, estado
    // de error que igualmente no debe romper el indicador):
    const dup = Math.max(0, Math.min(cursor - 1, r.e) - r.s + 1);
    covered += r.e - r.s + 1 - dup;
    cursor = Math.max(cursor, r.e + 1);
  }
  return { gaps, tail: cursor, covered };
}

/**
 * CAJA DE 100 NÚMEROS (entrega de kits): a qué caja física pertenece un
 * dorsal. Mismo criterio que el servidor (bibBoxLabel en payment-accounts):
 * bloques de `boxSize` — con 100 → 1–99, 100–199, 200–299…
 * Para el LOTE completo de una categoría (bibStart–bibEnd) muestra la caja
 * inicial, o ambas si el lote cruza de una caja a la siguiente.
 */
function bibBoxesLabel(
  startNum: number,
  endNum: number,
  boxSize: number
): string | null {
  const size = boxSize > 0 ? boxSize : 100;
  if (!Number.isFinite(startNum) || !Number.isFinite(endNum)) return null;
  if (startNum < 1 || endNum < startNum) return null;
  const boxOf = (n: number): [number, number] => {
    const s = n < size ? 1 : Math.floor(n / size) * size;
    const e = s === 1 ? size - 1 : s + size - 1;
    return [s, e];
  };
  const [bs, be] = boxOf(startNum);
  const [es, ee] = boxOf(endNum);
  if (bs === es) return `Caja ${bs}–${be}`;
  return `Cajas ${bs}–${be} y ${es}–${ee}`;
}

/**
 * Valida las pestañas de distancia del formulario (cliente, pre-guardado):
 * DISTANCIAS LIBRES — etiqueta requerida y única (cualquier nombre que el
 * organizador escriba: "1 Milla", "2K", "6K"…); los km son OPCIONALES en
 * toda pestaña y, si vienen, cualquier valor positivo hasta la cota
 * anti-typo. Devuelve null si todo bien, o el mensaje de error.
 */
function distancesFormError(rows: DistanceTab[]): string | null {
  const seen = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const d = rows[i];
    const label = (d.label || "").trim();
    if (!label) {
      return `La distancia #${i + 1} necesita un nombre (ej. "21K" o "1 Milla")`;
    }
    const key = label.toUpperCase();
    if (seen.has(key)) {
      return `Hay distancias con nombre repetido: "${label}"`;
    }
    seen.add(key);
    const kmRaw = (d.km || "").trim();
    if (kmRaw !== "") {
      const km = parseFloat(kmRaw);
      if (
        !Number.isFinite(km) ||
        km <= 0 ||
        km > MAX_DISTANCE_KM_INPUT
      ) {
        return `"${label}": los kilómetros deben ser un número mayor a 0 (máx. ${MAX_DISTANCE_KM_INPUT})`;
      }
    }
    const cupo = parseInt(d.maxParticipants, 10);
    if (Number.isNaN(cupo) || cupo < 0) {
      return `"${label}": el cupo debe ser 0 (sin límite propio) o un número mayor a 0`;
    }
  }
  return null;
}

/**
 * DISCAPACIDAD (Task B) — garantiza la fila Discapacidad en cada pestaña que
 * tiene la categoría habilitada. Devuelve el mismo array si nada falta.
 * Pura (sin estado): se usa al cargar el formulario de edición, al activar el
 * toggle y al aplicar presets/plantillas (que reemplazan las filas de la
 * pestaña activa). Nunca toca las otras pestañas.
 */
export function withGuaranteedDiscapacidadRows(
  rows: CategoryRow[],
  dists: Array<{ key: string; discapacidad?: boolean; price?: string | number }>
): CategoryRow[] {
  const missing = dists.filter(
    (d) =>
      d.discapacidad === true &&
      !rows.some(
        (r) =>
          (r.distanceKey || "") === d.key && isDiscapacidadCategory(r)
      )
  );
  if (missing.length === 0) return rows;
  return [
    ...rows,
    ...missing.map((d) => ({
      ...defaultDiscapacidadRow(d.price ?? 0),
      distanceKm: "",
      bibStart: "",
      bibEnd: "",
      distanceKey: d.key,
    })),
  ];
}

// ============================================================
// Helper: Generate categories by interval
// ============================================================

function generateCategories(interval: 5 | 10, basePrice: number): CategoryRow[] {
  const categories: CategoryRow[] = [];

  if (interval === 5) {
    // 18-24, 25-29, 30-34, 35-39, 40-44, 45-49, 50-54, 55-59, 60+
    const ranges = [
      { min: 18, max: 24 },
      { min: 25, max: 29 },
      { min: 30, max: 34 },
      { min: 35, max: 39 },
      { min: 40, max: 44 },
      { min: 45, max: 49 },
      { min: 50, max: 54 },
      { min: 55, max: 59 },
      { min: 60, max: 99 },
    ];

    for (const range of ranges) {
      const label = range.max === 99 ? `${range.min}+` : `${range.min}-${range.max}`;
      categories.push({
        name: `${label} M`,
        minAge: range.min,
        maxAge: range.max,
        gender: "M",
        distanceKm: "",
        price: String(basePrice),
        bibStart: "",
        bibEnd: "",
      });
      categories.push({
        name: `${label} F`,
        minAge: range.min,
        maxAge: range.max,
        gender: "F",
        distanceKm: "",
        price: String(basePrice),
        bibStart: "",
        bibEnd: "",
      });
    }
  } else {
    // 18-29, 30-39, 40-49, 50-59, 60+
    const ranges = [
      { min: 18, max: 29 },
      { min: 30, max: 39 },
      { min: 40, max: 49 },
      { min: 50, max: 59 },
      { min: 60, max: 99 },
    ];

    for (const range of ranges) {
      const label = range.max === 99 ? `${range.min}+` : `${range.min}-${range.max}`;
      categories.push({
        name: `${label} M`,
        minAge: range.min,
        maxAge: range.max,
        gender: "M",
        distanceKm: "",
        price: String(basePrice),
        bibStart: "",
        bibEnd: "",
      });
      categories.push({
        name: `${label} F`,
        minAge: range.min,
        maxAge: range.max,
        gender: "F",
        distanceKm: "",
        price: String(basePrice),
        bibStart: "",
        bibEnd: "",
      });
    }
  }

  return categories;
}

/**
 * Extrae un rango de edad de un texto ("15-18" → 15/18, "19+" → 19/99).
 * YA NO se usa para sincronizar la columna Edad con el Nombre: la tabla es
 * 100 % editable y las edades son campos independientes que el organizador
 * escribe libremente. Se conserva como utilidad de parsing (importable).
 */
export function parseAgeRangeFromName(
  name: string
): { min: number; max: number } | null {
  if (!name) return null;
  // Rango cerrado "min-max" (con exclusión de sufijos tipo K de kilómetros)
  const range = name.match(/(\d{1,3})\s*[-–—]\s*(\d{1,3})(?![\d.]*\s*[kK])/);
  if (range) {
    const min = parseInt(range[1], 10);
    const max = parseInt(range[2], 10);
    if (
      Number.isFinite(min) &&
      Number.isFinite(max) &&
      min >= 0 &&
      min <= 120 &&
      max <= 120 &&
      min <= max
    ) {
      return { min, max };
    }
    return null;
  }
  // Edad abierta "min+"
  const open = name.match(/(\d{1,3})\s*\+/);
  if (open) {
    const min = parseInt(open[1], 10);
    if (Number.isFinite(min) && min >= 0 && min <= 120) {
      return { min, max: 99 };
    }
  }
  return null;
}

// ============================================================
// Main Component
// ============================================================

export default function EventFormPage({
  mode,
  eventId,
  initialData,
  initialCategories,
  initialDistances,
}: EventFormPageProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [formData, setFormData] = useState<EventFormData>(() => {
    const base = { ...defaultFormData, ...initialData };
    // Tipo de prenda consolidado (Módulo 6): maillot si el evento lo marca
    // (includesJersey/hasJerseyGuide), franela si el kit tiene opción distinta
    // de "Sin prenda", ninguna en caso contrario — un solo bloque de prenda.
    const kitGarment: EventFormData["kitGarment"] = base.includesJersey
      ? "maillot"
      : base.hasShirtOption !== "NONE"
        ? "franela"
        : "ninguna";
    // Selección manual de métodos/pasarelas de pago (sección 3):
    //  - CREAR: arranca SIN nada marcado — nada se activa automáticamente;
    //    el organizador elige solo lo que aplica a ESTE evento.
    //  - EDITAR evento legado sin selección guardada: se prellena con TODOS
    //    porque ese es el estado efectivo actual del público (ve el catálogo
    //    completo); al guardar queda explícito lo que el organizador deje.
    //  - EDITAR con selección guardada: exactamente la guardada.
    const storedMethods = parsePaymentMethodsEnabled(base.paymentMethodsEnabled);
    const paymentMethodsEnabled =
      mode === "edit" && storedMethods.length === 0
        ? normalizePaymentMethodsEnabled([...ENABLED_PAYMENT_METHOD_IDS])
        : normalizePaymentMethodsEnabled(storedMethods);
    return {
      ...base,
      kitGarment,
      paymentMethodsEnabled,
      // Tallas habilitadas del evento: se respeta el valor guardado TAL
      // CUAL — "" (legado sin configuración) NO se prellena con el catálogo
      // porque el fallback clásico depende del tipo de prenda (franela
      // XS–XXL / maillot XS–3XL); fijar tallas aquí sería UNA decisión del
      // organizador, no un autollenado silencioso.
      shirtSizesEnabled: String(base.shirtSizesEnabled || ""),
    };
  });
  const [categories, setCategories] = useState<CategoryRow[]>(
    () => withGuaranteedDiscapacidadRows(initialCategories || [], initialDistances || [])
  );

  // ── Pestañas de distancia (módulo definitivo) ──
  // En edición la key de cada pestaña es su ID real de BD; al crear se usan
  // keys temporales (d1, d2…) que se resuelven a IDs al guardar.
  const [distances, setDistances] = useState<DistanceTab[]>(
    (initialDistances || []).map(({ sortOrder: _so, ...d }) => ({
      ...d,
      discapacidad: d.discapacidad === true,
    }))
  );
  const [activeDistanceKey, setActiveDistanceKey] = useState<string>(
    (initialDistances && initialDistances[0]?.key) || ""
  );
  // Pestaña activa del módulo de categorías ("" = General/sin distancia)
  const [activeCatKey, setActiveCatKey] = useState<string>(
    (initialDistances && initialDistances[0]?.key) || ""
  );
  // Distancias eliminadas con ID real (se envían en deleteIds al guardar;
  // el servidor se niega a borrar las que tengan inscripciones)
  const [deletedDistanceIds, setDeletedDistanceIds] = useState<string[]>([]);
  const distCounter = useRef(0);

  const [saving, setSaving] = useState(false);

  // Category system state
  const [selectedPresetId, setSelectedPresetId] = useState<string>("");
  const [showSpecialCategoryForm, setShowSpecialCategoryForm] = useState(false);
  // Orden manual: drag & drop y botones ↑/↓ sobre la tabla de categorías
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [orderSaving, setOrderSaving] = useState(false);
  // Auto-scroll del contenedor de la tabla durante el DRAG: con la tabla más
  // alta que max-h-[70vh], arrastrar una fila hacia un hueco fuera del área
  // visible exige desplazar el scroll sin soltar. El navegador no lo hace
  // fiable por sí solo, así que mientras hay una fila agarrada seguimos al
  // puntero (dragover global) y acercamos el borde superior/inferior del
  // contenedor con un bucle rAF. Solo corre durante el drag.
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (dragIndex === null) return;
    let raf = 0;
    let lastClientY: number | null = null;
    const onDragOver = (e: DragEvent) => {
      lastClientY = e.clientY;
    };
    const tick = () => {
      const el = tableScrollRef.current;
      if (el && lastClientY != null) {
        const rect = el.getBoundingClientRect();
        const EDGE = 48;
        if (lastClientY < rect.top + EDGE) {
          el.scrollTop -= Math.max(
            2,
            Math.ceil((rect.top + EDGE - lastClientY) / 4)
          );
        } else if (lastClientY > rect.bottom - EDGE) {
          el.scrollTop += Math.max(
            2,
            Math.ceil((lastClientY - (rect.bottom - EDGE)) / 4)
          );
        }
      }
      raf = requestAnimationFrame(tick);
    };
    document.addEventListener("dragover", onDragOver);
    raf = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener("dragover", onDragOver);
      cancelAnimationFrame(raf);
    };
  }, [dragIndex]);
  // Asignación automática de dorsales UNIFICADA (bloques limpios): el
  // TAMAÑO DE CAJA de entrega (100 → 1–99, 100–199…; 150 → 1–149,
  // 150–299…) ES el tamaño del bloque de cada categoría, el dorsal inicial
  // es "Empezar en", y un clic reparte bloques alineados a cajas en el
  // orden ACTUAL de la tabla — cada categoría vive en UNA sola caja.
  const [bibBoxCustomMode, setBibBoxCustomMode] = useState(false);
  const [bibStartFrom, setBibStartFrom] = useState<string>("1");
  // ── ENVIAR EL LOTE A UNA CAJA CONCRETA ──
  // Número de caja (según los cortes Desde–Hasta definidos abajo) al que el
  // organizador quiere mandar el lote de la pestaña activa al asignar
  // bloques: unos pocos dorsales de Silla de Ruedas en la ÚLTIMA caja
  // (compartida con otros) o la Caminata 5K en su caja EXCLUSIVA. Vacío =
  // comportamiento previo (bloques desde "Empezar en").
  const [bibTargetBox, setBibTargetBox] = useState<string>("");
  const bibTargetBoxNum = parseInt(bibTargetBox, 10);
  const bibTargetBoxActive =
    Number.isFinite(bibTargetBoxNum) && bibTargetBoxNum >= 1;
  // ── VISTA DE CORTES POR MODALIDAD ──
  // "all" = todas las cajas del evento; "tab" = solo las cajas que tocan los
  // tramos de la pestaña activa (al cambiar de pestaña la vista la sigue:
  // Carrera 10K muestra sus cajas, Caminata 5K las suyas y 10K Silla de
  // Ruedas las suyas — sin borrar ni renumerar nada: los ordinales siguen
  // siendo los del evento completo).
  const [boxViewScope, setBoxViewScope] = useState<"all" | "tab">("all");

  // ── DISPOSICIÓN DE LOS LOTES: ocupación real de dorsales del evento ──
  // taken = todos los números ya tomados (asignados al aprobar + reservados
  // manualmente); reserved = los tomados por inscripciones aún PENDIENTES.
  // La lista viene de la API ligera bib-summary y alimenta la barra de
  // ocupación por bloque bajo la tabla de categorías.
  const [bibTaken, setBibTaken] = useState<number[]>([]);
  const [bibReserved, setBibReserved] = useState<number[]>([]);

  useEffect(() => {
    if (!eventId) {
      setBibTaken([]);
      setBibReserved([]);
      return;
    }
    let alive = true;
    fetch(`/api/admin/events/${eventId}/bib-summary`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { taken?: number[]; reserved?: number[] } | null) => {
        if (alive && j) {
          setBibTaken(j.taken || []);
          setBibReserved(j.reserved || []);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [eventId]);

  // Tramos correlativos configurados en la tabla (en vivo): filas con rango
  // completo Desde–Hasta — cada categoría tiene su PROPIO tramo exclusivo
  // (el motor toma el primer número libre DENTRO de ese tramo al aprobar).
  // Ordenados por número inicial — alimenta el mapa visual.
  const bibBlocks = useMemo(() => {
    interface BibBlock {
      label: string | null; // nombre de la categoría dueña del tramo
      start: number;
      end: number;
      distanceKey: string;
    }
    const blocks: BibBlock[] = [];
    for (const c of categories) {
      const s = parseInt(c.bibStart, 10);
      const e = parseInt(c.bibEnd, 10);
      if (!Number.isFinite(s) || !Number.isFinite(e) || s < 1 || e < s) continue;
      blocks.push({
        label: c.name || "(sin nombre)",
        start: s,
        end: e,
        distanceKey: c.distanceKey || "",
      });
    }
    return blocks.sort((a, b) => a.start - b.start);
  }, [categories]);

  // Tamaño de caja efectivo del bloque (el de la pestaña de su primera fila,
  // o el global del evento) — para la etiqueta "Caja X–Y" del mapa.
  const bibBlockBoxSize = (distanceKey: string): number =>
    parseInt(
      distances.find((d) => d.key === distanceKey)?.bibBlockSize || "",
      10
    ) || parseInt(formData.bibBoxSize, 10) || 100;

  // ── Tamaño de bloque/lote de dorsales POR PESTAÑA (Dorsales y Cajas) ──
  // Cada distancia (10K, 5K, caminata recreativa…) puede usar su PROPIO
  // tamaño (10, 20, 100, 150, 200, 300 o el número libre que escriba el
  // organizador); las pestañas sin tamaño propio heredan el tamaño general
  // del evento (Event.bibBoxSize). La pestaña "General (sin distancia)"
  // edita directamente el tamaño global.
  const BIB_BLOCK_PRESETS = ["10", "20", "100", "150", "200", "300"];
  const activeBibTab =
    distances.find((d) => d.key === activeCatKey) || null; // null = General
  const globalBibSize = parseInt(formData.bibBoxSize, 10) || 100;
  const activeBibSize = activeBibTab
    ? parseInt(activeBibTab.bibBlockSize, 10) || globalBibSize
    : globalBibSize;
  const activeBibSizeIsPreset = BIB_BLOCK_PRESETS.includes(String(activeBibSize));

  // ── CORTES DE CAJA definidos por el organizador (Desde/Hasta por caja) ──
  // Cada caja física va de un número a otro (Caja 1: 1–150, Caja 2:
  // 151–300…) con tamaños LIBRES y sin topes rígidos: al aprobar, la caja
  // se resuelve por el corte donde caiga el dorsal asignado — las
  // categorías/géneros se mezclan dentro de la caja y una categoría puede
  // cruzar de una caja a la siguiente. Son del EVENTO completo (la
  // numeración de dorsales es global, no por pestaña). El borrador guarda
  // los números como TEXTO para no pisar al organizador mientras escribe;
  // solo las filas completas (start ≥ 1 y end ≥ start) se serializan a
  // formData.bibBoxCuts y viajan al guardado.
  const eventBoxCuts = parseBibBoxCuts(formData.bibBoxCuts); // cortes válidos (fuente de verdad del flujo)
  // Resolución EN VIVO de la caja destino escrita en "Enviar a caja N°":
  // ordinal real según los cortes (el listado es DENSO: caja = posición),
  // con aviso si aún no hay cortes o si la caja pedida pasa de la última.
  const bibTargetBoxResolved = (() => {
    if (!bibTargetBoxActive) return null;
    if (eventBoxCuts.length === 0) {
      return { kind: "nocuts" as const };
    }
    if (bibTargetBoxNum > eventBoxCuts.length) {
      return {
        kind: "clamp" as const,
        ordinal: eventBoxCuts.length,
        start: eventBoxCuts[eventBoxCuts.length - 1].start,
        end: eventBoxCuts[eventBoxCuts.length - 1].end,
      };
    }
    const box = eventBoxCuts[bibTargetBoxNum - 1];
    return {
      kind: "ok" as const,
      ordinal: bibTargetBoxNum,
      start: box.start,
      end: box.end,
    };
  })();
  type BoxCutDraft = { start: string; end: string };
  const [boxCutsDraft, setBoxCutsDraft] = useState<BoxCutDraft[]>(() =>
    parseBibBoxCuts(initialData?.bibBoxCuts).map((c) => ({
      start: String(c.start),
      end: String(c.end),
    }))
  );
  const syncBoxCuts = (rows: BoxCutDraft[]) => {
    setBoxCutsDraft(rows);
    updateField(
      "bibBoxCuts",
      serializeBibBoxCuts(
        rows.map((r) => ({
          start: parseInt(r.start, 10),
          end: parseInt(r.end, 10),
        }))
      )
    );
  };
  const handleUpdateBoxCut = (i: number, field: "start" | "end", raw: string) => {
    const next = boxCutsDraft.map((r, idx) =>
      idx === i ? { ...r, [field]: raw.replace(/\D/g, "") } : r
    );
    syncBoxCuts(next);
  };
  const handleAddBoxCut = () => {
    const lastEnd = boxCutsDraft.reduce((acc, r) => {
      const n = parseInt(r.end, 10);
      return Number.isFinite(n) && n > acc ? n : acc;
    }, 0);
    syncBoxCuts([
      ...boxCutsDraft,
      { start: String(lastEnd + 1), end: String(lastEnd + 1) },
    ]);
  };
  const handleRemoveBoxCut = (i: number) => {
    syncBoxCuts(boxCutsDraft.filter((_, idx) => idx !== i));
  };
  // ── GENERADOR AUTOMÁTICO DE CAJAS — INDEPENDIENTE ──
  // Genera TODAS las cajas correlativas (Caja 1, Caja 2, Caja 3…) con el
  // TAMAÑO por caja, el NÚMERO INICIAL y la CANTIDAD que el organizador
  // escriba: sin topes rígidos de cantidad y sin amarre a los lotes de
  // categorías de arriba (los tramos de la tabla reparten las categorías;
  // los cortes de aquí abajo reparten las cajas físicas — dos cosas
  // separadas). Caja N = inicio + (N−1)·tamaño … inicio + N·tamaño − 1,
  // correlativas sin huecos. Al aprobar, la caja sigue resolviéndose por el
  // corte donde caiga el dorsal asignado. La cantidad solo lleva un guardia
  // técnico anti-congelamiento del editor (1000 filas renderizadas).
  // DOS MODOS: "Reemplazar todas" (regenera el listado completo) y "Añadir
  // a partir de la caja N" — conserva las cajas 1…N−1 ya usadas por la
  // modalidad principal (ej. Carrera 10K en Cajas 1–10) y coloca los
  // bloques nuevos (Caminata 5K, Silla de ruedas) en la caja que el
  // organizador indique (Caja 11, Caja 12…), SIN pisar lo anterior.
  const [boxGenSize, setBoxGenSize] = useState<string>(() =>
    String(globalBibSize > 0 ? globalBibSize : 100)
  );
  const [boxGenStart, setBoxGenStart] = useState("1");
  // Valor SUGERIDO inicial (editable — no es amarre): cajas suficientes para
  // alcanzar el dorsal más alto escrito en la tabla; si no hay tramos, 1.
  const [boxGenCount, setBoxGenCount] = useState<string>(() => {
    const size = globalBibSize > 0 ? globalBibSize : 100;
    const maxEnd = Math.max(
      0,
      ...categories.map((c) => parseInt(c.bibEnd, 10) || 0)
    );
    return String(maxEnd > 0 ? Math.max(1, Math.ceil(maxEnd / size)) : 1);
  });
  const [boxGenMode, setBoxGenMode] = useState<"replace" | "append">(
    "replace"
  );
  const [boxGenFrom, setBoxGenFrom] = useState<string>("");
  const handleBoxGenMode = (v: string) => {
    const mode = v === "append" ? "append" : "replace";
    setBoxGenMode(mode);
    // Sugerencia al entrar al modo: la siguiente caja libre del listado
    // (ej. 10 cajas ya usadas por el 10K → añadir desde la Caja 11).
    if (mode === "append") setBoxGenFrom(String(boxCutsDraft.length + 1));
  };
  const boxGenSizeNum = parseInt(boxGenSize, 10);
  const boxGenStartNum = parseInt(boxGenStart, 10);
  const boxGenCountNum = parseInt(boxGenCount, 10);
  const boxGenFromNum = parseInt(boxGenFrom, 10);
  const boxGenInvalid =
    !Number.isFinite(boxGenSizeNum) ||
    !Number.isFinite(boxGenStartNum) ||
    !Number.isFinite(boxGenCountNum) ||
    boxGenSizeNum < 1 ||
    boxGenStartNum < 1 ||
    boxGenCountNum < 1 ||
    (boxGenMode === "append" &&
      (!Number.isFinite(boxGenFromNum) || boxGenFromNum < 1));
  const boxGenTooMany = !boxGenInvalid && boxGenCountNum > 1000;
  // Vista previa de las cajas NUEVAS con su ordinal real de llegada (al
  // añadir desde la Caja 11, la primera nueva SE llama Caja 11).
  const boxGenRangesLabel = (fromOrdinal: number, count: number) =>
    Array.from(
      { length: Math.min(count, 4) },
      (_, i) =>
        `Caja ${fromOrdinal + i}: ${boxGenStartNum + i * boxGenSizeNum}–${
          boxGenStartNum + (i + 1) * boxGenSizeNum - 1
        }`
    ).join(" · ") + (count > 4 ? ` · … (${count} cajas)` : "");
  // Posición EFECTIVA al añadir: el listado es DENSO (caja = posición en la
  // lista), así que pedir Caja 15 con solo 10 definidas empieza en la
  // Caja 11 — jamás deja huecos sin definir.
  const boxGenEffPos =
    boxGenMode === "append" && Number.isFinite(boxGenFromNum)
      ? Math.min(Math.max(1, boxGenFromNum), boxCutsDraft.length + 1)
      : 1;
  const boxGenKeptCount = Math.max(0, boxGenEffPos - 1);
  const boxGenLastKeptEnd =
    boxGenKeptCount > 0
      ? parseInt(boxCutsDraft[boxGenKeptCount - 1]?.end || "", 10)
      : NaN;
  const boxGenPreview =
    boxGenInvalid || boxGenTooMany
      ? ""
      : boxGenMode === "append"
        ? [
            boxGenKeptCount > 0
              ? `conservas las cajas 1–${boxGenKeptCount}`
              : "",
            `las nuevas desde la Caja ${boxGenEffPos}: ${boxGenRangesLabel(
              boxGenEffPos,
              boxGenCountNum
            )}`,
            boxGenEffPos <= boxCutsDraft.length
              ? `(reemplaza las cajas ${boxGenEffPos}–${boxCutsDraft.length} existentes)`
              : "",
            boxGenKeptCount > 0 &&
            Number.isFinite(boxGenLastKeptEnd) &&
            boxGenStartNum !== boxGenLastKeptEnd + 1
              ? `para dorsales consecutivos tras la última conservada (termina en ${boxGenLastKeptEnd}), el número inicial sugerido es ${boxGenLastKeptEnd + 1}`
              : "",
          ]
            .filter(Boolean)
            .join(" · ")
        : boxGenRangesLabel(1, boxGenCountNum);
  const handleGenerateBoxes = () => {
    if (boxGenInvalid || boxGenTooMany) return;
    const newRows = Array.from({ length: boxGenCountNum }, (_, i) => ({
      start: String(boxGenStartNum + i * boxGenSizeNum),
      end: String(boxGenStartNum + (i + 1) * boxGenSizeNum - 1),
    }));
    if (boxGenMode === "append") {
      // CONSERVA las cajas anteriores a la posición indicada (los cortes ya
      // usados por la modalidad principal quedan INTACTOS) y coloca las
      // nuevas desde ahí; las que hubiese desde esa posición en adelante se
      // reemplazan (listado denso: caja = posición).
      syncBoxCuts([...boxCutsDraft.slice(0, boxGenEffPos - 1), ...newRows]);
      return;
    }
    syncBoxCuts(newRows);
  };

  // ── RESUMEN DE DISTRIBUCIÓN POR CAJA (SOLO CONSULTA) ──
  // Derivación PURA de los cortes válidos + los tramos Desde–Hasta de la
  // tabla de categorías: por caja, su rango, cuántos números tiene, qué
  // tramos caen en ella (avisando el cruce cuando un lote toca varias
  // cajas) y cuántos números del corte quedan sin lote. NO alimenta la
  // asignación automática, la resolución de caja por dorsal ni nada más —
  // es una vista de lectura que se actualiza al editar los cortes.
  const boxCutsTramos = categories.flatMap((c) => {
    const s = parseInt(c.bibStart, 10);
    const e = parseInt(c.bibEnd, 10);
    if (!Number.isFinite(s) || !Number.isFinite(e) || s < 1 || e < s) {
      return [];
    }
    const dist = distances.find((d) => d.key === (c.distanceKey || ""));
    const parts = [
      ...(dist ? [dist.label] : []),
      c.name,
      c.gender && c.gender.toUpperCase() !== "MIXTO" ? c.gender : "",
      ...(String(c.modality || "").toUpperCase() === "DUPLA" ? ["Dupla"] : []),
    ].filter(Boolean);
    return [{ label: parts.join(" · "), start: s, end: e }];
  });
  const boxCutsSummary = bibBoxCajasSummary(eventBoxCuts, boxCutsTramos);
  const boxCutsTramosFuera = boxCutsTramos.filter(
    (t) => bibBoxCutsRangeLabel(eventBoxCuts, t.start, t.end) === null
  );
  const boxCutsCatsSinTramo = categories.filter((c) => {
    const s = parseInt(c.bibStart, 10);
    const e = parseInt(c.bibEnd, 10);
    return !(Number.isFinite(s) && Number.isFinite(e) && s >= 1 && e >= s);
  }).length;

  // ── CAJAS POR MODALIDAD (pestaña) ──
  // Cada tramo válido sabe a qué pestaña pertenece (distanceKey); con eso se
  // calcula qué CAJAS físicas toca cada modalidad: al entrar a Carrera 10K
  // se listan las cajas del 10K, al pasar a Caminata 5K las de la caminata y
  // al entrar a 10K Silla de Ruedas las suyas — y cada fila de corte lleva
  // chips de las modalidades que comparten la caja (con la pestaña activa
  // resaltada). SOLO LECTURA sobre datos existentes: no altera cortes,
  // tramos, la resolución de caja al aprobar ni los ordinales.
  const tramosWithKey = categories.flatMap((c) => {
    const s = parseInt(c.bibStart, 10);
    const e = parseInt(c.bibEnd, 10);
    if (!Number.isFinite(s) || !Number.isFinite(e) || s < 1 || e < s) {
      return [];
    }
    return [{ distanceKey: c.distanceKey || "", start: s, end: e }];
  });
  /** Pestañas (distanceKey, sin repetir) cuyos tramos tocan el rango dado */
  const tabsInCut = (s: number, e: number): string[] => {
    const keys: string[] = [];
    for (const t of tramosWithKey) {
      if (t.start <= e && t.end >= s && !keys.includes(t.distanceKey)) {
        keys.push(t.distanceKey);
      }
    }
    return keys;
  };
  /** ¿El rango dado toca algún tramo de la pestaña indicada? */
  const cutBelongsToTab = (s: number, e: number, tabKey: string): boolean =>
    tramosWithKey.some(
      (t) => t.distanceKey === tabKey && t.start <= e && t.end >= s
    );
  /** Etiqueta corta de una pestaña para los chips de modalidad */
  const tabLabelForKey = (key: string): string =>
    key === ""
      ? "General"
      : distances.find((d) => d.key === key)?.label || "Otra distancia";
  /** Cajas (filas válidas del borrador) que tocan los tramos de la pestaña activa */
  const activeTabCutCount = boxCutsDraft.filter((r) => {
    const s = parseInt(r.start, 10);
    const e = parseInt(r.end, 10);
    return (
      Number.isFinite(s) &&
      Number.isFinite(e) &&
      s >= 1 &&
      e >= s &&
      cutBelongsToTab(s, e, activeCatKey)
    );
  }).length;
  // Filas del borrador a LISTAR según la vista: en "tab" solo las que tocan
  // la pestaña activa (los ordinales conservan su posición global real).
  const boxCutsShown = boxCutsDraft
    .map((cut, i) => ({ cut, i }))
    .filter(({ cut }) => {
      if (boxViewScope !== "tab") return true;
      const s = parseInt(cut.start, 10);
      const e = parseInt(cut.end, 10);
      return (
        Number.isFinite(s) &&
        Number.isFinite(e) &&
        s >= 1 &&
        e >= s &&
        cutBelongsToTab(s, e, activeCatKey)
      );
    });
  // Resumen por caja filtrado con la misma regla (solo vista).
  const boxCutsSummaryShown =
    boxViewScope === "tab"
      ? boxCutsSummary.filter((d) =>
          cutBelongsToTab(d.start, d.end, activeCatKey)
        )
      : boxCutsSummary;

  // ── Plantillas personalizadas guardadas (biblioteca reutilizable) ──
  // Se cargan una vez al montar; están disponibles para CUALQUIER evento o
  // distancia. Aplicarlas SOLO escribe la pestaña activa (aislamiento).
  const [savedTemplates, setSavedTemplates] = useState<SavedTemplate[]>([]);
  const [showTplSaveForm, setShowTplSaveForm] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplSaving, setTplSaving] = useState(false);
  const [newSpecialCat, setNewSpecialCat] = useState<Omit<CategoryRow, "id">>({
    name: "",
    gender: "MIXTO",
    minAge: 0,
    maxAge: 99,
    distanceKm: "",
    price: "0",
    bibStart: "",
    bibEnd: "",
  });

  // ── Tasas BCV (moneda USD/EUR/COP → Bolívares) ──
  // Se leen del servidor (tabla BcvRate: actualización diaria automática +
  // respaldo manual del admin). priceBs puede calcularse con un clic.
  const [bcvRates, setBcvRates] = useState<{
    USD: { rate: number; source: string; fetchedAt: string } | null;
    EUR: { rate: number; source: string; fetchedAt: string } | null;
    COP: { rate: number; source: string; fetchedAt: string } | null;
  }>({ USD: null, EUR: null, COP: null });
  const [bcvLoading, setBcvLoading] = useState(true);
  const [bcvRefreshing, setBcvRefreshing] = useState(false);
  const [manualUsd, setManualUsd] = useState("");
  const [manualEur, setManualEur] = useState("");
  const [manualCop, setManualCop] = useState("");

  const loadBcvRates = async () => {
    try {
      const res = await fetch("/api/admin/bcv-rates", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setBcvRates({
          USD: data?.rates?.USD || null,
          EUR: data?.rates?.EUR || null,
          COP: data?.rates?.COP || null,
        });
      }
    } catch {
      // silencioso: la tarjeta muestra "no disponible"
    } finally {
      setBcvLoading(false);
    }
  };

  useEffect(() => {
    loadBcvRates();
  }, []);

  /** Tasa BCV efectiva para una moneda ('' = la del evento) */
  const rateForCurrency = (cur: string): number | null => {
    const c = (cur || "").toUpperCase();
    if (c === "EUR") return bcvRates.EUR?.rate ?? null;
    if (c === "USD") return bcvRates.USD?.rate ?? null;
    if (c === "COP") return bcvRates.COP?.rate ?? null;
    // hereda: moneda efectiva del evento
    const eff = formData.currency === "EUR" ? "EUR" : formData.currency === "COP" ? "COP" : "USD";
    return eff === "EUR"
      ? bcvRates.EUR?.rate ?? null
      : eff === "COP"
        ? bcvRates.COP?.rate ?? null
        : bcvRates.USD?.rate ?? null;
  };

  /** Etiqueta corta de la moneda efectiva del evento o de la pestaña */
  const currencyLabelFor = (cur: string): string => {
    const c = (cur || "").toUpperCase();
    if (c === "EUR" || c === "USD" || c === "COP") return c;
    return formData.currency === "EUR" ? "EUR" : formData.currency === "COP" ? "COP" : "USD";
  };

  /** Fija la tasa a mano (respaldo) o refuerza desde las fuentes externas */
  const saveManualRate = async (currency: "USD" | "EUR" | "COP", rate: string) => {
    const value = parseFloat(rate);
    if (!Number.isFinite(value) || value <= 0) {
      toast({ title: "Tasa inválida", description: "Escribe un número mayor que 0", variant: "destructive" });
      return;
    }
    try {
      const res = await fetch("/api/admin/bcv-rates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currency, rate: value }),
      });
      if (!res.ok) throw new Error();
      toast({ title: `Tasa ${currency} guardada`, description: `Bs. ${value} por ${currency} (respaldo manual)` });
      await loadBcvRates();
    } catch {
      toast({ title: "No se pudo guardar la tasa", variant: "destructive" });
    }
  };

  const refreshRatesNow = async () => {
    setBcvRefreshing(true);
    try {
      const res = await fetch("/api/admin/bcv-rates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refresh", force: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) throw new Error();
      toast({
        title: "Tasas actualizadas",
        description: `Fuentes oficiales consultadas: ${((data.updated || []) as string[]).join(", ") || "sin cambios"}`,
      });
      await loadBcvRates();
    } catch {
      toast({ title: "No se pudieron actualizar las tasas", description: "Se conservan las guardadas.", variant: "destructive" });
    } finally {
      setBcvRefreshing(false);
    }
  };

  /** Precio × tasa BCV → Bs (2 decimales); null si no hay tasa */
  const calcBs = (amount: string | number, currency: string): number | null => {
    const a = parseFloat(String(amount));
    const rate = rateForCurrency(currency);
    if (!Number.isFinite(a) || a <= 0 || rate == null || rate <= 0) return null;
    return Math.round(a * rate * 100) / 100;
  };

  // ── AUTO-RELLENO del «Precio Bs (referencia)» con la tasa BCV del día ──
  // Se rellena SOLO cuando el organizador no ha escrito un valor propio:
  // campo vacío/0 o el último valor lo puso este auto (ref). Si el organizador
  // escribe un valor manual, se RESPETA y no se pisa (puede borrarlo o
  // dejarlo en 0 para volver al cálculo automático).
  // La web pública calcula SIEMPRE el ≈ Bs con la tasa vigente de la API
  // (se actualiza sola a diario) — este campo es una referencia/respaldo.
  const priceBsAutoRef = useRef(true);
  useEffect(() => {
    const bs = calcBs(formData.price, formData.currency);
    if (bs == null) return;
    const cur = parseFloat(formData.priceBs || "0") || 0;
    if (priceBsAutoRef.current || cur <= 0) {
      if (cur !== bs) updateField("priceBs", String(bs));
      priceBsAutoRef.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.price, formData.currency, bcvRates]);

  // ── Helpers de pestañas (distancias) ──

  /** Filas de categorías visibles para la pestaña activa ("" = general) */
  const visibleCategories = useMemo(
    () => categories.filter((c) => (c.distanceKey || "") === activeCatKey),
    [categories, activeCatKey]
  );

  /** Mapa índice-visible → índice en el array completo (para editar/mover) */
  const visibleToFullIndex = useMemo(() => {
    const map: number[] = [];
    categories.forEach((c, i) => {
      if ((c.distanceKey || "") === activeCatKey) map.push(i);
    });
    return map;
  }, [categories, activeCatKey]);

  const fullIndexOfVisible = (vIdx: number): number => {
    const full = visibleToFullIndex[vIdx];
    return full == null ? -1 : full;
  };

  /** Cupo restante en vivo de una pestaña (solo datos cargados en el form) */
  const distanceRemaining = (d: DistanceTab): number | null => {
    const max = parseInt(d.maxParticipants, 10);
    if (!Number.isFinite(max) || max <= 0) return null; // sin límite propio
    return Math.max(0, max - (d.taken || 0));
  };

  /**
   * CAMBIO DE PESTAÑA sincronizado con las cajas: al entrar a una modalidad
   * (Carrera 10K, Caminata 5K, 10K Silla de Ruedas…) la vista de "Cortes de
   * caja" pasa a mostrar LAS CAJAS DE ESA MODALIDAD (las que tocan sus
   * tramos). Si la pestaña aún no tiene tramos la vista se queda en
   * "Todas las cajas" para no mostrarse vacía de golpe — el botón
   * «Cajas de {pestaña}» sigue disponible para filtrar a mano. No muta
   * cortes, tramos ni la resolución de caja al aprobar: solo la vista.
   */
  const handleSelectCatTab = (key: string) => {
    setActiveCatKey(key);
    const hasOwnLots = categories.some((c) => {
      if ((c.distanceKey || "") !== key) return false;
      const s = parseInt(c.bibStart, 10);
      const e = parseInt(c.bibEnd, 10);
      return Number.isFinite(s) && Number.isFinite(e) && s >= 1 && e >= s;
    });
    setBoxViewScope(hasOwnLots ? "tab" : "all");
  };

  /** Agrega una pestaña de distancia nueva (key temporal estable) */
  const handleAddDistance = () => {
    distCounter.current += 1;
    const key = `d${Date.now()}_${distCounter.current}`;
    setDistances((prev) => [
      ...prev,
      {
        key,
        label: "",
        modalidad: "",
        km: "",
        isRecreativa: false,
        maxParticipants: "0",
        price: formData.price || "0",
        priceBs: formData.priceBs || "0",
        currency: "", // hereda la moneda del evento
        active: true,
        taken: 0,
        discapacidad: false,
        bibBlockSize: "", // hereda el tamaño general del evento
      },
    ]);
    setActiveDistanceKey(key);
    // Pestaña nueva sin tramos aún: la vista de cajas vuelve a "Todas".
    handleSelectCatTab(key);
  };

  /**
   * CONEXIÓN ARRIBA → TABLA (módulo 4): los valores base definidos en la
   * pestaña (Dist. KM y Precio) se arrastran a las categorías de ESA pestaña.
   * Solo llena celdas VACÍAS ("—" / ""): lo que el organizador escribió a mano
   * por fila nunca se sobrescribe. priceFallback = precio del evento cuando la
   * pestaña no tiene el suyo.
   */
  const inheritTabBaseIntoRows = (
    rows: CategoryRow[],
    tabKey: string,
    tabPriceOverride?: string
  ): CategoryRow[] => {
    const tab = distances.find((d) => d.key === tabKey);
    if (!tab) return rows;
    const tabKm = (tab.km || "").trim();
    const tabPrice =
      tabPriceOverride !== undefined
        ? tabPriceOverride
        : (tab.price || "").trim() || (formData.price || "").trim();
    return rows.map((r) => ({
      ...r,
      distanceKm: (r.distanceKm || "").trim() === "" ? tabKm : r.distanceKm,
      price:
        (r.price || "").trim() === "" && tabPrice !== "" ? tabPrice : r.price,
    }));
  };

  const handleUpdateDistance = (
    key: string,
    field: keyof DistanceTab,
    value: string | boolean | number
  ) => {
    setDistances((prev) =>
      prev.map((d) => (d.key === key ? { ...d, [field]: value } : d))
    );
    // CONEXIÓN EN VIVO: al escribir km / precio en la pestaña, las celdas
    // AÚN VACÍAS de sus categorías se llenan con ese valor (sin pisar nada).
    if (field === "km" || field === "price") {
      const v = String(value).trim();
      setCategories((prev) =>
        prev.map((c) => {
          if ((c.distanceKey || "") !== key) return c;
          if (field === "km" && (c.distanceKm || "").trim() === "" && v !== "") {
            return { ...c, distanceKm: v };
          }
          if (field === "price" && (c.price || "").trim() === "" && v !== "") {
            return { ...c, price: v };
          }
          return c;
        })
      );
    }
  };

  /**
   * Elimina una pestaña del formulario. Las categorías de esa pestaña
   * vuelven a GENERAL (""), igual que hace el servidor al borrar la
   * distancia (nunca se pierden). Si la pestaña existe en BD, su ID se
   * encola en deleteIds; el servidor SE NIEGA a borrar distancias con
   * inscripciones y las conserva (reporte keptWithRegistrations).
   */
  const handleRemoveDistance = (key: string) => {
    const tab = distances.find((d) => d.key === key);
    if (!tab) return;
    // Categorías de la pestaña → general
    setCategories((prev) =>
      prev.map((c) =>
        (c.distanceKey || "") === key ? { ...c, distanceKey: "" } : c
      )
    );
    if (tab.id) {
      setDeletedDistanceIds((prev) =>
        prev.includes(tab.id as string) ? prev : [...prev, tab.id as string]
      );
    }
    setDistances((prev) => prev.filter((d) => d.key !== key));
    if (activeDistanceKey === key) {
      const rest = distances.filter((d) => d.key !== key);
      setActiveDistanceKey(rest[0]?.key || "");
    }
    if (activeCatKey === key) {
      const rest = distances.filter((d) => d.key !== key);
      handleSelectCatTab(rest[0]?.key || "");
    }
    toast({
      title: "Distancia quitada",
      description: tab.taken > 0
        ? `"${tab.label}" tiene ${tab.taken} inscripción(es): el servidor la CONSERVARÁ (no se pierden registros). Sus categorías pasan a generales.`
        : `Sus categorías pasan a generales (sin pestaña).`,
    });
  };

  /** Reemplaza las filas de la pestaña activa (preserva las demás).
   *  CONEXIÓN: antes de escribir, las filas heredan Dist. KM y precio base
   *  definidos ARRIBA en la pestaña (solo celdas vacías — lo escrito a mano
   *  por fila nunca se pisa). */
  const replaceActiveCatRows = (rows: CategoryRow[]) => {
    setCategories((prev) => [
      ...prev.filter((c) => (c.distanceKey || "") !== activeCatKey),
      ...inheritTabBaseIntoRows(rows, activeCatKey).map((r) => ({
        ...r,
        distanceKey: activeCatKey,
      })),
    ]);
  };

  /**
   * Discapacidad (Task B): activa/desactiva la categoría en UNA pestaña.
   * Al activar, garantiza la fila "Discapacidad" (Mixto, 0–99, precio de la
   * pestaña, sin lote) en la tabla de esa pestaña — el organizador la edita,
   * clona para variantes M/F o cambia su precio. Al desactivar NO se borra nada:
   * las filas quedan (con su insignia) y el público deja de ver la casilla.
   */
  const handleToggleDiscapacidad = (key: string, enabled: boolean) => {
    setDistances((prev) =>
      prev.map((d) => (d.key === key ? { ...d, discapacidad: enabled } : d))
    );
    if (!enabled) {
      toast({
        title: "Categoría Discapacidad desactivada",
        description:
          "El público ya no verá la casilla en esta distancia. Las filas marcadas Discapacidad se conservan en la tabla (puedes borrarlas si quieres).",
      });
      return;
    }
    const tab = distances.find((d) => d.key === key);
    setCategories((prev) =>
      withGuaranteedDiscapacidadRows(prev, [
        { key, discapacidad: true, price: tab?.price ?? formData.price },
      ])
    );
    toast({
      title: "Categoría Discapacidad activada",
      description: `"${tab?.label || "Esta distancia"}" ya tiene la fila Discapacidad en su tabla de categorías. Edítala si quieres variantes M/F o un precio distinto.`,
    });
  };

  // Available presets based on selected sport type
  const availablePresets: CategoryPreset[] = useMemo(
    () => getCategoryPresets(formData.sportType),
    [formData.sportType]
  );

  // Available categories from the selected preset
  const availableCategories: CategoryOption[] = useMemo(() => {
    if (!selectedPresetId) return [];
    const preset = availablePresets.find((p) => p.id === selectedPresetId);
    return preset?.categories || [];
  }, [selectedPresetId, availablePresets]);

  // Load a preset's categories into the ACTIVE distance tab (o general).
  // CONEXIÓN: el precio base sale de la PESTAÑA activa si la tiene (si no,
  // del evento) y las filas vacías heredan km/precio de la pestaña.
  const handleLoadPreset = (presetId: string) => {
    const preset = availablePresets.find((p) => p.id === presetId);
    if (!preset) return;
    const activeTab0 = distances.find((d) => d.key === activeCatKey);
    const basePrice =
      parseFloat(
        (activeTab0?.price || "").trim() || (formData.price || "").trim()
      ) || 0;
    const rows: CategoryRow[] = preset.categories.map((c) => ({
      name: c.label,
      minAge: c.minAge,
      maxAge: c.maxAge,
      gender: c.gender || "MIXTO",
      distanceKm: "",
      price: String(basePrice),
      bibStart: "",
      bibEnd: "",
      distanceKey: activeCatKey,
    }));
    // Si la pestaña activa tiene Discapacidad activada, la plantilla del
    // deporte no la trae → se vuelve a garantizar la fila (Task B).
    const activeTab = distances.find((d) => d.key === activeCatKey);
    replaceActiveCatRows(
      activeTab?.discapacidad
        ? withGuaranteedDiscapacidadRows(rows, [
            { key: activeCatKey, discapacidad: true, price: activeTab.price ?? basePrice },
          ])
        : rows
    );
    toast({
      title: "Plantilla cargada",
      description: `${preset.label}: ${rows.length} categorías${
        distances.length > 0
          ? activeCatKey
            ? " en la pestaña " + (distances.find((d) => d.key === activeCatKey)?.label || "")
            : " (generales)"
          : ""
      }`,
    });
  };

  // Auto-generate slug from title
  useEffect(() => {
    if (mode === "create" && formData.title) {
      const slug = formData.title
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9\s-]/g, "")
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-")
        .trim();
      setFormData((prev) => ({ ...prev, slug }));
    }
  }, [mode, formData.title]);

  // Plantillas guardadas: se cargan una vez al montar (biblioteca global;
  // disponible para cualquier evento o distancia)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/category-templates");
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data?.templates)) {
          setSavedTemplates(data.templates);
        }
      } catch {
        // silencioso: el panel simplemente no muestra plantillas guardadas
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const updateField = (field: keyof EventFormData, value: string | boolean) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleGenerateCategories = (interval: 5 | 10) => {
    const activeTab0 = distances.find((d) => d.key === activeCatKey);
    const basePrice =
      parseFloat(
        (activeTab0?.price || "").trim() || (formData.price || "").trim()
      ) || 0;
    const generated = generateCategories(interval, basePrice);
    // Reemplaza SOLO las filas de la pestaña activa (las demás distancias
    // conservan sus categorías intactas)
    replaceActiveCatRows(generated);
    setFormData((prev) => ({
      ...prev,
      categoryInterval: String(interval),
    }));
    toast({
      title: "Categorías generadas",
      description: `Se generaron ${generated.length} categorías cada ${interval} años${
        distances.length > 0
          ? activeCatKey
            ? " en la pestaña " + (distances.find((d) => d.key === activeCatKey)?.label || "")
            : " (generales — no afectan a las pestañas de distancia)"
          : ""
      } — las demás pestañas conservan sus categorías.`,
    });
  };

  /**
   * Guarda las categorías de la PESTAÑA ACTIVA como plantilla reutilizable
   * (sin ids ni lotes de dorsales). Queda en la biblioteca global para
   * aplicarla en futuros eventos o distancias sin armarla desde cero.
   */
  const handleSaveTemplate = async () => {
    const name = tplName.trim();
    if (!name) {
      toast({ title: "Ponle un nombre a la plantilla", variant: "destructive" });
      return;
    }
    if (visibleCategories.length === 0) {
      toast({
        title: "La pestaña activa está vacía",
        description: "Agrega categorías antes de guardar la plantilla",
        variant: "destructive",
      });
      return;
    }
    setTplSaving(true);
    try {
      const rows: TemplateRow[] = visibleCategories.map((c) => ({
        name: c.name,
        minAge: c.minAge,
        maxAge: c.maxAge,
        gender: c.gender,
        distanceKm: c.distanceKm,
        price: c.price,
        modality: c.modality === "DUPLA" ? "DUPLA" : "INDIVIDUAL",
        ...(c.isDiscapacidad ? { isDiscapacidad: true } : {}),
      }));
      const res = await fetch("/api/admin/category-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, sportType: formData.sportType, rows }),
      });
      const data = await res.json();
      if (!res.ok || !data?.template) {
        throw new Error(data?.error || "No se pudo guardar la plantilla");
      }
      setSavedTemplates((prev) => [data.template as SavedTemplate, ...prev]);
      setShowTplSaveForm(false);
      setTplName("");
      toast({
        title: "Plantilla guardada",
        description: `"${data.template.name}" (${data.template.rowCount} categorías) lista para reutilizar en cualquier evento o distancia.`,
      });
    } catch (err) {
      toast({
        title: "No se pudo guardar la plantilla",
        description: err instanceof Error ? err.message : "Intenta de nuevo.",
        variant: "destructive",
      });
    } finally {
      setTplSaving(false);
    }
  };

  /**
   * Aplica una plantilla guardada a la PESTAÑA ACTIVA: reemplaza SUS filas
   * (las demás pestañas conservan las suyas — aislamiento por distancia).
   * CONEXIÓN: los valores base definidos ARRIBA en la pestaña (km/precio)
   * llenan las celdas que la plantilla deja vacías o en 0, y la modalidad
   * guardada (individual/dupla) viaja con cada fila. Sin lotes: el
   * organizador los reparte después con "Dorsales y Cajas".
   */
  const handleLoadTemplate = (tpl: SavedTemplate) => {
    const activeTab0 = distances.find((d) => d.key === activeCatKey);
    const tabPrice =
      (activeTab0?.price || "").trim() || (formData.price || "").trim();
    const rows: CategoryRow[] = tpl.rows.map((r) => ({
      name: r.name,
      minAge: r.minAge,
      maxAge: r.maxAge,
      gender: r.gender,
      distanceKm: r.distanceKm || "",
      // Precio vacío o "0" (default histórico) → hereda el precio base de
      // la pestaña/evento; un precio explícito distinto de 0 se conserva.
      price:
        (r.price ?? "") === "" || String(r.price ?? "") === "0"
          ? tabPrice
          : String(r.price),
      bibStart: "",
      bibEnd: "",
      modality: r.modality === "DUPLA" ? "DUPLA" : "INDIVIDUAL",
      ...(r.isDiscapacidad ? { isDiscapacidad: true } : {}),
    }));
    // La pestaña con Discapacidad activada conserva su fila aunque la
    // plantilla no la trajera (Task B)
    const activeTab = distances.find((d) => d.key === activeCatKey);
    replaceActiveCatRows(
      activeTab?.discapacidad
        ? withGuaranteedDiscapacidadRows(rows, [
            { key: activeCatKey, discapacidad: true, price: activeTab.price ?? formData.price },
          ])
        : rows
    );
    toast({
      title: "Plantilla aplicada",
      description: `"${tpl.name}": ${rows.length} categorías${
        distances.length > 0
          ? activeCatKey
            ? " en la pestaña " + (distances.find((d) => d.key === activeCatKey)?.label || "")
            : " (generales)"
          : ""
      } — las demás pestañas conservan sus categorías. Reparte dorsales con el panel Dorsales y Cajas.`,
    });
  };

  /** Elimina una plantilla de la biblioteca (las categorías YA aplicadas a
   *  eventos NO se tocan: la plantilla es solo la receta reutilizable). */
  const handleDeleteTemplate = async (tpl: SavedTemplate) => {
    if (
      !window.confirm(
        `¿Eliminar la plantilla "${tpl.name}"? Las categorías ya aplicadas a los eventos NO se tocan.`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/category-templates/${tpl.id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("delete");
      setSavedTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
      toast({
        title: "Plantilla eliminada",
        description: `"${tpl.name}" se borró de la biblioteca.`,
      });
    } catch {
      toast({
        title: "No se pudo eliminar la plantilla",
        description: "Intenta de nuevo.",
        variant: "destructive",
      });
    }
  };

  /**
   * Asignación automática UNIFICADA de dorsales en BLOQUES LIMPIOS.
   *
   * Un solo control (el tamaño de caja de entrega) decide TODO:
   *  - Cajas de 100 → cada categoría recibe 1–99, 100–199, 200–299…
   *  - Cajas de 150 → cada categoría recibe 1–149, 150–299, 300–449…
   *  - "Otro" → cajas del tamaño exacto que escriba el organizador.
   * Con "Empezar en" la primera caja puede ser parcial (ej. empezar en 50
   * con cajas de 100 → la 1ª categoría recibe 50–99, la 2ª 100–199…).
   *
   * - Recorre las categorías EN EL ORDEN ACTUAL DE LA TABLA (el que el
   *   organizador acomodó con drag & drop / ↑↓): la fila 1 recibe los
   *   números más bajos (correlativo por categoría de la pestaña).
   * - CON "Enviar a caja N°" (cortes definidos): el lote entra DENTRO de
   *   esa caja física — a continuación de los tramos que ya la ocupan y
   *   sin pasar del corte — para meter pocos dorsales de Silla de Ruedas
   *   en la última caja (compartida) o la Caminata en su caja exclusiva.
   *   Las categorías que no cupieron conservan su lote y se avisan.
   * - La CAJA de retiro NO se asigna por categoría: se resuelve
   *   EXCLUSIVAMENTE por el corte Desde–Hasta de cada caja (definido abajo)
   *   donde caiga el dorsal al aprobar.
   * - Persistencia instantánea en modo edición cuando TODAS las filas
   *   están guardadas en BD (tienen id): usa el endpoint de reorder con
   *   `lots`, que SOLO actualiza bibStart/bibEnd por ID en la misma
   *   transacción del orden — nunca toca inscripciones ni dorsales ya
   *   asignados. Si algo falla, los lotes quedan en el formulario y se
   *   aplican al guardar el evento.
   */
  const handleAssignBibBlocks = async () => {
    // Bloques DENTRO de la pestaña activa: el organizador puede empezar los
    // dorsales de 21K donde quiera y seguir desde ahí en otra distancia —
    // sin rangos rígidos (la validación anti-solape es a nivel EVENTO).
    const subset = visibleCategories;
    if (subset.length === 0) {
      toast({
        title: "Sin categorías",
        description: "Agrega categorías antes de asignar dorsales",
        variant: "destructive",
      });
      return;
    }
    const bibTabOverride =
      distances.find((d) => d.key === activeCatKey)?.bibBlockSize || "";
    const size =
      parseInt(bibTabOverride, 10) || parseInt(formData.bibBoxSize, 10) || 100;
    if (!Number.isFinite(size) || size < 1) {
      toast({
        title: "Tamaño de caja inválido",
        description:
          "Indica cuántos números tiene cada caja de entrega (mínimo 1)",
        variant: "destructive",
      });
      return;
    }
    const start = Math.max(1, parseInt(bibStartFrom, 10) || 1);
    const usingCuts = eventBoxCuts.length > 0;

    // ENVÍO DEL LOTE A UNA CAJA CONCRETA ("Enviar a caja N°"): con cortes
    // definidos, el lote de la pestaña entra DENTRO de la caja indicada —
    // a continuación de los tramos que ya la ocupan (de CUALQUIER pestaña),
    // sin pasar del corte de la caja. Así unos pocos dorsales de Silla de
    // Ruedas comparten la última caja con otros y la Caminata llena su caja
    // exclusiva, sin pisar números de nadie: tramos correlativos por el
    // orden de la tabla, cada uno exclusivo (bibOverlapError sigue
    // rechazando solapamientos reales) y las categorías que no cupieron
    // conservan su lote anterior con aviso.
    const targetBoxNum = parseInt(bibTargetBox, 10);
    const usingTargetBox = Number.isFinite(targetBoxNum) && targetBoxNum >= 1;

    // Pares {orig, row}: fila nueva conservando la referencia del objeto
    // original para aplicar por identidad sin tocar otras pestañas.
    let pairs: { orig: CategoryRow; row: CategoryRow }[] = [];
    let consecutiveMode = false; // comportamiento previo con cortes (toast)
    let targetBoxDesc = ""; // "Caja 12 (1651–1800)"
    let skippedNote = ""; // categorías que no cupieron en la caja
    let lastBib = 0;

    if (usingTargetBox) {
      if (!usingCuts) {
        toast({
          title: "Sin cortes de caja",
          description:
            "Para enviar el lote a una caja concreta define primero los cortes Desde–Hasta por caja (más abajo): Caja 1: 1–150 · Caja 2: 151–300…",
          variant: "destructive",
        });
        return;
      }
      // Listado DENSO: caja = posición (pedir la 15 con 12 definidas usa la
      // última — la sugerencia en vivo bajo el campo ya lo avisa).
      const effIdx =
        Math.min(Math.max(1, targetBoxNum), eventBoxCuts.length) - 1;
      const box = eventBoxCuts[effIdx];
      // Tramos ya ocupados DENTRO de la caja (todas las pestañas), recortados
      // al rango de la caja y ordenados — definen dónde entra el lote nuevo.
      const segs = categories
        .map((c) => ({
          s: parseInt(c.bibStart, 10),
          e: parseInt(c.bibEnd, 10),
        }))
        .filter(
          (r) =>
            Number.isFinite(r.s) &&
            Number.isFinite(r.e) &&
            r.s >= 1 &&
            r.e >= r.s &&
            r.e >= box.start &&
            r.s <= box.end
        )
        .map((r) => ({
          s: Math.max(r.s, box.start),
          e: Math.min(r.e, box.end),
        }))
        .sort((a, b) => a.s - b.s);
      // Cursor: primer número libre DESPUÉS de lo ocupado ("junto con otros"
      // = el lote entra a continuación de lo que ya hay en la caja).
      let cursor = box.start;
      for (const g of segs) {
        if (g.e >= cursor) cursor = g.e + 1;
      }
      if (cursor > box.end) cursor = box.end + 1; // caja llena
      const skipped: string[] = [];
      subset.forEach((cat, i) => {
        const s = cursor + i * size;
        if (s > box.end) {
          // No cabe entero dentro de la caja: conserva su lote anterior.
          skipped.push(cat.name || "(sin nombre)");
          return;
        }
        pairs.push({
          orig: cat,
          row: {
            ...cat,
            bibStart: String(s),
            bibEnd: String(Math.min(s + size - 1, box.end)),
          },
        });
      });
      if (pairs.length === 0) {
        toast({
          title: `La Caja ${effIdx + 1} no tiene espacio libre`,
          description: `La Caja ${effIdx + 1} (${box.start}–${box.end}) está llena para un bloque de ${size}. Elige otra caja, un tamaño de bloque menor o borra tramos de esa caja.`,
          variant: "destructive",
        });
        return;
      }
      lastBib = Math.max(...pairs.map((p) => parseInt(p.row.bibEnd, 10)));
      targetBoxDesc = `Caja ${effIdx + 1} (${box.start}–${box.end})`;
      skippedNote =
        skipped.length > 0
          ? ` · ${skipped.length} categoría(s) sin cupo en esa caja (${skipped.join(", ")})`
          : "";
    } else {
      // Comportamiento previo INTACTO: bloques del tamaño de caja empezando
      // en "Empezar en" — CON cortes: tramos CONSECUTIVOS (los dorsales
      // fluyen hasta el corte de cada caja y continúan en la siguiente, con
      // categorías que pueden cruzar de una caja a otra); SIN cortes: bloques
      // limpios alineados a caja como siempre. La CAJA no se asigna aquí: se
      // resuelve por el corte donde caiga el dorsal asignado.
      consecutiveMode = usingCuts;
      const blocks = usingCuts
        ? Array.from({ length: subset.length }, (_, i) => ({
            start: start + i * size,
            end: start + (i + 1) * size - 1,
          }))
        : computeBoxAlignedBlocks(start, size, subset.length);
      pairs = subset.map((cat, i) => ({
        orig: cat,
        row: {
          ...cat,
          bibStart: String(blocks[i].start),
          bibEnd: String(blocks[i].end),
        },
      }));
      lastBib = blocks[blocks.length - 1].end;
    }

    const subsetNext = pairs.map((p) => p.row);
    const first = subsetNext[0];

    // Aplicar al array completo (por referencia de objeto) sin tocar las
    // filas de otras pestañas — ni las categorías que no cupieron en la caja
    // (se quedan con su lote anterior).
    const refMap = new Map(pairs.map((p) => [p.orig, p.row]));
    const next = categories.map((c) => refMap.get(c) || c);
    setCategories(next);

    const assignDesc = usingTargetBox
      ? `${targetBoxDesc}: ${first.name} ${first.bibStart}–${first.bibEnd} … último dorsal ${lastBib}${skippedNote}. El lote entró donde había espacio libre dentro de la caja (a continuación de los tramos que ya la ocupaban); al aprobar, cada corredor recibe esa caja en su correo, WhatsApp y panel.`
      : consecutiveMode
        ? `${subsetNext.length} tramos consecutivos de ${size} — ${first.name}: ${first.bibStart}–${first.bibEnd} … último dorsal ${lastBib}. La caja se resuelve por los cortes definidos al aprobar.`
        : `${subsetNext.length} bloques limpios de cajas de ${size} — ${first.name}: ${first.bibStart}–${first.bibEnd} … último dorsal ${lastBib}.`;

    // Persistencia instantánea solo si el evento existe y TODAS las filas
    // de la pestaña tienen id (una fila nueva sin guardar aún no existe en BD)
    if (eventId && subsetNext.every((c) => c.id)) {
      setOrderSaving(true);
      try {
        const res = await fetch(
          `/api/admin/events/${eventId}/categories/reorder`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              // Orden global completo (todas las pestañas) para que el
              // sortOrder global se mantenga coherente; los LOTES solo
              // aplican a las filas de la pestaña activa.
              ids: next.map((c) => c.id as string),
              lots: subsetNext.map((c) => ({
                id: c.id as string,
                bibStart: parseInt(c.bibStart, 10),
                bibEnd: parseInt(c.bibEnd, 10),
              })),
            }),
          }
        );
        if (!res.ok) throw new Error("lots");
        toast({
          title: usingTargetBox
            ? `Dorsales asignados — ${targetBoxDesc}`
            : "Dorsales asignados y guardados",
          description: `${assignDesc} Guardado al instante.`,
        });
        return;
      } catch {
        toast({
          title: usingTargetBox
            ? `Asignado — ${targetBoxDesc} (pendiente de guardar)`
            : "Asignado (pendiente de guardar)",
          description: `Los bloques quedaron en la tabla (${first.name}: ${first.bibStart}–${first.bibEnd} … último ${lastBib}) pero no se pudieron guardar ahora; usa el botón Guardar para aplicarlos.`,
          variant: "destructive",
        });
        return;
      } finally {
        setOrderSaving(false);
      }
    }

    toast({
      title: usingTargetBox
        ? `Dorsales asignados — ${targetBoxDesc}`
        : "Dorsales asignados",
      description: `${assignDesc} Guarda el evento para aplicarlos.`,
    });
  };

  /** Aplica el tamaño de bloque a la pestaña activa: pestaña → campo propio
      (bibBlockSize); "General (sin distancia)" → tamaño global del evento. */
  const applyBibBlockSize = (raw: string) => {
    const value = String(raw).replace(/\D/g, "");
    if (activeBibTab) {
      const key = activeBibTab.key;
      setDistances((prev) =>
        prev.map((d) => (d.key === key ? { ...d, bibBlockSize: value } : d))
      );
      persistBibBlockSize(key, value);
    } else {
      updateField("bibBoxSize", value);
    }
  };

  /**
   * Guarda AL INSTANTE el tamaño de bloque de la pestaña en modo edición:
   * reutiliza el upsert de distancias (mismo endpoint del guardado) — las
   * filas con id se ACTUALIZAN conservando su ID y sin deleteIds no se borra
   * nada. Si algo falla, el tamaño queda en el formulario y se aplica al
   * guardar el evento.
   */
  const persistBibBlockSize = (tabKey: string, size: string) => {
    if (!eventId) return; // evento nuevo: se guarda con el evento
    const tab = distances.find((d) => d.key === tabKey);
    if (!tab?.id) return; // pestaña aún sin ID en BD: se guarda con el evento
    const rows = distances.map((d) => ({
      id: d.id,
      tempKey: d.key,
      label: (d.label || "").trim(),
      modalidad: (d.modalidad || "").trim(),
      distanceKm: (d.km || "").trim() === "" ? null : parseFloat(d.km),
      isRecreativa: d.isRecreativa,
      maxParticipants: parseInt(d.maxParticipants, 10) || 0,
      price: parseFloat(d.price) || 0,
      priceBs: parseFloat(d.priceBs) || 0,
      currency: d.currency || "",
      active: d.active,
      discapacidadEnabled: d.discapacidad === true,
      bibBlockSize:
        d.key === tabKey
          ? parseInt(size, 10) || null
          : parseInt(d.bibBlockSize, 10) || null,
    }));
    fetch(`/api/admin/events/${eventId}/distances`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ distances: rows }),
    })
      .then((res) => {
        if (!res.ok) throw new Error("save");
        toast({
          title: "Tamaño del bloque guardado",
          description: `${tab.label || "Pestaña"}: bloques de ${
            parseInt(size, 10) || "—"
          } dorsales.`,
        });
      })
      .catch(() => {
        toast({
          title: "Tamaño pendiente de guardar",
          description: `El tamaño de ${
            tab.label || "la pestaña"
          } no se pudo guardar ahora; usa el botón Guardar para aplicarlo.`,
          variant: "destructive",
        });
      });
  };

  const handleAddSpecialCategory = () => {
    setCategories((prev) => [
      ...prev,
      {
        name: "Especial",
        minAge: 18,
        maxAge: 99,
        gender: "MIXTO",
        distanceKm: "",
        price: formData.price || "0",
        bibStart: "",
        bibEnd: "",
        distanceKey: activeCatKey,
      },
    ]);
  };

  /**
   * FILA RÁPIDA: agrega una categoría en blanco a la pestaña activa SIN
   * formulario ni validaciones — todos los campos se editan directamente
   * en la tabla (nombre, edades, género, modalidad, km, precio).
   * CONEXIÓN: km y precio por defecto = los definidos ARRIBA en la pestaña
   * (o los del evento si la pestaña no tiene) — la fila no nace con "—".
   */
  const handleAddBlankCategoryRow = () => {
    const activeTab = distances.find((d) => d.key === activeCatKey);
    const defaultPrice =
      (activeTab && activeTab.price !== "" ? activeTab.price : "") ||
      formData.price ||
      "0";
    const defaultKm = (activeTab?.km || "").trim();
    setCategories((prev) => [
      ...prev,
      {
        name: "",
        minAge: 0,
        maxAge: 99,
        gender: "MIXTO",
        distanceKm: defaultKm,
        price: defaultPrice,
        bibStart: "",
        bibEnd: "",
        distanceKey: activeCatKey,
        modality: "INDIVIDUAL",
      },
    ]);
  };

  /** Elimina una fila VISIBLE de la pestaña activa (índice dentro de la vista) */
  const handleDeleteCategory = (visibleIdx: number) => {
    const fullIdx = fullIndexOfVisible(visibleIdx);
    if (fullIdx < 0) return;
    setCategories((prev) => prev.filter((_, i) => i !== fullIdx));
  };

  /**
   * Clona una fila VISIBLE de la pestaña activa: duplica nombre ("… (copia)"),
   * edades, género, km y precio — SIN id y SIN lote de dorsales (evita rangos
   * duplicados). La copia se inserta justo debajo del original para editarla
   * al hilo en lugar de crearla desde cero.
   */
  const handleCloneCategory = (visibleIdx: number) => {
    const fullIdx = fullIndexOfVisible(visibleIdx);
    if (fullIdx < 0) return;
    const src = categories[fullIdx];
    if (!src) return;
    const clone: CategoryRow = {
      ...src,
      id: undefined,
      name: `${src.name} (copia)`,
      bibStart: "",
      bibEnd: "",
    };
    setCategories((prev) => {
      const next = [...prev];
      next.splice(fullIdx + 1, 0, clone);
      return next;
    });
    toast({
      title: "Categoría clonada",
      description: `Se creó "${clone.name}" debajo del original, sin dorsales asignados. Edita lo que necesites.`,
    });
  };

  /**
   * Actualiza un campo de una fila VISIBLE (índice dentro de la vista).
   * TABLA 100 % EDITABLE: nombre, edades, género, modalidad, km y precio son
   * campos INDEPENDIENTES — escribir el nombre ya NO reescribe las edades
   * (antes un rango dentro del nombre sobrescribía minAge/maxAge a mitad de
   * la edición) y ningún valor se autocorrige detrás del organizador.
   */
  const handleUpdateCategory = (
    visibleIdx: number,
    field: keyof CategoryRow,
    value: string
  ) => {
    const fullIdx = fullIndexOfVisible(visibleIdx);
    if (fullIdx < 0) return;
    setCategories((prev) =>
      prev.map((cat, i) => (i === fullIdx ? { ...cat, [field]: value } : cat))
    );
  };

  /**
   * Orden manual (drag & drop y botones ↑/↓): mueve la fila `from` a `to`
   * manteniendo las referencias de objeto (lotes auto-calculados siguen
   * funcionando) y persiste el nuevo orden al instante cuando el evento ya
   * existe (modo edición). El endpoint de reorder SOLO actualiza la columna
   * sortOrder de cada categoría por su ID — nunca toca categoryId, lotes ni
   * dorsales asignados.
   */
  const persistCategoryOrder = async (ordered: CategoryRow[]) => {
    if (!eventId) return; // create mode: el orden se guarda con el evento
    const ids = ordered.map((c) => c.id).filter(Boolean) as string[];
    if (ids.length === 0) return;
    setOrderSaving(true);
    try {
      const res = await fetch(`/api/admin/events/${eventId}/categories/reorder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) throw new Error("reorder");
    } catch {
      toast({
        title: "Orden no guardado",
        description: "No se pudo persistir el orden ahora; se guardará al guardar el evento.",
        variant: "destructive",
      });
    } finally {
      setOrderSaving(false);
    }
  };

  /**
   * Orden manual (drag & drop y botones ↑/↓) DENTRO de la pestaña activa:
   * mueve la fila visible `from` a `to` sin tocar las demás pestañas, y
   * persiste el nuevo orden al instante cuando el evento ya existe (modo
   * edición). El endpoint de reorder SOLO actualiza la columna sortOrder
   * de cada categoría por su ID — nunca toca categoryId, lotes ni dorsales
   * ya asignados.
   */
  const moveCategory = (fromVisible: number, toVisible: number) => {
    const subsetLen = visibleToFullIndex.length;
    if (
      fromVisible === toVisible ||
      fromVisible < 0 ||
      toVisible < 0 ||
      fromVisible >= subsetLen ||
      toVisible >= subsetLen
    )
      return;
    // Índices completos de las filas de la pestaña activa (en orden actual)
    const fullIdxs = [...visibleToFullIndex];
    const [movedFull] = fullIdxs.splice(fromVisible, 1);
    fullIdxs.splice(toVisible, 0, movedFull); // secuencia en el NUEVO orden visible
    // Reescribe las POSICIONES del subconjunto en el array completo:
    // las filas de otras pestañas conservan su lugar exacto.
    // Los SLOTS son los índices ASCENDENTES que esta pestaña ocupa en el
    // array completo (visibleToFullIndex es ascendente por construcción) y
    // las filas se leen del array ORIGINAL en el NUEVO orden. Antes se usaba
    // la secuencia permutada para leer Y para escribir — una permutación
    // autoinversa que devolvía cada fila a su sitio: por eso las flechas y
    // el drag no movían nada.
    const slots = visibleToFullIndex;
    const next = [...categories];
    const orderedRows = fullIdxs.map((fi) => categories[fi]);
    slots.forEach((slot, j) => {
      next[slot] = orderedRows[j];
    });
    setCategories(next);
    // Persistencia inmediata del nuevo orden (modo edición)
    void persistCategoryOrder(next);
  };

  const handleSave = async () => {
    // Validation
    if (!formData.title || !formData.date || !formData.location || !formData.distance) {
      toast({
        title: "Campos requeridos",
        description: "Título, fecha, ubicación y distancia son obligatorios",
        variant: "destructive",
      });
      return;
    }

    if (!formData.slug) {
      toast({
        title: "Slug requerido",
        description: "El slug no puede estar vacío",
        variant: "destructive",
      });
      return;
    }

    // Validación de lotes de dorsales: sin solapamientos ni rangos inválidos
    // (la unicidad es a nivel EVENTO: ningún dorsal puede repetirse entre
    // distancias ni categorías)
    const bibErr = bibOverlapError(categories);
    if (bibErr) {
      toast({
        title: "Lotes de dorsales inválidos",
        description: bibErr,
        variant: "destructive",
      });
      return;
    }

    // Validación de las pestañas de distancia (nombres únicos, km 1–42)
    const distErr = distancesFormError(distances);
    if (distErr) {
      toast({
        title: "Distancias inválidas",
        description: distErr,
        variant: "destructive",
      });
      return;
    }

    // Selección manual de métodos/pasarelas de pago: un evento que COBRA
    // exige al menos un método habilitado (el corredor público necesita a
    // través de qué canal pagar); uno GRATUITO (ningún precio base cuesta:
    // evento, pestañas de distancia, categorías o prenda opcional) puede
    // guardarse sin ninguno.
    const selectedMethods = parsePaymentMethodsEnabled(
      formData.paymentMethodsEnabled
    );
    const chargesMoney =
      (parseFloat(formData.price) || 0) > 0 ||
      (parseFloat(formData.priceBs) || 0) > 0 ||
      distances.some(
        (d) => (parseFloat(d.price) || 0) > 0 || (parseFloat(d.priceBs) || 0) > 0
      ) ||
      categories.some((c) => (parseFloat(c.price) || 0) > 0) ||
      (formData.kitGarment !== "ninguna" &&
        formData.hasShirtOption === "OPTIONAL" &&
        (parseFloat(formData.shirtPrice) || 0) > 0);
    if (chargesMoney && selectedMethods.length === 0) {
      toast({
        title: "Selecciona al menos un método de pago",
        description:
          "Este evento cobra la inscripción — marca en «3 · Datos de pago» los métodos o pasarelas que aplican (Pago Móvil, Zelle, depósito, etc.). Solo un evento gratuito puede guardarse sin ninguno.",
        variant: "destructive",
      });
      // Llevar la vista a la sección para que la corrección sea un clic
      if (typeof document !== "undefined") {
        document
          .getElementById("pago-cajas")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return;
    }

    setSaving(true);

    try {
      // Payload de pestañas de distancia (para crear Y para editar)
      const distancesPayload = distances.map((d) => ({
        id: d.id,
        tempKey: d.key,
        label: (d.label || "").trim(),
        // Modalidad/disciplina libre de la pestaña (Triatlón, Duatlón…)
        modalidad: (d.modalidad || "").trim(),
        distanceKm:
          (d.km || "").trim() === "" ? null : parseFloat(d.km),
        isRecreativa: d.isRecreativa,
        maxParticipants: parseInt(d.maxParticipants, 10) || 0,
        price: parseFloat(d.price) || 0,
        priceBs: parseFloat(d.priceBs) || 0,
        currency: d.currency || "", // '' = hereda la moneda del evento
        active: d.active,
        // Categoría Discapacidad habilitada en esta pestaña (Task B)
        discapacidadEnabled: d.discapacidad === true,
        // Tamaño de bloque/lote de dorsales de la pestaña (null = hereda global)
        bibBlockSize: parseInt(d.bibBlockSize, 10) || null,
      }));

      const payload = {
        title: formData.title,
        slug: formData.slug,
        sportType: formData.sportType,
        description: formData.description,
        date: formData.date,
        location: formData.location,
        distance: formData.distance,
        imageUrl: formData.imageUrl,
        bannerImage: formData.bannerImage,
        bannerHorizontalUrl: formData.bannerHorizontalUrl || null,
        bannerVerticalUrl: formData.bannerVerticalUrl || null,
        // Módulo 6 — prenda ÚNICA: la opción y el precio aplican al tipo
        // elegido (franela o maillot); "ninguna" apaga todo el kit de prenda.
        hasShirtOption: formData.kitGarment === "ninguna" ? "NONE" : formData.hasShirtOption,
        shirtPrice:
          formData.kitGarment !== "ninguna" &&
          formData.hasShirtOption === "OPTIONAL"
            ? parseFloat(formData.shirtPrice) || null
            : null,
        hasShirt: formData.kitGarment !== "ninguna",
        shirtImage: formData.shirtImage,
        kitInfoDetails: formData.kitInfoDetails,
        price: parseFloat(formData.price) || 0,
        priceBs: parseFloat(formData.priceBs) || 0,
        // Moneda base de los precios (tasa BCV): USD | EUR | COP
        currency:
          formData.currency === "EUR"
            ? "EUR"
            : formData.currency === "COP"
              ? "COP"
              : "USD",
        maxParticipants: parseInt(formData.maxParticipants) || 500,
        requiresFederationLicense: formData.requiresFederationLicense,
        ageCalcMode: formData.ageCalcMode,
        categoryInterval: formData.categoryInterval,
        status: formData.status,
        featured: formData.featured,
        organizer: formData.organizer,
        prizes: formData.prizes,
        prizesImages: formData.prizesImages,
        rules: formData.rules,
        rulesFile: formData.rulesFile,
        kitInfo: formData.kitInfo,
        sponsors: formData.sponsors,
        sponsorsLogos: formData.sponsorsLogos,
        paymentAccounts: formData.paymentAccounts,
        // Métodos y pasarelas habilitados PARA ESTE EVENTO — JSON canónico;
        // el API valida y persiste (un evento que cobra exige ≥1 método)
        paymentMethodsEnabled: normalizePaymentMethodsEnabled(
          formData.paymentMethodsEnabled
        ),
        // Tallas habilitadas POR EVENTO (Módulo 6 · Kit): JSON canónico del
        // catálogo maestro; "" = sin configuración → fallback clásico público
        shirtSizesEnabled: serializeShirtSizesEnabled(
          formData.shirtSizesEnabled
        ),
        bibBoxSize: parseInt(formData.bibBoxSize) || 100,
        // Cortes de caja definidos por el organizador (Desde/Hasta por caja):
        // JSON canónico validado — solo filas completas viajan al guardado
        bibBoxCuts: serializeBibBoxCuts(formData.bibBoxCuts),
        includesJersey: formData.kitGarment === "maillot",
        hasJerseyGuide: formData.kitGarment === "maillot", // la guía se muestra cuando la prenda es maillot/jersey
        // Copia de inscripción al correo del cliente/organizador (Resend)
        notificationEmails: formData.notificationEmails,
        // Ventana de inscripción (datetime-local en hora America/Caracas;
        // el API convierte a UTC. Vacío = sin ventana, siempre abierta)
        registrationOpensAt: formData.registrationOpensAt || "",
        registrationClosesAt: formData.registrationClosesAt || "",
        registrationForceOpen: formData.registrationForceOpen,
        // ── Cupos / agotamiento ── interruptor manual + imagen de aviso
        soldOutManual: formData.soldOutManual,
        soldOutImage: formData.soldOutImage,
        // ── Cupos AL PÚBLICO ── "" = mostrar los números reales (null en BD);
        // el API valida el entero ≥ 0 — el conteo real jamás se toca
        showQuotaBar: formData.showQuotaBar,
        publicSpotsRemaining:
          formData.publicSpotsRemaining === ""
            ? null
            : parseInt(formData.publicSpotsRemaining, 10) || 0,
        publicSpotsMax:
          formData.publicSpotsMax === ""
            ? null
            : parseInt(formData.publicSpotsMax, 10) || 0,
        showParticipantsList: formData.showParticipantsList,
        // Enlaces de recorrido (PlotARoute) — el API sanea y persiste el JSON
        routeLinks: formData.routeLinks,
        // Mapas / Recorridos (croquis por distancia o general) — el API sanea
        // y persiste el JSON; los distanceId de pestañas nuevas se resuelven
        // a IDs reales más abajo (distKeyToId) antes del PUT de edición
        routeMaps: formData.routeMaps,
        // Cronograma del evento — el API sanea y persiste el JSON ordenado
        cronograma: formData.cronograma,
        category: formData.sportType,
        categories: "",
      };

      let savedEventId = eventId;

      if (mode === "create") {
        // Create event (las pestañas de distancia viajan en el payload y se
        // crean en la MISMA transacción que el evento — sin estados a medias)
        const res = await fetch("/api/events", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            distances: distancesPayload,
          }),
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || "Error al crear evento");
        }

        const event = await res.json();
        savedEventId = event.id;
      }

      // ── Resolver key temporal → ID real de cada pestaña de distancia ──
      // Necesario ANTES de guardar categorías (cada fila lleva distanceId).
      const distKeyToId = new Map<string, string>();
      const needsDistanceSave =
        (savedEventId && distancesPayload.length > 0) ||
        deletedDistanceIds.length > 0;
      if (needsDistanceSave) {
        if (mode === "edit" && savedEventId) {
          // Edición: upsert con borrado protegido (nunca toca inscripciones;
          // las distancias con inscripciones se CONSERVAN y se reportan)
          const dres = await fetch(`/api/admin/events/${savedEventId}/distances`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              distances: distancesPayload,
              deleteIds: deletedDistanceIds,
            }),
          });
          if (!dres.ok) {
            const err = await dres.json().catch(() => ({}));
            throw new Error(
              (err as { error?: string }).error || "Error al guardar las distancias"
            );
          }
          const djson = await dres.json();
          for (const rd of (djson.distances || []) as Array<{
            id: string;
            tempKey?: string | null;
          }>) {
            if (rd.tempKey) distKeyToId.set(String(rd.tempKey), String(rd.id));
            distKeyToId.set(String(rd.id), String(rd.id));
          }
          const kept = (djson.keptWithRegistrations || []) as string[];
          if (kept.length > 0) {
            toast({
              title: "Distancias conservadas",
              description:
                "Algunas distancias no se eliminaron porque ya tienen inscripciones — sus registros están a salvo.",
              variant: "destructive",
            });
          }
        } else if (mode === "create" && savedEventId && distancesPayload.length > 0) {
          // Creación: las pestañas ya se crearon con el evento (sortOrder =
          // orden del payload). Se leen sus IDs reales para enlazar categorías.
          const gres = await fetch(`/api/admin/events/${savedEventId}`);
          if (gres.ok) {
            const gjson = await gres.json();
            const rows = (gjson.distances || []) as Array<{
              id: string;
              label: string;
            }>;
            distancesPayload.forEach((p, i) => {
              const byLabel = rows.find(
                (r) => r.label?.toUpperCase() === p.label?.toUpperCase()
              );
              const row = byLabel || rows[i];
              if (row?.id) distKeyToId.set(p.tempKey as string, row.id);
            });
          }
        }
      }

      // ── Mapas / Recorridos: resolver pestaña temporal → ID real ──
      // El editor guarda distanceId con la KEY de la pestaña (real para las
      // guardadas, temporal "dist-…" para las nuevas). Tras el upsert de
      // distancias, distKeyToId ya trae la correspondencia — los mapas viajan
      // al PUT/POST con IDs reales y la ficha pública etiqueta correctamente.
      const resolveRouteMaps = (json: string): string => {
        try {
          const arr = JSON.parse(json || "[]");
          if (!Array.isArray(arr)) return json;
          return JSON.stringify(
            arr.map((m: Record<string, unknown>) => ({
              ...m,
              distanceId: m.distanceId
                ? distKeyToId.get(String(m.distanceId)) || m.distanceId
                : "",
            }))
          );
        } catch {
          return json;
        }
      };

      if (mode === "edit" && eventId) {
        // Update event (campos del evento; las distancias ya se guardaron
        // arriba con su endpoint dedicado de upsert/borrado protegido)
        const res = await fetch(`/api/admin/events/${eventId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            // Mapas / Recorridos con pestañas resueltas a IDs reales
            routeMaps: resolveRouteMaps(payload.routeMaps),
          }),
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || "Error al actualizar evento");
        }
      }

      // CREATE con pestañas: el POST inicial llevó los mapas con keys
      // temporales — distKeyToId ya quedó resuelto (GET del evento creado),
      // así que un PUT ligero reescribe SOLO los distanceId de los mapas
      // (nunca toca otra configuración). Sin pestañas ni mapas → no-op.
      if (mode === "create" && savedEventId && distKeyToId.size > 0) {
        try {
          const arr = JSON.parse(payload.routeMaps || "[]");
          if (Array.isArray(arr) && arr.some((m: Record<string, unknown>) => m.distanceId)) {
            await fetch(`/api/admin/events/${savedEventId}`, {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ routeMaps: resolveRouteMaps(payload.routeMaps) }),
            });
          }
        } catch {
          // no-op: los mapas generales y el resto del evento ya están guardados
        }
      }

      // Save categories if any (de TODAS las pestañas en una sola llamada;
      // el endpoint elimina del evento las que ya no vengan en el payload)
      if (categories.length > 0 && savedEventId) {
        // Edades 100 % editables: se acepta lo que el organizador escribió
        // (número o campo vacío). Vacío/ inválido → rango abierto (0 – 99);
        // el wizard público ya trata 0 y ≥100 como "sin tope".
        const parseAgeInput = (v: unknown, fallback: number): number => {
          const n = parseInt(String(v ?? ""), 10);
          return Number.isFinite(n) && n >= 0 ? n : fallback;
        };
        const catRes = await fetch(
          `/api/admin/events/${savedEventId}/categories/bulk`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              categories: categories.map((cat, idx) => ({
                // ID real de la fila ya guardada (modo edición): el endpoint
                // ACTUALIZA esa misma fila aunque cambien nombre/edades —
                // las inscripciones que apuntan a la categoría no se rompen.
                id: cat.id || undefined,
                name: cat.name,
                minAge: parseAgeInput(cat.minAge, 0),
                maxAge: parseAgeInput(cat.maxAge, 99),
                gender: cat.gender,
                distanceKm: cat.distanceKm ? parseFloat(cat.distanceKm) : null,
                price: parseFloat(cat.price) || 0,
                bibStart: cat.bibStart ? parseInt(cat.bibStart) : null,
                bibEnd: cat.bibEnd ? parseInt(cat.bibEnd) : null,
                // La CAJA de retiro del kit NO se asigna por categoría (campo
                // kitCaja retirado): se resuelve EXCLUSIVAMENTE por el corte
                // Desde–Hasta de cada caja donde caiga el dorsal al aprobar.
                orden: idx, // orden manual (visual) persistido en sortOrder
                // Modalidad de la fila (individual/dupla) — editable libremente
                modality: cat.modality === "DUPLA" ? "DUPLA" : "INDIVIDUAL",
                // Pestaña de distancia ya resuelta a ID real ("" → null =
                // categoría general del evento, modo clásico)
                distanceId: distKeyToId.get(cat.distanceKey || "") || null,
                // Categoría Discapacidad de su pestaña (Task B) — tolerante:
                // marcador O nombre; guardar PERSISTE el marcador en las filas
                // legacy («15 - 99 SILLA») sin cambiarles id, lote ni precio
                isDiscapacidad: isDiscapacidadCategory(cat),
              })),
            }),
          }
        );

        if (!catRes.ok) {
          const err = await catRes.json();
          console.error("Category save error:", err);
          // Don't throw - event was saved successfully
          toast({
            title: "Categorías con error",
            description: "El evento se guardó pero hubo un error con las categorías",
            variant: "destructive",
          });
        }
      }

      toast({
        title: mode === "create" ? "Evento creado" : "Evento actualizado",
        description: formData.title,
      });

      router.push("/admin/eventos");
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Error desconocido",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-[1600px] mx-auto space-y-6">
      {/* Contenedor AMPLIO: la tabla de categorías vive en una sección con 12
          columnas — con el ancho anterior (max-w-4xl = 896px) el nombre se
          recortaba ("15-") y las edades se cortaban. max-w-[1600px] deja respirar
          a la tabla (el navegador reparte el sobrante a la columna más ancha:
          Nombre) y elimina el scroll horizontal interno en pantallas normales. */}
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => router.push("/admin/eventos")}
          className="shrink-0"
        >
          <ArrowLeft className="size-5" />
        </Button>
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
            {mode === "create" ? "Nuevo Evento" : "Editar Evento"}
          </h1>
          <p className="text-muted-foreground mt-1">
            {mode === "create"
              ? "Completa los datos para crear un nuevo evento"
              : "Modifica los datos del evento"}
          </p>
        </div>
      </div>

      <motion.div {...fadeUp}>
        <FormSection
          id="editar"
          title="1 · Editar evento"
          icon={<Info className="size-5 text-red-500" />}
          defaultOpen
        >

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Title */}
            <div className="space-y-2">
              <Label htmlFor="title">Título *</Label>
              <Input
                id="title"
                value={formData.title}
                onChange={(e) => updateField("title", e.target.value)}
                placeholder="Nombre del evento"
              />
            </div>

            {/* Slug */}
            <div className="space-y-2">
              <Label htmlFor="slug">Slug (URL)</Label>
              <Input
                id="slug"
                value={formData.slug}
                onChange={(e) => updateField("slug", e.target.value)}
                placeholder="auto-generado-del-titulo"
              />
            </div>

            {/* Sport Type */}
            <div className="space-y-2">
              <Label>Tipo de Deporte</Label>
              <Select
                value={formData.sportType}
                onValueChange={(v) => updateField("sportType", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="running">Running</SelectItem>
                  <SelectItem value="mtb">MTB</SelectItem>
                  <SelectItem value="ciclismo">Ciclismo</SelectItem>
                  <SelectItem value="triatlon">Triatlón</SelectItem>
                  <SelectItem value="trail">Trail</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Distance */}
            <div className="space-y-2">
              <Label htmlFor="distance">Distancia *</Label>
              <Input
                id="distance"
                value={formData.distance}
                onChange={(e) => updateField("distance", e.target.value)}
                placeholder="5K, 10K, 21K, 42K, etc."
              />
            </div>

            {/* Date */}
            <div className="space-y-2">
              <Label htmlFor="date">Fecha *</Label>
              <Input
                id="date"
                type="date"
                value={formData.date ? formData.date.split("T")[0] : ""}
                onChange={(e) => updateField("date", e.target.value)}
              />
            </div>

            {/* Location */}
            <div className="space-y-2">
              <Label htmlFor="location">Ubicación *</Label>
              <Input
                id="location"
                value={formData.location}
                onChange={(e) => updateField("location", e.target.value)}
                placeholder="Caracas, Venezuela"
              />
            </div>

            {/* Precio (moneda base configurable USD/EUR/COP a tasa BCV) */}
            <div className="space-y-2">
              <Label htmlFor="price">
                Precio base ({
                  formData.currency === "EUR"
                    ? "EUR €"
                    : formData.currency === "COP"
                      ? "COP $"
                      : "USD $"
                })
              </Label>
              <Input
                id="price"
                type="number"
                step="0.01"
                min="0"
                value={formData.price}
                onChange={(e) => updateField("price", e.target.value)}
                placeholder="0"
              />
            </div>

            {/* Moneda base del evento (tasa BCV) */}
            <div className="space-y-2">
              <Label htmlFor="eventCurrency">Moneda base (tasa BCV)</Label>
              <Select
                value={formData.currency}
                onValueChange={(v) => updateField("currency", v)}
              >
                <SelectTrigger id="eventCurrency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="USD">$ Dólares (USD)</SelectItem>
                  <SelectItem value="EUR">€ Euros (EUR)</SelectItem>
                  <SelectItem value="COP">$ Pesos colombianos (COP)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                El monto en Bs se calcula con la tasa de esta divisa (USD/EUR
                automáticas; COP con tasa manual).
              </p>
            </div>

            {/* Precio Bs (referencia / calculable con la tasa BCV) */}
            <div className="space-y-2">
              <Label htmlFor="priceBs">Precio Bs (referencia)</Label>
              <Input
                id="priceBs"
                type="number"
                step="0.01"
                min="0"
                value={formData.priceBs}
                onChange={(e) => {
                  // Escritura manual del organizador: se respeta tal cual
                  // (el auto solo rellena cuando está vacío/0 o lo dejó auto).
                  priceBsAutoRef.current = false;
                  updateField("priceBs", e.target.value);
                }}
                placeholder="0"
              />
              {(() => {
                const bs = calcBs(formData.price, formData.currency);
                const manual = parseFloat(formData.priceBs || "0") || 0;
                const isAuto = priceBsAutoRef.current || manual <= 0;
                if (bs != null) {
                  return (
                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          priceBsAutoRef.current = true;
                          updateField("priceBs", String(bs));
                        }}
                        className="text-[11px] font-medium text-emerald-700 hover:underline inline-flex items-center gap-1"
                      >
                        <Calculator className="size-3" /> ≈ Bs. {bs.toLocaleString("es-VE", { maximumFractionDigits: 2 })} — usar tasa BCV
                      </button>
                      <p className="text-[11px] text-muted-foreground">
                        {isAuto
                          ? `Se calcula solo con la tasa BCV del día (se actualiza al cambiar el precio o la moneda). La web pública muestra ≈ Bs. ${bs.toLocaleString("es-VE", { maximumFractionDigits: 2 })} automáticamente.`
                          : `Valor manual activo — la web lo usa de referencia. Tasa BCV hoy: ≈ Bs. ${bs.toLocaleString("es-VE", { maximumFractionDigits: 2 })}.`}
                      </p>
                    </div>
                  );
                }
                return (
                  <p className="text-[11px] text-amber-600">Tasa BCV no disponible — fija una tasa manual abajo (mientras tanto la web mostrará este valor como referencia si es mayor que 0)</p>
                );
              })()}
            </div>

            {/* Max Participants */}
            <div className="space-y-2">
              <Label htmlFor="maxParticipants">Máx. Participantes</Label>
              <Input
                id="maxParticipants"
                type="number"
                min="1"
                value={formData.maxParticipants}
                onChange={(e) => updateField("maxParticipants", e.target.value)}
              />
            </div>

            {/* Status */}
            <div className="space-y-2">
              <Label>Estado</Label>
              <Select
                value={formData.status}
                onValueChange={(v) => updateField("status", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="upcoming">Próximo</SelectItem>
                  <SelectItem value="active">Activo</SelectItem>
                  <SelectItem value="finished">Finalizado</SelectItem>
                  <SelectItem value="cancelled">Cancelado</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* ── Tasas BCV (USD/EUR/COP → Bolívares) ── */}
          <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <TrendingUp className="size-4 text-amber-600" />
                  Tasas BCV (Dólar / Euro / Peso COP → Bolívares)
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  USD y EUR se actualizan automáticamente cada día. COP se fija
                  a mano (no hay fuente automática). Un monto en la moneda
                  elegida × tasa = monto exacto en Bolívares que ve el
                  participante.
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={refreshRatesNow}
                disabled={bcvRefreshing}
                className="border-amber-300 text-amber-700 hover:bg-amber-100"
              >
                {bcvRefreshing ? (
                  <VbrLoader className="size-3.5 mr-1" />
                ) : (
                  <RefreshCw className="size-3.5 mr-1" />
                )}
                Actualizar ahora
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* USD */}
              <div className="rounded-lg border border-amber-200 bg-white p-3 space-y-2">
                <p className="text-xs font-semibold text-gray-700">
                  Dólar (USD){bcvRates.USD ? (
                    <span className="ml-2 font-normal text-emerald-700">
                      Bs. {bcvRates.USD.rate.toLocaleString("es-VE", { maximumFractionDigits: 4 })}
                    </span>
                  ) : (
                    <span className="ml-2 font-normal text-amber-600">sin tasa</span>
                  )}
                </p>
                <p className="text-[10px] text-gray-400 break-words">
                  {bcvRates.USD
                    ? `${bcvRates.USD.source} · ${new Date(bcvRates.USD.fetchedAt).toLocaleString("es-VE")}`
                    : bcvLoading
                      ? "Cargando tasa…"
                      : "No disponible — fija una tasa manual"}
                </p>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Respaldo manual"
                    value={manualUsd}
                    onChange={(e) => setManualUsd(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs shrink-0"
                    onClick={() => saveManualRate("USD", manualUsd)}
                  >
                    Guardar
                  </Button>
                </div>
              </div>

              {/* EUR */}
              <div className="rounded-lg border border-amber-200 bg-white p-3 space-y-2">
                <p className="text-xs font-semibold text-gray-700">
                  Euro (EUR){bcvRates.EUR ? (
                    <span className="ml-2 font-normal text-emerald-700">
                      Bs. {bcvRates.EUR.rate.toLocaleString("es-VE", { maximumFractionDigits: 4 })}
                    </span>
                  ) : (
                    <span className="ml-2 font-normal text-amber-600">sin tasa</span>
                  )}
                </p>
                <p className="text-[10px] text-gray-400 break-words">
                  {bcvRates.EUR
                    ? `${bcvRates.EUR.source} · ${new Date(bcvRates.EUR.fetchedAt).toLocaleString("es-VE")}`
                    : bcvLoading
                      ? "Cargando tasa…"
                      : "No disponible — fija una tasa manual"}
                </p>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="Respaldo manual"
                    value={manualEur}
                    onChange={(e) => setManualEur(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs shrink-0"
                    onClick={() => saveManualRate("EUR", manualEur)}
                  >
                    Guardar
                  </Button>
                </div>
              </div>

              {/* COP — Peso colombiano: tasa SOLO manual (no hay fuente
                  automática estable COP→Bs); sirve de referencia para mostrar
                  el equivalente en Bolívares de un evento en Colombia. */}
              <div className="rounded-lg border border-amber-200 bg-white p-3 space-y-2">
                <p className="text-xs font-semibold text-gray-700">
                  Peso colombiano (COP){bcvRates.COP ? (
                    <span className="ml-2 font-normal text-emerald-700">
                      Bs. {bcvRates.COP.rate.toLocaleString("es-VE", { maximumFractionDigits: 4 })}
                    </span>
                  ) : (
                    <span className="ml-2 font-normal text-amber-600">sin tasa</span>
                  )}
                </p>
                <p className="text-[10px] text-gray-400 break-words">
                  {bcvRates.COP
                    ? `${bcvRates.COP.source} · ${new Date(bcvRates.COP.fetchedAt).toLocaleString("es-VE")}`
                    : bcvLoading
                      ? "Cargando tasa…"
                      : "Sin fuente automática — fija la tasa a mano (Bs por COP)"}
                </p>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    step="0.0001"
                    min="0"
                    placeholder="Respaldo manual (Bs por COP)"
                    value={manualCop}
                    onChange={(e) => setManualCop(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs shrink-0"
                    onClick={() => saveManualRate("COP", manualCop)}
                  >
                    Guardar
                  </Button>
                </div>
                <p className="text-[10px] text-muted-foreground">
                  Ej.: 1 COP ≈ 0.0105 Bs. El cobo en Colombia es directo en
                  COP; esta tasa solo calcula la referencia en Bs.
                </p>
              </div>
            </div>
          </div>

          {/* ── Programación de la inscripción (ventana, hora Venezuela) ── */}
          <div className="mt-6 rounded-lg border border-blue-200 bg-blue-50/50 p-4 space-y-4">
            <div>
              <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Clock className="size-4 text-blue-600" />
                Programación de la inscripción
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Hora de Venezuela (UTC-4). El formulario se abre y cierra
                automáticamente en esas fechas. Deja los campos vacíos para que
                la inscripción esté siempre abierta.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Apertura */}
              <div className="space-y-2">
                <Label htmlFor="registrationOpensAt">
                  Apertura de inscripciones
                </Label>
                <Input
                  id="registrationOpensAt"
                  type="datetime-local"
                  value={formData.registrationOpensAt}
                  onChange={(e) =>
                    updateField("registrationOpensAt", e.target.value)
                  }
                />
                <p className="text-[11px] text-muted-foreground">
                  Ej.: 2026-12-20 08:00 → abre 20 dic, 08:00 (hora Venezuela)
                </p>
              </div>

              {/* Cierre */}
              <div className="space-y-2">
                <Label htmlFor="registrationClosesAt">
                  Cierre de inscripciones (opcional)
                </Label>
                <Input
                  id="registrationClosesAt"
                  type="datetime-local"
                  value={formData.registrationClosesAt}
                  onChange={(e) =>
                    updateField("registrationClosesAt", e.target.value)
                  }
                />
                <p className="text-[11px] text-muted-foreground">
                  Después de esta hora el público ve “Inscripciones cerradas”
                </p>
              </div>
            </div>

            {/* Forzar apertura */}
            <div className="flex items-start gap-2">
              <Checkbox
                id="registrationForceOpen"
                checked={formData.registrationForceOpen}
                onCheckedChange={(checked) =>
                  updateField("registrationForceOpen", !!checked)
                }
              />
              <div className="space-y-0.5">
                <Label
                  htmlFor="registrationForceOpen"
                  className="cursor-pointer text-sm"
                >
                  Abrir inscripciones ahora (forzar manualmente)
                </Label>
                <p className="text-xs text-muted-foreground">
                  Ignora la ventana programada y permite inscribirse de
                  inmediato (útil para abrir antes de la fecha o reabrir tras
                  el cierre).
                </p>
              </div>
            </div>
          </div>

          {/* ── CUPOS Y CIERRE POR AGOTAMIENTO (interruptor manual + imagen) ── */}
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/50 p-4 space-y-4">
            <div>
              <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Users className="size-4 text-amber-600" />
                Cupos y cierre por agotamiento
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                El sistema cuenta las inscripciones <strong>aprobadas</strong>{" "}
                y <strong>pendientes en revisión</strong> contra el cupo máximo
                (del evento y de cada pestaña de distancia). Al rechazar o
                eliminar una inscripción el cupo se LIBERA de inmediato — sin
                sobreventas ni bloqueos fantasma.
              </p>
            </div>

            {/* Interruptor manual: cupos agotados */}
            <div className="flex items-start gap-2">
              <Checkbox
                id="soldOutManual"
                checked={formData.soldOutManual}
                onCheckedChange={(checked) =>
                  updateField("soldOutManual", !!checked)
                }
              />
              <div className="space-y-0.5">
                <Label
                  htmlFor="soldOutManual"
                  className="cursor-pointer text-sm font-semibold"
                >
                  Marcar como «Cupos agotados» (cierre manual)
                </Label>
                <p className="text-xs text-muted-foreground">
                  Bloquea nuevas inscripciones de una vez (botón público
                  deshabilitado y el servidor rechaza con 403), aunque queden
                  cupos libres. El público ve el aviso con la imagen de abajo
                  (o el respaldo de VBR). Desmárcalo para reabrir.
                </p>
              </div>
            </div>

            {/* Imagen «Cupos agotados» por evento */}
            <div className="space-y-2">
              <Label>Imagen de «Cupos agotados» (opcional)</Label>
              <FileUpload
                value={formData.soldOutImage}
                onChange={(base64) => updateField("soldOutImage", base64)}
                accept="image/*"
                maxSize={3}
                label="Subir imagen de cupos agotados"
                hint="Medida recomendada: 1200×630 px (horizontal) · JPG, PNG o WebP · ideal hasta ~300 KB (se comprime al subir). Sin imagen, el sitio muestra el respaldo por defecto de VBR."
              />
              {formData.soldOutImage && (
                <p className="text-[11px] text-muted-foreground">
                  Vista previa: esta imagen se mostrará en la ficha del evento
                  y en el formulario de inscripción cuando los cupos estén
                  agotados.
                </p>
              )}
            </div>

            {/* ── Cupos AL PÚBLICO (creación de urgencia, SOLO visual) ──
                El conteo REAL de inscritos y el cupo máximo real quedan
                INTACTOS en BD (control interno y cronometraje): esto decide
                únicamente lo que ve el público en la tarjeta del evento. */}
            <div className="border-t pt-4 space-y-4">
              <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Users className="size-4 text-amber-600" />
                Cupos que ve el PÚBLICO (urgencia)
              </p>

              {/* Interruptor: barra y contador «Cupos disponibles» */}
              <div className="flex items-start gap-2">
                <Checkbox
                  id="showQuotaBar"
                  checked={formData.showQuotaBar}
                  onCheckedChange={(checked) =>
                    updateField("showQuotaBar", !!checked)
                  }
                />
                <div className="space-y-0.5">
                  <Label htmlFor="showQuotaBar" className="cursor-pointer text-sm font-semibold">
                    Mostrar barra «Cupos disponibles» al público
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Desmárcalo para OCULTAR la barra y el contador de cupos en
                    la tarjeta pública del evento (el público ve solo el botón
                    de inscripción y la consulta de dorsal).
                  </p>
                </div>
              </div>

              {/* Números que ve el público (editables a mano) */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="publicSpotsRemaining">
                    Cupos disponibles que ve el público
                  </Label>
                  <Input
                    id="publicSpotsRemaining"
                    type="text"
                    inputMode="numeric"
                    value={formData.publicSpotsRemaining}
                    onChange={(e) =>
                      updateField(
                        "publicSpotsRemaining",
                        e.target.value.replace(/[^0-9]/g, "")
                      )
                    }
                    placeholder="Real (máx. − inscritos)"
                    autoComplete="off"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Vacío = mostrar el real. Escribe un número (ej. 25) para
                    que el público lo vea como disponibles — ideal para crear
                    urgencia aunque la BD diga otra cosa.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="publicSpotsMax">
                    Cupo máximo que ve el público
                  </Label>
                  <Input
                    id="publicSpotsMax"
                    type="text"
                    inputMode="numeric"
                    value={formData.publicSpotsMax}
                    onChange={(e) =>
                      updateField(
                        "publicSpotsMax",
                        e.target.value.replace(/[^0-9]/g, "")
                      )
                    }
                    placeholder="Real (Máx. Participantes)"
                    autoComplete="off"
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Vacío = mostrar el real. Ej.: el público ve «25 de 100»
                    sin cambiar el cupo máximo real del evento.
                  </p>
                </div>
              </div>

              {/* Interruptor: enlace «Ver lista de inscritos» */}
              <div className="flex items-start gap-2">
                <Checkbox
                  id="showParticipantsList"
                  checked={formData.showParticipantsList}
                  onCheckedChange={(checked) =>
                    updateField("showParticipantsList", !!checked)
                  }
                />
                <div className="space-y-0.5">
                  <Label htmlFor="showParticipantsList" className="cursor-pointer text-sm font-semibold">
                    Mostrar enlace «Ver lista de inscritos» al público
                  </Label>
                  <p className="text-xs text-muted-foreground">
                    Desmárcalo para OCULTAR el enlace público (la página de
                    inscritos también se bloquea). Tu vista de administrador
                    y el conteo real NUNCA cambian.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* ── Copia de inscripción al correo del cliente/organizador ── */}
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
            <div>
              <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Mail className="size-4 text-emerald-600" />
                Copia de cada inscripción al correo del cliente
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Cada vez que alguien se inscriba, se envía una copia con los
                detalles del atleta y del evento (vía Resend). Escribe uno o
                varios correos separados por coma. Déjalo vacío para no enviar
                copia a nadie.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="notificationEmails">
                Correos de notificación (separados por coma)
              </Label>
              <Input
                id="notificationEmails"
                type="text"
                value={formData.notificationEmails}
                onChange={(e) =>
                  updateField("notificationEmails", e.target.value)
                }
                placeholder="cliente@correo.com, organizador@equipovzl.com"
                autoComplete="off"
              />
              <p className="text-[11px] text-muted-foreground">
                Si el sistema de correo no está configurado, la inscripción
                continúa con normalidad y simplemente no se envía la copia.
              </p>
            </div>
          </div>

          {/* Checkboxes */}
          <div className="flex flex-wrap items-center gap-6 mt-4">
            <div className="flex items-center gap-2">
              <Checkbox
                id="featured"
                checked={formData.featured}
                onCheckedChange={(checked) =>
                  updateField("featured", !!checked)
                }
              />
              <Label htmlFor="featured" className="cursor-pointer">
                Destacado
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="requiresFederationLicense"
                checked={formData.requiresFederationLicense}
                onCheckedChange={(checked) =>
                  updateField("requiresFederationLicense", !!checked)
                }
              />
              <Label htmlFor="requiresFederationLicense" className="cursor-pointer">
                Requiere Licencia Federativa
              </Label>
            </div>
          </div>
        </FormSection>
      </motion.div>

      <motion.div {...fadeUp} transition={{ delay: 0.02 }}>
        <FormSection
          id="distancias"
          title="2 · Distancias del evento"
          icon={<RouteIcon className="size-5 text-red-500" />}
        >
          <p className="text-xs text-muted-foreground mb-4">
            <strong>Distancias libres</strong> — sin listas ni rangos cerrados:
            crea o selecciona cualquier distancia escribiendo su nombre
            ("500 m", "1 km", "2 km", "5 km", "10K", "21K", "1 Milla", la que
            quieras). Cada pestaña tiene <strong>cupo y precio propios</strong>,
            sus <strong>categorías independientes</strong> y sus{" "}
            <strong>dorsales</strong>. Los kilómetros son opcionales (útiles
            para ordenar/mostrar; ej. 500 m = 0.5). Sin pestañas el evento usa
            el modo clásico (categorías generales) — todo sigue funcionando
            igual.
          </p>

          {/* Barra de pestañas dinámicas */}
          {distances.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 mb-4">
              {distances.map((d) => {
                const remaining = distanceRemaining(d);
                const soldOut = remaining != null && remaining <= 0;
                const isActive = activeDistanceKey === d.key;
                return (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => {
                      setActiveDistanceKey(d.key);
                      handleSelectCatTab(d.key);
                    }}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                      isActive
                        ? "border-red-500 bg-red-50 text-red-700 ring-2 ring-red-100"
                        : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                    )}
                  >
                    <span>{d.label || "(sin nombre)"}</span>
                    {d.isRecreativa && (
                      <span className="text-[10px] uppercase text-purple-600 font-semibold">
                        Recreativa
                      </span>
                    )}
                    {d.discapacidad && (
                      <span
                        className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-purple-700"
                        title="Categoría Discapacidad activada en esta distancia"
                      >
                        <Accessibility className="size-3" /> Discapacidad
                      </span>
                    )}
                    {soldOut ? (
                      <Badge className="bg-red-600 text-[10px] text-white hover:bg-red-600">
                        Agotada
                      </Badge>
                    ) : remaining != null ? (
                      <span className="text-[10px] text-emerald-700 font-semibold">
                        {remaining} libres
                      </span>
                    ) : (
                      <span className="text-[10px] text-gray-400">sin límite</span>
                    )}
                    {!d.active && (
                      <span className="text-[10px] text-amber-600">inactiva</span>
                    )}
                  </button>
                );
              })}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddDistance}
                className="border-red-200 text-red-600 hover:bg-red-50"
              >
                <Plus className="size-3.5 mr-1" /> Agregar distancia
              </Button>
            </div>
          )}

          {/* Estado vacío: sin pestañas */}
          {distances.length === 0 && (
            <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50/60 p-4 mb-2 flex flex-col sm:flex-row sm:items-center gap-3">
              <MapPin className="size-5 text-gray-400 shrink-0" />
              <p className="text-xs text-muted-foreground flex-1">
                Sin pestañas de distancia. El evento funciona en{" "}
                <strong>modo clásico</strong>: una sola distancia general y
                categorías globales. Agrega distancias para separar cupo,
                precio, categorías y dorsales por pestaña.
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddDistance}
                className="border-red-200 text-red-600 hover:bg-red-50 shrink-0"
              >
                <Plus className="size-3.5 mr-1" /> Agregar distancia
              </Button>
            </div>
          )}

          {/* Panel de la pestaña activa */}
          {distances.length > 0 && (() => {
            const activeTab = distances.find(
              (d) => d.key === activeDistanceKey
            );
            if (!activeTab) return null;
            const remaining = distanceRemaining(activeTab);
            const soldOut = remaining != null && remaining <= 0;
            const catCount = categories.filter(
              (c) => (c.distanceKey || "") === activeTab.key
            ).length;
            return (
              <div className="rounded-lg border border-red-200 bg-red-50/30 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                    Configuración de
                    <span className="px-2 py-0.5 rounded-md bg-red-600 text-white text-xs">
                      {activeTab.label || "(sin nombre)"}
                    </span>
                    {soldOut && (
                      <Badge className="bg-red-600 text-[10px] text-white hover:bg-red-600">
                        AGOTADA
                      </Badge>
                    )}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="border-red-200 text-red-600 hover:bg-red-50"
                    onClick={() => handleRemoveDistance(activeTab.key)}
                  >
                    <Trash2 className="size-3.5 mr-1" /> Quitar distancia
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Etiqueta */}
                  <div className="space-y-2">
                    <Label htmlFor={`dist-label-${activeTab.key}`}>
                      Nombre visible *
                    </Label>
                    <Input
                      id={`dist-label-${activeTab.key}`}
                      value={activeTab.label}
                      onChange={(e) =>
                        handleUpdateDistance(
                          activeTab.key,
                          "label",
                          e.target.value
                        )
                      }
                      placeholder='Ej: "500 m", "1 km", "5K", "21K", "1 Milla"'
                    />
                  </div>

                  {/* Modalidad/disciplina libre (Triatlón, Duatlón…) */}
                  <div className="space-y-2">
                    <Label htmlFor={`dist-mod-${activeTab.key}`}>
                      Modalidad / disciplina —{" "}
                      <span className="text-[11px] font-normal text-muted-foreground">
                        libre
                      </span>
                    </Label>
                    <Input
                      id={`dist-mod-${activeTab.key}`}
                      value={activeTab.modalidad}
                      onChange={(e) =>
                        handleUpdateDistance(
                          activeTab.key,
                          "modalidad",
                          e.target.value
                        )
                      }
                      placeholder='Ej: "Triatlón", "Duatlón", "Acuatlón", "Carrera"'
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Combina disciplinas en el MISMO evento (Triatlón + Duatlón
                      + Acuatlón el mismo fin de semana): cada pestaña lleva su
                      modalidad y el participante la elige primero. Vacío = la
                      disciplina del evento.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor={`dist-km-${activeTab.key}`}>
                      Distancia (km) —{" "}
                      <span className="text-[11px] font-normal text-muted-foreground">
                        opcional
                      </span>
                    </Label>
                    <Input
                      id={`dist-km-${activeTab.key}`}
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={activeTab.km}
                      onChange={(e) =>
                        handleUpdateDistance(activeTab.key, "km", e.target.value)
                      }
                      placeholder="Ej. 21.5 — vacío si no aplica (ej. 1 Milla)"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Opcional: cualquier valor positivo (ej. 0.5 = 500 m,
                      1, 2, 5, 21.5). El nombre de la pestaña es lo que ve el
                      público.
                    </p>
                  </div>

                  {/* Recreativa */}
                  <div className="space-y-2">
                    <Label>Tipo</Label>
                    <label className="flex items-center gap-2 text-sm cursor-pointer rounded-lg border bg-white px-3 py-2">
                      <Checkbox
                        checked={activeTab.isRecreativa}
                        onCheckedChange={(checked) => {
                          handleUpdateDistance(
                            activeTab.key,
                            "isRecreativa",
                            !!checked
                          );
                        }}
                      />
                      <span>
                        Recreativa / caminata{" "}
                        <span className="text-[11px] text-muted-foreground">
                          (sin km obligatorio)
                        </span>
                      </span>
                    </label>
                  </div>

                  {/* Cupo propio */}
                  <div className="space-y-2">
                    <Label htmlFor={`dist-cupo-${activeTab.key}`}>
                      Cupo propio (0 = sin límite propio)
                    </Label>
                    <Input
                      id={`dist-cupo-${activeTab.key}`}
                      type="number"
                      min="0"
                      value={activeTab.maxParticipants}
                      onChange={(e) =>
                        handleUpdateDistance(
                          activeTab.key,
                          "maxParticipants",
                          e.target.value
                        )
                      }
                    />
                    <p
                      className={cn(
                        "text-[11px] font-medium",
                        soldOut
                          ? "text-red-600"
                          : remaining != null
                            ? "text-emerald-700"
                            : "text-muted-foreground"
                      )}
                    >
                      {soldOut
                        ? `AGOTADA: ${activeTab.taken}/${parseInt(activeTab.maxParticipants, 10)} cupos tomados`
                        : remaining != null
                          ? `Quedan ${remaining} de ${activeTab.maxParticipants} cupos (${activeTab.taken} tomados)`
                          : `Sin límite propio — ${activeTab.taken} inscripción(es) hasta ahora. Aplica el cupo global del evento.`}
                    </p>
                  </div>

                  {/* Precio de la pestaña (moneda propia o heredada) */}
                  <div className="space-y-2">
                    <Label htmlFor={`dist-price-${activeTab.key}`}>
                      Precio {
                        activeTab.currency === "EUR"
                          ? "(EUR €)"
                          : activeTab.currency === "USD"
                            ? "(USD $)"
                            : activeTab.currency === "COP"
                              ? "(COP $)"
                              : "(hereda del evento)"
                      }
                    </Label>
                    <Input
                      id={`dist-price-${activeTab.key}`}
                      type="number"
                      step="0.01"
                      min="0"
                      value={activeTab.price}
                      onChange={(e) =>
                        handleUpdateDistance(
                          activeTab.key,
                          "price",
                          e.target.value
                        )
                      }
                    />
                  </div>

                  {/* Moneda de ESTA pestaña (tasa BCV) */}
                  <div className="space-y-2">
                    <Label htmlFor={`dist-currency-${activeTab.key}`}>
                      Moneda de la pestaña
                    </Label>
                    <Select
                      value={activeTab.currency || "inherit"}
                      onValueChange={(v) =>
                        handleUpdateDistance(
                          activeTab.key,
                          "currency",
                          v === "inherit" ? "" : v
                        )
                      }
                    >
                      <SelectTrigger id={`dist-currency-${activeTab.key}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="inherit">
                          Heredar ({currencyLabelFor("")})
                        </SelectItem>
                        <SelectItem value="USD">$ Dólares (USD)</SelectItem>
                        <SelectItem value="EUR">€ Euros (EUR)</SelectItem>
                        <SelectItem value="COP">$ Pesos colombianos (COP)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Precio Bs de la pestaña (calculable con la tasa BCV) */}
                  <div className="space-y-2">
                    <Label htmlFor={`dist-priceBs-${activeTab.key}`}>
                      Precio Bs (referencia)
                    </Label>
                    <Input
                      id={`dist-priceBs-${activeTab.key}`}
                      type="number"
                      step="0.01"
                      min="0"
                      value={activeTab.priceBs}
                      onChange={(e) =>
                        handleUpdateDistance(
                          activeTab.key,
                          "priceBs",
                          e.target.value
                        )
                      }
                    />
                    {(() => {
                      const bs = calcBs(activeTab.price, activeTab.currency);
                      return bs != null ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateDistance(
                              activeTab.key,
                              "priceBs",
                              String(bs)
                            )
                          }
                          className="text-[11px] font-medium text-emerald-700 hover:underline inline-flex items-center gap-1"
                        >
                          <Calculator className="size-3" /> ≈ Bs. {bs.toLocaleString("es-VE", { maximumFractionDigits: 2 })} — usar tasa BCV
                        </button>
                      ) : (
                        <p className="text-[11px] text-amber-600">
                          Tasa BCV no disponible — configúrala arriba o escribe el Bs a mano
                        </p>
                      );
                    })()}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-sm cursor-pointer">
                      <Checkbox
                        checked={activeTab.active}
                        onCheckedChange={(checked) =>
                          handleUpdateDistance(
                            activeTab.key,
                            "active",
                            !!checked
                          )
                        }
                      />
                      <span>
                        Activa (visible al público){" "}
                        {!activeTab.active && (
                          <span className="text-[11px] text-amber-600">
                            — el público NO podrá inscribirse en esta distancia
                          </span>
                        )}
                      </span>
                    </label>
                    {/* ── Discapacidad (Task B): activación INDEPENDIENTE por pestaña ── */}
                    <label className="flex items-start gap-2 text-sm cursor-pointer">
                      <Checkbox
                        checked={activeTab.discapacidad}
                        onCheckedChange={(checked) =>
                          handleToggleDiscapacidad(activeTab.key, !!checked)
                        }
                        aria-label={`Categoría Discapacidad en ${activeTab.label || "esta distancia"}`}
                      />
                      <span>
                        <span className="inline-flex items-center gap-1 font-medium text-purple-700">
                          <Accessibility className="size-3.5" />
                          Categoría Discapacidad en esta distancia
                        </span>
                        <span className="text-[11px] text-muted-foreground block">
                          {activeTab.discapacidad
                            ? "Activa: el público ve la casilla «Persona con discapacidad» al elegir esta distancia y la categoría se asigna sin tocar la fecha de nacimiento."
                            : "Actívala para que el público pueda declararse persona con discapacidad en esta distancia (se crea la categoría «Discapacidad» en su tabla)."}
                        </span>
                      </span>
                    </label>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {catCount} categoría(s) en esta pestaña · los dorsales y
                    cajas se reparten en «4 · Módulo generador de categorías»
                    con esta pestaña activa
                  </p>
                </div>
              </div>
            );
          })()}
        </FormSection>
      </motion.div>

      {/* ─── Datos de Pago del Evento ───────────────────────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.04 }}>
        <FormSection
          id="pago-cajas"
          title="3 · Datos de pago"
          icon={<Landmark className="size-5 text-red-500" />}
        >

          <div className="space-y-5">
            {/* Selección MANUAL de métodos y pasarelas de pago del evento:
                nada se activa automáticamente al crear o editar — el público
                ve ÚNICAMENTE lo marcado aquí. Un evento que cobra exige al
                menos un método; uno gratuito puede quedar sin ninguno. */}
            <div className="space-y-2">
              <Label className="flex items-center gap-1 text-sm font-semibold">
                <CreditCard className="size-3.5" /> Métodos y pasarelas de pago del evento
              </Label>
              <p className="text-xs text-muted-foreground">
                Marca ÚNICAMENTE los métodos o pasarelas que aplican para ESTE
                evento — en la inscripción pública el corredor verá solo estos.
                Nada se activa solo: si no marcas ninguno, el evento debe ser
                gratuito para poder guardar.
              </p>
              {mode === "edit" &&
                parsePaymentMethodsEnabled(
                  String(initialData?.paymentMethodsEnabled || "")
                ).length === 0 && (
                  <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                    Evento existente sin selección guardada: hoy el público ve
                    todos los métodos (por eso aparecen marcados). Deja solo
                    los que apliquen y guarda para dejarlo fijo.
                  </p>
                )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ENABLED_PAYMENT_METHOD_IDS.map((id) => {
                  const selected = parsePaymentMethodsEnabled(
                    formData.paymentMethodsEnabled
                  ).includes(id);
                  const accountCount = (() => {
                    try {
                      const arr = JSON.parse(formData.paymentAccounts || "[]");
                      return Array.isArray(arr)
                        ? arr.filter((a) => a?.method === id).length
                        : 0;
                    } catch {
                      return 0;
                    }
                  })();
                  return (
                    <label
                      key={id}
                      className={cn(
                        "flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors",
                        selected
                          ? "border-red-300 bg-red-50/60 ring-1 ring-red-100"
                          : "border-gray-200 bg-white hover:bg-gray-50"
                      )}
                    >
                      <Checkbox
                        checked={selected}
                        onCheckedChange={(checked) => {
                          const current = parsePaymentMethodsEnabled(
                            formData.paymentMethodsEnabled
                          );
                          const next = checked
                            ? [...current, id]
                            : current.filter((m) => m !== id);
                          updateField(
                            "paymentMethodsEnabled",
                            normalizePaymentMethodsEnabled(next)
                          );
                        }}
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-gray-900">
                          {PAYMENT_METHOD_LABELS[id]}
                        </span>
                        <span className="block text-[11px] text-muted-foreground">
                          {accountCount > 0
                            ? `${accountCount} cuenta(s) configurada(s) para este método`
                            : "Sin cuenta configurada — el corredor verá las demás cuentas del evento"}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Cuentas de destino de pago (visibles solo en el Paso 3 del wizard).
                El panel "Dorsales y Cajas de entrega" (con los Cortes de caja)
                vive en la sección 4, debajo de la tabla de categorías. */}
            <div className="space-y-2">
              <Label className="flex items-center gap-1 text-sm font-semibold">
                <HandCoins className="size-3.5" /> Cuentas para pagar (Pago Móvil, Zelle, Binance, Cashea…)
              </Label>
              <p className="text-xs text-muted-foreground">
                Estas cuentas se muestran al corredor únicamente en el Paso 3
                (Pago) del formulario de inscripción.
              </p>
              <PaymentAccountsEditor
                value={formData.paymentAccounts}
                onChange={(json) => updateField("paymentAccounts", json)}
              />
            </div>

          </div>
        </FormSection>
      </motion.div>

      {/* 3b · Comprobantes de pago (SOLO edición): storage por evento
          /comprobantes/{eventId}/ + limpieza física + migración del base64 */}
      {mode === "edit" && eventId && (
        <motion.div {...fadeUp} transition={{ delay: 0.06 }}>
          <FormSection
            id="comprobantes-storage"
            title="3b · Comprobantes de pago (storage y limpieza)"
            icon={<UploadCloud className="size-5 text-red-500" />}
          >
            <ComprobantesStorageSection eventId={eventId} />
          </FormSection>
        </motion.div>
      )}

      <motion.div {...fadeUp} transition={{ delay: 0.06 }}>
        <FormSection
          id="categorias"
          title="4 · Módulo generador de categorías"
          icon={<Sparkles className="size-5 text-red-500" />}
        >

          {/* Selector de pestaña del módulo de categorías: cada distancia
              tiene SUS categorías; "General" = categorías del evento sin
              distancia (modo clásico). Solo aparece con pestañas creadas. */}
          {distances.length > 0 && (
            <div className="rounded-lg border border-gray-200 bg-gray-50/60 p-3 mb-4">
              <p className="text-xs font-semibold text-gray-700 mb-2 flex items-center gap-1.5">
                <RouteIcon className="size-3.5 text-red-500" />
                Estás editando las categorías de:
              </p>
              <div className="flex flex-wrap gap-2">
                {distances.map((d) => {
                  const count = categories.filter(
                    (c) => (c.distanceKey || "") === d.key
                  ).length;
                  const isActive = activeCatKey === d.key;
                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => handleSelectCatTab(d.key)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                        isActive
                          ? "border-red-500 bg-red-50 text-red-700 ring-2 ring-red-100"
                          : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                      )}
                    >
                      {d.label || "(sin nombre)"}
                      <span className="text-[10px] text-gray-400">({count})</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => handleSelectCatTab("")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                    activeCatKey === ""
                      ? "border-red-500 bg-red-50 text-red-700 ring-2 ring-red-100"
                      : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                  )}
                >
                  General (sin distancia)
                  <span className="text-[10px] text-gray-400">
                    ({categories.filter((c) => !c.distanceKey).length})
                  </span>
                </button>
              </div>
              {activeCatKey &&
                distances.some(
                  (d) => d.key === activeCatKey && d.isRecreativa
                ) && (
                  <p className="text-[11px] text-purple-600 mt-2">
                    Pestaña RECREATIVA: si no necesitas categorías, deja la
                    tabla vacía — los inscritos entran sin categoría competitiva
                    (Recreativa sin categorías).
                  </p>
                )}
              {/* CONEXIÓN con la estructura superior: los valores base de la
                  pestaña activa (modalidad/disciplina, km y precio) alimentan
                  el generador, las plantillas y la tabla de esta pestaña. */}
              {(() => {
                const tab = distances.find((d) => d.key === activeCatKey);
                if (!tab) return null;
                const bits: string[] = [];
                if (tab.modalidad.trim()) bits.push(tab.modalidad.trim());
                if (tab.km.trim()) bits.push(`${tab.km.trim()} km`);
                if ((tab.price || "").trim())
                  bits.push(
                    `${tab.price.trim()} ${currencyLabelFor(tab.currency)}`
                  );
                if (bits.length === 0) return null;
                return (
                  <p className="text-[11px] text-emerald-700 mt-2 flex items-center gap-1 flex-wrap">
                    <span className="font-semibold">Valores base definidos arriba:</span>
                    <span>{bits.join(" · ")}</span>
                    <span className="text-muted-foreground">
                      — el generador, las plantillas y las filas nuevas/vacías los heredan (Dist. KM y precio).
                    </span>
                  </p>
                );
              })()}
            </div>
          )}

          {/* Discipline selector + presets */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div className="space-y-2">
              <Label>Disciplina / Tipo de Deporte</Label>
              <Select
                value={formData.sportType}
                onValueChange={(v) => {
                  updateField("sportType", v);
                  setSelectedPresetId("");
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="running">
                    <span className="flex items-center gap-2">
                      <Activity className="size-4" /> Atletismo / Carreras
                    </span>
                  </SelectItem>
                  <SelectItem value="mtb">
                    <span className="flex items-center gap-2">
                      <Bike className="size-4" /> Ciclismo MTB
                    </span>
                  </SelectItem>
                  <SelectItem value="mtb-ruta">
                    <span className="flex items-center gap-2">
                      <Bike className="size-4" /> Ciclismo Ruta
                    </span>
                  </SelectItem>
                  <SelectItem value="triathlon">
                    <span className="flex items-center gap-2">
                      <Zap className="size-4" /> Triatlón
                    </span>
                  </SelectItem>
                  <SelectItem value="trail">
                    <span className="flex items-center gap-2">
                      <Activity className="size-4" /> Trail / Trekking
                    </span>
                  </SelectItem>
                  <SelectItem value="virtual">
                    <span className="flex items-center gap-2">
                      <Radio className="size-4" /> Virtual
                    </span>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Plantilla de Categorías</Label>
              <Select
                value={selectedPresetId}
                onValueChange={(v) => {
                  setSelectedPresetId(v);
                  handleLoadPreset(v);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar plantilla..." />
                </SelectTrigger>
                <SelectContent>
                  {availablePresets.map((preset) => (
                    <SelectItem key={preset.id} value={preset.id}>
                      {preset.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Intervalo de Edad</Label>
              <Select
                value={formData.categoryInterval}
                onValueChange={(v) => updateField("categoryInterval", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="5">Cada 5 años</SelectItem>
                  <SelectItem value="10">Cada 10 años</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* ── Cálculo de Edad (regla general por evento) ──
              Define cómo se calcula la edad de competencia que rige la
              asignación automática de categorías y el bloqueo por edad
              mínima, tanto en el formulario público como en el backend.
              Año Calendario es la opción POR DEFECTO (normativa de las
              carreras: la edad que el participante cumple durante el año
              del evento, hasta el 31 de diciembre). */}
          <div className="mb-4 border rounded-lg p-4 space-y-3">
            <div>
              <Label className="text-sm font-semibold">Cálculo de Edad de Competencia</Label>
              <p className="text-xs text-muted-foreground mt-1">
                Define cómo se calcula la edad del participante para asignar su categoría y validar la edad mínima.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => updateField("ageCalcMode", "calendar_year")}
                className={cn(
                  "text-left p-3 rounded-lg border-2 transition-all",
                  formData.ageCalcMode !== "event_day"
                    ? "border-red-400 bg-red-50"
                    : "border-gray-200 hover:border-gray-300"
                )}
              >
                <p className="text-sm font-semibold">Año Calendario (recomendado)</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Edad = Año del evento − Año de nacimiento. Cuenta la edad que el participante cumple durante ese
                  año (hasta el 31 de diciembre). Ej.: cumple 15 en diciembre del año de la carrera → compite con 15.
                </p>
              </button>
              <button
                type="button"
                onClick={() => updateField("ageCalcMode", "event_day")}
                className={cn(
                  "text-left p-3 rounded-lg border-2 transition-all",
                  formData.ageCalcMode === "event_day"
                    ? "border-red-400 bg-red-50"
                    : "border-gray-200 hover:border-gray-300"
                )}
              >
                <p className="text-sm font-semibold">Fecha exacta del evento</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Edad cumplida exacta al día de la carrera (día, mes y año). Solo para eventos puntuales que lo
                  requieran.
                </p>
              </button>
            </div>
          </div>

          {/* ── Mis plantillas guardadas (biblioteca reutilizable) ──
              Además de generar cada 5/10 años, el organizador puede guardar
              SUS PROPIAS plantillas con nombre y reutilizarlas en futuros
              eventos o distancias. Aplicar una SOLO llena la pestaña activa
              (aislamiento por distancia). */}
          <div className="mb-4 border rounded-lg p-4 bg-amber-50/40 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <Label className="text-sm font-semibold flex items-center gap-1.5">
                <Bookmark className="size-4 text-amber-600" />
                Mis plantillas guardadas
              </Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="border-amber-300 text-amber-700 hover:bg-amber-100"
                onClick={() => setShowTplSaveForm((v) => !v)}
                disabled={visibleCategories.length === 0}
              >
                <Save className="size-3.5 mr-1" />
                Guardar pestaña actual como plantilla
              </Button>
            </div>
            {showTplSaveForm && (
              <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                <Input
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="Nombre de la plantilla (ej. 21K por edades cada 5)"
                  className="h-9 flex-1"
                  maxLength={60}
                />
                <Button
                  type="button"
                  size="sm"
                  className="gradient-primary text-white border-0"
                  onClick={handleSaveTemplate}
                  disabled={tplSaving}
                >
                  {tplSaving ? (
                    <VbrLoader className="size-3.5" />
                  ) : (
                    <Save className="size-3.5" />
                  )}
                  Guardar
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowTplSaveForm(false);
                    setTplName("");
                  }}
                >
                  Cancelar
                </Button>
              </div>
            )}
            {savedTemplates.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {savedTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="inline-flex items-center rounded-md border border-amber-200 bg-white overflow-hidden text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadTemplate(tpl)}
                      className="h-8 px-3 font-medium text-left hover:bg-amber-50"
                      title={`Aplicar "${tpl.name}" a la pestaña activa (${tpl.rowCount} categorías)`}
                    >
                      {tpl.name}
                      <span className="text-muted-foreground font-normal">
                        {" \u00b7 "}{tpl.rowCount} cat.
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTemplate(tpl)}
                      className="h-8 w-8 inline-flex items-center justify-center text-red-500 hover:bg-red-50"
                      aria-label={`Eliminar plantilla ${tpl.name}`}
                      title="Eliminar plantilla"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              !showTplSaveForm && (
                <p className="text-xs text-muted-foreground">
                  Aún no hay plantillas guardadas. Arma las categorías de una pestaña (a mano, con las plantillas predefinidas o el generador) y guárdalas con un nombre para reutilizarlas en futuros eventos o distancias.
                </p>
              )
            )}
            <p className="text-xs text-muted-foreground">
              Clic en una plantilla la aplica SOLO a la pestaña seleccionada arriba (reemplaza sus categorías; las demás pestañas no se tocan). Los lotes de dorsales no se copian: repártelos con "Dorsales y Cajas".
            </p>
          </div>

          {/* Available categories from preset with checkboxes */}
          {availableCategories.length > 0 && (
            <div className="mb-4 border rounded-lg p-4 bg-gray-50/50">
              <div className="flex items-center justify-between mb-3">
                <Label className="text-sm font-semibold">
                  Categorías Predefinidas ({availableCategories.length})
                </Label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const allAsRows = availableCategories.map((c) => ({
                        name: c.label,
                        minAge: c.minAge,
                        maxAge: c.maxAge,
                        gender: c.gender || "MIXTO",
                        distanceKm: "",
                        price: "",
                        bibStart: "",
                        bibEnd: "",
                        distanceKey: activeCatKey,
                      }));
                      // Las celdas vacías las llena replaceActiveCatRows con
                      // los valores base de la pestaña (km/precio)
                      replaceActiveCatRows(allAsRows);
                    }}
                  >
                    <Plus className="size-3 mr-1" /> Activar Todas
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => replaceActiveCatRows([])}
                  >
                    <Trash2 className="size-3 mr-1" /> Limpiar
                  </Button>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto">
                {availableCategories.map((cat) => {
                  const isActive = categories.some(
                    (c) =>
                      (c.distanceKey || "") === activeCatKey &&
                      c.name === cat.label
                  );
                  return (
                    <label
                      key={cat.value}
                      className={cn(
                        "flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition-colors text-xs",
                        isActive
                          ? "border-red-300 bg-red-50/50"
                          : "border-gray-200 hover:bg-white"
                      )}
                    >
                      <Checkbox
                        checked={isActive}
                        onCheckedChange={(checked) => {
                          if (checked) {
                            // CONEXIÓN: la fila hereda km/precio definidos
                            // arriba en la pestaña (o los del evento)
                            const tab = distances.find(
                              (d) => d.key === activeCatKey
                            );
                            const tabKm = (tab?.km || "").trim();
                            const tabPrice =
                              ((tab?.price || "").trim() ||
                                (formData.price || "").trim()) ||
                              "0";
                            setCategories((prev) => [
                              ...prev,
                              {
                                name: cat.label,
                                minAge: cat.minAge,
                                maxAge: cat.maxAge,
                                gender: cat.gender || "MIXTO",
                                distanceKm: tabKm,
                                price: tabPrice,
                                bibStart: "",
                                bibEnd: "",
                                distanceKey: activeCatKey,
                              },
                            ]);
                          } else {
                            setCategories((prev) =>
                              prev.filter(
                                (c) =>
                                  !(
                                    (c.distanceKey || "") === activeCatKey &&
                                    c.name === cat.label
                                  )
                              )
                            );
                          }
                        }}
                      />
                      <div className="flex-1">
                        <div className="font-medium">{cat.label}</div>
                        <div className="text-muted-foreground text-[10px]">
                          {cat.gender === "M"
                            ? "Masculino"
                            : cat.gender === "F"
                            ? "Femenino"
                            : "Mixto"}
                          {cat.profile && ` · ${cat.profile}`}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Action buttons */}
          <div className="flex flex-wrap gap-3 mb-2 items-center">
            <p className="text-xs text-muted-foreground basis-full">
              Ordena la tabla con <strong>drag & drop / ↑↓</strong> (la fila 1 lleva los dorsales más bajos: pon primero Élite, luego Juvenil y de menor a mayor edad) y usa el panel <strong>Dorsales y Cajas</strong> para repartir bloques limpios. Si una categoría no tiene lote, el servidor calcula uno implícito con ese mismo orden al aprobar inscripciones.
            </p>
            <p className="text-xs text-muted-foreground basis-full">
              Las plantillas y los botones <strong>Generar</strong> SOLO llenan la pestaña seleccionada arriba (cada distancia conserva sus propias categorías; p. ej. 2K, 3K, 1 Milla, 10K y 21K pueden llevar reglas distintas).
            </p>
            <Button
              type="button"
              variant="outline"
              className="border-red-200 text-red-600 hover:bg-red-50"
              onClick={() => handleGenerateCategories(5)}
            >
              <Sparkles className="size-4" />
              Generar 5 años
            </Button>
            <Button
              type="button"
              variant="outline"
              className="border-red-200 text-red-600 hover:bg-red-50"
              onClick={() => handleGenerateCategories(10)}
            >
              <Sparkles className="size-4" />
              Generar 10 años
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowSpecialCategoryForm(!showSpecialCategoryForm)}
            >
              <Plus className="size-4" />
              Agregar Categoría Especial
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleAddBlankCategoryRow}
              title="Agrega una fila en blanco: escribe nombre, edades, género, modalidad, km y precio directamente en la tabla"
            >
              <Plus className="size-4" />
              Agregar fila en blanco
            </Button>
            {bibOverlapError(categories) && (
              <p className="text-xs text-red-600 font-medium self-center">
                {bibOverlapError(categories)}
              </p>
            )}
          </div>

          {/* Special Category Form */}
          {showSpecialCategoryForm && (
            <div className="mb-4 border rounded-lg p-4 bg-purple-50/30 space-y-3">
              <Label className="text-base font-semibold text-purple-700">
                Nueva Categoría Especial
              </Label>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Nombre</Label>
                  <Input
                    value={newSpecialCat.name}
                    onChange={(e) =>
                      setNewSpecialCat({ ...newSpecialCat, name: e.target.value })
                    }
                    placeholder="Ej: Dupla Familiar"
                    className="h-8 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Género</Label>
                  <Select
                    value={newSpecialCat.gender}
                    onValueChange={(v) =>
                      setNewSpecialCat({ ...newSpecialCat, gender: v })
                    }
                  >
                    <SelectTrigger className="h-8 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="M">Masculino</SelectItem>
                      <SelectItem value="F">Femenino</SelectItem>
                      <SelectItem value="MIXTO">Mixto</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Distancia (KM)</Label>
                  <Input
                    type="number"
                    step="0.1"
                    value={newSpecialCat.distanceKm}
                    onChange={(e) =>
                      setNewSpecialCat({ ...newSpecialCat, distanceKm: e.target.value })
                    }
                    placeholder="Ej: 10"
                    className="h-8 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Edad Mínima</Label>
                  <Input
                    type="number"
                    value={newSpecialCat.minAge}
                    onChange={(e) =>
                      setNewSpecialCat({ ...newSpecialCat, minAge: parseInt(e.target.value) || 0 })
                    }
                    className="h-8 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Edad Máxima</Label>
                  <Input
                    type="number"
                    value={newSpecialCat.maxAge}
                    onChange={(e) =>
                      setNewSpecialCat({ ...newSpecialCat, maxAge: parseInt(e.target.value) || 99 })
                    }
                    className="h-8 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Precio (USD)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={newSpecialCat.price}
                    onChange={(e) =>
                      setNewSpecialCat({ ...newSpecialCat, price: e.target.value })
                    }
                    className="h-8 text-sm"
                  />
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                className="gradient-primary text-white border-0"
                onClick={() => {
                  if (!newSpecialCat.name) {
                    toast({ title: "El nombre es obligatorio", variant: "destructive" });
                    return;
                  }
                  setCategories((prev) => [...prev, { ...newSpecialCat, distanceKey: activeCatKey }]);
                  setNewSpecialCat({
                    name: "",
                    gender: "MIXTO",
                    minAge: 0,
                    maxAge: 99,
                    distanceKm: "",
                    price: formData.price || "0",
                    bibStart: "",
                    bibEnd: "",
                  });
                  setShowSpecialCategoryForm(false);
                }}
              >
                <Plus className="size-3 mr-1" /> Agregar
              </Button>
            </div>
          )}

          {/* Category Table (filas de la pestaña activa; con pestañas, cada
              distancia muestra SOLO sus categorías) */}
          {visibleCategories.length > 0 && (
            <div className="border rounded-lg overflow-hidden">
              {/* Contenedor con scroll lateral (vertical) e inferior (horizontal)
                  SIEMPRE visibles (.vbr-scroll) y enfocable con Tab / clic en zona
                  libre: así el organizador se mueve con las FLECHAS del teclado,
                  AvPág/RePág, Inicio/Fin — comportamiento nativo de los contenedores
                  con scroll que reciben foco. max-h-[70vh] muestra la mayor parte de
                  la tabla sin cortar la página. */}
              <div
                ref={tableScrollRef}
                tabIndex={0}
                role="region"
                aria-label="Tabla de categorías — área con scroll: usa las barras lateral e inferior o las flechas del teclado para moverte"
                className="vbr-scroll overflow-x-auto max-h-[70vh] overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-red-400/70"
              >
                {/* El Género es un Select con las 4 opciones (M/F/MIXTO/DUPLAS)
                    en cada fila — ya no se necesita datalist de sugerencias. */}
                {/* TABLA FIJA (table-fixed): las anchuras de las columnas son
                    EXACTAS (antes el auto-layout las ignoraba y aplastaba
                    Nombre a ~140px). Nombre w-40 — a los nombres cortos tipo
                    "15-18 M" les sobraba media columna con w-60 y ese espacio
                    se reparte donde duele: Desde/Hasta w-20 (4 dígitos cómodos
                    y legibles) y Modalidad w-30 ("Individual" sin recorte);
                    las edades muestran 2-3 dígitos holgados y la suma (1098px)
                    cabe sin scroll interno en pantallas normales (min-w solo
                    como fallback móvil). El Género es un Select con las 4
                    opciones (M/F/MIXTO/DUPLAS) en cada fila. */}
                <Table className="table-fixed min-w-[900px] [&_input]:[appearance:textfield] [&_input::-webkit-outer-spin-button]:appearance-none [&_input::-webkit-inner-spin-button]:appearance-none">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs w-14 whitespace-nowrap">Orden</TableHead>
                      <TableHead className="text-xs w-40 whitespace-nowrap">Nombre</TableHead>
                      <TableHead className="text-xs w-28 whitespace-nowrap">Género</TableHead>
                      <TableHead className="text-xs w-18 whitespace-nowrap">Edad mín.</TableHead>
                      <TableHead className="text-xs w-18 whitespace-nowrap">Edad máx.</TableHead>
                      <TableHead className="text-xs w-30 whitespace-nowrap">Modalidad</TableHead>
                      <TableHead className="text-xs w-16 whitespace-nowrap">Dist. KM</TableHead>
                      <TableHead className="text-xs w-16 whitespace-nowrap">Precio</TableHead>
                      <TableHead className="text-xs w-20 whitespace-nowrap" title="Dorsal inicial del tramo de esta categoría">Desde</TableHead>
                      <TableHead className="text-xs w-20 whitespace-nowrap" title="Dorsal final del tramo de esta categoría">Hasta</TableHead>
                      <TableHead className="text-xs w-[130px]"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleCategories.map((cat, idx) => (
                      <TableRow
                        /* Clave ESTABLE por fila (id real o posición): nunca
                           incluye el nombre — antes, cada tecla en el nombre
                           cambiaba la key y React DESMONTABA el input a mitad
                           de la edición (el campo perdía el foco al escribir). */
                        key={cat.id || `row-${idx}`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
                          if (dragOverIndex !== idx) setDragOverIndex(idx);
                        }}
                        onDragLeave={() =>
                          setDragOverIndex((cur) => (cur === idx ? null : cur))
                        }
                        onDrop={(e) => {
                          e.preventDefault();
                          const from = dragIndex ?? Number(e.dataTransfer?.getData("text/plain"));
                          setDragIndex(null);
                          setDragOverIndex(null);
                          if (Number.isFinite(from)) moveCategory(Number(from), idx);
                        }}
                        className={cn(
                          dragIndex === idx && "opacity-50",
                          dragOverIndex === idx && dragIndex !== null && dragIndex !== idx &&
                            "bg-red-50/70 border-t-2 border-t-red-400"
                        )}
                      >
                        <TableCell>
                          <div className="flex items-center gap-1">
                            {/* El DRAG vive SOLO en la manija: con draggable en
                                la fila, el navegador interceptaba el arrastre
                                del mouse dentro de los inputs (no se podía
                                seleccionar texto) y los Select se cerraban al
                                hacer clic. El botón ↑/↓ sigue disponible y el
                                resto de la fila queda libre para editar. */}
                            <span
                              draggable
                              onDragStart={(e) => {
                                setDragIndex(idx);
                                if (e.dataTransfer) {
                                  e.dataTransfer.effectAllowed = "move";
                                  try {
                                    e.dataTransfer.setData("text/plain", String(idx));
                                  } catch {}
                                }
                              }}
                              onDragEnd={() => {
                                setDragIndex(null);
                                setDragOverIndex(null);
                              }}
                              className="flex items-center cursor-grab active:cursor-grabbing text-muted-foreground hover:text-red-500"
                              title="Arrastra desde aquí para reordenar (los campos se quedan libres para editar)"
                            >
                              <GripVertical className="size-4" />
                            </span>
                            <span className="text-xs font-mono text-muted-foreground w-5 text-center">
                              {idx + 1}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5 min-w-0">
                          <Input
                            value={cat.name}
                            onChange={(e) =>
                              handleUpdateCategory(idx, "name", e.target.value)
                            }
                            className="h-8 text-sm w-full min-w-0"
                            title={cat.name}
                            /* Ancho FIJO de la columna: el input NO se estira al
                               escribir (antes crecía con cada tecla y desplazaba
                               las columnas vecinas). El texto largo se desplaza
                               dentro del propio campo (el title lo muestra
                               completo) y las columnas NUNCA se mueven. */
                          />
                          {cat.isDiscapacidad && (
                            <Badge
                              className="shrink-0 bg-purple-600 text-[10px] text-white hover:bg-purple-600"
                              title="Categoría Discapacidad (personas con discapacidad) de esta pestaña"
                            >
                              <Accessibility className="mr-1 size-3" /> Discapacidad
                            </Badge>
                          )}
                          </div>
                        </TableCell>
                        <TableCell>
                          {/* GÉNERO desplegable SIEMPRE con las 4 opciones:
                              Masculino, Femenino, Mixto y Duplas — en cualquier
                              distancia/categoría (10K, 5K, caminata…). Si la
                              fila tenía un valor personalizado distinto se
                              conserva como opción extra hasta cambiarlo.
                              Elegir "Duplas" activa también la modalidad Dupla
                              para que la combinación quede consistente. */}
                          <Select
                            value={cat.gender}
                            onValueChange={(v) => {
                              handleUpdateCategory(idx, "gender", v);
                              if (v === "DUPLAS") {
                                handleUpdateCategory(idx, "modality", "DUPLA");
                              }
                            }}
                          >
                            <SelectTrigger
                              className={cn(
                                "h-8 w-full px-2 text-xs font-semibold rounded-md border",
                                cat.gender === "M"
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : cat.gender === "F"
                                    ? "bg-pink-50 text-pink-700 border-pink-200"
                                    : cat.gender === "MIXTO"
                                      ? "bg-purple-50 text-purple-700 border-purple-200"
                                      : cat.gender === "DUPLAS"
                                        ? "bg-amber-50 text-amber-700 border-amber-200"
                                        : ""
                              )}
                              title="Género de la categoría: Masculino, Femenino, Mixto o Duplas"
                              aria-label={`Género de ${cat.name || "categoría"}`}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="M">Masculino</SelectItem>
                              <SelectItem value="F">Femenino</SelectItem>
                              <SelectItem value="MIXTO">Mixto</SelectItem>
                              <SelectItem value="DUPLAS">Duplas</SelectItem>
                              {cat.gender &&
                                !["M", "F", "MIXTO", "DUPLAS"].includes(
                                  cat.gender
                                ) && (
                                  <SelectItem value={cat.gender}>
                                    Personalizado: {cat.gender}
                                  </SelectItem>
                                )}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          {/* EDAD MÍNIMA editable (antes era solo lectura:
                              la columna se recalculaba desde el nombre). */}
                          <Input
                            type="number"
                            min="0"
                            max="120"
                            value={String(cat.minAge)}
                            onChange={(e) =>
                              handleUpdateCategory(idx, "minAge", e.target.value)
                            }
                            className="h-8 text-sm w-full"
                            aria-label={`Edad mínima de ${cat.name || "categoría"}`}
                          />
                        </TableCell>
                        <TableCell>
                          {/* EDAD MÁXIMA editable (99/999 = abierta; el wizard
                              público ya trata 0 y ≥100 como "sin tope"). */}
                          <Input
                            type="number"
                            min="0"
                            value={String(cat.maxAge)}
                            onChange={(e) =>
                              handleUpdateCategory(idx, "maxAge", e.target.value)
                            }
                            className="h-8 text-sm w-full"
                            aria-label={`Edad máxima de ${cat.name || "categoría"}`}
                          />
                        </TableCell>
                        <TableCell>
                          {/* MODALIDAD editable por fila: individual o dupla.
                              Se guarda con el evento (Category.modality). */}
                          <Select
                            value={cat.modality === "DUPLA" ? "DUPLA" : "INDIVIDUAL"}
                            onValueChange={(v) =>
                              handleUpdateCategory(idx, "modality", v)
                            }
                          >
                            <SelectTrigger
                              className={cn(
                                "h-8 w-full px-2 text-xs font-semibold rounded-md border",
                                cat.modality === "DUPLA"
                                  ? "bg-amber-50 text-amber-700 border-amber-200"
                                  : "bg-slate-50 text-slate-700 border-slate-200"
                              )}
                              title="Modalidad de la categoría: individual o dupla"
                              aria-label={`Modalidad de ${cat.name || "categoría"}`}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="INDIVIDUAL">Individual</SelectItem>
                              <SelectItem value="DUPLA">Dupla (mixta o pareja)</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="0.1"
                            min="0"
                            value={cat.distanceKm}
                            onChange={(e) =>
                              handleUpdateCategory(
                                idx,
                                "distanceKm",
                                e.target.value
                              )
                            }
                            className="h-8 text-sm w-full"
                            placeholder="—"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="0.01"
                            min="0"
                            value={cat.price}
                            onChange={(e) =>
                              handleUpdateCategory(idx, "price", e.target.value)
                            }
                            className="h-8 text-sm w-full"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min="1"
                            value={cat.bibStart}
                            onChange={(e) =>
                              handleUpdateCategory(idx, "bibStart", e.target.value)
                            }
                            className="h-8 text-sm w-full font-mono px-2"
                            placeholder="—"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min="1"
                            value={cat.bibEnd}
                            onChange={(e) =>
                              handleUpdateCategory(idx, "bibEnd", e.target.value)
                            }
                            className="h-8 text-sm w-full font-mono px-2"
                            placeholder="—"
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-0.5">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:text-red-600 disabled:opacity-30"
                              disabled={idx === 0}
                              onClick={() => moveCategory(idx, idx - 1)}
                              aria-label={`Subir ${cat.name} una posición`}
                              title="Subir"
                            >
                              <ArrowUp className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:text-red-600 disabled:opacity-30"
                              disabled={idx === visibleCategories.length - 1}
                              onClick={() => moveCategory(idx, idx + 1)}
                              aria-label={`Bajar ${cat.name} una posición`}
                              title="Bajar"
                            >
                              <ArrowDown className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:text-blue-600"
                              onClick={() => handleCloneCategory(idx)}
                              aria-label={`Clonar ${cat.name}`}
                              title="Clonar categoría (copia sin dorsales, insertada debajo)"
                            >
                              <Copy className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:text-red-600"
                              onClick={() => handleDeleteCategory(idx)}
                              aria-label={`Eliminar ${cat.name}`}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <div className="border-t px-4 py-2 bg-muted/30 flex flex-wrap items-center justify-between gap-2">
                {/* INDICADOR EN VIVO DE DORSALES LIBRES: se recalcula en cada
                    tecla de Desde/Hasta — franja compacta con los huecos sin
                    cubrir (antes y entre tramos) y el resto libre a partir
                    del tramo más alto, para ver de un vistazo qué numeración
                    queda disponible sin abrir el mapa de disposición. */}
                {(() => {
                  const free = bibFreeGaps(categories);
                  if (free.covered === 0) return null;
                  return (
                    <p className="basis-full flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs">
                      <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                        <Hash className="size-3.5 text-red-500" aria-hidden />
                        Dorsales libres:
                      </span>
                      {free.gaps.length === 0 ? (
                        <span
                          className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                          title="Todos los números desde el 1 hasta el final del último tramo están cubiertos"
                        >
                          1–{free.tail - 1} cubiertos sin huecos
                        </span>
                      ) : (
                        free.gaps.map((g) => (
                          <span
                            key={`libre-${g.s}`}
                            className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-mono font-semibold text-amber-800"
                            title="Números sin ninguna categoría asignada"
                          >
                            {g.s}–{g.e}
                          </span>
                        ))
                      )}
                      <span className="text-[11px] text-muted-foreground">
                        · libres desde{" "}
                        <span className="font-mono font-semibold text-foreground">
                          {free.tail}
                        </span>{" "}
                        en adelante · se actualiza al escribir Desde / Hasta
                      </span>
                    </p>
                  );
                })()}
                <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1">
                  {visibleCategories.length} categorías activas
                  {distances.length > 0 && (
                    <span className="text-[11px] font-semibold text-red-600">
                      · pestaña: {activeCatKey ? (distances.find((d) => d.key === activeCatKey)?.label || "?") : "General"}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-medium">
                    · Todos los campos son editables: nombre, edades, género, modalidad, km y precio — también agregar o quitar filas
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-red-600 font-medium">
                    <GripVertical className="size-3" />
                    Arrastra las filas o usa ↑/↓ para ordenarlas — se guarda al instante
                    {orderSaving && " · guardando orden…"}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    · Mueve la tabla con las barras de scroll (lateral y abajo) o haciendo clic en ella y usando las flechas del teclado
                  </span>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Lote vacío = el dorsal se asigna con el primer número libre global al aprobar · Cada categoría necesita su PROPIO tramo Desde–Hasta; tramos consecutivos pueden compartir la misma caja física de entrega sin conflicto
                </p>
              </div>
            </div>
          )}

          {visibleCategories.length === 0 && (
            <div className="border rounded-lg p-8 text-center">
              <p className="text-muted-foreground text-sm">
                No hay categorías {distances.length > 0 ? "en esta pestaña" : "definidas"}. Selecciona una plantilla arriba o
                usa los botones para generar categorías automáticamente.
              </p>
              <Button
                type="button"
                variant="outline"
                className="mt-3"
                onClick={handleAddBlankCategoryRow}
              >
                <Plus className="size-4" />
                Agregar fila en blanco
              </Button>
            </div>
          )}

          {/* ── Dorsales y Cajas de entrega — PANEL UNIFICADO ──
              Un solo control: el tamaño de caja (100 → 1–99, 100–199…;
              150 → 1–149, 150–299…) define TAMBIÉN el bloque de cada
              categoría. Con "Empezar en" y un clic se reparten bloques
              alineados a caja en el orden de la tabla — cada categoría
              vive en UNA sola caja, sin partir cajas en varios rangos. */}
          {/* Layout en 2 filas: controles arriba (select + empezar + botón)
              y la explicación debajo a TODO el ancho — así el texto nunca
              queda aplastado a la derecha ni sobra espacio vacío. */}
          <div className="border rounded-lg p-4 bg-emerald-50/40 space-y-3 mt-4">
            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="space-y-2 sm:w-72 shrink-0">
                <Label className="flex items-center gap-1 text-sm font-semibold">
                  <Hash className="size-3.5" /> Dorsales y Cajas — tamaño de bloque
                  {activeBibTab
                    ? ` · ${activeBibTab.label || "pestaña"}`
                    : " · General (todas)"}
                </Label>
                <Select
                  value={
                    bibBoxCustomMode || !activeBibSizeIsPreset
                      ? "custom"
                      : String(activeBibSize)
                  }
                  onValueChange={(v) => {
                    if (v === "custom") {
                      setBibBoxCustomMode(true);
                    } else {
                      setBibBoxCustomMode(false);
                      applyBibBlockSize(v);
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="10">Cajas de 10 (1–9, 10–19…)</SelectItem>
                    <SelectItem value="20">Cajas de 20 (1–19, 20–39…)</SelectItem>
                    <SelectItem value="100">Cajas de 100 (1–99, 100–199…)</SelectItem>
                    <SelectItem value="150">Cajas de 150 (1–149, 150–299…)</SelectItem>
                    <SelectItem value="200">Cajas de 200 (1–199, 200–399…)</SelectItem>
                    <SelectItem value="300">Cajas de 300 (1–299, 300–599…)</SelectItem>
                    <SelectItem value="custom">Otro tamaño (número libre)…</SelectItem>
                  </SelectContent>
                </Select>
                {(bibBoxCustomMode || !activeBibSizeIsPreset) && (
                  <Input
                    type="number"
                    min="1"
                    value={
                      activeBibTab
                        ? activeBibTab.bibBlockSize
                        : formData.bibBoxSize
                    }
                    onChange={(e) =>
                      applyBibBlockSize(e.target.value.replace(/\D/g, ""))
                    }
                    placeholder="Ej. 120"
                    className="h-9"
                  />
                )}
              </div>
              <div className="space-y-2 sm:w-28 shrink-0">
                <Label className="text-xs">Empezar en</Label>
                <Input
                  type="number"
                  min="1"
                  value={bibStartFrom}
                  onChange={(e) => setBibStartFrom(e.target.value)}
                  className="h-9 font-mono"
                />
              </div>
              {/* ENVIAR EL LOTE A UNA CAJA CONCRETA: el organizador indica
                  el número de caja (según los cortes de abajo) al que quiere
                  mandar el lote de esta pestaña — unos pocos dorsales de
                  Silla de Ruedas en la última caja (compartida) o la
                  Caminata en su caja exclusiva. Vacío = reparto previo. */}
              <div className="space-y-2 sm:w-36 shrink-0">
                <Label className="text-xs">Enviar a caja N°</Label>
                <Input
                  type="number"
                  min="1"
                  value={bibTargetBox}
                  onChange={(e) =>
                    setBibTargetBox(e.target.value.replace(/\D/g, ""))
                  }
                  placeholder="opcional"
                  className="h-9 font-mono"
                  aria-label="Número de caja a la que enviar el lote de esta pestaña"
                />
                {bibTargetBoxResolved?.kind === "ok" && (
                  <p className="text-[10px] font-mono text-emerald-700">
                    Caja {bibTargetBoxResolved.ordinal} ={" "}
                    {bibTargetBoxResolved.start}–{bibTargetBoxResolved.end}
                  </p>
                )}
                {bibTargetBoxResolved?.kind === "clamp" && (
                  <p className="text-[10px] text-amber-600">
                    Solo hay {bibTargetBoxResolved.ordinal} caja
                    {bibTargetBoxResolved.ordinal === 1 ? "" : "s"}; se usará
                    la última ({bibTargetBoxResolved.start}–
                    {bibTargetBoxResolved.end})
                  </p>
                )}
                {bibTargetBoxResolved?.kind === "nocuts" && (
                  <p className="text-[10px] text-amber-600">
                    Define los cortes de caja (abajo) para poder enviar el
                    lote a una caja concreta
                  </p>
                )}
              </div>
              <Button
                type="button"
                className="gradient-primary text-white border-0 shrink-0"
                onClick={handleAssignBibBlocks}
                disabled={categories.length === 0}
              >
                <Hash className="size-4" />
                {bibTargetBoxActive
                  ? `Asignar en la Caja ${bibTargetBoxNum}`
                  : "Asignar automáticamente (bloques limpios)"}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Reparte <strong>tramos de números por categoría</strong> en el orden actual de la tabla. El tamaño de bloque es <strong>POR PESTAÑA</strong>: cada distancia (10K, 5K, caminata recreativa…) usa el suyo y las pestañas sin tamaño propio heredan el general. {eventId ? "Se guarda al instante al hacer clic." : "Se guarda con el evento al crearlo."} Con cortes de caja definidos abajo, el reparto es CONSECUTIVO (los tramos pueden cruzar cajas) y la caja de retiro NO se asigna por categoría: se resuelve por el corte Desde–Hasta donde caiga el dorsal al aprobar. Con <strong>«Enviar a caja N°»</strong> el lote de esta pestaña entra DENTRO de esa caja — a continuación de los tramos que ya la ocupan y sin pasar del corte — ideal para meter unos pocos dorsales de 10K Silla de Ruedas en la última caja (compartida con otros) o la Caminata 5K en su caja exclusiva; si algo no cabe, conserva su lote y se avisa.
            </p>

            {/* CORTES DE CAJA definidos por el organizador — TODO EL EVENTO
                (la numeración de dorsales es global, no por pestaña):
                Desde/Hasta de cada caja física, sin topes rígidos. Al
                aprobar, la caja se resuelve por el corte donde caiga el
                dorsal asignado; sin cortes se deriva por tamaño de bloque
                como siempre. La VISTA sigue a la pestaña activa: al cambiar
                de modalidad se muestran sus cajas (toggle «Todas / Cajas
                de…») y cada caja lleva chips de las modalidades que
                comparten el espacio. */}
            <div className="rounded-md border bg-white/80 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="flex items-center gap-1 text-sm font-semibold">
                  <Hash className="size-3.5" /> Cortes de caja — Desde / Hasta
                  por caja
                  <span className="text-[10px] font-normal text-muted-foreground">
                    (todo el evento)
                  </span>
                </Label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={handleAddBoxCut}
                  >
                    + Añadir caja
                  </Button>
                </div>
              </div>
              {/* VISTA POR MODALIDAD: «Todas las cajas» lista el evento
                  completo; «Cajas de {pestaña}» lista SOLO las cajas que
                  tocan los tramos de la pestaña activa (Carrera 10K sus
                  cajas, Caminata 5K las suyas, 10K Silla de Ruedas las
                  suyas) — los ordinales siguen siendo los del evento
                  completo (Caja 11 sigue siendo Caja 11) y editar/eliminar
                  funciona igual sobre las filas mostradas. */}
              {boxCutsDraft.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-muted-foreground">
                    Ver:
                  </span>
                  <button
                    type="button"
                    onClick={() => setBoxViewScope("all")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors",
                      boxViewScope === "all"
                        ? "border-red-500 bg-red-50 text-red-700 ring-2 ring-red-100"
                        : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                    )}
                  >
                    Todas las cajas ({boxCutsDraft.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBoxViewScope("tab")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors",
                      boxViewScope === "tab"
                        ? "border-red-500 bg-red-50 text-red-700 ring-2 ring-red-100"
                        : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                    )}
                  >
                    Cajas de {activeBibTab?.label || "General (sin distancia)"}{" "}
                    ({activeTabCutCount})
                  </button>
                </div>
              )}
              {/* GENERADOR AUTOMÁTICO — INDEPENDIENTE: el organizador elige
                  libremente tamaño por caja, número inicial y cantidad (sin
                  topes rígidos) sin mirar los lotes de categorías de arriba;
                  cada fila Desde/Hasta queda editable a mano. */}
              <div className="rounded-md border border-dashed bg-muted/40 p-2.5 space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="text-xs font-semibold">
                    Generar automáticamente
                  </span>
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    Tamaño por caja
                    <Input
                      type="number"
                      min="1"
                      value={boxGenSize}
                      onChange={(ev) =>
                        setBoxGenSize(ev.target.value.replace(/\D/g, ""))
                      }
                      className="h-8 w-20 font-mono"
                      aria-label="Tamaño por caja (números por caja)"
                      placeholder="150"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    Número inicial
                    <Input
                      type="number"
                      min="1"
                      value={boxGenStart}
                      onChange={(ev) =>
                        setBoxGenStart(ev.target.value.replace(/\D/g, ""))
                      }
                      className="h-8 w-20 font-mono"
                      aria-label="Número inicial de la primera caja"
                      placeholder="1"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    Cantidad
                    <Input
                      type="number"
                      min="1"
                      value={boxGenCount}
                      onChange={(ev) =>
                        setBoxGenCount(ev.target.value.replace(/\D/g, ""))
                      }
                      className="h-8 w-20 font-mono"
                      aria-label="Cantidad de cajas a generar"
                      placeholder="3"
                    />
                  </label>
                  <Select
                    value={boxGenMode}
                    onValueChange={handleBoxGenMode}
                  >
                    <SelectTrigger className="h-8 w-[186px] text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="replace">
                        Reemplazar todas las cajas
                      </SelectItem>
                      <SelectItem value="append">
                        Añadir a partir de caja…
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  {boxGenMode === "append" && (
                    <Input
                      type="number"
                      min="1"
                      value={boxGenFrom}
                      onChange={(ev) =>
                        setBoxGenFrom(ev.target.value.replace(/\D/g, ""))
                      }
                      className="h-8 w-20 font-mono"
                      aria-label="A partir de qué caja añadir (número de caja)"
                      placeholder="N°"
                    />
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={handleGenerateBoxes}
                    disabled={boxGenInvalid || boxGenTooMany}
                    title="Genera las cajas correlativas con el tamaño, el número inicial y la cantidad que escribas — en modo Añadir conserva las cajas anteriores a la que indiques (no pisa los cortes de la modalidad principal); después ajusta cualquier Desde/Hasta a mano"
                  >
                    Generar cajas
                  </Button>
                </div>
                {boxGenInvalid ? (
                  <p className="text-[11px] text-amber-600">
                    Escribe tamaño por caja (≥ 1), número inicial (≥ 1){boxGenMode === "append" ? ", caja a partir de la cual añadir (≥ 1)" : ""} y cantidad (≥ 1) para generar.
                  </p>
                ) : boxGenTooMany ? (
                  <p className="text-[11px] text-amber-600">
                    Cantidad demasiado alta para editar cómodo (máx. 1000 cajas); sube el tamaño por caja o baja la cantidad.
                  </p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Vista previa: {boxGenPreview}.{" "}
                    {boxGenMode === "append"
                      ? "Las cajas anteriores a la que indicas quedan intactas (no se pisan los cortes de la modalidad principal); las nuevas entran desde esa caja."
                      : "Cajas correlativas, sin amarrarse a los rangos de las categorías de arriba; después edita cualquier Desde/Hasta a mano."}
                  </p>
                )}
              </div>
              {boxCutsDraft.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Sin cortes definidos: la caja se numera por el tamaño de bloque, como siempre (Caja 1 = 1–99, Caja 2 = 100–199…). Define aquí de qué número a qué número va cada caja para tomar el control total (ej. Caja 1: 1–150 · Caja 2: 151–300).
                </p>
              ) : (
                <div className="space-y-1.5">
                  {boxViewScope === "tab" && boxCutsShown.length === 0 && (
                    <p className="text-xs text-amber-600">
                      La pestaña «{activeBibTab?.label || "General (sin distancia)"}» todavía no tiene cajas: asigna su lote arriba con «Enviar a caja N°» o añade cajas nuevas con el generador («Añadir a partir de caja…»). Cambia a «Todas las cajas» para ver y editar el evento completo.
                    </p>
                  )}
                  {boxCutsShown.map(({ cut, i }) => {
                    const s = parseInt(cut.start, 10);
                    const e = parseInt(cut.end, 10);
                    const bad =
                      !Number.isFinite(s) ||
                      !Number.isFinite(e) ||
                      s < 1 ||
                      e < s;
                    // Chips de MODALIDAD: qué pestañas comparten esta caja
                    // (tramos que tocan su rango). Con la vista por pestaña
                    // el chip de la pestaña activa se resalta — así se ve a
                    // quién entrega cada caja sin ambigüedad.
                    const chips = bad ? [] : tabsInCut(s, e);
                    return (
                      <div
                        key={i}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <span className="text-xs font-semibold text-foreground w-16 shrink-0">
                          Caja {i + 1}
                        </span>
                        <Input
                          type="number"
                          min="1"
                          value={cut.start}
                          onChange={(ev) =>
                            handleUpdateBoxCut(i, "start", ev.target.value)
                          }
                          className="h-8 w-24 font-mono"
                          aria-label={`Desde de la caja ${i + 1}`}
                          placeholder="Desde"
                        />
                        <span className="text-xs text-muted-foreground">a</span>
                        <Input
                          type="number"
                          min="1"
                          value={cut.end}
                          onChange={(ev) =>
                            handleUpdateBoxCut(i, "end", ev.target.value)
                          }
                          className="h-8 w-24 font-mono"
                          aria-label={`Hasta de la caja ${i + 1}`}
                          placeholder="Hasta"
                        />
                        {chips.length > 0 && (
                          <span className="flex flex-wrap items-center gap-1">
                            {chips.map((key) => {
                              const isTab = key === activeCatKey;
                              return (
                                <span
                                  key={key}
                                  className={cn(
                                    "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium",
                                    isTab
                                      ? "border-red-300 bg-red-50 text-red-700"
                                      : "border-gray-200 bg-gray-50 text-gray-500"
                                  )}
                                >
                                  {tabLabelForKey(key)}
                                </span>
                              );
                            })}
                          </span>
                        )}
                        {bad && (
                          <span className="text-[11px] text-red-600">
                            Rango inválido (se ignora hasta completarlo)
                          </span>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="ml-auto h-8 text-red-600 hover:text-red-700"
                          onClick={() => handleRemoveBoxCut(i)}
                          aria-label={`Quitar la caja ${i + 1}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    );
                  })}
                  {boxViewScope === "tab" && boxCutsShown.length > 0 && (
                    <p className="text-[11px] text-muted-foreground">
                      Vista de la pestaña «{activeBibTab?.label || "General (sin distancia)"}»: solo sus cajas, con sus ordinales reales del evento (la Caja 11 sigue siendo la Caja 11). Cambia a «Todas las cajas» para verlas todas.
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Al aprobar, el dorsal recibe la caja del corte donde caiga su número: las categorías y géneros se mezclan dentro de la caja y una categoría puede cruzar de una caja a la siguiente (la siguiente caja continúa a partir del corte siguiente). El correo al corredor lleva su dorsal y la caja de retiro.
                  </p>

                  {/* RESUMEN DE DISTRIBUCIÓN POR CAJA — vista de SOLO
                      CONSULTA: cada caja ENUMERADA por el orden de los
                      cortes (Caja 1, Caja 2…) con su rango de dorsales, su
                      cantidad de números y lo que ENTREGA: los tramos que
                      caen en ella, el trozo exacto cuando un tramo se
                      divide entre una caja y la siguiente, y el cruce.
                      No altera la asignación ni la resolución de la caja. */}
                  {eventBoxCuts.length > 0 && (
                    <div className="rounded-md border border-dashed border-gray-300 bg-gray-50/80 p-3 space-y-1.5">
                      <p className="text-xs font-semibold text-foreground">
                        Resumen de distribución por caja
                        <span className="ml-1 font-normal text-muted-foreground">
                          (solo consulta · se actualiza al editar los cortes
                          {boxViewScope === "tab"
                            ? " · vista de la pestaña activa"
                            : ""})
                        </span>
                      </p>
                      {boxCutsSummaryShown.length === 0 &&
                        boxViewScope === "tab" && (
                          <p className="text-xs text-amber-600">
                            Ninguna caja toca aún los tramos de esta pestaña.
                          </p>
                        )}
                      {boxCutsSummaryShown.map((d) => (
                        <div
                          key={d.ordinal}
                          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
                        >
                          <span className="w-16 shrink-0 font-semibold text-foreground">
                            Caja {d.ordinal}
                          </span>
                          <span className="font-mono text-muted-foreground">
                            {d.start}–{d.end}
                          </span>
                          <span className="text-muted-foreground">
                            · {d.count} número{d.count === 1 ? "" : "s"}
                          </span>
                          {d.tramos.length === 0 ? (
                            <span className="text-amber-600">
                              · sin tramos de categoría
                            </span>
                          ) : (
                            <span className="flex flex-wrap items-center gap-x-1 gap-y-1">
                              <span className="text-muted-foreground">
                                · entrega:
                              </span>
                              <span className="flex flex-wrap gap-1">
                                {d.tramos.map((t) => (
                                  <span
                                    key={`${t.label}-${t.start}`}
                                    className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2 py-0.5"
                                  >
                                    <span className="font-medium text-foreground">
                                      {t.label}
                                    </span>
                                    {(t.from !== t.start || t.to !== t.end) && (
                                      <span className="font-mono text-muted-foreground">
                                        {t.from}–{t.to}
                                      </span>
                                    )}
                                    {t.alsoIn.length > 0 && (
                                      <span className="text-muted-foreground">
                                        ↔ Caja {t.alsoIn.join(" y Caja ")}
                                      </span>
                                    )}
                                  </span>
                                ))}
                              </span>
                            </span>
                          )}
                          {d.sinTramo > 0 && (
                            <span className="text-muted-foreground">
                              · {d.sinTramo} sin lote aún
                            </span>
                          )}
                        </div>
                      ))}
                      {boxCutsTramosFuera.length > 0 && (
                        <p className="text-[11px] text-amber-600">
                          Fuera de los cortes (caja clásica por tamaño de
                          bloque):{" "}
                          {boxCutsTramosFuera
                            .map((t) => `${t.label} ${t.start}–${t.end}`)
                            .join(" · ")}
                        </p>
                      )}
                      {boxCutsCatsSinTramo > 0 && (
                        <p className="text-[11px] text-muted-foreground">
                          {boxCutsCatsSinTramo} categoría(s) sin tramo
                          Desde–Hasta tomarán lote implícito; su caja se
                          resuelve igualmente por el corte donde caiga el
                          dorsal asignado.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* DISPOSICIÓN DE LOS LOTES DE DORSALES — mapa visual de los tramos
              correlativos configurados con su ocupación real: asignados al
              aprobar, reservados manualmente y libres; la caja física de cada
              tramo se comparte entre sub-rangos consecutivos sin problema. */}
          {categories.length > 0 && (
            <div className="mt-4 rounded-lg border bg-muted/20 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-foreground">
                  Disposición de los lotes de dorsales
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Ordenado por número inicial · el dorsal real se asigna al aprobar
                </p>
              </div>
              {eventBoxCuts.length === 0 && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1">
                  Sin cortes definidos: las cajas se numeran por el tamaño de bloque del evento (Caja 1, Caja 2, Caja 3…). Para decidir tú mismo de qué número a qué número va cada caja — y ver el resumen de qué entrega cada una — define tus cortes arriba (Dorsales y Cajas → Cortes de caja) y guarda el evento.
                </p>
              )}
              {bibBlocks.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Sin tramos configurados: cada categoría recibe el primer número libre del orden global (Élite → Juvenil → menor a mayor edad) con margen de reserva para el sábado.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {bibBlocks.map((b) => {
                    const size = b.end - b.start + 1;
                    const used = bibTaken.filter((n) => n >= b.start && n <= b.end).length;
                    const reservedCount = bibReserved.filter((n) => n >= b.start && n <= b.end).length;
                    const assigned = used - reservedCount;
                    const free = size - used;
                    const pct = size > 0 ? Math.round((used / size) * 100) : 0;
                    // La caja del tramo, ENUMERADA por su orden natural
                    // (jamás el rango como nombre): con CORTES definidos,
                    // el/los ordinales cuyo corte toca el tramo ("Caja 1",
                    // "Cajas 1 y 2" cuando cruza); sin cortes, la convención
                    // clásica — los bloques por tamaño SON las cajas
                    // ("Caja 1", "Cajas 1 y 2"). Tramo en hueco (con cortes)
                    // → rango clásico: señal de "fuera de las cajas". La
                    // caja NO se elige por categoría: se resuelve al aprobar.
                    const boxLabel = eventBoxCuts.length > 0
                      ? bibBoxCutsRangeLabel(
                          eventBoxCuts,
                          b.start,
                          b.end
                        ) ??
                        bibBoxesLabel(
                          b.start,
                          b.end,
                          bibBlockBoxSize(b.distanceKey)
                        )
                      : bibBoxBloquesRangeLabel(
                          b.start,
                          b.end,
                          bibBlockBoxSize(b.distanceKey)
                        );
                    return (
                      <div
                        key={`${b.label || "solo"}-${b.start}-${b.end}`}
                        className="rounded-md border bg-background px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="font-mono font-bold text-foreground">
                            {b.start}–{b.end}
                          </span>
                          <span className="text-muted-foreground">
                            {size} números{boxLabel ? ` · ${boxLabel}` : ""}
                          </span>
                          <Badge
                            variant="outline"
                            className="text-[10px] text-muted-foreground"
                          >
                            Tramo de {b.label || "(sin nombre)"}
                          </Badge>
                        </div>
                        {eventId ? (
                          <div className="mt-1.5 flex items-center gap-2">
                            <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden">
                              <div
                                className={cn(
                                  "h-full rounded-full transition-all",
                                  pct >= 90
                                    ? "bg-red-500"
                                    : pct >= 70
                                      ? "bg-amber-500"
                                      : "bg-emerald-500"
                                )}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                            <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                              {assigned} asignados · {reservedCount} reservados · {free} libres
                            </span>
                          </div>
                        ) : (
                          <p className="text-[10px] text-muted-foreground mt-1">
                            Se ocupará al aprobar las inscripciones (primer número libre del bloque).
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </FormSection>
      </motion.div>

      <motion.div {...fadeUp} transition={{ delay: 0.08 }}>
        <FormSection
          id="banners"
          title="5 · Banners / Media"
          icon={<ImageIcon className="size-5 text-red-500" />}
        >

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Imagen Principal del Evento</Label>
              <FileUpload
                value={formData.imageUrl}
                onChange={(base64) => updateField("imageUrl", base64)}
                accept="image/*"
                maxSize={5}
                label="Subir imagen principal"
                hint="Recomendado: 1920×640px (3:1 horizontal)"
                aspectRatio="wide"
              />
            </div>
            <div className="space-y-2">
              <Label>Banner del Evento</Label>
              <FileUpload
                value={formData.bannerImage}
                onChange={(base64) => updateField("bannerImage", base64)}
                accept="image/*"
                maxSize={5}
                label="Subir banner"
                hint="Recomendado: 1920×640px (3:1 horizontal)"
                aspectRatio="wide"
              />
            </div>
            <div className="space-y-2">
              <Label>Banner Horizontal (Landing)</Label>
              <FileUpload
                value={formData.bannerHorizontalUrl || ""}
                onChange={(base64) => updateField("bannerHorizontalUrl", base64)}
                accept="image/*"
                maxSize={5}
                label="Subir banner horizontal"
                hint="Para landing del evento"
                aspectRatio="wide"
              />
            </div>
            <div className="space-y-2">
              <Label>Banner Vertical (Móvil)</Label>
              <FileUpload
                value={formData.bannerVerticalUrl || ""}
                onChange={(base64) => updateField("bannerVerticalUrl", base64)}
                accept="image/*"
                maxSize={5}
                label="Subir banner vertical"
                hint="Para vista móvil"
                aspectRatio="tall"
              />
            </div>
          </div>

          {/* Previsualización REAL en la web (computadora + celular) con lo
              cargado AHORA — sin guardar: revisa el encuadre del afiche antes
              de publicar (Bloque 4). */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <EventWebPreview
              title={formData.title}
              location={formData.location}
              imageUrl={formData.imageUrl}
              bannerImage={formData.bannerImage}
              bannerVerticalUrl={formData.bannerVerticalUrl || ""}
              shirtImage={formData.shirtImage}
              price={formData.price}
              distance={formData.distance}
            />
            <p className="text-xs text-gray-400">
              Mira cómo quedará el afiche y el banner en la cartelera y en el
              celular — si sale cortado o descuadrado, ajusta la imagen aquí
              mismo antes de guardar.
            </p>
          </div>
        </FormSection>
      </motion.div>

      {/* ─── 6 · Mapas / Recorridos (acordeón) ──────────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.09 }}>
        <FormSection
          id="mapas"
          title="6 · Mapas / Recorridos"
          icon={<RouteIcon className="size-5 text-red-500" />}
        >
          <div className="space-y-3 border rounded-lg p-4 bg-emerald-50/30">
            <Label className="flex items-center gap-1 text-base font-semibold">
              <RouteIcon className="size-4 text-emerald-600" /> Croquis de los recorridos
            </Label>
            <p className="text-xs text-muted-foreground">
              Sube una imagen o croquis del trazado POR DISTANCIA (o un mapa
              general del evento) con título y nota corta. La vista previa se
              muestra aquí antes de guardar; la ficha pública lo presenta en una
              sección propia «Mapas / Recorridos» — NUNCA mezclada con los
              banners/hero. Si no agregas mapas, la sección no aparece.
            </p>
            <RouteMapsEditor
              value={formData.routeMaps}
              onChange={(json) => updateField("routeMaps", json)}
              distances={distances.map((d) => ({ key: d.key, label: d.label }))}
            />
          </div>
        </FormSection>
      </motion.div>

      <motion.div {...fadeUp} transition={{ delay: 0.1 }}>
        <FormSection
          id="kit"
          title="7 · Configuración del kit"
          icon={<Shirt className="size-5 text-red-500" />}
        >

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* ── Prenda ÚNICA del kit: un solo bloque en el formulario público ── */}
            <div className="space-y-2">
              <Label>Tipo de prenda del kit</Label>
              <Select
                value={formData.kitGarment}
                onValueChange={(v) =>
                  updateField("kitGarment", v as EventFormData["kitGarment"])
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="franela">Franela</SelectItem>
                  <SelectItem value="maillot">Maillot / Jersey (Ajuste FIT)</SelectItem>
                  <SelectItem value="ninguna">Ninguna (sin prenda)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-gray-500">
                El formulario público muestra UN solo bloque de prenda (titular e
                integrante 2 de la dupla) regido por esta configuración — nunca
                franela y maillot juntos.
              </p>
            </div>

            {formData.kitGarment !== "ninguna" && (
              <div className="space-y-2">
                <Label>Opción de la prenda</Label>
                <Select
                  value={formData.hasShirtOption === "OPTIONAL" ? "OPTIONAL" : "INCLUDED"}
                  onValueChange={(v) => updateField("hasShirtOption", v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INCLUDED">
                      Incluida — sin opción de declinar
                    </SelectItem>
                    <SelectItem value="OPTIONAL">
                      Opcional — con «No deseo ($0)»
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* ── TALLAS HABILITADAS POR EVENTO (Módulo 6 · Kit): selección
                MANUAL del organizador — el formulario público muestra SOLO
                estas tallas. Sin selección = evento legado → el público usa
                el catálogo clásico (franela XS–XXL / maillot XS–3XL) sin
                fallar. Compatibilidad retroactiva: inscripciones antiguas con
                SS/XXL/XXXL siguen siendo legibles en panel y exportaciones. */}
            {formData.kitGarment !== "ninguna" && (
              <div className="space-y-2">
                <Label className="flex items-center gap-1.5">
                  <Shirt className="size-3.5" /> Tallas habilitadas para este
                  evento
                </Label>
                <p className="text-xs text-muted-foreground">
                  Marca ÚNICAMENTE las tallas disponibles en ESTE evento — el
                  formulario público mostrará solo estas (ej. solo talla 4,
                  adulto S · M · L, S–3XL o infantiles 4–14). Si no marcas
                  ninguna, el público usa el catálogo clásico{" "}
                  {fallbackShirtSizeValues(formData.kitGarment === "maillot").join(" · ")}{" "}
                  (compatibilidad con eventos viejos).
                </p>
                {(() => {
                  const selectedSizes = parseShirtSizesEnabled(
                    formData.shirtSizesEnabled
                  );
                  const toggleSize = (v: string) => {
                    const next = selectedSizes.includes(v)
                      ? selectedSizes.filter((s) => s !== v)
                      : [...selectedSizes, v];
                    updateField(
                      "shirtSizesEnabled",
                      serializeShirtSizesEnabled(next)
                    );
                  };
                  const preset = (values: string[]) =>
                    updateField(
                      "shirtSizesEnabled",
                      serializeShirtSizesEnabled(values)
                    );
                  return (
                    <>
                      {/* Presets rápidos con los ejemplos del organizador */}
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => preset(["S", "M", "L"])}
                        >
                          S · M · L
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() =>
                            preset(["XS", "S", "M", "L", "XL", "2XL", "3XL"])
                          }
                        >
                          Adulto XS–3XL
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() =>
                            preset(["4", "6", "8", "10", "12", "14"])
                          }
                        >
                          Infantil 4–14
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() =>
                            preset(SHIRT_SIZES_MASTER.map((s) => s.value))
                          }
                        >
                          Todo el catálogo
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs text-muted-foreground"
                          onClick={() => updateField("shirtSizesEnabled", "")}
                        >
                          Limpiar (catálogo clásico)
                        </Button>
                      </div>
                      <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                        {SHIRT_SIZES_MASTER.map((t) => {
                          const isOn = selectedSizes.includes(t.value);
                          const accent =
                            formData.kitGarment === "maillot"
                              ? "border-indigo-300 bg-indigo-50/60 ring-1 ring-indigo-100"
                              : "border-red-300 bg-red-50/60 ring-1 ring-red-100";
                          return (
                            <label
                              key={t.value}
                              className={cn(
                                "flex cursor-pointer flex-col items-center justify-center rounded-lg border p-2 text-center transition-colors",
                                isOn
                                  ? accent
                                  : "border-gray-200 bg-white hover:bg-gray-50"
                              )}
                            >
                              <Checkbox
                                checked={isOn}
                                onCheckedChange={() => toggleSize(t.value)}
                                className="sr-only"
                              />
                              <span className="text-sm font-bold text-gray-900">
                                {t.label}
                              </span>
                              <span className="text-[10px] text-muted-foreground">
                                {t.sub}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                      <p className="text-[11px] font-medium text-muted-foreground">
                        {selectedSizes.length > 0
                          ? `${selectedSizes.length} talla(s) activa(s) para este evento: ${selectedSizes.join(" · ")}`
                          : "Sin selección explícita — el público verá el catálogo clásico (compatibilidad con eventos viejos)"}
                      </p>
                    </>
                  );
                })()}
              </div>
            )}

            {formData.kitGarment !== "ninguna" &&
              formData.hasShirtOption === "OPTIONAL" && (
              <div className="space-y-2">
                <Label htmlFor="shirtPrice">Precio por prenda (USD)</Label>
                <Input
                  id="shirtPrice"
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.shirtPrice}
                  onChange={(e) => updateField("shirtPrice", e.target.value)}
                  placeholder="5.00"
                />
                <p className="text-xs text-gray-500">
                  En el formulario público se muestra el botón «No deseo{" "}
                  {formData.kitGarment === "maillot" ? "maillot" : "franela"} ($0)»
                  antes de las tallas (titular e integrante 2 de la dupla); el
                  precio se suma solo si eligen una talla.
                </p>
              </div>
            )}

            {formData.kitGarment === "maillot" && (
              <div className="md:col-span-2 border rounded-lg p-3 bg-indigo-50/50 text-xs text-indigo-900 flex items-start gap-2">
                <Shirt className="size-4 shrink-0 mt-0.5 text-indigo-600" />
                <p>
                  Al guardar, el evento mostrará automáticamente la{" "}
                  <strong>guía ilustrada de tallas del Jersey (Ajuste FIT)</strong>{" "}
                  con las tablas de medidas para Hombre y Mujer (Pecho y Largo de
                  talle, XS a 3XL) y los pasos de medición — tanto en la página
                  pública del evento como en el paso de inscripción, donde el
                  corredor podrá elegir su talla o pulsar «No deseo maillot
                  ($0)» si no lo desea (titular e integrante 2 de la dupla).
                  Sube abajo la foto oficial del jersey para acompañar la guía.
                </p>
              </div>
            )}

            {/* Foto oficial de la franela/jersey */}
            <div className="space-y-2 md:col-span-2">
              <Label>Foto Oficial de la Franela / Jersey</Label>
              <FileUpload
                value={formData.shirtImage}
                onChange={(base64) => updateField("shirtImage", base64)}
                accept="image/*"
                maxSize={5}
                label="Subir foto de la franela"
                hint="Recomendado: 600×800px (3:4 retrato) o 800×800px (1:1 cuadrada)"
                aspectRatio="square"
              />
              {/* Previsualización de la franela en el evento (PC + celular) */}
              <div>
                <EventWebPreview
                  title={formData.title}
                  location={formData.location}
                  imageUrl={formData.imageUrl}
                  bannerImage={formData.bannerImage}
                  bannerVerticalUrl={formData.bannerVerticalUrl || ""}
                  shirtImage={formData.shirtImage}
                  price={formData.price}
                  label="Ver la franela y el evento en la web"
                />
              </div>
            </div>

            {/* Contenido detallado del kit */}
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="kitInfoDetails">Contenido del Kit</Label>
              <Textarea
                id="kitInfoDetails"
                value={formData.kitInfoDetails}
                onChange={(e) => updateField("kitInfoDetails", e.target.value)}
                placeholder="Detalle qué incluye el kit: medalla, número, chip de cronometraje, hidratación, etc."
                rows={4}
              />
            </div>
            {/* Info del Kit (resumen) — campo legacy conservado */}
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="kitInfo" className="flex items-center gap-1">
                <Package className="size-3" /> Info del Kit (resumen)
              </Label>
              <Textarea
                id="kitInfo"
                value={formData.kitInfo}
                onChange={(e) => updateField("kitInfo", e.target.value)}
                placeholder="Resumen breve del kit"
                rows={2}
              />
            </div>
          </div>
        </FormSection>
      </motion.div>

      {/* ─── 8 · Información del evento (acordeón) ──────────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.12 }}>
        <FormSection
          id="info-evento"
          title="8 · Información del evento"
          icon={<Trophy className="size-5 text-red-500" />}
        >
          <div className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="organizer">Organizador</Label>
              <Input
                id="organizer"
                value={formData.organizer}
                onChange={(e) => updateField("organizer", e.target.value)}
                placeholder="Nombre del organizador"
              />
            </div>

            {/* Description — editor enriquecido ligero + pegado inteligente */}
            <div className="space-y-2">
              <Label htmlFor="description">Descripción (Información General)</Label>
              <RichInfoEditor
                value={formData.description}
                onChange={(html) => updateField("description", html)}
                placeholder="Describe el evento… pega texto de WhatsApp, flyers o PDFs y se ordena solo en párrafos"
                hint="Pega texto corrido de WhatsApp, flyers o PDFs: se limpia y se organiza en párrafos, con etiquetas (Recorrido:, Costo:, Incluye:, Método de Pago:, Entrega de Materiales:…) y datos clave (fechas, horas, distancias, montos) resaltados. Usa la barra para negrita, cursiva, secciones y listas; tu formato manual siempre se respeta."
              />
            </div>

            {/* === PREMIACIONES === */}
            <div className="space-y-3 border rounded-lg p-4 bg-amber-50/30">
              <Label className="flex items-center gap-1 text-base font-semibold">
                <Trophy className="size-4 text-amber-600" /> Premiaciones
              </Label>
              <Textarea
                value={formData.prizes}
                onChange={(e) => updateField("prizes", e.target.value)}
                placeholder="Describe la premiación por categoría: 1er lugar $500, 2do lugar $300, etc."
                rows={4}
              />
              <div>
                <Label className="text-sm">Imágenes / afiches de las Premiaciones</Label>
                <MultiImageUpload
                  value={formData.prizesImages}
                  onChange={(json) => updateField("prizesImages", json)}
                  hint="Sube afiches o imágenes explicativas de las premiaciones"
                />
              </div>
            </div>

            {/* === ENLACES DE RECORRIDO (PlotARoute) === */}
            <div className="space-y-3 border rounded-lg p-4 bg-blue-50/30">
              <Label className="flex items-center gap-1 text-base font-semibold">
                <RouteIcon className="size-4 text-blue-600" /> Enlaces de recorrido (PlotARoute)
              </Label>
              <p className="text-xs text-muted-foreground">
                Agrega uno o varios enlaces del trazado (PlotARoute u otro mapa).
                Cada enlace se muestra como botón en la página pública del evento y
                se abre en una pestaña nueva. Etiqueta opcional: Ruta 10K, Ruta 5K,
                Recorrido Oficial…
              </p>
              <RouteLinksEditor
                value={formData.routeLinks}
                onChange={(json) => updateField("routeLinks", json)}
              />
            </div>

            {/* === CRONOGRAMA DEL EVENTO (programa del día) === */}
            <div className="space-y-3 border rounded-lg p-4 bg-purple-50/30">
              <Label className="flex items-center gap-1 text-base font-semibold">
                <Clock className="size-4 text-purple-600" /> Cronograma del evento
              </Label>
              <p className="text-xs text-muted-foreground">
                Arma el programa del día en BLOQUES/FASES (ej. «En sus marcas»,
                «Fiesta y premiación» o un bloque único): cada bloque tiene
                nombre, color y sus actividades con hora, tipo de ícono y una
                nota opcional (ej. 6:00 a. m. — Salida 10K — Punto de partida
                MangoCenter). La página pública muestra la fecha, una tarjeta
                por bloque y la línea de tiempo EN EL ORDEN cargado aquí; si
                no agregas ítems, la sección no se muestra.
              </p>
              <CronogramaEditor
                value={formData.cronograma}
                onChange={(json) => updateField("cronograma", json)}
              />
            </div>
          </div>
        </FormSection>
      </motion.div>

      {/* ─── 9 · Reglamento (acordeón) ──────────────────────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.14 }}>
        <FormSection
          id="reglamento"
          title="9 · Reglamento"
          icon={<FileText className="size-5 text-red-500" />}
        >
            {/* === MÓDULO DE REGLAS / REGLAMENTO === */}
            <div className="space-y-3 border rounded-lg p-4 bg-blue-50/30">
              <Label className="flex items-center gap-1 text-base font-semibold">
                <FileText className="size-4 text-blue-600" /> Módulo de Reglas / Reglamento
              </Label>
              <Textarea
                value={formData.rules}
                onChange={(e) => updateField("rules", e.target.value)}
                placeholder="Escribe las reglas principales del evento o un resumen del reglamento"
                rows={4}
              />
              <div>
                <Label className="text-sm">Reglamento completo (PDF o imagen)</Label>
                <FileUpload
                  value={formData.rulesFile}
                  onChange={(base64) => updateField("rulesFile", base64)}
                  accept=".pdf,image/*"
                  maxSize={10}
                  label="Subir reglamento (PDF o imagen)"
                  hint="Archivo descargable visible para los participantes"
                  aspectRatio="auto"
                />
              </div>
            </div>
        </FormSection>
      </motion.div>

      {/* ─── 10 · Patrocinantes (acordeón) ─────────────────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.16 }}>
        <FormSection
          id="patrocinantes"
          title="10 · Patrocinantes"
          icon={<Users className="size-5 text-red-500" />}
        >
            {/* === MÓDULO DE PATROCINADORES === */}
            <div className="space-y-3 border rounded-lg p-4 bg-green-50/30">
              <Label className="flex items-center gap-1 text-base font-semibold">
                <Users className="size-4 text-green-600" /> Módulo de Patrocinadores
              </Label>
              <SponsorsLogosEditor
                value={formData.sponsorsLogos}
                onChange={(json) => updateField("sponsorsLogos", json)}
              />
              <Textarea
                value={formData.sponsors}
                onChange={(e) => updateField("sponsors", e.target.value)}
                placeholder="Información adicional de patrocinadores (texto)"
                rows={2}
              />
            </div>
        </FormSection>
      </motion.div>

      {/* ─── Save Button ────────────────────────────────────── */}
      <div className="flex items-center justify-end gap-3">
        <Button
          variant="outline"
          onClick={() => router.push("/admin/eventos")}
          disabled={saving}
        >
          Cancelar
        </Button>
        <Button
          onClick={handleSave}
          disabled={saving}
          className="gradient-primary text-white border-0 min-w-[140px]"
        >
          {saving ? (
            <VbrLoader className="size-4" />
          ) : (
            <Save className="size-4" />
          )}
          {saving
            ? "Guardando..."
            : mode === "create"
            ? "Crear Evento"
            : "Guardar Cambios"}
        </Button>
      </div>
    </div>
  );
}

// ============================================================
// FormSection — acordeón desplegable del editor de eventos.
// Solo presentación: al colapsar el contenido queda MONTADO (atributo
// hidden), así no se pierde ningún estado interno (borradores de
// archivos, pestañas, formularios) y la lógica de guardado es la misma.
// ============================================================
/** Estado de comprobantes que devuelve GET /api/admin/events/[id]/comprobantes */
interface ComprobantesStats {
  modo: "blob" | "memoria" | "inline";
  prefijo: string;
  conArchivo: number;
  legacyBase64: number;
  archivados: number;
  bytesLegacy: number;
  total: number;
}

function formatoBytes(bytes: number): string {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * SECCIÓN «3b · Comprobantes de pago» (solo edición de un evento):
 * - estado del storage /comprobantes/{eventId}/ (modo, archivos, legado);
 * - «Eliminar comprobantes de este evento» — con confirmación — borra
 *   FÍSICAMENTE los archivos del storage y libera el base64 legado de la
 *   BD, dejando intactos registros, referencias y estados de verificación;
 *   después, el panel de inscripciones muestra «Comprobante
 *   archivado/eliminado» en lugar de una imagen rota;
 * - «Migrar comprobantes antiguos» mueve el base64 legado al storage
 *   (solo con Vercel Blob conectado).
 */
function ComprobantesStorageSection({ eventId }: { eventId: string }) {
  const { toast } = useToast();
  const [stats, setStats] = useState<ComprobantesStats | null>(null);
  const [cargando, setCargando] = useState<boolean>(true);
  const [limpiando, setLimpiando] = useState<boolean>(false);
  const [migrando, setMigrando] = useState<boolean>(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const res = await fetch(`/api/admin/events/${eventId}/comprobantes`);
      if (res.ok) setStats(await res.json());
    } catch {
      // Silencioso: la sección muestra el estado vacío con reintentar
    }
    setCargando(false);
  }, [eventId]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const limpiar = async () => {
    if (
      !window.confirm(
        "¿Eliminar físicamente TODOS los comprobantes de pago de este evento?\n\n" +
          "Se borran los archivos del storage y cualquier imagen guardada en la base de datos, para liberar espacio.\n\n" +
          "Los registros de los atletas, sus referencias de pago, montos y el estado de verificación (Aprobado/Pendiente) quedan INTACTOS. Esta acción no se puede deshacer."
      )
    ) {
      return;
    }
    setLimpiando(true);
    try {
      const res = await fetch(`/api/admin/events/${eventId}/comprobantes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "limpiar" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error");
      toast({
        title: "Comprobantes eliminados",
        description: `Archivos borrados: ${data.archivosBorrados ?? 0} · Filas archivadas: ${data.filasArchivadas ?? 0}. Los registros y estados siguen intactos.`,
      });
      await cargar();
    } catch (err) {
      toast({
        title: "No se pudieron eliminar los comprobantes",
        description: err instanceof Error ? err.message : "Intenta de nuevo",
        variant: "destructive",
      });
    }
    setLimpiando(false);
  };

  const migrar = async () => {
    setMigrando(true);
    try {
      const res = await fetch(`/api/admin/events/${eventId}/comprobantes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "migrar" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error");
      toast({
        title: "Comprobantes migrados",
        description: `Migrados: ${data.migradas ?? 0} · Espacio liberado en la BD: ${formatoBytes(data.bytesLiberados ?? 0)}.`,
      });
      await cargar();
    } catch (err) {
      toast({
        title: "No se pudieron migrar los comprobantes",
        description: err instanceof Error ? err.message : "Intenta de nuevo",
        variant: "destructive",
      });
    }
    setMigrando(false);
  };

  const storageConfigurado = stats ? stats.modo !== "inline" : false;

  return (
    <div className="space-y-4">
      {cargando && !stats ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
          <VbrLoader className="size-4" /> Consultando estado de los comprobantes…
        </div>
      ) : !stats ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
          <span className="text-muted-foreground">No se pudo cargar el estado.</span>
          <Button type="button" variant="outline" size="sm" onClick={cargar}>
            <RefreshCw className="size-3.5 mr-1" /> Reintentar
          </Button>
        </div>
      ) : (
        <>
          {/* Estado del storage */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium">
              <HardDrive className="size-3.5" />
              Storage:{" "}
              {stats.modo === "blob"
                ? "Vercel Blob conectado"
                : stats.modo === "memoria"
                  ? "Adapter de memoria (E2E)"
                  : "NO configurado"}
            </span>
            <span className="rounded-full border px-2.5 py-1">
              Prefijo: <code className="text-[11px]">/{stats.prefijo}/</code>
            </span>
            <span className="rounded-full border px-2.5 py-1">
              En storage: <b>{stats.conArchivo}</b>
            </span>
            <span className="rounded-full border px-2.5 py-1">
              Archivados/eliminados: <b>{stats.archivados}</b>
            </span>
            <span className="rounded-full border px-2.5 py-1">
              Base64 en BD: <b>{stats.legacyBase64}</b> ({formatoBytes(stats.bytesLegacy)})
            </span>
          </div>

          {/* Aviso cuando el storage NO está configurado */}
          {!storageConfigurado && (
            <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
              <Info className="size-4 shrink-0" />
              <div>
                <b>Vercel Blob no está conectado todavía.</b> Las nuevas
                inscripciones siguen guardando el comprobante dentro de la base
                de datos (modo histórico) para no romper el flujo. Conecta el
                Blob store en Vercel (Dashboard → Storage → Blob → conectar a
                este proyecto) y las inscripciones nuevas irán a{" "}
                <code>/{stats.prefijo}/</code>; luego usa «Migrar» para mover
                las antiguas y liberar la base de datos.
              </div>
            </div>
          )}

          {/* Acciones */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={limpiar}
              disabled={limpiando || (stats.total === 0 && stats.conArchivo === 0)}
            >
              {limpiando ? <VbrLoader className="size-3.5" /> : <Trash2 className="size-3.5 mr-1" />}
              Eliminar comprobantes de este evento
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={migrar}
              disabled={migrando || !storageConfigurado || stats.legacyBase64 === 0}
              title={
                !storageConfigurado
                  ? "Conecta Vercel Blob para habilitar la migración"
                  : stats.legacyBase64 === 0
                    ? "No hay comprobantes guardados en base64"
                    : `Mueve ${stats.legacyBase64} comprobante(s) de la base de datos al storage`
              }
            >
              {migrando ? <VbrLoader className="size-3.5" /> : <UploadCloud className="size-3.5 mr-1" />}
              Migrar comprobantes antiguos al storage
            </Button>
          </div>

          <p className="text-xs text-muted-foreground">
            «Eliminar» borra los archivos físicos y libera la base de datos
            (las filas quedan marcadas como archivadas — el panel muestra la
            etiqueta «Comprobante archivado/eliminado»). Los registros de los
            atletas, sus referencias de pago y los estados de verificación
            NUNCA se tocan.
          </p>
        </>
      )}
    </div>
  );
}

function FormSection({
  id,
  title,
  icon,
  defaultOpen = false,
  children,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={`form-section-${id}`}
        className="w-full flex items-center justify-between gap-3 px-6 py-4 text-left hover:bg-muted/50 transition-colors"
      >
        <span className="text-lg font-semibold text-foreground flex items-center gap-2">
          {icon}
          {title}
        </span>
        <ChevronDown
          className={cn(
            "size-5 text-muted-foreground shrink-0 transition-transform",
            open && "rotate-180"
          )}
        />
      </button>
      <div
        id={`form-section-${id}`}
        hidden={!open}
        className="px-6 pb-6 border-t"
      >
        {children}
      </div>
    </Card>
  );
}

// ============================================================
// MultiImageUpload — Sube múltiples imágenes (JSON array de base64)
// ============================================================
function MultiImageUpload({
  value,
  onChange,
  hint,
}: {
  value: string; // JSON array of base64 strings
  onChange: (json: string) => void;
  hint?: string;
}) {
  const images: string[] = (() => {
    try {
      return JSON.parse(value || "[]");
    } catch {
      return [];
    }
  })();

  const addImage = (base64: string) => {
    const next = [...images, base64];
    onChange(JSON.stringify(next));
  };

  const removeImage = (idx: number) => {
    const next = images.filter((_, i) => i !== idx);
    onChange(JSON.stringify(next));
  };

  return (
    <div className="space-y-3">
      {images.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {images.map((img, idx) => (
            <div key={idx} className="relative group">
              <img
                src={img}
                alt={`Imagen ${idx + 1}`}
                className="w-full h-32 object-cover rounded-lg border"
              />
              <button
                type="button"
                onClick={() => removeImage(idx)}
                className="absolute top-1 right-1 bg-red-500 hover:bg-red-600 text-white rounded-full p-1 shadow-lg opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <Trash2 className="size-3" />
              </button>
            </div>
          ))}
        </div>
      )}
      <FileUpload
        onChange={(base64) => base64 && addImage(base64)}
        accept="image/*"
        maxSize={5}
        label="Agregar imagen"
        hint={hint}
        aspectRatio="auto"
      />
    </div>
  );
}

// ============================================================
// SponsorsLogosEditor — Editor de logos de patrocinadores
// ============================================================
interface SponsorLogo {
  logo: string; // base64
  name: string;
  url: string;
}

function SponsorsLogosEditor({
  value,
  onChange,
}: {
  value: string; // JSON array of SponsorLogo
  onChange: (json: string) => void;
}) {
  const sponsors: SponsorLogo[] = (() => {
    try {
      return JSON.parse(value || "[]");
    } catch {
      return [];
    }
  })();

  const addSponsor = (logo: string) => {
    const next = [...sponsors, { logo, name: "", url: "" }];
    onChange(JSON.stringify(next));
  };

  const updateSponsor = (idx: number, field: keyof SponsorLogo, val: string) => {
    const next = sponsors.map((s, i) => (i === idx ? { ...s, [field]: val } : s));
    onChange(JSON.stringify(next));
  };

  const removeSponsor = (idx: number) => {
    onChange(JSON.stringify(sponsors.filter((_, i) => i !== idx)));
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Dimensiones recomendadas: 200x200px o relación 1:1 (logo cuadrado)
      </p>
      {sponsors.length > 0 && (
        <div className="space-y-3">
          {sponsors.map((sponsor, idx) => (
            <div
              key={idx}
              className="flex gap-3 items-start border rounded-lg p-3 bg-white"
            >
              <div className="w-20 h-20 shrink-0 rounded-lg border overflow-hidden bg-gray-50 flex items-center justify-center">
                {sponsor.logo ? (
                  <img
                    src={sponsor.logo}
                    alt={sponsor.name || "Logo"}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <ImageIcon className="size-6 text-gray-300" />
                )}
              </div>
              <div className="flex-1 space-y-2">
                <Input
                  placeholder="Nombre del patrocinador"
                  value={sponsor.name}
                  onChange={(e) => updateSponsor(idx, "name", e.target.value)}
                  className="h-8 text-sm"
                />
                <Input
                  placeholder="URL (opcional)"
                  value={sponsor.url}
                  onChange={(e) => updateSponsor(idx, "url", e.target.value)}
                  className="h-8 text-sm"
                />
                <div className="flex gap-2">
                  <label className="text-xs text-blue-600 hover:text-blue-800 cursor-pointer">
                    Cambiar logo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        if (file.size > 2 * 1024 * 1024) {
                          alert("La imagen no debe superar 2MB");
                          return;
                        }
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          updateSponsor(idx, "logo", reader.result as string);
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => removeSponsor(idx)}
                    className="text-xs text-red-600 hover:text-red-800"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      <FileUpload
        onChange={(base64) => base64 && addSponsor(base64)}
        accept="image/*"
        maxSize={2}
        label="Agregar logo de patrocinador"
        hint="Logo cuadrado preferido (PNG transparente)"
        aspectRatio="square"
      />
    </div>
  );
}

// ============================================================
// RouteLinksEditor — Enlaces de recorrido (PlotARoute).
// Edita un JSON array [{ label, url }]; sin URL la fila no se publica.
// ============================================================
interface RouteLink {
  label: string;
  url: string;
}

function RouteLinksEditor({
  value,
  onChange,
}: {
  value: string; // JSON array of RouteLink
  onChange: (json: string) => void;
}) {
  const links: RouteLink[] = (() => {
    try {
      const parsed = JSON.parse(value || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  })();

  const addLink = () => {
    onChange(JSON.stringify([...links, { label: "", url: "" }]));
  };

  const updateLink = (idx: number, field: keyof RouteLink, val: string) => {
    const next = links.map((l, i) => (i === idx ? { ...l, [field]: val } : l));
    onChange(JSON.stringify(next));
  };

  const removeLink = (idx: number) => {
    onChange(JSON.stringify(links.filter((_, i) => i !== idx)));
  };

  return (
    <div className="space-y-3">
      {links.length > 0 && (
        <div className="space-y-3">
          {links.map((link, idx) => (
            <div
              key={idx}
              className="flex gap-3 items-start border rounded-lg p-3 bg-white"
            >
              <div className="flex-1 space-y-2 min-w-0">
                <Input
                  placeholder="Etiqueta (opcional): Ruta 10K, Ruta 5K, Recorrido Oficial…"
                  value={link.label || ""}
                  onChange={(e) => updateLink(idx, "label", e.target.value)}
                  className="h-8 text-sm"
                />
                <Input
                  placeholder="https://www.plotaroute.com/route/…"
                  value={link.url || ""}
                  onChange={(e) => updateLink(idx, "url", e.target.value)}
                  className="h-8 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => removeLink(idx)}
                className="text-xs text-red-600 hover:text-red-800 shrink-0 mt-1"
              >
                Eliminar
              </button>
            </div>
          ))}
        </div>
      )}
      <Button
        type="button"
        variant="outline"
        onClick={addLink}
        className="w-full h-8 text-sm"
      >
        <Plus className="size-4 mr-1" />
        Agregar enlace de recorrido
      </Button>
    </div>
  );
}

// ============================================================
// RouteMapsEditor — Mapas / Recorridos: croquis por distancia
// (o general del evento) con título y nota corta. Edita un JSON
// array [{id, distanceId, title, note, image}]; filas sin imagen
// no se publican (el API las descarta al guardar). Cada fila lleva
// FileUpload con VISTA PREVIA inmediata (y compresión automática)
// antes de guardar.
// ============================================================
interface RouteMapItem {
  id: string;
  distanceId: string | null; // ""/null = mapa GENERAL del evento
  title: string;
  note: string;
  image: string;
}

function RouteMapsEditor({
  value,
  onChange,
  distances,
}: {
  value: string; // JSON array of RouteMapItem
  onChange: (json: string) => void;
  distances?: Array<{ key: string; label: string }>; // pestañas disponibles
}) {
  const maps: RouteMapItem[] = (() => {
    try {
      const parsed = JSON.parse(value || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  })();

  const addMap = () => {
    let id = "";
    try {
      if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        id = crypto.randomUUID().slice(0, 12);
      }
    } catch {}
    if (!id) id = `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    onChange(
      JSON.stringify([
        ...maps,
        { id, distanceId: "", title: "", note: "", image: "" },
      ])
    );
  };

  const updateMap = (idx: number, field: keyof RouteMapItem, val: string) => {
    const next = maps.map((m, i) => (i === idx ? { ...m, [field]: val } : m));
    onChange(JSON.stringify(next));
  };

  const removeMap = (idx: number) => {
    onChange(JSON.stringify(maps.filter((_, i) => i !== idx)));
  };

  return (
    <div className="space-y-3">
      {maps.length > 0 && (
        <div className="space-y-3">
          {maps.map((m, idx) => (
            <div
              key={m.id || idx}
              className="border rounded-lg p-3 bg-white space-y-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Vista previa antes de guardar (FileUpload trae preview,
                    arrastrar/soltar, Ctrl+V y compresión automática) */}
                <FileUpload
                  value={m.image || ""}
                  onChange={(base64) => updateMap(idx, "image", base64)}
                  accept="image/*"
                  maxSize={5}
                  label="Subir croquis del recorrido"
                  hint="Recomendado: imagen horizontal legible (PNG/JPG)"
                  aspectRatio="auto"
                />
                <div className="space-y-2">
                  <Input
                    placeholder="Título (opcional): Ruta 21K — Recorrido oficial"
                    value={m.title || ""}
                    onChange={(e) => updateMap(idx, "title", e.target.value)}
                    className="h-8 text-sm"
                  />
                  <Input
                    placeholder="Nota corta (opcional): Salida 6:00 a. m. · Asfalto · 21 km"
                    value={m.note || ""}
                    onChange={(e) => updateMap(idx, "note", e.target.value)}
                    className="h-8 text-sm"
                  />
                  <Select
                    value={m.distanceId || "__general__"}
                    onValueChange={(v) =>
                      updateMap(idx, "distanceId", v === "__general__" ? "" : v)
                    }
                  >
                    <SelectTrigger className="h-8 text-sm">
                      <SelectValue placeholder="Mapa general del evento" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__general__">
                        Mapa general del evento (sin distancia)
                      </SelectItem>
                      {(distances || []).map((d) => (
                        <SelectItem key={d.key} value={d.key}>
                          {d.label || "Pestaña sin nombre"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    El mapa se muestra en la ficha pública junto a la etiqueta de
                    la distancia elegida (o como mapa general del evento).
                  </p>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => removeMap(idx)}
                  className="text-xs text-red-600 hover:text-red-800"
                >
                  Eliminar mapa
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      <Button
        type="button"
        variant="outline"
        onClick={addMap}
        className="w-full h-8 text-sm"
      >
        <Plus className="size-4 mr-1" />
        Añadir mapa de recorrido
      </Button>
    </div>
  );
}

// ============================================================
// CronogramaEditor — Bloques/fases del programa del día con
// línea de tiempo: fecha del cronograma, bloques con nombre y
// color, e ítems con hora, tipo de ícono, actividad y detalle.
// Guarda el formato nuevo { fecha, bloques } y acepta abrir
// cronogramas del formato anterior (lista plana → un bloque).
// ============================================================

interface CronogramaRow {
  hora: string;
  titulo: string;
  detalle: string;
  tipo: string;
}

const CRONO_SELECT_CLS =
  "h-8 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40";

function CronogramaEditor({
  value,
  onChange,
}: {
  value: string; // JSON { fecha, bloques } (o array plano del formato anterior)
  onChange: (json: string) => void;
}) {
  // Estado interno: el editor manda; value externo solo re-sincroniza si
  // cambió desde fuera (initialData al abrir el modo edición)
  const [doc, setDoc] = useState<CronogramaVista>(() => parseCronograma(value));
  const lastEmitted = useRef(value);

  useEffect(() => {
    if (value !== lastEmitted.current) {
      setDoc(parseCronograma(value));
      lastEmitted.current = value;
    }
  }, [value]);

  const emit = (next: CronogramaVista) => {
    const json = JSON.stringify({ fecha: next.fecha, bloques: next.bloques });
    lastEmitted.current = json;
    setDoc(next);
    onChange(json);
  };

  const updateBloque = (bi: number, patch: Partial<CronogramaVista["bloques"][number]>) =>
    emit({
      ...doc,
      bloques: doc.bloques.map((b, i) => (i === bi ? { ...b, ...patch } : b)),
    });

  const updateItem = (bi: number, ii: number, patch: Partial<CronogramaRow>) =>
    emit({
      ...doc,
      bloques: doc.bloques.map((b, i) =>
        i === bi
          ? { ...b, items: b.items.map((it, j) => (j === ii ? { ...it, ...patch } : it)) }
          : b
      ),
    });

  const addItem = (bi: number) =>
    emit({
      ...doc,
      bloques: doc.bloques.map((b, i) =>
        i === bi
          ? { ...b, items: [...b.items, { hora: "", titulo: "", detalle: "", tipo: "general" }] }
          : b
      ),
    });

  const removeItem = (bi: number, ii: number) =>
    emit({
      ...doc,
      bloques: doc.bloques.map((b, i) =>
        i === bi ? { ...b, items: b.items.filter((_, j) => j !== ii) } : b
      ),
    });

  const moveItem = (bi: number, ii: number, dir: -1 | 1) =>
    emit({
      ...doc,
      bloques: doc.bloques.map((b, i) => {
        if (i !== bi) return b;
        const j = ii + dir;
        if (j < 0 || j >= b.items.length) return b;
        const items = [...b.items];
        [items[ii], items[j]] = [items[j], items[ii]];
        return { ...b, items };
      }),
    });

  const addBloque = () =>
    emit({
      ...doc,
      bloques: [
        ...doc.bloques,
        {
          id: `b${Date.now()}`,
          titulo: "",
          color: CRONOGRAMA_COLORES[doc.bloques.length % CRONOGRAMA_COLORES.length],
          items: [{ hora: "", titulo: "", detalle: "", tipo: "general" }],
        },
      ],
    });

  const removeBloque = (bi: number) =>
    emit({ ...doc, bloques: doc.bloques.filter((_, i) => i !== bi) });

  const moveBloque = (bi: number, dir: -1 | 1) => {
    const j = bi + dir;
    if (j < 0 || j >= doc.bloques.length) return;
    const bloques = [...doc.bloques];
    [bloques[bi], bloques[j]] = [bloques[j], bloques[bi]];
    emit({ ...doc, bloques });
  };

  return (
    <div className="space-y-4">
      {/* Fecha/día del cronograma */}
      <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
        <div className="w-full sm:w-52">
          <Input
            type="date"
            value={doc.fecha}
            onChange={(e) => emit({ ...doc, fecha: e.target.value })}
            className="h-8 text-sm"
            aria-label="Fecha del cronograma"
          />
        </div>
        <p className="text-xs text-muted-foreground">
          Fecha/día que se muestra sobre las tarjetas en la página pública
          (opcional).
        </p>
      </div>

      {/* Bloques / fases */}
      {doc.bloques.map((bloque, bi) => (
        <div key={bloque.id} className="border rounded-lg overflow-hidden">
          <div
            className="flex flex-wrap items-center gap-2 p-3"
            style={{
              borderTop: `3px solid ${bloque.color}`,
              backgroundColor: `${bloque.color}14`,
            }}
          >
            <span
              className="inline-flex items-center justify-center size-6 rounded-md text-white text-xs font-bold shrink-0"
              style={{ backgroundColor: bloque.color }}
            >
              {bi + 1}
            </span>
            <Input
              value={bloque.titulo}
              onChange={(e) => updateBloque(bi, { titulo: e.target.value })}
              placeholder="Nombre del bloque (ej. En sus marcas, Fiesta y premiación)"
              className="h-8 text-sm flex-1 min-w-[180px]"
            />
            {/* Color del bloque */}
            <div className="flex items-center gap-1 shrink-0">
              {CRONOGRAMA_COLORES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Color ${c}`}
                  onClick={() => updateBloque(bi, { color: c })}
                  className={`size-5 rounded-full transition-all ${
                    bloque.color === c
                      ? "ring-2 ring-gray-500 ring-offset-1"
                      : "opacity-60 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                aria-label="Subir bloque"
                disabled={bi === 0}
                onClick={() => moveBloque(bi, -1)}
                className="p-1 rounded hover:bg-black/5 disabled:opacity-30"
              >
                <ArrowUp className="size-3.5 text-muted-foreground" />
              </button>
              <button
                type="button"
                aria-label="Bajar bloque"
                disabled={bi === doc.bloques.length - 1}
                onClick={() => moveBloque(bi, 1)}
                className="p-1 rounded hover:bg-black/5 disabled:opacity-30"
              >
                <ArrowDown className="size-3.5 text-muted-foreground" />
              </button>
              <button
                type="button"
                onClick={() => removeBloque(bi)}
                className="text-xs text-red-600 hover:text-red-800 px-1"
              >
                Eliminar bloque
              </button>
            </div>
          </div>

          {/* Ítems del bloque */}
          <div className="p-3 space-y-2 bg-white">
            {bloque.items.length === 0 && (
              <p className="text-xs text-muted-foreground">
                Sin actividades — agrega la primera con el botón de abajo.
              </p>
            )}
            {bloque.items.map((item, ii) => (
              <div key={ii} className="border rounded-md p-2.5 bg-muted/30">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-[10px] font-bold text-muted-foreground">
                    Actividad {ii + 1} — la pública respeta este orden
                  </span>
                  <div className="ml-auto flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Subir actividad"
                      disabled={ii === 0}
                      onClick={() => moveItem(bi, ii, -1)}
                      className="p-1 rounded hover:bg-black/5 disabled:opacity-30"
                    >
                      <ArrowUp className="size-3.5 text-muted-foreground" />
                    </button>
                    <button
                      type="button"
                      aria-label="Bajar actividad"
                      disabled={ii === bloque.items.length - 1}
                      onClick={() => moveItem(bi, ii, 1)}
                      className="p-1 rounded hover:bg-black/5 disabled:opacity-30"
                    >
                      <ArrowDown className="size-3.5 text-muted-foreground" />
                    </button>
                    <button
                      type="button"
                      aria-label="Eliminar actividad"
                      onClick={() => removeItem(bi, ii)}
                      className="p-1 rounded hover:bg-red-50"
                    >
                      <Trash2 className="size-3.5 text-red-500" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-[1fr_130px_2fr] gap-2">
                  <Input
                    placeholder="Hora (ej. 6:00 a. m.)"
                    value={item.hora || ""}
                    onChange={(e) => updateItem(bi, ii, { hora: e.target.value })}
                    className="h-8 text-sm"
                  />
                  <select
                    aria-label="Tipo de ícono"
                    className={CRONO_SELECT_CLS}
                    value={item.tipo || "general"}
                    onChange={(e) => updateItem(bi, ii, { tipo: e.target.value })}
                  >
                    {CRONOGRAMA_TIPOS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <Input
                    placeholder="Actividad (ej. Salida 10K, Entrega de kits, Premiación)"
                    value={item.titulo || ""}
                    onChange={(e) => updateItem(bi, ii, { titulo: e.target.value })}
                    className="h-8 text-sm col-span-2 sm:col-span-1"
                  />
                </div>
                <Input
                  placeholder="Detalle / Nota (opcional, ej. Punto de partida MangoCenter)"
                  value={item.detalle || ""}
                  onChange={(e) => updateItem(bi, ii, { detalle: e.target.value })}
                  className="h-8 text-sm mt-2"
                />
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => addItem(bi)}
              className="w-full h-8 text-sm"
            >
              <Plus className="size-4 mr-1" />
              Agregar actividad a este bloque
            </Button>
          </div>
        </div>
      ))}

      <Button
        type="button"
        variant="outline"
        onClick={addBloque}
        className="w-full h-9 text-sm"
      >
        <Plus className="size-4 mr-1" />
        Agregar bloque / fase del cronograma
      </Button>
    </div>
  );
}

// ============================================================
// PaymentAccountsEditor — Cuentas de destino de pago del evento
// (JSON array de PaymentAccount; visible solo en el Paso 3 del wizard)
// ============================================================

const ACCOUNT_METHODS = [
  "movil",
  "transferencia",
  "zelle",
  "binance",
  "divisas",
  "cashea",
  "otro",
] as const;

/**
 * Campos RELEVANTES por método de cuenta. Al cambiar el método de una
 * cuenta en el editor se conservan SOLO estos (+ etiqueta y notas cuando
 * aplican) y todo lo demás se descarta: el teléfono afiliado del Pago
 * Móvil jamás sobrevive a un cambio de método (p. ej. a Transferencia
 * Nacional) y el número de cuenta no se cuela en Zelle — sin datos
 * heredados ni cruzados entre métodos.
 */
const ACCOUNT_FIELDS_BY_METHOD: Record<string, string[]> = {
  movil: ["banco", "telefono", "cedula"],
  transferencia: ["banco", "cuenta", "cedula"],
  zelle: ["correo", "cedula"],
  binance: ["wallet"],
  divisas: ["banco", "cuenta"],
  cashea: ["comercio", "enlacePago"],
  otro: ["notas"],
};

/** Métodos cuyo editor muestra el campo de notas (los demás lo pierden al cambiar) */
const ACCOUNT_METHODS_CON_NOTAS = new Set(["movil", "cashea", "otro"]);

/** Campos que se muestran según el método de la cuenta */
function accountFieldsFor(method: string): Array<{
  key: keyof PaymentAccount;
  label: string;
  placeholder: string;
}> {
  switch (method) {
    case "movil":
      return [
        { key: "banco", label: "Banco", placeholder: "Ej. Banesco" },
        { key: "telefono", label: "Teléfono afiliado", placeholder: "0412-1234567" },
        { key: "cedula", label: "Cédula/RIF titular", placeholder: "V-12345678" },
      ];
    case "transferencia":
      return [
        { key: "banco", label: "Banco", placeholder: "Ej. Banco Nacional" },
        { key: "cuenta", label: "Número de cuenta", placeholder: "0000-0000-00-0000000000" },
        { key: "cedula", label: "Cédula/RIF titular", placeholder: "V-12345678" },
      ];
    case "zelle":
      return [
        { key: "correo", label: "Correo Zelle", placeholder: "pagos@vzlabike.com" },
        { key: "cedula", label: "Nombre del titular", placeholder: "Titular de la cuenta" },
      ];
    case "binance":
      return [
        { key: "wallet", label: "Binance ID / Wallet", placeholder: "ID: 123456789" },
      ];
    case "divisas":
      return [
        { key: "banco", label: "Banco / Entidad", placeholder: "Ej. Bank of America" },
        { key: "cuenta", label: "Número de cuenta", placeholder: "0000000000" },
      ];
    case "cashea":
      return [
        {
          key: "comercio",
          label: "Nombre del comercio / usuario en Cashea",
          placeholder: "Ej. VBR C.A. o @vbrrunning",
        },
        {
          key: "enlacePago",
          label: "Enlace de pago / código o RIF afiliado",
          placeholder: "Ej. https://app.cashea.com/… o RIF J-12345678-9",
        },
      ];
    default:
      return [{ key: "notas", label: "Instrucciones", placeholder: "Indicaciones del pago" }];
  }
}

function PaymentAccountsEditor({
  value,
  onChange,
}: {
  value: string; // JSON array de PaymentAccount
  onChange: (json: string) => void;
}) {
  const accounts: PaymentAccount[] = (() => {
    try {
      const arr = JSON.parse(value || "[]");
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  })();

  const updateAccount = (idx: number, patch: Partial<PaymentAccount>) => {
    const next = accounts.map((a, i) => (i === idx ? { ...a, ...patch } : a));
    onChange(JSON.stringify(next));
  };

  /**
   * Cambio de MÉTODO de una cuenta: conserva únicamente la etiqueta, las
   * notas (solo en métodos que las editan) y los campos relevantes del
   * NUEVO método — borra el resto para que ningún dato del método anterior
   * (p. ej. el teléfono del Pago Móvil) viaje oculto dentro del JSON.
   */
  const switchAccountMethod = (idx: number, method: string) => {
    const acc = accounts[idx];
    if (!acc || (acc.method || "otro") === method) return;
    const keep = new Set(ACCOUNT_FIELDS_BY_METHOD[method] || ["notas"]);
    const keepNotas = ACCOUNT_METHODS_CON_NOTAS.has(method);
    const next = accounts.map((a, i) => {
      if (i !== idx) return a;
      const clean = { method, label: a.label } as PaymentAccount;
      for (const k of keep) {
        const v = (a as unknown as Record<string, unknown>)[k];
        if (typeof v === "string" && v.trim()) {
          (clean as unknown as Record<string, unknown>)[k] = v.trim();
        }
      }
      if (keepNotas && a.notas?.trim()) clean.notas = a.notas.trim();
      return clean;
    });
    onChange(JSON.stringify(next));
  };

  const removeAccount = (idx: number) => {
    onChange(JSON.stringify(accounts.filter((_, i) => i !== idx)));
  };

  const addAccount = () => {
    const next = [...accounts, { method: "movil", label: "" } as PaymentAccount];
    onChange(JSON.stringify(next));
  };

  return (
    <div className="space-y-3">
      {accounts.length === 0 && (
        <div className="rounded-lg border border-dashed border-gray-300 bg-gray-50 px-4 py-6 text-center">
          <p className="text-sm text-muted-foreground">
            Sin cuentas configuradas — el corredor verá un aviso para pagar por
            el canal habitual del evento.
          </p>
        </div>
      )}

      {accounts.map((acc, idx) => {
        const fields = accountFieldsFor(acc.method || "otro");
        return (
          <div
            key={idx}
            className="rounded-lg border bg-white p-3 space-y-3"
          >
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1 min-w-[180px]">
                <Label className="text-xs">Método</Label>
                <Select
                  value={acc.method || "otro"}
                  onValueChange={(v) => switchAccountMethod(idx, v)}
                >
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACCOUNT_METHODS.map((m) => (
                      <SelectItem key={m} value={m}>
                        {PAYMENT_METHOD_LABELS[m] || m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1 flex-1 min-w-[200px]">
                <Label className="text-xs">Etiqueta (opcional)</Label>
                <Input
                  value={acc.label || ""}
                  onChange={(e) => updateAccount(idx, { label: e.target.value })}
                  placeholder={`Ej. ${PAYMENT_METHOD_LABELS[acc.method || "otro"] || "Cuenta"} oficial del evento`}
                  className="h-8 text-sm"
                />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8 text-muted-foreground hover:text-red-600 shrink-0"
                onClick={() => removeAccount(idx)}
                aria-label="Eliminar cuenta"
              >
                <Trash2 className="size-4" />
              </Button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {fields.map((f) => (
                <div key={String(f.key)} className="space-y-1">
                  <Label className="text-xs">{f.label}</Label>
                  <Input
                    value={(acc[f.key] as string) || ""}
                    onChange={(e) =>
                      updateAccount(idx, { [f.key]: e.target.value } as Partial<PaymentAccount>)
                    }
                    placeholder={f.placeholder}
                    className="h-8 text-sm"
                  />
                </div>
              ))}
            </div>

            {(acc.method === "movil" || acc.method === "cashea") && (
              <div className="space-y-1">
                <Label className="text-xs">
                  {acc.method === "cashea"
                    ? "Instrucciones breves para el corredor"
                    : "Notas adicionales (opcional)"}
                </Label>
                <Input
                  value={acc.notas || ""}
                  onChange={(e) => updateAccount(idx, { notas: e.target.value })}
                  placeholder={
                    acc.method === "cashea"
                      ? "Ej. Selecciona Cashea, realiza tu inicial y sube el comprobante de la operación aquí"
                      : "Ej. Solo pagos móviles nacionales"
                  }
                  className="h-8 text-sm"
                />
              </div>
            )}

            <p className="text-[11px] text-muted-foreground">
              Vista previa: <strong>{accountLabel(acc)}</strong>
            </p>
          </div>
        );
      })}

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={addAccount}
        className="border-emerald-200 text-emerald-600 hover:bg-emerald-50"
      >
        <Plus className="size-3 mr-1" /> Agregar cuenta de pago
      </Button>
    </div>
  );
}
