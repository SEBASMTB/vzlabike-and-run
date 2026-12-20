/**
 * Seed E2E "Cashea + ficha de atleta vinculada (Usuarios)":
 *
 *   1. Evento e2e-cashea con paymentMethodsEnabled=["cashea"] y UNA cuenta
 *      Cashea completa (comercio, enlacePago, notas/instrucciones).
 *   2. Cuentas de usuario para probar la cadena de resolución del modal
 *      GET /api/admin/users/[id]:
 *        A  e2e-cashea-snapshot@… — SIN runnerId, SIN Runner; su ficha vive
 *           SOLO en el snapshot de una Registration (sin runnerId).
 *        B  e2e-cashea-email@…    — SIN runnerId; existe un Runner con email
 *           EXACTO de la cuenta (sin dueño).
 *        C  e2e-cashea-reg@…      — SIN runnerId; su Registration apunta a un
 *           Runner real (runnerId) sin dueño.
 *        D  e2e-cashea-self@…     — SIN runnerId (sesión): al inscribirse
 *           "Para mí" con su correo, /register debe vincular la ficha sola.
 *        F2 e2e-cashea-adopt@…    — SIN ficha y SIN datos: el PUT con la
 *           cédula de un Runner SIN dueño debe ADOPTARLA (no 409).
 *        G  e2e-cashea-409@…      — PUT con la cédula de un Runner DE OTRO
 *           usuario → 409 (nunca se roba una ficha).
 *   3. Runner E (sin dueño, para adopción) + Runner con dueño (usuario dueño).
 *
 * Imprime JSON: tokens (usuario + admin), ids y correos para el test API.
 * Limpieza: scripts/e2e_cashea_usuarios.py borra TODO al final.
 */
import { createToken } from "../src/lib/auth";
import { createUserToken, hashPassword } from "../src/lib/user-auth";
import { getDb } from "../src/lib/db";

const SLUG = "e2e-cashea";
const EVENT_ID = "e2e-cashea-id";

const EMAIL_A = "e2e-cashea-snapshot@vbr-test.local";
const EMAIL_B = "e2e-cashea-email@vbr-test.local";
const EMAIL_C = "e2e-cashea-reg@vbr-test.local";
const EMAIL_D = "e2e-cashea-self@vbr-test.local";
const EMAIL_F2 = "e2e-cashea-adopt@vbr-test.local";
const EMAIL_G = "e2e-cashea-409@vbr-test.local";
const EMAIL_OWNER = "e2e-cashea-owner@vbr-test.local";
const EMAIL_RUNNER_E = "e2e-cashea-adopt-runner@vbr-test.local";
const EMAIL_RUNNER_C = "e2e-cashea-reg-runner@vbr-test.local";
const EMAIL_RUNNER_OWNED = "e2e-cashea-owned-runner@vbr-test.local";

const CEDULA_E = "V33111222"; // canónica (igual que el upsert real de /register)
const CEDULA_OWNED = "V33333444";
const CEDULA_SNAPSHOT_A = "V30555666";
// Residuos de corridas previas (formas puntuadas también se limpian)
const CEDULAS_TODAS = [
  CEDULA_E, "V-33.111.222",
  CEDULA_OWNED, "V-33.333.444",
  CEDULA_SNAPSHOT_A, "V-30.555.666",
  "V30999888", "V-30.999.888",
  "V31222333", "V-31.222.333",
  "V32444555", "V-32.444.555",
];

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas ──
  const emails = [EMAIL_A, EMAIL_B, EMAIL_C, EMAIL_D, EMAIL_F2, EMAIL_G, EMAIL_OWNER];
  const runnerEmails = [EMAIL_RUNNER_E, EMAIL_RUNNER_C, EMAIL_RUNNER_OWNED];
  const oldEvent = await prisma.event.findFirst({ where: { slug: SLUG }, select: { id: true } });
  if (oldEvent) {
    await prisma.registration.deleteMany({ where: { eventId: oldEvent.id } });
    await prisma.category.deleteMany({ where: { eventId: oldEvent.id } });
    await prisma.eventDistance.deleteMany({ where: { eventId: oldEvent.id } });
    await prisma.event.deleteMany({ where: { id: oldEvent.id } });
  }
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
  await prisma.runner.deleteMany({
    where: { OR: [{ email: { in: runnerEmails } }, { cedula: { in: CEDULAS_TODAS } }, { email: { in: emails } }] },
  });

  // ── Evento CASHEA ──
  const FUT_MS = 1900000000000; // ~ marzo 2030
  const ACCOUNTS_CASHEA = JSON.stringify([
    {
      method: "cashea",
      label: "Cashea oficial del evento",
      comercio: "VBR Running C.A.",
      enlacePago: "RIF J-40123456-7",
      notas:
        "Selecciona Cashea, realiza tu inicial y sube el comprobante de la operación aquí",
    },
  ]);

  await prisma.event.create({
    data: {
      id: EVENT_ID,
      slug: SLUG,
      title: "E2E EVENTO CASHEA",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "Valencia, Venezuela",
      description: "E2E: único método activo Cashea",
      distance: "10K",
      price: 10,
      priceBs: 0,
      currency: "USD",
      maxParticipants: 300,
      published: true,
      status: "upcoming",
      hasShirt: false,
      hasShirtOption: "NONE",
      paymentMethodsEnabled: JSON.stringify(["cashea"]),
      paymentAccounts: ACCOUNTS_CASHEA,
    },
  });

  // ── Runner E: sin dueño (para el test de ADOPCIÓN por cédula) ──
  const runnerE = await prisma.runner.create({
    data: {
      cedula: CEDULA_E,
      documentType: "CEDULA",
      nombres: "Adoptable",
      apellidos: "SinDueno",
      fechaNacimiento: new Date("1993-03-03T12:00:00.000Z"),
      genero: "M",
      email: EMAIL_RUNNER_E,
      telefono: "+58 412-333-1122",
      pais: "Venezuela",
    },
  });

  // ── Runner con dueño (para el test de 409) ──
  const runnerOwned = await prisma.runner.create({
    data: {
      cedula: CEDULA_OWNED,
      documentType: "CEDULA",
      nombres: "Ficha",
      apellidos: "Ajena",
      fechaNacimiento: new Date("1994-04-04T12:00:00.000Z"),
      genero: "F",
      email: EMAIL_RUNNER_OWNED,
      pais: "Venezuela",
    },
  });
  const userOwner = await prisma.user.create({
    data: {
      email: EMAIL_OWNER,
      passwordHash: hashPassword("ClaveE2E123"),
      nombre: "Ficha Ajena",
      emailVerified: true,
      runnerId: runnerOwned.id,
    },
  });

  // ── Runner B: ficha con el email EXACTO de la cuenta (sin dueño) ──
  const runnerB = await prisma.runner.create({
    data: {
      cedula: "V30999888",
      documentType: "CEDULA",
      nombres: "Marta",
      apellidos: "Correo",
      fechaNacimiento: new Date("1991-01-01T12:00:00.000Z"),
      genero: "F",
      email: EMAIL_B,
      telefono: "+58 412-999-8877",
      pais: "Venezuela",
    },
  });

  // ── Runner C (real, sin dueño) + su inscripción con runnerId ──
  const runnerC = await prisma.runner.create({
    data: {
      cedula: "V31222333",
      documentType: "CEDULA",
      nombres: "Regina",
      apellidos: "Vinculada",
      fechaNacimiento: new Date("1992-02-02T12:00:00.000Z"),
      genero: "F",
      email: EMAIL_RUNNER_C,
      telefono: "+58 414-222-2233",
      pais: "Venezuela",
      ciudad: "Valencia",
    },
  });

  // ── Usuarios de prueba (TODOS sin runnerId) ──
  const mkUser = (email: string, nombre: string) =>
    prisma.user.create({
      data: {
        email,
        passwordHash: hashPassword("ClaveE2E123"),
        nombre,
        emailVerified: true,
        runnerId: null,
      },
    });
  const userA = await mkUser(EMAIL_A, "Snapshot Sin Ficha");
  const userB = await mkUser(EMAIL_B, "Email Sin Vinculo");
  const userC = await mkUser(EMAIL_C, "Reg Sin Vinculo");
  const userD = await mkUser(EMAIL_D, "Self Sin Vinculo");
  const userF2 = await mkUser(EMAIL_F2, "Adoptable Por Put");
  const userG = await mkUser(EMAIL_G, "Cuarenta y Nueve");

  // ── A: ficha SOLO en el snapshot de la inscripción (sin Runner) ──
  await prisma.registration.create({
    data: {
      eventId: EVENT_ID,
      runnerId: null,
      firstName: "Karla",
      lastName: "Snapshot",
      email: EMAIL_A,
      phone: "+58 424-555-6677",
      idNumber: CEDULA_SNAPSHOT_A,
      documentType: "CEDULA",
      gender: "F",
      dateOfBirth: "12/04/1992",
      shirtSize: "M",
      estado: "Carabobo",
      ciudad: "Valencia",
      pais: "Venezuela",
      team: "Equipo E2E",
      club: "Equipo E2E",
      emergName: "Luis Emergencia",
      emergPhone: "+58 414-888-9900",
      emergRelation: "Esposo",
      status: "PENDING",
      waiverAccepted: true,
    },
  });

  // ── C: inscripción que YA apunta a un Runner real sin dueño ──
  await prisma.registration.create({
    data: {
      eventId: EVENT_ID,
      runnerId: runnerC.id,
      firstName: "Regina",
      lastName: "Vinculada",
      email: EMAIL_C,
      phone: "+58 414-222-2233",
      idNumber: "V-31.222.333",
      documentType: "CEDULA",
      gender: "F",
      dateOfBirth: "02/02/1992",
      status: "PENDING",
      waiverAccepted: true,
    },
  });

  const runnerIds: Record<string, string> = { E: runnerE.id, C: runnerC.id, owned: runnerOwned.id, B: runnerB.id };
  console.log(
    JSON.stringify({
      ok: true,
      adminToken: createToken(),
      userTokenD: createUserToken(userD.id),
      userIds: { A: userA.id, B: userB.id, C: userC.id, D: userD.id, F2: userF2.id, G: userG.id, owner: userOwner.id },
      runnerIds,
      emails: { A: EMAIL_A, B: EMAIL_B, C: EMAIL_C, D: EMAIL_D, F2: EMAIL_F2, G: EMAIL_G, owner: EMAIL_OWNER },
      cedulas: { E: CEDULA_E, owned: CEDULA_OWNED, snapshotA: CEDULA_SNAPSHOT_A, B: "V30999888" },
      slug: SLUG,
      eventId: EVENT_ID,
    })
  );
  process.exit(0);
}

main().catch((e) => {
  console.error("SEED FAIL:", e);
  process.exit(1);
});
