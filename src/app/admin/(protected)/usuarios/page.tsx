"use client";

import { useCallback, useEffect, useState } from "react";
import { Users, Search, KeyRound, Copy, Check, Loader2, AlertTriangle, RefreshCw } from "lucide-react";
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

/**
 * Panel: Usuarios (cuentas de la comunidad)
 *
 * - Lista las cuentas registradas (correo, nombre, vinculación con Runner).
 * - "Clave temporal": el admin asigna una contraseña a mano o genera una
 *   temporal legible — el rescate oficial cuando RESEND_API_KEY aún no está
 *   configurada (el flujo público lo indica en la pantalla de recuperación).
 * - La clave generada se muestra UNA sola vez para copiarla/compartirla.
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
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openDialog(u)}
                          className="gap-1.5"
                        >
                          <KeyRound className="size-3.5" />
                          Clave temporal
                        </Button>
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
    </div>
  );
}
