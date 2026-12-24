/**
 * Seed E2E «Importaciones masivas blindadas» (aislamiento por evento + lote
 * de dorsales guardado por evento):
 *
 *   Evento A — slug e2e-aisl-a · 1 pestaña «10K» · 1 categoría · SIN lote
 *              inicial (null) · distance «6K, 10K, 21K» (lista trampa para el
 *              correo: el respaldo NO debe colarla en correos sin modalidad)
 *   Evento B — slug e2e-aisl-b · 1 pestaña «21K» · 1 categoría · CON un lote
 *              preexistente (ImportBatch APPLIED + 1 inscripción) para probar
 *              que otro evento no se puede eliminar/revertir desde A.
 *
 * Limpieza: scripts/cleanup-importador-aislamiento.ts
 */
import { getDb } from "../src/lib/db";

const SLUG_A = "e2e-aisl-a";
const SLUG_B = "e2e-aisl-b";
const FUT_MS = 1898078400000; // 2030-03-15T12:00:00Z aprox

async function limpiarEvento(prisma: Awaited<ReturnType<typeof getDb>>, slug: string) {
  const old = await prisma.event.findMany({ where: { slug }, select: { id: true } });
  const ids = old.map((e) => e.id);
  if (ids.length === 0) return;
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

async function main() {
  const prisma = await getDb();
  await limpiarEvento(prisma, SLUG_A);
  await limpiarEvento(prisma, SLUG_B);

  // Huérfanos de corridas anteriores (el revert del E2E borra la inscripción
  // antes que el cleanup → el Runner queda sin inscripción y su cédula es
  // única en BD): se eliminan por cédula conocida antes de recrear.
  const huerfanos = await prisma.runner.findMany({
    where: { cedula: { in: ["E2EAISLB1"] } },
    select: { id: true },
  });
  for (const h of huerfanos) {
    const users = await prisma.user.findMany({
      where: { runnerId: h.id },
      select: { id: true },
    });
    if (users.length > 0) {
      await prisma.emailVerificationToken.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
      await prisma.passwordResetToken.deleteMany({ where: { userId: { in: users.map((u) => u.id) } } });
      await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    }
    await prisma.runner.delete({ where: { id: h.id } });
  }

  // ── Evento A: sin lote inicial, distance con LISTA trampa de modalidades ──
  const a = await prisma.event.create({
    data: {
      slug: SLUG_A,
      title: "E2E Aislamiento A — Importador Blindado",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "MangoCenter",
      description: "Evento A de la suite E2E de aislamiento por evento del importador.",
      // LISTA TRAMPA: el correo de una fila sin modalidad propia NO debe
      // mostrar «6K, 10K, 21K» como si el atleta corriera las tres.
      distance: "6K, 10K, 21K",
      price: 0,
      priceBs: 0,
      currency: "USD",
      maxParticipants: 1000,
      published: true,
      status: "upcoming",
      ageCalcMode: "calendar_year",
      importBibStart: null,
    },
  });
  const distA = await prisma.eventDistance.create({
    data: { eventId: a.id, label: "10K", distanceKm: 10, price: 0, maxParticipants: 0, active: true, sortOrder: 0 },
  });
  await prisma.category.create({
    data: { eventId: a.id, name: "Abierta", gender: "MIXTO", minAge: 0, maxAge: 99, distanceId: distA.id, price: 0, sortOrder: 1 },
  });

  // ── Evento B: con lote preexistente APPLIED + 1 inscripción activa ──
  const b = await prisma.event.create({
    data: {
      slug: SLUG_B,
      title: "E2E Aislamiento B — Otro Evento",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "Otro Lugar",
      description: "Evento B de la suite E2E de aislamiento por evento del importador.",
      distance: "21K",
      price: 0,
      priceBs: 0,
      currency: "USD",
      maxParticipants: 1000,
      published: true,
      status: "upcoming",
      ageCalcMode: "calendar_year",
    },
  });
  const distB = await prisma.eventDistance.create({
    data: { eventId: b.id, label: "21K", distanceKm: 21, price: 0, maxParticipants: 0, active: true, sortOrder: 0 },
  });
  await prisma.category.create({
    data: { eventId: b.id, name: "Abierta B", gender: "MIXTO", minAge: 0, maxAge: 99, distanceId: distB.id, price: 0, sortOrder: 1 },
  });
  const runnerB = await prisma.runner.create({
    data: {
      cedula: "E2EAISLB1",
      documentType: "CEDULA",
      nombres: "Otro",
      apellidos: "Evento",
      fechaNacimiento: new Date("1990-06-15T12:00:00Z"),
      genero: "M",
    },
  });
  const batchB = await prisma.importBatch.create({
    data: {
      eventId: b.id,
      filename: "lote-de-otro-evento.csv",
      totalRows: 1,
      insertedRows: 1,
      skippedRows: 0,
      status: "APPLIED",
    },
  });
  await prisma.registration.create({
    data: {
      eventId: b.id,
      runnerId: runnerB.id,
      firstName: "Otro",
      lastName: "Evento",
      idNumber: "E2EAISLB1",
      gender: "M",
      dateOfBirth: "1990-06-15",
      email: "otro@aisl-e2e.com",
      category: "Abierta B",
      categoryId: (await prisma.category.findFirst({ where: { eventId: b.id }, select: { id: true } }))!.id,
      distanceLabel: "21K",
      distanceId: distB.id,
      bibNumber: 555,
      status: "APPROVED",
      waiverAccepted: true,
      importBatchId: batchB.id,
      notificationStatus: "PENDIENTE",
    },
  });

  console.log(
    `SEED OK A=${a.id} (${SLUG_A}) B=${b.id} (${SLUG_B}) batchB=${batchB.id} distanciaA=«6K, 10K, 21K»`
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("SEED FAIL:", err);
    process.exit(1);
  });
