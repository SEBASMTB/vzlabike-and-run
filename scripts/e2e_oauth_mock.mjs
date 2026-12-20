/**
 * Mock de los endpoints de Google OAuth para E2E local (PUERTO 3101).
 *
 * Mapea el `code` del callback a un perfil fijo:
 *   code=new       → e2e.nuevo@vbrtest.com       (correo NUEVO → cuenta limpia)
 *   code=importado → e2e.importado@vbrtest.com   (ficha PRE-CREADA del importador)
 *   code=upper     → E2E.IMPORTADO@VBRTEST.COM   (misma ficha, MAYÚSCULAS)
 *   code=blocked   → e2e.bloqueada@vbrtest.com   (cuenta restringida)
 *
 * /token  → { access_token: <code>, token_type: "Bearer" }
 * /userinfo (Bearer <code>) → perfil del mapa (email_verified=true)
 */
import http from "http";

const PROFILES = {
  new: {
    email: "e2e.nuevo@vbrtest.com",
    email_verified: true,
    name: "Usuario Nuevo Prueba",
    sub: "goog-sub-new-001",
  },
  importado: {
    email: "e2e.importado@vbrtest.com",
    email_verified: true,
    name: "Importado Precreado",
    sub: "goog-sub-importado-001",
  },
  upper: {
    email: "E2E.IMPORTADO@VBRTEST.COM",
    email_verified: true,
    name: "Importado Precreado",
    sub: "goog-sub-upper-001",
  },
  blocked: {
    email: "e2e.bloqueada@vbrtest.com",
    email_verified: true,
    name: "Cuenta Bloqueada",
    sub: "goog-sub-blocked-001",
  },
  unverif: {
    email: "e2e.noverificado@ext.com",
    email_verified: false,
    name: "Correo No Verificado",
    sub: "goog-sub-unverif-001",
  },
};

const server = http.createServer((req, res) => {
  const url = req.url || "";
  if (url.startsWith("/token")) {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const params = new URLSearchParams(body);
      const code = params.get("code") || "";
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ access_token: code, token_type: "Bearer" }));
    });
    return;
  }
  if (url.startsWith("/userinfo")) {
    const auth = req.headers.authorization || "";
    const token = auth.replace(/^Bearer\s+/i, "").trim();
    const profile = PROFILES[token];
    res.writeHead(profile ? 200 : 401, { "Content-Type": "application/json" });
    res.end(
      profile
        ? JSON.stringify(profile)
        : JSON.stringify({ error: "invalid_token" })
    );
    return;
  }
  res.writeHead(404);
  res.end("not found");
});

server.listen(3101, () => console.log("MOCK_READY"));
process.on("SIGTERM", () => process.exit(0));
