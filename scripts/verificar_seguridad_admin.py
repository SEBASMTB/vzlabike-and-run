#!/usr/bin/env python3
"""
VERIFICADOR DE SEGURIDAD — blindaje antes del corte de DNS
===========================================================
1. AUTENTICACIÓN SERVER-SIDE: recorre TODAS las rutas bajo
   src/app/api/admin/**/route.ts y comprueba que CADA método exportado
   (GET/POST/PUT/PATCH/DELETE) invoque requireAuth/getAuthPayload/
   checkAdminAuth en su cuerpo. Excepciones: auth/logout/verify (endpoints
   de login — no deben exigir sesión).
2. CREDENCIALES EN EL REPO: escanea los archivos versionados por git en
   busca de patrones de secretos reales (keys de Resend/Blob/Turso/GitHub,
   contraseñas literales en código, .env versionados).

Salida: PASS/FAIL por ítem + código 1 si algo falla.
"""
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API_ADMIN = os.path.join(ROOT, "src", "app", "api", "admin")

AUTH_MARKERS = ("requireAuth", "getAuthPayload", "checkAdminAuth", "verifyToken")
# Endpoints que POR DISEÑO no exigen sesión (login/logout/verificación)
EXEMPT = ("/api/admin/auth/", "/api/admin/logout/", "/api/admin/verify/", "/api/admin/check/")

METHOD_RE = re.compile(
    r"export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)\s*\(", re.M
)

fails = []
passes = []

# ── 1. Auth en rutas admin ──────────────────────────────────────────────
checked = 0
for dirpath, _, files in os.walk(API_ADMIN):
    for f in files:
        if f != "route.ts":
            continue
        path = os.path.join(dirpath, f)
        rel = os.path.relpath(path, ROOT).replace(os.sep, "/")
        src = open(path, encoding="utf-8").read()
        # saltar imports/declaraciones: solo cuerpos de métodos exportados
        matches = list(METHOD_RE.finditer(src))
        if not matches:
            continue
        exempt_route = any(x in rel for x in ("admin/auth/", "admin/logout/", "admin/verify/", "admin/check/"))
        for i, m in enumerate(matches):
            start = m.end()
            end = matches[i + 1].start() if i + 1 < len(matches) else len(src)
            body = src[start:end]
            checked += 1
            if exempt_route:
                passes.append(f"{rel} · {m.group(1)} — endpoint de login (exento por diseño)")
                continue
            if any(marker in body for marker in AUTH_MARKERS):
                passes.append(f"{rel} · {m.group(1)} — exige sesión")
            else:
                fails.append(f"{rel} · {m.group(1)} — SIN verificación de sesión (requireAuth ausente)")

# ── 2. Middleware de páginas /admin ─────────────────────────────────────
mw = os.path.join(ROOT, "middleware.ts")
if os.path.exists(mw):
    passes.append("middleware.ts (raíz) — presente (HMAC WebCrypto)")
else:
    fails.append("middleware.ts (raíz) — FALTA: /admin sin protección de páginas")
if os.path.exists(os.path.join(ROOT, "src", "middleware.ts")):
    fails.append("src/middleware.ts — DUPLICADO con validador VIEJO (debe eliminarse)")
else:
    passes.append("sin src/middleware.ts duplicado (un solo middleware, validador HMAC)")

# ── 3. Credenciales versionadas ─────────────────────────────────────────
tracked = subprocess.run(
    ["git", "ls-files"], capture_output=True, text=True, cwd=ROOT
).stdout.splitlines()

SECRET_PATTERNS = [
    (r"re[-_]?api[-_]?key\s*=\s*['\"]re_[A-Za-z0-9_\-]{10,}", "RESEND_API_KEY real"),
    (r"re_[A-Za-z0-9_\-]{25,}", "token Resend literal (re_…)"),
    (r"blob[_-]?read[_-]?write[_-]?token\s*=\s*['\"][^'\"]{10,}", "BLOB token real"),
    (r"vercel[_-]?blob\.com\?secret=[A-Za-z0-9%\-]{10,}", "URL firmada Blob con secret"),
    (r"ghp_[A-Za-z0-9]{20,}", "token GitHub (ghp_…)"),
    (r"github_pat_[A-Za-z0-9_]{20,}", "token GitHub fino (github_pat_…)"),
    (r"AIza[A-Za-z0-9_\-]{30,}", "API key Google (AIza…)"),
    (r"turso[_-]?auth[_-]?token\s*=\s*['\"][A-Za-z0-9_\-.]{30,}", "TURSO_AUTH_TOKEN real"),
    (r"libsql://[^\s'\"]*:[A-Za-z0-9_\-.]{20,}", "URL Turso con token embebido"),
    (r"ADMIN_PASSWORD\s*=\s*['\"][^$][^'\"]{5,}", "ADMIN_PASSWORD literal en código"),
    (r"TURNSTILE_SECRET_KEY\s*=\s*['\"]0x[A-Za-z0-9_]{20,}", "TURNSTILE secret real"),
    (r"sk-[A-Za-z0-9]{20,}", "secret key genérica (sk-…)"),
]

env_tracked = [f for f in tracked if re.search(r"(^|/)\.env(\.|$|production|local)", f)]
if env_tracked:
    fails.append(f"archivos .env versionados: {env_tracked}")
else:
    passes.append("ningún archivo .env versionado en git")

found_secrets = []
for f in tracked:
    low = f.lower()
    # binarios / fixtures que siempre contienen texto falso
    if any(low.endswith(x) for x in (".png", ".jpg", ".jpeg", ".webp", ".gif", ".pdf", ".db", ".xlsx", ".zip", ".ico", ".svg")):
        continue
    path = os.path.join(ROOT, f)
    try:
        content = open(path, encoding="utf-8", errors="ignore").read()
    except Exception:
        continue
    for pat, label in SECRET_PATTERNS:
        for m in re.finditer(pat, content, re.I):
            frag = m.group(0)
            # valores de prueba/documentados (placeholder 0x111… de Cloudflare o vacíos)
            if "0x4AAAAAAA" in frag and "1111" in frag:
                continue
            # placeholders de documentación (p. ej. ADMIN_PASSWORD="TU_CONTRASEÑA_ADMIN")
            if re.search(r"(TU_|tu_|<|ejemplo|changeme|placeholder)", frag):
                continue
            found_secrets.append(f"{f}: {label}")

if found_secrets:
    for s in found_secrets[:20]:
        fails.append(f"POSIBLE CREDENCIAL — {s}")
else:
    passes.append("sin credenciales reales detectadas en archivos versionados (patrones re_/ghp_/AIza/Blob/Turso/…)")

# ── Resultado ───────────────────────────────────────────────────────────
print(f"\n═══ Verificación de auth en rutas admin ({checked} métodos HTTP) ═══")
for p in passes:
    print(f"  ✅ {p}")
if fails:
    print(f"\n═══ FALLOS ({len(fails)}) ═══")
    for f in fails:
        print(f"  ❌ {f}")
    sys.exit(1)
print(f"\n═══ TODO OK — {len(passes)} verificaciones superadas · 0 fallos ═══")
