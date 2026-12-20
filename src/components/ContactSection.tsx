"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod/v4";
import { zodResolver } from "@hookform/resolvers/zod";
import { motion } from "framer-motion";
import { MapPin, Phone, Mail, MessageCircle, Clock, Send, CheckCircle2, AlertTriangle, Facebook, Twitter, Instagram, Info } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SectionHeading } from "./SectionHeading";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/i18n";
import { BanderaVenezuela, BanderaColombia } from "./Banderas";
import {
  TurnstileWidget,
  type TurnstileWidgetHandle,
} from "@/components/TurnstileWidget";
import {
  ASUNTOS_CONTACTO,
  GRUPOS_ASUNTO,
  ASUNTOS_COMERCIALES,
  ASUNTOS_REGLAMENTO,
} from "@/lib/contacto-asuntos";

/** Evento activo para el selector dinámico (asunto «Consulta sobre evento específico»). */
interface EventoActivo {
  slug: string;
  title: string;
  date: string;
  location: string;
}

const contactSchema = z
  .object({
    name: z.string().min(2, "Ingresa tu nombre"),
    email: z.email("Ingresa un email válido"),
    phone: z.string().min(7, "Ingresa un teléfono válido"),
    // ── Selector de asunto (catálogo único contacto-asuntos.ts) ──
    asunto: z.string().min(1, "Selecciona un asunto"),
    // Campos condicionales del evento (SIEMPRE string — defaultValues "" en
    // el formulario; los exigen superRefine/comerciales y el endpoint
    // /api/presupuesto re-valida exactamente lo mismo server-side).
    cedula: z.string().max(40),
    rifEmpresa: z.string().max(120),
    fechaEstimada: z.string().max(40),
    ciudad: z.string().max(80),
    disciplina: z.string().max(60),
    cantidadAtletas: z.string().max(40),
    eventoSlug: z.string().max(200),
    eventoNombre: z.string().max(200),
    message: z.string().min(10, "El mensaje debe tener al menos 10 caracteres"),
  })
  .superRefine((data, ctx) => {
    // Comerciales (cronometraje / organizar evento / infraestructura /
    // corporativos): los 6 datos del evento son OBLIGATORIOS para filtrar
    // cotizaciones serias desde el primer contacto.
    if (ASUNTOS_COMERCIALES.has(data.asunto)) {
      const requeridos: Array<[string, string]> = [
        ["cedula", "Ingresa tu cédula (o la de la persona de contacto)"],
        ["rifEmpresa", "Ingresa el RIF o el nombre de la empresa / club"],
        ["fechaEstimada", "Indica la fecha estimada del evento"],
        ["ciudad", "Indica la ciudad del evento"],
        ["disciplina", "Indica la disciplina (carrera, MTB, triatlón…)"],
        ["cantidadAtletas", "Indica la cantidad estimada de atletas"],
      ];
      for (const [campo, mensaje] of requeridos) {
        const valor = (data as Record<string, unknown>)[campo];
        if (!String(valor ?? "").trim()) {
          ctx.addIssue({ code: "custom", path: [campo], message: mensaje });
        }
      }
    }
    // Consulta sobre evento específico: el selector dinámico es obligatorio.
    if (data.asunto === "consulta-evento" && !data.eventoSlug.trim()) {
      ctx.addIssue({
        code: "custom",
        path: ["eventoSlug"],
        message: "Selecciona el evento de tu consulta",
      });
    }
  });

type ContactForm = z.infer<typeof contactSchema>;

// ── Zonas de operación (columna derecha de Contáctanos) ─────────────────
// Instagram de la marca aliada Active Evolution (perfil oficial confirmado).
const ACTIVE_EVOLUTION_IG_URL = "https://www.instagram.com/activeevolutions";
const COLOMBIA_PHONE_DISPLAY = "+57 350 239 8984";
const COLOMBIA_PHONE_TEL = "tel:+573502398984";

const zonasOperacion = [
  {
    ciudadKey: "contacto.zonaMerida",
    descKey: "contacto.zonaMeridaDesc",
    flag: "ve" as const,
  },
  {
    ciudadKey: "contacto.zonaCaracas",
    descKey: "contacto.zonaCaracasDesc",
    flag: "ve" as const,
  },
  {
    ciudadKey: "contacto.zonaColombia",
    descKey: "contacto.zonaColombiaDesc",
    flag: "co" as const,
  },
];

// Bandera que acompaña a cada sede en la tarjeta Dirección (SVG inline,
// nunca emoji: los emojis de bandera no se renderizan en Windows)
const BANDERA_POR_SEDE: Record<string, "ve" | "co"> = {
  "contacto.sedeMerida": "ve",
  "contacto.sedeCaracas": "ve",
  "contacto.sedeCucuta": "co",
};

const contactInfo = [
  {
    icon: Phone,
    title: "contacto.telefonoTitulo",
    details: ["+58 412-016-2685"],
    action: "tel:+584120162685",
  },
  {
    // Teléfono de la sucursal Colombia (Cúcuta) — contacto adicional
    icon: Phone,
    title: "contacto.telefonoColombiaTitulo",
    details: [COLOMBIA_PHONE_DISPLAY],
    action: COLOMBIA_PHONE_TEL,
  },
  {
    icon: Mail,
    title: "contacto.emailTitulo",
    details: ["info@vzlabikeandrun.com", "soporte@vzlabikeandrun.com"],
    action: "mailto:info@vzlabikeandrun.com",
  },
  {
    icon: MessageCircle,
    title: "contacto.whatsapp",
    details: ["+58 412-016-2685"],
    action: "https://wa.me/584120162685",
  },
  {
    icon: MapPin,
    title: "contacto.direccion",
    // Las 3 sedes de VBR (principal + sucursales), una por línea
    details: [
      "contacto.sedeMerida",
      "contacto.sedeCaracas",
      "contacto.sedeCucuta",
    ],
    action: "#",
  },
  {
    icon: Clock,
    title: "contacto.horario",
    details: ["contacto.horario1", "contacto.horario2"],
    action: "#",
  },
];

export function ContactSection() {
  const { t, lang } = useLanguage();
  const [submitting, setSubmitting] = useState(false);
  const [asunto, setAsunto] = useState("");
  // Confirmación / error VISIBLES del envío real al servidor (persisten hasta
  // que el usuario vuelva a interactuar — el toast solo los refuerza)
  const [sendOk, setSendOk] = useState(false);
  const [sendError, setSendError] = useState("");
  const { toast } = useToast();

  // ── Verificación humana (Cloudflare Turnstile) ──
  // El token es de UN SOLO USO: tras cada envío (éxito o rechazo del
  // servidor) se resetea el widget para generar uno nuevo. En producción el
  // token es OBLIGATORIO (validación server-side); sin clave configurada el
  // widget no se monta y el flujo local/E2E sigue igual que el resto.
  const captchaRef = useRef<TurnstileWidgetHandle | null>(null);
  const [captchaToken, setCaptchaToken] = useState("");

  // ── Selector dinámico de eventos activos (asunto «consulta-evento») ──
  // Carga perezosa: SOLO se consulta /api/events la primera vez que el
  // usuario elige ese asunto; se muestran los NO finalizados (finished=0).
  const [eventos, setEventos] = useState<EventoActivo[]>([]);
  const [eventosEstado, setEventosEstado] = useState<
    "idle" | "loading" | "ready" | "vacio" | "error"
  >("idle");

  useEffect(() => {
    if (asunto !== "consulta-evento") return;
    if (eventosEstado === "loading" || eventosEstado === "ready") return;
    setEventosEstado("loading");
    fetch("/api/events")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("http"))))
      .then((rows: unknown) => {
        const lista = Array.isArray(rows)
          ? (rows as Array<Record<string, unknown>>)
          : [];
        const activos: EventoActivo[] = lista
          .filter((e) => Number(e.finished) === 0)
          .map((e) => ({
            slug: String(e.slug || ""),
            title: String(e.title || ""),
            date: String(e.date || ""),
            location: String(e.location || ""),
          }))
          .filter((e) => e.slug && e.title);
        setEventos(activos);
        setEventosEstado(activos.length > 0 ? "ready" : "vacio");
      })
      .catch(() => setEventosEstado("error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asunto]);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<ContactForm>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      asunto: "",
      cedula: "",
      rifEmpresa: "",
      fechaEstimada: "",
      ciudad: "",
      disciplina: "",
      cantidadAtletas: "",
      eventoSlug: "",
      eventoNombre: "",
      message: "",
    },
  });

  const handleAsuntoChange = useCallback(
    (val: string) => {
      setAsunto(val);
      setValue("asunto", val, { shouldValidate: true });
    },
    [setValue]
  );

  const handleEventoChange = useCallback(
    (slug: string) => {
      const ev = eventos.find((e) => e.slug === slug);
      setValue("eventoSlug", slug, { shouldValidate: true });
      setValue("eventoNombre", ev?.title || "", { shouldValidate: true });
    },
    [eventos, setValue]
  );

  /** Fecha corta del evento en el selector (locale según idioma activo). */
  const fechaCorta = (iso: string) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleDateString(lang === "en" ? "en-US" : "es-VE", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  };

  const FORM_VACIO: ContactForm = {
    name: "",
    email: "",
    phone: "",
    asunto: "",
    cedula: "",
    rifEmpresa: "",
    fechaEstimada: "",
    ciudad: "",
    disciplina: "",
    cantidadAtletas: "",
    eventoSlug: "",
    eventoNombre: "",
    message: "",
  };

  const onSubmit = async (data: ContactForm) => {
    setSubmitting(true);
    setSendError("");
    setSendOk(false);
    try {
      // Envío REAL: el endpoint /api/presupuesto valida el asunto y los
      // campos condicionales, verifica Turnstile (producción), guarda la
      // solicitud en la base de datos y envía el aviso por correo al equipo
      // con el ASUNTO elegido en el título. El 200 garantiza que quedó
      // registrada.
      const res = await fetch("/api/presupuesto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, captchaToken }),
      });
      const result = await res.json().catch(() => ({}));

      if (!res.ok) {
        const msg =
          result?.error || t("contacto.errorEnvio");
        setSendError(msg);
        toast({
          title: t("contacto.errorTitulo"),
          description: msg,
          variant: "destructive",
        });
        // El token de Turnstile es de un solo uso: se resetea para el
        // siguiente intento.
        captchaRef.current?.reset();
        setCaptchaToken("");
        return;
      }

      // Éxito: solicitud registrada en el servidor
      setSendOk(true);
      reset(FORM_VACIO);
      setAsunto("");
      captchaRef.current?.reset();
      setCaptchaToken("");
      toast({
        title: t("contacto.enviadoTitulo"),
        description: t("contacto.enviadoDesc"),
      });
    } catch {
      setSendError(t("contacto.errorConexion"));
      toast({
        title: t("contacto.errorTitulo"),
        description: t("contacto.errorConexion"),
        variant: "destructive",
      });
      captchaRef.current?.reset();
      setCaptchaToken("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="contacto" className="py-20 md:py-28 bg-gray-50/80">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
        <SectionHeading
          title={t("contacto.titulo")}
          subtitle={t("contacto.subtitulo")}
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12">
          {/* Contact Form */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
          >
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="contact-name">{t("contacto.nombre")}</Label>
                  <Input
                    id="contact-name"
                    placeholder={t("contacto.nombrePh")}
                    {...register("name")}
                  />
                  {errors.name && (
                    <p className="text-sm text-destructive">
                      {errors.name.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="contact-email">{t("contacto.email")}</Label>
                  <Input
                    id="contact-email"
                    type="email"
                    placeholder="tu@email.com"
                    {...register("email")}
                  />
                  {errors.email && (
                    <p className="text-sm text-destructive">
                      {errors.email.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="contact-phone">{t("contacto.telefono")}</Label>
                  <Input
                    id="contact-phone"
                    type="tel"
                    placeholder="+58 412-016-2685"
                    {...register("phone")}
                  />
                  {errors.phone && (
                    <p className="text-sm text-destructive">
                      {errors.phone.message}
                    </p>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="contact-asunto">{t("contacto.asuntoLabel")}</Label>
                  <Select
                    value={asunto}
                    onValueChange={handleAsuntoChange}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={t("contacto.asuntoPh")} />
                    </SelectTrigger>
                    <SelectContent>
                      {GRUPOS_ASUNTO.map((grupo) => (
                        <SelectGroup key={grupo.id}>
                          <SelectLabel>
                            {lang === "en" ? grupo.en : grupo.es}
                          </SelectLabel>
                          {ASUNTOS_CONTACTO.filter(
                            (a) => a.grupo === grupo.id
                          ).map((a) => (
                            <SelectItem key={a.value} value={a.value}>
                              {lang === "en" ? a.en : a.es}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                  {errors.asunto && (
                    <p className="text-sm text-destructive">
                      {errors.asunto.message}
                    </p>
                  )}
                </div>
              </div>

              {/* ── Campos condicionales: asuntos COMERCIALES ──
                  Cronometraje / organizar evento / infraestructura /
                  corporativos: los 6 datos del evento son OBLIGATORIOS
                  (cliente y servidor) para filtrar cotizaciones serias. */}
              {ASUNTOS_COMERCIALES.has(asunto) && (
                <>
                  <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    {t("contacto.comercialNota")}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="contact-cedula">{t("contacto.cedula")}</Label>
                      <Input
                        id="contact-cedula"
                        placeholder={t("contacto.cedulaPh")}
                        {...register("cedula")}
                      />
                      {errors.cedula && (
                        <p className="text-sm text-destructive">
                          {errors.cedula.message}
                        </p>
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="contact-rif">{t("contacto.rifEmpresa")}</Label>
                      <Input
                        id="contact-rif"
                        placeholder={t("contacto.rifPh")}
                        {...register("rifEmpresa")}
                      />
                      {errors.rifEmpresa && (
                        <p className="text-sm text-destructive">
                          {errors.rifEmpresa.message}
                        </p>
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="contact-fecha">{t("contacto.fechaEstimada")}</Label>
                      <Input
                        id="contact-fecha"
                        type="date"
                        {...register("fechaEstimada")}
                      />
                      {errors.fechaEstimada && (
                        <p className="text-sm text-destructive">
                          {errors.fechaEstimada.message}
                        </p>
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="contact-ciudad">{t("contacto.ciudad")}</Label>
                      <Input
                        id="contact-ciudad"
                        placeholder={t("contacto.ciudadPh")}
                        {...register("ciudad")}
                      />
                      {errors.ciudad && (
                        <p className="text-sm text-destructive">
                          {errors.ciudad.message}
                        </p>
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="contact-disciplina">{t("contacto.disciplina")}</Label>
                      <Input
                        id="contact-disciplina"
                        placeholder={t("contacto.disciplinaPh")}
                        {...register("disciplina")}
                      />
                      {errors.disciplina && (
                        <p className="text-sm text-destructive">
                          {errors.disciplina.message}
                        </p>
                      )}
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="contact-cantidad">{t("contacto.cantidadAtletas")}</Label>
                      <Input
                        id="contact-cantidad"
                        inputMode="numeric"
                        placeholder={t("contacto.cantidadPh")}
                        {...register("cantidadAtletas")}
                      />
                      {errors.cantidadAtletas && (
                        <p className="text-sm text-destructive">
                          {errors.cantidadAtletas.message}
                        </p>
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* ── Nota informativa del Reglamento vigente ──
                  Reembolso y Resultados/reclamos: regla de no reembolso salvo
                  fuerza mayor + reclamos en meta (20 min, por escrito, $50). */}
              {ASUNTOS_REGLAMENTO.has(asunto) && (
                <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3">
                  <Info className="size-5 text-sky-600 shrink-0 mt-0.5" />
                  <p className="text-sm leading-relaxed text-sky-900">
                    {t("contacto.notaReglamento")}
                  </p>
                </div>
              )}

              {/* ── Selector dinámico de eventos activos ──
                  Asunto «Consulta sobre evento específico»: carga perezosa de
                  /api/events (solo eventos NO finalizados) la primera vez que
                  se elige el asunto. */}
              {asunto === "consulta-evento" && (
                <div className="space-y-2">
                  <Label htmlFor="contact-evento">{t("contacto.eventoConsulta")}</Label>
                  <Select
                    value={watch("eventoSlug") || ""}
                    onValueChange={handleEventoChange}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue
                        placeholder={
                          eventosEstado === "loading"
                            ? t("contacto.eventoCargando")
                            : t("contacto.eventoPh")
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {eventos.map((ev) => (
                        <SelectItem key={ev.slug} value={ev.slug}>
                          {ev.title}
                          {fechaCorta(ev.date) ? ` — ${fechaCorta(ev.date)}` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {eventosEstado === "error" && (
                    <p className="text-sm text-destructive">
                      {t("contacto.eventoError")}
                    </p>
                  )}
                  {eventosEstado === "vacio" && (
                    <p className="text-sm text-amber-700">
                      {t("contacto.eventoVacio")}
                    </p>
                  )}
                  {errors.eventoSlug && (
                    <p className="text-sm text-destructive">
                      {errors.eventoSlug.message}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="contact-message">{t("contacto.mensaje")}</Label>
                <Textarea
                  id="contact-message"
                  placeholder={t("contacto.mensajePh")}
                  className="min-h-[120px]"
                  {...register("message")}
                />
                {errors.message && (
                  <p className="text-sm text-destructive">
                    {errors.message.message}
                  </p>
                )}
              </div>

              {/* ── Verificación humana (Cloudflare Turnstile) ──
                  Obligatoria en producción (el endpoint valida el token
                  server-side). Sin NEXT_PUBLIC_TURNSTILE_SITE_KEY el widget
                  no se monta y el flujo local/E2E sigue funcionando. */}
              <TurnstileWidget
                ref={captchaRef}
                onToken={setCaptchaToken}
                action="contacto"
                theme="dark"
                className="rounded-xl gradient-dark px-4 py-3"
              />

              {/* Confirmación visible: la solicitud quedó registrada en el servidor */}
              {sendOk && (
                <div className="flex items-start gap-3 rounded-xl border border-green-200 bg-green-50 px-4 py-3">
                  <CheckCircle2 className="size-5 text-green-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-green-800">
                      {t("contacto.enviadoTitulo")}
                    </p>
                    <p className="text-sm text-green-700">
                      {t("contacto.enviadoDesc")}
                    </p>
                  </div>
                </div>
              )}

              {/* Error visible: el servidor no pudo registrar la solicitud */}
              {sendError && (
                <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                  <AlertTriangle className="size-5 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-red-800">
                      {t("contacto.errorTitulo")}
                    </p>
                    <p className="text-sm text-red-700">{sendError}</p>
                  </div>
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full gradient-primary text-white border-0"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <VbrLoader className="size-4 mr-2" />
                    {t("contacto.enviando")}
                  </>
                ) : (
                  <>
                    <Send className="size-4 mr-2" />
                    {t("contacto.enviar")}
                  </>
                )}
              </Button>
            </form>
          </motion.div>

          {/* Contact Info */}
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            className="space-y-6"
          >
            {/* Zonas de operación: Mérida (sede principal), Caracas y Colombia */}
            <div className="rounded-2xl gradient-dark px-5 py-5 text-white">
              <p className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-white/80">
                <MapPin className="size-4 text-red-400" />
                {t("contacto.zonasTitulo")}
              </p>
              <div className="mt-4 space-y-4">
                {zonasOperacion.map((zona, i) => (
                  <div key={zona.ciudadKey} className="flex items-start gap-3">
                    <span className="mt-0.5 inline-flex shrink-0 items-center rounded-md bg-white/10 px-2 py-0.5 text-xs font-bold text-white">
                      {zona.flag === "ve" ? (
                        <BanderaVenezuela className="mr-1.5 h-3 w-[18px] shrink-0 rounded-[2px] ring-1 ring-white/25" />
                      ) : (
                        <BanderaColombia className="mr-1.5 h-3 w-[18px] shrink-0 rounded-[2px] ring-1 ring-white/25" />
                      )}
                      {t(zona.ciudadKey)}
                    </span>
                    <div className="min-w-0 text-sm leading-snug text-white/80">
                      <p>{t(zona.descKey)}</p>
                      {/* Colombia: marca aliada Active Evolution (Instagram + teléfono) */}
                      {i === zonasOperacion.length - 1 && (
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
                          <a
                            href={ACTIVE_EVOLUTION_IG_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 font-medium text-white transition-colors hover:text-red-300"
                          >
                            <Instagram className="size-4" />
                            {t("contacto.zonaColombiaIg")}
                          </a>
                          <a
                            href={COLOMBIA_PHONE_TEL}
                            className="inline-flex items-center gap-1.5 font-medium text-white transition-colors hover:text-red-300"
                          >
                            <Phone className="size-4" />
                            {COLOMBIA_PHONE_DISPLAY}
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Contact items */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {contactInfo.map((info) => (
                <a
                  key={info.title}
                  href={info.action}
                  target={info.action.startsWith("http") ? "_blank" : undefined}
                  rel={
                    info.action.startsWith("http")
                      ? "noopener noreferrer"
                      : undefined
                  }
                  className="flex items-start gap-3 p-4 bg-card rounded-xl border hover:border-red-200 hover:shadow-md transition-all group"
                >
                  <div className="w-10 h-10 gradient-primary rounded-lg flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform">
                    <info.icon className="size-5 text-white" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm text-foreground">
                      {t(info.title)}
                    </p>
                    {info.details.map((detail) => {
                      // Las sedes llevan su bandera (VE/CO) como SVG inline
                      const bandera = BANDERA_POR_SEDE[detail];
                      return (
                        <p
                          key={detail}
                          className="flex items-center gap-1.5 text-xs text-muted-foreground"
                        >
                          {bandera === "ve" && (
                            <BanderaVenezuela className="h-3 w-[18px] shrink-0 rounded-[2px] ring-1 ring-black/10" />
                          )}
                          {bandera === "co" && (
                            <BanderaColombia className="h-3 w-[18px] shrink-0 rounded-[2px] ring-1 ring-black/10" />
                          )}
                          <span>{t(detail)}</span>
                        </p>
                      );
                    })}
                  </div>
                </a>
              ))}
            </div>

            {/* Social media — redes oficiales de Venezuela Bike and Run +
                la marca aliada Active Evolution */}
            <div className="bg-card rounded-xl border p-4">
              <p className="font-semibold text-sm mb-3">{t("contacto.seguenos")}</p>
              <div className="flex gap-3">
                {[
                  {
                    name: "Facebook",
                    href: "https://www.facebook.com/venezuelabike",
                    icon: Facebook,
                    color: "bg-blue-600",
                  },
                  {
                    name: "Twitter / X",
                    href: "https://twitter.com/venezuelabikeandrun",
                    icon: Twitter,
                    color: "bg-gray-900",
                  },
                  {
                    name: "Instagram — Venezuela Bike and Run",
                    href: "https://www.instagram.com/venezuelabikeandrun",
                    icon: Instagram,
                    color: "bg-gradient-to-br from-purple-500 to-pink-500",
                  },
                  {
                    name: "Instagram — Active Evolution (marca aliada)",
                    href: ACTIVE_EVOLUTION_IG_URL,
                    icon: Instagram,
                    color: "bg-gradient-to-br from-orange-500 to-amber-600",
                  },
                ].map((social) => (
                  <a
                    key={social.name}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.name}
                    title={social.name}
                    className={`w-10 h-10 ${social.color} rounded-lg flex items-center justify-center text-white hover:scale-110 transition-transform`}
                  >
                    <social.icon className="size-5" />
                  </a>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
