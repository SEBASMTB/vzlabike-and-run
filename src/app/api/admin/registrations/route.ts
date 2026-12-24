import { db } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { sortShirtSizeValues } from "@/lib/shirt-sizes";

export async function GET(request: NextRequest) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get("eventId");
    const status = searchParams.get("status");
    const search = searchParams.get("search");
    const categoryId = searchParams.get("categoryId");
    // FILTRO POR MODALIDAD (pestaña de distancia) + ORDEN (sincronizado con
    // las pestañas que el organizador crea/edita en el panel):
    // - distanceId: filtra inscripciones de ESA modalidad. La inscripción
    //   guarda distanceId propio (snapshot al inscribirse); para filas legacy
    //   sin distanceId, su distanceLabel congelado también coincide.
    // - sort=modalidad: ordena por la modalidad (A-Z) y luego por fecha.
    const distanceId = searchParams.get("distanceId");
    const sort = searchParams.get("sort");
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "10");
    const offset = (page - 1) * limit;

    // Build SQL query string directly (no parameterized queries to avoid adapter issues)
    let whereParts: string[] = ["1=1"];

    if (eventId) {
      whereParts.push(`r.eventId = '${eventId.replace(/'/g, "''")}'`);
    }

    if (categoryId && categoryId !== "all") {
      whereParts.push(`r.categoryId = '${categoryId.replace(/'/g, "''")}'`);
    }

    if (distanceId && distanceId !== "all") {
      const did = distanceId.replace(/'/g, "''");
      const dlabel = searchParams.get("distanceLabel") || "";
      const lbl = dlabel.replace(/'/g, "''");
      whereParts.push(
        lbl
          ? `(r.distanceId = '${did}' OR (r.distanceId IS NULL AND r.distanceLabel = '${lbl}'))`
          : `r.distanceId = '${did}'`
      );
    }

    if (status && status !== "todos" && status !== "all") {
      whereParts.push(`LOWER(r.status) = LOWER('${status.replace(/'/g, "''")}')`);
    }

    if (search) {
      const term = search.trim().replace(/'/g, "''");
      whereParts.push(`(r.firstName LIKE '%${term}%' OR r.lastName LIKE '%${term}%' OR r.idNumber LIKE '%${term}%' OR r.email LIKE '%${term}%' OR CAST(r.bibNumber AS TEXT) LIKE '%${term}%')`);
    }

    // ── FILTRO POR TALLA de franela/prenda del evento ──
    // Coincidencia EXACTA del valor guardado (también con tallas legadas
    // SS/XXL/XXXL de inscripciones antiguas — nunca se reescriben en BD).
    // El valor "__sin_talla__" filtra filas SIN talla ("" / NULL).
    // Los conteos por talla se calculan ANTES de aplicar este filtro (con
    // el resto de filtros activos) para poblar el selector del panel.
    const shirtSizeFilter = searchParams.get("shirtSize");
    if (shirtSizeFilter) {
      if (shirtSizeFilter === "__sin_talla__") {
        whereParts.push(`COALESCE(r.shirtSize, '') = ''`);
      } else {
        const talla = shirtSizeFilter.trim().replace(/'/g, "''");
        whereParts.push(`r.shirtSize = '${talla}'`);
      }
    }

    // FILTRO por estado del correo de confirmación masiva (lotes de 50):
    // pendiente-envio | enviado | error | sin-correo
    const notificationStatus = searchParams.get("notificationStatus");
    if (notificationStatus && notificationStatus !== "all") {
      const map: Record<string, string> = {
        "pendiente-envio": "PENDIENTE",
        enviado: "ENVIADO",
        error: "ERROR",
        "sin-correo": "SIN_CORREO",
      };
      const val = map[notificationStatus];
      if (val) {
        if (val === "ERROR") {
          whereParts.push(`UPPER(r.notificationStatus) = 'ERROR'`);
        } else {
          whereParts.push(`UPPER(r.notificationStatus) = '${val}'`);
        }
      }
    }

    const whereClause = whereParts.join(" AND ");

    // Orden: por defecto el histórico (más recientes primero); sort=modalidad
    // agrupa por la pestaña/distancia congelada de cada inscripción (A-Z).
    const orderClause =
      sort === "modalidad"
        ? `ORDER BY r.distanceLabel COLLATE NOCASE ASC, r.createdAt DESC`
        : `ORDER BY r.createdAt DESC`;

    // Get registrations
    const rows = await db.$queryRawUnsafe(
      `SELECT r.id, r.firstName, r.lastName, r.email, r.phone, r.idNumber,
              r.gender, r.dateOfBirth, r.shirtSize, r.status, r.createdAt,
              r.paymentMethod, r.paymentRef, r.paymentBank, r.totalAmount, r.bibNumber,
              r.bibBoxLabel, r.rejectReason, r.paymentProofUrl, r.proofArchived, r.waiverAccepted,
              r.eventId, r.categoryId, r.runnerId,
              r.team, r.club, r.ciudad, r.estado, r.hasShirt,
              r.emergencyContact, r.emergencyPhone,
              r.emergName, r.emergPhone, r.emergRelation,
              r.discapacidad,
              r.distanceId, r.distanceLabel,
              r.notificationStatus, r.notificationSentAt, r.notificationError,
              e.title as eventTitle, e.date as eventDate,
              e.slug as eventSlug, e.location as eventLocation,
              c.name as categoryName
       FROM Registration r
       LEFT JOIN Event e ON r.eventId = e.id
       LEFT JOIN Category c ON r.categoryId = c.id
       WHERE ${whereClause}
       ${orderClause}
       LIMIT ${limit} OFFSET ${offset}`
    ) as any[];

    // Normalizar a la forma que consume el panel (objetos runner/category/event)
    // a partir de los campos planos/legacy de la tabla Registration.
    const registrations = rows.map((r) => ({
      ...r,
      event: r.eventTitle
        ? {
            id: r.eventId,
            title: r.eventTitle,
            date: r.eventDate,
            slug: r.eventSlug || null,
            location: r.eventLocation || null,
          }
        : null,
      category: r.categoryName
        ? { id: r.categoryId, name: r.categoryName }
        : null,
      runner: r.idNumber
        ? {
            id: r.runnerId || "",
            cedula: r.idNumber,
            nombres: r.firstName,
            apellidos: r.lastName,
            fechaNacimiento: r.dateOfBirth,
            genero: r.gender,
            email: r.email,
            telefono: r.phone,
            estado: r.estado,
            ciudad: r.ciudad,
            team: r.team || r.club || null,
            contactoEmergenciaNombre:
              r.emergencyContact || r.emergName || null,
            contactoEmergenciaTelefono:
              r.emergencyPhone || r.emergPhone || null,
            contactoEmergenciaParentesco: r.emergRelation || null,
          }
        : null,
    }));

    // Get total count
    const countResult = await db.$queryRawUnsafe(
      `SELECT COUNT(*) as count FROM Registration r WHERE ${whereClause}`
    ) as any[];

    const total = Number(countResult[0]?.count || 0);

    // ── CONTEOS POR TALLA (para el selector del panel): agrupamiento con
    // los filtros activos EXCEPTO la talla — el número junto a cada talla
    // refleja cuántas inscripciones vería el organizador al elegirla.
    // Solo con evento seleccionado: sin evento los conteos mezclan eventos
    // con catálogos distintos y confundirían más de lo que ayudan.
    let tallaCounts: Array<{ talla: string; count: number }> = [];
    if (eventId) {
      try {
        const baseParts = whereParts.filter(
          (p) => !p.startsWith(`r.shirtSize =`) && !p.startsWith(`COALESCE(r.shirtSize`)
        );
        const countRows = await db.$queryRawUnsafe(
          `SELECT COALESCE(r.shirtSize, '') AS talla, COUNT(*) AS n
           FROM Registration r
           WHERE ${baseParts.join(" AND ")}
           GROUP BY COALESCE(r.shirtSize, '')`
        ) as any[];
        tallaCounts = countRows
          .map((row) => ({ talla: String(row.talla || ""), count: Number(row.n || 0) }))
          .filter((row) => row.talla !== "");
        // Orden canónico del catálogo (maestro → legado → desconocidas)
        tallaCounts.sort(
          (a, b) =>
            sortShirtSizeValues([a.talla, b.talla]).indexOf(a.talla) -
            sortShirtSizeValues([a.talla, b.talla]).indexOf(b.talla)
        );
      } catch {
        tallaCounts = []; // nunca rompe la lista principal por los conteos
      }
    }

    // ── CONTEOS DEL CORREO DE CONFIRMACIÓN (indicador del panel):
    // Enviados / Fallidos / Pendientes / Sin correo del evento seleccionado,
    // calculados server-side con TODOS los filtros activos EXCEPTO el
    // filtro de correo — al pulsar un chip se ve exactamente lo que dice
    // el número. Sin evento seleccionado no se muestran (mezclaría eventos).
    let notificationCounts: {
      enviados: number;
      fallidos: number;
      pendientes: number;
      sinCorreo: number;
    } | null = null;
    if (eventId) {
      try {
        const baseParts = whereParts.filter(
          (p) => !p.startsWith(`UPPER(r.notificationStatus)`)
        );
        const notifRows = await db.$queryRawUnsafe(
          `SELECT UPPER(COALESCE(r.notificationStatus, 'PENDIENTE')) AS st, COUNT(*) AS n
           FROM Registration r
           WHERE ${baseParts.join(" AND ")}
           GROUP BY UPPER(COALESCE(r.notificationStatus, 'PENDIENTE'))`
        ) as any[];
        const get = (st: string) =>
          Number(notifRows.find((row) => row.st === st)?.n || 0);
        notificationCounts = {
          enviados: get("ENVIADO"),
          fallidos: get("ERROR"),
          pendientes: get("PENDIENTE"),
          sinCorreo: get("SIN_CORREO"),
        };
      } catch {
        notificationCounts = null; // nunca rompe la lista principal
      }
    }

    return NextResponse.json({
      registrations,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      tallaCounts,
      notificationCounts,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Error al obtener inscripciones", detail: String(error).substring(0, 300) },
      { status: 500 }
    );
  }
}
