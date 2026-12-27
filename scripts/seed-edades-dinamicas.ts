/**
 * Seed E2E — EDADES Y CATEGORÍAS 100% DINÁMICAS (enlazadas al panel)
 * (vzlabikeandrun.com)
 *
 * Siembra (BD local) 4 eventos running con ageCalcMode calendar_year y
 * fecha futura 2027 (edad de competencia determinista = 2027 − nacimiento):
 *   1. e2e-edades-infantil — CARRERA INFANTIL: Infantil (4-12) + Junior
 *      (13-17) → el piso del evento es 4 (configurado en el panel).
 *   2. e2e-edades-mayores   — SOLO MAYORES DE EDAD: Adultos (18-59) +
 *      Máster (60+) → el piso del evento es 18.
 *   3. e2e-edades-legacy    — SIN categorías configuradas → piso LEGADO de
 *      5 (compatibilidad con eventos antiguos sin configuración).
 *   4. e2e-edades-bebes     — piso 1 (Bebés 1-3): prueba el «1 año»
 *      singular y que un bebé de competencia 1 puede inscribirse si el
 *      organizador lo configura.
 *
 * Uso:  bun scripts/seed-edades-dinamicas.ts   (imprime E2E_TOKEN=…)
 * Limpieza: el seed borra las corridas previas al empezar.
 */
import { createUserToken, hashPassword } from "../src/lib/user-auth";
import { getDb } from "../src/lib/db";

const SLUG_INF = "e2e-edades-infantil";
const SLUG_MAY = "e2e-edades-mayores";
const SLUG_LEG = "e2e-edades-legacy";
const SLUG_BEB = "e2e-edades-bebes";
const ID_INF = "e2e-edades-id-inf";
const ID_MAY = "e2e-edades-id-may";
const ID_LEG = "e2e-edades-id-leg";
const ID_BEB = "e2e-edades-id-beb";
const EMAIL_USER = "e2e-edades-user@vbr-test.local";
const EMAIL_RUNNER = "e2e-edades-runner@vbr-test.local";
const CEDULA_USER = "V-26.911.003";

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas ──
  const slugs = [SLUG_INF, SLUG_MAY, SLUG_LEG, SLUG_BEB];
  const old = await prisma.event.findMany({
    where: { slug: { in: slugs } },
    select: { id: true },
  });
  if (old.length > 0) {
    await prisma.registration.deleteMany({ where: { eventId: { in: old.map((e) => e.id) } } });
    await prisma.category.deleteMany({ where: { eventId: { in: old.map((e) => e.id) } } });
    await prisma.event.deleteMany({ where: { id: { in: old.map((e) => e.id) } } });
  }
  await prisma.user.deleteMany({ where: { email: EMAIL_USER } });
  await prisma.runner.deleteMany({ where: { email: EMAIL_RUNNER } });

  // ── Runner + User (sesión para el API de registro — requireUser) ──
  const runner = await prisma.runner.create({
    data: {
      cedula: CEDULA_USER,
      documentType: "CEDULA",
      nombres: "E2E",
      apellidos: "Edades",
      fechaNacimiento: new Date("1997-05-15T00:00:00.000Z"),
      genero: "M",
      email: EMAIL_RUNNER,
      telefono: "+58 412-9997766",
      estado: "Distrito Capital",
      ciudad: "Caracas",
    },
  });
  const user = await prisma.user.create({
    data: {
      email: EMAIL_USER,
      passwordHash: hashPassword("ClaveE2E123"),
      nombre: "E2E Edades",
      runnerId: runner.id,
      emailVerified: true,
    },
  });
  const token = createUserToken(user.id);

  // Fecha del evento en el FUTURO (2027): con calendar_year la edad de
  // competencia = 2027 − año de nacimiento (determinista).
  const FUT = new Date("2027-03-15T08:00:00.000Z");
  const base = {
    sportType: "running",
    date: FUT,
    location: "Caracas, Venezuela",
    price: 10,
    priceBs: 0,
    currency: "USD",
    maxParticipants: 300,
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
  };

  await prisma.event.create({
    data: {
      ...base,
      id: ID_INF,
      slug: SLUG_INF,
      title: "E2E EDADES — CARRERA INFANTIL (4+)",
      description: "E2E: piso dinámico desde las categorías del panel",
      distance: "500M Kids",
    },
  });
  await prisma.category.createMany({
    data: [
      { eventId: ID_INF, name: "Infantil (4-12)", gender: "", minAge: 4, maxAge: 12, price: 10 },
      { eventId: ID_INF, name: "Junior (13-17)", gender: "", minAge: 13, maxAge: 17, price: 10 },
    ],
  });

  await prisma.event.create({
    data: {
      ...base,
      id: ID_MAY,
      slug: SLUG_MAY,
      title: "E2E EDADES — SOLO MAYORES (18+)",
      description: "E2E: carrera configurada solo para mayores de 18",
      distance: "10K",
    },
  });
  await prisma.category.createMany({
    data: [
      { eventId: ID_MAY, name: "Adultos (18-59)", gender: "", minAge: 18, maxAge: 59, price: 10 },
      { eventId: ID_MAY, name: "Máster (60+)", gender: "", minAge: 60, maxAge: 999, price: 10 },
    ],
  });

  // LEGADO: SIN categorías configuradas → piso legado de 5 años
  await prisma.event.create({
    data: {
      ...base,
      id: ID_LEG,
      slug: SLUG_LEG,
      title: "E2E EDADES — LEGADO SIN CATEGORÍAS",
      description: "E2E: evento antiguo sin categorías configuradas",
      distance: "5K",
    },
  });

  await prisma.event.create({
    data: {
      ...base,
      id: ID_BEB,
      slug: SLUG_BEB,
      title: "E2E EDADES — PISO 1 (1 año)",
      description: "E2E: carrera que acepta desde 1 año (singular)",
      distance: "100M",
    },
  });
  await prisma.category.createMany({
    data: [
      { eventId: ID_BEB, name: "Bebés (1-3)", gender: "", minAge: 1, maxAge: 3, price: 0 },
    ],
  });

  console.log(`E2E_TOKEN=${token}`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
