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

/** Secciones del reglamento según la disciplina */
export function reglamentoSections(disciplina: Disciplina): ReglamentoSection[] {
  const esCiclismo = disciplina === "CICLISMO";

  const baseNormativa = esCiclismo
    ? `Este reglamento se rige por las normas de la Unión Ciclista Internacional (UCI), la Federación Venezolana de Ciclismo (FVC), los entes federativos correspondientes y la normativa interna de Venezuela Bike and Run. La participación implica conocer y aceptar íntegramente este reglamento, sin que alegue desconocimiento.`
    : `Este reglamento se rige por las normas de World Athletics, la Federación Venezolana de Atletismo (FVA), los entes federativos correspondientes y la normativa interna de Venezuela Bike and Run. La participación implica conocer y aceptar íntegramente este reglamento, sin que alegue desconocimiento.`;

  const informeFederacion = esCiclismo
    ? `Estas conductas NO se toleran sin reverso ni vuelta atrás: a quien incurra en cualquiera de las fallas descritas se le levantará un informe formal y será enviado a la Federación Venezolana de Ciclismo (o al ente federativo correspondiente), con las sanciones deportivas y disciplinarias que ahí procedan. Las decisiones de la Organización tienen carácter DEFINITIVO.`
    : `Estas conductas NO se toleran sin reverso ni vuelta atrás: a quien incurra en cualquiera de las fallas descritas se le levantará un informe formal y será enviado a la Federación Venezolana de Atletismo (o al ente federativo correspondiente), con las sanciones deportivas y disciplinarias que ahí procedan. Las decisiones de la Organización tienen carácter DEFINITIVO.`;

  const chipClause: ReglamentoSection = esCiclismo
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
    { heading: "BASE NORMATIVA", paragraphs: [baseNormativa] },
    {
      heading: "CERO TOLERANCIA, INFORME A LA FEDERACIÓN Y CARÁCTER DEFINITIVO",
      paragraphs: [
        `La Organización aplica CERO TOLERANCIA contra el fraude, la suplantación, el atajo, la agresión, el Sabotaje y cualquier conducta antideportiva contra participantes, organizadores, voluntarios o público.`,
        informeFederacion,
      ],
    },
    {
      heading: "NO REEMBOLSO",
      paragraphs: [
        `Las inscripciones NO son reembolsables bajo ninguna circunstancia, SALVO causas naturales o de fuerza mayor dispuestas por la Organización (suspensión, cancelación o reprogramación del evento por razones de fuerza mayor). El pago aprobado es definitivo y no admite devolución por cambio de planes, ausencia el día del evento o cualquier otra causa no atribuible a la Organización.`,
      ],
    },
    {
      heading: "NO TRANSFERIBILIDAD Y CONTROL DE SUPLANTACIÓN",
      paragraphs: [
        `El número de corredor (dorsal) y el chip son PERSONALES E INTRANSFERIBLES. Ceder el número o el material ya retirado SIN notificar y SIN contar con autorización previa de la Organización altera las clasificaciones y las premiaciones, y puede constituir fraude o suplantación de identidad. El participante inscrito responde por la exactitud de sus datos; participar con la inscripción de otra persona equivale a suplantación.`,
      ],
    },
    {
      heading: "PROHIBIDO TRANSFERIR EL CHIP PARA MARCAR TIEMPO",
      paragraphs: [
        `Está PROHIBIDO ceder el chip a otro corredor para marcar o completar tiempo de la prueba. Todo el evento cuenta con respaldo de registro fotográfico y audiovisual (fotos de meta, video cronometrado, checkpoints) que permite detectar estas prácticas. La sanción es la DESCALIFICACIÓN inmediata y, cuando la conducta configure ilícitos penales —como estafa o extorsión—, la Organización iniciará las ACCIONES LEGALES aplicables.`,
      ],
    },
    {
      heading: "REINGRESO POR META PARA BUSCAR A OTRO CORREDOR",
      paragraphs: [
        `El corredor que INGRESE A META y vuelva a entrar por la misma meta para buscar, acompañar o escoltar a otro corredor será DESCALIFICADO AUTOMÁTICAMENTE, incluso si se encuentra dentro de los puestos de premiación. La meta es línea de cierre: quien cruzó, cruzó.`,
      ],
    },
    {
      heading: "DOBLE RETIRO DE MEDALLA, REFRIGERIO O INSUMOS",
      paragraphs: [
        `Quien RETIRE medalla, refrigerio o cualquier insumo de la entrega, lo ENTREGUE AFUERA a otra persona y REINGRESE (o dé otra vuelta) para reclamar de nuevo, incurre en fraude contra la Organización y los demás participantes. La sanción es el VETO DE POR VIDA a todos los eventos de Venezuela Bike and Run.`,
      ],
    },
    chipClause,
  ];
}

/** Documento completo del reglamento del evento (texto plano) */
export function generateReglamentoDocument(event: ReglamentoInput): string {
  const disciplina = disciplinaOf(event.sportType);
  const date = event.date
    ? formatEventDate(String(event.date), {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).toUpperCase()
    : "FECHA POR DEFINIR";
  const title = (event.title || "EVENTO DEPORTIVO").toUpperCase();
  const org = (
    event.organizer ||
    "Venezuela Bike and Run"
  ).toUpperCase();
  const lugar = event.location ? `\nLugar: ${event.location}` : "";

  const header = `REGLAMENTO OFICIAL — ${disciplina}
Evento: ${title}
Fecha: ${date}${lugar}
Organizador: ${org}`;

  const body = reglamentoSections(disciplina)
    .map(
      (s) =>
        `\n${s.heading}\n${s.paragraphs.map((p) => p).join("\n\n")}`
    )
    .join("\n");

  return `${header}
${body}

Documento generado automáticamente por Venezuela Bike and Run según la disciplina del evento (${disciplina}). El organizador puede añadir cláusulas propias; estas NO reemplazan ni reducen las presentes.`;
}

/** URL absoluta del PDF del reglamento para DESCARGA DIRECTA (correos/portal) */
export function reglamentoPdfUrlFor(baseUrl: string, eventSlug: string): string {
  return `${baseUrl}/api/events/${eventSlug}/reglamento/pdf`;
}
