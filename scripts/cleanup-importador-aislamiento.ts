/**
 * Cleanup E2E «Importaciones masivas blindadas»: elimina los eventos A/B con
 * sus inscripciones, lotes, pestañas, categorías, runners y cuentas.
 */
import { getDb } from "../src/lib/db";

const SLUGS = ["e2e-aisl-a", "e2e-aisl-b"];

async function main() {
  const prisma = await getDb();
  const events = await prisma.event.findMany({
    where: { slug: { in: SLUGS } },
    select: { id: true },
  });
  const ids = events.map((e) => e.id);
  if (ids.length === 0) {
    console.log("CLEANUP OK — no quedaban eventos de la suite");
    return;
  }
  const regs = await prisma.registration.findMany({
    where: { eventId: { in: ids } },
    select: { id: true, runnerId: true },
  });
  await prisma.registration.deleteMany({ where: { eventId: { in: ids } } });
  await prisma.importBatch.deleteMany({ where: { eventId: { in: ids } } });
  await prisma.eventDistance.deleteMany({ where: { eventId: { in: ids } } });
  await prisma.category.deleteMany({ where: { eventId: { in: ids } } });
  await prisma.event.deleteMany({ where: { id: { in: ids } } });
  const runnerIds = regs.map((r) => r.runnerId).filter((v): v is string => Boolean(v));
  if (runnerIds.length > 0) {
    const users = await prisma.user.findMany({
      where: { runnerId: { in: runnerIds } },
      select: { id: true },
    });
    if (users.length > 0) {
      await prisma.emailVerificationToken.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
      await prisma.passwordResetToken.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
      await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    }
    await prisma.runner.deleteMany({ where: { id: { in: runnerIds } } });
  }
  console.log(`CLEANUP OK — ${ids.length} evento(s) y ${regs.length} inscripción(es) eliminados`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("CLEANUP FAIL:", err);
    process.exit(1);
  });
