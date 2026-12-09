/**
 * Información General — utilidades compartidas de formato.
 *
 * Una sola lógica para el editor del administrador y la tarjeta pública:
 * - sanitizeInfoHtml: lista blanca de etiquetas (sin atributos) para guardar y mostrar.
 * - autoFormatTextToHtml: toma texto plano pegado (WhatsApp, flyers, PDFs, docs) y lo
 *   organiza en párrafos/listas con espaciado, separando etiquetas ("Recorrido 21K:",
 *   "Costo/Incluye:", "Método de Pago/Banco:", "Entrega de Materiales/Lugar:") y
 *   resaltando en negrita títulos, etiquetas y datos clave (fechas, horas, distancias,
 *   montos/tasas).
 * - renderInfoGeneral: punto de entrada para la vista pública (HTML guardado o texto
 *   plano heredado).
 * - autoFormatHtmlDocument: aplica el mismo criterio al documento ya escrito en el
 *   editor SIN tocar bloques con formato manual (strong/em/listas/encabezados).
 */

// ─── Escapado y detección ────────────────────────────────────────────────────

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

export function escapeInfoText(s: string): string {
  return String(s ?? "").replace(/[&<>"]/g, (c) => HTML_ESCAPES[c]);
}

const ALLOWED_TAGS = /^(p|br|strong|b|em|i|u|ul|ol|li|h2|h3|h4|span|div)$/i;

/** ¿El texto ya viene como HTML del editor enriquecido? (conservador) */
export function looksLikeHtml(s: string): boolean {
  return /<(p|br|h2|h3|h4|ul|ol|li|strong|b|em|i|u|span|div)\b[^>]*>/i.test(
    String(s ?? "")
  );
}

// ─── Sanitizado (sin DOM, funciona en servidor y cliente) ───────────────────

/** Deja pasar solo etiquetas seguras y les quita TODOS los atributos. */
export function sanitizeInfoHtml(html: string): string {
  let out = String(html ?? "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|svg|math|link|meta)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?(script|style|iframe|object|embed|svg|math|link|meta)\b[^>]*>/gi, "")
    .replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g, (m, tag: string) =>
      ALLOWED_TAGS.test(tag) ? m : ""
    )
    // etiquetas permitidas sin atributos (class/style/on*/href…)
    .replace(/<([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g, (_m, tag: string) => `<${tag.toLowerCase()}>`)
    .trim();
  // balance básico: cierra listas/párrafos que el navegador pudiera dejar abiertos
  for (const t of ["ul", "ol", "p", "h2", "h3", "h4"]) {
    const open = (out.match(new RegExp(`<${t}>`, "gi")) || []).length;
    const close = (out.match(new RegExp(`</${t}>`, "gi")) || []).length;
    if (open > close) out += `</${t}>`.repeat(open - close);
  }
  return out;
}

/** Texto plano legible a partir de HTML (para metadata, resúmenes, etc.). */
export function infoGeneralToPlain(html: string): string {
  return String(html ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h2|h3|h4|li|div|ul|ol)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ─── Resalte de datos clave (fechas, horas, distancias, montos) ─────────────

/**
 * Una sola pasada para evitar negritas anidadas. Aplicar SIEMPRE sobre texto ya escapado.
 * Cubre: $35 / 6702,50 Bs / 35 USD / 5:00 am / 07:30 hrs / 15 de febrero de 2026 /
 * 15 feb / 12/02/2026 / 10K / 5k / 21 km.
 */
const KEY_DATA_RE =
  /(\$ ?\d[\d.,]*)|(\b\d[\d.,]* ?(?:USD|USDT|Bs\.?|Bsf|EUR|bolívares)\b)|(\b\d{1,2}:\d{2} ?(?:a\.? ?m\.?|p\.? ?m\.?|am|pm|hrs?\.?|h)?\b)|(\b\d{1,2} ?(?:de )?(?:en(?:e|o)|feb(?:r|rero)?|mar(?:z|zo)?|abr(?:i|il)?|may(?:o)?|jun(?:i|io)?|jul(?:i|io)?|ago(?:s|sto)?|sept?(?:i|ie)mbre?|oct(?:u|ubre)?|nov(?:i|iembre)?|dic(?:i|iembre)?)[a-z]*\.?(?: ?(?:de[l]? ?)?\d{4})?\b)|(\b\d{1,2}[\/-]\d{1,2}(?:[\/-]\d{2,4})?\b)|(\b\d{1,3}(?:[.,]\d+)? ?km?\b)/gi;

function boldKeyData(escaped: string): string {
  return escaped.replace(KEY_DATA_RE, (m) => `<strong>${m}</strong>`);
}

// ─── Etiquetas y bloques al pegar ────────────────────────────────────────────

/** "Recorrido 21K:", "Costo/Incluye:", "Método de Pago/Banco:", "Fecha:", "10K:" … */
const LABEL_RE = /^\s*([A-ZÁÉÍÓÚÜÑ0-9][A-ZÁÉÍÓÚÜÑ0-9a-záéíóúüñ().\/\-\s&]{0,38}):\s*(.*)$/;
/** Viñetas típicas de WhatsApp/flyers: • · ▪ ● ◦ ‣ ⁃ - – * */
const BULLET_RE = /^[\u2022\u00b7\u25aa\u25cf\u25e6\u2023\u2043\u25cb\u2219\-*\u2013]\s+/;
/** Listas numeradas: "1." "1)" "1 -" */
const NUMBER_RE = /^\d{1,2}[.)]\s+/;

/** Línea corta toda en MAYÚSCULAS y sin ":" → título de sección. */
function isUppercaseHeading(line: string): boolean {
  if (line.length < 3 || line.length > 60) return false;
  if (/[:]/.test(line)) return false;
  if (/[a-záéíóúüñ]/.test(line)) return false;
  return /[A-ZÁÉÍÓÚÜÑ]/.test(line);
}

/**
 * Texto plano → HTML limpio: cada línea su propio bloque (párrafo/lista),
 * etiquetas y títulos en negrita/encabezado, datos clave en negrita.
 */
export function autoFormatTextToHtml(raw: string): string {
  const text = String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\u00A0/g, " ");

  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const blocks: string[] = [];
  let list: { type: "ul" | "ol"; items: string[] } | null = null;

  const flushList = () => {
    if (!list) return;
    blocks.push(
      `<${list.type}>${list.items.map((i) => `<li>${i}</li>`).join("")}</${list.type}>`
    );
    list = null;
  };

  const formatInline = (escapedLine: string): string => {
    const m = LABEL_RE.exec(escapedLine);
    if (m) {
      const label = `<strong>${escapeInfoText(m[1].trim())}:</strong>`;
      const rest = m[2].trim();
      return rest ? `${label} ${boldKeyData(escapeInfoText(rest))}` : label;
    }
    return boldKeyData(escapedLine);
  };

  for (const line of lines) {
    const isBullet = BULLET_RE.test(line);
    const isNumbered = !isBullet && NUMBER_RE.test(line);

    if (isBullet || isNumbered) {
      const type = isBullet ? "ul" : "ol";
      if (!list || list.type !== type) {
        flushList();
        list = { type, items: [] };
      }
      list.items.push(
        formatInline(escapeInfoText(line.replace(isBullet ? BULLET_RE : NUMBER_RE, "")))
      );
      continue;
    }
    flushList();

    const escaped = escapeInfoText(line);
    if (isUppercaseHeading(line)) {
      blocks.push(`<h3><strong>${escaped}</strong></h3>`);
      continue;
    }
    blocks.push(`<p>${formatInline(escaped)}</p>`);
  }
  flushList();

  return blocks.join("");
}

// ─── Vista pública ───────────────────────────────────────────────────────────

/**
 * Contenido ya guardado (HTML del editor) o texto plano heredado → HTML
 * seguro y formateado para la tarjeta "Información General".
 */
export function renderInfoGeneral(description: string): string {
  const s = String(description ?? "").trim();
  if (!s) return "";
  if (looksLikeHtml(s)) return sanitizeInfoHtml(s);
  return autoFormatTextToHtml(s);
}

// ─── Botón "Formato automático" del editor (solo cliente) ────────────────────

/**
 * Aplica el criterio automático al documento actual del editor:
 * - Los bloques con formato MANUAL (strong/b/em/i/u, listas, encabezados) NO se tocan.
 * - Los bloques de texto plano se re-organizan por líneas con etiquetas/datos en negrita.
 * - Texto suelto fuera de bloques se convierte en párrafos.
 */
export function autoFormatHtmlDocument(html: string): string {
  if (typeof window === "undefined" || typeof DOMParser === "undefined") return html;
  const doc = new DOMParser().parseFromString(String(html ?? ""), "text/html");
  const body = doc.body;

  const decodeEntities = (s: string): string => {
    const t = doc.createElement("textarea");
    t.innerHTML = s;
    return t.value;
  };

  // Texto suelto (nodos de texto directos en el body) → <p> por línea
  for (const node of Array.from(body.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const lines = (node.textContent || "")
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      const frag = doc.createDocumentFragment();
      for (const l of lines) {
        const p = doc.createElement("p");
        p.textContent = l;
        frag.appendChild(p);
      }
      body.replaceChild(frag, node);
    }
  }

  const hasManualFormat = (el: Element): boolean =>
    !!el.querySelector("strong,b,em,i,u,ul,ol,h2,h3,h4,li");

  for (const el of Array.from(body.children)) {
    const tag = el.tagName;
    if (/^(UL|OL|H2|H3|H4)$/.test(tag)) continue; // listas y encabezados manuales intactos
    if (hasManualFormat(el)) continue; // negritas/cursivas manuales intactas

    const text = decodeEntities(
      el.innerHTML
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/g, " ")
    ).trim();
    if (!text) continue;

    const tmp = doc.createElement("div");
    tmp.innerHTML = autoFormatTextToHtml(text);
    const frag = doc.createDocumentFragment();
    while (tmp.firstChild) frag.appendChild(tmp.firstChild);
    body.replaceChild(frag, el);
  }

  return sanitizeInfoHtml(body.innerHTML);
}
