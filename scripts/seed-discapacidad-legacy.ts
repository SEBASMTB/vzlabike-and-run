/**
 * Semilla E2E — FIX CASILLA «PERSONA CON DISCAPACIDAD» (Divina Pastora).
 *
 * Replica EXACTAMENTE la estructura de producción:
 *  - Evento A (DP legacy): pestaña CARRERA 10K con discapacidadEnabled=true y
 *    las filas «15 - 99 SILLA» M/F creadas a mano SIN el marcador
 *    isDiscapacidad (el bug real) + «15 - 99 CAMINATA» + rangos por edad
 *    (15-18 … 65+) con género M/F. Tramos de dorsales configurados en las
 *    filas clave (65+ M = 950-959, SILLA M = 900-909, SILLA F = 910-919) para
 *    probar que el fix NO toca los rangos ya configurados.
 *  - Evento B (SS flag): pestaña 10K con «SILLA DE RUEDAS M/F» SÍ marcadas
 *    (comportamiento San Sebastián, regresa exacto).
 *
 *   npx tsx scripts/seed-discapacidad-legacy.ts
 */
import { getDb } from "../src/lib/db";
import { createUserToken, USER_COOKIE, hashPassword } from "../src/lib/user-auth";

async function main() {
  const prisma = await getDb();

  for (const slug of ["prueba-dp-legacy-silla", "prueba-ss-flag-silla"]) {
    await prisma.registration.deleteMany({ where: { event: { slug } } });
    await prisma.category.deleteMany({ where: { event: { slug } } });
    await prisma.eventDistance.deleteMany({ where: { event: { slug } } });
    await prisma.event.deleteMany({ where: { slug } });
  }

  // ── Evento A: gemelo de 2DA EDICION DIVINA PASTORA MANGOCENTER ──
  const dp = await prisma.event.create({
    data: {
      title: "PRUEBA DP LEGACY SILLA",
      slug: "prueba-dp-legacy-silla",
      sportType: "running",
      date: new Date("2027-01-24T12:00:00Z"),
      location: "BARQUISIMETO EDO. LARA",
      distance: "10K , 5K",
      price: 30,
      maxParticipants: 600,
      hasShirtOption: "NONE",
      hasShirt: false,
      paymentAccounts: JSON.stringify([
        { method: "efectivo", label: "Efectivo en caja", notas: "Pagar en el local" },
      ]),
    },
  });
  const d10k = await prisma.eventDistance.create({
    data: {
      eventId: dp.id,
      label: "CARRERA 10K",
      distanceKm: 10,
      price: 30,
      sortOrder: 0,
      active: true,
      discapacidadEnabled: true, // toggle activo (como en producción)
      maxParticipants: 500,
    },
  });
  const d5k = await prisma.eventDistance.create({
    data: {
      eventId: dp.id,
      label: "CAMINATA 5K",
      distanceKm: 5,
      price: 20,
      sortOrder: 1,
      active: true,
      discapacidadEnabled: false,
    },
  });

  // Las 24 filas reales de CARRERA 10K (producción) — SILLA/CAMINATA SIN flag
  const dpCats: Array<{
    name: string; gender: string; minAge: number; maxAge: number;
    price?: number; sortOrder?: number; bibStart?: number; bibEnd?: number;
  }> = [
    { name: "15-18 M ", gender: "M", minAge: 15, maxAge: 18, sortOrder: 0 },
    { name: "15-18 F", gender: "F", minAge: 15, maxAge: 18, sortOrder: 1 },
    { name: "19-29 M", gender: "M", minAge: 19, maxAge: 29, sortOrder: 2 },
    { name: "19-29 F", gender: "F", minAge: 19, maxAge: 29, sortOrder: 3 },
    { name: "30-34 M", gender: "M", minAge: 30, maxAge: 34, sortOrder: 4 },
    { name: "30-34 F", gender: "F", minAge: 30, maxAge: 34, sortOrder: 5 },
    { name: "35-39 M", gender: "M", minAge: 35, maxAge: 39, sortOrder: 6 },
    { name: "35-39 F", gender: "F", minAge: 35, maxAge: 39, sortOrder: 7 },
    { name: "40-44 M", gender: "M", minAge: 40, maxAge: 44, sortOrder: 8 },
    { name: "40-44 F", gender: "F", minAge: 40, maxAge: 44, sortOrder: 9 },
    { name: "45-49 M", gender: "M", minAge: 45, maxAge: 49, sortOrder: 10 },
    { name: "45-49 F", gender: "F", minAge: 45, maxAge: 49, sortOrder: 11 },
    { name: "50-54 M", gender: "M", minAge: 50, maxAge: 54, sortOrder: 12 },
    { name: "50-54 F", gender: "F", minAge: 50, maxAge: 54, sortOrder: 13 },
    { name: "55-59 M", gender: "M", minAge: 55, maxAge: 59, sortOrder: 14 },
    { name: "55-59 F", gender: "F", minAge: 55, maxAge: 59, sortOrder: 15 },
    { name: "60-64M", gender: "M", minAge: 60, maxAge: 64, sortOrder: 16 },
    { name: "60-64 F", gender: "F", minAge: 60, maxAge: 64, sortOrder: 17 },
    { name: "65+ M", gender: "M", minAge: 65, maxAge: 99, sortOrder: 18, bibStart: 950, bibEnd: 959 },
    { name: "65+ F", gender: "F", minAge: 65, maxAge: 99, sortOrder: 19 },
    // Las filas del bug: creadas a mano, SIN isDiscapacidad
    { name: "15 - 99 SILLA", gender: "M", minAge: 15, maxAge: 99, sortOrder: 20, bibStart: 900, bibEnd: 909 },
    { name: "15 - 99 SILLA ", gender: "F", minAge: 15, maxAge: 99, sortOrder: 21, bibStart: 910, bibEnd: 919 },
    { name: "15 - 99 CAMINATA", gender: "M", minAge: 15, maxAge: 99, sortOrder: 22 },
    { name: "15 - 99 CAMINATA (copia)", gender: "F", minAge: 15, maxAge: 99, sortOrder: 23 },
  ];
  await prisma.category.createMany({
    data: dpCats.map((c) => ({
      eventId: dp.id,
      name: c.name,
      gender: c.gender,
      minAge: c.minAge,
      maxAge: c.maxAge,
      price: c.price ?? 30,
      distanceId: d10k.id,
      sortOrder: c.sortOrder ?? 0,
      bibStart: c.bibStart ?? null,
      bibEnd: c.bibEnd ?? null,
      // isDiscapacidad ABSENT = false → el bug exacto de producción
    })),
  });
  await prisma.category.create({
    data: { eventId: dp.id, name: "CAMINATA UNICA", gender: "MIXTO", minAge: 15, maxAge: 99, price: 20, distanceId: d5k.id, sortOrder: 0 },
  });

  // ── Evento B: gemelo de San Sebastián (filas SÍ marcadas) ──
  const ss = await prisma.event.create({
    data: {
      title: "PRUEBA SS FLAG SILLA",
      slug: "prueba-ss-flag-silla",
      sportType: "running",
      date: new Date("2027-08-08T12:00:00Z"),
      location: "SAN CRISTOBAL",
      distance: "6K, 10K, 21K",
      price: 25,
      maxParticipants: 600,
      hasShirtOption: "NONE",
      hasShirt: false,
      paymentAccounts: JSON.stringify([
        { method: "efectivo", label: "Efectivo en caja", notas: "Pagar en el local" },
      ]),
    },
  });
  const ss10k = await prisma.eventDistance.create({
    data: {
      eventId: ss.id,
      label: "10K",
      distanceKm: 10,
      price: 25,
      sortOrder: 0,
      active: true,
      discapacidadEnabled: true,
      maxParticipants: 500,
    },
  });
  await prisma.category.createMany({
    data: [
      { eventId: ss.id, name: "JUVENIL (15-18) M", gender: "M", minAge: 15, maxAge: 18, price: 25, distanceId: ss10k.id, sortOrder: 0 },
      { eventId: ss.id, name: "JUVENIL  (15-18) F", gender: "F", minAge: 15, maxAge: 18, price: 25, distanceId: ss10k.id, sortOrder: 1 },
      { eventId: ss.id, name: "LIBRE (19-39) M", gender: "M", minAge: 19, maxAge: 39, price: 25, distanceId: ss10k.id, sortOrder: 2 },
      { eventId: ss.id, name: "LIBRE (19-39) F", gender: "F", minAge: 19, maxAge: 39, price: 25, distanceId: ss10k.id, sortOrder: 3 },
      { eventId: ss.id, name: "MASTER D (55-99) M", gender: "M", minAge: 55, maxAge: 99, price: 25, distanceId: ss10k.id, sortOrder: 4, bibStart: 700, bibEnd: 709 },
      { eventId: ss.id, name: "MASTER D (55-99) F", gender: "F", minAge: 55, maxAge: 99, price: 25, distanceId: ss10k.id, sortOrder: 5 },
      { eventId: ss.id, name: "SILLA DE RUEDAS M", gender: "M", minAge: 15, maxAge: 99, price: 25, distanceId: ss10k.id, sortOrder: 6, isDiscapacidad: true, bibStart: 800, bibEnd: 809 },
      { eventId: ss.id, name: "SILLA DE RUEDAS F", gender: "F", minAge: 15, maxAge: 99, price: 25, distanceId: ss10k.id, sortOrder: 7, isDiscapacidad: true, bibStart: 810, bibEnd: 819 },
    ],
  });

  console.log("SEEDED dp=prueba-dp-legacy-silla ss=prueba-ss-flag-silla");

  const email = "e2e-disc-legacy@vbr-test.local";
  await prisma.user.deleteMany({ where: { email } });
  const user = await prisma.user.create({
    data: { email, passwordHash: hashPassword("prueba123"), nombre: "Prueba Discapacidad Legacy" },
  });
  console.log("USER_COOKIE", `${USER_COOKIE}=${createUserToken(user.id)}`);
}

main().then(() => process.exit(0));
