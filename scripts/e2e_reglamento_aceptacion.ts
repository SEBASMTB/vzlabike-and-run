/**
 * E2E de la cláusula de aceptación del REGLAMENTO GENERAL DE COMPETENCIA:
 *   1) crea usuario de prueba verificado (directo en BD, hash scrypt de la app)
 *   2) inicia sesión (cookie vbr_user_token)
 *   3) POST /register SIN reglamentoAccepted → 400 (bloqueado server-side)
 *   4) POST /register CON reglamentoAccepted:true → inscripción creada con
 *      reglamentoVersion (sha256-16) + reglamentoSnapshot (texto íntegro)
 *   5) limpia: inscripción + usuario de prueba
 */
import { getDb } from "../src/lib/db";
import { hashPassword } from "../src/lib/user-auth";

const BASE = "http://localhost:3001";
const SLUG = "farmaluna-10k-2024";
const CORREO = `e2e-reglamento-${Date.now()}@test.local`;
const CLAVE = "PruebaReglamento2026!";

async function main() {
  const db = await getDb();

  // ── 1. Usuario verificado ──
  const user = await db.user.create({
    data: {
      email: CORREO,
      passwordHash: hashPassword(CLAVE),
      nombre: "E2E Reglamento",
      emailVerified: true,
    },
  });
  console.log("usuario:", user.id);

  // ── 2. Login (cookie jar) ──
  const login = await fetch(`${BASE}/api/auth/iniciar-sesion`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: CORREO, password: CLAVE }),
  });
  const setCookie = login.headers.get("set-cookie") || "";
  const cookie = setCookie.split(";")[0];
  if (!login.ok || !cookie) {
    console.error("LOGIN FALLÓ:", login.status, await login.text());
    await db.user.delete({ where: { id: user.id } });
    process.exit(1);
  }
  console.log("login OK, cookie:", cookie.slice(0, 24) + "…");

  const payload = {
    eventId: SLUG,
    firstName: "E2E",
    lastName: "Reglamento",
    email: CORREO,
    phone: "04120000000",
    idNumber: "30000000",
    documentType: "CEDULA",
    gender: "M",
    dateOfBirth: "15/03/1995",
    shirtSize: "M",
    category: "Elite Masculino",
    team: "",
    emergencyContact: "Contacto Prueba",
    emergencyPhone: "04120000001",
    emergRelation: "Hermano",
    estado: "Distrito Capital",
    ciudad: "Caracas",
    pais: "Venezuela",
    paymentMethod: "transferencia",
    paymentRef: `E2E-REGL-${Date.now()}`,
    paymentBank: "",
    paymentProof: "",
    waiverAccepted: true,
    totalAmount: 45,
    currency: "USD",
    registrationType: "self",
  };

  let fallos = 0;

  // ── 3. SIN reglamentoAccepted → 400 ──
  const r1 = await fetch(`${BASE}/api/events/${SLUG}/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(payload),
  });
  const j1 = await r1.json().catch(() => ({}));
  const ok1 = r1.status === 400 && String(j1.error || "").includes("Reglamento");
  console.log(`sin aceptación → HTTP ${r1.status} «${j1.error}» ${ok1 ? "✓" : "✗ FALLO"}`);
  if (!ok1) fallos++;

  const sinRegistro = await db.registration.count({
    where: { email: CORREO, eventId: (await db.event.findUnique({ where: { slug: SLUG } }))!.id },
  });
  console.log(`inscripciones en BD tras el rechazo: ${sinRegistro} ${sinRegistro === 0 ? "✓ (nada creado)" : "✗ FALLO"}`);
  if (sinRegistro !== 0) fallos++;

  // ── 4. CON reglamentoAccepted → inscripción con snapshot ──
  const r2 = await fetch(`${BASE}/api/events/${SLUG}/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ ...payload, reglamentoAccepted: true }),
  });
  const j2 = await r2.json().catch(() => ({}));
  console.log(`con aceptación → HTTP ${r2.status} ${r2.ok ? "✓" : "✗ FALLO " + JSON.stringify(j2).slice(0, 200)}`);
  if (!r2.ok) fallos++;

  const reg = await db.registration.findFirst({
    where: { email: CORREO, eventId: (await db.event.findUnique({ where: { slug: SLUG } }))!.id },
    select: { id: true, reglamentoVersion: true, reglamentoSnapshot: true, waiverAccepted: true },
  });
  const snapshotOk =
    reg &&
    reg.reglamentoVersion.length === 16 &&
    (reg.reglamentoSnapshot || "").includes("REGLAMENTO GENERAL DE COMPETENCIA") &&
    (reg.reglamentoSnapshot || "").includes("ARTÍCULO 12") &&
    (reg.reglamentoSnapshot || "").includes("es REFERENCIAL") &&
    (reg.reglamentoSnapshot || "").includes("FICHA TÉCNICA DEL EVENTO") &&
    (reg.reglamentoSnapshot || "").includes("Fecha de vigencia");
  console.log(
    `snapshot: versión=${reg?.reglamentoVersion} largo=${(reg?.reglamentoSnapshot || "").length} chars ${
      snapshotOk ? "✓ (artículos 1–12 + franelas + ficha + vigencia)" : "✗ FALLO"
    }`
  );
  if (!snapshotOk) fallos++;

  // ── 5. Limpieza ──
  if (reg) await db.registration.delete({ where: { id: reg.id } });
  await db.user.delete({ where: { id: user.id } });
  const quedan = await db.registration.count({ where: { email: CORREO } });
  console.log(`limpieza: inscripciones restantes=${quedan} usuario borrado ✓`);

  console.log(fallos === 0 ? "\nE2E REGLAMENTO: TODO OK" : `\nE2E REGLAMENTO: ${fallos} FALLOS`);
  process.exit(fallos === 0 ? 0 : 1);
}

main().catch(async (e) => {
  console.error("ERROR:", e.message);
  try {
    const db = await getDb();
    await db.user.deleteMany({ where: { email: { startsWith: "e2e-reglamento-" } } });
  } catch {}
  process.exit(1);
});
