/**
 * Ventana de inscripción autoprogramada — zona horaria America/Caracas (Venezuela)
 *
 * Reglas (centradas aquí para que servidor y UI nunca diverjan):
 *  - `registrationOpensAt` / `registrationClosesAt` se guardan en UTC (ISO).
 *    El admin las escribe como hora local de Venezuela (datetime-local) y se
 *    convierten con `caracasWallClockToUtc`.
 *  - Venezuela usa UTC-4 de forma permanente (sin horario de verano desde
 *    2016); el offset se calcula con Intl para robustez, no hardcodeado.
 *  - Si NO hay fechas configuradas, la inscripción está ABIERTA: los eventos
 *    existentes siguen funcionando igual (cero breaking).
 *  - `registrationForceOpen` (admin) fuerza la apertura ignorando la ventana.
 *  - El estado `before` / `after` solo bloquea; el mensaje público siempre
 *    se muestra en hora de Venezuela.
 */

export const CARACAS_TZ = "America/Caracas";
export const CARACAS_TZ_LABEL = "hora de Venezuela";

/** Offset (ms) de una zona horaria en un instante dado */
function getZoneOffsetMs(date: Date, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, string> = {};
  for (const p of dtf.formatToParts(date)) map[p.type] = p.value;
  let hour = Number(map.hour);
  if (hour === 24) hour = 0; // quirk de hour12:false en algunos runtimes
  const asUTC = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    hour,
    Number(map.minute),
    Number(map.second)
  );
  return asUTC - date.getTime();
}

/** Detecta si el string trae zona horaria explícita (Z o ±hh:mm / ±hhmm) */
function hasExplicitTimeZone(s: string): boolean {
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(s.trim());
}

/**
 * Normaliza CUALQUIER valor guardado de la ventana a un instante UTC único,
 * para que servidor y navegador comparen SIEMPRE el mismo instante en hora
 * de Venezuela (UTC-4) sin depender de la zona del servidor ni del cliente:
 *  - Date          → se usa tal cual (ya es un instante absoluto).
 *  - ISO con Z/u offset explícito → instante absoluto (new Date).
 *  - Reloj de pared sin zona ("YYYY-MM-DDTHH:mm[:ss]" o con espacio) → se
 *    interpreta como hora de Venezuela (UTC-4) vía caracasWallClockToUtc.
 *    Así un valor sin Z jamás se parsea como hora local del servidor
 *    (UTC) ni del visitante: los dos lados ven la misma hora Caracas.
 *  - vacío/inválido → null (sin límite).
 */
export function parseWindowValueToUtc(value: unknown): Date | null {
  if (value instanceof Date) {
    return isNaN(value.getTime()) ? null : value;
  }
  const s = String(value ?? "").trim();
  if (!s) return null;
  if (hasExplicitTimeZone(s)) {
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  }
  const normalized = s.includes(" ") && !s.includes("T")
    ? s.replace(" ", "T")
    : s;
  return caracasWallClockToUtc(normalized);
}

/**
 * Convierte un valor de <input type="datetime-local"> ("YYYY-MM-DDTHH:mm")
 * interpretado como hora de Venezuela → Date en UTC.
 * Devuelve null si el formato es inválido.
 */
export function caracasWallClockToUtc(datetimeLocal: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(
    String(datetimeLocal || "").trim()
  );
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const guess = Date.UTC(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h),
    Number(mi),
    Number(s || "0")
  );
  const offsetMs = getZoneOffsetMs(new Date(guess), CARACAS_TZ);
  const utc = new Date(guess - offsetMs);
  return isNaN(utc.getTime()) ? null : utc;
}

/**
 * Date (UTC) → valor para <input type="datetime-local"> en hora Caracas.
 * Usado para prellenar el formulario de edición del evento.
 */
export function utcToCaracasDatetimeLocal(
  dateLike: string | Date | null | undefined
): string {
  if (!dateLike) return "";
  const d = typeof dateLike === "string" ? new Date(dateLike) : dateLike;
  if (isNaN(d.getTime())) return "";
  const dtf = new Intl.DateTimeFormat("en-CA", {
    timeZone: CARACAS_TZ,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const map: Record<string, string> = {};
  for (const p of dtf.formatToParts(d)) map[p.type] = p.value;
  let hour = map.hour;
  if (hour === "24") hour = "00";
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}`;
}

/** Fecha legible en hora de Venezuela: "20 dic 2026, 08:00 a. m." · "Dec 20, 2026, 8:00 AM" (en) */
export function formatCaracasDateTime(
  dateLike: string | Date | null | undefined,
  lang?: "es" | "en"
): string {
  if (!dateLike) return "";
  const d = typeof dateLike === "string" ? new Date(dateLike) : dateLike;
  if (isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-VE", {
    timeZone: CARACAS_TZ,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

export type RegistrationWindowState = "open" | "before" | "after";

export interface RegistrationWindowInfo {
  /** Estado efectivo de la ventana */
  state: RegistrationWindowState;
  /** true si la inscripción está permitida en este instante */
  isOpen: boolean;
  /** true si el admin forzó la apertura */
  forced: boolean;
  /** Mensaje público listo para mostrar (en hora de Venezuela) */
  message: string;
  /** Etiquetas legibles para la UI */
  opensAtLabel: string;
  closesAtLabel: string;
  opensAtIso: string | null;
  closesAtIso: string | null;
  /** true si el evento tiene ventana configurada */
  hasWindow: boolean;
}

interface WindowSourceEvent {
  registrationOpensAt?: string | Date | null;
  registrationClosesAt?: string | Date | null;
  registrationForceOpen?: boolean | number | null;
}

/**
 * Evalúa la ventana de inscripción de un evento.
 * Acepta filas crudas de BD (valores ISO en string) o objetos Prisma.
 * Si el evento no tiene fechas configuradas → siempre abierta.
 */
export function evaluateRegistrationWindow(
  event: WindowSourceEvent | null | undefined,
  now: Date = new Date(),
  // Idioma del MENSAJE público (la lógica/las fechas no cambian; los
  // endpoints de inscripción siguen llamando sin lang → español)
  lang: "es" | "en" = "es"
): RegistrationWindowInfo {
  const en = lang === "en";
  const tzLabel = en ? "Caracas time" : CARACAS_TZ_LABEL;
  const forced =
    event?.registrationForceOpen === true ||
    event?.registrationForceOpen === 1;

  // Parseo CANÓNICO en hora de Venezuela (UTC-4): un valor guardado sin zona
  // explícita jamás se interpreta con el reloj local del servidor (UTC) ni del
  // navegador — ambos lados comparan exactamente el mismo instante.
  const opensAt = parseWindowValueToUtc(event?.registrationOpensAt);
  const closesAt = parseWindowValueToUtc(event?.registrationClosesAt);

  const opensAtLabel = opensAt
    ? formatCaracasDateTime(opensAt, lang)
    : "";
  const closesAtLabel = closesAt
    ? formatCaracasDateTime(closesAt, lang)
    : "";

  const hasWindow = Boolean(opensAt || closesAt);

  // Sin ventana configurada → abierta (compatibilidad total)
  if (!hasWindow) {
    return {
      state: "open",
      isOpen: true,
      forced,
      message: "",
      opensAtLabel,
      closesAtLabel,
      opensAtIso: opensAt ? opensAt.toISOString() : null,
      closesAtIso: closesAt ? closesAt.toISOString() : null,
      hasWindow: false,
    };
  }

  if (forced) {
    return {
      state: "open",
      isOpen: true,
      forced: true,
      message: closesAt
        ? en
          ? `Registration open (manually opened by the organizer) — closes ${closesAtLabel} (${tzLabel}).`
          : `Inscripciones abiertas (apertura manual del organizador) — cierran el ${closesAtLabel} (${tzLabel}).`
        : en
          ? "Registration open (manually opened by the organizer)."
          : "Inscripciones abiertas (apertura manual del organizador).",
      opensAtLabel,
      closesAtLabel,
      opensAtIso: opensAt ? opensAt.toISOString() : null,
      closesAtIso: closesAt ? closesAt.toISOString() : null,
      hasWindow: true,
    };
  }

  if (opensAt && now < opensAt) {
    return {
      state: "before",
      isOpen: false,
      forced: false,
      message: en
        ? `Registration opens on ${opensAtLabel} (${tzLabel}). Get ready!`
        : `Las inscripciones abren el ${opensAtLabel} (${tzLabel}). ¡Prepárate!`,
      opensAtLabel,
      closesAtLabel,
      opensAtIso: opensAt.toISOString(),
      closesAtIso: closesAt ? closesAt.toISOString() : null,
      hasWindow: true,
    };
  }

  if (closesAt && now > closesAt) {
    return {
      state: "after",
      isOpen: false,
      forced: false,
      message: en
        ? `Registration closed on ${closesAtLabel} (${tzLabel}).`
        : `Las inscripciones cerraron el ${closesAtLabel} (${tzLabel}).`,
      opensAtLabel,
      closesAtLabel,
      opensAtIso: opensAt ? opensAt.toISOString() : null,
      closesAtIso: closesAt.toISOString(),
      hasWindow: true,
    };
  }

  // Dentro de la ventana
  return {
    state: "open",
    isOpen: true,
    forced: false,
    message: closesAt
      ? en
        ? `Registration is open! It closes on ${closesAtLabel} (${tzLabel}).`
        : `¡Inscripciones abiertas! Cierran el ${closesAtLabel} (${tzLabel}).`
      : en
        ? "Registration is open!"
        : "¡Inscripciones abiertas!",
    opensAtLabel,
    closesAtLabel,
    opensAtIso: opensAt ? opensAt.toISOString() : null,
    closesAtIso: closesAt ? closesAt.toISOString() : null,
    hasWindow: true,
  };
}

/**
 * Normaliza el campo de correos de notificación del organizador:
 * separa por coma / punto y coma / espacios, valida formato básico y
 * deduplica. Devuelve el string limpio para guardar en BD.
 */
export function normalizeNotificationEmails(raw: string): string {
  const list = String(raw || "")
    .split(/[,;\s]+/)
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s));
  return Array.from(new Set(list)).join(",");
}
