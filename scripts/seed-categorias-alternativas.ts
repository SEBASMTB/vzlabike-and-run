/**
 * Seed E2E — CATEGORÍAS ALTERNATIVAS MTB/CICLISMO
 * (La Ruta de la Campaña Admirable · vzlabikeandrun.com)
 *
 * Siembra (BD local):
 *   1. Evento MTB «e2e-categorias-alternativas» con la estructura REAL de
 *      categorías del evento: Varones por edad (15-18 … 60+), Damas
 *      Sport (15-29) / Máster A (30-39) / Máster (40+), Recreativo (25+),
 *      100 Kilos, E-Bike y Organismos de Seguridad del Estado — cada una
 *      con su lote Desde–Hasta.
 *   2. Evento RUNNING «e2e-categorias-alt-running» (regresión: el flujo
 *      running NO cambia).
 *
 * Uso:  bun scripts/seed-categorias-alternativas.ts
 * Limpieza: scripts/e2e_categorias_alternativas.py borra TODO al final.
 */
import { createUserToken, hashPassword } from "../src/lib/user-auth";
import { getDb } from "../src/lib/db";

const SLUG_MTB = "e2e-categorias-alternativas";
const SLUG_RUN = "e2e-categorias-alt-running";
const ID_MTB = "e2e-catalt-id-mtb";
const ID_RUN = "e2e-catalt-id-run";
const EMAIL_USER = "e2e-catalt-user@vbr-test.local";
const EMAIL_RUNNER = "e2e-catalt-runner@vbr-test.local";
const CEDULA_USER = "V-26.841.002";

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas ──
  const slugs = [SLUG_MTB, SLUG_RUN];
  const old = await prisma.event.findMany({
    where: { slug: { in: slugs } },
    select: { id: true },
  });
  if (old.length > 0) {
    await prisma.registration.deleteMany({ where: { eventId: { in: old.map((e) => e.id) } } });
    await prisma.category.deleteMany({ where: { eventId: { in: old.map((e) => e.id) } } });
    await prisma.event.deleteMany({ where: { id: { in: old.map((e) => e.id) } } });
  }
  await prisma.user.deleteMany({ where: { email: EMAIL_USER } });
  await prisma.runner.deleteMany({ where: { email: EMAIL_RUNNER } });

  // ── Runner + User (sesión para el API de registro — requireUser) ──
  const runner = await prisma.runner.create({
    data: {
      cedula: CEDULA_USER,
      documentType: "CEDULA",
      nombres: "E2E",
      apellidos: "CatAlt",
      fechaNacimiento: new Date("1997-05-15T00:00:00.000Z"),
      genero: "M",
      email: EMAIL_RUNNER,
      telefono: "+58 412-9998877",
      estado: "Distrito Capital",
      ciudad: "Caracas",
    },
  });
  const user = await prisma.user.create({
    data: {
      email: EMAIL_USER,
      passwordHash: hashPassword("ClaveE2E123"),
      nombre: "E2E CatAlt",
      runnerId: runner.id,
      emailVerified: true,
    },
  });
  const token = createUserToken(user.id);

  // Fecha del evento en el FUTURO (2027): con ageCalcMode calendar_year la
  // edad de competencia = 2027 − año de nacimiento (determinista).
  const FUT = new Date("2027-03-15T08:00:00.000Z");
  const base = {
    sportType: "mtb",
    date: FUT,
    location: "Caracas, Venezuela",
    price: 25,
    priceBs: 0,
    currency: "USD",
    maxParticipants: 1400,
    published: true,
    status: "upcoming",
    featured: false,
    hasShirt: false,
    hasShirtOption: "NONE",
    shirtPrice: null,
    ageCalcMode: "calendar_year",
    notificationEmails: "",
    paymentMethodsEnabled: "",
    shirtSizesEnabled: "",
  };

  await prisma.event.create({
    data: {
      ...base,
      id: ID_MTB,
      slug: SLUG_MTB,
      title: "E2E CATEGORIAS ALTERNATIVAS (MTB)",
      description: "E2E: alternativas compatibles La Ruta de la Campaña Admirable",
      distance: "50K MTB",
    },
  });

  // ── Categorías del evento MTB (estructura real del evento) ──
  const cats = [
    // Varones (Caballeros) por edad — calendario
    { name: "Juvenil Varones (15-18)", gender: "M", minAge: 15, maxAge: 18, bibStart: 100, bibEnd: 129 },
    { name: "Senior Varones (19-29)", gender: "M", minAge: 19, maxAge: 29, bibStart: 130, bibEnd: 179 },
    { name: "Máster A Varones (30-39)", gender: "M", minAge: 30, maxAge: 39, bibStart: 180, bibEnd: 229 },
    { name: "Máster B Varones (40-49)", gender: "M", minAge: 40, maxAge: 49, bibStart: 230, bibEnd: 279 },
    { name: "Máster C Varones (50-59)", gender: "M", minAge: 50, maxAge: 59, bibStart: 280, bibEnd: 319 },
    { name: "Máster D Varones (60+)", gender: "M", minAge: 60, maxAge: 999, bibStart: 320, bibEnd: 349 },
    // Damas por edad: Sport / Máster A / Máster
    { name: "Sport Damas (15-29)", gender: "F", minAge: 15, maxAge: 29, bibStart: 200, bibEnd: 239 },
    { name: "Máster A Damas (30-39)", gender: "F", minAge: 30, maxAge: 39, bibStart: 240, bibEnd: 269 },
    { name: "Máster Damas (40+)", gender: "F", minAge: 40, maxAge: 999, bibStart: 270, bibEnd: 299 },
    // Alternativas (especiales auto-declaradas)
    { name: "Recreativo (25+)", gender: "M", minAge: 25, maxAge: 999, bibStart: 350, bibEnd: 399 },
    { name: "100 Kilos (Libre)", gender: "M", minAge: 15, maxAge: 999, bibStart: 400, bibEnd: 429 },
    { name: "E-Bike (Libre)", gender: "M", minAge: 15, maxAge: 999, bibStart: 430, bibEnd: 459 },
    { name: "Organismos de Seguridad del Estado (Libre)", gender: "", minAge: 18, maxAge: 999, bibStart: 460, bibEnd: 489 },
  ];
  let i = 0;
  for (const c of cats) {
    await prisma.category.create({
      data: {
        eventId: ID_MTB,
        name: c.name,
        gender: c.gender,
        minAge: c.minAge,
        maxAge: c.maxAge,
        price: 25,
        modality: "INDIVIDUAL",
        bibStart: c.bibStart,
        bibEnd: c.bibEnd,
        sortOrder: i++,
      },
    });
  }

  // ── Evento RUNNING de regresión ──
  await prisma.event.create({
    data: {
      ...base,
      id: ID_RUN,
      sportType: "running",
      slug: SLUG_RUN,
      title: "E2E CATEGORIAS ALT — RUNNING",
      description: "E2E: regresión del flujo running (sin alternativas)",
      distance: "10K",
      maxParticipants: 300,
    },
  });
  const runCats = [
    { name: "Libre Varones (20-29)", gender: "M", minAge: 20, maxAge: 29, bibStart: 600, bibEnd: 649 },
    { name: "Libre Damas (20-29)", gender: "F", minAge: 20, maxAge: 29, bibStart: 650, bibEnd: 699 },
  ];
  let j = 0;
  for (const c of runCats) {
    await prisma.category.create({
      data: {
        eventId: ID_RUN,
        name: c.name,
        gender: c.gender,
        minAge: c.minAge,
        maxAge: c.maxAge,
        price: 20,
        modality: "INDIVIDUAL",
        bibStart: c.bibStart,
        bibEnd: c.bibEnd,
        sortOrder: j++,
      },
    });
  }

  const catCount = await prisma.category.count({ where: { eventId: ID_MTB } });
  console.log(
    JSON.stringify({
      ok: true,
      token,
      mtb: { id: ID_MTB, slug: SLUG_MTB, categories: catCount },
      run: { id: ID_RUN, slug: SLUG_RUN },
    })
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
