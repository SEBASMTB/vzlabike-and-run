/**
 * Fondos configurables del pop-up (interior del cuadro/tarjeta).
 *
 * Compartido entre el PANEL (Admin → Pop-ups: selector + vista previa),
 * las APIs (validación/normalización) y el SITIO PÚBLICO (<SitePopup />).
 *
 * Reglas de seguridad y legibilidad (exactamente las pedidas):
 *  - El degradado NUNCA es CSS libre: solo presets con id conocido →
 *    imposible inyectar CSS/JS por esta vía.
 *  - El color siempre es #RRGGBB estricto.
 *  - La imagen de fondo se pinta con "cover" desde el centro: nunca se
 *    estira ni se corta feo en móvil o escritorio.
 *  - Sobre imagen SIEMPRE hay una capa de oscurecimiento (25%–85%, por
 *    defecto 50%) para que el texto y los botones sigan leyéndose bien.
 */

export const POPUP_BG_TYPES = ["none", "color", "gradient", "image"] as const;
export type PopupBgType = (typeof POPUP_BG_TYPES)[number];

export const POPUP_BG_OVERLAY_MIN = 25;
export const POPUP_BG_OVERLAY_MAX = 85;
export const POPUP_BG_OVERLAY_DEFAULT = 50;

// Paleta curada (todas probaron bien con el contenido del pop-up). El blanco
// y los claros van primero: son el "casi ninguno" si el organizador quiere
// apenas un tono distinto.
export const POPUP_BG_COLORS: { value: string; es: string; en: string }[] = [
  { value: "#FFFFFF", es: "Blanco", en: "White" },
  { value: "#FFF7ED", es: "Crema", en: "Cream" },
  { value: "#F1F5F9", es: "Gris claro", en: "Light gray" },
  { value: "#0F3460", es: "Azul VBR", en: "VBR blue" },
  { value: "#1A1A2E", es: "Azul noche", en: "Night blue" },
  { value: "#DC2626", es: "Rojo", en: "Red" },
  { value: "#14532D", es: "Verde", en: "Green" },
  { value: "#7C2D12", es: "Marrón", en: "Brown" },
  { value: "#111111", es: "Negro", en: "Black" },
];

// Degradados por preset (id → CSS). Todos son oscuros/profundos a propósito:
// el texto claro blanco siempre contrasta sin necesidad de capa extra.
export const POPUP_BG_GRADIENTS: {
  id: string;
  es: string;
  en: string;
  css: string;
}[] = [
  {
    id: "navidad",
    es: "Navidad VBR",
    en: "VBR Christmas",
    css: "linear-gradient(140deg, #0F3460 0%, #B91C1C 55%, #F59E0B 100%)",
  },
  {
    id: "vbr",
    es: "Rojo → Azul VBR",
    en: "Red → VBR blue",
    css: "linear-gradient(135deg, #DC2626 0%, #0F3460 100%)",
  },
  {
    id: "noche",
    es: "Azul noche",
    en: "Night blue",
    css: "linear-gradient(160deg, #1A1A2E 0%, #0F3460 100%)",
  },
  {
    id: "dorado",
    es: "Dorado",
    en: "Golden",
    css: "linear-gradient(135deg, #7C2D12 0%, #F59E0B 100%)",
  },
  {
    id: "esmeralda",
    es: "Esmeralda",
    en: "Emerald",
    css: "linear-gradient(135deg, #052E16 0%, #14532D 60%, #166534 100%)",
  },
  {
    id: "vino",
    es: "Vino",
    en: "Wine red",
    css: "linear-gradient(140deg, #450A0A 0%, #B91C1C 100%)",
  },
  {
    id: "carbon",
    es: "Carbón",
    en: "Charcoal",
    css: "linear-gradient(135deg, #111827 0%, #374151 100%)",
  },
  {
    id: "atardecer",
    es: "Atardecer",
    en: "Sunset",
    css: "linear-gradient(135deg, #7C2D12 0%, #C2410C 50%, #F59E0B 100%)",
  },
];

export function isPopupBgType(value: unknown): value is PopupBgType {
  return (
    typeof value === "string" &&
    (POPUP_BG_TYPES as readonly string[]).includes(value)
  );
}

export function isPopupBgColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function isPopupBgGradientId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    POPUP_BG_GRADIENTS.some((g) => g.id === value)
  );
}

export function popupGradientCss(id: string): string {
  return POPUP_BG_GRADIENTS.find((g) => g.id === id)?.css ?? "";
}

/** Recorta el porcentaje de oscurecimiento al rango seguro 25–85. */
export function clampPopupBgOverlay(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return POPUP_BG_OVERLAY_DEFAULT;
  return Math.min(POPUP_BG_OVERLAY_MAX, Math.max(POPUP_BG_OVERLAY_MIN, n));
}

/**
 * ¿El color de fondo es claro? (para decidir texto oscuro o claro).
 * Luminancia percibida 0–1; >0.62 se considera claro.
 */
export function isLightColor(hex: string): boolean {
  if (!isPopupBgColor(hex)) return true; // sin color válido → tarjeta blanca
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.62;
}

/** url("…") seguro para background-image inline (escapa comillas). */
export function cssUrl(value: string): string {
  const safe = String(value ?? "")
    .replace(/\\/g, "%5C")
    .replace(/"/g, "%22")
    .replace(/\n/g, "");
  return `url("${safe}")`;
}

/**
 * Normaliza el fondo recibido desde el panel (API admin). Devuelve SIEMPRE
 * valores seguros: tipo válido, color hex, preset conocido, imagen dentro
 * del tope y overlay en rango. Nada de CSS libre jamás.
 */
export function normalizePopupBgInput(body: {
  bgType?: unknown;
  bgColor?: unknown;
  bgGradient?: unknown;
  bgImageUrl?: unknown;
  bgOverlay?: unknown;
  imageUrl?: unknown;
}): {
  bgType: PopupBgType;
  bgColor: string;
  bgGradient: string;
  bgImageUrl: string;
  bgOverlay: number;
} {
  const rawType = isPopupBgType(body.bgType) ? body.bgType : "none";

  // Imagen de fondo con el mismo tope que la imagen/banner del pop-up
  const rawImage = String(body.bgImageUrl ?? "");
  const imageOk =
    (rawImage.startsWith("data:image/") || /^https?:\/\//i.test(rawImage)) &&
    rawImage.length <= 3_500_000;

  const bgType: PopupBgType =
    (rawType === "image" && !imageOk) ||
    (rawType === "gradient" && !isPopupBgGradientId(body.bgGradient)) ||
    (rawType === "color" && !isPopupBgColor(body.bgColor))
      ? "none"
      : rawType;

  return {
    bgType,
    bgColor: bgType === "color" && isPopupBgColor(body.bgColor) ? body.bgColor : "",
    bgGradient:
      bgType === "gradient" && isPopupBgGradientId(body.bgGradient)
        ? body.bgGradient
        : "",
    bgImageUrl: bgType === "image" ? rawImage : "",
    bgOverlay: clampPopupBgOverlay(body.bgOverlay),
  };
}
