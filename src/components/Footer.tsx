"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MapPin, Phone, Mail, ArrowUp, Facebook, Twitter, Instagram } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { LegalModal } from "./LegalModal";
import type { LegalKind } from "@/lib/legal-content";
import { BanderaVenezuela, BanderaColombia } from "./Banderas";

const quickLinks = [
  { label: "nav.inicio", href: "/", anchor: "#inicio" },
  { label: "nav.nosotros", href: "/", anchor: "#nosotros" },
  { label: "nav.servicios", href: "/", anchor: "#servicios" },
  { label: "nav.soluciones", href: "/soluciones" },
  { label: "nav.eventos", href: "/", anchor: "#eventos" },
  { label: "nav.tienda", href: "/tienda" },
  { label: "nav.resultados", href: "https://vbr-results.vercel.app" },
  { label: "nav.contacto", href: "/", anchor: "#contacto" },
];

const serviceLinks = [
  { label: "footer.cronometraje", href: "/", anchor: "#servicios" },
  { label: "footer.inscripciones", href: "/", anchor: "#eventos" },
  { label: "footer.resultadosVivo", href: "https://vbr-results.vercel.app" },
  { label: "nav.tienda", href: "https://vbr-results.vercel.app" },
  { label: "footer.fotografia", href: "/", anchor: "#servicios" },
  { label: "footer.timingTags", href: "/", anchor: "#servicios" },
];

// Redes sociales oficiales de Venezuela Bike and Run + la marca aliada
// Active Evolution (íconos reales, enlaces oficiales)
const socialLinks = [
  {
    name: "Facebook",
    href: "https://www.facebook.com/venezuelabike",
    icon: Facebook,
  },
  {
    name: "Twitter / X",
    href: "https://twitter.com/venezuelabikeandrun",
    icon: Twitter,
  },
  {
    name: "Instagram — Venezuela Bike and Run",
    href: "https://www.instagram.com/venezuelabikeandrun",
    icon: Instagram,
  },
  {
    name: "Instagram — Active Evolution (marca aliada en Colombia)",
    href: "https://www.instagram.com/activeevolutions",
    icon: Instagram,
  },
];

export function Footer() {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useLanguage();
  const isHomePage = pathname === "/";
  const [legalModal, setLegalModal] = useState<LegalKind | null>(null);

  const goHome = () => {
    if (isHomePage) {
      scrollToTop();
    } else {
      router.push("/");
    }
  };

  const handleLinkClick = (href: string, anchor?: string) => {
    // External links: open in new tab
    if (href.startsWith("http")) {
      window.open(href, "_blank", "noopener,noreferrer");
      return;
    }

    // Direct page route (e.g., /tienda, /resultados)
    if (!anchor) {
      router.push(href);
      return;
    }

    // Anchor link
    if (isHomePage) {
      const el = document.querySelector(anchor);
      if (el) el.scrollIntoView({ behavior: "smooth" });
    } else {
      router.push(href + anchor);
    }
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <footer className="gradient-dark text-white">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-10">
          {/* Company Info */}
          <div className="lg:col-span-1">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-10 h-10 bg-red-500 rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-lg">V</span>
              </div>
              <div>
                <span className="font-bold text-base">
                  VzlaBike<span className="text-red-400"> and Run</span>
                  <sup className="text-[8px]">®</sup>
                </span>
              </div>
            </div>
            <p className="text-white/60 text-sm leading-relaxed mb-4">
              {t("footer.descripcion")}
            </p>
            <div className="flex gap-3">
              {socialLinks.map((social) => (
                <a
                  key={social.name}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={social.name}
                  title={social.name}
                  className="w-8 h-8 bg-white/10 rounded-lg flex items-center justify-center text-white/70 hover:bg-red-500 hover:text-white transition-colors"
                >
                  <social.icon className="size-4" />
                </a>
              ))}
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="font-bold text-sm mb-4 text-red-400 uppercase tracking-wider">
              {t("footer.enlacesRapidos")}
            </h3>
            <ul className="space-y-2">
              {quickLinks.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.anchor || link.href}
                    onClick={(e) => {
                      e.preventDefault();
                      handleLinkClick(link.href, link.anchor);
                    }}
                    className="text-white/60 hover:text-red-400 text-sm transition-colors cursor-pointer"
                  >
                    {t(link.label)}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Services */}
          <div>
            <h3 className="font-bold text-sm mb-4 text-red-400 uppercase tracking-wider">
              {t("footer.servicios")}
            </h3>
            <ul className="space-y-2">
              {serviceLinks.map((link) => (
                <li key={link.label}>
                  <a
                    href={link.anchor || link.href}
                    onClick={(e) => {
                      e.preventDefault();
                      handleLinkClick(link.href, link.anchor);
                    }}
                    className="text-white/60 hover:text-red-400 text-sm transition-colors cursor-pointer"
                  >
                    {t(link.label)}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Legal — Términos, Privacidad y Volver al inicio (modales de lectura) */}
          <div>
            <h3 className="font-bold text-sm mb-4 text-red-400 uppercase tracking-wider">
              {t("footer.legal")}
            </h3>
            <ul className="space-y-2">
              <li>
                <a
                  href="/terminos"
                  onClick={(e) => {
                    e.preventDefault();
                    setLegalModal("terminos");
                  }}
                  className="text-white/60 hover:text-red-400 text-sm transition-colors cursor-pointer"
                >
                  {t("footer.terminos")}
                </a>
              </li>
              <li>
                <a
                  href="/privacidad"
                  onClick={(e) => {
                    e.preventDefault();
                    setLegalModal("privacidad");
                  }}
                  className="text-white/60 hover:text-red-400 text-sm transition-colors cursor-pointer"
                >
                  {t("footer.privacidad")}
                </a>
              </li>
              <li>
                <a
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    goHome();
                  }}
                  className="text-white/60 hover:text-red-400 text-sm transition-colors cursor-pointer"
                >
                  {t("footer.volverInicio")}
                </a>
              </li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h3 className="font-bold text-sm mb-4 text-red-400 uppercase tracking-wider">
              {t("footer.contacto")}
            </h3>
            <ul className="space-y-3">
              {/* Sedes VBR — principal y sucursales */}
              <li className="flex items-start gap-2">
                <MapPin className="size-4 text-red-400 shrink-0 mt-0.5" />
                <span className="text-white/60 text-sm leading-relaxed">
                  <span className="flex items-center gap-1.5">
                    <BanderaVenezuela className="h-3.5 w-[21px] shrink-0 rounded-[2px] ring-1 ring-white/25" />
                    <span>
                      <span className="font-semibold text-white/80">
                        Sede principal:
                      </span>{" "}
                      Mérida, estado Mérida, Venezuela.
                    </span>
                  </span>
                  <span className="mt-1.5 flex items-center gap-1.5">
                    <BanderaVenezuela className="h-3.5 w-[21px] shrink-0 rounded-[2px] ring-1 ring-white/25" />
                    <span>
                      <span className="font-semibold text-white/80">
                        Sucursal:
                      </span>{" "}
                      Caracas.
                    </span>
                  </span>
                  <span className="mt-1.5 flex items-center gap-1.5">
                    <BanderaColombia className="h-3.5 w-[21px] shrink-0 rounded-[2px] ring-1 ring-white/25" />
                    <span>
                      <span className="font-semibold text-white/80">
                        Sucursal:
                      </span>{" "}
                      Cúcuta, Colombia, Norte de Santander.
                    </span>
                  </span>
                </span>
              </li>
              <li>
                <a
                  href="tel:+584120162685"
                  className="flex items-start gap-2 whitespace-nowrap text-white/60 hover:text-red-400 text-sm transition-colors"
                >
                  <Phone className="size-4 text-red-400 shrink-0 mt-0.5" />
                  +58 412-016-2685
                </a>
              </li>
              <li>
                <a
                  href="tel:+573502398984"
                  className="flex items-start gap-2 whitespace-nowrap text-white/60 hover:text-red-400 text-sm transition-colors"
                >
                  <Phone className="size-4 text-red-400 shrink-0 mt-0.5" />
                  +57 350 239 8984
                </a>
              </li>
              <li>
                <a
                  href="mailto:info@vzlabikeandrun.com"
                  className="flex items-start gap-2 text-white/60 hover:text-red-400 text-sm transition-colors"
                >
                  <Mail className="size-4 text-red-400 shrink-0 mt-0.5" />
                  info@vzlabikeandrun.com
                </a>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Bottom bar — enlaces rápidos, legales y volver al inicio */}
      <div className="border-t border-white/10">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-white/40 text-sm text-center sm:text-left">
            © {new Date().getFullYear()} VzlaBike and Run®. {t("footer.copyright")}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <a
              href="/terminos"
              onClick={(e) => {
                e.preventDefault();
                setLegalModal("terminos");
              }}
              className="text-white/40 hover:text-red-400 text-sm transition-colors"
            >
              {t("footer.terminos")}
            </a>
            <a
              href="/privacidad"
              onClick={(e) => {
                e.preventDefault();
                setLegalModal("privacidad");
              }}
              className="text-white/40 hover:text-red-400 text-sm transition-colors"
            >
              {t("footer.privacidad")}
            </a>
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                goHome();
              }}
              className="text-white/40 hover:text-red-400 text-sm transition-colors"
            >
              {t("footer.volverInicio")}
            </a>
            <button
              onClick={scrollToTop}
              className="w-10 h-10 gradient-primary rounded-lg flex items-center justify-center text-white hover:opacity-90 transition-opacity"
              aria-label={t("footer.volverArriba")}
            >
              <ArrowUp className="size-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Modal de lectura completa (Términos / Privacidad) */}
      <LegalModal kind={legalModal} onClose={() => setLegalModal(null)} />
    </footer>
  );
}
