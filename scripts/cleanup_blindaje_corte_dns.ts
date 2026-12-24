/**
 * Limpieza del E2E "Blindaje corte DNS": borra el evento de prueba
 * (slug e2e-blindaje-corte-dns) con TODO lo colgado de él (inscripciones,
 * lotes, categorías, auditoría asociada) y el usuario de prueba.
 */
import { getDb } from "../src/lib/db";

async function main() {
  const db = await getDb();
  const SLUG = "e2e-blindaje-corte-dns";

  const evs = await db.event.findMany({ where: { slug: SLUG }, select: { id: true } });
  const ids = evs.map((e) => e.id);
  if (ids.length > 0) {
    await db.registration.deleteMany({ where: { eventId: { in: ids } } });
    await db.importBatch.deleteMany({ where: { eventId: { in: ids } } });
    await db.category.deleteMany({ where: { eventId: { in: ids } } });
    await db.event.deleteMany({ where: { id: { in: ids } } });
    await db.auditLog.deleteMany({ where: { eventId: { in: ids } } });
  }
  await db.user.deleteMany({ where: { email: "blindaje.prueba@correo.local" } });

  const residuales =
    (await db.event.count({ where: { slug: SLUG } })) +
    (await db.registration.count({ where: { idNumber: { startsWith: "30000" } } })) +
    (await db.user.count({ where: { email: "blindaje.prueba@correo.local" } }));
  console.log(`Limpieza OK — residuales: ${residuales}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("FALLO LIMPIEZA:", err);
    process.exit(1);
  });
