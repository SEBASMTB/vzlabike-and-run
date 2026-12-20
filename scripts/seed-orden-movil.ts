/**
 * Seed E2E "Orden de ficha en móvil": 1 evento running publicado con el
 * título del caso real del usuario (Media Maratón Internacional de San
 * Sebastián) para verificar visualmente el orden de columnas en móvil
 * (info general PRIMERO, tarjeta Inscribirme DESPUÉS).
 * Limpieza: el script de verificación borra el evento al final.
 */
import { getDb } from "../src/lib/db";

const SLUG = "e2e-orden-movil";
const FUT_MS = 1898078400000; // 2030-03-15T12:00:00Z aprox

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas ──
  const old = await prisma.event.findMany({ where: { slug: SLUG }, select: { id: true } });
  const ids = old.map((e) => e.id);
  if (ids.length > 0) {
    await prisma.registration.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.eventDistance.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.category.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.event.deleteMany({ where: { id: { in: ids } } });
  }

  const ev = await prisma.event.create({
    data: {
      id: "e2e-orden-movil-id",
      slug: SLUG,
      title: "Media Maratón Internacional de San Sebastián",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "San Sebastián, Estado Aragua",
      description:
        "La Media Maratón Internacional de San Sebastián es la prueba de medio fondo más tradicional del calendario nacional: 21.097 metros de historia, música en ruta y apoyo del público en cada kilómetro. Recorre las principales avenidas de la ciudad con salida y llegada frente a la plaza mayor, con puestos de hidratación cada 2.5 km, prefabricado sanitario, ambulancia y cronometraje electrónico con chip. Participan corredores de todo el país y delegaciones internacionales; la normativa exige 15 años cumplidos para competir y las categorías se rigen por año calendario.",
      distance: "21K",
      price: 30,
      priceBs: 0,
      currency: "USD",
      maxParticipants: 500,
      published: true,
      status: "upcoming",
      hasShirt: true,
      hasShirtOption: "OPTIONAL",
      ageCalcMode: "calendar_year",
    },
  });

  await prisma.eventDistance.createMany({
    data: [
      { eventId: ev.id, label: "6K", distanceKm: 6, price: 15, discapacidadEnabled: false, active: true, sortOrder: 0 },
      { eventId: ev.id, label: "10K", distanceKm: 10, price: 25, discapacidadEnabled: true, active: true, sortOrder: 1 },
      { eventId: ev.id, label: "21K", distanceKm: 21.097, price: 30, discapacidadEnabled: true, active: true, sortOrder: 2 },
    ],
  });

  await prisma.category.createMany({
    data: [
      { eventId: ev.id, name: "Juvenil Varones", gender: "M", minAge: 15, maxAge: 18, price: 25, sortOrder: 0 },
      { eventId: ev.id, name: "Juvenil Damas", gender: "F", minAge: 15, maxAge: 18, price: 25, sortOrder: 1 },
      { eventId: ev.id, name: "Élite Varones", gender: "M", minAge: 19, maxAge: 29, price: 30, sortOrder: 2 },
      { eventId: ev.id, name: "Élite Damas", gender: "F", minAge: 19, maxAge: 29, price: 30, sortOrder: 3 },
      { eventId: ev.id, name: "Master Varones", gender: "M", minAge: 30, maxAge: 99, price: 30, sortOrder: 4 },
      { eventId: ev.id, name: "Master Damas", gender: "F", minAge: 30, maxAge: 99, price: 30, sortOrder: 5 },
    ],
  });

  console.log(JSON.stringify({ ok: true, slug: SLUG, id: ev.id }));
  process.exit(0);
}

main().catch((e) => {
  console.error("SEED FAIL:", e);
  process.exit(1);
});
