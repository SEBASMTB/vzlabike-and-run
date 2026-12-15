import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assignBibForRegistration } from "@/lib/bib-assignment";
import { parseAndValidateFile } from "@/lib/import-parse";

/**
 * POST /api/admin/importaciones/apply
 *
 * APLICAR la importación masiva (PASO 2 — escribe en la BD). Recibe el
 * MISMO archivo otra vez (multipart) y lo RE-VALIDA contra el estado
 * actual de la BD — nunca se confía en las filas que el navegador envió:
 * si algo cambió entre la vista previa y "Confirmar", esas filas se omiten.
 *
 * Cada fila válida se guarda como inscripción APPROVED (waiverAccepted)
 * vinculada al LOTE (ImportBatch) para poder revertirla completa después
 * con un clic. Respeta los dorsales escritos en el archivo (validando que
 * no choquen con los ya asignados) y a las filas sin dorsal les asigna el
 * correlativo libre del evento con el MISMO motor de dorsales que usa el
 * panel (assignBibForRegistration). SIN correos automáticos por fila.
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
      select: { id: true, title: true, slug: true, bibBoxSize: true },
    });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    const distances = await db.eventDistance.findMany({
      where: { eventId: event.id, active: true },
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
      select: { id: true, label: true },
    });
    const distanceByLabel = new Map(
      distances.map((d) => [d.label.toLowerCase(), d.id])
    );

    // Estado ACTUAL del evento para la re-validación
    const [existingRegs, bibRegs, categories] = await Promise.all([
      db.registration.findMany({
        where: { eventId: event.id },
        select: { idNumber: true },
      }),
      db.registration.findMany({
        where: { eventId: event.id, bibNumber: { not: null } },
        select: { bibNumber: true },
      }),
      db.category.findMany({
        where: { eventId: event.id },
        select: { id: true, name: true, distanceId: true },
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
    const filename = (file as File).name || "archivo.csv";
    const outcome = await parseAndValidateFile({
      filename,
      mimeType: (file as File).type || "",
      buffer,
      eventId: event.id,
      existingDedupKeys,
      takenBibs,
      distanceLabels: distances.map((d) => d.label),
    });

    const okRows = outcome.results.filter((r) => r.status === "ok");
    if (okRows.length === 0) {
      return NextResponse.json(
        { error: "Ninguna fila del archivo es válida para importar." },
        { status: 422 }
      );
    }

    // Lote de importación vinculado al evento (para revertir completo luego)
    const batch = await db.importBatch.create({
      data: {
        eventId: event.id,
        filename,
        totalRows: outcome.totalDataRows,
        insertedRows: 0,
        skippedRows: outcome.results.filter((r) => r.status === "error").length,
        status: "APPLIED",
      },
    });

    let inserted = 0;
    let bibWarnings = 0;
    const skippedDetails: string[] = [];
    const bibWarningDetails: string[] = [];

    // Categorías indexadas por nombre normalizado (para resolver categoryId)
    const norm = (s: string) =>
      s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

    for (const row of okRows) {
      try {
        const distanceId =
          row.data.distanceLabel && distanceByLabel.has(row.data.distanceLabel.toLowerCase())
            ? distanceByLabel.get(row.data.distanceLabel.toLowerCase())!
            : null;

        // Categoría: texto del archivo → fila real del evento (misma
        // modalidad si la pestaña coincide; null = snapshot solo texto)
        const categoryText = row.data.category || "";
        const wantedName = norm(categoryText);
        const catMatch = wantedName
          ? categories.find(
              (c) =>
                norm(c.name) === wantedName &&
                (!c.distanceId || !distanceId || c.distanceId === distanceId)
            )
          : undefined;

        const registration = await db.registration.create({
          data: {
            eventId: event.id,
            firstName: row.data.firstName,
            lastName: row.data.lastName,
            idNumber: row.data.idNumber,
            documentType: row.data.documentType,
            gender: row.data.gender === "F" ? "F" : row.data.gender === "M" ? "M" : "",
            dateOfBirth: row.data.dateOfBirth,
            email: row.data.email,
            phone: row.data.phone,
            categoryId: catMatch?.id ?? null,
            category: categoryText,
            shirtSize: row.data.shirtSize,
            team: row.data.team,
            club: row.data.team,
            estado: row.data.estado,
            ciudad: row.data.ciudad,
            distanceId,
            distanceLabel: row.data.distanceLabel,
            totalAmount: 0,
            status: "APPROVED",
            waiverAccepted: true,
            importBatchId: batch.id,
          },
        });

        // Dorsal: del archivo (si venía) o correlativo automático — mismo
        // motor del panel; también resuelve la caja física correspondiente.
        if (row.data.bibNumber !== null) {
          await db.registration.update({
            where: { id: registration.id },
            data: { bibNumber: row.data.bibNumber },
          });
        }
        const assigned = await assignBibForRegistration(registration.id);
        if (assigned.bibNumber == null) {
          bibWarnings++;
          bibWarningDetails.push(
            `Fila ${row.data.row} (${row.data.firstName} ${row.data.lastName}): sin dorsal — ${assigned.reason || "sin lote disponible"}`
          );
        }

        // Runner upsert (perfil del atleta para futuras inscripciones — la
        // cuenta que cree después por su correo se vincula sin tocar nada)
        try {
          const existingRunner = await db.runner.findUnique({
            where: { cedula: row.data.idNumber },
          });
          const runnerData = {
            cedula: row.data.idNumber,
            nombres: row.data.firstName,
            apellidos: row.data.lastName,
            fechaNacimiento: row.data.dateOfBirth
              ? new Date(`${row.data.dateOfBirth}T12:00:00Z`)
              : existingRunner?.fechaNacimiento ?? new Date("1990-01-01T12:00:00Z"),
            genero: row.data.gender === "F" ? "F" : "M",
            email: row.data.email || (existingRunner?.email ?? null),
            telefono: row.data.phone || (existingRunner?.telefono ?? null),
            estado: row.data.estado || (existingRunner?.estado ?? null),
            ciudad: row.data.ciudad || (existingRunner?.ciudad ?? null),
            team: row.data.team || (existingRunner?.team ?? null),
            tallaFranela: row.data.shirtSize || (existingRunner?.tallaFranela ?? null),
          };
          if (existingRunner) {
            await db.runner.update({ where: { id: existingRunner.id }, data: runnerData });
            await db.registration.update({
              where: { id: registration.id },
              data: { runnerId: existingRunner.id },
            });
          } else {
            const newRunner = await db.runner.create({ data: runnerData });
            await db.registration.update({
              where: { id: registration.id },
              data: { runnerId: newRunner.id },
            });
          }
        } catch (runnerErr) {
          console.error("[API importaciones apply] Runner upsert omitido:", runnerErr);
        }

        inserted++;
      } catch (rowErr) {
        skippedDetails.push(`Fila ${row.data.row} (${row.data.firstName} ${row.data.lastName}): error al guardar`);
        console.error("[API importaciones apply] Fila omitida:", rowErr);
      }
    }

    const notes = [
      `Insertadas: ${inserted} de ${outcome.totalDataRows} filas.`,
      `Omitidas por validación: ${outcome.results.filter((r) => r.status === "error").length}.`,
      bibWarnings > 0 ? `Sin dorsal: ${bibWarnings}.` : "",
      ...skippedDetails.slice(0, 20),
    ]
      .filter(Boolean)
      .join(" | ");

    await db.importBatch.update({
      where: { id: batch.id },
      data: {
        insertedRows: inserted,
        skippedRows: outcome.results.filter((r) => r.status === "error").length,
        notes,
      },
    });

    return NextResponse.json({
      batchId: batch.id,
      inserted,
      skipped: outcome.results.filter((r) => r.status === "error").length,
      bibWarnings,
      bibWarningDetails: bibWarningDetails.slice(0, 10),
    });
  } catch (err) {
    console.error("[API importaciones apply] Error:", err);
    return NextResponse.json(
      { error: "Error al aplicar la importación" },
      { status: 500 }
    );
  }
}
