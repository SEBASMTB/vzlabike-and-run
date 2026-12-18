/**
 * Seed E2E "Reglamento de la ficha": 4 eventos running publicados que cubren
 * TODOS los escenarios de la sección Reglamento:
 *   - e2e-reg-sin    → SIN reglamento (rules vacío, rulesFile null) → la
 *                      sección NO debe existir en el HTML (ni título, ni
 *                      marco, ni espacio en blanco)
 *   - e2e-reg-texto  → SOLO texto authored (rules) → sección con el texto
 *                      del organizador y SIN botón de descarga
 *   - e2e-reg-pdf    → SOLO archivo subido (rulesFile) → sección con el
 *                      botón de descarga y SIN marco vacío
 *   - e2e-reg-ambos  → texto + archivo → texto del organizador + botón
 * Limpieza: scripts/cleanup-reglamentos.ts borra TODO al final.
 */
import { getDb } from "../src/lib/db";

const FUT_MS = 1898078400000; // 2030-03-15T12:00:00Z aprox

const EVENTOS = [
  { id: "e2e-reg-sin-id", slug: "e2e-reg-sin", titulo: "E2E REGLAMENTO SIN", rules: "", rulesFile: "" },
  { id: "e2e-reg-texto-id", slug: "e2e-reg-texto", titulo: "E2E REGLAMENTO TEXTO", rules: "REGLA 1: El participante debe recoger su kit el día anterior con cédula vigente.\nREGLA 2: El chip va atado al zapato derecho y se devuelve en meta.\nREGLA 3: La hora límite de la prueba es 3 horas desde el disparo de salida.", rulesFile: "" },
  { id: "e2e-reg-pdf-id", slug: "e2e-reg-pdf", titulo: "E2E REGLAMENTO PDF", rules: "", rulesFile: "/uploads/reglamentos/reglamento-e2e.pdf" },
  { id: "e2e-reg-ambos-id", slug: "e2e-reg-ambos", titulo: "E2E REGLAMENTO AMBOS", rules: "REGLA 1: Prohibido el uso de audífonos durante la competencia.\nREGLA 2: El organizador puede modificar el recorrido por seguridad.", rulesFile: "/uploads/reglamentos/reglamento-e2e.pdf" },
];

async function main() {
  const prisma = await getDb();
  const slugs = EVENTOS.map((e) => e.slug);

  // ── Limpieza de corridas previas ──
  const old = await prisma.event.findMany({ where: { slug: { in: slugs } }, select: { id: true } });
  const ids = old.map((e) => e.id);
  if (ids.length > 0) {
    await prisma.registration.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.eventDistance.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.category.deleteMany({ where: { eventId: { in: ids } } });
    await prisma.event.deleteMany({ where: { id: { in: ids } } });
  }

  for (const e of EVENTOS) {
    await prisma.event.create({
      data: {
        id: e.id,
        slug: e.slug,
        title: e.titulo,
        sportType: "running",
        date: new Date(FUT_MS),
        location: "Caracas, Venezuela",
        description: `E2E escenario de reglamento: ${e.titulo}`,
        distance: "10K",
        price: 10,
        priceBs: 0,
        currency: "USD",
        maxParticipants: 200,
        published: true,
        status: "upcoming",
        hasShirt: false,
        hasShirtOption: "NONE",
        ageCalcMode: "calendar_year",
        rules: e.rules,
        rulesFile: e.rulesFile || "",
      },
    });
  }

  console.log(JSON.stringify({ ok: true, slugs }));
  process.exit(0);
}

main().catch((e) => {
  console.error("SEED FAIL:", e.message);
  process.exit(1);
});
