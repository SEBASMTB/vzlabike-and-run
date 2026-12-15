import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { parseAndValidateFile } from "@/lib/import-parse";

/**
 * POST /api/admin/importaciones/preview
 *
 * VISTA PREVIA / VALIDACIÓN de la importación masiva (PASO 1 — no escribe
 * nada en la BD): recibe el archivo Excel/CSV por multipart/form-data junto
 * con el eventId, lo parsea, valida CADA fila (obligatorios, duplicados por
 * cédula dentro del archivo y contra el evento, dorsales repetidos y
 * modalidades contra las pestañas reales) y devuelve el detalle fila por
 * fila para que el organizador revise ANTES de confirmar.
 *
 * multipart/form-data: { file: File, eventId: string }
 */
export async function POST(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const form = await request.formData();
    const eventId = String(form.get("eventId") || "");
    const file = form.get("file");

    if (!eventId) {
      return NextResponse.json({ error: "Selecciona un evento" }, { status: 400 });
    }
    if (!file || typeof file === "string") {
      return NextResponse.json(
        { error: "Adjunta el archivo Excel o CSV" },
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

    // Pestañas reales del evento (modalidades válidas para las filas)
    const distances = await db.eventDistance.findMany({
      where: { eventId: event.id, active: true },
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
      select: { label: true },
    });

    // Estado actual del evento: cédulas ya inscritas + dorsales ocupados
    const [existingRegs, bibRegs] = await Promise.all([
      db.registration.findMany({
        where: { eventId: event.id },
        select: { idNumber: true },
      }),
      db.registration.findMany({
        where: { eventId: event.id, bibNumber: { not: null } },
        select: { bibNumber: true },
      }),
    ]);

    const digitsOf = (s: string) => {
      const cleaned = String(s ?? "").toUpperCase().replace(/\s+/g, "").replace(/^[VE]-?/, "");
      return /[A-Z]/.test(cleaned) ? cleaned : cleaned.replace(/[^0-9]/g, "").replace(/^0+/, "") || cleaned;
    };
    const existingDedupKeys = new Set(
      existingRegs.map((r) => digitsOf(String(r.idNumber || ""))).filter(Boolean)
    );
    const takenBibs = new Set(
      bibRegs.map((r) => r.bibNumber).filter((b): b is number => typeof b === "number")
    );

    const buffer = Buffer.from(await (file as File).arrayBuffer());
    const outcome = await parseAndValidateFile({
      filename: (file as File).name || "archivo.csv",
      mimeType: (file as File).type || "",
      buffer,
      eventId: event.id,
      existingDedupKeys,
      takenBibs,
      distanceLabels: distances.map((d) => d.label),
    });

    if (outcome.results.length === 0) {
      return NextResponse.json(
        {
          error:
            "El archivo no contiene filas de datos. La primera fila debe ser el encabezado (ej. Cédula, Nombre, Apellido…).",
        },
        { status: 422 }
      );
    }

    const okCount = outcome.results.filter((r) => r.status === "ok").length;
    const errorCount = outcome.results.filter((r) => r.status === "error").length;
    const warningCount = outcome.results.filter((r) => r.status === "warning").length;

    return NextResponse.json({
      event: { id: event.id, title: event.title, slug: event.slug },
      filename: (file as File).name,
      headers: outcome.headers,
      unmappedHeaders: outcome.unmappedHeaders,
      totalRows: outcome.totalDataRows,
      okCount,
      errorCount,
      warningCount,
      // Para la tabla de vista previa (capado por seguridad de payload)
      rows: outcome.results.slice(0, 1000),
    });
  } catch (err) {
    console.error("[API importaciones preview] Error:", err);
    return NextResponse.json(
      { error: "No se pudo leer el archivo. Verifica que sea un Excel/CSV válido." },
      { status: 500 }
    );
  }
}
