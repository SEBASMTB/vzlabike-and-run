/**
 * Catálogo ÚNICO de asuntos del formulario de contacto
 * (/contacto → POST /api/presupuesto).
 *
 * Una sola fuente de verdad compartida por:
 *  - La vista (ContactSection.tsx): renderiza los 3 grupos con etiquetas ES/EN.
 *  - El endpoint (/api/presupuesto): whitelist server-side del asunto + campos
 *    condicionales OBLIGATORIOS para los asuntos comerciales.
 *  - El correo al equipo (email.ts): el asunto llega SIEMPRE en español claro
 *    en el SUBJECT del aviso, independiente del idioma en que se llenó el
 *    formulario (la organización lee español).
 *
 * Los `value` son claves estables: se guardan en la BD (QuoteRequest.asunto) y
 * NUNCA se traducen ni se renombran sin migración.
 */

export type GrupoAsunto = "atleta" | "comercial" | "otros";

export interface AsuntoContacto {
  /** Clave estable (BD / whitelist / subject) — jamás se traduce */
  value: string;
  grupo: GrupoAsunto;
  /** Etiqueta visible en español */
  es: string;
  /** Etiqueta visible en inglés */
  en: string;
}

export const ASUNTOS_CONTACTO: AsuntoContacto[] = [
  // ── Atleta / Inscripciones ──
  {
    value: "numero-participacion",
    grupo: "atleta",
    es: "Aún no recibo mi número de participación",
    en: "I have not received my race number yet",
  },
  {
    value: "incidencia-pagos",
    grupo: "atleta",
    es: "Incidencia con pagos",
    en: "Payment issue",
  },
  {
    value: "pago-cupos-agotados",
    grupo: "atleta",
    es: "Realicé el pago y se agotaron los cupos",
    en: "I already paid but spots sold out",
  },
  {
    value: "cambio-datos",
    grupo: "atleta",
    es: "Cambio de datos / categoría / modalidad",
    en: "Change of data / category / modality",
  },
  {
    value: "entrega-kits",
    grupo: "atleta",
    es: "Entrega de kits y autorización a terceros",
    en: "Kit pickup and third-party authorization",
  },
  {
    value: "reembolso",
    grupo: "atleta",
    es: "Reembolso",
    en: "Refund",
  },
  {
    value: "resultados-reclamos",
    grupo: "atleta",
    es: "Resultados y reclamos",
    en: "Results and claims",
  },
  {
    value: "consulta-evento",
    grupo: "atleta",
    es: "Consulta sobre evento específico",
    en: "Question about a specific event",
  },
  // ── Comercial / B2B ──
  {
    value: "contratacion-cronometraje",
    grupo: "comercial",
    es: "Contratación del servicio de cronometraje",
    en: "Timing service contract",
  },
  {
    value: "organizar-evento",
    grupo: "comercial",
    es: "Quiero organizar un evento",
    en: "I want to organize an event",
  },
  {
    value: "alquiler-infraestructura",
    grupo: "comercial",
    es: "Alquiler de pantalla LED e infraestructura",
    en: "LED screen and infrastructure rental",
  },
  {
    value: "inscripciones-corporativas",
    grupo: "comercial",
    es: "Inscripciones corporativas / clubes",
    en: "Corporate / club registrations",
  },
  {
    value: "patrocinio",
    grupo: "comercial",
    es: "Patrocinio de eventos",
    en: "Event sponsorship",
  },
  {
    value: "medallas-dorsales",
    grupo: "comercial",
    es: "Medallas, dorsales y material de evento",
    en: "Medals, bibs and event material",
  },
  {
    // Asunto del COTIZADOR «Cotiza tu Evento» (/cotizar, wizard 4 pasos).
    // El wizard manda SIEMPRE este asunto a /api/cotizar (endpoint propio);
    // también queda visible en el selector del formulario de contacto para
    // quien llegue desde ahí. NO está en ASUNTOS_COMERCIALES: el wizard ya
    // exige sus propios datos (modalidad, recorrido, volumen y extras) y no
    // debe pedir cédula/RIF que el wizard no recoge.
    value: "cotiza-evento",
    grupo: "comercial",
    es: "Cotiza tu Evento (cronometraje y organización)",
    en: "Quote your Event (timing and organization)",
  },
  // ── Otros ──
  {
    value: "proveedor",
    grupo: "otros",
    es: "Quiero ser proveedor de VBR",
    en: "I want to become a VBR supplier",
  },
  {
    value: "empleo-staff",
    grupo: "otros",
    es: "Oportunidad de empleo / staff",
    en: "Job / staff opportunity",
  },
  {
    value: "prensa",
    grupo: "otros",
    es: "Prensa y medios",
    en: "Press and media",
  },
  {
    value: "soporte-cuenta",
    grupo: "otros",
    es: "Soporte técnico de mi cuenta",
    en: "Technical support for my account",
  },
  {
    value: "otro",
    grupo: "otros",
    es: "Otro requerimiento",
    en: "Other request",
  },
];

/** Encabezados de los 3 grupos del selector (render con SelectLabel). */
export const GRUPOS_ASUNTO: Array<{
  id: GrupoAsunto;
  es: string;
  en: string;
}> = [
  { id: "atleta", es: "Atleta / Inscripciones", en: "Athlete / Registrations" },
  { id: "comercial", es: "Comercial / B2B", en: "Commercial / B2B" },
  { id: "otros", es: "Otros", en: "Others" },
];

/** Whitelist server-side: todo value válido del selector. */
export const ASUNTOS_SET = new Set(ASUNTOS_CONTACTO.map((a) => a.value));

/**
 * Asuntos COMERCIALES: exigen los 6 campos de calificación del evento
 * (cédula, RIF/empresa, fecha estimada, ciudad, disciplina y cantidad
 * estimada de atletas) para filtrar cotizaciones serias desde el primer
 * contacto. Validado en cliente (zod superRefine) Y en servidor (400).
 */
export const ASUNTOS_COMERCIALES = new Set([
  "contratacion-cronometraje",
  "organizar-evento",
  "alquiler-infraestructura",
  "inscripciones-corporativas",
]);

/**
 * Asuntos que muestran la nota informativa del Reglamento General vigente:
 * reembolsos (solo fuerza mayor) y reclamos de resultados (20 min por
 * escrito, solo el atleta afectado, depósito de $50 condicional).
 */
export const ASUNTOS_REGLAMENTO = new Set(["reembolso", "resultados-reclamos"]);

export function asuntoContacto(value: string): AsuntoContacto | undefined {
  return ASUNTOS_CONTACTO.find((a) => a.value === value);
}

/** Etiqueta del asunto SIEMPRE en español (correo al equipo). */
export function asuntoLabelEs(value: string): string {
  return asuntoContacto(value)?.es || value;
}
