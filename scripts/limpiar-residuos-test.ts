/**
 * Limpieza quirúrgica de residuos de suites E2E interrumpidas (solo BD local
 * db/custom.db): elimina inscripciones/eventos/runners/users cuyos emails
 * contienen @vbr-test.local o @test.local y cédulas de prueba V-12.345.6xx.
 * NO toca datos reales (eventos con slugs reales ni correos reales).
 */
import { db } from "../src/lib/db";
async function main() {
  const emailsTest = ["@vbr-test.local", "@test.local"];
  const regs = await db.registration.findMany({
    where: { OR: emailsTest.map((e) => ({ email: { contains: e } })) },
    select: { id: true, eventId: true },
  });
  console.log(`inscripciones test encontradas: ${regs.length}`);
  const eventIds = Array.from(new Set(regs.map((r) => r.eventId)));
  if (regs.length) {
    await db.registration.deleteMany({
      where: { id: { in: regs.map((r) => r.id) } },
    });
  }
  // Solo borrar eventos cuyo slug empieza con prueba- o e2e- (nada real)
  const evsBorrar = await db.event.findMany({
    where: { OR: [{ slug: { startsWith: "prueba-" } }, { slug: { startsWith: "e2e-" } }, { slug: { startsWith: "test-" } }] },
    select: { id: true, slug: true },
  });
  const soloSinRegistraciones = [];
  for (const ev of evsBorrar) {
    const quedan = await db.registration.count({ where: { eventId: ev.id } });
    if (quedan === 0) soloSinRegistraciones.push(ev.id);
  }
  if (soloSinRegistraciones.length) {
    await db.event.deleteMany({ where: { id: { in: soloSinRegistraciones } } });
  }
  console.log(`eventos test borrados: ${soloSinRegistraciones.length} de ${evsBorrar.length} encontrados`);
  const runners = await db.runner.findMany({
    where: { email: { contains: "test.local" } },
    select: { id: true },
  });
  if (runners.length) await db.runner.deleteMany({ where: { id: { in: runners.map((r) => r.id) } } });
  const users = await db.user.findMany({
    where: { email: { contains: "test.local" } },
    select: { id: true },
  });
  if (users.length) await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  const quedanReg = await db.registration.count({
    where: { OR: emailsTest.map((e) => ({ email: { contains: e } })) },
  });
  console.log(`residuos restantes: ${quedanReg}`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
