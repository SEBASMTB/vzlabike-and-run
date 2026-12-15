import crypto from "crypto";
import { db } from "@/lib/db";

/**
 * Traducción automática CACHEADA del contenido redactado de los eventos
 * (descripción/etapas/kit/premios/reglas/cronograma — texto authored por el
 * organizador) para la vista EN del detalle del evento.
 *
 * Cómo funciona:
 * 1. Cada texto se direcciona por contenido: id = "<lang>:<sha1(texto)>". Si
 *    ya está en la tabla TranslationCache se sirve de ahí (sin red, sin coste,
 *    respuesta inmediata). El mismo texto compartido entre eventos solo se
 *    traduce UNA vez.
 * 2. Lo que falta se traduce con el endpoint gratuito translate_a/t de Google
 *    (sin clave), en LOTES de varios q= por petición y con troceado por líneas
 *    para textos largos (los saltos de línea sobreviven intactos).
 * 3. Protección de NOMBRES PROPIOS: ANTES de traducir, cada nombre de la
 *    lista (Venezuela Bike and Run, Active Evolution, MangoCenter, Divina
 *    Pastora, etc.) se sustituye por un token [[n]] que el servicio copia tal
 *    cual — el servicio JAMÁS ve el nombre, así que no puede traducirlo
 *    («Divina Pastora» nunca puede salir como «Divine Shepherdess»). Tras
 *    traducir se reinsertan las coincidencias EXACTAS del original (misma
 *    caja) y se VERIFICA que cada nombre siga presente; si el servicio
 *    dañara un token o lo perdiera, ese campo vuelve AL ORIGINAL en español
 *    (nunca se muestra roto). Igual con la estructura HTML: si el original
 *    tenía etiquetas y el resultado perdió, el campo cae al original.
 * 4. Degradación elegante: si el servicio no responde, la función devuelve el
 *    texto original (la página sigue mostrando español, como hasta ahora) y
 *    NADA se cachea de un fallo.
 *
 * Este módulo NO toca pagos, bancos, tasas, dorsales ni correos: solo es una
 * capa de presentación cacheada para lectura pública.
 */

// ── Configuración ────────────────────────────────────────────────────────────

/** Nombres propios que SIEMPRE deben llegar intactos al visitante. */
const PROTECTED_NAMES = [
  "Venezuela Bike and Run",
  "VzlaBike and Run",
  "VzlaBike and Run®",
  "Active Evolution",
  "MangoCenter",
  "Divina Pastora",
  "VBRWorks",
  "VBRWorks®",
];

const SOURCE_LANG = "es";
/** Tope por ítem: un texto más largo se devuelve sin traducir (original). */
const MAX_ITEM_CHARS = 50_000;
/** Troceado: cada trozo ≤ 2 500 caracteres, cortando en fin de línea. */
const MAX_CHUNK_CHARS = 2_500;
/** Lote: máx. trozos por petición al servicio y máx. caracteres por lote. */
const MAX_BATCH_PARTS = 40;
const MAX_BATCH_CHARS = 3_500;
/** Reintentos por lote ante fallo de red. */
const ATTEMPTS = 2;

const ENDPOINTS = [
  "https://translate.googleapis.com/translate_a/t?client=gtx",
  "https://translate.google.com/translate_a/t?client=gtx",
];

// ── Utilidades ───────────────────────────────────────────────────────────────

/**
 * Normaliza abreviaturas de horario ANTES de traducir: el servicio convierte
 * "7:00 a. m." en el desastre "7:00 a.m. m."; con "a.m." entra y sale limpio.
 */
function normalizeBefore(text: string): string {
  return text.replace(/\b([ap])\.\s?m\./gi, (_m, p: string) => `${p.toLowerCase()}.m.`);
}

/** Pequeño glosario de corrección POST (términos deportivos que traduce mal). */
function glossaryFix(out: string, orig: string): string {
  let text = out;
  if (/franela/i.test(orig)) {
    // "franela" (la camiseta oficial del evento) sale como "flannel" (tela):
    // en contexto deportivo siempre es la shirt/jersey.
    text = text.replace(/\bflannels?\b/gi, "shirt");
  }
  if (/en sus marcas/i.test(orig)) {
    // Llamada de largada: "En sus marcas" sale como "On their brands".
    text = text.replace(/\bon (their|your) (brands|marks)\b/gi, "On your marks");
  }
  if (/\bprueba(s)?\b/i.test(orig)) {
    // "Prueba 10K" sale como "10K test": en contexto deportivo es "race".
    text = text.replace(/\btests?\b/gi, "race");
  }
  return text;
}

function cacheId(lang: string, text: string): string {
  const hash = crypto.createHash("sha1").update(`${lang}\u0000${text}`).digest("hex");
  return `${lang}:${hash}`;
}

function looksLikeHtml(text: string): boolean {
  return /<\w+[\s\S]*?>/.test(text);
}

/** Nombre propio presente (comparación tolerante: sin importar mayúsculas). */
function containsName(haystack: string, name: string): boolean {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return new RegExp(esc, "i").test(haystack);
}

// ── Protección PREVENTIVA de nombres propios ─────────────────────────────────

/** Tokens [[n]] (o [n]) que el propio mecanismo usa — si el organizador
 * escribió tokens así a mano, ese ítem NO se protege (evita colisiones). */
const SELF_TOKEN_RE = /\[\[\s*\d+\s*\]\]|\[\s*\d+\s*\]/;

interface NameGuard {
  /** texto con los nombres ya sustituidos por tokens [[n]] (lo que se envía a traducir). */
  text: string;
  /** true si el texto ya traía tokens [[n]] propios → se tradujo SIN protección. */
  skipped: boolean;
  /** reinserta cada coincidencia exacta del original en el texto traducido. */
  restore: (translated: string) => string;
}

const IDENTITY_RESTORE: NameGuard["restore"] = (translated) => translated;

/**
 * Sustituye cada nombre propio presente en el texto por un token [[0]], [[1]],
 * … que el servicio de traducción copia TAL CUAL (verificado en vivo contra el
 * endpoint translate_a/t): así el servicio JAMÁS ve el nombre y no puede
 * traducirlo — «Divina Pastora» no puede salir como «Divine Shepherdess»
 * porque nunca la recibe. restore() devuelve cada coincidencia EXACTA del
 * original (misma caja y espaciado que escribió el organizador). Si el
 * servicio dañara un token más allá de la tolerancia de restauración, el
 * nombre no reaparece y la verificación namesOk de translateTexts manda el
 * campo al original en español — nunca se muestra roto ni maltraducido.
 */
function protectNames(text: string): NameGuard {
  if (SELF_TOKEN_RE.test(text)) {
    return { text, skipped: true, restore: IDENTITY_RESTORE };
  }
  const table = new Map<number, string>(); // token → coincidencia exacta del original
  let idx = 0;
  let out = text;
  for (const name of PROTECTED_NAMES) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
    out = out.replace(new RegExp(esc, "gi"), (m) => {
      const i = idx++;
      table.set(i, m);
      return `[[${i}]]`;
    });
  }
  if (idx === 0) return { text, skipped: false, restore: IDENTITY_RESTORE };
  const restore = (translated: string): string => {
    let res = translated;
    for (const [i, original] of table) {
      // Tolerante: si el servicio altera los corchetes ([[ 0 ]] o [0]) también
      // se restaura — un token irrecuperable deja el nombre ausente y namesOk
      // manda el campo al original en español.
      res = res.replace(
        new RegExp(`\\[\\[\\s*${i}\\s*\\]\\]|\\[\\s*${i}\\s*\\]`, "g"),
        () => original
      );
    }
    return res;
  };
  return { text: out, skipped: false, restore };
}

/**
 * Reparación dura de la mala traducción conocida del nombre propio: si el
 * servicio llegó a producir «Divine Shepherdess» (solo posible en ítems con
 * tokens propios del organizador, que se traducen sin protección), se repone
 * el nombre oficial. Con la protección preventiva activa es inalcanzable —
 * cinturón y tirantes para la garantía «Divina Pastora nunca se traduce».
 */
function repairNames(translated: string): string {
  return translated.replace(/Divine\s+Shepherdess/gi, "Divina Pastora");
}

/**
 * Divide en trozos ≤ MAX_CHUNK_CHARS por fin de línea (conserva el \n de cada
 * línea en su trozo). Solo se usa para textos que exceden el tope de lote.
 */
function splitChunks(text: string): string[] {
  if (text.length <= MAX_CHUNK_CHARS) return [text];
  const lines = text.split("\n");
  const chunks: string[] = [];
  let cur = "";
  for (const line of lines) {
    // Línea individual descomunal: se corta duro (caso raro, p. ej. HTML sin saltos)
    if (line.length > MAX_CHUNK_CHARS) {
      if (cur) { chunks.push(cur); cur = ""; }
      for (let i = 0; i < line.length; i += MAX_CHUNK_CHARS) {
        chunks.push(line.slice(i, i + MAX_CHUNK_CHARS));
      }
      continue;
    }
    if (cur.length + line.length + 1 > MAX_CHUNK_CHARS) {
      chunks.push(cur);
      cur = line;
    } else {
      cur = cur ? `${cur}\n${line}` : line;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

// ── Llamada al servicio ──────────────────────────────────────────────────────

/** Traduce un lote de trozos. Devuelve null si el servicio falló. */
async function callTranslateBatch(parts: string[], to: string): Promise<string[] | null> {
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    for (const endpoint of ENDPOINTS) {
      try {
        const body = new URLSearchParams();
        body.set("sl", SOURCE_LANG);
        body.set("tl", to);
        for (const p of parts) body.append("q", p);
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
          },
          body: body.toString(),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) continue;
        const data = (await res.json()) as unknown;
        // Respuestas observadas: ["t1","t2",…] o [["t1","orig",…],…]
        let arr: unknown[];
        if (Array.isArray(data) && data.length > 0) {
          arr = data;
        } else {
          continue;
        }
        const out = arr.map((el) => {
          if (typeof el === "string") return el;
          if (Array.isArray(el) && typeof el[0] === "string") return el[0];
          return "";
        });
        if (out.length === parts.length && out.every((s) => typeof s === "string")) {
          return out;
        }
      } catch {
        // red/timeout → siguiente intento/endpoint
      }
    }
  }
  return null;
}

// ── Caché en BD (tabla TranslationCache — raw, sin modelo Prisma) ────────────

/**
 * Garantía perezosa de la tabla (CREATE TABLE IF NOT EXISTS — idempotente).
 * El DDL también vive en el bloque CREATE_TABLES_SQL de db.ts (se ejecuta al
 * arrancar el servidor); esto cubre procesos con la init ya saltada (hot
 * reload de dev) o despliegues donde el arranque sea anterior al DDL.
 * Returna true SOLO la primera vez que logra crearla en esta instancia.
 */
let cacheTableEnsured = false;
function ensureCacheTable(): boolean {
  if (cacheTableEnsured) return false;
  cacheTableEnsured = true;
  db.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS "TranslationCache" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "lang" TEXT NOT NULL,
      "text" TEXT NOT NULL DEFAULT '',
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`
  )
    .then(() =>
      db.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "TranslationCache_lang_idx" ON "TranslationCache"("lang")`
      )
    )
    .catch((err) => console.error("[translate] CREATE TABLE TranslationCache falló:", String(err).slice(0, 160)));
  return true;
}

async function cacheGetMany(ids: string[]): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const slice = ids.slice(i, i + 100);
    try {
      const rows = (await db.$queryRawUnsafe<Array<{ id: string; text: string }>>(
        `SELECT "id", "text" FROM "TranslationCache" WHERE "id" IN (${slice
          .map(() => "?")
          .join(",")})`,
        ...slice
      )) as Array<{ id: string; text: string }>;
      for (const r of rows) found.set(r.id, r.text);
    } catch (err) {
      const msg = String(err);
      if (/no such table/i.test(msg) && ensureCacheTable()) {
        // Tabla creada ahora: reintentar esta porción una vez
        try {
          const rows = (await db.$queryRawUnsafe<Array<{ id: string; text: string }>>(
            `SELECT "id", "text" FROM "TranslationCache" WHERE "id" IN (${slice
              .map(() => "?")
              .join(",")})`,
            ...slice
          )) as Array<{ id: string; text: string }>;
          for (const r of rows) found.set(r.id, r.text);
        } catch {
          // sin caché — se continúa
        }
      } else {
        console.error("[translate] cacheGetMany falló (se continúa sin caché):", msg.slice(0, 160));
      }
      break;
    }
  }
  return found;
}

async function cachePut(id: string, lang: string, text: string): Promise<void> {
  try {
    await db.$executeRawUnsafe(
      `INSERT INTO "TranslationCache" ("id", "lang", "text") VALUES (?, ?, ?)`,
      id,
      lang,
      text
    );
  } catch (err) {
    const msg = String(err);
    if (/no such table/i.test(msg) && ensureCacheTable()) {
      try {
        await db.$executeRawUnsafe(
          `INSERT INTO "TranslationCache" ("id", "lang", "text") VALUES (?, ?, ?)`,
          id,
          lang,
          text
        );
        return;
      } catch {
        // cae al log de abajo
      }
    }
    // Clave duplicada (carrera entre requests) u otro fallo: no es fatal.
    console.error("[translate] cachePut falló:", msg.slice(0, 120));
  }
}

// ── API principal ────────────────────────────────────────────────────────────

export interface TranslateResult {
  /** clave → texto final (traducido, o el ORIGINAL si algo falló). */
  out: Record<string, string>;
  /** cuántos salieron de caché / se tradujeron ahora / quedaron en original. */
  cached: number;
  translated: number;
  failed: number;
}

/**
 * Traduce (con caché persistente) un mapa de textos authored.
 * Nunca lanza: ante cualquier problema devuelve los originales.
 */
export async function translateTexts(
  items: Record<string, string>,
  to = "en"
): Promise<TranslateResult> {
  const out: Record<string, string> = {};
  let cached = 0;
  let failed = 0;

  const keys = Object.keys(items).filter((k) => typeof items[k] === "string");
  if (keys.length === 0) return { out, cached: 0, translated: 0, failed: 0 };

  // 1) Normalización + ítems elegibles (topes de tamaño) + protección
  //    PREVENTIVA de nombres propios: al servicio va a ir el texto con tokens
  //    [[n]] en lugar de los nombres — jamás los ve, jamás los traduce.
  const eligible = new Map<string, { orig: string; guard: NameGuard }>(); // key → original normalizado + guardián
  for (const k of keys) {
    const normalized = normalizeBefore(items[k]);
    if (!normalized.trim() || normalized.length > MAX_ITEM_CHARS) {
      out[k] = items[k]; // vacío o descomunal → original
      failed += 0; // no cuenta como fallo: simplemente no se traduce
      continue;
    }
    eligible.set(k, { orig: normalized, guard: protectNames(normalized) });
  }

  // 2) Buscar en caché (la clave se calcula sobre el ORIGINAL normalizado, no
  //    sobre el texto tokenizado: las entradas ya guardadas siguen sirviendo)
  const missing: Array<{ key: string; orig: string; guard: NameGuard }> = [];
  if (eligible.size > 0) {
    const ids = Array.from(eligible.entries()).map(([k, v]) => ({
      key: k,
      id: cacheId(to, v.orig),
    }));
    const hits = await cacheGetMany(ids.map((x) => x.id));
    for (const { key, id } of ids) {
      const hit = hits.get(id);
      if (typeof hit === "string" && hit.length > 0) {
        out[key] = hit;
        cached++;
      } else {
        const v = eligible.get(key)!;
        missing.push({ key, orig: v.orig, guard: v.guard });
      }
    }
  }

  // 3) Traducir lo que falta: trocear → aplanar → lotes → reensamblar
  type Part = { itemKey: string; idx: number; text: string };
  const parts: Part[] = [];
  const itemChunks = new Map<string, string[]>(); // itemKey → [traducciones de trozos]
  for (const { key, guard } of missing) {
    const chunks = splitChunks(guard.text);
    itemChunks.set(key, new Array(chunks.length).fill(""));
    chunks.forEach((c, idx) => parts.push({ itemKey: key, idx, text: c }));
  }

  // Lotes por count y por tamaño de caracteres
  const batches: Part[][] = [];
  let curBatch: Part[] = [];
  let curChars = 0;
  for (const p of parts) {
    if (curBatch.length >= MAX_BATCH_PARTS || curChars + p.text.length > MAX_BATCH_CHARS) {
      if (curBatch.length > 0) batches.push(curBatch);
      curBatch = [];
      curChars = 0;
    }
    curBatch.push(p);
    curChars += p.text.length;
  }
  if (curBatch.length > 0) batches.push(curBatch);

  let translatedNow = 0;
  for (const batch of batches) {
    const res = await callTranslateBatch(
      batch.map((p) => p.text),
      to
    );
    if (!res) continue; // lote fallido → sus trozos quedan "" → fallback original
    batch.forEach((p, i) => {
      const chunks = itemChunks.get(p.itemKey);
      if (chunks && res[i]) chunks[p.idx] = res[i];
    });
  }

  // 4) Reensamblar + restaurar nombres propios + verificación (nombres y HTML)
  for (const { key, orig, guard } of missing) {
    const chunks = itemChunks.get(key) as string[];
    const joined = chunks.every((c) => c.length > 0) ? chunks.join("") : "";

    let final = "";
    if (joined) {
      // Glosario deportivo → restauración de los nombres tokenizados (el
      // servicio nunca los vio: reaparecen EXACTOS como en el original) →
      // reparación dura de la mala traducción conocida («Divine Shepherdess»).
      const restored = repairNames(guard.restore(glossaryFix(joined, guard.text)));
      // Nombres propios: los presentes en el original DEBEN seguir en la salida
      const namesOk = PROTECTED_NAMES.filter((n) => containsName(orig, n)).every((n) =>
        containsName(restored, n)
      );
      // Estructura HTML: si el original tenía etiquetas, no puede perderlas
      const origTags = (orig.match(/</g) || []).length;
      const outTags = (restored.match(/</g) || []).length;
      const tagsOk = !looksLikeHtml(orig) || origTags === 0 || outTags >= origTags;
      final = namesOk && tagsOk ? restored : "";
    }

    if (final) {
      out[key] = final;
      translatedNow++;
      await cachePut(cacheId(to, orig), to, final);
    } else {
      out[key] = items[key]; // fallback elegante → español original
      failed++;
    }
  }

  return { out, cached, translated: translatedNow, failed };
}
