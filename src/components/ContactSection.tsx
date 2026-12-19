"use client";

import { useState, useCallback } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod/v4";
import { zodResolver } from "@hookform/resolvers/zod";
import { motion } from "framer-motion";
import { MapPin, Phone, Mail, MessageCircle, Clock, Send, CheckCircle2, AlertTriangle, Facebook, Twitter, Instagram } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SectionHeading } from "./SectionHeading";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/lib/i18n";
import { BanderaVenezuela, BanderaColombia } from "./Banderas";

const contactSchema = z.object({
  name: z.string().min(2, "Ingresa tu nombre"),
  email: z.email("Ingresa un email válido"),
  phone: z.string().min(7, "Ingresa un teléfono válido"),
  eventType: z.string().min(1, "Selecciona el tipo de evento"),
  message: z.string().min(10, "El mensaje debe tener al menos 10 caracteres"),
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
  const { t } = useLanguage();
  const [submitting, setSubmitting] = useState(false);
  const [eventType, setEventType] = useState("");
  // Confirmación / error VISIBLES del envío real al servidor (persisten hasta
  // que el usuario vuelva a interactuar — el toast solo los refuerza)
  const [sendOk, setSendOk] = useState(false);
  const [sendError, setSendError] = useState("");
  const { toast } = useToast();

  const {
    register,
    handleSubmit,
    setValue,
    reset,
    formState: { errors },
  } = useForm<ContactForm>({
    resolver: zodResolver(contactSchema),
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      eventType: "",
      message: "",
    },
  });

  const handleEventTypeChange = useCallback((val: string) => {
    setEventType(val);
    setValue("eventType", val, { shouldValidate: true });
  }, [setValue]);

  const onSubmit = async (data: ContactForm) => {
    setSubmitting(true);
    setSendError("");
    setSendOk(false);
    try {
      // Envío REAL: el endpoint /api/presupuesto guarda la solicitud en la
      // base de datos y envía el aviso por correo al equipo (configuración
      // de prueba actual). El 200 garantiza que quedó registrada.
      const res = await fetch("/api/presupuesto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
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
        return;
      }

      // Éxito: solicitud registrada en el servidor
      setSendOk(true);
      reset({
        name: "",
        email: "",
        phone: "",
        eventType: "",
        message: "",
      });
      setEventType("");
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
                  <Label htmlFor="contact-event">{t("contacto.tipoEvento")}</Label>
                  <Select
                    value={eventType}
                    onValueChange={handleEventTypeChange}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder={t("contacto.seleccionar")} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="carrera">{t("contacto.carrera")}</SelectItem>
                      <SelectItem value="triatlon">{t("contacto.triatlon")}</SelectItem>
                      <SelectItem value="mtb">{t("contacto.mtb")}</SelectItem>
                      <SelectItem value="virtual">{t("contacto.virtual")}</SelectItem>
                      <SelectItem value="otro">{t("contacto.otro")}</SelectItem>
                    </SelectContent>
                  </Select>
                  {errors.eventType && (
                    <p className="text-sm text-destructive">
                      {errors.eventType.message}
                    </p>
                  )}
                </div>
              </div>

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
