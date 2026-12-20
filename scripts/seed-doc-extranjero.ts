/**
 * Seed E2E "Tipo de documento (V/E/Pasaporte) + Estado según país":
 *   1. Runners HISTÓRICOS con los 4 formatos de documento que guarda el
 *      sistema (V con guion, E canónica, pasaporte alfanumérico, cédula
 *      puntuada estilo importación antigua) — para probar la vinculación
 *      tolerante del REGISTRO principal.
 *   2. Usuario COLOMBIANO vinculado (Runner país Colombia / estado
 *      Cundinamarca) con correo+clave — para el test visual de Mi Perfil
 *      (login real por el formulario).
 * Imprime JSON con datos de acceso para el test API y el navegador.
 * Limpieza: scripts/cleanup-doc-extranjero.ts borra TODO al final.
 */
import { createUserToken, hashPassword } from "../src/lib/user-auth";
import { getDb } from "../src/lib/db";

const EMAIL_USER_CO = "e2e-doc-co@vbr-test.local";
const EMAIL_RUNNER_CO = "e2e-doc-co-runner@vbr-test.local";

/** Correos de los HISTÓRICOS (para limpieza por runner.email) */
const EMAILS_HIST = [
  "e2e-doc-hist-v@vbr-test.local",
  "e2e-doc-hist-e@vbr-test.local",
  "e2e-doc-hist-p@vbr-test.local",
  "e2e-doc-hist-punt@vbr-test.local",
];

async function main() {
  const prisma = await getDb();

  // ── Limpieza de corridas previas (cuentas + históricos e2e-doc-*) ──
  const oldUsers = await prisma.user.findMany({
    where: { email: { contains: "e2e-doc-" } },
    select: { id: true, runnerId: true },
  });
  const oldRunnerIds = oldUsers
    .map((u) => u.runnerId)
    .filter((v): v is string => Boolean(v));
  if (oldUsers.length > 0) {
    await prisma.user.deleteMany({
      where: { id: { in: oldUsers.map((u) => u.id) } },
    });
  }
  const oldHistRunners = await prisma.runner.findMany({
    where: { email: { in: EMAILS_HIST } },
    select: { id: true },
  });
  const allRunnerIds = [...oldRunnerIds, ...oldHistRunners.map((r) => r.id)];
  if (allRunnerIds.length > 0) {
    await prisma.registration.deleteMany({ where: { runnerId: { in: allRunnerIds } } });
    await prisma.runner.deleteMany({ where: { id: { in: allRunnerIds } } });
  }

  // ── 1. Históricos: 4 formatos de documento ──
  const hist = [
    { cedula: "V-98765431", documentType: "CEDULA", nombres: "Ana", apellidos: "Formato Guion", email: EMAILS_HIST[0] },
    { cedula: "E98765432", documentType: "EXTRANJERO", nombres: "Eduardo", apellidos: "Extranjeria", email: EMAILS_HIST[1] },
    { cedula: "AB123456", documentType: "PASAPORTE", nombres: "Alice", apellidos: "Pasaporte", email: EMAILS_HIST[2] },
    { cedula: "14.987.654", documentType: "CEDULA", nombres: "Carmen", apellidos: "Puntitos", email: EMAILS_HIST[3] },
  ];
  for (const h of hist) {
    await prisma.runner.create({
      data: {
        cedula: h.cedula,
        documentType: h.documentType,
        nombres: h.nombres,
        apellidos: h.apellidos,
        fechaNacimiento: new Date("1992-03-08T12:00:00.000Z"),
        genero: "F",
        email: h.email,
      },
    });
  }

  // ── 2. Usuario colombiano vinculado (login visual de Mi Perfil) ──
  const runnerCO = await prisma.runner.create({
    data: {
      cedula: "E1122334455",
      documentType: "EXTRANJERO",
      nombres: "Camila",
      apellidos: "Colombiana",
      fechaNacimiento: new Date("1994-07-21T12:00:00.000Z"),
      genero: "F",
      email: EMAIL_RUNNER_CO,
      pais: "Colombia",
      estado: "Cundinamarca",
      ciudad: "Bogotá",
      telefono: "+57 310-1234567",
    },
  });
  const userCO = await prisma.user.create({
    data: {
      email: EMAIL_USER_CO,
      passwordHash: hashPassword("ClaveE2E123"),
      nombre: "Camila Colombiana",
      runnerId: runnerCO.id,
    },
  });
  const token = createUserToken(userCO.id);

  console.log(
    JSON.stringify({
      ok: true,
      token,
      userId: userCO.id,
      runnerId: runnerCO.id,
      emailUserCO: EMAIL_USER_CO,
      password: "ClaveE2E123",
    })
  );
  process.exit(0);
}

main().catch((e) => {
  console.error("SEED FAIL:", e.message);
  process.exit(1);
});
