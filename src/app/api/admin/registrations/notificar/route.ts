import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  enviarNotificacionRegistro,
  httpStatusDeNotificar,
  siteUrlDeNotificar,
} from "@/lib/notificar-registro";

/**
 * POST /api/admin/registrations/notificar
 *
 * Envío CONTROLADO del correo de confirmación masiva, UNA inscripción por
 * llamada. El panel lo invoca en bucle (lote de 50 con pausa de 1–2 s entre
 * envíos) para no saturar el límite de Resend ni caer en spam.
 *
 * La lógica por fila vive en src/lib/notificar-registro.ts y es COMPARTIDA
 * con /notificar-bulk (pequeños bloques server-side con pausa): mismo
 * comportamiento exacto por fila en ambas puertas.
 *
 * - Solo envía si el atleta tiene correo válido; actualiza SIEMPRE el estado
 *   por fila (notificationStatus: ENVIADO con fecha / ERROR con motivo) para
 *   que el organizador vea quién ya recibió el correo y nadie reciba dos
 *   veces el mismo (reintento sobre una fila ENVIADO → 409 sin reenviar).
 * - Si la cuenta del atleta fue importada SIN CONTRASEÑA (passwordHash=""),
 *   el correo incluye el ENLACE OPCIONAL de activación: token de recuperación
 *   estándar (1 h, un solo uso, en BD solo el hash) → /restablecer-contrasena
 *   para que cree su contraseña y entre a ver su ficha e inscripción.
 * - PLANTILLA POR DISCIPLINA del evento (Event.sportType): ciclismo/MTB →
 *   guía MTB del chip + devolución/penalización $50; running → plantilla
 *   histórica sin sección ciclística.
 *
 * Body: { id: string }
 */
export async function POST(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    const id = String(body?.id || "");
    if (!id) {
      return NextResponse.json(
        { error: "Falta el id de la inscripción" },
        { status: 400 }
      );
    }

    const resultado = await enviarNotificacionRegistro(
      id,
      siteUrlDeNotificar(request)
    );

    // Fila inexistente (jamás sucede desde el panel, que lista ids reales)
    if (resultado.status === "NO_ENCONTRADA") {
      return NextResponse.json(
        { error: resultado.error || "Inscripción no encontrada" },
        { status: 404 }
      );
    }

    if (resultado.ok) {
      return NextResponse.json({ ok: true, status: resultado.status });
    }

    return NextResponse.json(
      {
        ok: false,
        status: resultado.status,
        error: resultado.error,
        ...(resultado.alreadySent ? { alreadySent: true } : {}),
      },
      { status: httpStatusDeNotificar(resultado) }
    );
  } catch (err) {
    console.error("[API admin registrations notificar] Error:", err);
    return NextResponse.json(
      { error: "Error al enviar la notificación" },
      { status: 500 }
    );
  }
}
