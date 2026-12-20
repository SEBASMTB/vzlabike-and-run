/**
 * Seed E2E "Club o Team por disciplina" + "Silla de ruedas por pestaña":
 *   1. Runner + User vinculados con team «Rueda Delta» (club de CICLISMO):
 *      en el evento RUNNING el Select debe caer en «Otro club (especificar)»
 *      con el nombre conservado; en el evento MTB debe quedar directo.
 *   2. Evento running e2e-clubes-running con 3 pestañas:
 *        - 6K  → toggle Discapacidad ON pero SIN fila  (bug reportado)
 *        - 10K → toggle ON y fila «10K Silla de ruedas» (única con la casilla)
 *        - 21K → toggle OFF y sin fila
 *   3. Evento MTB e2e-clubes-mtb (modo clásico sin pestañas).
 *   4. Imprime JSON con token de sesión + credenciales para el navegador.
 * Limpieza: el test de navegador borra TODO al final (por slug/email/cédula).
 */
import { createUserToken, hashPassword } from "../src/lib/user-auth";
import { getDb } from "../src/lib/db";

const SLUGS = ["e2e-clubes-running", "e2e-clubes-mtb"];
const CEDULA = "V-28.888.001";
const EMAIL_USER = "e2e-clubes-user@vbr-test.local";
const EMAIL_RUNNER = "e2e-clubes-runner@vbr-test.local";

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas ──
  const oldEvents = await prisma.event.findMany({
    where: { slug: { in: SLUGS } },
    select: { id: true },
  });
  const oldIds = oldEvents.map((e) => e.id);
  if (oldIds.length > 0) {
    await prisma.registration.deleteMany({ where: { eventId: { in: oldIds } } });
    await prisma.eventDistance.deleteMany({ where: { eventId: { in: oldIds } } });
    await prisma.category.deleteMany({ where: { eventId: { in: oldIds } } });
    await prisma.event.deleteMany({ where: { id: { in: oldIds } } });
  }
  await prisma.user.deleteMany({ where: { email: EMAIL_USER } });
  await prisma.runner.deleteMany({ where: { email: EMAIL_RUNNER } });
  await prisma.runner.deleteMany({ where: { cedula: CEDULA } });

  // ── Runner con team de CICLISMO + User vinculado ──
  const runner = await prisma.runner.create({
    data: {
      cedula: CEDULA,
      documentType: "CEDULA",
      nombres: "E2E",
      apellidos: "ClubesSilla",
      fechaNacimiento: new Date("1992-03-20T00:00:00.000Z"),
      genero: "F",
      email: EMAIL_RUNNER,
      telefono: "0414-555.11.22",
      estado: "Distrito Capital",
      ciudad: "Caracas",
      team: "Rueda Delta", // club de ciclismo: en running cae en «Otro club»
    },
  });
  const user = await prisma.user.create({
    data: {
      email: EMAIL_USER,
      passwordHash: hashPassword("ClaveE2E123"),
      nombre: "E2E ClubesSilla",
      runnerId: runner.id,
    },
  });
  const token = createUserToken(user.id);

  const FUT_MS = 1900000000000; // ~ marzo 2030

  // ── Evento RUNNING con 3 pestañas (6K / 10K / 21K) ──
  const ev = await prisma.event.create({
    data: {
      id: "e2e-clubes-running-id",
      slug: "e2e-clubes-running",
      title: "E2E CLUBES RUNNING",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "Caracas, Venezuela",
      description: "E2E: clubes filtrados por disciplina + silla de ruedas por pestaña",
      distance: "6K, 10K, 21K",
      price: 10,
      priceBs: 0,
      currency: "USD",
      maxParticipants: 300,
      published: true,
      status: "upcoming",
      hasShirt: false,
      hasShirtOption: "NONE",
    },
  });
  const d6 = await prisma.eventDistance.create({
    data: { eventId: ev.id, label: "6K", distanceKm: 6, price: 10, sortOrder: 0, active: true, maxParticipants: 100, discapacidadEnabled: true },
  });
  const d10 = await prisma.eventDistance.create({
    data: { eventId: ev.id, label: "10K", distanceKm: 10, price: 15, sortOrder: 1, active: true, maxParticipants: 100, discapacidadEnabled: true },
  });
  await prisma.eventDistance.create({
    data: { eventId: ev.id, label: "21K", distanceKm: 21, price: 20, sortOrder: 2, active: true, maxParticipants: 100, discapacidadEnabled: false },
  });
  await prisma.category.createMany({
    data: [
      { eventId: ev.id, name: "Libre 6K", gender: "MIXTO", minAge: 18, maxAge: 99, price: 10, distanceId: d6.id, sortOrder: 0 },
      { eventId: ev.id, name: "Libre 10K", gender: "MIXTO", minAge: 18, maxAge: 99, price: 15, distanceId: d10.id, sortOrder: 1 },
      { eventId: ev.id, name: "10K Silla de ruedas", gender: "MIXTO", minAge: 0, maxAge: 99, price: 15, distanceId: d10.id, sortOrder: 2, isDiscapacidad: true },
    ],
  });

  // ── Evento MTB clásico (sin pestañas) ──
  await prisma.event.create({
    data: {
      id: "e2e-clubes-mtb-id",
      slug: "e2e-clubes-mtb",
      title: "E2E CLUBES MTB",
      sportType: "mtb",
      date: new Date(FUT_MS),
      location: "Mérida, Venezuela",
      description: "E2E: clubes de ciclismo en evento MTB",
      distance: "40K",
      price: 10,
      priceBs: 0,
      currency: "USD",
      maxParticipants: 300,
      published: true,
      status: "upcoming",
      hasShirt: false,
      hasShirtOption: "NONE",
    },
  });

  console.log(
    JSON.stringify({
      ok: true,
      token,
      userId: user.id,
      runnerId: runner.id,
      cedula: CEDULA,
      cedulaPlain: "28888001",
      email: EMAIL_USER,
      password: "ClaveE2E123",
      slugs: SLUGS,
      team: "Rueda Delta",
    })
  );
  process.exit(0);
}

main().catch((e) => {
  console.error("SEED FAIL:", e);
  process.exit(1);
});
