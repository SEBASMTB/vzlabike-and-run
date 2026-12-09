/**
 * ============================================================
 * Generador de PDF de documentos (liberación / reglamento).
 *
 * pdf-lib con fuentes estándar (Helvetica) — JS puro, sin fs ni
 * fuentes externas: funciona en el runtime Node de Vercel sin
 * configuración. Codificación WinAnsi (acentos y ñ correctos,
 * con saneamiento previo de tipografía exótica).
 *
 * Entrada: el MISMO texto plano que se muestra en pantalla
 * (waiver.ts / reglamento.ts), con heurísticas de estilo:
 * - Línea 1 → título grande en negro.
 * - Líneas EN MAYÚSCULAS → subtítulos en rojo corporativo.
 * - Cláusulas "N. texto" → sangría francesa.
 * - Pie de página con paginación.
 * ============================================================
 */

import { PDFDocument, StandardFonts, rgb, PDFFont } from "pdf-lib";

// ── Paleta corporativa: negro, blanco, rojo ──
const INK = rgb(0.06, 0.06, 0.06); // negro texto
const RED = rgb(0.725, 0.11, 0.11); // rojo subtítulos
const GRAY = rgb(0.45, 0.45, 0.45); // pie de página

/** Tipografía exótica → equivalente WinAnsi; luego se descarta lo no imprimible */
export function sanitizeWinAnsi(input: string): string {
  const replaced = (input || "")
    .replace(/[—–]/g, "-")
    .replace(/['']/g, "'")
    .replace(/[""]/g, '"')
    .replace(/…/g, "...")
    .replace(/[•‣◦]/g, "-")
    .replace(/→/g, "->")
    .replace(/\u00a0/g, " ");
  // WinAnsi cubre Latin-1 imprimible: conservamos 0x20-0xFF, \n y \t
  return replaced
    .split("")
    .filter((c) => c === "\n" || c === "\t" || (c.charCodeAt(0) >= 0x20 && c.charCodeAt(0) <= 0xff))
    .join("");
}

interface Line {
  text: string;
  bold: boolean;
  size: number;
  before: number; // espacio vertical previo
  hanging: number; // sangría francesa para cláusulas "N."
}

const CLAUSE_RE = /^(\d{1,2}\.)\s+/;
const META_RE = /^(Evento|Fecha|Lugar|Organizador):/;
const UNDERSCORE_RE = /^[__·]+$/;

/** Texto plano → líneas con estilo según heurísticas del documento legal */
export function textToPdfLines(text: string): Line[] {
  const raw = sanitizeWinAnsi(text).split("\n");
  const lines: Line[] = [];
  raw.forEach((l0, idx) => {
    const l = l0.replace(/\s+$/, "");
    if (l.trim() === "") {
      lines.push({ text: "", bold: false, size: 10, before: 5, hanging: 0 });
      return;
    }
    // Título del documento (primera línea, mayúsculas)
    if (idx === 0) {
      lines.push({ text: l, bold: true, size: 14, before: 0, hanging: 0 });
      return;
    }
    // Encabezado de datos del evento ("Evento:", "Fecha:", ...)
    if (META_RE.test(l)) {
      lines.push({ text: l, bold: true, size: 10.5, before: 2, hanging: 0 });
      return;
    }
    // Subtítulos EN MAYÚSCULAS
    const letters = l.replace(/[^A-Za-zÁÉÍÓÚÑÜÁÉÍÓÚñáéíóúü\s]/g, "").trim();
    const isUpper =
      letters.length >= 6 &&
      letters === letters.toUpperCase() &&
      /[A-ZÁÉÍÓÚÑÜ]/.test(letters);
    if (isUpper) {
      lines.push({ text: l, bold: true, size: 11, before: 12, hanging: 0 });
      return;
    }
    // Sub-líneas indentadas ("  Nombre completo: ...")
    const sub = l.match(/^\s{2,}(.+)$/);
    if (sub) {
      lines.push({ text: sub[1], bold: false, size: 10, before: 1, hanging: 0 });
      return;
    }
    // Cláusulas numeradas → sangría francesa
    if (CLAUSE_RE.test(l)) {
      lines.push({ text: l, bold: false, size: 10, before: 8, hanging: 16 });
      return;
    }
    // Bloque de firmas (líneas con guiones bajos) → un poco más de aire
    lines.push({
      text: l,
      bold: false,
      size: 10,
      before: UNDERSCORE_RE.test(l.trim()) ? 2 : 4,
      hanging: 0,
    });
  });
  return lines;
}

/** Envuelve un texto al ancho disponible con sangría francesa */
function wrapText(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
  firstIndent: number,
  hanging: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const out: string[] = [];
  let current = "";
  let indent = firstIndent;
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    const width =
      indent * 1 + font.widthOfTextAtSize(candidate, size); // aprox: indent en pt
    if (width > maxWidth && current) {
      out.push(current);
      current = w;
      indent = firstIndent + hanging;
    } else {
      current = candidate;
    }
  }
  if (current) out.push(current);
  return out;
}

/**
 * Construye el PDF (A4) a partir del texto del documento.
 * Devuelve los bytes listos para servir con Content-Disposition: attachment.
 */
export async function buildDocumentPdf(params: {
  docTitle: string; // nombre de archivo / asunto (sin saltos)
  text: string; // documento completo (waiver / reglamento)
  orgName?: string; // pie de página
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(sanitizeWinAnsi(params.docTitle));
  pdf.setProducer("Venezuela Bike and Run");
  pdf.setCreator("Venezuela Bike and Run");

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageW = 595.28;
  const pageH = 841.89;
  const margin = 56;
  const maxWidth = pageW - margin * 2;
  const footerOrg = sanitizeWinAnsi(params.orgName || "Venezuela Bike and Run");

  let page = pdf.addPage([pageW, pageH]);
  let y = pageH - margin;
  let pageCount = 1;

  const newPage = () => {
    page = pdf.addPage([pageW, pageH]);
    pageCount++;
    y = pageH - margin;
  };

  for (const line of textToPdfLines(params.text)) {
    if (line.text === "") {
      y -= 5 + line.before;
      continue;
    }
    const font = line.bold ? bold : regular;
    const size = line.size;
    const leading = size * 1.45;
    const segments = wrapText(
      sanitizeWinAnsi(line.text),
      font,
      size,
      maxWidth,
      0,
      line.hanging
    );
    // Espacio previo + salto de página si no cabe el primer renglón
    y -= line.before;
    if (y - leading < margin + 28) newPage();
    for (let i = 0; i < segments.length; i++) {
      if (y - leading < margin + 28) newPage();
      const indent = i === 0 ? margin : margin + line.hanging;
      const color = line.bold && line.size >= 11 ? RED : INK;
      page.drawText(segments[i], {
        x: indent,
        y: y - size,
        size,
        font,
        color,
      });
      y -= leading;
    }
  }

  // ── Pie de página en todas las hojas ──
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const label = `${footerOrg} · vzlabikeandrun.com - pagina ${i + 1} de ${pages.length}`;
    const size = 8;
    const x = (pageW - regular.widthOfTextAtSize(label, size)) / 2;
    p.drawText(label, { x, y: margin / 2 + 6, size, font: regular, color: GRAY });
  });
  void pageCount;

  return pdf.save();
}
