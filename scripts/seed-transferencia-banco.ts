/**
 * Seed E2E — Transferencia Nacional: teléfono SOLO en Pago Móvil + banco
 * emisor obligatorio en la transferencia.
 *
 * Siembra (BD local):
 *   1. Runner + User (sesión de corredor para el wizard/API).
 *   2. Evento PAGADO con métodos ["transferencia","movil"] y cuentas con
 *      el DATO LEGACY problemático: tarjetas de transferencia Banesco y
 *      Provincial con "telefono": "04145487191" (heredado del editor
 *      antiguo) y el banco de Banesco con el número de cuenta PEGADO.
 *   3. Imprime JSON con token de sesión para el test E2E python.
 *
 * Limpieza: scripts/e2e_transferencia_banco.py borra TODO al final.
 */
import { createUserToken, hashPassword } from "../src/lib/user-auth";
import { getDb } from "../src/lib/db";

const SLUG = "e2e-trans-banco";
const EVENT_ID = "e2e-trans-banco-id";
const EMAIL_USER = "e2e-trans-user@vbr-test.local";
const EMAIL_RUNNER = "e2e-trans-runner@vbr-test.local";
const CEDULA = "V-26.551.903";

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas ──
  const old = await prisma.event.findMany({ where: { slug: SLUG }, select: { id: true } });
  if (old.length > 0) {
    await prisma.registration.deleteMany({ where: { eventId: { in: old.map((e) => e.id) } } });
    await prisma.eventDistance.deleteMany({ where: { eventId: { in: old.map((e) => e.id) } } });
    await prisma.category.deleteMany({ where: { eventId: { in: old.map((e) => e.id) } } });
    await prisma.event.deleteMany({ where: { id: { in: old.map((e) => e.id) } } });
  }
  await prisma.user.deleteMany({ where: { email: EMAIL_USER } });
  await prisma.runner.deleteMany({ where: { email: EMAIL_RUNNER } });

  // ── Runner + User (sesión) ──
  const runner = await prisma.runner.create({
    data: {
      cedula: CEDULA,
      documentType: "CEDULA",
      nombres: "E2E",
      apellidos: "TransBanco",
      fechaNacimiento: new Date("1992-03-10T00:00:00.000Z"),
      genero: "M",
      email: EMAIL_RUNNER,
      telefono: "0412-555.01.02",
      estado: "Carabobo",
      ciudad: "Valencia",
    },
  });
  const user = await prisma.user.create({
    data: {
      email: EMAIL_USER,
      passwordHash: hashPassword("ClaveE2E123"),
      nombre: "E2E TransBanco",
      runnerId: runner.id,
    },
  });
  const token = createUserToken(user.id);

  // ── Evento con el DATO LEGACY exacto del bug reportado ──
  // Transferencias (Banesco/Provincial) con teléfono heredado + cuenta
  // pegada al nombre del banco; Pago Móvil con SU teléfono legítimo.
  const FUT_MS = 1900000000000; // ~ marzo 2030
  await prisma.event.create({
    data: {
      id: EVENT_ID,
      slug: SLUG,
      title: "E2E TRANSFERENCIA BANCO",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "Valencia, Venezuela",
      description: "E2E: transferencia sin teléfono heredado + banco emisor obligatorio",
      distance: "10K",
      price: 10,
      priceBs: 0,
      currency: "USD",
      maxParticipants: 300,
      published: true,
      status: "upcoming",
      hasShirt: false,
      hasShirtOption: "NONE",
      paymentMethodsEnabled: JSON.stringify(["transferencia", "movil"]),
      paymentAccounts: JSON.stringify([
        {
          method: "transferencia",
          label: "Transferencia Banesco",
          banco: "Banesco 0134-0123-45-6789012345",
          telefono: "04145487191",
          cuenta: "0134-0123-45-6789012345",
          cedula: "V-12.345.678",
        },
        {
          method: "transferencia",
          label: "Transferencia Provincial",
          banco: "Provincial",
          telefono: "04145487191",
          cuenta: "0108-0987-65-4321098765",
        },
        {
          method: "movil",
          label: "Pago Móvil Banesco",
          banco: "Banesco",
          telefono: "0424-776.61.48",
          cedula: "V-12.345.678",
        },
      ]),
    },
  });

  console.log(
    JSON.stringify({
      ok: true,
      token,
      userId: user.id,
      runnerId: runner.id,
      cedula: CEDULA,
      eventId: EVENT_ID,
      slug: SLUG,
      email: EMAIL_USER,
      password: "ClaveE2E123",
    })
  );
  process.exit(0);
}

main().catch((e) => {
  console.error("SEED FAIL:", e);
  process.exit(1);
});
