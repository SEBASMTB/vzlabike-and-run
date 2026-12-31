"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import {
  Timer,
  BarChart3,
  Split,
  MapPin,
  Share2,
  Globe,
  Tag,
  Bike,
  FootprintsIcon,
  MonitorSmartphone,
  Cpu,
  ArrowRight,
} from "lucide-react";
import { SectionHeading } from "./SectionHeading";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/lib/i18n";

const timingServices = [
  {
    icon: Timer,
    title: "servicios.cronometraje.titulo",
    description: "servicios.cronometraje.desc",
  },
  {
    icon: BarChart3,
    title: "servicios.tiempoReal.titulo",
    description: "servicios.tiempoReal.desc",
  },
  {
    icon: Split,
    title: "servicios.parciales.titulo",
    description: "servicios.parciales.desc",
  },
  {
    icon: MapPin,
    title: "servicios.tracking.titulo",
    description: "servicios.tracking.desc",
  },
  {
    icon: Share2,
    title: "servicios.redes.titulo",
    description: "servicios.redes.desc",
  },
  {
    icon: Globe,
    title: "servicios.pagina.titulo",
    description: "servicios.pagina.desc",
  },
];

const equipmentProducts = [
  {
    icon: Tag,
    title: "equipamiento.tagMulti.titulo",
    description: "equipamiento.tagMulti.desc",
    badge: "equipamiento.tagMulti.badge",
    badgeColor: "bg-emerald-100 text-emerald-700",
  },
  {
    icon: Bike,
    title: "equipamiento.tagRoad.titulo",
    description: "equipamiento.tagRoad.desc",
    badge: "equipamiento.tagRoad.badge",
    badgeColor: "bg-amber-100 text-amber-700",
  },
  {
    icon: FootprintsIcon,
    title: "equipamiento.shoeTag.titulo",
    description: "equipamiento.shoeTag.desc",
    badge: "equipamiento.shoeTag.badge",
    badgeColor: "bg-red-100 text-red-700",
  },
  {
    icon: MonitorSmartphone,
    title: "equipamiento.vbrworks.titulo",
    description: "equipamiento.vbrworks.desc",
    badge: "equipamiento.vbrworks.badge",
    badgeColor: "bg-violet-100 text-violet-700",
  },
];

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.1 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0 },
};

export function ServicesSection() {
  const { t } = useLanguage();
  return (
    <section id="servicios" className="py-20 md:py-28 bg-background">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Timing & Technology */}
        <SectionHeading
          title={t("servicios.titulo")}
          subtitle={t("servicios.subtitulo")}
        />

        {/* ── ECOSISTEMA DE CRONOMETRAJE (ilustración isométrica de la portada)
            Arcos START/META, alfombras AZULES IPICO Sport (salida, meta y
            puntos intermedios), registro digital, pantalla LIVE TIMING,
            mapa GPS, podio, transición de triatlón y sendero de trail — las
            5 disciplinas integradas. El logo oficial va CRISTALINO como
            chip superpuesto (PNG transparente a 2117px, jamás re-escala con
            la ilustración) y los sellos quedan anclados al borde inferior
            para que no tapen el arte en ningún breakpoint. ── */}
        <motion.div
          initial={{ opacity: 0, y: 32, scale: 0.98 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, margin: "-80px" }}
          transition={{ duration: 0.7 }}
          className="relative mb-16 rounded-3xl bg-[#0B0D17] p-2 shadow-2xl ring-1 ring-black/40 overflow-hidden"
        >
          {/* Resplandor sutil detrás del arte (mismo lenguaje del monitor) */}
          <div
            aria-hidden
            className="absolute -inset-10 bg-gradient-to-br from-red-500/10 via-transparent to-blue-500/10 rounded-[3rem] blur-3xl"
          />

          <div className="relative rounded-2xl overflow-hidden bg-[#0B0D17]">
            {/* El arte envuelto en su propio relative: los sellos quedan
                anclados al borde inferior de la IMAGEN — el CTA integrado va
                debajo, dentro de la misma tarjeta. */}
            <div className="relative">
            <img
              src="/cronometraje-ecosistema.webp"
              alt={t("servicios.ecosistema.alt")}
              loading="lazy"
              className="w-full h-auto object-cover transform-gpu"
            />

            {/* Logo oficial CRISTALINO (chip superior izquierdo) — el PNG es
                negro/rojo: brightness-0 invert lo deja blanco puro sobre el
                chip oscuro (misma técnica del sidebar del panel admin) */}
            <div className="absolute top-3 left-3 sm:top-4 sm:left-4 flex items-center gap-2 rounded-xl bg-black/55 backdrop-blur-sm border border-white/10 px-3 py-2 shadow-lg">
              <img
                src="/logo-vbr-horizontal.png"
                alt="VzlaBike and Run"
                className="h-6 sm:h-8 w-auto brightness-0 invert"
              />
              <span className="hidden md:inline text-[11px] font-semibold tracking-wide text-white/80 border-l border-white/20 pl-2">
                {t("servicios.ecosistema.badge")}
              </span>
            </div>

            {/* Sellos inferiores: IPICO (alfombras azules) + 5 disciplinas */}
            <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4 flex flex-wrap items-center gap-2 bg-gradient-to-t from-black/70 via-black/35 to-transparent pointer-events-none">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-600/90 border border-blue-400/40 px-3 py-1.5 text-[11px] font-bold text-white shadow-md backdrop-blur-sm">
                <span className="w-2 h-2 rounded-full bg-blue-300 animate-pulse" />
                {t("servicios.ecosistema.ipico")}
              </span>
              <span className="inline-flex items-center rounded-full bg-black/55 backdrop-blur-sm border border-white/10 px-3 py-1.5 text-[11px] font-semibold text-white/85">
                {t("servicios.ecosistema.disciplinas")}
              </span>
            </div>
            </div>

            {/* ── CTA «COTIZA TU EVENTO» INTEGRADO justo bajo la ilustración —
                lo primero que se ve al llegar a la sección Servicios, en PC y
                en el teléfono, sin tanto scroll (botón a todo el ancho en
                móvil). El configurador estilo Race Result vive en /cotizar y
                NO toca las inscripciones del día a día. ── */}
            <div className="border-t border-white/10 bg-black/40 px-4 py-5 sm:px-6 sm:py-6">
              <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6">
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg sm:text-xl md:text-2xl font-bold text-white">
                    {t("servicios.cotizar.titulo")}
                  </h3>
                  <p className="text-white/70 text-xs sm:text-sm mt-1 leading-relaxed">
                    {t("servicios.cotizar.sub")}
                  </p>
                </div>
                <Link
                  href="/cotizar"
                  className="inline-flex w-full md:w-auto items-center justify-center gap-2 gradient-primary text-white font-semibold px-7 py-3.5 rounded-xl transition-all duration-300 hover:shadow-lg hover:shadow-red-500/25 text-sm shrink-0"
                >
                  {t("servicios.cotizar.cta")}
                  <ArrowRight className="size-4" />
                </Link>
              </div>
            </div>
          </div>
        </motion.div>

        <motion.div
          variants={containerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-50px" }}
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-16"
        >
          {timingServices.map((service) => (
            <motion.div key={service.title} variants={itemVariants}>
              <Card className="h-full hover:shadow-lg hover:border-red-200 transition-all duration-300">
                <CardContent className="p-6">
                  <div className="w-12 h-12 gradient-primary rounded-xl flex items-center justify-center mb-4">
                    <service.icon className="size-6 text-white" />
                  </div>
                  <h3 className="text-lg font-bold text-foreground mb-2">
                    {t(service.title)}
                  </h3>
                  <p className="text-muted-foreground text-sm leading-relaxed">
                    {t(service.description)}
                  </p>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </motion.div>

        {/* Aval y estándares de referencia por disciplina */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="flex flex-wrap items-center justify-center gap-3 mb-16 -mt-6"
        >
          <span className="text-sm text-muted-foreground mr-1">
            {t("servicios.aval")}
          </span>
          <span className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-4 py-1.5 text-xs font-semibold text-foreground shadow-sm">
            <span className="w-2 h-2 rounded-full bg-red-500" />
            {t("servicios.aval.running")}
          </span>
          <span className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-4 py-1.5 text-xs font-semibold text-foreground shadow-sm">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            {t("servicios.aval.triatlon")}
          </span>
        </motion.div>

        {/* Equipment & Products */}
        <SectionHeading
          title={t("equipamiento.titulo")}
          subtitle={t("equipamiento.subtitulo")}
        />

        <motion.div
          variants={containerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, margin: "-50px" }}
          className="grid grid-cols-1 md:grid-cols-2 gap-6"
        >
          {equipmentProducts.map((product) => (
            <motion.div key={product.title} variants={itemVariants}>
              <Card className="h-full hover:shadow-lg hover:border-red-200 transition-all duration-300 overflow-hidden">
                <CardContent className="p-6 flex gap-4">
                  <div className="w-14 h-14 gradient-primary rounded-xl flex items-center justify-center shrink-0">
                    <product.icon className="size-7 text-white" />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="text-lg font-bold text-foreground">
                        {t(product.title)}
                      </h3>
                      <Badge
                        variant="secondary"
                        className={product.badgeColor}
                      >
                        {t(product.badge)}
                      </Badge>
                    </div>
                    <p className="text-muted-foreground text-sm leading-relaxed">
                      {t(product.description)}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </motion.div>

      </div>
    </section>
  );
}
