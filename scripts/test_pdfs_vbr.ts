/**
 * Test unitario de los PDFs VBR con membrete y UNA HOJA:
 *
 * 1. LIBERACIÓN COMPACTA (PDF de descarga del correo/página):
 *    - plantilla del evento → 1 página
 *    - pre-rellenada atleta (datos completos + dorsal) → 1 página
 *    - pre-rellenada DUPLA (2 integrantes + 2 firmas) → 1 página
 *    - con MEMBRETE (logo VBR + miniatura del evento) → 1 página
 * 2. TEXTO 100% Venezuela Bike and Run: sin referencias a CAF, Maratón CAF
 *    ni Abbott ni terceros ajenos (texto completo y compacto).
 * 3. REGLAMENTO: se genera igual que siempre sin imágenes (compatibilidad)
 *    y con membrete incluye logo + miniatura (PDF más pesado = imágenes
 *    embebidas; verificación dura de imágenes con pdfimages en el E2E).
 * 4. Compuesto: el PDF resultante carga y se parsea (válido).
 */
import {
  generateWaiverDocument,
  generateWaiverCompactDocument,
  type WaiverAthlete,
} from "../src/lib/waiver";
import { buildDocumentPdf } from "../src/lib/pdf";
import { resolveImageSource, loadVbrLogo, loadEventThumb } from "../src/lib/pdf-images";
import { generateReglamentoDocument } from "../src/lib/reglamento";
import { PDFDocument } from "pdf-lib";
import { promises as fs } from "fs";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log((cond ? "  OK  " : "  FAIL") + `  ${name}` + (detail && !cond ? ` — ${detail}` : ""));
  if (!cond) failures++;
}

const ATHLETE: WaiverAthlete = {
  nombre: "Juan Alejandro Pérez Marcano",
  cedula: "V-12.345.678",
  fechaNacimiento: "1985-04-12",
  distancia: "21K",
  categoria: "Master F 40-49",
  dorsal: 42,
};
const PARTNER: WaiverAthlete = {
  nombre: "María Alejandra Rodríguez de la Trinidad",
  cedula: "E-98.765.432",
  fechaNacimiento: "1990-11-30",
  distancia: "21K",
  categoria: "Master F 40-49",
  dorsal: 43,
};
const EVENT = {
  title: "21K La Autopista — Edición 2026",
  date: "2026-09-21",
  organizer: "VzlaBike and Run®",
  location: "Autopista Francisco Fajardo, Caracas",
  disciplina: "RUNNING",
};

// ── 1. Una sola hoja (compacto) ──
async function pageCount(bytes: Uint8Array): Promise<number> {
  const pdf = await PDFDocument.load(bytes);
  return pdf.getPages().length;
}

async function main() {

const plantillaText = generateWaiverCompactDocument({ event: EVENT });
const atletaText = generateWaiverCompactDocument({ event: EVENT, athlete: ATHLETE });
const duplaText = generateWaiverCompactDocument({
  event: EVENT,
  athlete: ATHLETE,
  partner: PARTNER,
  isDupla: true,
});

const [pdfPlantilla, pdfAtleta, pdfDupla] = await Promise.all([
  buildDocumentPdf({ docTitle: "liberacion", text: plantillaText, compact: true, maxPages: 1 }),
  buildDocumentPdf({ docTitle: "liberacion", text: atletaText, compact: true, maxPages: 1 }),
  buildDocumentPdf({ docTitle: "liberacion", text: duplaText, compact: true, maxPages: 1 }),
]);

check("liberación compacta PLANTILLA → 1 página", (await pageCount(pdfPlantilla)) === 1);
check("liberación compacta ATLETA → 1 página", (await pageCount(pdfAtleta)) === 1);
check("liberación compacta DUPLA → 1 página", (await pageCount(pdfDupla)) === 1);

// ── Membrete: logo + miniatura reales del proyecto ──
const logo = await loadVbrLogo();
check("logo VBR carga (public/logo-vbr-horizontal.png)", !!logo, String(logo?.bytes.length));
const thumb = await loadEventThumb("/event-21k-autopista.jpg", "", undefined);
check("miniatura del evento carga por ruta pública", !!thumb, String(thumb?.bytes.length));

const pdfMembrete = await buildDocumentPdf({
  docTitle: "liberacion",
  text: duplaText,
  headerImages: { logo, thumb },
  compact: true,
  maxPages: 1,
});
check("liberación compacta DUPLA con membrete → 1 página", (await pageCount(pdfMembrete)) === 1);
check("membrete: el PDF pesa más que sin imágenes (imágenes embebidas)", pdfMembrete.length > pdfDupla.length + 30000, `${pdfMembrete.length} vs ${pdfDupla.length}`);

// ── 2. Texto 100% VBR, sin terceros ajenos ──
const fullText = generateWaiverDocument({ event: EVENT, athlete: ATHLETE });
for (const [name, txt] of [
  ["texto completo pantalla", fullText],
  ["texto compacto PDF", duplaText],
] as const) {
  check(`${name}: sin "CAF"`, !/caf/i.test(txt));
  check(`${name}: sin "Abbott"`, !/abbott/i.test(txt));
  check(`${name}: sin "Maratón CAF"`, !/marat[oó]n\s+caf/i.test(txt));
}
// NOTA: expectativas actualizadas al rediseño del documento compacto
// (etiquetas en title-case y bloque de firmas con «Fecha:»). Ya fallaban
// ANTES de la adaptación ciclismo/MTB — verificados contra HEAD.
check("compacto: cláusula No reembolso presente", duplaText.includes("4. No reembolso: La inscripción no es reembolsable"));
check("compacto: cláusula No transferibilidad presente", duplaText.includes("5. No transferibilidad: El dorsal y el chip de cronometraje son personales e intransferibles"));
check("compacto: reglamento publicado en vzlabikeandrun.com", duplaText.includes("www.vzlabikeandrun.com"));
check("compacto: dorsal en datos del participante", duplaText.includes("Dorsal: #42"));
check("compacto: integrantes de dupla identificados", duplaText.includes("Integrante 1:") && duplaText.includes("Integrante 2:"));
check("compacto: firmas con fecha", /Firma: _+ *Fecha: _+ \/ _+ \/ _+/.test(duplaText));

// ── 3. Reglamento: compatibilidad + membrete ──
const reglamentoText = generateReglamentoDocument(EVENT, "es");
const regNormal = await buildDocumentPdf({ docTitle: "reglamento", text: reglamentoText });
const regMembrete = await buildDocumentPdf({
  docTitle: "reglamento",
  text: reglamentoText,
  headerImages: { logo, thumb },
});
check("reglamento sin imágenes se genera válido (≥1 página)", (await pageCount(regNormal)) >= 1);
check("reglamento con membrete: imágenes embebidas (más pesado)", regMembrete.length > regNormal.length + 30000, `${regMembrete.length} vs ${regNormal.length}`);
check("reglamento: título REGLAMENTO GENERAL DE COMPETENCIA", reglamentoText.includes("REGLAMENTO GENERAL DE COMPETENCIA"));

// ── 3b. Reglamento General de Competencia: ARTÍCULOS 1 AL 12 ÍNTEGROS ──
const ARTS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
for (const n of ARTS) {
  check(`reglamento: ARTÍCULO ${n} presente`, reglamentoText.includes(`ARTÍCULO ${n} —`));
}
check("reglamento: exactamente 12 encabezados de artículo", (reglamentoText.match(/ARTÍCULO \d+ —/g) || []).length === 12);
for (const [art, needle] of [
  ["2", "World Athletics, la Federación Venezolana de Atletismo (FVA)"],
  ["3", "FICHA TÉCNICA OFICIAL"],
  ["4", "ventana de inscripciones publicada"],
  ["5", "NO son reembolsables bajo ninguna circunstancia"],
  ["6", "PERSONALES E INTRANSFERIBLES"],
  ["7", "AMARRADO CON LAS TRENZAS, SIN DOBLAR y SIN PERFORAR"],
  ["8", "registro fotográfico y audiovisual"],
  ["9", "CERO TOLERANCIA contra el fraude"],
  ["10", "quien cruzó, cruzó"],
  ["11", "VETO DE POR VIDA"],
  ["12", "ceremonia de premiación"],
] as const) {
  check(`reglamento: Artículo ${art} — cláusula íntegra presente`, reglamentoText.includes(needle));
}
check("reglamento: garantía del chip 50 $ (running)", reglamentoText.includes("DEPÓSITO DE 50 $"));
check("reglamento EN: 12 artículos (screen)", (generateReglamentoDocument(EVENT, "en").match(/ARTICLE \d+ —/g) || []).length === 12);
const regCiclismo = generateReglamentoDocument({ ...EVENT, sportType: "cycling" }, "es");
check("reglamento CICLISMO: base normativa UCI/FVC", regCiclismo.includes("Unión Ciclista Internacional (UCI)"));
check("reglamento CICLISMO: garantía del chip retornable", regCiclismo.includes("RETORNABLE") && regCiclismo.includes("CÉDULA DE IDENTIDAD"));
check("reglamento CICLISMO: 13 artículos (12 base + Artículo 13 de seguridad ciclística)", (regCiclismo.match(/ARTÍCULO \d+ —/g) || []).length === 13);
check("reglamento CICLISMO: Artículo 13 casco/equipo/conducta", regCiclismo.includes("ARTÍCULO 13 — SEGURIDAD, EQUIPO OBLIGATORIO Y CONDUCTA EN RUTA (CICLISMO/DMTB)") && regCiclismo.includes("CASCO OBLIGATORIO"));
check("reglamento RUNNING: SIN Artículo 13 (12 artículos verbatim)", !generateReglamentoDocument(EVENT, "es").includes("ARTÍCULO 13"));

// ── 4. resolveImageSource: data URI + formatos raros → null (no rompe) ──
const png1px =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const dataImg = await resolveImageSource(png1px);
check("data URI PNG → bytes válidos", !!dataImg && dataImg.type === "png");
check("formato no soportado (webp data URI) → null", (await resolveImageSource("data:image/webp;base64,UklGRhQAAABXRUJQVlA4TAAAAAAAALYAAIhUpQEcCb0B+AMAWDEQAGUDBQYEOAEPAAIAAAEAAAABAAQAAQAAAAMAAAABAAAAAQ==")) === null);
check("ruta inexistente → null (PDF sin membrete)", (await resolveImageSource("/no-existe-xyz.png")) === null);
check("vacío → null", (await resolveImageSource("")) === null);

// ── Guardar muestras para inspección visual/hard en el E2E ──
await fs.mkdir("/tmp/vbr-pdf", { recursive: true });
await fs.writeFile("/tmp/vbr-pdf/liberacion-atleta.pdf", pdfAtleta);
await fs.writeFile("/tmp/vbr-pdf/liberacion-dupla-membrete.pdf", pdfMembrete);
await fs.writeFile("/tmp/vbr-pdf/reglamento-membrete.pdf", regMembrete);

console.log(failures === 0 ? "\nTODOS LOS CHECKS OK" : `\n${failures} FALLOS`);
process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("ERROR FATAL:", e);
  process.exit(1);
});
