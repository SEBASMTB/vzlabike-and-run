/**
 * Limpieza E2E "Verificación de correo electrónico": borra TODOS los
 * usuarios/tokens de prueba e2e-verify-* y sus sesiones (0 residuos).
 */
import { getDb } from "../src/lib/db";

async function main() {
  const prisma = await getDb();

  const users = await prisma.user.findMany({
    where: { email: { contains: "e2e-verify-" } },
    select: { id: true },
  });
  const ids = users.map((u) => u.id);

  const t1 = await prisma.emailVerificationToken.deleteMany({
    where: { userId: { in: ids } },
  });
  const t2 = await prisma.passwordResetToken.deleteMany({
    where: { userId: { in: ids } },
  });
  const u = await prisma.user.deleteMany({
    where: { id: { in: ids } },
  });

  // Seguridad extra: por si quedara algún usuario de prueba con otros prefijos
  const restTokens = await prisma.emailVerificationToken.findMany({
    where: { user: { email: { contains: "e2e-verify-" } } },
    select: { id: true },
  });
  if (restTokens.length > 0) {
    await prisma.emailVerificationToken.deleteMany({
      where: { id: { in: restTokens.map((t) => t.id) } },
    });
  }

  console.log(
    JSON.stringify({ tokens: t1.count, resets: t2.count, users: u.count })
  );
  await prisma.$disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
