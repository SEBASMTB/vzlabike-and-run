import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { hmacSign, hmacVerify } from "@/lib/token-hmac";

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "vzlabike2024";
const TOKEN_SECRET = process.env.TOKEN_SECRET || "vzlabike-admin-secret-key";
const TOKEN_EXPIRY_HOURS = 24;

interface TokenPayload {
  sub: string;
  role: "admin";
  iat: number;
  exp: number;
}

/**
 * Create a signed token: `payload.firma` (HMAC-SHA256).
 * El secreto NUNCA viaja en el token; sin él la firma es irrefabricable.
 * Formato anterior (`secreto.payload`) deja de ser válido: se exige re-login.
 */
export function createToken(): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = {
    sub: "admin",
    role: "admin",
    iat: now,
    exp: now + TOKEN_EXPIRY_HOURS * 60 * 60,
  };

  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${hmacSign(body, TOKEN_SECRET)}`;
}

/**
 * Verify a token (HMAC-SHA256 sobre el payload) and return its payload,
 * or null if invalid/expired/forjado.
 */
export function verifyToken(token: string): TokenPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;

  // La firma debe verificar antes de parsear nada (anti manipulación)
  if (!hmacVerify(parts[0], parts[1], TOKEN_SECRET)) return null;

  try {
    const payload: TokenPayload = JSON.parse(
      Buffer.from(parts[0], "base64url").toString("utf-8")
    );

    if (payload.role !== "admin" || payload.sub !== "admin") return null;
    if (typeof payload.exp !== "number") return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;

    return payload;
  } catch {
    return null;
  }
}

/**
 * Constant-time password comparison using crypto.timingSafeEqual.
 */
export function comparePassword(
  input: string,
  expected: string
): boolean {
  const inputBuf = Buffer.from(input, "utf-8");
  const expectedBuf = Buffer.from(expected, "utf-8");

  if (inputBuf.length !== expectedBuf.length) {
    // Different lengths: always false, but still perform a comparison
    // to avoid leaking timing information about the expected length
    const padded = Buffer.alloc(expectedBuf.length);
    inputBuf.copy(padded);
    crypto.timingSafeEqual(padded, expectedBuf);
    return false;
  }

  return crypto.timingSafeEqual(inputBuf, expectedBuf);
}

/**
 * Get the auth token from the request cookies and verify it.
 * Returns the payload if valid, null otherwise.
 * Uses request.cookies directly (synchronous) instead of the async cookies() API.
 */
export function getAuthPayload(request: NextRequest): TokenPayload | null {
  const token = request.cookies.get("admin_token")?.value;
  if (!token) return null;
  return verifyToken(token);
}

/**
 * Middleware helper: check if the request is authenticated.
 * Returns an error response if not, or null if authenticated.
 *
 * STRICT ALWAYS: unauthenticated requests are rejected with 401.
 * (The old env-var bypass was removed after it was found open in production.)
 */
export function requireAuth(
  request: NextRequest
): NextResponse | null {
  const payload = getAuthPayload(request);
  if (!payload) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
  return null;
}
