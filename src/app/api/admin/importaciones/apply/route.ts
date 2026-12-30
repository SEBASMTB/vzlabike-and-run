import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { assignBibForRegistration } from "@/lib/bib-assignment";
import {
  matchDistanceLabel,
  normalizeBibStartImport,
  normalizeCedulaImport,
  normalizeEmailImport,
  type ParsedRow,
} from "@/lib/import-parse";
import {
  calcularEdad,
  resolverCategoria,
  type CategoryLite,
} from "@/lib/import-categorias";
import { registrarAccion } from "@/lib/audit";

/**
 * POST /api/admin/importaciones/apply
 *
 * APLICAR la importación masiva — modo POR LOTES (chunks) para archivos
 * grandes (600+ atletas) sin timeout del serverless: el navegador envía los
 * filas validadas del preview en trozos de ≤40 (JSON) y cada trozo se
 * RE-VALIDA contra el estado real de la BD del momento. El primer trozo crea
 * el LOTE (ImportBatch) y los siguientes se vinculan a él → la reversión
 * posterior borra ÚNICAMENTE las inscripciones con ese importBatchId.
 *
 * Reglas por fila (re-validadas aquí, nunca se confía en el navegador):
 *  - Obligatorios: nombre, apellido, cédula. Duplicado por cédula (contra el
 *    evento o dentro del archivo) → se OMITE sin duplicar.
 *  - Estado: SIEMPRE APPROVED («Confirmado» desde el primer momento — suma
 *    al conteo real de cupos del evento). waiverAccepted=true.
 *  - Correo: normalizado (minúsculas). La CUENTA de usuario NO se duplica:
 *    si el correo ya existe se vincula el Runner a esa cuenta (sin tocar su
 *    contraseña); si no existe y createUsers=true se crea SIN CONTRASEÑA
 *    (passwordHash="", emailVerified=true — «Importado / Sin contraseña»).
 *    El atleta la activa después desde el enlace del correo o el flujo
 *    «¿Olvidaste tu contraseña?».
 *  - Categoría: especial del archivo SOLO si coincide con una categoría real;
 *    si no, AUTOMÁTICA por fecha de nacimiento (edad dentro de los rangos del
 *    panel, género y pestaña de distancia).
 *  - Dorsal: el del archivo (si trae y está libre) → si no, correlativo
 *    desde el lote/rango INICIAL GUARDADO DEL EVENTO (Event.importBibStart —
 *    normalizado sin ceros a la izquierda; el valor del options lo persiste
 *    para que el evento SIEMPRE respete su lote, sin saltos raros ni huecos
 *    al revertir) → si tampoco, el motor estándar del panel
 *    (assignBibForRegistration).
 *  - Correo masivo: NUNCA se envía aquí (separado en lotes de 50 desde el
 *    panel): la fila queda notificationStatus = 'PENDIENTE' | 'SIN_CORREO'.
 *  - FLUJO 2 PASOS (options.holdReview=true, «Retener correos hasta
 *    revisión»): las filas nacen bibStatus='BORRADOR' — dorsal asignado pero
 *    EN REVISIÓN; la aprobación por categoría/lote y el envío EXPLÍCITO de
 *    correos se hacen luego desde el panel (Auditoría por categoría).
 *    DEFAULT false = comportamiento actual intacto (bibStatus='').
 *
 * Body JSON: { eventId, batchId?, options: { createUsers, bibStart?, holdReview? }, rows: ParsedRow[] }
 */
const MAX_ROWS_PER_CHUNK = 40;

export async function POST(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
    }

    const eventId = String(body.eventId || "");
    const batchId = String(body.batchId || "");
    const options = body.options || {};
    const createUsers = options.createUsers !== false; // default true
    // ── FLUJO 2 PASOS («Retener correos hasta revisión») ──
    // true → filas del lote nacen bibStatus='BORRADOR' (dorsal asignado, en
    // revisión, SIN correos hasta la aprobación por categoría y el envío
    // explícito). false (DEFAULT) → flujo actual SIN NINGÚN CAMBIO.
    const holdReview = options.holdReview === true;
    const rows: unknown[] = Array.isArray(body.rows) ? body.rows : [];

    if (!eventId) {
      return NextResponse.json({ error: "Selecciona un evento" }, { status: 400 });
    }
    if (rows.length === 0) {
      return NextResponse.json(
        { error: "El trozo no trae filas para importar" },
        { status: 400 }
      );
    }
    if (rows.length > MAX_ROWS_PER_CHUNK) {
      return NextResponse.json(
        { error: `Máximo ${MAX_ROWS_PER_CHUNK} filas por trozo` },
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
        bibBoxSize: true,
        // Lote/rango inicial de dorsales de las importaciones de ESTE evento
        importBibStart: true,
      },
    });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    // Lote inicial de dorsales: manda el valor enviado por el panel (input
    // actual, normalizado SIN ceros a la izquierda); si no viene, el lote
    // GUARDADO del evento (Event.importBibStart) — el evento conserva y
    // respeta su rango configurado aunque el navegador no lo envíe.
    const bibStart =
      normalizeBibStartImport(options.bibStart) ??
      normalizeBibStartImport(event.importBibStart);

    // ¿Lote existente (chunks 2..N) o crear el lote (chunk 1)?
    let batch;
    if (batchId) {
      batch = await db.importBatch.findUnique({ where: { id: batchId } });
      if (!batch) {
        return NextResponse.json(
          { error: "El lote de importación no existe" },
          { status: 404 }
        );
      }
    } else {
      batch = await db.importBatch.create({
        data: {
          eventId: event.id,
          filename: String(body.filename || "importación.xlsx"),
          totalRows: Number(body.totalRows || rows.length) || rows.length,
          insertedRows: 0,
          skippedRows: 0,
          status: "APPLIED",
          holdReview,
        },
      });
    }

    // ── El evento CONSERVA su lote inicial: lo que se usó queda guardado ──
    // (idempotente: solo escribe si cambió; chunks 2..N no reescriben nada).
    // Así la próxima importación de este evento parte del MISMO rango
    // configurado — sin saltos raros ni huecos al revertir.
    if (bibStart !== null && event.importBibStart !== bibStart) {
      try {
        await db.event.update({
          where: { id: event.id },
          data: { importBibStart: bibStart },
        });
        event.importBibStart = bibStart;
      } catch {
        // nunca bloquea la importación por la persistencia del lote
      }
    }

    // ── Estado ACTUAL del evento (re-validación completa por trozo) ──
    const [distances, existingRegs, bibRegs, categories] = await Promise.all([
      db.eventDistance.findMany({
        where: { eventId: event.id, active: true },
        orderBy: [{ sortOrder: "asc" }, { label: "asc" }],
        select: { id: true, label: true },
      }),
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
        },
      }),
    ]);
    const distanceLabels = distances.map((d) => d.label);
    const distanceIdByLabel = new Map(
      distances.map((d) => [d.label.toLowerCase(), d.id])
    );
    const categoriesLite: CategoryLite[] = categories;

    const digitsOf = (s: string) => {
      const cleaned = String(s ?? "").toUpperCase().replace(/\s+/g, "").replace(/^[VE]-?/, "");
      return /[A-Z]/.test(cleaned) ? cleaned : cleaned.replace(/[^0-9]/g, "").replace(/^0+/, "") || cleaned;
    };
    const existingDedupKeys = new Set(
      existingRegs.map((r) => digitsOf(String(r.idNumber || ""))).filter(Boolean)
    );
    const existingEmails = new Set(
      existingRegs.map((r) => String(r.email || "").trim().toLowerCase()).filter(Boolean)
    );
    const takenBibs = new Set(
      bibRegs.map((r) => r.bibNumber).filter((b): b is number => typeof b === "number")
    );

    // ── Correos y cédulas de este trozo → cargas por lotes (1 query c/u) ──
    const parsedRows: ParsedRow[] = [];
    const chunkKeys = new Set<string>();
    const chunkEmails = new Set<string>();
    for (const raw of rows) {
      const r = (raw ?? {}) as Record<string, unknown>;
      parsedRows.push({
        row: Number(r.row) || 0,
        firstName: String(r.firstName ?? "").trim(),
        lastName: String(r.lastName ?? "").trim(),
        idNumber: String(r.idNumber ?? "").trim(),
        documentType: String(r.documentType ?? "CEDULA") === "PASAPORTE" ? "PASAPORTE" : "CEDULA",
        email: normalizeEmailImport(String(r.email ?? "")),
        phone: String(r.phone ?? "").trim(),
        gender: String(r.gender ?? "") === "F" ? "F" : String(r.gender ?? "") === "M" ? "M" : "",
        genderRaw: String(r.genderRaw ?? "").trim(),
        dateOfBirth: String(r.dateOfBirth ?? "").trim(),
        distanceLabel: String(r.distanceLabel ?? "").trim(),
        distanceLabelRaw: String(r.distanceLabelRaw ?? r.distanceLabel ?? "").trim(),
        bibNumber: r.bibNumber === null || r.bibNumber === undefined ? null : Number(r.bibNumber) || null,
        category: String(r.category ?? "").trim(),
        shirtSize: String(r.shirtSize ?? "").trim().toUpperCase(),
        team: String(r.team ?? "").trim(),
        estado: String(r.estado ?? "").trim(),
        ciudad: String(r.ciudad ?? "").trim(),
      });
    }

    const emailsSet = new Set(parsedRows.map((r) => r.email).filter(Boolean));
    const cedulasSet = new Set(
      parsedRows
        .filter((r) => r.idNumber)
        .map((r) => normalizeCedulaImport(r.idNumber).value)
        .filter(Boolean)
    );
    const [usersByEmail, runnersByCedula] = await Promise.all([
      emailsSet.size > 0
        ? db.user.findMany({
            where: { email: { in: Array.from(emailsSet) } },
            select: {
              id: true,
              email: true,
              nombre: true,
              runnerId: true,
              blocked: true,
            },
          })
        : Promise.resolve([] as Array<{ id: string; email: string; nombre: string; runnerId: string | null; blocked: boolean }>),
      cedulasSet.size > 0
        ? db.runner.findMany({
            where: { cedula: { in: Array.from(cedulasSet) } },
            select: {
              id: true,
              cedula: true,
              nombres: true,
              apellidos: true,
              fechaNacimiento: true,
              email: true,
              telefono: true,
              estado: true,
              ciudad: true,
              team: true,
              tallaFranela: true,
            },
          })
        : Promise.resolve([] as Array<{ id: string; cedula: string; nombres: string; apellidos: string; fechaNacimiento: Date; email: string | null; telefono: string | null; estado: string | null; ciudad: string | null; team: string | null; tallaFranela: string | null }>),
    ]);
    const userByEmail = new Map(usersByEmail.map((u) => [u.email, u]));
    const runnerByCedula = new Map(runnersByCedula.map((r) => [r.cedula, r]));

    // Correlativo de dorsales: el siguiente libre desde el lote inicial
    let correlative = bibStart ?? 1;

    let inserted = 0;
    let skipped = 0;
    let accountsCreated = 0;
    let accountsLinked = 0;
    let bibWarnings = 0;
    const insertedIds: string[] = [];
    const results: Array<{ row: number; status: string; message: string }> = [];
    const skippedDetails: string[] = [];

    for (const row of parsedRows) {
      try {
        const messages: string[] = [];

        // ── Re-validación de obligatorios ──
        if (!row.firstName || !row.lastName || !row.idNumber) {
          skipped++;
          results.push({
            row: row.row,
            status: "error",
            message: "Falta nombre, apellido o cédula",
          });
          continue;
        }

        // ── Duplicados por cédula (normalizada: sin puntos ni espacios) ──
        const ced = normalizeCedulaImport(row.idNumber);
        const dedupKey = ced.value;
        if (
          chunkKeys.has(dedupKey) ||
          existingDedupKeys.has(dedupKey)
        ) {
          skipped++;
          results.push({
            row: row.row,
            status: "error",
            message: "Ya está inscrito en este evento (no se duplica)",
          });
          continue;
        }

        // ── Modalidad/distancia (MISMO emparejador tolerante que la vista
        // previa: mayúsculas/minúsculas, espacios, «10k» ≡ «CARRERA 10K») ──
        let distanceId: string | null = null;
        let distanceLabelResolved = "";
        if (row.distanceLabel) {
          const matched = matchDistanceLabel(row.distanceLabel, distanceLabels);
          if (matched) {
            distanceLabelResolved = matched; // etiqueta canónica del evento
            distanceId = distanceIdByLabel.get(matched.toLowerCase()) ?? null;
          }
        } else if (distances.length === 1) {
          distanceLabelResolved = distances[0].label;
          distanceId = distances[0].id;
        }

        // ── Categoría: especial del archivo → automática por edad ──
        const edad = calcularEdad(row.dateOfBirth, {
          eventDate: event.date,
          ageCalcMode: event.ageCalcMode,
        });
        const cat = resolverCategoria({
          categories: categoriesLite,
          age: edad,
          gender: row.gender,
          distanceId,
          specialText: row.category,
        });

        // ── Runner (perfil del atleta) — upsert ──
        const existingRunner = runnerByCedula.get(ced.value);
        let runnerId: string | null = null;
        if (existingRunner) {
          runnerId = existingRunner.id;
          await db.runner.update({
            where: { id: existingRunner.id },
            data: {
              nombres: row.firstName,
              apellidos: row.lastName,
              ...(row.dateOfBirth
                ? { fechaNacimiento: new Date(`${row.dateOfBirth}T12:00:00Z`) }
                : {}),
              ...(row.gender ? { genero: row.gender } : {}),
              ...(row.email ? { email: row.email } : {}),
              ...(row.phone ? { telefono: row.phone } : {}),
              ...(row.estado ? { estado: row.estado } : {}),
              ...(row.ciudad ? { ciudad: row.ciudad } : {}),
              ...(row.team ? { team: row.team } : {}),
              ...(row.shirtSize ? { tallaFranela: row.shirtSize } : {}),
            },
          });
        } else {
          const newRunner = await db.runner.create({
            data: {
              cedula: ced.value,
              documentType: ced.documentType,
              nombres: row.firstName,
              apellidos: row.lastName,
              fechaNacimiento: row.dateOfBirth
                ? new Date(`${row.dateOfBirth}T12:00:00Z`)
                : new Date("1990-01-01T12:00:00Z"),
              genero: row.gender || "M",
              email: row.email || null,
              telefono: row.phone || null,
              estado: row.estado || null,
              ciudad: row.ciudad || null,
              team: row.team || null,
              tallaFranela: row.shirtSize || null,
            },
          });
          runnerId = newRunner.id;
          runnerByCedula.set(ced.value, {
            id: newRunner.id,
            cedula: ced.value,
            nombres: row.firstName,
            apellidos: row.lastName,
            fechaNacimiento: new Date(`${row.dateOfBirth || "1990-01-01"}T12:00:00Z`),
            email: row.email || null,
            telefono: row.phone || null,
            estado: row.estado || null,
            ciudad: row.ciudad || null,
            team: row.team || null,
            tallaFranela: row.shirtSize || null,
          });
        }

        // ── Cuenta de usuario SIN CONTRASEÑA (Importado) ──
        let accountMessage = "";
        if (createUsers && row.email) {
          const existingUser = userByEmail.get(row.email);
          if (existingUser) {
            // NO duplicar: si la cuenta no tiene Runner vinculado, se vincula
            if (!existingUser.runnerId && runnerId) {
              try {
                await db.user.update({
                  where: { id: existingUser.id },
                  data: { runnerId },
                });
                existingUser.runnerId = runnerId;
                accountsLinked++;
                accountMessage = "cuenta existente vinculada al atleta";
              } catch {
                accountMessage = "cuenta existente (Runner ya vinculado a otra cuenta)";
              }
            } else {
              accountMessage = "cuenta existente (sin cambios)";
            }
          } else {
            // Crear cuenta Importada / Sin contraseña (passwordHash vacío =
            // nunca coincide en login; se activa con enlace de correo)
            try {
              const newUser = await db.user.create({
                data: {
                  email: row.email,
                  passwordHash: "", // SIN contraseña: la activa por enlace
                  nombre: `${row.firstName} ${row.lastName}`.trim(),
                  role: "user",
                  emailVerified: true,
                  runnerId: runnerId,
                },
                select: { id: true },
              });
              userByEmail.set(row.email, {
                id: newUser.id,
                email: row.email,
                nombre: `${row.firstName} ${row.lastName}`.trim(),
                runnerId: runnerId,
                blocked: false,
              });
              accountsCreated++;
              accountMessage = "cuenta nueva sin contraseña";
            } catch {
              accountMessage = "no se pudo crear la cuenta (correo usado)";
            }
          }
          if (accountMessage) messages.push(accountMessage);
        }

        // ── Dorsal: archivo → correlativo desde bibStart → MOTOR del panel ──
        // (1) el archivo respeta su columna Dorsal (validando colisiones);
        // (2) con «número inicial» configurado, correlativo desde ahí;
        // (3) SIN número inicial, el MISMO motor del panel (tramo correlativo
        //     de la categoría) — compatible con eventos que ya manejan lotes.
        let bibNumber: number | null = null;
        let needsEngineBib = false;
        if (row.bibNumber !== null && !takenBibs.has(row.bibNumber)) {
          bibNumber = row.bibNumber;
        } else {
          if (row.bibNumber !== null) {
            messages.push(`Dorsal ${row.bibNumber} ya ocupado — se asignó automático`);
          }
          if (bibStart !== null) {
            while (takenBibs.has(correlative)) correlative++;
            bibNumber = correlative;
            correlative++;
          } else {
            needsEngineBib = true; // se asigna tras crear la inscripción
          }
        }
        if (bibNumber !== null) takenBibs.add(bibNumber);

        // ── Inscripción CONFIRMADA (APPROVED) vinculada al lote ──
        const created = await db.registration.create({
          data: {
            eventId: event.id,
            firstName: row.firstName,
            lastName: row.lastName,
            idNumber: ced.value,
            documentType: ced.documentType,
            gender: row.gender,
            dateOfBirth: row.dateOfBirth,
            email: row.email,
            phone: row.phone,
            categoryId: cat.categoryId,
            // Snapshot de categoría: SOLO el texto del archivo cuando es una
            // categoría real compatible (o una etiqueta libre sin conflicto);
            // si el resolver DESCARTÓ el texto por género/edad incompatible
            // (specialRechazadaMotivo), el snapshot queda vacío — jamás se
            // guarda la categoría cruzada (ej. «JUVENIL (15-18) F» en un
            // Masculino de 13).
            category:
              cat.categoryName ||
              (cat.specialRechazadaMotivo ? "" : row.category),
            shirtSize: row.shirtSize,
            team: row.team,
            club: row.team,
            estado: row.estado,
            ciudad: row.ciudad,
            distanceId,
            distanceLabel: distanceLabelResolved,
            runnerId,
            bibNumber,
            totalAmount: 0,
            status: "APPROVED",
            waiverAccepted: true,
            importBatchId: batch.id,
            notificationStatus: row.email ? "PENDIENTE" : "SIN_CORREO",
            // Flujo 2 pasos: BORRADOR = dorsal asignado en revisión; el correo
            // sale SOLO con el botón explícito tras la aprobación por categoría.
            bibStatus: holdReview ? "BORRADOR" : "",
          },
        });
        insertedIds.push(created.id);

        // Motor del panel SIEMPRE (como el flujo de aprobación): para filas
        // SIN dorsal asigna el correlativo del lote de su categoría; para
        // filas CON dorsal (archivo o correlativo) RE-RESUELVE la caja física
        // por los cortes vigentes (bibBoxLabel) sin tocar el número.
        const assigned = await assignBibForRegistration(created.id);
        if (assigned.bibNumber != null) {
          takenBibs.add(assigned.bibNumber);
          if (needsEngineBib) {
            messages.push(`Dorsal ${assigned.bibNumber} (lote de categoría)`);
          }
        } else {
          bibWarnings++;
          messages.push(`Sin dorsal — ${assigned.reason || "sin lote disponible"}`);
        }

        existingDedupKeys.add(dedupKey);
        chunkKeys.add(dedupKey);
        if (row.email) existingEmails.add(row.email);
        inserted++;
        results.push({
          row: row.row,
          status: "ok",
          message: [
            cat.detalle,
            bibNumber !== null ? `Dorsal ${bibNumber}` : "",
            ...messages,
          ]
            .filter(Boolean)
            .join(" · "),
        });
      } catch (rowErr) {
        skipped++;
        console.error("[API importaciones apply] Fila omitida:", rowErr);
        results.push({
          row: row.row,
          status: "error",
          message: "Error al guardar la fila",
        });
        skippedDetails.push(`Fila ${row.row} (${row.firstName} ${row.lastName})`);
      }
    }

    // ── Contadores acumulados del lote ──
    await db.importBatch.update({
      where: { id: batch.id },
      data: {
        insertedRows: { increment: inserted },
        skippedRows: { increment: skipped },
      },
    });

    await registrarAccion({
      action: "lote_importado",
      entity: "ImportBatch",
      entityId: batch.id,
      eventId: batch.eventId,
      detail: {
        archivo: batch.filename || "",
        insertadas: inserted,
        omitidas: skipped,
        cuentasCreadas: accountsCreated,
        cuentasVinculadas: accountsLinked,
      },
    });

    return NextResponse.json({
      batchId: batch.id,
      chunkInserted: inserted,
      chunkSkipped: skipped,
      accountsCreated,
      accountsLinked,
      bibWarnings,
      insertedIds,
      results,
      skippedDetails: skippedDetails.slice(0, 10),
    });
  } catch (err) {
    console.error("[API importaciones apply] Error:", err);
    return NextResponse.json(
      { error: "Error al aplicar la importación" },
      { status: 500 }
    );
  }
}
