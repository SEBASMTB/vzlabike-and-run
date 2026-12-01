import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export async function GET(request: NextRequest) {
  try {
    // SOLO ADMIN: sin auth este endpoint exponía DATABASE_URL/TURSO_DATABASE_URL
    const authError = requireAuth(request);
    if (authError) return authError;

    const db = await getDb();

    // Check columns
    const cols = await db.$queryRawUnsafe(`PRAGMA table_info("Event")`);

    // Try simple query
    let simpleResult = null;
    try {
      simpleResult = await db.$queryRawUnsafe(`SELECT id, title FROM "Event" LIMIT 1`);
    } catch (e: any) {
      simpleResult = { error: e.message };
    }

    // Diagnóstico SIN valores sensibles: solo presencia de las variables
    // (los valores reales de DATABASE_URL/TURSO_DATABASE_URL nunca en la respuesta)
    const envInfo = {
      NODE_ENV: process.env.NODE_ENV,
      hasDatabaseUrl: Boolean(process.env.DATABASE_URL),
      hasTursoUrl: Boolean(process.env.TURSO_DATABASE_URL),
      hasTursoToken: Boolean(process.env.TURSO_AUTH_TOKEN),
    };

    return NextResponse.json({
      columns: cols,
      simpleQuery: simpleResult,
      env: envInfo,
    });
  } catch (err) {
    return NextResponse.json({ error: "Error interno de diagnóstico" }, { status: 500 });
  }
}
