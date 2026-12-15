/**
 * ============================================================
 * Reglamento automático por DISCIPLINA (Running vs. Ciclismo).
 *
 * Cada evento genera SIEMPRE su reglamento automáticamente según
 * su `sportType` (running → RUNNING/ATLETISMO, cycling → CICLISMO/
 * DMTB), con las cláusulas oficiales de Venezuela Bike and Run.
 * El texto libre del organizador (event.rules) se AÑADE al final
 * — jamás reemplaza la base normativa.
 *
 * Base normativa:
 * - Running: World Athletics, Federación Venezolana de Atletismo
 *   (FVA) y normativa interna de Venezuela Bike and Run.
 * - Ciclismo: UCI, Federación Venezolana de Ciclismo (FVC) y
 *   normativa interna de Venezuela Bike and Run.
 * ============================================================
 */

import { formatEventDate } from "@/lib/date-utils";

export type Disciplina = "RUNNING" | "CICLISMO";
/** Idioma del documento: "es" (default) o "en" — el PDF SIEMPRE se genera en español */
export type ReglamentoLang = "es" | "en";

export interface ReglamentoInput {
  title: string;
  date: string | Date;
  location?: string | null;
  organizer?: string | null;
  sportType?: string | null;
}

export interface ReglamentoSection {
  heading: string;
  paragraphs: string[];
}

/** Disciplina del evento a partir de su sportType */
export function disciplinaOf(sportType: string | null | undefined): Disciplina {
  return String(sportType || "").toLowerCase() === "cycling"
    ? "CICLISMO"
    : "RUNNING";
}

/** Secciones del reglamento según la disciplina (ES por defecto, EN opcional) */
export function reglamentoSections(
  disciplina: Disciplina,
  lang: ReglamentoLang = "es"
): ReglamentoSection[] {
  const esCiclismo = disciplina === "CICLISMO";
  const en = lang === "en";

  const baseNormativa = en
    ? esCiclismo
      ? `These regulations are governed by the rules of the International Cycling Union (UCI), the Venezuelan Cycling Federation (FVC), the corresponding federative bodies, and the internal regulations of Venezuela Bike and Run. Participation implies full knowledge and acceptance of these regulations; claiming ignorance shall be no defense.`
      : `These regulations are governed by the rules of World Athletics, the Venezuelan Athletics Federation (FVA), the corresponding federative bodies, and the internal regulations of Venezuela Bike and Run. Participation implies full knowledge and acceptance of these regulations; claiming ignorance shall be no defense.`
    : esCiclismo
      ? `Este reglamento se rige por las normas de la Unión Ciclista Internacional (UCI), la Federación Venezolana de Ciclismo (FVC), los entes federativos correspondientes y la normativa interna de Venezuela Bike and Run. La participación implica conocer y aceptar íntegramente este reglamento, sin que alegue desconocimiento.`
      : `Este reglamento se rige por las normas de World Athletics, la Federación Venezolana de Atletismo (FVA), los entes federativos correspondientes y la normativa interna de Venezuela Bike and Run. La participación implica conocer y aceptar íntegramente este reglamento, sin que alegue desconocimiento.`;

  const informeFederacion = en
    ? esCiclismo
      ? `These behaviors are NOT tolerated under any circumstances: anyone committing any of the faults described here will face a formal report and referral to the Venezuelan Cycling Federation (or the corresponding federative body), with the sporting and disciplinary sanctions that apply there. The Organization's decisions are FINAL.`
      : `These behaviors are NOT tolerated under any circumstances: anyone committing any of the faults described here will face a formal report and referral to the Venezuelan Athletics Federation (or the corresponding federative body), with the sporting and disciplinary sanctions that apply there. The Organization's decisions are FINAL.`
    : esCiclismo
      ? `Estas conductas NO se toleran sin reverso ni vuelta atrás: a quien incurra en cualquiera de las fallas descritas se le levantará un informe formal y será enviado a la Federación Venezolana de Ciclismo (o al ente federativo correspondiente), con las sanciones deportivas y disciplinarias que ahí procedan. Las decisiones de la Organización tienen carácter DEFINITIVO.`
      : `Estas conductas NO se toleran sin reverso ni vuelta atrás: a quien incurra en cualquiera de las fallas descritas se le levantará un informe formal y será enviado a la Federación Venezolana de Atletismo (o al ente federativo correspondiente), con las sanciones deportivas y disciplinarias que ahí procedan. Las decisiones de la Organización tienen carácter DEFINITIVO.`;

  const chipClause: ReglamentoSection = en
    ? esCiclismo
      ? {
          heading: "TIMING AND CHIP GUARANTEE (CYCLING/DMTB)",
          paragraphs: [
            `In cycling/DMTB disciplines the timing chip is RETURNABLE: participants must leave their ID CARD or a $50 (USD) DEPOSIT as a guarantee to receive it. The chip is returned at the end of the race; the guarantee (ID or deposit) is released only upon physical return of the chip. Failure to return the chip forfeits the guarantee.`,
            `Unlike cycling, in RUNNING timing is done with disposable or returnable chips as each event determines; when a running event's chip is returnable, the same ID/deposit guarantee applies for its return.`,
          ],
        }
      : {
          heading: "TIMING AND CHIP (RUNNING)",
          paragraphs: [
            `In RUNNING, timing is done with disposable or returnable chips as each event determines. When the chip is returnable, picking it up requires leaving an ID CARD or a $50 (USD) DEPOSIT as guarantee, released upon physical return of the chip; failure to return it forfeits the guarantee.`,
          ],
        }
    : esCiclismo
      ? {
          heading: "CRONOMETRAJE Y GARANTÍA DEL CHIP (CICLISMO/DMTB)",
          paragraphs: [
            `En las disciplinas de ciclismo/DMTB el chip de cronometraje es RETORNABLE: es obligación del participante dejar en garantía su CÉDULA DE IDENTIDAD o un DEPÓSITO DE 50 $ (dólares) para recibirlo. El chip se devuelve al finalizar la prueba; la garantía (cédula o depósito) se libera únicamente con la devolución física del chip. La NO devolución del chip implica la pérdida de la garantía.`,
            `A diferencia del ciclismo, en RUNNING el cronometraje se realiza con chips desechables o retornables según lo disponga cada evento; cuando el chip del evento de running sea retornable, aplicará igualmente la garantía de cédula o depósito para su devolución.`,
          ],
        }
      : {
          heading: "CRONOMETRAJE Y CHIP (RUNNING)",
          paragraphs: [
            `En RUNNING el cronometraje se realiza con chips desechables o retornables según lo disponga cada evento. Cuando el chip sea retornable, su retiro exige dejar en garantía la CÉDULA DE IDENTIDAD o un DEPÓSITO DE 50 $ (dólares), que se libera con la devolución física del chip; la NO devolución implica la pérdida de la garantía.`,
          ],
        };

  return [
    {
      heading: en ? "GOVERNING RULES" : "BASE NORMATIVA",
      paragraphs: [baseNormativa],
    },
    {
      heading: en
        ? "ZERO TOLERANCE, FEDERATION REPORT AND FINAL DECISIONS"
        : "CERO TOLERANCIA, INFORME A LA FEDERACIÓN Y CARÁCTER DEFINITIVO",
      paragraphs: [
        en
          ? `The Organization applies ZERO TOLERANCE against fraud, impersonation, shortcutting, aggression, sabotage and any unsportsmanlike conduct against participants, organizers, volunteers or spectators.`
          : `La Organización aplica CERO TOLERANCIA contra el fraude, la suplantación, el atajo, la agresión, el Sabotaje y cualquier conducta antideportiva contra participantes, organizadores, voluntarios o público.`,
        informeFederacion,
      ],
    },
    {
      heading: en ? "NO REFUNDS" : "NO REEMBOLSO",
      paragraphs: [
        en
          ? `Registrations are NON-REFUNDABLE under any circumstances, EXCEPT for natural causes or force majeure determined by the Organization (suspension, cancellation or rescheduling of the event due to force majeure). An approved payment is final and does not admit refunds for changed plans, absence on event day or any other cause not attributable to the Organization.`
          : `Las inscripciones NO son reembolsables bajo ninguna circunstancia, SALVO causas naturales o de fuerza mayor dispuestas por la Organización (suspensión, cancelación o reprogramación del evento por razones de fuerza mayor). El pago aprobado es definitivo y no admite devolución por cambio de planes, ausencia el día del evento o cualquier otra causa no atribuible a la Organización.`,
      ],
    },
    {
      heading: en
        ? "NO TRANSFERS AND ANTI-IMPERSONATION CONTROL"
        : "NO TRANSFERIBILIDAD Y CONTROL DE SUPLANTACIÓN",
      paragraphs: [
        en
          ? `The race number (bib) and the chip are PERSONAL AND NON-TRANSFERABLE. Transferring the number or already-picked-up material WITHOUT notifying and WITHOUT prior authorization from the Organization alters the standings and the awards, and may constitute fraud or identity impersonation. The registered participant is responsible for the accuracy of their data; participating with someone else's registration equals impersonation.`
          : `El número de corredor (dorsal) y el chip son PERSONALES E INTRANSFERIBLES. Ceder el número o el material ya retirado SIN notificar y SIN contar con autorización previa de la Organización altera las clasificaciones y las premiaciones, y puede constituir fraude o suplantación de identidad. El participante inscrito responde por la exactitud de sus datos; participar con la inscripción de otra persona equivale a suplantación.`,
      ],
    },
    {
      heading: en
        ? "TRANSFERRING THE CHIP TO RECORD TIMES IS PROHIBITED"
        : "PROHIBIDO TRANSFERIR EL CHIP PARA MARCAR TIEMPO",
      paragraphs: [
        en
          ? `It is PROHIBITED to hand the chip to another runner to record or complete race time. The entire event is backed by photographic and audiovisual registration (finish-line photos, timed video, checkpoints) capable of detecting such practices. The sanction is immediate DISQUALIFICATION and, where the conduct constitutes criminal offenses — such as fraud or extortion — the Organization will initiate the applicable LEGAL ACTIONS.`
          : `Está PROHIBIDO ceder el chip a otro corredor para marcar o completar tiempo de la prueba. Todo el evento cuenta con respaldo de registro fotográfico y audiovisual (fotos de meta, video cronometrado, checkpoints) que permite detectar estas prácticas. La sanción es la DESCALIFICACIÓN inmediata y, cuando la conducta configure ilícitos penales —como estafa o extorsión—, la Organización iniciará las ACCIONES LEGALES aplicables.`,
      ],
    },
    {
      heading: en
        ? "RE-ENTERING THE FINISH LINE TO LOOK FOR ANOTHER RUNNER"
        : "REINGRESO POR META PARA BUSCAR A OTRO CORREDOR",
      paragraphs: [
        en
          ? `A runner who CROSSES THE FINISH LINE and re-enters through the same finish to look for, accompany or escort another runner will be AUTOMATICALLY DISQUALIFIED, even if they are within award positions. The finish line is a closing line: once you cross, you cross.`
          : `El corredor que INGRESE A META y vuelva a entrar por la misma meta para buscar, acompañar o escoltar a otro corredor será DESCALIFICADO AUTOMÁTICAMENTE, incluso si se encuentra dentro de los puestos de premiación. La meta es línea de cierre: quien cruzó, cruzó.`,
      ],
    },
    {
      heading: en
        ? "DOUBLE PICKUP OF MEDAL, REFRESHMENTS OR SUPPLIES"
        : "DOBLE RETIRO DE MEDALLA, REFRIGERIO O INSUMOS",
      paragraphs: [
        en
          ? `Anyone who picks up a medal, refreshments or any supplies from the distribution, HANDS THEM OUTSIDE to another person and RE-ENTERS (or does another lap) to claim again commits fraud against the Organization and the other participants. The sanction is a LIFETIME BAN from all Venezuela Bike and Run events.`
          : `Quien RETIRE medalla, refrigerio o cualquier insumo de la entrega, lo ENTREGUE AFUERA a otra persona y REINGRESE (o dé otra vuelta) para reclamar de nuevo, incurre en fraude contra la Organización y los demás participantes. La sanción es el VETO DE POR VIDA a todos los eventos de Venezuela Bike and Run.`,
      ],
    },
    chipClause,
  ];
}

/** Documento completo del reglamento del evento (texto plano; es por defecto, en opcional)
 *
 * `fichaText` (OPCIONAL): bloque «FICHA TÉCNICA DEL EVENTO» (distancias, categorías,
 * cronograma y ventana de inscripciones generados de la BD real — ver
 * src/lib/event-ficha.ts) que se inserta tras el encabezado, ANTES de las secciones
 * normativas. Los llamadores existentes (página pública) no lo pasan y no cambian en
 * nada; el endpoint del PDF del reglamento es el único que lo compone, y el PDF se
 * genera SIEMPRE en español — por eso la ficha solo entra en la rama es.
 */
export function generateReglamentoDocument(
  event: ReglamentoInput,
  lang: ReglamentoLang = "es",
  fichaText?: string
): string {
  const en = lang === "en";
  const disciplina = disciplinaOf(event.sportType);
  const date = event.date
    ? formatEventDate(
        String(event.date),
        {
          day: "numeric",
          month: "long",
          year: "numeric",
        },
        lang
      ).toUpperCase()
    : en
      ? "DATE TO BE DETERMINED"
      : "FECHA POR DEFINIR";
  const title = (
    event.title || (en ? "SPORTING EVENT" : "EVENTO DEPORTIVO")
  ).toUpperCase();
  const org = (
    event.organizer ||
    "Venezuela Bike and Run"
  ).toUpperCase();
  const lugar = event.location
    ? `\n${en ? "Location" : "Lugar"}: ${event.location}`
    : "";

  const header = en
    ? `OFFICIAL REGULATIONS — ${disciplina === "CICLISMO" ? "CYCLING" : "RUNNING"}
Event: ${title}
Date: ${date}${lugar}
Organizer: ${org}`
    : `REGLAMENTO OFICIAL — ${disciplina}
Evento: ${title}
Fecha: ${date}${lugar}
Organizador: ${org}`;

  const body = reglamentoSections(disciplina, lang)
    .map(
      (s) =>
        `\n${s.heading}\n${s.paragraphs.map((p) => p).join("\n\n")}`
    )
    .join("\n");

  // Ficha técnica del evento real (solo cuando el llamador la compone —
  // el PDF de descarga directa); entre el encabezado y la normativa.
  const fichaBlock = fichaText?.trim() ? `\n\n${fichaText.trim()}` : "";

  return en
    ? `${header}
${body}

Document automatically generated by Venezuela Bike and Run according to the event's discipline (${disciplina === "CICLISMO" ? "CYCLING" : "RUNNING"}). The organizer may add their own clauses; these do NOT replace or reduce the above.`
    : `${header}${fichaBlock}
${body}

Documento generado automáticamente por Venezuela Bike and Run según la disciplina del evento (${disciplina}). El organizador puede añadir cláusulas propias; estas NO reemplazan ni reducen las presentes.`;
}

/** URL absoluta del PDF del reglamento para DESCARGA DIRECTA (correos/portal).
 *  Slug encodeURIComponent: slugs con espacio romperían el href del correo. */
export function reglamentoPdfUrlFor(baseUrl: string, eventSlug: string): string {
  return `${baseUrl}/api/events/${encodeURIComponent(eventSlug)}/reglamento/pdf`;
}
