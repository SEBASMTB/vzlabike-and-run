"use client";

import { useState, useEffect, useRef } from "react";
import { RegistrationWizard } from "@/components/registration/RegistrationWizard";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { evaluateRegistrationWindow, type RegistrationWindowInfo } from "@/lib/registration-window";
import { CalendarClock, CalendarX } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";

interface InscribirseClientProps {
  slug: string;
}

/** Ficha del Runner vinculado a la sesión (respuesta de /api/auth/me) */
interface RunnerProfile {
  cedula: string;
  nombres: string;
  apellidos: string;
  fechaNacimiento: string;
  genero: string;
  email: string | null;
  telefono: string | null;
  estado: string | null;
  ciudad: string | null;
  team: string | null;
  tallaFranela: string | null;
  grupoSanguineo?: string | null;
  alergiasCondiciones?: string | null;
  contactoEmergenciaNombre: string | null;
  contactoEmergenciaTelefono: string | null;
  contactoEmergenciaParentesco: string | null;
}

export function InscribirseClient({ slug }: InscribirseClientProps) {
  const [event, setEvent] = useState<any>(null);
  const [categories, setCategories] = useState<any[]>([]);
  const [distances, setDistances] = useState<any[]>([]);
  // Regla de cálculo de la edad de competencia del evento
  // ('calendar_year' = año calendario — por defecto — | 'event_day' = edad
  // exacta al día de la carrera). Llega en la respuesta de /categories; si
  // esa carga falla se usa el del propio evento (campo ageCalcMode).
  const [ageCalcMode, setAgeCalcMode] = useState<string>("");
  const [sessionRunner, setSessionRunner] = useState<RunnerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [windowInfo, setWindowInfo] = useState<RegistrationWindowInfo | null>(null);
  // ── Cupos agotados (bloqueo por cupo lleno o cierre manual del organizador) ──
  // manual = interruptor «Cupos agotados» activo; imageSrc = imagen configurada
  // por el evento (cacheable) o null → respaldo por defecto de VBR.
  const [soldOutInfo, setSoldOutInfo] = useState<{
    manual: boolean;
    imageSrc: string;
  } | null>(null);
  // Categorías ya cargadas (para no repetir la llamada al desbloquear la
  // ventana sin recargar) y espejo del aviso de ventana cerrada actual.
  const categoriesLoadedRef = useRef(false);
  const windowInfoRef = useRef<RegistrationWindowInfo | null>(null);
  useEffect(() => {
    windowInfoRef.current = windowInfo;
  }, [windowInfo]);

  // ── Carga de categorías/distancias (compartida por carga inicial y
  //    desbloqueo en vivo; categorías opcionales, fallo silencioso) ──
  async function loadCategories(s: string) {
    if (categoriesLoadedRef.current) return;
    try {
      const catRes = await fetch(`/api/events/${s}/categories`);
      if (!catRes.ok) return;
      const catData = await catRes.json();
      // Respuesta: { categories: [...], distances: [...], ageCalcMode, eventDate, source }
      const list = Array.isArray(catData)
        ? catData
        : Array.isArray(catData?.categories)
          ? catData.categories
          : [];
      setCategories(list);
      // Regla de edad de competencia del evento (año calendario por defecto)
      if (catData?.ageCalcMode) setAgeCalcMode(String(catData.ageCalcMode));
      // Pestañas de distancia con cupos VIVOS y flag "agotada" (vacío
      // = modo clásico sin distancias; el wizard no muestra selector)
      if (Array.isArray(catData?.distances)) setDistances(catData.distances);
      categoriesLoadedRef.current = true;
    } catch {
      // Categories are optional
    }
  }

  useEffect(() => {
    async function fetchData() {
      try {
        // Ficha del atleta con sesión iniciada (para auto-completar todo el
        // formulario). Si no hay sesión, la página ya redirigió al login.
        try {
          const meRes = await fetch("/api/auth/me");
          if (meRes.ok) {
            const me = await meRes.json();
            if (me?.runner) setSessionRunner(me.runner);
          }
        } catch {
          // Sin prellenado si falla: el flujo manual sigue funcionando
        }

        // Fetch event
        const eventRes = await fetch(`/api/events/${slug}`);
        if (!eventRes.ok) {
          setError("Evento no encontrado");
          setLoading(false);
          return;
        }
        const eventData = await eventRes.json();

        if (eventData.status === "cancelled" || eventData.status === "finished") {
          setError("Este evento ya no acepta inscripciones");
          setLoading(false);
          return;
        }

        setEvent(eventData);

        // ── Ventana de inscripción (hora America/Caracas) ──
        // Si la ventana está cerrada (aún no abre / ya cerró) se muestra un
        // aviso claro en lugar del wizard; la API también lo refuerza
        // server-side aunque alguien llame al endpoint directamente.
        const wi = evaluateRegistrationWindow({
          registrationOpensAt: eventData.registrationOpensAt,
          registrationClosesAt: eventData.registrationClosesAt,
          registrationForceOpen: eventData.registrationForceOpen,
        });
        if (!wi.isOpen) {
          setWindowInfo(wi);
          setLoading(false);
          return;
        }

        // ── CUPOS AGOTADOS (cierre por cupo lleno o interruptor manual) ──
        // Mismo criterio anti-sobreventa que el backend: cuentan APROBADAS +
        // PENDIENTES (quotaTaken); rechazadas/eliminadas ya liberaron. Si está
        // lleno o el organizador cerró manualmente, se muestra el aviso con la
        // imagen configurada (o el respaldo de VBR) en lugar del wizard — y la
        // API de inscripción lo refuerza server-side de todas formas.
        const quotaTaken =
          typeof eventData.quotaTaken === "number"
            ? eventData.quotaTaken
            : (eventData.registrationCount ?? 0);
        const manual = eventData.soldOutManual === true || eventData.soldOutManual === 1;
        if (manual || quotaTaken >= (eventData.maxParticipants || 0)) {
          setSoldOutInfo({
            manual,
            imageSrc: `/api/events/${slug}/image?variant=soldout`,
          });
          setLoading(false);
          return;
        }

        // Fetch categories
        await loadCategories(slug);

        setLoading(false);
      } catch {
        setError("Error al cargar el evento");
        setLoading(false);
      }
    }
    fetchData();
  }, [slug]);

  // ── Re-chequeo VIVO de la ventana mientras el aviso "cerrada" está visible ──
  // Cuando el organizador guarda la programación (o marca "Abrir inscripciones
  // ahora") en el admin, este formulario —ya abierto en otra pestaña— pasa a
  // mostrar el wizard SIN recargar manualmente. En hora America/Caracas
  // (UTC-4): la evaluación comparte la misma librería canónica en ambos lados.
  //  - Solo sondea mientras la pantalla cerrada está visible (nada de polling
  //    con el wizard activo: no se interrumpe una inscripción a medio llenar;
  //    el cierre real lo refuerza la API al enviar).
  //  - Se re-chequea al volver a la pestaña (visibilitychange/focus) y cada
  //    60 s mientras la pestaña esté visible.
  useEffect(() => {
    let alive = true;
    async function recheck() {
      if (!alive) return;
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      // Solo cuando el aviso de ventana cerrada está mostrándose
      if (!windowInfoRef.current) return;
      try {
        const res = await fetch(`/api/events/${slug}`, { cache: "no-store" });
        if (!res.ok || !alive) return;
        const ed = await res.json();
        if (!alive) return;
        const wi = evaluateRegistrationWindow({
          registrationOpensAt: ed.registrationOpensAt,
          registrationClosesAt: ed.registrationClosesAt,
          registrationForceOpen: ed.registrationForceOpen,
        });
        if (!alive) return;
        if (wi.isOpen) {
          // Se abrió (guardado del admin o llegó la hora Venezuela): desbloquear
          windowInfoRef.current = null;
          setWindowInfo(null);
          await loadCategories(slug);
        } else {
          // Sigue cerrada: refrescar el mensaje (cuenta atrás, cierre, etc.)
          setWindowInfo(wi);
        }
      } catch {
        // Silencioso: se reintenta en el próximo tick/visibilidad
      }
    }
    const onVisible = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        recheck();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    const t = setInterval(recheck, 60_000);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      clearInterval(t);
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-gray-50">
        <div className="print:hidden">
          <Header />
        </div>
        <main className="flex-1 pt-20 flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <VbrLoader className="size-8 text-red-500" />
            <p className="text-muted-foreground">Cargando formulario de inscripción...</p>
          </div>
        </main>
        <div className="print:hidden">
          <Footer />
          <WhatsAppButton />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex flex-col bg-gray-50">
        <div className="print:hidden">
          <Header />
        </div>
        <main className="flex-1 pt-20 flex items-center justify-center">
          <div className="text-center max-w-md px-4">
            <p className="text-xl font-semibold text-foreground mb-2">{error}</p>
            <a href="/eventos" className="text-red-600 hover:text-red-700 text-sm font-medium">
              Ver todos los eventos →
            </a>
          </div>
        </main>
        <div className="print:hidden">
          <Footer />
          <WhatsAppButton />
        </div>
      </div>
    );
  }

  // ── Ventana de inscripción cerrada (aún no abre / ya cerró) ──
  if (windowInfo && !windowInfo.isOpen) {
    const before = windowInfo.state === "before";
    return (
      <div className="min-h-screen flex flex-col bg-gray-50">
        <div className="print:hidden">
          <Header />
        </div>
        <main className="flex-1 pt-20 flex items-center justify-center">
          <div className="text-center max-w-md px-4">
            <div
              className={
                before
                  ? "inline-flex items-center justify-center size-14 rounded-full bg-amber-100 mb-4"
                  : "inline-flex items-center justify-center size-14 rounded-full bg-red-100 mb-4"
              }
            >
              {before ? (
                <CalendarClock className="size-7 text-amber-600" />
              ) : (
                <CalendarX className="size-7 text-red-600" />
              )}
            </div>
            <p className="text-xl font-semibold text-foreground mb-2">
              {before ? "Inscripciones próximamente" : "Inscripciones cerradas"}
            </p>
            <p className="text-sm text-muted-foreground mb-4">
              {windowInfo.message}
            </p>
            <a href="/eventos" className="text-red-600 hover:text-red-700 text-sm font-medium">
              Ver todos los eventos →
            </a>
          </div>
        </main>
        <div className="print:hidden">
          <Footer />
          <WhatsAppButton />
        </div>
      </div>
    );
  }

  // ── CUPOS AGOTADOS (cupo lleno o cierre manual): aviso con la imagen
  //    configurada por el organizador — o el respaldo por defecto de VBR —
  //    en lugar del wizard. La API de inscripción lo refuerza igualmente. ──
  if (soldOutInfo) {
    return (
      <div className="min-h-screen flex flex-col bg-gray-50">
        <div className="print:hidden">
          <Header />
        </div>
        <main className="flex-1 pt-20 pb-10 flex items-center justify-center">
          <div className="text-center max-w-md px-4 w-full">
            <div className="overflow-hidden rounded-2xl border-2 border-red-300 bg-white shadow-sm mb-5">
              <img
                src={soldOutInfo.imageSrc}
                alt="Cupos agotados"
                className="w-full aspect-[1200/630] object-cover"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (!img.src.endsWith("/cupos-agotados-default.svg")) {
                    img.src = "/cupos-agotados-default.svg";
                  }
                }}
              />
            </div>
            <p className="text-xl font-semibold text-foreground mb-2">
              Cupos agotados
            </p>
            <p className="text-sm text-muted-foreground mb-5">
              {soldOutInfo.manual
                ? "El organizador cerró la inscripción de este evento (cupos agotados). ¡Gracias por tu interés! Nos vemos en el próximo evento."
                : "La inscripción de este evento está cerrada porque se alcanzó el máximo de participantes. ¡Gracias por tu interés! Nos vemos en el próximo evento."}
            </p>
            <a
              href="/eventos"
              className="text-red-600 hover:text-red-700 text-sm font-medium"
            >
              Ver todos los eventos →
            </a>
          </div>
        </main>
        <div className="print:hidden">
          <Footer />
          <WhatsAppButton />
        </div>
      </div>
    );
  }

  if (!event) return null;

  const eventData = {
    id: event.id,
    title: event.title,
    slug: event.slug,
    date: event.date,
    price: event.price,
    // Moneda base del evento (tasa BCV): 'USD' | 'EUR'
    currency: event.currency,
    hasShirt: event.hasShirt,
    hasShirtOption: event.hasShirtOption,
    shirtPrice: event.shirtPrice,
    sportType: event.sportType,
    location: event.location,
    // Maillot/Jersey (Ajuste FIT): selector de talla + guía ilustrada en el Paso 2
    includesJersey: Boolean(event.includesJersey || event.hasJerseyGuide),
    // Cuentas de destino de pago configurables (se muestran solo en el Paso 3)
    paymentAccounts: event.paymentAccounts,
    // Métodos y pasarelas habilitados por el organizador (sección 3 · Datos
    // de pago del panel). SIN esta línea el wizard recibía undefined y
    // mostraba SIEMPRE el catálogo completo de 5 tarjetas aunque el evento
    // aceptara un único método (bug reportado: solo Pago Móvil activo y el
    // público veía las 5). La API pública ya sirve la columna completa.
    paymentMethodsEnabled: event.paymentMethodsEnabled,
    // Tallas de franela/prenda habilitadas POR EVENTO (Módulo 6 · Kit):
    // sin esta línea el wizard recibía undefined y caía al fallback —
    // la API pública ya sirve la columna completa.
    shirtSizesEnabled: event.shirtSizesEnabled,
    // Regla de cálculo de la edad de competencia (Año Calendario por
    // defecto): el wizard la usa para mostrar la edad que rige categorías
    // y bloqueos — la MISMA regla que aplica el backend al registrar.
    ageCalcMode: ageCalcMode || event.ageCalcMode || "calendar_year",
    // Pestañas de distancia (con cupos vivos y "agotada") — del endpoint de
    // categorías (fuente fresca) o del evento como respaldo
    distances: Array.isArray(distances) && distances.length > 0
      ? distances.map((d: any) => ({
          ...d,
          // Flag Discapacidad de la pestaña (Task B): el wizard muestra la
          // casilla solo si la distancia la tiene habilitada
          discapacidad: d.discapacidad === true,
        }))
      : Array.isArray(event.distances)
        ? event.distances
        : [],
  };

  const catList = categories.map((c: any) => ({
    id: c.id || c.value,
    name: c.name || c.label,
    gender: c.gender || "",
    minAge: c.minAge || 0,
    maxAge: c.maxAge || 99,
    price: c.price || event.price || 0,
    // Pestaña de distancia a la que pertenece (null/undefined = general)
    distanceId: c.distanceId ?? null,
    // Categoría Discapacidad de su pestaña (Task B)
    isDiscapacidad: c.isDiscapacidad === true,
    // Modalidad de la fila (INDIVIDUAL | DUPLA) — rige la combinación con
    // el pool de duplas del wizard
    modality: c.modality === "DUPLA" ? "DUPLA" : "INDIVIDUAL",
  }));

  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <div className="print:hidden">
        <Header />
      </div>
      <main className="flex-1 pt-20">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <RegistrationWizard
            event={eventData}
            categories={catList}
            sessionRunner={sessionRunner}
          />
        </div>
      </main>
      <div className="print:hidden">
        <Footer />
        <WhatsAppButton />
      </div>
    </div>
  );
}
