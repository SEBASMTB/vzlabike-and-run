"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Menu, X, Phone, ChevronRight, ChevronDown, User as UserIcon, LogIn, LogOut, UserCircle, Ticket, Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";
import { useLanguage } from "@/lib/i18n";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

const navLinks = [
  { label: "nav.inicio", href: "/", anchor: "#inicio" },
  { label: "nav.nosotros", href: "/", anchor: "#nosotros" },
  { label: "nav.servicios", href: "/", anchor: "#servicios" },
  { label: "nav.soluciones", href: "/soluciones" },
  { label: "nav.eventos", href: "/eventos" },
  { label: "nav.tienda", href: "/tienda" },
  { label: "nav.resultados", href: "https://vbr-results.vercel.app" },
  { label: "nav.contacto", href: "/", anchor: "#contacto" },
];

export function Header() {
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { lang, toggle, t } = useLanguage();

  // ── Sesión de la comunidad ────────────────────────────────
  const [session, setSession] = useState<{ nombre: string; email: string } | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) {
          setSession({
            nombre: data.user.nombre || data.user.email,
            email: data.user.email,
          });
        }
      })
      .catch(() => {});
  }, []);

  /** Iniciales del usuario para el avatar de la cabecera (máx. 2 letras).
   *  Sin nombre usable, cae a la primera letra del correo. */
  const iniciales = (
    session?.nombre || session?.email || "?"
  )
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();

  /** El usuario está navegando una ficha de evento: los accesos de la
   *  cabecera llevan ?volver=<ruta del evento> para que Mi Perfil muestre
   *  el enlace claro de regreso a ese evento. */
  const enEvento = Boolean(pathname && pathname.startsWith("/eventos/"));
  const volverQS = enEvento ? `volver=${encodeURIComponent(pathname)}` : "";
  const perfilHref = volverQS ? `/mi-perfil?${volverQS}` : "/mi-perfil";
  const inscripcionesHref = volverQS
    ? `/mi-perfil?seccion=inscripciones&${volverQS}`
    : "/mi-perfil?seccion=inscripciones";

  /** redirect para volver a la página actual tras iniciar sesión */
  const loginHref = `/iniciar-sesion${
    pathname && pathname !== "/" ? `?redirect=${encodeURIComponent(pathname)}` : ""
  }`;
  const registerHref = `/registrarse${
    pathname && pathname !== "/" ? `?redirect=${encodeURIComponent(pathname)}` : ""
  }`;

  const cerrarSesion = async () => {
    await fetch("/api/auth/cerrar-sesion", { method: "POST" }).catch(() => {});
    setSession(null);
    setMobileOpen(false);
    router.push("/");
  };

  const isHomePage = pathname === "/";

  /**
   * Navigate to a link from ANY page.
   * - External links: open in new tab
   * - Page routes (like /tienda): navigate directly
   * - Anchor links on home page: smooth scroll
   * - Anchor links on other pages: navigate to "/" first, then scroll to section
   */
  const handleNavClick = (href: string, anchor?: string) => {
    setMobileOpen(false);

    // External links: open in new tab
    if (href.startsWith("http")) {
      window.open(href, "_blank", "noopener,noreferrer");
      return;
    }

    // Direct page route (e.g., /tienda)
    if (!anchor) {
      router.push(href);
      return;
    }

    // Anchor link
    if (isHomePage) {
      const el = document.querySelector(anchor);
      if (el) {
        el.scrollIntoView({ behavior: "smooth" });
      }
    } else {
      router.push(href + anchor);
    }
  };

  /**
   * Check if a nav link is currently active.
   * Home anchors are active only on home page.
   * Page routes are active when pathname matches.
   */
  const isActive = (link: typeof navLinks[0]) => {
    if (!link.anchor) {
      // Direct page route
      return pathname === link.href;
    }
    // Anchor link: only "active" on home page
    return isHomePage;
  };

  return (
    <>
      <header className="fixed top-0 left-0 right-0 z-50 bg-black">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 md:h-20">
            {/* Logo — NUNCA colapsa: el ancla es shrink-0 desde sm (el min-width
                de 120px es el piso de emergencia en móviles muy angostos, donde
                la imagen sí puede encogerse con gracia vía max-w-full) y el img
                usa sm:max-w-none para anular el max-width:100% del preflight de
                Tailwind, que era la causa del ciclo de dimensionado que llevaba
                el logo a 0px cuando la fila se quedaba sin espacio. */}
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                if (isHomePage) {
                  const el = document.querySelector("#inicio");
                  if (el) el.scrollIntoView({ behavior: "smooth" });
                } else {
                  router.push("/");
                }
              }}
              className="flex items-center min-w-[120px] sm:shrink-0"
            >
              <img
                src="/LOGOVBR.png"
                alt="VzlaBike and Run"
                className="h-10 md:h-12 w-auto object-contain max-w-full sm:max-w-none"
              />
            </a>

            {/* Desktop Nav — gap y padding compactados (px-2, gap-0.5) en TODOS los
                anchos de escritorio. Recuperar px-3 en 2xl+ inflaba la fila a
                ~1580-1620px y recortaba «Solicitar Presupuesto» justo en ventanas
                de 1536-1610px (Firefox del usuario); el aire extra lo aporta
                justify-between, no el padding de los enlaces. */}
            <nav className="hidden lg:flex items-center gap-0.5">
              {navLinks.map((link) => {
                const active = isActive(link);
                return (
                  <a
                    key={link.label}
                    href={link.anchor || link.href}
                    onClick={(e) => {
                      e.preventDefault();
                      handleNavClick(link.href, link.anchor);
                    }}
                    className={cn(
                      "px-2 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer",
                      active
                        ? "text-red-400"
                        : "text-white/80 hover:text-white hover:bg-white/10"
                    )}
                  >
                    {t(link.label)}
                  </a>
                );
              })}
            </nav>

            {/* Right side — gap 6px hasta 1599px (filas más ajustadas) y 8px desde
                1600px, donde vuelve el teléfono y hay espacio de sobra. */}
            <div className="flex items-center gap-1.5 min-[1600px]:gap-2">
              {/* Teléfono: siempre en UNA sola línea horizontal. Es el PRIMERO en
                  ceder (solo ≥1600px, donde la fila completa mide ~1460px y sobra
                  espacio): en laptops 1280-1599px su sitio lo toma «Solicitar
                  Presupuesto», que es el CTA que nunca debe faltar ni recortarse;
                  el número queda visible en el pie (Contacto) y el logo NUNCA
                  cede espacio. */}
              <a
                href="tel:+584120162685"
                aria-label="Llamar al +58 412-016-2685"
                className="hidden min-[1600px]:flex items-center gap-1.5 whitespace-nowrap shrink-0 text-sm font-medium text-white/70 hover:text-white transition-colors"
              >
                <Phone className="size-4 shrink-0" />
                <span className="whitespace-nowrap">+58 412-016-2685</span>
              </a>

              {/* ── Selector de idioma ES/EN ──
                  Muestra el idioma ACTIVO resaltado (ES | EN): el visitante ve
                  en qué idioma está navegando, no al que cambiaría al pulsar
                  (antes se mostraba solo el idioma destino). El tooltip sigue
                  describiendo la acción del clic (nav.toggleIdioma). */}
              <button
                onClick={toggle}
                title={t("nav.toggleIdioma")}
                aria-label={t("nav.toggleIdioma")}
                className="group hidden sm:inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/5 px-2.5 h-9 text-xs font-bold hover:bg-white/10 transition-colors shrink-0"
              >
                <Languages className="size-4 text-white/80 group-hover:text-white transition-colors" />
                <span
                  className={cn(
                    "transition-colors",
                    lang === "es" ? "text-white" : "text-white/40 group-hover:text-white/75"
                  )}
                >
                  ES
                </span>
                <span className="text-white/25 font-normal" aria-hidden="true">
                  |
                </span>
                <span
                  className={cn(
                    "transition-colors",
                    lang === "en" ? "text-white" : "text-white/40 group-hover:text-white/75"
                  )}
                >
                  EN
                </span>
              </button>

              {/* ── Acceso de la comunidad ── */}
              {session ? (
                // Con sesión: avatar con INICIALES + nombre; al pulsarlo abre
                // el menú con Mi Perfil, Mis Inscripciones y Cerrar sesión.
                // El chip BLANCO sólido mantiene el alto contraste sobre el
                // header negro en móvil y escritorio.
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="sm"
                      title="Mi cuenta"
                      className="bg-white text-gray-900 shadow-sm hover:bg-gray-100 hover:text-gray-900 gap-2"
                    >
                      <span
                        aria-hidden="true"
                        className="size-6 rounded-full gradient-primary flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                      >
                        {iniciales}
                      </span>
                      {/* Nombre solo desde 1600px (donde hay espacio de sobra): en
                          laptops el chip queda en modo avatar y NUNCA compite con
                          el logo; el nombre completo vive en el dropdown. */}
                      <span className="hidden min-[1600px]:inline max-w-[110px] truncate">
                        {session.nombre}
                      </span>
                      <span className="lg:hidden">{t("nav.miPerfil")}</span>
                      <ChevronDown className="size-3.5 opacity-60" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="end"
                    sideOffset={8}
                    className="bg-zinc-900 border-white/10 text-white min-w-[230px]"
                  >
                    <DropdownMenuLabel className="px-3 py-2">
                      <span className="block text-white font-semibold text-sm truncate">
                        {session.nombre}
                      </span>
                      <span className="block text-white/50 text-xs font-normal truncate">
                        {session.email}
                      </span>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator className="bg-white/10" />
                    <DropdownMenuItem
                      onClick={() => router.push(perfilHref)}
                      className="gap-2 cursor-pointer focus:bg-white/10 focus:text-white data-[highlighted]:bg-white/10 data-[highlighted]:text-white"
                    >
                      <UserCircle className="size-4" />
                      {t("nav.miPerfil")}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => router.push(inscripcionesHref)}
                      className="gap-2 cursor-pointer focus:bg-white/10 focus:text-white data-[highlighted]:bg-white/10 data-[highlighted]:text-white"
                    >
                      <Ticket className="size-4" />
                      {t("nav.misInscripciones")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator className="bg-white/10" />
                    <DropdownMenuItem
                      onClick={cerrarSesion}
                      className="gap-2 cursor-pointer text-red-400 focus:text-red-300 focus:bg-red-500/10 data-[highlighted]:text-red-300 data-[highlighted]:bg-red-500/10"
                    >
                      <LogOut className="size-4" />
                      {t("nav.cerrarSesion")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                // Sin sesión: Iniciar Sesión + Registrarse
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    title={t("nav.iniciarSesion")}
                    className="border-white/25 bg-white/5 text-white hover:bg-white/10 hover:text-white"
                    onClick={() => router.push(loginHref)}
                  >
                    <LogIn className="size-4" />
                    {/* Texto solo desde 1600px: en laptops (1280-1599px) los botones
                        quedan en modo ícono para que «Solicitar Presupuesto» —el
                        CTA prioritario— entre completo sin recortes; el title y el
                        menú móvil mantienen la acción clara. */}
                    <span className="hidden min-[1600px]:inline">{t("nav.iniciarSesion")}</span>
                  </Button>
                  <Button
                    size="sm"
                    title={t("nav.registrarse")}
                    className="gradient-primary text-white border-0 hover:opacity-90"
                    onClick={() => router.push(registerHref)}
                  >
                    <UserIcon className="size-4" />
                    <span className="hidden min-[1600px]:inline">{t("nav.registrarse")}</span>
                  </Button>
                </div>
              )}

              {/* Solicitar Presupuesto — visible desde xl (1280px): con el nav
                  compacto (px-2) y el teléfono + textos de sesión cediendo primero
                  (≥1600px), la fila mide ~1140px y el botón cabe COMPLETO en
                  laptops 1280-1599px con margen >70px — adiós al recorte de
                  1536-1610px. En 1024-1279px cede su sitio al menú de navegación
                  (el logo NUNCA compite) y en tablet/móvil queda en el menú
                  hamburguesa. */}
              <Button
                size="sm"
                className="hidden xl:inline-flex gradient-primary text-white border-0 hover:opacity-90"
                onClick={() => {
                  if (isHomePage) {
                    const el = document.querySelector("#contacto");
                    if (el) el.scrollIntoView({ behavior: "smooth" });
                  } else {
                    router.push("/#contacto");
                  }
                }}
              >
                {t("nav.solicitarPresupuesto")}
                <ChevronRight className="size-4" />
              </Button>

              {/* Mobile Menu Toggle */}
              <button
                className="lg:hidden p-2 rounded-md text-white/80 hover:text-white hover:bg-white/10 transition-colors"
                onClick={() => setMobileOpen(!mobileOpen)}
                aria-label="Toggle menu"
              >
                {mobileOpen ? <X className="size-6" /> : <Menu className="size-6" />}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Menu */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-40 lg:hidden"
          >
            <div
              className="absolute inset-0 bg-black/50"
              onClick={() => setMobileOpen(false)}
            />
            <div className="absolute top-16 right-0 left-0 bg-white shadow-xl border-b">
              <nav className="flex flex-col p-4 gap-1">
                {navLinks.map((link) => {
                  const active = isActive(link);
                  return (
                    <a
                      key={link.label}
                      href={link.anchor || link.href}
                      onClick={(e) => {
                        e.preventDefault();
                        handleNavClick(link.href, link.anchor);
                      }}
                      className={cn(
                        "px-4 py-3 font-medium rounded-md transition-colors cursor-pointer",
                        active
                          ? "text-red-600 bg-red-50"
                          : "text-foreground hover:bg-red-50 hover:text-red-600"
                      )}
                    >
                      {t(link.label)}
                    </a>
                  );
                })}
                <div className="border-t mt-2 pt-3 space-y-2">
                  {/* Selector de idioma ES/EN en móvil — idioma ACTIVO resaltado
                      (antes mostraba la transición «Español → English») */}
                  <button
                    onClick={toggle}
                    title={t("nav.toggleIdioma")}
                    className="w-full flex items-center justify-center gap-2 rounded-md border bg-muted/40 px-4 py-2.5 text-sm font-bold transition-colors"
                  >
                    <Languages className="size-4 text-muted-foreground" />
                    <span
                      className={
                        lang === "es" ? "text-foreground" : "text-muted-foreground"
                      }
                    >
                      Español
                    </span>
                    <span className="text-muted-foreground/50 font-normal" aria-hidden="true">
                      |
                    </span>
                    <span
                      className={
                        lang === "en" ? "text-foreground" : "text-muted-foreground"
                      }
                    >
                      English
                    </span>
                  </button>
                  {/* Solicitar Presupuesto en el menú: cubre tablet y laptops
                      pequeños (<2xl) donde el botón de la barra se oculta para
                      proteger el logo. Misma acción que el botón de escritorio
                      (scroll a #contacto en home, navegación a /#contacto fuera). */}
                  <Button
                    variant="outline"
                    className="w-full border-gray-300 bg-white text-gray-900 hover:bg-gray-50 hover:text-gray-900"
                    onClick={() => {
                      setMobileOpen(false);
                      if (isHomePage) {
                        const el = document.querySelector("#contacto");
                        if (el) el.scrollIntoView({ behavior: "smooth" });
                      } else {
                        router.push("/#contacto");
                      }
                    }}
                  >
                    {t("nav.solicitarPresupuesto")}
                    <ChevronRight className="size-4" />
                  </Button>
                  {session ? (
                    <>
                      {/* Mi Perfil y Mis Inscripciones SIEMPRE alcanzables desde
                          el menú móvil; si el usuario está dentro de un evento,
                          ambos llevan ?volver para regresar a la ficha. */}
                      <Button
                        className="w-full gradient-primary text-white border-0"
                        onClick={() => {
                          setMobileOpen(false);
                          router.push(perfilHref);
                        }}
                      >
                        <UserCircle className="size-4" />
                        {t("nav.miPerfil")}
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full border-gray-300 bg-white text-gray-900 hover:bg-gray-50 hover:text-gray-900"
                        onClick={() => {
                          setMobileOpen(false);
                          router.push(inscripcionesHref);
                        }}
                      >
                        <Ticket className="size-4" />
                        {t("nav.misInscripciones")}
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full border-gray-300 bg-white text-gray-900 hover:bg-gray-50 hover:text-gray-900"
                        onClick={cerrarSesion}
                      >
                        <LogOut className="size-4" />
                        {t("nav.cerrarSesion")}
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        className="w-full gradient-primary text-white border-0"
                        onClick={() => {
                          setMobileOpen(false);
                          router.push(registerHref);
                        }}
                      >
                        <UserIcon className="size-4" />
                        {t("nav.registrarse")}
                      </Button>
                      <Button
                        variant="outline"
                        className="w-full border-gray-300 bg-white text-gray-900 hover:bg-gray-50 hover:text-gray-900"
                        onClick={() => {
                          setMobileOpen(false);
                          router.push(loginHref);
                        }}
                      >
                        <LogIn className="size-4" />
                        {t("nav.iniciarSesion")}
                      </Button>
                    </>
                  )}
                </div>
              </nav>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
