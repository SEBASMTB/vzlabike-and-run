/**
 * Seed E2E "Acceso a perfil desde home + Usuarios admin":
 *  - Evento running publicado (para probar el ?volver desde evento).
 *  - Ana Prueba: cuenta VERIFICADA + Runner vinculado (documento V99900001,
 *    nacimiento 10/05/1992, F, contacto completo) + 1 inscripción al evento.
 *  - Beto Sin Ficha: cuenta VERIFICADA sin Runner (para la tabla y el borrado
 *    sin ficha).
 *  - Carla Pendiente: cuenta SIN confirmar correo (estado de cuenta badge).
 * Limpieza: scripts/cleanup-perfil-usuarios.ts
 */
import { getDb } from "../src/lib/db";
import { hashPassword } from "../src/lib/user-auth";

const SLUG = "e2e-perfil-usuarios";
const FUT_MS = 1898078400000; // 2030-03-15T12:00:00Z aprox

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas ──
  const correos = [
    "ana.prueba@test.vbr",
    "beto.prueba@test.vbr",
    "carla.pendiente@test.vbr",
  ];
  const prev = await prisma.user.findMany({
    where: { email: { in: correos } },
    select: { id: true, runnerId: true },
  });
  for (const u of prev) {
    if (u.runnerId) {
      await prisma.registration.deleteMany({ where: { runnerId: u.runnerId } });
      await prisma.runner.deleteMany({ where: { id: u.runnerId } });
    }
    await prisma.passwordResetToken.deleteMany({ where: { userId: u.id } });
    await prisma.emailVerificationToken.deleteMany({ where: { userId: u.id } });
    await prisma.user.delete({ where: { id: u.id } });
  }
  const oldEvents = await prisma.event.findMany({
    where: { slug: SLUG },
    select: { id: true },
  });
  for (const e of oldEvents) {
    await prisma.registration.deleteMany({ where: { eventId: e.id } });
    await prisma.eventDistance.deleteMany({ where: { eventId: e.id } });
    await prisma.category.deleteMany({ where: { eventId: e.id } });
    await prisma.event.delete({ where: { id: e.id } });
  }

  // ── Evento de prueba ──
  const ev = await prisma.event.create({
    data: {
      slug: SLUG,
      title: "E2E Perfil y Usuarios VBR",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "Caracas, Venezuela",
      description: "Evento de prueba para E2E de perfil y usuarios.",
      status: "upcoming",
      published: true,
      registrationForceOpen: true,
      currency: "USD",
      price: 20,
    },
  });

  // ── Ana Prueba: cuenta verificada + ficha + inscripción ──
  const runnerAna = await prisma.runner.create({
    data: {
      cedula: "V99900001",
      documentType: "CEDULA",
      nombres: "Ana",
      apellidos: "Prueba Completa",
      fechaNacimiento: new Date("1992-05-10T12:00:00.000Z"),
      genero: "F",
      email: "ana.prueba@test.vbr",
      telefono: "+58 412-9990001",
      pais: "Venezuela",
      estado: "Distrito Capital",
      ciudad: "Caracas",
      team: "Team E2E",
      tallaFranela: "M",
    },
  });
  const ana = await prisma.user.create({
    data: {
      email: "ana.prueba@test.vbr",
      passwordHash: hashPassword("prueba123"),
      nombre: "Ana Prueba",
      emailVerified: true,
      runnerId: runnerAna.id,
    },
  });
  await prisma.registration.create({
    data: {
      eventId: ev.id,
      runnerId: runnerAna.id,
      category: "Libre 21K",
      distanceLabel: "21K",
      status: "APPROVED",
      bibNumber: 77,
      firstName: "Ana",
      lastName: "Prueba",
      email: "ana.prueba@test.vbr",
      phone: "+58 412-9990001",
      documentType: "CEDULA",
      pais: "Venezuela",
      estado: "Distrito Capital",
      ciudad: "Caracas",
      totalAmount: 20,
      currency: "USD",
    },
  });

  // ── Beto Sin Ficha: cuenta verificada SIN Runner ──
  await prisma.user.create({
    data: {
      email: "beto.prueba@test.vbr",
      passwordHash: hashPassword("prueba123"),
      nombre: "Beto Sin Ficha",
      emailVerified: true,
    },
  });

  // ── Carla Pendiente: cuenta SIN confirmar correo ──
  await prisma.user.create({
    data: {
      email: "carla.pendiente@test.vbr",
      passwordHash: hashPassword("prueba123"),
      nombre: "Carla Pendiente",
      emailVerified: false,
    },
  });

  console.log(
    JSON.stringify({
      evento: ev.slug,
      ana: ana.email,
      password: "prueba123",
    })
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    const prisma = await getDb();
    await (prisma as unknown as { $disconnect: () => Promise<void> }).$disconnect();
  });
