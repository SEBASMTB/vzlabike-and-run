/**
 * Setup de datos para la verificación visual del admin (evento con
 * distancias libres 1 Milla / 2K / 50K Ultra + categorías por pestaña).
 */
import { rmSync } from "node:fs";
import { execSync } from "node:child_process";

const DB = "/tmp/vzlabike.db";
process.env.DATABASE_URL = `file:${DB}`;
rmSync(DB, { force: true });
rmSync(`${DB}-journal`, { force: true });
execSync("bunx prisma db push --skip-generate", { stdio: "pipe", env: process.env });

async function main() {
  const { PrismaClient } = await import("@prisma/client");
  const prisma = new PrismaClient({ datasources: { db: { url: `file:${DB}` } } } as never);
  const ev = await prisma.event.create({
    data: {
      title: "VISUAL CHECK DISTANCIAS LIBRES",
      slug: "visual-free-dist",
      sportType: "running",
      date: new Date("2027-03-15T16:00:00.000Z"),
      location: "Valencia",
      distance: "",
      price: 10,
      maxParticipants: 300,
      status: "upcoming",
      bibBoxSize: 100,
    },
  });
  const d1 = await prisma.eventDistance.create({ data: { eventId: ev.id, label: "1 Milla", distanceKm: null, isRecreativa: false, maxParticipants: 50, price: 8, priceBs: 0, currency: "", sortOrder: 0, active: true } });
  const d2 = await prisma.eventDistance.create({ data: { eventId: ev.id, label: "2K", distanceKm: 2, isRecreativa: false, maxParticipants: 100, price: 5, priceBs: 0, currency: "", sortOrder: 1, active: true } });
  const d3 = await prisma.eventDistance.create({ data: { eventId: ev.id, label: "50K Ultra", distanceKm: 50, isRecreativa: false, maxParticipants: 0, price: 30, priceBs: 0, currency: "", sortOrder: 2, active: true } });
  await prisma.category.createMany({
    data: [
      { eventId: ev.id, name: "MILLA GENERAL", minAge: 16, maxAge: 99, gender: "MIXTO", price: 8, distanceId: d1.id, sortOrder: 0 },
      { eventId: ev.id, name: "INFANTIL 7-12", minAge: 7, maxAge: 12, gender: "MIXTO", price: 5, distanceId: d2.id, sortOrder: 0 },
      { eventId: ev.id, name: "ELITE 18-39", minAge: 18, maxAge: 39, gender: "M", price: 30, distanceId: d3.id, sortOrder: 0 },
      { eventId: ev.id, name: "MASTER 40+", minAge: 40, maxAge: 99, gender: "F", price: 30, distanceId: d3.id, sortOrder: 1 },
    ],
  });
  console.log(ev.id);
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
