/**
 * Test unitario: bloques LIMPIOS alineados a caja (src/lib/bib-lots.ts)
 * y parseo de distancias legacy (src/lib/legacy-distances.ts, parte pura).
 *
 * Escenario del fallo 4: unificar "Tamaño de caja de entrega" y "Dorsales
 * por categoría" con "Empezar en" — cada categoría recibe UNA caja completa
 * (1–99, 100–199… con 100; 1–149, 150–299… con 150) sin partir cajas.
 *
 * Ejecutar: bunx tsx scripts/test-bib-blocks.ts
 */
import { boxEndOf, computeBoxAlignedBlocks } from "../src/lib/bib-lots";
import { bibBoxLabel } from "../src/lib/payment-accounts";
import { parseLegacyDistanceLabels } from "../src/lib/legacy-distances";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    pass++;
    console.log(`  ✅ ${name}`);
  } else {
    fail++;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

console.log("\n═══ boxEndOf (fin de la caja que contiene n) ═══");
check("1 con caja 100 → fin 99", boxEndOf(1, 100) === 99);
check("99 con caja 100 → fin 99", boxEndOf(99, 100) === 99);
check("100 con caja 100 → fin 199", boxEndOf(100, 100) === 199);
check("150 con caja 100 → fin 199", boxEndOf(150, 100) === 199);
check("199 con caja 100 → fin 199", boxEndOf(199, 100) === 199);
check("200 con caja 100 → fin 299", boxEndOf(200, 100) === 299);
check("250 con caja 100 → fin 299", boxEndOf(250, 100) === 299);
check("1 con caja 150 → fin 149", boxEndOf(1, 150) === 149);
check("149 con caja 150 → fin 149", boxEndOf(149, 150) === 149);
check("150 con caja 150 → fin 299", boxEndOf(150, 150) === 299);
check("160 con caja 150 → fin 299", boxEndOf(160, 150) === 299);
check("300 con caja 150 → fin 449", boxEndOf(300, 150) === 449);

console.log("\n═══ computeBoxAlignedBlocks (bloques limpios) ═══");
{
  const b = computeBoxAlignedBlocks(1, 100, 4);
  const exp = [
    { start: 1, end: 99 },
    { start: 100, end: 199 },
    { start: 200, end: 299 },
    { start: 300, end: 399 },
  ];
  check(
    "cajas 100, empezar en 1, 4 categorías → 1–99, 100–199, 200–299, 300–399",
    JSON.stringify(b) === JSON.stringify(exp),
    JSON.stringify(b)
  );
}
{
  const b = computeBoxAlignedBlocks(1, 150, 3);
  const exp = [
    { start: 1, end: 149 },
    { start: 150, end: 299 },
    { start: 300, end: 449 },
  ];
  check(
    "cajas 150, empezar en 1, 3 categorías → 1–149, 150–299, 300–449",
    JSON.stringify(b) === JSON.stringify(exp),
    JSON.stringify(b)
  );
}
{
  const b = computeBoxAlignedBlocks(50, 100, 3);
  const exp = [
    { start: 50, end: 99 },
    { start: 100, end: 199 },
    { start: 200, end: 299 },
  ];
  check(
    "cajas 100, empezar en 50 → 1ª parcial 50–99, luego 100–199, 200–299",
    JSON.stringify(b) === JSON.stringify(exp),
    JSON.stringify(b)
  );
}
{
  const b = computeBoxAlignedBlocks(100, 100, 2);
  const exp = [
    { start: 100, end: 199 },
    { start: 200, end: 299 },
  ];
  check(
    "cajas 100, empezar en 100 → 100–199, 200–299",
    JSON.stringify(b) === JSON.stringify(exp),
    JSON.stringify(b)
  );
}
{
  const b = computeBoxAlignedBlocks(250, 100, 2);
  const exp = [
    { start: 250, end: 299 },
    { start: 300, end: 399 },
  ];
  check(
    "cajas 100, empezar en 250 → 250–299, 300–399",
    JSON.stringify(b) === JSON.stringify(exp),
    JSON.stringify(b)
  );
}
{
  const b = computeBoxAlignedBlocks(0, 100, 2); // 0 → clamp a 1
  check(
    "empezar en 0 se ajusta a 1",
    b[0].start === 1 && b[0].end === 99,
    JSON.stringify(b)
  );
}
{
  const b = computeBoxAlignedBlocks(1, 100, 0);
  check("0 categorías → lista vacía", b.length === 0);
}
{
  // Tamaño libre ("Otro"): cajas de 120
  const b = computeBoxAlignedBlocks(1, 120, 2);
  check(
    "cajas de 120 (Otro) → 1–119, 120–239",
    b[0].start === 1 && b[0].end === 119 && b[1].start === 120 && b[1].end === 239,
    JSON.stringify(b)
  );
}

console.log("\n═══ Propiedad clave: NINGÚN bloque cruza una caja (bibBoxLabel) ═══");
{
  let ok = true;
  let detalle = "";
  for (const size of [100, 150, 120, 25]) {
    for (const start of [1, 7, 50, 99, 100, 101, 150, 250]) {
      const blocks = computeBoxAlignedBlocks(start, size, 5);
      for (const bl of blocks) {
        const boxA = bibBoxLabel(bl.start, size);
        const boxB = bibBoxLabel(bl.end, size);
        if (boxA !== boxB) {
          ok = false;
          detalle = `size=${size} start=${start} bloque ${bl.start}–${bl.end}: ${boxA} vs ${boxB}`;
        }
        if (bl.end < bl.start) {
          ok = false;
          detalle = `size=${size} start=${start}: rango invertido ${bl.start}–${bl.end}`;
        }
      }
      // Correlativos sin solape ni huecos
      for (let i = 1; i < blocks.length; i++) {
        if (blocks[i].start !== blocks[i - 1].end + 1) {
          ok = false;
          detalle = `size=${size} start=${start}: hueco/solape entre ${blocks[i - 1].end} y ${blocks[i].start}`;
        }
      }
    }
  }
  check("inicio y fin de cada bloque viven en la MISMA caja", ok, detalle);
}

console.log("\n═══ parseLegacyDistanceLabels (texto plano → pestañas) ═══");
{
  const r = parseLegacyDistanceLabels("6K, 10K, 21K");
  check(
    '"6K, 10K, 21K" → 3 pestañas con km 6/10/21',
    r.length === 3 &&
      r[0].label === "6K" && r[0].km === 6 &&
      r[1].label === "10K" && r[1].km === 10 &&
      r[2].label === "21K" && r[2].km === 21,
    JSON.stringify(r)
  );
}
{
  const r = parseLegacyDistanceLabels("10k, 10K, 5k");
  check(
    "dedupe sin importar mayúsculas → 2",
    r.length === 2 && r[0].label === "10k" && r[1].label === "5k",
    JSON.stringify(r)
  );
}
{
  const r = parseLegacyDistanceLabels("5K y 10K");
  check('"5K y 10K" (separador "y") → 2', r.length === 2, JSON.stringify(r));
}
{
  const r = parseLegacyDistanceLabels("21.5K, Caminata 3K, 42K");
  check(
    "km decimales y etiquetas compuestas",
    r.length === 3 &&
      r[0].km === 21.5 &&
      r[1].km === 3 &&
      r[2].km === 42,
    JSON.stringify(r)
  );
}
{
  const r = parseLegacyDistanceLabels("18K");
  check('"18K" (una sola) → 1 etiqueta (modo clásico, sin migrar)', r.length === 1);
}
{
  const r = parseLegacyDistanceLabels("");
  check('"" → vacío', r.length === 0);
}
{
  const r = parseLegacyDistanceLabels(null);
  check("null → vacío", r.length === 0);
}
{
  const r = parseLegacyDistanceLabels("Media Maratón, 10K");
  check(
    'etiqueta sin número km válido → km null, no rompe',
    r.length === 2 && r[0].km === null && r[1].km === 10,
    JSON.stringify(r)
  );
}

console.log(`\n═══ RESULTADO: ${pass} PASS / ${fail} FAIL ═══`);
if (fail > 0) process.exit(1);
