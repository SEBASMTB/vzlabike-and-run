import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { getSessionUser } from "@/lib/user-auth";

/**
 * GET /api/runners/lookup?cedula=V-12345678
 *
 * Perfil único del atleta (tabla Runner) para auto-completar el formulario
 * de inscripción: si el corredor ya se inscribió antes, sus datos se cargan
 * solos y solo debe actualizar lo que haya cambiado (teléfono, ciudad, etc.).
 *
 * - Búsqueda exacta por cédula; si no hay coincidencia intenta por el
 *   sufijo numérico (ej. "12345678" encuentra "V-12345678").
 * - PRIVACIDAD: los datos de contacto (email, teléfono, fecha de
 *   nacimiento y contacto de emergencia) SOLO se devuelven al usuario
 *   autenticado vinculado a ESE corredor (auto-completado "yo").
 *   Para cualquier otro caso se devuelven solo los campos no sensibles
 *   (nombres, estado, ciudad, equipo, talla, género) — suficiente para
 *   la vista previa de /registrarse y para inscribir a un tercero.
 * - Rate-limited (10/min por IP) porque devolvía datos personales.
 * - Nunca ficha médica.
 */
export async function GET(request: NextRequest) {
  try {
    // Límite dedicado más estricto: el auto-completado usa 1 consulta por
    // cédula escrita; 10/min basta para uso real y frena scraping masivo
    const limit = rateLimit(request, {
      windowMs: 60,
      maxRequests: 10,
      keyPrefix: "lookup",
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

    const { searchParams } = new URL(request.url);
    const cedulaParam = (searchParams.get("cedula") || "").trim();
    if (cedulaParam.length < 4) {
      return NextResponse.json({ found: false });
    }

    const normalized = cedulaParam.toUpperCase();
    const digits = normalized.replace(/\D/g, "");

    let runner = await db.runner.findUnique({
      where: { cedula: normalized },
    });

    if (!runner && digits.length >= 4) {
      runner = await db.runner.findFirst({
        where: { cedula: { endsWith: digits } },
        orderBy: { updatedAt: "desc" },
      });
    }

    if (!runner) {
      return NextResponse.json({ found: false });
    }

    // ¿El usuario autenticado es el dueño de este perfil?
    const session = await getSessionUser(request);
    const isOwner = Boolean(session && session.runnerId === runner.id);

    if (isOwner) {
      // Dueño autenticado: perfil completo para auto-completar "yo"
      return NextResponse.json({
        found: true,
        runner: {
          cedula: runner.cedula,
          nombres: runner.nombres,
          apellidos: runner.apellidos,
          fechaNacimiento: runner.fechaNacimiento, // ISO
          genero: runner.genero,
          email: runner.email,
          telefono: runner.telefono,
          estado: runner.estado,
          ciudad: runner.ciudad,
          team: runner.team,
          tallaFranela: runner.tallaFranela,
          contactoEmergenciaNombre: runner.contactoEmergenciaNombre,
          contactoEmergenciaTelefono: runner.contactoEmergenciaTelefono,
          contactoEmergenciaParentesco: runner.contactoEmergenciaParentesco,
        },
      });
    }

    // Sin sesión o perfil de un tercero: SOLO campos de publicación
    // (nombres/ubicación/equipo/talla). Nunca email, teléfono, fecha de
    // nacimiento ni contacto de emergencia.
    return NextResponse.json({
      found: true,
      runner: {
        cedula: runner.cedula,
        nombres: runner.nombres,
        apellidos: runner.apellidos,
        genero: runner.genero,
        estado: runner.estado,
        ciudad: runner.ciudad,
        team: runner.team,
        tallaFranela: runner.tallaFranela,
      },
    });
  } catch (err) {
    console.error("[API runners/lookup] Error:", err);
    return NextResponse.json(
      { error: "Error al buscar el corredor" },
      { status: 500 }
    );
  }
}
