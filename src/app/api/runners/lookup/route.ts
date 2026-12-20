import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";

/**
 * GET /api/runners/lookup?cedula=V-12345678
 *
 * Búsqueda GLOBAL por cédula en toda la base de corredores (Runner + User
 * vinculada + última inscripción) para el auto-completado del formulario de
 * inscripción: sirve igual para el titular (sus propios datos) y para el
 * Integrante 2 de una dupla inscrita con "Para otra persona".
 *
 * - Consulta GLOBAL: filtra SOLO por la cédula escrita, NUNCA por el
 *   userId de la sesión activa (se puede inscribir a cualquier persona
 *   registrada en el sistema).
 * - Búsqueda exacta por cédula; si no hay coincidencia intenta por el
 *   sufijo numérico (ej. "12345678" encuentra "V-12345678").
 * - Devuelve los datos guardados del corredor: nombres, apellidos,
 *   fechaNacimiento (YYYY-MM-DD), genero, email, telefono, país, estado,
 *   ciudad, club, talla y CONTACTO DE EMERGENCIA (nombre, teléfono y
 *   parentesco). Fusión en cascada:
 *     1) ficha Runner (autoritaria; editable desde Mi Perfil),
 *     2) cuenta User vinculada (email de la cuenta completa huecos),
 *     3) snapshot de la ÚLTIMA inscripción (Registration) — cubre fichas
 *        legadas creadas antes de que existieran las columnas país/estado/
 *        emergencia, cuyos datos sí quedaron en el snapshot de la carrera.
 * - Rate-limited (10/min por IP) porque devuelve datos personales.
 * - Nunca ficha médica (grupo sanguíneo, alergias): eso sigue solo en la
 *   consulta de admin (/api/runners/search).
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

    // Snapshot de la ÚLTIMA inscripción de esta persona: cubre fichas legadas
    // sin país/estado/emergencia (columnas añadidas después) cuyos datos sí
    // quedaron guardados en el snapshot de la carrera. Se busca por runnerId
    // o por email de la ficha/cuenta — nunca por cédula de "para otra
    // persona" para no mezclar datos de terceros.
    let snapshot: {
      pais: string;
      estado: string;
      ciudad: string;
      emergName: string;
      emergPhone: string;
      emergRelation: string;
    } | null = null;
    try {
      const emails = [runner.email, accountEmail].filter(
        (e): e is string => Boolean(e && e.trim())
      );
      snapshot = await db.registration.findFirst({
        where: {
          OR: [
            { runnerId: runner.id },
            ...(emails.length ? [{ email: { in: emails } }] : []),
          ],
        },
        orderBy: { createdAt: "desc" },
        select: {
          pais: true,
          estado: true,
          ciudad: true,
          emergName: true,
          emergPhone: true,
          emergRelation: true,
        },
      });
    } catch {
      snapshot = null;
    }

    // fechaNacimiento SIEMPRE en YYYY-MM-DD (input type=date, sin hora ni
    // corrimiento de zona horaria)
    const dobIso = runner.fechaNacimiento
      ? runner.fechaNacimiento.toISOString()
      : "";
    const fechaNacimiento = dobIso.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] || "";

    // Misma respuesta para cualquier coincidencia global (sin filtro por
    // el userId de la sesión activa). Cada campo: ficha Runner primero,
    // snapshot de la última inscripción como respaldo.
    return NextResponse.json({
      found: true,
      runner: {
        cedula: runner.cedula,
        // Tipo de documento y país (autocompletar en el wizard)
        documentType: runner.documentType || "CEDULA",
        pais: runner.pais || snapshot?.pais || "Venezuela",
        nombres: runner.nombres,
        apellidos: runner.apellidos,
        fechaNacimiento,
        genero: runner.genero,
        email: runner.email || accountEmail || "",
        telefono: runner.telefono || "",
        estado: runner.estado || snapshot?.estado || "",
        ciudad: runner.ciudad || snapshot?.ciudad || "",
        team: runner.team,
        tallaFranela: runner.tallaFranela,
        // Contacto de emergencia (lo pide el auto-completado del wizard;
        // son datos que la propia persona guardó en su ficha/inscripción)
        contactoEmergenciaNombre:
          runner.contactoEmergenciaNombre || snapshot?.emergName || "",
        contactoEmergenciaTelefono:
          runner.contactoEmergenciaTelefono || snapshot?.emergPhone || "",
        contactoEmergenciaParentesco:
          runner.contactoEmergenciaParentesco ||
          snapshot?.emergRelation ||
          "",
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
