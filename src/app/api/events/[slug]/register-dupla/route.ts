import { db } from "@/lib/db";
import { NextRequest, NextResponse, after } from "next/server";
import { sendPreRegistrationEmail, sendOrganizerNotificationEmail } from "@/lib/email";
import { composeReglamentoEvento } from "@/lib/reglamento-documento";
import { evaluateRegistrationWindow } from "@/lib/registration-window";
import {
  calculateAge,
  edadTexto,
  parseEventCategories,
  rangoEdadDesdeCategorias,
  validateMTBCategory,
  validateGenericCategory,
  getCategoriesForSport,
  parseDateDDMMYYYY,
  type CategoryOption,
} from "@/lib/categories";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { verifyTurnstile, turnstileErrorResponse } from "@/lib/turnstile";
import { shirtSizeValuesForEvent } from "@/lib/shirt-sizes";
import {
  normalizePaymentRef,
  parsePaymentMethodsEnabled,
} from "@/lib/payment-accounts";
import { requireUser, getSessionUser } from "@/lib/user-auth";
import {
  finalizeDocument,
  cedulaVariants,
  cedulaCandidatosNormalizados,
  sqlNormalizarCedula,
} from "@/lib/cedula";
import { guardarComprobante } from "@/lib/comprobante-storage";
import { computeTakenByDistance } from "@/lib/distances";
import { isManualSoldOut, quotaWhere, QUOTA_ACTIVE_STATUSES } from "@/lib/quotas";
import { computeRegistrationAmounts } from "@/lib/bcv";

/**
 * POST /api/events/[slug]/register-dupla
 *
 * INSCRIPCIÓN EN DUPLA (2 integrantes que compiten juntos):
 *   1. SESIÓN OBLIGATORIA + rate limit (mismo estándar que /register).
 *   2. Valida a AMBOS integrantes con las MISMAS reglas del flujo
 *      individual (identidad, contacto, fecha de nacimiento 5–100 años,
 *      cédulas distintas entre sí y sin inscripción previa en el evento).
 *   3. CATEGORÍA ÚNICA compartida: la dupla compite en UNA categoría de la
 *      distancia elegida; la edad/género de CADA integrante se valida con
 *      sus propios datos (por eso el wizard solo ofrece categorías
 *      compatibles con ambos).
 *   4. COBRO: precio por persona — cada fila guarda SU monto (categoría o
 *      distancia + su propio extra de franela); el total de la dupla es la
 *      suma de ambas filas. Montos y tasa BCV congelados SERVER-SIDE.
 *   5. PAGO COMPARTIDO: método y comprobante ÚNICOS para el par. La
 *      referencia de pago vive en el integrante 1; la fila del integrante 2
 *      la lleva con sufijo "-D2" (el índice único Registration_ref_event_unique
 *      prohíbe la misma referencia literal dos veces en un evento). Cualquiera
 *      de las dos reutilizada después → rechazada por el chequeo normalizado.
 *   6. DORSALES: UNO POR INTEGRANTE — se asignan de forma atómica al
 *      APROBAR cada fila (primer número libre del lote de la categoría),
 *      igual que en el flujo individual. Pendiente/Rechazado no quema.
 *   7. CREACIÓN ATÓMICA: las 2 filas nacen en una transacción y quedan
 *      ENLAZADAS entre sí (registrationType="dupla" + recipientName/
 *      recipientCedula cruzados — sin migración de esquema).
 *   8. CORREOS: pre-registro a CADA integrante (24–48 h) + copia al
 *      organizador con ambos participantes.
 */

interface DuplaMember {
  firstName: string;
  lastName: string;
  idNumber: string;
  // Tipo de documento: 'CEDULA' | 'PASAPORTE' (default CEDULA)
  documentType?: string;
  gender: string;
  dateOfBirth: string;
  email: string;
  phone: string;
  shirtSize?: string;
}

/** Valida y normaliza UN integrante (mismas reglas anti-basura que /register).
 *  `edadMinimaEvento`: piso DINÁMICO derivado de las categorías del evento
 *  configuradas en el panel (carrera infantil 4+, 15+, etc.). Sin categorías
 *  configuradas el llamador conserva el piso LEGADO de 5. El piso compara la
 *  EDAD DE COMPETENCIA bajo la regla del evento — LA MISMA regla que
 *  /register y el wizard — y el >100 queda como anti-error tipográfico. */
function validateMember(
  m: DuplaMember,
  edadMinimaEvento: number,
  event: { date: Date; ageCalcMode?: string | null }
): { error: string } | { dob: Date } {
  if (
    !m.firstName ||
    !m.lastName ||
    !m.idNumber ||
    !m.gender ||
    !m.dateOfBirth ||
    !m.email ||
    !m.phone
  ) {
    return { error: "Faltan campos requeridos de uno de los integrantes" };
  }
  const dobParsed = m.dateOfBirth.includes("/")
    ? parseDateDDMMYYYY(m.dateOfBirth)
    : /^\d{4}-\d{2}-\d{2}$/.test(m.dateOfBirth)
      ? (() => {
          const [y, mo, d] = m.dateOfBirth.split("-").map(Number);
          return new Date(y, mo - 1, d);
        })()
      : null;
  if (!dobParsed || isNaN(dobParsed.getTime())) {
    return {
      error: `Fecha de nacimiento inválida (${m.firstName}). Formato esperado: DD/MM/YYYY`,
    };
  }
  const now = new Date();
  let ageToday = now.getFullYear() - dobParsed.getFullYear();
  const mDiff = now.getMonth() - dobParsed.getMonth();
  if (mDiff < 0 || (mDiff === 0 && now.getDate() < dobParsed.getDate()))
    ageToday--;
  if (ageToday < 0) {
    return {
      error: `La fecha de nacimiento de ${m.firstName} no puede ser futura. Verifica el año.`,
    };
  }
  if (ageToday > 100) {
    return {
      error: `Fecha de nacimiento de ${m.firstName} no válida. Verifica el año.`,
    };
  }
  // El piso compara la EDAD DE COMPETENCIA bajo la regla del evento (Año
  // Calendario por defecto) — la MISMA regla que aplica /register: un
  // muchacho que cumple el piso durante el año de la carrera pasa, aunque
  // hoy aún no lo haya cumplido.
  const competitionAge = calculateAge(
    m.dateOfBirth,
    event.date.toISOString(),
    event.ageCalcMode || "calendar_year"
  );
  if (competitionAge < edadMinimaEvento) {
    return {
      error: `${m.firstName} no alcanza la edad mínima del evento (${edadTexto(edadMinimaEvento)}), configurada en sus categorías. Verifica la fecha de nacimiento.`,
    };
  }
  return { dob: dobParsed };
}

/** Normaliza el tipo de documento de un integrante (CEDULA/EXTRANJERO/PASAPORTE/OTRO) */
function docTypeFor(m: DuplaMember): string {
  const raw = String(
    (m as { documentType?: string }).documentType || ""
  ).toUpperCase();
  return raw === "PASAPORTE"
    ? "PASAPORTE"
    : raw === "EXTRANJERO"
      ? "EXTRANJERO"
      : raw === "OTRO"
        ? "OTRO"
        : "CEDULA";
}

/** Upsert del Runner por cédula (mismo criterio que /register): documento
 * canónico con letra del tipo elegido y búsqueda tolerante por variantes */
async function upsertRunner(m: DuplaMember, dob: Date): Promise<string | null> {
  try {
    const docType = docTypeFor(m);
    const cedulaNorm = finalizeDocument(docType, m.idNumber || "");
    const payload = {
      cedula: cedulaNorm,
      documentType: docType,
      nombres: String(m.firstName).trim(),
      apellidos: String(m.lastName).trim(),
      fechaNacimiento: dob,
      genero: m.gender === "F" ? "F" : "M",
      email: String(m.email).trim(),
      telefono: String(m.phone).trim(),
      tallaFranela: m.shirtSize ? String(m.shirtSize) : null,
    };
    const runnerVariants = cedulaVariants(cedulaNorm);
    const existing = runnerVariants.length
      ? await db.runner.findFirst({
          where: { OR: runnerVariants.map((v) => ({ cedula: v })) },
        })
      : null;
    if (existing) {
      await db.runner.update({
        where: { id: existing.id },
        data: {
          nombres: payload.nombres,
          apellidos: payload.apellidos,
          fechaNacimiento: payload.fechaNacimiento,
          genero: payload.genero,
          email: payload.email,
          telefono: payload.telefono,
          documentType: payload.documentType,
          tallaFranela: payload.tallaFranela ?? existing.tallaFranela,
        },
      });
      return existing.id;
    }
    const created = await db.runner.create({ data: payload });
    return created.id;
  } catch (err) {
    console.error("[API register-dupla] Runner upsert omitido:", err);
    return null;
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const limit = rateLimit(request, RATE_LIMITS.register);
    if (!limit.success) {
      return NextResponse.json(
        { error: "Demasiadas solicitudes. Intenta de nuevo en unos segundos." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
      );
    }

    // SESIÓN OBLIGATORIA (server-side), igual que el flujo individual
    const authError = await requireUser(request);
    if (authError) return authError;
    // Sesión resuelta (requireUser garantizó que existe): se usa para vincular
    // la ficha del atleta cuando uno de los dos integrantes es el propio
    // usuario de la sesión (correo coincidente).
    const session = await getSessionUser(request);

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
    // Igual que el flujo individual: token del widget del Paso 3 validado
    // contra siteverify (fail-closed) antes de tocar la BD.
    const turnstile = await verifyTurnstile(request, body?.captchaToken);
    if (!turnstile.ok) {
      return turnstileErrorResponse(turnstile);
    }

    const {
      member,
      partner,
      category,
      distanceId,
      team,
      estado,
      ciudad,
      // País de residencia (admite internacionales; default Venezuela)
      pais,
      emergencyContact,
      emergencyPhone,
      emergRelation,
      paymentMethod,
      paymentRef,
      // Banco EMISOR del Pago Móvil (desde qué banco pagó el par)
      paymentBank,
      paymentProof,
      waiverAccepted,
      // Aceptación del Reglamento General de Competencia (obligatoria;
      // el servidor guarda el snapshot de auditoría en AMBAS inscripciones)
      reglamentoAccepted,
      mtbProfile,
    } = body as {
      member: DuplaMember;
      partner: DuplaMember;
      category: string;
      distanceId?: string;
      team?: string;
      estado?: string;
      ciudad?: string;
      pais?: string;
      emergencyContact?: string;
      emergencyPhone?: string;
      emergRelation?: string;
      paymentMethod: string;
      paymentRef?: string;
      paymentBank?: string;
      paymentProof?: string;
      waiverAccepted: boolean;
      reglamentoAccepted: boolean;
      mtbProfile?: string;
    };

    if (!member || !partner) {
      return NextResponse.json(
        { error: "Faltan los datos de los integrantes de la dupla" },
        { status: 400 }
      );
    }

    // ── El evento se carga ANTES de validar a los integrantes: la edad
    // mínima de la dupla es DINÁMICA, derivada de las categorías que el
    // organizador configuró en el panel (mismo criterio que /register y el
    // wizard — carrera infantil 4+, carrera 15+, sin valores quemados).
    const event = await db.event.findUnique({ where: { slug } });
    if (!event) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    // ── BORRADOR (clonación de eventos): published = 0 → sin inscripciones ──
    // Idéntico al guard del registro individual: el clon inactivo responde
    // 404 (como un evento inexistente) hasta que el admin lo active.
    if (!event.published) {
      return NextResponse.json({ error: "Evento no encontrado" }, { status: 404 });
    }

    // Piso de edad del evento: el MENOR minAge de sus categorías. Sin
    // categorías configuradas → piso legado de 5 (compatibilidad).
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

    // ── Validación de ambos integrantes (con el piso dinámico) ──
    const v1 = validateMember(member, edadMinimaEvento, event);
    if ("error" in v1) return NextResponse.json({ error: v1.error }, { status: 400 });
    const v2 = validateMember(partner, edadMinimaEvento, event);
    if ("error" in v2) return NextResponse.json({ error: v2.error }, { status: 400 });

    const cedula1 = (member.idNumber || "").toUpperCase().trim();
    const cedula2 = (partner.idNumber || "").toUpperCase().trim();
    if (!cedula1 || !cedula2 || cedula1 === cedula2) {
      return NextResponse.json(
        {
          error:
            "Los dos integrantes de la dupla deben tener cédulas DISTINTAS",
        },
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
    // La dupla compite junta: sin categoría no hay lote de dorsales ni cobro
    if (!category) {
      return NextResponse.json(
        { error: "No se asignó una categoría compatible con ambos integrantes" },
        { status: 400 }
      );
    }

    // (La carga del evento y su guard de publicación viven MÁS ARRIBA:
    // la edad mínima dinámica de las categorías rige la validación de los
    // integrantes antes que cualquier otra regla.)

    // ── Métodos y pasarelas habilitados (mismo guard server-side que
    // /register): la selección explícita del panel manda también en dupla.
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
    // /register, aplicado a los DOS integrantes de la dupla: el formulario
    // muestra solo las tallas habilitadas y aquí se refuerza server-side;
    // evento legado sin configuración → fallback clásico sin fallar.
    {
      const garmentActive = !!event.includesJersey || !!event.hasShirt;
      if (garmentActive) {
        const allowedSizes = shirtSizeValuesForEvent(
          event,
          !!event.includesJersey
        );
        for (const talla of [member?.shirtSize, partner?.shirtSize]) {
          if (!talla) continue;
          if (!allowedSizes.includes(String(talla).trim().toUpperCase())) {
            return NextResponse.json(
              {
                error: `La talla «${talla}» no está disponible para este evento. Tallas habilitadas: ${allowedSizes.join(", ")}`,
              },
              { status: 400 }
            );
          }
        }
      }
    }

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

    // ── Cupo global: la dupla consume 2 — CUPO REAL: solo APPROVED + PENDING ──
    // (las rechazadas/eliminadas ya liberaron su cupo)
    if (isManualSoldOut((event as { soldOutManual?: boolean | number }).soldOutManual)) {
      return NextResponse.json(
        { error: "CUPOS AGOTADOS — la inscripción de este evento está cerrada." },
        { status: 403 }
      );
    }
    const regCount = await db.registration.count({ where: quotaWhere(event.id) });
    if (regCount + 2 > event.maxParticipants) {
      return NextResponse.json(
        { error: "CUPOS AGOTADOS — El evento no tiene 2 cupos disponibles para la dupla" },
        { status: 400 }
      );
    }

    // ── Distancia elegida (mismas reglas que /register, cupo para 2) ──
    interface DistRow {
      id: string;
      label: string;
      maxParticipants: number;
      active: boolean;
      price: number;
      currency: string;
      discapacidadEnabled: boolean;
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
      if (match.maxParticipants > 0) {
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
          const taken =
            computeTakenByDistance(
              regs,
              catRows,
              distRows.map((x) => x.id)
            ).get(match.id) || 0;
          if (taken + 2 > match.maxParticipants) {
            return NextResponse.json(
              {
                error: `La distancia "${match.label}" no tiene 2 cupos libres (quedan ${Math.max(
                  0,
                  match.maxParticipants - taken
                )}).`,
              },
              { status: 400 }
            );
          }
        } catch {
          // Sin conteo propio: aplica el cupo global
        }
      }
    }

    // Evento con pestañas activas sin categorías generales → exigir elección
    if (!chosenDistance && distRows.some((d) => d.active)) {
      try {
        const generalCount = await db.category.count({
          where: { eventId: event.id, distanceId: null },
        });
        if (generalCount === 0) {
          return NextResponse.json(
            { error: "Selecciona una distancia para la dupla" },
            { status: 400 }
          );
        }
      } catch {
        // No bloquea el flujo clásico
      }
    }

    // ── Cédulas sin inscripción previa en ESTE evento ──
    // Comparación NORMALIZADA en SQL (misma que /register y /check-cedula):
    // el valor guardado se compara limpio (mayúsculas, sin espacios/puntos/
    // guiones) contra los candidatos de las 2 cédulas — un formato histórico
    // punteado («V-12.345.678») jamás se escapa del duplicado.
    const dupCandidatos = [
      ...new Set([
        ...cedulaCandidatosNormalizados(cedula1),
        ...cedulaCandidatosNormalizados(cedula2),
      ]),
    ];
    let existingRegs: Array<{ idNumber: string }> = [];
    if (dupCandidatos.length) {
      const dupPlaceholders = dupCandidatos.map(() => "?").join(", ");
      existingRegs = (await db.$queryRawUnsafe(
        `SELECT r.idNumber FROM Registration r
          WHERE r.eventId = ?
            AND ${sqlNormalizarCedula("r.idNumber")} IN (${dupPlaceholders})`,
        event.id,
        ...dupCandidatos
      )) as Array<{ idNumber: string }>;
    }
    if (existingRegs.length > 0) {
      const dupes = existingRegs
        .map((r) => r.idNumber)
        .join(", ");
      return NextResponse.json(
        {
          error: `Ya existe una inscripción con esta cédula para este evento: ${dupes}`,
        },
        { status: 400 }
      );
    }

    // ── Referencia de pago única por evento (compartida SOLO por el par) ──
    const refNorm = normalizePaymentRef(paymentRef || "");
    // La fila del integrante 2 lleva la MISMA referencia con sufijo "-D2":
    // el índice único (eventId, paymentRef) prohíbe el valor literal repetido,
    // y el sufijo mantiene visible que ambas filas son UN mismo pago.
    const partnerRef = refNorm ? `${String(paymentRef || "").trim()}-D2` : "";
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
          {
            error:
              "Esta referencia de pago ya fue registrada en este evento. Cada inscripción debe tener su propia referencia.",
          },
          { status: 400 }
        );
      }
    }

    // ── Categoría compartida: resolución por nombre (+ pestaña) ──
    const categoryName = String(category || "");
    let categoryId: string | null = null;
    try {
      const base = { eventId: event.id, name: categoryName };
      const match = chosenDistance
        ? await db.category.findFirst({
            where: { ...base, distanceId: chosenDistance.id },
          })
        : await db.category.findFirst({ where: base });
      // Sin pestaña elegida, la categoría puede señalar su distancia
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
        }
      }
      categoryId = match?.id ?? null;
    } catch {
      categoryId = null;
    }

    // ── Validación de categoría POR INTEGRANTE (solo MTB, igual que /register) ──
    // La categoría es compartida pero la edad y el género de cada integrante
    // se validan con sus propios datos.
    if (event.sportType === "mtb") {
      const legacyCats: CategoryOption[] = parseEventCategories(
        event.categories,
        "mtb"
      );
      for (const m of [member, partner]) {
        const age = calculateAge(
          m.dateOfBirth,
          event.date.toISOString(),
          event.ageCalcMode || "calendar_year"
        );
        let validation: { valid: boolean; error?: string };
        if (legacyCats.length > 0) {
          validation = validateMTBCategory(
            categoryName,
            age,
            legacyCats,
            m.gender,
            mtbProfile
          );
        } else {
          let servedCats: CategoryOption[];
          try {
            const dbCats = await db.category.findMany({
              where: { eventId: event.id },
            });
            servedCats =
              dbCats.length > 0
                ? dbCats.map((c) => ({
                    value: c.name,
                    label: c.name,
                    minAge: c.minAge,
                    maxAge: c.maxAge,
                    gender:
                      c.gender === "M" || c.gender === "F" ? c.gender : undefined,
                  }))
                : getCategoriesForSport("mtb");
          } catch {
            servedCats = getCategoriesForSport("mtb");
          }
          validation = validateGenericCategory(
            categoryName,
            age,
            servedCats,
            m.gender
          );
        }
        if (!validation.valid) {
          return NextResponse.json(
            {
              error: `${m.firstName}: ${
                validation.error ||
                "categoría no válida para su edad o género"
              }`,
            },
            { status: 400 }
          );
        }
      }
    }

    // ── EDAD DE COMPETENCIA vs CATEGORÍAS (no-MTB) — regla del evento ──
    // La categoría de la dupla es COMPARTIDA: bajo la regla de edad del
    // evento (ageCalcMode — Año Calendario por defecto) debe existir UNA
    // fila que acepte a AMBOS integrantes. Si ninguna fila encaja (típicamente
    // un menor de 15 en un evento cuya categoría más joven empieza en 15), la
    // inscripción se RECHAZA con 400; y si la fila resuelta por nombre no le
    // corresponde por edad a alguno de los dos, se REASIGNA a la mejor fila
    // que sí acepte a ambos (dupla preferida, rango más estrecho) — la
    // reasignación ocurre ANTES del snapshot de precios, que salen de
    // categoryId. Pestaña vacía y sin generales → sin bloqueo (compatibilidad).
    if (event.sportType !== "mtb") {
      try {
        const age1 = calculateAge(
          member.dateOfBirth,
          event.date.toISOString(),
          event.ageCalcMode || "calendar_year"
        );
        const age2 = calculateAge(
          partner.dateOfBirth,
          event.date.toISOString(),
          event.ageCalcMode || "calendar_year"
        );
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
          const fitsBoth = (c: { minAge: number; maxAge: number }) =>
            age1 >= c.minAge &&
            (c.maxAge === 0 || c.maxAge >= 100 || age1 <= c.maxAge) &&
            age2 >= c.minAge &&
            (c.maxAge === 0 || c.maxAge >= 100 || age2 <= c.maxAge);
          const fitting = poolRows.filter(fitsBoth);
          if (fitting.length === 0) {
            return NextResponse.json(
              {
                error: `Ninguna categoría del evento acepta las edades de competencia de los dos integrantes (${age1} y ${age2} años) bajo la regla de edad del evento. No se completó la inscripción.`,
              },
              { status: 400 }
            );
          }
          const resolved = categoryId
            ? poolRows.find((c) => c.id === categoryId)
            : undefined;
          if (resolved && !fitsBoth(resolved)) {
            const duplaRows = fitting.filter(
              (c) =>
                (c as { modality?: string }).modality === "DUPLA" ||
                /dupla|pareja/i.test(c.name)
            );
            const candidates = duplaRows.length > 0 ? duplaRows : fitting;
            const pick = candidates.slice().sort(
              (a, b) => a.maxAge - a.minAge - (b.maxAge - b.minAge)
            )[0];
            if (pick && pick.id !== resolved.id) {
              categoryId = pick.id;
            }
          }
        }
      } catch {
        // Si la verificación falla, no bloquea el flujo (compatibilidad)
      }
    }

    // ── Montos SERVER-SIDE por integrante (tasa BCV congelada) ──
    // COBRO POR PERSONA: cada fila guarda su propio monto; el total de la
    // dupla es la suma. Precedencia idéntica a /register: categoría real →
    // precio de la pestaña → precio del evento. Extra de franela PROPIO
    // (OPTIONAL + talla de cada integrante).
    let basePrice = event.price || 0;
    if (categoryId) {
      try {
        const catRow = await db.category.findUnique({
          where: { id: categoryId },
          select: { price: true },
        });
        if (catRow) basePrice = catRow.price;
        else if (chosenDistance) basePrice = chosenDistance.price;
      } catch {
        if (chosenDistance) basePrice = chosenDistance.price;
      }
    } else if (chosenDistance) {
      basePrice = chosenDistance.price;
    }

    const shirtExtraFor = (m: DuplaMember): number =>
      event.hasShirtOption === "OPTIONAL" &&
      m.shirtSize &&
      typeof event.shirtPrice === "number" &&
      event.shirtPrice > 0
        ? event.shirtPrice
        : 0;

    const [amounts1, amounts2] = await Promise.all([
      computeRegistrationAmounts({
        eventCurrency: (event as { currency?: string }).currency,
        distanceCurrency: chosenDistance?.currency,
        baseTotal: basePrice + shirtExtraFor(member),
        clientRate: null,
      }),
      computeRegistrationAmounts({
        eventCurrency: (event as { currency?: string }).currency,
        distanceCurrency: chosenDistance?.currency,
        baseTotal: basePrice + shirtExtraFor(partner),
        clientRate: null,
      }),
    ]);

    // ── Runners (upsert por cédula, mejora de datos no bloqueante) ──
    const [runnerId1, runnerId2] = await Promise.all([
      upsertRunner(member, v1.dob),
      upsertRunner(partner, v2.dob),
    ]);

    // ── Vinculación cuenta ↔ ficha del atleta (User.runnerId) ──
    // Si el integrante 1 o 2 de la dupla ES el usuario de la sesión (su
    // correo), su cuenta se queda con la ficha vinculada — el panel de
    // Usuarios deja de mostrar la ficha en blanco. Nunca se roba la ficha de
    // otra cuenta y un fallo no bloquea la dupla.
    try {
      if (session && !session.runnerId) {
        const candidates = [
          { runnerId: runnerId1, email: member?.email },
          { runnerId: runnerId2, email: partner?.email },
        ];
        for (const c of candidates) {
          if (!c.runnerId) continue;
          if (
            String(c.email || "").trim().toLowerCase() !==
            session.email.toLowerCase()
          )
            continue;
          const owned = await db.user.findFirst({
            where: { runnerId: c.runnerId, NOT: { id: session.id } },
          });
          if (!owned) {
            await db.user.update({
              where: { id: session.id },
              data: { runnerId: c.runnerId },
            });
            break; // una cuenta = una ficha: el primero que coincide gana
          }
        }
      }
    } catch (linkErr) {
      console.error(
        "[API register-dupla] Vinculación user↔runner omitida:",
        linkErr
      );
    }

    // ── Creación ATÓMICA de las 2 filas enlazadas ──
    const nombre2 = `${partner.firstName} ${partner.lastName}`.trim();
    const nombre1 = `${member.firstName} ${member.lastName}`.trim();
    const emergency = {
      estado: estado || "",
      ciudad: ciudad || "",
      // País de residencia del par (snapshot)
      pais: pais ? String(pais).trim() : "Venezuela",
      emergName: emergencyContact || "",
      emergPhone: emergencyPhone || "",
      emergRelation: emergRelation || "",
      emergencyContact: emergencyContact || "",
      emergencyPhone: emergencyPhone || "",
      // Banco EMISOR/ORIGEN del pago compartido (Pago Móvil, Transferencia
      // Nacional, Zelle y Divisas)
      paymentBank:
        ["movil", "transferencia", "zelle", "divisas"].includes(
          String(paymentMethod || "")
        )
          ? String(paymentBank || "").trim()
          : "",
    };
    const docType1 = docTypeFor(member);
    const docType2 = docTypeFor(partner);

    // SNAPSHOT DE AUDITORÍA del reglamento — UNA sola composición para las
    // DOS inscripciones de la dupla (misma versión, mismo texto aceptado).
    // Nunca lanza: fallo → ambas inscripciones siguen con reglamentoVersion="".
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

    // COMPROBANTE DE PAGO → storage /comprobantes/{eventId}/ — UNA sola
    // subida para la dupla (la dupla paga junta): la misma URL pública en
    // ambas filas, nunca base64 en la BD. Sin storage configurado o con
    // fallo, degrada a la data URL para no romper la inscripción.
    const comprobante = paymentProof
      ? await guardarComprobante(event.id, paymentProof)
      : null;

    let registrationA;
    let registrationB;
    try {
      [registrationA, registrationB] = await db.$transaction([
        db.registration.create({
          data: {
            eventId: event.id,
            runnerId: runnerId1,
            firstName: member.firstName,
            lastName: member.lastName,
            email: member.email,
            phone: member.phone,
            idNumber: cedula1,
            gender: member.gender,
            // Documento del integrante 1
            documentType: docType1,
            dateOfBirth: member.dateOfBirth,
            shirtSize: member.shirtSize || "",
            category: categoryName,
            team: team || "",
            club: team || "",
            ...emergency,
            totalAmount: amounts1.total,
            totalAmountBs: amounts1.totalBs,
            bcvRate: amounts1.rate,
            currency: amounts1.currency,
            paymentMethod: paymentMethod || "",
            paymentRef: paymentRef || "",
            paymentProofUrl: comprobante?.url || null,
            registrationType: "dupla",
            // Enlace cruzado de la dupla (sin migración de esquema)
            recipientName: nombre2,
            recipientCedula: cedula2,
            waiverAccepted: waiverAccepted || false,
            ...reglamentoSnapshotData,
            status: "PENDING",
            bibNumber: null,
            categoryId,
            distanceId: chosenDistance?.id ?? null,
            distanceLabel: chosenDistance?.label ?? "",
          },
        }),
        db.registration.create({
          data: {
            eventId: event.id,
            runnerId: runnerId2,
            firstName: partner.firstName,
            lastName: partner.lastName,
            email: partner.email,
            phone: partner.phone,
            idNumber: cedula2,
            gender: partner.gender,
            // Documento del integrante 2
            documentType: docType2,
            dateOfBirth: partner.dateOfBirth,
            shirtSize: partner.shirtSize || "",
            category: categoryName,
            team: team || "",
            club: team || "",
            ...emergency,
            totalAmount: amounts2.total,
            totalAmountBs: amounts2.totalBs,
            bcvRate: amounts2.rate,
            currency: amounts2.currency,
            paymentMethod: paymentMethod || "",
            paymentRef: partnerRef,
            paymentProofUrl: comprobante?.url || null,
            registrationType: "dupla",
            recipientName: nombre1,
            recipientCedula: cedula1,
            waiverAccepted: waiverAccepted || false,
            ...reglamentoSnapshotData,
            status: "PENDING",
            bibNumber: null,
            categoryId,
            distanceId: chosenDistance?.id ?? null,
            distanceLabel: chosenDistance?.label ?? "",
          },
        }),
      ]);
    } catch (txErr) {
      console.error("[API register-dupla] Transacción fallida:", txErr);
      return NextResponse.json(
        { error: "No se pudo registrar la dupla. Intenta de nuevo." },
        { status: 500 }
      );
    }

    // ── Conciliación automática de pagos sin ficha (misma que /register) ──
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
              matchedRegistrationId: registrationA.id,
              matchedAt: new Date(),
            },
          });
        }
      }
    } catch (matchErr) {
      console.error("[API register-dupla] Conciliación omitida:", matchErr);
    }

    // ── Correos: pre-registro a CADA integrante + copia al organizador ──
    // REGLA DE ENVÍO INDIVIDUAL (dupla):
    //  - Integrante 1 (titular): recibo SIEMPRE que su correo sea válido.
    //  - Integrante 2: recibo SOLO si su correo es válido Y DISTINTO del 1 —
    //    si ambos comparten buzón sale UN solo recibo (sin duplicar correos).
    //  - Cada recibo muestra el MONTO INDIVIDUAL exacto de ese corredor (lo
    //    que eligió: kit/maillot propio) con tasa BCV y conversión a Bs, más
    //    una caja que aclara el TOTAL REAL pagado por la dupla (suma de las
    //    2 filas congeladas — no 2× un solo monto).
    // FIABILIDAD: los 3 envíos van en callbacks after() SEPARADOS (si uno
    // falla no bloquea a los demás) y las funciones de envío reintentan
    // automáticamente rate-limit/fallos transitorios de Resend (email.ts).
    const distLabel = registrationA.distanceLabel || event.distance;
    const eventDateIso = event.date.toISOString();

    const EMAIL_VALIDO_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    const email1 = String(registrationA.email || "").trim();
    const email2 = String(registrationB.email || "").trim();
    const enviarA1 = EMAIL_VALIDO_RE.test(email1);
    const enviarA2 =
      EMAIL_VALIDO_RE.test(email2) &&
      email2.toLowerCase() !== email1.toLowerCase(); // exige distinto del 1
    if (email1 && !enviarA1) {
      console.warn(
        `[API register-dupla] Correo integrante 1 inválido — recibo no enviado (${email1.slice(0, 60)})`
      );
    }
    if (email2 && EMAIL_VALIDO_RE.test(email2) && !enviarA2) {
      console.warn(
        "[API register-dupla] Ambos integrantes comparten el mismo correo — se envía UN solo recibo (integrante 1)"
      );
    } else if (email2 && !EMAIL_VALIDO_RE.test(email2)) {
      console.warn(
        `[API register-dupla] Correo integrante 2 inválido — recibo no enviado (${email2.slice(0, 60)})`
      );
    }

    // Totales REALES de la dupla (suma de las 2 filas congeladas, NO 2×)
    const totalDupla =
      (registrationA.totalAmount || 0) + (registrationB.totalAmount || 0);
    const totalDuplaBs =
      (registrationA.totalAmountBs || 0) + (registrationB.totalAmountBs || 0);
    const duplaContext = {
      totalDupla,
      totalDuplaBs,
      currency: amounts1.currency,
    };

    // Kit/maillot elegido por CADA integrante (lo que diferencia sus montos).
    // Mismo criterio del cobro server-side: solo OPTIONAL con talla + precio
    // añade dinero; INCLUDED lo trae; NONE sin maillot no tiene kit.
    const garmentLabel = event.includesJersey ? "maillot" : "franela";
    const kitLabelDe = (m: DuplaMember): string | undefined => {
      const opcion = String(event.hasShirtOption || "");
      if (event.includesJersey) {
        if (opcion === "OPTIONAL") {
          if (m.shirtSize && shirtExtraFor(m) > 0) {
            return `Con maillot (talla ${m.shirtSize}, +$${Number(event.shirtPrice).toFixed(2)} incluidos en tu monto)`;
          }
          return "Sin maillot";
        }
        return m.shirtSize
          ? `Maillot incluido (talla ${m.shirtSize})`
          : "Maillot incluido";
      }
      if (opcion === "OPTIONAL") {
        if (m.shirtSize && shirtExtraFor(m) > 0) {
          return `Con franela (talla ${m.shirtSize}, +$${Number(event.shirtPrice).toFixed(2)} incluidos en tu monto)`;
        }
        return "Sin franela";
      }
      if (opcion === "INCLUDED") {
        return m.shirtSize
          ? `Franela incluida (talla ${m.shirtSize})`
          : "Franela incluida";
      }
      return undefined; // NONE sin maillot: sin concepto de kit
    };
    const kitLabel1 = kitLabelDe(member);
    const kitLabel2 = kitLabelDe(partner);

    // Banco EMISOR/ORIGEN del pago compartido (sale en el recibo de cada
    // integrante, como en /register)
    const bancoEmisor = [
      "movil",
      "transferencia",
      "zelle",
      "divisas",
    ].includes(String(paymentMethod || ""))
      ? String(paymentBank || "").trim() || undefined
      : undefined;

    // Recibo individual de un integrante: sus datos + SU monto congelado +
    // contexto de dupla (nota de recibo individual + total real de la dupla)
    const datosRecibo = (reg: typeof registrationA, kitNote?: string) => ({
      firstName: reg.firstName,
      lastName: reg.lastName,
      email: reg.email,
      eventTitle: event.title,
      eventDate: eventDateIso,
      eventLocation: event.location,
      eventDistance: distLabel,
      category: categoryName,
      paymentMethod: paymentMethod,
      paymentBank: bancoEmisor,
      distanceLabel: distLabel || undefined,
      totalAmount: reg.totalAmount || undefined,
      currency: reg.currency || undefined,
      bcvRate: reg.bcvRate || undefined,
      totalAmountBs: reg.totalAmountBs || undefined,
      kitNote,
      duplaContext,
    });

    // Correos con after(): se ejecutan DESPUÉS de responder sin que el freeze
    // del lambda de Vercel los mate (un .catch() sin await muere a mitad del
    // envío — por eso no llegaban los correos de pre-inscripción).
    if (enviarA1) {
      after(() =>
        sendPreRegistrationEmail(datosRecibo(registrationA, kitLabel1)).catch(
          (e) => console.error("[API register-dupla] email integrante 1:", e)
        )
      );
    }

    if (enviarA2) {
      after(() =>
        sendPreRegistrationEmail(datosRecibo(registrationB, kitLabel2)).catch(
          (e) => console.error("[API register-dupla] email integrante 2:", e)
        )
      );
    }

    after(() =>
      sendOrganizerNotificationEmail({
      eventTitle: event.title,
      eventDate: eventDateIso,
      eventLocation: event.location,
      eventDistance: event.distance,
      notificationEmails: (event as { notificationEmails?: string })
        .notificationEmails || "",
      // Copia del organizador: tabla con AMBOS integrantes, opción/kit y
      // MONTO INDIVIDUAL de cada uno en su fila, y al pie el Total declarado
      // (suma real de ambos montos — la plantilla nunca asume 2×).
      isDupla: true,
      participants: [
        {
          firstName: registrationA.firstName,
          lastName: registrationA.lastName,
          idNumber: registrationA.idNumber,
          email: registrationA.email,
          phone: registrationA.phone,
          gender: registrationA.gender,
          dateOfBirth: registrationA.dateOfBirth,
          shirtSize: registrationA.shirtSize ?? undefined,
          kitLabel: kitLabel1,
          category: registrationA.category,
          team: registrationA.team,
          estado: registrationA.estado,
          ciudad: registrationA.ciudad,
          paymentMethod: registrationA.paymentMethod,
          paymentRef: registrationA.paymentRef,
          totalAmount: registrationA.totalAmount ?? 0,
          totalAmountBs: registrationA.totalAmountBs ?? 0,
          currency: registrationA.currency || undefined,
          bcvRate: registrationA.bcvRate || undefined,
        },
        {
          firstName: registrationB.firstName,
          lastName: registrationB.lastName,
          idNumber: registrationB.idNumber,
          email: registrationB.email,
          phone: registrationB.phone,
          gender: registrationB.gender,
          dateOfBirth: registrationB.dateOfBirth,
          shirtSize: registrationB.shirtSize ?? undefined,
          kitLabel: kitLabel2,
          category: registrationB.category,
          team: registrationB.team,
          estado: registrationB.estado,
          ciudad: registrationB.ciudad,
          paymentMethod: registrationB.paymentMethod,
          paymentRef: registrationB.paymentRef,
          totalAmount: registrationB.totalAmount ?? 0,
          totalAmountBs: registrationB.totalAmountBs ?? 0,
          currency: registrationB.currency || undefined,
          bcvRate: registrationB.bcvRate || undefined,
        },
      ],
      }).catch((e) =>
        console.error("[API register-dupla] email organizador:", e)
      )
    );

    return NextResponse.json(
      {
        primary: registrationA,
        partner: registrationB,
        dupla: true,
        // Totales combinados de la dupla (suma de ambas filas congeladas)
        combined: {
          totalAmount:
            (registrationA.totalAmount || 0) + (registrationB.totalAmount || 0),
          totalAmountBs:
            (registrationA.totalAmountBs || 0) +
            (registrationB.totalAmountBs || 0),
          currency: amounts1.currency,
          bcvRate: amounts1.rate,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[API register-dupla] Error:", err);
    return NextResponse.json(
      {
        error: "Error al procesar la inscripción en dupla",
        detail: String(err).slice(0, 300),
      },
      { status: 500 }
    );
  }
}
