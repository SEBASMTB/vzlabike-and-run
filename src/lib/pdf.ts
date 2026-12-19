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
 *
 * MEMBRETE (opcional, atrás-compatibles): headerImages dibuja el
 * logo de Venezuela Bike and Run + una miniatura del evento en la
 * primera hoja (la ruta del reglamento y de la liberación lo usan;
 * sin el parámetro el PDF queda byte a byte como siempre).
 *
 * MODO COMPACTO UNA HOJA (opcional): compact=true redibuja el
 * documento con tipografía y márgenes reducidos y AUTO-AJUSTA la
 * escala (reconstruyendo el PDF desde cero en cada intento) hasta
 * que quepa en maxPages (1) hojas — para la Liberación de
 * Responsabilidad que el atleta imprime. Si aun con la escala
 * mínima no cabe (texto extraordinariamente largo), entrega el
 * PDF de la escala mínima en lugar de fallar: jamás rompe la
 * descarga.
 * ============================================================
 */

import { PDFDocument, StandardFonts, rgb, PDFFont, PDFImage } from "pdf-lib";

// ── Paleta corporativa: negro, blanco, rojo ──
const INK = rgb(0.06, 0.06, 0.06); // negro texto
const RED = rgb(0.725, 0.11, 0.11); // rojo subtítulos
const GRAY = rgb(0.45, 0.45, 0.45); // pie de página
const RULE = rgb(0.82, 0.82, 0.82); // línea fina del membrete
const WHITE = rgb(1, 1, 1); // texto sobre barras oscuras
const SOFT = rgb(0.28, 0.28, 0.28); // detalle secundario (especiales)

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

// ── CUADRÍCULA DE CATEGORÍAS (bloques compactos por distancia) ──────
// El texto del documento lleva un marcador único (@@CATEGORIAS_PDF@@)
// donde iría el listado vertical de categorías; el PDF lo consume y
// dibuja en su lugar tarjetas/cuadrículas reales (columna Masculino /
// columna Femenino con rangos compactos) + el bloque de categorías
// especiales. Los datos ESTRUCTURADOS llegan por el parámetro
// `categorias` de buildDocumentPdf (los compone event-ficha.ts).

/** Marcador en el texto que el PDF reemplaza por las cuadrículas */
export const CATEGORIAS_PDF_MARKER = "@@CATEGORIAS_PDF@@";

/** Tarjeta de una distancia: rangos compactos por género */
export interface PdfCategoriaCard {
  titulo: string;
  masculino: string[];
  femenino: string[];
  mixto: string[];
}

/** Fila del bloque de categorías especiales (Silla/Discapacidad, Caminata…) */
export interface PdfCategoriaEspecial {
  nombre: string;
  detalle: string;
}

/** Bloque completo de categorías del evento para el PDF */
export interface PdfCategoriasDocumento {
  cards: PdfCategoriaCard[];
  especiales: PdfCategoriaEspecial[];
}

/** Recuadro de cierre formal: Disposición Final + firma institucional */
export interface PdfCierreOficial {
  titulo: string;
  parrafos: string[];
  firma: { nombre: string; rol: string; web: string };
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

// ── Membrete: logo VBR + miniatura del evento ────────────────────

export interface PdfHeaderImage {
  bytes: Uint8Array;
  type: "png" | "jpg";
}

export interface PdfHeaderImages {
  logo?: PdfHeaderImage | null; // logo VBR (izquierda)
  thumb?: PdfHeaderImage | null; // miniatura del evento (derecha)
}

/** Métricas de tipografía/espaciado del documento (escala multiplicativa) */
interface LayoutOpts {
  margin: number;
  titleSize: number;
  metaSize: number;
  upperSize: number;
  bodySize: number;
  leadingFactor: number;
  upperBefore: number;
  clauseBefore: number;
  bodyBefore: number;
  emptyBefore: number;
  hanging: number;
  bottomGuard: number; // margin + reserva del pie
  footerSize: number;
}

/** Modo CLÁSICO: valores EXACTOS del generador histórico (bit a bit igual) */
const NORMAL_OPTS: LayoutOpts = {
  margin: 56,
  titleSize: 14,
  metaSize: 10.5,
  upperSize: 11,
  bodySize: 10,
  leadingFactor: 1.45,
  upperBefore: 12,
  clauseBefore: 8,
  bodyBefore: 4,
  emptyBefore: 5,
  hanging: 16,
  bottomGuard: 28,
  footerSize: 8,
};

/** Modo COMPACTO UNA HOJA: tipografía y aire reducidos para el papel del atleta */
const COMPACT_OPTS: LayoutOpts = {
  margin: 40,
  titleSize: 12.5,
  metaSize: 8.6,
  upperSize: 9,
  bodySize: 8.2,
  leadingFactor: 1.24,
  upperBefore: 7,
  clauseBefore: 4.5,
  bodyBefore: 2.5,
  emptyBefore: 2.5,
  hanging: 13,
  bottomGuard: 18,
  footerSize: 6.5,
};

/** Traduce las heurísticas de textToPdfLines a tamaños del modo elegido */
function styledLines(text: string, o: LayoutOpts): Line[] {
  const base = textToPdfLines(text);
  return base.map((l) => {
    if (l.text === "") return { ...l, size: o.bodySize, before: o.emptyBefore };
    // La primera línea del texto es el título
    const isFirst = base.indexOf(l) === 0;
    if (isFirst) return { ...l, size: o.titleSize, before: 0 };
    if (META_RE.test(l.text)) return { ...l, size: o.metaSize, before: Math.min(2, o.emptyBefore / 2) };
    const letters = l.text.replace(/[^A-Za-zÁÉÍÓÚÑÜÁÉÍÓÚñáéíóúü\s]/g, "").trim();
    const isUpper =
      letters.length >= 6 &&
      letters === letters.toUpperCase() &&
      /[A-ZÁÉÍÓÚÑÜ]/.test(letters);
    if (isUpper) return { ...l, size: o.upperSize, before: o.upperBefore };
    if (/^\s{2,}(.+)$/.test(l.text)) return { ...l, size: o.bodySize, before: 1 };
    if (CLAUSE_RE.test(l.text)) return { ...l, size: o.bodySize, before: o.clauseBefore };
    return { ...l, size: o.bodySize, before: UNDERSCORE_RE.test(l.text.trim()) ? 2 : o.bodyBefore };
  });
}

/** Escalas del auto-ajuste (compacto): de la deseada hasta la mínima legible */
const FIT_SCALES = [1, 0.94, 0.88, 0.82, 0.76, 0.7, 0.65];

/** Escala proporcional de las métricas del layout (auto-ajuste UNA HOJA) */
function scaledOpts(o: LayoutOpts, scale: number): LayoutOpts {
  if (scale === 1) return o;
  return {
    margin: Math.max(28, o.margin * scale),
    titleSize: o.titleSize * scale,
    metaSize: o.metaSize * scale,
    upperSize: o.upperSize * scale,
    bodySize: o.bodySize * scale,
    leadingFactor: o.leadingFactor,
    upperBefore: o.upperBefore * scale,
    clauseBefore: o.clauseBefore * scale,
    bodyBefore: o.bodyBefore * scale,
    emptyBefore: o.emptyBefore * scale,
    hanging: o.hanging * scale,
    bottomGuard: o.bottomGuard * scale,
    footerSize: o.footerSize * scale,
  };
}

interface BuildArgs {
  text: string;
  orgName: string;
  headerImages: PdfHeaderImages | null | undefined;
  opts: LayoutOpts;
  scale: number;
  docTitle: string;
  compact: boolean;
  categorias?: PdfCategoriasDocumento | null;
  cierre?: PdfCierreOficial | null;
}

/** Un intento completo de construcción del PDF con la escala dada */
async function buildOnce(args: BuildArgs): Promise<{ pdf: PDFDocument }> {
  const { text, orgName, headerImages, docTitle, compact } = args;
  const opts = scaledOpts(args.opts, args.scale);
  const pdf = await PDFDocument.create();
  pdf.setTitle(sanitizeWinAnsi(docTitle));
  pdf.setProducer("Venezuela Bike and Run");
  pdf.setCreator("Venezuela Bike and Run");

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageW = 595.28;
  const pageH = 841.89;
  const margin = opts.margin;
  const maxWidth = pageW - margin * 2;
  const footerOrg = sanitizeWinAnsi(orgName);

  let page = pdf.addPage([pageW, pageH]);
  let y = pageH - margin;
  const pageCount = () => pdf.getPages().length;

  // ── Membrete (solo primera hoja): banda horizontal limpia ─────────
  // Logo VBR a la izquierda + banner del evento a la derecha, AMBOS en
  // caja fija con proporción REAL preservada (fit-in-box: nunca se
  // deforman) y centrados verticalmente en la banda — sin huecos raros
  // ni imágenes aplastadas.
  if (headerImages && (headerImages.logo || headerImages.thumb)) {
    let logoImg: PDFImage | null = null;
    let thumbImg: PDFImage | null = null;
    try {
      if (headerImages.logo?.bytes) {
        logoImg =
          headerImages.logo.type === "jpg"
            ? await pdf.embedJpg(headerImages.logo.bytes)
            : await pdf.embedPng(headerImages.logo.bytes);
      }
    } catch {}
    try {
      if (headerImages.thumb?.bytes) {
        thumbImg =
          headerImages.thumb.type === "jpg"
            ? await pdf.embedJpg(headerImages.thumb.bytes)
            : await pdf.embedPng(headerImages.thumb.bytes);
      }
    } catch {}

    const contentW = pageW - margin * 2;
    const logoBoxH = compact ? 26 : 40; // altura del logo
    const logoBoxW = 200;
    const bannerBoxH = compact ? 32 : 50; // banner protagonista del evento
    const gap = 18;

    // Logo horizontal VBR: cabe en su caja conservando proporción
    const logoW = logoImg
      ? Math.min((logoBoxH * logoImg.width) / logoImg.height, logoBoxW)
      : 0;
    const logoH = logoImg
      ? Math.min((logoW * logoImg.height) / logoImg.width, logoBoxH)
      : 0;
    // Banner: ocupa el ancho restante hasta el margen derecho
    const bannerMaxW = Math.max(60, contentW - logoW - (logoImg ? gap : 0));
    const bannerW = thumbImg
      ? Math.min((bannerBoxH * thumbImg.width) / thumbImg.height, bannerMaxW)
      : 0;
    const bannerH = thumbImg
      ? Math.min((bannerW * thumbImg.height) / thumbImg.width, bannerBoxH)
      : 0;

    const bandH = Math.max(logoH, bannerH);
    if (logoImg && logoW > 0) {
      page.drawImage(logoImg, {
        x: margin,
        y: y - bandH + (bandH - logoH) / 2, // centrado en la banda
        width: logoW,
        height: logoH,
      });
    }
    if (thumbImg && bannerW > 0) {
      page.drawImage(thumbImg, {
        x: pageW - margin - bannerW,
        y: y - bandH + (bandH - bannerH) / 2,
        width: bannerW,
        height: bannerH,
      });
    }
    if ((logoImg && logoW > 0) || (thumbImg && bannerW > 0)) {
      const headerH = bandH + (compact ? 6 : 10);
      page.drawLine({
        start: { x: margin, y: y - headerH },
        end: { x: pageW - margin, y: y - headerH },
        thickness: 0.7,
        color: RULE,
      });
      y -= headerH + (compact ? 10 : 14);
    }
  }

  const newPage = () => {
    page = pdf.addPage([pageW, pageH]);
    y = pageH - margin;
  };

  // ── CUADRÍCULAS DE CATEGORÍAS + BLOQUE ESPECIAL + CIERRE ───────────
  // Dibujos de bloque que el texto plano NO puede expresar: tarjetas por
  // distancia con columnas Masculino/Femenino, el recuadro de categorías
  // especiales y el cierre formal con firma institucional. Todos con
  // salto de página seguro (segmentos que se cierran antes de romper).
  const padX = 10;
  const drawCategoriaBar = (titulo: string, fill: typeof INK) => {
    const barH = compact ? 15 : 18;
    const barSize = compact ? 8.5 : 9.5;
    page.drawRectangle({
      x: margin,
      y: y - barH,
      width: maxWidth,
      height: barH,
      color: fill,
    });
    const t = sanitizeWinAnsi(titulo);
    const tw = bold.widthOfTextAtSize(t, barSize);
    page.drawText(t, {
      x: margin + Math.max(padX, (maxWidth - tw) / 2),
      y: y - barH + (barH - barSize) / 2 + barSize * 0.24,
      size: barSize,
      font: bold,
      color: WHITE,
    });
    y -= barH;
  };

  const drawCategoriasDocumento = (doc: PdfCategoriasDocumento) => {
    const barSize = compact ? 8.5 : 9.5;
    const colHeaderH = compact ? 11 : 14;
    const colHeaderSize = compact ? 7.4 : 8.2;
    const rowH = compact ? 10.5 : 12.6;
    const rowSize = compact ? 7.6 : 8.8;
    const padBottom = compact ? 6 : 9;
    const colGap = 14;
    const colW = (maxWidth - 2 * padX - colGap) / 2;
    const col1X = margin + padX;
    const col2X = col1X + colW + colGap;
    const guard = margin + opts.bottomGuard;

    const espacioPara = (necesita: number) => {
      if (y - necesita < guard) newPage();
    };
    const closeSegment = (segTop: number) => {
      page.drawRectangle({
        x: margin,
        y: y,
        width: maxWidth,
        height: Math.max(4, segTop - y),
        borderColor: RULE,
        borderWidth: 0.9,
      });
    };
    const drawColumnHeaders = () => {
      page.drawText("MASCULINO", {
        x: col1X,
        y: y - colHeaderSize - 2,
        size: colHeaderSize,
        font: bold,
        color: RED,
      });
      page.drawText("FEMENINO", {
        x: col2X,
        y: y - colHeaderSize - 2,
        size: colHeaderSize,
        font: bold,
        color: RED,
      });
      y -= colHeaderH;
    };
    const drawHeading = (t: string) => {
      const size = opts.upperSize;
      const leading = size * opts.leadingFactor;
      y -= opts.upperBefore;
      if (y - leading < guard) newPage();
      page.drawText(sanitizeWinAnsi(t), {
        x: margin,
        y: y - size,
        size,
        font: bold,
        color: RED,
      });
      y -= leading + 2;
    };

    const drawCard = (card: PdfCategoriaCard) => {
      const rows = Math.max(card.masculino.length, card.femenino.length);
      const mixtoTexto = card.mixto.length
        ? `Mixto: ${card.mixto.join(" · ")}`
        : "";
      const mixtoSize = compact ? 7.8 : 8.4;
      const mixtoLines = mixtoTexto
        ? wrapText(sanitizeWinAnsi(mixtoTexto), regular, mixtoSize, maxWidth - 2 * padX, 0, 0)
        : [];
      if (rows === 0 && mixtoLines.length === 0) return;

      espacioPara(barSize + 4 + colHeaderH + padBottom + rowH * Math.min(Math.max(rows, 1), 4));
      let segTop = y;
      drawCategoriaBar(card.titulo, INK);
      drawColumnHeaders();
      for (let i = 0; i < rows; i++) {
        if (y - rowH < guard) {
          closeSegment(segTop);
          newPage();
          segTop = y;
          drawCategoriaBar(`${card.titulo} (continuación)`, INK);
          drawColumnHeaders();
        }
        const m = card.masculino[i] ?? "";
        const f = card.femenino[i] ?? "";
        if (m)
          page.drawText(sanitizeWinAnsi(m), {
            x: col1X,
            y: y - rowSize,
            size: rowSize,
            font: regular,
            color: INK,
          });
        if (f)
          page.drawText(sanitizeWinAnsi(f), {
            x: col2X,
            y: y - rowSize,
            size: rowSize,
            font: regular,
            color: INK,
          });
        y -= rowH;
      }
      for (const ml of mixtoLines) {
        if (y - rowH < guard) {
          closeSegment(segTop);
          newPage();
          segTop = y;
          drawCategoriaBar(`${card.titulo} (continuación)`, INK);
          drawColumnHeaders();
        }
        page.drawText(ml, {
          x: col1X,
          y: y - mixtoSize - 1,
          size: mixtoSize,
          font: regular,
          color: SOFT,
        });
        y -= rowH * 0.92;
      }
      y -= padBottom;
      closeSegment(segTop);
      y -= compact ? 8 : 11; // aire entre tarjetas
    };

    const drawEspeciales = (esps: PdfCategoriaEspecial[]) => {
      const nameSize = compact ? 7.8 : 8.8;
      const detSize = compact ? 7.4 : 8.2;
      const nameLead = nameSize * 1.4;
      const detLead = detSize * 1.32;
      const guard = margin + opts.bottomGuard;
      const rowsPre = esps.map((e) => ({
        nombre: sanitizeWinAnsi(e.nombre),
        detLines: e.detalle
          ? wrapText(sanitizeWinAnsi(e.detalle), regular, detSize, maxWidth - 2 * padX - 8, 0, 0)
          : [],
      }));
      const estHeight =
        18 +
        rowsPre.reduce(
          (a, r) => a + nameLead + r.detLines.length * detLead + 4,
          0
        ) +
        9;
      if (y - Math.min(estHeight, pageH - margin * 2) < guard) newPage();
      let segTop = y;
      drawCategoriaBar("CATEGORÍAS ESPECIALES", RED);
      for (const r of rowsPre) {
        if (y - nameLead - 2 < guard) {
          closeSegment(segTop);
          newPage();
          segTop = y;
          drawCategoriaBar("CATEGORÍAS ESPECIALES (continuación)", RED);
        }
        page.drawText(r.nombre, {
          x: margin + padX,
          y: y - nameSize,
          size: nameSize,
          font: bold,
          color: INK,
        });
        y -= nameLead;
        for (const dl of r.detLines) {
          if (y - detLead < guard) {
            closeSegment(segTop);
            newPage();
            segTop = y;
            drawCategoriaBar("CATEGORÍAS ESPECIALES (continuación)", RED);
          }
          page.drawText(`   ${dl}`, {
            x: margin + padX,
            y: y - detSize,
            size: detSize,
            font: regular,
            color: SOFT,
          });
          y -= detLead;
        }
        y -= 3;
      }
      y -= 9;
      closeSegment(segTop);
      y -= compact ? 8 : 11;
    };

    if (doc.cards.length > 0) {
      drawHeading("CATEGORÍAS POR EDAD");
      for (const card of doc.cards) drawCard(card);
    }
    if (doc.especiales.length > 0) drawEspeciales(doc.especiales);
  };

  // ── Cierre formal: recuadro de Disposición Final + firma ──────────
  const drawCierre = (c: PdfCierreOficial) => {
    const guard = margin + opts.bottomGuard;
    const barH = compact ? 15 : 19;
    const barSize = compact ? 8.5 : 9.6;
    const bodySize = compact ? 7.6 : 8.8;
    const lead = bodySize * 1.45;
    const innerW = maxWidth - 24;
    const paras = c.parrafos.map((p) =>
      wrapText(sanitizeWinAnsi(p), regular, bodySize, innerW, 0, 0)
    );
    const bodyLineCount = paras.reduce((a, ls) => a + ls.length, 0);
    const sigNameSize = compact ? 8.8 : 10;
    const sigSmallSize = compact ? 7.4 : 8.4;
    const sigLineH = compact ? 10.5 : 12.5;
    const totalH =
      barH + 10 + bodyLineCount * lead + 14 + sigLineH * 4 + 12;
    // El cierre es UN bloque indivisible: si no cabe completo, hoja nueva
    if (y - totalH < guard) newPage();
    const boxTop = y;
    const boxBottom = y - totalH;
    page.drawRectangle({
      x: margin,
      y: boxBottom,
      width: maxWidth,
      height: totalH,
      borderColor: INK,
      borderWidth: 1.1,
      color: WHITE,
    });
    page.drawRectangle({
      x: margin,
      y: boxTop - barH,
      width: maxWidth,
      height: barH,
      color: INK,
    });
    const t = sanitizeWinAnsi(c.titulo);
    const tw = bold.widthOfTextAtSize(t, barSize);
    page.drawText(t, {
      x: margin + (maxWidth - tw) / 2,
      y: boxTop - barH + (barH - barSize) / 2 + barSize * 0.24,
      size: barSize,
      font: bold,
      color: WHITE,
    });
    let cy = boxTop - barH - 10;
    for (const ls of paras) {
      for (const l of ls) {
        page.drawText(l, {
          x: margin + 12,
          y: cy - bodySize,
          size: bodySize,
          font: regular,
          color: INK,
        });
        cy -= lead;
      }
    }
    cy -= 12;
    const center = (
      s: string,
      size: number,
      font: PDFFont,
      color: typeof INK
    ) => {
      const w = font.widthOfTextAtSize(s, size);
      page.drawText(s, {
        x: margin + (maxWidth - w) / 2,
        y: cy - size,
        size,
        font,
        color,
      });
      cy -= sigLineH;
    };
    center("________________________________", sigNameSize, regular, INK);
    center(sanitizeWinAnsi(c.firma.nombre), sigNameSize, bold, INK);
    center(sanitizeWinAnsi(c.firma.rol), sigSmallSize, regular, SOFT);
    center(sanitizeWinAnsi(c.firma.web), sigSmallSize, regular, SOFT);
    y = boxBottom - 16;
  };

  const lines = styledLines(text, opts);
  for (const line of lines) {
    // Marcador de categorías → cuadrículas compactas (el marcador jamás
    // se dibuja como texto; sin datos estructurados se omite en silencio)
    if (line.text.trim() === CATEGORIAS_PDF_MARKER) {
      if (
        args.categorias &&
        (args.categorias.cards.length > 0 || args.categorias.especiales.length > 0)
      ) {
        drawCategoriasDocumento(args.categorias);
      }
      continue;
    }
    if (line.text === "") {
      y -= line.before;
      continue;
    }
    const font = line.bold ? bold : regular;
    const size = line.size;
    const leading = size * opts.leadingFactor;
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
    if (y - leading < margin + opts.bottomGuard) newPage();
    for (let i = 0; i < segments.length; i++) {
      if (y - leading < margin + opts.bottomGuard) newPage();
      const indent = i === 0 ? margin : margin + line.hanging;
      const color = line.bold && line.size >= (compact ? 8.9 : 11) ? RED : INK;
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

  // Cierre formal al final del documento (última hoja o hoja nueva)
  if (args.cierre) drawCierre(args.cierre);
  void pageCount;

  // ── Pie de página en todas las hojas ──
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    const label = `${footerOrg} · vzlabikeandrun.com - pagina ${i + 1} de ${pages.length}`;
    const size = opts.footerSize;
    const x = (pageW - regular.widthOfTextAtSize(label, size)) / 2;
    p.drawText(label, { x, y: margin / 2 + 6, size, font: regular, color: GRAY });
  });

  return { pdf };
}

/**
 * Construye el PDF (A4) a partir del texto del documento.
 * Devuelve los bytes listos para servir con Content-Disposition: attachment.
 *
 * - Sin params extra: EXACTAMENTE el mismo PDF de siempre.
 * - headerImages: membrete horizontal con logo VBR + banner del evento (1.ª hoja).
 * - categorias: cuadrículas compactas por distancia (consumen el marcador
 *   CATEGORIAS_PDF_MARKER del texto — listado vertical convertido en bloques).
 * - cierre: recuadro de Disposición Final y Aceptación Oficial + firma
 *   institucional al final del documento.
 * - compact + maxPages: modo UNA HOJA con auto-ajuste de escala (Liberación).
 */
export async function buildDocumentPdf(params: {
  docTitle: string; // nombre de archivo / asunto (sin saltos)
  text: string; // documento completo (waiver / reglamento)
  orgName?: string; // pie de página
  headerImages?: PdfHeaderImages | null; // membrete opcional
  categorias?: PdfCategoriasDocumento | null; // cuadrículas de categorías
  cierre?: PdfCierreOficial | null; // cierre formal opcional
  compact?: boolean; // modo una hoja (auto-ajuste)
  maxPages?: number; // objetivo de hojas del auto-ajuste (default 1)
}): Promise<Uint8Array> {
  const compact = !!params.compact;
  const maxPages = Math.max(1, params.maxPages ?? 1);
  const orgName = params.orgName || "Venezuela Bike and Run";
  const baseOpts = compact ? COMPACT_OPTS : NORMAL_OPTS;

  // Modo clásico: UNA sola pasada con los valores históricos (igual de siempre)
  const scales = compact ? FIT_SCALES : [1];
  void maxPages;

  let last: { pdf: PDFDocument } | null = null;
  for (const scale of scales) {
    const { pdf } = await buildOnce({
      text: params.text,
      orgName,
      headerImages: params.headerImages,
      opts: baseOpts,
      scale,
      docTitle: params.docTitle,
      compact,
      categorias: params.categorias,
      cierre: params.cierre,
    });
    last = { pdf };
    if (pdf.getPages().length <= maxPages) break; // cabe → listo
    // No cabe: siguiente escala (solo en compacto; en clásico se deja igual)
    if (!compact) break;
  }

  const finalPdf = last!.pdf;
  return finalPdf.save();
}

// ── Liberación de Responsabilidad: UNA HOJA CARTA, máquina de escribir ──

/**
 * buildWaiverLetterPdf — PDF de la Declaración de Liberación de
 * Responsabilidad en TAMÁS CARTA (612×792 pt) con fuente de MÁQUINA DE
 * ESCRIBIR (Courier) en TODO el documento: estética uniforme y control
 * exacto del espacio — las líneas con "|" y espacios múltiples quedan
 * alineadas por columnas, y cada evento (San Sebastián, La Divina Pastora,
 * ciclismo, …) genera su hoja automáticamente con sus datos.
 *
 * MEMBRETE (solo 1.ª hoja): logo VBR en NEGRO a la izquierda + sello dorado
 * «25 Anniversary» a la derecha, línea divisoria fina y el título CENTRADO.
 *
 * AUTO-AJUSTE UNA HOJA: si con el tamaño base no cabe (nombres largos,
 * dupla), reconstruye con tamaños menores hasta que quepa — jamás una 2.ª
 * página ni un texto cortado.
 */
export async function buildWaiverLetterPdf(params: {
  text: string; // documento completo (generateWaiverCompactDocument)
  docTitle: string; // título que se dibuja CENTRADO bajo el membrete
  headerImages: PdfHeaderImages | null | undefined; // logo negro + sello 25
}): Promise<Uint8Array> {
  const sizes: number[] = [9.5, 9, 8.5, 8, 7.5, 7];

  const letterW = 612; // 8.5"
  const letterH = 792; // 11"
  const margin = 40;
  const maxWidth = letterW - margin * 2; // 532 pt

  const buildOnce = async (
    bodySize: number
  ): Promise<{ pdf: PDFDocument; fit: boolean }> => {
    const pdf = await PDFDocument.create();
    pdf.setTitle(sanitizeWinAnsi(params.docTitle));
    pdf.setProducer("Venezuela Bike and Run");
    pdf.setCreator("Venezuela Bike and Run");
    const regular = await pdf.embedFont(StandardFonts.Courier);
    const bold = await pdf.embedFont(StandardFonts.CourierBold);

    const page = pdf.addPage([letterW, letterH]);
    let y = letterH - margin;

    // ── Membrete: logo VBR negro (izquierda) + sello 25 (derecha) ──
    let headerH = 0;
    let logoImg: PDFImage | null = null;
    let sealImg: PDFImage | null = null;
    try {
      if (params.headerImages?.logo?.bytes) {
        logoImg =
          params.headerImages.logo.type === "jpg"
            ? await pdf.embedJpg(params.headerImages.logo.bytes)
            : await pdf.embedPng(params.headerImages.logo.bytes);
      }
    } catch {}
    try {
      if (params.headerImages?.thumb?.bytes) {
        sealImg =
          params.headerImages.thumb.type === "jpg"
            ? await pdf.embedJpg(params.headerImages.thumb.bytes)
            : await pdf.embedPng(params.headerImages.thumb.bytes);
      }
    } catch {}
    if (logoImg) {
      const w = 158;
      const h = Math.min((w * logoImg.height) / logoImg.width, 40);
      page.drawImage(logoImg, { x: margin, y: y - h, width: w, height: h });
      headerH = Math.max(headerH, h);
    }
    if (sealImg) {
      const h = 58;
      const w = Math.min((h * sealImg.width) / sealImg.height, 52);
      page.drawImage(sealImg, {
        x: letterW - margin - w,
        y: y - h,
        width: w,
        height: h,
      });
      headerH = Math.max(headerH, h);
    }
    if (logoImg || sealImg) {
      // Línea divisoria FINA debajo del membrete
      headerH += 8;
      page.drawLine({
        start: { x: margin, y: y - headerH },
        end: { x: letterW - margin, y: y - headerH },
        thickness: 0.7,
        color: RULE,
      });
      y -= headerH + 6;
    }

    // ── Título CENTRADO (CourierBold) debajo de la línea ──
    const titleSize = 12;
    const titleText = sanitizeWinAnsi(params.docTitle).toUpperCase();
    const titleW = bold.widthOfTextAtSize(titleText, titleSize);
    // El título legal largo puede exceder el ancho en CourierBold: escala
    page.drawText(titleText, {
      x: margin + Math.max(0, (maxWidth - titleW) / 2),
      y: y - titleSize,
      size: titleSize > 0 && titleW > maxWidth ? titleSize * (maxWidth / titleW) : titleSize,
      font: bold,
      color: INK,
    });
    y -= titleSize * 1.35 + 10;

    // ── Cuerpo: TODAS las líneas en Courier (uniforme) ──
    const rawLines = sanitizeWinAnsi(params.text).split("\n");
    const titleNormalized = titleText.trim();
    const leading = bodySize * 1.32;
    const clauseRe = /^\d{1,2}\.\s/;
    // Marcador de desborde: si alguna línea cae por debajo del margen
    // inferior, esta escala NO sirve y el auto-ajuste prueba una menor.
    let overflowed = false;
    const markOverflow = () => {
      if (y - bodySize < margin + 2) overflowed = true;
    };

    const drawLiteralFit = (line: string): number => {
      // Dibuja la línea en UN renglón reduciendo el tamaño si excede el
      // ancho (control exacto de espacio: las columnas "|" nunca se rompen)
      let size = bodySize;
      let w = regular.widthOfTextAtSize(line, size);
      if (w > maxWidth) size = Math.max(6.4, (size * maxWidth) / w);
      markOverflow();
      page.drawText(line, { x: margin, y: y - bodySize, size, font: regular, color: INK });
      y -= Math.max(leading, size * 1.32);
      return size;
    };

    rawLines.forEach((rawLine, idx) => {
      const line = rawLine.replace(/\s+$/, "");
      // La primera línea del texto es el título — el membrete ya lo muestra
      // centrado: se omite aquí (case-insensitive, sin espacios sobrantes).
      if (idx === 0 && line.trim().toUpperCase() === titleNormalized) return;
      if (line.trim() === "") {
        y -= leading * 0.55;
        return;
      }
      // Espaciados de sección (líneas EN MAYÚSCULAS de sección y firmas):
      // un pequeño aire antes, igual tipografía.
      const isSection =
        /^DATOS DEL PARTICIPANTE/.test(line) ||
        /^(FIRMAS|FIRMA DEL PARTICIPANTE)/.test(line) ||
        /^(Integrante \d:)/.test(line) ||
        /^(Documento generado automáticamente)/.test(line);
      if (isSection && idx > 0) y -= 4;

      const fits = regular.widthOfTextAtSize(line, bodySize) <= maxWidth;
      if (fits || !clauseRe.test(line)) {
        drawLiteralFit(line);
        return;
      }
      // Cláusula larga: wrap por palabras (mismo tamaño, sangría 0)
      const words = line.split(/\s+/).filter(Boolean);
      let current = "";
      const flush = () => {
        if (current) {
          markOverflow();
          page.drawText(current, {
            x: margin,
            y: y - bodySize,
            size: bodySize,
            font: regular,
            color: INK,
          });
          y -= leading;
          current = "";
        }
      };
      for (const w of words) {
        const candidate = current ? `${current} ${w}` : w;
        if (regular.widthOfTextAtSize(candidate, bodySize) > maxWidth && current) {
          flush();
          current = w;
        } else {
          current = candidate;
        }
      }
      flush();
    });

    // Cota de seguridad: si el contenido rebasó la hoja, el auto-ajuste
    // exterior reintenta con el siguiente tamaño menor.
    return { pdf, fit: !overflowed };
  };

  // Auto-ajuste: primer tamaño que QUEPA en UNA sola hoja carta
  let lastPdf: PDFDocument | null = null;
  for (const size of sizes) {
    const { pdf, fit } = await buildOnce(size);
    lastPdf = pdf;
    if (fit) return pdf.save();
  }
  // Última escala (aun si desbordara: jamás romper la descarga)
  if (lastPdf) return lastPdf.save();
  const fallback = await buildOnce(sizes[sizes.length - 1]);
  return fallback.pdf.save();
}
