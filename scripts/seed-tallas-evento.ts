/**
 * Seed E2E — TALLAS DE FRANELA POR EVENTO: catálogo maestro por evento con
 * compatibilidad retroactiva.
 *
 * Siembra (BD local):
 *   1. Runner + User (sesión de corredor para el API).
 *   2. Evento A «e2e-tallas-evento»: franela INCLUIDA con
 *      shirtSizesEnabled = ["S","M","L","4"] (configuración explícita).
 *   3. Evento B «e2e-tallas-legacy»: franela SIN configuración
 *      (shirtSizesEnabled "" — evento legado → fallback XS–XXL) con UNA
 *      inscripción LEGADA ya guardada con shirtSize = "XXXL" (compat).
 *   4. Evento C «e2e-tallas-maillot»: maillot/jersey sin configuración
 *      (fallback XS–3XL).
 *   5. Imprime JSON con token de sesión para el test E2E python.
 *
 * Limpieza: scripts/e2e_tallas_evento.py borra TODO al final.
 */
import { createUserToken, hashPassword } from "../src/lib/user-auth";
import { getDb } from "../src/lib/db";

const SLUG_A = "e2e-tallas-evento";
const SLUG_B = "e2e-tallas-legacy";
const SLUG_C = "e2e-tallas-maillot";
const ID_A = "e2e-tallas-id-a";
const ID_B = "e2e-tallas-id-b";
const ID_C = "e2e-tallas-id-c";
const EMAIL_USER = "e2e-tallas-user@vbr-test.local";
const EMAIL_RUNNER = "e2e-tallas-runner@vbr-test.local";
const CEDULA = "V-27.351.003";

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas ──
  const slugs = [SLUG_A, SLUG_B, SLUG_C];
  const old = await prisma.event.findMany({
    where: { slug: { in: slugs } },
    select: { id: true },
  });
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
      apellidos: "Tallas",
      fechaNacimiento: new Date("1994-07-20T00:00:00.000Z"),
      genero: "M",
      email: EMAIL_RUNNER,
      telefono: "0412-777.88.99",
      estado: "Carabobo",
      ciudad: "Valencia",
      tallaFranela: "M",
    },
  });
  const user = await prisma.user.create({
    data: {
      email: EMAIL_USER,
      passwordHash: hashPassword("ClaveE2E123"),
      nombre: "E2E Tallas",
      runnerId: runner.id,
    },
  });
  const token = createUserToken(user.id);

  const FUT_MS = 1900000000000; // ~ marzo 2030
  const base = {
    sportType: "running",
    date: new Date(FUT_MS),
    location: "Valencia, Venezuela",
    price: 0,
    priceBs: 0,
    currency: "USD",
    maxParticipants: 300,
    published: true,
    status: "upcoming",
    hasShirtOption: "INCLUDED",
    shirtPrice: null,
    notificationEmails: "",
  };

  // ── Evento A: franela INCLUIDA con tallas configuradas ──
  await prisma.event.create({
    data: {
      ...base,
      id: ID_A,
      slug: SLUG_A,
      title: "E2E TALLAS EVENTO",
      description: "E2E: tallas por evento S,M,L,4 (franela incluida)",
      distance: "10K",
      hasShirt: true,
      shirtSizesEnabled: JSON.stringify(["S", "M", "L", "4"]),
    },
  });

  // ── Evento B: legado SIN configuración (fallback franela XS–XXL) ──
  await prisma.event.create({
    data: {
      ...base,
      id: ID_B,
      slug: SLUG_B,
      title: "E2E TALLAS LEGADO",
      description: "E2E: evento legado sin configuración de tallas",
      distance: "5K",
      hasShirt: true,
      shirtSizesEnabled: "",
    },
  });

  // ── Evento C: maillot/jersey legado sin configuración (fallback XS–3XL) ──
  await prisma.event.create({
    data: {
      ...base,
      id: ID_C,
      slug: SLUG_C,
      title: "E2E TALLAS MAILLOT",
      description: "E2E: maillot sin configuración de tallas",
      distance: "10K",
      hasShirt: true,
      includesJersey: true,
      hasJerseyGuide: true,
      shirtSizesEnabled: "",
    },
  });

  // ── Inscripción LEGADA en el evento B con talla XXXL (compat retroactiva) ──
  await prisma.registration.create({
    data: {
      eventId: ID_B,
      firstName: "Legacy",
      lastName: "TallaXXXL",
      email: "legacy-xxxl@vbr-test.local",
      phone: "0414-111.22.33",
      idNumber: "V-18.888.888",
      gender: "M",
      dateOfBirth: "1980-01-01",
      shirtSize: "XXXL",
      status: "APPROVED",
      waiverAccepted: true,
    },
  });

  console.log(
    JSON.stringify({
      ok: true,
      token,
      userId: user.id,
      runnerId: runner.id,
      cedula: CEDULA,
      events: [ID_A, ID_B, ID_C],
      slugs,
    })
  );
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
