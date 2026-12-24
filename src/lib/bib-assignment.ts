import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import {
  bibBoxLabelFor,
  parseBibBoxCuts,
} from "@/lib/payment-accounts";
import {
  computeOrderedLotRanges,
  sortCategoriesByLotPriority,
  modalityTokens,
  RESERVA_PRESENCIAL,
} from "@/lib/bib-lots";
import { calculateAge } from "@/lib/categories";
import { isDiscapacidadCategory } from "@/lib/discapacidad";

/**
 * Asignación atómica de dorsales (tramos correlativos por categoría):
 *
 * - El dorsal se asigna SOLO cuando la inscripción se APRUEBA (o al registrar
 *   una inscripción presencial ya verificada). Las PENDING/REJECTED quedan con
 *   bibNumber NULL y NO queman números.
 * - REGLA DEL ORGANIZADOR: los números más bajos son para ÉLITE, luego
 *   Juvenil y de ahí de menor a mayor edad. Un corredor SOLO recibe números
 *   dentro del TRAMO PROPIO de su categoría (bibStart–bibEnd configurado en
 *   el generador) — NUNCA un número de otra categoría (sin mezclar Libre con
 *   Juvenil). Tramos consecutivos de varias categorías pueden compartir la
 *   misma CAJA FÍSICA de entrega (Caja 1 = 1–99): la caja solo agrupa los
 *   números para retirar kits, jamás comparte la asignación.
 *   Si el tramo está lleno, se devuelve un motivo claro (no se roba un número
 *   de otra categoría ni se usa un fallback global).
 * - Las RESERVAS MANUALES (dorsal fijado a mano en una inscripción PENDIENTE,
 *   ej. #5 para un corredor puntual) están en takenSet y el motor las salta:
 *   al aprobar esa inscripción se confirma su número tal cual.
 * - Si la categoría no tiene tramo explícito (bibStart/bibEnd), se calcula un
 *   LOTE IMPLÍCITO ordenado (Élite → Juvenil → menor a mayor edad) con el
 *   MARGEN de RESERVA_PRESENCIAL (10) números por categoría para el sábado.
 * - El fallback global (1..max) SOLO aplica si el evento no tiene ninguna
 *   categoría configurada (no hay orden posible).
 * - El índice único parcial (eventId, bibNumber) en BD es la última barrera
 *   contra duplicados por carreras simultáneas; ante conflicto se reintenta
 *   con el siguiente número libre DENTRO del mismo tramo.
 */

export interface BibAssignmentResult {
  bibNumber: number | null;
  bibBoxLabel: string | null;
  reason?: string;
}

/** Busca el primer número libre en [from..to] que no esté en taken */
function firstFree(from: number, to: number, taken: Set<number>): number | null {
  for (let n = from; n <= to; n++) {
    if (!taken.has(n)) return n;
  }
  return null;
}

/** Edad del corredor a la fecha del evento con el MISMO criterio que el
 *  registro (event.date + ageCalcMode); 0 si la fecha es ilegible — el
 *  encaje por edad no debe bloquear la asignación. */
function ageOfRegistration(
  dateOfBirth: string,
  event: { date?: Date | string | null; ageCalcMode?: string | null }
): number {
  try {
    if (!dateOfBirth) return 0;
    const evDate = event.date
      ? event.date instanceof Date
        ? event.date.toISOString()
        : String(event.date)
      : new Date().toISOString().slice(0, 10);
    return calculateAge(dateOfBirth, evDate, event.ageCalcMode || "calendar_year");
  } catch {
    return 0;
  }
}

/** El género de la categoría admite al corredor (criterio del formulario:
 *  MIXTO/MIX/ALL/OPEN/vacío aceptan a cualquiera; si no, coincidencia exacta) */
function genderMatches(
  catGender: string | null | undefined,
  runnerGender: string
): boolean {
  const g = (catGender || "").trim().toUpperCase();
  if (!g || g === "MIXTO" || g === "MIX" || g === "ALL" || g === "OPEN") return true;
  return g === (runnerGender || "").trim().toUpperCase();
}

interface ResolvableCategory {
  id: string;
  name: string;
  distanceId: string | null;
  minAge: number | null;
  maxAge: number | null;
  gender: string | null;
  isDiscapacidad: boolean | null;
}

/**
 * Mejor fila de un pool para el corredor: encaje por edad/género (género
 * exacto primero y rango de edad más estrecho, igual que la auto-asignación
 * del formulario); sin encaje, la primera del orden canónico
 * (Élite → Juvenil → menor edad). Jamás lanza.
 */
function pickForPool(
  pool: ResolvableCategory[],
  age: number,
  runnerGender: string
): ResolvableCategory | null {
  if (pool.length === 0) return null;
  const fits = pool.filter((c) => {
    const min = c.minAge == null ? 0 : c.minAge;
    const max = c.maxAge == null || c.maxAge >= 999 ? 999 : c.maxAge;
    return age >= min && age <= max && genderMatches(c.gender, runnerGender);
  });
  if (fits.length === 0) {
    return sortCategoriesByLotPriority(pool)[0] || null;
  }
  const exact = fits.filter(
    (c) => (c.gender || "").trim().toUpperCase() === runnerGender
  );
  return [...(exact.length > 0 ? exact : fits)].sort(
    (a, b) =>
      (a.maxAge ?? 999) - (a.minAge ?? 0) - ((b.maxAge ?? 999) - (b.minAge ?? 0))
  )[0];
}

/**
 * Resuelve la categoría REAL de una inscripción guardada SIN categoryId
 * (categoryId null). Ocurre con categorías sintéticas del formulario —
 * pestaña de Caminata 5K / 10K Silla de Ruedas sin fila para ese corredor,
 * o filas renombradas después de inscribirse — y sin resolución la
 * aprobación no asigna dorsal (queda "pendiente para asignación").
 *
 * Cadena (replica el criterio del formulario, JAMÁS cruza a otra pestaña):
 *   1. Nombre exacto del snapshot dentro de SU pestaña (distanceId);
 *   2. mejor encaje por edad/género de esa pestaña, consciente de
 *      Discapacidad: con la casilla marcada se prefieren las filas
 *      Discapacidad de la pestaña; si la pestaña NO tiene filas Discapacidad,
 *      SUS filas (especiales/Mixto tipo "15 - 99 SILLA" / "15 - 99 CAMINATA")
 *      SON su categoría/modalidad y aportan su lote — la pestaña NUNCA se
 *      salta: sin resolución la aprobación quedaría "pendiente por
 *      asignación" teniendo el lote Desde–Hasta configurado;
 *   3. primera del orden canónico de la pestaña (Élite → Juvenil → edad);
 *   4. si la pestaña no tiene filas, lo mismo sobre las generales del
 *      evento (sin distancia); sin pestaña, sobre todas las categorías;
 *   5. la fila con el NOMBRE EXACTO del snapshot en todo el evento, SIN
 *      filtrar por edad/género (categoría especial Mixto / Silla / Caminata
 *      con su lote configurado: la fila ES la correcta aunque el rango no
 *      contenga al corredor) — solo filas Discapacidad para quien declaró
 *      discapacidad, y viceversa;
 *   6. ÚLTIMO RECURSO INCONDICIONAL (llega aquí con pestaña vacía, aislamiento
 *      Discapacidad sin filas que casen, o cualquier combinación sin
 *      resolución): escalera a) filas de SU aislamiento si existen, b) PUENTE
 *      POR MODALIDAD sobre todas las filas (palabras clave del snapshot O de
 *      la distancia guardada — "CAMINATA 5K" → "15 - 99 CAMINATA"; "10K
 *      Silla de Ruedas" → "15 - 99 SILLA"), c) la mejor del evento entero.
 *      JAMÁS devuelve null con categorías configuradas: devolver null era lo
 *      que dejaba la aprobación "pendiente por asignación" (correo "En
 *      asignacion") con el lote Desde–Hasta configurado y sin motivo de
 *      lote lleno.
 * Fuera de SU pestaña (pool de generales) quien declaró discapacidad no cae
 * en una categoría normal (y una fila Discapacidad de SU pestaña es válida
 * también sin casilla: es la categoría de esa modalidad); el último recurso
 * (6) solo relaja ese aislamiento cuando NO existe fila que lo respete —
 * mejor un dorsal de la modalidad más cercana que ninguno.
 */
export function resolveMissingCategory(
  reg: {
    category: string;
    distanceId: string | null;
    discapacidad: boolean;
    dateOfBirth: string;
    gender: string;
    // Etiqueta de distancia guardada en la inscripción (ej. "CAMINATA 5K",
    // "10K Silla de Ruedas"): segunda fuente de palabras clave del puente
    // por modalidad cuando el snapshot de categoría es genérico ("Discapacidad").
    distanceLabel?: string | null;
  },
  eventCategories: ResolvableCategory[],
  event: { date?: Date | string | null; ageCalcMode?: string | null }
): ResolvableCategory | null {
  if (eventCategories.length === 0) return null;
  const norm = (s: string | null | undefined) => (s || "").trim().toUpperCase();
  const age = ageOfRegistration(reg.dateOfBirth, event);
  const runnerGender = (reg.gender || "").trim().toUpperCase();

  const tabRows = reg.distanceId
    ? eventCategories.filter((c) => c.distanceId === reg.distanceId)
    : [];
  const generalRows = eventCategories.filter((c) => !c.distanceId);
  const pools: { rows: ResolvableCategory[]; ownTab: boolean }[] = [];
  if (tabRows.length > 0) pools.push({ rows: tabRows, ownTab: true });
  if (generalRows.length > 0) pools.push({ rows: generalRows, ownTab: false });
  // Último recurso (inscripción sin pestaña en un evento donde TODAS las
  // filas pertenecen a pestañas): todas las filas con la lógica de pestaña
  // propia — la aprobación nunca queda sin dorsal teniendo lotes configurados.
  if (pools.length === 0 && !reg.distanceId)
    pools.push({ rows: eventCategories, ownTab: true });

  for (const { rows: pool, ownTab } of pools) {
    // 1) El nombre guardado en la inscripción manda dentro del pool
    const byName = reg.category
      ? pool.find((c) => norm(c.name) === norm(reg.category))
      : undefined;
    if (byName) return byName;
    // 2) Encaje por edad/género, consciente de Discapacidad:
    //    - Con casilla marcada: filas Discapacidad del pool SI existen; si NO
    //      existen y es SU pestaña, las filas de la pestaña (especiales/Mixto
    //      tipo "15 - 99 SILLA" / "15 - 99 CAMINATA") SON su categoría y
    //      aportan su lote — la pestaña NO se salta.
    //    - Sin casilla: filas normales; en SU pestaña sin filas normales, la
    //      fila Discapacidad de la pestaña ES su categoría (caso Silla).
    //    - Fuera de SU pestaña (generales) el aislamiento se mantiene: con
    //      casilla solo filas Discapacidad, sin casilla solo normales.
    // Tolerante: filas Discapacidad por marcador O por nombre («15 - 99
    // SILLA» legacy de Divina Pastora ≡ «SILLA DE RUEDAS M/F» de San Sebastián)
    const discRows = pool.filter((c) => isDiscapacidadCategory(c));
    const normRows = pool.filter((c) => !isDiscapacidadCategory(c));
    const eligible = ownTab
      ? reg.discapacidad && discRows.length > 0
        ? discRows
        : normRows.length > 0
          ? normRows
          : pool
      : reg.discapacidad
        ? discRows
        : normRows;
    if (eligible.length === 0) continue;
    // 2/3) Encaje por edad/género (género exacto, rango más estrecho) o
    //      primera del orden canónico del pool (Élite → Juvenil → menor edad)
    const picked = pickForPool(eligible, age, runnerGender);
    if (picked) return picked;
  }
  // 4) La fila con el NOMBRE EXACTO guardado en la inscripción en todo el
  //    evento (filas movidas de pestaña o renombradas tras inscribirse):
  //    SIN filtrar por edad/género — la categoría especial (Mixto / Silla /
  //    Caminata) configurada con su lote ES la fila correcta aunque el rango
  //    de edad no contenga al corredor. Quien declaró discapacidad solo
  //    matchea filas Discapacidad (y quien no la declaró, filas normales).
  if (reg.category) {
    const byNameGlobal = eventCategories.find(
      (c) =>
        norm(c.name) === norm(reg.category) &&
        isDiscapacidadCategory(c) === reg.discapacidad
    );
    if (byNameGlobal) return byNameGlobal;
  }
  // 6) ÚLTIMO RECURSO INCONDICIONAL — la aprobación JAMÁS se queda sin
  //    dorsal teniendo lotes configurados. Llega aquí solo cuando ni las
  //    filas de SU pestaña, ni las generales, ni el nombre exacto del
  //    snapshot dieron categoría: pestaña vacía, aislamiento Discapacidad
  //    sin filas que casen (las filas especiales "15 - 99 SILLA" /
  //    "15 - 99 CAMINATA" casi siempre se crean como filas NORMALES aunque
  //    el corredor haya declarado discapacidad), filas renombradas, etc.
  //    Escalera en orden de preferencia:
  //    a) filas de SU aislamiento Discapacidad SI existen (con casilla solo
  //       filas Discapacidad; sin casilla solo normales);
  //    b) PUENTE POR MODALIDAD sobre ese pool: filas cuyas palabras clave
  //       casan con el snapshot O con la distancia guardada ("CAMINATA 5K"
  //       → "15 - 99 CAMINATA"; "10K Silla de Ruedas" → "15 - 99 SILLA")
  //       aunque vivan en OTRA pestaña — la excepción deliberada que cruza
  //       pestañas para dar el lote de SU modalidad;
  //    c) la mejor del pool entero (orden canónico Élite → Juvenil → menor
  //       edad). Antes este puente solo corría con la pestaña COMPLETAMENTE
  //       vacía y con el aislamiento poblado: si fallaban ambos quedaba
  //       null → sin dorsal → correo "En asignacion" con lote Desde–Hasta
  //       configurado (caso gladys albarran / Divina Pastora MangoCenter).
  const tokens = [
    ...new Set([
      ...modalityTokens(reg.category),
      ...modalityTokens(reg.distanceLabel),
    ]),
  ];
  const isolatedRows = eventCategories.filter(
    (c) => isDiscapacidadCategory(c) === reg.discapacidad
  );
  const basePool = isolatedRows.length > 0 ? isolatedRows : eventCategories;
  const bridgedRows =
    tokens.length > 0
      ? basePool.filter((c) =>
          modalityTokens(c.name).some((t) => tokens.includes(t))
        )
      : [];
  const lastResort = pickForPool(
    bridgedRows.length > 0 ? bridgedRows : basePool,
    age,
    runnerGender
  );
  if (lastResort) return lastResort;
  return null;
}

/**
 * Tamaño de caja EFECTIVO para la etiqueta "Caja X–Y": el del bloque/lote
 * de la pestaña de distancia (EventDistance.bibBlockSize — configurable por
 * distancia: 10/20/100/150/200/300 o valor libre) si lo tiene; si no, el
 * tamaño global del evento (Event.bibBoxSize). Ante cualquier fallo se usa
 * el fallback (comportamiento anterior) para nunca bloquear una aprobación.
 *
 * EXPORTADA: la resolución es la ÚNICA fuente de verdad del tamaño de caja
 * y también la consumen el dorsal manual (registrations/[id]) y el panel —
 * el tamaño es CONFIGURABLE por evento (y por pestaña) y nunca queda
 * quemado a 100/150 en ningún consumidor.
 */
export async function effectiveBoxSize(
  distanceId: string | null | undefined,
  fallback: number
): Promise<number> {
  if (distanceId) {
    try {
      const dist = await db.eventDistance.findUnique({
        where: { id: distanceId },
        select: { bibBlockSize: true },
      });
      if (dist?.bibBlockSize && dist.bibBlockSize > 0) return dist.bibBlockSize;
    } catch {
      // fallback abajo
    }
  }
  return fallback;
}

export async function assignBibForRegistration(
  registrationId: string
): Promise<BibAssignmentResult> {
  const reg = await db.registration.findUnique({
    where: { id: registrationId },
  });
  if (!reg) {
    return { bibNumber: null, bibBoxLabel: null, reason: "Inscripción no encontrada" };
  }

  const event = await db.event.findUnique({ where: { id: reg.eventId } });
  if (!event) {
    return { bibNumber: null, bibBoxLabel: null, reason: "Evento no encontrado" };
  }

  // Ya tiene dorsal: la caja se RE-RESUELVE según los cortes preestablecidos
  // VIGENTES del evento (Desde/Hasta por caja en Event.bibBoxCuts) — jamás se
  // confía en una etiqueta vieja: si el organizador ajustó los lotes, al
  // aprobar/re-aprobar la caja del corredor se determina otra vez por el
  // corte donde caiga SU número (21–170 → Caja 1, 171–320 → Caja 2…).
  if (reg.bibNumber != null) {
    let distId: string | null = null;
    if (reg.categoryId) {
      try {
        const catRow = await db.category.findUnique({
          where: { id: reg.categoryId },
          select: { distanceId: true },
        });
        distId = catRow?.distanceId ?? null;
      } catch {
        // fallback abajo con el tamaño global
      }
    }
    const size = await effectiveBoxSize(distId, event.bibBoxSize || 100);
    // CORTES definidos por el organizador (Desde/Hasta por caja): la caja es
    // EXCLUSIVAMENTE la del corte donde caiga el dorsal — nunca se elige por
    // categoría (las categorías/géneros se mezclan dentro de la caja y pueden
    // cruzar de una caja a otra). Sin cortes o dorsal en un hueco → etiqueta
    // clásica por tamaño (nunca bloquea).
    const cuts = parseBibBoxCuts(
      (event as unknown as { bibBoxCuts?: string | null }).bibBoxCuts
    );
    const label = bibBoxLabelFor(reg.bibNumber, size, cuts);
    if (label !== reg.bibBoxLabel) {
      await db.registration.update({
        where: { id: reg.id },
        data: { bibBoxLabel: label },
      });
    }
    return { bibNumber: reg.bibNumber, bibBoxLabel: label };
  }

  // ── Resolver el lote de la categoría del corredor ──
  const eventCategories = await db.category
    .findMany({ where: { eventId: reg.eventId } })
    .catch(() => []);

  // Categoría EFECTIVA: si la inscripción quedó SIN categoryId (categoría
  // sintética — pestaña de Caminata/Silla sin fila para ese corredor, o
  // filas cambiadas después de inscribirse) se RE-RESUELVE aquí, de modo
  // que la aprobación asigne el correlativo del lote de SU modalidad y el
  // correo lleve dorsal + caja reales (jamás "pendiente para asignación").
  let effectiveCategoryId: string | null = reg.categoryId ?? null;
  // La fila enlazada puede haber desaparecido (eliminada/renombrada en el
  // generador): se trata como SIN categoría y se re-resuelve por el snapshot
  // guardado en la inscripción — la aprobación nunca queda "pendiente por
  // asignación" cuando la categoría con su lote Desde–Hasta está configurada.
  if (
    effectiveCategoryId &&
    eventCategories.length > 0 &&
    !eventCategories.some((c) => c.id === effectiveCategoryId)
  ) {
    effectiveCategoryId = null;
  }
  if (!effectiveCategoryId && eventCategories.length > 0) {
    const resolved = resolveMissingCategory(reg, eventCategories, event);
    if (resolved) {
      effectiveCategoryId = resolved.id;
      try {
        // Persistir la categoría resuelta: el panel y los resúmenes la
        // muestran en su categoría real y las re-aprobaciones son estables.
        await db.registration.update({
          where: { id: reg.id },
          data: { categoryId: resolved.id },
        });
      } catch {
        // La asignación continúa aunque la persistencia falle
      }
    }
  }

  let myCategory: {
    id: string;
    name: string;
    distanceId: string | null;
  } | null = null;
  let lotStart: number | null = null;
  let lotEnd: number | null = null;

  if (effectiveCategoryId) {
    const cat =
      eventCategories.find((c) => c.id === effectiveCategoryId) || null;
    if (cat) {
      myCategory = {
        id: cat.id,
        name: cat.name,
        distanceId: cat.distanceId ?? null,
      };
      // TRAMO CORRELATIVO PROPIO de la categoría (Desde–Hasta configurado en
      // el generador): el dorsal sale del primer número libre DENTRO de este
      // rango — sin mezclar categorías ni duplicar números (takenSet + índice
      // único lo garantizan). Varias categorías con tramos consecutivos
      // comparten la CAJA FÍSICA de entrega sin afectar la asignación.
      if (
        cat.bibStart != null &&
        cat.bibEnd != null &&
        cat.bibEnd >= cat.bibStart &&
        cat.bibStart > 0
      ) {
        lotStart = cat.bibStart;
        lotEnd = cat.bibEnd;
      }
    }
  }

  if (lotStart == null && eventCategories.length > 0) {
    // Lote IMPLÍCITO: orden canónico Élite → Juvenil → menor a mayor edad,
    // bloque base (cupo / nCategorías) + margen de reserva para el sábado.
    const lots = computeOrderedLotRanges(
      eventCategories,
      event.maxParticipants || 500,
      RESERVA_PRESENCIAL
    );
    const mine = lots.find((l) => l.cat.id === effectiveCategoryId);
    if (mine) {
      lotStart = mine.start;
      lotEnd = mine.end;
    }
  }

  const catLabel = myCategory?.name || "su categoría";

  // Dorsales ya tomados en TODO el evento (cualquier categoría): evita
  // duplicados incluso si los lotes configurados se solapan por error.
  const taken = await db.registration.findMany({
    where: { eventId: reg.eventId, bibNumber: { not: null } },
    select: { bibNumber: true },
  });
  const takenSet = new Set(taken.map((t) => t.bibNumber as number));

  // Fallback global SOLO si el evento no tiene categorías (no hay orden definido)
  const maxBib = Math.max(event.maxParticipants || 500, lotEnd ?? 0, 100);

  // Tamaño de caja EFECTIVO de la pestaña de la categoría (por distancia)
  const boxSize = await effectiveBoxSize(
    myCategory?.distanceId,
    event.bibBoxSize || 100
  );

  // CORTES definidos por el organizador (Desde/Hasta por caja, sin topes
  // rígidos): el dorsal asignado cae en el corte de SU caja y la siguiente
  // caja continúa a partir del corte siguiente — con categorías/géneros
  // mezclados dentro de la caja y categorías que pueden cruzar cortes.
  // Sin cortes (o dorsal en un hueco), etiqueta clásica por tamaño de bloque.
  const cuts = parseBibBoxCuts(
    (event as unknown as { bibBoxCuts?: string | null }).bibBoxCuts
  );

  // Lote lleno → motivo claro (se calcula una sola vez fuera del bucle)
  const loteLleno: BibAssignmentResult = {
    bibNumber: null,
    bibBoxLabel: null,
    reason:
      lotStart != null && lotEnd != null
        ? `El lote de "${catLabel}" (${lotStart}–${lotEnd}) está lleno. No se asignó dorsal para no invadir el rango de otra categoría. Amplíe el lote o libere números.`
        : "No hay dorsales libres para este evento",
  };

  // ── SECCIÓN CRÍTICA ATÓMICA (transacción interactiva de BD) ──
  // El leer de tomados + elegir + escribir se ejecuta DENTRO de UNA
  // transacción: en SQLite (local y Turso/libSQL) los escritores se
  // serializan, así que dos aprobaciones simultáneas NUNCA ven el mismo
  // takenSet al escribir — la segunda transacción ve el número recién
  // tomado por la primera y sigue al siguiente libre. Sin duplicados y
  // SIN SALTOS aunque varios corredores se aprueben al mismo segundo en
  // la misma categoría. El índice único parcial (eventId, bibNumber) en BD
  // sigue siendo la última barrera: si aun así colisiona (réplica en
  // lag), el conflicto P2002 reintenta con la transacción recién leída.
  // Fallback: si el entorno no soporta transacciones interactivas
  // (algún adaptador antiguo), se ejecuta la MISMA lógica fuera de la
  // transacción — el índice único + reintento mantiene la corrección.
  const regId = reg.id;
  const regEventId = reg.eventId;
  async function asignarDentroDeTransaccion(
    tx: Prisma.TransactionClient,
    extraTomados: Set<number>
  ): Promise<BibAssignmentResult> {
    const takenRows = await tx.registration.findMany({
      where: { eventId: regEventId, bibNumber: { not: null } },
      select: { bibNumber: true },
    });
    const takenSet = new Set(
      takenRows.map((t) => t.bibNumber as number).concat([...extraTomados])
    );
    let bib: number | null = null;
    if (lotStart != null && lotEnd != null) {
      // Dentro del lote de SU categoría, primer libre (la reserva del
      // sábado quedan como los números finales aún libres del bloque)
      bib = firstFree(lotStart, lotEnd, takenSet);
    } else if (eventCategories.length === 0) {
      // Evento sin categorías: no hay orden posible → primer libre global
      bib = firstFree(1, maxBib, takenSet);
    }
    if (bib == null) return loteLleno;
    // La caja se resuelve EXCLUSIVAMENTE por el CORTE donde caiga el dorsal
    // asignado (cortes definidos por el organizador) — la caja NO se elige
    // por categoría. Sin cortes → comportamiento de siempre por tamaño.
    const label = bibBoxLabelFor(bib, boxSize, cuts);
    await tx.registration.update({
      where: { id: regId },
      data: { bibNumber: bib, bibBoxLabel: label },
    });
    return { bibNumber: bib, bibBoxLabel: label };
  }

  const extraTomados = new Set<number>(takenSet);
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      return await db.$transaction((tx) =>
        asignarDentroDeTransaccion(tx, extraTomados)
      );
    } catch (err) {
      // P2002: otro proceso tomó el dorsal en paralelo → reintenta con el
      // siguiente número libre DENTRO del mismo lote (nunca fuera de él).
      const msg = String(err);
      if (msg.includes("Unique constraint") || msg.includes("P2002")) {
        continue;
      }
      // Transacciones interactivas no soportadas en este runtime → la
      // lógica corre igual fuera de la transacción (corrección garantizada
      // por el índice único + este mismo bucle de reintentos).
      if (
        msg.includes("Interactive transaction") ||
        msg.includes("unsupported") ||
        msg.includes("not supported")
      ) {
        try {
          return await asignarDentroDeTransaccion(
            db as unknown as Prisma.TransactionClient,
            extraTomados
          );
        } catch (err2) {
          const msg2 = String(err2);
          if (
            msg2.includes("Unique constraint") ||
            msg2.includes("P2002")
          ) {
            continue;
          }
          throw err2;
        }
      }
      throw err;
    }
  }

  return { bibNumber: null, bibBoxLabel: null, reason: "No se pudo asignar dorsal por concurrencia" };
}

/** Libera el dorsal de una inscripción (al rechazar o devolver a pendiente) */
export async function releaseBib(registrationId: string): Promise<void> {
  await db.registration.update({
    where: { id: registrationId },
    data: { bibNumber: null, bibBoxLabel: "" },
  });
}
