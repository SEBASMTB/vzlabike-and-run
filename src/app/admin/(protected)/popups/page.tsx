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
import { cn } from "@/lib/utils";
import {
  POPUP_BG_COLORS,
  POPUP_BG_GRADIENTS,
  POPUP_BG_OVERLAY_MAX,
  POPUP_BG_OVERLAY_MIN,
  clampPopupBgOverlay,
  isLightColor,
  isPopupBgType,
  popupGradientCss,
  type PopupBgType,
} from "@/lib/popup-bg";
import { MessageSquarePlus, Pencil, Trash2, CalendarClock, Eye, EyeOff, Users, UserPlus } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";

/**
 * Admin → Pop-ups — gestión completa de pop-ups del sitio público:
 * crear, editar, activar/desactivar, programar (vigencia) y eliminar.
 * El pop-up navideño de bienvenida ya viene preconfigurado en la BD y se
 * edita desde aquí (título, mensaje, imagen, botones, audiencia, fechas).
 * Además, el FONDO del cuadro (tarjeta) es configurable: color plano,
 * degradado (presets) o imagen con capa de oscurecimiento — con vista
 * previa en vivo antes de guardar.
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
  // Fondo configurable del cuadro (puede faltar en filas viejas)
  bgType?: string;
  bgColor?: string;
  bgGradient?: string;
  bgImageUrl?: string;
  bgOverlay?: number;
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
  // Fondo del cuadro: none = tarjeta blanca de siempre
  bgType: PopupBgType;
  bgColor: string;
  bgGradient: string;
  bgImageUrl: string;
  bgOverlay: number;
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
  bgType: "none",
  bgColor: "",
  bgGradient: "",
  bgImageUrl: "",
  bgOverlay: 50,
};

const BG_TYPE_OPTIONS: { value: PopupBgType; label: string }[] = [
  { value: "none", label: "Ninguno" },
  { value: "color", label: "Color" },
  { value: "gradient", label: "Degradado" },
  { value: "image", label: "Imagen" },
];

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

/** Botón de muestra (color o degradado) del selector de fondo. */
function BgSwatch({
  selected,
  onClick,
  title,
  style,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  style?: React.CSSProperties;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={selected}
      className={cn(
        "h-10 w-full rounded-lg border-2 transition-all",
        selected
          ? "border-red-500 ring-2 ring-red-200"
          : "border-gray-200 hover:border-gray-400"
      )}
      style={style}
    />
  );
}

/**
 * Vista previa en vivo del pop-up con el fondo elegido — replica la lógica
 * de <SitePopup /> (capas absolutas + texto claro/oscuro según luminancia)
 * con los valores ACTUALES del formulario, sin guardar nada.
 */
function PopupBgPreview({ form }: { form: FormState }) {
  const bgTypeRaw: PopupBgType = isPopupBgType(form.bgType) ? form.bgType : "none";
  const gradientCss =
    bgTypeRaw === "gradient" ? popupGradientCss(form.bgGradient) : "";
  const bgImageOk =
    !!form.bgImageUrl &&
    (form.bgImageUrl.startsWith("data:image/") ||
      /^https?:\/\//i.test(form.bgImageUrl));
  const effectiveBg: PopupBgType =
    bgTypeRaw === "image"
      ? bgImageOk
        ? "image"
        : "none"
      : bgTypeRaw === "gradient"
      ? gradientCss
        ? "gradient"
        : "none"
      : bgTypeRaw;
  const lightText =
    effectiveBg === "image" ||
    effectiveBg === "gradient" ||
    (effectiveBg === "color" && !isLightColor(form.bgColor || ""));
  const overlayOpacity = clampPopupBgOverlay(form.bgOverlay) / 100;

  return (
    <div className="mx-auto w-full max-w-[260px] rounded-xl overflow-hidden border shadow-lg bg-white">
      <div className="relative">
        {effectiveBg === "image" && (
          <>
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: `url("${form.bgImageUrl}")` }}
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-black"
              style={{ opacity: overlayOpacity }}
            />
          </>
        )}
        {effectiveBg === "gradient" && (
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{ backgroundImage: gradientCss }}
          />
        )}
        {effectiveBg === "color" && (
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{ backgroundColor: form.bgColor }}
          />
        )}
        <div className="relative">
          <div className="h-1.5 w-full gradient-primary" />
          <div className="px-4 pb-4 pt-3 text-center">
            <p
              className={cn(
                "text-sm font-extrabold leading-snug",
                lightText ? "text-white" : "text-[#1A1A2E]"
              )}
            >
              {form.title.trim() || "Título del pop-up"}
            </p>
            <p
              className={cn(
                "mt-1.5 text-xs leading-relaxed whitespace-pre-line",
                lightText ? "text-white/85" : "text-gray-600"
              )}
            >
              {form.message.trim() || "Mensaje de ejemplo que verá el visitante…"}
            </p>
            <div className="mt-3 flex flex-col gap-1.5">
              <span className="inline-flex items-center justify-center rounded-lg bg-gradient-to-r from-[#DC2626] to-[#EF4444] px-3 py-1.5 text-xs font-bold text-white">
                {form.primaryText.trim() || "Botón principal"}
              </span>
              <span className="inline-flex items-center justify-center rounded-lg border border-[#0F3460]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F3460]">
                {form.secondaryText.trim() || "Botón secundario"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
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
      bgType: isPopupBgType(p.bgType) ? p.bgType : "none",
      bgColor: p.bgColor || "",
      bgGradient: p.bgGradient || "",
      bgImageUrl: p.bgImageUrl || "",
      bgOverlay: clampPopupBgOverlay(p.bgOverlay ?? 50),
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
          <VbrLoader className="size-6 text-red-500" />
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
              Define el mensaje, la imagen, el fondo del cuadro, los botones,
              a quién se muestra y cuándo (vigencia programada).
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

            {/* Fondo configurable del cuadro (tarjeta) del pop-up */}
            <div className="space-y-2 rounded-lg border bg-gray-50/60 p-3">
              <div>
                <Label>Fondo del cuadro (opcional)</Label>
                <p className="text-xs text-gray-400 mt-0.5">
                  Elige color, degradado o una imagen para el interior del
                  pop-up. En móvil y PC se ajusta recortando desde el centro —
                  nunca se estira ni se corta feo.
                </p>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {BG_TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      setForm({ ...form, bgType: opt.value })
                    }
                    aria-pressed={form.bgType === opt.value}
                    className={cn(
                      "rounded-lg border px-2 py-2 text-xs font-semibold transition-all",
                      form.bgType === opt.value
                        ? "border-red-500 bg-red-50 text-red-600 ring-1 ring-red-200"
                        : "border-gray-200 bg-white text-gray-600 hover:border-gray-400"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {form.bgType === "color" && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-5 gap-2 sm:grid-cols-9">
                    {POPUP_BG_COLORS.map((c) => (
                      <BgSwatch
                        key={c.value}
                        selected={
                          form.bgColor.toUpperCase() === c.value.toUpperCase()
                        }
                        onClick={() =>
                          setForm({ ...form, bgColor: c.value, bgType: "color" })
                        }
                        title={c.es}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={form.bgColor || "#FFFFFF"}
                      onChange={(e) =>
                        setForm({ ...form, bgColor: e.target.value.toUpperCase(), bgType: "color" })
                      }
                      aria-label="Color personalizado del fondo"
                      className="h-9 w-14 cursor-pointer rounded-lg border bg-white p-0.5"
                    />
                    <span className="text-xs text-gray-500">
                      Color personalizado — el texto cambia automáticamente a
                      claro u oscuro para que siempre se lea bien.
                    </span>
                  </div>
                </div>
              )}

              {form.bgType === "gradient" && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                    {POPUP_BG_GRADIENTS.map((g) => (
                      <BgSwatch
                        key={g.id}
                        selected={form.bgGradient === g.id}
                        onClick={() =>
                          setForm({ ...form, bgGradient: g.id, bgType: "gradient" })
                        }
                        title={g.es}
                        style={{ backgroundImage: g.css }}
                      />
                    ))}
                  </div>
                  <p className="text-xs text-gray-500">
                    {POPUP_BG_GRADIENTS.find((g) => g.id === form.bgGradient)?.es ??
                      "Elige un degradado — todos garantizan texto claro legible"}
                  </p>
                </div>
              )}

              {form.bgType === "image" && (
                <div className="space-y-2 pt-1">
                  <FileUpload
                    value={form.bgImageUrl}
                    onChange={(base64) =>
                      setForm({ ...form, bgImageUrl: base64 })
                    }
                    accept="image/*"
                    maxSize={5}
                    label="Subir imagen de fondo"
                    hint="Se pinta recortando desde el centro (cover) — no se deforma"
                    aspectRatio="tall"
                  />
                  <div className="space-y-1">
                    <Label className="text-xs">
                      Capa de oscurecimiento (para que el texto se lea bien)
                    </Label>
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min={POPUP_BG_OVERLAY_MIN}
                        max={POPUP_BG_OVERLAY_MAX}
                        step={5}
                        value={form.bgOverlay}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            bgOverlay: Number(e.target.value),
                          })
                        }
                        aria-label="Porcentaje de oscurecimiento del fondo"
                        className="h-2 w-full cursor-pointer accent-red-500"
                      />
                      <span className="w-16 text-right text-xs font-semibold text-gray-600">
                        {form.bgOverlay}% oscuro
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Vista previa en vivo con los valores actuales */}
              <div className="pt-1">
                <Label className="text-xs text-gray-500">Vista previa</Label>
                <div className="mt-1.5">
                  <PopupBgPreview form={form} />
                </div>
              </div>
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
                  <VbrLoader className="size-4 mr-2" />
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
