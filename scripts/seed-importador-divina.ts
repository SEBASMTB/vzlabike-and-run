/**
 * Seed E2E «Importador Divina Pastora» — reproduce EXACTAMENTE el caso que
 * reportó el organizador: evento «2DA EDICION DIVINA PASTORA MANGOCENTER»
 * (running) con pestañas «CARRERA 10K» + «CAMINATA 5K» y la cuenta
 * venezuelabike@gmail.com ya existente (las 25 filas del CSV comparten ese
 * correo, como en pruebas/familiares).
 *
 *   Event:  slug e2e-importador-divina · running · calendar_year
 *   Tabs:   CARRERA 10K + CAMINATA 5K (activas)
 *   Cats:   nombres IDÉNTICOS a los que trae el CSV (Sub Master A 30 a 34
 *           años, …, Silla de Ruedas) con género MIXTO
 *   User:   venezuelabike@gmail.com CON contraseña (no se duplica; se vincula)
 *
 * Limpieza: este mismo script borra cualquier corrida previa del slug.
 */
import { getDb } from "../src/lib/db";

const SLUG = "e2e-importador-divina";
const FUT_MS = 1898078400000; // 2030-03-15T12:00:00Z aprox
const EMAIL_ORGANIZADOR = "venezuelabike@gmail.com";

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas (eventos del slug + el usuario de prueba) ──
  const old = await prisma.event.findMany({ where: { slug: SLUG }, select: { id: true } });
  const ids = old.map((e) => e.id);
  if (ids.length > 0) {
    const regs = await prisma.registration.findMany({
      where: { eventId: { in: ids } },
      select: { id: true, runnerId: true },
    });
    await prisma.registration.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.importBatch.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.eventDistance.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.category.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.event.deleteMany({ where: { id: { in: ids } } });
    const runnerIds = regs.map((r) => r.runnerId).filter((v): v is string => Boolean(v));
    if (runnerIds.length > 0) {
      const users = await prisma.user.findMany({
        where: { runnerId: { in: runnerIds } },
        select: { id: true },
      });
      if (users.length > 0) {
        await prisma.emailVerificationToken.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
        await prisma.passwordResetToken.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
        await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
      }
      await prisma.runner.deleteMany({ where: { id: { in: runnerIds } } });
    }
  }

  // Runner + cuenta del organizador (venezuelabike@gmail.com existe en producción)
  const oldUser = await prisma.user.findUnique({ where: { email: EMAIL_ORGANIZADOR } });
  if (oldUser) {
    await prisma.emailVerificationToken.deleteMany({ where: { userId: oldUser.id } });
    await prisma.passwordResetToken.deleteMany({ where: { userId: oldUser.id } });
    if (oldUser.runnerId) await prisma.runner.deleteMany({ where: { id: oldUser.runnerId } });
    await prisma.user.delete({ where: { id: oldUser.id } });
  }

  const ev = await prisma.event.create({
    data: {
      slug: SLUG,
      title: "2DA EDICION DIVINA PASTORA MANGOCENTER",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "Barquisimeto, Lara",
      description:
        "Evento E2E que replica el caso real del importador masivo: pestañas CARRERA 10K y CAMINATA 5K, CSV con «10k»/«5k» y 25 filas que comparten el mismo correo.",
      distance: "10K",
      price: 0,
      priceBs: 0,
      currency: "USD",
      maxParticipants: 1000,
      published: true,
      status: "upcoming",
      hasShirt: true,
      hasShirtOption: "NONE",
      ageCalcMode: "calendar_year",
    },
  });

  await prisma.eventDistance.createMany({
    data: [
      { eventId: ev.id, label: "CARRERA 10K", distanceKm: 10, price: 0, maxParticipants: 0, active: true, sortOrder: 0 },
      { eventId: ev.id, label: "CAMINATA 5K", distanceKm: 5, price: 0, maxParticipants: 0, active: true, sortOrder: 1 },
    ],
  });

  // Categorías con los NOMBRES EXACTOS que trae la columna Categoría del CSV
  // (género MIXTO para que hombre y mujer caigan en la misma por nombre).
  await prisma.category.createMany({
    data: [
      { eventId: ev.id, name: "Libre 19 a 29 años", gender: "MIXTO", minAge: 19, maxAge: 29, price: 0, sortOrder: 1 },
      { eventId: ev.id, name: "Sub Master A 30 a 34 años", gender: "MIXTO", minAge: 30, maxAge: 34, price: 0, sortOrder: 2 },
      { eventId: ev.id, name: "Sub Master B 35 a 39 años", gender: "MIXTO", minAge: 35, maxAge: 39, price: 0, sortOrder: 3 },
      { eventId: ev.id, name: "Master A 40 a 44 años", gender: "MIXTO", minAge: 40, maxAge: 44, price: 0, sortOrder: 4 },
      { eventId: ev.id, name: "Master B 45 a 49 años", gender: "MIXTO", minAge: 45, maxAge: 49, price: 0, sortOrder: 5 },
      { eventId: ev.id, name: "Master C 50 a 54 años", gender: "MIXTO", minAge: 50, maxAge: 54, price: 0, sortOrder: 6 },
      { eventId: ev.id, name: "Master D 55 a 59 años", gender: "MIXTO", minAge: 55, maxAge: 59, price: 0, sortOrder: 7 },
      { eventId: ev.id, name: "Silla de Ruedas", gender: "MIXTO", minAge: 0, maxAge: 99, price: 0, sortOrder: 8 },
    ],
  });

  await prisma.user.create({
    data: {
      email: EMAIL_ORGANIZADOR,
      passwordHash: "seed:seed",
      nombre: "Organizador VZLA Bike and Run",
      role: "user",
      emailVerified: true,
      blocked: false,
    },
  });

  console.log(
    `SEED OK evento=${ev.id} slug=${SLUG} tabs=CARRERA 10K|CAMINATA 5K categorias=8 usuario_existente=${EMAIL_ORGANIZADOR}`
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("SEED FAIL:", err);
    process.exit(1);
  });
