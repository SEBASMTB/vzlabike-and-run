/**
 * Test unitario de las INSTRUCCIONES DE CRONOMETRAJE CICLISMO/MTB:
 * cláusula de devolución obligatoria + penalización de $50 USD por daño o
 * modificación del PVC — en el REGLAMENTO (web/PDF/wizard) y en el CORREO
 * de aprobación.
 *
 * Verifica:
 * 1. REGLAMENTO CICLISMO (es/en): guía oficial del chip en el manubrio
 *    (RFID, tirrajes, nunca doblar/perforar, cables por detrás) + cláusula
 *    «DEVOLUCIÓN OBLIGATORIA Y PENALIZACIÓN ($50 USD)» completa.
 * 2. REGLAMENTO RUNNING: cláusula histórica (empeine/trenzas) intacta y SIN
 *    texto de ciclismo.
 * 3. CORREO de aprobación: con eventSportType="cycling" lleva la guía MTB
 *    (imagen chip-guia-mtb.jpg) y la caja de devolución/penalización; con
 *    running/sin sportType mantiene la guía clásica VERBATIM.
 * 4. disciplinaOf: mapeo cycling → CICLISMO; running/triathlon → RUNNING.
 */
import {
  reglamentoSections,
  generateReglamentoDocument,
  disciplinaOf,
} from "../src/lib/reglamento";
import { generateApprovalHTML } from "../src/lib/email";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log((cond ? "  OK  " : "  FAIL") + " " + name + (detail && !cond ? ` — ${detail}` : ""));
  if (!cond) failures++;
}

// ── 1. REGLAMENTO CICLISMO (es): artículo de cronometraje con la guía MTB ──
const cicEs = reglamentoSections("CICLISMO", "es");
const art7Es = cicEs.find((s) => s.heading.includes("CRONOMETRAJE, CHIP Y SU COLOCACIÓN CORRECTA"));
check("ciclismo es: existe artículo 7 de cronometraje", !!art7Es);
const texto7Es = (art7Es?.paragraphs || []).join("\n");
check("ciclismo es: chip RFID en la PARTE TRASERA del número de manubrio", texto7Es.includes("chip electrónico RFID integrado en la PARTE TRASERA de tu número de manubrio"));
check("ciclismo es: número PLANO al frente del manubrio/volante", texto7Es.includes("coloca el número PLANO en la parte delantera del manubrio/volante"));
check("ciclismo es: sujeción con amarras plásticas (tirrajes) por orificios superiores e inferiores", texto7Es.includes("amarras plásticas (tirrajes) utilizando los orificios superiores e inferiores"));
check("ciclismo es: NUNCA dobles, enrolles ni arrugues el número", texto7Es.includes("NUNCA dobles, enrolles ni arrugues el número"));
check("ciclismo es: NUNCA perfores el área del chip ni recortes con tijeras", texto7Es.includes("NUNCA perfores el área del chip ni lo recortes o piques con tijeras"));
check("ciclismo es: NUNCA lo retires del número", texto7Es.includes("NUNCA lo retires del número"));
check("ciclismo es: cables de freno o cambios por detrás del número", texto7Es.includes("cables de freno o cambios queden por detrás del número, NUNCA tapándolo por el frente"));
check("ciclismo es: COMPROBACIÓN — visible, plano y mirando hacia adelante", texto7Es.includes("totalmente visible, plano y mirando hacia adelante"));
check("ciclismo es: cláusula DEVOLUCIÓN OBLIGATORIA Y PENALIZACIÓN ($50 USD)", texto7Es.includes("DEVOLUCIÓN OBLIGATORIA Y PENALIZACIÓN ($50 USD)"));
check("ciclismo es: chips propiedad de Venezuela Bike and Run", texto7Es.includes("propiedad de Venezuela Bike and Run"));
check("ciclismo es: devolución obligatoria en la zona de meta", texto7Es.includes("DEBEN ser devueltos al finalizar la competencia en la zona de meta"));
check("ciclismo es: prohibido modificar/cortar/picar/perforar/despegar el PVC", texto7Es.includes("prohibido modificar, cortar, picar, perforar o despegar el PVC que se entrega con el chip"));
check("ciclismo es: penalización $50.00 USD por reposición", texto7Es.includes("$50.00 USD por concepto de reposición"));
check("ciclismo es: garantía histórica intacta (RETORNABLE + cédula o depósito 50 $)", texto7Es.includes("RETORNABLE") && texto7Es.includes("CÉDULA DE IDENTIDAD o un DEPÓSITO DE 50 $"));
check("ciclismo es: SIN guía de running (empeine del zapato)", !texto7Es.includes("empeine del zapato"));

// ── 2. REGLAMENTO RUNNING (es): cláusula histórica VERBATIM, sin texto MTB ──
const runEs = reglamentoSections("RUNNING", "es");
const textoRunEs = runEs.map((s) => s.paragraphs.join("\n")).join("\n");
check("running es: cláusula histórica intacta (empeine/trenzas)", textoRunEs.includes("en VERTICAL sobre el empeine del zapato, AMARRADO CON LAS TRENZAS, SIN DOBLAR y SIN PERFORAR"));
check("running es: SIN cláusula de ciclismo (manubrio)", !textoRunEs.includes("manubrio"));
check("running es: SIN cláusula de devolución/penalización de ciclismo", !textoRunEs.includes("DEVOLUCIÓN OBLIGATORIA Y PENALIZACIÓN"));

// ── 3. REGLAMENTO CICLISMO (en): versión inglesa completa ──
const cicEn = reglamentoSections("CICLISMO", "en");
const texto7En = (cicEn.find((s) => s.heading.includes("TIMING, CHIP AND CORRECT PLACEMENT"))?.paragraphs || []).join("\n");
check("ciclismo en: MANDATORY RETURN AND PENALTY ($50 USD)", texto7En.includes("MANDATORY RETURN AND PENALTY ($50 USD)"));
check("ciclismo en: RFID chip en la parte trasera del handlebar", texto7En.includes("RFID timing chip integrated in the BACK of your handlebar number plate"));
check("ciclismo en: zip ties + MUST be returned at the finish area", texto7En.includes("plastic zip ties") && texto7En.includes("MUST be returned at the finish area after the race"));
check("ciclismo en: $50.00 USD replacement fee", texto7En.includes("$50.00 USD as a replacement fee"));
const runEn = reglamentoSections("RUNNING", "en");
check("running en: cláusula histórica intacta", runEn.map((s) => s.paragraphs.join("\n")).join("\n").includes("VERTICALLY on the shoe instep, TIED WITH THE BRAIDS"));

// ── 4. Documento completo (el que sirve la web, el PDF y el wizard) ──
const eventoCic = { title: "2DA EDICIÓN DIVINA PASTORA", date: "2026-03-15", location: "Barquisimeto", organizer: "VBR", sportType: "cycling" };
const eventoRun = { title: "MEDIA MARATÓN SAN SEBASTIÁN", date: "2026-09-21", location: "San Sebastián", organizer: "VBR", sportType: "running" };
const docCic = generateReglamentoDocument(eventoCic, "es");
const docRun = generateReglamentoDocument(eventoRun, "es");
check("doc ciclismo: contiene DEVOLUCIÓN OBLIGATORIA Y PENALIZACIÓN ($50 USD)", docCic.includes("DEVOLUCIÓN OBLIGATORIA Y PENALIZACIÓN ($50 USD)"));
check("doc ciclismo: contiene guía MTB completa (RFID + tirrajes)", docCic.includes("RFID integrado en la PARTE TRASERA") && docCic.includes("tirrajes"));
check("doc running: SIN texto de manubrio", !docRun.includes("manubrio"));
check("doc running: conserva empeine/trenzas", docRun.includes("AMARRADO CON LAS TRENZAS"));

// ── 5. CORREO de aprobación ──
const baseData = {
  firstName: "María",
  lastName: "Rondón",
  email: "maria@test.com",
  eventTitle: "2DA EDICIÓN DIVINA PASTORA MTB",
  bibNumber: 452,
  eventSlug: "2da-edicion-divina-pastora-mangocenter",
  siteUrl: "https://vzlabike-and-run.vercel.app",
};

// 5a. Evento CICLISMO: guía MTB + devolución/penalización
const htmlCic = generateApprovalHTML({ ...baseData, eventSportType: "cycling" });
check("correo ciclismo: título de la sección", htmlCic.includes("Instrucciones importantes de cronometraje (Ciclismo)"));
check("correo ciclismo: RFID en la parte trasera del número de manubrio", htmlCic.includes("parte trasera de tu número de manubrio"));
check("correo ciclismo: 3 puntos numerados (Ubicación correcta / Cuida tu chip / Comprobación)", htmlCic.includes("1. Ubicación correcta:") && htmlCic.includes("2. ¡Cuida tu chip!") && htmlCic.includes("3. Comprobación:"));
check("correo ciclismo: tirrajes y orificios", htmlCic.includes("amarras plásticas (tirrajes)") && htmlCic.includes("orificios superiores e inferiores"));
check("correo ciclismo: nunca dobles/enrolles/arrugues", htmlCic.includes("NUNCA dobles, enrolles ni arrugues el número"));
check("correo ciclismo: cables de freno o cambios por detrás", htmlCic.includes("cables de freno o cambios queden por detrás del número"));
check("correo ciclismo: imagen guía MTB hosteada en el dominio", htmlCic.includes(`src="https://vzlabike-and-run.vercel.app/chip-guia-mtb.jpg"`));
check("correo ciclismo: caja Devolución obligatoria y penalización ($50 USD)", htmlCic.includes("Devolución obligatoria y penalización ($50 USD)"));
check("correo ciclismo: propiedad de VBR + devolución en zona de meta", htmlCic.includes("propiedad de Venezuela Bike and Run") && htmlCic.includes("DEBEN ser devueltos al finalizar la competencia en la zona de meta"));
check("correo ciclismo: prohibido modificar el PVC", htmlCic.includes("modificar, cortar, picar, perforar o despegar el PVC"));
check("correo ciclismo: penalización $50.00 USD", htmlCic.includes("$50.00 USD"));
check("correo ciclismo: SIN guía de running (empeine ni imagen chip-guia.jpg)", !htmlCic.includes("empeine") && !htmlCic.includes("chip-guia.jpg"));
check("correo ciclismo: disciplina en mayúsculas también aplica (CYCLING)", (() => { const h = generateApprovalHTML({ ...baseData, eventSportType: "CYCLING" }); return h.includes("Instrucciones importantes de cronometraje (Ciclismo)"); })());

// 5b. Evento RUNNING / sin sportType: guía clásica VERBATIM
const htmlRun = generateApprovalHTML({ ...baseData });
check("correo running: título clásico intacto", htmlRun.includes("Cómo colocar tu chip"));
check("correo running: empeine/trenzas intacto", htmlRun.includes("vertical sobre el empeine del zapato, amarrado con las trenzas"));
check("correo running: imagen clásica chip-guia.jpg intacta", htmlRun.includes(`src="https://vzlabike-and-run.vercel.app/chip-guia.jpg"`));
check("correo running: SIN texto de ciclismo (manubrio/devolución MTB)", !htmlRun.includes("manubrio") && !htmlRun.includes("Devolución obligatoria"));
const htmlTri = generateApprovalHTML({ ...baseData, eventSportType: "triathlon" });
check("correo triathlon (no cycling): guía clásica", htmlTri.includes("Cómo colocar tu chip") && !htmlTri.includes("manubrio"));

// ── 6. disciplinaOf: mapeo de sportType ──
check("disciplinaOf: cycling → CICLISMO", disciplinaOf("cycling") === "CICLISMO");
check("disciplinaOf: running → RUNNING", disciplinaOf("running") === "RUNNING");
check("disciplinaOf: triathlon/multi/vacío → RUNNING (comportamiento histórico)", disciplinaOf("triathlon") === "RUNNING" && disciplinaOf("multi") === "RUNNING" && disciplinaOf(null) === "RUNNING");

console.log(failures === 0 ? "\nTODOS LOS CHECKS OK" : `\n${failures} FALLOS`);
process.exit(failures === 0 ? 0 : 1);
