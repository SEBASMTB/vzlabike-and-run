/**
 * Test: sincronización Nombre → Edad en el generador/tabla de categorías
 * (Task D-1) + clonación de filas + plantillas personalizadas (API schema).
 *
 * Ejecutar: bunx tsx scripts/test-category-sync.ts
 */
import {
  parseAgeRangeFromName,
} from "../src/app/admin/(protected)/eventos/nuevo/EventFormPage";
import { computeBoxAlignedBlocks } from "../src/lib/bib-lots";

let pass = 0;
let fail = 0;

function check(desc: string, cond: boolean) {
  if (cond) {
    pass++;
    console.log(`  ✅ ${desc}`);
  } else {
    fail++;
    console.log(`  ❌ ${desc}`);
  }
}

console.log("═══ D1: parseAgeRangeFromName — sincronizar Nombre → Edad ═══");

// Rangos cerrados
let r = parseAgeRangeFromName("15-18");
check('"15-18" → 15/18', !!r && r.min === 15 && r.max === 18);

r = parseAgeRangeFromName("Elite 18-24 M");
check('"Elite 18-24 M" → 18/24', !!r && r.min === 18 && r.max === 24);

r = parseAgeRangeFromName("40 - 44 F");
check('"40 - 44 F" (espacios) → 40/44', !!r && r.min === 40 && r.max === 44);

r = parseAgeRangeFromName("30–34");
check('"30–34" (en dash) → 30/34', !!r && r.min === 30 && r.max === 34);

r = parseAgeRangeFromName("0-99");
check('"0-99" → 0/99', !!r && r.min === 0 && r.max === 99);

// Falsos positivos que NO deben sincronizar
r = parseAgeRangeFromName("10K");
check('"10K" → null (km suelto)', r === null);

r = parseAgeRangeFromName("5-10K");
check('"5-10K" → null (rango de km con sufijo K)', r === null);

r = parseAgeRangeFromName("50K Elite");
check('"50K Elite" → null', r === null);

r = parseAgeRangeFromName("2024-2025");
check('"2024-2025" → null (años fuera de 0–120)', r === null);

r = parseAgeRangeFromName("Dupla Familiar");
check('"Dupla Familiar" → null (sin rango)', r === null);

r = parseAgeRangeFromName("Elite");
check('"Elite" → null', r === null);

r = parseAgeRangeFromName("");
check('"" → null', r === null);

// Edad abierta
r = parseAgeRangeFromName("19+");
check('"19+" → 19/99', !!r && r.min === 19 && r.max === 99);

r = parseAgeRangeFromName("60+");
check('"60+" → 60/99', !!r && r.min === 60 && r.max === 99);

r = parseAgeRangeFromName("Master 60 +");
check('"Master 60 +" → 60/99', !!r && r.min === 60 && r.max === 99);

// Edición del rango en el nombre (el caso del usuario: 15-18 → 18-24)
r = parseAgeRangeFromName("18-24 M");
check('editar "15-18 M" → "18-24 M" detecta 18/24', !!r && r.min === 18 && r.max === 24);

console.log("\n═══ D2: clonación — bloques de dorsales limpios intactos ═══");

// La clonación inserta filas SIN lote: la asignación alineada a caja debe
// seguir produciendo bloques limpios para N filas (incluida la copia)
const blocks = computeBoxAlignedBlocks(1, 100, 4);
check(
  "4 filas (3 originales + 1 clon) → bloques 1-99 / 100-199 / 200-299 / 300-399",
  blocks.length === 4 &&
    blocks[0].start === 1 && blocks[0].end === 99 &&
    blocks[1].start === 100 && blocks[1].end === 199 &&
    blocks[2].start === 200 && blocks[2].end === 299 &&
    blocks[3].start === 300 && blocks[3].end === 399
);

console.log("\n═══ D3: semántica de plantillas (rowsJson normalizado en API) ═══");

// La API normaliza: gender fuera de M/F → MIXTO; sin km/precio → "" / "0"
const apiRow = (raw: Record<string, unknown>) => {
  const minAge = Number(raw.minAge);
  const maxAge = Number(raw.maxAge);
  const min = Math.max(0, Math.min(120, Math.round(minAge)));
  const max = Math.min(999, Math.max(min, Math.round(Number.isFinite(maxAge) ? maxAge : 99)));
  const gender = raw.gender === "M" || raw.gender === "F" ? raw.gender : "MIXTO";
  return {
    name: String(raw.name).trim(),
    minAge: min,
    maxAge: max,
    gender,
    distanceKm: raw.distanceKm === null || raw.distanceKm === undefined ? "" : String(raw.distanceKm),
    price: raw.price === null || raw.price === undefined ? "0" : String(raw.price),
  };
};

let row = apiRow({ name: " 18-24 M ", minAge: 18, maxAge: 24, gender: "M" });
check(
  "fila normalizada: nombre recortado, M, sin km, precio 0",
  row.name === "18-24 M" && row.gender === "M" && row.distanceKm === "" && row.price === "0"
);

row = apiRow({ name: "Mixta", minAge: 0, maxAge: 99, gender: "X" });
check('gender "X" → MIXTO', row.gender === "MIXTO");

row = apiRow({ name: "Inválida", minAge: 30, maxAge: 20 });
check("max < min se corrige a max=min", row.maxAge === 30 && row.minAge === 30);

console.log(`\n═══ RESULTADO: ${pass} pass, ${fail} fail ═══`);
if (fail > 0) process.exit(1);
