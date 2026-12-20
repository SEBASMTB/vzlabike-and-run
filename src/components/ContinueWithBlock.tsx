"use client";

/**
 * Bloque «O CONTINÚA CON» de acceso/registro (VBR).
 *
 * Contiene:
 *  1. «Iniciar sesión sin contraseña» — envía al correo un enlace que
 *     inicia la sesión al abrirlo (15 min). Con Turnstile obligatorio
 *     (el endpoint rechaza sin token válido en producción) y cooldown
 *     de 60 s entre envíos.
 *  2. «Continuar con Google» — OAuth del sitio. El botón aparece cuando
 *     NEXT_PUBLIC_GOOGLE_CLIENT_ID está horneado en el build (igual que
 *     TurnstileWidget con su site key); sin variables el flujo nativo
 *     sigue intacto.
 *  3. Enlaces a Términos de Servicio y Política de Privacidad.
 *
 * Tema oscuro (páginas /iniciar-sesion y /registrarse son zinc-950).
 */

import { useEffect, useRef, useState } from "react";
import { KeyRound, Send, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VbrLoader } from "@/components/VbrLoader";
import {
  TurnstileWidget,
  TURNSTILE_ENABLED_CLIENT,
  type TurnstileWidgetHandle,
} from "@/components/TurnstileWidget";

/** Client id público horneado en build (el client id NO es secreto). */
const GOOGLE_CLIENT_ID_PUBLIC =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";
export const GOOGLE_ENABLED_UI = Boolean(GOOGLE_CLIENT_ID_PUBLIC);

function GoogleIcon() {
  // «G» oficial de Google (4 colores, paths públicos del brand kit)
  return (
    <svg className="size-4 mr-1.5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
      />
      <path
        fill="#FF3D00"
        d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571.001-.001.002-.001.003-.002l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
      />
    </svg>
  );
}

interface ContinueWithBlockProps {
  /** Destino interno tras el acceso (validado en el servidor) */
  redirect: string;
  /** Correo ya escrito en el formulario (se pre-carga en el panel) */
  defaultEmail?: string;
}

export function ContinueWithBlock({
  redirect,
  defaultEmail = "",
}: ContinueWithBlockProps) {
  // ── Panel «Iniciar sesión sin contraseña» ──
  const [showMagic, setShowMagic] = useState(false);
  const [magicEmail, setMagicEmail] = useState(defaultEmail);
  const [magicMsg, setMagicMsg] = useState("");
  const [magicError, setMagicError] = useState(false);
  const [magicLoading, setMagicLoading] = useState(false);
  const [magicCooldown, setMagicCooldown] = useState(0);
  const [magicToken, setMagicToken] = useState("");
  const magicCaptchaRef = useRef<TurnstileWidgetHandle | null>(null);

  // Pre-carga el correo del formulario principal cuando cambia
  useEffect(() => {
    if (defaultEmail) setMagicEmail(defaultEmail);
  }, [defaultEmail]);

  // Cuenta atrás 60 s entre enlaces enviados
  useEffect(() => {
    if (magicCooldown <= 0) return;
    const t = setInterval(() => {
      setMagicCooldown((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [magicCooldown]);

  const handleMagicSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMagicMsg("");
    setMagicError(false);
    const correo = magicEmail.trim().toLowerCase();
    if (!correo.includes("@")) {
      setMagicError(true);
      setMagicMsg("Escribe tu correo electrónico para recibir el enlace.");
      return;
    }
    if (TURNSTILE_ENABLED_CLIENT && !magicToken.trim()) {
      setMagicError(true);
      setMagicMsg(
        "Completa la verificación humana («No soy un robot») e intenta de nuevo."
      );
      return;
    }
    setMagicLoading(true);
    try {
      const res = await fetch("/api/auth/acceso-sin-contrasena", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: correo, captchaToken: magicToken }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMagicError(true);
        setMagicMsg(data?.error || "No pudimos enviar el enlace. Intenta de nuevo.");
        return;
      }
      setMagicMsg(
        data?.message ||
          "Si tu correo está registrado, te enviamos un enlace para entrar sin contraseña (revisa spam). Expira en 15 minutos."
      );
      setMagicCooldown(60);
    } catch {
      setMagicError(true);
      setMagicMsg("Error de conexión. Intenta de nuevo.");
    } finally {
      // Token de un solo uso: consumido en cada intento
      magicCaptchaRef.current?.reset();
      setMagicLoading(false);
    }
  };

  const googleHref = `/api/auth/google/inicio${
    redirect && redirect !== "/" ? `?redirect=${encodeURIComponent(redirect)}` : ""
  }`;

  return (
    <div className="mt-6">
      {/* Separador */}
      <div className="flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-white/10" />
        <span className="text-[11px] font-semibold tracking-wider text-white/45 uppercase">
          O continúa con
        </span>
        <span className="h-px flex-1 bg-white/10" />
      </div>

      <div className="mt-4 space-y-3">
        {/* 1. Acceso sin contraseña */}
        <Button
          type="button"
          variant="outline"
          onClick={() => setShowMagic((v) => !v)}
          className="w-full h-11 bg-white/5 hover:bg-white/10 text-white border-white/15"
        >
          <KeyRound className="size-4 mr-1.5" />
          Iniciar sesión sin contraseña
        </Button>

        {showMagic && (
          <form
            onSubmit={handleMagicSubmit}
            className="bg-white/5 border border-white/10 rounded-xl p-4 space-y-3"
          >
            <p className="text-xs text-white/60 leading-relaxed">
              Te enviamos un enlace a tu correo: ábrelo y quedas dentro, sin
              contraseña. Expira en 15 minutos.
            </p>
            <Input
              type="email"
              required
              inputMode="email"
              autoComplete="email"
              placeholder="tucorreo@ejemplo.com"
              value={magicEmail}
              onChange={(e) => setMagicEmail(e.target.value)}
              className="bg-black/40 border-white/15 text-white placeholder:text-white/30 h-10"
            />
            <TurnstileWidget
              ref={magicCaptchaRef}
              onToken={setMagicToken}
              action="acceso-sin-contrasena"
              className="mt-1"
            />
            {magicMsg && (
              <p
                className={`text-xs leading-relaxed ${
                  magicError ? "text-red-400" : "text-white/70"
                }`}
              >
                {magicMsg}
              </p>
            )}
            <Button
              type="submit"
              disabled={magicLoading || magicCooldown > 0}
              className="w-full h-10 bg-white/10 hover:bg-white/15 text-white border border-white/15"
            >
              {magicLoading ? (
                <VbrLoader className="size-4" />
              ) : (
                <>
                  <Send className="size-4 mr-1.5" />
                  {magicCooldown > 0
                    ? `Enviar enlace (espera ${magicCooldown}s)`
                    : "Enviar enlace de acceso"}
                </>
              )}
            </Button>
          </form>
        )}

        {/* 2. Continuar con Google (visible cuando el client id está en el build) */}
        {GOOGLE_ENABLED_UI && (
          <Button
            type="button"
            variant="outline"
            asChild
            className="w-full h-11 bg-white text-zinc-900 hover:bg-white/90 border-white font-medium"
          >
            <a href={googleHref}>
              <GoogleIcon />
              Continuar con Google
            </a>
          </Button>
        )}
      </div>

      {/* 3. Términos y Privacidad */}
      <p className="mt-4 text-[11px] text-white/45 text-center leading-relaxed flex items-start justify-center gap-1">
        <ShieldCheck className="size-3.5 shrink-0 mt-0.5" />
        <span>
          Al continuar aceptas los{" "}
          <a
            href="/terminos"
            className="underline hover:text-white/70"
            target="_blank"
            rel="noreferrer"
          >
            Términos de Servicio
          </a>{" "}
          y la{" "}
          <a
            href="/privacidad"
            className="underline hover:text-white/70"
            target="_blank"
            rel="noreferrer"
          >
            Política de Privacidad
          </a>{" "}
          de Venezuela Bike and Run.
        </span>
      </p>
    </div>
  );
}
