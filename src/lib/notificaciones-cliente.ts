/**
 * Cliente del envío CONTROLADO de notificaciones de confirmación (Resend).
 *
 * El panel llama a /api/admin/registrations/notificar UNA VEZ POR ATLETA con
 * una pausa de ~1,2 s entre envíos: nunca satura el límite de Resend ni cae
 * en spam, y cada fila queda con su estado (ENVIADO con fecha / ERROR con
 * motivo) para no enviar dos veces el mismo correo.
 *
 * Usado por: botón «Enviar notificaciones» de la tabla de inscripciones
 * (lotes de 50) y el envío automático opcional del importador cuando el
 * organizador desmarca «No enviar correos automáticamente al importar».
 */

export interface BatchSendProgress {
  done: number;
  total: number;
  sent: number;
  failed: number;
  /** Nombre del atleta en curso para el indicador de progreso */
  current?: string;
}

export interface BatchSendSummary {
  sent: number;
  failed: number;
  skippedAlreadySent: number;
  errors: Array<{ id: string; error: string }>;
}

const PAUSA_MS = 1200; // 1,2 s entre envíos (anti límite de Resend / anti spam)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function sendNotificationBatch(
  ids: string[],
  opts: {
    onProgress?: (p: BatchSendProgress) => void;
    /** Aborta el bucle cuando devuelve false (botón Cancelar) */
    shouldContinue?: () => boolean;
    delayMs?: number;
  } = {}
): Promise<BatchSendSummary> {
  const delayMs = opts.delayMs ?? PAUSA_MS;
  const summary: BatchSendSummary = {
    sent: 0,
    failed: 0,
    skippedAlreadySent: 0,
    errors: [],
  };

  for (let i = 0; i < ids.length; i++) {
    if (opts.shouldContinue && !opts.shouldContinue()) break;
    const id = ids[i];
    opts.onProgress?.({
      done: i,
      total: ids.length,
      sent: summary.sent,
      failed: summary.failed,
    });
    try {
      const res = await fetch("/api/admin/registrations/notificar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        summary.sent++;
      } else if (data?.alreadySent) {
        summary.skippedAlreadySent++;
      } else {
        summary.failed++;
        summary.errors.push({
          id,
          error: String(data?.error || `HTTP ${res.status}`),
        });
      }
    } catch (err) {
      summary.failed++;
      summary.errors.push({
        id,
        error: err instanceof Error ? err.message : "Error de red",
      });
    }
    // Pausa entre envíos (no después del último)
    if (i < ids.length - 1) await sleep(delayMs);
    opts.onProgress?.({
      done: i + 1,
      total: ids.length,
      sent: summary.sent,
      failed: summary.failed,
    });
  }

  return summary;
}

// ============================================================
// Envío masivo por BLOQUES server-side (UN SOLO CLIC en el panel)
// ============================================================

export interface BlockBatchProgress {
  done: number;
  total: number;
  sent: number;
  failed: number;
  skippedAlreadySent: number;
}

export interface BlockBatchSummary {
  sent: number;
  failed: number;
  skippedAlreadySent: number;
  /** true → el organizador pulsó «Cancelar el resto del lote» */
  canceled: boolean;
  errors: Array<{ id: string; error: string }>;
}

/** Tamaño del bloque que el cliente manda a /notificar-bulk: la ruta procesa
 *  el bloque EN COLA server-side con pausa de 900 ms entre envíos (anti
 *  rate-limit de Resend), lejos de cualquier timeout de serverless. */
export const TAM_BLOQUE_NOTIFICAR = 5;

/** Pausa breve ENTRE bloques (la pausa anti rate-limit ya ocurre server-side
 *  dentro de cada bloque; esto solo deja respirar entre llamadas). */
const PAUSA_ENTRE_BLOQUES_MS = 350;

/**
 * Envía el correo de confirmación a TODAS las inscripciones seleccionadas
 * con UNA SOLA invocación de alto nivel: reparte los ids en bloques pequeños
 * (TAM_BLOQUE_NOTIFICAR) y los manda a /api/admin/registrations/notificar-bulk,
 * que los procesa en cola con pausa. El progreso avanza por fila y los
 * fallos NO bloquean al resto — quedan listados en el resumen final.
 */
export async function sendNotificationBatchBlocks(
  ids: string[],
  opts: {
    onProgress?: (p: BlockBatchProgress) => void;
    /** Aborta la COLA cuando devuelve false (botón Cancelar): toma efecto
     *  al terminar el bloque en curso (bloques pequeños ≈ segundos). */
    shouldContinue?: () => boolean;
    blockSize?: number;
  } = {}
): Promise<BlockBatchSummary> {
  const blockSize = Math.max(1, opts.blockSize ?? TAM_BLOQUE_NOTIFICAR);
  const summary: BlockBatchSummary = {
    sent: 0,
    failed: 0,
    skippedAlreadySent: 0,
    canceled: false,
    errors: [],
  };

  let done = 0;
  for (let start = 0; start < ids.length; start += blockSize) {
    // Cancelación entre bloques (el bloque en curso termina, el resto no sale)
    if (opts.shouldContinue && !opts.shouldContinue()) {
      summary.canceled = true;
      break;
    }
    const bloque = ids.slice(start, start + blockSize);
    opts.onProgress?.({
      done,
      total: ids.length,
      sent: summary.sent,
      failed: summary.failed,
      skippedAlreadySent: summary.skippedAlreadySent,
    });
    try {
      const res = await fetch("/api/admin/registrations/notificar-bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: bloque }),
      });
      const data = (await res.json().catch(() => null)) as {
        sent?: number;
        failed?: number;
        skipped?: number;
        error?: string;
        results?: Array<{ id: string; ok: boolean; error?: string; alreadySent?: boolean }>;
      } | null;
      const results = Array.isArray(data?.results) ? data!.results! : null;
      if (res.ok && results) {
        for (const r of results) {
          if (r.ok) summary.sent++;
          else if (r.alreadySent) summary.skippedAlreadySent++;
          else {
            summary.failed++;
            summary.errors.push({ id: r.id, error: String(r.error || "Error") });
          }
        }
      } else {
        // Bloque rechazado entero (red/500): esas filas fallan SIN detener
        // la cola — el resto de los bloques continúa.
        for (const id of bloque) {
          summary.failed++;
          summary.errors.push({
            id,
            error: String(data?.error || `HTTP ${res.status}`),
          });
        }
      }
    } catch (err) {
      for (const id of bloque) {
        summary.failed++;
        summary.errors.push({
          id,
          error: err instanceof Error ? err.message : "Error de red",
        });
      }
    }
    done += bloque.length;
    opts.onProgress?.({
      done,
      total: ids.length,
      sent: summary.sent,
      failed: summary.failed,
      skippedAlreadySent: summary.skippedAlreadySent,
    });
    // Pausa breve entre bloques (no después del último)
    if (start + blockSize < ids.length) await sleep(PAUSA_ENTRE_BLOQUES_MS);
  }

  return summary;
}
