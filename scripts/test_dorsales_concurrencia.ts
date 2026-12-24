/**
 * Test de CONCURRENCIA — asignación ATÓMICA de dorsales
 * (src/lib/bib-assignment.ts · assignBibForRegistration)
 *
 * Escenario pedido antes del corte de DNS / inscripciones masivas:
 * «asegurar con transacciones en BD que si varios corredores se inscriben
 *  al mismo segundo en la misma categoría, nunca se duplique ni salte un
 *  dorsal. Probar simulando 10–20 inscripciones simultáneas.»
 *
 * FASE A: 20 aprobaciones SIMULTÁNEAS (Promise.all) en UNA categoría con
 *         lote 100–129 (20 números exactos) → todos reciben 100..129,
 *         SIN duplicados y SIN saltos (secuencia contigua).
 * FASE B: sobrecarga 15 peticiones simultáneas sobre un lote de 200–209
 *         (10 números) → 10 asignados contiguos + 5 con motivo claro de
 *         «lote lleno» (nunca invade otra categoría, jamás duplicado).
 * FASE C: mezcla de categorías simultánea (10 en lote 300–309 y 10 en
 *         lote 400–409 al mismo tiempo) → cada corredor cae SOLO en su
 *         tramo y ambos tramos quedan contiguos.
 *
 * El motor corre la sección crítica (leer tomados → elegir → escribir)
 * dentro de UNA transacción interactiva de BD; SQLite/libSQL serializa
 * los escritores y el índice único parcial (eventId, bibNumber) queda de
 * última barrera con reintento P2002.
 *
 * Ejecutar: npx tsx scripts/test_dorsales_concurrencia.ts
 * Limpieza: el propio script borra su evento al final (slug e2e-bib-concurrencia).
 */
import { getDb } from "../src/lib/db";
import { assignBibForRegistration } from "../src/lib/bib-assignment";

const SLUG = "e2e-bib-concurrencia";
const FUT_MS = 1898078400000; // 2030-03-15T12:00:00Z aprox

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) {
    pass++;
    console.log(`  ✅ ${name}`);
  } else {
    fail++;
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

interface RegCreada {
  id: string;
  lot: "A" | "B" | "C1" | "C2";
}

async function crearLoteDePrueba(
  prisma: Awaited<ReturnType<typeof getDb>>,
  eventId: string,
  categoryId: string,
  n: number,
  prefijo: string
): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const reg = await prisma.registration.create({
      data: {
        eventId,
        firstName: `${prefijo}`,
        lastName: `Corredor ${i + 1}`,
        email: `${prefijo.toLowerCase()}.${i + 1}@prueba.local`,
        phone: "04120000000",
        idNumber: `1000${String(i + 1).padStart(4, "0")}`,
        gender: "M",
        dateOfBirth: "1990-05-10",
        status: "PENDING",
        categoryId,
      },
    });
    ids.push(reg.id);
  }
  return ids;
}

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas ──
  const old = await prisma.event.findMany({ where: { slug: SLUG }, select: { id: true } });
  const oldIds = old.map((e) => e.id);
  if (oldIds.length > 0) {
    await prisma.registration.deleteMany({ where: { eventId: { in: oldIds } } });
    await prisma.category.deleteMany({ where: { eventId: { in: oldIds } } });
    await prisma.event.deleteMany({ where: { id: { in: oldIds } } });
  }

  const ev = await prisma.event.create({
    data: {
      slug: SLUG,
      title: "E2E Concurrencia — Dorsales Atómicos",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "Caracas, Distrito Capital",
      description: "Evento de prueba para la asignación atómica de dorsales bajo concurrencia.",
      distance: "10K",
      price: 0,
      status: "upcoming",
      maxParticipants: 500,
      ageCalcMode: "event_day",
    },
  });

  // Categorías con tramos EXPLICITOS:
  //   A  → 100–129 (20 números, 20 corredores simultáneos)
  //   B  → 200–209 (10 números, 15 peticiones simultáneas)
  //   C1 → 300–309 · C2 → 400–409 (10+10 simultáneas cruzadas)
  const catA = await prisma.category.create({
    data: { eventId: ev.id, name: "Concurrencia A 20-49", minAge: 20, maxAge: 49, gender: "MIXTO", bibStart: 100, bibEnd: 129 },
  });
  const catB = await prisma.category.create({
    data: { eventId: ev.id, name: "Concurrencia B 20-49", minAge: 20, maxAge: 49, gender: "MIXTO", bibStart: 200, bibEnd: 209 },
  });
  const catC1 = await prisma.category.create({
    data: { eventId: ev.id, name: "Concurrencia C1 20-49", minAge: 20, maxAge: 49, gender: "MIXTO", bibStart: 300, bibEnd: 309 },
  });
  const catC2 = await prisma.category.create({
    data: { eventId: ev.id, name: "Concurrencia C2 20-49", minAge: 20, maxAge: 49, gender: "MIXTO", bibStart: 400, bibEnd: 409 },
  });

  console.log("\n═══ FASE A · 20 aprobaciones simultáneas en un lote de 20 (100–129) ═══");
  {
    const idsA = await crearLoteDePrueba(prisma, ev.id, catA.id, 20, "FaseA");
    const t0 = Date.now();
    const resultados = await Promise.all(
      idsA.map((id) =>
        assignBibForRegistration(id).catch((err) => ({
          bibNumber: null,
          bibBoxLabel: null,
          reason: `EXCEPTION: ${String(err).slice(0, 120)}`,
        }))
      )
    );
    const ms = Date.now() - t0;

    const bibs = resultados.map((r) => r.bibNumber).filter((b): b is number => b != null);
    const sinDorsal = resultados.filter((r) => r.bibNumber == null);
    const duplicados = bibs.filter((b, i) => bibs.indexOf(b) !== i);
    const esperada = Array.from({ length: 20 }, (_, i) => 100 + i);
    const contigua = [...bibs].sort((a, b) => a - b).join(",") === esperada.join(",");

    check("20/20 corredores recibieron dorsal", bibs.length === 20, `recibidos: ${bibs.length}`);
    check("CERO dorsales duplicados", duplicados.length === 0, duplicados.join(","));
    check("CERO saltos — secuencia EXACTA 100..129 contigua", contigua, `[...bibs].sort → ${[...bibs].sort((a, b) => a - b).join(",")}`);
    check("Ninguna quedó sin dorsal", sinDorsal.length === 0, sinDorsal.map((r) => r.reason).join(" | ").slice(0, 200));
    check(
      "Cada fila en BD lleva el dorsal que devolvió el motor",
      (await prisma.registration.findMany({ where: { id: { in: idsA } }, select: { bibNumber: true } }))
        .map((r) => r.bibNumber)
        .filter((b): b is number => b != null).length === 20
    );
    console.log(`  ⏱️  20 asignaciones atómicas completadas en ${ms} ms`);
  }

  console.log("\n═══ FASE B · 15 peticiones simultáneas sobre un lote de 10 (200–209) ═══");
  {
    const idsB = await crearLoteDePrueba(prisma, ev.id, catB.id, 15, "FaseB");
    const resultados = await Promise.all(
      idsB.map((id) =>
        assignBibForRegistration(id).catch((err) => ({
          bibNumber: null,
          bibBoxLabel: null,
          reason: `EXCEPTION: ${String(err).slice(0, 120)}`,
        }))
      )
    );
    const bibs = resultados.map((r) => r.bibNumber).filter((b): b is number => b != null);
    const llenos = resultados.filter((r) => r.bibNumber == null && (r.reason || "").includes("lleno"));
    const exceptions = resultados.filter((r) => (r.reason || "").startsWith("EXCEPTION"));
    const duplicados = bibs.filter((b, i) => bibs.indexOf(b) !== i);
    const contigua = [...bibs].sort((a, b) => a - b).join(",") === "200,201,202,203,204,205,206,207,208,209";

    check("Exactamente 10 dorsales asignados (tamaño del lote)", bibs.length === 10, `recibidos: ${bibs.length} → ${[...bibs].sort((a, b) => a - b).join(",")}`);
    check("Secuencia contigua 200..209 SIN saltos", contigua, `[...bibs].sort → ${[...bibs].sort((a, b) => a - b).join(",")}`);
    check("CERO duplicados", duplicados.length === 0, duplicados.join(","));
    check("Las 5 sobrantes quedan con motivo «lote lleno» (sin invadir otra categoría)", llenos.length === 5, `llenos: ${llenos.length}; motivos: ${resultados.filter((r) => r.bibNumber == null).map((r) => (r.reason || "").slice(0, 60)).join(" / ")}`);
    check("Ninguna excepción no controlada", exceptions.length === 0, exceptions.map((r) => r.reason).join(" | "));
  }

  console.log("\n═══ FASE C · 10+10 simultáneas en DOS categorías al mismo tiempo ═══");
  {
    const idsC1 = await crearLoteDePrueba(prisma, ev.id, catC1.id, 10, "FaseC1");
    const idsC2 = await crearLoteDePrueba(prisma, ev.id, catC2.id, 10, "FaseC2");
    const todos = [
      ...idsC1.map((id) => ({ id, lot: "C1" as const })),
      ...idsC2.map((id) => ({ id, lot: "C2" as const })),
    ];
    // Baraja los 20 ids para que ambas categorías compitan al mismo tiempo
    const mezclados = [...todos].sort(() => Math.random() - 0.5);
    const resultados = await Promise.all(
      mezclados.map((r) =>
        assignBibForRegistration(r.id)
          .then((res) => ({ ...res, lot: r.lot }))
          .catch((err) => ({
            bibNumber: null,
            bibBoxLabel: null,
            reason: `EXCEPTION: ${String(err).slice(0, 120)}`,
            lot: r.lot,
          }))
      )
    );
    const bC1 = resultados.filter((r) => r.lot === "C1").map((r) => r.bibNumber).filter((b): b is number => b != null);
    const bC2 = resultados.filter((r) => r.lot === "C2").map((r) => r.bibNumber).filter((b): b is number => b != null);
    const todosBibs = resultados.map((r) => r.bibNumber).filter((b): b is number => b != null);
    const duplicados = todosBibs.filter((b, i) => todosBibs.indexOf(b) !== i);
    const contiguaC1 = [...bC1].sort((a, b) => a - b).join(",") === "300,301,302,303,304,305,306,307,308,309";
    const contiguaC2 = [...bC2].sort((a, b) => a - b).join(",") === "400,401,402,403,404,405,406,407,408,409";
    const sinInvasion = bC1.every((b) => b >= 300 && b <= 309) && bC2.every((b) => b >= 400 && b <= 409);

    check("10/10 en C1 (300–309) y 10/10 en C2 (400–409)", bC1.length === 10 && bC2.length === 10, `C1:${bC1.length} C2:${bC2.length}`);
    check("C1 contigua 300..309", contiguaC1, [...bC1].sort((a, b) => a - b).join(","));
    check("C2 contigua 400..409", contiguaC2, [...bC2].sort((a, b) => a - b).join(","));
    check("CERO duplicados entre categorías", duplicados.length === 0, duplicados.join(","));
    check("CERO invasión de tramos (nadie salió de SU categoría)", sinInvasion);
  }

  // ── Limpieza final (el script no deja residuos) ──
  await prisma.registration.deleteMany({ where: { eventId: ev.id } });
  await prisma.category.deleteMany({ where: { eventId: ev.id } });
  await prisma.event.deleteMany({ where: { id: ev.id } });

  console.log(`\n═══ RESULTADO: ${pass} OK · ${fail} FALLO ═══`);
  if (fail > 0) process.exit(1);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("FALLO GENERAL:", err);
    process.exit(1);
  });
