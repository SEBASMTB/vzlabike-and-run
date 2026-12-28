/**
 * Verificación VISUAL — CUPOS AL PÚBLICO + campos obligatorios + banner
 * (vzlabikeandrun.com) — corre contra el servidor en :3001 con build actual.
 *
 * Escenarios:
 *   1. Ficha PC con números de vitrina «25 de 1400» + enlace de inscritos.
 *   2. Ficha MÓVIL con barra oculta y enlace oculto (lookup de dorsal vivo).
 *   3. Ficha con cierre manual: banner nuevo + botón rojo sólido.
 *   4. Wizard móvil: campos obligatorios destacados (borde + fondo vacío),
 *      fecha 0001 y 2024 rechazadas con mensajes del rango dinámico.
 *   5. Panel admin: sección «Cupos al público (urgencia)» del diálogo.
 *
 * Uso: node scripts/visual-cupos-publico.mjs
 */
import { chromium } from "playwright";
import { execSync } from "child_process";

const BASE = "http://localhost:3001";
const SLUG = "e2e-cupos-publico";
const OUT = "/tmp/render";
execSync(`mkdir -p ${OUT}`);

function db(sql) {
  execSync(`npx tsx scripts/db-exec.ts ${JSON.stringify(sql)}`, {
    cwd: process.cwd(),
    stdio: "pipe",
  });
}

const adminToken = (() => {
  const res = execSync(
    `curl -s -i -X POST ${BASE}/api/admin/auth -H 'Content-Type: application/json' -d '{"password":"vzlabike2024"}'`,
    { encoding: "utf8" }
  );
  const m = res.match(/admin_token=([^;]+)/);
  if (!m) throw new Error("no admin token");
  return m[1];
})();
const userToken = (() => {
  const out = execSync(`npx tsx scripts/seed-cupos-publico.ts`, { encoding: "utf8" });
  const m = out.match(/E2E_TOKEN=(\S+)/);
  if (!m) throw new Error("no user token");
  return m[1];
})();

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();

// ── 1. Ficha PC con números de vitrina ──
db(`UPDATE Event SET showQuotaBar=1, showParticipantsList=1, publicSpotsRemaining=25, publicSpotsMax=1400, soldOutManual=0 WHERE slug='${SLUG}'`);
await page.goto(`${BASE}/eventos/${SLUG}`, { waitUntil: "networkidle" });
await page.screenshot({ path: `${OUT}/1-pc-vitrina.png`, fullPage: false });

// ── 2. Ficha MÓVIL con barra y enlace ocultos ──
db(`UPDATE Event SET showQuotaBar=0, showParticipantsList=0 WHERE slug='${SLUG}'`);
const mob = await browser.newContext({ viewport: { width: 390, height: 844 } });
const mpage = await mob.newPage();
await mpage.goto(`${BASE}/eventos/${SLUG}`, { waitUntil: "networkidle" });
await mpage.locator("text=Consulta tu dorsal").first().scrollIntoViewIfNeeded().catch(() => {});
await mpage.waitForTimeout(400);
await mpage.screenshot({ path: `${OUT}/2-movil-oculto.png`, fullPage: false });

// ── 3. Ficha con cierre manual (banner + botón) ──
db(`UPDATE Event SET showQuotaBar=1, showParticipantsList=1, soldOutManual=1 WHERE slug='${SLUG}'`);
await page.goto(`${BASE}/eventos/${SLUG}`, { waitUntil: "networkidle" });
await page.screenshot({ path: `${OUT}/3-pc-agotado.png`, fullPage: false });
await page.locator("button:has-text('Cupos agotados')").first().scrollIntoViewIfNeeded();
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/3b-pc-agotado-boton.png`, fullPage: false });
db(`UPDATE Event SET soldOutManual=0 WHERE slug='${SLUG}'`);

// ── 4. Wizard móvil: campos obligatorios + fechas imposibles ──
await mob.addCookies([
  { name: "vbr_user_token", value: userToken, domain: "localhost", path: "/" },
]);
await mpage.goto(`${BASE}/eventos/${SLUG}/inscribirse`, { waitUntil: "networkidle" });
// Los campos personales aparecen al escribir la cédula (datosVisibles ≥4 dígitos)
await mpage.fill("input#cedula", "27890123");
await mpage.waitForTimeout(800);
await mpage.screenshot({ path: `${OUT}/4-wizard-movil-campos.png`, fullPage: false });

// Fecha imposible 0001: el input date limita el picker; escribir directo
// usa JS fill — el wizard debe mostrar el diagnóstico de edad imposible.
await mpage.locator("input#fechaNacimiento").scrollIntoViewIfNeeded();
try {
  await mpage.fill("input#fechaNacimiento", "0001-01-01");
  await mpage.waitForTimeout(900);
  await mpage.locator("input#fechaNacimiento").scrollIntoViewIfNeeded();
  await mpage.screenshot({ path: `${OUT}/5-wizard-fecha-0001.png`, fullPage: false });
} catch (e) {
  console.log("(input 0001 rechazado por el propio selector: OK también)");
}

try {
  await mpage.fill("input#fechaNacimiento", "2024-05-01");
  await mpage.waitForTimeout(900);
  await mpage.screenshot({ path: `${OUT}/6-wizard-fecha-2024.png`, fullPage: false });
} catch (e) {
  console.log("(input 2024 rechazado por el propio selector)");
}

// ── 5. Panel admin: diálogo de eventos con la sección nueva ──
const adm = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await adm.addCookies([
  { name: "admin_token", value: adminToken, domain: "localhost", path: "/" },
]);
const apage = await adm.newPage();
await apage.goto(`${BASE}/admin/eventos`, { waitUntil: "domcontentloaded", timeout: 60000 });
await apage.waitForSelector("tr:has-text('E2E CUPOS')", { timeout: 30000 });
const row = apage.locator("tr", { hasText: "E2E CUPOS" }).first();
await row.locator('button[aria-label="Editar evento"]').click();
await apage.waitForTimeout(900);
const label = apage.getByText("Cupos al público (urgencia)").first();
await label.scrollIntoViewIfNeeded();
await apage.waitForTimeout(300);
await apage.screenshot({ path: `${OUT}/7-admin-dialogo-cupos.png`, fullPage: false });

await browser.close();
console.log("Screenshots OK en", OUT);
