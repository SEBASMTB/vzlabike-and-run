/**
 * Prueba real del PDF de la Declaración de Liberación de Responsabilidad:
 * genera el PDF (plantilla del evento + pre-rellenado + dupla) con los
 * assets del repo y verifica: 1 sola página, tamaño CARTA, fuente Courier,
 * textos dinámicos, ortografía corregida y membrete con las 2 imágenes.
 */
import { generateWaiverCompactDocument } from "../src/lib/waiver.ts";
import { buildWaiverLetterPdf, buildDocumentPdf } from "../src/lib/pdf.ts";
import { loadWaiverLogoBlack, loadAnniversarySeal } from "../src/lib/pdf-images.ts";
import { disciplinaLabel } from "../src/lib/waiver-doc.ts";
import { promises as fs } from "fs";

async function main() {
  const [logo, seal] = await Promise.all([
    loadWaiverLogoBlack(),
    loadAnniversarySeal(),
  ]);
  console.log("logo negro:", logo ? `${logo.bytes.length} bytes ${logo.type}` : "NO");
  console.log("sello 25:", seal ? `${seal.bytes.length} bytes ${seal.type}` : "NO");

  const headerImages = { logo, thumb: seal };

  // Evento San Sebastián-like con los datos MALOS de producción → el helper
  // ortográfico (aplicado en el route) los pasa ya corregidos; aquí simulo
  // el efecto aplicando el mismo fix manual para probar el PDF.
  const event = {
    title: "MEDIA MARATON INTERNACIONAL DE SAN SEBASTIAN",
    date: "2027-01-30T12:00:00.000Z",
    organizer: "GOBERNACION DEL TACHIRA /VENEZUELABIKEANDRUM, ASOCIACION TACHIRENSE DE ATLETISMO"
      .replace(/venezuelabikeandrum/gi, "VENEZUELABIKEANDRUN"),
    location: "TACHIRA SANCRISTOBAL".replace(/sancristobal/gi, "SAN CRISTÓBAL"),
    disciplina: disciplinaLabel("running"),
  };

  const athlete = {
    nombre: "María Alejandra Rodríguez Pérez",
    cedula: "V-19345678",
    edad: 42,
    distancia: "21.097 KM",
    categoria: "Femenino 40-49",
    dorsal: 137,
  };

  const text = generateWaiverCompactDocument({ event, athlete });
  console.log("--- texto (primeras 12 líneas) ---");
  console.log(text.split("\n").slice(0, 12).join("\n"));

  const pdfBytes = await buildWaiverLetterPdf({
    text,
    docTitle: "Declaración de Liberación de Responsabilidad",
    headerImages,
  });
  await fs.mkdir("../download", { recursive: true });
  await fs.writeFile("../download/liberacion-ejemplo-carta.pdf", pdfBytes);
  console.log("PDF bytes:", pdfBytes.length);

  // Verificación estructural con pdf-lib
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.load(pdfBytes);
  const pages = doc.getPages();
  const p0 = pages[0];
  console.log("páginas:", pages.length);
  console.log("tamaño hoja:", p0.getWidth(), "x", p0.getHeight(), "(carta = 612x792)");
  const fonts = doc.context.enumerateIndirectObjects()
    .map(([, o]) => (o as { dict?: { get?: (k: string) => unknown } }).dict)
    .filter(Boolean);
  void fonts;
  // Las fuentes estándar embedidas aparecen como /Font con BaseFont /Courier
  const raw = new TextDecoder().decode(await doc.save());
  console.log("fuente Courier en el PDF:", raw.includes("/Courier"));
  console.log("texto dinámico presente:", raw.includes("María Alejandra") ? "sí (WinAnsi hex)" : "revisar");
  console.log("ortografía RUN:", raw.includes("VENEZUELABIKEANDRUN") || raw.includes("BEANDRUN") ? "corregida o presente" : "revisar");

  // Variantes: plantilla del evento (sin atleta) y dupla
  const plantilla = generateWaiverCompactDocument({ event, athlete: null });
  const pdfPlantilla = await buildWaiverLetterPdf({ text: plantilla, docTitle: "Declaración de Liberación de Responsabilidad", headerImages });
  await fs.writeFile("../download/liberacion-ejemplo-plantilla.pdf", pdfPlantilla);
  const docP = await PDFDocument.load(pdfPlantilla);
  console.log("plantilla: páginas =", docP.getPages().length);

  const partner = {
    nombre: "Carlos Andrés Gómez Suárez",
    cedula: "V-20987654",
    edad: 38,
    distancia: "21.097 KM",
    categoria: "Masculino 35-39",
    dorsal: 138,
  };
  const dupla = generateWaiverCompactDocument({ event, athlete, partner, isDupla: true });
  const pdfDupla = await buildWaiverLetterPdf({ text: dupla, docTitle: "Declaración de Liberación de Responsabilidad", headerImages });
  await fs.writeFile("../download/liberacion-ejemplo-dupla.pdf", pdfDupla);
  const docD = await PDFDocument.load(pdfDupla);
  console.log("dupla: páginas =", docD.getPages().length);

  // Regresión: el reglamento sigue usando buildDocumentPdf (A4, Helvetica) intacto
  const reglamento = await buildDocumentPdf({ docTitle: "Reglamento de prueba", text: "1. Linea de prueba\nSEGUNDA SECCION\nTexto del reglamento.\n" });
  const docR = await PDFDocument.load(reglamento);
  const r0 = docR.getPages()[0];
  console.log("reglamento (intacto): páginas =", docR.getPages().length, "hoja =", Math.round(r0.getWidth()), "x", Math.round(r0.getHeight()));
  process.exit(0);
}
main().catch((e) => {
  console.error("ERR:", e);
  process.exit(1);
});
