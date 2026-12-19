"use client";

import Image from "next/image";
import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronLeft, ChevronRight, Quote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "./SectionHeading";
import { partners } from "@/config/partners";
import { useLanguage } from "@/lib/i18n";

const testimonials: {
  name: string;
  role: string;
  quote: string;
  featured?: boolean;
}[] = [
  {
    // Reseña destacada: trayectoria de eventos internacionales + Duatlón de
    // las Américas 2026 (primera del carrusel, con badge propio)
    name: "clientes.t4.nombre",
    role: "clientes.t4.rol",
    quote: "clientes.t4.cita",
    featured: true,
  },
  {
    name: "clientes.t1.nombre",
    role: "clientes.t1.rol",
    quote: "clientes.t1.cita",
  },
  {
    name: "clientes.t2.nombre",
    role: "clientes.t2.rol",
    quote: "clientes.t2.cita",
  },
  {
    name: "clientes.t3.nombre",
    role: "clientes.t3.rol",
    quote: "clientes.t3.cita",
  },
];

export function ClientsSection() {
  const { t } = useLanguage();
  const [currentTestimonial, setCurrentTestimonial] = useState(0);

  const nextTestimonial = useCallback(() => {
    setCurrentTestimonial((prev) => (prev + 1) % testimonials.length);
  }, []);

  const prevTestimonial = useCallback(() => {
    setCurrentTestimonial(
      (prev) => (prev - 1 + testimonials.length) % testimonials.length
    );
  }, []);

  useEffect(() => {
    const interval = setInterval(nextTestimonial, 5000);
    return () => clearInterval(interval);
  }, [nextTestimonial]);

  return (
    <section className="py-20 md:py-28 bg-background">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
        <SectionHeading
          title={t("clientes.titulo")}
          subtitle={t("clientes.subtitulo")}
        />

        {/* Partner Logos */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="mb-16"
        >
          {/* Cuadrícula simétrica y responsive: 2 cols móvil, 3 tablet,
              5 escritorio — todos los logos con la MISMA altura, centrados
              en celdas iguales (el último ocupa el ancho completo en móvil
              para que la fila nunca quede cargada a un lado) */}
          <div className="grid grid-cols-2 gap-4 place-items-center sm:grid-cols-3 sm:gap-6 lg:grid-cols-5">
            {partners.map((partner, index) => (
              <motion.div
                key={partner.name}
                initial={{ opacity: 0, y: 15 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: index * 0.08 }}
                className="group relative flex items-center justify-center last:col-span-2 sm:last:col-span-1"
                title={partner.name}
              >
                <div className="relative flex h-20 w-full items-center justify-center rounded-2xl px-3 transition-all duration-300 hover:bg-gray-50 hover:shadow-sm md:h-24 md:px-4">
                  {partner.logo.endsWith(".svg") ? (
                    /* SVG integrado del proyecto: se sirve tal cual con <img>
                       (sin pasar por el optimizador next/image, que bloquea
                       SVG por seguridad) — vector puro, nítido a cualquier tamaño */
                    <img
                      src={partner.logo}
                      alt={partner.name}
                      className={`h-14 w-auto transition-all duration-300 group-hover:scale-105 opacity-70 group-hover:opacity-100 md:h-16 ${
                        partner.imgClass || ""
                      }`}
                      title={partner.name}
                    />
                  ) : (
                    <Image
                      src={partner.logo}
                      alt={partner.name}
                      width={partner.width ?? 140}
                      height={partner.height ?? 60}
                      className={`h-14 w-auto object-contain transition-all duration-300 group-hover:scale-105 opacity-70 group-hover:opacity-100 md:h-16 ${
                        partner.imgClass || ""
                      }`}
                      priority={index < 3}
                    />
                  )}
                </div>
              </motion.div>
            ))}
          </div>
        </motion.div>

        {/* Testimonials */}
        <div className="max-w-3xl mx-auto">
          <div className="relative bg-gray-50 rounded-2xl p-8 md:p-12">
            <Quote className="size-10 text-red-300 mb-4" />
            <AnimatePresence mode="wait">
              <motion.div
                key={currentTestimonial}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.3 }}
              >
                {testimonials[currentTestimonial].featured && (
                  <span className="mb-3 inline-flex items-center rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-600">
                    {t("clientes.t4.badge")}
                  </span>
                )}
                <p className="text-lg md:text-xl text-foreground leading-relaxed mb-6">
                  &ldquo;{t(testimonials[currentTestimonial].quote)}&rdquo;
                </p>
                <div>
                  <p className="font-bold text-foreground">
                    {t(testimonials[currentTestimonial].name)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {t(testimonials[currentTestimonial].role)}
                  </p>
                </div>
              </motion.div>
            </AnimatePresence>

            {/* Navigation dots */}
            <div className="flex items-center justify-center gap-4 mt-8">
              <Button
                variant="ghost"
                size="icon"
                onClick={prevTestimonial}
                className="text-muted-foreground hover:text-foreground"
              >
                <ChevronLeft className="size-5" />
              </Button>
              <div className="flex gap-2">
                {testimonials.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => setCurrentTestimonial(i)}
                    className={`w-2.5 h-2.5 rounded-full transition-colors ${
                      i === currentTestimonial
                        ? "bg-red-500"
                        : "bg-gray-300"
                    }`}
                    aria-label={`${t("clientes.testimonioAria")} ${i + 1}`}
                  />
                ))}
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={nextTestimonial}
                className="text-muted-foreground hover:text-foreground"
              >
                <ChevronRight className="size-5" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
