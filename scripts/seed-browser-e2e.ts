/**
 * Prepares a user + valid raw token for the browser E2E happy path.
 * Prints the raw token (simulates the email link).
 */
import { generateResetToken, hashResetToken } from "../src/lib/password-reset";
import { hashPassword } from "../src/lib/user-auth";
import { getDb } from "../src/lib/db";

async function main() {
  const prisma = await getDb();
  const email = `e2e-browser-${Date.now()}@vbr-test.local`;
  const user = await prisma.user.create({
    data: { email, passwordHash: hashPassword("viejaClave1"), nombre: "E2E Browser" },
  });
  const raw = generateResetToken();
  await prisma.passwordResetToken.create({
    data: { userId: user.id, tokenHash: hashResetToken(raw), expiresAt: new Date(Date.now() + 3600_000) },
  });
  console.log(JSON.stringify({ email, token: raw, userId: user.id }));
  process.exit(0);
}
main();
