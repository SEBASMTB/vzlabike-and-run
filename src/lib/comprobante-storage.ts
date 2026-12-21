/**
 * ALMACENAMIENTO DE COMPROBANTES DE PAGO POR EVENTO
 * =================================================
 *
 * Estructura en el storage (Vercel Blob): `comprobantes/{eventId}/{archivo}`
 * — un PREFIJO separado por evento, tal como pide la operación:
 *
 *     /comprobantes/{slug-o-id-del-evento}/
 *
 * En la BD (Turso) solo viaja la URL pública del archivo junto a los datos
 * de texto (paymentRef, monto, banco, método y estado de verificación).
 * LA IMAGEN/PDF JAMÁS SE GUARDA EN BASE64 DENTRO DE LA BASE DE DATOS —
 * las filas legadas que aún la tienen se migran con el endpoint de
 * migración del panel y se liberan con el botón de limpieza.
 *
 * TRES MODOS (elegidos al vuelo, sin tocar llamadas):
 *  - "blob":    BLOB_READ_WRITE_TOKEN presente (Vercel Blob conectado al
 *               proyecto) — put/list/del reales con prefijo por evento.
 *  - "memoria": SOLO desarrollo/E2E (COMPROBANTE_ADAPTER=memoria) — mapa
 *               en memoria que ejercita put/list/del con la MISMA lógica
 *               de prefijos para probar el flujo completo sin token.
 *  - "inline":  fallback de emergencia — sin token y sin adapter se
 *               conserva el comportamiento histórico (data URL en BD) para
 *               que la inscripción NUNCA se rompa; el panel avisa y la
 *               migración lo resuelve al conectar el storage.
 */
import { put, del, list } from "@vercel/blob";
import crypto from "crypto";

export type ModoAlmacenamiento = "blob" | "memoria" | "inline";

export interface ComprobanteGuardado {
  /** URL pública del archivo, o data URL si cayó a inline */
  url: string;
  /** Modo con el que quedó guardado */
  almacenamiento: ModoAlmacenamiento;
  /** Tamaño aproximado en bytes del archivo */
  bytes: number;
}

export interface ComprobantesListado {
  urls: string[];
  modo: ModoAlmacenamiento;
}

/** Prefijo de TODOS los comprobantes de un evento en el storage */
export function prefijoComprobantes(eventId: string): string {
  return `comprobantes/${eventId}`;
}

/** ¿La URL es una data URL (base64 dentro de la BD = fila legada)? */
export function esDataUrl(url: string | null | undefined): boolean {
  return Boolean(url && url.startsWith("data:"));
}

/** ¿La URL apunta a la carpeta de comprobantes de ESTE evento? */
export function urlPerteneceAEvento(url: string | null | undefined, eventId: string): boolean {
  if (!url) return false;
  return url.includes(`${prefijoComprobantes(eventId)}/`);
}

/** Modo de almacenamiento activo en este entorno */
export function modoAlmacenamiento(): ModoAlmacenamiento {
  if (process.env.COMPROBANTE_ADAPTER === "memoria") return "memoria";
  if (process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  return "inline";
}

/** Extensión de archivo desde el mime de la data URL */
function extensionDesdeMime(mime: string): string {
  const mapa: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "application/pdf": "pdf",
  };
  return mapa[mime] || "bin";
}

function parseDataUrl(dataUrl: string): { buffer: Buffer; mime: string } | null {
  const m = dataUrl.match(/^data:([^;,]+);base64,([\s\S]+)$/);
  if (!m) return null;
  try {
    return { buffer: Buffer.from(m[2], "base64"), mime: m[1] };
  } catch {
    return null;
  }
}

// ── Adapter en memoria (SOLO dev/E2E: COMPROBANTE_ADAPTER=memoria) ──
const memoriaMap = new Map<string, Buffer>();

function memoriaPut(pathname: string, buffer: Buffer): string {
  memoriaMap.set(pathname, buffer);
  return `memoria://${pathname}`;
}

function memoriaList(prefijo: string): string[] {
  return [...memoriaMap.keys()].filter((k) => k.startsWith(prefijo));
}

function memoriaDel(urls: string[]): number {
  let borrados = 0;
  for (const url of urls) {
    const pathname = url.startsWith("memoria://") ? url.slice("memoria://".length) : url;
    if (memoriaMap.delete(pathname)) borrados += 1;
  }
  return borrados;
}

/** ¿Se está usando el adapter de memoria? (expuesto para el E2E) */
export function memoriaActiva(): boolean {
  return process.env.COMPROBANTE_ADAPTER === "memoria";
}

/** Nº de archivos en el adapter de memoria (diagnóstico/E2E) */
export function memoriaConteo(): number {
  return memoriaMap.size;
}

/**
 * Guarda el comprobante de pago en la carpeta del evento.
 *
 * Devuelve SIEMPRE una URL usable: si el storage falla (token ausente,
 * error de red), degrada a la data URL de siempre para que la inscripción
 * jamás se bloquee por el almacenamiento.
 *
 * @param eventId   id del evento → carpeta /comprobantes/{eventId}/
 * @param dataUrl   archivo como data URL (image/jpeg, image/png o PDF)
 */
export async function guardarComprobante(
  eventId: string,
  dataUrl: string
): Promise<ComprobanteGuardado> {
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) {
    // No es una data URL (ya venía como URL legado/ajena): no tocar
    return { url: dataUrl, almacenamiento: "inline", bytes: 0 };
  }
  const bytes = parsed.buffer.length;
  const nombre = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${extensionDesdeMime(parsed.mime)}`;
  const pathname = `${prefijoComprobantes(eventId)}/${nombre}`;

  try {
    if (memoriaActiva()) {
      const url = memoriaPut(pathname, parsed.buffer);
      return { url, almacenamiento: "memoria", bytes };
    }
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const resultado = await put(pathname, parsed.buffer, {
        access: "public",
        contentType: parsed.mime,
        addRandomSuffix: false,
      });
      return { url: resultado.url, almacenamiento: "blob", bytes };
    }
    // Sin token: fallback histórico (fila legada) — la inscripción sigue
    return { url: dataUrl, almacenamiento: "inline", bytes };
  } catch (err) {
    console.error("[comprobante-storage] put falló, fallback inline:", err);
    return { url: dataUrl, almacenamiento: "inline", bytes };
  }
}

/**
 * Lista las URLs de los archivos dentro de /comprobantes/{eventId}/
 * (con paginación completa en blob). En modo inline no hay archivos: [].
 */
export async function listarComprobantes(eventId: string): Promise<ComprobantesListado> {
  const prefijo = prefijoComprobantes(eventId);
  try {
    if (memoriaActiva()) return { urls: memoriaList(prefijo), modo: "memoria" };
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const urls: string[] = [];
      let cursor: string | undefined = undefined;
      do {
        const resultado = await list({ prefix: prefijo, limit: 1000, cursor });
        for (const b of resultado.blobs) urls.push(b.url);
        cursor = resultado.hasMore ? resultado.cursor : undefined;
      } while (cursor);
      return { urls, modo: "blob" };
    }
    return { urls: [], modo: "inline" };
  } catch (err) {
    console.error("[comprobante-storage] list falló:", err);
    return { urls: [], modo: "inline" };
  }
}

/**
 * Borra físicamente los archivos cuyas URLs se pasan (lotes de 100 —
 * límite del SDK). Devuelve cuántos se borraron.
 */
export async function eliminarComprobantes(urls: string[]): Promise<number> {
  if (urls.length === 0) return 0;
  try {
    if (memoriaActiva()) return memoriaDel(urls);
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      let borrados = 0;
      for (let i = 0; i < urls.length; i += 100) {
        await del(urls.slice(i, i + 100));
        borrados += Math.min(100, urls.length - i);
      }
      return borrados;
    }
    return 0;
  } catch (err) {
    console.error("[comprobante-storage] del falló:", err);
    return 0;
  }
}
