/**
 * Configuración de temporada / fechas especiales del sitio VBR.
 *
 * ── CÓMO ACTIVAR O QUITAR LA DECORACIÓN NAVIDEÑA ──
 * Cambia NAVIDAD a false después de las fiestas (o amplía la ventana de
 * fechas). Nada más que tocar: todos los detalles navideños del sitio
 * (badge del hero, acentos del pop-up) leen de aquí.
 *
 * La ventana usa hora de Venezuela (America/Caracas): del 1 de diciembre
 * al 6 de enero (Día de Reyes) ambos inclusive.
 */

export const NAVIDAD_ENABLED = true;

const NAVIDAD_START_MONTH = 12; // diciembre
const NAVIDAD_START_DAY = 1;
const NAVIDAD_END_MONTH = 1; // enero
const NAVIDAD_END_DAY = 6; // Día de Reyes

/** Fecha actual en hora Venezuela → [mes (1-12), día (1-31)] */
function caracasMonthDay(now: Date = new Date()): [number, number] {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Caracas",
      month: "numeric",
      day: "numeric",
    }).formatToParts(now);
    const month = Number(parts.find((p) => p.type === "month")?.value || 0);
    const day = Number(parts.find((p) => p.type === "day")?.value || 0);
    return [month, day];
  } catch {
    // Fallback sin zona: usa el reloj del servidor tal cual
    return [now.getMonth() + 1, now.getDate()];
  }
}

/**
 * ¿Estamos dentro de la temporada navideña? (1 dic – 6 ene, hora Venezuela)
 * y el interruptor maestro está encendido.
 */
export function esNavidad(now: Date = new Date()): boolean {
  if (!NAVIDAD_ENABLED) return false;
  const [m, d] = caracasMonthDay(now);
  // Ventana que cruza el año nuevo: 1 dic–31 dic O 1 ene–6 ene
  if (m === NAVIDAD_START_MONTH) return d >= NAVIDAD_START_DAY;
  if (m === NAVIDAD_END_MONTH) return d <= NAVIDAD_END_DAY;
  return false;
}
