"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Users,
  Search,
  KeyRound,
  Copy,
  Check,
  AlertTriangle,
  RefreshCw,
  Pencil,
  Download,
  FileSpreadsheet,
  Upload,
  Trash2,
  MailCheck,
  MailX,
  ShieldAlert,
  ShieldCheck,
  Ban,
  Info,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { VbrLoader } from "@/components/VbrLoader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PARENTESCOS, PAISES_RESIDENCIA, CODIGOS_TELEFONO, CODIGO_DEFAULT, codigoParaPais, splitTelefono, joinTelefono, TIPOS_DOCUMENTO, placeholderDocumento } from "@/lib/venezuela-data";
import { shirtSizeProfileOptions } from "@/lib/shirt-sizes";
import { inferDocumentType } from "@/lib/cedula";
import { useToast } from "@/hooks/use-toast";

/**
 * Panel: Usuarios (cuentas de la comunidad)
 *
 * - Lista las cuentas registradas (correo, nombre, vinculación con Runner).
 * - "Clave temporal": el admin asigna una contraseña a mano o genera una
 *   temporal legible — el rescate oficial cuando RESEND_API_KEY aún no está
 *   configurada (el flujo público lo indica en la pantalla de recuperación).
 * - La clave generada se muestra UNA sola vez para copiarla/compartirla.
 * - "Editar ficha": modal para actualizar los datos del usuario/atleta
 *   (nombres, apellidos, cédula, correos, teléfono, fecha de nacimiento,
 *   género, talla, equipo/ciudad y contacto de emergencia). La normalización,
 *   validación, unicidad y sincronización con inscripciones las hace el
 *   endpoint PUT /api/admin/users/[id].
 */

interface UserRow {
  id: string;
  email: string;
  nombre: string;
  role: string;
  createdAt: string;
  emailVerified: boolean;
  blocked: boolean;
  blockedReason?: string | null;
  runnerId: string | null;
  runner?: {
    cedula: string;
    documentType: string;
    nombres: string;
    apellidos: string;
    fechaNacimiento: string;
    genero: string;
    email: string | null;
    telefono: string | null;
    pais: string | null;
    estado: string | null;
    ciudad: string | null;
    team: string | null;
    tallaFranela: string | null;
    _count?: { registrations: number };
  } | null;
}

interface ImportReport {
  ok: boolean;
  archivo: string;
  totalFilas: number;
  creados: number;
  omitidos: number;
  detalle: {
    creados: {
      fila: number;
      nombre: string;
      correo: string;
      claveGenerada: string | null;
    }[];
    omitidos: { fila: number; dato: string; motivo: string }[];
  };
}

interface EditForm {
  accountEmail: string;
  documentType: string; // CEDULA (V) | EXTRANJERO (E) | PASAPORTE (P) | OTRO
  cedula: string;
  nombres: string;
  apellidos: string;
  fechaNacimiento: string; // YYYY-MM-DD
  genero: string; // "M" | "F" | ""
  emailContacto: string;
  pais: string;
  phoneCode: string; // "" = Otro código
  telefono: string; // COMPLETO con prefijo internacional
  tallaFranela: string;
  team: string;
  ciudad: string;
  contactoEmergenciaNombre: string;
  contactoEmergenciaTelefono: string;
  contactoEmergenciaParentesco: string;
}

const EMPTY_EDIT_FORM: EditForm = {
  accountEmail: "",
  documentType: "CEDULA",
  cedula: "",
  nombres: "",
  apellidos: "",
  fechaNacimiento: "",
  genero: "",
  emailContacto: "",
  pais: "Venezuela",
  phoneCode: CODIGO_DEFAULT,
  telefono: "",
  tallaFranela: "",
  team: "",
  ciudad: "",
  contactoEmergenciaNombre: "",
  contactoEmergenciaTelefono: "",
  contactoEmergenciaParentesco: "",
};

// Mismo estilo del Input del panel, para los selects nativos del modal
const SELECT_CLS =
  "flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";

// Fecha guardada como DateTime (mediodía UTC) → YYYY-MM-DD para el input date
const isoToFecha = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = new Date(iso);
  return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};

const fecha = (iso: string) =>
  new Date(iso).toLocaleDateString("es-VE", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

// Etiquetas legibles para el récord completo de la tabla
const TIPO_DOC_LABEL: Record<string, string> = {
  CEDULA: "Cédula",
  EXTRANJERO: "Extranjería",
  PASAPORTE: "Pasaporte",
  OTRO: "Otro",
};

const GENERO_LABEL: Record<string, string> = {
  M: "Masculino",
  F: "Femenino",
};

// Edad exacta (años cumplidos a hoy) a partir de la fecha de nacimiento
const edadDesde = (iso: string | null | undefined): number | "" => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const hoy = new Date();
  let edad = hoy.getFullYear() - d.getFullYear();
  const m = hoy.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && hoy.getDate() < d.getDate())) edad--;
  return edad >= 0 && edad < 130 ? edad : "";
};

export default function UsuariosPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [message, setMessage] = useState("");
  const [total, setTotal] = useState(0);
  const { toast } = useToast();

  // Exportación e importación (base de datos de usuarios)
  const [exporting, setExporting] = useState<"xlsx" | "csv" | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  const [importError, setImportError] = useState("");
  const importInputRef = useRef<HTMLInputElement>(null);

  // Eliminación completa de usuario
  const [deleteUser, setDeleteUser] = useState<UserRow | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deleteInscripciones, setDeleteInscripciones] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [deleteResult, setDeleteResult] = useState("");
  const [deleteError, setDeleteError] = useState("");
  // ── Bloqueo/restricción de cuentas (individual y por selección) ──
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(new Set());
  const [bulkBlockWorking, setBulkBlockWorking] = useState(false);

  // Modal de contraseña
  const [dialogUser, setDialogUser] = useState<UserRow | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [generated, setGenerated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Modal de edición de ficha
  const [editId, setEditId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  // Origen de los datos mostrados en el modal (lo calcula el servidor GET):
  // "vinculado" = ficha real ya vinculada · "email"/"cedula"/"inscripcion" =
  // el GET encontró y vinculó la ficha por correo/cédula o toma el snapshot
  // de la inscripción (al guardar se crea y vincula la ficha real).
  const [runnerFuente, setRunnerFuente] = useState<string | null>(null);
  const [vinculadoAuto, setVinculadoAuto] = useState(false);
  const [editLoading, setEditLoading] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState("");
  const [editSaved, setEditSaved] = useState(false);
  const [noRunner, setNoRunner] = useState(false);
  const [form, setForm] = useState<EditForm>(EMPTY_EDIT_FORM);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/users${q ? `?q=${encodeURIComponent(q)}` : ""}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setUsers(data?.users || []);
        setTotal(data?.total || data?.users?.length || 0);
      } else {
        setMessage("No se pudieron cargar los usuarios");
      }
    } catch {
      setMessage("No se pudieron cargar los usuarios");
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    setLoading(true);
    const t = setTimeout(load, 250); // debounce del buscador
    return () => clearTimeout(t);
  }, [load]);

  // ── Bloquear / desbloquear cuentas (individual o por selección) ──
  // Una cuenta bloqueada no puede iniciar sesión ni registrarse: recibe un
  // mensaje claro y profesional con el contacto del organizador. Sus
  // sesiones activas mueren en el siguiente guard del servidor.
  const setBloqueo = async (
    targets: { ids: string[]; cedulas: string[]; label: string },
    action: "bloquear" | "desbloquear"
  ) => {
    if (targets.ids.length === 0 && targets.cedulas.length === 0) return;
    const verbo = action === "bloquear" ? "bloquear" : "desbloquear";
    let reason = "";
    if (action === "bloquear") {
      const input = window.prompt(
        `Motivo de la restricción (opcional) para ${targets.ids.length} cuenta(s):\n\nEl usuario verá: «Tu cuenta está temporalmente restringida por el organizador…»`,
        ""
      );
      if (input === null) return; // cancelado
      reason = input.trim();
    }
    setBulkBlockWorking(true);
    try {
      const res = await fetch("/api/admin/users/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          ids: targets.ids,
          cedulas: targets.cedulas,
          reason,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Error al actualizar las cuentas");
      const verbos = data.ok === 1 ? "cuenta actualizada" : "cuentas actualizadas";
      setMessage(
        `${data.ok} ${verbos} (${verbo})${
          data.protegidas ? ` — ${data.protegidas} admin protegida(s) sin cambios` : ""
        }${data.fail ? ` — ${data.fail} fallaron` : ""} · ${targets.label}`
      );
      setSelectedUserIds(new Set());
      load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Error al actualizar las cuentas");
    } finally {
      setBulkBlockWorking(false);
    }
  };

  const toggleUserSelect = (id: string) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleUserSelectAll = () => {
    const allSelected =
      users.length > 0 && users.every((u) => selectedUserIds.has(u.id));
    setSelectedUserIds(
      allSelected ? new Set() : new Set(users.map((u) => u.id))
    );
  };

  // ── Descarga auxiliar (blob → archivo con Content-Disposition) ──
  const descargarBlob = (blob: Blob, nombre: string) => {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  // ── Exportar la base de usuarios a Excel o CSV (completa o filtrada por q) ──
  const exportarUsuarios = async (formato: "xlsx" | "csv") => {
    setExporting(formato);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      params.set("formato", formato);
      const res = await fetch(`/api/admin/export/usuarios?${params.toString()}`);
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error || "Error al exportar");
      }
      const blob = await res.blob();
      descargarBlob(
        blob,
        `usuarios-vbr-${new Date().toISOString().slice(0, 10)}.${formato}`
      );
      toast({
        title: "Exportación exitosa",
        description: `Base de usuarios descargada en ${formato.toUpperCase()}${
          q.trim() ? " (filtrada)" : " (completa)"
        }.`,
      });
    } catch (error) {
      toast({
        title: "Error de exportación",
        description:
          error instanceof Error ? error.message : "Error desconocido",
        variant: "destructive",
      });
    } finally {
      setExporting(null);
    }
  };

  // ── Importar usuarios desde Excel/CSV (sin duplicar por documento) ──
  const importarUsuarios = async () => {
    if (!importFile || importing) return;
    setImporting(true);
    setImportError("");
    setImportReport(null);
    try {
      const fd = new FormData();
      fd.append("archivo", importFile);
      const res = await fetch("/api/admin/users/importar", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setImportError(data?.error || "No se pudo importar el archivo");
        return;
      }
      setImportReport(data as ImportReport);
      load(); // refresca la tabla detrás del modal
    } catch {
      setImportError("Error de conexión al importar");
    } finally {
      setImporting(false);
    }
  };

  // Plantilla CSV de ejemplo para la carga histórica (descarga directa)
  const descargarPlantilla = () => {
    const contenido =
      "\uFEFF" +
      [
        "Nombres,Apellidos,Tipo de Documento,Número de Documento,Fecha de Nacimiento,Sexo,Correo,Teléfono,País,Estado,Ciudad,Equipo",
        "Juan,Pérez,CEDULA,V12345678,15/03/1990,M,juan@ejemplo.com,0412-1234567,Venezuela,Distrito Capital,Caracas,Team VBR",
        "María,González,PASAPORTE,AB123456,22/08/1995,F,maria@ejemplo.com,+57 300 1234567,Colombia,Bogotá D.C.,Bogotá,",
      ].join("\r\n");
    descargarBlob(
      new Blob([contenido], { type: "text/csv;charset=utf-8" }),
      "plantilla-usuarios-vbr.csv"
    );
  };

  // ── Eliminación COMPLETA del usuario (Turso: cuenta + tokens + ficha +
  //    inscripciones según la decisión del admin) ──
  const eliminarUsuario = async () => {
    if (!deleteUser || deleting) return;
    setDeleteError("");
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/users/${deleteUser.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmar: deleteConfirmText.trim(),
          eliminarInscripciones: deleteInscripciones,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setDeleteError(data?.error || "No se pudo eliminar el usuario");
        return;
      }
      const d = data?.detalles || {};
      setDeleteResult(
        `${data?.message || "Cuenta eliminada."} (Ficha deportiva: ${
          d.fichaDeportivaEliminada ? "eliminada" : "no tenía"
        }; inscripciones borradas: ${d.inscripcionesBorradas ?? 0}.)`
      );
      load();
    } catch {
      setDeleteError("Error de conexión");
    } finally {
      setDeleting(false);
    }
  };

  const openDialog = (u: UserRow) => {
    setDialogUser(u);
    setNewPassword("");
    setGenerated(null);
    setCopied(false);
    setMessage("");
  };

  const closeDialog = () => {
    setDialogUser(null);
    setNewPassword("");
    setGenerated(null);
    setCopied(false);
  };

  const assignPassword = async () => {
    if (!dialogUser) return;
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch(`/api/admin/users/${dialogUser.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: newPassword.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(data?.error || "No se pudo asignar la contraseña");
        return;
      }
      if (data?.temporaryPassword) {
        setGenerated(data.temporaryPassword);
      } else {
        setMessage(`Contraseña actualizada para ${dialogUser.email}.`);
      }
    } catch {
      setMessage("Error de conexión");
    } finally {
      setSaving(false);
    }
  };

  const copyPassword = async () => {
    if (!generated) return;
    try {
      await navigator.clipboard.writeText(generated);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard puede fallar sin HTTPS en dev — el texto queda visible para copiar a mano
    }
  };

  // ── Edición de ficha ──
  const setField = (k: keyof EditForm, v: string) =>
    setForm((f) => ({ ...f, [k]: v }));

  const openEdit = async (u: UserRow) => {
    setEditId(u.id);
    setEditTitle(u.email);
    setEditLoading(true);
    setEditError("");
    setEditSaved(false);
    setSavingEdit(false);
    setForm(EMPTY_EDIT_FORM);
    setNoRunner(!u.runnerId);
    setRunnerFuente(null);
    setVinculadoAuto(false);
    try {
      const res = await fetch(`/api/admin/users/${u.id}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(data?.error || "No se pudo cargar la ficha");
        return;
      }
      const r = data?.user?.runner ?? null;
      const titulo =
        r && (r.nombres || r.apellidos)
          ? `${r.nombres} ${r.apellidos}`.trim()
          : data?.user?.email || u.email;
      setEditTitle(titulo);
      setNoRunner(!data?.user?.runnerId);
      setRunnerFuente(data?.runnerFuente ?? (r ? "vinculado" : null));
      setVinculadoAuto(Boolean(data?.vinculado));
      const telSplit = splitTelefono(r?.telefono || "", "");
      const docGuardado = r?.documentType || "";
      setForm({
        accountEmail: data?.user?.email || u.email,
        documentType:
          docGuardado === "CEDULA" ||
          docGuardado === "EXTRANJERO" ||
          docGuardado === "PASAPORTE" ||
          docGuardado === "OTRO"
            ? docGuardado
            : inferDocumentType(r?.cedula || ""),
        cedula: r?.cedula || "",
        nombres: r?.nombres || "",
        apellidos: r?.apellidos || "",
        fechaNacimiento: isoToFecha(r?.fechaNacimiento),
        genero: r?.genero || "",
        emailContacto: r?.email || "",
        pais: r?.pais || "Venezuela",
        phoneCode: telSplit.codigo || codigoParaPais(r?.pais || "Venezuela"),
        telefono: r?.telefono || "",
        tallaFranela: r?.tallaFranela || "",
        team: r?.team || "",
        ciudad: r?.ciudad || "",
        contactoEmergenciaNombre: r?.contactoEmergenciaNombre || "",
        contactoEmergenciaTelefono: r?.contactoEmergenciaTelefono || "",
        contactoEmergenciaParentesco: r?.contactoEmergenciaParentesco || "",
      });
    } catch {
      setEditError("Error de conexión al cargar la ficha");
    } finally {
      setEditLoading(false);
    }
  };

  const closeEdit = () => {
    setEditId(null);
    setEditError("");
    setEditSaved(false);
    setForm(EMPTY_EDIT_FORM);
    setRunnerFuente(null);
    setVinculadoAuto(false);
  };

  const saveEdit = async () => {
    if (!editId || savingEdit) return;
    setEditError("");

    // Validación ligera en el cliente (la autoridad es el servidor)
    if (!form.accountEmail.trim()) {
      setEditError("El correo de la cuenta es obligatorio.");
      return;
    }
    const tieneFicha = !noRunner || form.cedula.trim().length > 0;
    if (tieneFicha) {
      if (!form.nombres.trim() || !form.apellidos.trim()) {
        setEditError("Nombre y apellido del atleta son obligatorios.");
        return;
      }
      if (!form.cedula.trim()) {
        setEditError("La cédula es obligatoria en la ficha del atleta.");
        return;
      }
      if (!form.fechaNacimiento) {
        setEditError("La fecha de nacimiento es obligatoria.");
        return;
      }
    }

    setSavingEdit(true);
    try {
      const res = await fetch(`/api/admin/users/${editId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setEditError(data?.error || "No se pudieron guardar los cambios");
        return;
      }
      setEditSaved(true); // estado de confirmación dentro del modal
      load(); // refresca la tabla detrás del modal
    } catch {
      setEditError("Error de conexión");
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Users className="size-6 text-blue-600" />
            Usuarios
          </h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Récord completo de las personas registradas en el portal: ficha del
            atleta, contacto, domicilio, fecha de registro y estado de cuenta.
            Exporta la base completa o filtrada a Excel/CSV, importa data
            histórica sin duplicar por documento y elimina cuentas por completo
            cuando corresponda.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportarUsuarios("xlsx")}
            disabled={exporting !== null}
            className="gap-1.5"
          >
            {exporting === "xlsx" ? (
              <VbrLoader className="size-3.5" />
            ) : (
              <FileSpreadsheet className="size-3.5" />
            )}
            Exportar Excel
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => exportarUsuarios("csv")}
            disabled={exporting !== null}
            className="gap-1.5"
          >
            {exporting === "csv" ? (
              <VbrLoader className="size-3.5" />
            ) : (
              <Download className="size-3.5" />
            )}
            Exportar CSV
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setImportFile(null);
              setImportReport(null);
              setImportError("");
              if (importInputRef.current) importInputRef.current.value = "";
              setImportOpen(true);
            }}
            className="gap-1.5"
          >
            <Upload className="size-3.5" />
            Importar
          </Button>
          <Button size="sm" variant="outline" onClick={() => { setLoading(true); load(); }}>
            <RefreshCw className="size-3.5 mr-1" /> Actualizar
          </Button>
        </div>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
        <Input
          placeholder="Buscar por correo, nombre o documento…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="pl-9"
        />
        {!loading && (
          <p className="absolute -bottom-6 left-9 text-[11px] text-muted-foreground">
            {total} cuenta{total === 1 ? "" : "s"} registrada
            {total === 1 ? "" : "s"}
            {q.trim() ? " (filtro activo — la exportación respeta la búsqueda)" : ""}
          </p>
        )}
      </div>

      {/* Barra de bloqueo/desbloqueo por selección */}
      {selectedUserIds.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
          <span className="text-sm font-medium text-amber-800">
            {selectedUserIds.size} seleccionada{selectedUserIds.size === 1 ? "" : "s"}
          </span>
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <Button
              size="sm"
              variant="outline"
              disabled={bulkBlockWorking}
              onClick={() =>
                setBloqueo(
                  { ids: Array.from(selectedUserIds), cedulas: [], label: "por selección" },
                  "bloquear"
                )
              }
              className="border-red-300 text-red-700 hover:bg-red-50"
            >
              {bulkBlockWorking ? <VbrLoader className="size-3.5 mr-1" /> : <Ban className="size-3.5 mr-1" />}
              Bloquear seleccionadas
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={bulkBlockWorking}
              onClick={() =>
                setBloqueo(
                  { ids: Array.from(selectedUserIds), cedulas: [], label: "por selección" },
                  "desbloquear"
                )
              }
              className="border-emerald-300 text-emerald-700 hover:bg-emerald-50"
            >
              <ShieldCheck className="size-3.5 mr-1" />
              Desbloquear seleccionadas
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={bulkBlockWorking}
              onClick={() => setSelectedUserIds(new Set())}
            >
              Deseleccionar
            </Button>
          </div>
        </div>
      )}

      {message && (
        <p className="text-xs rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
          {message}
        </p>
      )}

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <p className="text-sm text-muted-foreground p-6 flex items-center gap-2">
              <VbrLoader className="size-4" /> Cargando usuarios…
            </p>
          ) : users.length === 0 ? (
            <p className="text-sm text-muted-foreground p-6">
              {q ? "Sin resultados para la búsqueda." : "Todavía no hay cuentas registradas."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 border-b">
                  <tr className="text-left">
                    <th className="px-3 py-3">
                      <input
                        type="checkbox"
                        aria-label="Seleccionar todas las cuentas de la página"
                        checked={users.length > 0 && users.every((u) => selectedUserIds.has(u.id))}
                        onChange={toggleUserSelectAll}
                        className="size-4 accent-red-600"
                      />
                    </th>
                    <th className="px-4 py-3 font-medium">Usuario</th>
                    <th className="px-4 py-3 font-medium">Correo y estado</th>
                    <th className="px-4 py-3 font-medium">Documento</th>
                    <th className="px-4 py-3 font-medium">Nacimiento</th>
                    <th className="px-4 py-3 font-medium">Sexo</th>
                    <th className="px-4 py-3 font-medium">Contacto y domicilio</th>
                    <th className="px-4 py-3 font-medium">Registro</th>
                    <th className="px-4 py-3 font-medium text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const edad = edadDesde(u.runner?.fechaNacimiento);
                    return (
                    <tr key={u.id} className={cn("border-b last:border-0 hover:bg-muted/30 align-top", u.blocked && "bg-red-50/60")}>
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar cuenta de ${u.email}`}
                          checked={selectedUserIds.has(u.id)}
                          onChange={() => toggleUserSelect(u.id)}
                          className="size-4 accent-red-600"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium text-foreground">
                          {u.runner?.nombres || u.runner?.apellidos
                            ? `${u.runner?.nombres || ""} ${u.runner?.apellidos || ""}`.trim()
                            : u.nombre || "—"}
                        </span>
                        {u.role && u.role !== "user" && (
                          <Badge variant="secondary" className="ml-2 text-[10px] uppercase">
                            {u.role}
                          </Badge>
                        )}
                        {u.blocked && (
                          <Badge className="ml-1.5 text-[10px] bg-red-100 text-red-800 border border-red-300" variant="outline" title={u.blockedReason || "Cuenta restringida por el organizador"}>
                            <Ban className="size-2.5 mr-1" /> Bloqueada
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-muted-foreground break-all">{u.email}</span>
                        {u.emailVerified ? (
                          <Badge className="ml-1.5 text-[10px] bg-green-100 text-green-800 border border-green-200" variant="outline">
                            <MailCheck className="size-2.5 mr-1" /> Verificada
                          </Badge>
                        ) : (
                          <Badge className="ml-1.5 text-[10px] bg-amber-100 text-amber-800 border border-amber-200" variant="outline">
                            <MailX className="size-2.5 mr-1" /> Sin confirmar
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {u.runner ? (
                          <>
                            <Badge variant="outline" className="mr-1.5 text-[10px]">
                              {TIPO_DOC_LABEL[u.runner.documentType || ""] || u.runner.documentType || "Doc."}
                            </Badge>
                            <span className="text-xs text-foreground">{u.runner.cedula}</span>
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">
                        {u.runner?.fechaNacimiento
                          ? `${isoToFecha(u.runner.fechaNacimiento)}${edad !== "" ? ` · ${edad} años` : ""}`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">
                        {u.runner?.genero
                          ? GENERO_LABEL[u.runner.genero] || u.runner.genero
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">
                        {u.runner?.telefono || u.runner?.pais || u.runner?.estado || u.runner?.ciudad ? (
                          <>
                            {u.runner?.telefono && (
                              <span className="block">{u.runner.telefono}</span>
                            )}
                            <span className="block">
                              {[u.runner?.pais, u.runner?.estado, u.runner?.ciudad]
                                .filter(Boolean)
                                .join(" · ") || "—"}
                            </span>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">
                        {fecha(u.createdAt)}
                        {u.runner?._count?.registrations != null && (
                          <span className="block text-[11px]">
                            {u.runner._count.registrations} inscrip.
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={bulkBlockWorking || u.role === "admin"}
                            onClick={() =>
                              setBloqueo(
                                {
                                  ids: [u.id],
                                  cedulas: u.runner?.cedula ? [u.runner.cedula] : [],
                                  label: u.email,
                                },
                                u.blocked ? "desbloquear" : "bloquear"
                              )
                            }
                            className={cn(
                              "gap-1.5",
                              u.blocked
                                ? "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                : "border-red-200 text-red-600 hover:bg-red-50"
                            )}
                            title={
                              u.role === "admin"
                                ? "Las cuentas admin no se bloquean"
                                : u.blocked
                                  ? "Quitar la restricción de la cuenta"
                                  : "Restringir: no podrá iniciar sesión ni registrarse"
                            }
                          >
                            {u.blocked ? <ShieldCheck className="size-3.5" /> : <Ban className="size-3.5" />}
                            {u.blocked ? "Desbloquear" : "Bloquear"}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEdit(u)}
                            className="gap-1.5"
                          >
                            <Pencil className="size-3.5" />
                            Editar
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openDialog(u)}
                            className="gap-1.5"
                          >
                            <KeyRound className="size-3.5" />
                            Clave
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setDeleteUser(u);
                              setDeleteConfirmText("");
                              setDeleteInscripciones(true);
                              setDeleteResult("");
                              setDeleteError("");
                            }}
                            className="gap-1.5 border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="size-3.5" />
                            Eliminar
                          </Button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!dialogUser} onOpenChange={(open) => !open && closeDialog()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-blue-600" />
              Clave para {dialogUser?.email}
            </DialogTitle>
            <DialogDescription>
              Deja el campo vacío para generar una clave temporal legible, o
              escribe la que quieras asignarle (mínimo 6 caracteres).
            </DialogDescription>
          </DialogHeader>

          {generated ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-3 text-center">
                <p className="text-xs text-blue-700 mb-1.5">
                  Clave temporal generada — se muestra <strong>solo una vez</strong>
                </p>
                <p className="text-2xl font-mono font-bold tracking-wider text-blue-900 select-all">
                  {generated}
                </p>
              </div>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={copyPassword} className="gap-1.5">
                  {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                  {copied ? "Copiada" : "Copiar"}
                </Button>
                <Button onClick={closeDialog}>Listo</Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="new-password">Nueva contraseña</Label>
                <Input
                  id="new-password"
                  type="text"
                  placeholder="Vacío = generar temporal"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <p className="text-xs flex items-start gap-1.5 text-muted-foreground">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-500" />
                Al guardar se invalidan los enlaces de recuperación pendientes
                del usuario y la contraseña anterior deja de funcionar.
              </p>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={closeDialog}>Cancelar</Button>
                <Button onClick={assignPassword} disabled={saving} className="gap-1.5">
                  {saving && <VbrLoader className="size-3.5" />}
                  Guardar clave
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Modal: Editar ficha del usuario/atleta ── */}
      <Dialog open={!!editId} onOpenChange={(open) => { if (!open && !savingEdit) closeEdit(); }}>
        <DialogContent className="sm:max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="size-4 text-blue-600" />
              Editar ficha{editTitle ? ` — ${editTitle}` : ""}
            </DialogTitle>
            <DialogDescription>
              Actualiza los datos del usuario/atleta. Los cambios se guardan
              directamente en la base de datos.
            </DialogDescription>
          </DialogHeader>

          {editLoading ? (
            <p className="text-sm text-muted-foreground py-6 flex items-center gap-2">
              <VbrLoader className="size-4" /> Cargando ficha…
            </p>
          ) : editSaved ? (
            <div className="space-y-4 py-2">
              <div className="rounded-lg border border-green-200 bg-green-50 px-3 py-4 text-center">
                <Check className="size-6 text-green-600 mx-auto mb-1.5" />
                <p className="text-sm font-medium text-green-800">
                  Cambios guardados en la base de datos
                </p>
                <p className="text-xs text-green-700 mt-1">
                  La lista de usuarios ya refleja los datos actualizados.
                </p>
              </div>
              <DialogFooter>
                <Button onClick={closeEdit}>Listo</Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-5">
              {editError && (
                <p className="text-xs rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {editError}
                </p>
              )}

              {noRunner && runnerFuente === "inscripcion" && (
                <p className="text-xs rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-blue-800">
                  Esta cuenta aún no tiene ficha de atleta vinculada, pero los
                  datos se recuperaron de su inscripción más reciente. Al
                  guardar, la ficha se crea con estos datos y queda vinculada
                  automáticamente.
                </p>
              )}
              {!noRunner && vinculadoAuto && (
                <p className="text-xs rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-800">
                  Ficha vinculada automáticamente ({runnerFuente === "email"
                    ? "por correo coincidente"
                    : runnerFuente === "cedula"
                      ? "por cédula coincidente"
                      : "desde la inscripción"}) — ya no aparece en blanco.
                </p>
              )}
              {noRunner && runnerFuente !== "inscripcion" && (
                <p className="text-xs rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
                  Esta cuenta aún no tiene ficha de atleta vinculada. Si guardas
                  una cédula válida, la ficha se crea y queda vinculada
                  automáticamente.
                </p>
              )}

              {/* Cuenta de acceso */}
              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Cuenta de acceso
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-account-email">Correo de la cuenta</Label>
                    <Input
                      id="edit-account-email"
                      type="email"
                      placeholder="correo@ejemplo.com"
                      value={form.accountEmail}
                      onChange={(e) => setField("accountEmail", e.target.value)}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      El usuario iniciará sesión con este correo. No puede repetirse.
                    </p>
                  </div>
                </div>
              </section>

              {/* Datos del atleta */}
              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Datos del atleta
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-nombres">Nombres</Label>
                    <Input
                      id="edit-nombres"
                      value={form.nombres}
                      onChange={(e) => setField("nombres", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-apellidos">Apellidos</Label>
                    <Input
                      id="edit-apellidos"
                      value={form.apellidos}
                      onChange={(e) => setField("apellidos", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-doctype">Tipo de documento</Label>
                    <select
                      id="edit-doctype"
                      className={SELECT_CLS}
                      value={form.documentType}
                      onChange={(e) => setField("documentType", e.target.value)}
                    >
                      {TIPOS_DOCUMENTO.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-cedula">Número de documento</Label>
                    <Input
                      id="edit-cedula"
                      placeholder={placeholderDocumento(form.documentType)}
                      value={form.cedula}
                      onChange={(e) => setField("cedula", e.target.value)}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Se normaliza y se le aplica la letra del tipo al guardar.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-fecha">Fecha de nacimiento</Label>
                    <Input
                      id="edit-fecha"
                      type="date"
                      value={form.fechaNacimiento}
                      onChange={(e) => setField("fechaNacimiento", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-genero">Género</Label>
                    <select
                      id="edit-genero"
                      className={SELECT_CLS}
                      value={form.genero}
                      onChange={(e) => setField("genero", e.target.value)}
                    >
                      <option value="">Sin especificar</option>
                      <option value="M">Masculino (M)</option>
                      <option value="F">Femenino (F)</option>
                    </select>
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="edit-telefono">Teléfono / WhatsApp</Label>
                    {/* Columna en móvil (nada se desborda) y fila fija en sm+:
                        el selector de país queda a 170px con espacio para
                        crecer y el input toma el resto — sin scroll horizontal
                        dentro del modal en ningún ancho. */}
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <select
                        aria-label="Código internacional"
                        className={`${SELECT_CLS} sm:w-[170px] sm:max-w-[45%] sm:shrink-0`}
                        value={form.phoneCode || "__otro__"}
                        onChange={(e) => {
                          const cod = e.target.value === "__otro__" ? "" : e.target.value;
                          const numero = splitTelefono(form.telefono, form.phoneCode).numero;
                          setField("phoneCode", cod);
                          setField("telefono", joinTelefono(cod, numero));
                        }}
                      >
                        {CODIGOS_TELEFONO.map((c) => (
                          <option key={c.label} value={c.codigo || "__otro__"}>{c.label}</option>
                        ))}
                      </select>
                      <Input
                        id="edit-telefono"
                        placeholder="412-1234567"
                        className="min-w-0 flex-1"
                        value={splitTelefono(form.telefono, form.phoneCode).numero}
                        onChange={(e) =>
                          setField(
                            "telefono",
                            joinTelefono(form.phoneCode, e.target.value)
                          )
                        }
                      />
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Se guarda completo con su prefijo internacional: {""}
                      {joinTelefono(form.phoneCode, splitTelefono(form.telefono, form.phoneCode).numero) || "+58 412-1234567"}.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-pais">País</Label>
                    <select
                      id="edit-pais"
                      className={SELECT_CLS}
                      value={form.pais || "Venezuela"}
                      onChange={(e) => {
                        setField("pais", e.target.value);
                        const nuevoCodigo = codigoParaPais(e.target.value);
                        setField("phoneCode", nuevoCodigo);
                        setField(
                          "telefono",
                          joinTelefono(
                            nuevoCodigo,
                            splitTelefono(form.telefono, form.phoneCode).numero
                          )
                        );
                      }}
                    >
                      {PAISES_RESIDENCIA.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-email-contacto">Correo de contacto</Label>
                    <Input
                      id="edit-email-contacto"
                      type="email"
                      placeholder="correo@ejemplo.com"
                      value={form.emailContacto}
                      onChange={(e) => setField("emailContacto", e.target.value)}
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Notificaciones del atleta. Puede diferir del correo de acceso.
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-talla">Talla de franela</Label>
                    <select
                      id="edit-talla"
                      className={SELECT_CLS}
                      value={form.tallaFranela}
                      onChange={(e) => setField("tallaFranela", e.target.value)}
                    >
                      <option value="">Sin talla</option>
                      {shirtSizeProfileOptions(form.tallaFranela).map((t) => (
                        <option key={t.value} value={t.value}>{t.sub ? `${t.label} — ${t.sub}` : t.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-team">Equipo / Club</Label>
                    <Input
                      id="edit-team"
                      value={form.team}
                      onChange={(e) => setField("team", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-ciudad">Ciudad</Label>
                    <Input
                      id="edit-ciudad"
                      value={form.ciudad}
                      onChange={(e) => setField("ciudad", e.target.value)}
                    />
                  </div>
                </div>
              </section>

              {/* Contacto de emergencia */}
              <section className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Contacto de emergencia
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-emer-nombre">Nombre</Label>
                    <Input
                      id="edit-emer-nombre"
                      value={form.contactoEmergenciaNombre}
                      onChange={(e) => setField("contactoEmergenciaNombre", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-emer-telefono">Teléfono</Label>
                    <Input
                      id="edit-emer-telefono"
                      placeholder="0414-1234567"
                      value={form.contactoEmergenciaTelefono}
                      onChange={(e) => setField("contactoEmergenciaTelefono", e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-emer-parentesco">Parentesco</Label>
                    <select
                      id="edit-emer-parentesco"
                      className={SELECT_CLS}
                      value={form.contactoEmergenciaParentesco}
                      onChange={(e) => setField("contactoEmergenciaParentesco", e.target.value)}
                    >
                      <option value="">Sin especificar</option>
                      {PARENTESCOS.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={closeEdit} disabled={savingEdit}>
                  Cancelar
                </Button>
                <Button onClick={saveEdit} disabled={savingEdit} className="gap-1.5">
                  {savingEdit && <VbrLoader className="size-3.5" />}
                  Guardar cambios
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Modal: Eliminar usuario por COMPLETO ── */}
      <Dialog
        open={!!deleteUser}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setDeleteUser(null);
            setDeleteConfirmText("");
            setDeleteResult("");
            setDeleteError("");
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          {deleteResult ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Check className="size-4 text-green-600" />
                  Usuario eliminado por completo
                </DialogTitle>
                <DialogDescription>
                  La persona quedó fuera del sistema: su cuenta, sesión y
                  tokens ya no existen.
                </DialogDescription>
              </DialogHeader>
              <p className="text-sm rounded-md border border-green-200 bg-green-50 px-3 py-2.5 text-green-800">
                {deleteResult}
              </p>
              <p className="text-[11px] text-muted-foreground">
                No hay cachés ni copias de datos personales fuera de la base de
                datos: la cookie de sesión se valida contra la BD en cada
                petición, así que murió con el borrado de la cuenta.
              </p>
              <DialogFooter>
                <Button
                  onClick={() => {
                    setDeleteUser(null);
                    setDeleteConfirmText("");
                    setDeleteResult("");
                  }}
                >
                  Listo
                </Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-red-700">
                  <ShieldAlert className="size-5" />
                  Eliminar usuario definitivamente
                </DialogTitle>
                <DialogDescription>
                  Esta acción es PERMANENTE y no se puede deshacer. Se borra de
                  la base de datos (Turso en producción):
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-md border px-3 py-2.5 text-sm bg-muted/40">
                <p className="font-medium text-foreground">
                  {deleteUser?.runner?.nombres || deleteUser?.runner?.apellidos
                    ? `${deleteUser?.runner?.nombres || ""} ${deleteUser?.runner?.apellidos || ""}`.trim()
                    : deleteUser?.nombre || "—"}
                </p>
                <p className="text-xs text-muted-foreground break-all">
                  {deleteUser?.email}
                </p>
                {deleteUser?.runner?.cedula && (
                  <p className="text-xs text-muted-foreground">
                    Documento: {deleteUser.runner.cedula}
                  </p>
                )}
              </div>

              <ul className="text-sm text-muted-foreground space-y-1.5">
                <li className="flex items-start gap-2">
                  <Trash2 className="size-3.5 mt-0.5 shrink-0 text-red-500" />
                  La cuenta de acceso y su contraseña (borrado inmediato)
                </li>
                <li className="flex items-start gap-2">
                  <Trash2 className="size-3.5 mt-0.5 shrink-0 text-red-500" />
                  Sus tokens de sesión/recuperación/verificación — la sesión
                  activa de esa persona muere al instante
                </li>
                <li className="flex items-start gap-2">
                  <Trash2 className="size-3.5 mt-0.5 shrink-0 text-red-500" />
                  Su ficha deportiva vinculada
                </li>
              </ul>

              <label className="flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteInscripciones}
                  onChange={(e) => setDeleteInscripciones(e.target.checked)}
                  className="mt-0.5 size-4"
                />
                <span className="text-amber-900">
                  <strong>
                    Borrar también sus inscripciones históricas
                  </strong>{" "}
                  (recomendado para eliminar a la persona por completo del
                  sistema). Si lo desmarcas, las inscripciones se conservan
                  como datos de organización, desvinculadas de la ficha.
                </span>
              </label>

              <div className="space-y-1.5">
                <Label htmlFor="delete-confirm">
                  Para confirmar, escribe <strong>ELIMINAR</strong> en mayúsculas:
                </Label>
                <Input
                  id="delete-confirm"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="ELIMINAR"
                  autoComplete="off"
                />
              </div>

              {deleteError && (
                <p className="text-xs rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {deleteError}
                </p>
              )}

              <DialogFooter className="gap-2">
                <Button
                  variant="outline"
                  disabled={deleting}
                  onClick={() => {
                    setDeleteUser(null);
                    setDeleteConfirmText("");
                    setDeleteError("");
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  onClick={eliminarUsuario}
                  disabled={
                    deleting || deleteConfirmText.trim().toUpperCase() !== "ELIMINAR"
                  }
                  className="gap-1.5 bg-red-600 text-white hover:bg-red-500 disabled:opacity-50"
                >
                  {deleting && <VbrLoader className="size-3.5" />}
                  <Trash2 className="size-3.5" />
                  Eliminar por completo
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Modal: Importar usuarios desde Excel/CSV ── */}
      <Dialog
        open={importOpen}
        onOpenChange={(open) => {
          if (!open && !importing) {
            setImportOpen(false);
            setImportError("");
          }
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Upload className="size-4 text-blue-600" />
              Importar usuarios (Excel / CSV)
            </DialogTitle>
            <DialogDescription>
              Carga data histórica de eventos anteriores. Las filas que ya
              existan (por número de documento o por correo) se OMITEN
              automáticamente — nunca se duplican atletas.
            </DialogDescription>
          </DialogHeader>

          {!importReport ? (
            <div className="space-y-4">
              <div className="rounded-md border bg-muted/40 px-3 py-3 text-sm text-muted-foreground space-y-1.5">
                <p className="flex items-start gap-2">
                  <Info className="size-3.5 mt-0.5 shrink-0 text-blue-600" />
                  Cabeceras reconocidas (en cualquier orden, con o sin
                  acentos): Nombres · Apellidos · Tipo de Documento · Número de
                  Documento · Fecha de Nacimiento · Sexo · Correo · Teléfono ·
                  País · Estado · Ciudad · Equipo · Contraseña (opcional).
                </p>
                <p className="flex items-start gap-2">
                  <AlertTriangle className="size-3.5 mt-0.5 shrink-0 text-amber-500" />
                  Obligatorios por fila: documento, nombres y apellidos. Sin
                  contraseña se genera una clave temporal (se muestra una vez
                  al terminar).
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={descargarPlantilla}
                  className="gap-1.5"
                >
                  <Download className="size-3.5" />
                  Descargar plantilla CSV
                </Button>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="import-file">Archivo (.xlsx o .csv)</Label>
                <input
                  ref={importInputRef}
                  id="import-file"
                  type="file"
                  accept=".xlsx,.csv,.txt"
                  onChange={(e) => setImportFile(e.target.files?.[0] || null)}
                  className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-3 file:py-1.5 file:text-sm file:text-primary-foreground"
                />
                {importFile && (
                  <p className="text-xs text-muted-foreground">
                    {importFile.name} —{" "}
                    {(importFile.size / 1024).toFixed(1)} KB
                  </p>
                )}
              </div>

              {importError && (
                <p className="text-xs rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-700">
                  {importError}
                </p>
              )}

              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={() => setImportOpen(false)} disabled={importing}>
                  Cancelar
                </Button>
                <Button
                  onClick={importarUsuarios}
                  disabled={importing || !importFile}
                  className="gap-1.5"
                >
                  {importing && <VbrLoader className="size-3.5" />}
                  <Upload className="size-3.5" />
                  Importar usuarios
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-md border px-2 py-3">
                  <p className="text-xl font-bold text-foreground">
                    {importReport.totalFilas}
                  </p>
                  <p className="text-[11px] text-muted-foreground">Filas leídas</p>
                </div>
                <div className="rounded-md border border-green-200 bg-green-50 px-2 py-3">
                  <p className="text-xl font-bold text-green-700">
                    {importReport.creados}
                  </p>
                  <p className="text-[11px] text-green-700">Creados</p>
                </div>
                <div className="rounded-md border border-amber-200 bg-amber-50 px-2 py-3">
                  <p className="text-xl font-bold text-amber-700">
                    {importReport.omitidos}
                  </p>
                  <p className="text-[11px] text-amber-700">Omitidos</p>
                </div>
              </div>

              {importReport.detalle.creados.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Cuentas creadas
                  </h3>
                  <div className="max-h-48 overflow-y-auto rounded-md border">
                    {importReport.detalle.creados.map((c) => (
                      <div
                        key={`c-${c.fila}`}
                        className="flex items-center justify-between gap-2 border-b px-3 py-2 text-xs last:border-0"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-foreground truncate">
                            {c.nombre}
                          </p>
                          <p className="text-muted-foreground truncate">
                            {c.correo}
                          </p>
                        </div>
                        {c.claveGenerada && (
                          <span className="font-mono text-[11px] bg-blue-50 border border-blue-200 rounded px-1.5 py-0.5 text-blue-800 select-all whitespace-nowrap">
                            {c.claveGenerada}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-amber-700 flex items-start gap-1.5">
                    <AlertTriangle className="size-3 mt-0.5 shrink-0" />
                    Las claves generadas se muestran SOLO una vez — cópialas
                    ahora para compartirlas con los atletas.
                  </p>
                </div>
              )}

              {importReport.detalle.omitidos.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Omitidos (sin duplicar)
                  </h3>
                  <div className="max-h-48 overflow-y-auto rounded-md border">
                    {importReport.detalle.omitidos.map((o, idx) => (
                      <div
                        key={`o-${o.fila}-${idx}`}
                        className="flex items-start justify-between gap-2 border-b px-3 py-2 text-xs last:border-0"
                      >
                        <p className="min-w-0 truncate text-muted-foreground">
                          Fila {o.fila}: {o.dato}
                        </p>
                        <span className="shrink-0 text-amber-700">{o.motivo}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <DialogFooter>
                <Button
                  onClick={() => {
                    setImportOpen(false);
                    setImportReport(null);
                    setImportFile(null);
                    if (importInputRef.current) importInputRef.current.value = "";
                  }}
                >
                  Listo
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
