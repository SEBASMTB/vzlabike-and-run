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
