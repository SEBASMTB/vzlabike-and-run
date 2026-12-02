"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Save,
  Loader2,
  ArrowLeft,
  Sparkles,
  Plus,
  Trash2,
  Info,
  Shirt,
  Image as ImageIcon,
  Trophy,
  FileText,
  Package,
  HandCoins,
  UploadCloud,
  Users,
  Bike,
  Activity,
  Zap,
  Radio,
  Hash,
  Landmark,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Clock,
  Mail,
  Route as RouteIcon,
  MapPin,
  TrendingUp,
  RefreshCw,
  Calculator,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";
import {
  accountLabel,
  PAYMENT_METHOD_LABELS,
  type PaymentAccount,
} from "@/lib/payment-accounts";
import {
  getCategoryPresets,
  type CategoryPreset,
  type CategoryOption,
} from "@/lib/categories";
import {
  computeOrderedLotRanges,
  RESERVA_PRESENCIAL,
} from "@/lib/bib-lots";
import {
  MIN_DISTANCE_KM,
  MAX_DISTANCE_KM,
  distanceLabelFromKm,
} from "@/lib/distances";

// ============================================================
// Types
// ============================================================

interface CategoryRow {
  id?: string; // existing ID for edit mode
  name: string;
  minAge: number;
  maxAge: number;
  gender: string; // M, F, MIXTO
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
  km: string;               // 1–42 (vacío permitido solo en recreativa)
  isRecreativa: boolean;    // Recreativa / caminata
  maxParticipants: string;  // Cupo propio (0 = sin límite propio)
  price: string;            // Precio de la distancia (en su moneda)
  priceBs: string;          // Precio Bs de la distancia (referencia)
  currency: string;         // Moneda de la pestaña: '' = hereda del evento
  active: boolean;          // Visible al público
  taken: number;            // Inscripciones vivas (edición)
  categoryCount?: number;   // Categorías de la pestaña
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
  bibBoxSize: string;          // Tamaño del bloque de cajas físicas (100/150)
  includesJersey: boolean;     // El evento incluye maillot/jersey (Ajuste FIT)
  notificationEmails: string;      // Correos del cliente/organizador (coma)
  registrationOpensAt: string;     // datetime-local, hora America/Caracas
  registrationClosesAt: string;    // datetime-local, hora America/Caracas
  registrationForceOpen: boolean;  // Abrir/forzar inscripción manualmente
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
  bibBoxSize: "100",
  includesJersey: false,
  notificationEmails: "",
  registrationOpensAt: "",
  registrationClosesAt: "",
  registrationForceOpen: false,
};

/**
 * Valida que los lotes de dorsales no se solapen y sean rangos válidos.
 * Devuelve null si todo está bien, o el mensaje de error.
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
 * etiqueta requerida y única; km obligatorio 1–42 en competitivas (opcional
 * en recreativas). Devuelve null si todo bien, o el mensaje de error.
 */
function distancesFormError(rows: DistanceTab[]): string | null {
  const seen = new Set<string>();
  for (let i = 0; i < rows.length; i++) {
    const d = rows[i];
    const label = (d.label || "").trim();
    if (!label) {
      return `La distancia #${i + 1} necesita un nombre (ej. "21K")`;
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
        km < MIN_DISTANCE_KM ||
        km > MAX_DISTANCE_KM
      ) {
        return `"${label}": la distancia debe estar entre ${MIN_DISTANCE_KM} y ${MAX_DISTANCE_KM} km`;
      }
    } else if (!d.isRecreativa) {
      return `"${label}": indica los kilómetros (${MIN_DISTANCE_KM}–${MAX_DISTANCE_KM}) o márcala como Recreativa/Caminata`;
    }
    const cupo = parseInt(d.maxParticipants, 10);
    if (Number.isNaN(cupo) || cupo < 0) {
      return `"${label}": el cupo debe ser 0 (sin límite propio) o un número mayor a 0`;
    }
  }
  return null;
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

  const [formData, setFormData] = useState<EventFormData>({
    ...defaultFormData,
    ...initialData,
  });
  const [categories, setCategories] = useState<CategoryRow[]>(
    initialCategories || []
  );

  // ── Pestañas de distancia (módulo definitivo) ──
  // En edición la key de cada pestaña es su ID real de BD; al crear se usan
  // keys temporales (d1, d2…) que se resuelven a IDs al guardar.
  const [distances, setDistances] = useState<DistanceTab[]>(
    (initialDistances || []).map(({ sortOrder: _so, ...d }) => d)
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
  // Asignación automática de dorsales POR BLOQUE: tamaño elegido por el
  // organizador (10/25/50/99/100… o "custom" con cualquier número, sin límite
  // de rango), número inicial y botón que reparte bloques correlativos en el
  // orden ACTUAL de la tabla.
  const [bibBlockSize, setBibBlockSize] = useState<string>("100");
  const [bibBlockCustom, setBibBlockCustom] = useState<string>("");
  const [bibStartFrom, setBibStartFrom] = useState<string>("1");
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

  // ── Tasas BCV (moneda USD/EUR → Bolívares) ──
  // Se leen del servidor (tabla BcvRate: actualización diaria automática +
  // respaldo manual del admin). priceBs puede calcularse con un clic.
  const [bcvRates, setBcvRates] = useState<{
    USD: { rate: number; source: string; fetchedAt: string } | null;
    EUR: { rate: number; source: string; fetchedAt: string } | null;
  }>({ USD: null, EUR: null });
  const [bcvLoading, setBcvLoading] = useState(true);
  const [bcvRefreshing, setBcvRefreshing] = useState(false);
  const [manualUsd, setManualUsd] = useState("");
  const [manualEur, setManualEur] = useState("");

  const loadBcvRates = async () => {
    try {
      const res = await fetch("/api/admin/bcv-rates", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setBcvRates({ USD: data?.rates?.USD || null, EUR: data?.rates?.EUR || null });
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
    // hereda: moneda efectiva del evento
    return formData.currency === "EUR"
      ? bcvRates.EUR?.rate ?? null
      : bcvRates.USD?.rate ?? null;
  };

  /** Fija la tasa a mano (respaldo) o refuerza desde las fuentes externas */
  const saveManualRate = async (currency: "USD" | "EUR", rate: string) => {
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

  /** Agrega una pestaña de distancia nueva (key temporal estable) */
  const handleAddDistance = () => {
    distCounter.current += 1;
    const key = `d${Date.now()}_${distCounter.current}`;
    setDistances((prev) => [
      ...prev,
      {
        key,
        label: "",
        km: "",
        isRecreativa: false,
        maxParticipants: "0",
        price: formData.price || "0",
        priceBs: formData.priceBs || "0",
        currency: "", // hereda la moneda del evento
        active: true,
        taken: 0,
      },
    ]);
    setActiveDistanceKey(key);
    setActiveCatKey(key);
  };

  const handleUpdateDistance = (
    key: string,
    field: keyof DistanceTab,
    value: string | boolean | number
  ) => {
    setDistances((prev) =>
      prev.map((d) => (d.key === key ? { ...d, [field]: value } : d))
    );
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
      setActiveCatKey(rest[0]?.key || "");
    }
    toast({
      title: "Distancia quitada",
      description: tab.taken > 0
        ? `"${tab.label}" tiene ${tab.taken} inscripción(es): el servidor la CONSERVARÁ (no se pierden registros). Sus categorías pasan a generales.`
        : `Sus categorías pasan a generales (sin pestaña).`,
    });
  };

  /** Reemplaza las filas de la pestaña activa (preserva las demás) */
  const replaceActiveCatRows = (rows: CategoryRow[]) => {
    setCategories((prev) => [
      ...prev.filter((c) => (c.distanceKey || "") !== activeCatKey),
      ...rows.map((r) => ({
        ...r,
        distanceKey: activeCatKey,
      })),
    ]);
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

  // Load a preset's categories into the ACTIVE distance tab (o general)
  const handleLoadPreset = (presetId: string) => {
    const preset = availablePresets.find((p) => p.id === presetId);
    if (!preset) return;
    const basePrice = parseFloat(formData.price) || 0;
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
    replaceActiveCatRows(rows);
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

  const updateField = (field: keyof EventFormData, value: string | boolean) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleGenerateCategories = (interval: 5 | 10) => {
    const basePrice = parseFloat(formData.price) || 0;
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
      description: `Se generaron ${generated.length} categorías cada ${interval} años`,
    });
  };

  /**
   * Auto-calcular lotes correlativos: reparte el cupo del evento en bloques
   * consecutivos por categoría en el orden canónico (Élite → Juvenil → menor
   * a mayor edad) y añade un MARGEN de RESERVA_PRESENCIAL (10) números por
   * categoría para las inscripciones presenciales del sábado. Ejemplo con 500
   * cupos y 16 categorías: bloques de 41 (31 + 10) — Élite M 1–41, Juvenil 42–82…
   */
  const handleAutoCalcBibs = () => {
    // Lotes DENTRO de la pestaña activa: cada distancia reparte sus propios
    // bloques (el cupo base es el de la distancia si tiene, o el del evento)
    const subset = visibleCategories;
    if (subset.length === 0) {
      toast({
        title: "Sin categorías",
        description: "Agrega categorías antes de calcular los lotes",
        variant: "destructive",
      });
      return;
    }
    const activeTab = distances.find((d) => d.key === activeCatKey);
    const distCupo = activeTab ? parseInt(activeTab.maxParticipants, 10) || 0 : 0;
    const total = distCupo > 0 ? distCupo : parseInt(formData.maxParticipants) || 500;

    // Lotes ordenados con margen de reserva (mismo código que usa el motor
    // de asignación en el servidor → lo que ves aquí es lo que se aplica)
    const lots = computeOrderedLotRanges(subset, total, RESERVA_PRESENCIAL);

    // Mapear por referencia a los índices ORIGINALES del estado completo
    const indexByRef = new Map(categories.map((cat, idx) => [cat, idx]));
    const next = [...categories];
    for (const { cat, start, end } of lots) {
      const idx = indexByRef.get(cat);
      if (idx != null) {
        next[idx] = { ...next[idx], bibStart: String(start), bibEnd: String(end) };
      }
    }

    setCategories(next);
    const block = lots[0] ? lots[0].end - lots[0].start + 1 : 0;
    toast({
      title: "Lotes calculados",
      description: `${subset.length} bloques correlativos de ${block} dorsales (${block - RESERVA_PRESENCIAL} + ${RESERVA_PRESENCIAL} de reserva del sábado) — Élite primero, luego de menor a mayor edad`,
    });
  };

  /**
   * Asignación automática de dorsales POR BLOQUE FIJO elegido por el
   * organizador (ej. 99 por categoría → 1ª fila 1–99, 2ª 100–198…).
   *
   * - Recorre las categorías EN EL ORDEN ACTUAL DE LA TABLA (el que el
   *   organizador acomodó con drag & drop / ↑↓): la fila 1 recibe los
   *   números más bajos. Sin límite de rango: el tamaño del bloque es
   *   libre (10, 25, 50, 99, 100, 200… o cualquier número en "Otro").
   * - Los bloques son CORRELATIVOS y consecutivos, sin solaparse.
   * - Persistencia instantánea en modo edición cuando TODAS las filas
   *   están guardadas en BD (tienen id): usa el endpoint de reorder con
   *   `lots`, que SOLO actualiza bibStart/bibEnd por ID en la misma
   *   transacción del orden — nunca toca inscripciones ni dorsales ya
   *   asignados. Si algo falla, los lotes quedan en el formulario y se
   *   aplican al guardar el evento (mismo comportamiento que Auto-calcular).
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
    const n = parseInt(
      bibBlockSize === "custom" ? bibBlockCustom : bibBlockSize,
      10
    );
    if (!Number.isFinite(n) || n < 1) {
      toast({
        title: "Bloque inválido",
        description:
          "Indica cuántos dorsales tendrá cada categoría (mínimo 1)",
        variant: "destructive",
      });
      return;
    }
    const start = Math.max(1, parseInt(bibStartFrom, 10) || 1);

    // Bloques correlativos en el orden visible de la pestaña activa
    let cursor = start;
    const subsetNext = subset.map((cat) => {
      const s = cursor;
      const e = cursor + n - 1;
      cursor = e + 1;
      return { ...cat, bibStart: String(s), bibEnd: String(e) };
    });

    // Aplicar al array completo (por referencia de objeto) sin tocar las
    // filas de otras pestañas
    const refMap = new Map(subset.map((orig, i) => [orig, subsetNext[i]]));
    const next = categories.map((c) => refMap.get(c) || c);
    setCategories(next);

    const first = subsetNext[0];
    const lastBib = cursor - 1;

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
          title: "Dorsales asignados y guardados",
          description: `${subsetNext.length} bloques de ${n} — ${first.name}: ${first.bibStart}–${first.bibEnd} … último dorsal ${lastBib}. Guardado al instante.`,
        });
        return;
      } catch {
        toast({
          title: "Asignado (pendiente de guardar)",
          description: `Los bloques quedaron en la tabla (${first.name}: ${first.bibStart}–${first.bibEnd} … último ${lastBib}) pero no se pudieron guardar ahora; usa el botón Guardar para aplicarlos.`,
          variant: "destructive",
        });
        return;
      } finally {
        setOrderSaving(false);
      }
    }

    toast({
      title: "Dorsales asignados",
      description: `${subsetNext.length} bloques de ${n} — ${first.name}: ${first.bibStart}–${first.bibEnd} … último dorsal ${lastBib}. Guarda el evento para aplicarlos.`,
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

  /** Elimina una fila VISIBLE de la pestaña activa (índice dentro de la vista) */
  const handleDeleteCategory = (visibleIdx: number) => {
    const fullIdx = fullIndexOfVisible(visibleIdx);
    if (fullIdx < 0) return;
    setCategories((prev) => prev.filter((_, i) => i !== fullIdx));
  };

  /** Actualiza un campo de una fila VISIBLE (índice dentro de la vista) */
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
    fullIdxs.splice(toVisible, 0, movedFull);
    // Reescribe las POSICIONES del subconjunto en el array completo:
    // las filas de otras pestañas conservan su lugar exacto
    const next = [...categories];
    const orderedRows = fullIdxs.map((fi) => next[fi]);
    fullIdxs.forEach((fi, j) => {
      next[fi] = orderedRows[j];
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

    setSaving(true);

    try {
      // Payload de pestañas de distancia (para crear Y para editar)
      const distancesPayload = distances.map((d) => ({
        id: d.id,
        tempKey: d.key,
        label: (d.label || "").trim(),
        distanceKm:
          (d.km || "").trim() === "" ? null : parseFloat(d.km),
        isRecreativa: d.isRecreativa,
        maxParticipants: parseInt(d.maxParticipants, 10) || 0,
        price: parseFloat(d.price) || 0,
        priceBs: parseFloat(d.priceBs) || 0,
        currency: d.currency || "", // '' = hereda la moneda del evento
        active: d.active,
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
        hasShirtOption: formData.hasShirtOption,
        shirtPrice: formData.hasShirtOption === "OPTIONAL" ? parseFloat(formData.shirtPrice) || null : null,
        hasShirt: formData.hasShirtOption !== "NONE",
        shirtImage: formData.shirtImage,
        kitInfoDetails: formData.kitInfoDetails,
        price: parseFloat(formData.price) || 0,
        priceBs: parseFloat(formData.priceBs) || 0,
        // Moneda base de los precios (tasa BCV): USD | EUR
        currency: formData.currency === "EUR" ? "EUR" : "USD",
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
        bibBoxSize: parseInt(formData.bibBoxSize) || 100,
        includesJersey: formData.includesJersey,
        hasJerseyGuide: formData.includesJersey, // la guía se muestra cuando el evento incluye jersey
        // Copia de inscripción al correo del cliente/organizador (Resend)
        notificationEmails: formData.notificationEmails,
        // Ventana de inscripción (datetime-local en hora America/Caracas;
        // el API convierte a UTC. Vacío = sin ventana, siempre abierta)
        registrationOpensAt: formData.registrationOpensAt || "",
        registrationClosesAt: formData.registrationClosesAt || "",
        registrationForceOpen: formData.registrationForceOpen,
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

      if (mode === "edit" && eventId) {
        // Update event (campos del evento; las distancias ya se guardaron
        // arriba con su endpoint dedicado de upsert/borrado protegido)
        const res = await fetch(`/api/admin/events/${eventId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        if (!res.ok) {
          const err = await res.json();
          throw new Error(err.error || "Error al actualizar evento");
        }
      }

      // Save categories if any (de TODAS las pestañas en una sola llamada;
      // el endpoint elimina del evento las que ya no vengan en el payload)
      if (categories.length > 0 && savedEventId) {
        const catRes = await fetch(
          `/api/admin/events/${savedEventId}/categories/bulk`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              categories: categories.map((cat, idx) => ({
                name: cat.name,
                minAge: parseInt(String(cat.minAge)) || 18,
                maxAge: parseInt(String(cat.maxAge)) || 99,
                gender: cat.gender,
                distanceKm: cat.distanceKm ? parseFloat(cat.distanceKm) : null,
                price: parseFloat(cat.price) || 0,
                bibStart: cat.bibStart ? parseInt(cat.bibStart) : null,
                bibEnd: cat.bibEnd ? parseInt(cat.bibEnd) : null,
                orden: idx, // orden manual (visual) persistido en sortOrder
                // Pestaña de distancia ya resuelta a ID real ("" → null =
                // categoría general del evento, modo clásico)
                distanceId: distKeyToId.get(cat.distanceKey || "") || null,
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
    <div className="max-w-4xl mx-auto space-y-6">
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

      {/* ─── General Info ──────────────────────────────────────── */}
      <motion.div {...fadeUp}>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
            <Info className="size-5 text-red-500" />
            Información General
          </h2>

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

            {/* Precio (moneda base configurable USD/EUR a tasa BCV) */}
            <div className="space-y-2">
              <Label htmlFor="price">
                Precio base ({formData.currency === "EUR" ? "EUR €" : "USD $"})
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
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                El monto en Bs se calcula con la tasa BCV de esta divisa.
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
                onChange={(e) => updateField("priceBs", e.target.value)}
                placeholder="0"
              />
              {(() => {
                const bs = calcBs(formData.price, formData.currency);
                return bs != null ? (
                  <button
                    type="button"
                    onClick={() => updateField("priceBs", String(bs))}
                    className="text-[11px] font-medium text-emerald-700 hover:underline inline-flex items-center gap-1"
                  >
                    <Calculator className="size-3" /> ≈ Bs. {bs.toLocaleString("es-VE", { maximumFractionDigits: 2 })} — usar tasa BCV
                  </button>
                ) : (
                  <p className="text-[11px] text-amber-600">Tasa BCV no disponible — fija una tasa manual abajo</p>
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

          {/* ── Tasas BCV (USD/EUR → Bolívares) ── */}
          <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <TrendingUp className="size-4 text-amber-600" />
                  Tasas BCV (Dólar / Euro → Bolívares)
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Se actualizan automáticamente cada día. Un monto en la moneda
                  elegida × tasa BCV = monto exacto en Bolívares que ve el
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
                  <Loader2 className="size-3.5 mr-1 animate-spin" />
                ) : (
                  <RefreshCw className="size-3.5 mr-1" />
                )}
                Actualizar ahora
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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

          {/* Description */}
          <div className="space-y-2 mt-4">
            <Label htmlFor="description">Descripción</Label>
            <Textarea
              id="description"
              value={formData.description}
              onChange={(e) => updateField("description", e.target.value)}
              placeholder="Describe el evento..."
              rows={3}
            />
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
        </Card>
      </motion.div>

      {/* ─── Distancias del Evento (Pestañas dinámicas) ─────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.03 }}>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground mb-1 flex items-center gap-2">
            <RouteIcon className="size-5 text-red-500" />
            Distancias del Evento (Pestañas)
          </h2>
          <p className="text-xs text-muted-foreground mb-4">
            Cualquier distancia entre {MIN_DISTANCE_KM} y {MAX_DISTANCE_KM} km
            (o Recreativa/Caminata). Cada pestaña tiene{" "}
            <strong>cupo y precio propios</strong>, sus{" "}
            <strong>categorías independientes</strong> y sus{" "}
            <strong>dorsales</strong>. Sin pestañas el evento usa el modo
            clásico (categorías generales) — todo sigue funcionando igual.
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
                      setActiveCatKey(d.key);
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
                      placeholder='Ej: "21K", "5K", "Caminata 3K"'
                    />
                  </div>

                  {/* Kilómetros */}
                  <div className="space-y-2">
                    <Label htmlFor={`dist-km-${activeTab.key}`}>
                      Distancia (km){" "}
                      {activeTab.isRecreativa ? "(opcional)" : "*"}
                    </Label>
                    <Input
                      id={`dist-km-${activeTab.key}`}
                      type="number"
                      step="0.1"
                      min={MIN_DISTANCE_KM}
                      max={MAX_DISTANCE_KM}
                      value={activeTab.km}
                      onChange={(e) =>
                        handleUpdateDistance(activeTab.key, "km", e.target.value)
                      }
                      placeholder={`${MIN_DISTANCE_KM}–${MAX_DISTANCE_KM}`}
                      disabled={activeTab.isRecreativa && activeTab.km === ""}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Entre {MIN_DISTANCE_KM} y {MAX_DISTANCE_KM} km (decimales
                      permitidos, ej. 21.5)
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
                      Precio {activeTab.currency === "EUR" ? "(EUR €)" : activeTab.currency === "USD" ? "(USD $)" : "(hereda del evento)"}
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
                          Heredar ({formData.currency === "EUR" ? "EUR" : "USD"})
                        </SelectItem>
                        <SelectItem value="USD">$ Dólares (USD)</SelectItem>
                        <SelectItem value="EUR">€ Euros (EUR)</SelectItem>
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
                  <p className="text-[11px] text-muted-foreground">
                    {catCount} categoría(s) en esta pestaña · los dorsales y
                    lotes se configuran en el módulo de categorías con esta
                    pestaña activa
                  </p>
                </div>
              </div>
            );
          })()}
        </Card>
      </motion.div>

      {/* ─── Banner / Media ──────────────────────────────────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.05 }}>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
            <ImageIcon className="size-5 text-red-500" />
            Banners / Media
          </h2>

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
        </Card>
      </motion.div>

      {/* ─── Kit / Shirt Config ──────────────────────────────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.1 }}>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
            <Shirt className="size-5 text-red-500" />
            Configuración de Kit / Franela
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Opción de Franela</Label>
              <Select
                value={formData.hasShirtOption}
                onValueChange={(v) => updateField("hasShirtOption", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="INCLUDED">Incluida</SelectItem>
                  <SelectItem value="OPTIONAL">Opcional</SelectItem>
                  <SelectItem value="NONE">Sin Franela</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {formData.hasShirtOption === "OPTIONAL" && (
              <div className="space-y-2">
                <Label htmlFor="shirtPrice">Precio Franela (USD)</Label>
                <Input
                  id="shirtPrice"
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.shirtPrice}
                  onChange={(e) => updateField("shirtPrice", e.target.value)}
                  placeholder="5.00"
                />
              </div>
            )}

            {/* ¿El evento incluye Maillot / Jersey? (Ajuste FIT) */}
            <div className="space-y-2">
              <Label className="flex items-center gap-1">
                ¿El evento incluye Maillot / Jersey (Ajuste FIT)?
              </Label>
              <Select
                value={formData.includesJersey ? "si" : "no"}
                onValueChange={(v) =>
                  updateField("includesJersey", v === "si")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="si">Sí — incluye maillot/jersey</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {formData.includesJersey && (
              <div className="md:col-span-2 border rounded-lg p-3 bg-indigo-50/50 text-xs text-indigo-900 flex items-start gap-2">
                <Shirt className="size-4 shrink-0 mt-0.5 text-indigo-600" />
                <p>
                  Al guardar, el evento mostrará automáticamente la{" "}
                  <strong>guía ilustrada de tallas del Jersey (Ajuste FIT)</strong>{" "}
                  con las tablas de medidas para Hombre y Mujer (Pecho y Largo de
                  talle, XS a 3XL) y los pasos de medición — tanto en la página
                  pública del evento como en el paso de inscripción, donde el
                  corredor podrá elegir su talla. Sube abajo la foto oficial del
                  jersey para acompañar la guía.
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
          </div>
        </Card>
      </motion.div>

      {/* ─── Organizational Info ────────────────────────────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.15 }}>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
            <HandCoins className="size-5 text-red-500" />
            Información Organizacional, Premios y Reglas
          </h2>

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

            {/* === MÓDULO DE PREMIOS === */}
            <div className="space-y-3 border rounded-lg p-4 bg-amber-50/30">
              <Label className="flex items-center gap-1 text-base font-semibold">
                <Trophy className="size-4 text-amber-600" /> Módulo de Premios
              </Label>
              <Textarea
                value={formData.prizes}
                onChange={(e) => updateField("prizes", e.target.value)}
                placeholder="Describe los premios por categoría: 1er lugar $500, 2do lugar $300, etc."
                rows={4}
              />
              <div>
                <Label className="text-sm">Imágenes explicativas / Afiches de premios</Label>
                <MultiImageUpload
                  value={formData.prizesImages}
                  onChange={(json) => updateField("prizesImages", json)}
                  hint="Sube afiches o imágenes explicativas de los premios"
                />
              </div>
            </div>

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

            {/* === INFO DEL KIT (legacy) === */}
            <div className="space-y-2">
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
          </div>
        </Card>
      </motion.div>

      {/* ─── Datos de Pago del Evento ───────────────────────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.15 }}>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
            <Landmark className="size-5 text-red-500" />
            Datos de Pago y Cajas de Entrega
          </h2>

          <div className="space-y-5">
            {/* Cuentas de destino de pago (visibles solo en el Paso 3 del wizard).
                NOTA: el "Tamaño de caja de entrega" (Bloques de 100/150) ahora vive
                dentro del Módulo y Generador de Categorías, junto a los lotes de
                dorsales, que es donde se usa. */}
            <div className="space-y-2">
              <Label className="flex items-center gap-1 text-sm font-semibold">
                <HandCoins className="size-3.5" /> Cuentas para pagar (Pago Móvil, Zelle, Binance…)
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
        </Card>
      </motion.div>

      {/* ─── Smart Category Generator ───────────────────────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.2 }}>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
            <Sparkles className="size-5 text-red-500" />
            Módulo y Generador de Categorías
          </h2>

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
                      onClick={() => setActiveCatKey(d.key)}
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
                  onClick={() => setActiveCatKey("")}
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
                        price: formData.price || "0",
                        bibStart: "",
                        bibEnd: "",
                        distanceKey: activeCatKey,
                      }));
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
                            setCategories((prev) => [
                              ...prev,
                              {
                                name: cat.label,
                                minAge: cat.minAge,
                                maxAge: cat.maxAge,
                                gender: cat.gender || "MIXTO",
                                distanceKm: "",
                                price: formData.price || "0",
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
              Los dorsales se asignan por lote de categoría en orden canónico: <strong>Élite primero (números más bajos)</strong>, luego Juvenil y de menor a mayor edad. El auto-cálculo deja <strong>+{RESERVA_PRESENCIAL} números de reserva por categoría</strong> para las inscripciones del sábado, sin cruzar rangos. Si una categoría no tiene lote, el sistema calcula uno implícito con este mismo orden.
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
              className="border-emerald-200 text-emerald-600 hover:bg-emerald-50"
              onClick={handleAutoCalcBibs}
            >
              <Hash className="size-4" />
              Auto-calcular lotes (+{RESERVA_PRESENCIAL} reserva sábado)
            </Button>
            {bibOverlapError(categories) && (
              <p className="text-xs text-red-600 font-medium self-center">
                {bibOverlapError(categories)}
              </p>
            )}
          </div>

          {/* Tamaño de caja de entrega — ahora en el módulo de categorías,
              junto a los lotes de dorsales que define el bloque */}
          <div className="border rounded-lg p-4 bg-orange-50/40 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6">
            <div className="space-y-2 sm:w-64 shrink-0">
              <Label className="flex items-center gap-1 text-sm font-semibold">
                <Hash className="size-3.5" /> Tamaño de caja de entrega
              </Label>
              <Select
                value={formData.bibBoxSize}
                onValueChange={(v) => updateField("bibBoxSize", v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="100">Bloques de 100 (1–99, 100–199…)</SelectItem>
                  <SelectItem value="150">Bloques de 150 (1–149, 150–299…)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <p className="text-xs text-muted-foreground">
              Al aprobar una inscripción, el corredor verá su dorsal y la caja
              física donde retira su kit, número y chip. Los bloques se cortan
              según el tamaño elegido y los lotes de cada categoría.
            </p>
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

          {/* Asignación automática de dorsales POR BLOQUE — el organizador
              ordena la tabla como quiera (drag & drop / ↑↓) y con un clic
              reparte bloques correlativos del tamaño que elija. SIN límite
              de rango: opciones rápidas + "Otro" con cualquier número. */}
          <div className="border rounded-lg p-4 bg-emerald-50/40 flex flex-col lg:flex-row lg:items-end gap-3 lg:gap-4">
            <div className="space-y-2 lg:w-60 shrink-0">
              <Label className="flex items-center gap-1 text-sm font-semibold">
                <Hash className="size-3.5" /> Dorsales por categoría
              </Label>
              <Select
                value={bibBlockSize}
                onValueChange={(v) => setBibBlockSize(v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10 dorsales</SelectItem>
                  <SelectItem value="25">25 dorsales</SelectItem>
                  <SelectItem value="50">50 dorsales</SelectItem>
                  <SelectItem value="99">99 dorsales (1–99…)</SelectItem>
                  <SelectItem value="100">100 dorsales (1–99, 100–199…)</SelectItem>
                  <SelectItem value="150">150 dorsales</SelectItem>
                  <SelectItem value="200">200 dorsales</SelectItem>
                  <SelectItem value="500">500 dorsales</SelectItem>
                  <SelectItem value="1000">1000 dorsales</SelectItem>
                  <SelectItem value="custom">Otro (número libre)…</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {bibBlockSize === "custom" && (
              <div className="space-y-2 lg:w-36 shrink-0">
                <Label className="text-xs">Cantidad exacta</Label>
                <Input
                  type="number"
                  min="1"
                  value={bibBlockCustom}
                  onChange={(e) => setBibBlockCustom(e.target.value)}
                  placeholder="Ej. 80"
                  className="h-9"
                />
              </div>
            )}
            <div className="space-y-2 lg:w-28 shrink-0">
              <Label className="text-xs">Empezar en</Label>
              <Input
                type="number"
                min="1"
                value={bibStartFrom}
                onChange={(e) => setBibStartFrom(e.target.value)}
                className="h-9 font-mono"
              />
            </div>
            <Button
              type="button"
              className="gradient-primary text-white border-0 shrink-0"
              onClick={handleAssignBibBlocks}
              disabled={categories.length === 0}
            >
              <Hash className="size-4" />
              Asignar en orden de la tabla
            </Button>
            <p className="text-xs text-muted-foreground lg:max-w-sm">
              Bloques correlativos siguiendo el orden <strong>actual de la
              tabla</strong> (la fila 1 lleva los números más bajos), sin
              límite de rango.{" "}
              {eventId
                ? "Se guarda al instante al hacer clic."
                : "Se guarda con el evento al crearlo."}
            </p>
          </div>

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
                tabIndex={0}
                role="region"
                aria-label="Tabla de categorías — área con scroll: usa las barras lateral e inferior o las flechas del teclado para moverte"
                className="vbr-scroll overflow-x-auto max-h-[70vh] overflow-y-auto outline-none focus-visible:ring-2 focus-visible:ring-red-400/70"
              >
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs w-14">Orden</TableHead>
                      <TableHead className="text-xs">Nombre</TableHead>
                      <TableHead className="text-xs w-20">Género</TableHead>
                      <TableHead className="text-xs w-28">Edad</TableHead>
                      <TableHead className="text-xs w-24">Dist. KM</TableHead>
                      <TableHead className="text-xs w-24">Precio</TableHead>
                      <TableHead className="text-xs w-24">Dorsal desde</TableHead>
                      <TableHead className="text-xs w-24">Dorsal hasta</TableHead>
                      <TableHead className="text-xs w-28">Caja kit</TableHead>
                      <TableHead className="text-xs w-16"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleCategories.map((cat, idx) => (
                      <TableRow
                        key={cat.id || `${cat.name}-${idx}`}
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
                        onDragEnd={() => {
                          setDragIndex(null);
                          setDragOverIndex(null);
                        }}
                        className={cn(
                          dragIndex === idx && "opacity-50",
                          dragOverIndex === idx && dragIndex !== null && dragIndex !== idx &&
                            "bg-red-50/70 border-t-2 border-t-red-400"
                        )}
                      >
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <span
                              className="flex items-center cursor-grab active:cursor-grabbing text-muted-foreground hover:text-red-500"
                              title="Arrastra para reordenar"
                            >
                              <GripVertical className="size-4" />
                            </span>
                            <span className="text-xs font-mono text-muted-foreground w-5 text-center">
                              {idx + 1}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Input
                            value={cat.name}
                            onChange={(e) =>
                              handleUpdateCategory(idx, "name", e.target.value)
                            }
                            className="h-8 text-sm max-w-full"
                            title={cat.name}
                            /* El ancho del input se adapta al texto real para que
                               el nombre completo se lea SIEMPRE (sin recortes tipo
                               "Élite Mas…"); las columnas de ancho fijo quedan al
                               lado y la tabla hace scroll horizontal si hace falta. */
                            style={{
                              width: `${Math.max(14, cat.name.length + 3)}ch`,
                            }}
                          />
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-xs",
                              cat.gender === "M" &&
                                "bg-blue-50 text-blue-700 border-blue-200",
                              cat.gender === "F" &&
                                "bg-pink-50 text-pink-700 border-pink-200",
                              cat.gender === "MIXTO" &&
                                "bg-purple-50 text-purple-700 border-purple-200"
                            )}
                          >
                            {cat.gender}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {/* Edad abierta (>= 99, incl. el 999 que usa el
                              generador/importador como "sin tope") se muestra
                              "19+" (no "19-999" ni "19-+"); cerrada "30-39" */}
                          {cat.maxAge >= 99
                            ? `${cat.minAge}+`
                            : `${cat.minAge}-${cat.maxAge}`}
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
                            className="h-8 text-sm w-20"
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
                            className="h-8 text-sm w-20"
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
                            className="h-8 text-sm w-20 font-mono"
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
                            className="h-8 text-sm w-20 font-mono"
                            placeholder="—"
                          />
                        </TableCell>
                        <TableCell>
                          {/* CAJA DE 100 NÚMEROS (entrega de kits): qué caja
                              física cubre el lote de esta categoría — mismo
                              criterio que el dorsal impreso al aprobar */}
                          {(() => {
                            const s = parseInt(cat.bibStart, 10);
                            const e = parseInt(cat.bibEnd, 10);
                            const boxSize = parseInt(formData.bibBoxSize, 10) || 100;
                            const label =
                              Number.isFinite(s) && Number.isFinite(e)
                                ? bibBoxesLabel(s, e, boxSize)
                                : null;
                            return label ? (
                              <span className="text-[11px] font-medium text-orange-700 bg-orange-50 border border-orange-200 rounded px-1.5 py-0.5 whitespace-nowrap">
                                {label}
                              </span>
                            ) : (
                              <span className="text-[11px] text-muted-foreground">—</span>
                            );
                          })()}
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
                <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1">
                  {visibleCategories.length} categorías activas
                  {distances.length > 0 && (
                    <span className="text-[11px] font-semibold text-red-600">
                      · pestaña: {activeCatKey ? (distances.find((d) => d.key === activeCatKey)?.label || "?") : "General"}
                    </span>
                  )}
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
                  Lote vacío = el dorsal se asigna con el primer número libre global al aprobar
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
            </div>
          )}
        </Card>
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
            <Loader2 className="size-4 animate-spin" />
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
// PaymentAccountsEditor — Cuentas de destino de pago del evento
// (JSON array de PaymentAccount; visible solo en el Paso 3 del wizard)
// ============================================================

const ACCOUNT_METHODS = [
  "movil",
  "transferencia",
  "zelle",
  "binance",
  "divisas",
  "otro",
] as const;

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
                  onValueChange={(v) => updateAccount(idx, { method: v })}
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

            {acc.method === "movil" && (
              <div className="space-y-1">
                <Label className="text-xs">Notas adicionales (opcional)</Label>
                <Input
                  value={acc.notas || ""}
                  onChange={(e) => updateAccount(idx, { notas: e.target.value })}
                  placeholder="Ej. Solo pagos móviles nacionales"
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
