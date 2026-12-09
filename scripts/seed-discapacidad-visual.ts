/**
 * Datos para la prueba visual (navegador) de Task B en el servidor local 3100.
 * Crea un evento con 2 distancias (5K con Discapacidad activada, 10K sin),
 * sus categorías y un usuario de comunidad; imprime la cookie de sesión.
 *
 *   DATABASE_URL=file:/home/z/vzlabike-and-run/db/custom.db bunx tsx scripts/seed-discapacidad-visual.ts
 */
import { getDb } from "../src/lib/db";
import { createUserToken, USER_COOKIE } from "../src/lib/user-auth";
import { hashPassword } from "../src/lib/user-auth";

async function main() {
  const prisma = await getDb();
  const slug = "prueba-discapacidad";
  await prisma.registration.deleteMany({ where: { event: { slug } } });
  await prisma.category.deleteMany({ where: { event: { slug } } });
  await prisma.eventDistance.deleteMany({ where: { event: { slug } } });
  await prisma.event.deleteMany({ where: { slug } });

  const event = await prisma.event.create({
    data: {
      title: "PRUEBA DISCAPACIDAD 5K/10K",
      slug,
      sportType: "running",
      date: new Date("2027-03-14T12:00:00Z"),
      location: "Caracas",
      distance: "5K, 10K",
      price: 10,
      maxParticipants: 500,
      hasShirtOption: "NONE",
      hasShirt: false,
      paymentAccounts: JSON.stringify([
        { method: "efectivo", label: "Efectivo en caja", notas: "Pagar en el local" },
      ]),
    },
  });
  const d5 = await prisma.eventDistance.create({
    data: { eventId: event.id, label: "5K", distanceKm: 5, price: 10, sortOrder: 0, active: true, discapacidadEnabled: true },
  });
  const d10 = await prisma.eventDistance.create({
    data: { eventId: event.id, label: "10K", distanceKm: 10, price: 15, sortOrder: 1, active: true, discapacidadEnabled: false },
  });
  await prisma.category.createMany({
    data: [
      { eventId: event.id, name: "Libre Masculino", gender: "M", minAge: 18, maxAge: 99, price: 10, distanceId: d5.id, sortOrder: 0 },
      { eventId: event.id, name: "Libre Femenino", gender: "F", minAge: 18, maxAge: 99, price: 10, distanceId: d5.id, sortOrder: 1 },
      { eventId: event.id, name: "Discapacidad", gender: "MIXTO", minAge: 0, maxAge: 99, price: 5, distanceId: d5.id, sortOrder: 2, isDiscapacidad: true },
      { eventId: event.id, name: "Libre 10K", gender: "MIXTO", minAge: 18, maxAge: 99, price: 15, distanceId: d10.id, sortOrder: 0 },
    ],
  });

  const email = "prueba-discapacidad@vbr-test.local";
  await prisma.user.deleteMany({ where: { email } });
  const user = await prisma.user.create({
    data: { email, passwordHash: hashPassword("prueba123"), nombre: "Prueba Discapacidad" },
  });
  console.log("EVENT", slug, event.id);
  console.log("USER_COOKIE", `${USER_COOKIE}=${createUserToken(user.id)}`);
}
main().then(() => process.exit(0));
