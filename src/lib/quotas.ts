/**
 * Control de CUPOS del evento — criterio ÚNICO compartido por servidor y UI.
 *
 * REGLA (anti-sobreventa): el cupo ocupado cuenta las inscripciones en
 * estado APPROVED **y** PENDING (en revisión). REJECTED NO cuenta:
 * rechazar (o eliminar) LIBERA el cupo de inmediato — así el organizador
 * puede aprobar a alguien más sin sobre-vender y sin tocar nada más.
 *
 * Historia: antes el conteo era "toda inscripción existente" (incluía
 * rechazadas), así que un rechazo NO liberaba cupo y el evento quedaba
 * cerrado aunque hubiera espacio real. Con este módulo:
 *  - register / register-dupla / register-group validan contra este conteo.
 *  - La ficha pública muestra los cupos con el mismo criterio (nunca diverge).
 *  - El interruptor manual `Event.soldOutManual` cierra la inscripción de
 *    una vez (independiente del conteo).
 */

/** Estados que OCUPAN cupo: aprobadas + pendientes en revisión.
 *  Tipado como string[] mutable para encajar directo en Prisma `in`. */
export const QUOTA_ACTIVE_STATUSES: string[] = ["APPROVED", "PENDING"];

/**
 * Cláusula `where` de Prisma para contar/leer SOLO las inscripciones que
 * ocupan cupo del evento (aprobadas + en revisión).
 */
export function quotaWhere(eventId: string): {
  eventId: string;
  status: { in: string[] };
} {
  return {
    eventId,
    status: { in: QUOTA_ACTIVE_STATUSES },
  };
}

/**
 * Normaliza el flag manual "agotado" que llega de BD (SQLite puede traerlo
 * como 0/1): true solo si es 1 / true.
 */
export function isManualSoldOut(v: unknown): boolean {
  return v === true || v === 1;
}

/**
 * Cupos disponibles del evento a partir del conteo activo.
 * taken = inscripciones que ocupan cupo (APPROVED + PENDING).
 */
export function computeEventSpots(
  maxParticipants: number | null | undefined,
  taken: number
): { max: number; taken: number; remaining: number; soldOut: boolean } {
  const max = Math.max(0, Math.floor(Number(maxParticipants) || 0));
  const remaining = Math.max(0, max - Math.max(0, taken));
  return {
    max,
    taken: Math.max(0, taken),
    remaining,
    soldOut: remaining <= 0,
  };
}
