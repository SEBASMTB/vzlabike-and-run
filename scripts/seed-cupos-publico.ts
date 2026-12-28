/**
 * Seed E2E — CUPOS AL PÚBLICO (control y manipulación desde el panel)
 * (vzlabikeandrun.com)
 *
 * Siembra (BD local) 1 evento running LEGADO (sin categorías → flujo
 * sencillo) con cupo máximo REAL de 20 y un usuario/runner con sesión para
 * inscribir. La suite e2e_cupos_publico.py inscribe 2 corredores reales por
 * API (quotaTaken = 2) y luego verifica que:
 *   - los switches/números «al público» se guardan y se exponen,
 *   - el conteo REAL (quotaTaken) y el cupo máximo real quedan INTACTOS,
 *   - la inscripción real sigue gobernada por el cupo real (no por el
 *     número «de vitrina»).
 *
 * Uso:  npx tsx scripts/seed-cupos-publico.ts   (imprime E2E_TOKEN=…)
 * Limpieza: borra las corridas previas al empezar.
 */
import { createUserToken, hashPassword } from "../src/lib/user-auth";
import { getDb } from "../src/lib/db";

const SLUG = "e2e-cupos-publico";
const ID_EVT = "e2e-cupos-id-evt";
const EMAIL_USER = "e2e-cupos-user@vbr-test.local";
const EMAIL_RUNNER = "e2e-cupos-runner@vbr-test.local";
const CEDULA_USER = "V-27.011.004";

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas ──
  const old = await prisma.event.findMany({
    where: { slug: SLUG },
    select: { id: true },
  });
  if (old.length > 0) {
    await prisma.registration.deleteMany({ where: { eventId: old[0].id } });
    await prisma.category.deleteMany({ where: { eventId: old[0].id } });
    await prisma.event.deleteMany({ where: { id: old[0].id } });
  }
  await prisma.user.deleteMany({ where: { email: EMAIL_USER } });
  await prisma.runner.deleteMany({ where: { email: EMAIL_RUNNER } });

  // ── Runner + User (sesión para el API de registro — requireUser) ──
  const runner = await prisma.runner.create({
    data: {
      cedula: CEDULA_USER,
      documentType: "CEDULA",
      nombres: "E2E",
      apellidos: "Cupos",
      fechaNacimiento: new Date("1997-05-15T00:00:00.000Z"),
      genero: "M",
      email: EMAIL_RUNNER,
      telefono: "+58 412-9987766",
      estado: "Distrito Capital",
      ciudad: "Caracas",
    },
  });
  const user = await prisma.user.create({
    data: {
      email: EMAIL_USER,
      passwordHash: hashPassword("ClaveE2E123"),
      nombre: "E2E Cupos",
      runnerId: runner.id,
      emailVerified: true,
    },
  });
  const token = createUserToken(user.id);

  // Evento LEGADO (sin categorías → categoría «General», flujo clásico),
  // cupo máximo REAL 20 — el público podrá ver otro número sin tocar esto.
  await prisma.event.create({
    data: {
      id: ID_EVT,
      slug: SLUG,
      title: "E2E CUPOS — CONTROL PÚBLICO",
      description: "E2E: barra de cupos, números de vitrina y enlace de inscritos",
      sportType: "running",
      date: new Date("2027-04-18T08:00:00.000Z"),
      location: "Caracas, Venezuela",
      distance: "5K",
      price: 10,
      priceBs: 0,
      currency: "USD",
      maxParticipants: 20,
      published: true,
      status: "upcoming",
      featured: false,
      hasShirt: false,
      hasShirtOption: "NONE",
      shirtPrice: null,
      ageCalcMode: "calendar_year",
      notificationEmails: "",
      paymentMethodsEnabled: "",
      shirtSizesEnabled: "",
      // Defaults de los controles «al público»: barra visible, números
      // reales (NULL) y lista de inscritos visible.
      showQuotaBar: true,
      publicSpotsRemaining: null,
      publicSpotsMax: null,
      showParticipantsList: true,
    },
  });

  console.log(`E2E_TOKEN=${token}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
