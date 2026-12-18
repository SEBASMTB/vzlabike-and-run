/**
 * Limpieza E2E "Tipo de documento + Estado según país": borra TODOS los
 * registros de prueba (cuentas e2e-doc-*, históricos, runners creados por
 * los POST de registro del test) y deja la BD como estaba.
 */
import { getDb } from "../src/lib/db";

const EMAILS_HIST = [
  "e2e-doc-hist-v@vbr-test.local",
  "e2e-doc-hist-e@vbr-test.local",
  "e2e-doc-hist-p@vbr-test.local",
  "e2e-doc-hist-punt@vbr-test.local",
];

// Correos de cuentas creadas por los POST /api/auth/registrarse del E2E
const EMAILS_CUENTAS = [
  "e2e-doc-reg-p@vbr-test.local",
  "e2e-doc-reg-e@vbr-test.local",
  "e2e-doc-reg-dup@vbr-test.local",
  "e2e-doc-reg-old@vbr-test.local",
];

async function main() {
  const prisma = await getDb();

  // Cuentas de registro creadas por el test
  const regUsers = await prisma.user.findMany({
    where: { email: { in: EMAILS_CUENTAS } },
    select: { id: true, runnerId: true },
  });

  // Cualquier cuenta/histórico e2e-doc-* restante
  const anyUsers = await prisma.user.findMany({
    where: { email: { contains: "e2e-doc-" } },
    select: { id: true, runnerId: true },
  });

  const runnerIds = [...regUsers, ...anyUsers]
    .map((u) => u.runnerId)
    .filter((v): v is string => Boolean(v));

  const histRunners = await prisma.runner.findMany({
    where: { email: { in: EMAILS_HIST } },
    select: { id: true },
  });

  // Runners que pudieron quedar con los documentos de prueba del test
  // (p. ej. creados por PATCH banner sin correo e2e)
  const docRunners = await prisma.runner.findMany({
    where: {
      OR: [
        { cedula: { contains: "XY987654" } },
        { cedula: { contains: "E987654" } },
        { cedula: { contains: "V-987654" } },
        { cedula: { contains: "9876543" } },
        { cedula: { contains: "AB123456" } },
        { cedula: { contains: "14.987.654" } },
        { cedula: { contains: "12.345.678" } },
        { cedula: { contains: "EF123456" } },
        { cedula: { contains: "P99887766" } },
        { cedula: { contains: "E1122334455" } },
      ],
    },
    select: { id: true },
  });

  const allRunnerIds = [
    ...new Set([
      ...runnerIds,
      ...histRunners.map((r) => r.id),
      ...docRunners.map((r) => r.id),
    ]),
  ];

  const userIds = [...new Set([...regUsers, ...anyUsers].map((u) => u.id))];

  if (userIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
  if (allRunnerIds.length > 0) {
    await prisma.registration.deleteMany({ where: { runnerId: { in: allRunnerIds } } });
    await prisma.runner.deleteMany({ where: { id: { in: allRunnerIds } } });
  }

  // Verificación: nada residual
  const leftUsers = await prisma.user.count({
    where: { email: { contains: "e2e-doc-" } },
  });
  const leftRunners = await prisma.runner.count({
    where: {
      OR: [
        { email: { in: EMAILS_HIST } },
        { email: { contains: "e2e-doc-" } },
        { cedula: { contains: "9876543" } },
        { cedula: { contains: "AB123456" } },
        { cedula: { contains: "XY987654" } },
      ],
    },
  });

  console.log(
    JSON.stringify({
      ok: true,
      usuariosBorrados: userIds.length,
      runnersBorrados: allRunnerIds.length,
      residuales: { users: leftUsers, runners: leftRunners },
    })
  );
  process.exit(0);
}

main().catch((e) => {
  console.error("CLEANUP FAIL:", e.message);
  process.exit(1);
});
