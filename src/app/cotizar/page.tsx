"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Bike,
  Check,
  CheckCircle2,
  Cpu,
  FileText,
  Flag,
  Footprints,
  Handshake,
  Mountain,
  PhoneCall,
  Repeat,
  Route,
  Send,
  Timer,
  Trees,
  Waves,
  ArrowRightLeft,
  MonitorPlay,
  Hash,
  Video,
  Globe,
  CalendarDays,
  MapPin,
  MessageSquare,
  User,
  Phone,
  Mail,
  Loader2,
  TimerReset,
  Building2,
  Factory,
} from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import {
  TurnstileWidget,
  type TurnstileWidgetHandle,
} from "@/components/TurnstileWidget";

/**
 * «COTIZA TU EVENTO» — wizard público estilo Race Result (ruta /cotizar).
 *
 * 4 pasos: Modalidad → Recorrido → Volumen y Extras → Datos del organizador.
 * NO calcula montos automáticos (evita errores): al enviar guarda la
 * solicitud en BD (tabla QuoteRequest, asunto «cotiza-evento») para la
 * alerta del panel /admin/cotizaciones y entrega el enlace de WhatsApp con
 * los datos pre-cargados para cotizar formalmente.
 *
 * BLINDAJE: página NUEVA e independiente — no toca inscripciones, eventos ni
 * ningún flujo existente.
 */

// ── Catálogos del wizard (claves estables = whitelist del endpoint) ──

const MODALIDADES = [
  { value: "running", label: "Running / Calle", icon: Footprints, desc: "10K, 21K, maratón, cimas" },
  { value: "mtb", label: "MTB (Montaña)", icon: Mountain, desc: "Rutas de montaña y cicloexcursión" },
  { value: "ruta", label: "Ciclismo de Ruta", icon: Bike, desc: "Circuitos y rutas pavimentadas" },
  { value: "triatlon", label: "Triatlón / Duatlón", icon: Waves, desc: "Natación, transición y pie" },
  { value: "trail", label: "Trail / Trekking", icon: Trees, desc: "Montaña, senderismo y vertical" },
] as const;

const RECORRIDOS = [
  {
    value: "circuito",
    label: "Circuito",
    icon: Repeat,
    desc: "Salida y meta en el mismo punto — una sola alfombra de cronometraje.",
  },
  {
    value: "punto-a-punto",
    label: "Punto a punto",
    icon: ArrowRightLeft,
    desc: "Salida ≠ meta — requiere doble equipo (dos alfombras y staff).",
  },
] as const;

const VOLUMENES = [
  { value: "menos-200", label: "Menos de 200" },
  { value: "200-500", label: "200 – 500" },
  { value: "500-1000", label: "500 – 1000" },
  { value: "mas-1000", label: "+1000" },
] as const;

const CHIPS = [
  {
    value: "retornables",
    label: "Retornables",
    desc: "El equipo los recoge en meta — costo por alquiler.",
  },
  {
    value: "desechables",
    label: "Desechables",
    desc: "El atleta se los lleva — ideales para grandes volúmenes.",
  },
] as const;

const EXTRAS = [
  { value: "inscripcion-web", label: "Inscripción web", icon: Globe, desc: "Plataforma de registro y pagos" },
  { value: "pantalla-led", label: "Pantalla LED en vivo", icon: MonitorPlay, desc: "Tiempos en la meta al segundo" },
  { value: "dorsales-personalizados", label: "Dorsales personalizados", icon: Hash, desc: "Con logo y diseño del evento" },
  { value: "video-meta", label: "Video de meta", icon: Video, desc: "Clip de llegada por atleta" },
] as const;

/** Opciones rápidas del formulario final (checkboxes) — claves estables =
    whitelist del endpoint (lo desconocido se filtra server-side). */
const OPCIONES_RAPIDAS = [
  { value: "alquilar-cronometraje", label: "Quiero alquilar/contratar el servicio de cronometraje", icon: Handshake },
  { value: "llamenme", label: "Por favor llámenme", icon: PhoneCall },
  { value: "propuesta-detallada", label: "Enviar propuesta detallada", icon: FileText },
] as const;

/** ── Pre-marcado desde /soluciones ──
    La página /soluciones enlaza aquí con ?modalidad=<valor> (tarjetas de
    ejemplos de eventos) o ?interes=<valor> (tarjetas de suministros). Los
    valores válidos son SOLO los del whitelist de /api/cotizar: la
    modalidad se pre-selecciona y el interés se refleja en la nota del
    organizador (llega al panel, al correo y al WhatsApp por el mismo
    camino de siempre) — cero campos nuevos en el payload. */
const NOTA_INTERES: Record<string, string> = {
  medallas:
    "Interés en suministros: Medallas metálicas personalizadas (llegué desde /soluciones).",
  trofeos:
    "Interés en suministros: Trofeos personalizados / impresión 3D (llegué desde /soluciones).",
  dorsales:
    "Interés en suministros: Dorsales — Banner 8 mm, tela tipo paracaídas o Tyvek (llegué desde /soluciones).",
  franelas:
    "Interés en suministros: Franelas running en tela Dri-Fit (llegué desde /soluciones).",
};

const ETIQUETA_INTERES: Record<string, string> = {
  medallas: "Medallas metálicas",
  trofeos: "Trofeos",
  dorsales: "Dorsales",
  franelas: "Franelas running",
};

/** Puntos de control intermedios (selector del paso 2 cuando se activa el
    checkbox acumulable de splits) — salida y meta van SIEMPRE. */
const PUNTOS_CONTROL = ["1", "2", "3", "4", "5+"] as const;

/** Cantidad numérica de intermedios según el selector («5+» cuenta como 5). */
function puntosControlNum(puntosControl: string): number {
  if (puntosControl === "5+") return 5;
  const n = Number.parseInt(puntosControl, 10);
  return Number.isNaN(n) ? 0 : Math.min(Math.max(n, 1), 5);
}

/** Etiqueta pluralizada: «1» → "1 intermedio"; «2»/«5+» → "2 intermedios". */
function etiquetaIntermedios(puntosControl: string): string {
  return `${puntosControl} intermedio${puntosControl === "1" ? "" : "s"}`;
}

/** Chip recomendado según la disciplina y SU COLOCACIÓN REAL de operación:
    zapato en calle/trail (NUNCA pegado al dorsal), placa de PVC en
    ciclismo ruta/MTB, tobillo en triatlón — nombres del catálogo real de
    equipamiento de la web (TAG Multisport / TAG Road-MTB / Shoe Tag). */
const CHIP_RECOMENDADO: Record<string, { tipo: "retornables" | "desechables"; detalle: string }> = {
  running: { tipo: "desechables", detalle: "chip desechable en el zapato (Shoe Tag), nunca pegado al dorsal — cero logística en meta" },
  trail: { tipo: "desechables", detalle: "chip desechable en el zapato — resiste lodo y lluvia" },
  ruta: { tipo: "retornables", detalle: "chip pegado a una placa de PVC (retornable) — lectura precisa a alta velocidad" },
  mtb: { tipo: "retornables", detalle: "chip pegado detrás de una placa de PVC (retornable) — aguanta lodo y lavadas" },
  triatlon: { tipo: "retornables", detalle: "TAG Multisport de tobillo (retornable) — resiste la natación y cruza la transición" },
};

/** Puntos de cronometraje estimados: salida + meta (+ intermedios SOLO si
    el organizador activó el checkbox de splits — acumulable en ambos
    recorridos) y la alfombra de transición en Triatlón / Duatlón. */
function totalPuntos(
  modalidad: string,
  recorrido: string,
  puntosControl: string,
  conSplits: boolean,
): number {
  const base = recorrido === "circuito" ? 1 : 2;
  const total = base + (conSplits ? puntosControlNum(puntosControl) : 0);
  return modalidad === "triatlon" ? total + 1 : total;
}

const PASOS = ["Modalidad", "Recorrido", "Volumen y extras", "Tus datos"] as const;

interface WizardState {
  modalidad: string;
  recorrido: string;
  /** Checkbox acumulable del paso 2: intermedios con CUALQUIER recorrido. */
  splits: boolean;
  puntosControl: string;
  volumen: string;
  chips: string;
  extras: string[];
  organizador: string;
  clubEmpresa: string;
  whatsapp: string;
  correo: string;
  fechaTentativa: string;
  ciudadEstado: string;
  notas: string;
  opciones: string[];
}

const WHATSAPP_NUMBER = "584120162685";

export default function CotizarPage() {
  const [paso, setPaso] = useState(0);
  const [w, setW] = useState<WizardState>({
    modalidad: "",
    recorrido: "",
    splits: false,
    puntosControl: "2",
    volumen: "",
    chips: "",
    extras: [],
    organizador: "",
    clubEmpresa: "",
    whatsapp: "",
    correo: "",
    fechaTentativa: "",
    ciudadEstado: "",
    notas: "",
    opciones: [],
  });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [exito, setExito] = useState<{ waLink: string } | null>(null);
  const captchaRef = useRef<TurnstileWidgetHandle | null>(null);
  const [captchaToken, setCaptchaToken] = useState("");

  /** Interés pre-marcado desde /soluciones (?interes=medallas|trofeos|
      dorsales|franelas) — solo para la vista; el interés viaja al panel,
      correo y WhatsApp dentro de `notas` (cero campos nuevos en el API). */
  const [interesInicial, setInteresInicial] = useState("");
  const premarcaRef = useRef(false);

  useEffect(() => {
    if (premarcaRef.current) return;
    premarcaRef.current = true;
    try {
      const qs = new URLSearchParams(window.location.search);
      const interesQS = qs.get("interes") || "";
      const modalidadQS = qs.get("modalidad") || "";
      const interesValido = interesQS in NOTA_INTERES ? interesQS : "";
      const modalidadValida =
        MODALIDADES.find((m) => m.value === modalidadQS)?.value || "";
      if (!interesValido && !modalidadValida) return;
      setW((prev) => {
        const yaMarcado = prev.notas.startsWith("Interés en suministros:");
        const extras =
          interesValido === "dorsales" &&
          !prev.extras.includes("dorsales-personalizados")
            ? [...prev.extras, "dorsales-personalizados"]
            : prev.extras;
        return {
          ...prev,
          modalidad: modalidadValida || prev.modalidad,
          extras,
          notas:
            interesValido && !yaMarcado
              ? NOTA_INTERES[interesValido]
              : prev.notas,
        };
      });
      if (interesValido) setInteresInicial(interesValido);
    } catch {
      // Un query param inválido jamás debe romper el wizard.
    }
  }, []);

  const set = (patch: Partial<WizardState>) =>
    setW((prev) => ({ ...prev, ...patch }));

  const modalidadElegida = MODALIDADES.find((m) => m.value === w.modalidad);
  const recorridoElegido = RECORRIDOS.find((r) => r.value === w.recorrido);
  const volumenElegido = VOLUMENES.find((v) => v.value === w.volumen);
  const chipsElegido = CHIPS.find((c) => c.value === w.chips);

  /** Valida el paso actual antes de avanzar (misma regla que el servidor). */
  const puedeAvanzar = useMemo(() => {
    if (paso === 0) return Boolean(w.modalidad);
    if (paso === 1) return Boolean(w.recorrido);
    if (paso === 2) return Boolean(w.volumen && w.chips);
    return true;
  }, [paso, w.modalidad, w.recorrido, w.volumen, w.chips]);

  const toggleExtra = (value: string) =>
    setW((prev) => ({
      ...prev,
      extras: prev.extras.includes(value)
        ? prev.extras.filter((e) => e !== value)
        : [...prev.extras, value],
    }));

  const toggleOpcion = (value: string) =>
    setW((prev) => ({
      ...prev,
      opciones: prev.opciones.includes(value)
        ? prev.opciones.filter((o) => o !== value)
        : [...prev.opciones, value],
    }));

  /** Los intermedios SOLO cuentan cuando el checkbox de splits está activo
      (el endpoint ignora la cantidad si el checkbox no viene). */
  const totalPuntosEstimado = totalPuntos(
    w.modalidad,
    w.recorrido,
    w.puntosControl,
    w.splits,
  );
  const chipRecomendado = CHIP_RECOMENDADO[w.modalidad];

  const enviar = async () => {
    setError("");
    setEnviando(true);
    try {
      const res = await fetch("/api/cotizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...w, captchaToken }),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(result?.error || "No pudimos enviar tu cotización.");
        captchaRef.current?.reset();
        setCaptchaToken("");
        setEnviando(false);
        return;
      }
      setExito({ waLink: result.waLink });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError("Error de conexión. Intenta de nuevo en unos minutos.");
    } finally {
      setEnviando(false);
    }
  };

  // ── Pantalla de éxito: solicitud guardada + WhatsApp pre-cargado ──
  if (exito) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Header />
        <main className="flex-1 py-16 px-4 sm:px-6">
          <div className="max-w-2xl mx-auto">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border border-green-200 bg-green-50/70 p-8 text-center shadow-sm"
            >
              <CheckCircle2 className="size-14 text-green-600 mx-auto mb-4" />
              <h1 className="text-2xl sm:text-3xl font-bold text-foreground mb-3">
                ¡Solicitud recibida!
              </h1>
              <p className="text-muted-foreground mb-2 leading-relaxed">
                Tu cotización quedó registrada en nuestro sistema. Nuestro
                equipo la revisará y te contactará con la propuesta formal —
                <strong className="text-foreground"> sin montos automáticos</strong>,
                cada evento se cotiza a la medida.
              </p>
              <a
                href={exito.waLink}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] px-7 py-3.5 font-semibold text-white transition-all hover:brightness-105 hover:shadow-lg"
              >
                <Send className="size-4" />
                Enviar resumen por WhatsApp
              </a>
              <p className="text-xs text-muted-foreground mt-3">
                El enlace abre WhatsApp con todos los datos de tu evento ya
                cargados.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <button
                  onClick={() => {
                    setExito(null);
                    setPaso(0);
                    setW({
                      modalidad: "",
                      recorrido: "",
                      splits: false,
                      puntosControl: "2",
                      volumen: "",
                      chips: "",
                      extras: [],
                      organizador: "",
                      clubEmpresa: "",
                      whatsapp: "",
                      correo: "",
                      fechaTentativa: "",
                      ciudadEstado: "",
                      notas: "",
                      opciones: [],
                    });
                  }}
                  className="rounded-xl border border-gray-200 bg-white px-5 py-2.5 text-sm font-medium text-foreground hover:bg-gray-50 transition-colors"
                >
                  Cotizar otro evento
                </button>
                <Link
                  href="/"
                  className="rounded-xl border border-gray-200 bg-white px-5 py-2.5 text-sm font-medium text-foreground hover:bg-gray-50 transition-colors"
                >
                  Volver al inicio
                </Link>
              </div>
            </motion.div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1 py-12 md:py-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-5xl mx-auto">
          {/* Encabezado */}
          <div className="text-center mb-10">
            <div className="inline-flex items-center gap-2 rounded-full bg-red-50 border border-red-200 px-4 py-1.5 mb-4">
              <Timer className="size-3.5 text-red-600" />
              <span className="text-xs font-semibold tracking-wide text-red-600 uppercase">
                Cotiza tu evento
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-foreground leading-tight">
              Arma tu presupuesto en{" "}
              <span className="text-gradient">4 pasos</span>
            </h1>
            <p className="text-muted-foreground mt-4 max-w-2xl mx-auto leading-relaxed">
              Cuéntanos cómo es tu evento y recibirá una propuesta formal a la
              medida. Sin montos automáticos ni sorpresas: cada cotización la
              revisa nuestro equipo.
            </p>
          </div>

          {/* Aviso de interés pre-marcado desde /soluciones — el interés viaja
              dentro de «Detalles extra» (notas del organizador) y de los
              extras marcados, por el mismo camino de siempre del API. */}
          {interesInicial && (
            <div className="mb-8 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5">
              <Factory className="size-5 text-amber-600 shrink-0 mt-0.5" />
              <p className="text-sm text-amber-900 leading-relaxed">
                <strong>Interés pre-marcado:</strong>{" "}
                {ETIQUETA_INTERES[interesInicial]} — lo verás en «Detalles
                extra» del paso 4 y puedes ajustarlo ahí antes de enviar.
              </p>
            </div>
          )}

          {/* Barra de progreso */}
          <div className="mb-8">
            <div className="flex items-center justify-between">
              {PASOS.map((nombre, i) => {
                const hecho = i < paso;
                const activo = i === paso;
                return (
                  <div key={nombre} className="flex flex-col items-center gap-1.5 flex-1">
                    <div
                      className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 sm:px-3 sm:py-1.5 text-xs font-semibold transition-all ${
                        activo
                          ? "bg-red-600 text-white shadow-md shadow-red-500/25"
                          : hecho
                            ? "bg-green-100 text-green-700"
                            : "bg-gray-100 text-gray-400"
                      }`}
                    >
                      {hecho ? <Check className="size-3.5" /> : <span>{i + 1}</span>}
                      <span className="hidden sm:inline">{nombre}</span>
                      <span className="sm:hidden">{nombre.split(" ")[0]}</span>
                    </div>
                    {i < PASOS.length - 1 && (
                      <div
                        className={`h-1 w-full max-w-[90px] rounded-full ${
                          hecho ? "bg-green-400" : "bg-gray-200"
                        }`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid lg:grid-cols-[1fr_320px] gap-8 items-start">
            {/* Contenido del paso */}
            <div className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-8 shadow-sm">
              {/* PASO 1 — Modalidad */}
              {paso === 0 && (
                <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }}>
                  <h2 className="text-xl font-bold text-foreground mb-1.5 flex items-center gap-2">
                    <Footprints className="size-5 text-red-500" />
                    ¿Qué modalidad es tu evento?
                  </h2>
                  <p className="text-sm text-muted-foreground mb-6">
                    Cronometramos las 5 disciplinas sobre alfombras azules de
                    cronometraje.
                  </p>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {MODALIDADES.map((m) => (
                      <button
                        key={m.value}
                        onClick={() => set({ modalidad: m.value })}
                        className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all ${
                          w.modalidad === m.value
                            ? "border-red-400 bg-red-50/60 ring-2 ring-red-500/30"
                            : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                        }`}
                      >
                        <div
                          className={`shrink-0 w-10 h-10 rounded-lg flex items-center justify-center ${
                            w.modalidad === m.value
                              ? "gradient-primary"
                              : "bg-gray-100"
                          }`}
                        >
                          <m.icon className={`size-5 ${w.modalidad === m.value ? "text-white" : "text-gray-500"}`} />
                        </div>
                        <div>
                          <p className="font-semibold text-foreground text-sm">{m.label}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{m.desc}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* PASO 2 — Recorrido */}
              {paso === 1 && (
                <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }}>
                  <h2 className="text-xl font-bold text-foreground mb-1.5 flex items-center gap-2">
                    <Route className="size-5 text-red-500" />
                    ¿Cómo es el recorrido?
                  </h2>
                  <p className="text-sm text-muted-foreground mb-6">
                    La forma del recorrido define cuántas alfombras de
                    cronometraje y cuánto staff necesita tu evento.
                  </p>
                  <div className="space-y-3">
                    {RECORRIDOS.map((r) => (
                      <button
                        key={r.value}
                        onClick={() => set({ recorrido: r.value })}
                        className={`flex items-start gap-3 rounded-xl border p-4 text-left transition-all w-full ${
                          w.recorrido === r.value
                            ? "border-red-400 bg-red-50/60 ring-2 ring-red-500/30"
                            : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                        }`}
                      >
                        <div
                          className={`shrink-0 w-10 h-10 rounded-lg flex items-center justify-center ${
                            w.recorrido === r.value ? "gradient-primary" : "bg-gray-100"
                          }`}
                        >
                          <r.icon className={`size-5 ${w.recorrido === r.value ? "text-white" : "text-gray-500"}`} />
                        </div>
                        <div>
                          <p className="font-semibold text-foreground text-sm">{r.label}</p>
                          <p className="text-xs text-muted-foreground mt-0.5">{r.desc}</p>
                        </div>
                      </button>
                    ))}
                  </div>

                  {/* Checkbox acumulable de splits: funciona con CUALQUIER
                      recorrido (Circuito o Punto a punto) — define el estimado
                      de alfombras/puntos de la tarjeta de configuración
                      recomendada del paso 4. */}
                  <button
                    type="button"
                    onClick={() => set({ splits: !w.splits })}
                    aria-pressed={w.splits}
                    className={`mt-4 flex items-start gap-3 rounded-xl border p-4 text-left transition-all w-full ${
                      w.splits
                        ? "border-blue-400 bg-blue-50/60 ring-2 ring-blue-500/30"
                        : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    <span
                      className={`shrink-0 w-6 h-6 rounded-md border flex items-center justify-center mt-0.5 transition-all ${
                        w.splits
                          ? "bg-blue-600 border-blue-600"
                          : "bg-white border-gray-300"
                      }`}
                    >
                      {w.splits && <Check className="size-4 text-white" />}
                    </span>
                    <div>
                      <p className="font-semibold text-foreground text-sm">
                        Incluir puntos de control intermedios (splits)
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Tiempos parciales por atleta en cada punto — se suman a
                        salida y meta, sin importar la forma del recorrido.
                      </p>
                    </div>
                  </button>

                  {/* Selector de cantidad de intermedios (solo con el checkbox
                      activo) — salida y meta van SIEMPRE. */}
                  {w.splits && (
                    <div className="mt-5 rounded-xl border border-blue-200 bg-blue-50/60 p-4">
                      <p className="text-sm font-semibold text-foreground mb-1">
                        ¿Cuántos puntos de control intermedios?
                      </p>
                      <p className="text-xs text-muted-foreground mb-3">
                        Además de salida y meta — cada uno reporta parciales en
                        vivo. Puedes ajustarlo más tarde con nuestro equipo.
                      </p>
                      <div className="grid grid-cols-5 gap-2 max-w-[300px]">
                        {PUNTOS_CONTROL.map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => set({ puntosControl: n })}
                            className={`rounded-lg border px-3 py-2.5 text-sm font-bold transition-all ${
                              w.puntosControl === n
                                ? "border-blue-400 bg-blue-600 text-white ring-2 ring-blue-500/30"
                                : "border-gray-200 bg-white text-foreground hover:border-blue-300"
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </motion.div>
              )}

              {/* PASO 3 — Volumen y extras */}
              {paso === 2 && (
                <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }}>
                  <h2 className="text-xl font-bold text-foreground mb-1.5 flex items-center gap-2">
                    <TimerReset className="size-5 text-red-500" />
                    Volumen y extras
                  </h2>
                  <p className="text-sm text-muted-foreground mb-6">
                    El tamaño del evento y los servicios adicionales.
                  </p>

                  <p className="text-sm font-semibold text-foreground mb-2">
                    Cantidad estimada de atletas
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-6">
                    {VOLUMENES.map((v) => (
                      <button
                        key={v.value}
                        onClick={() => set({ volumen: v.value })}
                        className={`rounded-xl border px-3 py-3 text-sm font-semibold transition-all ${
                          w.volumen === v.value
                            ? "border-red-400 bg-red-50/60 text-red-700 ring-2 ring-red-500/30"
                            : "border-gray-200 text-foreground hover:border-gray-300 hover:bg-gray-50"
                        }`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>

                  <p className="text-sm font-semibold text-foreground mb-2">
                    Chips de cronometraje
                  </p>
                  <div className="grid sm:grid-cols-2 gap-3 mb-6">
                    {CHIPS.map((c) => (
                      <button
                        key={c.value}
                        onClick={() => set({ chips: c.value })}
                        className={`rounded-xl border p-3.5 text-left transition-all ${
                          w.chips === c.value
                            ? "border-red-400 bg-red-50/60 ring-2 ring-red-500/30"
                            : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                        }`}
                      >
                        <p className="font-semibold text-foreground text-sm">{c.label}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{c.desc}</p>
                      </button>
                    ))}
                  </div>

                  <p className="text-sm font-semibold text-foreground mb-2">
                    Extras (opcional — elige los que necesites)
                  </p>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {EXTRAS.map((e) => {
                      const on = w.extras.includes(e.value);
                      return (
                        <button
                          key={e.value}
                          onClick={() => toggleExtra(e.value)}
                          className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all ${
                            on
                              ? "border-red-400 bg-red-50/60 ring-2 ring-red-500/30"
                              : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                          }`}
                        >
                          <div
                            className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center ${
                              on ? "gradient-primary" : "bg-gray-100"
                            }`}
                          >
                            <e.icon className={`size-4 ${on ? "text-white" : "text-gray-500"}`} />
                          </div>
                          <div className="flex-1">
                            <p className="font-semibold text-foreground text-sm">{e.label}</p>
                            <p className="text-[11px] text-muted-foreground">{e.desc}</p>
                          </div>
                          {on && <Check className="size-4 text-red-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}

              {/* PASO 4 — Configuración recomendada + Datos del organizador */}
              {paso === 3 && (
                <motion.div initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }}>
                  {/* ── CONFIGURACIÓN RECOMENDADA (estilo configurador Race
                      Result): pills con todo lo elegido + nota corta con el
                      equipamiento real — alfombras azules IPICO Sport, puntos
                      estimados y chip recomendado por disciplina. ── */}
                  <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-5 sm:p-6 mb-7">
                    <div className="flex items-start gap-2 mb-1">
                      <Cpu className="size-5 text-blue-700 shrink-0 mt-0.5" />
                      <h3 className="font-bold text-foreground text-base sm:text-lg leading-snug">
                        Esta es la configuración ideal recomendada para tu
                        evento
                      </h3>
                    </div>
                    <p className="text-xs text-muted-foreground mb-4">
                      Nuestro equipamiento real estimado según lo que
                      seleccionaste — la propuesta formal se ajusta a la
                      medida.
                    </p>

                    {/* Pills: todo lo que el usuario seleccionó */}
                    <div className="flex flex-wrap gap-2 mb-4">
                      {modalidadElegida && (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-600 text-white px-3 py-1 text-xs font-bold">
                          <modalidadElegida.icon className="size-3.5" />
                          {modalidadElegida.label}
                        </span>
                      )}
                      {volumenElegido && (
                        <span className="inline-flex items-center rounded-full border border-gray-300 bg-white px-3 py-1 text-xs font-semibold text-foreground">
                          {volumenElegido.label} atletas
                        </span>
                      )}
                      {recorridoElegido && (
                        <span className="inline-flex items-center rounded-full border border-gray-300 bg-white px-3 py-1 text-xs font-semibold text-foreground">
                          {recorridoElegido.label}
                          {w.splits ? ` · ${etiquetaIntermedios(w.puntosControl)}` : ""}
                        </span>
                      )}
                      <span className="inline-flex items-center rounded-full bg-blue-600 text-white px-3 py-1 text-xs font-bold">
                        ≈ {totalPuntosEstimado} {totalPuntosEstimado === 1 ? "punto" : "puntos"} de lectura
                      </span>
                      {chipsElegido && (
                        <span className="inline-flex items-center rounded-full border border-gray-300 bg-white px-3 py-1 text-xs font-semibold text-foreground">
                          {chipsElegido.label}
                        </span>
                      )}
                      {w.extras.map((e) => (
                        <span
                          key={e}
                          className="inline-flex items-center rounded-full border border-gray-300 bg-white px-3 py-1 text-xs font-semibold text-foreground"
                        >
                          {EXTRAS.find((x) => x.value === e)?.label}
                        </span>
                      ))}
                      {!w.extras.length && (
                        <span className="inline-flex items-center rounded-full border border-dashed border-gray-300 bg-white px-3 py-1 text-xs font-medium text-gray-400">
                          Sin extras
                        </span>
                      )}
                    </div>

                    {/* Nota corta con el equipamiento real */}
                    <ul className="space-y-2 text-sm text-foreground/90">
                      <li className="flex gap-2">
                        <Check className="size-4 text-blue-700 shrink-0 mt-0.5" />
                        <span>
                          <strong>Alfombras azules de cronometraje</strong> en
                          salida y meta
                          {w.splits && <> + {etiquetaIntermedios(w.puntosControl)}</>}
                          {w.recorrido === "circuito" &&
                            " (un punto dual cubre salida = meta y el conteo de vueltas)"}
                          {w.recorrido === "punto-a-punto" &&
                            " — doble equipo: alfombra y staff en salida y en meta"}
                          {" "}
                          — <strong>≈ {totalPuntosEstimado} {totalPuntosEstimado === 1 ? "punto" : "puntos"} de cronometraje</strong>.
                        </span>
                      </li>
                      {chipRecomendado && (
                        <li className="flex gap-2">
                          <Check className="size-4 text-blue-700 shrink-0 mt-0.5" />
                          <span>
                            <strong>Chip recomendado:</strong>{" "}
                            {chipRecomendado.detalle}.
                          </span>
                        </li>
                      )}
                      {chipRecomendado && chipsElegido && chipsElegido.value !== chipRecomendado.tipo && (
                        <li className="flex gap-2">
                          <Check className="size-4 text-blue-700 shrink-0 mt-0.5" />
                          <span>
                            Seleccionaste <strong>{chipsElegido.label}</strong>
                            {" "}
                            — ambas opciones se leen con las alfombras azules;
                            lo afinamos contigo en la propuesta.
                          </span>
                        </li>
                      )}
                      {w.modalidad === "triatlon" && (
                        <li className="flex gap-2">
                          <Check className="size-4 text-blue-700 shrink-0 mt-0.5" />
                          <span>
                            <strong>Zona de transición:</strong> alfombra
                            adicional en la entrada/salida para el paso T1/T2.
                          </span>
                        </li>
                      )}
                      {volumenElegido && (
                        <li className="flex gap-2">
                          <Check className="size-4 text-blue-700 shrink-0 mt-0.5" />
                          <span>
                            <strong>Operación:</strong> un lector dedicado por
                            punto con respaldo, y chips{" "}
                            {chipsElegido?.label.toLowerCase()} suficientes para{" "}
                            {volumenElegido.label.toLowerCase()} atletas +
                            reserva del equipo.
                          </span>
                        </li>
                      )}
                    </ul>
                    <p className="text-[11px] text-muted-foreground mt-4">
                      Sin montos automáticos: la cotización final la prepara
                      nuestro equipo con esta base.
                    </p>
                  </div>

                  <h2 className="text-xl font-bold text-foreground mb-1.5 flex items-center gap-2">
                    <User className="size-5 text-red-500" />
                    Tus datos
                  </h2>
                  <p className="text-sm text-muted-foreground mb-6">
                    Para enviarte la propuesta formal y coordinar los detalles.
                  </p>

                  {/* Opciones rápidas de contacto (checkboxes) */}
                  <div className="mb-6">
                    <p className="text-sm font-semibold text-foreground mb-2">
                      ¿Cómo quieres que te atendamos?
                    </p>
                    <div className="grid sm:grid-cols-3 gap-2">
                      {OPCIONES_RAPIDAS.map((o) => {
                        const on = w.opciones.includes(o.value);
                        return (
                          <button
                            key={o.value}
                            type="button"
                            onClick={() => toggleOpcion(o.value)}
                            className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition-all ${
                              on
                                ? "border-red-400 bg-red-50/60 ring-2 ring-red-500/30"
                                : "border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                            }`}
                          >
                            <div
                              className={`shrink-0 w-8 h-8 rounded-lg flex items-center justify-center ${
                                on ? "gradient-primary" : "bg-gray-100"
                              }`}
                            >
                              <o.icon className={`size-4 ${on ? "text-white" : "text-gray-500"}`} />
                            </div>
                            <div className="flex-1">
                              <p className="font-semibold text-foreground text-xs leading-snug">
                                {o.label}
                              </p>
                            </div>
                            {on && <Check className="size-4 text-red-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-sm font-medium text-foreground mb-1.5 block">
                        Nombre del organizador <span className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <User className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-gray-400" />
                        <input
                          value={w.organizador}
                          onChange={(e) => set({ organizador: e.target.value })}
                          placeholder="Ej. Juan Pérez"
                          className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-3 text-sm text-foreground outline-none transition-all focus:border-red-400 focus:ring-2 focus:ring-red-500/20"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-foreground mb-1.5 block">
                        Club / empresa (opcional)
                      </label>
                      <div className="relative">
                        <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-gray-400" />
                        <input
                          value={w.clubEmpresa}
                          onChange={(e) => set({ clubEmpresa: e.target.value })}
                          placeholder="Ej. Club Deportivo Los Andes"
                          className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-3 text-sm text-foreground outline-none transition-all focus:border-red-400 focus:ring-2 focus:ring-red-500/20"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-foreground mb-1.5 block">
                        WhatsApp <span className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <Phone className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-gray-400" />
                        <input
                          value={w.whatsapp}
                          onChange={(e) => set({ whatsapp: e.target.value })}
                          inputMode="tel"
                          placeholder="+58 412 0000000"
                          className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-3 text-sm text-foreground outline-none transition-all focus:border-red-400 focus:ring-2 focus:ring-red-500/20"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-foreground mb-1.5 block">
                        Correo <span className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-gray-400" />
                        <input
                          value={w.correo}
                          onChange={(e) => set({ correo: e.target.value })}
                          type="email"
                          placeholder="tucorreo@ejemplo.com"
                          className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-3 text-sm text-foreground outline-none transition-all focus:border-red-400 focus:ring-2 focus:ring-red-500/20"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-foreground mb-1.5 block">
                        Fecha tentativa <span className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <CalendarDays className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-gray-400 pointer-events-none" />
                        <input
                          value={w.fechaTentativa}
                          onChange={(e) => set({ fechaTentativa: e.target.value })}
                          type="date"
                          className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-3 text-sm text-foreground outline-none transition-all focus:border-red-400 focus:ring-2 focus:ring-red-500/20"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-foreground mb-1.5 block">
                        Ciudad / estado del evento <span className="text-red-500">*</span>
                      </label>
                      <div className="relative">
                        <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-gray-400" />
                        <input
                          value={w.ciudadEstado}
                          onChange={(e) => set({ ciudadEstado: e.target.value })}
                          placeholder="Ej. Caracas, Miranda"
                          className="w-full rounded-xl border border-gray-200 bg-white pl-10 pr-4 py-3 text-sm text-foreground outline-none transition-all focus:border-red-400 focus:ring-2 focus:ring-red-500/20"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-sm font-medium text-foreground mb-1.5 block">
                        Detalles extra (opcional)
                      </label>
                      <textarea
                        value={w.notas}
                        onChange={(e) => set({ notas: e.target.value })}
                        rows={3}
                        placeholder="Ej. 2 distancias (5K y 21K), categoría infantil, expectativa de público…"
                        className="w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-foreground outline-none transition-all focus:border-red-400 focus:ring-2 focus:ring-red-500/20 resize-none"
                      />
                    </div>
                  </div>

                  {/* ── Verificación humana (Cloudflare Turnstile) ──
                      Igual que el formulario de contacto: obligatoria en
                      producción; sin clave (dev/E2E) el widget no se monta. */}
                  <div className="mt-5">
                    <TurnstileWidget
                      ref={captchaRef}
                      onToken={setCaptchaToken}
                      action="cotizar"
                      theme="light"
                      className="rounded-xl border border-gray-200 px-4 py-3"
                    />
                  </div>

                  {error && (
                    <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                      {error}
                    </div>
                  )}
                </motion.div>
              )}

              {/* Navegación del wizard */}
              <div className="mt-8 flex items-center justify-between gap-3">
                <button
                  onClick={() => setPaso((p) => Math.max(0, p - 1))}
                  disabled={paso === 0 || enviando}
                  className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-5 py-2.5 text-sm font-medium text-foreground transition-all hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ArrowLeft className="size-4" />
                  Atrás
                </button>

                {paso < PASOS.length - 1 ? (
                  <button
                    onClick={() => puedeAvanzar && setPaso((p) => p + 1)}
                    disabled={!puedeAvanzar}
                    className="inline-flex items-center gap-2 rounded-xl gradient-primary px-6 py-2.5 text-sm font-semibold text-white transition-all hover:shadow-lg hover:shadow-red-500/25 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Continuar
                    <ArrowRight className="size-4" />
                  </button>
                ) : (
                  <button
                    onClick={enviar}
                    disabled={enviando || !w.organizador || !w.whatsapp || !w.correo || !w.fechaTentativa || !w.ciudadEstado}
                    className="inline-flex items-center gap-2 rounded-xl gradient-primary px-6 py-2.5 text-sm font-semibold text-white transition-all hover:shadow-lg hover:shadow-red-500/25 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {enviando ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Send className="size-4" />
                    )}
                    {enviando ? "Enviando…" : "Enviar solicitud"}
                  </button>
                )}
              </div>
            </div>

            {/* Resumen lateral (sticky en escritorio) */}
            <aside className="rounded-2xl border border-gray-200 bg-gray-50/80 p-5 lg:sticky lg:top-8">
              <p className="text-xs font-bold tracking-wider uppercase text-gray-500 mb-4">
                Resumen de tu evento
              </p>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Modalidad</span>
                  <span className="font-medium text-foreground text-right">
                    {modalidadElegida?.label || "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Recorrido</span>
                  <span className="font-medium text-foreground text-right">
                    {recorridoElegido?.label || "—"}
                    {w.splits
                      ? ` · ${etiquetaIntermedios(w.puntosControl)}`
                      : ""}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Atletas</span>
                  <span className="font-medium text-foreground text-right">
                    {volumenElegido?.label || "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Chips</span>
                  <span className="font-medium text-foreground text-right">
                    {chipsElegido?.label || "—"}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">Extras</span>
                  <span className="font-medium text-foreground text-right">
                    {w.extras.length
                      ? w.extras
                          .map((e) => EXTRAS.find((x) => x.value === e)?.label)
                          .filter(Boolean)
                          .join(", ")
                      : "Ninguno"}
                  </span>
                </div>
                {interesInicial && (
                  <div className="flex justify-between gap-3">
                    <span className="text-muted-foreground">Interés</span>
                    <span className="font-medium text-amber-700 text-right">
                      {ETIQUETA_INTERES[interesInicial]}
                    </span>
                  </div>
                )}
              </div>
              <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3">
                <p className="text-[11px] leading-relaxed text-amber-800">
                  <strong>No calculamos montos automáticos</strong> — cada
                  evento se cotiza a la medida para darte el precio correcto.
                  Al enviar, tu solicitud llega a nuestro equipo y te damos la
                  propuesta formal por WhatsApp o correo.
                </p>
              </div>
              <a
                href={`https://wa.me/${WHATSAPP_NUMBER}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-[#25D366]/40 bg-[#25D366]/10 px-4 py-2.5 text-sm font-semibold text-[#128C4A] transition-colors hover:bg-[#25D366]/20"
              >
                <MessageSquare className="size-4" />
                ¿Dudas? Escríbenos al WhatsApp
              </a>
            </aside>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
