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
function ageOf(a?: WaiverAthlete | null): number | null {
  if (!a) return null;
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

  // Disciplina del evento: RUNNING conserva el texto histórico VERBATIM
  // («la Carrera»); CICLISMO recibe la adaptación ciclística (cláusula de
  // casco/bicicleta/rodada, riesgos propios del ciclismo/MTB, vocabulario
  // «la Competencia» y devolución del chip + penalización de $50 USD del
  // PVC — coherentes con el Artículo 7 y el Artículo 13 del reglamento).
  const esCiclismo = String(event.disciplina || "").toUpperCase() === "CICLISMO";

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

  // Cláusulas del cuerpo por disciplina (misma estructura legal; RUNNING
  // es la redacción histórica sin cambios).
  const clausulas = esCiclismo
    ? [
        `1. He decidido participar en la "${title} EL ${date}", organizada por ${org} (en adelante, "los Organizadores").`,
        `2. La inscripción a la Competencia únicamente me da el derecho de participar en la misma.`,
        `3. Estoy en perfectas condiciones físicas, mentales, de salud y que no padezco ninguna enfermedad, lesión y/o incapacidad y/o condición que me inhabilite para participar en la Competencia ni que haga aconsejable no participar en la misma.`,
        `4. Estoy adecuadamente informado(a) de que debo estar entrenado(a) y contar con la destreza técnica necesaria sobre la bicicleta para participar en la misma y realizar el esfuerzo físico que exige la rodada.`,
        `5. Estoy enterado de las recomendaciones deportivas y médicas que debo adoptar para participar apropiadamente en la Competencia, teniendo en cuenta mi condición física y circunstancias personales.`,
        `6. CASCO, BICICLETA Y RODADA: Declaro que participaré con CASCO CERTIFICADO correctamente abrochado durante toda la Competencia, con una bicicleta en buen estado mecánico y adecuada a la modalidad inscrita, y que respetaré durante todo el recorrido las normas de circulación, la señalización y las instrucciones de la Organización.`,
        `7. Conozco, asumo y acepto todos los riesgos asociados con mi participación en la Competencia incluyendo, pero no limitados a caídas y accidentes, colisiones con otros ciclistas, vehículos u obstáculos, fallas mecánicas de la bicicleta, condiciones del terreno o de la vía, enfermedades e incluso lesiones o fallecimiento, generadas entre otras razones, por mis antecedentes médicos o clínicos, y en general todo el riesgo que declaro conocido y valorado por mí, en razón a que la actividad durante el desarrollo de la Competencia se encontrará bajo mi control y ejecución exclusiva como participante. Como consecuencia de lo anterior, en mi nombre y en el de cualquier persona que actúe en mi representación, libero a los Organizadores de la Competencia, patrocinadores y/o representantes y sucesores, de todo reclamo o responsabilidad de cualquier tipo que surja como consecuencia de mi participación en este evento. Así mismo exonero de responsabilidad a los Organizadores, patrocinadores y/o sus representantes.`,
        `8. Igualmente declaro que conozco y he leído el presente reglamento de la Competencia, el cual también está publicado en cualquiera de los lugares de inscripción (virtual) en el siguiente sitio web: www.vzlabikeandrun.com y declaro que entiendo que sin excepción alguna está prohibido por parte de los inscritos a la Competencia, la realización de actividades publicitarias, promocionales y de marcas diferentes a las organizadas por los patrocinadores oficiales del evento y autorizadas por la Organización de la Competencia.`,
        `9. NO REEMBOLSO: la inscripción NO es reembolsable bajo ninguna circunstancia, SALVO causas naturales o de fuerza mayor debidamente dispuestas y comunicadas por la Organización (suspensión, cancelación o reprogramación del evento por razones de fuerza mayor). El pago aprobado es definitivo y no admite devolución por cambio de planes, ausencia el día del evento o cualquier otra causa no atribuible a la Organización.`,
        `10. NO TRANSFERIBILIDAD Y CHIP: el número de manubrio (dorsal), el chip de cronometraje y el PVC entregado con él son PERSONALES E INTRANSFERIBLES. Ceder, vender o traspasar el dorsal o el material ya retirado a otra persona, SIN AVISO PREVIO Y SIN AUTORIZACIÓN EXPRESA de la Organización, altera las clasificaciones y premiaciones, puede constituir fraude o suplantación de identidad, y acarrea la descalificación inmediata y las demás sanciones previstas en el reglamento del evento. El chip de cronometraje es propiedad de Venezuela Bike and Run y DEBE devolverse al finalizar la competencia en la zona de meta; en caso de extravío, daño, corte o modificación del PVC o del chip, el participante deberá pagar el monto de $50.00 USD por concepto de reposición.`,
      ]
    : [
        `1. He decidido participar en la "${title} EL ${date}", organizada por ${org} (en adelante, "los Organizadores").`,
        `2. La inscripción a la Carrera únicamente me da el derecho de participar en la misma.`,
        `3. Estoy en perfectas condiciones físicas, mentales, de salud y que no padezco ninguna enfermedad, lesión y/o incapacidad y/o condición que me inhabilite para participar en la Carrera ni que haga aconsejable no participar en la misma.`,
        `4. Estoy adecuadamente informado(a) de que debo estar entrenado(a) para participar en la misma y realizar un esfuerzo físico.`,
        `5. Estoy enterado de las recomendaciones deportivas y médicas que debo adoptar para participar apropiadamente en la Carrera, teniendo en cuenta mi condición física y circunstancias personales.`,
        `6. Conozco, asumo y acepto todos los riesgos asociados con mi participación en la Carrera incluyendo, pero no limitados a caídas y accidentes, enfermedades e incluso lesiones o fallecimiento, generadas entre otras razones, por mis antecedentes médicos o clínicos, y en general todo el riesgo que declaro conocido y valorado por mí, en razón a que la actividad durante el desarrollo de la Carrera se encontrará bajo mi control y ejecución exclusiva como participante. Como consecuencia de lo anterior, en mi nombre y en el de cualquier persona que actúe en mi representación, libero a los Organizadores de la Carrera, patrocinadores y/o representantes y sucesores, de todo reclamo o responsabilidad de cualquier tipo que surja como consecuencia de mi participación en este evento. Así mismo exonero de responsabilidad a los Organizadores, patrocinadores y/o sus representantes.`,
        `7. Igualmente declaro que conozco y he leído el presente reglamento de la Carrera, el cual también está publicado en cualquiera de los lugares de inscripción (virtual) en el siguiente sitio web: www.vzlabikeandrun.com y declaro que entiendo que sin excepción alguna está prohibido por parte de los inscritos a la carrera, la realización de actividades publicitarias, promocionales y de marcas diferentes a las organizadas por los patrocinadores oficiales del evento y autorizadas por la Organización de la Carrera.`,
        `8. NO REEMBOLSO: la inscripción NO es reembolsable bajo ninguna circunstancia, SALVO causas naturales o de fuerza mayor debidamente dispuestas y comunicadas por la Organización (suspensión, cancelación o reprogramación del evento por razones de fuerza mayor). El pago aprobado es definitivo y no admite devolución por cambio de planes, ausencia el día del evento o cualquier otra causa no atribuible a la Organización.`,
        `9. NO TRANSFERIBILIDAD: el número de corredor (dorsal) y el chip de cronometraje son PERSONALES E INTRANSFERIBLES. Ceder, vender o traspasar el dorsal o el material ya retirado a otra persona, SIN AVISO PREVIO Y SIN AUTORIZACIÓN EXPRESA de la Organización, altera las clasificaciones y premiaciones, puede constituir fraude o suplantación de identidad, y acarrea la descalificación inmediata y las demás sanciones previstas en el reglamento del evento.`,
      ];

  const privado = esCiclismo
    ? `"${title} EL ${date}", organizada por ${org} (en adelante, "la Competencia") es un evento privado y por tal razón se reserva el derecho de admisión y permanencia de las personas que no cumplan con esta condición.`
    : `"${title} EL ${date}", organizada por ${org} (en adelante, "la Carrera") es un evento privado y por tal razón se reserva el derecho de admisión y permanencia de las personas que no cumplan con esta condición.`;

  const imagen = esCiclismo
    ? `Autorizo a los Organizadores y patrocinadores de "${title} EL ${date}", organizada por ${org} (en adelante, "la Competencia") para usar fotografías, películas, videos, grabaciones y cualquier otro medio por el cual se haya registrado la Competencia en los que se encuentre mi imagen, para cualquier uso legítimo de los mismos que esté relacionado con la Competencia (incluyendo usos publicitarios, sin compensación u obligación económica alguna), sin que haya lugar a ningún pago por este concepto.`
    : `Autorizo a los Organizadores y patrocinadores de "${title} EL ${date}", organizada por ${org} (en adelante, "la Carrera") para usar fotografías, películas, videos, grabaciones y cualquier otro medio por el cual se haya registrado la Carrera en los que se encuentre mi imagen, para cualquier uso legítimo de los mismos que esté relacionado con la Carrera (incluyendo usos publicitarios, sin compensación u obligación económica alguna), sin que haya lugar a ningún pago por este concepto.`;

  return `${header}${identification}

Declaro de manera libre, espontánea y voluntaria que:

${clausulas.join("\n\n")}

${privado}

${imagen}${signatureBlock}

Documento generado automáticamente por Venezuela Bike and Run — presentarlo impreso y firmado el día del evento.`;
}

// ── Versión de UNA SOLA HOJA CARTA (PDF de descarga directa) ─────

/**
 * Declaración de Liberación de Responsabilidad — PLANTILLA DINÁMICA
 * SIMPLIFICADA (reemplaza el texto largo que salía en 2 páginas).
 *
 * Cada evento (Media Maratón de San Sebastián, La Divina Pastora, carreras
 * de ciclismo, etc.) genera AUTOMÁTICAMENTE su propia liberación en UNA
 * SOLA HOJA tamaño carta, sustituyendo eventName/eventDate/eventLocation/
 * eventOrganizer y los datos del atleta (fullName, document, age, modality,
 * category, bibNumber) que correspondan.
 *
 * - Primera línea: el título — el PDF lo dibuja CENTRADO en el membrete
 *   (logo VBR negro + sello 25 Anniversary) y omite esa línea del cuerpo.
 * - Fuente de máquina de escribir en todo el documento: el generador de
 *   PDF (buildWaiverLetterPdf) la renderiza en Courier con anchos EXACTOS
 *   — las líneas con "|" y espacios múltiples quedan alineadas por columnas.
 * - Texto 100% Venezuela Bike and Run — sin referencias a terceros ajenos.
 */
export function generateWaiverCompactDocument(params: {
  event: WaiverEventData;
  athlete?: WaiverAthlete | null;
  partner?: WaiverAthlete | null;
  isDupla?: boolean;
}): string {
  const { event, athlete, partner, isDupla } = params;
  // Fecha legible plana («30 de enero de 2027») — la plantilla la muestra
  // tal cual, sin convertir a mayúsculas.
  const date = event.date
    ? formatEventDate(String(event.date), {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "____ de ______ de ______";
  const eventName = event.title || "Evento Deportivo";
  const eventOrganizer = event.organizer || "Venezuela Bike and Run";
  const eventLocation = event.location || "____";

  // Disciplina: RUNNING conserva VERBATIM las 6 cláusulas históricas;
  // CICLISMO recibe la adaptación ciclística (7 cláusulas: casco/bicicleta
  // obligatorios, riesgos propios del ciclismo/MTB y devolución del chip +
  // $50 USD por daño o modificación del PVC — coherentes con los Artículos
  // 7 y 13 del Reglamento General de Competencia).
  const esCiclismo = String(event.disciplina || "").toUpperCase() === "CICLISMO";

  // ── Datos de un integrante (línea de identidad + línea de carrera) ──
  const dataLinesOf = (a?: WaiverAthlete | null): string => {
    const nombre = a?.nombre || "____";
    const doc = a?.cedula || "____";
    const age = ageOf(a);
    const edad = age !== null && !isNaN(age) ? String(age) : "____";
    const modality = a?.distancia || "____";
    const category = a?.categoria || "____";
    const dorsal =
      typeof a?.dorsal === "number" && a.dorsal > 0 ? `#${a.dorsal}` : "#____";
    return [
      `Nombre completo: ${nombre}   |   Cédula / Doc.: ${doc}   |   Edad: ${edad} años`,
      `Modalidad / Distancia: ${modality}   |   Categoría: ${category}   |   Dorsal: ${dorsal}`,
    ].join("\n");
  };

  const participantData = athlete
    ? isDupla
      ? [
          `DATOS DEL PARTICIPANTE (DUPLA)`,
          `Integrante 1:`,
          dataLinesOf(athlete),
          `Integrante 2:`,
          dataLinesOf(partner),
        ].join("\n")
      : `DATOS DEL PARTICIPANTE\n${dataLinesOf(athlete)}`
    : `DATOS DEL PARTICIPANTE\n${dataLinesOf(null)}`;

  // Cláusulas EXACTAS de la plantilla aprobada (6 puntos en RUNNING, verbatim;
  // 7 puntos en CICLISMO con la adaptación ciclística)
  const clauses = esCiclismo
    ? [
        `1. Participación y estado de salud: Decido participar en ${eventName} (fecha: ${date}), organizada por ${eventOrganizer} (en adelante, "los Organizadores"). Declaro estar en óptimas condiciones físicas y mentales, debidamente entrenado(a), con la destreza técnica necesaria sobre la bicicleta, y sin enfermedades o lesiones que me impidan competir. Mi inscripción únicamente me otorga el derecho de participación.`,
        `2. Casco y bicicleta: Declaro que participaré con CASCO CERTIFICADO correctamente abrochado durante toda la competencia y con una bicicleta en buen estado mecánico, adecuada a la modalidad inscrita. Respetaré las normas de circulación, la señalización y las instrucciones de la Organización durante todo el recorrido.`,
        `3. Asunción de riesgos y exoneración: Conozco, asumo y acepto todos los riesgos propios del evento y de la práctica del ciclismo/MTB (caídas, colisiones con otros ciclistas, vehículos u obstáculos, fallas mecánicas, condiciones del terreno o de la vía, enfermedades, lesiones o fallecimiento), por encontrarse la actividad bajo mi exclusivo control. En mi nombre y en el de mis representantes o sucesores, libero y exonero a los Organizadores, patrocinadores y sus representantes de todo reclamo o responsabilidad derivada de mi participación.`,
        `4. Reglamento y publicidad: Declaro conocer y aceptar el reglamento del evento publicado en www.vzlabikeandrun.com y entiendo que está prohibido realizar actividades publicitarias o promocionales de marcas no autorizadas por la Organización.`,
        `5. No reembolso: La inscripción no es reembolsable bajo ninguna circunstancia, salvo causas naturales o de fuerza mayor comunicadas oficialmente por la Organización. El pago aprobado es definitivo.`,
        `6. No transferibilidad y chip: El número de manubrio (dorsal), el chip de cronometraje y el PVC entregado con él son personales e intransferibles. Cederlos, venderlos o traspasarlos sin autorización previa y expresa de la Organización acarrea descalificación inmediata y sanciones reglamentarias. El chip es propiedad de Venezuela Bike and Run y DEBE devolverse al finalizar la competencia en la zona de meta; el extravío, daño, corte o modificación del PVC o del chip genera el cargo de reposición de $50.00 USD.`,
        `7. Derecho de admisión e imagen: Este es un evento privado y la Organización se reserva el derecho de admisión y permanencia. Autorizo a los Organizadores y patrocinadores a utilizar fotografías, videos y grabaciones con mi imagen para fines legítimos y promocionales del evento, sin compensación económica.`,
      ].join("\n")
    : [
        `1. Participación y estado de salud: Decido participar en ${eventName} (fecha: ${date}), organizada por ${eventOrganizer} (en adelante, "los Organizadores"). Declaro estar en óptimas condiciones físicas y mentales, debidamente entrenado(a), y sin enfermedades o lesiones que me impidan competir. Mi inscripción únicamente me otorga el derecho de participación.`,
        `2. Asunción de riesgos y exoneración: Conozco, asumo y acepto todos los riesgos propios del evento (caídas, accidentes, enfermedades, lesiones o fallecimiento), por encontrarse la actividad bajo mi exclusivo control. En mi nombre y en el de mis representantes o sucesores, libero y exonero a los Organizadores, patrocinadores y sus representantes de todo reclamo o responsabilidad derivada de mi participación.`,
        `3. Reglamento y publicidad: Declaro conocer y aceptar el reglamento del evento publicado en www.vzlabikeandrun.com y entiendo que está prohibido realizar actividades publicitarias o promocionales de marcas no autorizadas por la Organización.`,
        `4. No reembolso: La inscripción no es reembolsable bajo ninguna circunstancia, salvo causas naturales o de fuerza mayor comunicadas oficialmente por la Organización. El pago aprobado es definitivo.`,
        `5. No transferibilidad: El dorsal y el chip de cronometraje son personales e intransferibles. Cederlos, venderlos o traspasarlos sin autorización previa y expresa de la Organización acarrea descalificación inmediata y sanciones reglamentarias.`,
        `6. Derecho de admisión e imagen: Este es un evento privado y la Organización se reserva el derecho de admisión y permanencia. Autorizo a los Organizadores y patrocinadores a utilizar fotografías, videos y grabaciones con mi imagen para fines legítimos y promocionales del evento, sin compensación económica.`,
      ].join("\n");

  // Bloque de firmas (dupla = 2 líneas de firma)
  const signatureBlock = athlete
    ? isDupla
      ? `Nombre: ${athlete?.nombre || "____"}     Cédula: ${athlete?.cedula || "____"}\nFirma: ______________________________     Fecha: ____ / ____ / ______\n\nNombre: ${partner?.nombre || "____"}     Cédula: ${partner?.cedula || "____"}\nFirma: ______________________________     Fecha: ____ / ____ / ______`
      : `Nombre: ${athlete.nombre || "____"}     Cédula: ${athlete.cedula || "____"}\nFirma: ______________________________     Fecha: ____ / ____ / ______`
    : `Nombre: ______________________________     Cédula: ____________________\nFirma: ______________________________     Fecha: ____ / ____ / ______`;

  return `DECLARACIÓN DE LIBERACIÓN DE RESPONSABILIDAD

Evento: ${eventName}${esCiclismo ? "\nDisciplina: Ciclismo (MTB/Ruta)" : ""}
Fecha: ${date}   |   Lugar: ${eventLocation}
Organizador: ${eventOrganizer}

${participantData}

Declaro de manera libre, espontánea y voluntaria que:
${clauses}

${signatureBlock}

Documento generado automáticamente por Venezuela Bike and Run · vzlabikeandrun.com
Presentarlo impreso y firmado el día del evento.`;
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
