/**
 * Limpieza E2E «Importador Divina Pastora»: borra el evento del slug
 * e2e-importador-divina con sus inscripciones/lote/pestañas/categorías,
 * los Runners creados por la importación y la cuenta venezuelabike@gmail.com.
 */
import { getDb } from "../src/lib/db";

const SLUG = "e2e-importador-divina";
const EMAIL_ORGANIZADOR = "venezuelabike@gmail.com";

async function main() {
  const prisma = await getDb();

  const events = await prisma.event.findMany({ where: { slug: SLUG }, select: { id: true } });
  const ids = events.map((e) => e.id);
  let regs = 0;
  if (ids.length > 0) {
    const rows = await prisma.registration.findMany({
      where: { eventId: { in: ids } },
      select: { id: true, runnerId: true },
    });
    regs = rows.length;
    const runnerIds = rows.map((r) => r.runnerId).filter((v): v is string => Boolean(v));
    await prisma.registration.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.importBatch.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.eventDistance.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.category.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.event.deleteMany({ where: { id: { in: ids } } });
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
  }

  // Runner(s) del lote sin runnerId en Registration no ocurre (siempre se crea
  // Runner), pero por si quedó la cuenta del organizador del seed:
  const orgUser = await prisma.user.findUnique({ where: { email: EMAIL_ORGANIZADOR } });
  if (orgUser) {
    await prisma.emailVerificationToken.deleteMany({ where: { userId: orgUser.id } });
    await prisma.passwordResetToken.deleteMany({ where: { userId: orgUser.id } });
    if (orgUser.runnerId) await prisma.runner.deleteMany({ where: { id: orgUser.runnerId } });
    await prisma.user.delete({ where: { id: orgUser.id } });
  }

  console.log(`CLEANUP OK evento(s)=${ids.length} inscripciones_borradas=${regs}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("CLEANUP FAIL:", err);
    process.exit(1);
  });
