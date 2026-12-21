import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import {
  cedulaCandidatosNormalizados,
  sqlNormalizarCedula,
} from "@/lib/cedula";

/**
 * POST /api/events/[slug]/check-cedula   — body: { cedula }
 *
 * VALIDACIÓN TEMPRANA DE CÉDULA DUPLICADA (Paso 1 del wizard, onBlur).
 *
 * El formulario de inscripción solo avisaba «ya estás inscrito» AL FINAL del
 * flujo (tras llenar todo y subir el comprobante): el participante perdía su
 * tiempo. Este endpoint permite al wizard consultar en cuanto el usuario
 * escribe su documento si YA EXISTE una inscripción con esa cédula en ESTE
 * evento — mismo criterio que aplica el servidor en /register (comparación
 * tolerante por variantes de formato: «12345678» ≈ «V12345678» ≈
 * «V-12.345.678» son la misma persona; cualquier estado de inscripción
 * bloquea, igual que el check final).
 *
 * PRIVACIDAD: responde SOLO { exists: boolean } — jamás devuelve datos
 * personales de la inscripción existente. Rate-limited por IP (30/min) para
 * frenar sondeos masivos de cédulas.
 *
 * El check del servidor en /register sigue siendo la autoridad final: este
 * endpoint es una mejora de UX anticipada, no un reemplazo.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    // Límite dedicado: la llamada sale 1 vez por cédula (onBlur/debounce);
    // 30/min por IP basta para uso real y frena scraping masivo.
    const limit = rateLimit(request, {
      windowMs: 60,
      maxRequests: 30,
      keyPrefix: "check-cedula",
    });
    if (!limit.success) {
      return NextResponse.json(
        { error: "Demasiadas solicitudes" },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfter) },
        }
      );
    }

    const { slug } = await params;

    const body = (await request.json().catch(() => ({}))) as {
      cedula?: string;
    };
    const cedula = String(body.cedula || "").trim();
    // Candidatos normalizados: «V-17.234.567» guardado ≡ «17234567» escrito.
    // La comparación se hace sobre el valor guardado LIMPIADO en SQL (UPPER
    // + sin espacios/puntos/guiones) — un formato histórico jamás se escapa.
    const candidatos = cedulaCandidatosNormalizados(cedula);
    if (!candidatos.length) {
      // Sin documento usable → nada que verificar (el wizard no bloquea)
      return NextResponse.json({ exists: false });
    }

    const event = await db.event.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    // MISMO criterio que el check final de /register (que usa la MISMA
    // comparación normalizada): cualquier inscripción del evento cuya cédula
    // limpiada coincida con el documento escrito (sin filtro de estado).
    const placeholders = candidatos.map(() => "?").join(", ");
    const rows = (await db.$queryRawUnsafe(
      `SELECT r.id FROM Registration r
        WHERE r.eventId = ?
          AND ${sqlNormalizarCedula("r.idNumber")} IN (${placeholders})
        LIMIT 1`,
      event.id,
      ...candidatos
    )) as unknown[];

    return NextResponse.json({ exists: rows.length > 0 });
  } catch (err) {
    console.error("[API check-cedula] Error:", err);
    // Fail-open por diseño: si el check falla, el wizard NO bloquea y el
    // servidor vuelve a validar al momento del envío real.
    return NextResponse.json(
      { error: "No se pudo verificar el documento" },
      { status: 500 }
    );
  }
}
