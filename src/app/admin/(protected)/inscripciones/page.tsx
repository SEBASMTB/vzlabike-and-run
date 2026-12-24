"use client";

import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import { Search, Filter, CheckCircle, XCircle, Eye, Download, ChevronLeft, ChevronRight, ChevronDown, User, Mail, MailCheck, MailX, Send, Loader2, Phone, CreditCard, Hash, Calendar, MapPin, Tag, Info, FileSpreadsheet, ShieldCheck, Image as ImageIcon, X, Ban, Heart, Droplets, Trash2, Undo2, Users, Landmark, Zap, KeyRound, Pencil, ClipboardList, MessageCircle, Accessibility, Archive, Shirt } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { sendNotificationBatchBlocks } from "@/lib/notificaciones-cliente";
import { PAYMENT_METHOD_LABELS } from "@/lib/payment-accounts";
import {
  parseShirtSizesEnabled,
  sortShirtSizeValues,
  fallbackShirtSizeValues,
} from "@/lib/shirt-sizes";
import {
  bibBoxBloquesRangeLabel,
  bibBoxCutsRangeLabel,
  type BibBoxCut,
} from "@/lib/payment-accounts";
import { whatsappApprovalUrl } from "@/lib/notify";

// ============================================================
// Types
// ============================================================

interface Registration {
  id: string;
  eventId: string;
  event: {
    id?: string;
    title: string;
    date?: string;
    slug?: string | null;
    location?: string | null;
  };
  runnerId: string;
  runner: {
    id: string;
    cedula: string;
    nombres: string;
    apellidos: string;
    fechaNacimiento: string;
    genero: string;
    email: string | null;
    telefono: string | null;
    pais?: string;
    estado?: string;
    ciudad: string | null;
    team: string | null;
    tallaFranela?: string | null;
    licenciaFederativa?: string | null;
    grupoSanguineo: string | null;
    contactoEmergenciaNombre: string | null;
    contactoEmergenciaTelefono: string | null;
    contactoEmergenciaParentesco?: string | null;
    alergiasCondiciones?: string | null;
  } | null;
  category: { id: string; name: string } | null;
  categoryId: string;
  /** Categoría Discapacidad de su distancia (Task B): edad/fecha real intactas */
  discapacidad?: boolean | null;
  bibNumber: number | null;
  bibBoxLabel?: string | null;
  rejectReason?: string | null;
  chipCode: string | null;
  shirtSize: string | null;
  hasShirt: boolean;
  totalAmount: number;
  totalAmountBs?: number;
  bcvRate?: number;
  currency?: string; // Divisa del monto (tasa BCV): 'USD' | 'EUR'
  paymentMethod: string;
  paymentRef: string;
  /** Banco EMISOR del Pago Móvil (ej. "0134 - Banesco") */
  paymentBank?: string;
  paymentProofUrl: string | null;
  /** true = el archivo fue borrado por «Eliminar comprobantes de este evento» →
   *  el panel muestra la etiqueta «Comprobante archivado/eliminado», jamás imagen rota */
  proofArchived?: boolean;
  status: string;
  waiverAccepted: boolean;
  createdAt: string;
  // Legacy fields for fallback
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  idNumber: string;
  gender: string;
  dateOfBirth: string;
  /** Modalidad de la inscripción (snapshot al inscribirse) — chip por fila */
  distanceId?: string | null;
  distanceLabel?: string | null;
  team: string;
  emergencyContact: string;
  emergencyPhone: string;
  /** Estado del correo de confirmación masiva (lotes de 50): */
  notificationStatus?: string | null;
  notificationSentAt?: string | null;
  notificationError?: string | null;
}

interface EventsData {
  id: string;
  title: string;
  slug?: string;
  bibBoxSize?: number; // Tamaño de caja física (para la etiqueta Caja X–Y del mapa)
  // Tallas de franela/prenda habilitadas POR EVENTO (Módulo 6 · Kit):
  // JSON del catálogo maestro; "" = legado sin configuración → fallback clásico
  shirtSizesEnabled?: string;
  includesJersey?: number | boolean;
}

/** Pestaña de distancia/modalidad del evento (GET /api/admin/events/[id]/distances) */
interface EventDistanceItem {
  id: string;
  label: string;
  modalidad: string;
  active: boolean;
}

interface CategoryData {
  id: string;
  name: string;
  // Modalidad/distancia de la pestaña de la categoría (CARRERA 10K,
  // CAMINATA 5K, 10K SILLA RUEDAS…; '' = sin pestaña): adjuntada por el
  // servidor para que el mapa "Disposición de los dorsales" distinga los
  // tramos de cada modalidad aunque compartan nombre de categoría.
  distanceLabel?: string;
  // Tramo correlativo propio de la categoría (mapa de ocupación de dorsales)
  bibStart?: number | null;
  bibEnd?: number | null;
  // Tamaño de caja EFECTIVO de esta categoría (pestaña → evento → 100).
  // La capacidad es configurable por evento (ej. 150 o 100 o valor libre)
  // y lo resuelve el servidor con el mismo criterio que la aprobación.
  bibBoxSize?: number;
  // CORTES de caja definidos por el organizador (Desde/Hasta por caja):
  // adjuntados por GET /api/admin/events/[id]/categories desde
  // Event.bibBoxCuts — el mapa etiqueta con los ordinales de los cortes.
  // La CAJA no se elige por categoría: se resuelve por el corte del dorsal.
  bibBoxCuts?: BibBoxCut[];
}

interface PaymentRecordUI {
  id: string;
  eventId: string | null;
  eventTitle: string | null;
  method: string;
  reference: string;
  amount: number;
  currency: string;
  payerName: string;
  payerPhone: string;
  bankName: string;
  notes: string;
  status: string; // UNMATCHED | MATCHED | IGNORED
  matchedRegistrationId: string | null;
  matchedRegistration: {
    id: string;
    firstName: string;
    lastName: string;
    idNumber: string;
    bibNumber: number | null;
    status: string;
  } | null;
  createdAt: string;
}

interface QuickResult {
  id: string;
  bibNumber: number | null;
  bibBoxLabel: string | null;
  bibWarning?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  eventTitle?: string;
  categoryName?: string;
  emailSent?: boolean;
}

// ── Eliminación por lotes (según el estado del evento) ──
type BatchScope = "PENDING" | "APPROVED" | "REJECTED" | "ALL";

interface BatchCounts {
  PENDING: number;
  APPROVED: number;
  REJECTED: number;
  ALL: number;
}

const BATCH_SCOPES: BatchScope[] = ["PENDING", "APPROVED", "REJECTED", "ALL"];

const batchScopeLabels: Record<BatchScope, string> = {
  PENDING: "Pendientes",
  APPROVED: "Aprobadas",
  REJECTED: "Rechazadas",
  ALL: "Todas las inscripciones",
};

const statusColors: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-700 border-amber-200",
  APPROVED: "bg-emerald-100 text-emerald-700 border-emerald-200",
  REJECTED: "bg-red-100 text-red-700 border-red-200",
  pending: "bg-amber-100 text-amber-700 border-amber-200",
  confirmed: "bg-emerald-100 text-emerald-700 border-emerald-200",
  approved: "bg-emerald-100 text-emerald-700 border-emerald-200",
  rejected: "bg-red-100 text-red-700 border-red-200",
};

const statusLabels: Record<string, string> = {
  PENDING: "Pendiente",
  APPROVED: "Aprobado",
  REJECTED: "Rechazado",
  pending: "Pendiente",
  confirmed: "Confirmado",
  approved: "Aprobado",
  rejected: "Rechazado",
};

const PAGE_SIZE = 10;

function formatDate(dateStr: string): string {
  // Soporta DD/MM/YYYY (fecha de nacimiento legacy) e ISO (createdAt)
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(dateStr || "");
  if (dmy) {
    return `${dmy[1].padStart(2, "0")}/${dmy[2].padStart(2, "0")}/${dmy[3]}`;
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr || "—";
  return d.toLocaleDateString("es-VE", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getRunnerName(reg: Registration): string {
  if (reg.runner) {
    return `${reg.runner.nombres} ${reg.runner.apellidos}`;
  }
  return `${reg.firstName} ${reg.lastName}`;
}

function getRunnerCedula(reg: Registration): string {
  if (reg.runner) {
    return reg.runner.cedula;
  }
  return reg.idNumber;
}

function normalizeStatus(status: string): string {
  const s = status?.toUpperCase();
  if (s === "PENDING") return "PENDING";
  if (s === "APPROVED" || s === "CONFIRMED") return "APPROVED";
  if (s === "REJECTED") return "REJECTED";
  return status;
}

/** Teléfono del corredor (runner nuevo o campo legacy) */
function getRunnerPhone(reg: Registration): string {
  return reg.runner?.telefono || reg.phone || "";
}

/**
 * URL de WhatsApp con el mensaje de confirmación armado
 * (nombre, evento, categoría, dorsal y caja de retiro). Null si no hay teléfono válido.
 */
function waApprovalUrlFor(reg: Registration): string | null {
  if (normalizeStatus(reg.status) !== "APPROVED") return null;
  return whatsappApprovalUrl(getRunnerPhone(reg), {
    firstName: reg.runner?.nombres || reg.firstName,
    lastName: reg.runner?.apellidos || reg.lastName,
    eventTitle: reg.event?.title || "",
    eventDate: reg.event?.date || null,
    eventLocation: reg.event?.location || null,
    eventSlug: reg.event?.slug || null,
    categoryName: reg.category?.name || null,
    bibNumber: reg.bibNumber,
    bibBoxLabel: reg.bibBoxLabel || null,
  });
}

// ============================================================
// Main Component
// ============================================================

export default function AdminInscripcionesPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState<"inscripciones" | "pagos">("inscripciones");
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [events, setEvents] = useState<EventsData[]>([]);
  const [categories, setCategories] = useState<CategoryData[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [eventFilter, setEventFilter] = useState("all");
  // Pendientes por defecto: la bandeja de trabajo es revisar los nuevos pagos
  const [statusFilter, setStatusFilter] = useState("PENDING");
  // Filtro por estado del correo de confirmación masiva
  const [notificationFilter, setNotificationFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  // ── Filtro por TALLA de franela/prenda del evento (Módulo 6): las opciones
  // salen de la configuración del evento seleccionado + las tallas realmente
  // presentes en sus inscripciones (incluidas las legadas SS/XXL/XXXL), con
  // CONTEOS por talla del servidor — producción de kits a la vista.
  const [tallaFilter, setTallaFilter] = useState("all");
  const [tallaCounts, setTallaCounts] = useState<
    Array<{ talla: string; count: number }>
  >([]);
  // ── INDICADOR DE CORREOS (Enviados / Fallidos / Pendientes / Sin correo):
  // conteos server-side del evento seleccionado, refrescados con la lista —
  // cada chip filtra y el botón «Reintentar fallidos» reenvía SOLO los ERROR.
  const [notifCounts, setNotifCounts] = useState<{
    enviados: number;
    fallidos: number;
    pendientes: number;
    sinCorreo: number;
  } | null>(null);
  // Respaldo descargable (JSON completo / CSV por dataset) del evento
  // seleccionado o GLOBAL — pide confirmación con un diálogo de opciones.
  const [backupOpen, setBackupOpen] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);
  // FILTRO Y ORDEN POR MODALIDAD (pestañas de distancia del evento):
  // sincronizados con las pestañas que el organizador crea/edita en el
  // panel. Se muestran cuando el evento seleccionado tiene ≥ 2 modalidades.
  const [eventDistances, setEventDistances] = useState<EventDistanceItem[]>([]);
  const [distanceFilter, setDistanceFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("recientes");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedReg, setSelectedReg] = useState<Registration | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  // ── Acciones masivas ──
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkWorking, setBulkWorking] = useState(false);
  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [rejectTargetIds, setRejectTargetIds] = useState<string[]>([]);
  const [rejectReason, setRejectReason] = useState("");
  // ── Envío CONTROLADO de correos de confirmación (bloques pequeños con pausa) ──
  const [mailSending, setMailSending] = useState(false);
  const [mailProgress, setMailProgress] = useState<{ done: number; total: number; sent: number; failed: number } | null>(null);
  const mailCancelRef = useRef(false);
  // Resumen FINAL del envío masivo (persistente hasta cerrarlo): cuántos
  // salieron bien, cuántos fallaron y el detalle de cada error — los fallos
  // NUNCA bloquean al resto del lote.
  const [mailSummary, setMailSummary] = useState<{
    sent: number;
    failed: number;
    skippedAlreadySent: number;
    canceled: boolean;
    errors: Array<{ id: string; name?: string; error: string }>;
  } | null>(null);
  // «Disposición de los dorsales» COLAPSABLE: por defecto cerrado para no
  // ocupar espacio vertical — la tabla de corredores es la protagonista.
  const [bibMapOpen, setBibMapOpen] = useState(false);

  // ── Eliminación por lotes según el estado del evento ──
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchStep, setBatchStep] = useState<"choose" | "confirm">("choose");
  const [batchScope, setBatchScope] = useState<BatchScope | "">("");
  const [batchCounts, setBatchCounts] = useState<BatchCounts | null>(null);
  const [batchCountsLoading, setBatchCountsLoading] = useState(false);
  const [batchWorking, setBatchWorking] = useState(false);
  // Confirmación del borrado de las inscripciones SELECCIONADAS (barra masiva)
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  // ── Pagos sin Ficha (conciliación) ──
  const [payments, setPayments] = useState<PaymentRecordUI[]>([]);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [paymentsFilter, setPaymentsFilter] = useState("UNMATCHED");
  const [payForm, setPayForm] = useState({
    eventId: "",
    method: "movil",
    reference: "",
    amount: "",
    currency: "Bs",
    payerName: "",
    payerPhone: "",
    bankName: "",
    notes: "",
  });
  const [paySaving, setPaySaving] = useState(false);
  const [approvingMatch, setApprovingMatch] = useState<string | null>(null);

  // ── Inscripción rápida en sitio / WhatsApp ──
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickSaving, setQuickSaving] = useState(false);
  const [quickResult, setQuickResult] = useState<QuickResult | null>(null);
  const [quickCats, setQuickCats] = useState<CategoryData[]>([]);
  const [quickForm, setQuickForm] = useState({
    eventId: "",
    firstName: "",
    lastName: "",
    idNumber: "",
    gender: "",
    categoryId: "",
    shirtSize: "",
    phone: "",
    email: "",
    paymentMethod: "efectivo",
    paymentRef: "",
    totalAmount: "",
  });

  const fetchEvents = useCallback(async () => {
    try {
      const res = await fetch("/api/events?fresh=1");
      if (res.ok) {
        const data = await res.json();
        setEvents(data);
      }
    } catch {
      // Silently handle
    }
  }, []);

  const fetchCategories = useCallback(async (eventId: string) => {
    try {
      const res = await fetch(
        `/api/admin/events/${eventId}/categories`
      );
      if (res.ok) {
        const data = await res.json();
        const cats = Array.isArray(data)
          ? data.map((c: Record<string, unknown>) => ({
              id: String(c.id),
              name: String(c.name),
              // Modalidad/distancia de la pestaña (label de EventDistance):
              // alimenta el chip de modalidad del mapa de dorsales.
              distanceLabel:
                typeof c.distanceLabel === "string" ? c.distanceLabel : "",
              // Tramo correlativo propio (alimenta el mapa de ocupación) y
              // tamaño de caja EFECTIVO resuelto por el servidor (pestaña →
              // evento). La CAJA no viene por categoría: se resuelve por los
              // cortes definidos del evento.
              bibStart: c.bibStart != null ? Number(c.bibStart) : null,
              bibEnd: c.bibEnd != null ? Number(c.bibEnd) : null,
              bibBoxSize:
                c.bibBoxSize != null && Number(c.bibBoxSize) > 0
                  ? Number(c.bibBoxSize)
                  : undefined,
              // CORTES de caja definidos por el organizador (Desde/Hasta por
              // caja) adjuntados por el servidor: alimentan el mapa
              // "Disposición de los dorsales" con los ordinales de corte
              bibBoxCuts: Array.isArray(c.bibBoxCuts)
                ? (c.bibBoxCuts as BibBoxCut[])
                : undefined,
            }))
          : [];
        setCategories(cats);
      }
    } catch {
      setCategories([]);
    }
  }, []);

  // ── Mapa de ocupación de dorsales (resumen LIGERO del evento) ──
  // taken = todos los números ya tomados (asignados al aprobar + reservas
  // manuales); reserved = los de inscripciones aún PENDIENTES. Se refresca
  // junto con la lista de inscripciones (mismo ciclo) para que el mapa
  // "Disposición de los dorsales" esté siempre al día sin tocar el flujo
  // de aprobación.
  const [bibSummary, setBibSummary] = useState<{
    taken: number[];
    reserved: number[];
  } | null>(null);
  const loadBibSummary = useCallback(async (eventId: string) => {
    try {
      const res = await fetch(`/api/admin/events/${eventId}/bib-summary`);
      if (res.ok) {
        const data = await res.json();
        setBibSummary({
          taken: Array.isArray(data.taken) ? data.taken : [],
          reserved: Array.isArray(data.reserved) ? data.reserved : [],
        });
      }
    } catch {
      // silencioso: el mapa es informativo, nunca bloquea la gestión
    }
  }, []);

  const fetchRegistrations = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      params.set("page", page.toString());
      params.set("limit", PAGE_SIZE.toString());
      if (eventFilter !== "all") params.set("eventId", eventFilter);
      if (statusFilter !== "todos") params.set("status", statusFilter);
      if (notificationFilter !== "all") params.set("notificationStatus", notificationFilter);
      if (categoryFilter !== "all") params.set("categoryId", categoryFilter);
      if (search) params.set("search", search);
      // Filtro por talla del evento seleccionado (exacto, con legadas)
      if (eventFilter !== "all" && tallaFilter !== "all") {
        params.set("shirtSize", tallaFilter);
      }
      // Filtro y orden por modalidad (pestaña de distancia del evento)
      if (eventFilter !== "all" && distanceFilter !== "all") {
        params.set("distanceId", distanceFilter);
        const lbl = eventDistances.find((d) => d.id === distanceFilter)?.label || "";
        if (lbl) params.set("distanceLabel", lbl);
      }
      if (eventFilter !== "all" && sortOrder === "modalidad") params.set("sort", "modalidad");

      const res = await fetch(`/api/admin/registrations?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setRegistrations(data.registrations || []);
        const pag = data.pagination || data;
        setTotal(pag.total || 0);
        setTotalPages(pag.totalPages || 0);
        // Conteos por talla (solo con evento seleccionado; el servidor los
        // calcula con el resto de filtros activos SIN la talla)
        setTallaCounts(
          eventFilter !== "all" && Array.isArray(data.tallaCounts)
            ? data.tallaCounts
            : []
        );
        // Indicador de correos del evento (Enviados/Fallidos/Pendientes)
        setNotifCounts(
          eventFilter !== "all" ? data.notificationCounts ?? null : null
        );
        // El mapa de dorsales se refresca en el MISMO ciclo que la lista
        if (eventFilter !== "all") loadBibSummary(eventFilter);
      }
    } catch {
      // Silently handle
    } finally {
      setLoading(false);
    }
  }, [page, eventFilter, statusFilter, categoryFilter, search, distanceFilter, sortOrder, eventDistances, loadBibSummary, notificationFilter, tallaFilter]);

  const fetchPayments = useCallback(async () => {
    try {
      setPaymentsLoading(true);
      const params = new URLSearchParams();
      if (paymentsFilter !== "todos") params.set("status", paymentsFilter);
      if (eventFilter !== "all") params.set("eventId", eventFilter);
      const res = await fetch(`/api/admin/payments?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setPayments(data.payments || []);
      }
    } catch {
      // Silently handle
    } finally {
      setPaymentsLoading(false);
    }
  }, [paymentsFilter, eventFilter]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  useEffect(() => {
    fetchRegistrations();
  }, [fetchRegistrations]);

  useEffect(() => {
    if (tab === "pagos") {
      fetchPayments();
    }
  }, [tab, fetchPayments]);

  // Fetch categories when event filter changes
  useEffect(() => {
    if (eventFilter !== "all") {
      fetchCategories(eventFilter);
    } else {
      setCategories([]);
      setCategoryFilter("all");
      setBibSummary(null);
    }
  }, [eventFilter, fetchCategories]);

  // ── Modalidades (pestañas de distancia) del evento seleccionado ──
  // Mismo origen que el editor de eventos: si el organizador crea/edita las
  // pestañas, el listado se sincroniza al cambiar de evento.
  const fetchDistances = useCallback(async (eventId: string) => {
    try {
      const res = await fetch(`/api/admin/events/${eventId}/distances`);
      if (res.ok) {
        const data = await res.json();
        const list: EventDistanceItem[] = Array.isArray(data?.distances)
          ? data.distances.map((d: Record<string, unknown>) => ({
              id: String(d.id),
              label: String(d.label || ""),
              modalidad: String(d.modalidad || ""),
              active: d.active !== false,
            }))
          : [];
        setEventDistances(list);
      } else {
        setEventDistances([]);
      }
    } catch {
      setEventDistances([]);
    }
  }, []);

  useEffect(() => {
    if (eventFilter !== "all") fetchDistances(eventFilter);
    else setEventDistances([]);
    setDistanceFilter("all"); // nueva modalidad → filtro limpio
    setTallaFilter("all"); // nuevo evento → filtro de talla limpio
  }, [eventFilter, fetchDistances]);

  // ── Reserva / asignación manual de dorsal (números bajos a corredores puntuales) ──
  // El organizador puede fijar el dorsal que quiera (ej. #5 a un destacado de
  // Máster en carreras sin Élite). En PENDING queda RESERVADO (número
  // bloqueado para las demás asignaciones); al aprobar se CONFIRMA ese número
  // y sale en el correo automático. El servidor rechaza colisiones.
  const [bibEditing, setBibEditing] = useState<string | null>(null);
  const [bibDraft, setBibDraft] = useState("");
  const [bibSaving, setBibSaving] = useState<string | null>(null);

  const saveManualBib = async (reg: Registration) => {
    const raw = bibDraft.trim();
    if (raw === "" && reg.bibNumber == null) {
      setBibEditing(null);
      return;
    }
    const parsed = raw === "" ? null : Number.parseInt(raw, 10);
    if (raw !== "" && (!Number.isFinite(parsed) || (parsed as number) < 1)) {
      toast({
        title: "Número inválido",
        description: "Escribe un número de dorsal mayor o igual a 1 (o vacío para liberarlo).",
        variant: "destructive",
      });
      return;
    }
    setBibSaving(reg.id);
    try {
      const res = await fetch(`/api/admin/registrations/${reg.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bibNumber: parsed }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        const isApproved = normalizeStatus(reg.status) === "APPROVED";
        toast({
          title:
            parsed == null
              ? "Dorsal liberado"
              : isApproved
                ? "Dorsal asignado"
                : "Dorsal reservado",
          description:
            parsed == null
              ? `El dorsal de ${getRunnerName(reg)} quedó libre para la asignación automática.`
              : isApproved
                ? `Dorsal #${data?.bibNumber} asignado a ${getRunnerName(reg)} (${data?.bibBoxLabel || "caja"}).`
                : `Dorsal #${data?.bibNumber} reservado para ${getRunnerName(reg)} — se confirma al aprobar la inscripción.`,
        });
        setBibEditing(null);
        fetchRegistrations();
      } else {
        toast({
          title: "No se pudo guardar el dorsal",
          description: data?.error || "Error al asignar el dorsal",
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Error",
        description: "No se pudo guardar el dorsal",
        variant: "destructive",
      });
    } finally {
      setBibSaving(null);
    }
  };

  const handleStatusUpdate = async (id: string, newStatus: string, reason?: string) => {
    setUpdating(id);
    try {
      const res = await fetch(`/api/admin/registrations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: newStatus,
          ...(newStatus === "REJECTED" ? { rejectReason: reason } : {}),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        const bibMsg =
          newStatus === "APPROVED" && data?.bibNumber
            ? ` — Dorsal #${data.bibNumber} asignado (${data.bibBoxLabel || "caja"})`
            : newStatus === "PENDING"
              ? " — dorsal liberado (al volver a aprobar se asigna uno de su lote)"
              : "";
        const emailMsg =
          (newStatus === "APPROVED" || newStatus === "REJECTED") &&
          data?.emailSent &&
          data?.emailSentTo
            ? ` · Correo enviado a ${data.emailSentTo}`
            : "";
        toast({
          title: "Estado actualizado",
          description: `Inscripción ${statusLabels[newStatus] || newStatus}${bibMsg}${emailMsg}`,
        });
        fetchRegistrations();
        if (data?.bibWarning) {
          toast({
            title: "Atención con el dorsal",
            description: data.bibWarning,
            variant: "destructive",
          });
        }
        if (newStatus === "REJECTED" && !data?.emailSent && data?.emailError) {
          toast({
            title: "Correo de rechazo no enviado",
            description: `${data.emailError}. Comunícate con el corredor por WhatsApp.`,
          });
        }
        return true;
      }
      toast({
        title: "Error",
        description: data?.error || "No se pudo actualizar el estado",
        variant: "destructive",
      });
      return false;
    } catch {
      toast({
        title: "Error",
        description: "No se pudo actualizar el estado",
        variant: "destructive",
      });
      return false;
    } finally {
      setUpdating(null);
    }
  };

  const openRejectDialog = (ids: string[]) => {
    setRejectTargetIds(ids);
    setRejectReason("");
    setRejectDialogOpen(true);
  };

  const confirmReject = async () => {
    const reason = rejectReason.trim();
    if (!reason) {
      toast({
        title: "Motivo obligatorio",
        description: "Indica el motivo del rechazo.",
        variant: "destructive",
      });
      return;
    }
    setRejectDialogOpen(false);

    if (rejectTargetIds.length === 1) {
      const okDone = await handleStatusUpdate(rejectTargetIds[0], "REJECTED", reason);
      if (okDone && selectedReg?.id === rejectTargetIds[0]) {
        setDetailOpen(false);
        setSelectedReg(null);
      }
    } else {
      await runBulk("reject", reason);
    }
  };

  const handleDelete = async (id: string) => {
    setDeleting(id);
    try {
      const res = await fetch(`/api/admin/registrations/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        toast({
          title: "Inscripción eliminada",
          description: "El registro fue eliminado permanentemente",
        });
        if (selectedReg?.id === id) {
          setDetailOpen(false);
          setSelectedReg(null);
        }
        fetchRegistrations();
      } else {
        const err = await res.json().catch(() => null);
        toast({
          title: "Error",
          description: err?.error || "No se pudo eliminar la inscripción",
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Error",
        description: "No se pudo eliminar la inscripción",
        variant: "destructive",
      });
    } finally {
      setDeleting(null);
    }
  };

  const handleViewDetail = (reg: Registration) => {
    setSelectedReg(reg);
    setDetailOpen(true);
  };

  const handleFilterChange = (key: string, value: string) => {
    setPage(1);
    if (key === "event") setEventFilter(value);
    if (key === "status") setStatusFilter(value);
    if (key === "category") setCategoryFilter(value);
    if (key === "distance") setDistanceFilter(value);
    if (key === "sort") setSortOrder(value);
    if (key === "talla") setTallaFilter(value);
  };

  const handleSearch = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  // ── Selección masiva ──

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Selección masiva sobre TODAS las filas visibles (cualquier estado):
  // además de aprobar/rechazar pendientes, permite eliminar por selección
  // inscripciones aprobadas o rechazadas también.
  const selectableIds = registrations.map((r) => r.id);

  const toggleSelectAll = () => {
    const allSelected =
      selectableIds.length > 0 && selectableIds.every((id) => selectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        selectableIds.forEach((id) => next.delete(id));
      } else {
        selectableIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  // ── Envío CONTROLADO de correos (lotes de 50, pausa 1,2 s entre envíos) ──

  /** Selecciona los SIGUIENTES 50 pendientes de correo del evento filtrado:
   *  pide al servidor las inscripciones con notificationStatus = PENDIENTE
   *  (ordenadas por fecha de creación) y las marca como seleccionadas. */
  const selectNext50Pending = async () => {
    if (eventFilter === "all") {
      toast({
        title: "Filtra por un evento",
        description:
          "Selecciona un evento en el filtro para elegir los siguientes 50 pendientes de correo.",
      });
      return;
    }
    try {
      const params = new URLSearchParams();
      params.set("eventId", eventFilter);
      params.set("notificationStatus", "pendiente-envio");
      params.set("limit", "50");
      params.set("page", "1");
      params.set("status", "todos");
      const res = await fetch(`/api/admin/registrations?${params.toString()}`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      const regs = (data.registrations || []) as Array<{ id: string }>;
      if (regs.length === 0) {
        toast({
          title: "No hay pendientes de correo",
          description:
            "Todas las inscripciones con correo de este evento ya fueron notificadas (o no tienen correo).",
        });
        return;
      }
      setSelectedIds(new Set(regs.map((r) => r.id)));
      toast({
        title: `${regs.length} seleccionadas`,
        description: "Pendientes de recibir el correo de confirmación. Revisa y pulsa «Enviar notificaciones».",
      });
    } catch {
      toast({
        title: "Error",
        description: "No se pudo consultar los pendientes de correo",
        variant: "destructive",
      });
    }
  };

  /** Envía el correo de confirmación a UNA LISTA de inscripciones dada (el
   *  núcleo compartido por «Enviar notificaciones» de la selección y
   *  «Reintentar fallidos»): sin confirmación intermedia — la selección ya fue
   *  deliberada, el anti doble envío impide repetir correos y el progreso
   *  permite cancelar a mitad. El cliente reparte los ids en bloques pequeños
   *  y /notificar-bulk los procesa EN COLA server-side con pausa de 0,9 s
   *  entre envíos (anti límite de Resend). Cada envío actualiza su estado en
   *  el servidor (ENVIADO con fecha / ERROR con motivo) y la tabla se
   *  refresca al terminar — nadie recibe el correo dos veces aunque se
   *  reintente. Los fallos NO bloquean al resto: quedan listados en el
   *  resumen final persistente. */
  const sendNotificationIds = async (ids: string[]) => {
    if (ids.length === 0) return;
    setMailSending(true);
    mailCancelRef.current = false;
    setMailSummary(null);
    setMailProgress({ done: 0, total: ids.length, sent: 0, failed: 0 });
    try {
      const nombreDe = (id: string) => {
        const reg = registrations.find((r) => r.id === id);
        return reg ? getRunnerName(reg) : undefined;
      };
      const result = await sendNotificationBatchBlocks(ids, {
        onProgress: (p) =>
          setMailProgress({
            done: p.done,
            total: p.total,
            sent: p.sent,
            failed: p.failed,
          }),
        shouldContinue: () => !mailCancelRef.current,
      });
      // Resumen FINAL persistente (se cierra con la X o al lanzar otro envío)
      setMailSummary({
        sent: result.sent,
        failed: result.failed,
        skippedAlreadySent: result.skippedAlreadySent,
        canceled: result.canceled,
        errors: result.errors.map((e) => ({
          id: e.id,
          name: nombreDe(e.id),
          error: e.error,
        })),
      });
      toast({
        title: result.canceled
          ? "Envío cancelado"
          : "Envío de notificaciones completado",
        description: `${result.sent} correo(s) enviado(s)${
          result.failed ? ` · ${result.failed} con error` : ""
        }${result.skippedAlreadySent ? ` · ${result.skippedAlreadySent} ya enviados antes (omitidos)` : ""}`,
        variant: result.failed > 0 ? "destructive" : "default",
      });
      setSelectedIds(new Set());
      fetchRegistrations();
    } catch {
      toast({
        title: "Error",
        description: "El envío masivo falló a mitad de camino (los estados por fila se conservan)",
        variant: "destructive",
      });
      fetchRegistrations();
    } finally {
      setMailSending(false);
      setMailProgress(null);
    }
  };

  /** Envía el correo de confirmación a TODAS las inscripciones seleccionadas
   *  con UN SOLO CLIC (el núcleo está en sendNotificationIds). */
  const sendNotificationsToSelected = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    await sendNotificationIds(ids);
  };

  /** REINTENTAR SOLO LOS FALLIDOS: consulta TODAS las inscripciones con
   *  notificationStatus = ERROR del evento filtrado (paginando hasta 500)
   *  y las envía por la misma cola anti-límite de Resend. El anti doble
   *  envío protege a los ENVIADO (409 alreadySent) — los ERROR son las
   *  únicas filas que se reenvían. */
  const retryFailedEmails = async () => {
    if (eventFilter === "all") {
      toast({
        title: "Filtra por un evento",
        description: "Selecciona el evento cuyos correos fallidos quieres reintentar.",
      });
      return;
    }
    setMailSending(true);
    try {
      const ids: string[] = [];
      for (let p = 1; p <= 10 && ids.length < 500; p++) {
        const params = new URLSearchParams();
        params.set("eventId", eventFilter);
        params.set("notificationStatus", "error");
        params.set("limit", "100");
        params.set("page", String(p));
        params.set("status", "todos");
        const res = await fetch(`/api/admin/registrations?${params.toString()}`);
        if (!res.ok) throw new Error();
        const data = await res.json();
        const regs = (data.registrations || []) as Array<{ id: string }>;
        ids.push(...regs.map((r) => r.id));
        if (regs.length < 100) break;
      }
      if (ids.length === 0) {
        toast({
          title: "Sin correos fallidos",
          description: "No hay envíos con ERROR en este evento — todo fue enviado (o sigue pendiente).",
        });
        return;
      }
      toast({
        title: `Reintentando ${ids.length} correo(s) fallido(s)`,
        description: "Los envíos en ERROR se reenvían por la misma cola; los ENVIADO nunca se repiten.",
      });
      await sendNotificationIds(ids);
    } catch {
      toast({
        title: "Error",
        description: "No se pudo consultar los correos fallidos",
        variant: "destructive",
      });
      fetchRegistrations();
    } finally {
      setMailSending(false);
    }
  };

  const runBulk = async (action: "approve" | "reject" | "delete", reason?: string) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkWorking(true);
    try {
      const res = await fetch("/api/admin/registrations/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // notify:false — SEPARACIÓN «Confirmar» ≠ «Enviar correo»: aprobar en
        // masa NO dispara correos; el envío se hace después con el botón
        // «Enviar notificaciones» por lotes de 50 con pausa entre envíos.
        body: JSON.stringify({ action, ids, reason, notify: false }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        const summary =
          action === "approve"
            ? `${data.approved?.length ?? 0} aprobadas con dorsal asignado`
            : action === "reject"
            ? `${data.ok ?? 0} rechazadas${data.emailsSent ? ` · ${data.emailsSent} correo(s) enviado(s)` : ""}`
            : `${data.ok ?? 0} eliminadas`;
        toast({
          title: "Acción masiva completada",
          description: summary + (data.fail ? ` — ${data.fail} fallaron` : ""),
        });
        setSelectedIds(new Set());
        fetchRegistrations();
      } else {
        toast({
          title: "Error",
          description: data?.error || "La acción masiva falló",
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Error",
        description: "La acción masiva falló",
        variant: "destructive",
      });
    } finally {
      setBulkWorking(false);
    }
  };

  // ── Eliminación por lotes según el estado
  // (Pendientes / Aprobadas / Rechazadas / Todas) ──

  const loadBatchCounts = useCallback(async (eventId: string) => {
    setBatchCountsLoading(true);
    try {
      const res = await fetch(
        `/api/admin/registrations/bulk?eventId=${encodeURIComponent(eventId)}`
      );
      if (res.ok) {
        const data = await res.json();
        setBatchCounts(data.counts || null);
      } else {
        setBatchCounts(null);
      }
    } catch {
      setBatchCounts(null);
    } finally {
      setBatchCountsLoading(false);
    }
  }, []);

  const openBatchDialog = () => {
    setBatchStep("choose");
    setBatchScope("");
    setBatchCounts(null);
    setBatchOpen(true);
    if (eventFilter !== "all") loadBatchCounts(eventFilter);
  };

  const batchEventTitle =
    eventFilter !== "all"
      ? events.find((e) => e.id === eventFilter)?.title || ""
      : "";

  const runBatchDelete = async () => {
    if (!batchScope || eventFilter === "all" || !batchCounts) return;
    const eventId = eventFilter;
    const expected = batchCounts[batchScope] ?? 0;
    setBatchWorking(true);
    try {
      const res = await fetch("/api/admin/registrations/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete-scope",
          eventId,
          status: batchScope,
          expectedCount: expected,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        const n = data?.deleted ?? 0;
        toast({
          title: "Eliminación por lotes completada",
          description: `${n} inscripción${n === 1 ? "" : "es"} eliminada${n === 1 ? "" : "s"} del evento — dorsales liberados y cupos actualizados`,
        });
        setBatchOpen(false);
        setSelectedIds(new Set());
        setPage(1);
        fetchRegistrations();
      } else if (res.status === 409) {
        // La BD cambió desde la vista previa: NADA fue borrado. Vuelve al
        // paso de elección con conteos frescos para re-confirmar.
        toast({
          title: "Los conteos cambiaron",
          description:
            data?.error ||
            "El número de inscripciones cambió. Revisa los lotes y vuelve a confirmar.",
          variant: "destructive",
        });
        setBatchStep("choose");
        setBatchScope("");
        loadBatchCounts(eventId);
      } else {
        toast({
          title: "Error",
          description: data?.error || "La eliminación por lotes falló",
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Error",
        description: "La eliminación por lotes falló",
        variant: "destructive",
      });
    } finally {
      setBatchWorking(false);
    }
  };

  // ── Exportaciones ──

  const handleChuckScoreExport = async () => {
    if (!eventFilter || eventFilter === "all") {
      toast({
        title: "Selecciona un evento",
        description: "Debes seleccionar un evento para exportar",
        variant: "destructive",
      });
      return;
    }

    setExporting(true);
    try {
      const res = await fetch(
        `/api/admin/export/chuckscore?eventId=${eventFilter}`
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Error al exportar");
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ChuckScore_export.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);

      toast({
        title: "Exportación exitosa",
        description: "Archivo ChuckScore descargado (solo aprobados, con caja)",
      });
    } catch (error) {
      toast({
        title: "Error de exportación",
        description:
          error instanceof Error ? error.message : "Error desconocido",
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  // Exportación LIMPIA para RACE RESULT 14 (cronometraje): CSV UTF-8 con
  // BOM separado por punto y coma — solo aprobados, con modalidad (Contest),
  // categoría, chip y caja. Mismo criterio que ChuckScore/IPICO.
  const handleRaceResultExport = async () => {
    if (!eventFilter || eventFilter === "all") {
      toast({
        title: "Selecciona un evento",
        description: "Debes seleccionar un evento para exportar",
        variant: "destructive",
      });
      return;
    }
    setExporting(true);
    try {
      const res = await fetch(
        `/api/admin/export/raceresult?eventId=${eventFilter}`
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Error al exportar");
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `RaceResult14_export.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      toast({
        title: "Exportación exitosa",
        description: "CSV RACE RESULT 14 descargado (solo aprobados)",
      });
    } catch (error) {
      toast({
        title: "Error de exportación",
        description:
          error instanceof Error ? error.message : "Error desconocido",
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  // RESPALDO DESCARGABLE (JSON completo o CSV por dataset) del evento
  // seleccionado o GLOBAL: inscripciones, pagos, usuarios y dorsales.
  const handleBackupExport = async (
    format: "json" | "csv",
    dataset?: "inscripciones" | "pagos" | "usuarios" | "dorsales",
    scope?: "event" | "global"
  ) => {
    const s = scope || (eventFilter !== "all" ? "event" : "global");
    if (s === "event" && eventFilter === "all") {
      toast({
        title: "Selecciona un evento",
        description: "Para el respaldo por evento elige primero un evento en el filtro",
        variant: "destructive",
      });
      return;
    }
    setExportingBackup(true);
    try {
      const params = new URLSearchParams();
      params.set("scope", s);
      if (s === "event") params.set("eventId", eventFilter);
      params.set("format", format);
      if (dataset) params.set("dataset", dataset);
      const res = await fetch(`/api/admin/export/backup?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Error al generar el respaldo");
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const nombre = res.headers
        .get("Content-Disposition")
        ?.match(/filename="?([^";]+)"?/)?.[1];
      a.download = nombre || `respaldo-${s === "event" ? "evento" : "global"}.${format}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      setBackupOpen(false);
      toast({
        title: "Respaldo descargado",
        description:
          format === "json"
            ? s === "event"
              ? "Respaldo COMPLETO del evento (inscripciones + pagos + dorsales + categorías)"
              : "Respaldo COMPLETO GLOBAL (todos los eventos, usuarios y pagos)"
            : "Archivo CSV del dataset descargado",
      });
    } catch (error) {
      toast({
        title: "Error de respaldo",
        description:
          error instanceof Error ? error.message : "Error desconocido",
        variant: "destructive",
      });
    } finally {
      setExportingBackup(false);
    }
  };

  // Exportación general a Excel con TODOS los campos, respetando los
  // filtros activos del panel (evento, estado, categoría y búsqueda).
  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      const params = new URLSearchParams();
      if (eventFilter !== "all") params.set("eventId", eventFilter);
      if (statusFilter !== "todos") params.set("status", statusFilter);
      if (categoryFilter !== "all") params.set("categoryId", categoryFilter);
      if (search) params.set("search", search);
      // La exportación respeta el MISMO filtro de talla del panel
      if (eventFilter !== "all" && tallaFilter !== "all") {
        params.set("shirtSize", tallaFilter);
      }

      const res = await fetch(
        `/api/admin/export/inscripciones?${params.toString()}`
      );
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error || "Error al exportar");
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = ""; // usa el filename del Content-Disposition
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);

      toast({
        title: "Exportación exitosa",
        description: `Archivo Excel descargado (${total} inscripciones)`,
      });
    } catch (error) {
      toast({
        title: "Error de exportación",
        description:
          error instanceof Error ? error.message : "Error desconocido",
        variant: "destructive",
      });
    } finally {
      setExportingExcel(false);
    }
  };

  // ── Pagos sin Ficha ──

  const handleSavePayment = async () => {
    if (!payForm.reference.trim() && !payForm.payerName.trim()) {
      toast({
        title: "Falta información",
        description: "La referencia o el titular son obligatorios.",
        variant: "destructive",
      });
      return;
    }
    setPaySaving(true);
    try {
      const res = await fetch("/api/admin/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...payForm,
          eventId: payForm.eventId || null,
          amount: parseFloat(payForm.amount) || 0,
        }),
      });
      if (res.ok) {
        toast({
          title: "Pago registrado",
          description: "Cuando llegue la inscripción con esa referencia se concilia automáticamente.",
        });
        setPayForm({
          eventId: eventFilter !== "all" ? eventFilter : "",
          method: "movil",
          reference: "",
          amount: "",
          currency: "Bs",
          payerName: "",
          payerPhone: "",
          bankName: "",
          notes: "",
        });
        fetchPayments();
      } else {
        const err = await res.json().catch(() => null);
        toast({
          title: "Error",
          description: err?.error || "No se pudo registrar el pago",
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Error",
        description: "No se pudo registrar el pago",
        variant: "destructive",
      });
    } finally {
      setPaySaving(false);
    }
  };

  const handleIgnorePayment = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/payments/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "IGNORED" }),
      });
      if (res.ok) {
        fetchPayments();
      }
    } catch {
      // Silently handle
    }
  };

  const handleDeletePayment = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/payments/${id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        toast({ title: "Pago eliminado" });
        fetchPayments();
      }
    } catch {
      // Silently handle
    }
  };

  /** Aprobación de 1 clic para la inscripción conciliada */
  const handleApproveMatched = async (payment: PaymentRecordUI) => {
    if (!payment.matchedRegistrationId) return;
    setApprovingMatch(payment.id);
    const okDone = await handleStatusUpdate(
      payment.matchedRegistrationId,
      "APPROVED"
    );
    if (okDone) {
      fetchPayments();
    }
    setApprovingMatch(null);
  };

  // ── Inscripción rápida en sitio / WhatsApp ──

  const openQuickDialog = () => {
    setQuickResult(null);
    setQuickCats([]);
    setQuickForm({
      eventId: eventFilter !== "all" ? eventFilter : "",
      firstName: "",
      lastName: "",
      idNumber: "",
      gender: "",
      categoryId: "",
      shirtSize: "",
      phone: "",
      email: "",
      paymentMethod: "efectivo",
      paymentRef: "",
      totalAmount: "",
    });
    setQuickOpen(true);
  };

  // Al cambiar el evento en el dialog rápido, cargar sus categorías
  useEffect(() => {
    if (quickOpen && quickForm.eventId) {
      (async () => {
        try {
          const res = await fetch(
            `/api/admin/events/${quickForm.eventId}/categories`
          );
          if (res.ok) {
            const data = await res.json();
            setQuickCats(
              Array.isArray(data)
                ? data.map((c: Record<string, unknown>) => ({
                    id: String(c.id),
                    name: String(c.name),
                  }))
                : []
            );
          }
        } catch {
          setQuickCats([]);
        }
      })();
    } else {
      setQuickCats([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickOpen, quickForm.eventId]);

  const handleQuickSubmit = async () => {
    if (!quickForm.eventId || !quickForm.firstName.trim() || !quickForm.lastName.trim() || !quickForm.idNumber.trim()) {
      toast({
        title: "Faltan datos",
        description: "Evento, nombre, apellido y cédula son obligatorios.",
        variant: "destructive",
      });
      return;
    }
    setQuickSaving(true);
    try {
      const res = await fetch("/api/admin/registrations/quick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...quickForm,
          totalAmount: parseFloat(quickForm.totalAmount) || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        setQuickResult({
          id: data.id,
          bibNumber: data.bibNumber ?? null,
          bibBoxLabel: data.bibBoxLabel ?? null,
          bibWarning: data.bibWarning,
          firstName: quickForm.firstName.trim(),
          lastName: quickForm.lastName.trim(),
          phone: quickForm.phone.trim(),
          eventTitle:
            events.find((ev) => ev.id === quickForm.eventId)?.title || "",
          categoryName: quickCats.find((c) => c.id === quickForm.categoryId)?.name || "",
          emailSent: Boolean(data.emailSent),
        });
        toast({
          title: "Inscripción rápida creada",
          description:
            data.bibNumber != null
              ? `Aprobada con dorsal #${data.bibNumber} — ${data.bibBoxLabel || ""}${data.emailSent ? " · Correo enviado" : ""}`
              : "Aprobada (dorsal pendiente de asignación)",
        });
        fetchRegistrations();
      } else {
        toast({
          title: "Error",
          description: data?.error || "No se pudo crear la inscripción",
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Error",
        description: "No se pudo crear la inscripción",
        variant: "destructive",
      });
    } finally {
      setQuickSaving(false);
    }
  };

  // ── Tramos correlativos del evento seleccionado (mapa de ocupación) ──
  // Cada categoría aporta SU tramo Desde–Hasta exclusivo (la separación entre
  // masculinos y femeninos son tramos distintos por categoría/género). La caja
  // física se resuelve por los CORTES definidos del evento (el corte donde
  // caiga el dorsal al aprobar) — nunca se elige por categoría; sin cortes,
  // se deriva del tamaño de caja EFECTIVO de la categoría — capaz de
  // ser distinto por pestaña — nunca un tamaño quemado.
  const bibBoxRangeOf = (n: number, size: number): [number, number] => {
    const s = size > 0 ? Math.floor(size) : 100;
    const boxStart = n < s ? 1 : Math.floor(n / s) * s;
    return [boxStart, boxStart === 1 ? s - 1 : boxStart + s - 1];
  };
  const bibMapEvent =
    eventFilter !== "all"
      ? events.find((e) => e.id === eventFilter) || null
      : null;
  const bibMapBoxSize = bibMapEvent?.bibBoxSize || 100;
  // CORTES de caja del evento seleccionado (idénticos en todas las filas:
  // la numeración de dorsales es global por evento). Con cortes, el mapa
  // etiqueta cada tramo con la caja cuyo corte toca — la MISMA resolución
  // que al aprobar (caja por corte del dorsal, no por categoría).
  const bibMapCuts: BibBoxCut[] =
    categories.find((c) => Array.isArray(c.bibBoxCuts))?.bibBoxCuts || [];
  const bibTramos = categories
    .filter(
      (c) =>
        c.bibStart != null &&
        c.bibEnd != null &&
        (c.bibEnd as number) >= (c.bibStart as number) &&
        (c.bibStart as number) > 0
    )
    .map((c) => {
      const start = c.bibStart as number;
      const end = c.bibEnd as number;
      // Tamaño EFECTIVO de ESTA categoría (pestaña → evento → 100) y caja:
      // con CORTES definidos el/los ordinales cuyo corte toca el tramo
      // (categorías pueden cruzar cortes); tramo en un hueco o sin cortes →
      // etiqueta clásica derivada de los números por tamaño.
      const size = c.bibBoxSize && c.bibBoxSize > 0 ? c.bibBoxSize : bibMapBoxSize;
      const caja = (() => {
        // CON CORTES definidos: ordinal(es) de la(s) caja(s) cuyo corte
        // toca el tramo ("Caja 1", "Cajas 1 y 2" — las categorías pueden
        // cruzar cortes); tramo en un hueco → etiqueta clásica POR RANGO
        // (señal inequívoca de "fuera de las cajas configuradas").
        if (bibMapCuts.length > 0) {
          const cutLabel = bibBoxCutsRangeLabel(bibMapCuts, start, end);
          if (cutLabel) return cutLabel;
          const [bs, be] = bibBoxRangeOf(start, size);
          const [es, ee] = bibBoxRangeOf(end, size);
          return bs === es
            ? `Caja ${bs}–${be}`
            : `Cajas ${bs}–${be} y ${es}–${ee}`;
        }
        // SIN cortes: los bloques por tamaño SON las cajas físicas →
        // ENUMERADAS por su orden natural ("Caja 1", "Cajas 1 y 2") —
        // jamás el rango como nombre.
        return bibBoxBloquesRangeLabel(start, end, size);
      })();
      return {
        id: c.id,
        name: c.name,
        // Modalidad de la pestaña de la categoría (CARRERA 10K, CAMINATA 5K,
        // 10K SILLA RUEDAS…): se muestra como chip junto al nombre para
        // separar visualmente las cajas de cada modalidad (silla en las
        // últimas cajas del running, caminata en su caja exclusiva).
        distanceLabel: c.distanceLabel || "",
        start,
        end,
        size: end - start + 1,
        caja,
        used: bibSummary
          ? bibSummary.taken.filter((n) => n >= start && n <= end).length
          : null,
        reservedCount: bibSummary
          ? bibSummary.reserved.filter((n) => n >= start && n <= end).length
          : null,
      };
    })
    .sort((a, b) => a.start - b.start);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
            Gestión de Inscripciones
          </h1>
          <p className="text-muted-foreground mt-1">
            Revisa, aprueba y concilia las inscripciones de los participantes
          </p>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
          <Button
            variant="outline"
            className="border-amber-200 text-amber-700 hover:bg-amber-50 shrink-0"
            onClick={openQuickDialog}
          >
            <Zap className="size-4" />
            Inscripción rápida en sitio
          </Button>
          {eventFilter !== "all" && (
            <Button
              variant="outline"
              className="border-blue-200 text-blue-600 hover:bg-blue-50"
              onClick={() => {
                const ev = events.find((e) => e.id === eventFilter);
                if (ev?.slug) {
                  window.open(`/eventos/${ev.slug}/inscritos`, "_blank");
                }
              }}
            >
              <Users className="size-4" />
              Lista pública
            </Button>
          )}
          {eventFilter !== "all" && (
            <Button
              variant="outline"
              className="border-emerald-200 text-emerald-600 hover:bg-emerald-50"
              onClick={handleChuckScoreExport}
              disabled={exporting}
            >
              {exporting ? (
                <VbrLoader className="size-4" />
              ) : (
                <Download className="size-4" />
              )}
              ChuckScore (.xlsx)
            </Button>
          )}
          {eventFilter !== "all" && (
            <Button
              variant="outline"
              className="border-emerald-200 text-emerald-700 hover:bg-emerald-50"
              onClick={handleRaceResultExport}
              disabled={exporting}
              title="CSV limpio por evento listo para importar en RACE RESULT 14 (Participants → Import)"
            >
              {exporting ? (
                <VbrLoader className="size-4" />
              ) : (
                <Download className="size-4" />
              )}
              RACE RESULT 14 (.csv)
            </Button>
          )}
          <Button
            variant="outline"
            className="border-slate-300 text-slate-700 hover:bg-slate-50 shrink-0"
            onClick={() => setBackupOpen(true)}
            title="Respaldo descargable por evento o GLOBAL (inscripciones, pagos, usuarios y dorsales)"
          >
            <Download className="size-4" />
            Respaldo
          </Button>
          <Button
            variant="outline"
            className="border-red-200 text-red-600 hover:bg-red-50 shrink-0"
            onClick={handleExportExcel}
            disabled={exportingExcel}
          >
            {exportingExcel ? (
              <VbrLoader className="size-4" />
            ) : (
              <FileSpreadsheet className="size-4" />
            )}
            Exportar Excel (.xlsx)
          </Button>
        </div>
      </div>

      {/* Tabs: Inscripciones | Pagos sin Ficha */}
      <div className="flex gap-2 border-b">
        <button
          type="button"
          onClick={() => setTab("inscripciones")}
          className={cn(
            "flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors",
            tab === "inscripciones"
              ? "border-red-600 text-red-600"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <ClipboardList className="size-4" />
          Inscripciones
        </button>
        <button
          type="button"
          onClick={() => setTab("pagos")}
          className={cn(
            "flex items-center gap-2 px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors",
            tab === "pagos"
              ? "border-red-600 text-red-600"
              : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          <Landmark className="size-4" />
          Pagos sin Ficha
          {payments.filter((p) => p.status === "UNMATCHED").length > 0 && (
            <Badge className="bg-amber-100 text-amber-700 border-amber-200 text-[10px]">
              {payments.filter((p) => p.status === "UNMATCHED").length}
            </Badge>
          )}
        </button>
      </div>

      {tab === "inscripciones" ? (
        <>
      {/* Filters */}
      <div className="bg-white rounded-xl border shadow-sm p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por cédula, nombre o dorsal..."
              value={search}
              onChange={(e) => handleSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          {/* Event Filter */}
          <Select
            value={eventFilter}
            onValueChange={(v) => handleFilterChange("event", v)}
          >
            <SelectTrigger className="w-full sm:w-[200px]">
              <Filter className="size-4 mr-1 text-muted-foreground" />
              <SelectValue placeholder="Todos los eventos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los eventos</SelectItem>
              {events.map((event) => (
                <SelectItem key={event.id} value={event.id}>
                  {event.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Status Filter */}
          <Select
            value={statusFilter}
            onValueChange={(v) => handleFilterChange("status", v)}
          >
            <SelectTrigger className="w-full sm:w-[170px]">
              <SelectValue placeholder="Todos los estados" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="PENDING">Pendientes</SelectItem>
              <SelectItem value="APPROVED">Aprobados</SelectItem>
              <SelectItem value="REJECTED">Rechazados</SelectItem>
              <SelectItem value="todos">Todos</SelectItem>
            </SelectContent>
          </Select>

          {/* Correo de confirmación (estado del envío masivo) */}
          <Select
            value={notificationFilter}
            onValueChange={(v) => {
              setPage(1);
              setNotificationFilter(v);
            }}
          >
            <SelectTrigger className="w-full sm:w-[170px]">
              <Mail className="size-4 mr-1 text-muted-foreground" />
              <SelectValue placeholder="Correo: todos" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Correo: todos</SelectItem>
              <SelectItem value="pendiente-envio">Pendiente de envío</SelectItem>
              <SelectItem value="enviado">Enviado</SelectItem>
              <SelectItem value="error">Error</SelectItem>
              <SelectItem value="sin-correo">Sin correo</SelectItem>
            </SelectContent>
          </Select>

          {/* ── INDICADOR DE CORREOS (Enviados / Fallidos / Pendientes):
              conteos server-side del evento seleccionado; cada chip aplica
              su filtro y «Reintentar fallidos» reenvía SOLO los ERROR por
              la cola anti-límite de Resend (los ENVIADO jamás se repiten). */}
          {eventFilter !== "all" && notifCounts && (
            <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
              <Badge
                variant="outline"
                className="cursor-pointer bg-emerald-50 text-emerald-700 border-emerald-200 text-xs whitespace-nowrap"
                onClick={() => {
                  setPage(1);
                  setNotificationFilter(
                    notificationFilter === "enviado" ? "all" : "enviado"
                  );
                }}
                title="Correos enviados con éxito — clic para verlos"
              >
                <MailCheck className="size-3 mr-1" />
                Enviados: {notifCounts.enviados}
              </Badge>
              <Badge
                variant="outline"
                className={cn(
                  "cursor-pointer text-xs whitespace-nowrap",
                  notifCounts.fallidos > 0
                    ? "bg-red-50 text-red-700 border-red-300 animate-pulse"
                    : "bg-gray-50 text-gray-500 border-gray-200"
                )}
                onClick={() => {
                  setPage(1);
                  setNotificationFilter(
                    notificationFilter === "error" ? "all" : "error"
                  );
                }}
                title="Envíos con ERROR — clic para verlos; usa «Reintentar fallidos» para reenviarlos"
              >
                <MailX className="size-3 mr-1" />
                Fallidos: {notifCounts.fallidos}
              </Badge>
              <Badge
                variant="outline"
                className="cursor-pointer bg-blue-50 text-blue-700 border-blue-200 text-xs whitespace-nowrap"
                onClick={() => {
                  setPage(1);
                  setNotificationFilter(
                    notificationFilter === "pendiente-envio" ? "all" : "pendiente-envio"
                  );
                }}
                title="Pendientes de recibir el correo — clic para verlos"
              >
                <Mail className="size-3 mr-1" />
                Pendientes: {notifCounts.pendientes}
              </Badge>
              <Button
                size="sm"
                variant="outline"
                className="border-red-200 text-red-600 hover:bg-red-50 text-xs h-7"
                onClick={retryFailedEmails}
                disabled={mailSending || notifCounts.fallidos === 0}
                title={
                  notifCounts.fallidos === 0
                    ? "No hay envíos fallidos que reintentar"
                    : "Reenvía SOLO los correos en ERROR (los enviados no se repiten)"
                }
              >
                {mailSending ? (
                  <VbrLoader className="size-3 mr-1" />
                ) : (
                  <Send className="size-3 mr-1" />
                )}
                Reintentar fallidos
              </Button>
            </div>
          )}

          {/* Category Filter */}
          {categories.length > 0 && (
            <Select
              value={categoryFilter}
              onValueChange={(v) => handleFilterChange("category", v)}
            >
              <SelectTrigger className="w-full sm:w-[170px]">
                <SelectValue placeholder="Todas las categorías" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    {cat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Talla Filter — tallas de franela/prenda del EVENTO seleccionado
              (Módulo 6 · Kit): configuradas por el organizador + las tallas
              realmente presentes en sus inscripciones (incluidas las legadas
              SS/XXL/XXXL), cada una con su CONTEO — producción de kits a la
              vista. La exportación Excel respeta el mismo filtro. */}
          {eventFilter !== "all" &&
            (() => {
              const selectedEvent = events.find((e) => e.id === eventFilter);
              const configured = parseShirtSizesEnabled(
                selectedEvent?.shirtSizesEnabled || ""
              );
              const valores = new Set<string>(configured);
              for (const tc of tallaCounts) if (tc.talla) valores.add(tc.talla);
              const opciones = sortShirtSizeValues([...valores]);
              return (
                <Select
                  value={tallaFilter}
                  onValueChange={(v) => handleFilterChange("talla", v)}
                >
                  <SelectTrigger className="w-full sm:w-[170px]">
                    <Shirt className="size-4 mr-1 text-muted-foreground" />
                    <SelectValue placeholder="Talla: todas" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Talla: todas</SelectItem>
                    {opciones.map((t) => (
                      <SelectItem key={t} value={t}>
                        {t} ({tallaCounts.find((c) => c.talla === t)?.count ?? 0})
                      </SelectItem>
                    ))}
                    <SelectItem value="__sin_talla__">Sin talla</SelectItem>
                  </SelectContent>
                </Select>
              );
            })()}

          {/* Modalidad Filter — pestañas de distancia del evento (≥ 2):
              sincronizadas con lo que el organizador crea/edita en el panel */}
          {eventFilter !== "all" && eventDistances.length >= 2 && (
            <Select
              value={distanceFilter}
              onValueChange={(v) => handleFilterChange("distance", v)}
            >
              <SelectTrigger className="w-full sm:w-[190px]">
                <SelectValue placeholder="Todas las modalidades" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las modalidades</SelectItem>
                {eventDistances.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.label}
                    {d.modalidad && d.modalidad !== d.label ? ` · ${d.modalidad}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Orden por modalidad — disponible cuando hay modalidades */}
          {eventFilter !== "all" && eventDistances.length >= 2 && (
            <Select
              value={sortOrder}
              onValueChange={(v) => handleFilterChange("sort", v)}
            >
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="Orden" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="recientes">Más recientes</SelectItem>
                <SelectItem value="modalidad">Por modalidad (A-Z)</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 mt-3">
          <div className="flex items-center gap-3 flex-wrap">
            <p className="text-xs text-muted-foreground">
              {total} {total === 1 ? "resultado" : "resultados"} encontrados
            </p>
            {/* Selección rápida: los SIGUIENTES 50 pendientes de correo
                del evento filtrado (lotes de 50 para el envío controlado) */}
            {eventFilter !== "all" && (
              <Button
                size="sm"
                variant="outline"
                className="border-blue-300 text-blue-700 hover:bg-blue-50"
                onClick={selectNext50Pending}
                title="Marca las siguientes 50 inscripciones que aún no recibieron el correo de confirmación"
              >
                <MailCheck className="size-4 mr-1" />
                Seleccionar los siguientes 50 pendientes de correo
              </Button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <Button
              size="sm"
              variant="outline"
              className="border-red-300 text-red-600 hover:bg-red-100"
              onClick={openBatchDialog}
            >
              <Trash2 className="size-4" />
              Eliminar por lotes
            </Button>
            {statusFilter !== "todos" && (
              <button
                type="button"
                onClick={() => setStatusFilter("todos")}
                className="text-xs text-muted-foreground underline hover:text-foreground"
              >
                Ver todos los estados
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Barra de acciones masivas */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-red-200 bg-red-50/70 px-4 py-3">
          <span className="text-sm font-semibold text-red-700">
            {selectedIds.size} seleccionada{selectedIds.size === 1 ? "" : "s"}
          </span>
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <Button
              size="sm"
              disabled={bulkWorking}
              onClick={() => runBulk("approve")}
              className="bg-emerald-600 text-white hover:bg-emerald-700 border-0"
            >
              {bulkWorking ? (
                <VbrLoader className="size-4" />
              ) : (
                <CheckCircle className="size-4" />
              )}
              Aprobar y asignar dorsales
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={bulkWorking || mailSending}
              className="border-blue-300 text-blue-600 hover:bg-blue-100"
              onClick={sendNotificationsToSelected}
              title="UN clic: envía el correo de confirmación a TODAS las seleccionadas de una sola vez (bloques pequeños con pausa anti límite de Resend). Si una cuenta fue creada sin contraseña, el correo incluye el enlace para activarla. Quien ya lo recibió no lo recibe de nuevo."
            >
              {mailSending ? (
                <VbrLoader className="size-4" />
              ) : (
                <Send className="size-4" />
              )}
              Enviar notificaciones ({selectedIds.size})
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={bulkWorking}
              className="border-red-300 text-red-600 hover:bg-red-100"
              onClick={() => openRejectDialog(Array.from(selectedIds))}
            >
              <XCircle className="size-4" />
              Rechazar con motivo
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={bulkWorking}
              className="border-red-300 text-red-600 hover:bg-red-100"
              onClick={() => setBulkDeleteOpen(true)}
            >
              <Trash2 className="size-4" />
              Eliminar seleccionadas
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={bulkWorking}
              className="border-gray-300 text-gray-600 hover:bg-gray-100"
              onClick={() => {
                setSelectedIds(new Set());
              }}
            >
              <X className="size-4" />
              Deseleccionar
            </Button>
          </div>
        </div>
      )}

      {/* Progreso del envío de correos (lote en curso) */}
      {mailProgress && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <Loader2 className="size-4 animate-spin text-blue-600" />
            <span className="text-sm text-blue-900 font-medium">
              Enviando correos… {mailProgress.done}/{mailProgress.total}
            </span>
            <span className="text-xs text-blue-700">
              {mailProgress.sent} enviados{mailProgress.failed ? ` · ${mailProgress.failed} con error` : ""} · bloques de 5 · pausa 0,9 s entre envíos
            </span>
            <Button
              size="sm"
              variant="outline"
              className="ml-auto border-blue-300 text-blue-700 hover:bg-blue-100"
              onClick={() => {
                mailCancelRef.current = true;
              }}
            >
              Cancelar el resto del lote
            </Button>
          </div>
          <div className="mt-2 h-2 rounded-full bg-blue-100 overflow-hidden">
            <div
              className="h-full bg-blue-600 transition-all"
              style={{ width: `${mailProgress.total ? Math.round((mailProgress.done / mailProgress.total) * 100) : 0}%` }}
            />
          </div>
        </div>
      )}

      {/* Resumen FINAL del envío masivo (persistente hasta cerrarlo): cuántos
          correos salieron bien, cuántos ya estaban enviados y el DETALLE de
          cada fallo — los fallos nunca bloquearon al resto del lote. */}
      {!mailSending && mailSummary && (
        <div
          className={cn(
            "rounded-xl border px-4 py-3 space-y-2",
            mailSummary.failed > 0
              ? "border-amber-300 bg-amber-50"
              : "border-emerald-200 bg-emerald-50"
          )}
        >
          <div className="flex flex-wrap items-center gap-2">
            {mailSummary.failed > 0 ? (
              <MailX className="size-4 text-amber-600" />
            ) : (
              <MailCheck className="size-4 text-emerald-600" />
            )}
            <span
              className={cn(
                "text-sm font-semibold",
                mailSummary.failed > 0 ? "text-amber-800" : "text-emerald-800"
              )}
            >
              Resumen del envío: {mailSummary.sent} enviado
              {mailSummary.sent === 1 ? "" : "s"} con éxito
              {mailSummary.skippedAlreadySent
                ? ` · ${mailSummary.skippedAlreadySent} ya tenía(n) el correo (omitidos)`
                : ""}
              {mailSummary.failed ? ` · ${mailSummary.failed} fallaron` : ""}
              {mailSummary.canceled
                ? " · lote cancelado a mitad (el resto quedó pendiente)"
                : ""}
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto size-7 p-0"
              aria-label="Cerrar resumen del envío"
              onClick={() => setMailSummary(null)}
            >
              <X className="size-4" />
            </Button>
          </div>
          {mailSummary.failed > 0 && (
            <ul className="space-y-1 max-h-40 overflow-y-auto vbr-scroll">
              {mailSummary.errors.map((e) => (
                <li
                  key={e.id}
                  className="text-xs text-amber-900 bg-amber-100/70 border border-amber-200 rounded px-2 py-1"
                >
                  <span className="font-semibold">
                    {e.name || "Inscripción"}{" "}
                    <span className="font-mono text-[10px] text-amber-700">
                      (#{e.id.slice(-6)})
                    </span>
                  </span>
                  {": "}
                  {e.error}
                </li>
              ))}
            </ul>
          )}
          {mailSummary.failed > 0 && (
            <p className="text-[11px] text-amber-700">
              Los que fallaron quedaron con estado «Error» en la columna Correo:
              desmárcalos, vuelve a «Seleccionar los siguientes 50 pendientes de
              correo» y reenvía — quien ya recibió el correo NO lo recibe de
              nuevo.
            </p>
          )}
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl border shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-14 w-full" />
            ))}
          </div>
        ) : (
          <>
            <div className="vbr-scroll overflow-x-auto max-h-[75vh] overflow-y-auto" tabIndex={0} role="region" aria-label="Tabla de inscripciones — área con scroll lateral e inferior">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs w-10">
                      <input
                        type="checkbox"
                        aria-label="Seleccionar inscripciones de la página"
                        checked={
                          selectableIds.length > 0 &&
                          selectableIds.every((id) => selectedIds.has(id))
                        }
                        onChange={toggleSelectAll}
                        disabled={selectableIds.length === 0}
                        className="size-4 accent-red-600"
                      />
                    </TableHead>
                    <TableHead className="text-xs w-12">Dorsal</TableHead>
                    <TableHead className="text-xs">Nombre</TableHead>
                    <TableHead className="text-xs hidden md:table-cell">
                      Cédula
                    </TableHead>
                    <TableHead className="text-xs hidden lg:table-cell">
                      Categoría
                    </TableHead>
                    <TableHead className="text-xs hidden lg:table-cell">
                      Evento
                    </TableHead>
                    <TableHead className="text-xs hidden xl:table-cell">
                      Pago
                    </TableHead>
                    <TableHead className="text-xs">Estado</TableHead>
                    <TableHead className="text-xs">Correo</TableHead>
                    <TableHead className="text-xs text-right">
                      Acciones
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {registrations.length === 0 ? (
                    <TableRow>
                      <TableCell
                        colSpan={10}
                        className="text-center py-12 text-muted-foreground"
                      >
                        No se encontraron inscripciones
                      </TableCell>
                    </TableRow>
                  ) : (
                    registrations.map((reg) => {
                      const normStatus = normalizeStatus(reg.status);
                      const isSelected = selectedIds.has(reg.id);
                      return (
                        <TableRow
                          key={reg.id}
                          className={cn(isSelected && "bg-red-50/50")}
                        >
                          <TableCell>
                            <input
                              type="checkbox"
                              aria-label={`Seleccionar inscripción de ${getRunnerName(reg)}`}
                              checked={isSelected}
                              onChange={() => toggleSelect(reg.id)}
                              className="size-4 accent-red-600"
                            />
                          </TableCell>
                          <TableCell className="font-mono text-sm font-bold text-muted-foreground">
                            {bibEditing === reg.id ? (
                              <div className="flex items-center gap-1">
                                <Input
                                  type="number"
                                  min={1}
                                  autoFocus
                                  value={bibDraft}
                                  onChange={(e) => setBibDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      saveManualBib(reg);
                                    }
                                    if (e.key === "Escape") setBibEditing(null);
                                  }}
                                  className="h-7 w-16 text-sm font-mono"
                                  aria-label={`Dorsal manual de ${getRunnerName(reg)}`}
                                />
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 text-emerald-600 hover:text-emerald-700"
                                  onClick={() => saveManualBib(reg)}
                                  disabled={bibSaving === reg.id}
                                  aria-label="Guardar dorsal"
                                  title="Guardar (Enter)"
                                >
                                  {bibSaving === reg.id ? (
                                    <VbrLoader className="size-4" />
                                  ) : (
                                    <CheckCircle className="size-4" />
                                  )}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 text-muted-foreground hover:text-red-600"
                                  onClick={() => setBibEditing(null)}
                                  aria-label="Cancelar edición del dorsal"
                                  title="Cancelar (Esc)"
                                >
                                  <X className="size-4" />
                                </Button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setBibEditing(reg.id);
                                  setBibDraft(
                                    reg.bibNumber != null ? String(reg.bibNumber) : ""
                                  );
                                }}
                                className="inline-flex items-center gap-1 rounded hover:text-red-600 transition-colors"
                                title="Clic para asignar o reservar un dorsal manual (ej. número bajo para un corredor destacado). En pendiente queda RESERVADO y al aprobar se CONFIRMA; el servidor rechaza números ya tomados. Vacío = liberar."
                              >
                                {reg.bibNumber || "—"}
                                <Pencil className="size-3 opacity-40" />
                                {normStatus === "APPROVED" &&
                                reg.bibNumber == null ? (
                                  <span
                                    className="ml-1 inline-flex items-center rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800"
                                    title="Aprobada SIN dorsal: su categoría no resolvió lote o está lleno (el correo salió «En asignacion»). Re-aprueba tras corregir el lote o fija un dorsal manual."
                                  >
                                    En asignación
                                  </span>
                                ) : null}
                              </button>
                            )}
                          </TableCell>
                          <TableCell>
                            <div>
                              <p className="font-medium text-sm">
                                {getRunnerName(reg)}
                              </p>
                              <p className="text-xs text-muted-foreground md:hidden">
                                {getRunnerCedula(reg)}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell className="hidden md:table-cell text-sm">
                            {getRunnerCedula(reg)}
                          </TableCell>
                          <TableCell className="hidden lg:table-cell">
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge variant="secondary" className="text-xs">
                                {reg.category?.name || "—"}
                              </Badge>
                              {/* Modalidad/distancia de la inscripción (pestaña
                                  congelada al inscribirse): visible y filtrable */}
                              {(() => {
                                const lbl =
                                  reg.distanceLabel ||
                                  eventDistances.find((d) => d.id === reg.distanceId)?.label ||
                                  "";
                                return lbl ? (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] border-blue-200 bg-blue-50 text-blue-700"
                                  >
                                    {lbl}
                                  </Badge>
                                ) : null;
                              })()}
                              {/* Discapacidad (Task B): insignia visible en la lista;
                                  la fecha de nacimiento del atleta es la real */}
                              {reg.discapacidad && (
                                <Badge
                                  className="bg-purple-600 text-[10px] text-white hover:bg-purple-600"
                                  title="Persona con discapacidad — categoría Discapacidad de su distancia"
                                >
                                  <Accessibility className="mr-1 size-3" /> Discapacidad
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="hidden lg:table-cell text-sm text-muted-foreground max-w-[150px] truncate">
                            {reg.event?.title || "—"}
                          </TableCell>
                          <TableCell className="hidden xl:table-cell text-sm">
                            <div className="flex flex-col">
                              <span>{reg.paymentMethod || "—"}</span>
                              {(reg as { paymentBank?: string }).paymentBank && (
                                <span className="text-[10px] text-muted-foreground">
                                  <Landmark className="inline size-3 mr-0.5" />
                                  {(reg as { paymentBank?: string }).paymentBank}
                                </span>
                              )}
                              {reg.paymentRef && (
                                <span className="text-[10px] text-muted-foreground font-mono">
                                  ref {reg.paymentRef}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col gap-1">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-xs whitespace-nowrap",
                                  statusColors[normStatus] ||
                                    statusColors[reg.status] ||
                                    ""
                                )}
                              >
                                {statusLabels[normStatus] ||
                                  statusLabels[reg.status] ||
                                  reg.status}
                              </Badge>
                              {reg.bibNumber && reg.bibBoxLabel ? (
                                <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                                  <KeyRound className="inline size-3 mr-0.5" />
                                  {reg.bibBoxLabel}
                                </span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell>
                            {(() => {
                              const st = String(
                                reg.notificationStatus || "PENDIENTE"
                              ).toUpperCase();
                              if (st === "ENVIADO") {
                                return (
                                  <div className="flex flex-col gap-0.5">
                                    <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] whitespace-nowrap">
                                      <MailCheck className="size-3 mr-1" />
                                      Enviado
                                    </Badge>
                                    {reg.notificationSentAt && (
                                      <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                                        {new Date(
                                          reg.notificationSentAt
                                        ).toLocaleString("es-VE", {
                                          day: "2-digit",
                                          month: "2-digit",
                                          hour: "2-digit",
                                          minute: "2-digit",
                                        })}
                                      </span>
                                    )}
                                  </div>
                                );
                              }
                              if (st === "ERROR") {
                                return (
                                  <Badge
                                    className="bg-amber-100 text-amber-800 border border-amber-300 text-[10px] whitespace-nowrap cursor-help"
                                    title={
                                      reg.notificationError ||
                                      "No se pudo enviar el correo"
                                    }
                                  >
                                    <MailX className="size-3 mr-1" />
                                    Error
                                  </Badge>
                                );
                              }
                              if (st === "SIN_CORREO") {
                                return (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] text-muted-foreground whitespace-nowrap"
                                    title="El atleta no tiene correo en el registro"
                                  >
                                    Sin correo
                                  </Badge>
                                );
                              }
                              return (
                                <Badge
                                  variant="outline"
                                  className="bg-blue-50 text-blue-700 border border-blue-200 text-[10px] whitespace-nowrap"
                                  title="Pendiente de recibir el correo de confirmación"
                                >
                                  <Mail className="size-3 mr-1" />
                                  Pendiente
                                </Badge>
                              );
                            })()}
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-1">
                              {normStatus === "PENDING" && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-8 text-muted-foreground hover:text-emerald-600"
                                    onClick={() =>
                                      handleStatusUpdate(reg.id, "APPROVED")
                                    }
                                    disabled={updating === reg.id}
                                    aria-label="Aprobar inscripción y asignar dorsal"
                                    title="Aprobar (asigna dorsal + caja)"
                                  >
                                    {updating === reg.id ? (
                                      <VbrLoader className="size-4" />
                                    ) : (
                                      <CheckCircle className="size-4" />
                                    )}
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-8 text-muted-foreground hover:text-red-600"
                                    onClick={() => openRejectDialog([reg.id])}
                                    disabled={updating === reg.id}
                                    aria-label="Rechazar inscripción con motivo"
                                    title="Rechazar (motivo obligatorio)"
                                  >
                                    <XCircle className="size-4" />
                                  </Button>
                                </>
                              )}
                              {/* Reversibilidad: Aprobado/Rechazado → Pendiente
                                  (libera el dorsal; sin correo) */}
                              {(normStatus === "APPROVED" ||
                                normStatus === "REJECTED") && (
                                <RevertPendingAction
                                  runnerName={getRunnerName(reg)}
                                  bibNumber={reg.bibNumber}
                                  working={updating === reg.id}
                                  onConfirm={() =>
                                    handleStatusUpdate(reg.id, "PENDING")
                                  }
                                  trigger={
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="size-8 text-muted-foreground hover:text-amber-600"
                                      disabled={updating === reg.id}
                                      aria-label="Devolver inscripción a Pendiente (libera el dorsal)"
                                      title="Devolver a Pendiente (libera el dorsal)"
                                    >
                                      {updating === reg.id ? (
                                        <VbrLoader className="size-4" />
                                      ) : (
                                        <Undo2 className="size-4" />
                                      )}
                                    </Button>
                                  }
                                />
                              )}
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-8 text-muted-foreground hover:text-blue-600"
                                onClick={() => handleViewDetail(reg)}
                                aria-label="Ver detalle"
                              >
                                <Eye className="size-4" />
                              </Button>
                              {(() => {
                                const waUrl = waApprovalUrlFor(reg);
                                return waUrl ? (
                                  <a
                                    href={waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Notificar por WhatsApp (dorsal + caja)"
                                    aria-label="Notificar al corredor por WhatsApp"
                                  >
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="size-8 text-emerald-600 hover:bg-emerald-50"
                                    >
                                      <MessageCircle className="size-4" />
                                    </Button>
                                  </a>
                                ) : null;
                              })()}
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-8 text-muted-foreground hover:text-red-600"
                                    disabled={deleting === reg.id}
                                    aria-label="Eliminar inscripción"
                                  >
                                    {deleting === reg.id ? (
                                      <VbrLoader className="size-4" />
                                    ) : (
                                      <Trash2 className="size-4" />
                                    )}
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>
                                      ¿Eliminar inscripción?
                                    </AlertDialogTitle>
                                    <AlertDialogDescription>
                                      Se eliminará permanentemente el registro
                                      de <strong>{getRunnerName(reg)}</strong>
                                      {reg.bibNumber
                                        ? ` (dorsal #${reg.bibNumber})`
                                        : ""}. Esta acción no se puede
                                      deshacer.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel>
                                      Cancelar
                                    </AlertDialogCancel>
                                    <AlertDialogAction
                                      className="bg-red-600 text-white hover:bg-red-700"
                                      onClick={() => handleDelete(reg.id)}
                                    >
                                      Eliminar
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t px-4 py-3">
                <p className="text-sm text-muted-foreground">
                  Página {page} de {totalPages}
                </p>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-8"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Página anterior"
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-8"
                    disabled={page >= totalPages}
                    onClick={() =>
                      setPage((p) => Math.min(totalPages, p + 1))
                    }
                    aria-label="Página siguiente"
                  >
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* MAPA DE OCUPACIÓN DE DORSALES del evento seleccionado — DEBAJO de la
          tabla de corredores y COLAPSABLE (cerrado por defecto para no ocupar
          espacio vertical): los mismos tramos correlativos que configura el
          generador de categorías; cada tramo (Desde–Hasta) es exclusivo de su
          categoría y muestra su caja física de entrega y ocupación real
          (asignados al aprobar, reservados manualmente y libres).
          Informativo: nunca bloquea la gestión. */}
      {eventFilter !== "all" && bibTramos.length > 0 && (
        <div className="rounded-xl border shadow-sm bg-white">
          <button
            type="button"
            onClick={() => setBibMapOpen((v) => !v)}
            className="w-full flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/30 transition-colors"
            aria-expanded={bibMapOpen}
            title={bibMapOpen ? "Ocultar la disposición de los dorsales" : "Ver la disposición de los dorsales (tramos, cajas y ocupación)"}
          >
            <span className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <ChevronDown
                className={cn(
                  "size-4 text-muted-foreground transition-transform",
                  !bibMapOpen && "-rotate-90"
                )}
              />
              Disposición de los dorsales{bibMapEvent ? ` · ${bibMapEvent.title}` : ""}
              <Badge variant="outline" className="text-[10px] text-muted-foreground">
                {bibTramos.length} tramo{bibTramos.length === 1 ? "" : "s"}
              </Badge>
            </span>
            <span className="text-[11px] text-muted-foreground">
              {bibMapOpen
                ? "Cada tramo es exclusivo de su categoría · la caja física se comparte entre tramos consecutivos · el número real se asigna al aprobar"
                : "Toca para consultar tramos, cajas y ocupación"}
            </span>
          </button>
          {bibMapOpen && (
            <div className="px-4 pb-4 space-y-2">
              {bibMapCuts.length === 0 && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1">
                  Sin cortes definidos en este evento: las cajas se numeran por el tamaño de bloque (Caja 1, Caja 2…). Defínelas en el editor del evento (Módulo generador de categorías → Cortes de caja) para controlar el rango exacto de cada una.
                </p>
              )}
              <div className="flex flex-col gap-1.5">
                {bibTramos.map((t) => {
                  const pct =
                    t.used != null && t.size > 0
                      ? Math.round((t.used / t.size) * 100)
                      : null;
                  const assigned =
                    t.used != null && t.reservedCount != null
                      ? t.used - t.reservedCount
                      : null;
                  const free = t.used != null ? t.size - t.used : null;
                  return (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border bg-muted/20 px-3 py-1.5 text-xs"
                    >
                      <span className="font-mono font-bold text-foreground">
                        {t.start}–{t.end}
                      </span>
                      {t.distanceLabel && (
                        <span className="text-[10px] font-semibold text-sky-800 bg-sky-50 border border-sky-200 rounded px-1.5 py-0.5">
                          {t.distanceLabel}
                        </span>
                      )}
                      <span className="font-medium text-foreground min-w-[120px]">
                        {t.name}
                      </span>
                      <span className="text-[11px] font-medium text-orange-700 bg-orange-50 border border-orange-200 rounded px-1.5 py-0.5">
                        {t.caja}
                      </span>
                      {pct != null && assigned != null && t.reservedCount != null ? (
                        <div className="flex items-center gap-2 ml-auto min-w-[180px]">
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
                            {assigned} asignados · {t.reservedCount} reservados ·{" "}
                            {free} libres
                          </span>
                        </div>
                      ) : (
                        <span className="text-[10px] text-muted-foreground ml-auto">
                          Cargando ocupación…
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
        </>
      ) : (
        /* ══════════════════════════════════════════════════════ */
        /* BANDEJA: PAGOS SIN FICHA / CONCILIACIÓN BANCARIA        */
        /* ══════════════════════════════════════════════════════ */
        <div className="space-y-4">
          {/* Formulario rápido de registro de pago */}
          <div className="bg-white rounded-xl border shadow-sm p-4 space-y-4">
            <div className="flex items-center gap-2">
              <div className="flex size-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <Landmark className="size-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold">Registrar pago detectado en el banco</h2>
                <p className="text-xs text-muted-foreground">
                  Anota en segundos transferencias o pagos móviles de personas que aún no llenan el
                  formulario — no consumen dorsales. Si luego llega una inscripción con esa referencia, se
                  concilia sola.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Evento</Label>
                <Select
                  value={payForm.eventId || "ninguno"}
                  onValueChange={(v) =>
                    setPayForm((f) => ({ ...f, eventId: v === "ninguno" ? "" : v }))
                  }
                >
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue placeholder="Sin evento" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ninguno">Sin evento específico</SelectItem>
                    {events.map((ev) => (
                      <SelectItem key={ev.id} value={ev.id}>
                        {ev.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Método</Label>
                <Select
                  value={payForm.method}
                  onValueChange={(v) => setPayForm((f) => ({ ...f, method: v }))}
                >
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(PAYMENT_METHOD_LABELS).map(([id, label]) => (
                      <SelectItem key={id} value={id}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Referencia *</Label>
                <Input
                  value={payForm.reference}
                  onChange={(e) =>
                    setPayForm((f) => ({ ...f, reference: e.target.value }))
                  }
                  placeholder="Ej. 00881234"
                  className="h-8 text-sm font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">Monto</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={payForm.amount}
                    onChange={(e) =>
                      setPayForm((f) => ({ ...f, amount: e.target.value }))
                    }
                    placeholder="0.00"
                    className="h-8 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Moneda</Label>
                  <Select
                    value={payForm.currency}
                    onValueChange={(v) =>
                      setPayForm((f) => ({ ...f, currency: v }))
                    }
                  >
                    <SelectTrigger className="h-8 text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Bs">Bs</SelectItem>
                      <SelectItem value="USD">USD</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1 md:col-span-2">
                <Label className="text-xs">Titular / teléfono</Label>
                <Input
                  value={payForm.payerName}
                  onChange={(e) =>
                    setPayForm((f) => ({ ...f, payerName: e.target.value }))
                  }
                  placeholder="Nombre del que pagó"
                  className="h-8 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Teléfono</Label>
                <Input
                  value={payForm.payerPhone}
                  onChange={(e) =>
                    setPayForm((f) => ({ ...f, payerPhone: e.target.value }))
                  }
                  placeholder="0412-1234567"
                  className="h-8 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Banco</Label>
                <Input
                  value={payForm.bankName}
                  onChange={(e) =>
                    setPayForm((f) => ({ ...f, bankName: e.target.value }))
                  }
                  placeholder="Ej. Banesco"
                  className="h-8 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button
                size="sm"
                onClick={handleSavePayment}
                disabled={paySaving}
                className="gradient-primary text-white border-0"
              >
                {paySaving ? (
                  <VbrLoader className="size-4" />
                ) : (
                  <Landmark className="size-4" />
                )}
                Registrar pago sin ficha
              </Button>
            </div>
          </div>

          {/* Lista de pagos */}
          <div className="bg-white rounded-xl border shadow-sm overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
              <div className="flex items-center gap-2 text-xs">
                {["UNMATCHED", "MATCHED", "IGNORED", "todos"].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setPaymentsFilter(f)}
                    className={cn(
                      "px-2 py-1 rounded-md font-medium transition-colors",
                      paymentsFilter === f
                        ? "bg-red-50 text-red-600"
                        : "text-muted-foreground hover:bg-gray-50"
                    )}
                  >
                    {f === "UNMATCHED"
                      ? "Sin conciliar"
                      : f === "MATCHED"
                      ? "Conciliados"
                      : f === "IGNORED"
                      ? "Ignorados"
                      : "Todos"}
                  </button>
                ))}
              </div>
            </div>
            {paymentsLoading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : payments.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                No hay pagos en esta bandeja
              </div>
            ) : (
              <div className="divide-y">
                {payments.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-col md:flex-row md:items-center gap-2 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold">
                          {p.reference || "—"}
                        </span>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px]",
                            p.status === "UNMATCHED" &&
                              "bg-amber-100 text-amber-700 border-amber-200",
                            p.status === "MATCHED" &&
                              "bg-emerald-100 text-emerald-700 border-emerald-200",
                            p.status === "IGNORED" &&
                              "bg-gray-100 text-gray-500 border-gray-200"
                          )}
                        >
                          {p.status === "UNMATCHED"
                            ? "Sin conciliar"
                            : p.status === "MATCHED"
                            ? "Conciliado"
                            : "Ignorado"}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {PAYMENT_METHOD_LABELS[p.method] || p.method}
                          {p.bankName ? ` · ${p.bankName}` : ""}
                        </span>
                        {p.eventTitle && (
                          <span className="text-xs text-muted-foreground">
                            · {p.eventTitle}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 truncate">
                        {p.payerName || "Titular desconocido"}
                        {p.payerPhone ? ` · ${p.payerPhone}` : ""}
                        {p.notes ? ` · ${p.notes}` : ""}
                        {` · ${formatDate(p.createdAt)}`}
                      </p>
                      {p.status === "MATCHED" && p.matchedRegistration && (
                        <p className="text-xs text-emerald-700 mt-0.5">
                          Inscripción: {p.matchedRegistration.firstName}{" "}
                          {p.matchedRegistration.lastName} (
                          {p.matchedRegistration.idNumber}) —{" "}
                          {statusLabels[normalizeStatus(p.matchedRegistration.status)] ||
                            p.matchedRegistration.status}
                          {p.matchedRegistration.bibNumber
                            ? ` · Dorsal #${p.matchedRegistration.bibNumber}`
                            : ""}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {p.amount > 0 && (
                        <span className="text-sm font-semibold whitespace-nowrap">
                          {p.amount.toLocaleString("es-VE", {
                            minimumFractionDigits: 2,
                          })}{" "}
                          {p.currency}
                        </span>
                      )}
                      {p.status === "MATCHED" &&
                        p.matchedRegistration &&
                        normalizeStatus(p.matchedRegistration.status) ===
                          "PENDING" && (
                          <Button
                            size="sm"
                            className="bg-emerald-600 text-white hover:bg-emerald-700 border-0"
                            disabled={approvingMatch === p.id || updating === p.matchedRegistrationId}
                            onClick={() => handleApproveMatched(p)}
                            title="Aprobar inscripción conciliada (asigna dorsal + caja)"
                          >
                            {approvingMatch === p.id ? (
                              <VbrLoader className="size-4" />
                            ) : (
                              <Zap className="size-4" />
                            )}
                            Aprobar + dorsal
                          </Button>
                        )}
                      {p.status === "UNMATCHED" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleIgnorePayment(p.id)}
                          title="Marcar como ignorado"
                        >
                          <Ban className="size-4" />
                        </Button>
                      )}
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-red-600 hover:bg-red-50"
                            aria-label="Eliminar pago"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>¿Eliminar pago?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Se eliminará el registro de conciliación{" "}
                              <strong>{p.reference || p.payerName}</strong>.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction
                              className="bg-red-600 text-white hover:bg-red-700"
                              onClick={() => handleDeletePayment(p.id)}
                            >
                              Eliminar
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dialog: rechazo con motivo obligatorio */}
      <Dialog
        open={rejectDialogOpen}
        onOpenChange={(open) => {
          if (!open) setRejectDialogOpen(false);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Rechazar inscripción</DialogTitle>
            <DialogDescription>
              {rejectTargetIds.length === 1
                ? "Indica el motivo del rechazo (obligatorio). El dorsal asignado se libera y el corredor recibe un correo con este motivo y los pasos para corregir o volver a reportar su pago."
                : `Vas a rechazar ${rejectTargetIds.length} inscripciones. Indica el motivo (obligatorio). Cada corredor con correo recibirá un email con el motivo y los pasos para corregir su pago.`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            {/* Liberación de cupo: al rechazar (o eliminar) la inscripción
                deja de contar contra el cupo del evento en el servidor —
                el espacio queda disponible de inmediato para otros. */}
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
              <Undo2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
              <p className="text-xs text-emerald-800">
                <strong>Cupo liberado automáticamente:</strong> al rechazar,
                la inscripción deja de contar contra el cupo máximo del evento
                (aprobadas + pendientes) en el servidor — el espacio queda
                disponible de inmediato.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rejectReason">Motivo del rechazo *</Label>
              <Input
                id="rejectReason"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Ej. Comprobante ilegible / pago no localizado"
                autoFocus
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setRejectDialogOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                className="bg-red-600 text-white hover:bg-red-700 border-0"
                onClick={confirmReject}
              >
                <XCircle className="size-4" />
                Rechazar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog: ELIMINACIÓN POR LOTES según el estado del evento —
          Paso 1 elige el lote (con conteos reales del evento) y Paso 2 exige
          la confirmación explícita con la cantidad y el estado a borrar */}
      <Dialog
        open={batchOpen}
        onOpenChange={(open) => {
          if (!open && !batchWorking) setBatchOpen(false);
        }}
      >
        <DialogContent className="max-w-md">
          {batchStep === "choose" ? (
            <>
              <DialogHeader>
                <DialogTitle>Eliminar inscripciones por lotes</DialogTitle>
                <DialogDescription>
                  {eventFilter !== "all" ? (
                    <>
                      Lote de inscripciones del evento{" "}
                      <strong>{batchEventTitle}</strong>. Elige qué estado
                      quieres eliminar.
                    </>
                  ) : (
                    <>
                      El borrado por lotes se aplica a UN evento concreto para
                      no tocar inscripciones de otros eventos. Primero
                      selecciona un evento en el filtro de eventos.
                    </>
                  )}
                </DialogDescription>
              </DialogHeader>
              {eventFilter !== "all" && (
                <div className="space-y-2 py-2">
                  {batchCountsLoading ? (
                    <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
                      <VbrLoader className="size-4" />
                      Calculando lotes…
                    </div>
                  ) : batchCounts ? (
                    BATCH_SCOPES.map((s) => {
                      const n = batchCounts[s] ?? 0;
                      const disabled = n === 0;
                      return (
                        <button
                          key={s}
                          type="button"
                          disabled={disabled}
                          onClick={() => setBatchScope(s)}
                          className={cn(
                            "w-full flex items-center justify-between rounded-lg border px-3 py-2.5 text-sm transition-colors",
                            batchScope === s
                              ? "border-red-500 bg-red-50 text-red-700 font-semibold"
                              : "border-border bg-white hover:bg-muted/40 text-foreground",
                            disabled && "opacity-50 cursor-not-allowed"
                          )}
                        >
                          <span>{batchScopeLabels[s]}</span>
                          <Badge
                            variant="outline"
                            className={cn(
                              batchScope === s
                                ? "border-red-300 text-red-700"
                                : "text-muted-foreground"
                            )}
                          >
                            {n}
                          </Badge>
                        </button>
                      );
                    })
                  ) : (
                    <p className="py-2 text-sm text-destructive">
                      No se pudieron calcular los lotes. Cierra e intenta de
                      nuevo.
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    El borrado es permanente e irreversible. Los dorsales
                    asignados se liberan y los cupos vuelven a estar
                    disponibles. Nunca afecta inscripciones de otros eventos.
                  </p>
                </div>
              )}
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setBatchOpen(false)}>
                  Cancelar
                </Button>
                <Button
                  className="bg-red-600 text-white hover:bg-red-700 border-0"
                  disabled={
                    eventFilter === "all" ||
                    !batchScope ||
                    batchCountsLoading ||
                    !batchCounts ||
                    (batchCounts[batchScope] ?? 0) === 0
                  }
                  onClick={() => setBatchStep("confirm")}
                >
                  <Trash2 className="size-4" />
                  Continuar
                </Button>
              </div>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>
                  {(() => {
                    const n = batchCounts?.[batchScope as BatchScope] ?? 0;
                    const lote =
                      batchScope !== "ALL"
                        ? ` ${batchScopeLabels[batchScope as BatchScope].toLowerCase()}`
                        : "";
                    return `¿Estás seguro que quieres eliminar ${n} ${
                      n === 1 ? "inscripción" : "inscripciones"
                    }${lote}?`;
                  })()}
                </DialogTitle>
                <DialogDescription>
                  {(() => {
                    const n = batchCounts?.[batchScope as BatchScope] ?? 0;
                    const scopeDesc =
                      batchScope === "ALL"
                        ? "— TODAS las inscripciones del evento"
                        : `con estado «${batchScopeLabels[batchScope as BatchScope]}» del evento`;
                    return (
                      <>
                        {n === 1
                          ? "Se eliminará permanentemente"
                          : "Se eliminarán permanentemente"}{" "}
                        <strong>
                          {n} {n === 1 ? "inscripción" : "inscripciones"}
                        </strong>{" "}
                        {scopeDesc} <strong>{batchEventTitle}</strong>. Los
                        dorsales asignados se liberan y los cupos vuelven a
                        estar disponibles. Esta acción no se puede deshacer.
                      </>
                    );
                  })()}
                </DialogDescription>
              </DialogHeader>
              <div className="flex justify-end gap-2 py-2">
                <Button
                  variant="outline"
                  onClick={() => setBatchStep("choose")}
                  disabled={batchWorking}
                >
                  Cancelar
                </Button>
                <Button
                  className="bg-red-600 text-white hover:bg-red-700 border-0"
                  onClick={runBatchDelete}
                  disabled={batchWorking}
                >
                  {batchWorking ? (
                    <VbrLoader className="size-4" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                  Confirmar eliminación
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirmación del borrado de las inscripciones SELECCIONADAS:
          toda eliminación por lote exige confirmación explícita con la
          cantidad afectada y botones claros de Cancelar / Confirmar */}
      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              ¿Estás seguro que quieres eliminar {selectedIds.size}{" "}
              inscripción{selectedIds.size === 1 ? "" : "es"} seleccionada
              {selectedIds.size === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {selectedIds.size === 1
                ? "Se eliminará permanentemente la inscripción seleccionada."
                : `Se eliminarán permanentemente las ${selectedIds.size} inscripciones seleccionadas.`}{" "}
              Los dorsales asignados se liberan y los cupos vuelven a estar
              disponibles. Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkWorking}>
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={(e) => {
                e.preventDefault();
                setBulkDeleteOpen(false);
                runBulk("delete");
              }}
            >
              Confirmar eliminación
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Dialog: inscripción rápida en sitio / WhatsApp */}
      <Dialog open={quickOpen} onOpenChange={setQuickOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Inscripción rápida en sitio / WhatsApp</DialogTitle>
            <DialogDescription>
              Para atletas que pagan en la puerta o por WhatsApp: nace aprobada
              con dorsal y caja asignados al instante.
            </DialogDescription>
          </DialogHeader>

          {quickResult ? (
            <div className="space-y-4 py-2">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
                <CheckCircle className="mx-auto size-8 text-emerald-600" />
                <p className="mt-2 text-sm font-semibold text-emerald-800">
                  Inscripción creada y aprobada
                </p>
                {quickResult.bibNumber != null ? (
                  <p className="mt-1 text-2xl font-bold text-gray-900">
                    Dorsal #{quickResult.bibNumber}
                    <span className="ml-2 text-sm font-medium text-gray-600">
                      {quickResult.bibBoxLabel}
                    </span>
                  </p>
                ) : (
                  <p className="mt-1 text-sm text-amber-700">
                    {quickResult.bibWarning || "Dorsal pendiente de asignación"}
                  </p>
                )}
                {quickResult.emailSent && (
                  <p className="mt-1 text-xs text-emerald-700">
                    Correo de confirmación enviado al corredor
                  </p>
                )}
              </div>
              {(() => {
                const waUrl = whatsappApprovalUrl(quickResult.phone, {
                  firstName: quickResult.firstName || "",
                  lastName: quickResult.lastName || "",
                  eventTitle: quickResult.eventTitle || "",
                  categoryName: quickResult.categoryName || null,
                  bibNumber: quickResult.bibNumber,
                  bibBoxLabel: quickResult.bibBoxLabel,
                });
                if (!waUrl) return null;
                return (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block"
                  >
                    <Button className="w-full bg-[#25d366] text-white hover:bg-[#20bd5a] border-0">
                      <MessageCircle className="size-4" />
                      Avisarle por WhatsApp ahora
                    </Button>
                  </a>
                );
              })()}
              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setQuickOpen(false)}>
                  Cerrar
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 py-2">
              <div className="space-y-1 md:col-span-2">
                <Label className="text-xs">Evento *</Label>
                <Select
                  value={quickForm.eventId || "ninguno"}
                  onValueChange={(v) =>
                    setQuickForm((f) => ({
                      ...f,
                      eventId: v === "ninguno" ? "" : v,
                      categoryId: "",
                      // Nuevo evento → talla limpia: cada evento tiene SU
                      // propio catálogo de tallas habilitadas
                      shirtSize: "",
                    }))
                  }
                >
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue placeholder="Selecciona el evento" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ninguno" disabled>
                      Selecciona el evento
                    </SelectItem>
                    {events.map((ev) => (
                      <SelectItem key={ev.id} value={ev.id}>
                        {ev.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Nombre *</Label>
                <Input
                  value={quickForm.firstName}
                  onChange={(e) =>
                    setQuickForm((f) => ({ ...f, firstName: e.target.value }))
                  }
                  className="h-8 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Apellido *</Label>
                <Input
                  value={quickForm.lastName}
                  onChange={(e) =>
                    setQuickForm((f) => ({ ...f, lastName: e.target.value }))
                  }
                  className="h-8 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Cédula *</Label>
                <Input
                  value={quickForm.idNumber}
                  onChange={(e) =>
                    setQuickForm((f) => ({ ...f, idNumber: e.target.value }))
                  }
                  placeholder="V-12345678"
                  className="h-8 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Género</Label>
                <Select
                  value={quickForm.gender || "n/a"}
                  onValueChange={(v) =>
                    setQuickForm((f) => ({ ...f, gender: v === "n/a" ? "" : v }))
                  }
                >
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue placeholder="—" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="n/a">—</SelectItem>
                    <SelectItem value="M">Masculino</SelectItem>
                    <SelectItem value="F">Femenino</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Categoría</Label>
                <Select
                  value={quickForm.categoryId || "sin-cat"}
                  onValueChange={(v) =>
                    setQuickForm((f) => ({
                      ...f,
                      categoryId: v === "sin-cat" ? "" : v,
                    }))
                  }
                >
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue placeholder="Sin categoría" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sin-cat">Sin categoría</SelectItem>
                    {quickCats.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Talla de franela</Label>
                <Select
                  value={quickForm.shirtSize || "sin-talla"}
                  onValueChange={(v) =>
                    setQuickForm((f) => ({
                      ...f,
                      shirtSize: v === "sin-talla" ? "" : v,
                    }))
                  }
                >
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue placeholder="Sin talla" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sin-talla">Sin talla</SelectItem>
                    {(() => {
                      const quickEv = events.find(
                        (ev) => ev.id === quickForm.eventId
                      );
                      if (!quickEv) return null;
                      // MISMAS tallas que el flujo público: configuradas en
                      // el evento o fallback clásico (franela/maillot)
                      const configured = parseShirtSizesEnabled(
                        quickEv.shirtSizesEnabled || ""
                      );
                      return (configured.length > 0
                        ? configured
                        : fallbackShirtSizeValues(
                            !!quickEv.includesJersey
                          )
                      ).map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ));
                    })()}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Teléfono</Label>
                <Input
                  value={quickForm.phone}
                  onChange={(e) =>
                    setQuickForm((f) => ({ ...f, phone: e.target.value }))
                  }
                  placeholder="0412-1234567"
                  className="h-8 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Método de pago</Label>
                <Select
                  value={quickForm.paymentMethod}
                  onValueChange={(v) =>
                    setQuickForm((f) => ({ ...f, paymentMethod: v }))
                  }
                >
                  <SelectTrigger className="h-8 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="efectivo">Efectivo</SelectItem>
                    {Object.entries(PAYMENT_METHOD_LABELS).map(([id, label]) => (
                      <SelectItem key={id} value={id}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Referencia</Label>
                <Input
                  value={quickForm.paymentRef}
                  onChange={(e) =>
                    setQuickForm((f) => ({ ...f, paymentRef: e.target.value }))
                  }
                  className="h-8 text-sm font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Monto (USD)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={quickForm.totalAmount}
                  onChange={(e) =>
                    setQuickForm((f) => ({ ...f, totalAmount: e.target.value }))
                  }
                  placeholder="Precio del evento por omisión"
                  className="h-8 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 md:col-span-2 pt-2">
                <Button variant="outline" onClick={() => setQuickOpen(false)}>
                  Cancelar
                </Button>
                <Button
                  onClick={handleQuickSubmit}
                  disabled={quickSaving}
                  className="gradient-primary text-white border-0"
                >
                  {quickSaving ? (
                    <VbrLoader className="size-4" />
                  ) : (
                    <Zap className="size-4" />
                  )}
                  Crear y aprobar
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Detail Dialog */}
      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Detalle de Inscripción</DialogTitle>
            <DialogDescription>
              Información completa del participante
            </DialogDescription>
          </DialogHeader>

          {selectedReg && (
            <div className="space-y-4 py-2">
              {/* Status & Bib */}
              <div className="flex flex-wrap items-center gap-3">
                <Badge
                  variant="outline"
                  className={cn(
                    "text-sm",
                    statusColors[normalizeStatus(selectedReg.status)] || ""
                  )}
                >
                  {statusLabels[normalizeStatus(selectedReg.status)] ||
                    selectedReg.status}
                </Badge>
                {selectedReg.bibNumber && (
                  <>
                    <Badge variant="secondary" className="text-sm">
                      Dorsal #{selectedReg.bibNumber}
                    </Badge>
                    {selectedReg.bibBoxLabel && (
                      <Badge variant="outline" className="text-xs border-blue-200 text-blue-700 bg-blue-50">
                        <KeyRound className="mr-1 size-3" />
                        {selectedReg.bibBoxLabel}
                      </Badge>
                    )}
                  </>
                )}
              </div>

              {normalizeStatus(selectedReg.status) === "REJECTED" &&
                selectedReg.rejectReason && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    <strong>Motivo del rechazo:</strong> {selectedReg.rejectReason}
                  </div>
                )}

              <Separator />

              {/* Personal Info */}
              <div>
                <h4 className="text-sm font-semibold text-foreground flex items-center gap-2 mb-3">
                  <User className="size-4 text-red-500" />
                  Datos Personales
                </h4>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <DetailField
                    label="Nombre"
                    value={getRunnerName(selectedReg)}
                  />
                  <DetailField
                    label="Cédula"
                    value={getRunnerCedula(selectedReg)}
                  />
                  <DetailField
                    label="Email"
                    value={
                      selectedReg.runner?.email || selectedReg.email || ""
                    }
                  />
                  <DetailField
                    label="Teléfono"
                    value={
                      selectedReg.runner?.telefono || selectedReg.phone || ""
                    }
                  />
                  <DetailField
                    label="Género"
                    value={
                      selectedReg.runner?.genero || selectedReg.gender || ""
                    }
                  />
                  <DetailField
                    label="Fecha de Nacimiento"
                    value={
                      selectedReg.runner?.fechaNacimiento
                        ? formatDate(selectedReg.runner.fechaNacimiento)
                        : selectedReg.dateOfBirth || ""
                    }
                  />
                  <DetailField
                    label="Talla Franela"
                    value={
                      selectedReg.shirtSize ||
                      selectedReg.runner?.tallaFranela ||
                      ""
                    }
                  />
                  <DetailField
                    label="Equipo"
                    value={
                      selectedReg.runner?.team || selectedReg.team || ""
                    }
                  />
                  <DetailField
                    label="Ciudad"
                    value={selectedReg.runner?.ciudad || ""}
                  />
                  {selectedReg.runner?.licenciaFederativa && (
                    <DetailField
                      label="Licencia Federativa"
                      value={selectedReg.runner.licenciaFederativa}
                    />
                  )}
                </div>
              </div>

              <Separator />

              {/* Category & Event Info */}
              <div>
                <h4 className="text-sm font-semibold text-foreground flex items-center gap-2 mb-3">
                  <Calendar className="size-4 text-red-500" />
                  Evento y Categoría
                </h4>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <DetailField
                    label="Evento"
                    value={selectedReg.event?.title || ""}
                  />
                  <DetailField
                    label="Categoría"
                    value={
                      (selectedReg.category?.name || "") +
                      (selectedReg.discapacidad ? "  ·  Discapacidad" : "")
                    }
                  />
                  <DetailField
                    label="Fecha de Registro"
                    value={formatDate(selectedReg.createdAt)}
                  />
                  {selectedReg.chipCode && (
                    <DetailField
                      label="Chip Code"
                      value={selectedReg.chipCode}
                    />
                  )}
                </div>
              </div>

              <Separator />

              {/* Payment Info */}
              <div>
                <h4 className="text-sm font-semibold text-foreground flex items-center gap-2 mb-3">
                  <CreditCard className="size-4 text-red-500" />
                  Información de Pago
                </h4>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <DetailField
                    label="Método de Pago"
                    value={selectedReg.paymentMethod}
                  />
                  <DetailField
                    label="Referencia"
                    value={selectedReg.paymentRef}
                  />
                  <DetailField
                    label="Monto Total"
                    value={
                      selectedReg.totalAmount
                        ? `${String(selectedReg.currency || "").toUpperCase() === "EUR" ? "€" : "$"}${selectedReg.totalAmount.toFixed(2)} ${String(selectedReg.currency || "").toUpperCase() === "COP" ? "COP" : String(selectedReg.currency || "").toUpperCase() === "EUR" ? "EUR" : "USD"}${
                            typeof selectedReg.totalAmountBs === "number" && selectedReg.totalAmountBs > 0
                              ? ` · Bs. ${selectedReg.totalAmountBs.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                              : ""
                          }${
                            typeof selectedReg.bcvRate === "number" && selectedReg.bcvRate > 0
                              ? ` (tasa ${String(selectedReg.currency || "").toUpperCase() === "COP" ? "COP" : String(selectedReg.currency || "").toUpperCase() === "EUR" ? "EUR" : "USD"}: ${selectedReg.bcvRate.toLocaleString("es-VE", { maximumFractionDigits: 2 })})`
                              : ""
                          }`
                        : ""
                    }
                  />
                  <DetailField
                    label="Franela"
                    value={selectedReg.hasShirt ? "Sí" : "No"}
                  />
                </div>

                {/* Payment Proof Preview — o etiqueta de ARCHIVADO cuando la
                    limpieza del evento borró el archivo (jamás imagen rota) */}
                {selectedReg.proofArchived ? (
                  <div className="mt-3">
                    <p className="text-xs text-muted-foreground mb-1">
                      Comprobante de Pago
                    </p>
                    <div
                      className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300"
                      title="El archivo fue eliminado por la limpieza de comprobantes del evento. La referencia, el monto y el estado de verificación se conservan."
                    >
                      <Archive className="size-4 shrink-0" />
                      Comprobante archivado/eliminado
                    </div>
                  </div>
                ) : selectedReg.paymentProofUrl && (
                  <div className="mt-3">
                    <p className="text-xs text-muted-foreground mb-1">
                      Comprobante de Pago
                    </p>
                    <a
                      href={selectedReg.paymentProofUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block"
                    >
                      <div className="relative w-32 h-24 rounded-lg overflow-hidden border hover:ring-2 hover:ring-red-400 transition-all">
                        <img
                          src={selectedReg.paymentProofUrl}
                          alt="Comprobante de pago"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/30 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                          <ImageIcon className="size-6 text-white" />
                        </div>
                      </div>
                    </a>
                  </div>
                )}
              </div>

              <Separator />

              {/* Emergency Contact */}
              <div>
                <h4 className="text-sm font-semibold text-foreground flex items-center gap-2 mb-3">
                  <Heart className="size-4 text-red-500" />
                  Contacto de Emergencia
                </h4>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <DetailField
                    label="Nombre"
                    value={
                      selectedReg.runner?.contactoEmergenciaNombre ||
                      selectedReg.emergencyContact ||
                      ""
                    }
                  />
                  <DetailField
                    label="Teléfono"
                    value={
                      selectedReg.runner?.contactoEmergenciaTelefono ||
                      selectedReg.emergencyPhone ||
                      ""
                    }
                  />
                  {selectedReg.runner?.contactoEmergenciaParentesco && (
                    <DetailField
                      label="Parentesco"
                      value={selectedReg.runner.contactoEmergenciaParentesco}
                    />
                  )}
                </div>
              </div>

              {/* Blood Type */}
              {selectedReg.runner?.grupoSanguineo && (
                <>
                  <Separator />
                  <div>
                    <h4 className="text-sm font-semibold text-foreground flex items-center gap-2 mb-3">
                      <Droplets className="size-4 text-red-500" />
                      Ficha Médica
                    </h4>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <DetailField
                        label="Grupo Sanguíneo"
                        value={selectedReg.runner.grupoSanguineo}
                      />
                      {selectedReg.runner.alergiasCondiciones && (
                        <DetailField
                          label="Alergias/Condiciones"
                          value={selectedReg.runner.alergiasCondiciones}
                        />
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* Actions */}
              {normalizeStatus(selectedReg.status) === "PENDING" && (
                <div className="flex gap-2 pt-2">
                  <Button
                    onClick={() => {
                      handleStatusUpdate(selectedReg.id, "APPROVED");
                      setDetailOpen(false);
                    }}
                    disabled={updating === selectedReg.id}
                    className="flex-1 bg-emerald-600 text-white hover:bg-emerald-700 border-0"
                  >
                    {updating === selectedReg.id ? (
                      <VbrLoader className="size-4" />
                    ) : (
                      <CheckCircle className="size-4" />
                    )}
                    Aprobar (asigna dorsal)
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => {
                      openRejectDialog([selectedReg.id]);
                    }}
                    disabled={updating === selectedReg.id}
                    className="flex-1"
                  >
                    <XCircle className="size-4" />
                    Rechazar
                  </Button>
                </div>
              )}

              {/* Reversibilidad: Aprobado/Rechazado → Pendiente (libera el
                  dorsal sin correo; al volver a aprobar se asigna dorsal y se
                  dispara el correo de aprobación) */}
              {(normalizeStatus(selectedReg.status) === "APPROVED" ||
                normalizeStatus(selectedReg.status) === "REJECTED") && (
                <div className="pt-2">
                  <RevertPendingAction
                    runnerName={getRunnerName(selectedReg)}
                    bibNumber={selectedReg.bibNumber}
                    working={updating === selectedReg.id}
                    onConfirm={() => {
                      handleStatusUpdate(selectedReg.id, "PENDING");
                      setDetailOpen(false);
                    }}
                    trigger={
                      <Button
                        variant="outline"
                        className="w-full border-amber-300 text-amber-700 hover:bg-amber-50 hover:text-amber-800"
                        disabled={updating === selectedReg.id}
                      >
                        {updating === selectedReg.id ? (
                          <VbrLoader className="size-4" />
                        ) : (
                          <Undo2 className="size-4" />
                        )}
                        Devolver a Pendiente
                        {selectedReg.bibNumber != null
                          ? ` (libera dorsal #${selectedReg.bibNumber})`
                          : ""}
                      </Button>
                    }
                  />
                  <p className="text-xs text-muted-foreground mt-1 text-center">
                    Libera el dorsal asignado sin enviar correo. Al volver a
                    aprobar se asigna un dorsal de su lote y se envía el correo
                    de aprobación.
                  </p>
                </div>
              )}

              {/* Notificar al corredor aprobado por WhatsApp (1 clic) */}
              {(() => {
                const waUrl = waApprovalUrlFor(selectedReg);
                if (!waUrl) return null;
                return (
                  <div className="pt-2">
                    <a href={waUrl} target="_blank" rel="noopener noreferrer">
                      <Button className="w-full bg-[#25d366] text-white hover:bg-[#20bd5a] border-0">
                        <MessageCircle className="size-4" />
                        Notificar por WhatsApp (dorsal + caja)
                      </Button>
                    </a>
                    <p className="text-xs text-muted-foreground mt-1 text-center">
                      Se abre WhatsApp con el mensaje ya armado para{" "}
                      {getRunnerPhone(selectedReg) || "el corredor"}
                    </p>
                  </div>
                );
              })()}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── RESPALDO DESCARGABLE (blindaje antes de abrir inscripciones
          masivas): JSON completo con TODO el contenido del evento o GLOBAL
          (inscripciones, pagos, usuarios y dorsales + categorías/pestañas),
          o CSV plano por dataset. Los usuarios van SIN hashes de contraseña
          por seguridad; los comprobantes viven en Vercel Blob y el respaldo
          referencia sus URLs. */}
      <Dialog open={backupOpen} onOpenChange={setBackupOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Respaldo descargable</DialogTitle>
            <DialogDescription>
              Exporta los datos para respaldo externo. El JSON es el respaldo
              completo (todos los datasets juntos); los CSV son planos, uno por
              dataset.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <p className="text-sm font-medium mb-2 flex items-center gap-1.5">
                <Download className="size-4" />
                Evento actual
                {eventFilter !== "all" && events.find((e) => e.id === eventFilter) ? (
                  <span className="text-muted-foreground font-normal">
                    — {events.find((e) => e.id === eventFilter)?.title}
                  </span>
                ) : null}
              </p>
              {eventFilter !== "all" ? (
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    className="border-slate-300"
                    onClick={() => handleBackupExport("json", undefined, "event")}
                    disabled={exportingBackup}
                  >
                    {exportingBackup ? <VbrLoader className="size-4" /> : <Download className="size-4" />}
                    JSON completo
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => handleBackupExport("csv", "inscripciones", "event")}
                    disabled={exportingBackup}
                  >
                    CSV Inscripciones
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => handleBackupExport("csv", "pagos", "event")}
                    disabled={exportingBackup}
                  >
                    CSV Pagos
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => handleBackupExport("csv", "dorsales", "event")}
                    disabled={exportingBackup}
                  >
                    CSV Dorsales
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Selecciona un evento en el filtro para el respaldo por evento
                  (o usa el respaldo GLOBAL de abajo).
                </p>
              )}
            </div>
            <Separator />
            <div>
              <p className="text-sm font-medium mb-2 flex items-center gap-1.5">
                <Download className="size-4" />
                GLOBAL (todos los eventos)
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  className="border-slate-300"
                  onClick={() => handleBackupExport("json", undefined, "global")}
                  disabled={exportingBackup}
                >
                  {exportingBackup ? <VbrLoader className="size-4" /> : <Download className="size-4" />}
                  JSON completo
                </Button>
                <Button
                  variant="outline"
                  onClick={() => handleBackupExport("csv", "inscripciones", "global")}
                  disabled={exportingBackup}
                >
                  CSV Inscripciones
                </Button>
                <Button
                  variant="outline"
                  onClick={() => handleBackupExport("csv", "usuarios", "global")}
                  disabled={exportingBackup}
                >
                  CSV Usuarios
                </Button>
                <Button
                  variant="outline"
                  onClick={() => handleBackupExport("csv", "pagos", "global")}
                  disabled={exportingBackup}
                >
                  CSV Pagos
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground mt-2">
                El JSON de usuarios va sin hashes de contraseña (una fuga del
                archivo no puede convertirse en fuga de contraseñas).
              </p>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Acción REVERSIBLE "Devolver a Pendiente" (Aprobado/Rechazado → Pendiente):
 * corrige errores operativos y permite probar aprobaciones y correos sin
 * volver a llenar el formulario. Al confirmar, el backend libera el dorsal
 * (queda disponible para otros corredores) y limpia su caja — NO se envía
 * ningún correo. Al volver a Aprobar, el motor asigna un dorsal válido del
 * lote de su categoría y se dispara el correo de aprobación.
 */
function RevertPendingAction({
  runnerName,
  bibNumber,
  working,
  onConfirm,
  trigger,
}: {
  runnerName: string;
  bibNumber: number | null;
  working: boolean;
  onConfirm: () => void;
  trigger: ReactNode;
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Devolver a Pendiente?</AlertDialogTitle>
          <AlertDialogDescription>
            La inscripción de <strong>{runnerName}</strong> volverá a{" "}
            <strong>Pendiente</strong>
            {bibNumber != null
              ? ` y su dorsal #${bibNumber} quedará LIBRE para otros corredores`
              : ""}
            . No se envía ningún correo. Después podrás volver a aprobarla: se
            asignará un dorsal válido de su lote y se enviará el correo de
            aprobación.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            className="bg-amber-600 text-white hover:bg-amber-700"
            onClick={onConfirm}
            disabled={working}
          >
            {working ? (
              <VbrLoader className="size-4" />
            ) : (
              <Undo2 className="size-4" />
            )}
            Devolver a Pendiente
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="font-medium text-foreground">{value || "—"}</p>
    </div>
  );
}
