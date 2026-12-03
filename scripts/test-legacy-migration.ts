/**
 * Test de integración: migración automática de eventos legacy
 * (src/lib/legacy-distances.ts → ensureLegacyDistanceTabs).
 *
 * Escenario real del fallo 1/2: evento creado antes del módulo de
 * distancias con Event.distance = "6K, 10K, 21K" y CERO pestañas
 * (EventDistance). Al cargar (público o admin) deben crearse las 3
 * pestañas; la llamada repetida NO duplica; el evento de UNA distancia
 * ("18K") queda en modo clásico sin tocar.
 *
 * Ejecutar: bunx tsx scripts/test-legacy-migration.ts
 * (usa una COPIA de db/custom.db en /tmp — nunca toca la original)
 */
import { cpSync, rmSync } from "node:fs";
import { execSync } from "node:child_process";

const TEST_DB = "/tmp/test-legacy-migration.db";
(process.env as Record<string, string | undefined>).NODE_ENV = "development";
process.env.DATABASE_URL = `file:${TEST_DB}`;

// BD de prueba NUEVA con el esquema ACTUAL de prisma/schema.prisma
// (el db/custom.db del repo puede estar desactualizado)
rmSync(TEST_DB, { force: true });
execSync(`bunx prisma db push --skip-generate`, {
  stdio: "pipe",
  env: process.env,
});
console.log(`BD de prueba: ${TEST_DB}\n`);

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

async function main() {
  const { ensureLegacyDistanceTabs } = await import(
    "../src/lib/legacy-distances"
  );
  const { PrismaClient } = await import("@prisma/client");

  // Cliente directo sobre el archivo de prueba (evita el fallback /tmp del
  // factory cuando NODE_ENV=development sin DATABASE_URL — aquí ya la fijamos)
  const prisma = new PrismaClient({
    datasources: { db: { url: `file:${TEST_DB}` } },
  } as never);

  const ts = Date.now();

  // ── 1) Evento legacy multi-distancia (el caso de San Sebastián) ──
  const ev = await prisma.event.create({
    data: {
      title: "TEST LEGACY MULTI",
      slug: `test-legacy-multi-${ts}`,
      sportType: "running",
      date: new Date("2027-01-30T16:00:00.000Z"),
      location: "San Cristóbal",
      distance: "6K, 10K, 21K",
      price: 10,
      maxParticipants: 500,
      status: "upcoming",
    },
  });

  const antes = await prisma.eventDistance.count({ where: { eventId: ev.id } });
  check("evento recién creado: 0 pestañas", antes === 0, String(antes));

  const created = await ensureLegacyDistanceTabs(ev.id);
  check("1ª llamada crea las pestañas (true)", created === true);

  const tabs = await prisma.eventDistance.findMany({
    where: { eventId: ev.id },
    orderBy: { sortOrder: "asc" },
  });
  check(
    "quedan 3 pestañas 6K/10K/21K con km 6/10/21",
    tabs.length === 3 &&
      tabs[0].label === "6K" && tabs[0].distanceKm === 6 &&
      tabs[1].label === "10K" && tabs[1].distanceKm === 10 &&
      tabs[2].label === "21K" && tabs[2].distanceKm === 21,
    JSON.stringify(tabs.map((t) => ({ l: t.label, km: t.distanceKm })))
  );
  check(
    "heredan precio del evento (10) y moneda vacía (hereda evento)",
    tabs.every((t) => t.price === 10 && t.currency === "" && t.active === true && t.maxParticipants === 0),
    JSON.stringify(tabs.map((t) => ({ p: t.price, c: t.currency, a: t.active })))
  );
  check(
    "sortOrder correlativo 0,1,2",
    tabs.map((t) => t.sortOrder).join(",") === "0,1,2"
  );

  // ── 2) Idempotencia ──
  const again = await ensureLegacyDistanceTabs(ev.id);
  const total = await prisma.eventDistance.count({ where: { eventId: ev.id } });
  check("2ª llamada NO duplica (false)", again === false);
  check("siguen siendo 3 pestañas", total === 3, String(total));

  // ── 3) Evento de UNA distancia: NO se migra (modo clásico intacto) ──
  const ev2 = await prisma.event.create({
    data: {
      title: "TEST LEGACY SINGLE",
      slug: `test-legacy-single-${ts}`,
      sportType: "running",
      date: new Date("2027-02-14T12:00:00.000Z"),
      location: "Venezuela",
      distance: "18K",
      price: 20,
      maxParticipants: 100,
      status: "upcoming",
    },
  });
  const r2 = await ensureLegacyDistanceTabs(ev2.id);
  const n2 = await prisma.eventDistance.count({ where: { eventId: ev2.id } });
  check('evento con "18K" NO migra (false)', r2 === false);
  check("y queda con 0 pestañas", n2 === 0, String(n2));

  // ── 4) Evento sin pestañas y SIN texto de distancia: no explota ──
  const ev3 = await prisma.event.create({
    data: {
      title: "TEST LEGACY EMPTY",
      slug: `test-legacy-empty-${ts}`,
      sportType: "running",
      date: new Date("2027-03-01T12:00:00.000Z"),
      location: "Venezuela",
      distance: "",
      price: 5,
      maxParticipants: 50,
      status: "upcoming",
    },
  });
  const r3 = await ensureLegacyDistanceTabs(ev3.id);
  check("evento sin texto de distancia → false sin error", r3 === false);

  // ── 5) ID inexistente → false sin error ──
  const r4 = await ensureLegacyDistanceTabs("no-existe-xyz");
  check("ID inexistente → false sin error", r4 === false);

  // ── 6) Las categorías generales NO se tocan ──
  await prisma.category.create({
    data: {
      eventId: ev.id,
      name: "LIBRE MASCULINO",
      minAge: 19,
      maxAge: 99,
      gender: "M",
      price: 10,
    },
  });
  await ensureLegacyDistanceTabs(ev.id);
  const cats = await prisma.category.findMany({ where: { eventId: ev.id } });
  check(
    "categoría general intacta (distanceId null tras re-intento)",
    cats.length === 1 && cats[0].distanceId === null
  );

  // ── Limpieza ──
  await prisma.event.delete({ where: { id: ev.id } });
  await prisma.event.delete({ where: { id: ev2.id } });
  await prisma.event.delete({ where: { id: ev3.id } });
  await prisma.$disconnect();
  rmSync(TEST_DB, { force: true });
  console.log("\n(limpieza: eventos de prueba eliminados, BD temporal borrada)");

  console.log(`\n═══ RESULTADO: ${pass} PASS / ${fail} FAIL ═══`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => {
  console.error("ERROR FATAL:", e);
  process.exit(1);
});
