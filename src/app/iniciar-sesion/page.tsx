"use client";

import { useState, Suspense, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { LogIn, Mail, MailCheck, Send, Lock, AlertCircle, ShieldCheck, KeyRound } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";
import { ContinueWithBlock } from "@/components/ContinueWithBlock";
import {
  TurnstileWidget,
  TURNSTILE_ENABLED_CLIENT,
  type TurnstileWidgetHandle,
} from "@/components/TurnstileWidget";

function IniciarSesionForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  /** Anti open-redirect: solo rutas internas (empiezan con "/" y no "//").
   *  Sin destino explícito el usuario aterriza en el PORTAL PRINCIPAL (la
   *  home con el encabezado de 25 años): desde la cabecera siempre tiene
   *  a la mano Mi Perfil y Mis Inscripciones. Si venía de un evento u otra
   *  página (?redirect=), el retorno exacto se respeta igual que antes. */
  const safeRedirect = (raw: string | null): string => {
    if (raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("://")) {
      return raw;
    }
    return "/";
  };
  const redirect = safeRedirect(searchParams.get("redirect"));

  // Avisos de retorno de los accesos alternativos: el enlace «sin
  // contraseña» (?magic=) y Google (?google=) aterrizan aquí con el
  // resultado en la URL — se muestran como aviso en el panel principal.
  const magicStatus = searchParams.get("magic");
  const googleStatus = searchParams.get("google");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // ── Cuenta pendiente de confirmar el correo (403 needsVerification) ──
  // El login está bloqueado hasta pulsar «Confirmar mi cuenta»: mostramos
  // un aviso ámbar con botón «Reenviar enlace» (en vez del error rojo).
  const [needsVerification, setNeedsVerification] = useState(false);
  const [resendMsg, setResendMsg] = useState("");
  const [resendLoading, setResendLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  // ── Cuenta IMPORTADA sin contraseña (403 needsActivation) ──
  // La cuenta la creó el organizador (importador Excel/CSV): en vez del error
  // «contraseña incorrecta», un aviso azul con botón para enviar el enlace de
  // activación al correo (o a la cédula escrita) y crear su contraseña.
  const [needsActivation, setNeedsActivation] = useState(false);
  const [activationMsg, setActivationMsg] = useState("");
  const [activationLoading, setActivationLoading] = useState(false);
  // Verificación humana del REENVÍO (Cloudflare Turnstile): el endpoint
  // rechaza todo lo que llegue sin token válido. El widget se muestra junto
  // al botón «Reenviar enlace» y se reinicia tras cada intento (el token es
  // de un solo uso).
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

  // Si ya hay sesión, la página de login no aporta nada: al perfil
  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) router.replace(redirect);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Aviso del resultado del enlace «sin contraseña» o de Google
  useEffect(() => {
    if (magicStatus === "expirado") {
      setError(
        "El enlace de acceso expiró o ya no es válido: pide uno nuevo con «Iniciar sesión sin contraseña» (duran 15 minutos)."
      );
    } else if (magicStatus === "bloqueada") {
      setError(
        "Tu cuenta está temporalmente restringida por el organizador y no puede iniciar sesión. Si crees que es un error, contáctanos por WhatsApp o con el equipo del evento para revisarla y desbloquearla."
      );
    } else if (googleStatus === "expirado") {
      setError(
        "La sesión de Google tardó demasiado o ya se usó: vuelve a pulsar «Continuar con Google»."
      );
    } else if (googleStatus === "bloqueada") {
      setError(
        "Tu cuenta está temporalmente restringida por el organizador y no puede iniciar sesión. Si crees que es un error, contáctanos por WhatsApp o con el equipo del evento para revisarla y desbloquearla."
      );
    } else if (googleStatus === "error") {
      setError(
        "No pudimos completar el acceso con Google. Intenta de nuevo o entra con tu correo y contraseña."
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setNeedsVerification(false);
    setNeedsActivation(false);
    setActivationMsg("");
    setResendMsg("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/iniciar-sesion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Cuenta sin confirmar: aviso especial + Reenviar enlace
        if (data?.needsVerification) {
          setNeedsVerification(true);
          setLoading(false);
          return;
        }
        // Cuenta importada SIN CONTRASEÑA: aviso especial + activación
        if (data?.needsActivation) {
          setNeedsActivation(true);
          setError("");
          setLoading(false);
          return;
        }
        setError(data?.error || "No pudimos iniciar sesión");
        setLoading(false);
        return;
      }
      // Volver exactamente a donde el usuario iba (ej. la inscripción del evento)
      router.push(redirect);
    } catch {
      setError("Error de conexión. Intenta de nuevo.");
      setLoading(false);
    }
  };

  /** Enviar el enlace de ACTIVACIÓN (crear contraseña) para una cuenta
   *  importada sin contraseña. Acepta correo o cédula (lo escrito en el
   *  campo de acceso) y responde de forma genérica (anti-enumeración). */
  const handleActivation = async () => {
    const id = email.trim();
    if (!id) {
      setActivationMsg("Escribe tu correo o cédula arriba y vuelve a intentarlo.");
      return;
    }
    setActivationLoading(true);
    setActivationMsg("");
    try {
      const res = await fetch("/api/auth/recuperar-contrasena", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: id }),
      });
      const data = await res.json().catch(() => ({}));
      setActivationMsg(
        data?.message ||
          "Si tu correo o cédula están registrados, te enviamos el enlace para crear tu contraseña (revisa spam). Expira en 1 hora."
      );
    } catch {
      setActivationMsg("Error de conexión. Intenta de nuevo.");
    } finally {
      setActivationLoading(false);
    }
  };

  /** Reenviar el enlace «Confirmar mi cuenta» (60 s de espera entre envíos).
   *  Solo funciona con el correo escrito (el endpoint no acepta cédulas). */
  const handleResend = async () => {
    if (resendCooldown > 0 || resendLoading) return;
    const correo = email.trim();
    if (!correo.includes("@")) {
      setResendMsg(
        "Escribe tu correo electrónico (arriba, en el campo de acceso) y vuelve a pulsar Reenviar enlace."
      );
      return;
    }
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
          email: correo,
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
      // para la siguiente espera.
      resendCaptchaRef.current?.reset();
      setResendLoading(false);
    }
  };

  return (
    <main className="flex-1 pt-24 pb-16 px-4">
      <div className="max-w-md mx-auto">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center size-14 rounded-2xl gradient-primary mb-4">
            <LogIn className="size-7 text-white" />
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-white">
            Iniciar Sesión
          </h1>
          <p className="text-white/60 text-sm mt-2">
            Accede a tu historial, ficha personal e inscripciones
          </p>
        </div>

        <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6 md:p-8">
          {error && (
            <div className="mb-4 flex items-start gap-2 bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-sm text-red-400">
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {needsActivation && (
            <div className="mb-4 border border-blue-500/30 bg-blue-500/10 rounded-lg p-4">
              <div className="flex items-start gap-2 text-sm text-blue-300">
                <KeyRound className="size-4 shrink-0 mt-0.5" />
                <span>
                  Tu cuenta la creó el organizador al confirmar tu inscripción
                  y aún no tiene contraseña. Crea la tuya en un minuto: te
                  enviamos un enlace al correo registrado (o busca en el
                  correo de confirmación del evento el botón «Crear mi
                  contraseña»).
                </span>
              </div>
              {activationMsg && (
                <div className="mt-3 flex items-start gap-2 text-xs text-white/70">
                  <Send className="size-3.5 shrink-0 mt-0.5" />
                  <span>{activationMsg}</span>
                </div>
              )}
              <Button
                type="button"
                onClick={handleActivation}
                disabled={activationLoading}
                className="w-full mt-2 bg-blue-500/20 hover:bg-blue-500/30 text-blue-200 border border-blue-500/40 h-10"
              >
                {activationLoading ? (
                  <VbrLoader className="size-4" />
                ) : (
                  <>
                    <Send className="size-4 mr-1" />
                    Enviar enlace para crear mi contraseña
                  </>
                )}
              </Button>
            </div>
          )}

          {needsVerification && (
            <div className="mb-4 border border-amber-500/30 bg-amber-500/10 rounded-lg p-4">
              <div className="flex items-start gap-2 text-sm text-amber-300">
                <MailCheck className="size-4 shrink-0 mt-0.5" />
                <span>
                  Tu cuenta aún no está confirmada: te enviamos un enlace
                  «Confirmar mi cuenta» a tu correo. Revisa también las carpetas
                  de <strong>spam</strong> o promociones. El enlace dura 24 horas.
                </span>
              </div>
              {resendMsg && (
                <div className="mt-3 flex items-start gap-2 text-xs text-white/70">
                  <Send className="size-3.5 shrink-0 mt-0.5" />
                  <span>{resendMsg}</span>
                </div>
              )}

              {/* Verificación humana obligatoria del reenvío */}
              <TurnstileWidget
                ref={resendCaptchaRef}
                onToken={setResendCaptchaToken}
                action="reenvio-verificacion"
                className="mt-3"
              />

              <Button
                type="button"
                onClick={handleResend}
                disabled={resendLoading || resendCooldown > 0}
                className="w-full mt-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 h-10"
              >
                {resendLoading ? (
                  <VbrLoader className="size-4" />
                ) : (
                  <>
                    <Send className="size-4 mr-1" />
                    {resendCooldown > 0
                      ? `Reenviar enlace (espera ${resendCooldown}s)`
                      : "Reenviar enlace de confirmación"}
                  </>
                )}
              </Button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-white/80 text-sm">
                Correo o cédula
              </Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-white/40" />
                <Input
                  id="email"
                  type="text"
                  required
                  autoComplete="username"
                  placeholder="tucorreo@ejemplo.com o V-12345678"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9 bg-black/40 border-white/15 text-white placeholder:text-white/30"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-white/80 text-sm">
                Contraseña
              </Label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-white/40" />
                <Input
                  id="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="Tu contraseña"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9 bg-black/40 border-white/15 text-white placeholder:text-white/30"
                />
              </div>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full gradient-primary text-white border-0 h-11 text-base"
            >
              {loading ? (
                <VbrLoader className="size-4" />
              ) : (
                <>
                  Iniciar Sesión
                  <LogIn className="size-4 ml-1" />
                </>
              )}
            </Button>
          </form>

          {/* O CONTINÚA CON: acceso sin contraseña + Google + Términos/Privacidad */}
          <ContinueWithBlock redirect={redirect} defaultEmail={email} />

          <div className="mt-6 text-center text-sm space-y-2">
            <p>
              <Link
                href="/olvidar-contrasena"
                className="text-white/60 hover:text-red-300 transition-colors"
              >
                ¿Olvidaste tu contraseña?
              </Link>
            </p>
            <p className="text-white/60">
              ¿No tienes cuenta?{" "}
              <Link
                href={`/registrarse${
                  redirect !== "/mi-perfil" ? `?redirect=${encodeURIComponent(redirect)}` : ""
                }`}
                className="text-red-400 hover:text-red-300 font-semibold"
              >
                Regístrate gratis
              </Link>
            </p>
          </div>
        </div>

        <p className="text-center text-xs text-white/40 mt-6 flex items-center justify-center gap-1.5">
          <ShieldCheck className="size-3.5" />
          Tus datos están protegidos: solo tú puedes ver tu ficha e historial
        </p>
      </div>
    </main>
  );
}

export default function IniciarSesionPage() {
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
        <IniciarSesionForm />
      </Suspense>
      <Footer />
      <WhatsAppButton />
    </div>
  );
}
