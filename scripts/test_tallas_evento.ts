/**
 * Test unitario — TALLAS DE FRANELA POR EVENTO: catálogo maestro
 * estandarizado, configuración por evento y compatibilidad retroactiva.
 *
 * Verifica:
 * 1. Catálogo maestro: 4,6,8,10,12,14 (infantiles) + XS,S,M,L,XL,2XL,3XL
 *    (adultos) — 13 tallas en el orden oficial.
 * 2. parseShirtSizesEnabled: JSON válido → valores del catálogo en orden;
 *    corrupto/vacío/desconocido/legado → [] o descartados (solo maestro).
 * 3. serializeShirtSizesEnabled: JSON canónico ordenado; [] → "".
 * 4. Fallback legado SIN fallar: franela XS–XXL · maillot XS–3XL (el
 *    comportamiento exacto anterior para eventos sin configuración).
 * 5. shirtSizeOptionsForEvent / ValuesForEvent: con configuración SOLO las
 *    habilitadas (ej. Divina Pastora talla 4; S,M,L; S–3XL; infantiles);
 *    sin configuración → fallback clásico (XXL legado incluido).
 * 6. isShirtSizeAllowedForEvent: rechaza tallas no habilitadas cuando el
 *    evento tiene configuración explícita; acepta el fallback completo en
 *    eventos legados; talla vacía siempre permitida (regla incluida/opcional
 *    la resuelve cada flujo).
 * 7. Compatibilidad retroactiva: SS/XXL/XXXL siguen siendo legibles —
 *    sortShirtSizeValues los ordena al final del catálogo, sin romperse;
 *    shirtSizeProfileOptions añade la talla legada del atleta para que su
 *    valor guardado siga visible/editable en mi-perfil y panel de usuarios.
 * 8. REGRESIÓN: eventos legados (shirtSizesEnabled "" o undefined) exponen
 *    exactamente los valores de TALLAS_FRANELA históricos.
 */
import {
  SHIRT_SIZES_MASTER,
  LEGACY_SHIRT_SIZES,
  parseShirtSizesEnabled,
  serializeShirtSizesEnabled,
  fallbackShirtSizeValues,
  shirtSizeOptionsForEvent,
  shirtSizeValuesForEvent,
  isShirtSizeAllowedForEvent,
  shirtSizeProfileOptions,
  sortShirtSizeValues,
} from "../src/lib/shirt-sizes";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(
    (cond ? "  OK  " : "  FAIL") + " " + name + (detail && !cond ? ` — ${detail}` : "")
  );
  if (!cond) failures++;
}

// ── 1 · Catálogo maestro estandarizado ─────────────────────────────────
{
  const values = SHIRT_SIZES_MASTER.map((s) => s.value);
  check("catálogo maestro: 13 tallas", values.length === 13, values.join(","));
  check(
    "orden oficial: infantiles primero, adultos después",
    values.join(",") === "4,6,8,10,12,14,XS,S,M,L,XL,2XL,3XL",
    values.join(",")
  );
  check(
    "infantiles marcados como Infantil",
    SHIRT_SIZES_MASTER.slice(0, 6).every((s) => s.sub === "Infantil")
  );
  check(
    "2XL/3XL en el catálogo (estandarización, no XXL/XXXL)",
    values.includes("2XL") && values.includes("3XL") && !values.includes("XXL")
  );
  check(
    "legadas SS/XXL/XXXL definidas fuera del maestro",
    LEGACY_SHIRT_SIZES.map((s) => s.value).join(",") === "SS,XXL,XXXL"
  );
}

// ── 2 · parseShirtSizesEnabled ─────────────────────────────────────────
{
  check(
    "parse JSON válido → en orden del catálogo aunque llegue desordenado",
    JSON.stringify(parseShirtSizesEnabled('["M","4","S","L"]')) ===
      JSON.stringify(["4", "S", "M", "L"]),
    JSON.stringify(parseShirtSizesEnabled('["M","4","S","L"]'))
  );
  check(
    "parse deduplica",
    JSON.stringify(parseShirtSizesEnabled('["S","S","M"]')) ===
      JSON.stringify(["S", "M"])
  );
  check(
    "parse acepta array ya parseado",
    JSON.stringify(parseShirtSizesEnabled(["XL", "L"])) ===
      JSON.stringify(["L", "XL"])
  );
  check("parse corrupto → []", parseShirtSizesEnabled("{no-json").length === 0);
  check("parse vacío → []", parseShirtSizesEnabled("").length === 0);
  check("parse null → []", parseShirtSizesEnabled(null).length === 0);
  check(
    "parse descarta legados y desconocidos (solo maestro seleccionable)",
    parseShirtSizesEnabled('["SS","XXL","XXXL","4XL","M"]').join(",") === "M"
  );
  check(
    "parse normaliza minúsculas",
    parseShirtSizesEnabled('["s","m"]').join(",") === "S,M"
  );
}

// ── 3 · serializeShirtSizesEnabled ─────────────────────────────────────
{
  check(
    "serialize → JSON canónico ordenado",
    serializeShirtSizesEnabled('["3XL","S"]') === '["S","3XL"]',
    serializeShirtSizesEnabled('["3XL","S"]')
  );
  check("serialize de [] → \"\"", serializeShirtSizesEnabled([]) === "");
  check("serialize de null → \"\"", serializeShirtSizesEnabled(null) === "");
  check(
    "serialize descarta inválidos y deja \"\" si no queda nada",
    serializeShirtSizesEnabled('["SS","XXL"]') === ""
  );
  check(
    "round-trip estable",
    serializeShirtSizesEnabled(serializeShirtSizesEnabled('["M","L"]')) ===
      '["M","L"]'
  );
}

// ── 4 · Fallback legado sin fallar ─────────────────────────────────────
{
  check(
    "fallback franela = XS,S,M,L,XL,XXL (catálogo clásico histórico)",
    JSON.stringify(fallbackShirtSizeValues(false)) ===
      JSON.stringify(["XS", "S", "M", "L", "XL", "XXL"]),
    fallbackShirtSizeValues(false).join(",")
  );
  check(
    "fallback maillot = XS,S,M,L,XL,2XL,3XL (jersey histórico)",
    JSON.stringify(fallbackShirtSizeValues(true)) ===
      JSON.stringify(["XS", "S", "M", "L", "XL", "2XL", "3XL"]),
    fallbackShirtSizeValues(true).join(",")
  );
}

// ── 5 · Opciones por evento ────────────────────────────────────────────
{
  const divinaPastora = { shirtSizesEnabled: '["4"]' };
  check(
    "Divina Pastora: SOLO talla 4",
    JSON.stringify(shirtSizeValuesForEvent(divinaPastora, false)) ===
      JSON.stringify(["4"])
  );
  const adulto = { shirtSizesEnabled: '["S","M","L"]' };
  check(
    "evento adulto S,M,L: exactas y en orden",
    JSON.stringify(shirtSizeValuesForEvent(adulto, false)) ===
      JSON.stringify(["S", "M", "L"])
  );
  const completo = { shirtSizesEnabled: '["4","S","M","L","XL","2XL","3XL"]' };
  check(
    "evento mixto adulto+infantil respeta el orden del catálogo",
    JSON.stringify(shirtSizeValuesForEvent(completo, false)) ===
      JSON.stringify(["4", "S", "M", "L", "XL", "2XL", "3XL"])
  );
  const infantil = { shirtSizesEnabled: '["4","6","8","10","12","14"]' };
  check(
    "infantiles 4–14 completos",
    JSON.stringify(shirtSizeValuesForEvent(infantil, false)) ===
      JSON.stringify(["4", "6", "8", "10", "12", "14"])
  );
  const opciones4 = shirtSizeOptionsForEvent(divinaPastora, false);
  check(
    "opciones llevan sub 'Infantil' para la talla 4",
    opciones4.length === 1 && opciones4[0].sub === "Infantil",
    JSON.stringify(opciones4)
  );
  check(
    "evento sin campo (undefined) → fallback franela (nunca falla)",
    JSON.stringify(shirtSizeValuesForEvent({} as { shirtSizesEnabled?: string }, false)) ===
      JSON.stringify(fallbackShirtSizeValues(false))
  );
  check(
    "evento null → fallback (nunca falla)",
    JSON.stringify(shirtSizeValuesForEvent(null, false)) ===
      JSON.stringify(fallbackShirtSizeValues(false))
  );
  check(
    "evento legado con JSON corrupto → fallback (nunca falla)",
    JSON.stringify(shirtSizeValuesForEvent({ shirtSizesEnabled: "{roto" }, true)) ===
      JSON.stringify(fallbackShirtSizeValues(true))
  );
  check(
    "maillot legado → fallback jersey con 2XL/3XL",
    shirtSizeValuesForEvent({ shirtSizesEnabled: "" }, true).includes("2XL") &&
      shirtSizeValuesForEvent({ shirtSizesEnabled: "" }, true).includes("3XL")
  );
}

// ── 6 · Validación server-side ─────────────────────────────────────────
{
  const configurado = { shirtSizesEnabled: '["S","M","L"]' };
  check("talla habilitada → permitida", isShirtSizeAllowedForEvent(configurado, false, "M"));
  check(
    "talla NO habilitada → rechazada (XL fuera de S,M,L)",
    !isShirtSizeAllowedForEvent(configurado, false, "XL")
  );
  check(
    "legada XXL rechazada en evento configurado (nuevos envíos usan el catálogo)",
    !isShirtSizeAllowedForEvent(configurado, false, "XXL")
  );
  check(
    "minúscula normalizada ('m' pasa en evento con M)",
    isShirtSizeAllowedForEvent(configurado, false, "m")
  );
  const legado = { shirtSizesEnabled: "" };
  check(
    "evento legado acepta el fallback completo (XXL incluido)",
    isShirtSizeAllowedForEvent(legado, false, "XXL") &&
      isShirtSizeAllowedForEvent(legado, false, "XS")
  );
  check(
    "evento legado maillot acepta 2XL/3XL",
    isShirtSizeAllowedForEvent(legado, true, "2XL") &&
      isShirtSizeAllowedForEvent(legado, true, "3XL")
  );
  check(
    "talla vacía siempre permitida (regla incluida/opcional la resuelve cada flujo)",
    isShirtSizeAllowedForEvent(configurado, false, "") &&
      isShirtSizeAllowedForEvent(configurado, false, null) &&
      isShirtSizeAllowedForEvent(configurado, false, undefined)
  );
}

// ── 7 · Compatibilidad retroactiva (SS/XXL/XXXL legibles) ──────────────
{
  const orden = sortShirtSizeValues(["XXXL", "M", "SS", "4", "XXL", "A"]);
  check(
    "sortShirtSizeValues: catálogo → legado → desconocidas",
    JSON.stringify(orden) === JSON.stringify(["4", "M", "SS", "XXL", "XXXL", "A"]),
    orden.join(",")
  );
  const perfil = shirtSizeProfileOptions("XXL");
  check(
    "perfil con talla legada XXL: la mantiene visible al final del maestro",
    perfil.some((s) => s.value === "XXL") &&
      perfil[perfil.length - 1].value === "XXL",
    perfil.map((s) => s.value).join(",")
  );
  const perfilSS = shirtSizeProfileOptions("SS");
  check(
    "perfil con talla legada SS: mantenida sin perder el dato",
    perfilSS.some((s) => s.value === "SS")
  );
  check(
    "perfil sin talla: solo catálogo maestro (13)",
    shirtSizeProfileOptions(null).length === 13
  );
  check(
    "perfil con talla del maestro: NO duplica",
    shirtSizeProfileOptions("M").filter((s) => s.value === "M").length === 1
  );
  check(
    "perfil con valor raro no catalogado ('XXXL2'): se muestra tal cual",
    shirtSizeProfileOptions("XXXL2").some((s) => s.value === "XXXL2")
  );
}

// ── 8 · REGRESIÓN legado exacto ────────────────────────────────────────
{
  // El fallback franela DEBE ser idéntico a la lista histórica
  // TALLAS_FRANELA (venezuela-data): XS,S,M,L,XL,XXL
  check(
    "fallback franela coincide con la lista histórica del wizard",
    fallbackShirtSizeValues(false).join(",") === "XS,S,M,L,XL,XXL"
  );
  // El fallback maillot DEBE ser idéntico a la lista hardcoded anterior
  check(
    "fallback maillot coincide con la lista histórica del wizard",
    fallbackShirtSizeValues(true).join(",") === "XS,S,M,L,XL,2XL,3XL"
  );
}

console.log(
  failures === 0
    ? "\nTODO OK — catálogo de tallas por evento verificado"
    : `\n${failures} FALLO(S) — revisar catálogo de tallas`
);
process.exit(failures === 0 ? 0 : 1);
