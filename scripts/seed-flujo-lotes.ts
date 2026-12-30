/**
 * Seed E2E — FLUJO 2 PASOS de lotes (auditoría por categoría → aprobar
 * dorsales sin correo → envío explícito) (vzlabikeandrun.com)
 *
 * Siembra (BD local) 1 evento running con DOS categorías con TRAMOS
 * preestablecidos (bibStart/bibEnd) — los «lotes y rangos» del organizador:
 *   - Juvenil (15-17): tramo 100–110
 *   - Adultos (18-59): tramo 200–210
 * Fecha futura 2027 + calendar_year → edad de competencia determinista
 * (2027 − año de nacimiento). Runner + usuario con sesión para el registro
 * público (flujo web de regresión).
 *
 * Uso:  npx tsx scripts/seed-flujo-lotes.ts   (imprime E2E_TOKEN=…)
 * Limpieza: el seed borra las corridas previas al empezar.
 */
import { createUserToken, hashPassword } from "../src/lib/user-auth";
import { getDb } from "../src/lib/db";

const SLUG = "e2e-lotes-2pasos";
const ID_EVT = "e2e-lotes-id-evt";
const EMAIL_USER = "e2e-lotes-user@vbr-test.local";
const EMAIL_RUNNER = "e2e-lotes-runner@vbr-test.local";
const CEDULA_USER = "V-26.811.007";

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
    await prisma.importBatch.deleteMany({ where: { eventId: old[0].id } });
    await prisma.auditLog.deleteMany({ where: { eventId: old[0].id } });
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
      apellidos: "Lotes",
      fechaNacimiento: new Date("1997-05-15T00:00:00.000Z"),
      genero: "M",
      email: EMAIL_RUNNER,
      telefono: "+58 412-7775566",
      estado: "Distrito Capital",
      ciudad: "Caracas",
    },
  });
  const user = await prisma.user.create({
    data: {
      email: EMAIL_USER,
      passwordHash: hashPassword("ClaveE2E123"),
      nombre: "E2E Lotes",
      runnerId: runner.id,
      emailVerified: true,
    },
  });
  const token = createUserToken(user.id);

  // Fecha del evento en el FUTURO (2027): calendar_year → edad = 2027 − año
  const FUT = new Date("2027-05-15T08:00:00.000Z");

  await prisma.event.create({
    data: {
      id: ID_EVT,
      slug: SLUG,
      title: "E2E LOTES — FLUJO 2 PASOS (AUDITORÍA → APROBAR → ENVIAR)",
      description: "E2E: cargas masivas con correos retenidos hasta revisión",
      sportType: "running",
      date: FUT,
      location: "Caracas, Venezuela",
      price: 10,
      priceBs: 0,
      currency: "USD",
      maxParticipants: 100,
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
      distance: "10K",
    },
  });

  // ── Categorías con sus TRAMOS preestablecidos (bibStart/bibEnd) ──
  await prisma.category.createMany({
    data: [
      {
        eventId: ID_EVT,
        name: "Juvenil (15-17)",
        gender: "",
        minAge: 15,
        maxAge: 17,
        price: 10,
        bibStart: 100,
        bibEnd: 110,
        sortOrder: 1,
      },
      {
        eventId: ID_EVT,
        name: "Adultos (18-59)",
        gender: "",
        minAge: 18,
        maxAge: 59,
        price: 10,
        bibStart: 200,
        bibEnd: 210,
        sortOrder: 2,
      },
    ],
  });

  console.log(`E2E_TOKEN=${token}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  });
