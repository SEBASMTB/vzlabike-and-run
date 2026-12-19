/**
 * Verificación de DORSALES tras el fix Discapacidad legacy — los tramos
 * Desde–Hasta configurados en el generador NO se pierden y el asignador
 * dirige cada inscripción al tramo de SU categoría (tolerante por nombre).
 *
 *   npx tsx scripts/test-discapacidad-legacy-dorsales.ts
 */
import { getDb } from "../src/lib/db";
import { assignBibForRegistration } from "../src/lib/bib-assignment";

async function main() {
  const prisma = await getDb();
  let fail = 0;
  const ok = (cond: boolean, msg: string, extra = "") => {
    if (cond) console.log(`  OK  ${msg}`);
    else { fail++; console.log(`  FAIL ${msg} — ${extra}`); }
  };

  // 1) Los tramos sobrevivieron al bulk self-heal (ID conservado)
  const dp = await prisma.event.findUnique({ where: { slug: "prueba-dp-legacy-silla" } });
  const ss = await prisma.event.findUnique({ where: { slug: "prueba-ss-flag-silla" } });
  if (!dp || !ss) { console.log("FAIL: eventos semilla no encontrados"); process.exit(1); }

  const dpCats = await prisma.category.findMany({ where: { eventId: dp.id } });
  const byName = (arr: typeof dpCats, n: string) => arr.find((c) => c.name === n);
  const sillaM = byName(dpCats, "15 - 99 SILLA");
  const m65 = byName(dpCats, "65+ M");
  const sillaF = byName(dpCats, "15 - 99 SILLA ");
  ok(!!sillaM?.bibStart && sillaM?.bibStart === 900 && sillaM?.bibEnd === 909, "tramo SILLA M intacto (900-909)", JSON.stringify({ s: sillaM?.bibStart, e: sillaM?.bibEnd }));
  ok(sillaF?.bibStart === 910 && sillaF?.bibEnd === 919, "tramo SILLA F intacto (910-919)", JSON.stringify({ s: sillaF?.bibStart, e: sillaF?.bibEnd }));
  ok(m65?.bibStart === 950 && m65?.bibEnd === 959, "tramo 65+ M intacto (950-959)", JSON.stringify({ s: m65?.bibStart, e: m65?.bibEnd }));
  ok(sillaM?.isDiscapacidad === true, "post-bulk: fila SILLA M quedó marcada en BD (self-heal persistente)", String(sillaM?.isDiscapacidad));

  // 2) El asignador manda cada inscripción a SU tramo
  const regs = await prisma.registration.findMany({
    where: { eventId: dp.id, bibNumber: null },
    orderBy: { createdAt: "asc" },
  });
  const find = (needle: string) =>
    regs.find((r) => r.lastName?.toLowerCase().includes(needle));

  const regAmbrosio = find("setentaycuatro"); // 65+ M, sin discapacidad
  if (regAmbrosio) {
    const res = await assignBibForRegistration(regAmbrosio.id);
    ok(res.bibNumber != null && res.bibNumber >= 950 && res.bibNumber <= 959,
      `dorsal de Ambrosio (65+ M) cae en SU tramo 950-959 → ${res.bibNumber}`,
      JSON.stringify(res));
  } else ok(false, "inscripción Ambrosio (65+ M) encontrada");

  const regCarlos = find("ensilla"); // SILLA M, discapacidad=true
  if (regCarlos) {
    const res = await assignBibForRegistration(regCarlos.id);
    ok(res.bibNumber != null && res.bibNumber >= 900 && res.bibNumber <= 909,
      `dorsal de Carlos (SILLA M, con casilla) cae en SU tramo 900-909 → ${res.bibNumber}`,
      JSON.stringify(res));
  } else ok(false, "inscripción Carlos (SILLA M) encontrada");

  const regDoris = find("ensillaf"); // SILLA F, discapacidad=true
  if (regDoris) {
    const res = await assignBibForRegistration(regDoris.id);
    ok(res.bibNumber != null && res.bibNumber >= 910 && res.bibNumber <= 919,
      `dorsal de Doris (SILLA F) cae en SU tramo 910-919 → ${res.bibNumber}`,
      JSON.stringify(res));
  } else ok(false, "inscripción Doris (SILLA F) encontrada");

  // 3) San Sebastián: SILLA DE RUEDAS M → tramo 800-809 (regresión)
  const ssRegs = await prisma.registration.findMany({
    where: { eventId: ss.id, bibNumber: null },
  });
  const regHugo = ssRegs.find((r) => r.lastName === "SillaFlag");
  if (regHugo) {
    const res = await assignBibForRegistration(regHugo.id);
    ok(res.bibNumber != null && res.bibNumber >= 800 && res.bibNumber <= 809,
      `dorsal de Hugo (SS SILLA DE RUEDAS M) en tramo 800-809 → ${res.bibNumber}`,
      JSON.stringify(res));
  } else ok(false, "inscripción Hugo (SS) encontrada");

  console.log(fail === 0 ? "\nDORSALES TODO OK" : `\nDORSALES: ${fail} FAIL`);
  process.exit(fail === 0 ? 0 : 1);
}

main().then(() => process.exit(0));
