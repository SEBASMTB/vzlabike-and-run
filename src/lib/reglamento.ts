/**
 * ============================================================
 * REGLAMENTO GENERAL DE COMPETENCIA — Venezuela Bike and Run.
 *
 * Cada evento genera SIEMPRE su reglamento automáticamente según
 * su `sportType` (running → RUNNING/ATLETISMO, cycling → CICLISMO/
 * DMTB), organizado ARTÍCULO POR ARTÍCULO (Artículo 1 al Artículo 12,
 * más el Artículo 13 exclusivo de ciclismo/MTB) con las cláusulas
 * oficiales de Venezuela Bike and Run — íntegras,
 * sin recortes ni resúmenes. El texto libre del organizador
 * (event.rules) se AÑADE al final como cláusulas complementarias
 * — jamás reemplaza la base normativa.
 *
 * Estructura (RUNNING: 12 artículos · CICLISMO: 13 — añade el 13):
 *  1  Objeto y aceptación del reglamento
 *  2  Base normativa (World Athletics/FVA o UCI/FVC)
 *  3  Ficha técnica oficial del evento (distancias, categorías,
 *     cupos, horarios, tiempos límite y ventana de inscripciones)
 *  4  De las inscripciones (canales, cupos, datos veraces, pago)
 *  5  No reembolso
 *  6  No transferibilidad y control de suplantación
 *  7  Cronometraje, chip y su colocación correcta
 *  8  Prohibido transferir el chip para marcar tiempo
 *  9  Cero tolerancia, informe a la federación y carácter definitivo
 *  10 Reingreso por meta para buscar a otro corredor/ciclista
 *  11 Doble retiro de medalla, refrigerio o insumos
 *  12 Premiaciones, resultados, Monitor Live/pantalla LED (preliminares,
 *     reclamos por escrito 20 min · atleta afectado · depósito $50) y
 *     facultades de la Organización
 *  13 SOLO CICLISMO/MTB: Seguridad, equipo obligatorio y conducta en ruta
 *     (casco certificado obligatorio, bicicleta en buen estado, equipo,
 *     conducta en rodada y sanciones) — running NO recibe este artículo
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

/** Número total de artículos del Reglamento General de Competencia
 *  (base RUNNING; CICLISMO añade además el Artículo 13 de seguridad) */
export const REGLAMENTO_TOTAL_ARTICULOS = 12;
/** Total de artículos para eventos de ciclismo/MTB (12 + Artículo 13) */
export const REGLAMENTO_TOTAL_ARTICULOS_CICLISMO = 13;

/** Disciplina del evento a partir de su sportType */
export function disciplinaOf(sportType: string | null | undefined): Disciplina {
  return esSportCiclismo(sportType) ? "CICLISMO" : "RUNNING";
}

/** ¿El sportType corresponde a la rama CICLISMO/MTB? Mismo criterio que
 *  clubesParaDisciplina (venezuela-data.ts): los valores que el panel ofrece
 *  para ciclismo («mtb», «ciclismo») y el canónico «cycling» (+ «mtb-ruta»)
 *  comparten la MISMA rama legal — reglamento de ciclismo, Artículo 13,
 *  liberación ciclística y guía MTB del chip. RUNNING/trail/atletismo/
 *  triatlon/multi/vacío siguen siendo RUNNING (comportamiento histórico). */
export function esSportCiclismo(sportType: string | null | undefined): boolean {
  const st = String(sportType || "").toLowerCase().trim();
  return (
    st === "cycling" ||
    st === "mtb" ||
    st === "mtb-ruta" ||
    st === "ciclismo"
  );
}

/** Encabezado numerado de artículo ("ARTÍCULO 3 — FICHA TÉCNICA…") */
function articulo(n: number, titulo: string, en: boolean): string {
  return en ? `ARTICLE ${n} — ${titulo}` : `ARTÍCULO ${n} — ${titulo}`;
}

/** Secciones del Reglamento General de Competencia según la disciplina
 *  (RUNNING: 12 artículos — cada cláusula oficial histórica se conserva
 *  VERBATIM; CICLISMO: los mismos 12 con vocabulario adaptado + Artículo
 *  13 de seguridad ciclística. ES por defecto, EN opcional). */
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

  // Cláusula de colocación correcta del chip (misma guía oficial que llega
  // en el correo de aprobación). Por disciplina:
  // - CICLISMO: chip RFID integrado en la PARTE TRASERA del número de
  //   manubrio (guía oficial «Cómo colocar tu chip y número»: tirrajes,
  //   plano al frente, nunca doblar/perforar, cables por detrás) + cláusula
  //   de DEVOLUCIÓN OBLIGATORIA y PENALIZACIÓN de $50 USD por daño o
  //   modificación del PVC.
  // - RUNNING: chip vertical sobre el empeine, amarrado con las trenzas,
  //   sin doblar ni perforar (cláusula histórica, se conserva VERBATIM).
  const chipColocacionCiclismo: string[] = en
    ? [
        `Your race time is recorded by the electronic RFID timing chip integrated in the BACK of your handlebar number plate. To ensure your time is read correctly at the start, at checkpoints and at the finish line, strictly follow these instructions:`,
        `CORRECT PLACEMENT: place the number FLAT on the FRONT of the handlebar, facing completely forward, and secure it firmly with plastic zip ties using the upper and lower holes. Make sure brake or shift cables stay BEHIND the number, NEVER covering it from the front.`,
        `TAKE CARE OF YOUR CHIP! (THE CHIP GOES ON THE BACK): NEVER fold, roll or crumple the number (folding breaks the chip's internal antenna); NEVER puncture the chip area or trim/cut it with scissors; NEVER remove it from the number — the chip must remain attached exactly as it is delivered.`,
        `CHECK: the number must be fully visible, flat and facing forward. If it is not placed correctly, the electronic timing system may NOT record your time: incorrect chip placement is the participant's sole responsibility and gives no right to claim times or results.`,
        `MANDATORY RETURN AND PENALTY ($50 USD): all timing chips are property of Venezuela Bike and Run and MUST be returned at the finish area after the race. Modifying, cutting, trimming, piercing or peeling off the PVC delivered with the chip is strictly prohibited. If the PVC or the chip is lost, damaged, cut or modified, the participant must pay $50.00 USD as a replacement fee.`,
      ]
    : [
        `Tu tiempo en carrera se registra mediante el chip electrónico RFID integrado en la PARTE TRASERA de tu número de manubrio. Para asegurar que tu tiempo se lea correctamente en la salida, en los puntos de control y en la meta, sigue estrictamente estas indicaciones:`,
        `UBICACIÓN CORRECTA: coloca el número PLANO en la parte delantera del manubrio/volante, mirando completamente hacia el frente, y sujétalo firmemente con amarras plásticas (tirrajes) utilizando los orificios superiores e inferiores. Asegúrate de que los cables de freno o cambios queden por detrás del número, NUNCA tapándolo por el frente.`,
        `¡CUIDA TU CHIP! (EL CHIP VA EN LA PARTE TRASERA): NUNCA dobles, enrolles ni arrugues el número (doblarlo rompe la antena interna del chip); NUNCA perfores el área del chip ni lo recortes o piques con tijeras; NUNCA lo retires del número: el chip debe permanecer adherido tal como se te entrega.`,
        `COMPROBACIÓN: el número debe quedar totalmente visible, plano y mirando hacia adelante. Si no se coloca correctamente, el sistema de cronometraje electrónico podría NO registrar tu tiempo: la incorrecta colocación del chip es responsabilidad exclusiva del participante y no da derecho a reclamo de tiempos ni resultados.`,
        `DEVOLUCIÓN OBLIGATORIA Y PENALIZACIÓN ($50 USD): todos los chips de cronometraje son propiedad de Venezuela Bike and Run y DEBEN ser devueltos al finalizar la competencia en la zona de meta. Está estrictamente prohibido modificar, cortar, picar, perforar o despegar el PVC que se entrega con el chip. En caso de extravío, daño, corte o modificación del PVC o del chip, el participante deberá pagar el monto de $50.00 USD por concepto de reposición.`,
      ];

  // RUNNING: cláusula histórica de colocación (vertical sobre el empeine,
  // trenzas, sin doblar ni perforar) — se conserva VERBATIM.
  const chipColocacionRunning: string[] = en
    ? [
        `The chip must be placed CORRECTLY to record your time: VERTICALLY on the shoe instep, TIED WITH THE BRAIDS, NOT FOLDED and NOT PUNCTURED. A folded, punctured, horizontal chip or one placed on any other part of the body or shoe may NOT record the time: incorrect chip placement is the participant's sole responsibility and gives no right to claim times or results.`,
      ]
    : [
        `El chip debe colocarse CORRECTAMENTE para registrar el tiempo: en VERTICAL sobre el empeine del zapato, AMARRADO CON LAS TRENZAS, SIN DOBLAR y SIN PERFORAR. Un chip doblado, perforado, horizontal o colocado en otra parte del cuerpo o del zapato puede NO registrar el tiempo: la incorrecta colocación del chip es responsabilidad exclusiva del participante y no da derecho a reclamo de tiempos ni resultados.`,
      ];

  const chipColocacion = esCiclismo ? chipColocacionCiclismo : chipColocacionRunning;

  // ── Cláusula de FRANELAS / KITS (integrada en el artículo de inscripciones):
  // política oficial de tallas y entrega — la talla elegida en el formulario
  // es referencial, no garantiza disponibilidad y NO admite cambios en la
  // entrega de kits; la producción se estima por históricos y demanda
  // proyectada; los retiros tardíos quedan sujetos al inventario restante.
  const franelaClause = en
    ? `The size of the event shirt (or of the jersey/maillot, when the event includes one) selected in the registration form is REFERENCE ONLY: it does NOT guarantee size availability and does NOT admit exchanges under any circumstance during kit pickup. Garment production is estimated on the basis of the event's history and projected demand; late pickups are subject to the remaining inventory at the distribution table.`
    : `La selección de talla de la franela (o del maillot/jersey, cuando el evento lo incluya) realizada en el formulario de inscripción es REFERENCIAL: NO garantiza la disponibilidad de la talla y NO admite cambios bajo ninguna circunstancia durante la entrega de kits. La producción de prendas se estima con base en los históricos del evento y la demanda proyectada; los retiros tardíos quedan sujetos al inventario restante en mesa.`;

  // ── Cláusulas POR DISCIPLINA de los artículos compartidos ──
  // RUNNING conserva VERBATIM cada redacción histórica; CICLISMO adapta el
  // vocabulario de la disciplina (corredor → ciclista, dorsal → número de
  // manubrio) sin alterar el alcance normativo de la cláusula.

  // Artículo 6 — NO TRANSFERIBILIDAD Y CONTROL DE SUPLANTACIÓN
  const transferibilidadClause = en
    ? esCiclismo
      ? `The handlebar number (bib) and the chip are PERSONAL AND NON-TRANSFERABLE. Transferring the number or already-picked-up material WITHOUT notifying and WITHOUT prior authorization from the Organization alters the standings and the awards, and may constitute fraud or identity impersonation. The registered participant is responsible for the accuracy of their data; competing with another cyclist's registration equals impersonation.`
      : `The race number (bib) and the chip are PERSONAL AND NON-TRANSFERABLE. Transferring the number or already-picked-up material WITHOUT notifying and WITHOUT prior authorization from the Organization alters the standings and the awards, and may constitute fraud or identity impersonation. The registered participant is responsible for the accuracy of their data; participating with someone else's registration equals impersonation.`
    : esCiclismo
      ? `El número de manubrio (dorsal) y el chip son PERSONALES E INTRANSFERIBLES. Ceder el número o el material ya retirado SIN notificar y SIN contar con autorización previa de la Organización altera las clasificaciones y las premiaciones, y puede constituir fraude o suplantación de identidad. El participante inscrito responde por la exactitud de sus datos; competir con la inscripción de otro ciclista equivale a suplantación.`
      : `El número de corredor (dorsal) y el chip son PERSONALES E INTRANSFERIBLES. Ceder el número o el material ya retirado SIN notificar y SIN contar con autorización previa de la Organización altera las clasificaciones y las premiaciones, y puede constituir fraude o suplantación de identidad. El participante inscrito responde por la exactitud de sus datos; participar con la inscripción de otra persona equivale a suplantación.`;

  // Artículo 8 — PROHIBIDO TRANSFERIR EL CHIP PARA MARCAR TIEMPO
  const transferChipClause = en
    ? esCiclismo
      ? `It is PROHIBITED to hand the chip to another cyclist to record or complete race time. The entire event is backed by photographic and audiovisual registration (finish-line photos, timed video, checkpoints) capable of detecting such practices. The sanction is immediate DISQUALIFICATION and, where the conduct constitutes criminal offenses —such as fraud or extortion—, the Organization will initiate the applicable LEGAL ACTIONS.`
      : `It is PROHIBITED to hand the chip to another runner to record or complete race time. The entire event is backed by photographic and audiovisual registration (finish-line photos, timed video, checkpoints) capable of detecting such practices. The sanction is immediate DISQUALIFICATION and, where the conduct constitutes criminal offenses —such as fraud or extortion—, the Organization will initiate the applicable LEGAL ACTIONS.`
    : esCiclismo
      ? `Está PROHIBIDO ceder el chip a otro ciclista para marcar o completar tiempo de la prueba. Todo el evento cuenta con respaldo de registro fotográfico y audiovisual (fotos de meta, video cronometrado, checkpoints) que permite detectar estas prácticas. La sanción es la DESCALIFICACIÓN inmediata y, cuando la conducta configure ilícitos penales —como estafa o extorsión—, la Organización iniciará las ACCIONES LEGALES aplicables.`
      : `Está PROHIBIDO ceder el chip a otro corredor para marcar o completar tiempo de la prueba. Todo el evento cuenta con respaldo de registro fotográfico y audiovisual (fotos de meta, video cronometrado, checkpoints) que permite detectar estas prácticas. La sanción es la DESCALIFICACIÓN inmediata y, cuando la conducta configure ilícitos penales —como estafa o extorsión—, la Organización iniciará las ACCIONES LEGALES aplicables.`;

  // Artículo 10 — REINGRESO POR META (corredor/ciclista según disciplina)
  const reingresoSection: ReglamentoSection = en
    ? {
        heading: articulo(
          10,
          esCiclismo
            ? "RE-ENTERING THE FINISH LINE TO LOOK FOR ANOTHER CYCLIST"
            : "RE-ENTERING THE FINISH LINE TO LOOK FOR ANOTHER RUNNER",
          en
        ),
        paragraphs: [
          esCiclismo
            ? `A cyclist who CROSSES THE FINISH LINE and re-enters through the same finish to look for, accompany or escort another cyclist will be AUTOMATICALLY DISQUALIFIED, even if they are within award positions. The finish line is a closing line: once you cross, you cross.`
            : `A runner who CROSSES THE FINISH LINE and re-enters through the same finish to look for, accompany or escort another runner will be AUTOMATICALLY DISQUALIFIED, even if they are within award positions. The finish line is a closing line: once you cross, you cross.`,
        ],
      }
    : {
        heading: articulo(
          10,
          esCiclismo
            ? "REINGRESO POR META PARA BUSCAR A OTRO CICLISTA"
            : "REINGRESO POR META PARA BUSCAR A OTRO CORREDOR",
          en
        ),
        paragraphs: [
          esCiclismo
            ? `El ciclista que INGRESE A META y vuelva a entrar por la misma meta para buscar, acompañar o escoltar a otro ciclista será DESCALIFICADO AUTOMÁTICAMENTE, incluso si se encuentra dentro de los puestos de premiación. La meta es línea de cierre: quien cruzó, cruzó.`
            : `El corredor que INGRESE A META y vuelva a entrar por la misma meta para buscar, acompañar o escoltar a otro corredor será DESCALIFICADO AUTOMÁTICAMENTE, incluso si se encuentra dentro de los puestos de premiación. La meta es línea de cierre: quien cruzó, cruzó.`,
        ],
      };

  // ── ARTÍCULO 13 — EXCLUSIVO DE CICLISMO/DMTB: la adaptación ciclística
  // del reglamento (seguridad, equipo obligatorio y conducta en ruta).
  // RUNNING NO recibe este artículo: conserva exactamente sus 12 artículos.
  const seguridadCiclismoSection: ReglamentoSection = en
    ? {
        heading: articulo(
          13,
          "MANDATORY SAFETY, EQUIPMENT AND RIDING CONDUCT (CYCLING/DMTB)",
          en
        ),
        paragraphs: [
          `MANDATORY HELMET: every participant in cycling/DMTB events must wear a certified, properly fastened helmet for the ENTIRE event, from the start line to the finish line. Riding without a helmet —or with it unfastened— prevents the participant from starting and causes immediate DISQUALIFICATION if detected on course.`,
          `BICYCLE IN GOOD CONDITION: the participant is solely responsible for riding a bicycle suited to the registered modality (MTB, road, gravel) and in safe mechanical condition (brakes, tires, steering, drivetrain), checked before the start. The Organization may remove from the start line any bicycle it deems unsafe.`,
          `MANDATORY EQUIPMENT: MTB handlebars must have bar-end plugs at their ends; the handlebar number must be fully visible and the chip placed exactly as required by Article 7. Wearing headphones/earphones or holding a mobile phone while riding is PROHIBITED throughout the event.`,
          `RIDING CONDUCT: ride in a straight line without zigzagging or blocking; overtake safely and only where conditions allow; yield the course immediately when signaled; NEVER hold onto vehicles or receive pushes from them; obey signage, volunteers, commissaires and traffic authorities; take extra care on descents and technical sections; on open-road segments, obey traffic laws. Outside technical or physical assistance away from the official support points is prohibited, except in emergencies.`,
          `SANCTIONS: violating any rule of this Article is cause for removal from the course or immediate DISQUALIFICATION, without prejudice to the formal report and referral to the Venezuelan Cycling Federation described in Article 9. The participant is solely responsible for damage or injury caused by reckless riding.`,
        ],
      }
    : {
        heading: articulo(
          13,
          "SEGURIDAD, EQUIPO OBLIGATORIO Y CONDUCTA EN RUTA (CICLISMO/DMTB)",
          en
        ),
        paragraphs: [
          `CASCO OBLIGATORIO: todo participante de eventos de ciclismo/DMTB debe usar casco certificado y correctamente abrochado durante TODA la competencia, desde la línea de salida hasta la meta. Rodar sin casco —o con él suelto— impide la participación en la largada y acarrea la DESCALIFICACIÓN inmediata si se detecta en el recorrido.`,
          `BICICLETA EN BUEN ESTADO: el participante es el único responsable de competir con una bicicleta adecuada a la modalidad inscrita (MTB, ruta, gravel) y en buen estado mecánico y de seguridad (frenos, llantas, dirección, transmisión), revisada antes de la largada. La Organización puede retirar de la línea de salida cualquier bicicleta que considere insegura.`,
          `EQUIPO OBLIGATORIO: en MTB el manubrio debe contar con tapones (bar-ends) en sus extremos; el número de manubrio debe quedar totalmente visible y el chip colocado exactamente como lo exige el Artículo 7. Está PROHIBIDO usar audífonos o auriculares y llevar el teléfono en la mano durante toda la rodada.`,
          `CONDUCTA EN RUTA: circular en línea, sin zigzag ni bloqueo; adelantar con seguridad y solo donde las condiciones lo permitan; ceder inmediatamente el paso cuando sea indicado; NUNCA agarrarse de vehículos ni recibir empuje de ellos; respetar la señalización, a los voluntarios, comisarios y autoridades de tránsito; extremar la precaución en descensos y zonas técnicas; en los tramos abiertos al tránsito, respetar las normas de circulación. Está prohibida la asistencia técnica o física externa fuera de los puntos oficiales de apoyo, salvo en emergencias.`,
          `SANCIONES: la violación de cualquier norma de este Artículo es causa de retiro del recorrido o DESCALIFICACIÓN inmediata, sin perjuicio del informe formal y el envío a la Federación Venezolana de Ciclismo descritos en el Artículo 9. El participante responde exclusivamente por los daños o lesiones que cause una rodada temeraria.`,
        ],
      };

  return [
    {
      heading: articulo(1, "OBJETO Y ACEPTACIÓN DEL REGLAMENTO", en),
      paragraphs: [
        en
          ? `This GENERAL COMPETITION REGULATIONS governs all events organized, timed and administered by Venezuela Bike and Run and establishes the mandatory sporting, disciplinary and administrative rules for each event, together with its official event sheet. Registration for any event —in any of its modalities and channels— implies full knowledge and acceptance of these regulations, its event sheet and the event's own clauses; claiming ignorance shall be no defense.`
          : `El presente REGLAMENTO GENERAL DE COMPETENCIA regula todos los eventos organizados, cronometrados y administrados por Venezuela Bike and Run, y establece las normas deportivas, disciplinarias y administrativas obligatorias para cada evento, junto con su ficha técnica oficial. La inscripción en cualquier evento —en cualquiera de sus modalidades y canales— implica conocer y aceptar íntegramente este reglamento, su ficha técnica y las cláusulas propias del evento; alegar desconocimiento no exime de su cumplimiento.`,
      ],
    },
    {
      heading: articulo(2, "BASE NORMATIVA", en),
      paragraphs: [baseNormativa],
    },
    {
      heading: articulo(3, "FICHA TÉCNICA OFICIAL DEL EVENTO", en),
      paragraphs: [
        en
          ? `Each event is governed by its OFFICIAL EVENT SHEET, an integral and inseparable part of these regulations, automatically generated from the event's real data: name, date, venue and organizer; distances and modalities with their quotas; age, gender, team (dupla) and disability categories; the official event schedule (start and course-closure / time-limit hours per modality) and the registration window (opening and closing, Venezuela time). The event sheet data are the official data of the event and prevail over any promotional material or third-party publication.`
          : `Cada evento se rige por su FICHA TÉCNICA OFICIAL, parte integral e inseparable de este reglamento, generada automáticamente con los datos reales del evento: nombre, fecha, lugar y organizador; distancias y modalidades con sus cupos; categorías por edad, género, dupla y discapacidad; cronograma oficial del evento (horas de salida y de cierre de meta / tiempos límite por modalidad) y ventana de inscripciones (apertura y cierre en hora de Venezuela). Los datos de la ficha técnica son los datos oficiales del evento y prevalecen sobre cualquier material promocional o publicación de terceros.`,
      ],
    },
    {
      heading: articulo(4, "DE LAS INSCRIPCIONES", en),
      paragraphs: [
        en
          ? `Registrations are made exclusively through the official platform channels, within the registration window published in the event sheet. Each registration is subject to the quota of the selected modality or distance; when the quota is exhausted, the modality closes. The participant is responsible for the accuracy and truthfulness of their data (full name, ID card or passport, date of birth and emergency contact), which is the basis of the assigned category and bib number. A registration is confirmed only when its associated payment has been verified and approved by the Organization; the enabled payment methods are those the organizer defines for each event.`
          : `Las inscripciones se realizan exclusivamente por los canales oficiales de la plataforma, dentro de la ventana de inscripciones publicada en la ficha técnica del evento. Cada inscripción está sujeta al cupo de la modalidad o distancia seleccionada; agotado el cupo, la modalidad se cierra. El participante responde por la exactitud y veracidad de sus datos (nombre completo, cédula o pasaporte, fecha de nacimiento y contacto de emergencia), que son la base de la categoría y del dorsal asignado. Una inscripción queda confirmada únicamente cuando el pago asociado ha sido verificado y aprobado por la Organización; los métodos de pago habilitados son los que el organizador define para cada evento.`,
        franelaClause,
      ],
    },
    {
      heading: articulo(5, "NO REEMBOLSO", en),
      paragraphs: [
        en
          ? `Registrations are NON-REFUNDABLE under any circumstances, EXCEPT for natural causes or force majeure determined by the Organization (suspension, cancellation or rescheduling of the event due to force majeure). An approved payment is final and does not admit refunds for changed plans, absence on event day or any other cause not attributable to the Organization.`
          : `Las inscripciones NO son reembolsables bajo ninguna circunstancia, SALVO causas naturales o de fuerza mayor dispuestas por la Organización (suspensión, cancelación o reprogramación del evento por razones de fuerza mayor). El pago aprobado es definitivo y no admite devolución por cambio de planes, ausencia el día del evento o cualquier otra causa no atribuible a la Organización.`,
      ],
    },
    {
      heading: articulo(6, "NO TRANSFERIBILIDAD Y CONTROL DE SUPLANTACIÓN", en),
      paragraphs: [transferibilidadClause],
    },
    {
      heading: articulo(
        7,
        en
          ? `TIMING, CHIP AND CORRECT PLACEMENT${esCiclismo ? " (CYCLING/DMTB)" : " (RUNNING)"}`
          : `CRONOMETRAJE, CHIP Y SU COLOCACIÓN CORRECTA${esCiclismo ? " (CICLISMO/DMTB)" : " (RUNNING)"}`,
        en
      ),
      paragraphs: [
        ...chipClause.paragraphs,
        ...chipColocacion,
      ],
    },
    {
      heading: articulo(
        8,
        en
          ? "TRANSFERRING THE CHIP TO RECORD TIMES IS PROHIBITED"
          : "PROHIBIDO TRANSFERIR EL CHIP PARA MARCAR TIEMPO",
        en
      ),
      paragraphs: [transferChipClause],
    },
    {
      heading: articulo(
        9,
        en
          ? "ZERO TOLERANCE, FEDERATION REPORT AND FINAL DECISIONS"
          : "CERO TOLERANCIA, INFORME A LA FEDERACIÓN Y CARÁCTER DEFINITIVO",
        en
      ),
      paragraphs: [
        en
          ? `The Organization applies ZERO TOLERANCE against fraud, impersonation, shortcutting, aggression, sabotage and any unsportsmanlike conduct against participants, organizers, volunteers or spectators.`
          : `La Organización aplica CERO TOLERANCIA contra el fraude, la suplantación, el atajo, la agresión, el Sabotaje y cualquier conducta antideportiva contra participantes, organizadores, voluntarios o público.`,
        informeFederacion,
      ],
    },
    {
      heading: reingresoSection.heading,
      paragraphs: reingresoSection.paragraphs,
    },
    {
      heading: articulo(
        11,
        en
          ? "DOUBLE PICKUP OF MEDAL, REFRESHMENTS OR SUPPLIES"
          : "DOBLE RETIRO DE MEDALLA, REFRIGERIO O INSUMOS",
        en
      ),
      paragraphs: [
        en
          ? `Anyone who picks up a medal, refreshments or any supplies from the distribution, HANDS THEM OUTSIDE to another person and RE-ENTERS (or does another lap) to claim again commits fraud against the Organization and the other participants. The sanction is a LIFETIME BAN from all Venezuela Bike and Run events.`
          : `Quien RETIRE medalla, refrigerio o cualquier insumo de la entrega, lo ENTREGUE AFUERA a otra persona y REINGRESE (o dé otra vuelta) para reclamar de nuevo, incurre en fraude contra la Organización y los demás participantes. La sanción es el VETO DE POR VIDA a todos los eventos de Venezuela Bike and Run.`,
      ],
    },
    {
      heading: articulo(
        12,
        en
          ? "AWARDS, RESULTS, LIVE MONITOR / LED SCREEN AND ORGANIZATION POWERS"
          : "PREMIACIONES, RESULTADOS, MONITOR LIVE / PANTALLA LED Y FACULTADES DE LA ORGANIZACIÓN",
        en
      ),
      paragraphs: [
        en
          ? `Awards (premiaciones) are presented according to the official categories defined in the event sheet, after the provisional results are published; the awards ceremony takes place at the time indicated in the official event schedule.`
          : `Las premiaciones se realizan según las categorías oficiales definidas en la ficha técnica del evento, previa publicación de los resultados provisionales; la ceremonia de premiación se celebra a la hora indicada en el cronograma oficial del evento.`,
        en
          ? `Results published on the event's LED screen / Live Monitor (Monitor Live) are PRELIMINARY: they allow a window of 20 (twenty) minutes counted from their on-screen publication to file claims IN WRITING with the Organization's official desk. Only the affected athlete may file the claim, in person, and it must be accompanied by a $50 (USD) DEPOSIT: the deposit is refunded ONLY if the claim proceeds; if it does NOT proceed, the deposit remains with the Organization. Once the 20-minute window closes without a written claim, the results published on screen are deemed accepted by all participants.`
          : `Los resultados publicados en la pantalla LED / Monitor Live del evento son PRELIMINARES: cuentan con un plazo de 20 (veinte) minutos contados desde su publicación en pantalla para presentar reclamos POR ESCRITO ante la mesa oficial de la Organización. El reclamo únicamente puede presentarlo el atleta afectado, en persona, y debe acompañarse de un DEPÓSITO DE 50 $ (dólares): el depósito se reembolsa SOLO si el reclamo procede; si NO procede, el depósito queda en poder de la Organización. Vencido el plazo de 20 minutos sin reclamo por escrito, los resultados publicados en pantalla se entienden aceptados por todos los participantes.`,
        en
          ? `Official times are those recorded by the electronic timing system; once the Live Monitor claim window closes, results are considered final for award purposes. The Organization keeps the power to modify the course, the schedules or any operational aspect of the event for safety or force majeure reasons, announcing it through its official channels; such modifications do not generate refunds (Article 5 — NO REFUNDS). Cases not covered by these regulations will be resolved in a FINAL manner by the Organization.`
          : `Los tiempos oficiales son los registrados por el sistema electrónico de cronometraje; vencido el plazo de reclamos del Monitor Live, los resultados se consideran definitivos para efectos de premiación. La Organización conserva la facultad de modificar el recorrido, los horarios o cualquier aspecto operativo del evento por razones de seguridad o fuerza mayor, informándolo por sus canales oficiales; dichas modificaciones no generan reembolso (Artículo 5 — NO REEMBOLSO). Los casos no previstos en este reglamento serán resueltos de manera DEFINITIVA por la Organización.`,
      ],
    },
    // ARTÍCULO 13 — SOLO CICLISMO/DMTB (seguridad, casco, equipo y conducta
    // en ruta). RUNNING termina aquí: conserva exactamente sus 12 artículos.
    ...(esCiclismo ? [seguridadCiclismoSection] : []),
  ];
}

/** Documento completo del Reglamento General de Competencia del evento
 *  (texto plano; es por defecto, en opcional)
 *
 * `fichaText` (OPCIONAL): bloque «FICHA TÉCNICA DEL EVENTO» (distancias,
 * categorías, cronograma y ventana de inscripciones generados de la BD real
 * — ver src/lib/event-ficha.ts) que se inserta tras el encabezado, ANTES de
 * los artículos. Los llamadores existentes (página pública) no lo pasan y no
 * cambian en nada; el endpoint del PDF del reglamento es el único que lo
 * compone, y el PDF se genera SIEMPRE en español — por eso la ficha solo
 * entra en la rama es.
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
  // Entidad/aliado: cuando el organizador configurado NO es Venezuela Bike
  // and Run (ej. Active Evolution), el documento declara la alianza de forma
  // explícita; si no hay organizador propio, la entidad es VBR. La
  // comparación ignora espacios/casing para que variantes escritas por el
  // organizador («VenezuelaBikeandRun», «venezuela bike and run») no
  // dupliquen la marca en la línea.
  const orgLine =
    org && org.replace(/\s+/g, "") !== "VENEZUELABIKEANDRUN"
      ? `${en ? "Organizer" : "Organizador"}: ${org} · ${en ? "In partnership with" : "En alianza con"} Venezuela Bike and Run`
      : `${en ? "Organizer" : "Organizador"}: ${org}`;
  const lugar = event.location
    ? `\n${en ? "Location" : "Lugar"}: ${event.location}`
    : "";

  const header = en
    ? `GENERAL COMPETITION REGULATIONS — ${disciplina === "CICLISMO" ? "CYCLING" : "RUNNING"}
Event: ${title}
Date: ${date}${lugar}
${orgLine}`
    : `REGLAMENTO GENERAL DE COMPETENCIA — ${disciplina}
Evento: ${title}
Fecha: ${date}${lugar}
${orgLine}`;

  const body = reglamentoSections(disciplina, lang)
    .map(
      (s) =>
        `\n${s.heading}\n${s.paragraphs.map((p) => p).join("\n\n")}`
    )
    .join("\n");

  // Ficha técnica del evento real (solo cuando el llamador la compone —
  // el PDF de descarga directa); entre el encabezado y los artículos.
  const fichaBlock = fichaText?.trim() ? `\n\n${fichaText.trim()}` : "";

  // Fecha de VIGENCIA del documento (hora de Venezuela): identifica la
  // versión del reglamento aceptado por cada inscripción (auditoría).
  const vigencia = new Intl.DateTimeFormat(en ? "en-US" : "es-VE", {
    timeZone: "America/Caracas",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date());

  return en
    ? `${header}
${body}

Document automatically generated by Venezuela Bike and Run according to the event's discipline (${disciplina === "CICLISMO" ? "CYCLING" : "RUNNING"}). The organizer may add their own clauses; these do NOT replace or reduce the above.`
    : `${header}${fichaBlock}
${body}

Documento generado automáticamente por Venezuela Bike and Run según la disciplina del evento (${disciplina}). El organizador puede añadir cláusulas propias; estas NO reemplazan ni reducen las presentes. Fecha de vigencia: ${vigencia} (hora de Venezuela).`;
}

/** URL absoluta del PDF del reglamento para DESCARGA DIRECTA (correos/portal).
 *  Slug encodeURIComponent: slugs con espacio romperían el href del correo. */
export function reglamentoPdfUrlFor(baseUrl: string, eventSlug: string): string {
  return `${baseUrl}/api/events/${encodeURIComponent(eventSlug)}/reglamento/pdf`;
}
