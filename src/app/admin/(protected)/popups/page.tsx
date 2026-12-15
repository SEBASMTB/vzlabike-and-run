"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { FileUpload } from "@/components/ui/file-upload";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  MessageSquarePlus,
  Pencil,
  Trash2,
  CalendarClock,
  Eye,
  EyeOff,
  Users,
  UserPlus,
  Loader2,
} from "lucide-react";

/**
 * Admin → Pop-ups — gestión completa de pop-ups del sitio público:
 * crear, editar, activar/desactivar, programar (vigencia) y eliminar.
 * El pop-up navideño de bienvenida ya viene preconfigurado en la BD y se
 * edita desde aquí (título, mensaje, imagen, botones, audiencia, fechas).
 */

interface PopupRow {
  id: string;
  title: string;
  message: string;
  imageUrl: string;
  primaryText: string;
  primaryUrl: string;
  secondaryText: string;
  secondaryUrl: string;
  audience: string;
  active: boolean;
  startAt: string | null;
  endAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface FormState {
  title: string;
  message: string;
  imageUrl: string;
  primaryText: string;
  primaryUrl: string;
  secondaryText: string;
  secondaryUrl: string;
  audience: string;
  active: boolean;
  startAt: string; // datetime-local ("" = sin límite)
  endAt: string;
}

const EMPTY_FORM: FormState = {
  title: "",
  message: "",
  imageUrl: "",
  primaryText: "",
  primaryUrl: "",
  secondaryText: "",
  secondaryUrl: "",
  audience: "all",
  active: true,
  startAt: "",
  endAt: "",
};

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fmtVigencia(p: PopupRow): string {
  const fmt = (iso: string | null) => {
    if (!iso) return null;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleString("es-VE", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };
  const desde = fmt(p.startAt);
  const hasta = fmt(p.endAt);
  if (!desde && !hasta) return "Sin programación (siempre que esté activo)";
  return `Desde ${desde ?? "ya"} hasta ${hasta ?? "sin fin"}`;
}

export default function PopupsPage() {
  const [popups, setPopups] = useState<PopupRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/popups", { cache: "no-store" });
      const data = await res.json();
      setPopups(Array.isArray(data?.popups) ? data.popups : []);
    } catch {
      toast.error("No se pudieron cargar los pop-ups");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (p: PopupRow) => {
    setEditingId(p.id);
    setForm({
      title: p.title,
      message: p.message,
      imageUrl: p.imageUrl,
      primaryText: p.primaryText,
      primaryUrl: p.primaryUrl,
      secondaryText: p.secondaryText,
      secondaryUrl: p.secondaryUrl,
      audience: p.audience === "guests" ? "guests" : "all",
      active: p.active,
      startAt: toLocalInput(p.startAt),
      endAt: toLocalInput(p.endAt),
    });
    setDialogOpen(true);
  };

  const save = async () => {
    if (!form.title.trim()) {
      toast.error("El título es obligatorio");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        startAt: form.startAt ? new Date(form.startAt).toISOString() : null,
        endAt: form.endAt ? new Date(form.endAt).toISOString() : null,
      };
      const res = await fetch(
        editingId ? `/api/admin/popups/${editingId}` : "/api/admin/popups",
        {
          method: editingId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error al guardar");
      toast.success(editingId ? "Pop-up actualizado" : "Pop-up creado");
      setDialogOpen(false);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (p: PopupRow) => {
    try {
      const res = await fetch(`/api/admin/popups/${p.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ __toggleActive: true }),
      });
      if (!res.ok) throw new Error();
      setPopups((prev) =>
        prev.map((row) => (row.id === p.id ? { ...row, active: !row.active } : row))
      );
      toast.success(p.active ? "Pop-up desactivado" : "Pop-up activado");
    } catch {
      toast.error("No se pudo cambiar el estado");
    }
  };

  const remove = async (p: PopupRow) => {
    if (!window.confirm(`¿Eliminar el pop-up "${p.title}"? Esta acción no se puede deshacer.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/admin/popups/${p.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setPopups((prev) => prev.filter((row) => row.id !== p.id));
      toast.success("Pop-up eliminado");
    } catch {
      toast.error("No se pudo eliminar el pop-up");
    }
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <MessageSquarePlus className="size-6 text-red-500" />
            Pop-ups del sitio
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Crea, programa y controla los mensajes emergentes (promociones,
            ofertas y avisos). El pop-up navideño de bienvenida ya está
            configurado — edítalo aquí cuando quieras.
          </p>
        </div>
        <Button onClick={openCreate} className="gradient-primary text-white">
          <MessageSquarePlus className="size-4 mr-2" />
          Nuevo pop-up
        </Button>
      </div>

      {/* Lista */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="size-6 animate-spin text-red-500" />
        </div>
      ) : popups.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-gray-500">
            No hay pop-ups todavía. Crea el primero con «Nuevo pop-up».
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {popups.map((p) => (
            <Card key={p.id} className={p.active ? "border-green-200" : "opacity-75"}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {p.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={p.imageUrl}
                        alt=""
                        className="size-14 rounded-lg object-cover border bg-gray-50"
                      />
                    ) : (
                      <div className="size-14 rounded-lg gradient-primary flex items-center justify-center text-white font-black text-sm">
                        VBR
                      </div>
                    )}
                    <div>
                      <CardTitle className="text-base">{p.title}</CardTitle>
                      <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1">
                        <CalendarClock className="size-3" />
                        {fmtVigencia(p)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {p.active ? (
                      <Badge className="bg-green-100 text-green-700 border border-green-200 hover:bg-green-100">
                        <Eye className="size-3 mr-1" /> Activo
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-gray-500">
                        <EyeOff className="size-3 mr-1" /> Inactivo
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-gray-600">
                      {p.audience === "guests" ? (
                        <>
                          <UserPlus className="size-3 mr-1" /> Solo sin cuenta
                        </>
                      ) : (
                        <>
                          <Users className="size-3 mr-1" /> Todos
                        </>
                      )}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                {p.message && (
                  <p className="text-sm text-gray-600 line-clamp-2 whitespace-pre-line">
                    {p.message}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
                  {p.primaryText && (
                    <span>
                      Botón principal: <b>{p.primaryText}</b> → {p.primaryUrl || "—"}
                    </span>
                  )}
                  {p.secondaryText && (
                    <span>
                      Botón secundario: <b>{p.secondaryText}</b> → {p.secondaryUrl || "—"}
                    </span>
                  )}
                </div>
                <Separator className="my-3" />
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-2 mr-2">
                    <Switch
                      checked={p.active}
                      onCheckedChange={() => toggleActive(p)}
                      aria-label="Activar o desactivar pop-up"
                    />
                    <span className="text-xs text-gray-500">
                      {p.active ? "Visible" : "Oculto"}
                    </span>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => openEdit(p)}>
                    <Pencil className="size-3.5 mr-1" /> Editar
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-red-600 hover:bg-red-50"
                    onClick={() => remove(p)}
                  >
                    <Trash2 className="size-3.5 mr-1" /> Eliminar
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Diálogo crear/editar */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Editar pop-up" : "Nuevo pop-up"}
            </DialogTitle>
            <DialogDescription>
              Define el mensaje, la imagen, los botones, a quién se muestra y
              cuándo (vigencia programada).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="popup-title">Título *</Label>
              <Input
                id="popup-title"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Ej. ¡Feliz Navidad!"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="popup-message">Mensaje</Label>
              <Textarea
                id="popup-message"
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                rows={3}
                placeholder="Mensaje claro y directo que verá el visitante…"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Imagen / banner (opcional)</Label>
              <FileUpload
                value={form.imageUrl}
                onChange={(base64) => setForm({ ...form, imageUrl: base64 })}
                accept="image/*"
                maxSize={5}
                label="Subir imagen del pop-up"
                hint="Recomendado: 800×400px — se muestra arriba del mensaje"
                aspectRatio="wide"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="popup-pri-text">Botón principal (texto)</Label>
                <Input
                  id="popup-pri-text"
                  value={form.primaryText}
                  onChange={(e) => setForm({ ...form, primaryText: e.target.value })}
                  placeholder="Ej. Crear cuenta"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="popup-pri-url">Botón principal (enlace)</Label>
                <Input
                  id="popup-pri-url"
                  value={form.primaryUrl}
                  onChange={(e) => setForm({ ...form, primaryUrl: e.target.value })}
                  placeholder="/registrarse o https://…"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="popup-sec-text">Botón secundario (texto)</Label>
                <Input
                  id="popup-sec-text"
                  value={form.secondaryText}
                  onChange={(e) => setForm({ ...form, secondaryText: e.target.value })}
                  placeholder="Ej. Iniciar sesión"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="popup-sec-url">Botón secundario (enlace)</Label>
                <Input
                  id="popup-sec-url"
                  value={form.secondaryUrl}
                  onChange={(e) => setForm({ ...form, secondaryUrl: e.target.value })}
                  placeholder="/iniciar-sesion o https://…"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Mostrar a</Label>
                <Select
                  value={form.audience}
                  onValueChange={(v) => setForm({ ...form, audience: v })}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos los visitantes</SelectItem>
                    <SelectItem value="guests">
                      Solo quienes NO tienen cuenta (invitar a registrarse)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="popup-active" className="block">Estado</Label>
                <div className="flex items-center gap-2 h-9">
                  <Switch
                    id="popup-active"
                    checked={form.active}
                    onCheckedChange={(v) => setForm({ ...form, active: v })}
                  />
                  <span className="text-sm text-gray-600">
                    {form.active ? "Activo (se muestra)" : "Inactivo (oculto)"}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="popup-start">Mostrar desde</Label>
                <Input
                  id="popup-start"
                  type="datetime-local"
                  value={form.startAt}
                  onChange={(e) => setForm({ ...form, startAt: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="popup-end">Mostrar hasta</Label>
                <Input
                  id="popup-end"
                  type="datetime-local"
                  value={form.endAt}
                  onChange={(e) => setForm({ ...form, endAt: e.target.value })}
                />
              </div>
              <p className="sm:col-span-2 text-xs text-gray-400">
                Deja las fechas vacías para mostrarlo siempre que esté activo.
                El visitante que lo cierra no lo vuelve a ver hasta que lo
                edites y guardes.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={save} disabled={saving} className="gradient-primary text-white">
                {saving ? (
                  <Loader2 className="size-4 mr-2 animate-spin" />
                ) : null}
                {editingId ? "Guardar cambios" : "Crear pop-up"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
