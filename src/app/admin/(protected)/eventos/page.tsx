"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { formatEventDateShort } from "@/lib/date-utils";
import { Plus, Pencil, Trash2, Search, Users, Image as ImageIcon, Upload, X, Copy } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import RichInfoEditor from "@/components/RichInfoEditor";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  getCategoriesByGender,
  getCategoriesForSport,
  parseEventCategories,
  serializeEventCategories,
  getCategoryPresets,
  type CategoryOption,
  type CategoryPreset,
} from "@/lib/categories";
import { cn } from "@/lib/utils";
import { currencySymbol, currencyLabel } from "@/lib/currency-display";

// ============================================================
// Types
// ============================================================
interface Event {
  id: string;
  title: string;
  slug: string;
  description: string;
  date: string;
  location: string;
  distance: string;
  category: string;
  sportType: string;
  imageUrl: string;
  bannerImage: string;
  price: number;
  priceBs: number;
  /** Moneda base del evento (tasa BCV): 'USD' | 'EUR' | 'COP' — la lista del
      panel muestra el símbolo/etiqueta correcto (€10 EUR, $25 USD). */
  currency?: string;
  status: string;
  maxParticipants: number;
  featured: boolean;
  organizer: string;
  prizes: string;
  rules: string;
  kitInfo: string;
  sponsors: string;
  categories: string;
  ageCalcMode: string;
  categoryInterval: string;
  hasShirt: boolean;
  _count?: { registrations: number };
  // Publicación (clonación): 1/true = activo (visible al público);
  // 0/false = BORRADOR (oculto del público, editable en el panel).
  published?: boolean | number;
  // Interruptor manual «Cupos agotados» (SQLite 0/1) y cupo REAL ocupado
  // (aprobadas + pendientes en revisión) para la columna Inscritos.
  soldOutManual?: boolean | number;
  quotaTaken?: number;
  // Total de inscripciones del evento (todas las estados) — viene de la API.
  registrationCount?: number;
  // ── Cupos AL PÚBLICO (config editable en el diálogo) ──
  showQuotaBar?: boolean | number;
  publicSpotsRemaining?: number | null;
  publicSpotsMax?: number | null;
  showParticipantsList?: boolean | number;
}

interface FormData {
  title: string;
  slug: string;
  description: string;
  date: string;
  location: string;
  distance: string;
  category: string;
  sportType: string;
  imageUrl: string;
  bannerImage: string;
  price: number;
  priceBs: number;
  status: string;
  maxParticipants: number;
  featured: boolean;
  organizer: string;
  prizes: string;
  rules: string;
  kitInfo: string;
  sponsors: string;
  categories: string;
  ageCalcMode: string;
  categoryInterval: string;
  hasShirt: boolean;
  // ── Cupos AL PÚBLICO (visualización editable; el conteo REAL de la BD
  //    y el cupo máximo real NUNCA cambian — solo lo que ve el público) ──
  // Interruptor de la barra/contador «Cupos disponibles» público
  showQuotaBar: boolean;
  // Número de disponibles que ve el público — "" = mostrar el real
  publicSpotsRemaining: string;
  // Cupo máximo total que ve el público — "" = mostrar el real
  publicSpotsMax: string;
  // Interruptor del enlace público «Ver lista de inscritos (N)»
  showParticipantsList: boolean;
}

const emptyForm: FormData = {
  title: "",
  slug: "",
  description: "",
  date: "",
  location: "",
  distance: "",
  category: "",
  sportType: "",
  imageUrl: "",
  bannerImage: "",
  price: 0,
  priceBs: 0,
  status: "upcoming",
  maxParticipants: 500,
  featured: false,
  organizer: "",
  prizes: "",
  rules: "",
  kitInfo: "",
  sponsors: "",
  categories: "",
  ageCalcMode: "calendar_year",
  categoryInterval: "10",
  hasShirt: true,
  // Cupos al público: por defecto se muestra TODO con los números reales
  showQuotaBar: true,
  publicSpotsRemaining: "",
  publicSpotsMax: "",
  showParticipantsList: true,
};

// ============================================================
// Constants
// ============================================================
const statusColors: Record<string, string> = {
  upcoming: "bg-blue-100 text-blue-700 border-blue-200",
  active: "bg-emerald-100 text-emerald-700 border-emerald-200",
  completed: "bg-gray-100 text-gray-700 border-gray-200",
  cancelled: "bg-red-100 text-red-700 border-red-200",
};

const statusLabels: Record<string, string> = {
  upcoming: "Próximo",
  active: "Activo",
  completed: "Completado",
  cancelled: "Cancelado",
};

const sportTypeLabels: Record<string, string> = {
  running: "Running / Carrera",
  mtb: "MTB / Ciclismo",
  "mtb-ruta": "MTB + Ruta (Combinado)",
  trekking: "Trekking / Trail",
  triathlon: "Triatlón",
  duathlon: "Duatlón",
  aquathlon: "Acuatlón",
  virtual: "Virtual",
  trail: "Trail Running",
};

function generateSlug(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function formatDate(dateStr: string): string {
  if (!dateStr) return "";
  return formatEventDateShort(dateStr);
}

// Parsea formData.categories (JSON) a CategoryOption[]
function parseFormDataCategories(catsStr: string, sportType: string = "running"): CategoryOption[] {
  if (!catsStr || !catsStr.trim()) return [];
  return parseEventCategories(catsStr, sportType);
}

// ============================================================
// Main Component
// ============================================================
export default function AdminEventosPage() {
  const [events, setEvents] = useState<Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Event | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Event | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  // Clonación de eventos: id del evento en tránsito (spinner en su botón)
  const [cloningId, setCloningId] = useState<string | null>(null);
  // Switch Activo/Borrador: id del evento alternándose (switch deshabilitado)
  const [togglingId, setTogglingId] = useState<string | null>(null);
  // Switch «Agotado» (cierre manual de cupos): id del evento alternándose
  const [togglingSoldOutId, setTogglingSoldOutId] = useState<string | null>(null);
  const [formData, setFormData] = useState<FormData>(emptyForm);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [formError, setFormError] = useState("");
  const imageInputRef = useRef<HTMLInputElement>(null);
  const bannerInputRef = useRef<HTMLInputElement>(null);

  const fetchEvents = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/events?fresh=1");
      if (res.ok) {
        const data = await res.json();
        setEvents(data);
      }
    } catch {
      // Silently handle
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  // ---- Handlers ----
  const handleNew = () => {
    setEditingEvent(null);
    setFormData(emptyForm);
    setFormError("");
    setDialogOpen(true);
  };

  const handleEdit = (event: Event) => {
    setEditingEvent(event);
    setFormData({
      title: event.title,
      slug: event.slug,
      description: event.description,
      date: event.date ? event.date.split("T")[0] : "",
      location: event.location,
      distance: event.distance,
      category: event.category || event.sportType,
      sportType: event.sportType || "running",
      imageUrl: event.imageUrl || "",
      bannerImage: event.bannerImage || "",
      price: event.price,
      priceBs: event.priceBs || 0,
      status: event.status,
      maxParticipants: event.maxParticipants,
      featured: event.featured,
      organizer: event.organizer || "",
      prizes: event.prizes || "",
      rules: event.rules || "",
      kitInfo: event.kitInfo || "",
      sponsors: event.sponsors || "",
      categories: event.categories || "",
      ageCalcMode: event.ageCalcMode || "calendar_year",
      categoryInterval: (event as any).categoryInterval || "10",
      hasShirt: event.hasShirt !== undefined ? event.hasShirt : true,
      // Cupos al público (0/1 de SQLite → boolean; null → "" = reales)
      showQuotaBar: event.showQuotaBar !== undefined ? Boolean(event.showQuotaBar) : true,
      publicSpotsRemaining:
        event.publicSpotsRemaining === null || event.publicSpotsRemaining === undefined
          ? ""
          : String(event.publicSpotsRemaining),
      publicSpotsMax:
        event.publicSpotsMax === null || event.publicSpotsMax === undefined
          ? ""
          : String(event.publicSpotsMax),
      showParticipantsList:
        event.showParticipantsList !== undefined ? Boolean(event.showParticipantsList) : true,
    });
    setFormError("");
    setDialogOpen(true);
  };

  const handleDelete = (event: Event) => {
    setDeleteTarget(event);
    setDeleteOpen(true);
  };

  // ── Clonar evento (estructura/configuración, sin inscritos ni pagos) ──
  // Crea un BORRADOR independiente: «X (Copia)» / slug «x-copia», oculto al
  // público hasta activarlo con el switch de la columna Activo.
  const handleClone = async (event: Event) => {
    if (cloningId) return;
    if (
      !confirm(
        `¿Clonar "${event.title}"?\n\nSe duplicará su estructura y configuración (información general, distancias, categorías con sus lotes de dorsales/cajas, formularios, kits, banners y croquis).\nNO se copian inscritos, pagos ni resultados.\nEl clon se crea como BORRADOR inactivo, listo para editar y activar cuando quieras.`
      )
    )
      return;

    setCloningId(event.id);
    try {
      const res = await fetch(`/api/admin/events/${event.id}/clone`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "No se pudo clonar el evento");
        return;
      }
      // El clon aparece en la lista como borrador (switch Activo apagado)
      await fetchEvents();
    } catch {
      alert("No se pudo clonar el evento");
    } finally {
      setCloningId(null);
    }
  };

  // ── Switch Activo/Borrador (publicación) ──
  // Activo = visible en la cartelera pública con inscripción normal.
  // Borrador = oculto al público (listado/detalle/registro responden 404)
  // sin perder NADA: sigue editable en el panel y se reactiva con un clic.
  const handleTogglePublished = async (event: Event) => {
    if (togglingId) return;
    const next = !Boolean(event.published);
    if (!next) {
      if (
        !confirm(
          `¿Pasar "${event.title}" a BORRADOR?\n\nEl evento dejará de verse en el sitio público (oculto de la cartelera y sin inscripciones) hasta que lo actives de nuevo.\nInscritos, pagos y configuración NO se tocan.`
        )
      )
        return;
    }

    setTogglingId(event.id);
    try {
      const res = await fetch(`/api/admin/events/${event.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ published: next }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "No se pudo cambiar la publicación del evento");
        return;
      }
      // Actualización optimista local + refresco consistente
      setEvents((prev) =>
        prev.map((e) => (e.id === event.id ? { ...e, published: next } : e))
      );
      await fetchEvents();
    } catch {
      alert("No se pudo cambiar la publicación del evento");
    } finally {
      setTogglingId(null);
    }
  };

  // ── Switch «Agotado» (cierre MANUAL de cupos) ──
  // ON = inscripción bloqueada de una vez (botón público deshabilitado y las
  // APIs register/register-dupla/register-group responden 403) aunque queden
  // cupos libres; el público ve el aviso con la imagen configurada (o el
  // respaldo de VBR). OFF = la inscripción vuelve a regir por el conteo real
  // (aprobadas + pendientes) contra el cupo máximo.
  const handleToggleSoldOut = async (event: Event) => {
    if (togglingSoldOutId) return;
    const next = !Boolean(event.soldOutManual);
    if (next) {
      if (
        !confirm(
          `¿Marcar "${event.title}" como CUPOS AGOTADOS?\n\nLa inscripción quedará CERRADA de una vez (botón y backend) aunque queden cupos libres. El público verá el aviso con la imagen configurada o el respaldo de VBR.\nInscritos, pagos y configuración NO se tocan. Desmárcalo cuando quieras reabrir.`
        )
      )
        return;
    }

    setTogglingSoldOutId(event.id);
    try {
      const res = await fetch(`/api/admin/events/${event.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ soldOutManual: next }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "No se pudo cambiar el estado de cupos del evento");
        return;
      }
      setEvents((prev) =>
        prev.map((e) => (e.id === event.id ? { ...e, soldOutManual: next } : e))
      );
    } catch {
      alert("No se pudo cambiar el estado de cupos del evento");
    } finally {
      setTogglingSoldOutId(null);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      if (prev.size === filteredEvents.length) return new Set();
      return new Set(filteredEvents.map((e) => e.id));
    });
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`¿Eliminar ${selectedIds.size} evento(s)? Esta acción no se puede deshacer.`)) return;

    setBulkDeleting(true);
    const cookie = document.cookie.includes("admin_token")
      ? `admin_token=${document.cookie.split("admin_token=")[1].split(";")[0]}`
      : "";

    try {
      await Promise.all(
        Array.from(selectedIds).map((id) =>
          fetch(`/api/admin/events/${id}`, {
            method: "DELETE",
            headers: { Cookie: cookie },
          }).catch(() => {})
        )
      );
      setSelectedIds(new Set());
      await fetchEvents();
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleTitleChange = (title: string) => {
    setFormData((prev) => ({
      ...prev,
      title,
      slug: editingEvent ? prev.slug : generateSlug(title),
    }));
  };

  const handleSportTypeChange = (sportType: string) => {
    setFormData((prev) => ({
      ...prev,
      sportType,
      category: sportType,
      categoryInterval: prev.categoryInterval || "10",
      // MTB + Ruta: dejar categorías en BLANCO para que el admin las cree manualmente
      categories: sportType === "mtb-ruta" ? "" : prev.categories,
    }));
    // Auto-load default preset categories for this sport type (excepto mtb-ruta)
    if (sportType !== "mtb-ruta") {
      const presets = getCategoryPresets(sportType);
      if (presets.length > 0) {
        const defaultPreset = presets[0];
        setFormData((prev) => ({
          ...prev,
          categories: serializeEventCategories(defaultPreset.categories),
        }));
      }
    }
  };

  const handlePresetChange = (presetId: string) => {
    const presets = getCategoryPresets(formData.sportType);
    const preset = presets.find(p => p.id === presetId);
    if (preset) {
      setFormData((prev) => ({
        ...prev,
        categories: serializeEventCategories(preset.categories),
      }));
    }
  };

  const handleIntervalChange = (interval: string) => {
    setFormData((prev) => ({
      ...prev,
      categoryInterval: interval,
      categories: "", // Reset categories when interval changes
    }));
  };

  const handleCategoryToggle = (cat: CategoryOption) => {
    setFormData((prev) => {
      const selected = parseFormDataCategories(prev.categories, formData.sportType);
      const exists = selected.find((c) => c.value === cat.value);
      const updated = exists
        ? selected.filter((c) => c.value !== cat.value)
        : [...selected, cat];
      return { ...prev, categories: serializeEventCategories(updated) };
    });
  };

  const handleSelectAllGender = (gender: "male" | "female" | "open") => {
    const interval = (formData.categoryInterval as "5" | "10") || "10";
    const grouped = getCategoriesByGender(formData.sportType);
    const sportCats = getCategoriesForSport(formData.sportType, interval);
    const genderCats = gender === "male"
      ? sportCats.filter(c => c.gender === "M")
      : gender === "female"
        ? sportCats.filter(c => c.gender === "F")
        : sportCats.filter(c => !c.gender);
    const values = genderCats.map((c) => c.value);

    setFormData((prev) => {
      const selected = parseFormDataCategories(prev.categories, formData.sportType);
      const allSelected = genderCats.every((c) =>
        selected.find((s) => s.value === c.value)
      );
      const updated = allSelected
        ? selected.filter((c) => !values.includes(c.value))
        : [...selected, ...genderCats.filter((gc) => !selected.find((s) => s.value === gc.value))];
      return { ...prev, categories: serializeEventCategories(updated) };
    });
  };

  // Agregar categoría personalizada
  const [customCatName, setCustomCatName] = useState("");
  const [customCatMinAge, setCustomCatMinAge] = useState("");
  const [customCatMaxAge, setCustomCatMaxAge] = useState("");
  const [customCatGender, setCustomCatGender] = useState<string>("");

  const handleAddCustomCategory = () => {
    if (!customCatName.trim()) return;
    const minAge = parseInt(customCatMinAge) || 0;
    const maxAge = parseInt(customCatMaxAge) || 999;
    const value = `CUSTOM-${Date.now()}`;
    const gender = customCatGender === "open" ? undefined : (customCatGender === "M" ? "M" : customCatGender === "F" ? "F" : undefined);
    const newCat: CategoryOption = {
      value,
      label: customCatName.trim(),
      minAge,
      maxAge,
      gender,
    };
    setFormData((prev) => {
      const selected = parseFormDataCategories(prev.categories, formData.sportType);
      const updated = [...selected, newCat];
      return { ...prev, categories: serializeEventCategories(updated) };
    });
    setCustomCatName("");
    setCustomCatMinAge("");
    setCustomCatMaxAge("");
    setCustomCatGender("");
  };

  const handleRemoveCategory = (catValue: string) => {
    setFormData((prev) => {
      const selected = parseFormDataCategories(prev.categories, formData.sportType);
      const updated = selected.filter((c) => c.value !== catValue);
      return { ...prev, categories: serializeEventCategories(updated) };
    });
  };

  // ---- Image Upload (with client-side compression) ----
  const compressImage = (file: File, maxWidth: number, quality: number): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          let w = img.width;
          let h = img.height;

          // Scale down if wider than maxWidth
          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }

          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) { reject(new Error("Canvas not supported")); return; }
          ctx.drawImage(img, 0, 0, w, h);

          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          resolve(dataUrl);
        };
        img.onerror = () => reject(new Error("Error al cargar la imagen"));
        img.src = e.target?.result as string;
      };
      reader.onerror = () => reject(new Error("Error al leer el archivo"));
      reader.readAsDataURL(file);
    });
  };

  const handleImageUpload = async (file: File, type: "card" | "banner") => {
    if (type === "banner") setUploadingBanner(true);
    else setUploadingImage(true);

    try {
      // Check initial file size (max 5MB before compression)
      if (file.size > 5 * 1024 * 1024) {
        setFormError("La imagen es muy pesada (máximo 5MB). Reduce el tamaño antes de subir.");
        return;
      }

      // Compress: max 1200px for banner, 800px for card, JPEG quality 0.75
      const maxWidth = type === "banner" ? 1200 : 800;
      const dataUrl = await compressImage(file, maxWidth, 0.75);

      if (type === "banner") {
        setFormData((prev) => ({ ...prev, bannerImage: dataUrl }));
      } else {
        setFormData((prev) => ({ ...prev, imageUrl: dataUrl }));
      }
    } catch (err) {
      setFormError("Error al procesar la imagen. Intenta con otra imagen o usa una URL directa.");
    } finally {
      setUploadingImage(false);
      setUploadingBanner(false);
    }
  };

  // ---- Submit ----
  const handleSubmit = async () => {
    setFormError("");

    // Auto-generate slug from title if empty
    let finalSlug = formData.slug;
    if (!finalSlug && formData.title) {
      finalSlug = generateSlug(formData.title);
    }

    if (!formData.title || !finalSlug || !formData.date || !formData.location || !formData.distance) {
      setFormError("Completa todos los campos obligatorios (Título, Slug/URL, Fecha, Ubicación, Distancia)");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...formData,
        slug: finalSlug,
        date: new Date(formData.date).toISOString(),
        // Cupos al público: "" = mostrar los números reales (null en BD).
        // La API POST (crear) y PUT (editar) aceptan string/number/null y
        // validan el entero ≥ 0 — el conteo real jamás se toca.
        publicSpotsRemaining:
          formData.publicSpotsRemaining === ""
            ? null
            : Number(formData.publicSpotsRemaining),
        publicSpotsMax:
          formData.publicSpotsMax === ""
            ? null
            : Number(formData.publicSpotsMax),
      };

      const url = editingEvent
        ? `/api/admin/events/${editingEvent.id}`
        : "/api/events";
      const method = editingEvent ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        setDialogOpen(false);
        fetchEvents();
      } else {
        const data = await res.json().catch(() => ({}));
        const errorMsg = data.detail ? `${data.error} — ${data.detail}` : data.error || `Error al ${editingEvent ? "actualizar" : "crear"} el evento (${res.status})`;
        setFormError(errorMsg);
      }
    } catch (err) {
      setFormError("Error de conexión. Verifica tu internet e intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await fetch(`/api/admin/events/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDeleteOpen(false);
        setDeleteTarget(null);
        fetchEvents();
      }
    } catch {
      // Silently handle
    }
  };

  // ---- Filter ----
  const filteredEvents = events.filter(
    (e) =>
      e.title.toLowerCase().includes(search.toLowerCase()) ||
      e.location.toLowerCase().includes(search.toLowerCase()) ||
      (e.sportType || e.category).toLowerCase().includes(search.toLowerCase())
  );

  // ---- Categories for current sport ----
  const hasSportType = formData.sportType && formData.sportType.trim() !== "";
  const availablePresets = hasSportType ? getCategoryPresets(formData.sportType) : [];
  const selectedCats = parseFormDataCategories(formData.categories, formData.sportType);
  const selectedCatValues = selectedCats.map((c) => c.value);
  const interval = (formData.categoryInterval as "5" | "10") || "10";
  const sportCategories = hasSportType ? getCategoriesForSport(formData.sportType, interval) : [];
  const groupedCats = {
    male: sportCategories.filter(c => c.gender === "M"),
    female: sportCategories.filter(c => c.gender === "F"),
    open: sportCategories.filter(c => !c.gender),
  };

  // ============================================================
  // Render
  // ============================================================
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
            Gestión de Eventos
          </h1>
          <p className="text-muted-foreground mt-1">
            Administra todos los eventos de la plataforma
          </p>
        </div>
        <Link href="/admin/eventos/nuevo">
          <Button className="gradient-primary text-white border-0 hover:opacity-90 shrink-0">
            <Plus className="size-4" />
            Nuevo Evento
          </Button>
        </Link>
      </div>

      {/* Search + Bulk Actions */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            placeholder="Buscar eventos..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        {selectedIds.size > 0 && (
          <Button
            variant="destructive"
            onClick={handleBulkDelete}
            disabled={bulkDeleting}
            className="shrink-0"
          >
            <Trash2 className="size-4" />
            {bulkDeleting
              ? "Eliminando..."
              : `Eliminar (${selectedIds.size})`}
          </Button>
        )}
      </div>

      {/* Events Table */}
      <CardWrapper>
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        ) : (
          <div className="vbr-scroll overflow-x-auto" tabIndex={0} role="region" aria-label="Tabla de eventos — área con scroll horizontal">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={filteredEvents.length > 0 && selectedIds.size === filteredEvents.length}
                      onCheckedChange={toggleSelectAll}
                      aria-label="Seleccionar todos"
                    />
                  </TableHead>
                  <TableHead className="text-xs w-16">Img</TableHead>
                  <TableHead className="text-xs">Título</TableHead>
                  <TableHead className="text-xs hidden md:table-cell">Fecha</TableHead>
                  <TableHead className="text-xs hidden lg:table-cell">Ubicación</TableHead>
                  <TableHead className="text-xs hidden sm:table-cell">Deporte</TableHead>
                  <TableHead className="text-xs hidden sm:table-cell">Precio</TableHead>
                  <TableHead className="text-xs hidden lg:table-cell">Inscritos</TableHead>
                  <TableHead className="text-xs">Estado</TableHead>
                  <TableHead className="text-xs text-center" title="Activo = visible al público · Borrador = oculto">Activo</TableHead>
                  <TableHead className="text-xs text-center" title="Agotado = inscripción cerrada manualmente aunque queden cupos">Agotado</TableHead>
                  <TableHead className="text-xs text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredEvents.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={12} className="text-center py-12 text-muted-foreground">
                      {search ? "No se encontraron eventos" : "No hay eventos registrados"}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredEvents.map((event) => (
                    <TableRow key={event.id} className={selectedIds.has(event.id) ? "bg-red-50/50" : ""}>
                      <TableCell>
                        <Checkbox
                          checked={selectedIds.has(event.id)}
                          onCheckedChange={() => toggleSelect(event.id)}
                          aria-label={`Seleccionar ${event.title}`}
                        />
                      </TableCell>
                      <TableCell>
                        {event.imageUrl ? (
                          <img src={event.imageUrl} alt={event.title} className="size-10 rounded-lg object-cover" />
                        ) : (
                          <div className="size-10 rounded-lg bg-gradient-to-br from-red-500 to-red-400 flex items-center justify-center">
                            <ImageIcon className="size-4 text-white" />
                          </div>
                        )}
                      </TableCell>
                      <TableCell>
                        <div>
                          <p className="font-medium text-sm">{event.title}</p>
                          <p className="text-xs text-muted-foreground md:hidden">
                            {formatDate(event.date)}
                          </p>
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-sm">
                        {formatDate(event.date)}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell text-sm text-muted-foreground max-w-[150px] truncate">
                        {event.location}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Badge variant="outline" className="text-xs">
                          {sportTypeLabels[event.sportType] || event.sportType || event.category}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell text-sm font-medium">
                        {currencySymbol(event.currency)}
                        {Number(event.price || 0).toFixed(0)}
                        <span className="text-xs text-muted-foreground ml-1">
                          {currencyLabel(event.currency)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1 text-sm">
                            <Users className="size-3.5 text-muted-foreground" />
                            {/* Cupo REAL ocupado: aprobadas + pendientes en
                                revisión (las rechazadas/eliminadas liberan).
                                Sin quotaTaken (respaldo) muestra el total. */}
                            <span className="font-medium">
                              {event.quotaTaken != null
                                ? event.quotaTaken
                                : (event.registrationCount || 0)}
                            </span>
                            <span className="text-muted-foreground text-xs">
                              / {event.maxParticipants}
                            </span>
                          </div>
                          <span
                            className="text-[10px] leading-none text-muted-foreground"
                            title="Cupo real = aprobadas + pendientes en revisión. Rechazar o eliminar una inscripción libera su cupo."
                          >
                            {event.registrationCount != null &&
                            event.quotaTaken != null &&
                            event.registrationCount > event.quotaTaken
                              ? `+${event.registrationCount - event.quotaTaken} liberados`
                              : "cupo real"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <Badge
                            variant="outline"
                            className={cn("text-xs whitespace-nowrap", statusColors[event.status] || "")}
                          >
                            {statusLabels[event.status] || event.status}
                          </Badge>
                          {Boolean(event.published) ? null : (
                            <Badge
                              variant="outline"
                              className="text-[10px] leading-tight whitespace-nowrap border-amber-500/50 bg-amber-500/10 text-amber-600"
                            >
                              Borrador
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-center">
                          <Switch
                            checked={Boolean(event.published)}
                            disabled={togglingId === event.id}
                            onCheckedChange={() => handleTogglePublished(event)}
                            aria-label={
                              Boolean(event.published)
                                ? `Desactivar «${event.title}» (pasar a borrador)`
                                : `Activar «${event.title}» (publicar)`
                            }
                            title={
                              Boolean(event.published)
                                ? "Activo — visible al público. Clic para pasar a borrador"
                                : "Borrador — oculto al público. Clic para activarlo"
                            }
                          />
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-center">
                          <Switch
                            checked={Boolean(event.soldOutManual)}
                            disabled={togglingSoldOutId === event.id}
                            onCheckedChange={() => handleToggleSoldOut(event)}
                            aria-label={
                              Boolean(event.soldOutManual)
                                ? `Quitar «Cupos agotados» de «${event.title}» (reabrir inscripción)`
                                : `Marcar «${event.title}» como Cupos agotados (cerrar inscripción)`
                            }
                            title={
                              Boolean(event.soldOutManual)
                                ? "CUPOS AGOTADOS — inscripción cerrada (botón y backend). Clic para reabrir"
                                : "Abierta por cupos. Clic para cerrar manualmente (cierre por agotamiento)"
                            }
                          />
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8 text-muted-foreground hover:text-emerald-600"
                            onClick={() => handleClone(event)}
                            disabled={cloningId === event.id}
                            aria-label="Clonar evento"
                            title="Clonar evento (estructura y configuración, sin inscritos ni pagos)"
                          >
                            {cloningId === event.id ? (
                              <VbrLoader className="size-4" />
                            ) : (
                              <Copy className="size-4" />
                            )}
                          </Button>
                          <Link href={`/admin/eventos/${event.id}/editar`}>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-8 text-muted-foreground hover:text-blue-600"
                              aria-label="Editar evento"
                            >
                              <Pencil className="size-4" />
                            </Button>
                          </Link>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8 text-muted-foreground hover:text-red-600"
                            onClick={() => handleDelete(event)}
                            aria-label="Eliminar evento"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </CardWrapper>

      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingEvent ? "Editar Evento" : "Nuevo Evento"}</DialogTitle>
            <DialogDescription>
              {editingEvent ? "Modifica los datos del evento" : "Completa los datos para crear un nuevo evento"}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
            {/* ---- BASIC INFO ---- */}
            <SectionTitle>Información Básica</SectionTitle>

            <div className="sm:col-span-2">
              <Label htmlFor="title">Título *</Label>
              <Input id="title" value={formData.title} onChange={(e) => handleTitleChange(e.target.value)} placeholder="Nombre del evento" className="mt-1" />
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="slug">Slug *</Label>
              <Input id="slug" value={formData.slug} onChange={(e) => setFormData((p) => ({ ...p, slug: e.target.value }))} placeholder="url-del-evento" className="mt-1" />
            </div>

            <div>
              <Label htmlFor="date">Fecha *</Label>
              <Input id="date" type="date" value={formData.date} onChange={(e) => setFormData((p) => ({ ...p, date: e.target.value }))} className="mt-1" />
            </div>

            <div>
              <Label htmlFor="location">Ubicación *</Label>
              <Input id="location" value={formData.location} onChange={(e) => setFormData((p) => ({ ...p, location: e.target.value }))} placeholder="Ciudad, Estado" className="mt-1" />
            </div>

            <div>
              <Label htmlFor="distance">Distancia *</Label>
              <Input id="distance" value={formData.distance} onChange={(e) => setFormData((p) => ({ ...p, distance: e.target.value }))} placeholder="Ej: 5K, 10K, 21K" className="mt-1" />
            </div>

            <div>
              <Label>Tipo de Deporte</Label>
              <Select value={formData.sportType} onValueChange={handleSportTypeChange}>
                <SelectTrigger className="mt-1 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(sportTypeLabels).map(([key, label]) => (
                    <SelectItem key={key} value={key}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label>Intervalo de Categorías por Edad</Label>
              <Select value={formData.categoryInterval} onValueChange={handleIntervalChange}>
                <SelectTrigger className="mt-1 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">Cada 10 años (20-29, 30-39, 40-49...)</SelectItem>
                  <SelectItem value="5">Cada 5 años (20-24, 25-29, 30-34...)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="maxParticipants">Máx. Participantes</Label>
              <Input id="maxParticipants" type="number" min={1} value={formData.maxParticipants} onChange={(e) => setFormData((p) => ({ ...p, maxParticipants: parseInt(e.target.value) || 500 }))} className="mt-1" />
              <p className="text-xs text-muted-foreground mt-1">
                Cupo máximo REAL del evento (control interno y validación de inscripciones).
              </p>
            </div>

            {/* ── CUPOS AL PÚBLICO (creación de urgencia, SOLO visual) ──
                El conteo REAL de inscritos (quotaTaken) y el cupo máximo real
                quedan INTACTOS en BD para el control interno y el
                cronometraje: aquí se decide únicamente lo que ve el público
                en la tarjeta del evento. */}
            <SectionTitle>Cupos al público (urgencia)</SectionTitle>

            <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-4 sm:col-span-2">
              {/* Interruptor: barra y contador «Cupos disponibles» */}
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">
                    Mostrar barra «Cupos disponibles» al público
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Apaga para OCULTAR la barra y el contador de cupos en la tarjeta pública del evento.
                  </p>
                </div>
                <Switch
                  checked={formData.showQuotaBar}
                  onCheckedChange={(v) => setFormData((p) => ({ ...p, showQuotaBar: v }))}
                  aria-label="Mostrar barra de cupos disponibles al público"
                />
              </div>

              <div className="border-t" />

              {/* Números que ve el público (editables a mano) */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="publicSpotsRemaining">Cupos disponibles que ve el público</Label>
                  <Input
                    id="publicSpotsRemaining"
                    type="number"
                    min={0}
                    value={formData.publicSpotsRemaining}
                    onChange={(e) => setFormData((p) => ({ ...p, publicSpotsRemaining: e.target.value.replace(/[^0-9]/g, "") }))}
                    placeholder={editingEvent ? String(Math.max(0, (editingEvent.maxParticipants || 0) - (editingEvent.quotaTaken ?? editingEvent.registrationCount ?? 0))) : ""}
                    className="mt-1"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Vacío = mostrar el real. Escribe un número (ej. 25) para que el público lo vea como disponibles — ideal para crear urgencia aunque la BD diga otra cosa.
                  </p>
                </div>
                <div>
                  <Label htmlFor="publicSpotsMax">Cupo máximo que ve el público</Label>
                  <Input
                    id="publicSpotsMax"
                    type="number"
                    min={0}
                    value={formData.publicSpotsMax}
                    onChange={(e) => setFormData((p) => ({ ...p, publicSpotsMax: e.target.value.replace(/[^0-9]/g, "") }))}
                    placeholder={editingEvent ? String(editingEvent.maxParticipants || "") : ""}
                    className="mt-1"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Vacío = mostrar el real (Máx. Participantes). Ej.: mostrar «25 de 100» sin cambiar el cupo real.
                  </p>
                </div>
              </div>

              {editingEvent && (
                <p className="text-xs text-muted-foreground">
                  Real en BD (solo tu control interno, nunca se muestra alterado aquí): {editingEvent.quotaTaken ?? editingEvent.registrationCount ?? 0} inscritos
                  {editingEvent.quotaTaken != null && editingEvent.registrationCount != null && editingEvent.registrationCount > editingEvent.quotaTaken
                    ? ` (+${editingEvent.registrationCount - editingEvent.quotaTaken} liberados)`
                    : ""} · máximo {editingEvent.maxParticipants}.
                </p>
              )}

              <div className="border-t" />

              {/* Interruptor: enlace «Ver lista de inscritos» */}
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">
                    Mostrar enlace «Ver lista de inscritos» al público
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Apaga para OCULTAR el enlace público (la página de inscritos también se bloquea). Tu vista de administrador nunca cambia.
                  </p>
                </div>
                <Switch
                  checked={formData.showParticipantsList}
                  onCheckedChange={(v) => setFormData((p) => ({ ...p, showParticipantsList: v }))}
                  aria-label="Mostrar enlace de lista de inscritos al público"
                />
              </div>
            </div>

            <div>
              <Label>Estado</Label>
              <Select value={formData.status} onValueChange={(v) => setFormData((p) => ({ ...p, status: v }))}>
                <SelectTrigger className="mt-1 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="upcoming">Próximo</SelectItem>
                  <SelectItem value="active">Activo</SelectItem>
                  <SelectItem value="completed">Completado</SelectItem>
                  <SelectItem value="cancelled">Cancelado</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* ---- PRICING ---- */}
            <SectionTitle>Precios</SectionTitle>

            <div>
              <Label htmlFor="price">Precio (USD)</Label>
              <div className="relative mt-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm font-medium">$</span>
                <Input
                  id="price"
                  type="text"
                  inputMode="decimal"
                  value={formData.price || ""}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9.]/g, "");
                    setFormData((p) => ({ ...p, price: parseFloat(val) || 0 }));
                  }}
                  placeholder="0.00"
                  className="pl-7"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="priceBs">Precio (Bs)</Label>
              <div className="relative mt-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm font-medium">Bs.</span>
                <Input
                  id="priceBs"
                  type="text"
                  inputMode="decimal"
                  value={formData.priceBs || ""}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9.]/g, "");
                    setFormData((p) => ({ ...p, priceBs: parseFloat(val) || 0 }));
                  }}
                  placeholder="0.00"
                  className="pl-10"
                />
              </div>
            </div>

            {/* ---- IMAGES ---- */}
            <SectionTitle>Imágenes</SectionTitle>

            {/* Card Image Upload */}
            <div>
              <Label>Imagen del Evento</Label>
              <div className="mt-1 flex items-center gap-3">
                {formData.imageUrl ? (
                  <div className="relative">
                    <img src={formData.imageUrl} alt="Preview" className="size-16 rounded-lg object-cover border" />
                    <button
                      type="button"
                      onClick={() => setFormData((p) => ({ ...p, imageUrl: "" }))}
                      className="absolute -top-1.5 -right-1.5 size-5 bg-red-500 text-white rounded-full flex items-center justify-center text-xs hover:bg-red-600"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ) : null}
                <div className="flex-1">
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleImageUpload(file, "card");
                      e.target.value = "";
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => imageInputRef.current?.click()}
                    disabled={uploadingImage}
                    className="w-full"
                  >
                    {uploadingImage ? (
                      <VbrLoader className="size-4" />
                    ) : (
                      <Upload className="size-4" />
                    )}
                    {uploadingImage ? "Subiendo..." : "Subir Imagen"}
                  </Button>
                </div>
              </div>
            </div>

            {/* Banner Image Upload */}
            <div>
              <Label>Banner del Evento</Label>
              <div className="mt-1 flex items-center gap-3">
                {formData.bannerImage ? (
                  <div className="relative">
                    <img src={formData.bannerImage} alt="Banner Preview" className="size-16 rounded-lg object-cover border" />
                    <button
                      type="button"
                      onClick={() => setFormData((p) => ({ ...p, bannerImage: "" }))}
                      className="absolute -top-1.5 -right-1.5 size-5 bg-red-500 text-white rounded-full flex items-center justify-center text-xs hover:bg-red-600"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ) : null}
                <div className="flex-1">
                  <input
                    ref={bannerInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleImageUpload(file, "banner");
                      e.target.value = "";
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => bannerInputRef.current?.click()}
                    disabled={uploadingBanner}
                    className="w-full"
                  >
                    {uploadingBanner ? (
                      <VbrLoader className="size-4" />
                    ) : (
                      <Upload className="size-4" />
                    )}
                    {uploadingBanner ? "Subiendo..." : "Subir Banner"}
                  </Button>
                </div>
              </div>
            </div>

            {/* Image URL fallback */}
            <div className="sm:col-span-2">
              <Label htmlFor="imageUrl">URL de Imagen (alternativa)</Label>
              <Input id="imageUrl" value={formData.imageUrl} onChange={(e) => setFormData((p) => ({ ...p, imageUrl: e.target.value }))} placeholder="https://ejemplo.com/imagen.jpg" className="mt-1" />
            </div>

            {/* ---- CATEGORIES ---- */}
            <SectionTitle>Categorías del Evento</SectionTitle>

            {!hasSportType ? (
              <div className="sm:col-span-2 border-2 border-dashed border-gray-300 rounded-lg p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  Primero selecciona el <strong>Tipo de Deporte</strong> arriba para ver y configurar las categorías.
                </p>
              </div>
            ) : (
              <>
            {/* Preset Selector */}
            {availablePresets.length > 1 && (
              <div className="sm:col-span-2">
                <Label>Plantilla de Categorías</Label>
                <Select onValueChange={handlePresetChange}>
                  <SelectTrigger className="mt-1 w-full">
                    <SelectValue placeholder="Selecciona una plantilla..." />
                  </SelectTrigger>
                  <SelectContent>
                    {availablePresets.map((preset) => (
                      <SelectItem key={preset.id} value={preset.id}>
                        {preset.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Al cambiar la plantilla se reemplazan todas las categorías seleccionadas.
                </p>
              </div>
            )}

            {/* Preset categories info */}
            {formData.sportType === "mtb-ruta" ? (
              <div className="sm:col-span-2 border-2 border-dashed border-blue-300 rounded-lg p-4 text-center bg-blue-50/50">
                <p className="text-sm font-semibold text-blue-800 mb-1">
                  MTB + Ruta (Combinado) — Categorías en Blanco
                </p>
                <p className="text-xs text-blue-600">
                  No hay categorías predefinidas para este tipo de evento. Usa el formulario de abajo para crear tus categorías personalizadas una por una.
                </p>
              </div>
            ) : (
              <div className="sm:col-span-2 text-xs text-muted-foreground">
                Deporte: <span className="font-semibold">{sportTypeLabels[formData.sportType] || formData.sportType}</span>
                {" — "}{selectedCats.length} categoría(s) seleccionada(s) de {groupedCats.male.length + groupedCats.female.length + groupedCats.open.length} disponibles
                <br />
                Haz clic en las categorías para activarlas, o agrega categorías personalizadas abajo.
              </div>
            )}

            {/* Male Categories */}
            {groupedCats.male.length > 0 && (
              <div className="sm:col-span-2 border rounded-lg p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-sm flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-blue-500 inline-block" />
                    Varones ({groupedCats.male.length})
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-xs h-7"
                    onClick={() => handleSelectAllGender("male")}
                  >
                    {groupedCats.male.every((c) => selectedCatValues.includes(c.value)) ? "Limpiar" : "Marcar todas"}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {groupedCats.male.map((cat) => (
                    <CategoryChip
                      key={cat.value}
                      cat={cat}
                      selected={selectedCatValues.includes(cat.value)}
                      onToggle={() => handleCategoryToggle(cat)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Female Categories */}
            {groupedCats.female.length > 0 && (
              <div className="sm:col-span-2 border rounded-lg p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-sm flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-pink-500 inline-block" />
                    Damas ({groupedCats.female.length})
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-xs h-7"
                    onClick={() => handleSelectAllGender("female")}
                  >
                    {groupedCats.female.every((c) => selectedCatValues.includes(c.value)) ? "Limpiar" : "Marcar todas"}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {groupedCats.female.map((cat) => (
                    <CategoryChip
                      key={cat.value}
                      cat={cat}
                      selected={selectedCatValues.includes(cat.value)}
                      onToggle={() => handleCategoryToggle(cat)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Open Categories */}
            {groupedCats.open.length > 0 && (
              <div className="sm:col-span-2 border rounded-lg p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-sm flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full bg-emerald-500 inline-block" />
                    Abiertas ({groupedCats.open.length})
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-xs h-7"
                    onClick={() => handleSelectAllGender("open")}
                  >
                    {groupedCats.open.every((c) => selectedCatValues.includes(c.value)) ? "Limpiar" : "Marcar todas"}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {groupedCats.open.map((cat) => (
                    <CategoryChip
                      key={cat.value}
                      cat={cat}
                      selected={selectedCatValues.includes(cat.value)}
                      onToggle={() => handleCategoryToggle(cat)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Add Custom Category */}
            <div className="sm:col-span-2 border-2 border-dashed border-amber-300 rounded-lg p-3 bg-amber-50/50">
              <p className="text-sm font-semibold text-amber-800 mb-2 flex items-center gap-1.5">
                <Plus className="size-4" />
                Agregar Categoría Personalizada
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <Label className="text-xs">Nombre *</Label>
                  <Input
                    placeholder="Ej: Organismos de Seguridad"
                    value={customCatName}
                    onChange={(e) => setCustomCatName(e.target.value)}
                    className="mt-1 text-sm"
                  />
                </div>
                <div>
                  <Label className="text-xs">Edad mínima</Label>
                  <Input
                    placeholder="15"
                    type="number"
                    value={customCatMinAge}
                    onChange={(e) => setCustomCatMinAge(e.target.value)}
                    className="mt-1 text-sm"
                  />
                </div>
                <div>
                  <Label className="text-xs">Edad máxima</Label>
                  <Input
                    placeholder="999 (sin límite)"
                    type="number"
                    value={customCatMaxAge}
                    onChange={(e) => setCustomCatMaxAge(e.target.value)}
                    className="mt-1 text-sm"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Label className="text-xs">Género</Label>
                    <Select value={customCatGender} onValueChange={setCustomCatGender}>
                      <SelectTrigger className="mt-1 text-sm">
                        <SelectValue placeholder="Todos" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="open">Todos</SelectItem>
                        <SelectItem value="M">Varones</SelectItem>
                        <SelectItem value="F">Damas</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="bg-amber-500 hover:bg-amber-600 text-white border-0 shrink-0 mb-0"
                    onClick={handleAddCustomCategory}
                    disabled={!customCatName.trim()}
                  >
                    <Plus className="size-4" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Selected Categories Summary */}
            {selectedCats.length > 0 && (
              <div className="sm:col-span-2 border rounded-lg p-3 bg-gray-50">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm font-semibold">
                    {selectedCats.length} categoría(s) activa(s) para este evento
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-xs h-7 text-destructive hover:text-destructive"
                    onClick={() => setFormData((p) => ({ ...p, categories: "" }))}
                  >
                    <Trash2 className="size-3 mr-1" />
                    Limpiar todas
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedCats.map((cat) => (
                    <Badge
                      key={cat.value}
                      variant="secondary"
                      className={cn(
                        "text-xs pl-2 pr-1 py-1 flex items-center gap-1",
                        cat.gender === "M" ? "bg-blue-100 text-blue-700" :
                        cat.gender === "F" ? "bg-pink-100 text-pink-700" :
                        "bg-emerald-100 text-emerald-700"
                      )}
                    >
                      {cat.label}
                      <button
                        type="button"
                        onClick={() => handleRemoveCategory(cat.value)}
                        className="ml-0.5 size-4 rounded-full hover:bg-black/10 flex items-center justify-center"
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            </>
            )}

            {/* ---- AGE CALCULATION MODE ---- */}
            <SectionTitle>Cálculo de Edad</SectionTitle>
            <div className="sm:col-span-2">
              <div className="flex items-start gap-3 border rounded-lg p-3">
                <div className="flex-1">
                  <Label className="text-sm font-medium">Modo de cálculo de edad para categorías</Label>
                  <p className="text-xs text-muted-foreground mt-1">
                    Define cómo se calcula la edad del participante para asignar la categoría correspondiente.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
                    <button
                      type="button"
                      onClick={() => setFormData((p) => ({ ...p, ageCalcMode: "calendar_year" }))}
                      className={cn(
                        "text-left p-3 rounded-lg border-2 transition-all",
                        formData.ageCalcMode === "calendar_year"
                          ? "border-red-400 bg-red-50"
                          : "border-gray-200 hover:border-gray-300"
                      )}
                    >
                      <p className="text-sm font-semibold">Año Calendario</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Edad = Año del evento - Año de nacimiento. No importa si ya cumplió años en el año del evento.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData((p) => ({ ...p, ageCalcMode: "event_day" }))}
                      className={cn(
                        "text-left p-3 rounded-lg border-2 transition-all",
                        formData.ageCalcMode === "event_day"
                          ? "border-red-400 bg-red-50"
                          : "border-gray-200 hover:border-gray-300"
                      )}
                    >
                      <p className="text-sm font-semibold">Edad Exacta al Día del Evento</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Edad = Fecha del evento - Fecha de nacimiento. Se usa la edad exacta cumplida.
                      </p>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* ---- SHIRT / FRANELA ---- */}
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between border rounded-lg p-3">
                <div>
                  <Label className="text-sm font-medium">Este evento incluye Franela/Camiseta</Label>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Si marcas NO, los participantes no verán el campo de talla al inscribirse.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setFormData((p) => ({ ...p, hasShirt: !p.hasShirt }))}
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors",
                    formData.hasShirt ? "bg-green-500" : "bg-gray-200"
                  )}
                >
                  <span
                    className={cn(
                      "pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-lg transition-transform",
                      formData.hasShirt ? "translate-x-5" : "translate-x-0"
                    )}
                  />
                </button>
              </div>
            </div>

            {/* ---- ADDITIONAL INFO ---- */}
            <SectionTitle>Información Adicional</SectionTitle>

            <div className="sm:col-span-2">
              <Label htmlFor="organizer">Organizador</Label>
              <Input id="organizer" value={formData.organizer} onChange={(e) => setFormData((p) => ({ ...p, organizer: e.target.value }))} placeholder="Nombre del organizador" className="mt-1" />
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="sponsors">Patrocinadores</Label>
              <Input id="sponsors" value={formData.sponsors} onChange={(e) => setFormData((p) => ({ ...p, sponsors: e.target.value }))} placeholder="Nombre de patrocinadores" className="mt-1" />
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="description">Descripción</Label>
              <div className="mt-1">
                <RichInfoEditor
                  value={formData.description}
                  onChange={(html) => setFormData((p) => ({ ...p, description: html }))}
                  placeholder="Descripción del evento… pega texto de WhatsApp o flyers y se ordena solo"
                  minHeightClass="min-h-[120px]"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="prizes">Premiaciones</Label>
              <Textarea id="prizes" value={formData.prizes} onChange={(e) => setFormData((p) => ({ ...p, prizes: e.target.value }))} placeholder="Descripción de la premiación..." rows={2} className="mt-1" />
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="rules">Reglas</Label>
              <Textarea id="rules" value={formData.rules} onChange={(e) => setFormData((p) => ({ ...p, rules: e.target.value }))} placeholder="Reglas del evento..." rows={2} className="mt-1" />
            </div>

            <div className="sm:col-span-2">
              <Label htmlFor="kitInfo">Información del Kit</Label>
              <Textarea id="kitInfo" value={formData.kitInfo} onChange={(e) => setFormData((p) => ({ ...p, kitInfo: e.target.value }))} placeholder="Qué incluye el kit de participante..." rows={2} className="mt-1" />
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="featured"
                  checked={formData.featured}
                  onCheckedChange={(checked) => setFormData((p) => ({ ...p, featured: checked === true }))}
                />
                <Label htmlFor="featured" className="cursor-pointer">Evento Destacado</Label>
              </div>
            </div>
          </div>

          {formError && (
            <div className="sm:col-span-2 bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-3">
              {formError}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={saving || !formData.title || !formData.date || !formData.location || !formData.distance}
              className="gradient-primary text-white border-0 hover:opacity-90"
            >
              {saving ? (
                <span className="flex items-center gap-2">
                  <VbrLoader className="size-4" />
                  Guardando...
                </span>
              ) : editingEvent ? "Actualizar Evento" : "Crear Evento"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este evento?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se eliminará el evento{" "}
              <span className="font-semibold text-foreground">&quot;{deleteTarget?.title}&quot;</span>{" "}
              y todas sus inscripciones asociadas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-red-600 text-white hover:bg-red-700 border-0"
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ============================================================
// Sub-components
// ============================================================
function CardWrapper({ children }: { children: React.ReactNode }) {
  return <div className="bg-white rounded-xl border shadow-sm overflow-hidden">{children}</div>;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div className="sm:col-span-2 pt-2 first:pt-0">
      <h3 className="text-sm font-semibold text-foreground border-b pb-1">{children}</h3>
    </div>
  );
}

function CategoryChip({
  cat,
  selected,
  onToggle,
}: {
  cat: CategoryOption;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={cn(
        "px-2.5 py-1 rounded-full text-xs font-medium border transition-all duration-150",
        selected
          ? cat.gender === "M"
            ? "bg-blue-100 border-blue-300 text-blue-800"
            : cat.gender === "F"
              ? "bg-pink-100 border-pink-300 text-pink-800"
              : "bg-emerald-100 border-emerald-300 text-emerald-800"
          : "bg-gray-50 border-gray-200 text-gray-500 hover:bg-gray-100"
      )}
    >
      {cat.label}
    </button>
  );
}
