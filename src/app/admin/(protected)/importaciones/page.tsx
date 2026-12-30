"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { FileSpreadsheet, Download, UploadCloud, CheckCircle2, AlertTriangle, XCircle, RotateCcw, History, Info, Mail, Trash2, ShieldCheck, RefreshCw, Send, ListChecks } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";
import { sendNotificationBatchBlocks } from "@/lib/notificaciones-cliente";

/**
 * Admin → Importaciones — migración masiva de inscritos (Excel/CSV) por
 * evento, SIN exigir cuenta/contraseña a los corredores:
 *
 *  1. Se elige el evento y se sube el archivo (o se descarga la plantilla).
 *  2. VISTA PREVIA: valida fila por fila (obligatorios, duplicados por
 *     cédula, dorsales repetidos, modalidades contra las pestañas del
 *     evento) SIN escribir nada en la base de datos.
 *  3. CONFIRMAR: aplica la carga y la vincula a un LOTE del evento.
 *  4. HISTORIAL: cada lote puede REVERTIRSE con un clic — borra solo las
 *     inscripciones de ese lote y libera sus dorsales; jamás toca las
 *     inscripciones manuales, otros eventos ni otros lotes.
 */

interface EventOption {
  id: string;
  title: string;
  slug: string;
}

interface PreviewPlan {
  edad: number | null;
  categoryId: string | null;
  categoryName: string;
  categoriaDetalle: string;
  categoriaMode: "especial" | "edad" | "";
  accountAction: "nueva" | "existente" | "sin-correo";
  // Dorsal REAL previsto para la fila (lo verá ANTES de confirmar):
  dorsal: number | null;
  dorsalFuente: "archivo" | "lote" | "auto";
  dorsalNota: string | null;
  // AUDITORÍA PREVIA por fila (verificación antes de aplicar):
  sexoCsv: string; // texto ORIGINAL de la columna Género del archivo
  nacimiento: string; // fecha de nacimiento normalizada YYYY-MM-DD
  modalidadCsv: string; // texto ORIGINAL de la columna Modalidad del archivo
  categoriaAsignada: string; // categoría que recibirá la fila
  dorsalAsignado: number | null; // dorsal que recibirá la fila
  rangoMatch: boolean | null; // ¿el dorsal cae en el tramo de SU categoría?
  rangoNota: string | null; // motivo cuando queda fuera del tramo
}

interface PreviewRow {
  row: number;
  data: {
    firstName: string;
    lastName: string;
    idNumber: string;
    documentType: string;
    email: string;
    phone: string;
    gender: string;
    dateOfBirth: string;
    distanceLabel: string;
    distanceLabelRaw: string;
    bibNumber: number | null;
    category: string;
    shirtSize: string;
    team: string;
    estado: string;
    ciudad: string;
  };
  status: "ok" | "error" | "warning";
  message: string;
  plan?: PreviewPlan;
}

interface PreviewResult {
  event: { id: string; title: string; slug: string; date?: string; ageCalcMode?: string };
  filename: string;
  totalRows: number;
  okCount: number;
  errorCount: number;
  warningCount: number;
  cuentas: { nuevas: number; existentes: number; sinCorreo: number };
  categoriasPorEdad: number;
  siguienteDorsalLibre: number;
  // AUDITORÍA PREVIA: importables con dorsal previsto FUERA del tramo de su
  // categoría asignada (0 = el lote completo casa con sus rangos)
  rangoFuera?: number;
  // Lote inicial de dorsales: guardado en el evento y el usado para el plan
  bibStartGuardado: number | null;
  bibStartUsado: number | null;
  rows: PreviewRow[];
  unmappedHeaders: string[];
}

interface ApplySummary {
  inserted: number;
  skipped: number;
  accountsCreated: number;
  accountsLinked: number;
  bibWarnings: number;
}

interface BatchRow {
  id: string;
  eventTitle: string;
  eventSlug: string;
  filename: string;
  totalRows: number;
  insertedRows: number;
  skippedRows: number;
  status: string;
  notes: string;
  revertedAt: string | null;
  createdAt: string;
  currentRows: number;
}

// ── Flujo 2 pasos: auditoría por categoría (GET /importaciones/auditoria) ──
interface AlertaFilaUI {
  id: string;
  nombre: string;
  dorsal: number | null;
  detalle: string;
}
interface CategoriaAuditoriaUI {
  categoryId: string;
  nombre: string;
  distanceId: string | null;
  rango: { desde: number | null; hasta: number | null };
  total: number;
  conDorsal: number;
  sinDorsal: number;
  borradores: number;
  aprobados: number;
  flujoNormal: number;
  correo: { pendiente: number; enviado: number; error: number; sinCorreo: number };
  alertas: {
    duplicados: AlertaFilaUI[];
    fueraRango: AlertaFilaUI[];
    edadInconsistente: AlertaFilaUI[];
    correoInvalido: AlertaFilaUI[];
  };
}
interface AuditoriaResponse {
  event: { id: string; title: string };
  lote: { id: string; filename: string; holdReview: boolean } | null;
  lotes: Array<{
    id: string;
    filename: string;
    createdAt: string;
    status: string;
    insertedRows: number;
    holdReview: boolean;
  }>;
  categorias: CategoriaAuditoriaUI[];
  sinCategoria: CategoriaAuditoriaUI | null;
  totalGeneral: number;
  rechazadas: number;
}

/** Fecha/hora de VENEZUELA explícita (America/Caracas): las etiquetas del
 *  historial (creado / REVERTIDO) no dependen de la zona horaria del
 *  navegador ni del servidor — siempre la hora local venezolana real. */
function fechaVE(iso: string): string {
  try {
    return new Date(iso).toLocaleString("es-VE", {
      timeZone: "America/Caracas",
    });
  } catch {
    return iso;
  }
}

function downloadPlantilla() {
  const header = [
    "Cédula",
    "Nombre",
    "Apellido",
    "Correo",
    "Teléfono",
    "Género (M/F)",
    "Fecha de nacimiento",
    "Modalidad",
    "Dorsal",
    "Categoría",
    "Talla",
    "Equipo",
    "Estado",
    "Ciudad",
  ].join(";");
  const ejemplo = [
    "V-12345678",
    "María",
    "Pérez",
    "maria@correo.com",
    "04141234567",
    "F",
    "15/03/1990",
    "21K",
    "101",
    "",
    "S",
    "Team VBR",
    "Distrito Capital",
    "Caracas",
  ].join(";");
  const ejemplo2 = [
    "18234567",
    "Juan",
    "Gómez",
    "",
    "",
    "M",
    "07/11/1985",
    "21K",
    "",
    "",
    "M",
    "",
    "Miranda",
    "Los Teques",
  ].join(";");
  const csv = "\uFEFF" + header + "\n" + ejemplo + "\n" + ejemplo2 + "\n";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "plantilla-importacion-inscritos.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export default function ImportacionesPage() {
  const [events, setEvents] = useState<EventOption[]>([]);
  const [eventId, setEventId] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [validating, setValidating] = useState(false);
  const [applying, setApplying] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [summary, setSummary] = useState<ApplySummary | null>(null);
  // Opciones de la carga:
  // - createUsers: crear la cuenta de usuario del atleta (Importado / Sin contraseña)
  // - noAutoEmails: NO enviar correos al importar (default ON — se revisa
  //   primero y se envían después por lotes de 50 desde Inscripciones)
  const [createUsers, setCreateUsers] = useState(true);
  const [noAutoEmails, setNoAutoEmails] = useState(true);
  // bibStart: lote/rango INICIAL de dorsales de ESTE evento — se CARGA del
  // evento al seleccionarlo, se normaliza sin ceros a la izquierda y se
  // guarda POR EVENTO (botón «Guardar» o automáticamente al importar) para
  // que cada importación del evento respete el mismo rango configurado:
  // sin ceros a la izquierda, sin saltos raros ni huecos al revertir.
  const [bibStart, setBibStart] = useState<string>("");
  const [savingBibStart, setSavingBibStart] = useState(false);
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [revertingId, setRevertingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // ── FLUJO 2 PASOS («Retener correos hasta revisión») ──
  // ON → las filas del lote nacen bibStatus='BORRADOR' (dorsal asignado, en
  // revisión, SIN correos): la aprobación por categoría y el envío explícito
  // se hacen abajo en «Auditoría y aprobación por categoría».
  // OFF (DEFAULT) → el comportamiento actual queda EXACTAMENTE igual.
  const [holdReview, setHoldReview] = useState(false);
  const [audit, setAudit] = useState<AuditoriaResponse | null>(null);
  const [auditBatchId, setAuditBatchId] = useState<string>("__TODOS__");
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditBusy, setAuditBusy] = useState<string | null>(null);
  const [auditProgress, setAuditProgress] = useState<{ done: number; total: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadEvents = useCallback(async () => {
    try {
      const res = await fetch("/api/events?fresh=1");
      const data = await res.json();
      // La API devuelve ARRAY PLANO (con o sin ?fresh=1): se acepta ambas
      // formas {events:[…]} y […] para que el selector nunca quede vacío.
      const raw: Array<Record<string, unknown>> = Array.isArray(data?.events)
        ? data.events
        : Array.isArray(data)
          ? data
          : [];
      const list: EventOption[] = raw.map((e) => ({
        id: String(e.id),
        title: String(e.title),
        slug: String(e.slug),
      }));
      setEvents(list);
    } catch {
      toast.error("No se pudieron cargar los eventos");
    }
  }, []);

  // Historial AISLADO POR EVENTO: solo los lotes del evento seleccionado.
  // Sin evento seleccionado no se muestra nada (ni se puede revertir o
  // eliminar nada) — los lotes de otro evento jamás se mezclan con los del
  // evento actual, y el borrado siempre viaja con el eventId actual.
  const loadBatches = useCallback(async () => {
    if (!eventId) {
      setBatches([]);
      return;
    }
    try {
      const res = await fetch(
        `/api/admin/importaciones?eventId=${encodeURIComponent(eventId)}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      setBatches(Array.isArray(data?.batches) ? data.batches : []);
    } catch {
      // silencioso: el historial es informativo
    }
  }, [eventId]);

  // Al cambiar de evento: carga el LOTE INICIAL guardado del evento. Cada
  // evento conserva y respeta su propio rango configurado (null = automático).
  useEffect(() => {
    let vivo = true;
    if (!eventId) {
      setBibStart("");
      return;
    }
    fetch(`/api/admin/importaciones/config?eventId=${encodeURIComponent(eventId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!vivo) return;
        setBibStart(d && d.bibStart != null ? String(d.bibStart) : "");
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [eventId]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    loadBatches();
  }, [loadBatches]);

  // ── Auditoría por categoría (flujo 2 pasos): se recarga al cambiar de
  // evento o de lote del filtro. SOLO LECTURA — nunca muta inscripciones. ──
  const loadAuditoria = useCallback(async () => {
    if (!eventId) {
      setAudit(null);
      return;
    }
    setAuditLoading(true);
    try {
      const params = new URLSearchParams({ eventId });
      if (auditBatchId && auditBatchId !== "__TODOS__") params.set("batchId", auditBatchId);
      const res = await fetch(
        `/api/admin/importaciones/auditoria?${params.toString()}`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error al cargar la auditoría");
      setAudit(data);
    } catch (err) {
      // silencioso en el arranque: el panel de auditoría es complementario
      setAudit(null);
      console.error("auditoría:", err);
    } finally {
      setAuditLoading(false);
    }
  }, [eventId, auditBatchId]);

  useEffect(() => {
    setAudit(null);
  }, [eventId]);
  useEffect(() => {
    if (eventId) loadAuditoria();
  }, [eventId, auditBatchId, loadAuditoria]);

  /** Input de lote inicial: solo dígitos ≥ 1, SIN ceros a la izquierda. */
  const onBibStartChange = (v: string) => {
    const digits = v.replace(/[^0-9]/g, "");
    const n = parseInt(digits, 10);
    setBibStart(Number.isFinite(n) && n >= 1 ? String(n) : "");
  };

  /** Guarda el lote inicial EN EL EVENTO (se respeta en todas sus cargas). */
  const guardarLoteEnEvento = async () => {
    if (!eventId) {
      toast.error("Primero selecciona el evento");
      return;
    }
    setSavingBibStart(true);
    try {
      const res = await fetch("/api/admin/importaciones/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          bibStart: bibStart ? Number(bibStart) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error al guardar");
      setBibStart(data.bibStart != null ? String(data.bibStart) : "");
      toast.success(
        data.bibStart != null
          ? `Lote inicial #${data.bibStart} guardado para este evento — sus importaciones partirán de aquí`
          : "Lote inicial limpiado — el evento vuelve a la asignación automática (motor del panel)"
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar el lote");
    } finally {
      setSavingBibStart(false);
    }
  };

  const validate = async () => {
    if (!eventId) {
      toast.error("Primero selecciona el evento");
      return;
    }
    if (!file) {
      toast.error("Selecciona el archivo Excel o CSV");
      return;
    }
    setValidating(true);
    setPreview(null);
    try {
      const form = new FormData();
      form.append("eventId", eventId);
      form.append("file", file);
      // El valor actual del input manda para el PLAN (si está vacío, el
      // servidor usa el lote guardado del evento o «automático»)
      if (bibStart) form.append("bibStart", bibStart);
      const res = await fetch("/api/admin/importaciones/preview", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "No se pudo validar el archivo");
      setPreview(data);
      setSummary(null);
      // El input queda con el lote EFECTIVO usado por el plan (normalizado
      // sin ceros a la izquierda; si el input estaba vacío, el lote guardado
      // del evento). Ya NO se sobreescribe con «siguiente libre» en cada
      // validación — el evento conserva y respeta su rango configurado.
      setBibStart(data.bibStartUsado != null ? String(data.bibStartUsado) : "");
      toast.success(
        `Validado: ${data.okCount} listas, ${data.errorCount} con error, ${data.warningCount} con avisos`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al validar");
    } finally {
      setValidating(false);
    }
  };

  const apply = async () => {
    if (!eventId || !file || !preview) return;
    const importables = preview.rows.filter((r) => r.status !== "error");
    if (importables.length === 0) return;
    const cuentasTxt = createUsers
      ? `Se crearán ${preview.cuentas.nuevas} cuentas de usuario sin contraseña (activación por correo).`
      : "NO se crearán cuentas de usuario.";
    const correosTxt = holdReview
      ? "FLUJO 2 PASOS: NO se enviará NINGÚN correo — las filas quedan en BORRADOR (dorsal en revisión); aprobarás por categoría y enviarás los correos con un botón explícito al final."
      : noAutoEmails
        ? "NO se enviarán correos ahora: quedan «Pendiente» para enviarlos por lotes de 50 desde Inscripciones."
        : "AL TERMINAR se enviarán los correos de confirmación automáticamente (pausa 1,2 s entre cada envío).";
    const loteTxt = bibStart
      ? `Dorsal inicial: #${bibStart} — LOTE DEL EVENTO (se guardará para respetarlo en todas sus importaciones). La vista previa ya muestra el dorsal real de cada fila.`
      : "Dorsal inicial: automático — el motor del panel asignará el primer libre del tramo de la categoría de cada quien.";
    const rangoTxt =
      (preview.rangoFuera ?? 0) > 0
        ? `⚠ AUDITORÍA: ${preview.rangoFuera} fila(s) con dorsal previsto FUERA del tramo de su categoría asignada (columna Rango de la vista previa).`
        : "Auditoría de rangos: OK — todos los dorsales previstos caen dentro del tramo de su categoría (o sus categorías no usan tramo fijo).";
    if (
      !window.confirm(
        `¿Importar ${importables.length} inscripciones al evento seleccionado?

Estado: CONFIRMADO (aprobado) desde el primer momento — suma a los cupos.${
  holdReview
    ? "\nDORSALES EN REVISIÓN (borrador): la numeración no se congela hasta que apruebes por categoría."
    : ""
}
${loteTxt}
${rangoTxt}
Categoría: automática por fecha de nacimiento, género real de la fila y pestaña de su modalidad (la columna Categoría del archivo solo manda si coincide con una categoría real COMPATIBLE con el género y la edad).
${cuentasTxt}
${correosTxt}

Podrás revertir este lote completo desde el historial si algo sale mal.`
      )
    ) {
      return;
    }
    setApplying(true);
    setSummary(null);
    const CHUNK = 25;
    const chunks: PreviewRow[][] = [];
    for (let i = 0; i < importables.length; i += CHUNK) {
      chunks.push(importables.slice(i, i + CHUNK));
    }
    setProgress({ done: 0, total: importables.length });
    try {
      let batchId = "";
      const acum: ApplySummary = {
        inserted: 0,
        skipped: 0,
        accountsCreated: 0,
        accountsLinked: 0,
        bibWarnings: 0,
      };
      const insertedIds: string[] = [];
      for (let ci = 0; ci < chunks.length; ci++) {
        const res = await fetch("/api/admin/importaciones/apply", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventId,
            batchId,
            filename: preview.filename,
            totalRows: preview.totalRows,
            options: {
              createUsers,
              bibStart: bibStart ? Number(bibStart) : null,
              holdReview,
            },
            rows: chunks[ci].map((r) => ({
              row: r.row,
              ...r.data,
            })),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || "Error al importar");
        batchId = data.batchId || batchId;
        acum.inserted += data.chunkInserted || 0;
        acum.skipped += data.chunkSkipped || 0;
        acum.accountsCreated += data.accountsCreated || 0;
        acum.accountsLinked += data.accountsLinked || 0;
        acum.bibWarnings += data.bibWarnings || 0;
        if (Array.isArray(data.insertedIds)) insertedIds.push(...data.insertedIds);
        setProgress({
          done: Math.min((ci + 1) * CHUNK, importables.length),
          total: importables.length,
        });
      }

      // Envío automático OPCIONAL (casilla «No enviar correos» DESMARCADA):
      // los correos salen igual de UNA VEZ con UN clic — el cliente reparte
      // los ids en bloques pequeños y /notificar-bulk los procesa en cola
      // server-side con pausa de 0,9 s entre envíos (anti límite de Resend).
      // Con el flujo 2 pasos (holdReview) NUNCA hay envío automático: el
      // correo sale solo con el botón explícito tras aprobar por categoría.
      if (!noAutoEmails && !holdReview && insertedIds.length > 0) {
        setProgress({
          done: 0,
          total: insertedIds.length,
        });
        const mailResult = await sendNotificationBatchBlocks(insertedIds, {
          onProgress: (p) => setProgress({ done: p.done, total: p.total }),
        });
        acum.bibWarnings += mailResult.failed; // conservado en el resumen
      }

      setSummary(acum);
      toast.success(
        `Importación aplicada: ${acum.inserted} inscripciones CONFIRMADAS · ${acum.accountsCreated} cuentas nuevas sin contraseña${
          acum.skipped ? ` · ${acum.skipped} omitidas` : ""
        }${holdReview ? " · CORREOS RETENIDOS hasta revisión por categoría" : ""}`,
        { duration: 8000 }
      );
      setPreview(null);
      setFile(null);
      setBibStart("");
      if (inputRef.current) inputRef.current.value = "";
      await loadBatches();
      // Flujo 2 pasos: al terminar, deja el lote nuevo seleccionado y baja
      // la vista a la auditoría por categoría para aprobar y enviar.
      if (holdReview && batchId) {
        setAuditBatchId(batchId);
        window.setTimeout(() => {
          document
            .getElementById("auditoria-categorias")
            ?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 400);
      }
      await loadAuditoria();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Error al importar (el lote queda en el historial para revisar/revertir)"
      );
      await loadBatches();
    } finally {
      setApplying(false);
      setProgress(null);
    }
  };

  /** Elimina del historial SOLO un lote del evento ACTUAL con 0 inscripciones
   *  activas (tumba revertida o lote vacío). El API re-verifica ambos guards
   *  y jamás borra inscripciones: solo la fila del historial. */
  const eliminarDelHistorial = async (batch: BatchRow) => {
    if (!eventId) {
      toast.error("Primero selecciona el evento del lote");
      return;
    }
    if (
      !window.confirm(
        `¿Eliminar del historial el lote "${batch.filename}"?\n\nEste lote tiene 0 inscripciones activas — NO se borrará ninguna inscripción.\nSolo desaparecerá esta entrada del historial de importaciones del evento actual.\n\nLas inscripciones de otros eventos y las cargas manuales/públicas jamás se tocan.`
      )
    ) {
      return;
    }
    setDeletingId(batch.id);
    try {
      const res = await fetch("/api/admin/importaciones/eliminar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId: batch.id, eventId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error al eliminar");
      toast.success("Entrada eliminada del historial (ninguna inscripción fue tocada)");
      await loadBatches();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al eliminar");
    } finally {
      setDeletingId(null);
    }
  };

  const revert = async (batch: BatchRow) => {
    if (
      !window.confirm(
        `¿Revertir el lote "${batch.filename}" del evento ${batch.eventTitle}?\n\nSe ELIMINARÁN las ${batch.currentRows} inscripciones creadas por este lote y sus dorsales quedarán libres.\n\nLas inscripciones manuales, de otros eventos y de otros lotes NO se tocan.`
      )
    ) {
      return;
    }
    setRevertingId(batch.id);
    try {
      const res = await fetch("/api/admin/importaciones/revert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId: batch.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error al revertir");
      toast.success(`Lote revertido: ${data.reverted} inscripciones eliminadas, dorsales liberados`);
      await loadBatches();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al revertir");
    } finally {
      setRevertingId(null);
    }
  };

  // ── PASO 2 del flujo de lotes: APROBAR DORSALES (sin correos) ──
  // Por categoría (o todo el alcance del filtro lote/evento). Congela la
  // numeración en el audit log, asigna dorsales faltantes con el motor del
  // panel y NUNCA envía correos ni toca las demás categorías.
  const aprobarDorsales = async (cat?: CategoriaAuditoriaUI) => {
    if (!eventId || !audit) return;
    const pendientes = cat
      ? cat.total - cat.aprobados
      : audit.categorias.reduce((a, c) => a + (c.total - c.aprobados), 0) +
        (audit.sinCategoria ? audit.sinCategoria.total - audit.sinCategoria.aprobados : 0);
    if (pendientes <= 0) {
      toast.info("Nada por aprobar en este alcance — todos los dorsales ya están aprobados");
      return;
    }
    const alcanceTxt = cat
      ? `la categoría «${cat.nombre}»`
      : auditBatchId !== "__TODOS__"
        ? "el lote seleccionado"
        : "TODO el evento";
    if (
      !window.confirm(
        `¿Aprobar los dorsales de ${alcanceTxt}?\n\nSe aprobará ${pendientes} dorsal(es): la numeración queda CONGELADA en el audit log.\nNO se envía NINGÚN correo — el envío es un paso separado y explícito.\nLas demás categorías del evento no se tocan.`
      )
    ) {
      return;
    }
    setAuditBusy(cat?.categoryId || "__TODOS__");
    try {
      const res = await fetch("/api/admin/importaciones/aprobar-bibs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventId,
          batchId: auditBatchId !== "__TODOS__" ? auditBatchId : undefined,
          categoryId:
            cat && cat.categoryId !== "__SIN_CAT__" ? cat.categoryId : undefined,
          expectedCount: pendientes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error al aprobar los dorsales");
      toast.success(
        `Dorsales aprobados: ${data.aprobados}${
          data.sinDorsal ? ` · ${data.sinDorsal} sin dorsal (lote lleno — revisa la auditoría)` : ""
        } · numeración congelada en el audit log`,
        { duration: 8000 }
      );
      await loadAuditoria();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al aprobar los dorsales");
    } finally {
      setAuditBusy(null);
    }
  };

  // ── PASO 3 del flujo de lotes: ENVIAR CORREOS (explícito + idempotente) ──
  // Muestra el CONTEO EXACTO antes de enviar; reutiliza el remitente por
  // bloques existente (anti rate-limit Resend); nunca reenvía a ya enviados
  // y reintentar solo toca los fallidos/pendientes.
  const enviarCorreos = async (cat?: CategoriaAuditoriaUI) => {
    if (!eventId) return;
    setAuditBusy(cat?.categoryId || "__envio__");
    try {
      const params = new URLSearchParams({ eventId });
      if (auditBatchId !== "__TODOS__") params.set("batchId", auditBatchId);
      if (cat && cat.categoryId !== "__SIN_CAT__") params.set("categoryId", cat.categoryId);
      const res = await fetch(`/api/admin/importaciones/enviar-correos?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error al preparar el envío");
      const ids: string[] = Array.isArray(data.ids) ? data.ids : [];
      if (ids.length === 0) {
        toast.info(
          `No hay correos por enviar en este alcance — ya enviados: ${data.yaEnviados} · retenidos en borrador: ${data.retenidos} · sin correo válido: ${data.sinCorreo}`
        );
        return;
      }
      const retenidoTxt =
        data.retenidos > 0
          ? `\n\n⚠ ${data.retenidos} fila(s) en BORRADOR quedan RETENIDAS: aprueba sus dorsales primero para poder enviarles correo.`
          : "";
      const errorestxt = data.erroresPrevios > 0 ? `\nReintentos de envíos fallidos anteriores: ${data.erroresPrevios}` : "";
      if (
        !window.confirm(
          `¿Enviar ${ids.length} correo(s) de confirmación?\n\nYa enviados antes: ${data.yaEnviados} (NO se reenvían — nunca duplicados)\nSin correo válido: ${data.sinCorreo}${errorestxt}${retenidoTxt}\n\nEl envío va por bloques con pausa (anti límite de Resend) y puedes cancelarlo.`
        )
      ) {
        return;
      }
      setAuditProgress({ done: 0, total: ids.length });
      const summary = await sendNotificationBatchBlocks(ids, {
        onProgress: (p) => setAuditProgress({ done: p.done, total: p.total }),
      });
      setAuditProgress(null);
      toast.success(
        `Correos: ${summary.sent} enviados · ${summary.failed} fallidos · ${summary.skippedAlreadySent} ya estaban enviados`,
        { duration: 8000 }
      );
      if (summary.failed > 0) {
        toast.error(
          `${summary.failed} fallido(s): pulsa «Enviar correos» otra vez — SOLO se reintentan los fallidos y pendientes, jamás los ya enviados`
        );
      }
      await loadAuditoria();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al enviar los correos");
    } finally {
      setAuditBusy(null);
      setAuditProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <FileSpreadsheet className="size-6 text-red-500" />
          Importaciones masivas
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          Carga las inscripciones desde Excel/CSV sin que los corredores
          necesiten cuenta ni contraseña. Todo queda por lote, reversible.
        </p>
      </div>

      {/* Paso 1-2: evento + archivo + validar */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">1 · Cargar archivo</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Evento destino</Label>
              <Select value={eventId} onValueChange={setEventId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecciona el evento…" />
                </SelectTrigger>
                <SelectContent>
                  {events.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Archivo Excel / CSV</Label>
              <Input
                ref={inputRef}
                type="file"
                accept=".csv,.xlsx,.xls,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setPreview(null);
                }}
                className="cursor-pointer"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={validate}
              disabled={validating || !eventId || !file}
              className="gradient-primary text-white"
            >
              {validating ? (
                <VbrLoader className="size-4 mr-2" />
              ) : (
                <UploadCloud className="size-4 mr-2" />
              )}
              Validar archivo (vista previa)
            </Button>
            <Button variant="outline" onClick={downloadPlantilla}>
              <Download className="size-4 mr-2" />
              Descargar plantilla CSV
            </Button>
          </div>

          {/* Opciones de la carga masiva */}
          <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 space-y-3">
            <p className="text-xs font-semibold text-gray-700 uppercase tracking-wide">
              Opciones de la carga
            </p>
            <div className="grid sm:grid-cols-3 gap-3">
              <label className="flex items-start gap-2 text-xs text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createUsers}
                  onChange={(e) => setCreateUsers(e.target.checked)}
                  className="size-4 mt-0.5 accent-red-600"
                />
                <span>
                  <strong>Crear cuentas de usuario</strong> sin contraseña
                  (estado «Importado»: se activan por correo o «¿Olvidaste tu
                  contraseña?»)
                </span>
              </label>
              <label className="flex items-start gap-2 text-xs text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={noAutoEmails}
                  onChange={(e) => setNoAutoEmails(e.target.checked)}
                  className="size-4 mt-0.5 accent-red-600"
                />
                <span>
                  <strong>No enviar correos automáticamente al importar</strong>
                  (recomendado: revisa primero y envía luego por lotes de 50)
                </span>
              </label>
              <label className="flex items-start gap-2 text-xs text-gray-700 cursor-pointer sm:col-span-1">
                <input
                  type="checkbox"
                  checked={holdReview}
                  onChange={(e) => setHoldReview(e.target.checked)}
                  className="size-4 mt-0.5 accent-red-600"
                />
                <span>
                  <strong className="text-amber-800">Retener correos hasta revisión (flujo 2 pasos)</strong>
                  — las filas nacen con el dorsal <em>en revisión</em> (BORRADOR):
                  audita por categoría, aprueba dorsales y envía los correos con
                  un botón explícito al final. Ideal para cargas masivas.
                </span>
              </label>
              <div className="space-y-1">
                <Label className="text-xs">
                  Dorsal inicial (lote del evento)
                </Label>
                <div className="flex gap-2">
                  <Input
                    type="text"
                    inputMode="numeric"
                    value={bibStart}
                    onChange={(e) => onBibStartChange(e.target.value)}
                    placeholder="Automático (motor del panel)"
                    className="h-9"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 shrink-0"
                    onClick={guardarLoteEnEvento}
                    disabled={savingBibStart || !eventId}
                    title="Guarda este lote inicial EN EL EVENTO: todas las importaciones de este evento respetarán el mismo rango"
                  >
                    {savingBibStart ? (
                      <VbrLoader className="size-3.5 mr-1" />
                    ) : null}
                    Guardar en el evento
                  </Button>
                </div>
                <p className="text-[10px] text-gray-400">
                  Sin ceros a la izquierda (0100 → 100). El lote se guarda POR
                  EVENTO y se respeta en cada importación: sin saltos raros ni
                  huecos al revertir. Si el archivo trae columna Dorsal (libre),
                  esa manda. La vista previa muestra el dorsal real de cada fila.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-lg bg-blue-50 border border-blue-100 p-3 text-xs text-blue-900 flex gap-2">
            <Info className="size-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p>
                Los encabezados se reconocen automáticamente: Cédula,
                Nombre, Apellido, Correo, Teléfono, Género, Fecha de
                nacimiento, Modalidad, Dorsal, Categoría, Talla, Equipo,
                Estado, Ciudad. Sin ceros a la izquierda ni puntos:
                «V-0012.345.678» y «12345678» son la misma cédula.
              </p>
              <p>
                La MODALIDAD se empareja de forma tolerante con las pestañas
                del evento: ignora mayúsculas/minúsculas y espacios, y
                reconoce «10k», «10K», «10 K», «10km» o «10» dentro de
                pestañas como «CARRERA 10K» o «CAMINATA 5K» (si es ambigua, la
                fila avisa y queda sin modalidad).
              </p>
              <p>
                Se omiten (sin duplicar) las cédulas ya inscritas en el
                evento y no se crean cuentas repetidas por correo. La
                CATEGORÍA se calcula sola con la fecha de nacimiento, el
                GÉNERO REAL de la fila y la pestaña de su modalidad — el
                texto de la columna Categoría del archivo solo manda si
                coincide con una categoría real compatible (Élite, Silla de
                Ruedas, Caminata…); nunca cruza género ni edad. La vista
                previa es la AUDITORÍA del lote: muestra sexo, nacimiento y
                modalidad del archivo, la categoría y el dorsal que recibirá
                cada fila, y si el dorsal cae en el tramo de su categoría.
                Los inscritos quedan CONFIRMADOS desde el primer momento
                (suman a los cupos).
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Paso 3: vista previa / confirmar */}
      {preview && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              2 · Vista previa — {preview.filename}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge className="bg-green-100 text-green-700 border border-green-200 hover:bg-green-100">
                <CheckCircle2 className="size-3 mr-1" /> {preview.okCount} listas
              </Badge>
              {preview.errorCount > 0 && (
                <Badge className="bg-red-100 text-red-700 border border-red-200 hover:bg-red-100">
                  <XCircle className="size-3 mr-1" /> {preview.errorCount} con error (se omiten)
                </Badge>
              )}
              {preview.warningCount > 0 && (
                <Badge className="bg-amber-100 text-amber-700 border border-amber-200 hover:bg-amber-100">
                  <AlertTriangle className="size-3 mr-1" /> {preview.warningCount} con avisos
                </Badge>
              )}
              <span className="text-xs text-gray-500 self-center">
                {preview.totalRows} filas leídas · destino: {preview.event.title}
              </span>
            </div>

            {preview.warningCount > 0 && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                Los avisos <strong>NO bloquean</strong> la importación: la fila
                se importa igual. El motivo exacto de cada fila está escrito en
                la columna Estado (ej. correo con cuenta existente, modalidad
                no reconocida).
              </p>
            )}

            {(preview.rangoFuera ?? 0) > 0 && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                <strong>Auditoría de rangos:</strong> {preview.rangoFuera}{" "}
                fila(s) con el dorsal previsto FUERA del tramo Desde–Hasta de
                su categoría asignada (columna «Rango»). Revisa el dorsal del
                archivo o el lote inicial antes de confirmar — al aprobar, el
                motor del panel respeta el tramo de cada categoría.
              </p>
            )}

            {preview.unmappedHeaders.length > 0 && (
              <p className="text-xs text-amber-700">
                Columnas no reconocidas (se ignoran):{" "}
                {preview.unmappedHeaders.join(", ")}
              </p>
            )}

            <div className="border rounded-lg overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-gray-50 sticky top-0">
                  <tr>
                    <th className="px-2 py-2 text-left">Fila</th>
                    <th className="px-2 py-2 text-left">Cédula</th>
                    <th className="px-2 py-2 text-left">Nombre</th>
                    <th className="px-2 py-2 text-left">Sexo</th>
                    <th className="px-2 py-2 text-left">Nacimiento</th>
                    <th className="px-2 py-2 text-left">Modalidad</th>
                    <th className="px-2 py-2 text-left">Edad</th>
                    <th className="px-2 py-2 text-left">Categoría (auto)</th>
                    <th className="px-2 py-2 text-left">Cuenta</th>
                    <th className="px-2 py-2 text-left">Dorsal</th>
                    <th className="px-2 py-2 text-left">Rango</th>
                    <th className="px-2 py-2 text-left">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {preview.rows.map((r) => (
                    <tr key={r.row} className={r.status === "error" ? "bg-red-50/60" : r.status === "warning" ? "bg-amber-50/50" : ""}>
                      <td className="px-2 py-1.5">{r.row}</td>
                      <td className="px-2 py-1.5 font-mono">
                        {r.data.documentType === "PASAPORTE" ? r.data.idNumber : r.data.idNumber}
                      </td>
                      <td className="px-2 py-1.5">
                        {r.data.firstName} {r.data.lastName}
                      </td>
                      <td className="px-2 py-1.5">
                        {r.data.gender ? (
                          <span
                            title={
                              r.plan?.sexoCsv &&
                              r.plan.sexoCsv.toUpperCase() !== r.data.gender
                                ? `Archivo: «${r.plan.sexoCsv}» → ${r.data.gender}`
                                : `Género ${r.data.gender} del archivo`
                            }
                          >
                            {r.data.gender}
                          </span>
                        ) : r.plan?.sexoCsv ? (
                          <span
                            className="text-amber-700"
                            title={`El género «${r.plan.sexoCsv}» del archivo no se reconoce (usa M/F, Masculino/Femenino…): la fila queda sin género`}
                          >
                            {r.plan.sexoCsv}
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 font-mono">
                        {r.data.dateOfBirth ? (
                          r.data.dateOfBirth
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5">
                        {r.data.distanceLabel ? (
                          r.data.distanceLabel
                        ) : r.data.distanceLabelRaw ? (
                          <span
                            className="text-amber-700"
                            title={`La modalidad "${r.data.distanceLabelRaw}" del archivo no coincide con las modalidades del evento — se deja sin modalidad`}
                          >
                            {r.data.distanceLabelRaw}
                          </span>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5">{r.plan?.edad ?? "—"}</td>
                      <td className="px-2 py-1.5">
                        {r.plan?.categoryName ? (
                          <span
                            title={r.plan.categoriaDetalle}
                            className={r.plan.categoriaMode === "especial" ? "text-purple-700 font-medium" : "text-gray-700"}
                          >
                            {r.plan.categoryName}
                            {r.plan.categoriaMode === "especial" && " ✦"}
                          </span>
                        ) : (
                          <span className="text-gray-400" title={r.plan?.categoriaDetalle || ""}>—</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5">
                        {r.plan?.accountAction === "nueva" ? (
                          <span className="text-blue-700" title="Se crea sin contraseña; el atleta la activa por correo">Nueva sin clave</span>
                        ) : r.plan?.accountAction === "existente" ? (
                          <span className="text-gray-500" title="El correo ya tiene cuenta (ej. prueba o familiar): se vincula y NO se duplica; cada inscripción recibe su propio correo">Ya tiene</span>
                        ) : (
                          <span className="text-gray-400" title="Sin correo en el archivo: la fila queda SIN_CORREO y no recibe correos">Sin correo</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5">
                        {r.plan?.dorsal != null ? (
                          <span
                            className="font-mono font-medium"
                            title={
                              r.plan.dorsalFuente === "archivo"
                                ? `Dorsal ${r.plan.dorsal} de la columna Dorsal del archivo (libre) — se respeta`
                                : `Dorsal ${r.plan.dorsal} del correlativo desde el lote inicial del evento`
                            }
                          >
                            #{r.plan.dorsal}
                          </span>
                        ) : r.status !== "error" ? (
                          <span
                            className="text-gray-400"
                            title="Sin lote inicial configurado: al confirmar, el motor del panel asigna el primer número libre del tramo de su categoría"
                          >
                            auto
                          </span>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5">
                        {r.plan?.rangoMatch === true ? (
                          <span
                            className="text-green-700 font-medium"
                            title={`El dorsal #${r.plan.dorsal} cae dentro del tramo Desde–Hasta de la categoría asignada${r.plan.categoriaAsignada ? ` (${r.plan.categoriaAsignada})` : ""}`}
                          >
                            ✓ en rango
                          </span>
                        ) : r.plan?.rangoMatch === false ? (
                          <span
                            className="text-red-700 font-medium"
                            title={
                              r.plan.rangoNota ||
                              "El dorsal queda fuera del tramo de la categoría asignada"
                            }
                          >
                            fuera
                          </span>
                        ) : r.status !== "error" ? (
                          <span
                            className="text-gray-400"
                            title="Sin veredicto: la categoría asignada no tiene tramo Desde–Hasta configurado (o la fila va con dorsal «auto» del motor)"
                          >
                            —
                          </span>
                        ) : (
                          <span className="text-gray-300">—</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5">
                        {r.status === "ok" ? (
                          <span className="text-green-700 font-medium">Lista</span>
                        ) : r.status === "warning" ? (
                          <div className="max-w-[240px]" title={r.message}>
                            <span className="text-amber-700 font-medium">Aviso</span>
                            {r.message && (
                              <div className="text-[10px] leading-tight text-amber-600 mt-0.5 break-words">
                                {r.message}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="max-w-[240px]" title={r.message}>
                            <span className="text-red-700 font-medium">Error (se omite)</span>
                            {r.message && (
                              <div className="text-[10px] leading-tight text-red-600 mt-0.5 break-words">
                                {r.message}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {progress && (
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3">
                <div className="flex items-center gap-2 text-sm text-blue-900">
                  <VbrLoader className="size-4" />
                  {progress.done < (preview.totalRows || 0) || !applying
                    ? `Procesando ${progress.done}/${progress.total}…`
                    : `Procesando ${progress.done}/${progress.total}…`}
                </div>
                <div className="mt-2 h-2 rounded-full bg-blue-100 overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all"
                    style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }}
                  />
                </div>
              </div>
            )}

            {summary && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex flex-wrap gap-x-6 gap-y-1">
                <span><strong>{summary.inserted}</strong> inscripciones confirmadas</span>
                <span><strong>{summary.accountsCreated}</strong> cuentas nuevas sin contraseña</span>
                {summary.accountsLinked > 0 && <span><strong>{summary.accountsLinked}</strong> cuentas vinculadas</span>}
                {summary.skipped > 0 && <span className="text-amber-700"><strong>{summary.skipped}</strong> omitidas</span>}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={apply} disabled={applying || preview.okCount + preview.warningCount === 0} className="gradient-primary text-white">
                {applying ? (
                  <>
                    <VbrLoader className="size-4 mr-2" />
                    Importando… (por lotes de 25, no cierres la pestaña)
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="size-4 mr-2" />
                    Confirmar e importar {preview.okCount + preview.warningCount} inscripciones
                  </>
                )}
              </Button>
              {!noAutoEmails && !applying && (
                <span className="text-xs text-amber-700 flex items-center gap-1">
                  <Mail className="size-3.5" />
                  Al confirmar se enviarán los correos automáticamente (pausa 1,2 s entre envíos)
                </span>
              )}
              <Button
                variant="outline"
                onClick={() => {
                  setPreview(null);
                  setFile(null);
                  if (inputRef.current) inputRef.current.value = "";
                }}
              >
                Cancelar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Flujo 2 pasos: AUDITORÍA, APROBACIÓN Y ENVÍO POR CATEGORÍA ── */}
      <Card id="auditoria-categorias">
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2 flex-wrap">
            <ShieldCheck className="size-4 text-red-500" />
            Auditoría y aprobación por categoría
            <span className="text-xs font-normal text-gray-500">
              — resumen dinámico de las categorías del evento, alertas
              automáticas y envío controlado de correos (flujo 2 pasos)
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!eventId ? (
            <p className="text-sm text-gray-500 py-2 text-center">
              Selecciona el evento arriba para auditar sus categorías, aprobar
              dorsales y enviar correos de los lotes.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-[220px] flex-1 max-w-sm">
                  <Select value={auditBatchId} onValueChange={(v) => setAuditBatchId(v)}>
                    <SelectTrigger className="h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__TODOS__">
                        Todo el evento (todas las inscripciones)
                      </SelectItem>
                      {(audit?.lotes || []).map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.filename}
                          {b.holdReview ? " · retenido" : ""}
                          {b.status === "REVERTED" ? " · revertido" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9"
                  onClick={loadAuditoria}
                  disabled={auditLoading}
                >
                  {auditLoading ? (
                    <VbrLoader className="size-3.5 mr-1" />
                  ) : (
                    <RefreshCw className="size-3.5 mr-1" />
                  )}
                  Actualizar
                </Button>
              </div>

              {auditLoading && !audit && (
                <p className="text-sm text-gray-500 flex items-center gap-2 py-2">
                  <VbrLoader className="size-4" /> Calculando la auditoría…
                </p>
              )}

              {audit && (
                <>
                  {/* Resumen del alcance */}
                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700 flex flex-wrap gap-x-5 gap-y-1">
                    <span>
                      <strong>{audit.totalGeneral}</strong> inscripciones activas en el alcance
                    </span>
                    {audit.rechazadas > 0 && (
                      <span className="text-red-600">
                        <strong>{audit.rechazadas}</strong> rechazadas (excluidas de la auditoría)
                      </span>
                    )}
                    {audit.lote && (
                      <span>
                        Lote filtrado: <strong>{audit.lote.filename}</strong>
                        {audit.lote.holdReview ? " (retenido — flujo 2 pasos)" : ""}
                      </span>
                    )}
                  </div>

                  {/* Acciones del alcance completo */}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-red-200 text-red-700 hover:bg-red-50"
                      onClick={() => aprobarDorsales()}
                      disabled={auditBusy !== null || auditLoading}
                      title="Aprobar TODOS los dorsales pendientes del alcance actual (evento o lote filtrado) — sin correos"
                    >
                      {auditBusy === "__TODOS__" ? (
                        <VbrLoader className="size-3.5 mr-1" />
                      ) : (
                        <ListChecks className="size-3.5 mr-1" />
                      )}
                      Aprobar dorsales del alcance
                    </Button>
                    <Button
                      size="sm"
                      className="gradient-primary text-white"
                      onClick={() => enviarCorreos()}
                      disabled={auditBusy !== null || auditLoading}
                      title="Envío EXPLÍCITO con conteo exacto: pide confirmación antes de salir ningún correo"
                    >
                      {auditBusy === "__envio__" ? (
                        <VbrLoader className="size-3.5 mr-1" />
                      ) : (
                        <Send className="size-3.5 mr-1" />
                      )}
                      Enviar correos pendientes
                    </Button>
                    {auditProgress && (
                      <span className="text-xs text-blue-700 flex items-center gap-2">
                        <VbrLoader className="size-3.5" />
                        Enviando {auditProgress.done}/{auditProgress.total}…
                      </span>
                    )}
                  </div>

                  {/* Una tarjeta por categoría configurada del evento */}
                  <div className="grid gap-3 lg:grid-cols-2">
                    {[
                      ...audit.categorias,
                      ...(audit.sinCategoria ? [audit.sinCategoria] : []),
                    ].map((cat) => {
                      const pendientesAprobar = cat.total - cat.aprobados;
                      const nAlertas =
                        cat.alertas.duplicados.length +
                        cat.alertas.fueraRango.length +
                        cat.alertas.edadInconsistente.length +
                        cat.alertas.correoInvalido.length;
                      return (
                        <div
                          key={cat.categoryId}
                          className={`rounded-lg border p-3 space-y-2 ${
                            nAlertas > 0
                              ? "border-red-200 bg-red-50/40"
                              : "border-gray-200"
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold text-gray-900">
                                {cat.nombre}
                              </p>
                              <p className="text-[11px] text-gray-500">
                                Tramo preestablecido:{" "}
                                {cat.rango.desde != null && cat.rango.hasta != null
                                  ? `#${cat.rango.desde}–#${cat.rango.hasta}`
                                  : "sin tramo fijo (automático)"}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {cat.aprobados > 0 && (
                                <Badge className="bg-emerald-100 text-emerald-700 border border-emerald-200 hover:bg-emerald-100">
                                  {cat.aprobados} aprobados
                                </Badge>
                              )}
                              {cat.borradores > 0 && (
                                <Badge className="bg-amber-100 text-amber-800 border border-amber-200 hover:bg-amber-100">
                                  {cat.borradores} en revisión
                                </Badge>
                              )}
                              {cat.flujoNormal > 0 && (
                                <Badge variant="outline" className="text-gray-500">
                                  {cat.flujoNormal} flujo normal
                                </Badge>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1 text-[11px] text-gray-600">
                            <span>
                              Total inscritos: <strong>{cat.total}</strong>
                            </span>
                            <span>
                              Con dorsal: <strong>{cat.conDorsal}</strong>
                            </span>
                            <span className={cat.sinDorsal > 0 ? "text-amber-700" : ""}>
                              Sin dorsal: <strong>{cat.sinDorsal}</strong>
                            </span>
                            <span>
                              Correos enviados: <strong>{cat.correo.enviado}</strong>
                            </span>
                            <span>
                              Pendientes: <strong>{cat.correo.pendiente}</strong>
                            </span>
                            <span className={cat.correo.error > 0 ? "text-red-600" : ""}>
                              Error: <strong>{cat.correo.error}</strong> · sin correo:{" "}
                              <strong>{cat.correo.sinCorreo}</strong>
                            </span>
                          </div>

                          {nAlertas > 0 && (
                            <div className="rounded-md border border-red-200 bg-white p-2 space-y-1">
                              <p className="text-[11px] font-semibold text-red-700 flex items-center gap-1">
                                <AlertTriangle className="size-3" />
                                Alertas automáticas ({nAlertas})
                              </p>
                              {cat.alertas.duplicados.map((a) => (
                                <p
                                  key={`d-${a.id}`}
                                  className="text-[11px] text-red-700 break-words"
                                >
                                  • Dorsal duplicado — {a.nombre}
                                  {a.dorsal != null ? ` (#${a.dorsal})` : ""}: {a.detalle}
                                </p>
                              ))}
                              {cat.alertas.fueraRango.map((a) => (
                                <p
                                  key={`r-${a.id}`}
                                  className="text-[11px] text-red-700 break-words"
                                >
                                  • Fuera de rango — {a.nombre}
                                  {a.dorsal != null ? ` (#${a.dorsal})` : ""}: {a.detalle}
                                </p>
                              ))}
                              {cat.alertas.edadInconsistente.map((a) => (
                                <p
                                  key={`e-${a.id}`}
                                  className="text-[11px] text-amber-700 break-words"
                                >
                                  • Edad — {a.nombre}
                                  {a.dorsal != null ? ` (#${a.dorsal})` : ""}: {a.detalle}
                                </p>
                              ))}
                              {cat.alertas.correoInvalido.map((a) => (
                                <p
                                  key={`c-${a.id}`}
                                  className="text-[11px] text-amber-700 break-words"
                                >
                                  • Correo inválido — {a.nombre}
                                  {a.dorsal != null ? ` (#${a.dorsal})` : ""}: {a.detalle}
                                </p>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap gap-2 pt-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 border-red-200 text-red-700 hover:bg-red-50"
                              onClick={() => aprobarDorsales(cat)}
                              disabled={
                                auditBusy !== null ||
                                auditLoading ||
                                pendientesAprobar === 0
                              }
                              title="Aprueba los dorsales de ESTA categoría sin tocar las demás — numeración congelada en el audit log, sin correos"
                            >
                              {auditBusy === cat.categoryId ? (
                                <VbrLoader className="size-3 mr-1" />
                              ) : (
                                <ListChecks className="size-3 mr-1" />
                              )}
                              Aprobar dorsales ({pendientesAprobar})
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8"
                              onClick={() => enviarCorreos(cat)}
                              disabled={auditBusy !== null || auditLoading}
                              title="Envío explícito con conteo exacto para esta categoría — nunca reenvía a ya enviados"
                            >
                              <Mail className="size-3 mr-1" />
                              Enviar correos de esta categoría
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <p className="text-[11px] text-gray-400">
                    Flujo 2 pasos de lotes: 1) importar con «Retener correos
                    hasta revisión» (filas en BORRADOR, sin correos) → 2)
                    aprobar dorsales por categoría (numeración congelada en el
                    audit log, sin correos) → 3) botón «Enviar correos» con
                    conteo exacto (nunca reenvía a ya enviados; reintentar solo
                    toca fallidos). Las inscripciones individuales por la web
                    siguen su flujo actual intacto.
                  </p>
                </>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {/* Historial de lotes */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <History className="size-4 text-gray-500" />
            Historial de lotes importados
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!eventId ? (
            <p className="text-sm text-gray-500 py-4 text-center">
              Selecciona arriba el evento para ver SOLO sus lotes importados —
              el historial está aislado por evento.
            </p>
          ) : batches.length === 0 ? (
            <p className="text-sm text-gray-500 py-4 text-center">
              Este evento aún no tiene importaciones registradas.
            </p>
          ) : (
            <div className="space-y-3">
              {batches.map((b) => (
                <div key={b.id} className="border rounded-lg p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">
                        {b.filename}{" "}
                        <span className="font-normal text-gray-500">
                          → {b.eventTitle}
                        </span>
                      </p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {fechaVE(b.createdAt)} ·{" "}
                        {b.status === "APPLIED" ? (
                          <>
                            {b.currentRows} inscripciones activas del lote
                            {b.skippedRows > 0 && ` · ${b.skippedRows} omitidas`}
                          </>
                        ) : (
                          <span className="text-orange-600">
                            REVERTIDO{" "}
                            {b.revertedAt && `(${fechaVE(b.revertedAt)})`}
                          </span>
                        )}
                      </p>
                      {b.notes && (
                        <p className="text-[11px] text-gray-400 mt-1 max-w-xl break-words">
                          {b.notes}
                        </p>
                      )}
                    </div>
                    {b.status === "APPLIED" && b.currentRows > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-red-600 hover:bg-red-50 shrink-0"
                        onClick={() => revert(b)}
                        disabled={revertingId === b.id}
                      >
                        {revertingId === b.id ? (
                          <VbrLoader className="size-3.5 mr-1" />
                        ) : (
                          <RotateCcw className="size-3.5 mr-1" />
                        )}
                        Revertir lote
                      </Button>
                    )}
                    {b.currentRows === 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-gray-500 hover:bg-gray-50 shrink-0"
                        onClick={() => eliminarDelHistorial(b)}
                        disabled={deletingId === b.id}
                        title="Elimina SOLO esta entrada del historial (0 inscripciones activas — no se borra ninguna inscripción)"
                      >
                        {deletingId === b.id ? (
                          <VbrLoader className="size-3.5 mr-1" />
                        ) : (
                          <Trash2 className="size-3.5 mr-1" />
                        )}
                        Eliminar del historial
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          <Separator className="my-4" />
          <p className="text-xs text-gray-400">
            Revertir un lote SOLO elimina las inscripciones creadas por esa
            carga (por evento) y libera sus dorsales. «Eliminar del historial»
            solo aparece con 0 inscripciones activas y borra únicamente la
            entrada del historial — nunca inscripciones. El historial está
            aislado por evento: jamás se muestran ni se borran lotes de otros
            eventos, ni inscripciones manuales o públicas.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
