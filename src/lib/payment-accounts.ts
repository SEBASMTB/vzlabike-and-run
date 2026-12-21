/**
 * Cuentas de destino de pago configurables por evento (Paso 3 del wizard).
 *
 * El organizador define en el formulario del evento las cuentas reales
 * (Pago Móvil, Transferencia, Zelle, Binance, Divisas, etc.) y se muestran
 * ÚNICAMENTE en el Paso 3 del formulario de inscripción.
 */

export interface PaymentAccount {
  method: string; // movil | transferencia | zelle | binance | divisas | cashea | otro
  label?: string; // Nombre visible, ej. "Pago Móvil Banesco"
  banco?: string;
  telefono?: string; // Teléfono afiliado al Pago Móvil
  cedula?: string; // Cédula/RIF del titular
  correo?: string; // Correo para Zelle
  wallet?: string; // Binance ID / wallet
  cuenta?: string; // Número de cuenta para transferencia
  comercio?: string; // Cashea: nombre del comercio / usuario en la plataforma
  enlacePago?: string; // Cashea: enlace de pago / código o RIF afiliado
  notas?: string;
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  movil: "Pago Móvil",
  transferencia: "Transferencia Nacional",
  zelle: "Zelle",
  binance: "Binance",
  divisas: "Divisas / Efectivo",
  cashea: "Cashea",
  otro: "Otro",
};

/** Etiqueta visible de una cuenta (label > nombre del método) */
export function accountLabel(acc: PaymentAccount): string {
  if (acc.label && acc.label.trim()) return acc.label.trim();
  return PAYMENT_METHOD_LABELS[acc.method] || acc.method || "Cuenta";
}

/**
 * Línea "Banco:" limpia — SIN el número de cuenta pegado al nombre.
 * Dato legacy del editor antiguo podía guardar "Banesco 0134-0123…" (o solo
 * el número) en `banco`; como justo debajo aparece la línea "Cuenta:", se
 * recorta cualquier aparición de la cuenta (tal cual o solo-dígitos, con o
 * sin guiones) y si no queda nada con sentido (vacío o puros dígitos) no se
 * pinta la línea — el banco real nunca compite con su propio número.
 */
function bancoLineSinCuenta(banco: string, cuenta: string): string | null {
  const b = (banco || "").trim();
  if (!b) return null;
  const c = (cuenta || "").trim();
  let out = b;
  if (c) {
    out = out.split(c).join(" ");
    const cDigits = c.replace(/\D/g, "");
    // misma cuenta en otro formato (con/sin guiones, espacios o puntos)
    if (cDigits.length >= 4) out = out.split(cDigits).join(" ");
  }
  out = out
    .replace(/\s{2,}/g, " ")
    .replace(/[\s:;\-–—,]+$/g, "")
    .trim();
  if (!out) return null;
  // Lo que quedó sigue siendo solo el número (dígitos con separadores) →
  // no lo repitas como "Banco:"
  if (/^[\d\s.\-–—]+$/.test(out)) return null;
  return out;
}

/** Líneas de detalle que se muestran de una cuenta (solo las que tienen datos) */
export function accountLines(acc: PaymentAccount): string[] {
  const lines: string[] = [];
  // El teléfono es EXCLUSIVO del Pago Móvil (Bs): jamás se hereda ni se
  // vincula a Transferencia Bancaria Nacional ni a ningún otro método —
  // ni siquiera si el JSON legacy de la cuenta trae el campo poblado.
  const isMovil = acc.method === "movil";
  const bancoLimpio = bancoLineSinCuenta(acc.banco || "", acc.cuenta || "");
  if (bancoLimpio) lines.push(`Banco: ${bancoLimpio}`);
  if (acc.cuenta?.trim()) lines.push(`Cuenta: ${acc.cuenta.trim()}`);
  if (isMovil && acc.telefono?.trim())
    lines.push(`Teléfono: ${acc.telefono.trim()}`);
  if (acc.cedula?.trim()) lines.push(`Cédula/RIF: ${acc.cedula.trim()}`);
  if (acc.correo?.trim()) lines.push(`Correo: ${acc.correo.trim()}`);
  if (acc.wallet?.trim()) lines.push(`Wallet/ID: ${acc.wallet.trim()}`);
  if (acc.comercio?.trim()) lines.push(`Comercio Cashea: ${acc.comercio.trim()}`);
  if (acc.enlacePago?.trim()) lines.push(`Enlace/código: ${acc.enlacePago.trim()}`);
  if (acc.notas?.trim()) lines.push(acc.notas.trim());
  return lines;
}

// ============================================================
// MÉTODOS Y PASARELAS DE PAGO HABILITADOS POR EVENTO
// ============================================================
// Selección MANUAL del organizador en el panel (sección 3 · Datos de
// pago): el evento declara qué métodos/pasarelas acepta y el wizard
// público del corredor muestra ÚNICAMENTE esa lista — nada se activa
// automáticamente al crear o editar. Compatibilidad: "" (sin selección
// explícita, eventos LEGADOS anteriores al cambio) conserva el
// comportamiento de siempre en el público (catálogo completo); en cuanto
// el evento se guarda desde el panel, la selección explícita manda.

/** Ids habilitables: el MISMO catálogo que pinta el wizard (METODOS_PAGO). */
export const ENABLED_PAYMENT_METHOD_IDS = [
  "transferencia",
  "movil",
  "divisas",
  "zelle",
  "binance",
  "cashea",
] as const;

/**
 * Parsea la selección guardada en Event.paymentMethodsEnabled (JSON string
 * o array ya parseado). Devuelve SOLO ids conocidos del catálogo, sin
 * duplicados y en el orden guardado. Vacío/corrupto/desconocido → []
 * (sin selección explícita → el público muestra el catálogo completo).
 */
export function parsePaymentMethodsEnabled(
  raw: string | string[] | null | undefined
): string[] {
  let arr: unknown = raw;
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s) return [];
    try {
      arr = JSON.parse(s);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  const known = new Set<string>(ENABLED_PAYMENT_METHOD_IDS);
  const out: string[] = [];
  for (const item of arr) {
    const id = String(item ?? "").trim();
    if (known.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * Serializa la selección a la forma canónica que vive en
 * Event.paymentMethodsEnabled: JSON array de ids válidos sin duplicados;
 * sin selección ([]) → "" para que la columna distinga limpiamente entre
 * «legado sin selección» y una selección explícita real.
 */
export function normalizePaymentMethodsEnabled(
  raw: string | string[] | null | undefined
): string {
  const ids = parsePaymentMethodsEnabled(raw);
  return ids.length > 0 ? JSON.stringify(ids) : "";
}

/**
 * ¿Cobra el evento según el payload del panel? Un evento es GRATUITO
 * (no exige métodos de pago) cuando ningún precio base cuesta: precio del
 * evento, de cada pestaña de distancia o de la prenda opcional del kit.
 * Las categorías viajan por su propio endpoint — la validación de
 * categorías con precio la cubre el formulario (cliente).
 */
export function eventPayloadChargesMoney(body: {
  price?: unknown;
  priceBs?: unknown;
  shirtPrice?: unknown;
  hasShirtOption?: unknown;
  distances?: Array<Record<string, unknown>> | null;
}): boolean {
  const num = (v: unknown): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  if (num(body.price) > 0 || num(body.priceBs) > 0) return true;
  if (
    body.hasShirtOption === "OPTIONAL" &&
    num(body.shirtPrice) > 0
  )
    return true;
  for (const d of body.distances || []) {
    if (!d || typeof d !== "object") continue;
    if (num(d.price) > 0 || num(d.priceBs) > 0) return true;
  }
  return false;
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
    .map((a) => {
      const method = String(a.method ?? "otro");
      // SANEAMIENTO: el teléfono vive SOLO en las cuentas de Pago Móvil —
      // en transferencia nacional (Banesco/Provincial…) y demás métodos se
      // descarta aunque el JSON legacy lo traiga (dato heredado del editor
      // antiguo / cambio de método sin limpieza). Nunca se muestra ni se
      // reenvía al público fuera del Pago Móvil.
      const telefono =
        method === "movil" && a.telefono ? String(a.telefono) : undefined;
      return {
        method,
        label: a.label ? String(a.label) : undefined,
        banco: a.banco ? String(a.banco) : undefined,
        telefono,
        cedula: a.cedula ? String(a.cedula) : undefined,
        correo: a.correo ? String(a.correo) : undefined,
        wallet: a.wallet ? String(a.wallet) : undefined,
        cuenta: a.cuenta ? String(a.cuenta) : undefined,
        comercio: a.comercio ? String(a.comercio) : undefined,
        enlacePago: a.enlacePago ? String(a.enlacePago) : undefined,
        notas: a.notas ? String(a.notas) : undefined,
      };
    })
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

/**
 * Etiqueta ENUMERADA de la caja clásica por tamaño de bloque — SOLO para
 * eventos SIN cortes definidos: los bloques SON las cajas físicas, en su
 * orden natural (tamaño 150 → dorsales 1–149 = Caja 1, 150–299 = Caja 2,
 * 300–449 = Caja 3). El nombre de la caja jamás es el rango: el rango es
 * solo el contenido que entrega.
 */
export function bibBoxLabelClasica(bib: number, boxSize: number): string {
  const size = boxSize > 0 ? boxSize : 100;
  const idx = bib < size ? 0 : Math.floor(bib / size);
  return `Caja ${idx + 1}`;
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
/** Formato común de ordinales: [2] → "Caja 2" · [1,2] → "Cajas 1 y 2" · [1,2,3] → "Cajas 1, 2 y 3" */
function bibBoxOrdinalsLabel(ords: number[]): string {
  if (ords.length === 0) return "";
  if (ords.length === 1) return `Caja ${ords[0]}`;
  const head = ords.slice(0, -1).join(", ");
  return `Cajas ${head} y ${ords[ords.length - 1]}`;
}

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
  return bibBoxOrdinalsLabel(ords);
}

/**
 * Espejo de bibBoxCutsRangeLabel para el modo CLÁSICO (evento SIN cortes
 * definidos): los bloques de `boxSize` SON las cajas físicas, numeradas en
 * su orden natural — un tramo contenido en un bloque → "Caja 1"; un tramo
 * que cruza la frontera del bloque → "Cajas 1 y 2". El nombre jamás es el
 * rango: el rango queda en el tramo que el mapa ya muestra al lado.
 */
export function bibBoxBloquesRangeLabel(
  start: number,
  end: number,
  boxSize: number
): string {
  const size = boxSize > 0 ? Math.floor(boxSize) : 100;
  const first = start < size ? 0 : Math.floor(start / size);
  const last = end < size ? 0 : Math.floor(end / size);
  if (last - first + 1 > 50) return `Cajas ${first + 1} a ${last + 1}`;
  const ords: number[] = [];
  for (let b = first; b <= last; b++) ords.push(b + 1);
  return bibBoxOrdinalsLabel(ords);
}

/**
 * Resumen de DISTRIBUCIÓN por caja para la vista de consulta del editor
 * (bloque "Cortes de caja — Desde / Hasta"): por cada caja, su rango,
 * cuántos números tiene, qué tramos de categoría caen en ella (con aviso
 * de los OTROS ordinales que el tramo también toca — el lote que cruza de
 * una caja a otra) y cuántos números del corte aún no cubre ningún tramo.
 * SOLO LECTURA: no alimenta asignación ni resolución de caja alguna —
 * es derivación pura de los cortes y los tramos ya configurados.
 */
export interface BibBoxCajaTramo {
  label: string; // "Libre M", "Master F 40-49", "10K · Libre M · Dupla"…
  start: number; // tramo Desde de la categoría
  end: number;   // tramo Hasta de la categoría
}

export interface BibBoxCajaSummary {
  ordinal: number;         // Caja N (1-based, orden del array de cortes)
  start: number;           // corte Desde
  end: number;             // corte Hasta
  count: number;           // end - start + 1 (números del corte)
  /**
   * Tramos de categoría que tocan ESTA caja. from/to = la PARTE del tramo
   * que esta caja entrega (el trozo exacto cuando el tramo se divide entre
   * dos cajas); alsoIn = las OTRAS cajas que el tramo también toca (el cruce).
   */
  tramos: Array<BibBoxCajaTramo & { from: number; to: number; alsoIn: number[] }>;
  /** Números del corte que ningún tramo cubre todavía (quedan libres dentro de la caja) */
  sinTramo: number;
}

export function bibBoxCajasSummary(
  cuts: BibBoxCut[],
  tramos: BibBoxCajaTramo[]
): BibBoxCajaSummary[] {
  return cuts.map((cut, i) => {
    const ordinal = i + 1;
    const count = cut.end - cut.start + 1;
    const tramosHere: Array<
      BibBoxCajaTramo & { from: number; to: number; alsoIn: number[] }
    > = [];
    const covered: Array<[number, number]> = [];
    for (const t of tramos) {
      if (t.end < cut.start || t.start > cut.end) continue; // no toca esta caja
      const ords: number[] = [];
      cuts.forEach((c, j) => {
        if (t.end >= c.start && t.start <= c.end) ords.push(j + 1);
      });
      const from = Math.max(t.start, cut.start);
      const to = Math.min(t.end, cut.end);
      tramosHere.push({
        ...t,
        from,
        to,
        alsoIn: ords.filter((o) => o !== ordinal),
      });
      covered.push([from, to]);
    }
    // Números del corte SIN ningún tramo encima: longitud total del corte
    // menos la unión de las intersecciones (intervalos fusionados)
    covered.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let coveredCount = 0;
    let cur: [number, number] | null = null;
    for (const [s, e] of covered) {
      if (cur && s <= cur[1] + 1) {
        cur = [cur[0], Math.max(cur[1], e)];
      } else {
        if (cur) coveredCount += cur[1] - cur[0] + 1;
        cur = [s, e];
      }
    }
    if (cur) coveredCount += cur[1] - cur[0] + 1;
    return {
      ordinal,
      start: cut.start,
      end: cut.end,
      count,
      tramos: tramosHere,
      sinTramo: Math.max(0, count - coveredCount),
    };
  });
}

/**
 * Etiqueta de la caja de retiro del kit para un dorsal asignado — la caja
 * NUNCA se elige por categoría: se resuelve EXCLUSIVAMENTE por los números.
 * 1. Si hay CORTES definidos por el organizador (Desde/Hasta por caja,
 *    ej. Caja 1: 21–170 · Caja 2: 171–320), la caja es la del corte donde
 *    caiga el dorsal asignado (21 → Caja 1, 171 → Caja 2). Las
 *    categorías/géneros se mezclan dentro de la caja y una categoría puede
 *    cruzar de una caja a otra: no se amarra caja alguna a la categoría.
 * 2. Sin cortes definidos, la caja es la del bloque por tamaño — ENUMERADA
 *    en su orden natural (tamaño 150 → 1–149 = Caja 1, 150–299 = Caja 2…).
 *    Con cortes y dorsal en un hueco (entre o tras los cortes), se conserva
 *    la etiqueta clásica POR RANGO como señal de que ese número está fuera
 *    de las cajas configuradas (nunca un ordinal inventado).
 */
export function bibBoxLabelFor(
  bib: number,
  boxSize: number,
  cuts?: BibBoxCut[] | null
): string {
  if (cuts && cuts.length > 0) {
    const ord = bibBoxCutOrdinalOf(cuts, bib);
    if (ord != null) return `Caja ${ord}`;
    // Hueco entre o tras los cortes: el dorsal no pertenece a ninguna caja
    // configurada — rango clásico, jamás un ordinal que sugiera una caja
    // que el organizador no definió.
    return bibBoxLabel(bib, boxSize);
  }
  // Sin cortes definidos: los bloques por tamaño SON las cajas físicas →
  // nombre ENUMERADO por su orden natural (Caja 1, Caja 2…).
  return bibBoxLabelClasica(bib, boxSize);
}
