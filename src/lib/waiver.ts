/**
 * ============================================================
 * Liberación de Responsabilidad — generador isomórfico del documento.
 *
 * Cada evento tiene SIEMPRE su plantilla de liberación generada
 * automáticamente con los datos y la fecha del evento (título, fecha,
 * organizador) — sin carga manual. Con los datos del atleta (y de su
 * compañero/a de dupla) el mismo generador produce el documento
 * pre-rellenado listo para descargar e imprimir.
 *
 * - Texto base: mismas cláusulas del componente LiabilityWaiver.tsx
 *   (única fuente de verdad legal del proyecto).
 * - Tokens HMAC para el enlace pre-rellenado: el documento con datos
 *   personales solo se abre con ?reg=<id>&t=<firma> — la firma es
 *   irrefabricable sin el secreto (mismo secreto que las sesiones:
 *   AUTH_SECRET || TOKEN_SECRET).
 * - Server-only por los helpers de firma (crypto); el texto puro es
 *   reutilizable en cualquier runtime.
 * ============================================================
 */

import { formatEventDate } from "@/lib/date-utils";
import { hmacSign, hmacVerify } from "@/lib/token-hmac";

// ── Secreto de las firmas del enlace (mismo criterio que user-auth.ts) ──
const WAIVER_SECRET =
  process.env.AUTH_SECRET ||
  process.env.TOKEN_SECRET ||
  "vzlabike-admin-secret-key";

/** Base pública del sitio para construir enlaces de documentos (correos).
 *  Fallback: el deployment ACTIVO de Vercel (vzlabike-and-run.vercel.app) —
 *  el dominio vzlabikeandrun.com hoy no sirve la app (queda en una pantalla
 *  de verificación y ningún enlace del correo llegaría a su destino).
 *  Si se configura NEXT_PUBLIC_BASE_URL, ese valor SIEMPRE gana. */
export const APP_BASE_URL =
  process.env.NEXT_PUBLIC_BASE_URL || "https://vzlabike-and-run.vercel.app";

// ── Tipos ────────────────────────────────────────────────────────

export interface WaiverAthlete {
  nombre: string;
  cedula: string;
  fechaNacimiento?: string | null; // ISO o DD/MM/YYYY — para la edad
  edad?: number | null;
  /** Modalidad/distancia inscrita (ej. "5 KM", "MTB 40 KM") */
  distancia?: string | null;
  /** Categoría asignada al momento de aprobar la inscripción */
  categoria?: string | null;
  /** Dorsal asignado (null = en asignación) */
  dorsal?: number | null;
}

export interface WaiverEventData {
  title: string;
  date: string | Date;
  organizer?: string | null;
  location?: string | null;
  /** Disciplina del evento: "RUNNING" | "CICLISMO" (para encabezado legal) */
  disciplina?: string | null;
}

// ── Texto del documento ──────────────────────────────────────────

/** Fecha legible en MAYÚSCULAS para el cuerpo legal ("12 DE ABRIL DE 2026") */
function legalDate(date: WaiverEventData["date"]): string {
  const formatted = date
    ? formatEventDate(String(date), {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "";
  return formatted ? formatted.toUpperCase() : "FECHA POR DEFINIR";
}

/** Edad legible calculada desde la fecha de nacimiento (si viene) */
function ageOf(a: WaiverAthlete): number | null {
  if (typeof a.edad === "number") return a.edad;
  if (!a.fechaNacimiento) return null;
  const d = new Date(a.fechaNacimiento);
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age;
}

/** Bloque de identificación de un integrante (atleta o compañero de dupla) */
function athleteLines(label: string, a: WaiverAthlete): string {
  const age = ageOf(a);
  const lines = [
    `${label}:`,
    `  Nombre completo: ${a.nombre || "—"}`,
    `  Cédula de identidad: ${a.cedula || "—"}`,
  ];
  if (age !== null && !isNaN(age)) lines.push(`  Edad: ${age} años`);
  if (a.distancia) lines.push(`  Modalidad/Distancia: ${a.distancia}`);
  if (a.categoria) lines.push(`  Categoría: ${a.categoria}`);
  if (typeof a.dorsal === "number")
    lines.push(`  Dorsal: #${a.dorsal}`);
  return lines.join("\n");
}

/**
 * Documento completo de la Declaración de Liberación de Responsabilidad.
 * Sin `athlete`: plantilla del evento (datos y fecha del evento, sin datos
 * personales). Con `athlete`: documento pre-rellenado para descargar,
 * imprimir y firmar; con `partner` se identifican ambos integrantes de la dupla.
 */
export function generateWaiverDocument(params: {
  event: WaiverEventData;
  athlete?: WaiverAthlete | null;
  partner?: WaiverAthlete | null;
  /** true = los dos integrantes firman (dupla) */
  isDupla?: boolean;
}): string {
  const { event, athlete, partner, isDupla } = params;
  const date = legalDate(event.date);
  const title = (event.title || "EVENTO DEPORTIVO").toUpperCase();
  const org = (event.organizer || "VZLABIKE AND RUN®").toUpperCase();
  const lugar = event.location ? `\nLugar: ${event.location}` : "";

  const header = `DECLARACIÓN DE LIBERACIÓN DE RESPONSABILIDAD
Evento: ${title}
Fecha: ${date}${lugar}
Organizador: ${org}`;

  const identification = athlete
    ? `\n\nDATOS DEL PARTICIPANTE\n${athleteLines(
        isDupla ? "INTEGRANTE 1" : "ATLETA",
        athlete
      )}${
        isDupla && partner
          ? `\n\n${athleteLines("INTEGRANTE 2 (DUPLA)", partner)}`
          : ""
      }`
    : "";

  const signatureBlock = athlete
    ? `\n\nFIRMAS\n${
        isDupla
          ? `Integrante 1 — Nombre: ${athlete?.nombre || "____________________"}   Cédula: ${
              athlete?.cedula || "____________"
            }   Firma: ____________________   Fecha: ____/____/______\n\nIntegrante 2 — Nombre: ${
              partner?.nombre || "____________________"
            }   Cédula: ${partner?.cedula || "____________"}   Firma: ____________________   Fecha: ____/____/______`
          : `Nombre: ${athlete.nombre || "____________________"}   Cédula: ${
              athlete.cedula || "____________"
            }   Firma: ____________________   Fecha: ____/____/______`
      }`
    : `\n\nFIRMA DEL PARTICIPANTE\nNombre: ____________________   Cédula: ____________   Firma: ____________________   Fecha: ____/____/______`;

  return `${header}${identification}

Declaro de manera libre, espontánea y voluntaria que:

1. He decidido participar en la "${title} EL ${date}", organizada por ${org} (en adelante, "los Organizadores").

2. La inscripción a la Carrera únicamente me da el derecho de participar en la misma.

3. Estoy en perfectas condiciones físicas, mentales, de salud y que no padezco ninguna enfermedad, lesión y/o incapacidad y/o condición que me inhabilite para participar en la Carrera ni que haga aconsejable no participar en la misma.

4. Estoy adecuadamente informado(a) de que debo estar entrenado(a) para participar en la misma y realizar un esfuerzo físico.

5. Estoy enterado de las recomendaciones deportivas y médicas que debo adoptar para participar apropiadamente en la Carrera, teniendo en cuenta mi condición física y circunstancias personales.

6. Conozco, asumo y acepto todos los riesgos asociados con mi participación en la Carrera incluyendo, pero no limitados a caídas y accidentes, enfermedades e incluso lesiones o fallecimiento, generadas entre otras razones, por mis antecedentes médicos o clínicos, y en general todo el riesgo que declaro conocido y valorado por mí, en razón a que la actividad durante el desarrollo de la Carrera se encontrará bajo mi control y ejecución exclusiva como participante. Como consecuencia de lo anterior, en mi nombre y en el de cualquier persona que actúe en mi representación, libero a los Organizadores de la Carrera, patrocinadores y/o representantes y sucesores, de todo reclamo o responsabilidad de cualquier tipo que surja como consecuencia de mi participación en este evento. Así mismo exonero de responsabilidad a los Organizadores, patrocinadores y/o sus representantes.

7. Igualmente declaro que conozco y he leído el presente reglamento de la Carrera, el cual también está publicado en cualquiera de los lugares de inscripción (virtual) en el siguiente sitio web: www.vzlabikeandrun.com y declaro que entiendo que sin excepción alguna está prohibido por parte de los inscritos a la carrera, la realización de actividades publicitarias, promocionales y de marcas diferentes a las organizadas por los patrocinadores oficiales del evento y autorizadas por la Organización de la Carrera.

8. NO REEMBOLSO: la inscripción NO es reembolsable bajo ninguna circunstancia, SALVO causas naturales o de fuerza mayor debidamente dispuestas y comunicadas por la Organización (suspensión, cancelación o reprogramación del evento por razones de fuerza mayor). El pago aprobado es definitivo y no admite devolución por cambio de planes, ausencia el día del evento o cualquier otra causa no atribuible a la Organización.

9. NO TRANSFERIBILIDAD: el número de corredor (dorsal) y el chip de cronometraje son PERSONALES E INTRANSFERIBLES. Ceder, vender o traspasar el dorsal o el material ya retirado a otra persona, SIN AVISO PREVIO Y SIN AUTORIZACIÓN EXPRESA de la Organización, altera las clasificaciones y premiaciones, puede constituir fraude o suplantación de identidad, y acarrea la descalificación inmediata y las demás sanciones previstas en el reglamento del evento.

"${title} EL ${date}", organizada por ${org} (en adelante, "la Carrera") es un evento privado y por tal razón se reserva el derecho de admisión y permanencia de las personas que no cumplan con esta condición.

Autorizo a los Organizadores y patrocinadores de "${title} EL ${date}", organizada por ${org} (en adelante, "la Carrera") para usar fotografías, películas, videos, grabaciones y cualquier otro medio por el cual se haya registrado la Carrera en los que se encuentre mi imagen, para cualquier uso legítimo de los mismos que esté relacionado con la Carrera (incluyendo usos publicitarios, sin compensación u obligación económica alguna), sin que haya lugar a ningún pago por este concepto.${signatureBlock}

Documento generado automáticamente por Venezuela Bike and Run — presentarlo impreso y firmado el día del evento.`;
}

// ── Versión COMPACTA para el PDF de UNA SOLA HOJA ────────────────

/**
 * Documento de Liberación de Responsabilidad CONDENSADO para el PDF
 * descargable que el atleta imprime: mismas cláusulas legales (voluntariedad,
 * salud/entrenamiento, riesgos y exoneración, reglamento publicado, no
 * reembolso, no transferibilidad, evento privado y autorización de imagen)
 * redactadas de forma compacta para que — combinado con el modo compacto del
 * generador de PDF — quepa ESTRICRAMENTE en UNA SOLA HOJA A4.
 *
 * El texto completo para pantalla sigue siendo generateWaiverDocument
 * (intacto): esta variante SOLO alimenta el PDF de descarga directa.
 * Texto 100% Venezuela Bike and Run — sin referencias a terceros ajenos.
 */
export function generateWaiverCompactDocument(params: {
  event: WaiverEventData;
  athlete?: WaiverAthlete | null;
  partner?: WaiverAthlete | null;
  isDupla?: boolean;
}): string {
  const { event, athlete, partner, isDupla } = params;
  const date = legalDate(event.date);
  const title = (event.title || "EVENTO DEPORTIVO").toUpperCase();
  const org = (event.organizer || "VZLABIKE AND RUN®").toUpperCase();
  const lugarLine = event.location ? `Lugar: ${event.location}` : "";

  const header = [
    "DECLARACIÓN DE LIBERACIÓN DE RESPONSABILIDAD",
    `Evento: ${title}`,
    `Fecha: ${date}`,
    lugarLine,
    `Organizador: ${org}`,
  ]
    .filter(Boolean)
    .join("\n");

  const identification = athlete
    ? `\n\nDATOS DEL PARTICIPANTE\n${athleteLines(
        isDupla ? "INTEGRANTE 1" : "ATLETA",
        athlete
      )}${
        isDupla && partner
          ? `\n\n${athleteLines("INTEGRANTE 2 (DUPLA)", partner)}`
          : ""
      }`
    : "\n\nDATOS DEL PARTICIPANTE\n  Nombre completo: ____  Cédula: ____  Dorsal: ____";

  const clauses = `Declaro de manera libre, espontánea y voluntaria que participo en la "${title} EL ${date}", organizada por ${org} (en adelante, "los Organizadores"), y que:

1. Estoy en perfectas condiciones físicas, mentales y de salud; no padezco enfermedad, lesión, incapacidad ni condición que me inhabilite para participar, y estoy adecuadamente entrenado(a) para el esfuerzo físico que la Carrera exige. Conozco y adopto las recomendaciones deportivas y médicas necesarias atendiendo a mi condición física y circunstancias personales.

2. Conozco, asumo y acepto todos los riesgos de mi participación, incluyendo caídas, accidentes, lesiones o incluso fallecimiento, y declaro que la actividad durante la Carrera está bajo mi control y ejecución exclusiva. Por tanto, en mi nombre y en el de quien actúe en mi representación, LIBERO de toda reclamación o responsabilidad a los Organizadores, patrocinadores, representantes y sucesores.

3. He leído el reglamento de la Carrera, publicado en www.vzlabikeandrun.com, y acepto que está prohibida la realización de actividades publicitarias o promocionales de marcas distintas a las de los patrocinadores oficiales autorizados por la Organización.

4. NO REEMBOLSO: la inscripción NO es reembolsable bajo ninguna circunstancia, SALVO causas naturales o de fuerza mayor dispuestas y comunicadas por la Organización (suspensión, cancelación o reprogramación del evento). El pago aprobado es definitivo y no admite devolución por cambio de planes o ausencia el día del evento.

5. NO TRANSFERIBILIDAD: el número (dorsal) y el chip de cronometraje son PERSONALES E INTRANSFERIBLES; cederlos, venderlos o traspasarlos sin autorización expresa de la Organización altera las clasificaciones y premiaciones, puede constituir fraude o suplantación de identidad y acarrea la descalificación inmediata y las demás sanciones previstas en el reglamento.

6. La Carrera es un evento privado y se reserva el derecho de admisión y permanencia. Autorizo a los Organizadores y patrocinadores a usar fotografías, videos y cualquier registro de mi imagen tomado durante la Carrera para usos legítimos relacionados con ella (incluyendo usos publicitarios, sin compensación u obligación económica alguna).`;

  const signatureBlock = athlete
    ? `\n\nFIRMAS\n${
        isDupla
          ? `Integrante 1 — Nombre: ${
              athlete?.nombre || "____________________"
            }   Cédula: ${athlete?.cedula || "____________"}   Firma: ____________________\nIntegrante 2 — Nombre: ${
              partner?.nombre || "____________________"
            }   Cédula: ${partner?.cedula || "____________"}   Firma: ____________________`
          : `Nombre: ${athlete.nombre || "____________________"}   Cédula: ${
              athlete.cedula || "____________"
            }   Firma: ____________________`
      }\nFecha de firma: ____/____/______`
    : `\n\nFIRMA DEL PARTICIPANTE\nNombre: ____________________   Cédula: ____________   Firma: ____________________\nFecha de firma: ____/____/______`;

  return `${header}${identification}

${clauses}${signatureBlock}

Documento generado automáticamente por Venezuela Bike and Run — presentarlo impreso y firmado el día del evento.`;
}

// ── Enlace firmado del documento pre-rellenado ───────────────────

/** Firma HMAC del id de inscripción para el enlace ?reg=<id>&t=<token> */
export function waiverTokenFor(registrationId: string): string {
  return hmacSign(`waiver:${registrationId}`, WAIVER_SECRET);
}

/** Verificación en tiempo constante del token del enlace */
export function verifyWaiverToken(registrationId: string, token: string): boolean {
  if (!registrationId || !token) return false;
  return hmacVerify(`waiver:${registrationId}`, token, WAIVER_SECRET);
}

/** URL absoluta del documento pre-rellenado (para correos) */
export function waiverUrlFor(
  baseUrl: string,
  eventSlug: string,
  registrationId: string
): string {
  const t = waiverTokenFor(registrationId);
  return `${baseUrl}/eventos/${encodeURIComponent(
    eventSlug
  )}/liberacion?reg=${encodeURIComponent(registrationId)}&t=${encodeURIComponent(
    t
  )}`;
}

/** URL absoluta del PDF PRE-RELLENADO para DESCARGA DIRECTA (correos).
 *  El slug viaja encodeURIComponent: slugs con espacio (ej. «…de-san
 *  sebastian») romperían el href del correo en clientes que cortan la URL
 *  en el espacio — Next decodifica el param y el matching por slug es igual. */
export function waiverPdfUrlFor(
  baseUrl: string,
  eventSlug: string,
  registrationId: string
): string {
  const t = waiverTokenFor(registrationId);
  return `${baseUrl}/api/events/${encodeURIComponent(
    eventSlug
  )}/liberacion/pdf?reg=${encodeURIComponent(registrationId)}&t=${encodeURIComponent(
    t
  )}`;
}
