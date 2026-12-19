/**
 * PDF VISUAL del rediseño del reglamento — construye un documento completo
 * con el motor real (buildDocumentPdf): membrete con logo VBR + banner,
 * cuadrículas de categorías (gemelo Divina Pastora), bloque especiales y
 * cierre oficial. Salida: /tmp/reglamento-visual.pdf
 * Ejecutar: npx tsx scripts/test-pdf-visual.ts
 */
import { readFileSync } from "fs";
import { buildDocumentPdf, type PdfCategoriasDocumento } from "../src/lib/pdf";

const fichaTexto = `FICHA TÉCNICA DEL EVENTO

DISTANCIAS Y MODALIDADES
- CARRERA 10K - Carrera · 10 km · Cupo: 500
- CAMINATA 5K - Recreativa / caminata · 5 km · Cupo: 300

@@CATEGORIAS_PDF@@

CRONOGRAMA OFICIAL DEL EVENTO
- 07:00 AM — Salida 10K
- 09:30 AM — Cierre de meta · Tiempo limite 2:30

VENTANA DE INSCRIPCIONES
- Apertura de inscripciones: 1 de enero de 2026, 08:00 AM (hora de Venezuela)
- Cierre de inscripciones: 1 de febrero de 2026, 08:00 AM (hora de Venezuela)`;

const categorias: PdfCategoriasDocumento = {
  cards: [
    {
      titulo: "CARRERA 10K",
      masculino: ["15-18", "19-29", "30-34", "35-39", "40-44", "45-49", "50-54", "55-59", "60-64", "65+"],
      femenino: ["15-18", "19-29", "30-34", "35-39", "40-44", "45-49", "50-54", "55-59", "60-64", "65+"],
      mixto: [],
    },
    {
      titulo: "CATEGORÍAS DEL EVENTO",
      masculino: ["Elite (18-39)", "Master 40-49", "Master 50-59", "Master 60+"],
      femenino: ["Elite (18-39)", "Master 40-49", "Master 50-59", "Master 60+"],
      mixto: ["Dupla (18-99)"],
    },
  ],
  especiales: [
    { nombre: "15 - 99 SILLA", detalle: "Masculino y Femenino · 15 a 99 años · Discapacidad · CARRERA 10K" },
    { nombre: "15 - 99 CAMINATA", detalle: "Masculino y Femenino · 15 a 99 años · Caminata · CARRERA 10K" },
    { nombre: "CAMINATA UNICA", detalle: "Mixto · 15 a 99 años · Caminata · CAMINATA 5K" },
  ],
};

const documento = `REGLAMENTO GENERAL DE COMPETENCIA — RUNNING
Evento: 2DA EDICIÓN DIVINA PASTORA MANGOCENTER 2026
Fecha: 15 DE FEBRERO DE 2026
Lugar: Barquisimeto, Lara
Organizador: Venezuela Bike and Run

${fichaTexto}

ARTÍCULO 1 — OBJETO Y ACEPTACIÓN DEL REGLAMENTO
El presente REGLAMENTO GENERAL DE COMPETENCIA regula todos los eventos organizados, cronometrados y administrados por Venezuela Bike and Run, y establece las normas deportivas, disciplinarias y administrativas obligatorias para cada evento, junto con su ficha técnica oficial. La inscripción en cualquier evento —en cualquiera de sus modalidades y canales— implica conocer y aceptar íntegramente este reglamento, su ficha técnica y las cláusulas propias del evento; alegar desconocimiento no exime de su cumplimiento.

ARTÍCULO 4 — DE LAS INSCRIPCIONES
La selección de talla de la franela (o del maillot/jersey, cuando el evento lo incluya) realizada en el formulario de inscripción es REFERENCIAL: NO garantiza la disponibilidad de la talla y NO admite cambios bajo ninguna circunstancia durante la entrega de kits. La producción de prendas se estima con base en los históricos del evento y la demanda proyectada; los retiros tardíos quedan sujetos al inventario restante en mesa.

ARTÍCULO 12 — PREMIACIONES, RESULTADOS, MONITOR LIVE / PANTALLA LED Y FACULTADES DE LA ORGANIZACIÓN
Las premiaciones se realizan según las categorías oficiales definidas en la ficha técnica del evento, previa publicación de los resultados provisionales; la ceremonia de premiación se celebra a la hora indicada en el cronograma oficial del evento.
Los resultados publicados en la pantalla LED / Monitor Live del evento son PRELIMINARES: cuentan con un plazo de 20 (veinte) minutos contados desde su publicación en pantalla para presentar reclamos POR ESCRITO ante la mesa oficial de la Organización. El reclamo únicamente puede presentarlo el atleta afectado, en persona, y debe acompañarse de un DEPÓSITO DE 50 $ (dólares): el depósito se reembolsa SOLO si el reclamo procede; si NO procede, el depósito queda en poder de la Organización.
Los tiempos oficiales son los registrados por el sistema electrónico de cronometraje; vencido el plazo de reclamos del Monitor Live, los resultados se consideran definitivos para efectos de premiación.

Documento generado automáticamente por Venezuela Bike and Run según la disciplina del evento (RUNNING). Fecha de vigencia: 19 de diciembre de 2026, 10:00 PM (hora de Venezuela).`;

async function main() {
  const logoBytes = new Uint8Array(readFileSync("public/logo-vbr-horizontal.png"));
  let thumb: { bytes: Uint8Array; type: "png" | "jpg" } | null = null;
  try {
    // banner de un evento real del repo si existe
    thumb = { bytes: new Uint8Array(readFileSync("public/cupos-agotados-default.svg").slice(0, 0).length ? new Uint8Array() : new Uint8Array(readFileSync("public/logo-vbr-horizontal.png"))), type: "png" };
  } catch {
    thumb = null;
  }
  // Buscar un banner real en public/ para simular el del evento
  const bannerCandidates = [
    "public/banners/divina-pastora.jpg",
    "public/ecommerce/products/divina-pastora.jpg",
  ];
  for (const c of bannerCandidates) {
    try {
      thumb = { bytes: new Uint8Array(readFileSync(c)), type: "jpg" };
      break;
    } catch {}
  }

  const pdf = await buildDocumentPdf({
    docTitle: "Reglamento Oficial — 2da Edición Divina Pastora Mangocenter 2026",
    text: documento,
    headerImages: { logo: { bytes: logoBytes, type: "png" }, thumb },
    categorias,
    cierre: {
      titulo: "DISPOSICIÓN FINAL Y ACEPTACIÓN OFICIAL",
      parrafos: [
        "La inscripción y la participación en este evento implican la aceptación ÍNTEGRA del presente REGLAMENTO GENERAL DE COMPETENCIA, de su ficha técnica oficial y de las cláusulas propias del organizador. Los casos no previstos serán resueltos de manera DEFINITIVA por la Organización.",
        "La versión vigente de este reglamento y los documentos oficiales del evento están disponibles en vzlabikeandrun.com.",
      ],
      firma: {
        nombre: "Venezuela Bike and Run",
        rol: "Organización y Cronometraje Oficial",
        web: "vzlabikeandrun.com",
      },
    },
  });
  const { writeFileSync } = await import("fs");
  writeFileSync("/tmp/reglamento-visual.pdf", Buffer.from(pdf));
  console.log("PDF generado: /tmp/reglamento-visual.pdf (" + pdf.length + " bytes)");
}
main();
