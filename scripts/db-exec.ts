/**
 * Helper E2E/visual — ejecuta una sentencia SQL de escritura contra la BD
 * local y termina. Uso: npx tsx scripts/db-exec.ts "UPDATE …"
 * SOLO para pruebas locales; nunca contra producción.
 */
import { db } from "../src/lib/db";

(async () => {
  const sql = process.argv[2];
  if (!sql) {
    console.error("falta la sentencia SQL");
    process.exit(1);
  }
  const res = await db.$executeRawUnsafe(sql);
  console.log(`OK (${res} fila(s))`);
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
