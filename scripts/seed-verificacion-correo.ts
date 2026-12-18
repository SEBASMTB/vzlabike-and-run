/**
 * Seed E2E "Verificación de correo electrónico al crear la cuenta":
 *   1. Usuario PRE-FEATURE: cuenta creada SIN emailVerified explícito
 *      (schema default TRUE = cuentas anteriores a la verificación) —
 *      regresión: sigue entrando por login sin cambios.
 *   2. Usuario GUARD: cuenta emailVerified=FALSE con sesión fabricada
 *      (createUserToken) — prueba el guard central de user-auth.ts: aunque
 *      exista cookie, /api/auth/me responde 401 mientras no confirme.
 * Imprime JSON con los datos para la suite. Limpieza:
 * scripts/cleanup-verificacion-correo.ts borra TODO al final.
 */
import { createUserToken, hashPassword } from "../src/lib/user-auth";
import { getDb } from "../src/lib/db";

const EMAIL_PRE = "e2e-verify-pre@vbr-test.local";
const EMAIL_GUARD = "e2e-verify-guard@vbr-test.local";

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas (usuarios + tokens e2e-verify-*) ──
  const oldUsers = await prisma.user.findMany({
    where: { email: { contains: "e2e-verify-" } },
    select: { id: true },
  });
  if (oldUsers.length > 0) {
    await prisma.emailVerificationToken.deleteMany({
      where: { userId: { in: oldUsers.map((u) => u.id) } },
    });
    await prisma.passwordResetToken.deleteMany({
      where: { userId: { in: oldUsers.map((u) => u.id) } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: oldUsers.map((u) => u.id) } },
    });
  }

  // ── 1. Usuario PRE-FEATURE (default emailVerified=true) ──
  await prisma.user.create({
    data: {
      email: EMAIL_PRE,
      passwordHash: hashPassword("secreto123"),
      nombre: "Ancestro Preverificacion",
      role: "user",
    },
  });

  // ── 2. Usuario GUARD (emailVerified=false + sesión fabricada) ──
  const guard = await prisma.user.create({
    data: {
      email: EMAIL_GUARD,
      passwordHash: hashPassword("secreto123"),
      nombre: "Guardia Sin Confirmar",
      role: "user",
      emailVerified: false,
    },
  });
  const guardToken = createUserToken(guard.id);

  console.log(
    JSON.stringify({
      pre: { email: EMAIL_PRE, password: "secreto123" },
      guard: { email: EMAIL_GUARD, password: "secreto123", token: guardToken },
    })
  );
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
