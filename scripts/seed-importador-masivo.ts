/**
 * Seed E2E "Importador masivo + categorías por edad + cuentas sin contraseña":
 * 1 evento running publicado con categorías por rango de edad (incluida una
 * categoría ESPECIAL "Élite" y un rango amplio trampa 16-99) y 1 pestaña 21K.
 * También crea 1 cuenta de usuario PRE-EXISTENTE (para probar "correo con
 * cuenta existente: no se duplica la cuenta, se vincula el Runner").
 *
 *   Event:  slug e2e-importador-masivo · maxParticipants 1000 · calendar_year
 *   Tabs:   21K
 *   Cats:   Juvenil 15-18 (M) · Abierta 19-29 (M) · Senior 30-39 (MIXTO)
 *           Master F 40-99 (F) · Élite (0-99 MIXTO — especial) ·
 *           General 16-99 (MIXTO — rango amplio trampa)
 *   User:   existente@import-e2e.com (con contraseña) para el test de dedup
 *
 * Limpieza: scripts/cleanup-importador-masivo.ts
 */
import { getDb } from "../src/lib/db";

const SLUG = "e2e-importador-masivo";
const FUT_MS = 1898078400000; // 2030-03-15T12:00:00Z aprox
const EMAIL_EXISTENTE = "existente@import-e2e.com";

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas ──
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
  // Usuario pre-existente de la corrida anterior
  const oldUser = await prisma.user.findUnique({ where: { email: EMAIL_EXISTENTE } });
  if (oldUser) {
    await prisma.emailVerificationToken.deleteMany({ where: { userId: oldUser.id } });
    await prisma.passwordResetToken.deleteMany({ where: { userId: oldUser.id } });
    if (oldUser.runnerId) await prisma.runner.deleteMany({ where: { id: oldUser.runnerId } });
    await prisma.user.delete({ where: { id: oldUser.id } });
  }

  const ev = await prisma.event.create({
    data: {
      slug: SLUG,
      title: "E2E Importador — Media Maratón de Control",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "San Sebastián, Distrito Capital",
      description:
        "Evento de prueba para la suite E2E del importador masivo de inscritos confirmados: dedup por cédula/correo, dorsales correlativos desde número inicial, categorías automáticas por fecha de nacimiento, categoría especial, cuentas sin contraseña y correos por lotes.",
      distance: "21K",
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

  await prisma.eventDistance.create({
    data: { eventId: ev.id, label: "21K", distanceKm: 21, price: 0, maxParticipants: 0, active: true, sortOrder: 0 },
  });

  await prisma.category.createMany({
    data: [
      { eventId: ev.id, name: "Juvenil 15-18", gender: "M", minAge: 15, maxAge: 18, price: 0, sortOrder: 1 },
      { eventId: ev.id, name: "Abierta 19-29", gender: "M", minAge: 19, maxAge: 29, price: 0, sortOrder: 2 },
      { eventId: ev.id, name: "Senior 30-39", gender: "MIXTO", minAge: 30, maxAge: 39, price: 0, sortOrder: 3 },
      { eventId: ev.id, name: "Master F 40-99", gender: "F", minAge: 40, maxAge: 99, price: 0, sortOrder: 4 },
      { eventId: ev.id, name: "Élite", gender: "MIXTO", minAge: 0, maxAge: 99, price: 0, sortOrder: 5 },
      { eventId: ev.id, name: "General 16-99", gender: "MIXTO", minAge: 16, maxAge: 99, price: 0, sortOrder: 6 },
    ],
  });

  await prisma.user.create({
    data: {
      email: EMAIL_EXISTENTE,
      passwordHash: "seed:seed",
      nombre: "Cuenta Preexistente",
      role: "user",
      emailVerified: true,
      blocked: false,
    },
  });

  console.log(
    `SEED OK evento=${ev.id} slug=${SLUG} distancias=21K categorias=6 usuario_existente=${EMAIL_EXISTENTE}`
  );
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("SEED FAIL:", err);
    process.exit(1);
  });
