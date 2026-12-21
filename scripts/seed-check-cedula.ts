/**
 * Seed E2E "Validación temprana de cédula duplicada":
 *   1. Evento publicado e2e-cedula-dup (futuro, 1 categoría "Libre")
 *   2. UNA inscripción existente con cédula V-17.234.567 (APPROVED)
 *      → el endpoint /api/events/e2e-cedula-dup/check-cedula debe
 *        devolver exists:true para esa cédula y sus variantes de formato.
 * Limpieza: scripts/e2e_check_cedula.py borra TODO al final (por slug/cédula).
 */
import { getDb } from "../src/lib/db";
import { createUserToken, hashPassword } from "../src/lib/user-auth";

const SLUG = "e2e-cedula-dup";
const CEDULA = "V-17.234.567";
const EMAIL_USER = "e2e-cedula-user@vbr-test.local";

async function main() {
  const prisma = await getDb();

  // ── Modo SOLO limpieza (lo invoca e2e_check_cedula.py al terminar) ──
  if (process.argv.includes("--limpiar")) {
    const ev = await prisma.event.findFirst({
      where: { slug: SLUG },
      select: { id: true },
    });
    if (ev) {
      await prisma.registration.deleteMany({ where: { eventId: ev.id } });
      await prisma.eventDistance.deleteMany({ where: { eventId: ev.id } });
      await prisma.category.deleteMany({ where: { eventId: ev.id } });
      await prisma.event.deleteMany({ where: { id: ev.id } });
    }
    await prisma.user.deleteMany({ where: { email: EMAIL_USER } });
    console.log(JSON.stringify({ ok: true, limpiado: true }));
    return;
  }

  // ── Limpieza de corridas previas ──
  const old = await prisma.event.findFirst({
    where: { slug: SLUG },
    select: { id: true },
  });
  if (old) {
    await prisma.registration.deleteMany({ where: { eventId: old.id } });
    await prisma.eventDistance.deleteMany({ where: { eventId: old.id } });
    await prisma.category.deleteMany({ where: { eventId: old.id } });
    await prisma.event.deleteMany({ where: { id: old.id } });
  }
  await prisma.user.deleteMany({ where: { email: EMAIL_USER } });

  // ── Cuenta de corredor para el gate de inscripción (401 sin sesión) ──
  const user = await prisma.user.create({
    data: {
      email: EMAIL_USER,
      passwordHash: hashPassword("ClaveE2E123"),
      nombre: "E2E CedulaDup",
    },
  });
  const token = createUserToken(user.id);

  // ── Evento de prueba (futuro, publicado, running clásico) ──
  const event = await prisma.event.create({
    data: {
      slug: SLUG,
      title: "E2E CEDULA DUPLICADA",
      sportType: "running",
      date: new Date(1900000000000), // ~ marzo 2030
      location: "Valencia, E2E",
      distance: "5K",
      price: 10,
      currency: "USD",
      published: true,
      paymentAccounts: JSON.stringify([
        {
          method: "movil",
          label: "Pago Móvil E2E",
          banco: "VENEZUELA",
          telefono: "0424-776.61.48",
          cedula: "25.980.524",
        },
      ]),
      paymentMethodsEnabled: JSON.stringify(["movil"]),
    },
  });

  await prisma.category.create({
    data: {
      eventId: event.id,
      name: "Libre",
      gender: "Mixto",
      minAge: 0,
      maxAge: 99,
      price: 10,
    },
  });

  // ── Inscripción EXISTENTE (la que el check debe detectar) ──
  await prisma.registration.create({
    data: {
      eventId: event.id,
      firstName: "E2E",
      lastName: "Existente",
      email: "e2e-cedula-existente@vbr-test.local",
      phone: "0424-776.61.48",
      idNumber: CEDULA,
      documentType: "CEDULA",
      gender: "F",
      dateOfBirth: "20/03/1995",
      category: "Libre",
      estado: "Carabobo",
      ciudad: "Valencia",
      paymentMethod: "movil",
      paymentRef: "E2ECEDULA1",
      totalAmount: 10,
      status: "APPROVED",
      waiverAccepted: true,
    },
  });

  console.log(
    JSON.stringify({ ok: true, slug: SLUG, cedula: CEDULA, eventId: event.id, token })
  );
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
