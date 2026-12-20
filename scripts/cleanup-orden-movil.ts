/** Limpieza del seed e2e-orden-movil: borra el evento de prueba (cascade
 *  incluye distancias y categorías; registrations por si acaso). */
import { getDb } from "../src/lib/db";

async function main() {
  const prisma = await getDb();
  const old = await prisma.event.findMany({ where: { slug: "e2e-orden-movil" }, select: { id: true } });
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
  console.error("LIMPIEZA FAIL:", e);
  process.exit(1);
});
