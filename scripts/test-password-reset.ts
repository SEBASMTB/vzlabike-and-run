/**
 * Test: flujo completo de recuperación de contraseña (Task C)
 * "¿Olvidaste tu contraseña?" → token 1h → nueva contraseña → token invalidado.
 *
 * Ejecuta los route handlers reales contra la BD local (db/custom.db):
 *   bunx tsx scripts/test-password-reset.ts
 *
 * Cobertura:
 *  - Librería de tokens (generate/hash/expiry/temp password)
 *  - POST /api/auth/recuperar-contrasena (existe, no existe, email inválido,
 *    anti-enumeración, re-solicitud invalida tokens previos)
 *  - POST /api/auth/restablecer-contrasena (éxito, token usado, expirado,
 *    falsificado, contraseña corta, nueva contraseña funciona en login)
 *  - API admin /api/admin/users (401 sin auth, PATCH asigna clave)
 */
import { NextRequest } from "next/server";

import {
  generateResetToken,
  hashResetToken,
  resetTokenExpiry,
  generateTemporaryPassword,
  RESET_TOKEN_TTL_MS,
} from "../src/lib/password-reset";
import { verifyPassword, hashPassword } from "../src/lib/user-auth";
import { POST as recuperarPOST } from "../src/app/api/auth/recuperar-contrasena/route";
import { POST as restablecerPOST } from "../src/app/api/auth/restablecer-contrasena/route";
import { GET as usersGET, } from "../src/app/api/admin/users/route";
import { PATCH as userPATCH } from "../src/app/api/admin/users/[id]/route";
import { getDb } from "../src/lib/db";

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

function makeReq(url: string, body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "10.9.8.7", ...headers },
    body: JSON.stringify(body),
  });
}

async function main() {
  console.log("═══ C0: librería de tokens ═══");

  const tok = generateResetToken();
  check("generateResetToken: 43 chars base64url", tok.length === 43 && /^[A-Za-z0-9_-]+$/.test(tok));
  check("hashResetToken: SHA-256 hex 64 chars", /^[a-f0-9]{64}$/.test(hashResetToken(tok)));
  check("hash es determinista", hashResetToken(tok) === hashResetToken(tok));
  check("tokens distintos → hashes distintos", hashResetToken(generateResetToken()) !== hashResetToken(tok));
  const exp = resetTokenExpiry();
  check(
    "expiry ≈ ahora + 1h",
    Math.abs(exp.getTime() - (Date.now() + RESET_TOKEN_TTL_MS)) < 2000
  );
  const tmp = generateTemporaryPassword();
  check("clave temporal: 8 chars sin 0/O/1/I", /^[A-HJ-NP-Z2-9]{8}$/.test(tmp));
  check("verifyPassword valida el esquema scrypt", verifyPassword("secreto123", hashPassword("secreto123")));
  check("verifyPassword rechaza contraseña incorrecta", !verifyPassword("otra", hashPassword("secreto123")));

  console.log("═══ C1-C3: BD + flujo completo ═══");
  const prisma = await getDb();

  // Usuario efímero exclusivo del test
  const email = `test-reset-${Date.now()}@vbr-test.local`;
  const user = await prisma.user.create({
    data: { email, passwordHash: hashPassword("claveVieja1"), nombre: "Test Reset" },
  });

  // ── Solicitud de recuperación ──
  const res1 = await recuperarPOST(makeReq("http://localhost:3100/api/auth/recuperar-contrasena", { email }));
  const d1 = await res1.json();
  check("recuperar (correo existe): 200 ok", res1.status === 200 && d1.ok === true);
  check("recuperar: mensaje público sin revelar existencia", typeof d1.message === "string" && d1.message.length > 20);
  check("recuperar: SIN key → mensaje menciona configuración/admin", !process.env.RESEND_API_KEY && /configuración/.test(d1.message));

  const rows1 = await prisma.passwordResetToken.findMany({
    where: { userId: user.id, usedAt: null },
  });
  check("token creado en BD (1 vigente)", rows1.length === 1);
  check("expiresAt ≈ createdAt + 1h", Math.abs(rows1[0].expiresAt.getTime() - (rows1[0].createdAt.getTime() + 3600_000)) < 5000);
  check("BD guarda hash de 64 hex, no el token crudo", /^[a-f0-9]{64}$/.test(rows1[0].tokenHash));

  // Anti-enumeración: correo inexistente devuelve EXACTAMENTE lo mismo
  const res2 = await recuperarPOST(makeReq("http://localhost:3100/api/auth/recuperar-contrasena", { email: "noexiste@vbr-test.local" }));
  const d2 = await res2.json();
  check("recuperar (correo NO existe): 200 ok", res2.status === 200 && d2.ok === true);
  check("anti-enumeración: misma respuesta que con correo real", d2.message === d1.message && res2.status === res1.status);

  const res3 = await recuperarPOST(makeReq("http://localhost:3100/api/auth/recuperar-contrasena", { email: "no-es-un-email" }));
  check("recuperar: email inválido → 400", res3.status === 400);

  // Re-solicitud invalida el primer token
  const res4 = await recuperarPOST(makeReq("http://localhost:3100/api/auth/recuperar-contrasena", { email }));
  await res4.json();
  const vigentes = await prisma.passwordResetToken.findMany({ where: { userId: user.id, usedAt: null } });
  const invalidados = await prisma.passwordResetToken.findMany({ where: { userId: user.id, usedAt: { not: null } } });
  check("re-solicitud: 1 token vigente nuevo", vigentes.length === 1);
  check("re-solicitud: tokens previos invalidados", invalidados.length === 1);
  const tokenVigente = vigentes[0].tokenHash;

  // Recupera el token CRUDO: no está en la BD — para el test lo generamos
  // manualmente con el mismo algoritmo y lo insertamos (simula el enlace del correo)
  const rawToken = generateResetToken();
  await prisma.passwordResetToken.update({
    where: { id: vigentes[0].id },
    data: { tokenHash: hashResetToken(rawToken) },
  });

  console.log("═══ C4: restablecer ═══");

  // Contraseña corta
  const rShort = await restablecerPOST(makeReq("http://localhost:3100/api/auth/restablecer-contrasena", { token: rawToken, password: "123" }));
  check("restablecer: contraseña corta → 400", rShort.status === 400);

  // Token falsificado
  const rFake = await restablecerPOST(makeReq("http://localhost:3100/api/auth/restablecer-contrasena", { token: generateResetToken(), password: "claveNueva1" }));
  check("restablecer: token inexistente → 400 genérico", rFake.status === 400);

  // Éxito
  const rOk = await restablecerPOST(makeReq("http://localhost:3100/api/auth/restablecer-contrasena", { token: rawToken, password: "claveNueva1" }));
  const dOk = await rOk.json();
  check("restablecer: 200 ok", rOk.status === 200 && dOk.ok === true);
  const u1 = await prisma.user.findUnique({ where: { id: user.id } });
  check("nueva contraseña cifrada con scrypt", !!u1 && verifyPassword("claveNueva1", u1.passwordHash));
  check("contraseña anterior dejó de funcionar", !verifyPassword("claveVieja1", u1!.passwordHash));
  const usado = await prisma.passwordResetToken.findUnique({ where: { id: vigentes[0].id } });
  check("token marcado como usado (usedAt)", !!usado?.usedAt);

  // Reuso del mismo token → rechazado
  const rReuse = await restablecerPOST(makeReq("http://localhost:3100/api/auth/restablecer-contrasena", { token: rawToken, password: "otraClave2" }));
  check("restablecer: token reutilizado → 400", rReuse.status === 400);
  const u2 = await prisma.user.findUnique({ where: { id: user.id } });
  check("contraseña sigue siendo claveNueva1 tras intento de reuso", verifyPassword("claveNueva1", u2!.passwordHash));

  // Token expirado
  const rawExpired = generateResetToken();
  await prisma.passwordResetToken.create({
    data: { userId: user.id, tokenHash: hashResetToken(rawExpired), expiresAt: new Date(Date.now() - 1000) },
  });
  const rExp = await restablecerPOST(makeReq("http://localhost:3100/api/auth/restablecer-contrasena", { token: rawExpired, password: "claveNueva2" }));
  check("restablecer: token expirado → 400 genérico", rExp.status === 400);
  const rExp2 = await restablecerPOST(makeReq("http://localhost:3100/api/auth/restablecer-contrasena", { token: rawExpired, password: "claveNueva2" }));
  const dExp2 = await rExp2.json();
  check("mensaje genérico (no revela si expiró o fue usado)", /no es válido o ya expiró/.test(dExp2.error || ""));

  console.log("═══ C5: API admin (clave temporal) ═══");

  const rNoAuth = await usersGET(new NextRequest("http://localhost:3100/api/admin/users"));
  check("GET /api/admin/users sin sesión admin → 401", rNoAuth.status === 401);

  const rList = await usersGET(makeAdminReq("http://localhost:3100/api/admin/users"));
  const dList = await rList.json();
  check("GET con auth: 200 + lista", rList.status === 200 && Array.isArray(dList.users));
  check("nunca expone passwordHash", dList.users.every((u: Record<string, unknown>) => !("passwordHash" in u)));
  check("incluye vinculación Runner (o null)", dList.users.every((u: { runner: unknown }) => u.runner === null || (u.runner && typeof u.runner === "object")));

  const rPatch = await userPATCH(
    makeAdminPatchReq(`http://localhost:3100/api/admin/users/${user.id}`, {}),
    { params: Promise.resolve({ id: user.id }) }
  );
  const dPatch = await rPatch.json();
  check("PATCH (vacío): 200 + genera clave temporal", rPatch.status === 200 && typeof dPatch.temporaryPassword === "string");
  check("clave temporal cumple el formato", /^[A-HJ-NP-Z2-9]{8}$/.test(dPatch.temporaryPassword || ""));
  const u3 = await prisma.user.findUnique({ where: { id: user.id } });
  check("login funciona con la clave temporal generada", verifyPassword(dPatch.temporaryPassword, u3!.passwordHash));

  const rPatch2 = await userPATCH(
    makeAdminPatchReq(`http://localhost:3100/api/admin/users/${user.id}`, { newPassword: "claveManual3" }),
    { params: Promise.resolve({ id: user.id }) }
  );
  const dPatch2 = await rPatch2.json();
  check("PATCH (clave escrita por admin): 200 sin devolver la clave", rPatch2.status === 200 && dPatch2.temporaryPassword === null);
  const u4 = await prisma.user.findUnique({ where: { id: user.id } });
  check("login funciona con la clave escrita por admin", verifyPassword("claveManual3", u4!.passwordHash));

  const rPatchShort = await userPATCH(
    makeAdminPatchReq(`http://localhost:3100/api/admin/users/${user.id}`, { newPassword: "123" }),
    { params: Promise.resolve({ id: user.id }) }
  );
  check("PATCH: clave corta → 400", rPatchShort.status === 400);

  const rPatch404 = await userPATCH(
    makeAdminPatchReq("http://localhost:3100/api/admin/users/no-existe-xyz", {}),
    { params: Promise.resolve({ id: "no-existe-xyz" }) }
  );
  check("PATCH: usuario inexistente → 404", rPatch404.status === 404);

  // Limpieza: borra el usuario efímero (cascade borra sus tokens)
  await prisma.user.delete({ where: { id: user.id } });
  const leftover = await prisma.passwordResetToken.count({ where: { userId: user.id } });
  check("limpieza: cascade eliminó los tokens del usuario", leftover === 0);

  console.log(`\n═══ RESULTADO: ${pass} pass, ${fail} fail ═══`);
  process.exit(fail > 0 ? 1 : 0);
}

/** Request con cookie admin_token válida (misma firma que lib/auth). */
function makeAdminReq(url: string): NextRequest {
  const { createToken } = require("../src/lib/auth") as typeof import("../src/lib/auth");
  return new NextRequest(url, {
    method: "GET",
    headers: { cookie: `admin_token=${createToken()}` },
  });
}

function makeAdminPatchReq(url: string, body: unknown): NextRequest {
  const { createToken } = require("../src/lib/auth") as typeof import("../src/lib/auth");
  return new NextRequest(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", cookie: `admin_token=${createToken()}` },
    body: JSON.stringify(body),
  });
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
