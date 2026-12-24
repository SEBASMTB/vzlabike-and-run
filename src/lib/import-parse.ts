/**
 * Parser y validador compartido de la importación masiva de inscripciones
 * (Excel/CSV) — lo consumen EXACTAMENTE igual el paso de VISTA PREVIA y el
 * paso de APLICAR (/api/admin/importaciones/*), de modo que lo que el
 * organizador valida es exactamente lo que se guarda.
 *
 * Columnas: los encabezados se reconocen con alias flexibles en español
 * (cédula/documento/DNI, nombres, apellidos, correo, teléfono, género/sexo,
 * fecha de nacimiento, modalidad/distancia, dorsal, categoría, talla,
 * equipo/club, estado, ciudad) — sin exigir un orden ni una plantilla fija.
 *
 * Cédula: se limpia el prefijo V-/E- (queda el número pelado, sin ceros a la
 * izquierda) y los pasaportes (P…) se guardan completos en mayúsculas. La
 * clave anti-duplicado (dedupKey) compara solo dígitos para cédulas, de modo
 * que "V-12345678", "V12345678" y "12345678" son la MISMA persona.
 */

import { parse as csvParse } from "csv-parse/sync";

export interface CedulaNorm {
  value: string; // valor a guardar en Registration.idNumber
  documentType: "CEDULA" | "PASAPORTE";
  dedupKey: string; // clave de comparación anti-duplicados
}

export interface ParsedRow {
  row: number; // número de fila en el archivo (1 = primera fila de datos)
  firstName: string;
  lastName: string;
  idNumber: string;
  documentType: string;
  email: string;
  phone: string;
  gender: string; // 'M' | 'F' | ''
  genderRaw: string; // texto ORIGINAL de la columna Género (auditoría: sexo_csv)
  dateOfBirth: string; // 'YYYY-MM-DD' o ''
  distanceLabel: string;
  distanceLabelRaw: string; // texto ORIGINAL de la columna Modalidad (para mostrarlo en la vista previa cuando no coincide)
  bibNumber: number | null; // dorsal escrito en el archivo (limpio) o null
  category: string;
  shirtSize: string;
  team: string;
  estado: string;
  ciudad: string;
}

export interface RowResult {
  row: number;
  data: ParsedRow;
  dedupKey: string;
  status: "ok" | "error" | "warning";
  message: string;
}

// ── Utilidades de texto ─────────────────────────────────────────────────────

function stripAccents(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function normHeader(s: string): string {
  return stripAccents(String(s ?? ""))
    .toLowerCase()
    .replace(/[\s._\-]+/g, " ")
    .replace(/[^a-z0-9 ]/g, "")
    .trim();
}

function cleanCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) {
    const d = v;
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return String(v).trim();
}

// ── Alias de encabezados (canónico → variantes aceptadas, ya normalizadas) ──

const HEADER_ALIASES: Record<string, string[]> = {
  idNumber: [
    "cedula", "cedula de identidad", "cedula identidad", "ci", "documento",
    "documento de identidad", "identificacion", "dni", "id", "idnumber",
    "id number", "numero de documento", "numero documento", "documento identidad",
  ],
  firstName: ["nombre", "nombres", "firstname", "primer nombre", "name"],
  lastName: ["apellido", "apellidos", "lastname", "apellidos y nombres"],
  fullName: ["nombre completo", "fullname", "full name", "atleta", "participante", "corredor"],
  email: ["email", "correo", "correo electronico", "e mail", "mail", "email address"],
  phone: ["telefono", "phone", "celular", "movil", "telefono movil", "telf", "whatsapp"],
  gender: ["genero", "sexo", "gender"],
  dateOfBirth: [
    "fecha de nacimiento", "fecha nacimiento", "nacimiento", "dateofbirth",
    "fecha de nac", "fecha nac", "cumpleanos", "edad fecha",
  ],
  distanceLabel: [
    "modalidad", "distancia", "distancia evento", "carrera", "prueba",
    "pestaña", "distancia categoria", "categoria distancia", "rama distancia",
  ],
  bibNumber: [
    "dorsal", "numero", "numero dorsal", "numero de dorsal", "bib", "bibnumber",
    "bib number", "number", "numero competidor", "numero de competidor", "dorsal asignado",
  ],
  category: ["categoria", "category", "categoria competencia", "categoria de competencia"],
  shirtSize: ["talla", "talla franela", "talla de franela", "shirtsize", "shirt size", "talla camisa"],
  team: ["equipo", "club", "team", "patrocinante", "club equipo"],
  estado: ["estado", "estado residencia", "provincia", "entidad federal"],
  ciudad: ["ciudad", "municipio", "parroquia"],
};

function headerLookup(headerNorm: string): string | null {
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.includes(headerNorm)) return field;
  }
  return null;
}

// ── Lectura de archivos (CSV con detección de delimitador + Excel) ──────────

function detectDelimiter(text: string): string {
  const headerLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) || "";
  const counts: Array<[string, number]> = [
    [";", (headerLine.match(/;/g) || []).length],
    [",", (headerLine.match(/,/g) || []).length],
    ["\t", (headerLine.match(/\t/g) || []).length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

function tableFromCsv(text: string): string[][] {
  const delimiter = detectDelimiter(text);
  const records: string[][] = csvParse(text, {
    delimiter,
    skip_empty_lines: true,
    trim: true,
    bom: true,
  });
  return records.map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? "")) : []));
}

/** Lee el archivo (Excel o CSV) y devuelve la tabla cruda de celdas. */
export async function readFileTable(
  filename: string,
  mimeType: string,
  buffer: Buffer
): Promise<string[][]> {
  const nameLower = filename.toLowerCase();
  const isExcel =
    nameLower.endsWith(".xlsx") ||
    nameLower.endsWith(".xls") ||
    mimeType.includes("spreadsheet") ||
    mimeType.includes("excel");

  if (isExcel) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const ExcelJS = require("exceljs");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.worksheets?.[0];
    if (!sheet) return [];
    const table: string[][] = [];
    sheet.eachRow((row) => {
      const values: string[] = [];
      const cellCount = Math.max(row.cellCount, 15);
      for (let c = 1; c <= cellCount; c++) {
        const cell = row.getCell(c);
        if (cell.value instanceof Date) {
          const d = cell.value;
          const pad = (n: number) => String(n).padStart(2, "0");
          values.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
        } else if (cell.value !== null && cell.value !== undefined) {
          const text =
            typeof cell.value === "object" && "text" in (cell.value as Record<string, unknown>)
              ? String((cell.value as { text: unknown }).text ?? "")
              : String(cell.value);
          values.push(text.trim());
        } else {
          values.push("");
        }
      }
      table.push(values);
    });
    return table;
  }

  // CSV / TXT (con o sin BOM)
  const text = buffer.toString("utf8").replace(/^\uFEFF/, "");
  return tableFromCsv(text);
}

// ── Normalizadores de campo ─────────────────────────────────────────────────

export function normalizeCedulaImport(raw: string): CedulaNorm {
  const cleaned = String(raw ?? "")
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/^[VE]-?/, "");
  // ¿Tiene letras aparte del prefijo V/E ya quitado? → pasaporte u otro doc
  if (/[A-Z]/.test(cleaned)) {
    const value = cleaned.replace(/[^A-Z0-9-]/g, "");
    return { value, documentType: "PASAPORTE", dedupKey: value };
  }
  const digits = cleaned.replace(/[^0-9]/g, "");
  // Sin ceros a la izquierda ("0042" → "42") — numeración limpia
  const trimmed = digits.replace(/^0+/, "") || digits;
  return { value: trimmed, documentType: "CEDULA", dedupKey: trimmed };
}

export function normalizeGender(raw: string): string {
  const v = stripAccents(String(raw ?? "")).toLowerCase().trim();
  if (!v) return "";
  if (/^(m|h|masculino|hombre|varon|male|chico)/.test(v)) return "M";
  if (/^(f|femenino|mujer|female|chica)/.test(v)) return "F";
  return "";
}

export function parseFechaNacimiento(raw: unknown): string {
  if (raw instanceof Date) {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${raw.getFullYear()}-${pad(raw.getMonth() + 1)}-${pad(raw.getDate())}`;
  }
  const s = String(raw ?? "").trim();
  if (!s) return "";
  // dd/mm/yyyy | dd-mm-yyyy | dd.mm.yyyy (también m/mm sin cero)
  let m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(s);
  if (m) {
    const [, dd, mm, yyyy] = m;
    return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
  }
  // yyyy-mm-dd
  m = /^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/.exec(s);
  if (m) {
    const [, yyyy, mm, dd] = m;
    return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
  }
  // dd/mm/yy (año 2 dígitos: <30 → 20xx, si no 19xx)
  m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2})$/.exec(s);
  if (m) {
    const [, dd, mm, yy] = m;
    const yyyy = Number(yy) < 30 ? `20${yy}` : `19${yy}`;
    return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
  }
  // Fecha ISO con hora ("1990-05-12T…")
  m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (m) return m[1];
  return "";
}

export function parseBibImport(raw: string): number | null {
  const digits = String(raw ?? "").replace(/[^0-9]/g, "");
  if (!digits) return null;
  const n = parseInt(digits, 10); // sin ceros a la izquierda por definición
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

/**
 * Normaliza el «lote/rango inicial de dorsales» configurado para las
 * importaciones de UN evento: solo dígitos, SIN ceros a la izquierda
 * («0100» → 100), entero ≥ 1. null = sin lote (automático). Acepta number,
 * string o lo que llegue del formulario/BD — jamás lanza.
 */
export function normalizeBibStartImport(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/[^0-9]/g, "");
  if (!digits) return null;
  const n = parseInt(digits, 10);
  if (!Number.isFinite(n) || n < 1) return null;
  return n;
}

// ── Plan de DORSALES REALES por fila (vista previa ≡ aplicar) ───────────────
//
// El organizador debe ver EN LA VISTA PREVIA el dorsal que recibirá cada
// fila ANTES de confirmar. Este plan replica EXACTAMENTE la asignación del
// apply (mismo orden, mismas reglas):
//   (1) el dorsal del archivo si trae y está libre;
//   (2) si no, correlativo desde el lote inicial del evento (bibStart)
//       saltando SOLO los dorsales realmente ocupados;
//   (3) sin lote configurado → null («auto»): al confirmar lo asigna el
//       motor estándar del panel con el tramo de su categoría.
// SOLO consumen dorsal las filas IMPORTABLES (status !== "error") — las
// marcadas con error se omiten y NO queman números, igual que en el apply.

export type DorsalFuente = "archivo" | "lote" | "auto";

export interface PlanDorsal {
  bibNumber: number | null;
  fuente: DorsalFuente;
}

export function planDorsalesImport(
  rows: Array<{ row: number; bibNumber: number | null; status: "ok" | "error" | "warning" }>,
  takenBibs: Set<number>,
  bibStart: number | null
): Map<number, PlanDorsal> {
  const plan = new Map<number, PlanDorsal>();
  const ocupados = new Set(takenBibs); // copia local: no mutamos el set del llamador
  let correlative = bibStart ?? 0;

  for (const r of rows) {
    if (r.status === "error") {
      plan.set(r.row, { bibNumber: null, fuente: "auto" });
      continue;
    }
    if (r.bibNumber !== null && !ocupados.has(r.bibNumber)) {
      ocupados.add(r.bibNumber);
      plan.set(r.row, { bibNumber: r.bibNumber, fuente: "archivo" });
      continue;
    }
    if (bibStart !== null) {
      while (ocupados.has(correlative)) correlative++;
      ocupados.add(correlative);
      plan.set(r.row, { bibNumber: correlative, fuente: "lote" });
      correlative++;
      continue;
    }
    plan.set(r.row, { bibNumber: null, fuente: "auto" });
  }
  return plan;
}

/** Correo en minúsculas, sin espacios — la clave anti-duplicado de cuentas. */
export function normalizeEmailImport(raw: string): string {
  const v = String(raw ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : "";
}

// ── Emparejamiento TOLERANTE de la Modalidad del archivo con el evento ──────
//
// El archivo trae «10k», «10K», «5k», «10 K»… y las pestañas del evento pueden
// llamarse «CARRERA 10K», «CAMINATA 5K», «10KM»… El emparejador intenta, de
// MÁS exacto a MÁS flexible y siempre determinista:
//   T1 · igualdad exacta tras normalizar (acentos, mayúsculas, espacios múltiples)
//   T2 · igualdad IGNORANDO todos los espacios («10 k» ≡ «10K»)
//   T3 · contención con frontera de palabra en UN único candidato
//        («10k» ⊂ «CARRERA 10K», «caminata» ⊂ «CAMINATA 5K»)
//   T4 · token numérico de distancia único (mismo número y unidad compatible:
//        «10km» ≡ «CARRERA 10K», «5k» ≡ «CAMINATA 5K»)
// Si hay AMBIGÜEDAD (varios candidatos igual de válidos) NO adivina: devuelve
// null y la fila avisa con el motivo. Nunca lanza; null = sin modalidad.

function normLabel(s: string): string {
  return stripAccents(String(s ?? ""))
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Primer token de distancia de una etiqueta: número + unidad opcional. */
function tokenDistancia(label: string): { num: number; unit: string } | null {
  const s = stripAccents(String(label ?? "")).toLowerCase().replace(/,/g, ".");
  // Número (entero o decimal) + unidad opcional km/k/m, sin tragarse letras
  const m = /(\d+(?:\.\d+)?)\s*(km|k|m)?(?![a-z0-9])/.exec(s);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return null;
  const unit = (m[2] || "").toLowerCase() === "km" ? "k" : (m[2] || "").toLowerCase();
  return { num, unit };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** ¿Aparece `needle` en `haystack` con frontera de palabra (no dentro de «10k»→«1k»)? */
function contienePalabra(haystack: string, needle: string): boolean {
  if (!needle) return false;
  const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(needle)}($|[^a-z0-9])`);
  return re.test(haystack);
}

export function matchDistanceLabel(wanted: string, labels: string[]): string | null {
  const w = normLabel(wanted);
  if (!w || !Array.isArray(labels) || labels.length === 0) return null;

  // T1 · exacta normalizada
  const t1 = labels.find((l) => normLabel(l) === w);
  if (t1) return t1;

  // T2 · igualdad sin espacios
  const wNoSp = w.replace(/\s+/g, "");
  const t2 = labels.find((l) => normLabel(l).replace(/\s+/g, "") === wNoSp);
  if (t2) return t2;

  // T3 · contención con frontera de palabra, en UN único candidato
  if (w.length >= 2) {
    const c3 = labels.filter((l) => {
      const ln = normLabel(l);
      if (!ln || ln.length < 2) return false;
      return contienePalabra(ln, w) || contienePalabra(w, ln);
    });
    if (c3.length === 1) return c3[0];
    if (c3.length > 1) return null; // ambiguo («10k» con 10K y 10K RECREATIVA) → aviso
  }

  // T4 · mismo número de distancia con unidad compatible, único candidato
  const wt = tokenDistancia(w);
  if (wt) {
    const c4 = labels.filter((l) => {
      const lt = tokenDistancia(l);
      if (!lt) return false;
      if (lt.num !== wt.num) return false;
      // unidad compatible: iguales tras normalizar, o alguna sin unidad
      return wt.unit === lt.unit || !wt.unit || !lt.unit;
    });
    if (c4.length === 1) return c4[0];
  }

  return null;
}

// ── Parseo completo de filas con mapeo de encabezados ───────────────────────

function rowFromMappedCells(cells: string[], map: (string | null)[]): ParsedRow {
  const get = (field: string): string => {
    const idx = map.indexOf(field);
    if (idx < 0) return "";
    return cleanCell(cells[idx] ?? "");
  };

  const firstNameHeader = get("firstName");
  const fullNameHeader = get("fullName");
  let firstName = firstNameHeader;
  let lastName = get("lastName");
  // "Nombre completo" sin columnas separadas → primer token = nombre, resto = apellido
  if (!firstNameHeader && fullNameHeader) {
    const parts = fullNameHeader.split(/\s+/).filter(Boolean);
    firstName = parts[0] ?? "";
    lastName = lastName || parts.slice(1).join(" ");
  }

  const cedula = normalizeCedulaImport(get("idNumber"));
  const bibRaw = parseBibImport(get("bibNumber"));
  const distanceRaw = get("distanceLabel");
  const genderRaw = get("gender");

  return {
    row: 0,
    firstName,
    lastName,
    idNumber: cedula.value,
    documentType: cedula.documentType,
    email: normalizeEmailImport(get("email")),
    phone: get("phone"),
    gender: normalizeGender(genderRaw),
    genderRaw,
    dateOfBirth: parseFechaNacimiento(get("dateOfBirth")),
    distanceLabel: distanceRaw,
    distanceLabelRaw: distanceRaw,
    bibNumber: bibRaw,
    category: get("category"),
    shirtSize: get("shirtSize").toUpperCase(),
    team: get("team"),
    estado: get("estado"),
    ciudad: get("ciudad"),
  };
}

export interface FileParseOutcome {
  headers: string[];
  results: RowResult[];
  unmappedHeaders: string[];
  totalDataRows: number;
}

/**
 * Parsea el archivo completo y valida CADA fila contra el estado actual del
 * evento (inscripciones existentes por cédula y dorsales ocupados) y contra
 * el propio archivo (duplicados internos). Se usa TANTO en la vista previa
 * como al aplicar (re-validación con el estado de BD del momento).
 */
export async function parseAndValidateFile(opts: {
  filename: string;
  mimeType: string;
  buffer: Buffer;
  eventId: string;
  // Estado del evento inyectado por la ruta (la API lo lee de la BD):
  existingDedupKeys: Set<string>; // cédulas ya inscritas EN ESTE evento
  takenBibs: Set<number>; // dorsales ya asignados EN ESTE evento
  distanceLabels: string[]; // pestañas reales del evento (modalidades)
  // Correos que YA existen (cuentas User o inscripciones del evento): solo
  // informativo — la fila se importa igual pero NO se crea otra cuenta.
  existingEmails?: Set<string>;
}): Promise<FileParseOutcome> {
  const table = await readFileTable(opts.filename, opts.mimeType, opts.buffer);
  if (table.length < 2) {
    return {
      headers: table[0] ?? [],
      results: [],
      unmappedHeaders: [],
      totalDataRows: 0,
    };
  }

  // Encabezados: primera fila con al menos 2 celdas con texto
  let headerIndex = 0;
  for (let i = 0; i < Math.min(table.length, 5); i++) {
    const filled = table[i].filter((c) => c && c.trim().length > 0);
    if (filled.length >= 2) {
      headerIndex = i;
      break;
    }
  }
  const headersRaw = table[headerIndex];
  const headersNorm = headersRaw.map(normHeader);
  const mapped: (string | null)[] = headersNorm.map((h) => headerLookup(h));
  const unmappedHeaders = headersRaw.filter(
    (_, i) => mapped[i] === null && headersRaw[i].trim() !== ""
  );

  const results: RowResult[] = [];
  const fileKeys = new Set<string>(); // cédulas dentro del archivo
  const fileBibs = new Set<number>(); // dorsales dentro del archivo
  const fileEmails = new Set<string>(); // correos dentro del archivo
  let dataRow = 0;

  for (let i = headerIndex + 1; i < table.length; i++) {
    const cells = table[i];
    // Fila completamente vacía → se ignora silenciosamente
    if (cells.every((c) => !c || c.trim() === "")) continue;
    dataRow++;
    const data = rowFromMappedCells(cells, mapped);
    data.row = dataRow;

    const messages: string[] = [];
    let status: RowResult["status"] = "ok";

    // Obligatorios: nombre, apellido y cédula
    if (!data.firstName) {
      messages.push("Falta el nombre");
      status = "error";
    }
    if (!data.lastName) {
      messages.push("Falta el apellido");
      status = status === "error" ? status : "error";
      if (status !== "error") status = "error";
    }
    if (!data.idNumber) {
      messages.push("Falta la cédula/documento");
      status = "error";
    }

    const dedupKey =
      data.idNumber
        ? normalizeCedulaImport(data.idNumber).dedupKey
        : `__sincedula_${dataRow}`;

    // Duplicado dentro del archivo
    if (data.idNumber && fileKeys.has(dedupKey)) {
      messages.push("Cédula repetida dentro del archivo");
      status = "error";
    }
    // Duplicado contra el evento (ya inscrito)
    if (data.idNumber && opts.existingDedupKeys.has(dedupKey)) {
      messages.push("Ya está inscrito en este evento (no se duplica)");
      status = "error";
    }

    // Correos: avisos (NO bloquean la fila — la inscripción siempre entra;
    // lo que NO se duplica es la CUENTA de usuario). El motivo queda escrito
    // en la fila para que la vista previa muestre EXACTAMENTE por qué avisa.
    if (data.email) {
      const repetidoArchivo = fileEmails.has(data.email);
      const cuentaExistente = opts.existingEmails?.has(data.email) ?? false;
      if (repetidoArchivo && cuentaExistente) {
        messages.push(
          "Correo repetido en el archivo y con cuenta existente (no se duplica la cuenta)"
        );
        status = status === "error" ? "error" : "warning";
      } else if (repetidoArchivo) {
        messages.push("Correo repetido dentro del archivo (solo la primera fila crea la cuenta)");
        status = status === "error" ? "error" : "warning";
      } else if (cuentaExistente) {
        messages.push("Correo con cuenta existente (se vincula, no se duplica)");
        status = status === "error" ? "error" : "warning";
      }
    }

    // Dorsal escrito en el archivo: validar colisiones
    if (data.bibNumber !== null) {
      if (fileBibs.has(data.bibNumber)) {
        messages.push(`Dorsal ${data.bibNumber} repetido dentro del archivo`);
        status = "error";
      }
      if (opts.takenBibs.has(data.bibNumber)) {
        messages.push(`Dorsal ${data.bibNumber} ya está asignado a otro inscrito del evento`);
        status = "error";
      }
    }

    // Modalidad/distancia: emparejamiento TOLERANTE con las pestañas reales
    // del evento (mayúsculas/minúsculas, espacios, «10k» vs «CARRERA 10K»…).
    if (data.distanceLabel) {
      const match = matchDistanceLabel(data.distanceLabel, opts.distanceLabels);
      if (!match) {
        if (opts.distanceLabels.length > 0) {
          const validas = opts.distanceLabels.slice(0, 3).join(", ");
          const mas = opts.distanceLabels.length > 3 ? ` (+${opts.distanceLabels.length - 3} más)` : "";
          messages.push(
            `Modalidad "${data.distanceLabel}" no coincide con las modalidades del evento (${validas}${mas}) — se deja sin modalidad`
          );
          status = status === "error" ? "error" : "warning";
        }
        data.distanceLabel = "";
      } else {
        data.distanceLabel = match; // etiqueta canónica del evento
      }
    } else if (opts.distanceLabels.length === 1) {
      // Evento con UNA sola pestaña: se asigna automáticamente (sin avisar)
      data.distanceLabel = opts.distanceLabels[0];
    }

    // Fecha de nacimiento con formato raro → aviso (no bloquea)
    if (cells[mapped.indexOf("dateOfBirth")] && !data.dateOfBirth) {
      messages.push("Fecha de nacimiento no reconocida (se deja vacía)");
      status = status === "error" ? "error" : "warning";
    }

    if (data.idNumber) fileKeys.add(dedupKey);
    if (data.bibNumber !== null) fileBibs.add(data.bibNumber);
    if (data.email) fileEmails.add(data.email);

    results.push({
      row: dataRow,
      data,
      dedupKey,
      status,
      message: messages.join(" · "),
    });
  }

  return {
    headers: headersRaw,
    results,
    unmappedHeaders,
    totalDataRows: results.length,
  };
}

export { cleanCell, tableFromCsv };
