/**
 * Cronograma del evento (programa del día) — formato por BLOQUES/FASES con
 * línea de tiempo.
 *
 * Se guarda en Event.cronograma como JSON con esta forma:
 *   {
 *     fecha: "2026-06-07",                 ← día del cronograma (opcional)
 *     bloques: [                            ← fases/categorías de horario
 *       { id: "b1", titulo: "En sus marcas", color: "#dc2626",
 *         items: [ { hora: "6:00 a. m.", titulo: "Salida 10K",
 *                    detalle: "Punto de partida MangoCenter", tipo: "salida" } ] },
 *       { id: "b2", titulo: "Fiesta y premiación", color: "#7c3aed", items: [...] }
 *     ]
 *   }
 *
 * COMPATIBILIDAD con el formato anterior (array plano de ítems): el parser
 * lo envuelve automáticamente en UN bloque por defecto — los eventos viejos
 * siguen mostrándose sin reprocesar nada. "[]", objeto vacío o JSON corrupto
 * = sin cronograma → la página pública NO pinta la sección.
 *
 * El orden mostrado es el orden guardado (el organizador lo controla con el
 * editor del admin, con botones subir/bajar).
 */

export interface CronogramaItem {
  /** Hora del ítem (texto libre como se muestra: "6:00 a. m.", "07:00 AM"…) */
  hora: string;
  /** Título / actividad: "Salida 10K", "Entrega de kits", "Premiación"… */
  titulo: string;
  /** Detalle o nota opcional: "Punto de partida MangoCenter"… */
  detalle: string;
  /** Tipo de ítem para el ícono de la línea de tiempo (general por defecto) */
  tipo: string;
}

export interface CronogramaBloque {
  id: string;
  /** Título del bloque/fase: "En sus marcas", "Fiesta y premiación"… */
  titulo: string;
  /** Color del encabezado y los puntos (hex de CRONOGRAMA_COLORES) */
  color: string;
  items: CronogramaItem[];
}

export interface CronogramaVista {
  /** Fecha/día del cronograma ("YYYY-MM-DD") — vacío si no se indicó */
  fecha: string;
  bloques: CronogramaBloque[];
}

/** Paleta de acentos VBR para encabezados y puntos de los bloques */
export const CRONOGRAMA_COLORES: string[] = [
  "#dc2626", // rojo VBR
  "#7c3aed", // violeta
  "#ea580c", // naranja
  "#2563eb", // azul
  "#059669", // verde
  "#d97706", // ámbar
];

export const CRONOGRAMA_COLOR_DEFAULT = CRONOGRAMA_COLORES[0];

/**
 * Tipos de ítem (ícono en la línea de tiempo pública + selector del editor).
 */
export const CRONOGRAMA_TIPOS: { value: string; label: string }[] = [
  { value: "general", label: "General" },
  { value: "salida", label: "Salida" },
  { value: "musica", label: "Música" },
  { value: "premiacion", label: "Premiación" },
];

const MAX_BLOQUES = 12;
const MAX_ITEMS = 60; // total de ítems del cronograma completo
const TITULO_BLOQUE_DEFAULT = "Cronograma";

/** Normaliza un campo de texto: string → trim + longitud acotada; resto → "" */
function asText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function colorValido(value: unknown): string {
  const c = asText(value, 20);
  return CRONOGRAMA_COLORES.includes(c) ? c : CRONOGRAMA_COLOR_DEFAULT;
}

function tipoValido(value: unknown): string {
  const t = asText(value, 30).toLowerCase();
  return CRONOGRAMA_TIPOS.some((tp) => tp.value === t) ? t : "general";
}

function fechaValida(value: unknown): string {
  const f = asText(value, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(f) ? f : "";
}

function itemDesdeRaw(raw: unknown): CronogramaItem | null {
  const item: CronogramaItem = {
    hora: asText((raw as Record<string, unknown>)?.hora, 20),
    titulo: asText((raw as Record<string, unknown>)?.titulo, 120),
    detalle: asText((raw as Record<string, unknown>)?.detalle, 300),
    tipo: tipoValido((raw as Record<string, unknown>)?.tipo),
  };
  // Se conserva el ítem si tiene hora O título (el detalle solo no basta)
  return item.hora || item.titulo ? item : null;
}

function itemsDesdeRaw(rawList: unknown[]): CronogramaItem[] {
  const items: CronogramaItem[] = [];
  for (const raw of rawList.slice(0, MAX_ITEMS - items.length)) {
    const item = itemDesdeRaw(raw);
    if (item) items.push(item);
  }
  return items;
}

/**
 * API (crear/editar evento): sanea la entrada del organizador al JSON
 * canónico { fecha, bloques }. Acepta el formato nuevo (objeto con bloques)
 * y el array plano del formato anterior (se envuelve en un bloque único por
 * defecto). Descarta ítems completamente vacíos, recorta longitudes, valida
 * colores/tipos y limita cantidades. Entrada inválida → "[]".
 */
export function normalizeCronograma(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "[]";
  try {
    const parsed = JSON.parse(value);
    let fecha = "";
    let bloquesRaw: unknown[] = [];

    if (Array.isArray(parsed)) {
      // Formato anterior: lista plana de ítems → un bloque único por defecto
      bloquesRaw = [{ items: parsed }];
    } else if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>;
      fecha = fechaValida(obj.fecha);
      bloquesRaw = Array.isArray(obj.bloques) ? obj.bloques : [];
    } else {
      return "[]";
    }

    const bloques: CronogramaBloque[] = [];
    let totalItems = 0;
    for (const raw of bloquesRaw.slice(0, MAX_BLOQUES)) {
      const obj = (raw || {}) as Record<string, unknown>;
      const items = itemsDesdeRaw(Array.isArray(obj.items) ? obj.items : []);
      if (items.length === 0) continue; // bloque sin ítems → se descarta
      totalItems += items.length;
      bloques.push({
        id: asText(obj.id, 40) || `b${bloques.length + 1}`,
        titulo: asText(obj.titulo, 80) || TITULO_BLOQUE_DEFAULT,
        color: colorValido(obj.color),
        items,
      });
      if (totalItems >= MAX_ITEMS) break;
    }

    if (bloques.length === 0) return "[]";
    return JSON.stringify({ fecha, bloques });
  } catch {
    return "[]";
  }
}

/**
 * Página pública / lectura segura: JSON (string) → vista lista para
 * renderizar { fecha, bloques } en el orden guardado. Acepta el formato por
 * bloques y el array plano antiguo (envuelto en un bloque por defecto).
 * Corrupto/vacío → { fecha: "", bloques: [] }.
 */
export function parseCronograma(value: unknown): CronogramaVista {
  const vacia: CronogramaVista = { fecha: "", bloques: [] };
  if (typeof value !== "string" || !value.trim()) return vacia;
  try {
    const parsed = JSON.parse(value);

    if (Array.isArray(parsed)) {
      const items = itemsDesdeRaw(parsed);
      if (items.length === 0) return vacia;
      return {
        fecha: "",
        bloques: [{ id: "b1", titulo: TITULO_BLOQUE_DEFAULT, color: CRONOGRAMA_COLOR_DEFAULT, items }],
      };
    }

    if (!parsed || typeof parsed !== "object") return vacia;
    const obj = parsed as Record<string, unknown>;
    const bloquesRaw = Array.isArray(obj.bloques) ? obj.bloques : [];
    const bloques: CronogramaBloque[] = [];
    for (const raw of bloquesRaw.slice(0, MAX_BLOQUES)) {
      const bObj = (raw || {}) as Record<string, unknown>;
      const items = itemsDesdeRaw(Array.isArray(bObj.items) ? bObj.items : []);
      if (items.length === 0) continue;
      bloques.push({
        id: asText(bObj.id, 40) || `b${bloques.length + 1}`,
        titulo: asText(bObj.titulo, 80) || TITULO_BLOQUE_DEFAULT,
        color: colorValido(bObj.color),
        items,
      });
    }
    if (bloques.length === 0) return vacia;
    return { fecha: fechaValida(obj.fecha), bloques };
  } catch {
    return vacia;
  }
}

/** ¿La vista tiene algo que mostrar? (la pública no pinta la sección si no) */
export function cronogramaVacio(vista: CronogramaVista): boolean {
  return vista.bloques.length === 0;
}
