"use client";

import { useCallback, useEffect, useState } from "react";
import { Users, Search, KeyRound, Copy, Check, Loader2, AlertTriangle, RefreshCw, Pencil } from "lucide-react";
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
import { TALLAS_FRANELA, PARENTESCOS, PAISES_RESIDENCIA, CODIGOS_TELEFONO, CODIGO_DEFAULT, codigoParaPais, splitTelefono, joinTelefono, TIPOS_DOCUMENTO, placeholderDocumento } from "@/lib/venezuela-data";
import { inferDocumentType } from "@/lib/cedula";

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
  runnerId: string | null;
  runner?: { cedula: string; nombres: string; apellidos: string } | null;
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

export default function UsuariosPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [message, setMessage] = useState("");

  // Modal de contraseña
  const [dialogUser, setDialogUser] = useState<UserRow | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [generated, setGenerated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Modal de edición de ficha
  const [editId, setEditId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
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
          <p className="text-sm text-muted-foreground mt-1">
            Cuentas de la comunidad registradas. Aquí puedes asignar una clave
            temporal cuando el envío de correos de recuperación aún no está
            configurado (RESEND_API_KEY).
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => { setLoading(true); load(); }}>
          <RefreshCw className="size-3.5 mr-1" /> Actualizar
        </Button>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
        <Input
          placeholder="Buscar por correo o nombre…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="pl-9"
        />
      </div>

      {message && (
        <p className="text-xs rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
          {message}
        </p>
      )}

      <Card>
        <CardContent className="p-0">
          {loading ? (
            <p className="text-sm text-muted-foreground p-6 flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" /> Cargando usuarios…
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
                    <th className="px-4 py-3 font-medium">Usuario</th>
                    <th className="px-4 py-3 font-medium">Correo</th>
                    <th className="px-4 py-3 font-medium">Vinculación</th>
                    <th className="px-4 py-3 font-medium">Registro</th>
                    <th className="px-4 py-3 font-medium text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <span className="font-medium text-foreground">{u.nombre || "—"}</span>
                        {u.role && u.role !== "user" && (
                          <Badge variant="secondary" className="ml-2 text-[10px] uppercase">
                            {u.role}
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{u.email}</td>
                      <td className="px-4 py-3">
                        {u.runner ? (
                          <span className="text-xs">
                            <Badge variant="outline" className="mr-1.5">{u.runner.cedula}</Badge>
                            {u.runner.nombres} {u.runner.apellidos}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">{fecha(u.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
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
                            Clave temporal
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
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
                  {saving && <Loader2 className="size-3.5 animate-spin" />}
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
              <Loader2 className="size-4 animate-spin" /> Cargando ficha…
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

              {noRunner && (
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
                    <div className="flex gap-2">
                      <select
                        aria-label="Código internacional"
                        className={`${SELECT_CLS} w-[170px] shrink-0`}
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
                      {TALLAS_FRANELA.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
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
                  {savingEdit && <Loader2 className="size-3.5 animate-spin" />}
                  Guardar cambios
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
