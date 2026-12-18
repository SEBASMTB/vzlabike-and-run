/**
 * Cleanup E2E "Lote Z — Cupos": borra el evento de prueba, sus inscripciones,
 * distancias, categorías y las cuentas de corredor de la suite.
 */
import { getDb } from "../src/lib/db";

const SLUG = "e2e-cupos-lote";
const EMAILS = [
  "e2e-cupo-r1@vbr-test.local",
  "e2e-cupo-r2@vbr-test.local",
  "e2e-cupo-r3@vbr-test.local",
  "e2e-cupo-r4@vbr-test.local",
  "e2e-cupo-r5@vbr-test.local",
  "e2e-cupo-r6@vbr-test.local",
];

async function main() {
  const prisma = await getDb();

  const evs = await prisma.event.findMany({ where: { slug: SLUG }, select: { id: true } });
  for (const ev of evs) {
    await prisma.registration.deleteMany({ where: { eventId: ev.id } });
    await prisma.eventDistance.deleteMany({ where: { eventId: ev.id } });
    await prisma.category.deleteMany({ where: { eventId: ev.id } });
    await prisma.event.delete({ where: { id: ev.id } });
  }

  // Cuentas de corredor creadas por la suite (los EmailVerificationToken se
  // borran explícitamente antes del User)
  let users = 0;
  for (const email of EMAILS) {
    const u = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (u) {
      await prisma.emailVerificationToken.deleteMany({ where: { userId: u.id } });
      await prisma.user.delete({ where: { id: u.id } });
      users++;
    }
  }

  console.log(`CLEANUP OK eventos=${evs.length} usuarios=${users}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("CLEANUP FAIL:", err);
    process.exit(1);
  });
