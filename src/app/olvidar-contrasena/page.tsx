"use client";

import { useState, useRef, Suspense } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import {
  TurnstileWidget,
  TURNSTILE_ENABLED_CLIENT,
  type TurnstileWidgetHandle,
} from "@/components/TurnstileWidget";
import { Mail, KeyRound, AlertCircle, MailCheck } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";

function OlvidarContrasenaForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sentMessage, setSentMessage] = useState("");
  const [loading, setLoading] = useState(false);
  // Verificación humana (Cloudflare Turnstile) — mismo estándar que el
  // registro: este formulario ENVÍA correos, así que se blinda contra el
  // abuso automatizado además del rate limit server-side.
  const [captchaToken, setCaptchaToken] = useState("");
  const captchaRef = useRef<TurnstileWidgetHandle | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSentMessage("");
    if (TURNSTILE_ENABLED_CLIENT && !captchaToken.trim()) {
      setError(
        "Completa la verificación humana («No soy un robot») para pedir el enlace."
      );
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/recuperar-contrasena", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, captchaToken }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "No pudimos procesar la solicitud");
        // El token es de un solo uso: widget fresco para el próximo intento
        captchaRef.current?.reset();
        setLoading(false);
        return;
      }
      // Mensaje público idéntico exista o no el correo (anti-enumeración)
      setSentMessage(data?.message || "Solicitud recibida.");
      setEmail("");
      setCaptchaToken("");
      captchaRef.current?.reset();
    } catch {
      setError("Error de conexión. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex-1 pt-24 pb-16 px-4">
      <div className="max-w-md mx-auto">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center size-14 rounded-2xl gradient-primary mb-4">
            <KeyRound className="size-7 text-white" />
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-white">
            ¿Olvidaste tu contraseña?
          </h1>
          <p className="text-white/60 text-sm mt-2">
            Escribe tu correo o tu cédula y te enviamos un enlace para crear
            tu contraseña (también activa cuentas creadas por el organizador)
          </p>
        </div>

        <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6 md:p-8">
          {error && (
            <div className="mb-4 flex items-start gap-2 bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-sm text-red-400">
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {sentMessage && (
            <div className="mb-4 flex items-start gap-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3 text-sm text-emerald-300">
              <MailCheck className="size-4 shrink-0 mt-0.5" />
              <span>{sentMessage}</span>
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
                  inputMode="email"
                  placeholder="tucorreo@ejemplo.com o V-12345678"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9 bg-black/40 border-white/15 text-white placeholder:text-white/30"
                />
              </div>
            </div>

            {/* Verificación humana del envío de correos (mismo estándar que
                el registro): se muestra solo con la site key configurada —
                en desarrollo/E2E sin TURNSTILE el flujo queda igual. */}
            {TURNSTILE_ENABLED_CLIENT && (
              <TurnstileWidget
                ref={captchaRef}
                onToken={setCaptchaToken}
                action="recuperar-contrasena"
              />
            )}

            <Button
              type="submit"
              disabled={loading}
              className="w-full gradient-primary text-white border-0 h-11 text-base"
            >
              {loading ? (
                <VbrLoader className="size-4" />
              ) : (
                <>
                  Enviar enlace de recuperación
                  <Mail className="size-4 ml-1" />
                </>
              )}
            </Button>
          </form>

          <div className="mt-6 text-center text-sm space-y-2">
            <p className="text-white/60">
              ¿Ya recordaste tu contraseña?{" "}
              <Link href="/iniciar-sesion" className="text-red-400 hover:text-red-300 font-semibold">
                Inicia sesión
              </Link>
            </p>
            <p className="text-white/40 text-xs">
              El enlace de recuperación expira en 1 hora y solo puede usarse una vez.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}

export default function OlvidarContrasenaPage() {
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
        <OlvidarContrasenaForm />
      </Suspense>
      <Footer />
      <WhatsAppButton />
    </div>
  );
}
