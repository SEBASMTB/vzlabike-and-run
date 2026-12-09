/**
 * Test: baja de cuenta propia — DELETE /api/auth/mi-cuenta
 * "Mi Perfil → Mi Cuenta → Dar de baja mi cuenta"
 *
 * Ejecuta los route handlers reales contra la BD local (db/custom.db):
 *   DATABASE_URL="file:./db/custom.db" bunx tsx scripts/test-mi-cuenta.ts
 *
 * Cobertura:
 *  - 401 sin sesión
 *  - Registro con Runner vinculado (cédula histórica)
 *  - DELETE sin contraseña / contraseña incorrecta → 400, la cuenta sobrevive
 *  - Token de recuperación creado antes de la baja → se limpia con la cuenta
 *  - DELETE correcto → 200, cookie de sesión eliminada en la respuesta
 *  - User eliminado de la BD; la sesión previa queda inválida (me → 401)
 *  - Login con las credenciales anteriores → ya no funciona
 *  - Runner vinculado SE CONSERVA (historial deportivo por cédula)
 *  - Repetición idempotente (sin sesión válida → 401)
 */
import { NextRequest } from "next/server";
import { randomBytes } from "crypto";
import { createUserToken, normalizeCedula } from "../src/lib/user-auth";
import { POST as registrarsePOST } from "../src/app/api/auth/registrarse/route";
import { POST as iniciarSesionPOST } from "../src/app/api/auth/iniciar-sesion/route";
import { GET as meGET } from "../src/app/api/auth/me/route";
import { POST as recuperarPOST } from "../src/app/api/auth/recuperar-contrasena/route";
import { DELETE as miCuentaDELETE } from "../src/app/api/auth/mi-cuenta/route";
import { getDb } from "../src/lib/db";

const BASE = "http://localhost:3100";
const IP = "10.10.10.7";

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

function makeReq(
  url: string,
  method: string,
  body: unknown,
  headers: Record<string, string> = {}
) {
  return new NextRequest(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": IP,
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function main() {
  console.log("═══ D0: endpoint sin sesión ═══");
  const rNoAuth = await miCuentaDELETE(
    makeReq(`${BASE}/api/auth/mi-cuenta`, "DELETE", { password: "x" })
  );
  check("DELETE sin sesión → 401", rNoAuth.status === 401);

  const prisma = await getDb();
  const rand = randomBytes(4).toString("hex");
  const email = `vbrbaja${rand}@test.local`;
  // La app normaliza la cédula (quita guiones/puntos) — sembrar el Runner
  // con la MISMA forma normalizada para que la vinculación coincida.
  const cedula = normalizeCedula(`V-28${Math.floor(1000000 + Math.random() * 8999999)}`);
  const password = "BajaPrueba1a!";

  console.log("═══ D1: cuenta de prueba con Runner vinculado ═══");
  const runner = await prisma.runner.create({
    data: {
      cedula,
      nombres: "Baja",
      apellidos: `Cuenta ${rand}`,
      fechaNacimiento: new Date("1995-05-10T12:00:00.000Z"),
      genero: "M",
    },
  });

  const rReg = await registrarsePOST(
    makeReq(`${BASE}/api/auth/registrarse`, "POST", {
      nombre: "Baja",
      apellido: "Cuenta",
      email,
      password,
      cedula,
    })
  );
  check("Registro de la cuenta → 200", rReg.status === 200);
  const regData = (await rReg.json().catch(() => ({}))) as {
    ok?: boolean;
    linked?: boolean;
    user?: { id?: string };
  };
  check("cuenta vinculada al Runner por cédula", regData.linked === true);
  const userId = regData.user?.id as string;
  check("id de usuario presente", Boolean(userId));
  if (!userId) throw new Error("sin userId, abortando");

  const authHeaders = { cookie: `vbr_user_token=${createUserToken(userId)}` };

  const rMe = await meGET(
    new NextRequest(`${BASE}/api/auth/me`, { headers: authHeaders })
  );
  check("GET /me con sesión → 200 (antes de la baja)", rMe.status === 200);

  console.log("═══ D2: protecciones del borrado ═══");
  const rNoPass = await miCuentaDELETE(
    makeReq(`${BASE}/api/auth/mi-cuenta`, "DELETE", {}, authHeaders)
  );
  check("DELETE sin contraseña → 400", rNoPass.status === 400);

  const rBad = await miCuentaDELETE(
    makeReq(`${BASE}/api/auth/mi-cuenta`, "DELETE", { password: "incorrecta" }, authHeaders)
  );
  check("DELETE con contraseña incorrecta → 400", rBad.status === 400);
  check(
    "la cuenta SOBREVIVE tras intentos fallidos",
    (await prisma.user.findUnique({ where: { id: userId } })) !== null
  );

  console.log("═══ D3: baja correcta ═══");
  const rRec = await recuperarPOST(
    makeReq(`${BASE}/api/auth/recuperar-contrasena`, "POST", { email })
  );
  check("solicitud de recuperación → 200 (crea token)", rRec.status === 200);
  const tokensBefore = await prisma.passwordResetToken.count({ where: { userId } });
  check("token de recuperación creado (≥1)", tokensBefore >= 1);

  const rDel = await miCuentaDELETE(
    makeReq(`${BASE}/api/auth/mi-cuenta`, "DELETE", { password }, authHeaders)
  );
  const delData = (await rDel.json().catch(() => ({}))) as { ok?: boolean };
  check("DELETE con contraseña correcta → 200 ok", rDel.status === 200 && delData.ok === true);
  const setCookie = rDel.headers.get("set-cookie") || "";
  check("la respuesta limpia la cookie de sesión", /vbr_user_token/i.test(setCookie));

  console.log("═══ D4: efecto en la base de datos ═══");
  check(
    "User eliminado de la BD",
    (await prisma.user.findUnique({ where: { id: userId } })) === null
  );
  const tokensAfter = await prisma.passwordResetToken.count({ where: { userId } });
  check("PasswordResetToken del usuario = 0 (limpieza)", tokensAfter === 0);

  const rMe2 = await meGET(
    new NextRequest(`${BASE}/api/auth/me`, { headers: authHeaders })
  );
  check("GET /me con la cookie previa → 401 (sesión inválida)", rMe2.status === 401);

  const rLogin = await iniciarSesionPOST(
    makeReq(`${BASE}/api/auth/iniciar-sesion`, "POST", { email, password })
  );
  check("login con las credenciales anteriores → NO 200", rLogin.status !== 200);

  const runnerAfter = await prisma.runner.findUnique({ where: { id: runner.id } });
  check("Runner vinculado SE CONSERVA (historial deportivo)", runnerAfter !== null);

  const rAgain = await miCuentaDELETE(
    makeReq(`${BASE}/api/auth/mi-cuenta`, "DELETE", { password }, authHeaders)
  );
  check("DELETE repetido (sesión ya inválida) → 401", rAgain.status === 401);

  // ── Limpieza de datos de prueba ──
  await prisma.runner.delete({ where: { id: runner.id } }).catch(() => {});
  await prisma.user.deleteMany({ where: { email } }).catch(() => {});
  await prisma.passwordResetToken.deleteMany({ where: { userId } }).catch(() => {});

  console.log(`\nRESULTADO: ${pass} OK · ${fail} FALLOS`, fail === 0 ? "— TODO OK" : "— HAY FALLOS");
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("ERROR FATAL:", err);
  process.exit(2);
});
