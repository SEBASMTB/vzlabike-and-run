/**
 * GET /api/admin/export/raceresult?eventId=...
 *
 * Exportación LIMPIA por evento para RACE RESULT 14 (cronometraje) —
 * lista para «Participants → Import» mapeando encabezados, o para el
 * importador genérico de CSV. Complementa el exportador ChuckScore/IPICO
 * (.xlsx) que ya existe.
 *
 * Formato: CSV UTF-8 CON BOM (Excel lo abre sin corregir acentos) separado
 * por PUNTO Y COMA (estándar es_VE — la coma decimal no rompe columnas).
 *
 * Columnas (los encabezados se mapean 1:1 en el asistente de importación
 * de RACE RESULT 14):
 *   Bib; First Name; Last Name; Gender; Date of Birth; Category; Contest;
 *   Team; City; Phone; Email; Emergency Contact; Emergency Phone; Chip; Kit Box
 *
 *   - Bib: entero SIN el signo # (igual criterio que ChuckScore).
 *   - Date of Birth: DD/MM/YYYY (selección del formato en el importador:
 *     DD.MM.YYYY / DD/MM/YYYY — el separador se reconoce igual).
 *   - Contest: la MODALIDAD (pestaña) de la inscripción — en RACE RESULT
 *     equivale al contest/grupo por distancia; Category queda la categoría
 *     de edad/género para los rankings parciales.
 *   - Solo inscripciones APROBADAS (dorsal asignado), ordenadas por Bib.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

/** Fecha como DD/MM/YYYY (estándar ya usado por el exportador ChuckScore) */
function formatDateDDMMYYYY(date: unknown): string {
  if (!date) return "";
  try {
    const d = new Date(String(date));
    if (isNaN(d.getTime())) return String(date);
    const day = String(d.getDate()).padStart(2, "0");
    const month = String(d.getMonth() + 1).padStart(2, "0");
    return `${day}/${month}/${d.getFullYear()}`;
  } catch {
    return "";
  }
}

/** Género normalizado M/F (igual criterio que ChuckScore/IPICO) */
function normalizeGender(raw: unknown): string {
  const g = String(raw || "").trim().toUpperCase();
  if (["F", "FEM", "FEMENINO", "FEMENINA"].includes(g)) return "F";
  if (["M", "MAS", "MASC", "MASCULINO", "MASCULINA"].includes(g)) return "M";
  return g || "";
}

/** Dorsal LIMPIO: entero positivo sin #, espacios ni texto ("" si inválido) */
function cleanBibNumber(raw: unknown): string {
  if (raw === null || raw === undefined || raw === "") return "";
  const n =
    typeof raw === "number"
      ? Math.trunc(raw)
      : parseInt(String(raw).replace(/[^0-9]/g, ""), 10);
  return Number.isFinite(n) && n > 0 ? String(n) : "";
}

/** Celda CSV: punto y coma separador; se escapan " y saltos de línea */
function celda(valor: unknown): string {
  const s = String(valor ?? "").replace(/\r?\n/g, " ").trim();
  return `"${s.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get("eventId");
    if (!eventId) {
      return NextResponse.json(
        { error: "eventId es requerido. Use: /api/admin/export/raceresult?eventId=..." },
        { status: 400 }
      );
    }

    const event = await db.event.findUnique({
      where: { id: eventId },
      select: { id: true, title: true, slug: true },
    });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    // SOLO inscripciones APROBADAS con su modalidad (pestaña) y categoría:
    // SQL parametrizado ("?") — jamás se concatena el eventId al query.
    const rows = await db.$queryRawUnsafe(
      `SELECT r.id, r.firstName, r.lastName, r.dateOfBirth, r.gender,
              r.category, r.team, r.ciudad, r.phone, r.email,
              r.emergencyContact, r.emergencyPhone,
              r.distanceLabel, r.bibNumber, r.chipCode, r.bibBoxLabel,
              run.fechaNacimiento AS runnerFechaNacimiento,
              run.genero AS runnerGenero,
              run.team AS runnerTeam,
              run.ciudad AS runnerCiudad,
              run.telefono AS runnerTelefono,
              run.contactoEmergenciaNombre AS runnerEmergNombre,
              run.contactoEmergenciaTelefono AS runnerEmergTelefono,
              c.name AS categoryName,
              d.label AS distanceName
       FROM Registration r
       LEFT JOIN Runner run ON r.runnerId = run.id
       LEFT JOIN Category c ON r.categoryId = c.id
       LEFT JOIN EventDistance d ON r.distanceId = d.id
       WHERE r.eventId = ?
         AND UPPER(r.status) = 'APPROVED'
       ORDER BY r.bibNumber ASC, r.createdAt ASC`,
      eventId
    ) as any[];

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "No hay inscripciones aprobadas para exportar en este evento" },
        { status: 404 }
      );
    }

    const headers = [
      "Bib",
      "First Name",
      "Last Name",
      "Gender",
      "Date of Birth",
      "Category",
      "Contest",
      "Team",
      "City",
      "Phone",
      "Email",
      "Emergency Contact",
      "Emergency Phone",
      "Chip",
      "Kit Box",
    ];

    const lines: string[] = [headers.map(celda).join(";")];
    for (const r of rows) {
      const dob = r.runnerFechaNacimiento
        ? formatDateDDMMYYYY(r.runnerFechaNacimiento)
        : formatDateDDMMYYYY(r.dateOfBirth);
      lines.push(
        [
          cleanBibNumber(r.bibNumber),
          r.runnerNombres || r.firstName || "",
          r.runnerApellidos || r.lastName || "",
          normalizeGender(r.runnerGenero || r.gender),
          dob,
          r.categoryName || r.category || "",
          // Contest = MODALIDAD de la inscripción (pestaña congelada o su fila)
          r.distanceName || r.distanceLabel || "",
          r.runnerTeam || r.team || "",
          r.runnerCiudad || r.ciudad || "",
          r.runnerTelefono || r.phone || "",
          r.email || "",
          r.runnerEmergNombre || r.emergencyContact || "",
          r.runnerEmergTelefono || r.emergencyPhone || "",
          r.chipCode || "",
          r.bibBoxLabel || "",
        ]
          .map(celda)
          .join(";")
      );
    }

    // BOM UTF-8 para que Excel/páginas abran los acentos sin ajustes
    const csv = "\uFEFF" + lines.join("\r\n") + "\r\n";
    const filename = `RaceResult14_${event.slug || event.id}_${new Date().toISOString().split("T")[0]}.csv`;

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("[API] Error generating RACE RESULT export:", error);
    return NextResponse.json(
      { error: "Error interno al generar el CSV de RACE RESULT 14" },
      { status: 500 }
    );
  }
}
