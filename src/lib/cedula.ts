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
 * Candidatos NORMALIZADOS de una cédula para comparar contra la BD de forma
 * tolerante INDEPENDIENTE del formato guardado (puntos, guiones, espacios,
 * con o sin letra): la comparación en SQL se hace sobre el valor guardado
 * limpiado (UPPER + quitar espacios/puntos/guiones) contra esta lista.
 *
 * «V-17.234.567» guardado ≡ «17234567» escrito ≡ «V17234567» canónico.
 *
 * - Con letra inicial (V/E/P/otro): solo esa forma normalizada.
 * - Solo dígitos (5+): la forma pelada + las 3 letras que el sistema aplica
 *   al guardar (V cédula venezolana, E extranjero, P pasaporte) — así un
 *   número escrito sin letra encuentra fichas guardadas CON cualquier letra.
 *
 * Usada por el check de duplicados del registro (/register, /register-dupla,
 * /register-group) y por la validación temprana del wizard
 * (/api/events/[slug]/check-cedula): UNA sola definición de «duplicado».
 */
export function cedulaCandidatosNormalizados(
  value: string | null | undefined
): string[] {
  const canon = normalizeCedula(value);
  if (!canon) return [];
  const digits = canon.replace(/^[A-Z]/, "");
  // Con letra (o valor no numérico tipo pasaporte): solo la forma canon.
  if (/^[A-Z]/.test(canon) || !/^\d{5,}$/.test(digits)) return [canon];
  return [canon, "V" + digits, "E" + digits, "P" + digits];
}

/**
 * Expresión SQL (SQLite/Turso) que NORMALIZA la cédula guardada de la misma
 * manera que normalizeCedula en JS: mayúsculas + sin espacios/puntos/guiones.
 * Debe usarse SIEMPRE junto a cedulaCandidatosNormalizados para que ambas
 * caras de la comparación coincidan. Un solo lugar: si cambia la regla de
 * normalización, cambia aquí y en normalizeCedula.
 */
export function sqlNormalizarCedula(columna: string): string {
  return `REPLACE(REPLACE(REPLACE(UPPER(TRIM(${columna})),' ',''),'.',''),'-','')`;
}

/**
 * Variantes de BÚSQUEDA para la CONSULTA pública de inscripción (widget
 * «¿Ya te inscribiste?» del evento): el participante puede escribir SOLO el
 * número ("12345678") sin la letra del tipo de documento. Sobre las variantes
 * de cedulaVariants, cuando el valor normalizado son 5+ dígitos pelados añade
 * las formas CON prefijo que el sistema usa al guardar ("V12345678" /
 * "V-12345678" cédula venezolana, "E12345678" / "E-12345678" extranjero,
 * "P123456" / "P-123456" pasaporte): el sistema maneja automáticamente el
 * prefijo/tipo y el participante nunca tiene que escribir la letra.
 * ADITIVA: no cambia el comportamiento de cedulaVariants en los demás
 * flujos (registro, vinculación de perfiles, admin).
 */
export function cedulaLookupVariants(
  value: string | null | undefined
): string[] {
  const variants = cedulaVariants(value);
  const canon = normalizeCedula(value);
  const digits = canon.replace(/^[A-Z]/, "");
  if (/^\d{5,}$/.test(digits)) {
    for (const letter of ["V", "E", "P"]) {
      variants.push(letter + digits, letter + "-" + digits);
    }
    // Formato puntuado venezolano ("12.345.678"): fichas históricas
    // importadas quedaron guardadas así; escribir el número pelado
    // también debe encontrarlas.
    if (digits.length >= 7) {
      variants.push(
        `${digits.slice(0, digits.length - 6)}.${digits.slice(-6, -3)}.${digits.slice(-3)}`
      );
    }
  }
  return [...new Set(variants)];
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
