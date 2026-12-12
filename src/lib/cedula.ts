/**
 * Normalización de cédula venezolana — única convención para TODO el
 * sistema (importación, registro de inscripción y cuentas de atleta):
 * "v- 12.345.678" → "V12345678". El mismo número nunca genera
 * corredores duplicados ni rompe el vínculo User ↔ Runner.
 */
export function normalizeCedula(value: string | null | undefined): string {
  if (!value) return "";
  return value.trim().replace(/[\s.\-]/g, "").toUpperCase();
}

/**
 * Variantes de FORMATO de una cédula para búsquedas tolerantes. El histórico
 * de corredores guarda la cédula tal como se escribió en cada inscripción
 * ("V12345678", "12345678", "V-12345678", "12.345.678"…): comparar SOLO la
 * convención canónica deja fichas históricas sin vincular (caso George
 * Cardenas en Mi Perfil). Devuelve las claves únicas bajo las que la MISMA
 * cédula puede estar guardada — incluye el texto crudo en mayúsculas por si
 * se almacenó con puntuación, y la forma con guion ("V-12345678").
 */
export function cedulaVariants(value: string | null | undefined): string[] {
  const raw = (value || "").trim().toUpperCase();
  const canon = normalizeCedula(raw);
  if (!canon) return [];
  const digits = canon.replace(/^[A-Z]/, "");
  const letter = canon.length > digits.length ? canon.charAt(0) : "";
  const set = new Set<string>([canon, digits, raw]);
  if (letter) {
    set.add(`${letter}-${digits}`);
  }
  return [...set].filter(Boolean);
}

/**
 * Tipo de documento INFERIDO del valor guardado (para inicializar el
 * selector V/E/P/Otro al cargar fichas existentes): "V12345678" → CEDULA,
 * "E12345678" → EXTRANJERO, "P..." → PASAPORTE, otra letra → OTRO,
 * solo dígitos o vacío → CEDULA (el default histórico).
 */
export function inferDocumentType(docValue: string | null | undefined): string {
  const norm = normalizeCedula(docValue);
  if (!norm) return "CEDULA";
  if (/^V\d/.test(norm)) return "CEDULA";
  if (/^E\d/.test(norm)) return "EXTRANJERO";
  if (/^P[A-Z0-9]/.test(norm)) return "PASAPORTE";
  if (/^[A-Z]/.test(norm)) return "OTRO";
  return "CEDULA";
}

/**
 * Documento FINAL que se guarda en BD: normaliza (sin puntos/espacios/
 * guiones, mayúsculas) y aplica la letra del tipo elegido SOLO cuando el
 * usuario escribió dígitos pelados — "12345678" + V → "V12345678",
 * + E → "E12345678". Si el valor ya trae letra inicial, se respeta tal cual
 * (el selector no reescribe lo escrito). Pasaporte/Otro → valor limpio sin
 * prefijo. Idempotente: aplicarla dos veces no cambia el resultado.
 */
export function finalizeDocument(docType: string, raw: string): string {
  const norm = normalizeCedula(raw);
  if (!norm) return "";
  if (docType === "CEDULA" && /^\d+$/.test(norm)) return "V" + norm;
  if (docType === "EXTRANJERO" && /^\d+$/.test(norm)) return "E" + norm;
  return norm;
}
