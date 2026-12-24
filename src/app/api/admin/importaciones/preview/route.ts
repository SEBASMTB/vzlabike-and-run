import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  normalizeBibStartImport,
  parseAndValidateFile,
  planDorsalesImport,
} from "@/lib/import-parse";
import { isDiscapacidadCategory } from "@/lib/discapacidad";
import {
  calcularEdad,
  resolverCategoria,
  verificarRangoDorsal,
  type CategoryLite,
} from "@/lib/import-categorias";

/**
 * POST /api/admin/importaciones/preview
 *
 * VISTA PREVIA / VALIDACIÓN de la importación masiva (PASO 1 — no escribe
 * nada en la BD): recibe el archivo Excel/CSV por multipart/form-data junto
 * con el eventId, lo parsea y valida CADA fila:
 *  - obligatorios (nombre, apellido, cédula)
 *  - duplicados por cédula (dentro del archivo y contra el evento)
 *  - correos repetidos dentro del archivo / con cuenta existente (avisos)
 *  - dorsales repetidos y modalidades contra las pestañas reales
 *  - CATEGORÍA AUTOMÁTICA por fecha de nacimiento (edad del atleta dentro de
 *    los rangos ya creados en el panel; el texto de categoría del archivo
 *    solo manda cuando coincide con una categoría especial real)
 *  - PLAN DE CUENTA: nueva sin contraseña / ya existe / sin correo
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
      select: {
        id: true,
        title: true,
        slug: true,
        date: true,
        ageCalcMode: true,
        // Lote/rango inicial de dorsales guardado POR EVENTO (importaciones)
        importBibStart: true,
      },
    });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    // Pestañas reales del evento (modalidades válidas para las filas)
    const distances = await db.eventDistance.findMany({
      where: { eventId: event.id, active: true },
      orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
      select: { id: true, label: true },
    });
    const distanceIdByLabel = new Map(
      distances.map((d) => [d.label.toLowerCase(), d.id])
    );

    // Estado actual del evento: cédulas ya inscritas + dorsales ocupados
    const [existingRegs, bibRegs, categories, usersWithEmails] =
      await Promise.all([
        db.registration.findMany({
          where: { eventId: event.id },
          select: { idNumber: true, email: true },
        }),
        db.registration.findMany({
          where: { eventId: event.id, bibNumber: { not: null } },
          select: { bibNumber: true },
        }),
        db.category.findMany({
          where: { eventId: event.id },
          select: {
            id: true,
            name: true,
            minAge: true,
            maxAge: true,
            gender: true,
            distanceId: true,
            isDiscapacidad: true,
            // Tramo Desde–Hasta de la categoría (generador de dorsales):
            // lo consume la AUDITORÍA PREVIA (rango_match por fila)
            bibStart: true,
            bibEnd: true,
          },
        }),
        db.user.findMany({ select: { email: true } }),
      ]);

    const digitsOf = (s: string) => {
      const cleaned = String(s ?? "").toUpperCase().replace(/\s+/g, "").replace(/^[VE]-?/, "");
      return /[A-Z]/.test(cleaned) ? cleaned : cleaned.replace(/[^0-9]/g, "").replace(/^0+/, "") || cleaned;
    };
    const existingDedupKeys = new Set(
      existingRegs.map((r) => digitsOf(String(r.idNumber || ""))).filter(Boolean)
    );
    const existingEmails = new Set<string>(
      [
        ...existingRegs.map((r) => String(r.email || "").trim().toLowerCase()),
        ...usersWithEmails.map((u) => String(u.email || "").trim().toLowerCase()),
      ].filter(Boolean)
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
      existingEmails,
    });

    // ── Lote inicial de dorsales para el PLAN (vista previa ≡ aplicar) ──
    // El panel envía el valor del input (si el organizador lo está probando);
    // si no, manda el lote GUARDADO del evento. Sin ninguno → «auto».
    const bibStartGuardado = normalizeBibStartImport(event.importBibStart);
    const bibStartInput = normalizeBibStartImport(form.get("bibStart"));
    const bibStartUsado = bibStartInput ?? bibStartGuardado;

    if (outcome.results.length === 0) {
      return NextResponse.json(
        {
          error:
            "El archivo no contiene filas de datos. La primera fila debe ser el encabezado (ej. Cédula, Nombre, Apellido…).",
        },
        { status: 422 }
      );
    }

    // ── Plan por fila: edad + categoría automática + cuenta + DORSAL REAL ──
    const categoriesLite: CategoryLite[] = categories;
    const catById = new Map(categories.map((c) => [c.id, c]));
    const seenEmails = new Set<string>();
    let accountsNew = 0;
    let accountsExisting = 0;
    let sinCorreo = 0;
    let conCategoriaAuto = 0;
    // AUDITORÍA PREVIA A CARGA REAL: filas importables cuyo dorsal previsto
    // cae FUERA del tramo Desde–Hasta de su categoría asignada (el organizador
    // las ve ANTES de confirmar y ajusta el lote/dorsales del archivo)
    let rangoFuera = 0;

    // Dorsal REAL que recibirá cada fila (mismo algoritmo que el apply): el
    // organizador lo ve ANTES de confirmar — sin sorpresas de numeración.
    const dorsalesPlan = planDorsalesImport(
      outcome.results.map((r) => ({
        row: r.row,
        bibNumber: r.data.bibNumber,
        status: r.status,
      })),
      takenBibs,
      bibStartUsado
    );

    const planRows = outcome.results.map((r) => {
      const distanceId = r.data.distanceLabel
        ? distanceIdByLabel.get(r.data.distanceLabel.toLowerCase()) ?? null
        : null;
      const edad = calcularEdad(r.data.dateOfBirth, {
        eventDate: event.date,
        ageCalcMode: event.ageCalcMode,
      });
      const cat = resolverCategoria({
        categories: categoriesLite,
        age: edad,
        gender: r.data.gender,
        distanceId,
        specialText: r.data.category,
      });
      if (cat.mode === "edad" || cat.mode === "especial") conCategoriaAuto++;

      // Plan de cuenta (SOLO informativo en la vista previa)
      const emailNorm = r.data.email;
      let accountAction: "nueva" | "existente" | "sin-correo" = "sin-correo";
      if (!emailNorm) {
        accountAction = "sin-correo";
        sinCorreo++;
      } else if (seenEmails.has(emailNorm) || existingEmails.has(emailNorm)) {
        accountAction = "existente";
        accountsExisting++;
      } else {
        accountAction = "nueva";
        accountsNew++;
        seenEmails.add(emailNorm);
      }

      const dorsalPlan = dorsalesPlan.get(r.row) || { bibNumber: null, fuente: "auto" as const };

      // AUDITORÍA por fila (vista previa ≡ lo que se guardará): sexo/nacimiento/
      // modalidad del ARCHIVO vs categoría y dorsal que recibirá la fila, y si
      // el dorsal cae dentro del tramo Desde–Hasta de SU categoría.
      const rango = verificarRangoDorsal(
        cat.categoryId ? catById.get(cat.categoryId) ?? null : null,
        dorsalPlan.bibNumber
      );
      if (r.status !== "error" && rango.match === false) rangoFuera++;

      return {
        ...r,
        plan: {
          edad,
          categoryId: cat.categoryId,
          categoryName: cat.categoryName,
          categoriaDetalle: cat.detalle,
          categoriaMode: cat.mode,
          accountAction,
          // Dorsal REAL previsto para esta fila + de dónde sale:
          //  - «archivo»: la columna Dorsal del archivo (libre) se respeta
          //  - «lote»: correlativo desde el lote inicial del evento
          //  - «auto»: sin lote configurado → motor del panel (lote de categoría)
          dorsal: dorsalPlan.bibNumber,
          dorsalFuente: dorsalPlan.fuente,
          dorsalNota:
            r.data.bibNumber !== null && dorsalPlan.fuente === "lote"
              ? `El dorsal ${r.data.bibNumber} del archivo no está disponible — se asignará correlativo desde el lote`
              : null,
          // ── AUDITORÍA PREVIA (verificación por fila antes de aplicar) ──
          sexoCsv: r.data.genderRaw,
          nacimiento: r.data.dateOfBirth,
          modalidadCsv: r.data.distanceLabelRaw,
          categoriaAsignada: cat.categoryName,
          dorsalAsignado: dorsalPlan.bibNumber,
          rangoMatch: rango.match,
          rangoNota: rango.nota,
        },
      };
    });

    const okCount = outcome.results.filter((r) => r.status === "ok").length;
    const errorCount = outcome.results.filter((r) => r.status === "error").length;
    const warningCount = outcome.results.filter((r) => r.status === "warning").length;

    // Conteo de categorías del evento para el aviso del panel
    // (tolerante: «15 - 99 SILLA» legacy NO cuenta como por-edad)
    const categoriasPorEdad = categories.filter(
      (c) => !isDiscapacidadCategory(c)
    ).length;

    // Siguiente dorsal libre (para prellenar el número inicial del importador)
    const maxBib = Math.max(0, ...Array.from(takenBibs));
    const siguienteDorsalLibre = maxBib + 1;

    return NextResponse.json({
      event: {
        id: event.id,
        title: event.title,
        slug: event.slug,
        date: event.date,
        ageCalcMode: event.ageCalcMode,
      },
      filename: (file as File).name,
      headers: outcome.headers,
      unmappedHeaders: outcome.unmappedHeaders,
      totalRows: outcome.totalDataRows,
      okCount,
      errorCount,
      warningCount,
      cuentas: {
        nuevas: accountsNew,
        existentes: accountsExisting,
        sinCorreo: sinCorreo,
      },
      categoriasPorEdad,
      siguienteDorsalLibre,
      // AUDITORÍA PREVIA: importables con dorsal previsto FUERA del tramo de
      // su categoría (0 = el lote completo casa con sus rangos)
      rangoFuera,
      // Lote inicial de dorsales usado para el plan y el GUARDADO en el
      // evento (el panel lo muestra y el apply lo respeta/persiste)
      bibStartGuardado,
      bibStartUsado,
      // Para la tabla de vista previa (capado por seguridad de payload)
      rows: planRows.slice(0, 1000),
    });
  } catch (err) {
    console.error("[API importaciones preview] Error:", err);
    return NextResponse.json(
      { error: "No se pudo leer el archivo. Verifica que sea un Excel/CSV válido." },
      { status: 500 }
    );
  }
}
