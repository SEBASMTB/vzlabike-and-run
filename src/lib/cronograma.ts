/**
 * Cronograma del evento (programa del día).
 *
 * Se guarda en Event.cronograma como JSON array ORDENADO de ítems:
 *   [{ hora: "07:00 AM", titulo: "Salida 10K", detalle: "Punto de partida MangoCenter" }]
 * El orden mostrado es el orden guardado (el organizador lo controla con el
 * editor del admin). "[]" o JSON corrupto = sin cronograma → la página
 * pública NO pinta la sección (compatibilidad con eventos anteriores).
 */

export interface CronogramaItem {
  /** Hora del ítem (texto libre: "07:00 AM", "7:30", "14:00"…) */
  hora: string;
  /** Título / actividad: "Salida 10K", "Entrega de kits", "Premiación"… */
  titulo: string;
  /** Detalle o nota opcional: "Punto de partida MangoCenter"… */
  detalle: string;
}

const MAX_ITEMS = 50;

/** Normaliza un campo de texto: string → trim + longitud acotada; resto → "" */
function asText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

/**
 * API (crear/editar evento): sanea la entrada del organizador a un JSON
 * canónico de CronogramaItem. Descarta filas completamente vacías y filas
 * sin hora ni título (nada que mostrar), recorta longitudes y limita la
 * cantidad de ítems. Entrada inválida → "[]".
 */
export function normalizeCronograma(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "[]";
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return "[]";
    const clean: CronogramaItem[] = [];
    for (const raw of parsed.slice(0, MAX_ITEMS)) {
      const item: CronogramaItem = {
        hora: asText((raw as Record<string, unknown>)?.hora, 20),
        titulo: asText((raw as Record<string, unknown>)?.titulo, 120),
        detalle: asText((raw as Record<string, unknown>)?.detalle, 300),
      };
      // Se conserva el ítem si tiene hora O título (el detalle solo no basta)
      if (item.hora || item.titulo) clean.push(item);
    }
    return JSON.stringify(clean);
  } catch {
    return "[]";
  }
}

/**
 * Página pública / lectura segura: JSON (string) → lista de ítems listos
 * para renderizar, en el orden guardado. Corrupto/vacío → [].
 */
export function parseCronograma(value: unknown): CronogramaItem[] {
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    const items: CronogramaItem[] = [];
    for (const raw of parsed.slice(0, MAX_ITEMS)) {
      const item: CronogramaItem = {
        hora: asText((raw as Record<string, unknown>)?.hora, 20),
        titulo: asText((raw as Record<string, unknown>)?.titulo, 120),
        detalle: asText((raw as Record<string, unknown>)?.detalle, 300),
      };
      if (item.hora || item.titulo) items.push(item);
    }
    return items;
  } catch {
    return [];
  }
}
