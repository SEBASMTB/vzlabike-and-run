import { db } from "@/lib/db";
import {
  cedulaCandidatosNormalizados,
  sqlNormalizarCedula,
} from "@/lib/cedula";
import { NextRequest, NextResponse, after } from "next/server";
import { sendPreRegistrationEmail, sendOrganizerNotificationEmail } from "@/lib/email";
import { composeReglamentoEvento } from "@/lib/reglamento-documento";
import { evaluateRegistrationWindow } from "@/lib/registration-window";
import { calculateAge, edadTexto, parseEventCategories, validateMTBCategory, validateGenericCategory, getCategoriesForSport, tipoCategoriaEspecialMTB, validarReglaAlternativaMTB, type CategoryOption } from "@/lib/categories";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { shirtSizeValuesForEvent } from "@/lib/shirt-sizes";
import { verifyTurnstile, turnstileErrorResponse } from "@/lib/turnstile";
import { parsePaymentMethodsEnabled } from "@/lib/payment-accounts";
import { requireUser } from "@/lib/user-auth";
import { computeTakenByDistance } from "@/lib/distances";
import { isManualSoldOut, quotaWhere, QUOTA_ACTIVE_STATUSES } from "@/lib/quotas";
import { computeRegistrationAmounts } from "@/lib/bcv";
import { isDiscapacidadCategory } from "@/lib/discapacidad";

interface GroupParticipant {
  firstName: string;
  lastName: string;
  idNumber: string;
  gender: string;
  dateOfBirth: string;
  shirtSize?: string;
  category: string;
  mtbProfile?: string;
  // Pestaña de distancia elegida (opcional; si falta aplica la global del grupo)
  distanceId?: string;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    // Rate limit: 3 group registrations per 60s per IP
    const limit = rateLimit(request, RATE_LIMITS.registerGroup);
    if (!limit.success) {
      return NextResponse.json(
        { error: "Demasiadas solicitudes. Intenta de nuevo en unos segundos." },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfter) },
        }
      );
    }

    // SESIÓN OBLIGATORIA (server-side): endpoint sin uso en la UI actual,
    // sin sesión era un vector libre de spam de inscripciones
    const authError = await requireUser(request);
    if (authError) return authError;

    const { slug } = await params;
    const body = await request.json();

    // ── Verificación humana OBLIGATORIA (Cloudflare Turnstile) ──
    // Endpoint sin uso en la UI actual pero público: también exige token
    // válido (fail-closed) para cerrar el vector de spam por lote.
    const turnstile = await verifyTurnstile(request, body?.captchaToken);
    if (!turnstile.ok) {
      return turnstileErrorResponse(turnstile);
    }

    const {
      participants,
      email,
      phone,
      emergencyContact,
      emergencyPhone,
      paymentMethod,
      paymentRef,
      waiverAccepted,
      // Aceptación del Reglamento General de Competencia (obligatoria;
      // snapshot de auditoría guardado en TODAS las fichas del grupo)
      reglamentoAccepted,
      distanceId: groupDistanceId,
    } = body as {
      participants: GroupParticipant[];
      email: string;
      phone: string;
      emergencyContact: string;
      emergencyPhone: string;
      paymentMethod: string;
      paymentRef: string;
      waiverAccepted: boolean;
      reglamentoAccepted: boolean;
      // Distancia global del grupo (opcional; cada participante puede
      // sobrescribirla con su propio distanceId)
      distanceId?: string;
    };

    // Validate required fields
    if (!participants || !Array.isArray(participants) || participants.length < 2 || participants.length > 10) {
      return NextResponse.json(
        { error: "Debes incluir entre 2 y 10 participantes" },
        { status: 400 }
      );
    }

    if (!email || !phone) {
      return NextResponse.json(
        { error: "Email y teléfono del responsable son requeridos" },
        { status: 400 }
      );
    }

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

    // Validate each participant
    for (const p of participants) {
      if (!p.firstName || !p.lastName || !p.idNumber || !p.gender || !p.dateOfBirth || !p.category) {
        return NextResponse.json(
          { error: `Faltan campos requeridos para el participante ${p.firstName || p.idNumber || "desconocido"}` },
          { status: 400 }
        );
      }
    }

    // Check event exists
    const event = await db.event.findUnique({ where: { slug } });
    if (!event) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    // ── BORRADOR (clonación de eventos): published = 0 → sin inscripciones ──
    // Idéntico al guard del registro individual: el clon inactivo responde
    // 404 (como un evento inexistente) hasta que el admin lo active.
    if (!event.published) {
      return NextResponse.json(
        { error: "Evento no encontrado" },
        { status: 404 }
      );
    }

    // ── Métodos y pasarelas habilitados (mismo guard server-side que
    // /register): la selección explícita del panel manda también en grupo.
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

    // ── Tallas habilitadas POR EVENTO (Módulo 6 · Kit) — mismo guard que
    // /register, aplicado a CADA participante del grupo: el formulario
    // muestra solo las tallas habilitadas y aquí se refuerza server-side;
    // evento legado sin configuración → fallback clásico sin fallar.
    {
      const garmentActive = !!event.includesJersey || !!event.hasShirt;
      if (garmentActive) {
        const allowedSizes = shirtSizeValuesForEvent(
          event,
          !!event.includesJersey
        );
        for (const p of participants) {
          if (!p.shirtSize) continue;
          if (!allowedSizes.includes(String(p.shirtSize).trim().toUpperCase())) {
            return NextResponse.json(
              {
                error: `${p.firstName || p.idNumber || "Participante"}: la talla «${p.shirtSize}» no está disponible para este evento. Tallas habilitadas: ${allowedSizes.join(", ")}`,
              },
              { status: 400 }
            );
          }
        }
      }
    }

    // ── Ventana de inscripción (autoprogramación, hora America/Caracas) ──
    // Server-side: sin fechas configuradas queda abierta (compatibilidad);
    // el admin puede forzar con registrationForceOpen desde el panel.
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

    // ── Interruptor MANUAL «Cupos agotados» + capacidad del grupo ──
    // CUPO REAL: solo APPROVED + PENDING (rechazadas/eliminadas liberaron).
    if (isManualSoldOut((event as { soldOutManual?: boolean | number }).soldOutManual)) {
      return NextResponse.json(
        { error: "CUPOS AGOTADOS — la inscripción de este evento está cerrada." },
        { status: 403 }
      );
    }
    const currentCount = await db.registration.count({ where: quotaWhere(event.id) });
    const spotsNeeded = participants.length;
    if (currentCount + spotsNeeded > event.maxParticipants) {
      return NextResponse.json(
        { error: `CUPOS AGOTADOS — No hay suficientes cupos disponibles. Quedan ${Math.max(0, event.maxParticipants - currentCount)} cupos.` },
        { status: 400 }
      );
    }

    // ── Distancia elegida (módulo de distancias, pestañas 1–42 km / recreativa) ──
    // Cada participante puede llevar su propia distanceId (o aplica la global
    // del grupo). Se valida existencia/activa y el cupo PROPIO de cada
    // distancia para los cupos que el grupo consume en ella.
    interface DistRow {
      id: string;
      label: string;
      maxParticipants: number;
      active: boolean;
      price: number;
      currency: string; // '' = hereda la moneda del evento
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
        },
      });
    } catch {
      distRows = [];
    }

    const wantedFor = (p: GroupParticipant): string => {
      if (typeof p.distanceId === "string" && p.distanceId) return p.distanceId;
      if (typeof groupDistanceId === "string") return groupDistanceId;
      return "";
    };

    if (distRows.length > 0) {
      const wantedIds = Array.from(
        new Set(participants.map(wantedFor).filter(Boolean))
      );
      // Categorías del evento + conteo vivo por distancia (una sola consulta)
      let takenByDistance = new Map<string, number>();
      try {
        const [catRows, regs] = await Promise.all([
          db.category.findMany({
            where: { eventId: event.id },
            select: { id: true, distanceId: true },
          }),
          db.registration.findMany({
            where: {
              eventId: event.id,
              // Cupo REAL: solo APPROVED + PENDING
              status: { in: QUOTA_ACTIVE_STATUSES },
            },
            select: { distanceId: true, categoryId: true },
          }),
        ]);
        takenByDistance = computeTakenByDistance(
          regs,
          catRows,
          distRows.map((x) => x.id)
        );
      } catch {
        // Sin conteo propio: solo aplica el cupo global del evento
      }

      for (const w of wantedIds) {
        const d = distRows.find((x) => x.id === w);
        if (!d) {
          return NextResponse.json(
            { error: "La distancia seleccionada no existe para este evento" },
            { status: 400 }
          );
        }
        if (!d.active) {
          return NextResponse.json(
            { error: `La distancia "${d.label}" no está disponible` },
            { status: 400 }
          );
        }
        if (d.maxParticipants > 0) {
          const needed = participants.filter((p) => wantedFor(p) === d.id).length;
          const taken = takenByDistance.get(d.id) || 0;
          if (taken + needed > d.maxParticipants) {
            return NextResponse.json(
              {
                error: `CUPOS AGOTADOS — La distancia "${d.label}" está llena (cupo completo: ${d.maxParticipants}). Quedan ${Math.max(0, d.maxParticipants - taken)} cupos y el grupo pide ${needed}.`,
              },
              { status: 400 }
            );
          }
        }
      }

      // Evento con pestañas activas y NINGÚN distanceId → exigir elección
      // solo si no existen categorías generales (distanceId null)
      if (wantedIds.length === 0) {
        try {
          const generalCount = await db.category.count({
            where: { eventId: event.id, distanceId: null },
          });
          if (generalCount === 0) {
            return NextResponse.json(
              { error: "Selecciona una distancia para los participantes" },
              { status: 400 }
            );
          }
        } catch {
          // No bloquea el flujo clásico
        }
      }
    }

    // Check for duplicate cédulas within the group
    const idNumbers = participants.map((p) => p.idNumber.toUpperCase().trim());
    const uniqueIdNumbers = new Set(idNumbers);
    if (uniqueIdNumbers.size !== idNumbers.length) {
      return NextResponse.json(
        { error: "Hay cédulas duplicadas dentro del grupo. Cada participante debe tener una cédula única." },
        { status: 400 }
      );
    }

    // Check for existing registrations with the same cédula for this event
    // — comparación NORMALIZADA en SQL (misma que /register, /register-dupla
    // y /check-cedula): el valor guardado se compara limpio (mayúsculas, sin
    // espacios/puntos/guiones) contra los candidatos de cada participante.
    const grupoCandidatos = [
      ...new Set(
        Array.from(uniqueIdNumbers).flatMap((n) =>
          cedulaCandidatosNormalizados(n)
        )
      ),
    ];
    let existingRegs: Array<{ idNumber: string }> = [];
    if (grupoCandidatos.length) {
      const grupoPlaceholders = grupoCandidatos.map(() => "?").join(", ");
      existingRegs = (await db.$queryRawUnsafe(
        `SELECT r.idNumber FROM Registration r
          WHERE r.eventId = ?
            AND ${sqlNormalizarCedula("r.idNumber")} IN (${grupoPlaceholders})`,
        event.id,
        ...grupoCandidatos
      )) as Array<{ idNumber: string }>;
    }

    if (existingRegs.length > 0) {
      const dupes = existingRegs.map((r) => r.idNumber).join(", ");
      return NextResponse.json(
        { error: `Ya existen inscripciones con las siguientes cédulas para este evento: ${dupes}` },
        { status: 400 }
      );
    }

    // MTB category/profile validation for each participant
    // - Legacy JSON → reglas MTB (Élite, 100 Kilos, Recreativo)
    // - BD o estándar del deporte → validación genérica edad/género
    if (event.sportType === "mtb") {
      const legacyCats: CategoryOption[] = parseEventCategories(event.categories, "mtb");

      let servedCats: CategoryOption[] = legacyCats;
      if (legacyCats.length === 0) {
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
      }

      for (const p of participants) {
        if (p.mtbProfile) {
          const age = calculateAge(p.dateOfBirth, event.date.toISOString(), event.ageCalcMode || "calendar_year");
          // CATEGORÍAS ALTERNATIVAS (misma regla que /register): si el nombre
          // es especial (Recreativo/100 kg/E-bike/Seguridad), manda la REGLA
          // DE NEGOCIO — no el rango de edad de la fila (auto-declarada).
          const tipoEspecial = legacyCats.length === 0
            ? tipoCategoriaEspecialMTB(p.category)
            : null;
          let validation: { valid: boolean; error?: string };
          if (tipoEspecial) {
            const row = servedCats.find(
              (c) => c.value === p.category || c.label === p.category
            );
            const regla = validarReglaAlternativaMTB(
              tipoEspecial,
              age,
              p.gender,
              row?.gender,
              row?.minAge,
              row?.maxAge
            );
            validation = regla.ok
              ? { valid: true }
              : { valid: false, error: regla.error };
          } else if (legacyCats.length > 0) {
            validation = validateMTBCategory(
              p.category,
              age,
              servedCats,
              p.gender,
              p.mtbProfile as "competitivo" | "recreativo"
            );
          } else {
            validation = validateGenericCategory(p.category, age, servedCats, p.gender);
          }
          if (!validation.valid) {
            return NextResponse.json(
              { error: `${p.firstName} ${p.lastName}: ${validation.error || "Categoría no válida para el perfil seleccionado"}` },
              { status: 400 }
            );
          }
        }
      }
    }

    // Create all registrations in a transaction
    const createdRegistrations: Array<{
      id: string;
      bibNumber: number | null;
      firstName: string;
      lastName: string;
      category: string;
      idNumber?: string;
      shirtSize?: string;
      paymentRef?: string;
      totalAmount?: number;
      totalAmountBs?: number;
      currency?: string;
      bcvRate?: number;
    }> = [];

    // SNAPSHOT DE AUDITORÍA del reglamento — UNA sola composición para todo
    // el grupo (misma versión, mismo texto aceptado en todas las fichas).
    // Nunca lanza: fallo → las fichas siguen con reglamentoVersion="".
    let reglamentoSnapshotData: {
      reglamentoVersion?: string;
      reglamentoSnapshot?: string;
    } = {};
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
      reglamentoSnapshotData = { reglamentoVersion: version, reglamentoSnapshot: texto };
    } catch {}

    for (let i = 0; i < participants.length; i++) {
      const p = participants[i];
      // Referencia ÚNICA por inscripción: el índice único (eventId, paymentRef)
      // rechazaba la 2ª ficha del grupo (todas llevaban la misma referencia).
      // Cada participante conserva la referencia del grupo con sufijo -1, -2…
      // (un solo pago del responsable, fichas individuales identificables).
      const participantRef = paymentRef ? `${paymentRef}-${i + 1}` : "";

      // Get fresh count for bib assignment
      const latestCount = await db.registration.count({ where: { eventId: event.id } });
      const bibNumber = latestCount + 1;

      // Distancia del participante (snapshot congelado al inscribirse)
      const pDist = (() => {
        const w = wantedFor(p);
        if (!w) return null;
        const d = distRows.find((x) => x.id === w);
        return d && d.active
          ? { id: d.id, label: d.label, price: d.price, currency: d.currency }
          : null;
      })();

      // ── Montos SERVER-SIDE (tasa BCV congelada por participante) ──
      // Categoría real del participante → precio de la pestaña → precio del evento
      // ── EDAD DE COMPETENCIA vs CATEGORÍAS (no-MTB) — regla del evento ──
      // La categoría del participante se valida y se ASIGNA por su edad de
      // competencia bajo la regla del evento (ageCalcMode — Año Calendario
      // por defecto): si NO entra en ninguna fila de SU pestaña (o generales
      // si aquella no tiene), la inscripción del grupo se RECHAZA con 400;
      // si la fila que casaba por nombre no le corresponde por edad, se
      // reasigna a la mejor fila que sí encaje (género compatible primero,
      // rango más estrecho después) — el precio sale de la fila asignada.
      let pCategoryId: string | null = null;
      let pDiscapacidad = false;
      let pCategoryPrice: number | null = null;
      let pHasCategoryPrice = false;
      if (event.sportType !== "mtb") {
        try {
          let rows = await db.category.findMany({
            where: {
              eventId: event.id,
              ...(pDist ? { distanceId: pDist.id } : {}),
            },
          });
          if (rows.length === 0 && pDist) {
            rows = await db.category.findMany({
              where: { eventId: event.id, distanceId: null },
            });
          }
          if (rows.length > 0) {
            const pAge = calculateAge(
              p.dateOfBirth,
              event.date.toISOString(),
              event.ageCalcMode || "calendar_year"
            );
            const ageFits = (c: { minAge: number; maxAge: number }) =>
              pAge >= c.minAge &&
              (c.maxAge === 0 || c.maxAge >= 100 || pAge <= c.maxAge);
            // Pool NORMAL: sin las filas Discapacidad (marcadas O por nombre
            // «SILLA» legacy); si la pestaña SOLO tiene Discapacidad, esas
            // filas son las elegibles (misma regla que /register y el wizard)
            const normales = rows.filter((c) => !isDiscapacidadCategory(c));
            const fitting = (normales.length > 0 ? normales : rows).filter(
              ageFits
            );
            if (fitting.length === 0) {
              const minA = Math.min(...rows.map((c) => c.minAge));
              return NextResponse.json(
                {
                  error: `${p.firstName} ${p.lastName}: la edad de competencia (${edadTexto(pAge)}) no entra en ninguna categoría de este evento — la categoría más joven pide mínimo ${edadTexto(minA)} bajo la regla de edad del evento. No se completó la inscripción del grupo.`,
                },
                { status: 400 }
              );
            }
            const wanted = String(p.category || "").trim().toUpperCase();
            const byName = wanted
              ? fitting.find(
                  (c) => c.name.trim().toUpperCase() === wanted
                )
              : undefined;
            const compatGender = fitting.filter(
              (c) =>
                !c.gender ||
                c.gender === "Mixto" ||
                c.gender === "MIX" ||
                c.gender === "ALL" ||
                c.gender === p.gender
            );
            const pick =
              byName ||
              (compatGender.length > 0 ? compatGender : fitting)
                .slice()
                .sort(
                  (a, b) => a.maxAge - a.minAge - (b.maxAge - b.minAge)
                )[0];
            if (pick) {
              pCategoryId = pick.id;
              pCategoryPrice = pick.price;
              pHasCategoryPrice = true;
              // Discapacidad (Task B): si la categoría asignada es la
              // Discapacidad de la pestaña, la inscripción queda marcada
              // (tolerante: marcador O nombre «SILLA» legacy)
              pDiscapacidad = isDiscapacidadCategory(pick);
            }
          }
        } catch {
          pCategoryId = null;
        }
      } else {
        // MTB: mantiene la resolución original por nombre (la validación
        // edad/género/perfil ya se hizo arriba para cada participante)
        try {
          const catMatch = await db.category.findFirst({
            where: {
              eventId: event.id,
              name: p.category,
              ...(pDist ? { distanceId: pDist.id } : {}),
            },
            select: { id: true, name: true, price: true, isDiscapacidad: true },
          });
          if (catMatch) {
            pCategoryId = catMatch.id;
            pCategoryPrice = catMatch.price;
            pHasCategoryPrice = true;
            pDiscapacidad = isDiscapacidadCategory(catMatch);
          }
        } catch {
          pCategoryId = null;
        }
      }
      const pBase = pHasCategoryPrice
        ? pCategoryPrice || 0
        : pDist
          ? pDist.price
          : event.price || 0;
      const pAmounts = await computeRegistrationAmounts({
        eventCurrency: (event as { currency?: string }).currency,
        distanceCurrency: pDist?.currency,
        baseTotal: pBase,
      });

      const registration = await db.registration.create({
        data: {
          eventId: event.id,
          firstName: p.firstName,
          lastName: p.lastName,
          email: email,
          phone: phone,
          idNumber: p.idNumber.toUpperCase().trim(),
          gender: p.gender,
          dateOfBirth: p.dateOfBirth,
          shirtSize: p.shirtSize || "",
          category: p.category,
          team: "",
          emergencyContact: emergencyContact || "",
          emergencyPhone: emergencyPhone || "",
          paymentMethod: paymentMethod || "",
          paymentRef: participantRef,
          waiverAccepted: waiverAccepted || false,
          ...reglamentoSnapshotData,
          status: "pending",
          bibNumber,
          // Montos congelados server-side (tasa BCV de la divisa del evento/distancia)
          totalAmount: pAmounts.total,
          totalAmountBs: pAmounts.totalBs,
          bcvRate: pAmounts.rate,
          currency: pAmounts.currency,
          categoryId: pCategoryId,
          distanceId: pDist?.id ?? null,
          distanceLabel: pDist?.label ?? "",
          // Discapacidad: marcador explícito (fecha de nacimiento real intacta)
          discapacidad: pDiscapacidad,
        },
      });

      createdRegistrations.push({
        id: registration.id,
        bibNumber: registration.bibNumber,
        firstName: registration.firstName,
        lastName: registration.lastName,
        category: registration.category,
        idNumber: registration.idNumber,
        shirtSize: registration.shirtSize ?? undefined,
        paymentRef: registration.paymentRef,
        totalAmount: registration.totalAmount,
        totalAmountBs: registration.totalAmountBs,
        currency: registration.currency,
        bcvRate: registration.bcvRate,
      });
    }

    // Correos con after(): se ejecutan DESPUÉS de responder sin que el freeze
    // del lambda de Vercel los mate (un .catch() sin await muere a mitad del
    // envío — por eso no llegaban los correos de pre-inscripción).
    for (const p of participants) {
      after(() =>
        sendPreRegistrationEmail({
          firstName: p.firstName,
          lastName: p.lastName,
          email: email,
          eventTitle: event.title,
          eventDate: event.date.toISOString(),
          eventLocation: event.location,
          eventDistance: event.distance,
          category: p.category,
          paymentMethod: paymentMethod || "",
        }).catch((e) =>
          console.error("[API register-group] email pre-registro:", e)
        )
      );
    }

    // ── Copia al cliente/organizador (tipo Gravity Forms) ──
    // Un solo correo con TODOS los participantes del grupo; nunca bloquea.
    // Montos por participante: se leen de las inscripciones creadas (server-side)
    after(() =>
      sendOrganizerNotificationEmail({
      eventTitle: event.title,
      eventDate: event.date.toISOString(),
      eventLocation: event.location,
      eventDistance: event.distance,
      notificationEmails: (event as any).notificationEmails || "",
      isGroup: true,
      participants: createdRegistrations.map((r) => ({
        firstName: r.firstName,
        lastName: r.lastName,
        idNumber: r.idNumber,
        category: r.category,
        shirtSize: r.shirtSize,
        paymentMethod: paymentMethod,
        paymentRef: r.paymentRef || paymentRef,
        totalAmount: r.totalAmount ?? 0,
        totalAmountBs: r.totalAmountBs ?? 0,
        currency: r.currency || undefined,
        bcvRate: r.bcvRate || undefined,
      })),
      }).catch((e) =>
        console.error("[API register-group] email organizador:", e)
      )
    );

    return NextResponse.json(
      {
        message: `Grupo inscrito exitosamente con ${participants.length} participantes`,
        count: participants.length,
        registrations: createdRegistrations.map((r) => ({
          id: r.id,
          bibNumber: r.bibNumber,
          firstName: r.firstName,
          lastName: r.lastName,
          category: r.category,
        })),
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Group registration error:", error);
    return NextResponse.json(
      { error: "Error al procesar la inscripción grupal" },
      { status: 500 }
    );
  }
}
