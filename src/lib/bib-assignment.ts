import { db } from "@/lib/db";
import {
  bibBoxLabelFor,
  parseBibBoxCuts,
} from "@/lib/payment-accounts";
import {
  computeOrderedLotRanges,
  RESERVA_PRESENCIAL,
} from "@/lib/bib-lots";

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

  // Ya tiene dorsal: solo asegurar su etiqueta de caja
  if (reg.bibNumber != null) {
    if (reg.bibBoxLabel) {
      return { bibNumber: reg.bibNumber, bibBoxLabel: reg.bibBoxLabel };
    }
    let distId: string | null = null;
    let catKitCaja: number | null | undefined = null;
    if (reg.categoryId) {
      try {
        const catRow = await db.category.findUnique({
          where: { id: reg.categoryId },
          select: { distanceId: true, kitCaja: true },
        });
        distId = catRow?.distanceId ?? null;
        // La caja ELEGIDA por el organizador manda sobre la derivada
        catKitCaja = catRow?.kitCaja ?? null;
      } catch {
        // fallback abajo con el tamaño global
      }
    }
    const size = await effectiveBoxSize(distId, event.bibBoxSize || 100);
    // CORTES definidos por el organizador (Desde/Hasta por caja): si el
    // dorsal cae dentro de un corte, la caja es la de ese corte (y la
    // categoría puede cruzar cortes sin problema). La caja ELEGIDA
    // (kitCaja) sigue mandando sobre todo lo demás.
    const cuts = parseBibBoxCuts(
      (event as unknown as { bibBoxCuts?: string | null }).bibBoxCuts
    );
    const label = bibBoxLabelFor(catKitCaja, reg.bibNumber, size, cuts);
    await db.registration.update({
      where: { id: reg.id },
      data: { bibBoxLabel: label },
    });
    return { bibNumber: reg.bibNumber, bibBoxLabel: label };
  }

  // ── Resolver el lote de la categoría del corredor ──
  const eventCategories = await db.category
    .findMany({ where: { eventId: reg.eventId } })
    .catch(() => []);

  let myCategory: {
    id: string;
    name: string;
    distanceId: string | null;
    kitCaja: number | null;
  } | null = null;
  let lotStart: number | null = null;
  let lotEnd: number | null = null;

  if (reg.categoryId) {
    const cat = eventCategories.find((c) => c.id === reg.categoryId) || null;
    if (cat) {
      myCategory = {
        id: cat.id,
        name: cat.name,
        distanceId: cat.distanceId ?? null,
        // Caja ELEGIDA manualmente en el generador (ordinal libre) — viaja
        // hasta la etiqueta que recibe el corredor en el correo
        kitCaja: cat.kitCaja ?? null,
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
    const mine = lots.find((l) => l.cat.id === reg.categoryId);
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

  for (let attempt = 0; attempt < 3; attempt++) {
    let bib: number | null = null;
    if (lotStart != null && lotEnd != null) {
      // Dentro del lote de SU categoría, primer libre (la reserva del
      // sábado quedan como los números finales aún libres del bloque)
      bib = firstFree(lotStart, lotEnd, takenSet);
    } else if (eventCategories.length === 0) {
      // Evento sin categorías: no hay orden posible → primer libre global
      bib = firstFree(1, maxBib, takenSet);
    }
    if (bib == null) {
      if (lotStart != null && lotEnd != null) {
        return {
          bibNumber: null,
          bibBoxLabel: null,
          reason: `El lote de "${catLabel}" (${lotStart}–${lotEnd}) está lleno. No se asignó dorsal para no invadir el rango de otra categoría. Amplíe el lote o libere números.`,
        };
      }
      return {
        bibNumber: null,
        bibBoxLabel: null,
        reason: "No hay dorsales libres para este evento",
      };
    }

    // La caja ELEGIDA por el organizador para esta categoría manda sobre la
    // derivada; sin elección, el CORTE donde caiga el dorsal decide la caja
    // (kitCaja null + sin cortes → comportamiento de siempre por tamaño)
    const label = bibBoxLabelFor(myCategory?.kitCaja, bib, boxSize, cuts);
    try {
      await db.registration.update({
        where: { id: reg.id },
        data: { bibNumber: bib, bibBoxLabel: label },
      });
      return { bibNumber: bib, bibBoxLabel: label };
    } catch (err) {
      // P2002: otro proceso tomó el dorsal en paralelo → reintenta con el
      // siguiente número libre DENTRO del mismo lote (nunca fuera de él).
      const msg = String(err);
      if (msg.includes("Unique constraint") || msg.includes("P2002")) {
        takenSet.add(bib);
        continue;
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
