/**
 * Smoke E2E del fix completo (fallos 1–4) sobre servidor de producción local:
 * 1. BD nueva con el esquema actual + evento legacy "6K, 10K, 21K" SIN
 *    pestañas + 4 categorías generales (como MMISS en producción).
 * 2. Arranca `next start` y valida por HTTP:
 *    - /api/events/[slug]        → distances con 3 pestañas (migración automática)
 *    - /api/events/[slug]/categories → distances 3 + categorías con gender
 *    - los IDs de pestaña en ambas respuestas coinciden
 * 3. Limpieza.
 *
 * Ejecutar: bunx tsx scripts/smoke-legacy-fix.ts
 */
import { rmSync } from "node:fs";
import { execSync, spawn } from "node:child_process";

const PORT = 3123;
// En modo producción (next start) el factory de db.ts fuerza
// file:/tmp/vzlabike.db para URLs file: — la BD de prueba debe vivir ahí.
const DB = "/tmp/vzlabike.db";
process.env.DATABASE_URL = `file:${DB}`;
process.env.PORT = String(PORT);

rmSync(DB, { force: true });
rmSync(`${DB}-journal`, { force: true });
execSync("bunx prisma db push --skip-generate", { stdio: "pipe", env: process.env });

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) { pass++; console.log(`  ✅ ${name}`); }
  else { fail++; console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ""}`); }
}

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({
    datasources: { db: { url: `file:${DB}` } },
  } as never);

  const slug = `smoke-legacy-${Date.now()}`;
  const ev = await prisma.event.create({
    data: {
      title: "SMOKE LEGACY MMISS",
      slug,
      sportType: "running",
      date: new Date("2027-01-30T16:00:00.000Z"),
      location: "San Cristóbal",
      distance: "6K, 10K, 21K",
      price: 10,
      maxParticipants: 1000,
      status: "upcoming",
      bibBoxSize: 100,
    },
  });
  // Mismas 4 categorías que MMISS en producción (una con gender "" legacy)
  await prisma.category.createMany({
    data: [
      { eventId: ev.id, name: "LIBRE MASCULINO", minAge: 19, maxAge: 99, gender: "M", price: 10, sortOrder: 0 },
      { eventId: ev.id, name: "LIBRE FEMENINO", minAge: 19, maxAge: 99, gender: "", price: 10, sortOrder: 1 },
      { eventId: ev.id, name: "MASTER 40 o MAS M", minAge: 40, maxAge: 99, gender: "M", price: 10, sortOrder: 2 },
      { eventId: ev.id, name: "MASTER 40 o MAS F", minAge: 40, maxAge: 99, gender: "F", price: 10, sortOrder: 3 },
    ],
  });
  await prisma.$disconnect();

  console.log(`Arrancando next start :${PORT} …`);
  const server = spawn("bunx", ["next", "start", "-p", String(PORT)], {
    env: process.env,
    stdio: "ignore",
    detached: false,
  });

  const base = `http://localhost:${PORT}`;
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    up = await fetch(base).then(() => true).catch(() => false);
  }
  if (!up) throw new Error("el servidor no arrancó");
  console.log("servidor arriba ✓\n");

  try {
    // ── 1) API pública del evento: la migración crea las pestañas ──
    const evRes = await fetch(`${base}/api/events/${slug}`);
    check("GET /api/events/[slug] → 200", evRes.status === 200);
    const evJson = await evRes.json();
    check(
      "evento legacy ahora expone 3 distancias (6K, 10K, 21K)",
      Array.isArray(evJson.distances) &&
        evJson.distances.length === 3 &&
        evJson.distances.map((d: { label: string }) => d.label).join(",") === "6K,10K,21K",
      JSON.stringify(evJson.distances?.map((d: { label: string }) => d.label))
    );
    check(
      "pestañas activas (solo las activas se exponen), precio heredado (10), sin límite propio (0)",
      evJson.distances.every(
        (d: { price: number; maxParticipants: number; soldOut: boolean }) =>
          d.price === 10 && d.maxParticipants === 0 && d.soldOut === false
      ),
      JSON.stringify(
        evJson.distances.map((d: Record<string, unknown>) => ({
          a: d.active,
          p: d.price,
          m: d.maxParticipants,
        }))
      )
    );
    const tabIds: string[] = evJson.distances.map((d: { id: string }) => d.id);

    // ── 2) API de categorías: distancias + categorías ──
    const catRes = await fetch(`${base}/api/events/${slug}/categories`);
    check("GET /api/events/[slug]/categories → 200", catRes.status === 200);
    const catJson = await catRes.json();
    check(
      "categorías API también expone las 3 distancias",
      Array.isArray(catJson.distances) && catJson.distances.length === 3
    );
    check(
      "los IDs de pestaña coinciden en ambas APIs (migración idempotente, sin duplicados)",
      catJson.distances.map((d: { id: string }) => d.id).join(",") === tabIds.join(",")
    );
    check(
      "4 categorías generales presentes (distanceId null → respaldo de cada pestaña)",
      catJson.categories.length === 4 &&
        catJson.categories.every((c: { distanceId: string | null }) => c.distanceId === null)
    );
    check(
      'categoría legacy con gender "" se sirve como mixta (sin romper el flujo)',
      catJson.categories.some(
        (c: { name: string; gender: string }) => c.name === "LIBRE FEMENINO" && c.gender === ""
      )
    );

    // ── 3) Segunda carga: sigue en 3 (sin duplicar) ──
    const evRes2 = await fetch(`${base}/api/events/${slug}`);
    const evJson2 = await evRes2.json();
    check(
      "segunda carga: sigue en 3 pestañas (idempotente)",
      evJson2.distances.length === 3 &&
        evJson2.distances.map((d: { id: string }) => d.id).join(",") === tabIds.join(",")
    );

    // ── 4) Conteo en BD: exactamente 3 filas creadas ──
    const libsql = await import("@libsql/client");
    const client = libsql.createClient({ url: `file:${DB}` });
    const rs = await client.execute("SELECT COUNT(*) AS n FROM EventDistance WHERE eventId = ?", [ev.id]);
    check("BD: exactamente 3 filas EventDistance", Number(rs.rows[0].n) === 3, String(rs.rows[0].n));

    // ── 5) Home 200 ──
    check("GET / → 200", (await fetch(base)).status === 200);
  } finally {
    server.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 800));
    rmSync(DB, { force: true });
  }

  console.log(`\n═══ RESULTADO: ${pass} PASS / ${fail} FAIL ═══`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => {
  console.error("ERROR FATAL:", e);
  process.exit(1);
});
