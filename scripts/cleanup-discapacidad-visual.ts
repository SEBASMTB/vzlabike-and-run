/** Limpia los datos de la prueba visual (scripts/seed-discapacidad-visual.ts). */
import { getDb } from "../src/lib/db";
async function main() {
  const prisma = await getDb();
  const slug = "prueba-discapacidad";
  await prisma.registration.deleteMany({ where: { event: { slug } } });
  await prisma.category.deleteMany({ where: { event: { slug } } });
  await prisma.eventDistance.deleteMany({ where: { event: { slug } } });
  await prisma.event.deleteMany({ where: { slug } });
  await prisma.user.deleteMany({ where: { email: "prueba-discapacidad@vbr-test.local" } });
  await prisma.runner.deleteMany({ where: { cedula: "V-28111111" } });
  console.log("visual test data removed");
}
main().then(() => process.exit(0));
