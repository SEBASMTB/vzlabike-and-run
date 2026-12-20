/** Auditoría del reglamento en la BD: lista TODOS los eventos con su
 *  campo rules (texto del panel) y rulesFile (PDF subido) para localizar
 *  La Divina Pastora y cualquier evento con reglamento cargado. */
import { getDb } from "../src/lib/db";

async function main() {
  const prisma = await getDb();
  const evs = await prisma.event.findMany({
    select: { id: true, slug: true, title: true, rules: true, rulesFile: true },
    orderBy: { createdAt: "asc" },
  });
  console.log(`TOTAL_EVENTOS=${evs.length}`);
  for (const e of evs) {
    console.log(
      JSON.stringify({
        slug: e.slug,
        title: e.title,
        rulesLen: (e.rules || "").length,
        rulesSnip: (e.rules || "").replace(/\s+/g, " ").slice(0, 90),
        rulesFile: e.rulesFile || null,
      })
    );
  }
  process.exit(0);
}

main().catch((e) => {
  console.error("AUDIT FAIL:", e.message);
  process.exit(1);
});
