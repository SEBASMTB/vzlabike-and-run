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
import {
  FileSpreadsheet,
  Download,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  RotateCcw,
  History,
  Info,
} from "lucide-react";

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
    bibNumber: number | null;
    category: string;
    shirtSize: string;
    team: string;
    estado: string;
    ciudad: string;
  };
  status: "ok" | "error" | "warning";
  message: string;
}

interface PreviewResult {
  event: { id: string; title: string; slug: string };
  filename: string;
  totalRows: number;
  okCount: number;
  errorCount: number;
  warningCount: number;
  rows: PreviewRow[];
  unmappedHeaders: string[];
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
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [revertingId, setRevertingId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadEvents = useCallback(async () => {
    try {
      const res = await fetch("/api/events?fresh=1");
      const data = await res.json();
      const list: EventOption[] = Array.isArray(data?.events)
        ? data.events.map((e: Record<string, unknown>) => ({
            id: String(e.id),
            title: String(e.title),
            slug: String(e.slug),
          }))
        : [];
      setEvents(list);
    } catch {
      toast.error("No se pudieron cargar los eventos");
    }
  }, []);

  const loadBatches = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/importaciones", { cache: "no-store" });
      const data = await res.json();
      setBatches(Array.isArray(data?.batches) ? data.batches : []);
    } catch {
      // silencioso: el historial es informativo
    }
  }, []);

  useEffect(() => {
    loadEvents();
    loadBatches();
  }, [loadEvents, loadBatches]);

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
      const res = await fetch("/api/admin/importaciones/preview", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "No se pudo validar el archivo");
      setPreview(data);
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
    if (!eventId || !file) return;
    if (
      !window.confirm(
        `¿Importar ${preview?.okCount ?? 0} inscripciones al evento seleccionado?\n\nPodrás revertir este lote completo desde el historial si algo sale mal.`
      )
    ) {
      return;
    }
    setApplying(true);
    try {
      const form = new FormData();
      form.append("eventId", eventId);
      form.append("file", file);
      const res = await fetch("/api/admin/importaciones/apply", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error al importar");
      toast.success(
        `Importación aplicada: ${data.inserted} inscripciones creadas${
          data.bibWarnings > 0 ? ` (${data.bibWarnings} sin dorsal)` : ""
        }`,
        { duration: 6000 }
      );
      setPreview(null);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      await loadBatches();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al importar");
    } finally {
      setApplying(false);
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
                <Loader2 className="size-4 mr-2 animate-spin" />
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

          <div className="rounded-lg bg-blue-50 border border-blue-100 p-3 text-xs text-blue-900 flex gap-2">
            <Info className="size-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p>
                Los encabezados se reconocen automáticamente: Cédula,
                Nombre, Apellido, Correo, Teléfono, Género, Fecha de
                nacimiento, Modalidad, Dorsal, Categoría, Talla, Equipo,
                Estado, Ciudad. Sin ceros a la izquierda: «V-0012345678» y
                «12345678» son la misma cédula.
              </p>
              <p>
                Se omiten (sin duplicar) las cédulas ya inscritas en el
                evento. Los dorsales del archivo se respetan; los que no
                tienen reciben el siguiente número libre. Los corredores
                quedan SIN cuenta: si después crean una con su correo y
                cédula, se vinculan solos sin afectar su inscripción.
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
                    <th className="px-2 py-2 text-left">Modalidad</th>
                    <th className="px-2 py-2 text-left">Dorsal</th>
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
                      <td className="px-2 py-1.5">{r.data.distanceLabel || "—"}</td>
                      <td className="px-2 py-1.5">
                        {r.data.bibNumber !== null ? r.data.bibNumber : <span className="text-gray-400">auto</span>}
                      </td>
                      <td className="px-2 py-1.5">
                        {r.status === "ok" ? (
                          <span className="text-green-700 font-medium">Lista</span>
                        ) : r.status === "warning" ? (
                          <span className="text-amber-700 font-medium" title={r.message}>
                            Aviso
                          </span>
                        ) : (
                          <span className="text-red-700 font-medium" title={r.message}>
                            {r.message || "Error"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={apply} disabled={applying || preview.okCount === 0} className="gradient-primary text-white">
                {applying ? (
                  <>
                    <Loader2 className="size-4 mr-2 animate-spin" />
                    Importando… (puede tardar con lotes grandes)
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="size-4 mr-2" />
                    Confirmar e importar {preview.okCount} inscripciones
                  </>
                )}
              </Button>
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

      {/* Historial de lotes */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <History className="size-4 text-gray-500" />
            Historial de lotes importados
          </CardTitle>
        </CardHeader>
        <CardContent>
          {batches.length === 0 ? (
            <p className="text-sm text-gray-500 py-4 text-center">
              Aún no hay importaciones registradas.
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
                        {new Date(b.createdAt).toLocaleString("es-VE")} ·{" "}
                        {b.status === "APPLIED" ? (
                          <>
                            {b.currentRows} inscripciones activas del lote
                            {b.skippedRows > 0 && ` · ${b.skippedRows} omitidas`}
                          </>
                        ) : (
                          <span className="text-orange-600">
                            REVERTIDO{" "}
                            {b.revertedAt &&
                              `(${new Date(b.revertedAt).toLocaleString("es-VE")})`}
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
                          <Loader2 className="size-3.5 mr-1 animate-spin" />
                        ) : (
                          <RotateCcw className="size-3.5 mr-1" />
                        )}
                        Revertir lote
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
            carga (por evento) y libera sus dorsales. Nunca borra la tabla
            general, ni inscripciones manuales o públicas, ni otros eventos.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
