/**
 * Semilla / limpieza de usuarios de PRUEBA para el E2E de OAuth + acceso
 * sin contraseña. SQLite local (db/custom.db) vía @libsql/client.
 *
 *   node scripts/e2e_seed_oauth.mjs seed     → crea/normaliza los 4 usuarios
 *   node scripts/e2e_seed_oauth.mjs clean    → elimina los usuarios de prueba
 *   node scripts/e2e_seed_oauth.mjs dump     → imprime el estado de prueba
 */
import { createClient } from "@libsql/client";

const DB_PATH = process.env.E2E_DB_URL || "file:/home/z/my-project/db/custom.db";
const db = createClient({ url: DB_PATH });

const USERS = [
  // cuenta normal con contraseña (scrypt salt:hash de "e2epass123")
  {
    email: "e2e.magic@vbrtest.com",
    passwordHash:
      "3f2a8d4c1b6e5f7a9c0d2e4b6a8c0e2d4f6a8c0e2d4b6f8a0c2e4d6b8f0a2c4e:" +
      "5f0c8a2e6b4d0f8a2c6e4b0d8f2a6c4e0b8d2f6a4c0e8b2d6f0a4c8e2b6d0f8a" +
      "1c3e5a7b9d0f2b4a6c8e0d2f4a6b8c0d2e4f6a8b0c2d4e6f8a0b2c4d6e8f0a2b",
    nombre: "Magic Prueba",
    emailVerified: 1,
    blocked: 0,
  },
  // ficha PRE-CREADA del importador: SIN contraseña (sentinela "")
  {
    email: "e2e.importado@vbrtest.com",
    passwordHash: "",
    nombre: "Importado Precreado",
    emailVerified: 1,
    blocked: 0,
  },
  // cuenta pendiente de confirmar correo
  {
    email: "e2e.pendiente@vbrtest.com",
    passwordHash: "aa:bb",
    nombre: "Pendiente Prueba",
    emailVerified: 0,
    blocked: 0,
  },
  // cuenta restringida por el organizador
  {
    email: "e2e.bloqueada@vbrtest.com",
    passwordHash: "aa:bb",
    nombre: "Bloqueada Prueba",
    emailVerified: 1,
    blocked: 1,
  },
];

const EMAILS = USERS.map((u) => `'${u.email}'`);

async function seed() {
  for (const u of USERS) {
    await db.execute({
      sql: `INSERT INTO "User" ("id","createdAt","updatedAt","email","passwordHash","nombre","role","emailVerified","blocked")
            VALUES ('e2e-oauth-' || ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ?, ?, ?, 'user', ?, ?)
            ON CONFLICT("email") DO UPDATE SET
              "passwordHash"=excluded."passwordHash",
              "nombre"=excluded."nombre",
              "emailVerified"=excluded."emailVerified",
              "blocked"=excluded."blocked"`,
      args: [u.email, u.email, u.passwordHash, u.nombre, u.emailVerified, u.blocked],
    });
  }
  console.log("SEED_OK");
}

async function clean() {
  await db.execute({
    sql: `DELETE FROM "User" WHERE "email" IN (${EMAILS.join(",")}) OR "email" = 'e2e.nuevo@vbrtest.com'`,
  });
  console.log("CLEAN_OK");
}

async function dump() {
  const rows = await db.execute({
    sql: `SELECT "id","email","passwordHash"!='' AS "hasPass","nombre","emailVerified","blocked"
          FROM "User" WHERE "email" LIKE 'e2e.%@vbrtest.com' OR "email" = 'e2e.nuevo@vbrtest.com'
          ORDER BY "email"`,
  });
  console.log(JSON.stringify(rows.rows, null, 2));
}

const cmd = process.argv[2] || "dump";
if (cmd === "seed") await seed();
else if (cmd === "clean") await clean();
else await dump();
