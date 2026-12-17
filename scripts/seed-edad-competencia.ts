/**
 * Seed E2E "Edad de competencia por Año Calendario" (regla general por evento):
 *   1. Runner + User vinculados (sesión de corredor para los POST)
 *   2. 3 eventos publicados con el MISMO set de categorías (15+ en todas):
 *        - e2e-edad-cal   → ageCalcMode = "calendar_year" (default/regla general)
 *        - e2e-edad-dia   → ageCalcMode = "event_day"     (fecha exacta opcional)
 *        - e2e-edad-sincat→ SIN categorías en BD (fallback estándar — sin bloqueo)
 *   3. Imprime JSON con token de sesión para el test API.
 * Limpieza: scripts/e2e_edad_competencia.py borra TODO al final.
 *
 * Caso estrella (ejemplo del requisito): nacido el 31/12/2015 para un evento
 * del año 2030 → por AÑO CALENDARIO compite con 15 (sí puede inscribirse);
 * por FECHA EXACTA al día de la carrera tiene 14 (bloqueado).
 */
import { createUserToken, hashPassword } from "../src/lib/user-auth";
import { getDb } from "../src/lib/db";

const SLUGS = ["e2e-edad-cal", "e2e-edad-dia", "e2e-edad-sincat"];
const CEDULA = "V-28.876.543";
const EMAIL_USER = "e2e-edad-user@vbr-test.local";
const EMAIL_RUNNER = "e2e-edad-runner@vbr-test.local";

/** Evento base: 15 de marzo de 2030 (para event_day el cumple 31/12/2030
 *  llega DESPUÉS de la carrera → 14 años; para calendar_year el año manda
 *  → 15 años). */
const FUT_MS = 1898078400000; // 2030-03-15T12:00:00Z aprox

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas ──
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

  // ── Runner + User (sesión) ──
  const runner = await prisma.runner.create({
    data: {
      cedula: CEDULA,
      documentType: "CEDULA",
      nombres: "E2E",
      apellidos: "EdadCompetencia",
      fechaNacimiento: new Date("1995-05-10T00:00:00.000Z"),
      genero: "M",
      email: EMAIL_RUNNER,
      telefono: "0414-233.44.55",
      estado: "Distrito Capital",
      ciudad: "Caracas",
    },
  });
  const user = await prisma.user.create({
    data: {
      email: EMAIL_USER,
      passwordHash: hashPassword("ClaveE2E123"),
      nombre: "E2E EdadCompetencia",
      runnerId: runner.id,
    },
  });
  const token = createUserToken(user.id);

  // ── Categorías 15+ (idénticas en los 2 eventos con regla) ──
  const CATS = [
    { name: "Juvenil Varones", gender: "M", minAge: 15, maxAge: 18, price: 10 },
    { name: "Juvenil Damas", gender: "F", minAge: 15, maxAge: 18, price: 10 },
    { name: "Élite Varones", gender: "M", minAge: 19, maxAge: 29, price: 15 },
    { name: "Élite Damas", gender: "F", minAge: 19, maxAge: 29, price: 15 },
    { name: "Master Varones", gender: "M", minAge: 30, maxAge: 99, price: 15 },
    { name: "Master Damas", gender: "F", minAge: 30, maxAge: 99, price: 15 },
    { name: "Libre", gender: "MIXTO", minAge: 15, maxAge: 99, price: 12 },
  ];

  const mkEvent = (id: string, slug: string, title: string, ageCalcMode: string, withCats: boolean) =>
    prisma.event.create({
      data: {
        id,
        slug,
        title,
        sportType: "running",
        date: new Date(FUT_MS),
        location: "Caracas, Venezuela",
        description: `E2E regla de edad: ${title}`,
        distance: "10K",
        price: 10,
        priceBs: 0,
        currency: "USD",
        maxParticipants: 300,
        published: true,
        status: "upcoming",
        hasShirt: false,
        hasShirtOption: "NONE",
        ageCalcMode,
      },
    }).then(async (ev) => {
      if (withCats) {
        await prisma.category.createMany({
          data: CATS.map((c, i) => ({
            eventId: ev.id,
            name: c.name,
            gender: c.gender,
            minAge: c.minAge,
            maxAge: c.maxAge,
            price: c.price,
            sortOrder: i,
          })),
        });
      }
      return ev;
    });

  await mkEvent("e2e-edad-cal-id", "e2e-edad-cal", "CALENDARIO (default)", "calendar_year", true);
  await mkEvent("e2e-edad-dia-id", "e2e-edad-dia", "FECHA EXACTA", "event_day", true);
  await mkEvent("e2e-edad-sincat-id", "e2e-edad-sincat", "SIN CATEGORIAS (fallback)", "calendar_year", false);

  console.log(
    JSON.stringify({
      ok: true,
      token,
      userId: user.id,
      runnerId: runner.id,
      cedula: CEDULA,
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
