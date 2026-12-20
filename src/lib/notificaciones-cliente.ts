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
