/**
 * Seed E2E "Métodos y pasarelas de pago" (bug del filtro ignorado):
 *   1. Runner + User vinculados (para sesión de corredor y prefill por cédula)
 *   2. 3 eventos publicados con distintas selecciones de paymentMethodsEnabled:
 *        - e2e-pago-solo   → ["movil"]          (caso del bug: solo Pago Móvil)
 *        - e2e-pago-multi  → ["movil","zelle","binance"]  (3 métodos)
 *        - e2e-pago-legacy → ""                  (legado: catálogo completo)
 *   3. Imprime JSON con token de sesión + credenciales para el test API y
 *      el test de navegador (document.cookie).
 * Limpieza: scripts/e2e_metodos_pago.py borra TODO al final (por slug/email/cédula).
 */
import { createUserToken, hashPassword } from "../src/lib/user-auth";
import { getDb } from "../src/lib/db";

const SLUGS = ["e2e-pago-solo", "e2e-pago-multi", "e2e-pago-legacy"];
const CEDULA = "V-28.765.432";
const EMAIL_USER = "e2e-pago-user@vbr-test.local";
const EMAIL_RUNNER = "e2e-pago-runner@vbr-test.local";

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas (eventos, inscripciones, user/runner) ──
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

  // ── Runner completo (prefill del wizard por cédula) + User vinculado ──
  const runner = await prisma.runner.create({
    data: {
      cedula: CEDULA,
      documentType: "CEDULA",
      nombres: "E2E",
      apellidos: "MetodosPago",
      fechaNacimiento: new Date("1990-06-15T00:00:00.000Z"),
      genero: "M",
      email: EMAIL_RUNNER,
      telefono: "0424-776.61.48",
      estado: "Carabobo",
      ciudad: "Valencia",
    },
  });
  const user = await prisma.user.create({
    data: {
      email: EMAIL_USER,
      passwordHash: hashPassword("ClaveE2E123"),
      nombre: "E2E MetodosPago",
      runnerId: runner.id,
    },
  });
  const token = createUserToken(user.id);

  // ── Eventos de prueba (futuros, publicados, running clásico sin pestañas) ──
  const FUT_MS = 1900000000000; // ~ marzo 2030
  const ACCOUNTS_MOVIL = JSON.stringify([
    {
      method: "movil",
      label: "Pago Móvil Banco de Venezuela",
      banco: "VENEZUELA",
      telefono: "0424-776.61.48",
      cedula: "25.980.524",
    },
  ]);

  await prisma.event.create({
    data: {
      id: "e2e-pago-solo-id",
      slug: "e2e-pago-solo",
      title: "E2E SOLO PAGO MOVIL",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "Valencia, Venezuela",
      description: "E2E: único método activo Pago Móvil",
      distance: "10K",
      price: 10,
      priceBs: 0,
      currency: "EUR",
      maxParticipants: 300,
      published: true,
      status: "upcoming",
      hasShirt: false,
      hasShirtOption: "NONE",
      paymentMethodsEnabled: JSON.stringify(["movil"]),
      paymentAccounts: ACCOUNTS_MOVIL,
    },
  });

  await prisma.event.create({
    data: {
      id: "e2e-pago-multi-id",
      slug: "e2e-pago-multi",
      title: "E2E TRES METODOS",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "Valencia, Venezuela",
      description: "E2E: tres métodos activos",
      distance: "10K",
      price: 25,
      priceBs: 0,
      currency: "USD",
      maxParticipants: 300,
      published: true,
      status: "upcoming",
      hasShirt: false,
      hasShirtOption: "NONE",
      paymentMethodsEnabled: JSON.stringify(["movil", "zelle", "binance"]),
      paymentAccounts: ACCOUNTS_MOVIL,
    },
  });

  await prisma.event.create({
    data: {
      id: "e2e-pago-legacy-id",
      slug: "e2e-pago-legacy",
      title: "E2E LEGADO SIN SELECCION",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "Valencia, Venezuela",
      description: "E2E: legado sin selección (catálogo completo)",
      distance: "10K",
      price: 10,
      priceBs: 0,
      currency: "USD",
      maxParticipants: 300,
      published: true,
      status: "upcoming",
      hasShirt: false,
      hasShirtOption: "NONE",
      paymentMethodsEnabled: "",
      paymentAccounts: ACCOUNTS_MOVIL,
    },
  });

  console.log(
    JSON.stringify({
      ok: true,
      token,
      userId: user.id,
      runnerId: runner.id,
      cedula: CEDULA,
      cedulaPlain: "28765432",
      email: EMAIL_USER,
      password: "ClaveE2E123",
      slugs: SLUGS,
    })
  );
  process.exit(0);
}

main().catch((e) => {
  console.error("SEED FAIL:", e);
  process.exit(1);
});
