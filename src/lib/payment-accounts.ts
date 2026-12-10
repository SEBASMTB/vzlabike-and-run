/**
 * Cuentas de destino de pago configurables por evento (Paso 3 del wizard).
 *
 * El organizador define en el formulario del evento las cuentas reales
 * (Pago Móvil, Transferencia, Zelle, Binance, Divisas, etc.) y se muestran
 * ÚNICAMENTE en el Paso 3 del formulario de inscripción.
 */

export interface PaymentAccount {
  method: string; // movil | transferencia | zelle | binance | divisas | otro
  label?: string; // Nombre visible, ej. "Pago Móvil Banesco"
  banco?: string;
  telefono?: string; // Teléfono afiliado al Pago Móvil
  cedula?: string; // Cédula/RIF del titular
  correo?: string; // Correo para Zelle
  wallet?: string; // Binance ID / wallet
  cuenta?: string; // Número de cuenta para transferencia
  notas?: string;
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  movil: "Pago Móvil",
  transferencia: "Transferencia Nacional",
  zelle: "Zelle",
  binance: "Binance",
  divisas: "Divisas / Efectivo",
  otro: "Otro",
};

/** Etiqueta visible de una cuenta (label > nombre del método) */
export function accountLabel(acc: PaymentAccount): string {
  if (acc.label && acc.label.trim()) return acc.label.trim();
  return PAYMENT_METHOD_LABELS[acc.method] || acc.method || "Cuenta";
}

/** Líneas de detalle que se muestran de una cuenta (solo las que tienen datos) */
export function accountLines(acc: PaymentAccount): string[] {
  const lines: string[] = [];
  if (acc.banco?.trim()) lines.push(`Banco: ${acc.banco.trim()}`);
  if (acc.cuenta?.trim()) lines.push(`Cuenta: ${acc.cuenta.trim()}`);
  if (acc.telefono?.trim()) lines.push(`Teléfono: ${acc.telefono.trim()}`);
  if (acc.cedula?.trim()) lines.push(`Cédula/RIF: ${acc.cedula.trim()}`);
  if (acc.correo?.trim()) lines.push(`Correo: ${acc.correo.trim()}`);
  if (acc.wallet?.trim()) lines.push(`Wallet/ID: ${acc.wallet.trim()}`);
  if (acc.notas?.trim()) lines.push(acc.notas.trim());
  return lines;
}

/** Parsea el JSON de paymentAccounts del evento (tolerante a formatos legacy) */
export function parsePaymentAccounts(
  raw: string | string[] | PaymentAccount[] | null | undefined
): PaymentAccount[] {
  if (!raw) return [];
  let arr: unknown = raw;
  if (typeof raw === "string") {
    try {
      arr = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((a): a is Record<string, unknown> => !!a && typeof a === "object")
    .map((a) => ({
      method: String(a.method ?? "otro"),
      label: a.label ? String(a.label) : undefined,
      banco: a.banco ? String(a.banco) : undefined,
      telefono: a.telefono ? String(a.telefono) : undefined,
      cedula: a.cedula ? String(a.cedula) : undefined,
      correo: a.correo ? String(a.correo) : undefined,
      wallet: a.wallet ? String(a.wallet) : undefined,
      cuenta: a.cuenta ? String(a.cuenta) : undefined,
      notas: a.notas ? String(a.notas) : undefined,
    }))
    .filter((a) => accountLines(a).length > 0 || a.method);
}

/**
 * Normaliza una referencia de pago para comparar (conciliación):
 * solo dígitos y letras en mayúsculas, sin espacios ni guiones.
 */
export function normalizePaymentRef(ref: string): string {
  return (ref || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * Etiqueta de la caja física que corresponde a un dorsal según el tamaño
 * de bloque del evento (convención del organizador):
 *   caja 100 → 1–99, 100–199, 200–299…
 *   caja 150 → 1–149, 150–299, 300–449…
 */
export function bibBoxLabel(bib: number, boxSize: number): string {
  const size = boxSize > 0 ? boxSize : 100;
  const start = bib < size ? 1 : Math.floor(bib / size) * size;
  const end = start === 1 ? size - 1 : start + size - 1;
  return `Caja ${start}–${end}`;
}

// ============================================================
// CORTES DE CAJA DEFINIDOS POR EL ORGANIZADOR (Desde/Hasta por caja)
// ============================================================
// El organizador define de qué número a qué número va CADA caja física
// (Caja 1: 1–150, Caja 2: 151–300…), con tamaños libres y sin topes
// rígidos. La caja de un dorsal se resuelve por el corte donde caiga el
// NÚMERO asignado: las categorías/géneros se mezclan dentro de la caja
// y una categoría puede vivir en varias cajas — nunca se fuerza una
// categoría entera en una sola. Helpers PUROS (sin BD): los consume el
// motor de aprobación (bib-assignment), el dorsal manual, el panel y el
// generador de categorías (EventFormPage, cliente).

export interface BibBoxCut {
  start: number; // primer dorsal de la caja (incluido)
  end: number;   // último dorsal de la caja (incluido)
}

/**
 * Parsea y valida los cortes guardados en Event.bibBoxCuts (JSON string
 * o array ya parseado). Acepta enteros con start ≥ 1 y end ≥ start; el
 * ORDEN del array es el ordinal de la caja (índice 0 → Caja 1). Cualquier
 * fila inválida se descarta; ante cualquier problema devuelve [] (sin
 * cortes → los consumidores caen al comportamiento clásico por tamaño).
 */
export function parseBibBoxCuts(raw: unknown): BibBoxCut[] {
  let arr: unknown;
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s || s === "[]") return [];
    try {
      arr = JSON.parse(s);
    } catch {
      return [];
    }
  } else {
    arr = raw;
  }
  if (!Array.isArray(arr)) return [];
  const cuts: BibBoxCut[] = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const start = Math.round(Number((item as Record<string, unknown>).start));
    const end = Math.round(Number((item as Record<string, unknown>).end));
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    if (start < 1 || end < start) continue;
    cuts.push({ start, end });
  }
  return cuts;
}

/**
 * Serializa cortes a la forma canónica que vive en Event.bibBoxCuts.
 * Acepta string JSON o array en memoria; descarta filas inválidas.
 * Devuelve SIEMPRE un string JSON válido ("[]" si no queda ninguno) —
 * listo para guardar en la columna sin sorpresas de formato.
 */
export function serializeBibBoxCuts(raw: unknown): string {
  return JSON.stringify(parseBibBoxCuts(raw));
}

/** Ordinal (1-based) de la caja cuyo corte contiene el dorsal n; null si cae fuera de todos los cortes */
export function bibBoxCutOrdinalOf(
  cuts: BibBoxCut[],
  n: number
): number | null {
  const idx = cuts.findIndex((c) => n >= c.start && n <= c.end);
  return idx >= 0 ? idx + 1 : null;
}

/**
 * Etiqueta de caja para un TRAMO [start..end] según los cortes definidos:
 * los ordinales DISTINTOS que el tramo toca (una categoría puede cruzar
 * el corte y vivir en varias cajas). null si el tramo no cae en ningún
 * corte (gap) — el consumidor decide el fallback.
 */
export function bibBoxCutsRangeLabel(
  cuts: BibBoxCut[],
  start: number,
  end: number
): string | null {
  const ords: number[] = [];
  for (let i = 0; i < cuts.length; i++) {
    const c = cuts[i];
    if (end >= c.start && start <= c.end) ords.push(i + 1);
  }
  if (ords.length === 0) return null;
  if (ords.length === 1) return `Caja ${ords[0]}`;
  const head = ords.slice(0, -1).join(", ");
  return `Cajas ${head} y ${ords[ords.length - 1]}`;
}

/**
 * Etiqueta de la caja de retiro del kit para un dorsal de una categoría:
 * 1. Si el organizador ELIJIÓ la caja manualmente en el generador
 *    (kitCaja, ordinal libre: Caja 1, Caja 2…), esa elección MANDA en
 *    todo el flujo (aprobaciones, panel, correos al corredor).
 * 2. Si hay CORTES definidos por el organizador (Desde/Hasta por caja),
 *    la caja se resuelve por el corte donde caiga el dorsal asignado.
 * 3. Si no hay ni elección ni cortes, se conserva el comportamiento de
 *    siempre: la caja sugerida por los números según el tamaño de bloque
 *    — nunca se amarra una caja por su cuenta.
 */
export function bibBoxLabelFor(
  kitCaja: number | null | undefined,
  bib: number,
  boxSize: number,
  cuts?: BibBoxCut[] | null
): string {
  if (kitCaja != null && kitCaja > 0) return `Caja ${kitCaja}`;
  if (cuts && cuts.length > 0) {
    const ord = bibBoxCutOrdinalOf(cuts, bib);
    if (ord != null) return `Caja ${ord}`;
  }
  return bibBoxLabel(bib, boxSize);
}
