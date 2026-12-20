"use client";

/**
 * /verificar-correo?token=…
 *
 * Destino del enlace «Confirmar mi cuenta» del correo de registro.
 * Consuma el token vía GET /api/auth/verificar-correo y muestra el
 * resultado: confirmado (CTA a Iniciar sesión) o error claro con guía
 * (enlace inválido / usado / expirado → iniciar sesión para pedir otro).
 */

import { useState, Suspense, useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { CheckCircle2, AlertCircle, LogIn } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";

function VerificarCorreoForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [estado, setEstado] = useState<"verificando" | "ok" | "error">(
    "verificando"
  );
  const [mensaje, setMensaje] = useState("");
  const [nombre, setNombre] = useState("");

  // El efecto corre UNA sola vez por token (React 18 StrictMode monta dos
  // veces en dev: el ref evita consumir el token dos veces — es de un solo uso)
  const consumido = useRef(false);

  useEffect(() => {
    if (consumido.current) return;
    consumido.current = true;

    if (!token) {
      setEstado("error");
      setMensaje(
        "El enlace de confirmación llegó sin datos. Inicia sesión con tu correo y contraseña: si tu cuenta sigue sin confirmar, te ofreceremos enviarte un enlace nuevo."
      );
      return;
    }

    fetch(`/api/auth/verificar-correo?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.ok) {
          setNombre(data?.nombre || "");
          setEstado("ok");
          return;
        }
        setEstado("error");
        setMensaje(
          data?.error ||
            "El enlace de confirmación no es válido. Inicia sesión con tu correo y contraseña: si tu cuenta sigue sin confirmar, te ofreceremos enviarte un enlace nuevo."
        );
      })
      .catch(() => {
        setEstado("error");
        setMensaje("Error de conexión. Vuelve a abrir el enlace del correo.");
      });
  }, [token]);

  if (estado === "verificando") {
    return (
      <main className="flex-1 pt-24 pb-16 px-4">
        <div className="max-w-md mx-auto">
          <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6 md:p-8 text-center">
            <VbrLoader className="size-10 text-red-500 mx-auto mb-4" />
            <h1 className="text-xl font-bold text-white mb-2">
              Confirmando tu correo…
            </h1>
            <p className="text-white/60 text-sm">
              Un momento, estamos activando tu cuenta.
            </p>
          </div>
        </div>
      </main>
    );
  }

  if (estado === "ok") {
    return (
      <main className="flex-1 pt-24 pb-16 px-4">
        <div className="max-w-md mx-auto">
          <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6 md:p-8 text-center">
            <CheckCircle2 className="size-12 text-emerald-400 mx-auto mb-4" />
            <h1 className="text-xl md:text-2xl font-bold text-white mb-2">
              ¡Correo confirmado!
            </h1>
            <p className="text-white/60 text-sm mb-6">
              {nombre ? `${nombre}, t` : "T"}u cuenta ya está activa. Ya puedes
              iniciar sesión y entrar a tu historial, ficha personal e
              inscripciones.
            </p>
            <Link
              href="/iniciar-sesion"
              className="inline-flex items-center justify-center w-full bg-red-500 hover:bg-red-400 text-white font-semibold rounded-lg px-4 py-2.5 text-sm transition-colors"
            >
              <LogIn className="size-4 mr-1.5" />
              Iniciar sesión
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 pt-24 pb-16 px-4">
      <div className="max-w-md mx-auto">
        <div className="bg-zinc-900 border border-white/10 rounded-2xl p-6 md:p-8 text-center">
          <AlertCircle className="size-12 text-amber-400 mx-auto mb-4" />
          <h1 className="text-xl font-bold text-white mb-2">
            No pudimos confirmar tu correo
          </h1>
          <p className="text-white/60 text-sm mb-6">{mensaje}</p>
          <Link
            href="/iniciar-sesion"
            className="inline-flex items-center justify-center w-full bg-red-500 hover:bg-red-400 text-white font-semibold rounded-lg px-4 py-2.5 text-sm transition-colors"
          >
            <LogIn className="size-4 mr-1.5" />
            Ir a iniciar sesión
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function VerificarCorreoPage() {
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
        <VerificarCorreoForm />
      </Suspense>
      <Footer />
      <WhatsAppButton />
    </div>
  );
}
