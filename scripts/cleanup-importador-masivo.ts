/**
 * Cleanup E2E "Importador masivo": borra TODO lo creado por la suite
 * (evento, inscripciones, lote, runners por cédula de prueba, cuentas por
 * dominio de prueba y sus tokens). 0 residuos al final.
 */
import { getDb } from "../src/lib/db";

const SLUG = "e2e-importador-masivo";
const EMAIL_DOMAIN = "import-e2e.com";
const CEDULA_PREFIX = "89"; // cédulas E2E: 89xxxxxx / pasaportes E2E
const PASAPORTE_PREFIX = "E2E";

async function main() {
  const prisma = await getDb();

  // Evento + lote + inscripciones + distancia + categorías
  const evs = await prisma.event.findMany({ where: { slug: SLUG }, select: { id: true } });
  const ids = evs.map((e) => e.id);
  if (ids.length > 0) {
    await prisma.registration.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.importBatch.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.eventDistance.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.category.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.event.deleteMany({ where: { id: { in: ids } } });
  }

  // Runners de prueba (cédulas E2E + pasaportes E2E) y sus usuarios/tokens
  const runners = await prisma.runner.findMany({
    where: {
      OR: [
        { cedula: { startsWith: CEDULA_PREFIX } },
        { cedula: { startsWith: PASAPORTE_PREFIX } },
      ],
    },
    select: { id: true },
  });
  const runnerIds = runners.map((r) => r.id);
  if (runnerIds.length > 0) {
    const users = await prisma.user.findMany({
      where: { runnerId: { in: runnerIds } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    if (userIds.length > 0) {
      await prisma.emailVerificationToken.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.passwordResetToken.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await prisma.runner.deleteMany({ where: { id: { in: runnerIds } } });
  }

  // Cuentas de prueba por dominio (incluida la pre-existente del seed)
  const usersByDomain = await prisma.user.findMany({
    where: { email: { endsWith: "@" + EMAIL_DOMAIN } },
    select: { id: true },
  });
  if (usersByDomain.length > 0) {
    const uids = usersByDomain.map((u) => u.id);
    await prisma.emailVerificationToken.deleteMany({ where: { userId: { in: uids } } });
    await prisma.passwordResetToken.deleteMany({ where: { userId: { in: uids } } });
    await prisma.user.deleteMany({ where: { id: { in: uids } } });
  }

  console.log(
    `CLEANUP OK eventos=${ids.length} runners=${runnerIds.length} usuarios=${usersByDomain.length}`
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("CLEANUP FAIL:", err);
    process.exit(1);
  });
