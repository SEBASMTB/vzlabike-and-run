import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";

/**
 * GET /api/runners/lookup?cedula=V-12345678
 *
 * Búsqueda GLOBAL por cédula en toda la base de corredores (Runner + User
 * vinculado) para el auto-completado del formulario de inscripción:
 * sirve igual para el titular (sus propios datos) y para el Integrante 2
 * de una dupla inscrita con "Para otra persona".
 *
 * - Consulta GLOBAL: filtra SOLO por la cédula escrita, NUNCA por el
 *   userId de la sesión activa (se puede inscribir a cualquier persona
 *   registrada en el sistema).
 * - Búsqueda exacta por cédula; si no hay coincidencia intenta por el
 *   sufijo numérico (ej. "12345678" encuentra "V-12345678").
 * - Devuelve los datos guardados del corredor: nombres, apellidos,
 *   fechaNacimiento (YYYY-MM-DD), genero, email, telefono, estado, ciudad,
 *   club. Fusiona Runner + User: los campos vacíos del Runner se completan
 *   con los de su cuenta vinculada (p. ej. el email de la cuenta) para que
 *   nunca falten fecha, correo o teléfono cuando existen en la BD.
 * - Rate-limited (10/min por IP) porque devuelve datos personales.
 * - Nunca ficha médica (grupo sanguíneo, alergias) ni contacto de
 *   emergencia: eso sigue en la consulta de admin (/api/runners/search).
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

    // Búsqueda GLOBAL en Runner: solo filtra por la cédula, sin sesión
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

    // Runner + User: completa los campos vacíos del Runner con los de su
    // cuenta vinculada (el email de la cuenta llena un correo faltante)
    let accountEmail: string | null = null;
    try {
      const linkedUser = await db.user.findFirst({
        where: { runnerId: runner.id },
        select: { email: true },
      });
      accountEmail = linkedUser?.email ?? null;
    } catch {
      accountEmail = null;
    }

    // fechaNacimiento SIEMPRE en YYYY-MM-DD (input type=date, sin hora ni
    // corrimiento de zona horaria)
    const dobIso = runner.fechaNacimiento
      ? runner.fechaNacimiento.toISOString()
      : "";
    const fechaNacimiento = dobIso.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] || "";

    // Misma respuesta para cualquier coincidencia global (sin filtro por
    // el userId de la sesión activa)
    return NextResponse.json({
      found: true,
      runner: {
        cedula: runner.cedula,
        // Tipo de documento y país (autocompletar en el wizard)
        documentType: runner.documentType || "CEDULA",
        pais: runner.pais || "Venezuela",
        nombres: runner.nombres,
        apellidos: runner.apellidos,
        fechaNacimiento,
        genero: runner.genero,
        email: runner.email || accountEmail || "",
        telefono: runner.telefono || "",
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
