/**
 * Test unitario de la ADAPTACIÓN DEL REGLAMENTO Y LA LIBERACIÓN DE
 * RESPONSABILIDAD para CICLISMO/MTB — aplicada ÚNICAMENTE sobre la rama
 * ciclismo (sportType="cycling" / disciplina="CICLISMO"), con RUNNING
 * conservando VERBATIM su texto histórico.
 *
 * Verifica:
 * 1. REGLAMENTO CICLISMO (es/en): Artículo 13 nuevo de SEGURIDAD, EQUIPO
 *    OBLIGATORIO Y CONDUCTA EN RUTA (casco certificado obligatorio,
 *    bicicleta en buen estado, equipo MTB, conducta de rodada, sanciones
 *    FVC) + Artículos 6/8/10 con vocabulario ciclístico (manubrio/ciclista).
 * 2. REGLAMENTO RUNNING: 12 artículos, SIN Artículo 13, SIN vocabulario de
 *    ciclismo (manubrio/ciclista/casco) y con sus cláusulas históricas
 *    íntegras (corredor, dorsal, empeine/trenzas).
 * 3. LIBERACIÓN COMPACTA (PDF 1 hoja / pantalla): ciclismo con línea de
 *    disciplina, cláusula «Casco y bicicleta», riesgos de ciclismo/MTB,
 *    devolución del chip + $50 USD del PVC; running byte-idéntico al texto
 *    histórico de 6 cláusulas.
 * 4. LIBERACIÓN LARGA (documento íntegro): ciclismo con «la Competencia»,
 *    cláusula 6 de CASCO/BICICLETA/RODADA y cláusula 10 chip/PVC $50;
 *    running con «la Carrera» intacta.
 */
import {
  reglamentoSections,
  generateReglamentoDocument,
  disciplinaOf,
  esSportCiclismo,
} from "../src/lib/reglamento";
import {
  generateWaiverDocument,
  generateWaiverCompactDocument,
} from "../src/lib/waiver";
import { disciplinaLabel } from "../src/lib/waiver-doc";
import { generateApprovalHTML } from "../src/lib/email";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log((cond ? "  OK  " : "  FAIL") + " " + name + (detail && !cond ? ` — ${detail}` : ""));
  if (!cond) failures++;
}

// ── 1. REGLAMENTO CICLISMO (es): Artículo 13 de seguridad ciclística ──
const cicEs = reglamentoSections("CICLISMO", "es");
check("ciclismo es: 13 artículos (12 base + Artículo 13)", cicEs.length === 13);
const art13 = cicEs.find((s) => s.heading.startsWith("ARTÍCULO 13"));
check("ciclismo es: heading Artículo 13 completo", !!art13 && art13.heading === "ARTÍCULO 13 — SEGURIDAD, EQUIPO OBLIGATORIO Y CONDUCTA EN RUTA (CICLISMO/DMTB)");
const t13 = (art13?.paragraphs || []).join("\n");
check("ciclismo es: CASCO OBLIGATORIO certificado y abrochado TODA la competencia", t13.includes("CASCO OBLIGATORIO") && t13.includes("casco certificado y correctamente abrochado durante TODA la competencia"));
check("ciclismo es: sin casco impide largar + descalificación", t13.includes("impide la participación en la largada") && t13.includes("DESCALIFICACIÓN inmediata si se detecta en el recorrido"));
check("ciclismo es: BICICLETA EN BUEN ESTADO (frenos, llantas, dirección, transmisión)", t13.includes("BICICLETA EN BUEN ESTADO") && t13.includes("frenos, llantas, dirección, transmisión"));
check("ciclismo es: Organización puede retirar bicicletas inseguras de la salida", t13.includes("retirar de la línea de salida cualquier bicicleta que considere insegura"));
check("ciclismo es: EQUIPO — tapones/bar-ends MTB + número visible + chip según Artículo 7", t13.includes("tapones (bar-ends)") && t13.includes("como lo exige el Artículo 7"));
check("ciclismo es: PROHIBIDO audífonos y teléfono en la mano", t13.includes("PROHIBIDO usar audífonos o auriculares"));
check("ciclismo es: CONDUCTA EN RUTA (sin zigzag/bloqueo, ceder paso, vehículos)", t13.includes("CONDUCTA EN RUTA") && t13.includes("sin zigzag ni bloqueo") && t13.includes("NUNCA agarrarse de vehículos"));
check("ciclismo es: respetar señalización/voluntarios/comisarios y normas de tránsito", t13.includes("respetar las normas de circulación") && t13.includes("voluntarios, comisarios y autoridades de tránsito"));
check("ciclismo es: SANCIONES con informe a la Federación Venezolana de Ciclismo (Art. 9)", t13.includes("SANCIONES") && t13.includes("Federación Venezolana de Ciclismo"));

// ── 2. REGLAMENTO CICLISMO: vocabulario ciclístico en Artículos 6/8/10 ──
const cicTxt = cicEs.map((s) => s.paragraphs.join("\n")).join("\n");
const h6 = cicEs.find((s) => s.heading.startsWith("ARTÍCULO 6"))?.heading || "";
check("ciclismo es: Artículo 6 con «número de manubrio (dorsal)»", cicTxt.includes("El número de manubrio (dorsal) y el chip son PERSONALES E INTRANSFERIBLES"));
check("ciclismo es: Artículo 6 suplantación «otro ciclista»", cicTxt.includes("competir con la inscripción de otro ciclista equivale a suplantación"));
check("ciclismo es: Artículo 8 «ceder el chip a otro ciclista»", cicTxt.includes("PROHIBIDO ceder el chip a otro ciclista"));
const h10 = cicEs.find((s) => s.heading.startsWith("ARTÍCULO 10"))?.heading || "";
check("ciclismo es: Artículo 10 heading «OTRO CICLISTA»", h10 === "ARTÍCULO 10 — REINGRESO POR META PARA BUSCAR A OTRO CICLISTA");
check("ciclismo es: Artículo 10 «El ciclista que INGRESE A META… otro ciclista»", cicTxt.includes("El ciclista que INGRESE A META") && cicTxt.includes("a otro ciclista será DESCALIFICADO AUTOMÁTICAMENTE"));
check("ciclismo es: frase histórica «quien cruzó, cruzó» conservada en ciclismo", cicTxt.includes("quien cruzó, cruzó"));
check("ciclismo es: guía MTB del chip del Artículo 7 intacta (Tarea D)", cicTxt.includes("chip electrónico RFID integrado en la PARTE TRASERA de tu número de manubrio") && cicTxt.includes("DEVOLUCIÓN OBLIGATORIA Y PENALIZACIÓN ($50 USD)"));

// ── 3. REGLAMENTO RUNNING: 12 artículos verbatim, SIN texto ciclismo ──
const runEs = reglamentoSections("RUNNING", "es");
check("running es: exactamente 12 artículos", runEs.length === 12);
const runTxt = runEs.map((s) => s.paragraphs.join("\n")).join("\n");
const runHeadings = runEs.map((s) => s.heading).join("\n");
check("running es: SIN Artículo 13", !runHeadings.includes("ARTÍCULO 13"));
check("running es: SIN vocabulario ciclístico (manubrio/ciclista/casco/bar-ends)", !runTxt.includes("manubrio") && !runTxt.includes("ciclista") && !runTxt.includes("CASCO") && !runTxt.includes("bar-ends"));
check("running es: Artículo 6 histórico «número de corredor (dorsal)»", runTxt.includes("El número de corredor (dorsal) y el chip son PERSONALES E INTRANSFERIBLES"));
check("running es: Artículo 8 histórico «ceder el chip a otro corredor»", runTxt.includes("PROHIBIDO ceder el chip a otro corredor"));
check("running es: Artículo 10 heading histórico «OTRO CORREDOR»", runHeadings.includes("ARTÍCULO 10 — REINGRESO POR META PARA BUSCAR A OTRO CORREDOR"));
check("running es: Artículo 10 histórico «El corredor que INGRESE A META»", runTxt.includes("El corredor que INGRESE A META"));
check("running es: cláusula chip histórica intacta (empeine/trenzas)", runTxt.includes("en VERTICAL sobre el empeine del zapato, AMARRADO CON LAS TRENZAS, SIN DOBLAR y SIN PERFORAR"));
check("running es: SIN guía MTB ni devolución/penalización de ciclismo", !runTxt.includes("DEVOLUCIÓN OBLIGATORIA Y PENALIZACIÓN") && !runTxt.includes("RFID"));

// ── 4. REGLAMENTO CICLISMO (en): versión inglesa completa ──
const cicEn = reglamentoSections("CICLISMO", "en");
check("ciclismo en: 13 artículos", cicEn.length === 13);
const art13En = cicEn.find((s) => s.heading.startsWith("ARTICLE 13"))?.heading || "";
check("ciclismo en: heading ARTICLE 13", art13En === "ARTICLE 13 — MANDATORY SAFETY, EQUIPMENT AND RIDING CONDUCT (CYCLING/DMTB)");
const t13En = (cicEn.find((s) => s.heading.startsWith("ARTICLE 13"))?.paragraphs || []).join("\n");
check("ciclismo en: MANDATORY HELMET + fastened", t13En.includes("MANDATORY HELMET") && t13En.includes("certified, properly fastened helmet for the ENTIRE event"));
check("ciclismo en: BICYCLE IN GOOD CONDITION + bar-end plugs", t13En.includes("BICYCLE IN GOOD CONDITION") && t13En.includes("bar-end plugs"));
check("ciclismo en: RIDING CONDUCT sin zigzag/blocking", t13En.includes("RIDING CONDUCT") && t13En.includes("without zigzagging or blocking"));
check("ciclismo en: Artículo 10 inglés «ANOTHER CYCLIST»", cicEn.find((s) => s.heading.startsWith("ARTICLE 10"))?.heading === "ARTICLE 10 — RE-ENTERING THE FINISH LINE TO LOOK FOR ANOTHER CYCLIST");
const runEn = reglamentoSections("RUNNING", "en");
check("running en: 12 artículos y sin Article 13", runEn.length === 12 && !runEn.map((s) => s.heading).join("\n").includes("ARTICLE 13"));

// ── 5. DOCUMENTO completo (web + PDF + snapshot del wizard) ──
const eventoCic = { title: "2DA EDICIÓN DIVINA PASTORA", date: "2026-03-15", location: "Barquisimeto", organizer: "VBR", sportType: "cycling" };
const eventoRun = { title: "MEDIA MARATÓN SAN SEBASTIÁN", date: "2027-01-30", location: "San Sebastián", organizer: "VBR", sportType: "running" };
const docCic = generateReglamentoDocument(eventoCic, "es");
const docRun = generateReglamentoDocument(eventoRun, "es");
check("doc ciclismo: 13 encabezados de artículo", (docCic.match(/ARTÍCULO \d+ —/g) || []).length === 13);
check("doc ciclismo: contiene Artículo 13 con casco", docCic.includes("ARTÍCULO 13 — SEGURIDAD, EQUIPO OBLIGATORIO Y CONDUCTA EN RUTA (CICLISMO/DMTB)") && docCic.includes("CASCO OBLIGATORIO"));
check("doc running: 12 encabezados y SIN Artículo 13", (docRun.match(/ARTÍCULO \d+ —/g) || []).length === 12 && !docRun.includes("ARTÍCULO 13"));
check("doc running: SIN texto ciclismo", !docRun.includes("manubrio") && !docRun.includes("CASCO"));
const docCicEn = generateReglamentoDocument(eventoCic, "en");
check("doc ciclismo EN: 13 ARTICLE headings", (docCicEn.match(/ARTICLE \d+ —/g) || []).length === 13);

// ── 6. LIBERACIÓN COMPACTA (PDF 1 hoja / pantalla) ──
const evCic = { title: "2DA EDICIÓN DIVINA PASTORA MANGOCENTER", date: "2026-03-15", organizer: "Venezuela Bike and Run", location: "Barquisimeto", disciplina: "CICLISMO" };
const evRun = { title: "MEDIA MARATÓN INTERNACIONAL DE SAN SEBASTIÁN", date: "2027-01-30", organizer: "Venezuela Bike and Run", location: "San Sebastián", disciplina: "RUNNING" };
const evRunSin = { title: "MEDIA MARATÓN INTERNACIONAL DE SAN SEBASTIÁN", date: "2027-01-30", organizer: "Venezuela Bike and Run", location: "San Sebastián" };

const wCic = generateWaiverCompactDocument({ event: evCic });
const wRun = generateWaiverCompactDocument({ event: evRun });
const wRunSin = generateWaiverCompactDocument({ event: evRunSin });
check("compacto ciclismo: línea de disciplina Ciclismo (MTB/Ruta)", wCic.includes("Disciplina: Ciclismo (MTB/Ruta)"));
check("compacto ciclismo: cláusula 2 «Casco y bicicleta» (CASCO CERTIFICADO abrochado)", wCic.includes("2. Casco y bicicleta: Declaro que participaré con CASCO CERTIFICADO correctamente abrochado durante toda la competencia") && wCic.includes("bicicleta en buen estado mecánico"));
check("compacto ciclismo: riesgos de ciclismo/MTB (colisiones, fallas mecánicas, terreno)", wCic.includes("colisiones con otros ciclistas, vehículos u obstáculos, fallas mecánicas, condiciones del terreno o de la vía"));
check("compacto ciclismo: cláusula 6 chip/PVC con devolución y $50.00 USD", wCic.includes("6. No transferibilidad y chip") && wCic.includes("DEBE devolverse al finalizar la competencia en la zona de meta") && wCic.includes("reposición de $50.00 USD"));
check("compacto ciclismo: 7 cláusulas numeradas (sin cláusula 8)", ["1.", "2.", "3.", "4.", "5.", "6.", "7."].every((n) => wCic.includes(`${n} `)) && !wCic.includes("8. "));
check("compacto ciclismo: SIN cláusula histórica de running (2. Asunción con «caídas, accidentes»)", !wCic.includes("todos los riesgos propios del evento (caídas, accidentes"));
check("compacto ciclismo: destreza técnica en cláusula 1", wCic.includes("con la destreza técnica necesaria sobre la bicicleta"));
check("compacto running: 6 cláusulas históricas intactas", wRun.includes("2. Asunción de riesgos y exoneración") && wRun.includes("todos los riesgos propios del evento (caídas, accidentes, enfermedades, lesiones o fallecimiento)") && wRun.includes("5. No transferibilidad: El dorsal y el chip de cronometraje son personales e intransferibles"));
check("compacto running: SIN texto ciclismo (casco/manubrio/PVC/disciplina)", !wRun.includes("CASCO") && !wRun.includes("manubrio") && !wRun.includes("PVC") && !wRun.includes("Disciplina:"));
check("compacto running ≡ running sin disciplina (disciplina no altera running)", wRun === wRunSin);

// ── 7. LIBERACIÓN LARGA (documento íntegro) ──
const dCic = generateWaiverDocument({ event: evCic });
const dRun = generateWaiverDocument({ event: evRunSin });
check("largo ciclismo: «la Competencia» y sin «la Carrera»", dCic.includes("la Competencia") && !dCic.includes("la Carrera"));
check("largo ciclismo: cláusula 6 CASCO, BICICLETA Y RODADA", dCic.includes("6. CASCO, BICICLETA Y RODADA") && dCic.includes("CASCO CERTIFICADO correctamente abrochado durante toda la Competencia"));
check("largo ciclismo: cláusula 7 riesgos de ciclismo (colisiones/fallas mecánicas)", dCic.includes("7. Conozco, asumo y acepto") && dCic.includes("colisiones con otros ciclistas, vehículos u obstáculos, fallas mecánicas de la bicicleta"));
check("largo ciclismo: cláusula 10 chip manubrio/PVC + devolución + $50.00 USD", dCic.includes("10. NO TRANSFERIBILIDAD Y CHIP") && dCic.includes("número de manubrio (dorsal)") && dCic.includes("$50.00 USD por concepto de reposición"));
check("largo ciclismo: 10 cláusulas numeradas", [...Array(10)].every((_, i) => dCic.includes(`${i + 1}. `)) && !dCic.includes("11. "));
check("largo ciclismo: destreza técnica en cláusula 4", dCic.includes("4. Estoy adecuadamente informado(a) de que debo estar entrenado(a) y contar con la destreza técnica necesaria sobre la bicicleta"));
check("largo running: texto histórico VERBATIM (Carrera, cláusula 9, sin casco)", dRun.includes("participar en la Carrera") && dRun.includes("9. NO TRANSFERIBILIDAD: el número de corredor (dorsal)") && !dRun.includes("CASCO") && !dRun.includes("Competencia"));
check("largo running: 9 cláusulas numeradas (histórico)", [...Array(9)].every((_, i) => dRun.includes(`${i + 1}. `)) && !dRun.includes("10. "));

// ── 8. MAPEO de sportType → disciplina (mismo criterio que clubesParaDisciplina) ──
check("esSportCiclismo: cycling → CICLISMO", esSportCiclismo("cycling") && disciplinaOf("cycling") === "CICLISMO");
check("esSportCiclismo: mtb (valor del panel) → CICLISMO", esSportCiclismo("mtb") && disciplinaOf("mtb") === "CICLISMO");
check("esSportCiclismo: ciclismo (valor del panel) → CICLISMO", esSportCiclismo("ciclismo") && disciplinaOf("ciclismo") === "CICLISMO");
check("esSportCiclismo: mtb-ruta → CICLISMO", esSportCiclismo("mtb-ruta") && disciplinaOf("mtb-ruta") === "CICLISMO");
check("esSportCiclismo: MTB en mayúsculas/espacios → CICLISMO", esSportCiclismo(" MTB ") && disciplinaOf("MTB") === "CICLISMO");
check("esSportCiclismo: running/trail/atletismo → RUNNING", !esSportCiclismo("running") && !esSportCiclismo("trail") && !esSportCiclismo("atletismo"));
check("esSportCiclismo: triatlon/multi/vacío/null → RUNNING (histórico)", !esSportCiclismo("triatlon") && !esSportCiclismo("multi") && !esSportCiclismo("") && !esSportCiclismo(null));
check("disciplinaLabel (waiver-doc): mtb → CICLISMO y running → RUNNING", disciplinaLabel("mtb") === "CICLISMO" && disciplinaLabel("running") === "RUNNING");

// ── 9. CORREO de aprobación: gate ciclismo también con mtb/ciclismo ──
const baseEmail = {
  firstName: "Carlos", lastName: "Ciclista", email: "carlos@test.com",
  eventTitle: "RUTA MTB 40K", bibNumber: 12, eventSlug: "evento-mtb-test",
  siteUrl: "https://vzlabike-and-run.vercel.app",
};
check("correo mtb: guía ciclismo (manubrio + devolución $50)", (() => {
  const h = generateApprovalHTML({ ...baseEmail, eventSportType: "mtb" });
  return h.includes("Instrucciones importantes de cronometraje (Ciclismo)") && h.includes("Devolución obligatoria y penalización ($50 USD)") && !h.includes("empeine");
})());
check("correo ciclismo (valor del panel): guía ciclismo", (() => {
  const h = generateApprovalHTML({ ...baseEmail, eventSportType: "ciclismo" });
  return h.includes("Instrucciones importantes de cronometraje (Ciclismo)") && !h.includes("empeine");
})());
check("correo running: guía clásica intacta con el nuevo mapeo", (() => {
  const h = generateApprovalHTML({ ...baseEmail, eventSportType: "running" });
  return h.includes("Cómo colocar tu chip") && !h.includes("manubrio");
})());
check("correo triatlon: guía clásica (no ciclismo)", (() => {
  const h = generateApprovalHTML({ ...baseEmail, eventSportType: "triatlon" });
  return h.includes("Cómo colocar tu chip") && !h.includes("manubrio");
})());

// ── 10. REGLAMENTO/LIBERACIÓN con sportType "mtb" (valor real del panel) ──
const docMtb = generateReglamentoDocument({ title: "RUTA MTB", date: "2026-05-10", sportType: "mtb" }, "es");
check("doc sportType=mtb: 13 artículos con Artículo 13 de casco", (docMtb.match(/ARTÍCULO \d+ —/g) || []).length === 13 && docMtb.includes("CASCO OBLIGATORIO"));
const wMtb = generateWaiverCompactDocument({ event: { title: "RUTA MTB", date: "2026-05-10", organizer: "VBR", disciplina: "CICLISMO" } });
check("compacto mtb(disciplina CICLISMO): cláusula Casco y bicicleta", wMtb.includes("2. Casco y bicicleta: Declaro que participaré con CASCO CERTIFICADO"));

console.log(failures === 0 ? "\nTODOS LOS CHECKS OK" : `\n${failures} FALLOS`);
process.exit(failures === 0 ? 0 : 1);
