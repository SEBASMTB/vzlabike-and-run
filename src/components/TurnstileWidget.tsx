"use client";

/**
 * Widget de Cloudflare Turnstile («No soy un robot»).
 *
 * Verificación humana obligatoria en los formularios públicos de VBR:
 *  - Crear cuenta (/registrarse)
 *  - Inscripción a eventos (Paso 3 del wizard)
 *  - Reenvío de verificación de correo (/registrarse y /iniciar-sesion)
 *
 * Funcionamiento:
 *  - Carga api.js de Turnstile en modo EXPLÍCITO y monta el widget en el
 *    contenedor con la site key (NEXT_PUBLIC_TURNSTILE_SITE_KEY, inyectada
 *    en build time). Tema oscuro por defecto para las páginas zinc-950;
 *    el wizard de inscripción usa "light" para su fondo gris claro.
 *  - `onToken` recibe el token al resolver el reto y "" cuando expira,
 *    falla o se reinicia (los tokens son de UN solo uso y expiran a los
 *    5 minutos; el servidor lo valida con siteverify — src/lib/turnstile.ts).
 *  - El ref expone `reset()` para generar un token fresco tras cada envío
 *    (p. ej. después de un reenvío de correo o de un error del servidor).
 *  - Sin site key configurada el widget NO se monta y los formularios
 *    conservan el flujo previo (deployments de preview sin variables);
 *    el servidor decide de forma independiente con TURNSTILE_SECRET_KEY.
 */

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: Record<string, unknown>
      ) => string | undefined;
      reset: (widgetId?: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

const SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__vbrTurnstileOnload";

export const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";

/** true solo si la site key está configurada en este build */
export const TURNSTILE_ENABLED_CLIENT = Boolean(TURNSTILE_SITE_KEY);

// Carga única y compartida del script (varios widgets por página)
let loadPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Turnstile: sin window (SSR)"));
  }
  if (window.turnstile) return Promise.resolve();
  if (loadPromise) return loadPromise;
  loadPromise = new Promise<void>((resolve, reject) => {
    (window as unknown as Record<string, unknown>).__vbrTurnstileOnload =
      () => resolve();
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener("error", () => {
      // Permite reintentar en un próximo montaje
      loadPromise = null;
      reject(new Error("No se pudo cargar el script de Turnstile"));
    });
    document.head.appendChild(script);
  });
  return loadPromise;
}

export interface TurnstileWidgetHandle {
  /** Genera un token nuevo (tras consumir el anterior) */
  reset: () => void;
}

interface TurnstileWidgetProps {
  /** Token al resolver el reto; "" si expira/falla/se reinicia */
  onToken: (token: string) => void;
  /** Etiqueta para Cloudflare (analytics): registrarse / inscripcion-evento… */
  action?: string;
  /** Tema del widget (el wizard de inscripción usa "light") */
  theme?: "dark" | "light" | "auto";
  className?: string;
}

export const TurnstileWidget = forwardRef<
  TurnstileWidgetHandle,
  TurnstileWidgetProps
>(function TurnstileWidget(
  { onToken, action, theme = "dark", className },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    let cancelled = false;

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        if (widgetIdRef.current) return; // ya montado (StrictMode-safe)
        widgetIdRef.current =
          window.turnstile.render(containerRef.current, {
            sitekey: TURNSTILE_SITE_KEY,
            theme,
            action,
            callback: (token: string) => onTokenRef.current(token),
            "expired-callback": () => onTokenRef.current(""),
            "error-callback": () => onTokenRef.current(""),
            "timeout-callback": () => onTokenRef.current(""),
          }) ?? null;
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // noop
        }
        widgetIdRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action, theme]);

  useImperativeHandle(ref, () => ({
    reset: () => {
      onTokenRef.current("");
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.reset(widgetIdRef.current);
        } catch {
          // noop
        }
      }
    },
  }));

  // Sin site key (preview/builds sin variables): no se monta nada y los
  // formularios mantienen el comportamiento previo.
  if (!TURNSTILE_ENABLED_CLIENT) return null;

  return (
    <div className={className}>
      <div ref={containerRef} className="flex justify-center" />
      {failed && (
        <p className="text-xs text-amber-600 mt-2 text-center">
          No pudimos cargar la verificación de seguridad. Recarga la página e
          intenta de nuevo.
        </p>
      )}
      <p className="text-[10px] text-white/30 dark:text-gray-400 mt-1.5 text-center">
        Protegido por Cloudflare Turnstile ·{" "}
        <a
          href="https://www.cloudflare.com/learning/privacy/what-users-can-expect/"
          target="_blank"
          rel="noreferrer"
          className="underline hover:text-white/50"
        >
          Privacidad
        </a>
      </p>
    </div>
  );
});
