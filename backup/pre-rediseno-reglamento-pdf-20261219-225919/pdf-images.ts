/**
 * ============================================================
 * Cargador de imágenes para el MEMBRETE de los PDF oficiales
 * (logo de Venezuela Bike and Run + miniatura del evento).
 *
 * Resolución de cada imagen, en orden y SIEMPRE a prueba de balas:
 * 1. data:image/…;base64  → se decodifica directamente.
 * 2. http(s)://…          → fetch con timeout corto.
 * 3. /ruta/local          → lectura fs de public/ (dev y standalone);
 *                           si no existe el archivo, fetch al origen que
 *                           atendió la petición (Vercel sirve public/ por CDN).
 *
 * Cualquier fallo (red, formato no soportado, tamaño excesivo) devuelve
 * null y el PDF se genera IGUAL, sin membrete: jamás un botón muerto.
 * Solo PNG y JPEG (formatos que pdf-lib embebe de forma nativa).
 * ============================================================
 */

import { promises as fs } from "fs";
import path from "path";

export interface PdfImageBytes {
  bytes: Uint8Array;
  type: "png" | "jpg";
}

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB de tope por imagen
const FETCH_TIMEOUT_MS = 8000;

/** Detecta PNG/JPEG por firma mágica (no confiamos en la extensión) */
function sniffType(b: Uint8Array): "png" | "jpg" | null {
  if (
    b.length > 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47
  )
    return "png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)
    return "jpg";
  return null;
}

async function fetchImage(url: string): Promise<PdfImageBytes | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    const type = sniffType(buf);
    if (!type || buf.length > MAX_BYTES) return null;
    return { bytes: buf, type };
  } catch {
    return null;
  }
}

async function readLocalImage(publicPath: string): Promise<PdfImageBytes | null> {
  try {
    const buf = await fs.readFile(
      path.join(process.cwd(), "public", publicPath.replace(/^\/+/, ""))
    );
    const bytes = new Uint8Array(buf);
    const type = sniffType(bytes);
    if (!type || bytes.length > MAX_BYTES) return null;
    return { bytes, type };
  } catch {
    return null;
  }
}

/** Resuelve cualquier fuente de imagen a bytes PNG/JPEG (o null) */
export async function resolveImageSource(
  src: string | null | undefined,
  origin?: string
): Promise<PdfImageBytes | null> {
  const s = String(src || "").trim();
  if (!s) return null;
  try {
    // 1) data URI base64
    const m = s.match(/^data:image\/(png|jpe?g);base64,(.+)$/i);
    if (m) {
      const bytes = new Uint8Array(Buffer.from(m[2], "base64"));
      const type = sniffType(bytes);
      if (!type || bytes.length > MAX_BYTES) return null;
      return { bytes, type };
    }
    // 2) URL absoluta
    if (/^https?:\/\//i.test(s)) return await fetchImage(s);
    // 3) ruta pública local
    if (/^\//.test(s)) {
      const local = await readLocalImage(s);
      if (local) return local;
      if (origin) return await fetchImage(`${origin.replace(/\/+$/, "")}${s}`);
      return null;
    }
  } catch {
    return null;
  }
  return null;
}

/** Logo horizontal oficial VBR para el membrete (asset estático del repo) */
export async function loadVbrLogo(): Promise<PdfImageBytes | null> {
  return resolveImageSource("/logo-vbr-horizontal.png");
}

/** Logo VBR en NEGRO para la Liberación de Responsabilidad (fondo blanco,
 *  versión oscura aportada por el organizador — asset del repo). */
export async function loadWaiverLogoBlack(): Promise<PdfImageBytes | null> {
  return resolveImageSource("/waiver/vbr-logo-black.png");
}

/** Sello dorado «25 Anniversary» para el membrete de la Liberación. */
export async function loadAnniversarySeal(): Promise<PdfImageBytes | null> {
  return resolveImageSource("/waiver/sello-25-aniversario.png");
}

/** Miniatura del evento: bannerImage primero, imageUrl de respaldo */
export async function loadEventThumb(
  imageUrl: string | null | undefined,
  bannerImage?: string | null,
  origin?: string
): Promise<PdfImageBytes | null> {
  const src =
    String(bannerImage || "").trim() || String(imageUrl || "").trim() || "";
  return resolveImageSource(src || null, origin);
}
