"use client";

import { useEffect, useState } from "react";
import { esNavidad } from "@/lib/seasonal";
import { useLanguage } from "@/lib/i18n";

/**
 * ChristmasGreeting — saludo navideño sutil de la web (Bloque navideño).
 *
 *  · Una franja fina, limpia y profesional debajo del hero de la portada:
 *    saludo + acentos rojo/dorado + copos estáticos (SVG inline, sin GIFs ni
 *    librerías). UNA animación CSS de desvanecido al entrar (transform/opacity,
 *    GPU) desactivada con prefers-reduced-motion.
 *  · Descartable: con la X deja de verse (localStorage) — sin molestar.
 *  · Todo se apaga con un solo cambio: NAVIDAD_ENABLED en src/lib/seasonal.ts
 *    (o automáticamente el 7 de enero, hora Venezuela).
 */
const STORAGE_KEY = "vbr-navidad-cerrado";

export function ChristmasGreeting() {
  const { t } = useLanguage();
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (!esNavidad()) return;
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === "1") return;
    } catch {
      /* sin storage: se muestra (y solo se cierra en la sesión actual) */
    }
    setDismissed(false);
    setVisible(true);
  }, []);

  const close = () => {
    setVisible(false);
    setDismissed(true);
    try {
      window.localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      /* noop */
    }
  };

  if (dismissed || !visible) return null;

  return (
    <section
      className="relative overflow-hidden border-y border-amber-200/60 bg-gradient-to-r from-[#0F3460] via-[#16213E] to-[#1A1A2E]"
      aria-label={t("navidad.ariaSaludo")}
    >
      {/* Copos estáticos (SVG, decorativos) */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.12]"
        viewBox="0 0 400 60"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <text x="8%" y="42" fontSize="18" fill="#F59E0B">&#10052;</text>
        <text x="30%" y="18" fontSize="13" fill="#FFFFFF">&#10052;</text>
        <text x="55%" y="40" fontSize="16" fill="#F59E0B">&#10052;</text>
        <text x="78%" y="20" fontSize="14" fill="#FFFFFF">&#10052;</text>
        <text x="93%" y="42" fontSize="15" fill="#F59E0B">&#10052;</text>
      </svg>

      <div
        className="relative max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-center gap-3 text-center animate-in fade-in slide-in-from-top-1 duration-500 motion-reduce:animate-none"
      >
        <span aria-hidden="true" className="text-amber-300 text-sm">&#10052;</span>
        <p className="text-sm sm:text-base font-semibold text-white/95">
          {t("navidad.saludo")}{" "}
          <span className="hidden sm:inline text-white/70 font-normal">
            — {t("navidad.mensaje")}
          </span>
        </p>
        <span aria-hidden="true" className="text-amber-300 text-sm">&#10052;</span>
        <button
          type="button"
          onClick={close}
          aria-label={t("navidad.cerrar")}
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-white/40 hover:text-white/80 transition-colors"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
            <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </section>
  );
}
