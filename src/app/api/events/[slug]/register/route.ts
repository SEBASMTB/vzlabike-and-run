import { db } from "@/lib/db";
import { NextRequest, NextResponse, after } from "next/server";
import { sendPreRegistrationEmail, sendOrganizerNotificationEmail } from "@/lib/email";
import { evaluateRegistrationWindow } from "@/lib/registration-window";
import { calculateAge, edadTexto, parseEventCategories, validateMTBCategory, validateGenericCategory, getCategoriesForSport, parseDateDDMMYYYY, rangoEdadDesdeCategorias, tipoCategoriaEspecialMTB, validarReglaAlternativaMTB, type CategoryOption } from "@/lib/categories";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { verifyTurnstile, turnstileErrorResponse } from "@/lib/turnstile";
import { shirtSizeValuesForEvent } from "@/lib/shirt-sizes";
import {
  normalizePaymentRef,
  parsePaymentMethodsEnabled,
} from "@/lib/payment-accounts";
import { requireUser, getSessionUser } from "@/lib/user-auth";
import { guardarComprobante } from "@/lib/comprobante-storage";
import {
  finalizeDocument,
  cedulaVariants,
  cedulaCandidatosNormalizados,
  sqlNormalizarCedula,
} from "@/lib/cedula";
import { composeReglamentoEvento } from "@/lib/reglamento-documento";
import { computeTakenByDistance } from "@/lib/distances";
import { isManualSoldOut, quotaWhere, QUOTA_ACTIVE_STATUSES } from "@/lib/quotas";
import { sortCategoriesByLotPriority, modalityTokens } from "@/lib/bib-lots";
import { computeRegistrationAmounts } from "@/lib/bcv";
import {
  DISCAPACIDAD_CATEGORY_NAME,
  discapacidadRejectionMessage,
  isDiscapacidadCategory,
  pickDiscapacidadCategory,
} from "@/lib/discapacidad";

/**
 * POST /api/events/[slug]/register
 *
 * Persistencia real en base de datos (Prisma + Turso):
 *   1. Valida y normaliza la fecha de nacimiento (DD/MM/YYYY o ISO).
 *   2. Upsert del Runner por cédula (registro único del atleta).
 *   3. Crea la Registration vinculada a Event + Runner + Category
 *      con snapshot completo: ubicación, contacto de emergencia,
 *      montos USD/Bs y tasa BCV congelados.
 *   4. El DORSAL NO se asigna aquí — se asigna de forma atómica al
 *      APROBAR la inscripción (primer número libre del lote de su
 *      categoría), para no quemar dorsales en PENDING/REJECTED.
 *   5. La referencia de pago debe ser única por evento.
 *   6. Si la referencia coincide con un pago sin ficha del evento
 *      (bandeja de conciliación), lo marca MATCHED para aprobación
 *      de un clic en /admin.
 *   7. DISCAPACIDAD (Task B): si el corredor declara discapacidad, la
 *      inscripción va a la categoría Discapacidad de SU pestaña (que debe
 *      tenerla habilitada); la fecha de nacimiento y la edad reales se
 *      conservan y Registration.discapacidad queda en true.
 */

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    // Rate limit: 5 registrations per 60s per IP
    const limit = rateLimit(request, RATE_LIMITS.register);
    if (!limit.success) {
      return NextResponse.json(
        { error: "Demasiadas solicitudes. Intenta de nuevo en unos segundos." },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfter) },
        }
      );
    }

    // SESIÓN OBLIGATORIA (server-side): el wizard solo se abre con sesión
    // (gate de la página), así que aquí se refuerza contra bots que intenten
    // inscribirse llamando a la API directamente.
    const authError = await requireUser(request);
    if (authError) return authError;
    // Sesión resuelta (requireUser garantizó que existe): se usa para
    // vincular la ficha del atleta (User.runnerId) cuando el corredor
    // inscribe "Para mí" con el correo de su propia cuenta.
    const session = await getSessionUser(request);

    // Limit request body size. El comprobante viaja como base64 dentro del
    // JSON; el cliente ya comprime imágenes (máx 1600px) y topea PDFs en 3MB.
    // Techo serverless Vercel ~4.5MB → guard en 4MB.
    const contentLength = request.headers.get("content-length");
    if (contentLength && parseInt(contentLength) > 4_000_000) {
      return NextResponse.json(
        { error: "La solicitud es demasiado grande" },
        { status: 413 }
      );
    }

    const { slug } = await params;
    const body = await request.json();

    // ── Verificación humana OBLIGATORIA (Cloudflare Turnstile) ──
    // El wizard entrega el token (widget del Paso 3); el servidor lo valida
    // contra siteverify antes de tocar la BD. Fail-closed: sin token válido
    // la inscripción se rechaza con 400.
    const turnstile = await verifyTurnstile(request, body?.captchaToken);
    if (!turnstile.ok) {
      return turnstileErrorResponse(turnstile);
    }

    const {
      firstName,
      lastName,
      email,
      phone,
      idNumber,
      gender,
      dateOfBirth,
      shirtSize,
      jerseySize,
      category,
      // ID de la fila de categoría que el wizard ya resolvió dentro de SU
      // pestaña (filas reales — nunca sintéticas __…). El servidor lo valida
      // antes de enlazar (mismo evento y pestaña compatible).
      categoryId: categoryIdHint,
      team,
      emergencyContact,
      emergencyPhone,
      emergRelation,
      estado,
      ciudad,
      // Tipo de documento (CEDULA | PASAPORTE) y país de residencia
      documentType,
      pais,
      paymentMethod,
      paymentRef,
      // Banco EMISOR del Pago Móvil (desde qué banco pagó)
      paymentBank,
      paymentProof,
      waiverAccepted,
      // Aceptación del REGLAMENTO GENERAL DE COMPETENCIA del evento (check
      // obligatorio del Paso 3). El servidor EXIGE la aceptación y guarda el
      // snapshot de auditoría (versión + texto íntegro) en la inscripción.
      reglamentoAccepted,
      mtbProfile,
      totalAmount,
      bcvRate,
      totalBs,
      registrationType,
      distanceId,
      discapacidad,
    } = body;

    // `category` es obligatorio salvo cuando el corredor declara discapacidad
    // (Task B): en ese caso el servidor resuelve la categoría Discapacidad de
    // la pestaña y no depende del nombre que envíe el cliente.
    if (!firstName || !lastName || !email || !phone || !idNumber || !gender || !dateOfBirth || (!category && discapacidad !== true)) {
      return NextResponse.json(
        { error: "Faltan campos requeridos" },
        { status: 400 }
      );
    }

    // ── Validación server-side de la fecha de nacimiento (anti-basura) ──
    // Acepta DD/MM/YYYY (wizard) o YYYY-MM-DD; rechaza fechas futuras aquí,
    // y el PISO/TECHO de edad se valida MÁS ABAJO con el rango DINÁMICO de
    // las categorías del evento configuradas en el panel (carrera infantil
    // desde 4 o 6 años, carrera 15+, etc.) — nada de valores quemados.
    const dobParsed = dateOfBirth.includes("/")
      ? parseDateDDMMYYYY(dateOfBirth)
      : /^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)
        ? (() => {
            const [y, m, d] = dateOfBirth.split("-").map(Number);
            return new Date(y, m - 1, d);
          })()
        : null;
    if (!dobParsed || isNaN(dobParsed.getTime())) {
      return NextResponse.json(
        { error: "Fecha de nacimiento inválida. Formato esperado: DD/MM/YYYY" },
        { status: 400 }
      );
    }
    const now = new Date();
    let ageToday = now.getFullYear() - dobParsed.getFullYear();
    const mDiff = now.getMonth() - dobParsed.getMonth();
    if (mDiff < 0 || (mDiff === 0 && now.getDate() < dobParsed.getDate())) ageToday--;
    if (ageToday < 0) {
      return NextResponse.json(
        { error: "La fecha de nacimiento no puede ser futura. Verifica el año." },
        { status: 400 }
      );
    }
    // (El piso de edad legado 5/techo 100 se aplica MÁS ABAJO, tras cargar
    // el evento y sus categorías: si el organizador configuró una carrera
    // infantil o 15+, el rango de SUS categorías manda sobre el legado.)

    if (!paymentMethod) {
      return NextResponse.json(
        { error: "Selecciona un método de pago" },
        { status: 400 }
      );
    }

    if (!waiverAccepted) {
      return NextResponse.json(
        { error: "Debes aceptar la liberación de responsabilidad" },
        { status: 400 }
      );
    }

    if (!reglamentoAccepted) {
      return NextResponse.json(
        { error: "Debes aceptar el Reglamento General de Competencia del evento" },
        { status: 400 }
      );
    }

    // Check event exists by slug
    const event = await db.event.findUnique({ where: { slug } });
    if (!event) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    // ── BORRADOR (clonación de eventos): published = 0 → sin inscripciones ──
    // El clon nace inactivo; aunque alguien conociera su slug y armara la
    // petición a mano, el registro responde 404 (mismo tratamiento que un
    // evento inexistente). Al activarlo con el switch «Activo» del panel,
    // la inscripción funciona con normalidad.
    if (!event.published) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    // ── EDAD DE COMPETENCIA bajo la regla del evento (ageCalcMode) ──
    // 'calendar_year' (default, normativa general): año del evento − año de
    // nacimiento — la edad que el participante cumple durante el año de la
    // carrera hasta el 31 de diciembre. 'event_day': edad exacta al día del
    // evento. Es LA MISMA regla que aplica el formulario público: rige la
    // validación de categorías y el bloqueo por edad mínima en TODO evento.
    const competitionAge = calculateAge(
      dateOfBirth,
      event.date.toISOString(),
      event.ageCalcMode || "calendar_year"
    );

    // ── EDAD MÍNIMA DINÁMICA desde las CATEGORÍAS DEL EVENTO (panel admin) ──
    // Fuente única de verdad: las filas de categoría del organizador
    // (minAge/maxAge por fila). Si creó una carrera infantil (4+, 6+) o solo
    // para mayores de 15/18, el servidor se adapta SOLO — igual que el
    // formulario público, que deriva el MISMO rango de /categories. Sin
    // categorías configuradas se conserva el piso LEGADO de 5 años
    // (compatibilidad con eventos antiguos sin configuración). El techo
    // >100 queda como anti-error tipográfico.
    let edadMinimaEvento = 5;
    try {
      const filasEvento = await db.category.findMany({
        where: { eventId: event.id },
        select: { minAge: true, maxAge: true },
      });
      const rango = rangoEdadDesdeCategorias(filasEvento);
      if (rango.hasCats) edadMinimaEvento = rango.minAge;
    } catch {
      // Categorías no legibles → piso legado (no bloquea por falla técnica)
    }
    if (competitionAge < edadMinimaEvento) {
      return NextResponse.json(
        {
          error: `La edad de competencia (${edadTexto(competitionAge)}) no alcanza la edad mínima del evento (${edadTexto(edadMinimaEvento)}), configurada en sus categorías. No se completó la inscripción.`,
        },
        { status: 400 }
      );
    }
    if (ageToday > 100) {
      return NextResponse.json(
        { error: "Fecha de nacimiento no válida. Verifica el año." },
        { status: 400 }
      );
    }

    // ── Métodos y pasarelas habilitados por el organizador (sección 3) ──
    // El filtro que ve el formulario público se refuerza AQUÍ server-side:
    // si el evento tiene una selección explícita y el método enviado no está
    // en ella (página vieja abierta durante un cambio del panel, o petición
    // armada a mano), el registro se rechaza. Selección vacía ("", eventos
    // legados) = catálogo completo — exactamente el mismo criterio de la UI.
    {
      const enabledMethods = parsePaymentMethodsEnabled(
        event.paymentMethodsEnabled
      );
      if (
        enabledMethods.length > 0 &&
        !enabledMethods.includes(String(paymentMethod))
      ) {
        return NextResponse.json(
          {
            error:
              "El método de pago seleccionado no está disponible para este evento",
          },
          { status: 400 }
        );
      }
    }

    // ── Tallas de franela/prenda habilitadas POR EVENTO (Módulo 6 · Kit) ──
    // El formulario público muestra SOLO las tallas habilitadas; aquí se
    // refuerza server-side (petición armada a mano / página vieja abierta
    // durante un cambio del panel). Evento legado sin configuración →
    // fallback clásico (franela XS–XXL, maillot XS–3XL) — el mismo criterio
    // de la UI. Solo se valida con la prenda activa y talla enviada: una
    // talla vacía sigue la regla incluida/opcional de siempre.
    {
      const garmentActive = !!event.includesJersey || !!event.hasShirt;
      if (garmentActive && shirtSize) {
        const allowedSizes = shirtSizeValuesForEvent(
          event,
          !!event.includesJersey
        );
        if (!allowedSizes.includes(String(shirtSize).trim().toUpperCase())) {
          return NextResponse.json(
            {
              error: `La talla «${shirtSize}» no está disponible para este evento. Tallas habilitadas: ${allowedSizes.join(", ")}`,
            },
            { status: 400 }
          );
        }
      }
    }

    // ── Ventana de inscripción (autoprogramación, hora America/Caracas) ──
    // Server-side: aunque la UI publique avisos, aquí se refuerza. Sin fechas
    // configuradas la inscripción queda abierta (compatibilidad); el admin
    // puede forzar la apertura con registrationForceOpen desde el panel.
    const windowInfo = evaluateRegistrationWindow(event);
    if (!windowInfo.isOpen) {
      return NextResponse.json(
        {
          error:
            windowInfo.message ||
            "Las inscripciones no están abiertas para este evento",
        },
        { status: 403 }
      );
    }

    // ── Interruptor MANUAL «Cupos agotados» del organizador ──
    // El admin puede cerrar la inscripción de una vez (con la imagen de aviso
    // configurada) sin esperar a que el conteo llegue al tope.
    if (isManualSoldOut((event as { soldOutManual?: boolean | number }).soldOutManual)) {
      return NextResponse.json(
        { error: "CUPOS AGOTADOS — la inscripción de este evento está cerrada." },
        { status: 403 }
      );
    }

    // Check registration count — CUPO REAL: solo cuentan las inscripciones
    // APPROVED + PENDING (en revisión). Las REJECTED liberan cupo de
    // inmediato (rechazar libera; nunca sobreventa ni bloqueo fantasma).
    const regCount = await db.registration.count({ where: quotaWhere(event.id) });
    if (regCount + 1 > event.maxParticipants) {
      return NextResponse.json(
        { error: "CUPOS AGOTADOS — El evento ha alcanzado el máximo de participantes" },
        { status: 400 }
      );
    }

    // ── Distancia elegida (módulo de distancias, pestañas 1–42 km / recreativa) ──
    // Si el evento tiene pestañas configuradas, la inscripción apunta a UNA:
    // se valida que exista y esté ACTIVA, y se verifica el cupo PROPIO de esa
    // distancia (además del cupo global del evento). Sin pestañas → modo
    // clásico, todo sigue igual (compatibilidad total).
    interface DistRow {
      id: string;
      label: string;
      maxParticipants: number;
      active: boolean;
      price: number;
      currency: string; // '' = hereda la moneda del evento
      discapacidadEnabled: boolean; // Categoría Discapacidad habilitada en esta pestaña
    }
    let distRows: DistRow[] = [];
    try {
      distRows = await db.eventDistance.findMany({
        where: { eventId: event.id },
        select: {
          id: true,
          label: true,
          maxParticipants: true,
          active: true,
          price: true,
          currency: true,
          discapacidadEnabled: true,
        },
      });
    } catch {
      distRows = [];
    }

    /** Verifica el cupo propio de una distancia (fail-fast, mensaje claro) */
    const assertDistanceHasSlots = async (
      d: { id: string; label: string; maxParticipants: number },
      spotsNeeded = 1
    ): Promise<NextResponse | null> => {
      if (!d.maxParticipants || d.maxParticipants <= 0) return null; // sin límite propio
      try {
        const [catRows, regs] = await Promise.all([
          db.category.findMany({
            where: { eventId: event.id },
            select: { id: true, distanceId: true },
          }),
          db.registration.findMany({
            where: {
              eventId: event.id,
              // Cupo REAL de la distancia: solo APPROVED + PENDING (las
              // rechazadas ya liberaron su cupo)
              status: { in: QUOTA_ACTIVE_STATUSES },
            },
            select: { distanceId: true, categoryId: true },
          }),
        ]);
        const taken =
          computeTakenByDistance(
            regs,
            catRows,
            distRows.map((x) => x.id)
          ).get(d.id) || 0;
        if (taken + spotsNeeded > d.maxParticipants) {
          return NextResponse.json(
            {
              error: `CUPOS AGOTADOS — La distancia "${d.label}" está llena (cupo completo: ${d.maxParticipants}). Elige otra distancia disponible.`,
            },
            { status: 400 }
          );
        }
      } catch {
        // Si el conteo falla no bloqueamos: el cupo global sigue aplicando
      }
      return null;
    };

    let chosenDistance: {
      id: string;
      label: string;
      price: number;
      currency: string;
      discapacidadEnabled: boolean;
    } | null = null;
    const wantedDistanceId = typeof distanceId === "string" ? distanceId : "";
    if (wantedDistanceId) {
      const match = distRows.find((d) => d.id === wantedDistanceId);
      if (!match) {
        return NextResponse.json(
          { error: "La distancia seleccionada no existe para este evento" },
          { status: 400 }
        );
      }
      if (!match.active) {
        return NextResponse.json(
          { error: `La distancia "${match.label}" no está disponible` },
          { status: 400 }
        );
      }
      chosenDistance = {
        id: match.id,
        label: match.label,
        price: match.price,
        currency: match.currency,
        discapacidadEnabled: match.discapacidadEnabled === true,
      };
      const blocked = await assertDistanceHasSlots(match);
      if (blocked) return blocked;
    }

    // ── Discapacidad (Task B): la casilla solo es válida en una distancia
    // que tenga la categoría habilitada. Se refuerza server-side aunque la UI
    // pública nunca la muestre en otras distancias.
    const wantsDiscapacidad = discapacidad === true;
    if (wantsDiscapacidad) {
      const rejected = discapacidadRejectionMessage(chosenDistance, discapacidad);
      if (rejected) {
        return NextResponse.json({ error: rejected }, { status: 400 });
      }
    }

    // Check duplicate idNumber (cédula) for the same event — comparación
    // NORMALIZADA en SQL: se limpia el valor guardado (mayúsculas, sin
    // espacios/puntos/guiones) y se compara contra los candidatos del
    // documento escrito («V-17.234.567» guardado ≡ «17234567» escrito ≡
    // «V17234567» canónico — un formato histórico jamás se escapa). Es la
    // MISMA comparación que usa la validación temprana del wizard
    // (/check-cedula): una sola definición de «duplicado» en todo el sistema.
    const candidatos = cedulaCandidatosNormalizados(idNumber || "");
    let existingReg: unknown | null = null;
    if (candidatos.length) {
      const placeholders = candidatos.map(() => "?").join(", ");
      const rows = (await db.$queryRawUnsafe(
        `SELECT r.id FROM Registration r
          WHERE r.eventId = ?
            AND ${sqlNormalizarCedula("r.idNumber")} IN (${placeholders})
          LIMIT 1`,
        event.id,
        ...candidatos
      )) as Array<{ id: string }>;
      existingReg = rows[0] || null;
    }
    if (existingReg) {
      return NextResponse.json(
        { error: "Ya existe una inscripción con esta cédula de identidad para este evento" },
        { status: 400 }
      );
    }

    // ── Referencia de pago única por evento ──
    // Cada inscripción exige su propio número de referencia; si alguien
    // reutiliza una referencia ya registrada en este evento se rechaza.
    const refNorm = normalizePaymentRef(paymentRef || "");
    if (refNorm) {
      const regs = await db.registration.findMany({
        where: { eventId: event.id },
        select: { paymentRef: true },
      });
      const dup = regs.find(
        (r) => r.paymentRef && normalizePaymentRef(r.paymentRef) === refNorm
      );
      if (dup) {
        return NextResponse.json(
          { error: "Esta referencia de pago ya fue registrada en este evento. Cada inscripción debe tener su propia referencia." },
          { status: 400 }
        );
      }
    }

    // MTB category validation (always validate for MTB events)
    // - Categorías legacy JSON → reglas MTB (Élite, 100 Kilos, Recreativo)
    // - Categorías en BD o estándar del deporte → validación genérica edad/género
    // EXCEPCIÓN: si la distancia elegida NO tiene categorías propias
    // (recreativa sin categorías), el nombre no se valida contra el catálogo.
    let skipCategoryValidation = false;
    if (chosenDistance) {
      try {
        const ownCats = await db.category.count({
          where: { eventId: event.id, distanceId: chosenDistance.id },
        });
        if (ownCats === 0) skipCategoryValidation = true;
      } catch {
        skipCategoryValidation = false;
      }
    }
    if (event.sportType === "mtb" && !skipCategoryValidation && !wantsDiscapacidad) {
      const age = competitionAge;
      const legacyCats: CategoryOption[] = parseEventCategories(event.categories, "mtb");

      let validation: { valid: boolean; error?: string };
      if (legacyCats.length > 0) {
        validation = validateMTBCategory(category, age, legacyCats, gender, mtbProfile);
      } else {
        // CATEGORÍAS ALTERNATIVAS (La Ruta de la Campaña Admirable): si el
        // nombre elegido es una categoría especial (Recreativo / 100 kg /
        // E-bike / Organismos de Seguridad), manda la REGLA DE NEGOCIO —
        // la misma que usa el wizard para mostrar «Otras categorías
        // disponibles para ti» (Recreativo M ≥25 · 100 kg M · E-bike SOLO
        // M · Seguridad M y F). El rango de edad de la fila NO rechaza:
        // son categorías auto-declaradas y el organizador suele
        // configurarlas con rangos informativos.
        const tipoEspecial = tipoCategoriaEspecialMTB(category);
        if (tipoEspecial) {
          let servedCats: CategoryOption[];
          try {
            const dbCats = await db.category.findMany({ where: { eventId: event.id } });
            servedCats = dbCats.length > 0
              ? dbCats.map((c) => ({
                  value: c.name,
                  label: c.name,
                  minAge: c.minAge,
                  maxAge: c.maxAge,
                  gender: c.gender === "M" || c.gender === "F" ? c.gender : undefined,
                }))
              : getCategoriesForSport("mtb");
          } catch {
            servedCats = getCategoriesForSport("mtb");
          }
          const row = servedCats.find(
            (c) => c.value === category || c.label === category
          );
          const regla = validarReglaAlternativaMTB(
            tipoEspecial,
            age,
            gender,
            row?.gender,
            row?.minAge,
            row?.maxAge
          );
          validation = regla.ok
            ? { valid: true }
            : { valid: false, error: regla.error };
        } else {
        let servedCats: CategoryOption[];
        try {
          const dbCats = await db.category.findMany({ where: { eventId: event.id } });
          servedCats = dbCats.length > 0
            ? dbCats.map((c) => ({
                value: c.name,
                label: c.name,
                minAge: c.minAge,
                maxAge: c.maxAge,
                gender: c.gender === "M" || c.gender === "F" ? c.gender : undefined,
              }))
            : getCategoriesForSport("mtb");
        } catch {
          servedCats = getCategoriesForSport("mtb");
        }
        validation = validateGenericCategory(category, age, servedCats, gender);
        }
      }
      if (!validation.valid) {
        return NextResponse.json(
          { error: validation.error || "Categoría no válida para tu edad o género" },
          { status: 400 }
        );
      }
    }

    // Resolver categoryId real en BD por nombre de categoría (si existe).
    // Con pestañas de distancia: si se eligió una, la categoría debe ser de
    // ESA pestaña (permite la misma categoría en dos distancias distintas);
    // si no se eligió y la categoría pertenece a una, esa es la distancia.
    let categoryId: string | null = null;
    // Nombre final de la categoría (snapshot de texto en la inscripción)
    let categoryName = String(category || "");
    if (wantsDiscapacidad && chosenDistance) {
      // ── Discapacidad: categoría Discapacidad de ESTA pestaña ──
      // Preferencia: la que venga por nombre si es Discapacidad de la pestaña
      // (variantes M/F); si no, género exacto > mixto. Si el organizador
      // eliminó la fila, la inscripción NO se bloquea: queda marcada como
      // Discapacidad (categoryId null) para que el admin la reasigne.
      try {
        // Tolerante: filas legacy sin el marcador (ej. «15 - 99 SILLA» de
        // Divina Pastora) cuentan por su nombre — la consulta trae TODAS las
        // filas de la pestaña y el filtro central decide cuáles son Discapacidad
        const ownAll = await db.category.findMany({
          where: { eventId: event.id, distanceId: chosenDistance.id },
        });
        const own = ownAll.filter((c) => isDiscapacidadCategory(c));
        // 1. La fila EXACTA del wizard (categoryId): dos variantes con el
        //    mismo nombre recortado («15 - 99 SILLA» M y «15 - 99 SILLA » F)
        //    colisionan por nombre — el ID del hint manda si es Discapacidad.
        // 2. Por nombre (clientes antiguos). 3. Por género del corredor.
        const hintRow =
          typeof categoryIdHint === "string" && categoryIdHint
            ? own.find((c) => c.id === categoryIdHint)
            : undefined;
        const byName = categoryName
          ? own.find((c) => c.name.trim().toUpperCase() === categoryName.trim().toUpperCase())
          : undefined;
        const picked =
          (hintRow && isDiscapacidadCategory(hintRow) ? hintRow : undefined) ??
          byName ??
          pickDiscapacidadCategory(own, String(gender || ""));
        if (picked) {
          categoryId = picked.id;
          categoryName = picked.name;
        } else {
          categoryName = DISCAPACIDAD_CATEGORY_NAME;
        }
      } catch {
        categoryId = null;
        categoryName = DISCAPACIDAD_CATEGORY_NAME;
      }
    } else {
      try {
        const base = { eventId: event.id, name: categoryName };
        const match = chosenDistance
          ? await db.category.findFirst({ where: { ...base, distanceId: chosenDistance.id } })
          : await db.category.findFirst({ where: base });
        if (!chosenDistance && match?.distanceId) {
          const d = distRows.find((x) => x.id === match.distanceId);
          if (d && d.active) {
            chosenDistance = {
              id: d.id,
              label: d.label,
              price: d.price,
              currency: d.currency,
              discapacidadEnabled: d.discapacidadEnabled === true,
            };
            const blocked = await assertDistanceHasSlots(d);
            if (blocked) return blocked;
          }
        }
        categoryId = match?.id ?? null;

        // ── Resolución GARANTIZADA de la categoría real ──
        // El nombre puede no matchear (categoría sintética del wizard —
        // pestaña sin fila para ese caso —, fila renombrada, nombre vacío).
        // La categoría NUNCA se deja vacía ni se fuerza a las categorías
        // por-edad de otra pestaña:
        //   1. categoryId del cliente si es una fila de ESTA pestaña, o una
        //      fila GENERAL del evento cuando la pestaña no tiene filas
        //      propias (herencia del wizard para pestañas recreativas);
        //   2. primera fila normal de la pestaña (orden Élite→Juvenil→edad);
        //   3. si la pestaña solo tiene la fila Discapacidad (10K Silla de
        //      Ruedas con una única fila), esa fila ES su categoría.
        if (!categoryId && chosenDistance) {
          try {
            const hintRow =
              typeof categoryIdHint === "string" && categoryIdHint
                ? await db.category.findFirst({
                    where: { id: categoryIdHint, eventId: event.id },
                  })
                : null;
            if (
              hintRow &&
              (hintRow.distanceId === chosenDistance.id ||
                (!hintRow.distanceId &&
                  (await db.category.count({
                    where: { eventId: event.id, distanceId: chosenDistance.id },
                  })) === 0))
            ) {
              categoryId = hintRow.id;
              categoryName = hintRow.name;
            }
          } catch {
            // Sigue la resolución por pestaña
          }
          if (!categoryId) {
            const own = await db.category.findMany({
              where: { eventId: event.id, distanceId: chosenDistance.id },
            });
            const picked =
              sortCategoriesByLotPriority(
                own.filter((c) => !isDiscapacidadCategory(c))
              )[0] ||
              sortCategoriesByLotPriority(own)[0] ||
              null;
            if (picked) {
              categoryId = picked.id;
              categoryName = picked.name;
            } else {
              // Pestaña VACÍA (cero filas propias y cero generales que
              // heredar): puente por MODALIDAD — la fila del evento cuyas
              // palabras clave casan con el snapshot ("CAMINATA 5K" →
              // "15 - 99 CAMINATA"; "10K SILLA RUEDAS" → "15 - 99 SILLA"),
              // aunque viva en otra pestaña, para que la inscripción nazca
              // enlazada a la categoría de SU modalidad y su lote Desde–Hasta
              // (la aprobación jamás queda "pendiente por asignación"). El
              // snapshot del corredor NO se toca; si no hay fila puente queda
              // categoryId null y la aprobación lo re-resuelve.
              try {
                const eventRows = await db.category.findMany({
                  where: { eventId: event.id },
                });
                const isolated = eventRows.filter((c) => !isDiscapacidadCategory(c));
                const tokens = modalityTokens(categoryName);
                const bridged =
                  tokens.length > 0
                    ? isolated.filter((c) =>
                        modalityTokens(c.name).some((t) => tokens.includes(t))
                      )
                    : [];
                const bridgedPick = sortCategoriesByLotPriority(
                  bridged.length > 0 ? bridged : isolated
                )[0];
                if (bridgedPick) categoryId = bridgedPick.id;
              } catch {
                // categoryId null: la aprobación lo re-resuelve
              }
            }
          }
        }
      } catch {
        categoryId = null;
      }
    }

    // Evento con pestañas activas donde TODAS las categorías pertenecen a
    // distancias y no se eligió ninguna → se exige la elección (evita
    // inscripciones huérfanas sin distancia).
    if (!chosenDistance && distRows.some((d) => d.active)) {
      try {
        const generalCount = await db.category.count({
          where: { eventId: event.id, distanceId: null },
        });
        if (generalCount === 0) {
          return NextResponse.json(
            { error: "Selecciona una distancia para inscribirte" },
            { status: 400 }
          );
        }
      } catch {
        // Si la verificación falla, continúa (no bloquea el flujo clásico)
      }
    }

    // ── EDAD DE COMPETENCIA vs CATEGORÍAS DEL EVENTO (no-MTB, sin discapacidad) ──
    // Refuerzo server-side de la regla general de edad (ageCalcMode — Año
    // Calendario por defecto), espejo EXACTO del bloqueo del formulario
    // público: si la edad de competencia NO entra en NINGUNA categoría real
    // de la pestaña elegida (o generales del evento si aquella no tiene), la
    // inscripción se RECHAZA con 400 — nadie inscrito en una categoría que no
    // le corresponde aunque la petición se arme a mano o llegue de una página
    // vieja. Y si la categoría resuelta por nombre/hint no le corresponde por
    // edad, se REASIGNA automáticamente a la fila que sí encaja (género
    // compatible primero, rango más estrecho después) — el precio de la
    // categoría se calcula MÁS ADELANTE desde categoryId, así que la
    // reasignación arrastra el precio correcto. La fila Discapacidad de una
    // pestaña modal (10K Silla de Ruedas) es elegible como cualquier fila.
    // Eventos sin categorías configuradas (pestaña vacía y sin generales) o
    // inscripciones de discapacidad: SIN bloqueo (compatibilidad total).
    if (!wantsDiscapacidad && event.sportType !== "mtb") {
      try {
        let poolRows = chosenDistance
          ? await db.category.findMany({
              where: { eventId: event.id, distanceId: chosenDistance.id },
            })
          : [];
        if (poolRows.length === 0) {
          poolRows = await db.category.findMany({
            where: { eventId: event.id, distanceId: null },
          });
        }
        if (poolRows.length > 0) {
          const modoRegla =
            (event.ageCalcMode || "calendar_year") === "event_day"
              ? "edad exacta al día del evento"
              : "año calendario";
          const ageFits = (c: { minAge: number; maxAge: number }) =>
            competitionAge >= c.minAge &&
            (c.maxAge === 0 || c.maxAge >= 100 || competitionAge <= c.maxAge);
          // Pool NORMAL: sin las filas Discapacidad (marcadas O por nombre,
          // ej. «15 - 99 SILLA») — nadie sin la casilla cae en ellas. Si la
          // pestaña SOLO tiene filas Discapacidad (modalidad especial tipo
          // «10K Silla de Ruedas»), esas filas SON las elegibles, igual que
          // en la resolución por pestaña de arriba.
          const normales = poolRows.filter((c) => !isDiscapacidadCategory(c));
          const fitting = (normales.length > 0 ? normales : poolRows).filter(
            ageFits
          );
          if (fitting.length === 0) {
            const minA = Math.min(...poolRows.map((c) => c.minAge));
            const maxA = Math.max(
              ...poolRows.map((c) =>
                c.maxAge === 0 || c.maxAge >= 100 ? 999 : c.maxAge
              )
            );
            // Por debajo del mínimo configurado → mensaje de edad mínima
            // (el caso típico: menores de 15 en carreras 15+). Encima del
            // rango completo → mensaje de rango.
            const msg =
              competitionAge < minA
                ? `La edad de competencia (${edadTexto(competitionAge)}) no alcanza la edad mínima del evento (${edadTexto(minA)}) bajo la regla de edad: ${modoRegla}. No se completó la inscripción.`
                : maxA >= 999
                  ? `La edad de competencia (${edadTexto(competitionAge)}) no entra en ninguna categoría de este evento — la categoría más joven pide mínimo ${edadTexto(minA)} (regla de edad: ${modoRegla}). No se completó la inscripción.`
                  : `La edad de competencia (${edadTexto(competitionAge)}) no entra en ninguna categoría de este evento (rango configurado: ${minA}–${maxA} años). No se completó la inscripción.`;
            return NextResponse.json(
              { error: msg },
              { status: 400 }
            );
          }
          const resolved = categoryId
            ? poolRows.find((c) => c.id === categoryId)
            : undefined;
          // La fila resuelta no le corresponde por edad, ES Discapacidad
          // (tolerante: marcador o nombre «SILLA» — nadie cae ahí sin la
          // casilla marcada) o no hubo fila → mejor fila normal que SÍ
          // encaje: género compatible primero, rango más estrecho después.
          // Si la pestaña SOLO tiene filas Discapacidad (modalidad especial),
          // `fitting` ya contempla esa excepción arriba y la fila se mantiene.
          if (
            (resolved &&
              (!ageFits(resolved) || isDiscapacidadCategory(resolved))) ||
            !categoryId
          ) {
            // La fila resuelta no le corresponde por edad (o no hubo fila:
            // nombre sintético, vacío o no matcheado) → mejor fila que SÍ
            // encaje: género compatible primero, rango más estrecho después
            const compatGender = fitting.filter(
              (c) =>
                !c.gender ||
                c.gender === "Mixto" ||
                c.gender === "MIX" ||
                c.gender === "ALL" ||
                c.gender === gender
            );
            const pick = (compatGender.length > 0 ? compatGender : fitting)
              .slice()
              .sort(
                (a, b) =>
                  a.maxAge - a.minAge - (b.maxAge - b.minAge)
              )[0];
            if (pick && (!resolved || resolved.id !== pick.id)) {
              categoryId = pick.id;
              categoryName = pick.name;
            }
          }
        }
      } catch {
        // Si la verificación falla, no bloquea el flujo (compatibilidad)
      }
    }

    // ── Upsert del Runner por cédula (BD real de atletas) ──
    // El atleta queda registrado una sola vez; en inscripciones futuras se
    // actualizan sus datos de contacto sin duplicar el perfil. La cédula se
    // guarda CANÓNICA: normalizeCedula + letra del tipo elegido si el usuario
    // escribió solo dígitos ("12345678" + V → "V12345678") — y la búsqueda
    // del atleta existente es tolerante por variantes de formato para nunca
    // duplicar fichas históricas guardadas sin letra.
    let runnerId: string | null = null;
    // Tipo de documento canónico para el Runner Y el snapshot de la Registration
    const docTypeNorm =
      String(documentType || "").toUpperCase() === "PASAPORTE"
        ? "PASAPORTE"
        : String(documentType || "").toUpperCase() === "EXTRANJERO"
          ? "EXTRANJERO"
          : String(documentType || "").toUpperCase() === "OTRO"
            ? "OTRO"
            : "CEDULA";
    try {
      const cedulaNorm = finalizeDocument(docTypeNorm, idNumber || "");
      const runnerPayload = {
        cedula: cedulaNorm,
        documentType: docTypeNorm,
        nombres: String(firstName).trim(),
        apellidos: String(lastName).trim(),
        fechaNacimiento: dobParsed,
        genero: gender === "F" ? "F" : "M",
        email: String(email).trim(),
        telefono: String(phone).trim(),
        estado: estado ? String(estado) : null,
        ciudad: ciudad ? String(ciudad) : null,
        pais: pais ? String(pais).trim() : "Venezuela",
        team: team ? String(team) : null,
        tallaFranela: shirtSize ? String(shirtSize) : null,
        contactoEmergenciaNombre: emergencyContact
          ? String(emergencyContact).trim()
          : null,
        contactoEmergenciaTelefono: emergencyPhone
          ? String(emergencyPhone).trim()
          : null,
        contactoEmergenciaParentesco: emergRelation
          ? String(emergRelation)
          : null,
      };
      const runnerVariants = cedulaVariants(cedulaNorm);
      const existingRunner = runnerVariants.length
        ? await db.runner.findFirst({
            where: { OR: runnerVariants.map((v) => ({ cedula: v })) },
          })
        : null;
      if (existingRunner) {
        await db.runner.update({
          where: { id: existingRunner.id },
          data: {
            nombres: runnerPayload.nombres,
            apellidos: runnerPayload.apellidos,
            fechaNacimiento: runnerPayload.fechaNacimiento,
            genero: runnerPayload.genero,
            email: runnerPayload.email,
            telefono: runnerPayload.telefono,
            estado: runnerPayload.estado,
            ciudad: runnerPayload.ciudad,
            pais: runnerPayload.pais,
            documentType: docTypeNorm,
            team: runnerPayload.team,
            tallaFranela:
              runnerPayload.tallaFranela ?? existingRunner.tallaFranela,
            contactoEmergenciaNombre:
              runnerPayload.contactoEmergenciaNombre ??
              existingRunner.contactoEmergenciaNombre,
            contactoEmergenciaTelefono:
              runnerPayload.contactoEmergenciaTelefono ??
              existingRunner.contactoEmergenciaTelefono,
            contactoEmergenciaParentesco:
              runnerPayload.contactoEmergenciaParentesco ??
              existingRunner.contactoEmergenciaParentesco,
          },
        });
        runnerId = existingRunner.id;
      } else {
        const newRunner = await db.runner.create({ data: runnerPayload });
        runnerId = newRunner.id;
      }
    } catch (runnerErr) {
      // El Runner es una mejora de datos: si falla, la inscripción continúa
      console.error("[API register] Runner upsert omitido:", runnerErr);
    }

    // ── Vinculación cuenta ↔ ficha del atleta (User.runnerId) ──
    // Al inscribirse "Para mí" el corredor usa el correo de SU cuenta: si la
    // cuenta aún no tiene ficha vinculada, se enlaza aquí al Runner recién
    // creado/actualizado. Sin esto, el panel de Usuarios mostraba "Esta cuenta
    // aún no tiene ficha de atleta vinculada" y TODOS los campos en blanco
    // aunque la inscripción hubiera guardado nombres, cédula, teléfono, etc.
    // Reglas de seguridad:
    //  - Solo "Para mí" (registrationType ≠ "other") Y el correo de la
    //    inscripción ES el correo de la sesión — nunca se vincula la ficha de
    //    OTRA persona ("Para otra persona", dupla del compañero) a esta cuenta.
    //  - Nunca se roba la ficha de otra cuenta (ownership check).
    //  - Nunca bloquea la inscripción: la vinculación es una mejora de datos.
    try {
      if (
        runnerId &&
        String(registrationType || "self") !== "other" &&
        String(email || "").trim().toLowerCase() ===
          String(session?.email || "").toLowerCase()
      ) {
        const owned = await db.user.findFirst({
          where: { runnerId, NOT: { id: session!.id } },
        });
        if (!owned) {
          await db.user.update({
            where: { id: session!.id },
            data: { runnerId },
          });
        }
      }
    } catch (linkErr) {
      console.error("[API register] Vinculación user↔runner omitida:", linkErr);
    }

    // ── Dorsal: NO se asigna aquí (se asigna al APROBAR, dentro del lote
    // bibStart–bibEnd de la categoría). Pendiente/Rechazado no queman números.

    // ── Montos SERVER-SIDE (tasa BCV congelada) ──
    // El monto NO se confía al cliente: se recalcula con la tasa guardada en
    // BD para la divisa de la pestaña elegida (o la del evento). Así la
    // inscripción guarda el monto EXACTO en Bolívares del momento.
    let categoryPrice: number | null = null;
    let hasCategoryPrice = false;
    if (categoryId) {
      try {
        const catRow = await db.category.findUnique({
          where: { id: categoryId },
          select: { price: true },
        });
        if (catRow) {
          categoryPrice = catRow.price; // gana la categoría real (incluso 0)
          hasCategoryPrice = true;
        }
      } catch {
        categoryPrice = null;
      }
    }
    // Misma precedencia que el wizard: categoría real → precio de la
    // pestaña elegida → precio del evento (modo clásico).
    const basePrice = hasCategoryPrice
      ? categoryPrice || 0
      : chosenDistance
        ? chosenDistance.price
        : event.price || 0;
    // Extra de franela (mismo criterio que el wizard):
    // OPTIONAL con talla elegida → suma shirtPrice; INCLUDED/NONE → 0.
    const shirtExtraServer =
      event.hasShirtOption === "OPTIONAL" &&
      shirtSize &&
      typeof event.shirtPrice === "number" &&
      event.shirtPrice > 0
        ? event.shirtPrice
        : 0;
    const amounts = await computeRegistrationAmounts({
      eventCurrency: (event as { currency?: string }).currency,
      distanceCurrency: chosenDistance?.currency,
      baseTotal: basePrice + shirtExtraServer,
      clientRate: typeof bcvRate === "number" ? bcvRate : null,
    });

    // COMPROBANTE DE PAGO → storage en la carpeta del evento
    // (/comprobantes/{eventId}/): en la BD solo queda la URL pública junto
    // a los datos de texto — JAMÁS la imagen en base64. Si el storage no
    // está configurado o falla, degrada a la data URL de siempre para que
    // la inscripción nunca se rompa (fila legada migrable desde el panel).
    const comprobante = paymentProof
      ? await guardarComprobante(event.id, paymentProof)
      : null;

    const registration = await db.registration.create({
      data: {
        eventId: event.id,
        runnerId,
        firstName,
        lastName,
        email,
        phone,
        idNumber: idNumber || "",
        gender,
        dateOfBirth,
        shirtSize: shirtSize || "",
        jerseySize: jerseySize || "",
        category: categoryName,
        team: team || "",
        club: team || "",
        // Snapshot geográfico y de emergencia del wizard
        estado: estado || "",
        ciudad: ciudad || "",
        // Documento y país (snapshot al inscribirse) — mismos valores del
        // selector (CEDULA/EXTRANJERO/PASAPORTE/OTRO) normalizados
        documentType: docTypeNorm,
        pais: pais ? String(pais).trim() : "Venezuela",
        emergName: emergencyContact || "",
        emergPhone: emergencyPhone || "",
        emergRelation: emergRelation || "",
        emergencyContact: emergencyContact || "",
        emergencyPhone: emergencyPhone || "",
        // Montos y tasa del momento del pago (congelados, calculados SERVER-SIDE
        // con la tasa BCV guardada en BD para la divisa del evento/distancia)
        totalAmount: amounts.total,
        totalAmountBs: amounts.totalBs,
        bcvRate: amounts.rate,
        currency: amounts.currency,
        paymentMethod: paymentMethod || "",
        paymentRef: paymentRef || "",
        // Banco EMISOR/ORIGEN del pago (Pago Móvil, Transferencia Nacional,
        // Zelle y Depósito en Divisas) — vacío en los demás métodos
        paymentBank:
          ["movil", "transferencia", "zelle", "divisas"].includes(
            String(paymentMethod || "")
          )
            ? String(paymentBank || "").trim()
            : "",
        paymentProofUrl: comprobante?.url || null,
        registrationType: registrationType === "other" ? "other" : "self",
        waiverAccepted: waiverAccepted || false,
        // SNAPSHOT DE AUDITORÍA del Reglamento General de Competencia:
        // versión (sha256-16) + texto íntegro de la versión que el
        // participante aceptó al inscribirse. El compositor es el MISMO que
        // sirven la ficha pública y el PDF — nunca lanza: si algo falla, la
        // inscripción sigue creándose con reglamentoVersion="".
        ...(await (async () => {
          try {
            const { texto, version } = await composeReglamentoEvento({
              id: event.id,
              title: event.title,
              date: event.date,
              location: event.location,
              organizer: event.organizer,
              sportType: event.sportType,
              rules: event.rules,
            });
            return { reglamentoVersion: version, reglamentoSnapshot: texto };
          } catch {
            return {};
          }
        })()),
        // Taxonomía única de estados: PENDING | APPROVED | REJECTED
        status: "PENDING",
        bibNumber: null,
        categoryId,
        // Distancia elegida (snapshot congelado al inscribirse)
        distanceId: chosenDistance?.id ?? null,
        distanceLabel: chosenDistance?.label ?? "",
        // Discapacidad (Task B): marcador explícito; fecha de nacimiento y edad reales intactas
        discapacidad: wantsDiscapacidad,
      },
    });

    // ── Conciliación automática de pagos sin ficha ──
    // Si la referencia coincide con un pago anotado en la bandeja
    // "Pagos sin Ficha" del mismo evento, se marca MATCHED y queda listo
    // para aprobar con un clic (dorsal + caja) en /admin.
    try {
      if (refNorm) {
        const records = await db.paymentRecord.findMany({
          where: { eventId: event.id, status: "UNMATCHED" },
        });
        const matched = records.find(
          (r) => normalizePaymentRef(r.reference) === refNorm
        );
        if (matched) {
          await db.paymentRecord.update({
            where: { id: matched.id },
            data: {
              status: "MATCHED",
              matchedRegistrationId: registration.id,
              matchedAt: new Date(),
            },
          });
        }
      }
    } catch (matchErr) {
      console.error("[API register] Conciliación omitida:", matchErr);
    }

    // Correos con after(): se ejecutan DESPUÉS de responder, pero sin que el
    // freeze del lambda de Vercel los mate (un .catch() sin await muere a
    // mitad del envío — por eso no llegaban los correos de pre-inscripción).
    after(() =>
      sendPreRegistrationEmail({
      firstName: registration.firstName,
      lastName: registration.lastName,
      email: registration.email,
      eventTitle: event.title,
      eventDate: event.date.toISOString(),
      eventLocation: event.location,
      eventDistance: registration.distanceLabel || event.distance,
      category: registration.category,
      paymentMethod: registration.paymentMethod,
      // Banco emisor (solo Pago Móvil) — sale en el comprobante del corredor
      paymentBank: registration.paymentBank || undefined,
      // Montos congelados al inscribirse (tasa BCV)
      distanceLabel: registration.distanceLabel || undefined,
      totalAmount: registration.totalAmount || undefined,
      currency: registration.currency || undefined,
      bcvRate: registration.bcvRate || undefined,
      totalAmountBs: registration.totalAmountBs || undefined,
      }).catch((e) => console.error("[API register] email pre-registro:", e))
    );

    // ── Copia al cliente/organizador (tipo Gravity Forms) ──
    // NO bloquea el flujo: sin RESEND_API_KEY o sin correos configurados se
    // salta en silencio; cualquier error queda solo en el log del servidor.
    after(() =>
      sendOrganizerNotificationEmail({
      eventTitle: event.title,
      eventDate: event.date.toISOString(),
      eventLocation: event.location,
      eventDistance: event.distance,
      notificationEmails: (event as any).notificationEmails || "",
      participants: [
        {
          firstName: registration.firstName,
          lastName: registration.lastName,
          idNumber: registration.idNumber,
          email: registration.email,
          phone: registration.phone,
          gender: registration.gender,
          dateOfBirth: registration.dateOfBirth,
          shirtSize: registration.shirtSize ?? undefined,
          jerseySize: registration.jerseySize ?? undefined,
          category: registration.category,
          team: registration.team,
          estado: registration.estado,
          ciudad: registration.ciudad,
          paymentMethod: registration.paymentMethod,
          paymentRef: registration.paymentRef,
          totalAmount: registration.totalAmount ?? 0,
          totalAmountBs: registration.totalAmountBs ?? 0,
          currency: registration.currency || undefined,
          bcvRate: registration.bcvRate || undefined,
          registrationType: registration.registrationType,
        },
      ],
      }).catch((e) =>
        console.error("[API register] email organizador:", e)
      )
    );

    return NextResponse.json(registration, { status: 201 });
  } catch (err) {
    console.error("[API register] Error:", err);
    return NextResponse.json(
      { error: "Error al procesar inscripción", detail: String(err).slice(0, 300) },
      { status: 500 }
    );
  }
}
