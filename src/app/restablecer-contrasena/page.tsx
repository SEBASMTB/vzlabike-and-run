"use client";

import { useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { Lock, AlertCircle, CheckCircle2, ShieldAlert } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";

function RestablecerContrasenaForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [okMessage, setOkMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const sinToken = !token;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setOkMessage("");

    if (password.length < 6) {
      setError("La contraseña debe tener al menos 6 caracteres");
      return;
    }
    if (password !== confirm) {
      setError("Las contraseñas no coinciden");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/restablecer-contrasena", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "No pudimos restablecer la contraseña");
        return;
      }
      setOkMessage(data?.message || "Contraseña actualizada.");
      setPassword("");
      setConfirm("");
    } catch {
      setError("Error de conexión. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  // Enlace sin token / token vacío → guía al usuario a pedir uno nuevo
  if (sinToken && !okMessage) {
    return (
      <main className="flex-1 pt-24 pb-16 px-4">
        <div className="max-w-md mx-auto">
          <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6 md:p-8 text-center">
            <ShieldAlert className="size-12 text-amber-400 mx-auto mb-4" />
            <h1 className="text-xl font-bold text-white mb-2">Enlace incompleto</h1>
            <p className="text-white/60 text-sm mb-6">
              Este enlace llegó sin los datos de recuperación. Solicita uno nuevo
              desde «¿Olvidaste tu contraseña?».
            </p>
            <Link
              href="/olvidar-contrasena"
              className="inline-block w-full bg-red-500 hover:bg-red-400 text-white font-semibold rounded-lg px-4 py-2.5 text-sm transition-colors"
            >
              Solicitar nuevo enlace
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 pt-24 pb-16 px-4">
      <div className="max-w-md mx-auto">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center size-14 rounded-2xl gradient-primary mb-4">
            <Lock className="size-7 text-white" />
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-white">
            Nueva contraseña
          </h1>
          <p className="text-white/60 text-sm mt-2">
            Crea tu nueva contraseña para volver a entrar a tu cuenta
          </p>
        </div>

        <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6 md:p-8">
          {error && (
            <div className="mb-4 flex items-start gap-2 bg-red-500/10 border border-red-500/30 rounded-lg p-3 text-sm text-red-400">
              <AlertCircle className="size-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {okMessage && (
            <div className="mb-4 flex items-start gap-2 bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3 text-sm text-emerald-300">
              <CheckCircle2 className="size-4 shrink-0 mt-0.5" />
              <span>{okMessage}</span>
            </div>
          )}

          {!okMessage && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-white/80 text-sm">
                  Nueva contraseña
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
                  Confirmar contraseña
                </Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-white/40" />
                  <Input
                    id="confirm"
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="Repite la contraseña"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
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
                  "Guardar nueva contraseña"
                )}
              </Button>
            </form>
          )}

          <div className="mt-6 text-center text-sm">
            {okMessage ? (
              <Link
                href="/iniciar-sesion"
                className="inline-block w-full bg-red-500 hover:bg-red-400 text-white font-semibold rounded-lg px-4 py-2.5 transition-colors"
              >
                Ir a iniciar sesión
              </Link>
            ) : (
              <p className="text-white/60">
                ¿El enlace expiró?{" "}
                <Link
                  href="/olvidar-contrasena"
                  className="text-red-400 hover:text-red-300 font-semibold"
                >
                  Solicita otro
                </Link>
              </p>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

export default function RestablecerContrasenaPage() {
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
        <RestablecerContrasenaForm />
      </Suspense>
      <Footer />
      <WhatsAppButton />
    </div>
  );
}
