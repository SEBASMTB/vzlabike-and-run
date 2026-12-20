/**
 * Test: CLUBES filtrados por disciplina del evento + SILLA DE RUEDAS
 * (casilla Discapacidad) validada dinámicamente por pestaña
 * ============================================================
 * Ejecuta el helper puro clubesParaDisciplina y el route handler REAL de
 * /api/events/[slug]/categories contra la BD local (db/custom.db):
 *
 *  A. clubesParaDisciplina: running/trail → solo atletismo + multi (NUNCA
 *     ciclismo); ciclismo/mtb/mtb-ruta → solo ciclismo + multi (NUNCA
 *     atletismo); triatlón/virtual/vacía → lista completa (multi-disciplina).
 *  B. API /categories: la casilla «Persona con discapacidad» solo se expone
 *     en las pestañas donde el organizador creó REALMENTE una categoría
 *     Discapacidad (isDiscapacidad=true enlazada) además del toggle:
 *       - 6K con toggle ON pero SIN fila → false (el bug reportado)
 *       - 10K con toggle ON Y fila Discapacidad → true
 *       - 21K con toggle OFF y sin fila → false
 *       - categoría Discapacidad GENERAL (sin pestaña) → aplica a todas
 *       - evento legacy sin categorías en BD → el toggle manda solo (compat)
 *
 * Uso: npx tsx scripts/test_clubes_silla.ts
 */
import { NextRequest } from "next/server";
import { getDb } from "../src/lib/db";
import { GET as categoriesGET } from "../src/app/api/events/[slug]/categories/route";
import { clubesParaDisciplina, CLUBES_VENEZUELA } from "../src/lib/venezuela-data";

let pass = 0;
let fail = 0;

function check(desc: string, cond: boolean, extra?: unknown) {
  if (cond) {
    pass++;
    console.log(`  ✅ ${desc}`);
  } else {
    fail++;
    console.log(
      `  ❌ ${desc}${extra !== undefined ? " — " + JSON.stringify(extra).slice(0, 300) : ""}`
    );
  }
}

function getReq(url: string) {
  return new NextRequest(url, { method: "GET" });
}

// ============================================================
// A. Helper puro: clubesParaDisciplina
// ============================================================
console.log("═══ A: clubesParaDisciplina (filtro por disciplina) ═══");

const CLUBES_CICLISMO_REPORTADOS = [
  "Rueda Delta",
  "Pedalea Amazonas",
  "CicloApure",
  "BiciMiranda",
  "Federación Venezolana de Ciclismo",
];
const CLUBES_ATLETISMO_CLAVE = [
  "Club de Corredores Caracas",
  "Runners Venezuela",
  "Federación Venezolana de Atletismo",
];
const CLUBES_MULTI_CLAVE = [
  "VzlaBike and Run Team",
  "Team Venezuela Triatlón",
  "Deportistas Activos VE",
];

function nombres(cs: { nombre: string }[]): string[] {
  return cs.map((c) => c.nombre);
}

for (const st of ["running", "RUNNING", " running ", "trail"]) {
  const lista = clubesParaDisciplina(st);
  const ns = nombres(lista);
  check(
    `«${st}» excluye TODOS los clubes de ciclismo (Rueda Delta, CicloApure…)`,
    CLUBES_CICLISMO_REPORTADOS.every((c) => !ns.includes(c)),
    ns.filter((n) => CLUBES_CICLISMO_REPORTADOS.includes(n))
  );
  check(
    `«${st}» incluye los clubes de atletismo (Club de Corredores Caracas…)`,
    CLUBES_ATLETISMO_CLAVE.every((c) => ns.includes(c))
  );
  check(
    `«${st}» incluye los clubes multi-deporte (VzlaBike and Run Team…)`,
    CLUBES_MULTI_CLAVE.every((c) => ns.includes(c))
  );
  check(
    `«${st}» no deja grupos vacíos: solo atletismo+multi (${lista.length} clubes de ${CLUBES_VENEZUELA.length})`,
    lista.every((c) => c.tipo === "atletismo" || c.tipo === "multi") &&
      lista.length ===
        CLUBES_VENEZUELA.filter((c) => c.tipo === "atletismo" || c.tipo === "multi").length
  );
}

for (const st of ["ciclismo", "mtb", "mtb-ruta", "cycling", "MTB"]) {
  const lista = clubesParaDisciplina(st);
  const ns = nombres(lista);
  check(
    `«${st}» incluye los clubes de ciclismo (Rueda Delta, Federación…)`,
    CLUBES_CICLISMO_REPORTADOS.every((c) => ns.includes(c))
  );
  check(
    `«${st}» excluye TODOS los clubes de atletismo (Club de Corredores Caracas…)`,
    CLUBES_ATLETISMO_CLAVE.every((c) => !ns.includes(c)),
    ns.filter((n) => CLUBES_ATLETISMO_CLAVE.includes(n))
  );
  check(
    `«${st}» incluye los clubes multi-deporte`,
    CLUBES_MULTI_CLAVE.every((c) => ns.includes(c))
  );
}

for (const st of ["triathlon", "triathlon ", "virtual", "", null, undefined]) {
  const lista = clubesParaDisciplina(st as string | null | undefined);
  check(
    `«${st ?? "(vacío)"}» = disciplina no clara → lista COMPLETA sin filtro (${CLUBES_VENEZUELA.length})`,
    lista.length === CLUBES_VENEZUELA.length &&
      nombres(lista).includes("Club de Corredores Caracas") &&
      nombres(lista).includes("Rueda Delta")
  );
}

// ============================================================
// B. API /categories: casilla Discapacidad dinámica por pestaña
// ============================================================
console.log("═══ B: API /categories — silla de ruedas dinámica por pestaña ═══");

async function main() {
  const db = await getDb();
  const ts = Date.now();

  // ── Evento RUNNING con 3 pestañas: 6K / 10K / 21K (caso real reportado) ──
  // 6K: toggle ON pero SIN fila Discapacidad → el público NO la ve (bug).
  // 10K: toggle ON y fila Discapacidad → el público SÍ la ve.
  // 21K: toggle OFF y sin fila → no la ve (como siempre).
  const evRunning = await db.event.create({
    data: {
      title: `Test Clubes Running ${ts}`,
      slug: `test-clubes-running-${ts}`,
      sportType: "running",
      date: new Date(ts + 30 * 86400000),
      location: "Caracas",
      distance: "6K, 10K, 21K",
      price: 10,
      maxParticipants: 500,
      status: "upcoming",
      published: true,
    },
  });
  const d6k = await db.eventDistance.create({
    data: { eventId: evRunning.id, label: "6K", distanceKm: 6, price: 10, sortOrder: 0, active: true, maxParticipants: 100, discapacidadEnabled: true },
  });
  const d10k = await db.eventDistance.create({
    data: { eventId: evRunning.id, label: "10K", distanceKm: 10, price: 15, sortOrder: 1, active: true, maxParticipants: 100, discapacidadEnabled: true },
  });
  const d21k = await db.eventDistance.create({
    data: { eventId: evRunning.id, label: "21K", distanceKm: 21, price: 20, sortOrder: 2, active: true, maxParticipants: 100, discapacidadEnabled: false },
  });
  await db.category.createMany({
    data: [
      { eventId: evRunning.id, name: "Libre 6K", gender: "MIXTO", minAge: 18, maxAge: 99, price: 10, distanceId: d6k.id, sortOrder: 0 },
      { eventId: evRunning.id, name: "Libre 10K", gender: "MIXTO", minAge: 18, maxAge: 99, price: 15, distanceId: d10k.id, sortOrder: 1 },
      { eventId: evRunning.id, name: "10K Silla de ruedas", gender: "MIXTO", minAge: 0, maxAge: 99, price: 15, distanceId: d10k.id, sortOrder: 2, isDiscapacidad: true },
      { eventId: evRunning.id, name: "Libre 21K", gender: "MIXTO", minAge: 18, maxAge: 99, price: 20, distanceId: d21k.id, sortOrder: 3 },
    ],
  });

  // ── Evento CICLISMO (mtb) para el filtro de clubes en la API ──
  const evMtb = await db.event.create({
    data: {
      title: `Test Clubes MTB ${ts}`,
      slug: `test-clubes-mtb-${ts}`,
      sportType: "mtb",
      date: new Date(ts + 30 * 86400000),
      location: "Mérida",
      distance: "40K",
      price: 10,
      maxParticipants: 500,
      status: "upcoming",
      published: true,
    },
  });

  const paramsRunning = { params: Promise.resolve({ slug: evRunning.slug }) };
  const resRunning = await categoriesGET(
    getReq(`http://localhost:3100/api/events/${evRunning.slug}/categories`),
    paramsRunning
  );
  const jRunning = await resRunning.json();
  check("/categories running: 200", resRunning.status === 200);
  check("/categories running: sportType=running (el wizard lo usa para filtrar clubes)", jRunning.sportType === "running");

  const pub6k = (jRunning.distances || []).find((d: { id: string }) => d.id === d6k.id);
  const pub10k = (jRunning.distances || []).find((d: { id: string }) => d.id === d10k.id);
  const pub21k = (jRunning.distances || []).find((d: { id: string }) => d.id === d21k.id);

  check(
    "6K: toggle ON pero SIN categoría Discapacidad configurada → casilla OCULTA (false)",
    pub6k?.discapacidad === false,
    { discapacidad: pub6k?.discapacidad, toggle: true }
  );
  check(
    "10K: toggle ON y categoría Discapacidad configurada → casilla VISIBLE (true)",
    pub10k?.discapacidad === true,
    { discapacidad: pub10k?.discapacidad }
  );
  check(
    "21K: toggle OFF y sin categoría → casilla OCULTA (false)",
    pub21k?.discapacidad === false,
    { discapacidad: pub21k?.discapacidad }
  );
  check(
    "las 3 pestañas se exponen al público (6K, 10K, 21K)",
    (jRunning.distances || []).length === 3
  );
  const catDisc = (jRunning.categories || []).find((c: { isDiscapacidad: boolean }) => c.isDiscapacidad === true);
  check(
    "la categoría Discapacidad de 10K queda expuesta (isDiscapacidad=true, pestaña 10K)",
    !!catDisc && catDisc.distanceId === d10k.id
  );

  // ── Variante: categoría Discapacidad GENERAL del evento (sin pestaña) ──
  // Aplica a TODAS las pestañas con toggle ON (compatibilidad con eventos que
  // crearon la fila general en vez de por pestaña).
  const evGen = await db.event.create({
    data: {
      title: `Test Discapacidad General ${ts}`,
      slug: `test-disc-general-${ts}`,
      sportType: "running",
      date: new Date(ts + 30 * 86400000),
      location: "Valencia",
      distance: "5K, 15K",
      price: 10,
      maxParticipants: 500,
      status: "upcoming",
      published: true,
    },
  });
  const genA = await db.eventDistance.create({
    data: { eventId: evGen.id, label: "5K", distanceKm: 5, price: 10, sortOrder: 0, active: true, maxParticipants: 50, discapacidadEnabled: true },
  });
  const genB = await db.eventDistance.create({
    data: { eventId: evGen.id, label: "15K", distanceKm: 15, price: 12, sortOrder: 1, active: true, maxParticipants: 50, discapacidadEnabled: true },
  });
  await db.category.createMany({
    data: [
      { eventId: evGen.id, name: "Libre 5K", gender: "MIXTO", minAge: 18, maxAge: 99, price: 10, distanceId: genA.id, sortOrder: 0 },
      { eventId: evGen.id, name: "Libre 15K", gender: "MIXTO", minAge: 18, maxAge: 99, price: 12, distanceId: genB.id, sortOrder: 1 },
      { eventId: evGen.id, name: "Discapacidad", gender: "MIXTO", minAge: 0, maxAge: 99, price: 10, distanceId: null, sortOrder: 2, isDiscapacidad: true },
    ],
  });
  const resGen = await categoriesGET(
    getReq(`http://localhost:3100/api/events/${evGen.slug}/categories`),
    { params: Promise.resolve({ slug: evGen.slug }) }
  );
  const jGen = await resGen.json();
  const genApub = (jGen.distances || []).find((d: { id: string }) => d.id === genA.id);
  const genBpub = (jGen.distances || []).find((d: { id: string }) => d.id === genB.id);
  check(
    "categoría Discapacidad GENERAL → casilla visible en TODAS las pestañas con toggle ON",
    genApub?.discapacidad === true && genBpub?.discapacidad === true,
    { a: genApub?.discapacidad, b: genBpub?.discapacidad }
  );

  // ── Evento legacy SIN categorías en BD: el toggle manda solo (compat) ──
  const evLegacy = await db.event.create({
    data: {
      title: `Test Legacy Toggle ${ts}`,
      slug: `test-legacy-toggle-${ts}`,
      sportType: "running",
      date: new Date(ts + 30 * 86400000),
      location: "Maracaibo",
      distance: "8K",
      price: 10,
      maxParticipants: 500,
      status: "upcoming",
      published: true,
    },
  });
  const legD = await db.eventDistance.create({
    data: { eventId: evLegacy.id, label: "8K", distanceKm: 8, price: 10, sortOrder: 0, active: true, maxParticipants: 50, discapacidadEnabled: true },
  });
  const resLegacy = await categoriesGET(
    getReq(`http://localhost:3100/api/events/${evLegacy.slug}/categories`),
    { params: Promise.resolve({ slug: evLegacy.slug }) }
  );
  const jLegacy = await resLegacy.json();
  const legPub = (jLegacy.distances || []).find((d: { id: string }) => d.id === legD.id);
  check(
    "legacy sin categorías en BD → toggle ON basta (compatibilidad, source=defaults)",
    legPub?.discapacidad === true && jLegacy.source === "defaults",
    { discapacidad: legPub?.discapacidad, source: jLegacy.source }
  );

  // ── MTB: la API expone sportType=mtb para el filtro de clubes ──
  const resMtb = await categoriesGET(
    getReq(`http://localhost:3100/api/events/${evMtb.slug}/categories`),
    { params: Promise.resolve({ slug: evMtb.slug }) }
  );
  const jMtb = await resMtb.json();
  check("/categories mtb: 200 y sportType=mtb", resMtb.status === 200 && jMtb.sportType === "mtb");

  // ── Limpieza total (cascade: distances + categories) ──
  await db.event.delete({ where: { id: evRunning.id } });
  await db.event.delete({ where: { id: evGen.id } });
  await db.event.delete({ where: { id: evLegacy.id } });
  await db.event.delete({ where: { id: evMtb.id } });
  let leftover = await db.event.count({
    where: { slug: { contains: "test-clubes" } },
  });
  leftover +=
    await db.event.count({ where: { slug: { contains: "test-disc-general" } } });
  leftover +=
    await db.event.count({ where: { slug: { contains: "test-legacy-toggle" } } });
  check("limpieza: 0 filas residuales", leftover === 0, leftover);

  await (db as unknown as { $disconnect: () => Promise<void> }).$disconnect();

  console.log(`\n═══ RESULTADO: ${pass} OK / ${fail} FALLO ═══`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => {
  console.error("❌ ERROR:", e);
  process.exit(1);
});
