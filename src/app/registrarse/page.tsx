"use client";

import { useState, Suspense, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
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
  TIPOS_DOCUMENTO,
  placeholderDocumento,
} from "@/lib/venezuela-data";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { UserPlus, Mail, MailCheck, Send, Lock, AlertCircle, ShieldCheck, BadgeCheck, IdCard, Info, KeyRound } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";
import { ContinueWithBlock } from "@/components/ContinueWithBlock";
import {
  TurnstileWidget,
  TURNSTILE_ENABLED_CLIENT,
  type TurnstileWidgetHandle,
} from "@/components/TurnstileWidget";

function RegistrarseForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  /** Anti open-redirect: solo rutas internas (empiezan con "/" y no "//").
   *  Mismo criterio del login: sin destino explícito, el portal principal
   *  (home de 25 años) es la llegada; la cabecera mantiene Mi Perfil y Mis
   *  Inscripciones siempre visibles. ?redirect= de un evento se respeta. */
  const safeRedirect = (raw: string | null): string => {
    if (raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("://")) {
      return raw;
    }
    return "/";
  };
  const redirect = safeRedirect(searchParams.get("redirect"));

  const [nombre, setNombre] = useState("");
  const [apellido, setApellido] = useState("");
  // Tipo de documento: V venezolano / E extranjería / P pasaporte / Otro.
  // Corredores internacionales (Colombia y resto del mundo) registran su
  // cuenta con pasaporte o extranjería SIN bloqueos de formato venezolano.
  const [docType, setDocType] = useState("CEDULA");
  const [cedula, setCedula] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  // Vista previa: ¿la cédula existe en el histórico de corredores VBR?
  const [runnerPreview, setRunnerPreview] = useState<{
    nombres: string;
    apellidos: string;
  } | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPreview = useRef<string>("");

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // ── Verificación humana OBLIGATORIA (Cloudflare Turnstile) ──
  // El widget vive encima del botón «Crear mi cuenta»; el token (de un solo
  // uso) viaja al servidor, que lo valida contra siteverify (fail-closed).
  const [captchaToken, setCaptchaToken] = useState("");
  const captchaRef = useRef<TurnstileWidgetHandle | null>(null);

  // ── Verificación de correo (tras Crear mi cuenta) ──
  // La cuenta se crea NO VERIFICADA y se envía el enlace «Confirmar mi
  // cuenta»: la pantalla muestra «revisa tu correo» + Reenviar enlace.
  const [verificationRequired, setVerificationRequired] = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState("");
  const [verificationSent, setVerificationSent] = useState(true);
  const [linkedRunnerInfo, setLinkedRunnerInfo] = useState<{
    nombres: string;
    apellidos: string;
  } | null>(null);
  // ── Cuenta IMPORTADA sin contraseña (respuesta activationSent) ──
  // El correo/cédula ya estaban pre-registrados por el organizador: NO se
  // duplica la cuenta; se envió el enlace para crear la contraseña.
  const [activationSent, setActivationSent] = useState(false);
  const [activationEmail, setActivationEmail] = useState("");
  const [activationOkMail, setActivationOkMail] = useState(true);
  const [resendMsg, setResendMsg] = useState("");
  const [resendLoading, setResendLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  // Turnstile del reenvío: el token anterior se consume con cada envío, así
  // que el widget se reinicia tras cada intento para generar uno fresco.
  const [resendCaptchaToken, setResendCaptchaToken] = useState("");
  const resendCaptchaRef = useRef<TurnstileWidgetHandle | null>(null);

  // Cuenta atrás del botón «Reenviar enlace» (60 s entre envíos)
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setInterval(() => {
      setResendCooldown((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [resendCooldown]);

  // Si ya hay sesión, al perfil
  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) router.replace(redirect);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Documento: búsqueda con debounce en la tabla Runner (histórico VBR).
   *  Funciona igual con cédula (V/E) o pasaporte: se dispara por LARGO del
   *  valor escrito (alfanumérico), no por cantidad de dígitos. */
  const handleCedulaChange = (value: string) => {
    setCedula(value);
    setRunnerPreview(null);
    if (previewTimer.current) clearTimeout(previewTimer.current);
    if (value.trim().length < 4) return;
    previewTimer.current = setTimeout(async () => {
      const key = value.trim().toUpperCase();
      if (key === lastPreview.current) return;
      lastPreview.current = key;
      try {
        const res = await fetch(
          `/api/runners/lookup?cedula=${encodeURIComponent(value.trim())}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data?.found && data.runner) {
          setRunnerPreview({
            nombres: data.runner.nombres,
            apellidos: data.runner.apellidos,
          });
        }
      } catch {
        // La vista previa es una mejora: si falla continúa el registro
      }
    }, 600);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Las contraseñas no coinciden");
      return;
    }
    // Verificación humana obligatoria: sin token (expiró, falló o aún no se
    // resolvió el reto) el envío no sale del navegador.
    if (TURNSTILE_ENABLED_CLIENT && !captchaToken.trim()) {
      setError(
        "Completa la verificación humana («No soy un robot») para crear tu cuenta."
      );
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/registrarse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre,
          apellido,
          documentType: docType,
          cedula,
          email,
          password,
          captchaToken,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "No pudimos crear tu cuenta");
        // El token pudo consumirse al validar (tokens de un solo uso): el
        // widget se reinicia para que el próximo intento traiga uno fresco.
        captchaRef.current?.reset();
        setLoading(false);
        return;
      }
      // La cuenta se crea NO VERIFICADA: pantalla «revisa tu correo».
      // NO hay sesión hasta confirmar el enlace (login bloqueado hasta
      // entonces): el redirect al perfil ocurre tras iniciar sesión.
      if (data?.activationSent) {
        // Cuenta importada sin contraseña: se envió el enlace de activación
        setActivationEmail(email.trim());
        setActivationOkMail(Boolean(data?.activationSentMail));
        setActivationSent(true);
        setLoading(false);
        return;
      }
      if (data?.verificationRequired) {
        setRegisteredEmail(email.trim());
        setVerificationSent(Boolean(data?.verificationSent));
        setLinkedRunnerInfo(data?.runner || null);
        setVerificationRequired(true);
        setLoading(false);
        return;
      }
      router.push(redirect);
    } catch {
      setError("Error de conexión. Intenta de nuevo.");
      setLoading(false);
    }
  };

  /** Reenviar el enlace «Confirmar mi cuenta» (60 s de espera entre envíos). */
  const handleResend = async () => {
    if (resendCooldown > 0 || resendLoading) return;
    if (TURNSTILE_ENABLED_CLIENT && !resendCaptchaToken.trim()) {
      setResendMsg(
        "Completa la verificación humana («No soy un robot») y vuelve a pulsar Reenviar enlace."
      );
      return;
    }
    setResendLoading(true);
    setResendMsg("");
    try {
      const res = await fetch("/api/auth/verificar-correo/reenviar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: registeredEmail,
          captchaToken: resendCaptchaToken,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setResendMsg(
          data?.error || "No pudimos reenviar el enlace. Intenta de nuevo en unos minutos."
        );
        return;
      }
      setResendMsg(
        data?.message ||
          "Si tu cuenta está pendiente de confirmación, te enviamos un enlace nuevo."
      );
      setResendCooldown(60);
    } catch {
      setResendMsg("Error de conexión. Intenta de nuevo.");
    } finally {
      // Token consumido en cada intento (aceptado o rechazado): token fresco
      // para la próxima espera de 60 s.
      resendCaptchaRef.current?.reset();
      setResendLoading(false);
    }
  };

  // Pantalla «Cuenta pre-registrada: activa tu contraseña» — reemplaza al
  // formulario cuando el correo/cédula ya estaba importado por el organizador.
  if (activationSent) {
    return (
      <main className="flex-1 pt-24 pb-16 px-4">
        <div className="max-w-md mx-auto">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center size-14 rounded-2xl gradient-primary mb-4">
              <KeyRound className="size-7 text-white" />
            </div>
            <h1 className="text-2xl md:text-3xl font-bold text-white">
              Ya estás pre-registrado
            </h1>
            <p className="text-white/60 text-sm mt-2">
              Te confirmamos tu inscripción — solo falta crear tu contraseña
            </p>
          </div>

          <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6 md:p-8">
            <p className="text-white/80 text-sm text-center">
              No duplicamos tu registro: ya existe una cuenta asociada a{" "}
              <strong className="text-white break-all">{activationEmail}</strong>{" "}
              creada por el organizador al confirmar tu inscripción.
            </p>
            {activationOkMail ? (
              <p className="text-white/60 text-sm mt-3 text-center">
                Te enviamos un enlace para <strong className="text-white">crear tu
                contraseña</strong> y activar la cuenta. Al entrar verás tu ficha
                e inscripciones ya cargadas.
              </p>
            ) : (
              <div className="mt-4 flex items-start gap-2 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 text-sm text-amber-300">
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span>
                  Ahora mismo no pudimos enviarte el enlace automáticamente.
                  Usa <strong>«¿Olvidaste tu contraseña?»</strong> en la pantalla
                  de inicio de sesión con tu correo o cédula para recibirlo de
                  nuevo (expira en 1 hora).
                </span>
              </div>
            )}

            <div className="mt-4 flex items-start gap-2 bg-white/5 border border-white/10 rounded-lg p-3 text-xs text-white/60">
              <Info className="size-4 shrink-0 mt-0.5" />
              <span>
                ¿No te llega nada? Revisa la carpeta de <strong>spam</strong> o
                promociones: los correos a veces caen ahí.
              </span>
            </div>

            <div className="mt-6 text-center text-sm space-y-2">
              <Link
                href="/iniciar-sesion"
                className="inline-flex items-center justify-center w-full h-10 rounded-lg gradient-primary text-white font-semibold"
              >
                Ir a iniciar sesión
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  // Pantalla «Confirma tu correo» — reemplaza al formulario tras crear la
  // cuenta. Requiere Reenviar enlace (con espera) y aviso de spam.
  if (verificationRequired) {
    return (
      <main className="flex-1 pt-24 pb-16 px-4">
        <div className="max-w-md mx-auto">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center size-14 rounded-2xl gradient-primary mb-4">
              <MailCheck className="size-7 text-white" />
            </div>
            <h1 className="text-2xl md:text-3xl font-bold text-white">
              Confirma tu correo electrónico
            </h1>
            <p className="text-white/60 text-sm mt-2">
              Último paso para activar tu cuenta VBR
            </p>
          </div>

          <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6 md:p-8">
            <p className="text-white/80 text-sm text-center">
              Enviamos un enlace de confirmación a{" "}
              <strong className="text-white break-all">{registeredEmail}</strong>
            </p>
            <p className="text-white/60 text-sm mt-3 text-center">
              Abre el correo y pulsa el botón{" "}
              <strong className="text-white">«Confirmar mi cuenta»</strong>. El
              enlace dura <strong className="text-white">24 horas</strong> y solo
              puede usarse una vez.
            </p>

            {!verificationSent && (
              <div className="mt-4 flex items-start gap-2 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 text-sm text-amber-300">
                <AlertCircle className="size-4 shrink-0 mt-0.5" />
                <span>
                  Ahora mismo no pudimos enviarte el correo automáticamente.
                  Espera unos minutos y pulsa «Reenviar enlace»; si sigue
                  fallando, contáctanos por WhatsApp.
                </span>
              </div>
            )}

            <div className="mt-4 flex items-start gap-2 bg-white/5 border border-white/10 rounded-lg p-3 text-xs text-white/60">
              <Info className="size-4 shrink-0 mt-0.5" />
              <span>
                No te llega nada? Revisa la carpeta de <strong>spam</strong> o
                promociones: los correos de confirmación a veces caen ahí.
              </span>
            </div>

            {linkedRunnerInfo && (
              <div className="mt-4 flex items-start gap-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3 text-xs text-emerald-300">
                <BadgeCheck className="size-4 shrink-0 mt-0.5" />
                <span>
                  <strong>Historial listo para vincularse:</strong> al confirmar
                  tu correo, la ficha de {linkedRunnerInfo.nombres}{" "}
                  {linkedRunnerInfo.apellidos} se despliega automáticamente en Mi
                  Perfil con inscripciones y dorsales.
                </span>
              </div>
            )}

            {resendMsg && (
              <div className="mt-4 flex items-start gap-2 bg-white/5 border border-white/10 rounded-lg p-3 text-xs text-white/70">
                <MailCheck className="size-4 shrink-0 mt-0.5" />
                <span>{resendMsg}</span>
              </div>
            )}

            {/* Verificación humana del reenvío (mismo estándar que el registro) */}
            <TurnstileWidget
              ref={resendCaptchaRef}
              onToken={setResendCaptchaToken}
              action="reenvio-verificacion"
              className="mt-4"
            />

            <Button
              type="button"
              onClick={handleResend}
              disabled={resendLoading || resendCooldown > 0}
              className="w-full mt-2 bg-white/10 hover:bg-white/15 text-white border border-white/15 h-11"
            >
              {resendLoading ? (
                <VbrLoader className="size-4" />
              ) : (
                <>
                  <Send className="size-4 mr-1" />
                  {resendCooldown > 0
                    ? `Reenviar enlace (espera ${resendCooldown}s)`
                    : "Reenviar enlace"}
                </>
              )}
            </Button>

            <div className="mt-6 text-center text-sm">
              <p className="text-white/60">
                ¿Ya confirmaste tu correo?{" "}
                <Link
                  href={`/iniciar-sesion${
                    redirect !== "/mi-perfil"
                      ? `?redirect=${encodeURIComponent(redirect)}`
                      : ""
                  }`}
                  className="text-red-400 hover:text-red-300 font-semibold"
                >
                  Inicia sesión
                </Link>
              </p>
            </div>
          </div>

          <p className="text-center text-xs text-white/40 mt-6 flex items-center justify-center gap-1.5">
            <ShieldCheck className="size-3.5" />
            Verificamos tu correo para proteger tu cuenta e historial deportivo
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 pt-24 pb-16 px-4">
      <div className="max-w-md mx-auto">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center size-14 rounded-2xl gradient-primary mb-4">
            <UserPlus className="size-7 text-white" />
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-white">
            Crear Cuenta
          </h1>
          <p className="text-white/60 text-sm mt-2">
            Regístrate con tu documento de identidad —cédula (V), extranjería
            (E) o pasaporte— y tu historial VBR se despliega solo
          </p>
        </div>

        <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6 md:p-8">
          {error && (
            <div className="mb-4 flex items-start gap-2 bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-sm text-red-400">
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="nombre" className="text-white/80 text-sm">
                  Nombre *
                </Label>
                <Input
                  id="nombre"
                  required
                  placeholder="Juan"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  className="bg-black/40 border-white/15 text-white placeholder:text-white/30"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="apellido" className="text-white/80 text-sm">
                  Apellido
                </Label>
                <Input
                  id="apellido"
                  placeholder="Pérez"
                  value={apellido}
                  onChange={(e) => setApellido(e.target.value)}
                  className="bg-black/40 border-white/15 text-white placeholder:text-white/30"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="documento" className="text-white/80 text-sm">
                Documento de identidad *
              </Label>
              <div className="flex gap-2">
                {/* Tipo de documento ANTES del número: V / E / Pasaporte (+Otro) */}
                <Select value={docType} onValueChange={setDocType}>
                  <SelectTrigger
                    className="w-[150px] shrink-0 bg-black/40 border-white/15 text-white"
                    aria-label="Tipo de documento"
                  >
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
                {/* El ícono vive DENTRO del campo del número (left-3 == el
                    pl-9 del input): jamás se monta sobre la letra del
                    selector «V Venezolano / E Extranjero / P Pasaporte». */}
                <div className="relative flex-1 min-w-0">
                  <Input
                    id="documento"
                    required
                    // Pasaporte/otro llevan letras: teclado alfanumérico;
                    // cédula V/E conserva el teclado numérico en móvil
                    inputMode={
                      docType === "PASAPORTE" || docType === "OTRO"
                        ? "text"
                        : "numeric"
                    }
                    placeholder={placeholderDocumento(docType)}
                    value={cedula}
                    onChange={(e) => handleCedulaChange(e.target.value)}
                    className="bg-black/40 border-white/15 text-white placeholder:text-white/30 pl-9"
                  />
                  <IdCard className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/40" />
                </div>
              </div>
              <p className="text-white/35 text-[11px]">
                V cédula venezolana · E extranjería · P pasaporte: tu historial
                VBR se vincula con cualquiera de ellos.
              </p>
              {runnerPreview && (
                <div className="flex items-start gap-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3 text-xs text-emerald-300 mt-2">
                  <BadgeCheck className="size-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>¡Historial encontrado!</strong> Tu ficha{" "}
                    {runnerPreview.nombres} {runnerPreview.apellidos} se vinculará
                    automáticamente: inscripciones, dorsales y datos personales se
                    desplegarán al instante en Mi Perfil.
                  </span>
                </div>
              )}
              {!runnerPreview && cedula.trim().length >= 4 && (
                <div className="flex items-start gap-2 bg-white/5 border border-white/10 rounded-lg p-3 text-xs text-white/60 mt-2">
                  <Info className="size-4 shrink-0 mt-0.5" />
                  <span>
                    Tu cuenta se creará sin historial. Cuando el organizador cargue
                    tus datos (o completes tu ficha en Mi Perfil) se vinculará
                    automáticamente.
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-white/80 text-sm">
                Correo electrónico *
              </Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-white/40" />
                <Input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="tucorreo@ejemplo.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9 bg-black/40 border-white/15 text-white placeholder:text-white/30"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-white/80 text-sm">
                  Contraseña *
                </Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-white/40" />
                  <Input
                    id="password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="Mínimo 6 caracteres"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-9 bg-black/40 border-white/15 text-white placeholder:text-white/30"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm" className="text-white/80 text-sm">
                  Confirmar *
                </Label>
                <Input
                  id="confirm"
                  type="password"
                  required
                  autoComplete="new-password"
                  placeholder="Repite la clave"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="bg-black/40 border-white/15 text-white placeholder:text-white/30"
                />
              </div>
            </div>

            {/* Verificación humana OBLIGATORIA (Cloudflare Turnstile):
                el servidor rechaza cualquier registro sin token válido */}
            <TurnstileWidget
              ref={captchaRef}
              onToken={setCaptchaToken}
              action="registrarse"
            />

            <Button
              type="submit"
              disabled={loading}
              className="w-full gradient-primary text-white border-0 h-11 text-base"
            >
              {loading ? (
                <VbrLoader className="size-4" />
              ) : (
                <>
                  Crear mi cuenta
                  <UserPlus className="size-4 ml-1" />
                </>
              )}
            </Button>
          </form>

          {/* O CONTINÚA CON: acceso sin contraseña + Google + Términos/Privacidad */}
          <ContinueWithBlock redirect={redirect} />

          <div className="mt-6 text-center text-sm">
            <p className="text-white/60">
              ¿Ya tienes cuenta?{" "}
              <Link
                href={`/iniciar-sesion${
                  redirect !== "/mi-perfil" ? `?redirect=${encodeURIComponent(redirect)}` : ""
                }`}
                className="text-red-400 hover:text-red-300 font-semibold"
              >
                Inicia sesión
              </Link>
            </p>
          </div>
        </div>

        <p className="text-center text-xs text-white/40 mt-6 flex items-center justify-center gap-1.5">
          <ShieldCheck className="size-3.5" />
          Usamos tu documento de identidad solo para vincular tu historial deportivo
        </p>
      </div>
    </main>
  );
}

export default function RegistrarsePage() {
  return (
    <div className="min-h-screen flex flex-col bg-zinc-950">
      <Header />
      <Suspense
        fallback={
          <main className="flex-1 flex items-center justify-center pt-24">
            <VbrLoader className="size-8 text-red-500" />
          </main>
        }
      >
        <RegistrarseForm />
      </Suspense>
      <Footer />
      <WhatsAppButton />
    </div>
  );
}
