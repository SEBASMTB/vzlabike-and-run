/**
 * Seed E2E "Lote Z — Cupos / agotamiento": 1 evento running publicado con
 * cupo máximo pequeño para probar el control de cupos (aprobadas+pendientes),
 * liberación al rechazar/eliminar, interruptor manual «Cupos agotados» y
 * imagen de aviso.
 *
 *   Event:  slug e2e-cupos-lote · maxParticipants 2 (se ajusta vía admin en
 *           la fase B) · price 0 (evento gratuito, sin exigencias de pago)
 *   Tabs:   10K (cupo propio 1) · 21K (sin límite propio)
 *   Cat:    "General 20-49" general (distanceId null → modo clásico válido)
 *
 * Limpieza: scripts/cleanup-cupos-lote.ts
 */
import { getDb } from "../src/lib/db";

const SLUG = "e2e-cupos-lote";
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
      slug: SLUG,
      title: "E2E Cupos Lote Z — Carrera de Control",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "Caracas, Distrito Capital",
      description:
        "Evento de prueba para la suite E2E del control de cupos: contar aprobadas y pendientes para evitar sobreventas, liberar cupo al rechazar/eliminar, interruptor manual de cupos agotados e imagen de aviso configurable.",
      distance: "10K",
      price: 0,
      priceBs: 0,
      currency: "USD",
      maxParticipants: 2,
      published: true,
      status: "upcoming",
      hasShirt: true,
      hasShirtOption: "NONE",
      ageCalcMode: "calendar_year",
      soldOutManual: false,
      soldOutImage: "",
    },
  });

  await prisma.eventDistance.createMany({
    data: [
      { eventId: ev.id, label: "10K", distanceKm: 10, price: 0, maxParticipants: 1, active: true, sortOrder: 0 },
      { eventId: ev.id, label: "21K", distanceKm: 21, price: 0, maxParticipants: 0, active: true, sortOrder: 1 },
    ],
  });

  await prisma.category.create({
    data: {
      eventId: ev.id,
      name: "General 20-49",
      gender: "MIXTO",
      minAge: 20,
      maxAge: 49,
      price: 0,
      sortOrder: 0,
    },
  });

  console.log(`SEED OK evento=${ev.id} slug=${SLUG} cupos=2 distancias=10K(1)/21K(∞)`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("SEED FAIL:", err);
    process.exit(1);
  });
