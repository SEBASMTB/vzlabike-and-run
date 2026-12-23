/**
 * TALLAS DE FRANELA / PRENDA — catálogo maestro y configuración POR EVENTO.
 *
 * El organizador selecciona en el panel (Módulo 6 · Kit) qué tallas están
 * activas en CADA evento (ej. Divina Pastora: talla 4; otros: S,M,L o
 * S,M,L,XL,2XL,3XL; infantiles: 4,6,8,10,12). El formulario público muestra
 * ÚNICAMENTE las tallas habilitadas para ese evento.
 *
 * Compatibilidad retroactiva (SIN romper datos ni cédulas guardadas):
 *  - Event.shirtSizesEnabled "" (vacío/corrupto) = evento LEGADO sin
 *    configuración → fallback clásico sin fallar (franela XS–XXL, maillot
 *    XS–3XL), exactamente el comportamiento anterior.
 *  - Tallas legadas SS / XXL / XXXL ya guardadas en inscripciones anteriores
 *    siguen siendo válidas y legibles en panel, filtros, conteos y
 *    exportaciones (nunca se reescriben en la BD).
 */

export interface ShirtSizeOption {
  /** Valor guardado en BD (Registration.shirtSize / Runner.tallaFranela) */
  value: string;
  /** Texto principal del botón/opción */
  label: string;
  /** Texto pequeño debajo (medida, "Infantil", "Talla legada") */
  sub?: string;
}

/**
 * Catálogo maestro ESTANDARIZADO (orden oficial de despliegue):
 * infantiles numéricos 4–14 + adultos XS–3XL. Únicamente estos valores son
 * seleccionables en el editor del panel para NUEVAS configuraciones.
 */
export const SHIRT_SIZES_MASTER: ShirtSizeOption[] = [
  { value: "4", label: "4", sub: "Infantil" },
  { value: "6", label: "6", sub: "Infantil" },
  { value: "8", label: "8", sub: "Infantil" },
  { value: "10", label: "10", sub: "Infantil" },
  { value: "12", label: "12", sub: "Infantil" },
  { value: "14", label: "14", sub: "Infantil" },
  { value: "XS", label: "XS", sub: "Extra Small" },
  { value: "S", label: "S", sub: "Small" },
  { value: "M", label: "M", sub: "Medium" },
  { value: "L", label: "L", sub: "Large" },
  { value: "XL", label: "XL", sub: "Extra Large" },
  { value: "2XL", label: "2XL", sub: "Double Extra Large" },
  { value: "3XL", label: "3XL", sub: "Triple Extra Large" },
];

/**
 * Tallas LEGADAS de registros anteriores (compatibilidad retroactiva):
 * NO forman parte del catálogo maestro ni son seleccionables para nuevas
 * configuraciones, pero siguen siendo válidas al leer/filtrar/exportar
 * inscripciones antiguas (nunca se reescriben).
 */
export const LEGACY_SHIRT_SIZES: ShirtSizeOption[] = [
  { value: "SS", label: "SS", sub: "Talla legada" },
  { value: "XXL", label: "XXL", sub: "Double Extra Large" },
  { value: "XXXL", label: "XXXL", sub: "Talla legada" },
];

const ALL_KNOWN_SIZES: ShirtSizeOption[] = [
  ...SHIRT_SIZES_MASTER,
  ...LEGACY_SHIRT_SIZES,
];

const SIZE_BY_VALUE = new Map<string, ShirtSizeOption>(
  ALL_KNOWN_SIZES.map((s) => [s.value, s])
);

/** Fallback clásico del evento legado SIN configuración (franela XS–XXL) */
const FALLBACK_FRANELA = ["XS", "S", "M", "L", "XL", "XXL"];
/** Fallback clásico del evento legado con maillot/jersey (XS–3XL) */
const FALLBACK_MAILLOT = ["XS", "S", "M", "L", "XL", "2XL", "3XL"];

/**
 * Parsea Event.shirtSizesEnabled (JSON string o array ya parseado) a la
 * lista de valores habilitados: SOLO valores del catálogo maestro, sin
 * duplicados y SIEMPRE en el orden oficial del catálogo (aunque el JSON
 * guardado llegue desordenado). Vacío/corrupto/desconocido → [] (evento
 * legado sin configuración → fallback clásico).
 */
export function parseShirtSizesEnabled(
  raw: string | string[] | null | undefined
): string[] {
  let arr: unknown = raw;
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s) return [];
    try {
      arr = JSON.parse(s);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  const masterOrder = SHIRT_SIZES_MASTER.map((s) => s.value);
  const seen = new Set<string>();
  for (const item of arr) {
    const v = String(item ?? "").trim().toUpperCase();
    if (masterOrder.includes(v) && !seen.has(v)) seen.add(v);
  }
  // Orden oficial del catálogo SIEMPRE (independiente del orden guardado)
  return masterOrder.filter((v) => seen.has(v));
}

/**
 * Serializa a la forma canónica que vive en Event.shirtSizesEnabled:
 * JSON array de valores del catálogo maestro en su orden oficial, sin
 * duplicados; sin selección ([]) → "" para distinguir limpiamente un evento
 * legado sin configuración de una selección explícita real.
 */
export function serializeShirtSizesEnabled(
  raw: string | string[] | null | undefined
): string {
  const values = parseShirtSizesEnabled(raw);
  return values.length > 0 ? JSON.stringify(values) : "";
}

/** Fallback clásico de un evento LEGADO sin configuración (sin fallar) */
export function fallbackShirtSizeValues(maillot: boolean): string[] {
  return maillot ? [...FALLBACK_MAILLOT] : [...FALLBACK_FRANELA];
}

/** Evento mínimo que consumen los helpers (cualquier objeto evento sirve) */
export interface ShirtSizesEventLike {
  shirtSizesEnabled?: string | null;
}

/**
 * Opciones de talla del evento para pintar el selector público:
 *  - con configuración → SOLO las tallas habilitadas (orden del catálogo);
 *  - sin configuración (legado) → fallback clásico del tipo de prenda.
 */
export function shirtSizeOptionsForEvent(
  event: ShirtSizesEventLike | null | undefined,
  maillot: boolean
): ShirtSizeOption[] {
  const enabled = parseShirtSizesEnabled(event?.shirtSizesEnabled);
  const values =
    enabled.length > 0 ? enabled : fallbackShirtSizeValues(maillot);
  return values
    .map((v) => SIZE_BY_VALUE.get(v))
    .filter((s): s is ShirtSizeOption => !!s);
}

/** Valores habilitados del evento (strings, mismo criterio que las opciones) */
export function shirtSizeValuesForEvent(
  event: ShirtSizesEventLike | null | undefined,
  maillot: boolean
): string[] {
  return shirtSizeOptionsForEvent(event, maillot).map((s) => s.value);
}

/**
 * ¿La talla es válida para ESTE evento? Vacía → true (la exigencia de talla
 * la resuelve cada flujo según la prenda sea incluida u opcional). Con
 * configuración explícita SOLO pasan las tallas habilitadas; un evento
 * legado acepta su fallback clásico (franela XS–XXL / maillot XS–3XL).
 */
export function isShirtSizeAllowedForEvent(
  event: ShirtSizesEventLike | null | undefined,
  maillot: boolean,
  size: string | null | undefined
): boolean {
  const v = String(size ?? "").trim().toUpperCase();
  if (!v) return true;
  return shirtSizeValuesForEvent(event, maillot).includes(v);
}

/**
 * Opciones del selector de talla del PERFIL del atleta (mi-perfil y panel
 * de usuarios — dato global, no por evento): catálogo maestro completo; si
 * el atleta ya tiene una talla LEGADA guardada (SS/XXL/XXXL) o un valor no
 * catalogado, se añade al final para que su valor actual siga visible y
 * editable sin perderse (compatibilidad retroactiva — nunca se reescribe).
 */
export function shirtSizeProfileOptions(
  current?: string | null
): ShirtSizeOption[] {
  const cur = String(current ?? "").trim().toUpperCase();
  const opts = [...SHIRT_SIZES_MASTER];
  if (cur && !SHIRT_SIZES_MASTER.some((s) => s.value === cur)) {
    const known = SIZE_BY_VALUE.get(cur);
    opts.push(
      known
        ? { ...known }
        : { value: cur, label: cur, sub: "Talla legada" }
    );
  }
  return opts;
}

/** Orden canónico de tallas (catálogo → legado → desconocidas al final) */
const SIZE_ORDER = new Map<string, number>(
  ALL_KNOWN_SIZES.map((s, i) => [s.value, i])
);

/** Ordena valores de talla en el orden canónico (panel, filtros, conteos) */
export function sortShirtSizeValues(values: string[]): string[] {
  const rank = (v: string) => (SIZE_ORDER.has(v) ? SIZE_ORDER.get(v)! : 1000);
  return [...values].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    return ra !== rb ? ra - rb : a.localeCompare(b);
  });
}
