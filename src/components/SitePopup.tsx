"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import {
  clampPopupBgOverlay,
  cssUrl,
  isLightColor,
  isPopupBgType,
  popupGradientCss,
  type PopupBgType,
} from "@/lib/popup-bg";

/**
 * SitePopup — pop-ups del sitio gestionados desde el panel admin
 * (Admin → Pop-ups). Reglas NO invasivas (exactamente las pedidas):
 *
 *  1. SOLO páginas públicas: jamás en /admin, ni en el flujo de
 *     inscripción (/eventos/[slug]/inscribirse), ni en las páginas de
 *     sesión. En /eventos/[slug] (detalle) TAMPICO se muestra para que
 *     NUNCA tape "Busca tu dorsal" ni moleste a los inscritos consultados
 *     por cédula o cargados por importación.
 *  2. Si el visitante ya INICIÓ SESIÓN no ve pop-ups de audiencia "guests"
 *     (solo el popup navideño de bienvenida los lleva; los "all" sí salen).
 *  3. Si el visitante CERRÓ el pop-up, no vuelve a aparecer — hasta que el
 *     organizador EDITE el pop-up en el panel (se guarda id + updatedAt en
 *     localStorage; una edición nueva vuelve a mostrarlo una vez).
 *  4. Cierre siempre a mano: botón X visible, clic en el fondo y tecla ESC.
 *  5. No bloquea nada crítico: aparece ~700 ms después de cargar (el
 *     contenido ya está pintado) y con click en X/libre vuelve todo.
 */

interface ActivePopup {
  id: string;
  title: string;
  message: string;
  imageUrl: string;
  primaryText: string;
  primaryUrl: string;
  secondaryText: string;
  secondaryUrl: string;
  audience: string;
  updatedAt: string;
  // Fondo configurable del cuadro (validado/normalizado al guardar en el
  // panel: tipo permitido, color hex, preset conocido, overlay 25–85)
  bgType?: string;
  bgColor?: string;
  bgGradient?: string;
  bgImageUrl?: string;
  bgOverlay?: number;
}

const STORAGE_PREFIX = "vbr-popup-closed-";
const SHOW_DELAY_MS = 700;

// Rutas donde el pop-up NUNCA aparece (protegidas a propósito)
const EXACT_BLOCKED = [
  "/iniciar-sesion",
  "/registrarse",
  "/olvidar-contrasena",
  "/restablecer-contrasena",
  "/mi-perfil",
  "/resultados",
];

function isBlockedPath(pathname: string): boolean {
  if (EXACT_BLOCKED.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    return true;
  }
  // Panel admin: jamás pop-ups
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return true;
  // Detalle de evento + inscribirse + inscritos + liberación: sin pop-ups
  // (protege "Busca tu dorsal" y el flujo de los inscritos)
  if (pathname.startsWith("/eventos/")) return true;
  return false;
}

function dismissedVersion(popupId: string): string | null {
  try {
    return window.localStorage.getItem(STORAGE_PREFIX + popupId);
  } catch {
    return null;
  }
}

export function SitePopup() {
  const { t } = useLanguage();
  const [popup, setPopup] = useState<ActivePopup | null>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const checkedRef = useRef(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setPopup((current) => {
      if (current) {
        try {
          // Guarda la versión cerrada: una EDICIÓN posterior del pop-up
          // (updatedAt nuevo) vuelve a mostrarlo una sola vez
          window.localStorage.setItem(
            STORAGE_PREFIX + current.id,
            String(current.updatedAt || "1")
          );
        } catch {
          /* almacenamiento no disponible: simplemente no vuelve a salir en esta sesión */
          try {
            window.sessionStorage.setItem(STORAGE_PREFIX + current.id, "1");
          } catch {
            /* noop */
          }
        }
      }
      return null;
    });
  }, []);

  useEffect(() => {
    if (!mounted || checkedRef.current) return;
    checkedRef.current = true;

    const pathname = window.location.pathname;
    if (isBlockedPath(pathname)) return;

    // Sesión + pop-ups en paralelo; nada se muestra hasta resolver ambos
    const authPromise = fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => Boolean(data?.user))
      .catch(() => false);

    const popupsPromise = fetch("/api/popups/active")
      .then((res) => (res.ok ? res.json() : { popups: [] }))
      .then((data) => (Array.isArray(data?.popups) ? data.popups : []))
      .catch(() => [] as ActivePopup[]);

    Promise.all([authPromise, popupsPromise]).then(([loggedIn, popups]) => {
      const candidate = (popups as ActivePopup[]).find((p) => {
        if (!p || !p.id) return false;
        // Audiencia guests = solo visitantes sin cuenta iniciada
        if (p.audience === "guests" && loggedIn) return false;
        // Ya cerró ESTA versión del pop-up → no molestar
        const seen = dismissedVersion(p.id);
        if (seen && seen === String(p.updatedAt || "1")) return false;
        return true;
      });
      if (!candidate) return;
      // Retraso mínimo: el contenido ya pintó primero (nada bloquea la carga)
      window.setTimeout(() => {
        setPopup(candidate);
        setOpen(true);
      }, SHOW_DELAY_MS);
    });
  }, [mounted]);

  // ESC para cerrar + bloqueo de scroll solo mientras está abierto
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, close]);

  if (!mounted || !open || !popup) return null;

  const isNavidad = (() => {
    try {
      const m = new Date().getMonth() + 1;
      const d = new Date().getDate();
      return (m === 12 && d >= 1) || (m === 1 && d <= 6);
    } catch {
      return false;
    }
  })();

  // ── Fondo configurable del cuadro ─────────────────────────────────────
  // Todo llega ya validado del API; aquí solo se degrada a "none" si algún
  // valor no cuadra (defensa extra en el cliente). La imagen se pinta con
  // cover centrada (NUNCA se estira) y con capa de oscurecimiento 25–85 %
  // para que el texto y los botones se lean siempre bien en móvil y PC.
  const bgTypeRaw: PopupBgType = isPopupBgType(popup.bgType) ? popup.bgType : "none";
  const gradientCss =
    bgTypeRaw === "gradient" ? popupGradientCss(popup.bgGradient || "") : "";
  const bgImageOk =
    !!popup.bgImageUrl &&
    (popup.bgImageUrl.startsWith("data:image/") ||
      /^https?:\/\//i.test(popup.bgImageUrl));
  const effectiveBg: PopupBgType =
    bgTypeRaw === "image"
      ? bgImageOk
        ? "image"
        : "none"
      : bgTypeRaw === "gradient"
      ? gradientCss
        ? "gradient"
        : "none"
      : bgTypeRaw;
  // Texto claro sobre degradados (son oscuros por diseño) e imágenes (la
  // capa de oscurecimiento lo garantiza); sobre color plano lo decide la
  // luminancia del color elegido.
  const lightText =
    effectiveBg === "image" ||
    effectiveBg === "gradient" ||
    (effectiveBg === "color" && !isLightColor(popup.bgColor || ""));
  const overlayOpacity = clampPopupBgOverlay(popup.bgOverlay) / 100;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={popup.title}
      onClick={close}
    >
      {/* Fondo oscuro */}
      <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" />

      <div
        className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fondo configurable del cuadro (capas absolutas bajo el contenido).
            Imagen: bg-cover bg-center — se recorta desde el centro, jamás se
            deforma; + capa negra ajustable (25–85 %) para contraste. */}
        {effectiveBg === "image" && (
          <>
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: cssUrl(popup.bgImageUrl || "") }}
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-black"
              style={{ opacity: overlayOpacity }}
            />
          </>
        )}
        {effectiveBg === "gradient" && (
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{ backgroundImage: gradientCss }}
          />
        )}
        {effectiveBg === "color" && (
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{ backgroundColor: popup.bgColor }}
          />
        )}

        {/* Contenido SIEMPRE por encima del fondo configurable */}
        <div className="relative">
        {/* Barra superior de marca (navideña en temporada) */}
        <div
          className={`h-1.5 w-full ${
            isNavidad
              ? "bg-gradient-to-r from-[#DC2626] via-[#F59E0B] to-[#0F3460]"
              : "gradient-primary"
          }`}
        />

        {/* Botón X SIEMPRE visible (móvil incluido) */}
        <button
          type="button"
          onClick={close}
          aria-label={t("popup.cerrar")}
          className="absolute top-3 right-3 z-10 bg-white/95 hover:bg-white text-gray-600 hover:text-gray-900 border border-gray-200 rounded-full p-1.5 shadow-md transition-colors"
        >
          <X className="size-4" />
        </button>

        {/* Imagen / banner opcional del pop-up */}
        {popup.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={popup.imageUrl}
            alt={popup.title}
            className="w-full max-h-56 object-cover bg-gray-50"
            decoding="async"
          />
        ) : (
          <div className="pt-8 pb-1 flex justify-center">
            <div
              className={`size-14 rounded-full flex items-center justify-center text-2xl font-black text-white ${
                isNavidad
                  ? "bg-gradient-to-br from-[#DC2626] to-[#0F3460]"
                  : "gradient-primary"
              }`}
            >
              {isNavidad ? "\u2726" : "VBR"}
            </div>
          </div>
        )}

        <div className="px-6 pb-6 pt-4 text-center">
          <h2
            className={`text-xl font-extrabold leading-snug ${
              lightText ? "text-white" : "text-[#1A1A2E]"
            }`}
          >
            {popup.title}
          </h2>
          {popup.message && (
            <p
              className={`mt-2 text-sm leading-relaxed whitespace-pre-line ${
                lightText ? "text-white/85" : "text-gray-600"
              }`}
            >
              {popup.message}
            </p>
          )}

          <div className="mt-5 flex flex-col gap-2">
            {popup.primaryText && popup.primaryUrl && (
              <a
                href={popup.primaryUrl}
                className="w-full inline-flex items-center justify-center rounded-lg bg-gradient-to-r from-[#DC2626] to-[#EF4444] px-4 py-2.5 text-sm font-bold text-white shadow hover:from-[#B91C1C] hover:to-[#DC2626] transition-colors"
              >
                {popup.primaryText}
              </a>
            )}
            {popup.secondaryText && popup.secondaryUrl && (
              <a
                href={popup.secondaryUrl}
                className="w-full inline-flex items-center justify-center rounded-lg border border-[#0F3460]/30 bg-white px-4 py-2.5 text-sm font-semibold text-[#0F3460] hover:bg-[#0F3460]/5 transition-colors"
              >
                {popup.secondaryText}
              </a>
            )}
            <button
              type="button"
              onClick={close}
              className={`text-xs underline underline-offset-2 mt-1 transition-colors ${
                lightText
                  ? "text-white/70 hover:text-white"
                  : "text-gray-400 hover:text-gray-600"
              }`}
            >
              {t("popup.seguirNavegando")}
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
