"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ESTADOS_VENEZUELA,
  DEPARTAMENTOS_COLOMBIA,
  PARENTESCOS,
  PAISES_RESIDENCIA,
  CODIGOS_TELEFONO,
  CODIGO_DEFAULT,
  codigoParaPais,
  splitTelefono,
  joinTelefono,
  TIPOS_DOCUMENTO,
  placeholderDocumento,
} from "@/lib/venezuela-data";
import { shirtSizeProfileOptions } from "@/lib/shirt-sizes";
import { finalizeDocument, inferDocumentType } from "@/lib/cedula";
import { User, HeartPulse, Phone, CalendarDays, LogOut, BadgeCheck, AlertCircle, CheckCircle2, Clock, Ban, Save, Link2, Hash, MapPin, LayoutDashboard, ChevronsLeft, Shirt, Dumbbell, Ticket, UserCog, Pencil, ArrowLeft } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";

// ============================================================
// Tipos (espejo de /api/auth/me y /api/auth/mis-inscripciones)
// ============================================================

interface SessionUser {
  id: string;
  email: string;
  nombre: string;
  role: string;
}

interface RunnerProfile {
  id: string;
  cedula: string;
  documentType?: string | null;
  pais?: string | null;
  nombres: string;
  apellidos: string;
  fechaNacimiento: string;
  genero: string;
  email: string | null;
  telefono: string | null;
  estado: string | null;
  ciudad: string | null;
  direccion: string | null;
  team: string | null;
  tallaFranela: string | null;
  grupoSanguineo: string | null;
  alergiasCondiciones: string | null;
  contactoEmergenciaNombre: string | null;
  contactoEmergenciaTelefono: string | null;
  contactoEmergenciaParentesco: string | null;
}

interface MyRegistration {
  id: string;
  createdAt: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  category: string;
  bibNumber: number | null;
  bibBoxLabel: string;
  chipCode: string | null;
  shirtSize: string | null;
  registrationType: string;
  recipientName: string;
  totalAmount: number;
  totalAmountBs: number;
  paymentMethod: string;
  paymentRef: string;
  rejectReason: string;
  event: {
    title: string;
    slug: string;
    date: string;
    location: string;
    distance: string;
    sportType: string;
    imageUrl: string;
  } | null;
}

type SectionId = "personal" | "medica" | "emergencia" | "inscripciones" | "cuenta";

const SECTIONS: { id: SectionId; label: string; icon: typeof User }[] = [
  { id: "personal", label: "Información Personal", icon: User },
  { id: "medica", label: "Información Médica", icon: HeartPulse },
  { id: "emergencia", label: "Contacto de Emergencia", icon: Phone },
  { id: "inscripciones", label: "Mis Inscripciones", icon: Ticket },
  { id: "cuenta", label: "Mi Cuenta", icon: UserCog },
];

// ============================================================
// Helpers
// ============================================================

function fechaToInput(fecha: string | null): string {
  if (!fecha) return "";
  const d = new Date(fecha);
  if (isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function fechaDisplay(fecha: string | null): string {
  const iso = fechaToInput(fecha);
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

// ============================================================
// Página Mi Perfil — envuelta en Suspense porque lee searchParams
// (?seccion= abre una sección directamente — p. ej. «Mis Inscripciones»
// desde la cabecera — y ?volver=/eventos/<slug> muestra el enlace claro
// de regreso al evento desde el que el usuario entró a editar).
// ============================================================

export default function MiPerfilPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex flex-col bg-zinc-950">
          <Header />
          <main className="flex-1 flex items-center justify-center pt-24">
            <VbrLoader className="size-8 text-red-500" />
          </main>
          <Footer />
        </div>
      }
    >
      <MiPerfilContenido />
    </Suspense>
  );
}

function MiPerfilContenido() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [runner, setRunner] = useState<RunnerProfile | null>(null);
  const [loading, setLoading] = useState(true);

  // ?seccion= — abre directamente una sección del menú (solo ids válidos)
  const seccionParam = searchParams.get("seccion");
  const seccionInicial = SECTIONS.some((s) => s.id === seccionParam)
    ? (seccionParam as SectionId)
    : "personal";
  const [section, setSection] = useState<SectionId>(seccionInicial);
  const [menuOpen, setMenuOpen] = useState(false);

  // ?volver= — ruta de la ficha del evento desde el que el usuario entró a
  // editar su perfil. Solo rutas internas de eventos (anti open-redirect).
  const volverRaw = searchParams.get("volver") || "";
  const volver =
    volverRaw.startsWith("/eventos/") &&
    !volverRaw.startsWith("//") &&
    !volverRaw.includes("://")
      ? volverRaw
      : "";

  const loadSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me");
      if (res.status === 401) {
        router.replace("/iniciar-sesion?redirect=/mi-perfil");
        return;
      }
      const data = await res.json();
      setUser(data.user);
      setRunner(data.runner);
    } catch {
      router.replace("/iniciar-sesion?redirect=/mi-perfil");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const handleLogout = async () => {
    await fetch("/api/auth/cerrar-sesion", { method: "POST" }).catch(() => {});
    router.push("/");
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-zinc-950">
        <Header />
        <main className="flex-1 flex items-center justify-center pt-24">
          <div className="flex flex-col items-center gap-3">
            <VbrLoader className="size-8 text-red-500" />
            <p className="text-white/50 text-sm">Cargando tu perfil...</p>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!user) return null;

  const initials = (user.nombre || user.email || "?")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const nav = (
    <nav className={menuOpen ? "block" : "hidden md:block"}>
      <div className="bg-zinc-900 border border-white/10 rounded-2xl p-3 md:sticky md:top-24">
        {/* Tarjeta de usuario */}
        <div className="flex items-center gap-3 p-3 mb-2">
          <div className="size-12 rounded-xl gradient-primary flex items-center justify-center text-white font-bold text-lg shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="text-white font-semibold truncate">{user.nombre || "Atleta VBR"}</p>
            <p className="text-white/50 text-xs truncate">{user.email}</p>
            {runner ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 mt-1">
                <BadgeCheck className="size-3" />
                Cédula verificada · {runner.cedula}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] text-amber-400 mt-1">
                <AlertCircle className="size-3" />
                Sin cédula vinculada
              </span>
            )}
          </div>
        </div>

        <div className="space-y-1">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = section === s.id;
            return (
              <button
                key={s.id}
                onClick={() => {
                  setSection(s.id);
                  setMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                  active
                    ? "bg-red-500/15 text-red-400"
                    : "text-white/70 hover:text-white hover:bg-white/5"
                }`}
              >
                <Icon className="size-4 shrink-0" />
                {s.label}
              </button>
            );
          })}
          <div className="border-t border-white/10 mt-2 pt-2">
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-white/60 hover:text-red-400 hover:bg-red-500/10 transition-colors text-left"
            >
              <LogOut className="size-4 shrink-0" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen flex flex-col bg-zinc-950">
      <Header />
      <main className="flex-1 pt-24 pb-16 px-4">
        <div className="max-w-6xl mx-auto">
          {/* Enlace claro de regreso al evento desde el que se entró a editar
              (banner visible en TODAS las secciones, arriba del título) */}
          {volver && (
            <Link
              href={volver}
              className="mb-4 inline-flex items-center gap-2 rounded-xl border border-white/15 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white/80 hover:text-white hover:border-red-400/50 hover:bg-red-500/10 transition-colors"
            >
              <ArrowLeft className="size-4 text-red-400" />
              Volver al evento
            </Link>
          )}

          {/* Encabezado */}
          <div className="mb-6 flex items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl md:text-3xl font-bold text-white">
                Mi Perfil
              </h1>
              <p className="text-white/50 text-sm mt-1">
                Tu ficha de atleta, historial e inscripciones VBR
              </p>
            </div>
            {/* Botón menú móvil — alto contraste: la variante "outline" pinta
                el fondo blanco del tema (bloque blanco vacío con texto blanco
                invisible sobre la página oscura), así que se fuerza un fondo
                oscuro propio (incluida la variante dark) con borde y texto
                blanco bien legibles. El desplegable en sí no cambia. */}
            <Button
              variant="outline"
              size="sm"
              className="md:hidden border-white/25 bg-zinc-800 text-white shadow-md shadow-black/30 hover:bg-zinc-700 hover:text-white dark:border-white/25 dark:bg-zinc-800 dark:text-white dark:hover:bg-zinc-700 dark:hover:text-white"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <LayoutDashboard className="size-4 mr-1.5" />
              Menú
              <ChevronsLeft className="size-4" />
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[300px_1fr] gap-6">
            {/* Menú lateral */}
            <div>
              {nav}
            </div>

            {/* Contenido */}
            <div>
              {!runner && (
                <VinculacionBanner onLinked={loadSession} />
              )}
              {section === "personal" && (
                <PersonalSection runner={runner} user={user} onSaved={loadSession} />
              )}
              {section === "medica" && (
                <MedicalSection runner={runner} onSaved={loadSession} />
              )}
              {section === "emergencia" && (
                <EmergencySection runner={runner} onSaved={loadSession} />
              )}
              {section === "inscripciones" && <InscripcionesSection />}
              {section === "cuenta" && <CuentaSection user={user} />}
            </div>
          </div>
        </div>
      </main>
      <Footer />
      <WhatsAppButton />
    </div>
  );
}

// ============================================================
// Banner de vinculación por cédula (cuenta sin Runner)
// ============================================================

function VinculacionBanner({ onLinked }: { onLinked: () => void }) {
  const [cedula, setCedula] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const vincular = async () => {
    setError("");
    setSaving(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cedula }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "No pudimos vincular la cédula");
        setSaving(false);
        return;
      }
      onLinked();
    } catch {
      setError("Error de conexión");
      setSaving(false);
    }
  };

  return (
    <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-5 mb-6">
      <div className="flex items-start gap-3">
        <Link2 className="size-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="flex-1">
          <h3 className="text-amber-300 font-semibold text-sm">
            Vincula tu cédula para desplegar tu historial
          </h3>
          <p className="text-white/60 text-xs mt-1">
            Si ya participaste en eventos VBR, ingresa tu cédula y vincularemos
            tus inscripciones, dorsales y datos personales al instante. Si es
            tu primera vez, tu cédula queda guardada igualmente para completar
            tu ficha e inscribirte sin bloqueos. Acepta V-12345678,
            E-12345678 o 12345678 (con o sin puntos).
          </p>
          {error && (
            <p className="text-red-400 text-xs mt-2 flex items-center gap-1.5">
              <AlertCircle className="size-3.5" />
              {error}
            </p>
          )}
          <div className="flex gap-2 mt-3">
            <Input
              value={cedula}
              onChange={(e) => setCedula(e.target.value)}
              placeholder="V-12345678"
              inputMode="numeric"
              className="bg-black/40 border-white/15 text-white placeholder:text-white/30 max-w-[220px]"
            />
            <Button
              size="sm"
              onClick={vincular}
              disabled={saving || cedula.trim().length < 5}
              className="gradient-primary text-white border-0"
            >
              {saving ? <VbrLoader className="size-4" /> : "Vincular"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Tarjeta base para las secciones de ficha
// ============================================================

function FichaCard({
  title,
  description,
  icon: Icon,
  children,
}: {
  title: string;
  description: string;
  icon: typeof User;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6">
      <div className="flex items-center gap-3 mb-1.5">
        <div className="size-10 rounded-xl bg-red-500/15 flex items-center justify-center">
          <Icon className="size-5 text-red-400" />
        </div>
        <div>
          <h2 className="text-white font-semibold">{title}</h2>
          <p className="text-white/45 text-xs">{description}</p>
        </div>
      </div>
      <div className="mt-5">{children}</div>
    </div>
  );
}

// ============================================================
// Sección: Información Personal
// ============================================================

function PersonalSection({
  runner,
  user,
  onSaved,
}: {
  runner: RunnerProfile | null;
  user: SessionUser | null;
  onSaved: () => void;
}) {
  const [nombres, setNombres] = useState(runner?.nombres || "");
  const [apellidos, setApellidos] = useState(runner?.apellidos || "");
  const [fechaNacimiento, setFechaNacimiento] = useState(
    fechaToInput(runner?.fechaNacimiento || null)
  );
  const [genero, setGenero] = useState(runner?.genero || "");
  // Documento editable: tipo (V/E/P/Otro) + número (se normaliza al guardar)
  const [docType, setDocType] = useState(() => {
    const t = runner?.documentType || "";
    if (
      t === "CEDULA" ||
      t === "EXTRANJERO" ||
      t === "PASAPORTE" ||
      t === "OTRO"
    ) {
      return t;
    }
    return inferDocumentType(runner?.cedula);
  });
  const [documento, setDocumento] = useState(runner?.cedula || "");
  // Correo de la CUENTA (acceso) — editable con unicidad validada en servidor
  // (se llena con useEffect cuando el correo de la sesión llega del padre)
  const [emailCuenta, setEmailCuenta] = useState<string>("");
  const [pais, setPais] = useState(runner?.pais || "Venezuela");
  // División territorial según el país guardado:
  //   Venezuela  → desplegable de estados (24 + Distrito Capital)
  //   Colombia   → desplegable de departamentos (32 + Bogotá D.C.)
  //   Otro país  → TEXTO LIBRE habilitado (nunca bloqueado ni vacío sin poder
  //                escribir) — el campo respeta SIEMPRE el país de la ficha.
  const esVenezuela = !pais || pais === "Venezuela";
  const esColombia = pais === "Colombia";
  const labelEstado = esVenezuela
    ? "Estado"
    : esColombia
      ? "Departamento"
      : "Estado / Provincia / Departamento";
  const [phoneCode, setPhoneCode] = useState(() => {
    const parts = splitTelefono(runner?.telefono || "", "");
    return parts.codigo || codigoParaPais(runner?.pais || "Venezuela");
  });
  const [telefono, setTelefono] = useState(runner?.telefono || "");
  const [estado, setEstado] = useState(runner?.estado || "");
  const [ciudad, setCiudad] = useState(runner?.ciudad || "");
  const [team, setTeam] = useState(runner?.team || "");
  const [tallaFranela, setTallaFranela] = useState(runner?.tallaFranela || "");

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  // ── Modo lectura por defecto ──
  // La ficha se muestra SIEMPRE en modo lectura al entrar; el botón Editar
  // habilita los campos y Guardar cambios solo se activa cuando hay
  // ediciones reales respecto a lo guardado en el servidor.
  const [editMode, setEditMode] = useState(false);
  const [inicial, setInicial] = useState<string>("");

  // Snapshot de los valores GUARDADOS (verdad del servidor). Sincroniza los
  // campos al entrar en modo lectura: tras guardar, al cancelar la edición
  // o cuando el padre recarga la ficha (onSaved → GET /api/auth/me).
  useEffect(() => {
    if (editMode) return;
    const t = runner?.documentType || "";
    const dt =
      t === "CEDULA" || t === "EXTRANJERO" || t === "PASAPORTE" || t === "OTRO"
        ? t
        : inferDocumentType(runner?.cedula || "");
    setNombres(runner?.nombres || "");
    setApellidos(runner?.apellidos || "");
    setFechaNacimiento(fechaToInput(runner?.fechaNacimiento || null));
    setGenero(runner?.genero || "");
    setDocType(dt);
    setDocumento(runner?.cedula || "");
    setEmailCuenta(user?.email || "");
    setPais(runner?.pais || "Venezuela");
    setPhoneCode(
      splitTelefono(runner?.telefono || "", "").codigo ||
        codigoParaPais(runner?.pais || "Venezuela")
    );
    setTelefono(runner?.telefono || "");
    setEstado(runner?.estado || "");
    setCiudad(runner?.ciudad || "");
    setTeam(runner?.team || "");
    setTallaFranela(runner?.tallaFranela || "");
    setInicial(
      JSON.stringify({
        nombres: runner?.nombres || "",
        apellidos: runner?.apellidos || "",
        fechaNacimiento: fechaToInput(runner?.fechaNacimiento || null),
        genero: runner?.genero || "",
        docType: dt,
        documento: runner?.cedula || "",
        emailCuenta: user?.email || "",
        pais: runner?.pais || "Venezuela",
        phoneCode:
          splitTelefono(runner?.telefono || "", "").codigo ||
          codigoParaPais(runner?.pais || "Venezuela"),
        telefono: runner?.telefono || "",
        estado: runner?.estado || "",
        ciudad: runner?.ciudad || "",
        team: runner?.team || "",
        tallaFranela: runner?.tallaFranela || "",
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runner, user?.email, editMode]);

  // ¿Hay ediciones reales respecto a lo guardado? (Guardar solo con cambios)
  const hayCambios =
    JSON.stringify({
      nombres,
      apellidos,
      fechaNacimiento,
      genero,
      docType,
      documento,
      emailCuenta,
      pais,
      phoneCode,
      telefono,
      estado,
      ciudad,
      team,
      tallaFranela,
    }) !== inicial;

  const guardar = async () => {
    setError("");
    setSaved(false);
    setSaving(true);
    try {
      // Teléfono guardado COMPLETO con su prefijo internacional
      const telParts = splitTelefono(telefono, phoneCode);
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombres,
          apellidos,
          fechaNacimiento,
          genero,
          documentType: docType,
          // Documento canónico: letra del tipo si escribió solo dígitos
          cedula: finalizeDocument(docType, documento),
          email: emailCuenta.trim(),
          pais,
          telefono: joinTelefono(telParts.codigo, telParts.numero),
          estado,
          ciudad,
          team,
          tallaFranela,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "No pudimos guardar");
        setSaving(false);
        return;
      }
      setSaved(true);
      setSaving(false);
      // Vuelve al modo lectura con los datos recién guardados
      setEditMode(false);
      onSaved();
    } catch {
      setError("Error de conexión");
      setSaving(false);
    }
  };

  return (
    <FichaCard
      title="Información Personal"
      description="Datos de identificación y contacto de tu ficha de atleta"
      icon={User}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Tipo de documento (V/E/P/Otro) */}
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm flex items-center gap-1.5">
            <Hash className="size-3.5" /> Tipo de documento
          </Label>
          <Select value={docType} onValueChange={setDocType} disabled={!editMode}>
            <SelectTrigger className="bg-black/40 border-white/15 text-white disabled:opacity-60 disabled:cursor-not-allowed">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-zinc-900 border-white/15">
              {TIPOS_DOCUMENTO.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Número de documento — editable y normalizado al guardar */}
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm flex items-center gap-1.5">
            <Hash className="size-3.5" /> Número de documento
          </Label>
          <Input
            value={documento}
            onChange={(e) => setDocumento(e.target.value)}
            placeholder={placeholderDocumento(docType)}
            disabled={!editMode}
            className="bg-black/40 border-white/15 text-white placeholder:text-white/30 disabled:opacity-60 disabled:cursor-not-allowed"
          />
          <p className="text-white/35 text-[11px]">
            Se normaliza al guardar (sin puntos ni espacios). No puede coincidir
            con el documento de otro atleta registrado.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm">Nombres</Label>
          <Input
            value={nombres}
            onChange={(e) => setNombres(e.target.value)}
            placeholder="Juan"
            disabled={!editMode}
            className="bg-black/40 border-white/15 text-white placeholder:text-white/30 disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm">Apellidos</Label>
          <Input
            value={apellidos}
            onChange={(e) => setApellidos(e.target.value)}
            placeholder="Pérez"
            disabled={!editMode}
            className="bg-black/40 border-white/15 text-white placeholder:text-white/30 disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm flex items-center gap-1.5">
            <CalendarDays className="size-3.5" /> Fecha de nacimiento
          </Label>
          <Input
            type="date"
            value={fechaNacimiento}
            onChange={(e) => setFechaNacimiento(e.target.value)}
            disabled={!editMode}
            className="bg-black/40 border-white/15 text-white [color-scheme:dark] disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm">Sexo</Label>
          <Select value={genero} onValueChange={setGenero} disabled={!editMode}>
            <SelectTrigger className="bg-black/40 border-white/15 text-white disabled:opacity-60 disabled:cursor-not-allowed">
              <SelectValue placeholder="Selecciona" />
            </SelectTrigger>
            <SelectContent className="bg-zinc-900 border-white/15">
              <SelectItem value="M">Masculino</SelectItem>
              <SelectItem value="F">Femenino</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {/* Teléfono / WhatsApp con prefijo internacional — fila completa */}
        <div className="space-y-1.5 sm:col-span-2">
          <Label className="text-white/70 text-sm flex items-center gap-1.5">
            <Phone className="size-3.5" /> Teléfono / WhatsApp
          </Label>
          <div className="flex gap-2">
            <Select
              value={phoneCode || "__otro__"}
              onValueChange={(v) => {
                const cod = v === "__otro__" ? "" : v;
                setPhoneCode(cod);
                const numero = splitTelefono(telefono, phoneCode).numero;
                setTelefono(joinTelefono(cod, numero));
              }}
              disabled={!editMode}
            >
              <SelectTrigger
                className="w-[170px] shrink-0 bg-black/40 border-white/15 text-white disabled:opacity-60 disabled:cursor-not-allowed"
                aria-label="Código internacional"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-zinc-900 border-white/15 max-h-64">
                {CODIGOS_TELEFONO.map((c) => (
                  <SelectItem
                    key={c.label}
                    value={c.codigo || "__otro__"}
                  >
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              value={splitTelefono(telefono, phoneCode).numero}
              onChange={(e) =>
                setTelefono(joinTelefono(phoneCode, e.target.value))
              }
              placeholder="412-1234567"
              inputMode="tel"
              disabled={!editMode}
              className="bg-black/40 border-white/15 text-white placeholder:text-white/30 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>
          {phoneCode === "" && (
            <p className="text-white/35 text-[11px]">
              Escribe el número completo con su código (+XX XXX…)
            </p>
          )}
          <p className="text-white/35 text-[11px]">
            Se guarda con su prefijo internacional: {""}
            {joinTelefono(phoneCode, splitTelefono(telefono, phoneCode).numero) || "+58 412-1234567"}.
          </p>
        </div>
        {/* País — ajusta automáticamente el código internacional del teléfono */}
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm flex items-center gap-1.5">
            <MapPin className="size-3.5" /> País
          </Label>
          <Select
            value={pais || "Venezuela"}
            onValueChange={(v) => {
              setPais(v);
              // La división territorial se reinicia al cambiar de país: un
              // estado venezolano no puede quedar guardado como departamento
              // colombiano (y viceversa) — el usuario elige/escribe el que
              // corresponde al país seleccionado.
              setEstado("");
              const nuevoCodigo = codigoParaPais(v);
              setPhoneCode(nuevoCodigo);
              setTelefono(
                joinTelefono(nuevoCodigo, splitTelefono(telefono, phoneCode).numero)
              );
            }}
            disabled={!editMode}
          >
            <SelectTrigger className="bg-black/40 border-white/15 text-white disabled:opacity-60 disabled:cursor-not-allowed">
              <SelectValue placeholder="Selecciona un país" />
            </SelectTrigger>
            <SelectContent className="bg-zinc-900 border-white/15 max-h-64">
              {PAISES_RESIDENCIA.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* División territorial — respeta el país guardado: Venezuela →
            estados, Colombia → departamentos (+ Bogotá D.C.), resto → texto
            libre habilitado (sin bloqueos para extranjeros) */}
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm flex items-center gap-1.5">
            <MapPin className="size-3.5" /> {labelEstado}
          </Label>
          {esVenezuela ? (
            <Select value={estado} onValueChange={setEstado} disabled={!editMode}>
              <SelectTrigger className="bg-black/40 border-white/15 text-white disabled:opacity-60 disabled:cursor-not-allowed">
                <SelectValue placeholder="Selecciona tu estado" />
              </SelectTrigger>
              <SelectContent className="bg-zinc-900 border-white/15 max-h-64">
                {ESTADOS_VENEZUELA.map((e) => (
                  <SelectItem key={e.iso} value={e.nombre}>
                    {e.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : esColombia ? (
            <Select value={estado} onValueChange={setEstado} disabled={!editMode}>
              <SelectTrigger className="bg-black/40 border-white/15 text-white disabled:opacity-60 disabled:cursor-not-allowed">
                <SelectValue placeholder="Selecciona tu departamento" />
              </SelectTrigger>
              <SelectContent className="bg-zinc-900 border-white/15 max-h-64">
                {DEPARTAMENTOS_COLOMBIA.map((d) => (
                  <SelectItem key={d} value={d}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input
              value={estado}
              onChange={(e) => setEstado(e.target.value)}
              placeholder="Escribe tu estado, provincia o departamento"
              disabled={!editMode}
              className="bg-black/40 border-white/15 text-white placeholder:text-white/30 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          )}
          {!esVenezuela && (
            <p className="text-white/35 text-[11px]">
              {esColombia
                ? "32 departamentos + Bogotá D.C. según el país guardado (Colombia)."
                : `Campo libre para ${pais || "el país seleccionado"}: se guarda tal como lo escribas.`}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm">Ciudad</Label>
          <Input
            value={ciudad}
            onChange={(e) => setCiudad(e.target.value)}
            placeholder="Tu ciudad"
            disabled={!editMode}
            className="bg-black/40 border-white/15 text-white placeholder:text-white/30 disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm flex items-center gap-1.5">
            <Dumbbell className="size-3.5" /> Club / Equipo
          </Label>
          <Input
            value={team}
            onChange={(e) => setTeam(e.target.value)}
            placeholder="Ej: Team VBR Cycling (o vacío si es independiente)"
            disabled={!editMode}
            className="bg-black/40 border-white/15 text-white placeholder:text-white/30 disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm flex items-center gap-1.5">
            <Shirt className="size-3.5" /> Talla de franela
          </Label>
          <Select value={tallaFranela} onValueChange={setTallaFranela} disabled={!editMode}>
            <SelectTrigger className="bg-black/40 border-white/15 text-white disabled:opacity-60 disabled:cursor-not-allowed">
              <SelectValue placeholder="Selecciona tu talla" />
            </SelectTrigger>
            <SelectContent className="bg-zinc-900 border-white/15">
              {shirtSizeProfileOptions(tallaFranela).map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.sub ? `${t.label} — ${t.sub}` : t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Correo de la CUENTA (acceso) — editable con unicidad en servidor */}
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm">Correo de la cuenta</Label>
          <Input
            type="email"
            value={emailCuenta}
            onChange={(e) => setEmailCuenta(e.target.value)}
            placeholder="correo@ejemplo.com"
            disabled={!editMode}
            className="bg-black/40 border-white/15 text-white placeholder:text-white/30 disabled:opacity-60 disabled:cursor-not-allowed"
          />
          <p className="text-white/35 text-[11px]">
            Iniciarás sesión con este correo. No puede coincidir con el de otra
            cuenta registrada.
          </p>
        </div>
      </div>

      {error && (
        <p className="text-red-400 text-sm mt-4 flex items-center gap-1.5">
          <AlertCircle className="size-4" /> {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 mt-6">
        {editMode ? (
          <>
            <Button
              onClick={guardar}
              disabled={saving || !hayCambios}
              className="gradient-primary text-white border-0"
            >
              {saving ? (
                <VbrLoader className="size-4" />
              ) : (
                <>
                  <Save className="size-4 mr-1.5" />
                  Guardar cambios
                </>
              )}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                // Cancelar: el snapshot restaura los valores guardados y
                // la ficha vuelve al modo lectura
                setEditMode(false);
                setError("");
                setSaved(false);
              }}
              disabled={saving}
              className="border-white/25 bg-transparent text-white/80 hover:bg-white/10 hover:text-white"
            >
              Cancelar
            </Button>
            {!hayCambios && !saving && (
              <span className="text-white/40 text-sm">
                Sin cambios por guardar
              </span>
            )}
          </>
        ) : (
          <>
            <Button
              onClick={() => {
                setSaved(false);
                setError("");
                setEditMode(true);
              }}
              className="gradient-primary text-white border-0"
            >
              <Pencil className="size-4 mr-1.5" />
              Editar
            </Button>
            <span className="text-white/40 text-sm">
              Tus datos se muestran en modo lectura
            </span>
          </>
        )}
        {saved && !editMode && (
          <span className="text-emerald-400 text-sm flex items-center gap-1.5">
            <CheckCircle2 className="size-4" /> Datos guardados
          </span>
        )}
      </div>
    </FichaCard>
  );
}

// ============================================================
// Sección: Información Médica
// ============================================================

function MedicalSection({
  runner,
  onSaved,
}: {
  runner: RunnerProfile | null;
  onSaved: () => void;
}) {
  const [grupoSanguineo, setGrupoSanguineo] = useState(
    runner?.grupoSanguineo || ""
  );
  const [alergias, setAlergias] = useState(
    runner?.alergiasCondiciones || ""
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  // ── Modo lectura por defecto (mismo criterio de Información Personal) ──
  const [editMode, setEditMode] = useState(false);
  const [inicial, setInicial] = useState<string>("");

  // Snapshot de los valores guardados + sincronización al entrar en lectura
  useEffect(() => {
    if (editMode) return;
    setGrupoSanguineo(runner?.grupoSanguineo || "");
    setAlergias(runner?.alergiasCondiciones || "");
    setInicial(
      JSON.stringify({
        grupoSanguineo: runner?.grupoSanguineo || "",
        alergias: runner?.alergiasCondiciones || "",
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runner, editMode]);

  const hayCambios =
    JSON.stringify({ grupoSanguineo, alergias }) !== inicial;

  const guardar = async () => {
    setError("");
    setSaved(false);
    setSaving(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ grupoSanguineo, alergiasCondiciones: alergias }),
      });
      if (!res.ok) {
        setError("No pudimos guardar");
        setSaving(false);
        return;
      }
      setSaved(true);
      setSaving(false);
      // Vuelve al modo lectura con los datos recién guardados
      setEditMode(false);
      onSaved();
    } catch {
      setError("Error de conexión");
      setSaving(false);
    }
  };

  return (
    <FichaCard
      title="Información Médica"
      description="Datos críticos para la logística de seguridad en tus eventos"
      icon={HeartPulse}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm">Tipo de sangre</Label>
          <Select value={grupoSanguineo} onValueChange={setGrupoSanguineo} disabled={!editMode}>
            <SelectTrigger className="bg-black/40 border-white/15 text-white disabled:opacity-60 disabled:cursor-not-allowed">
              <SelectValue placeholder="Selecciona tu tipo" />
            </SelectTrigger>
            <SelectContent className="bg-zinc-900 border-white/15">
              {["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-", "Desconozco"].map(
                (t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                )
              )}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label className="text-white/70 text-sm">
            Alergias y condiciones médicas
          </Label>
          <textarea
            value={alergias}
            onChange={(e) => setAlergias(e.target.value)}
            placeholder="Ej: Penicilina, asma, hipertensión… (vacío si no tienes)"
            rows={4}
            disabled={!editMode}
            className="w-full rounded-md bg-black/40 border border-white/15 text-white placeholder:text-white/30 text-sm px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40 disabled:opacity-60 disabled:cursor-not-allowed"
          />
          <p className="text-white/35 text-xs">
            Esta información solo la ve el equipo médico/organizador ante una
            emergencia en pista. Nunca se muestra públicamente.
          </p>
        </div>
      </div>

      {error && (
        <p className="text-red-400 text-sm mt-4 flex items-center gap-1.5">
          <AlertCircle className="size-4" /> {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 mt-6">
        {editMode ? (
          <>
            <Button
              onClick={guardar}
              disabled={saving || !hayCambios}
              className="gradient-primary text-white border-0"
            >
              {saving ? (
                <VbrLoader className="size-4" />
              ) : (
                <>
                  <Save className="size-4 mr-1.5" />
                  Guardar cambios
                </>
              )}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setEditMode(false);
                setError("");
                setSaved(false);
              }}
              disabled={saving}
              className="border-white/25 bg-transparent text-white/80 hover:bg-white/10 hover:text-white"
            >
              Cancelar
            </Button>
            {!hayCambios && !saving && (
              <span className="text-white/40 text-sm">
                Sin cambios por guardar
              </span>
            )}
          </>
        ) : (
          <>
            <Button
              onClick={() => {
                setSaved(false);
                setError("");
                setEditMode(true);
              }}
              className="gradient-primary text-white border-0"
            >
              <Pencil className="size-4 mr-1.5" />
              Editar
            </Button>
            <span className="text-white/40 text-sm">
              Tus datos se muestran en modo lectura
            </span>
          </>
        )}
        {saved && !editMode && (
          <span className="text-emerald-400 text-sm flex items-center gap-1.5">
            <CheckCircle2 className="size-4" /> Datos guardados
          </span>
        )}
      </div>
    </FichaCard>
  );
}

// ============================================================
// Sección: Contacto de Emergencia
// ============================================================

function EmergencySection({
  runner,
  onSaved,
}: {
  runner: RunnerProfile | null;
  onSaved: () => void;
}) {
  const [nombre, setNombre] = useState(
    runner?.contactoEmergenciaNombre || ""
  );
  const [telefono, setTelefono] = useState(
    runner?.contactoEmergenciaTelefono || ""
  );
  const [parentesco, setParentesco] = useState(
    runner?.contactoEmergenciaParentesco || ""
  );
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  // ── Modo lectura por defecto (mismo criterio de Información Personal) ──
  const [editMode, setEditMode] = useState(false);
  const [inicial, setInicial] = useState<string>("");

  // Snapshot de los valores guardados + sincronización al entrar en lectura
  useEffect(() => {
    if (editMode) return;
    setNombre(runner?.contactoEmergenciaNombre || "");
    setTelefono(runner?.contactoEmergenciaTelefono || "");
    setParentesco(runner?.contactoEmergenciaParentesco || "");
    setInicial(
      JSON.stringify({
        nombre: runner?.contactoEmergenciaNombre || "",
        telefono: runner?.contactoEmergenciaTelefono || "",
        parentesco: runner?.contactoEmergenciaParentesco || "",
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runner, editMode]);

  const hayCambios =
    JSON.stringify({ nombre, telefono, parentesco }) !== inicial;

  const guardar = async () => {
    setError("");
    setSaved(false);
    setSaving(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactoEmergenciaNombre: nombre,
          contactoEmergenciaTelefono: telefono,
          contactoEmergenciaParentesco: parentesco,
        }),
      });
      if (!res.ok) {
        setError("No pudimos guardar");
        setSaving(false);
        return;
      }
      setSaved(true);
      setSaving(false);
      // Vuelve al modo lectura con los datos recién guardados
      setEditMode(false);
      onSaved();
    } catch {
      setError("Error de conexión");
      setSaving(false);
    }
  };

  return (
    <FichaCard
      title="Contacto de Emergencia"
      description="Persona a contactar ante cualquier incidencia durante un evento"
      icon={Phone}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm">Nombre completo</Label>
          <Input
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Ej: María Pérez"
            disabled={!editMode}
            className="bg-black/40 border-white/15 text-white placeholder:text-white/30 disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-white/70 text-sm">Teléfono</Label>
          <Input
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            placeholder="0414-7654321"
            inputMode="tel"
            disabled={!editMode}
            className="bg-black/40 border-white/15 text-white placeholder:text-white/30 disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label className="text-white/70 text-sm">Parentesco</Label>
          <Select value={parentesco} onValueChange={setParentesco} disabled={!editMode}>
            <SelectTrigger className="bg-black/40 border-white/15 text-white disabled:opacity-60 disabled:cursor-not-allowed">
              <SelectValue placeholder="Selecciona el parentesco" />
            </SelectTrigger>
            <SelectContent className="bg-zinc-900 border-white/15 max-h-64">
              {PARENTESCOS.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {error && (
        <p className="text-red-400 text-sm mt-4 flex items-center gap-1.5">
          <AlertCircle className="size-4" /> {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 mt-6">
        {editMode ? (
          <>
            <Button
              onClick={guardar}
              disabled={saving || !hayCambios}
              className="gradient-primary text-white border-0"
            >
              {saving ? (
                <VbrLoader className="size-4" />
              ) : (
                <>
                  <Save className="size-4 mr-1.5" />
                  Guardar cambios
                </>
              )}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setEditMode(false);
                setError("");
                setSaved(false);
              }}
              disabled={saving}
              className="border-white/25 bg-transparent text-white/80 hover:bg-white/10 hover:text-white"
            >
              Cancelar
            </Button>
            {!hayCambios && !saving && (
              <span className="text-white/40 text-sm">
                Sin cambios por guardar
              </span>
            )}
          </>
        ) : (
          <>
            <Button
              onClick={() => {
                setSaved(false);
                setError("");
                setEditMode(true);
              }}
              className="gradient-primary text-white border-0"
            >
              <Pencil className="size-4 mr-1.5" />
              Editar
            </Button>
            <span className="text-white/40 text-sm">
              Tus datos se muestran en modo lectura
            </span>
          </>
        )}
        {saved && !editMode && (
          <span className="text-emerald-400 text-sm flex items-center gap-1.5">
            <CheckCircle2 className="size-4" /> Datos guardados
          </span>
        )}
      </div>
    </FichaCard>
  );
}

// ============================================================
// Sección: Mis Inscripciones
// ============================================================

function InscripcionesSection() {
  const [data, setData] = useState<{
    pendientes: MyRegistration[];
    aprobadas: MyRegistration[];
    rechazadas: MyRegistration[];
    linked: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/auth/mis-inscripciones")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="bg-zinc-900 border border-white/10 rounded-2xl p-10 flex items-center justify-center">
        <VbrLoader className="size-7 text-red-500" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6 text-white/60 text-sm">
        No pudimos cargar tus inscripciones. Recarga la página.
      </div>
    );
  }

  const total =
    data.pendientes.length + data.aprobadas.length + data.rechazadas.length;

  if (!data.linked) {
    return (
      <div className="bg-zinc-900 border border-white/10 rounded-2xl p-8 text-center">
        <Ticket className="size-10 text-white/20 mx-auto mb-3" />
        <h3 className="text-white font-semibold mb-1">
          Aún no hay historial vinculado
        </h3>
        <p className="text-white/50 text-sm max-w-sm mx-auto">
          Vincula tu cédula en la sección Información Personal y tus
          inscripciones aparecerán aquí automáticamente.
        </p>
      </div>
    );
  }

  if (total === 0) {
    return (
      <div className="bg-zinc-900 border border-white/10 rounded-2xl p-8 text-center">
        <Ticket className="size-10 text-white/20 mx-auto mb-3" />
        <h3 className="text-white font-semibold mb-1">
          Todavía no te has inscrito en ningún evento
        </h3>
        <p className="text-white/50 text-sm max-w-sm mx-auto mb-5">
          Cuando te inscribas, verás aquí el estado de tu pago, tu dorsal y tu
          caja de retiro de kit.
        </p>
        <Link href="/eventos">
          <Button className="gradient-primary text-white border-0">
            Ver próximos eventos
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <GrupoInscripciones
        titulo="Pendientes de pago"
        descripcion="Tu cupo se reserva al aprobarse el pago (1–3 días hábiles)"
        registros={data.pendientes}
        icon={Clock}
        colorClases={{
          icon: "text-amber-400",
          bg: "bg-amber-500/10",
          border: "border-amber-500/30",
          badge: "bg-amber-500/15 text-amber-300",
        }}
      />
      <GrupoInscripciones
        titulo="Aprobadas"
        descripcion="¡Listo! Tu dorsal y caja de retiro ya están asignados"
        registros={data.aprobadas}
        icon={CheckCircle2}
        colorClases={{
          icon: "text-emerald-400",
          bg: "bg-emerald-500/10",
          border: "border-emerald-500/30",
          badge: "bg-emerald-500/15 text-emerald-300",
        }}
      />
      <GrupoInscripciones
        titulo="Rechazadas"
        descripcion="Revisa el motivo y corrige el pago para volver a enviar"
        registros={data.rechazadas}
        icon={Ban}
        colorClases={{
          icon: "text-red-400",
          bg: "bg-red-500/10",
          border: "border-red-500/30",
          badge: "bg-red-500/15 text-red-300",
        }}
      />
    </div>
  );
}

function GrupoInscripciones({
  titulo,
  descripcion,
  registros,
  icon: Icon,
  colorClases,
}: {
  titulo: string;
  descripcion: string;
  registros: MyRegistration[];
  icon: typeof Clock;
  colorClases: {
    icon: string;
    bg: string;
    border: string;
    badge: string;
  };
}) {
  if (registros.length === 0) return null;

  return (
    <div>
      <div className="flex items-center gap-2.5 mb-1">
        <Icon className={`size-5 ${colorClases.icon}`} />
        <h3 className="text-white font-semibold">{titulo}</h3>
        <span
          className={`text-xs px-2 py-0.5 rounded-full font-medium ${colorClases.badge}`}
        >
          {registros.length}
        </span>
      </div>
      <p className="text-white/40 text-xs mb-3">{descripcion}</p>

      <div className="space-y-3">
        {registros.map((r) => (
          <div
            key={r.id}
            className={`rounded-xl border ${colorClases.border} ${colorClases.bg} p-4`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-white font-semibold text-sm md:text-base">
                  {r.event?.title || "Evento"}
                </h4>
                <p className="text-white/50 text-xs mt-0.5">
                  {r.event?.distance ? `${r.event.distance} · ` : ""}
                  {r.event?.location}
                  {r.registrationType === "other" && r.recipientName
                    ? ` · Inscripción para: ${r.recipientName}`
                    : ""}
                </p>
                <p className="text-white/40 text-xs mt-0.5">
                  Inscripción #{r.id.slice(-8).toUpperCase()} ·{" "}
                  {new Date(r.createdAt).toLocaleDateString("es-VE", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })}
                </p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {r.category && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-white/70">
                      {r.category}
                    </span>
                  )}
                  {r.shirtSize && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-white/70">
                      Talla {r.shirtSize}
                    </span>
                  )}
                  {r.paymentMethod && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/10 text-white/70">
                      {r.paymentMethod}
                    </span>
                  )}
                </div>
                {r.status === "REJECTED" && r.rejectReason && (
                  <p className="text-red-300 text-xs mt-2 bg-red-500/10 border border-red-500/30 rounded-lg p-2.5">
                    <strong>Motivo del rechazo:</strong> {r.rejectReason}
                  </p>
                )}
              </div>

              {r.status === "APPROVED" && r.bibNumber != null && (
                <div className="text-center shrink-0 bg-black/50 rounded-xl px-4 py-3 border border-white/10">
                  <p className="text-white/40 text-[10px] uppercase tracking-wide">
                    Dorsal
                  </p>
                  <p className="text-2xl font-black text-white leading-none mt-1">
                    {r.bibNumber}
                  </p>
                  {r.bibBoxLabel && (
                    <p className="text-[11px] text-red-400 font-medium mt-1.5">
                      {r.bibBoxLabel}
                    </p>
                  )}
                </div>
              )}
            </div>

            {r.event?.slug && (
              <Link
                href={`/eventos/${r.event.slug}`}
                className="inline-flex items-center gap-1 text-xs text-red-400 hover:text-red-300 font-medium mt-3"
              >
                Ver evento →
              </Link>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================
// Mi Cuenta — datos de la sesión + zona de peligro (baja de cuenta)
// ============================================================

function CuentaSection({ user }: { user: SessionUser }) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);

  const handleDeleteAccount = async () => {
    setError("");
    if (!password) {
      setError("Escribe tu contraseña para confirmar la baja.");
      return;
    }
    setDeleting(true);
    try {
      const res = await fetch("/api/auth/mi-cuenta", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "No pudimos dar de baja la cuenta.");
        setDeleting(false);
        return;
      }
      // El servidor cerró la sesión (cookie eliminada). Al inicio.
      setDialogOpen(false);
      router.push("/");
    } catch {
      setError("No pudimos dar de baja la cuenta. Intenta de nuevo.");
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Datos de la cuenta */}
      <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6">
        <div className="flex items-center gap-3 mb-4">
          <UserCog className="size-5 text-red-400" />
          <h3 className="text-white font-semibold">Datos de tu cuenta</h3>
        </div>
        <dl className="space-y-3 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-white/50">Nombre mostrado</dt>
            <dd className="text-white font-medium text-right">
              {user.nombre || "Atleta VBR"}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-white/50">Correo de acceso</dt>
            <dd className="text-white font-medium text-right break-all">
              {user.email}
            </dd>
          </div>
        </dl>
      </div>

      {/* Zona de peligro */}
      <div className="bg-zinc-900 border border-red-500/30 rounded-2xl p-6">
        <div className="flex items-center gap-3 mb-2">
          <AlertCircle className="size-5 text-red-400" />
          <h3 className="text-red-400 font-semibold">Zona de peligro</h3>
        </div>
        <p className="text-white/60 text-sm leading-relaxed">
          Dar de baja tu cuenta elimina tu acceso a la comunidad y tu ficha de
          acceso, y <strong className="text-white">no se puede deshacer</strong>
          . Tus inscripciones e historial deportivo permanecen en los eventos
          (son datos de la organización) y tu acceso como organizador no se ve
          afectado. Para volver a participar necesitarás crear una cuenta nueva.
        </p>
        <AlertDialog
          open={dialogOpen}
          onOpenChange={(open) => {
            setDialogOpen(open);
            if (!open) {
              setError("");
              setPassword("");
            }
          }}
        >
          <AlertDialogTrigger asChild>
            <Button
              variant="outline"
              className="mt-4 border-red-500/40 text-red-400 hover:bg-red-500/10 hover:text-red-300"
            >
              <Ban className="size-4 mr-1.5" />
              Dar de baja mi cuenta
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent className="bg-zinc-900 border-white/10 max-w-md">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-white">
                ¿Seguro que quieres dar de baja tu cuenta?
              </AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="text-white/60 text-sm space-y-3">
                  <p>
                    La cuenta{" "}
                    <span className="text-white font-medium">{user.email}</span>{" "}
                    se eliminará de forma permanente junto con tu ficha de
                    acceso. Tus inscripciones e historial deportivo permanecen
                    en los eventos.
                  </p>
                  <p>
                    Escribe tu contraseña para confirmar. Esta acción no se
                    puede deshacer.
                  </p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-2">
              <Label htmlFor="baja-password" className="text-white/70 text-sm">
                Tu contraseña
              </Label>
              <Input
                id="baja-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Confirma con tu contraseña"
                className="bg-black/40 border-white/10 text-white"
                autoComplete="current-password"
              />
              {error && (
                <p className="text-red-400 text-xs flex items-center gap-1.5">
                  <AlertCircle className="size-3.5 shrink-0" />
                  {error}
                </p>
              )}
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel className="border-white/10 text-white/70 hover:text-white hover:bg-white/5">
                Cancelar
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  handleDeleteAccount();
                }}
                disabled={deleting || !password}
                className="bg-red-600 text-white hover:bg-red-500 disabled:opacity-50"
              >
                {deleting ? (
                  <>
                    <VbrLoader className="size-4 mr-1.5" />
                    Dando de baja…
                  </>
                ) : (
                  "Sí, dar de baja mi cuenta"
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
