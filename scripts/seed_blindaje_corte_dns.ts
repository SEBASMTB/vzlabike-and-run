/**
 * Seed E2E "Blindaje corte DNS": evento de prueba con categoría con lote,
 * inscripciones (1 aprobada con dorsal + 1 pendiente) y un lote importado
 * aplicado — para probar respaldos, auditoría, notificationCounts y la
 * exportación RACE RESULT 14.
 *
 *   Event:  slug e2e-blindaje-corte-dns · price 0 · maxParticipants 300
 *   Cat:    "Blindaje General 20-49" bibStart 500 bibEnd 599
 *   Regs:   1 APPROVED con dorsal 500 (María Prueba)
 *           1 PENDING sin dorsal (Juan Prueba)
 *   Lote:   ImportBatch APPLIED con 1 inscripción "Importado Prueba"
 *   User:   blindaje.prueba@correo.local (para el CSV usuarios)
 *
 * Limpieza: scripts/cleanup_blindaje_corte_dns.ts
 */
import { getDb } from "../src/lib/db";

const SLUG = "e2e-blindaje-corte-dns";
const FUT_MS = 1898078400000; // 2030-03-15T12:00:00Z aprox

async function main() {
  const db = await getDb();

  // ── Limpieza de corridas previas ──
  const old = await db.event.findMany({ where: { slug: SLUG }, select: { id: true } });
  const ids = old.map((e) => e.id);
  if (ids.length > 0) {
    await db.registration.deleteMany({ where: { eventId: { in: ids } } });
    await db.importBatch.deleteMany({ where: { eventId: { in: ids } } });
    await db.category.deleteMany({ where: { eventId: { in: ids } } });
    await db.event.deleteMany({ where: { id: { in: ids } } });
  }
  await db.auditLog.deleteMany({
    where: { event: { slug: SLUG } },
  });
  await db.auditLog.deleteMany({
    where: { action: { in: ["dorsal_manual", "estado_inscripcion", "lote_revertido", "categoria_editada"] }, eventId: null },
  });
  await db.user.deleteMany({ where: { email: "blindaje.prueba@correo.local" } });

  const ev = await db.event.create({
    data: {
      slug: SLUG,
      title: "E2E Blindaje Corte DNS — Carrera de Control",
      sportType: "running",
      date: new Date(FUT_MS),
      location: "Caracas, Distrito Capital",
      description: "Evento de prueba para respaldos, auditoría, conteos de correo y exportación RACE RESULT 14.",
      distance: "10K",
      price: 0,
      status: "upcoming",
      maxParticipants: 300,
      ageCalcMode: "event_day",
    },
  });

  const cat = await db.category.create({
    data: {
      eventId: ev.id,
      name: "Blindaje General 20-49",
      minAge: 20,
      maxAge: 49,
      gender: "MIXTO",
      bibStart: 500,
      bibEnd: 599,
    },
  });

  await db.registration.create({
    data: {
      eventId: ev.id,
      firstName: "María",
      lastName: "Prueba Aprobada",
      email: "maria.blindaje@correo.local",
      phone: "04121111111",
      idNumber: "30000001",
      gender: "F",
      dateOfBirth: "1992-05-10",
      status: "APPROVED",
      categoryId: cat.id,
      bibNumber: 500,
      bibBoxLabel: "Caja 500–599",
      distanceLabel: "CARRERA 10K",
      paymentMethod: "movil",
      paymentRef: "BLINDAJE001",
      notificationStatus: "ENVIADO",
    },
  });

  const pending = await db.registration.create({
    data: {
      eventId: ev.id,
      firstName: "Juan",
      lastName: "Prueba Pendiente",
      email: "juan.blindaje@correo.local",
      phone: "04122222222",
      idNumber: "30000002",
      gender: "M",
      dateOfBirth: "1990-03-15",
      status: "PENDING",
      categoryId: cat.id,
      distanceLabel: "CARRERA 10K",
      paymentMethod: "transferencia",
      paymentRef: "BLINDAJE002",
      notificationStatus: "ERROR",
      notificationError: "Resend no configurado (prueba)",
    },
  });

  const batch = await db.importBatch.create({
    data: {
      eventId: ev.id,
      filename: "data-prueba-blindaje.csv",
      totalRows: 1,
      insertedRows: 1,
      status: "APPLIED",
    },
  });
  await db.registration.create({
    data: {
      eventId: ev.id,
      firstName: "Importado",
      lastName: "Prueba Lote",
      email: "importado.blindaje@correo.local",
      phone: "04123333333",
      idNumber: "30000003",
      gender: "M",
      dateOfBirth: "1985-07-20",
      status: "APPROVED",
      categoryId: cat.id,
      bibNumber: 501,
      bibBoxLabel: "Caja 500–599",
      importBatchId: batch.id,
      notificationStatus: "PENDIENTE",
    },
  });

  await db.user.create({
    data: {
      email: "blindaje.prueba@correo.local",
      passwordHash: "x:y",
      nombre: "Blindaje Prueba",
    },
  });

  console.log(JSON.stringify({ eventId: ev.id, categoryId: cat.id, pendingId: pending.id, batchId: batch.id }));
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("FALLO SEED:", err);
    process.exit(1);
  });
