"use client";

/**
 * SOLUCIONES Y SUMINISTROS — página pública nueva (ruta /soluciones),
 * inspirada en la sección «Solutions & Supplies» de Race Result y adaptada
 * al catálogo REAL de Venezuela Bike and Run.
 *
 * Dos bloques:
 *  1) EJEMPLOS DE EVENTOS — una tarjeta por disciplina (Calle, MTB, Ruta,
 *     Triatlón/Duatlón, Trail/Trekking) con el resumen técnico de montaje
 *     (alfombras azules IPICO Sport, splits, condiciones) y CTA directo a
 *     /cotizar?modalidad=<valor> que pre-selecciona la modalidad.
 *  2) SUMINISTROS PARA EVENTOS — catálogo de FABRICACIÓN PROPIA: medallas
 *     metálicas (fotos reales del usuario), trofeos, dorsales y franelas
 *     Dri-Fit. Cada tarjeta lleva «Solicitar en cotización» →
 *     /cotizar?interes=<valor> que pre-marca el interés (nota + extras)
 *     SIN montos automáticos.
 *
 * Fotos reales del usuario: NUNCA se re-generan — la carpeta
 * public/soluciones/ guarda los webp optimizados con nombres estables:
 *   medallas-1.webp / medallas-2.webp (ya presentes)
 *   trofeos-1.webp|jpg|jpeg|png, dorsales-1.*, franelas-1.* (al llegar,
 *     se muestran solas — mientras tanto la tarjeta muestra un
 *     sustituto elegante con la misma promesa comercial).
 *
 * BLINDAJE: página NUEVA e independiente — no toca inscripciones, pagos,
 * auth, ni ningún flujo existente.
 */

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Bike,
  Check,
  Factory,
  Footprints,
  Hash,
  ImageOff,
  Medal,
  Mountain,
  Shirt,
  Timer,
  Trees,
  Trophy,
  Waves,
} from "lucide-react";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { SectionHeading } from "@/components/SectionHeading";
import { useLanguage } from "@/lib/i18n";

// ── Ejemplos de eventos: 1 tarjeta por disciplina ──────────────────────────
// href usa los valores del WHITELIST de /api/cotizar (modalidades) para que
// el pre-marcado siempre pase la validación del servidor.
// bullets: orden de los puntos técnicos — cada disciplina muestra SU
// COLOCACIÓN REAL del chip (zapato en calle/trail, placa de PVC en MTB/ruta,
// tobillo multisport en triatlón); calle lleva el punto extra d4.
const EJEMPLOS = [
  {
    key: "calle",
    icon: Footprints,
    img: "/event-maraton-caracas.jpg",
    href: "/cotizar?modalidad=running",
    bullets: ["d1", "d4", "d2", "d3"],
  },
  {
    key: "mtb",
    icon: Mountain,
    img: "/event-la-culata.jpg",
    href: "/cotizar?modalidad=mtb",
    bullets: ["d1", "d2", "d3"],
  },
  {
    key: "ruta",
    icon: Bike,
    img: "/soluciones/ejemplo-ruta.webp",
    href: "/cotizar?modalidad=ruta",
    bullets: ["d1", "d2", "d3"],
  },
  {
    key: "triatlon",
    icon: Waves,
    img: "/event-triatlon.jpg",
    href: "/cotizar?modalidad=triatlon",
    bullets: ["d1", "d2", "d3"],
  },
  {
    key: "trail",
    icon: Trees,
    img: "/event-campana-admirable.jpg",
    href: "/cotizar?modalidad=trail",
    bullets: ["d1", "d2", "d3"],
  },
] as const;

// ── Suministros: catálogo de fabricación propia ────────────────────────────
// candidatos: nombres estables en public/soluciones/ — la página prueba cada
// extensión y, si no existe aún, muestra el sustituto elegante. Cuando el
// usuario suelte la foto real con el nombre correcto, aparece sola.
const SUMINISTROS = [
  {
    key: "medallas",
    icon: Medal,
    destacado: true,
    candidatos: ["/soluciones/medallas-1.webp", "/soluciones/medallas-2.webp"],
  },
  {
    key: "trofeos",
    icon: Trophy,
    destacado: false,
    candidatos: [
      "/soluciones/trofeos-1.webp",
      "/soluciones/trofeos-1.jpg",
      "/soluciones/trofeos-1.jpeg",
      "/soluciones/trofeos-1.png",
    ],
  },
  {
    key: "dorsales",
    icon: Hash,
    destacado: false,
    candidatos: [
      "/soluciones/dorsales-1.webp",
      "/soluciones/dorsales-1.jpg",
      "/soluciones/dorsales-1.jpeg",
      "/soluciones/dorsales-1.png",
    ],
  },
  {
    key: "franelas",
    icon: Shirt,
    destacado: false,
    candidatos: [
      "/soluciones/franelas-1.webp",
      "/soluciones/franelas-1.jpg",
      "/soluciones/franelas-1.jpeg",
      "/soluciones/franelas-1.png",
    ],
  },
] as const;

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.08 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0 },
};

/** Imagen con recorrida de candidatos: muestra el primero que cargue y, si
 *  no hay ninguno, un sustituto elegante (sin romper el diseño de la
 *  tarjeta). Así las fotos reales que falten se integran sin tocar código. */
function FotoSuministro({
  candidatos,
  alt,
  tituloFaltante,
  subFaltante,
  className = "",
}: {
  candidatos: readonly string[];
  alt: string;
  tituloFaltante: string;
  subFaltante: string;
  className?: string;
}) {
  const [indice, setIndice] = useState(0);
  const agotadas = indice >= candidatos.length;

  if (agotadas) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-zinc-100 to-zinc-200 text-center ${className}`}
      >
        <ImageOff className="size-8 text-zinc-400" aria-hidden />
        <p className="text-sm font-bold text-zinc-600 px-3">{tituloFaltante}</p>
        <p className="max-w-[90%] text-xs leading-relaxed text-zinc-500 px-3 pb-2">
          {subFaltante}
        </p>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={candidatos[indice]}
      alt={alt}
      loading="lazy"
      onError={() => setIndice((i) => i + 1)}
      className={className}
    />
  );
}

export default function SolucionesPage() {
  const { t } = useLanguage();

  // Galería mini de la tarjeta de medallas: alterna entre las fotos reales
  // (nada de imágenes generadas — solo las fotos del usuario).
  const [fotoMedalla, setFotoMedalla] = useState(0);
  const fotosMedalla: Array<{ src: string; altKey: string }> = [
    { src: "/soluciones/medallas-1.webp", altKey: "soluciones.sum.medallas.foto1alt" },
    { src: "/soluciones/medallas-2.webp", altKey: "soluciones.sum.medallas.foto2alt" },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1 pt-16 md:pt-20">
        {/* ── HERO: bandera oscura con la ilustración multi-disciplina propia
            de la web (corredor, ciclista de ruta, nadador y trekking) ── */}
        <section className="relative bg-[#0B0D17] overflow-hidden">
          <div
            aria-hidden
            className="absolute -inset-10 bg-gradient-to-br from-red-500/15 via-transparent to-blue-500/15 blur-3xl"
          />
          <div className="absolute inset-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/hero-eventos.webp"
              alt=""
              aria-hidden
              className="w-full h-full object-cover opacity-25"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0B0D17] via-[#0B0D17]/85 to-[#0B0D17]/50" />
          </div>

          <div className="relative max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-24">
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="max-w-3xl"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 mb-5">
                <Timer className="size-3.5 text-red-400" />
                <span className="text-xs font-semibold tracking-wide text-white/80 uppercase">
                  {t("soluciones.hero.badge")}
                </span>
              </div>

              <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-white leading-tight">
                {t("soluciones.hero.titulo")}
              </h1>
              <p className="text-white/70 mt-4 text-base sm:text-lg leading-relaxed max-w-2xl">
                {t("soluciones.hero.sub")}
              </p>

              {/* Aviso de FABRICACIÓN DIRECTA — bien visible en el hero */}
              <div className="mt-6 inline-flex items-start gap-3 rounded-2xl border border-amber-300/30 bg-amber-400/10 px-4 py-3 backdrop-blur-sm">
                <Factory className="size-6 text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-amber-200 text-sm">
                    {t("soluciones.fabrica.badge")}
                  </p>
                  <p className="text-amber-100/70 text-xs mt-0.5 leading-relaxed max-w-md">
                    {t("soluciones.fabrica.desc")}
                  </p>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap gap-3">
                <Link
                  href="/cotizar"
                  className="inline-flex items-center justify-center gap-2 gradient-primary text-white font-semibold px-7 py-3.5 rounded-xl transition-all duration-300 hover:shadow-lg hover:shadow-red-500/25 text-sm"
                >
                  {t("soluciones.cta.cotizar")}
                  <ArrowRight className="size-4" />
                </Link>
                <a
                  href="#suministros"
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/5 text-white font-semibold px-7 py-3.5 text-sm transition-colors hover:bg-white/10"
                >
                  {t("soluciones.suministros.titulo")}
                </a>
              </div>
            </motion.div>
          </div>
        </section>

        {/* ── BLOQUE 1: EJEMPLOS DE EVENTOS ── */}
        <section id="ejemplos" className="py-16 md:py-24 bg-background">
          <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
            <SectionHeading
              title={t("soluciones.ejemplos.titulo")}
              subtitle={t("soluciones.ejemplos.sub")}
            />

            <motion.div
              variants={containerVariants}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: "-50px" }}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
            >
              {EJEMPLOS.map((ejemplo) => (
                <motion.div key={ejemplo.key} variants={itemVariants}>
                  <div className="group h-full rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden flex flex-col hover:shadow-lg hover:border-red-200 transition-all duration-300">
                    <div className="relative h-44 overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={ejemplo.img}
                        alt={t(`soluciones.ejemplo.${ejemplo.key}.nombre`)}
                        loading="lazy"
                        className="w-full h-full object-cover transform-gpu transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                      <div className="absolute bottom-3 left-4 flex items-center gap-2.5">
                        <div className="w-9 h-9 gradient-primary rounded-lg flex items-center justify-center shrink-0">
                          <ejemplo.icon className="size-5 text-white" />
                        </div>
                        <h3 className="text-white font-bold text-base leading-tight">
                          {t(`soluciones.ejemplo.${ejemplo.key}.nombre`)}
                        </h3>
                      </div>
                    </div>

                    {/* Resumen técnico: alfombras, colocación del chip, splits y montaje */}
                    <ul className="p-5 space-y-2.5 flex-1">
                      {ejemplo.bullets.map((d) => (
                        <li key={d} className="flex gap-2.5">
                          <Check className="size-4 text-red-600 shrink-0 mt-0.5" />
                          <span className="text-sm text-foreground/85 leading-relaxed">
                            {t(`soluciones.ejemplo.${ejemplo.key}.${d}`)}
                          </span>
                        </li>
                      ))}
                      <li className="flex gap-2.5 pt-1">
                        <Check className="size-4 text-blue-600 shrink-0 mt-0.5" />
                        <span className="text-sm text-muted-foreground leading-relaxed">
                          {t("soluciones.ejemplo.medida.nota")}
                        </span>
                      </li>
                    </ul>

                    <div className="px-5 pb-5">
                      <Link
                        href={ejemplo.href}
                        className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-600 hover:border-red-600 hover:text-white"
                      >
                        {t("soluciones.cta.solicitar")}
                        <ArrowRight className="size-4" />
                      </Link>
                    </div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* ── BLOQUE 2: SUMINISTROS PARA EVENTOS (FABRICACIÓN PROPIA) ── */}
        <section id="suministros" className="py-16 md:py-24 bg-zinc-50/80 border-t border-gray-100">
          <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
            <SectionHeading
              title={t("soluciones.suministros.titulo")}
              subtitle={t("soluciones.suministros.sub")}
            />

            {/* Badge de fabricación directa — visible sobre el catálogo */}
            <div className="flex justify-center mb-10 -mt-4">
              <div className="inline-flex items-center gap-2.5 rounded-full border border-amber-300 bg-amber-50 px-5 py-2.5 shadow-sm">
                <Factory className="size-5 text-amber-600" />
                <span className="text-sm font-bold text-amber-800">
                  {t("soluciones.fabrica.badge")}
                </span>
              </div>
            </div>

            <motion.div
              variants={containerVariants}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: "-50px" }}
              className="grid grid-cols-1 md:grid-cols-2 gap-6"
            >
              {/* ── MEDALLAS: tarjeta destacada con las fotos REALES ── */}
              <motion.div variants={itemVariants} className="md:col-span-2">
                <div className="h-full rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden hover:shadow-lg hover:border-red-200 transition-all duration-300">
                  <div className="grid md:grid-cols-2">
                    {/* Galería real: foto principal + miniaturas */}
                    <div className="p-5 sm:p-6 flex flex-col gap-3">
                      <div className="relative rounded-xl overflow-hidden bg-zinc-100">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={fotosMedalla[fotoMedalla].src}
                          alt={t(fotosMedalla[fotoMedalla].altKey)}
                          loading="lazy"
                          className="w-full h-56 sm:h-64 object-cover"
                        />
                      </div>
                      <div className="flex gap-3">
                        {fotosMedalla.map((foto, i) => (
                          <button
                            key={foto.src}
                            type="button"
                            onClick={() => setFotoMedalla(i)}
                            aria-label={`${t("soluciones.sum.medallas.titulo")} ${i + 1}`}
                            className={`rounded-lg overflow-hidden border-2 transition-all ${
                              fotoMedalla === i
                                ? "border-red-500 ring-2 ring-red-500/25"
                                : "border-transparent opacity-70 hover:opacity-100"
                            }`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={foto.src}
                              alt=""
                              aria-hidden
                              loading="lazy"
                              className="w-20 h-14 sm:w-24 sm:h-16 object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="p-5 sm:p-6 flex flex-col">
                      <div className="flex items-center gap-3 mb-3">
                        <div className="w-12 h-12 gradient-primary rounded-xl flex items-center justify-center shrink-0">
                          <Medal className="size-6 text-white" />
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-xl font-bold text-foreground">
                            {t("soluciones.sum.medallas.titulo")}
                          </h3>
                          <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide">
                            {t("soluciones.fabrica.badge")}
                          </span>
                        </div>
                      </div>
                      <p className="text-muted-foreground text-sm leading-relaxed mb-4">
                        {t("soluciones.sum.medallas.desc")}
                      </p>
                      <ul className="space-y-2.5 flex-1">
                        <li className="flex gap-2.5">
                          <Check className="size-4 text-red-600 shrink-0 mt-0.5" />
                          <span className="text-sm text-foreground/85 leading-relaxed">
                            {t("soluciones.sum.medallas.tamano")}
                          </span>
                        </li>
                        <li className="flex gap-2.5">
                          <Check className="size-4 text-red-600 shrink-0 mt-0.5" />
                          <span className="text-sm text-foreground/85 leading-relaxed">
                            {t("soluciones.sum.medallas.cinta")}
                          </span>
                        </li>
                      </ul>
                      <Link
                        href="/cotizar?interes=medallas"
                        className="mt-5 inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl gradient-primary px-6 py-2.5 text-sm font-semibold text-white transition-all hover:shadow-lg hover:shadow-red-500/25"
                      >
                        {t("soluciones.cta.solicitar")}
                        <ArrowRight className="size-4" />
                      </Link>
                    </div>
                  </div>
                </div>
              </motion.div>

              {/* ── TROFEOS / DORSALES / FRANELAS: tarjetas del catálogo ── */}
              {SUMINISTROS.filter((s) => !s.destacado).map((sum) => (
                <motion.div key={sum.key} variants={itemVariants}>
                  <div className="h-full rounded-2xl border border-gray-200 bg-white shadow-sm overflow-hidden flex flex-col hover:shadow-lg hover:border-red-200 transition-all duration-300">
                    <FotoSuministro
                      candidatos={sum.candidatos}
                      alt={t(`soluciones.sum.${sum.key}.titulo`)}
                      tituloFaltante={t("soluciones.sum.foto.faltante.titulo")}
                      subFaltante={t("soluciones.sum.foto.faltante.sub")}
                      className="w-full h-44 object-cover"
                    />
                    <div className="p-5 sm:p-6 flex flex-col flex-1">
                      <div className="flex items-center gap-3 mb-3">
                        <div className="w-11 h-11 gradient-primary rounded-xl flex items-center justify-center shrink-0">
                          <sum.icon className="size-5 text-white" />
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-lg font-bold text-foreground">
                            {t(`soluciones.sum.${sum.key}.titulo`)}
                          </h3>
                          <span className="inline-flex items-center rounded-full bg-amber-100 text-amber-800 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide">
                            {t("soluciones.fabrica.badge")}
                          </span>
                        </div>
                      </div>
                      <p className="text-muted-foreground text-sm leading-relaxed mb-4">
                        {t(`soluciones.sum.${sum.key}.desc`)}
                      </p>
                      <ul className="space-y-2 flex-1">
                        {(
                          sum.key === "dorsales"
                            ? ["m1", "m2", "m3"]
                            : ["p1", "p2", "p3"]
                        ).map((p) => (
                          <li key={p} className="flex gap-2.5">
                            <Check className="size-4 text-red-600 shrink-0 mt-0.5" />
                            <span className="text-sm text-foreground/85 leading-relaxed">
                              {t(`soluciones.sum.${sum.key}.${p}`)}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <Link
                        href={`/cotizar?interes=${sum.key}`}
                        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-600 hover:border-red-600 hover:text-white"
                      >
                        {t("soluciones.cta.solicitar")}
                        <ArrowRight className="size-4" />
                      </Link>
                    </div>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* ── CTA FINAL ── */}
        <section className="py-14 md:py-16 bg-background">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
            >
              <h2 className="text-2xl sm:text-3xl font-bold text-foreground">
                {t("soluciones.final.titulo")}
              </h2>
              <p className="text-muted-foreground mt-3 leading-relaxed">
                {t("soluciones.final.sub")}
              </p>
              <Link
                href="/cotizar"
                className="mt-7 inline-flex items-center justify-center gap-2 gradient-primary text-white font-semibold px-8 py-4 rounded-xl transition-all duration-300 hover:shadow-lg hover:shadow-red-500/25"
              >
                {t("soluciones.cta.cotizar")}
                <ArrowRight className="size-4" />
              </Link>
            </motion.div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
