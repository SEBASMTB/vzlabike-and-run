/**
 * SEED para el E2E HTTP de correos de dupla (scripts/e2e_dupla_correos.py).
 * Crea en db/custom.db:
 *  - Usuario con sesión (token vbr_user_token por stdout)
 *  - Evento kit OPTIONAL $7 + notificationEmails, con categoría compartida
 * Uso: DATABASE_URL="file:./db/custom.db" bunx tsx scripts/seed-dupla-correos.ts
 *      → imprime E2E_TOKEN=...
 * Limpieza: DATABASE_URL=... bunx tsx scripts/seed-dupla-correos.ts --limpiar
 */
import { db } from "../src/lib/db";
import { createUserToken } from "../src/lib/user-auth";

const SLUG = "e2e-dupla-correos";
const EVENT_ID = "e2e-dupla-correos-id";
const CEDULAS = ["V-71111111", "V-72222222", "V-73333333", "V-74444444"];

async function main() {
  const limpiar = process.argv.includes("--limpiar");

  if (limpiar) {
    const eventos = await db.event.findMany({
      where: { slug: SLUG },
      select: { id: true },
    });
    const ids = eventos.map((e) => e.id);
    await db.registration.deleteMany({ where: { eventId: { in: ids } } });
    await db.registration.deleteMany({ where: { idNumber: { in: CEDULAS } } });
    await db.event.deleteMany({ where: { slug: SLUG } });
    await db.runner.deleteMany({ where: { cedula: { in: CEDULAS } } });
    await db.user.deleteMany({ where: { email: { contains: "sesion-dupla-correos-" } } });
    const restantes = await db.registration.count({
      where: { idNumber: { in: CEDULAS } },
    });
    console.log(`LIMPIEZA OK: ${restantes} inscripciones residuales`);
    process.exit(0);
  }

  // Pre-limpieza idempotente (por si quedó residuo de una corrida interrumpida)
  const previos = await db.event.findMany({ where: { slug: SLUG }, select: { id: true } });
  if (previos.length) {
    const ids = previos.map((e) => e.id);
    await db.registration.deleteMany({ where: { eventId: { in: ids } } });
    await db.event.deleteMany({ where: { slug: SLUG } });
  }
  await db.registration.deleteMany({ where: { idNumber: { in: CEDULAS } } });
  await db.runner.deleteMany({ where: { cedula: { in: CEDULAS } } });

  const user = await db.user.create({
    data: {
      email: `sesion-dupla-correos-${Date.now()}@test.local`,
      passwordHash: "x:x",
      nombre: "Sesión Dupla Correos",
      role: "user",
    },
  });

  const event = await db.event.create({
    data: {
      id: EVENT_ID,
      title: "Evento E2E Correos Dupla",
      slug: SLUG,
      sportType: "running",
      date: new Date(Date.now() + 60 * 24 * 3600 * 1000),
      location: "Caracas",
      price: 10,
      priceBs: 0,
      currency: "USD",
      organizer: "Organizador E2E",
      rules: "Regla de prueba",
      maxParticipants: 100,
      hasShirtOption: "OPTIONAL",
      shirtPrice: 7,
      notificationEmails: "organizador-e2e@test.local",
      paymentMethodsEnabled: JSON.stringify(["movil", "zelle"]),
    },
  });

  await db.category.create({
    data: {
      id: "e2e-dupla-correos-cat",
      eventId: event.id,
      name: "Dupla Mixta",
      price: 10,
      gender: "Mixto",
      minAge: 10,
      maxAge: 99,
    },
  });

  console.log(`E2E_TOKEN=${createUserToken(user.id)}`);
  console.log(`E2E_SLUG=${SLUG}`);
  process.exit(0);
}

main()
  .catch((e) => {
    console.error("SEED FAIL:", e);
    process.exit(1);
  });
