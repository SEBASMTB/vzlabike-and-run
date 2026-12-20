/** Limpieza del seed de reglamentos: borra los 4 eventos e2e-reg-*. */
import { getDb } from "../src/lib/db";

const SLUGS = ["e2e-reg-sin", "e2e-reg-texto", "e2e-reg-pdf", "e2e-reg-ambos"];

async function main() {
  const prisma = await getDb();
  const old = await prisma.event.findMany({ where: { slug: { in: SLUGS } }, select: { id: true } });
  const ids = old.map((e) => e.id);
  if (ids.length > 0) {
    await prisma.registration.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.eventDistance.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.category.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.event.deleteMany({ where: { id: { in: ids } } });
  }
  const rest = await prisma.event.count();
  console.log(JSON.stringify({ ok: true, borrados: ids.length, eventosRestantes: rest }));
  process.exit(0);
}

main().catch((e) => {
  console.error("LIMPIEZA FAIL:", e.message);
  process.exit(1);
});
