"use client";

import { motion } from "framer-motion";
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
