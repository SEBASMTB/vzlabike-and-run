import { NextRequest, NextResponse } from "next/server";

/**
 * ============================================================
 * Protección de páginas /admin.
 *
 * Verifica el token `payload.firma` (HMAC-SHA256) con WebCrypto
 * (disponible en el runtime edge del middleware). Mismo formato y
 * secreto que src/lib/token-hmac.ts (runtime Node). El formato
 * antiguo (`secreto.payload`) ya no valida: se exige re-login.
 * ============================================================
 */

const TOKEN_SECRET = process.env.TOKEN_SECRET || "vzlabike-admin-secret-key";

/** Decodifica base64url a bytes (WebCrypto no soporta base64url directo). */
function base64UrlToBytes(str: string): Uint8Array {
  const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function verifyToken(token: string): Promise<boolean> {
  try {
    const parts = token.split(".");
    if (parts.length !== 2 || !parts[0] || !parts[1]) return false;

    // Verificar firma HMAC-SHA256 antes de parsear nada
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(TOKEN_SECRET),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlToBytes(parts[1]) as unknown as ArrayBuffer,
      new TextEncoder().encode(parts[0]) as unknown as ArrayBuffer
    );
    if (!valid) return false;

    const json = new TextDecoder().decode(base64UrlToBytes(parts[0]));
    const payload = JSON.parse(json);

    if (payload.role !== "admin" || payload.sub !== "admin") return false;
    if (typeof payload.exp !== "number") return false;
    if (payload.exp < Math.floor(Date.now() / 1000)) return false;

    return true;
  } catch {
    return false;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Only protect /admin routes (except login page and API routes)
  if (
    pathname.startsWith("/admin") &&
    !pathname.startsWith("/admin/login") &&
    !pathname.startsWith("/api/admin/")
  ) {
    const token = request.cookies.get("admin_token")?.value;

    if (!token || !(await verifyToken(token))) {
      const loginUrl = new URL("/admin/login", request.url);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
