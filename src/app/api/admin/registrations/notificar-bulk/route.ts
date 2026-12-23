import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { enviarNotificacionRegistro, siteUrlDeNotificar } from "@/lib/notificar-registro";

/**
 * POST /api/admin/registrations/notificar-bulk
 *
 * Envío masivo del correo de confirmación en PEQUEÑOS BLOQUES server-side:
 * el panel manda una sola vez los ids seleccionados (el cliente los reparte
 * en bloques) y ESTA ruta los procesa en cola, UNO POR UNO con una breve
 * pausa entre envíos para no chocar con el rate-limit de Resend ni caer en
 * spam. Cada fila se procesa con la MISMA lógica exacta de
 * /api/admin/registrations/notificar (src/lib/notificar-registro.ts):
 * estado por fila SIEMPRE actualizado (ENVIADO / ERROR / SIN_CORREO),
 * anti doble envío (fila ENVIADO → alreadySent, no se reenvía) y enlace de
 * activación opcional para cuentas sin contraseña.
 *
 * - Un fallo NO detiene el bloque: el resto de los ids continúa y el error
 *   viaja en el resultado de esa fila.
 * - Respuesta: { sent, failed, skipped, results:[{id, ok, status, error,
 *   alreadySent}] } — el panel la convierte en progreso + resumen final.
 *
 * Body: { ids: string[] } (máx. TAM_MAX_BLOQUE ids por llamada)
 */

/** Tamaño máximo del bloque server-side: pequeño a propósito — con pausa
 *  de 900 ms entre envíos la llamada completa queda lejos de cualquier
 *  timeout de serverless incluso con Resend lento. */
export const TAM_MAX_BLOQUE = 5;

/** Pausa entre envíos DENTRO del bloque (anti rate-limit de Resend). */
const PAUSA_MS = 900;

// Headroom para el serverless de Vercel (bloque pequeño + pausas)
export const maxDuration = 60;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    const idsRaw: unknown[] = Array.isArray(body?.ids) ? body.ids : [];
    // DEDUP primero: ids repetidos dentro del bloque jamás duplican envíos
    const idsUnicos: string[] = Array.from(
      new Set<string>(
        idsRaw.map((v) => String(v ?? "").trim()).filter(Boolean) as string[]
      )
    );
    const ids = idsUnicos.slice(0, TAM_MAX_BLOQUE);

    if (ids.length === 0) {
      return NextResponse.json(
        { error: "Falta la lista de ids (ids: string[])" },
        { status: 400 }
      );
    }
    if (idsUnicos.length > TAM_MAX_BLOQUE) {
      return NextResponse.json(
        {
          error: `Demasiados ids en un solo bloque (máx. ${TAM_MAX_BLOQUE}). El panel reparte la selección en bloques.`,
        },
        { status: 400 }
      );
    }

    const siteUrl = siteUrlDeNotificar(request);
    const results: Array<{
      id: string;
      ok: boolean;
      status: string;
      error?: string;
      alreadySent?: boolean;
    }> = [];
    let sent = 0;
    let failed = 0;
    let skipped = 0;

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      try {
        const r = await enviarNotificacionRegistro(id, siteUrl);
        if (r.ok) {
          sent++;
        } else if (r.alreadySent) {
          // Ya tenía el correo: NO cuenta ni como fallo ni como envío
          skipped++;
        } else {
          failed++;
        }
        results.push({
          id,
          ok: r.ok,
          status: r.status,
          ...(r.error ? { error: r.error } : {}),
          ...(r.alreadySent ? { alreadySent: true } : {}),
        });
      } catch (err) {
        // Un fallo inesperado NUNCA detiene el bloque: continúa con el resto
        failed++;
        results.push({
          id,
          ok: false,
          status: "ERROR",
          error: err instanceof Error ? err.message : "Error inesperado",
        });
      }
      // Pausa entre envíos (no después del último del bloque)
      if (i < ids.length - 1) await sleep(PAUSA_MS);
    }

    return NextResponse.json({ sent, failed, skipped, results });
  } catch (err) {
    console.error("[API admin registrations notificar-bulk] Error:", err);
    return NextResponse.json(
      { error: "Error al enviar las notificaciones" },
      { status: 500 }
    );
  }
}
