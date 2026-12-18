"use client";

import { VbrLoader } from "@/components/VbrLoader";
import { useState, useEffect } from "react";
import { EventDetailPage } from "./EventDetailPage";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { type CategoryOption, parseEventCategories } from "@/lib/categories";

interface EventDetailClientProps {
  slug: string;
}

export function EventDetailClient({ slug }: EventDetailClientProps) {
  const [event, setEvent] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    async function fetchEvent() {
      try {
        const res = await fetch(`/api/events/${slug}`);
        if (!res.ok) {
          setError("Evento no encontrado");
          setLoading(false);
          return;
        }
        const data = await res.json();
        if (!alive) return;
        // OPTIMIZACIÓN MÓVIL: la respuesta principal llega LIGERA (sin
        // imágenes base64 pesadas) y se pinta de inmediato; los campos
        // pesados (franela, premios, archivo de reglamento, mapas) llegan
        // por /media en segundo plano y se fusionan a continuación.
        setEvent({ ...data, _mediaPending: true });
        setLoading(false);
        fetch(`/api/events/${slug}/media`)
          .then((mRes) => (mRes.ok ? mRes.json() : null))
          .then((media) => {
            if (!alive || !media) return;
            setEvent((prev: any) =>
              prev
                ? {
                    ...prev,
                    shirtImage: media.shirtImage || "",
                    prizesImages: media.prizesImages || "[]",
                    rulesFile: media.rulesFile || "",
                    routeMaps: media.routeMaps || "[]",
                    _mediaPending: false,
                  }
                : prev
            );
          })
          .catch(() => {
            if (!alive) return;
            setEvent((prev: any) => (prev ? { ...prev, _mediaPending: false } : prev));
          });
      } catch {
        setError("Error al cargar el evento");
        setLoading(false);
      }
    }
    fetchEvent();
    return () => {
      alive = false;
    };
  }, [slug]);

  // ── Re-sincronización viva de la ventana de inscripción ──
  // Cuando el organizador GUARDA la programación (apertura/cierre/forzado)
  // en el admin, esta página ya abierta debe reflejar el nuevo estado SIN
  // recargar manualmente: al volver a la pestaña (visibilitychange/focus)
  // se vuelve a leer el evento y EventDetailPage re-evalúa la ventana con
  // los datos frescos (su intervalo de 60 s compara en hora Venezuela).
  useEffect(() => {
    let alive = true;
    async function resync() {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      try {
        const res = await fetch(`/api/events/${slug}`, { cache: "no-store" });
        if (!res.ok || !alive) return;
        const data = await res.json();
        if (!alive) return;
        setEvent((prev: any) => {
          if (!prev) return data;
          // Misma identidad si nada relevante cambió (evita re-render inútil)
          const same =
            prev.registrationOpensAt === data.registrationOpensAt &&
            prev.registrationClosesAt === data.registrationClosesAt &&
            prev.registrationForceOpen === data.registrationForceOpen &&
            prev.registrationCount === data.registrationCount &&
            prev.maxParticipants === data.maxParticipants &&
            prev.status === data.status;
          // La respuesta principal llega sin media (optimización móvil): si
          // algo cambió, se reemplaza conservando la media ya cargada.
          if (same) return prev;
          return {
            ...data,
            // Conserva el contenido pesado ya fusionado (media anterior)
            shirtImage: prev._mediaPending ? "" : prev.shirtImage ?? "",
            prizesImages: prev._mediaPending ? "[]" : prev.prizesImages ?? "[]",
            rulesFile: prev._mediaPending ? "" : prev.rulesFile ?? "",
            routeMaps: prev._mediaPending ? "[]" : prev.routeMaps ?? "[]",
            _mediaPending: prev._mediaPending ?? false,
          };
        });
      } catch {
        // Silencioso: el estado actual sigue siendo válido hasta el próximo sync
      }
    }
    const onVisible = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        resync();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-white">
        <Header />
        <main className="flex-1 pt-20 flex items-center justify-center">
          <VbrLoader className="size-8 text-red-500" />
        </main>
        <Footer />
        <WhatsAppButton />
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="min-h-screen flex flex-col bg-white">
        <Header />
        <main className="flex-1 pt-20 flex items-center justify-center">
          <div className="text-center">
            <p className="text-xl font-semibold text-foreground mb-2">
              {error || "Evento no encontrado"}
            </p>
            <a href="/eventos" className="text-red-600 hover:text-red-700 text-sm font-medium">
              Ver todos los eventos →
            </a>
          </div>
        </main>
        <Footer />
        <WhatsAppButton />
      </div>
    );
  }

  let categories: CategoryOption[] = [];
  if (event.categories && event.categories.trim()) {
    categories = parseEventCategories(event.categories, event.sportType || "running");
  }

  // El API del evento expone registrationCount (inscritos reales en BD);
  // fallback a _count.registrations y finalmente 0 si no viene.
  const registrationCount =
    typeof event.registrationCount === "number"
      ? event.registrationCount
      : typeof event._count?.registrations === "number"
        ? event._count.registrations
        : 0;

  return (
    <EventDetailPage
      event={{ ...event, registrationCount }}
      categories={categories}
    />
  );
}
