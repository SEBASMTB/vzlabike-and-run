/**
 * Unit tests: DISTANCIAS LIBRES (sin lista cerrada)
 *
 * Reglas nuevas (2026-12-03):
 *  - El km es OPCIONAL en TODAS las pestañas (competitivas incluidas).
 *  - Si el km viene, se acepta cualquier valor positivo (cota anti-typo 999):
 *    1.61 (1 Milla), 21.5, 50, 100…
 *  - La etiqueta es libre: "1 Milla", "2K", "3K", "6K", "10K", "21K", etc.
 *  - El parseo legacy ("50K, 60K") ya no se recorta a 42 km.
 */
import {
  validateDistancesPayload,
  normalizeDistanceKm,
  MAX_DISTANCE_KM_INPUT,
} from "../src/lib/distances";
import { parseLegacyDistanceLabels } from "../src/lib/legacy-distances";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, extra?: string) {
  if (cond) {
    pass++;
    console.log(`  ✅ ${name}`);
  } else {
    fail++;
    console.log(`  ❌ ${name}${extra ? " — " + extra : ""}`);
  }
}

console.log("═══ DISTANCIAS LIBRES: normalizeDistanceKm ═══");
check("42 km sigue válido", normalizeDistanceKm(42) === 42);
check(">42 aceptado (50K ultra)", normalizeDistanceKm(50) === 50);
check("100 km aceptado", normalizeDistanceKm(100) === 100);
check("decimales (1 Milla ≈ 1.61)", normalizeDistanceKm(1.609) === 1.61);
check("0.5 km aceptado (menor que 1)", normalizeDistanceKm(0.5) === 0.5);
check("cota anti-typo: 999 aceptado", normalizeDistanceKm(999) === 999);
check("1000 rechazado (null)", normalizeDistanceKm(1000) === null);
check("negativo rechazado", normalizeDistanceKm(-5) === null);
check("0 rechazado", normalizeDistanceKm(0) === null);
check("NaN rechazado", normalizeDistanceKm("abc") === null);
check("vacío/null → null (opcional)", normalizeDistanceKm("") === null && normalizeDistanceKm(null) === null);

console.log("═══ DISTANCIAS LIBRES: validateDistancesPayload ═══");
// Competitiva SIN km: ahora es válida (la etiqueta manda)
const r1 = validateDistancesPayload([{ label: "1 Milla", km: undefined, maxParticipants: 0 }]);
check('"1 Milla" sin km → ok', r1.ok === true && r1.rows?.[0]?.distanceKm === null, JSON.stringify(r1));

// Distancia >42 sin marcar recreativa
const r2 = validateDistancesPayload([{ label: "50K", distanceKm: 50, maxParticipants: 100 }]);
check('"50K" competitiva sin tope 42 → ok', r2.ok === true && r2.rows?.[0]?.distanceKm === 50);

// Batería libre completa: 2K, 3K, 6K, 10K, 21K
const r3 = validateDistancesPayload(
  ["2K", "3K", "6K", "10K", "21K"].map((label) => ({ label, distanceKm: parseFloat(label) }))
);
check('batería 2K/3K/6K/10K/21K → ok con km correctos', r3.ok === true && r3.rows?.length === 5 && r3.rows[4].distanceKm === 21);

// Nombre repetido sigue bloqueado
const r4 = validateDistancesPayload([{ label: "6K" }, { label: "6k" }]);
check("nombre repetido → error (igual que antes)", r4.ok === false && (r4.error || "").includes("repetido"));

// Sin nombre sigue bloqueado
const r5 = validateDistancesPayload([{ label: "" }]);
check("sin etiqueta → error", r5.ok === false);

// km basura → normaliza a null sin bloquear (distancias libres)
const r6 = validateDistancesPayload([{ label: "Caminata", distanceKm: "no-sé" }]);
check("km basura → null sin bloquear", r6.ok === true && r6.rows?.[0]?.distanceKm === null);

// Cota: km 1500 → null (no rompe el guardado)
const r7 = validateDistancesPayload([{ label: "Typo", distanceKm: 1500 }]);
check("km 1500 (cota 999) → null sin bloquear", r7.ok === true && r7.rows?.[0]?.distanceKm === null);

// payload null/array vacío (compatibilidad modo clásico)
check("payload null → ok vacío", validateDistancesPayload(null).ok === true);
check("payload undefined → ok vacío", validateDistancesPayload(undefined).ok === true);

console.log("═══ DISTANCIAS LIBRES: parseLegacyDistanceLabels ═══");
const p1 = parseLegacyDistanceLabels("6K, 10K, 21K");
check('"6K, 10K, 21K" → 3 etiquetas con km', p1.length === 3 && p1[0].km === 6 && p1[2].km === 21);
const p2 = parseLegacyDistanceLabels("50K y 60K");
check('"50K y 60K" sin tope 42 → km 50/60', p2.length === 2 && p2[0].km === 50 && p2[1].km === 60);
const p3 = parseLegacyDistanceLabels("1 Milla, 2K, 3K");
check('"1 Milla, 2K, 3K" → 3 pestañas ("1 Milla" sin km)', p3.length === 3 && p3[0].label === "1 Milla" && p3[0].km === null && p3[1].km === 2);
check("cota MAX_DISTANCE_KM_INPUT = 999", MAX_DISTANCE_KM_INPUT === 999);

console.log(`\n═══ RESULTADO: ${pass} pass, ${fail} fail ═══`);
process.exit(fail > 0 ? 1 : 0);
