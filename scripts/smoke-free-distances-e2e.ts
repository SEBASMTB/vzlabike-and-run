/**
 * Smoke E2E — DISTANCIAS LIBRES + categorías aisladas por pestaña.
 *
 * Sobre servidor de producción local (next start):
 *  1. BD nueva + evento SIN pestañas.
 *  2. Admin API: crea pestañas LIBRES — "1 Milla" (competitiva SIN km),
 *     "2K" y "50K Ultra" (km > 42, antes bloqueado).
 *  3. Admin API: categorías DISTINTAS por pestaña (bulk con distanceId).
 *  4. APIs públicas: pestañas y categorías aisladas por distanceId.
 *  5. Simula la lógica del wizard: pool de la pestaña + filtrado por
 *     edad × género (la categoría asignada es ÚNICA por distancia/rango).
 *  6. Género editable en línea (PUT categories → gender F).
 *  7. Limpieza.
 *
 * Ejecutar: bun scripts/smoke-free-distances-e2e.ts
 */
import { rmSync } from "node:fs";
import { execSync, spawn } from "node:child_process";
import crypto from "node:crypto";

const PORT = 3124;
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

/** Token admin con el MISMO formato que src/lib/auth.ts (payload.firma HMAC) */
function adminToken(): string {
  const now = Math.floor(Date.now() / 1000);
  const payload = { sub: "admin", role: "admin", iat: now, exp: now + 3600 };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", process.env.TOKEN_SECRET || "vzlabike-admin-secret-key")
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}
const AUTH = { Cookie: `admin_token=${adminToken()}`, "Content-Type": "application/json" };

/** Mismo filtrado que el wizard: pool de la pestaña + edad × género */
function wizardAssign(
  cats: Array<{ id: string; name: string; minAge: number; maxAge: number; gender: string; distanceId: string | null }>,
  distanceId: string,
  age: number,
  genero: string
): string | null {
  const pool = cats.filter((c) => c.distanceId === distanceId);
  const eligible = pool.filter((c) => {
    const minOk = age >= c.minAge;
    const maxOk = c.maxAge === 0 || c.maxAge >= 100 || age <= c.maxAge;
    const genderOk =
      !c.gender || c.gender === "Mixto" || c.gender === "MIX" || c.gender === "ALL" ||
      !genero || c.gender === genero;
    return minOk && maxOk && genderOk;
  });
  if (eligible.length === 0) return null;
  const exact = eligible.filter((c) => c.gender === genero);
  const p = exact.length > 0 ? exact : eligible;
  return [...p].sort((a, b) => a.maxAge - a.minAge - (b.maxAge - b.minAge))[0].name;
}

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({ datasources: { db: { url: `file:${DB}` } } } as never);

  const slug = `smoke-free-${Date.now()}`;
  const ev = await prisma.event.create({
    data: {
      title: "SMOKE DISTANCIAS LIBRES",
      slug,
      sportType: "running",
      date: new Date("2027-02-20T16:00:00.000Z"),
      location: "Caracas",
      distance: "",
      price: 8,
      maxParticipants: 500,
      status: "upcoming",
      bibBoxSize: 150,
    },
  });
  await prisma.$disconnect();

  console.log(`Arrancando next start :${PORT} …`);
  const server = spawn("bunx", ["next", "start", "-p", String(PORT)], {
    env: process.env, stdio: "ignore", detached: false,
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
    // ── 1) Pestañas LIBRES: "1 Milla" sin km (competitiva), 2K, 50K (>42) ──
    const dRes = await fetch(`${base}/api/admin/events/${ev.id}/distances`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify({
        distances: [
          { tempKey: "t1", label: "1 Milla", distanceKm: null, isRecreativa: false, maxParticipants: 50, price: 8, priceBs: 0, active: true, currency: "" },
          { tempKey: "t2", label: "2K", distanceKm: 2, isRecreativa: false, maxParticipants: 100, price: 5, priceBs: 0, active: true, currency: "" },
          { tempKey: "t3", label: "50K Ultra", distanceKm: 50, isRecreativa: false, maxParticipants: 0, price: 30, priceBs: 0, active: true, currency: "" },
        ],
      }),
    });
    check("POST distances (1 Milla sin km + 50K >42) → 201", dRes.status === 201, `${dRes.status}`);
    const dText = await dRes.text();
    const dJson = JSON.parse(dText);
    const tabs: Array<{ id: string; label: string; distanceKm: number | null }> = dJson.distances || dJson.rows || [];
    check("3 pestañas guardadas", tabs.length === 3, JSON.stringify(dJson).slice(0, 200));
    const byLabel = new Map(tabs.map((t) => [t.label, t]));
    check('"1 Milla" guardada con km null (sin bloqueo)', byLabel.get("1 Milla")?.distanceKm === null);
    check('"50K Ultra" guardada con km 50 (sin tope 42)', byLabel.get("50K Ultra")?.distanceKm === 50);
    check('"2K" guardada con km 2', byLabel.get("2K")?.distanceKm === 2);
    const [milla, dosk, ultra] = [byLabel.get("1 Milla")!, byLabel.get("2K")!, byLabel.get("50K Ultra")!];

    // ── 2) Categorías DISTINTAS por pestaña (bulk con distanceId) ──
    const cRes = await fetch(`${base}/api/admin/events/${ev.id}/categories/bulk`, {
      method: "POST",
      headers: AUTH,
      body: JSON.stringify({
        categories: [
          { name: "MILLA GENERAL", minAge: 16, maxAge: 99, gender: "MIXTO", distanceId: milla.id, price: 8, orden: 0 },
          { name: "INFANTIL 7-12", minAge: 7, maxAge: 12, gender: "MIXTO", distanceId: dosk.id, price: 5, orden: 0 },
          { name: "ELITE 18-39", minAge: 18, maxAge: 39, gender: "M", distanceId: ultra.id, price: 30, orden: 0 },
          { name: "MASTER 40+", minAge: 40, maxAge: 99, gender: "F", distanceId: ultra.id, price: 30, orden: 1 },
        ],
      }),
    });
    check("POST categories/bulk por pestaña → 201", cRes.status === 201, `${cRes.status}`);
    // ── 3) API pública del evento: pestañas visibles ──
    const evRes = await fetch(`${base}/api/events/${slug}`);
    check("GET /api/events/[slug] → 200", evRes.status === 200);
    const evJson = await evRes.json();
    check(
      "público ve las 3 pestañas libres (1 Milla, 2K, 50K Ultra)",
      evJson.distances?.length === 3 &&
        evJson.distances.map((d: { label: string }) => d.label).join("|") === "1 Milla|2K|50K Ultra",
      JSON.stringify(evJson.distances?.map((d: { label: string }) => d.label))
    );

    // ── 4) API pública de categorías: aisladas por distanceId ──
    const catRes = await fetch(`${base}/api/events/${slug}/categories`);
    const catJson = await catRes.json();
    const cats = catJson.categories || [];
    check("público expone 4 categorías con distanceId", cats.length === 4 && cats.every((c: { distanceId: string | null }) => !!c.distanceId));
    const ultraPool = cats.filter((c: { distanceId: string }) => c.distanceId === ultra.id);
    check("pestaña 50K solo tiene SUS 2 categorías (sin fuga de otras pestañas)", ultraPool.length === 2 && ultraPool.every((c: { name: string }) => ["ELITE 18-39", "MASTER 40+"].includes(c.name)));

    // ── 5) Wizard: asignación única por edad × género dentro de la pestaña ──
    const assign = (d: { id: string }, age: number, g: string) =>
      wizardAssign(cats, d.id, age, g);
    check("50K · 30 años M → ELITE 18-39", assign(ultra, 30, "M") === "ELITE 18-39");
    check("50K · 45 años F → MASTER 40+", assign(ultra, 45, "F") === "MASTER 40+");
    check("50K · 45 años M → null (la categoría 40+ es SOLO F: sin categoría correcto)", assign(ultra, 45, "M") === null);
    check("50K · 15 años → null (fuera de rango: el wizard avisa)", assign(ultra, 15, "M") === null);
    check("2K · 10 años MIXTO → INFANTIL 7-12", assign(dosk, 10, "MIXTO") === "INFANTIL 7-12");
    check("2K · 30 años → null (fuera de rango infantil)", assign(dosk, 30, "M") === null);
    check("1 Milla · 25 años F → MILLA GENERAL (mixta acepta ambos)", assign(milla, 25, "F") === "MILLA GENERAL");
    check("las categorías de 2K NO filtran a la pestaña 50K", wizardAssign(cats, ultra.id, 10, "MIXTO") === null);

    // ── 6) Género editable en línea: PUT categories gender ──
    const elite = cats.find((c: { name: string }) => c.name === "ELITE 18-39");
    const gRes = await fetch(`${base}/api/admin/events/${ev.id}/categories`, {
      method: "PUT",
      headers: AUTH,
      body: JSON.stringify({ categoryId: elite.id, gender: "F" }),
    });
    check("PUT género ELITE 18-39 M→F → 200 (cambio en línea sin borrar)", gRes.status === 200, `${gRes.status} ${await gRes.text()}`);
    const catRes2 = await fetch(`${base}/api/events/${slug}/categories`);
    const catJson2 = await catRes2.json();
    const elite2 = (catJson2.categories || []).find((c: { id: string }) => c.id === elite.id);
    check("el género persistió como F", elite2?.gender === "F", `gender=${elite2?.gender}`);

    // ── 7) Sin regresión: migración legacy sigue sin tocar eventos con pestañas ──
    const evRes2 = await fetch(`${base}/api/events/${slug}`);
    const evJson2 = await evRes2.json();
    check("re-GET no duplica pestañas (idempotente)", evJson2.distances.length === 3);
  } finally {
    server.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 800));
    server.kill("SIGKILL");
  }

  console.log(`\n═══ RESULTADO: ${pass} pass, ${fail} fail ═══`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
