#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E "Verificación de correo electrónico al crear la cuenta" — contra servidor
real (next start -p 3001, NODE_ENV=production).

Cubre:
  [1] Registro nuevo → cuenta NO VERIFICADA: verificationRequired=true,
      SIN cookie de sesión y enlace «Confirmar mi cuenta» emitido (24 h)
      [en el servidor de pruebas queda en el log como «Enlace de respaldo»]
  [2] Sin sesión tras registro (GET /api/auth/me → 401)
  [3] Login inmediato sin confirmar → 403 needsVerification
  [4] Guard central (user-auth): cookie fabricada de cuenta sin confirmar →
      /api/auth/me 401 (sin sesión en TODO el sitio)
  [5] Token inválido → 400 claro
  [6] Confirmación del enlace → 200; reuso → 400 «ya confirmado»
  [7] Login tras confirmar → 200 + sesión + /api/auth/me 200
  [8] Reenvío: invalida el enlace anterior (reuso → 400 «invalidado»),
      el NUEVO enlace confirma y el login pasa
  [9] Anti-enumeración: reenvío de correo inexistente → respuesta genérica
      sin token y SIN correo; rate limit 5/15 min → 429 al 6.º
  [10] Regresión: cuenta PRE-FEATURE (emailVerified default true) entra por
      login sin cambios

Uso:  SEED_JSON de scripts/seed-verificacion-correo.ts +
      SERVER_LOG=/tmp/next_start_3001.log E2E_BASE=http://localhost:3001
      python3 scripts/e2e_verificacion_correo.py
Limpieza posterior: bun scripts/cleanup-verificacion-correo.ts
"""
import json
import os
import re
import sys
import time
import urllib.request
import urllib.error

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
SERVER_LOG = os.environ.get("SERVER_LOG", "/tmp/next_start_3001.log")
SEED_JSON = os.environ.get("SEED_JSON", "")

PASSED = 0
FAILED = 0


def check(name, cond, extra=""):
    global PASSED, FAILED
    if cond:
        PASSED += 1
        print(f"  OK   {name}" + (f" — {extra}" if extra else ""))
    else:
        FAILED += 1
        print(f"  FAIL {name}" + (f" — {extra}" if extra else ""))


def req(method, path, body=None, cookie=None):
    url = BASE + path
    data = json.dumps(body).encode("utf-8") if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    if body is not None:
        r.add_header("Content-Type", "application/json")
    if cookie:
        r.add_header("Cookie", cookie)
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            return resp.status, dict(resp.headers), resp.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


def err_of(body):
    try:
        return json.loads(body).get("error", "")
    except Exception:
        return body.decode("utf-8", "ignore")[:120]


def cookie_of(headers):
    sc = headers.get("set-cookie", "")
    for line in sc.splitlines():
        if "vbr_user_token=" in line:
            return line.split(";")[0].strip()
    return ""


def respaldo_token(email, occurrence=1, timeout=20):
    """Token del N-ésimo «Enlace de respaldo: …/verificar-correo?token=X» del
    log del servidor para el correo dado (registro o reenvío)."""
    pat = re.compile(r"Enlace de respaldo: (\S+)")
    deadline = time.time() + timeout
    while time.time() < deadline:
        tokens = []
        try:
            with open(SERVER_LOG, "r", encoding="utf-8", errors="ignore") as f:
                for line in f:
                    if email in line and "Enlace de respaldo:" in line:
                        m = pat.search(line)
                        if m:
                            m2 = re.search(r"token=([A-Za-z0-9_\-]+)", m.group(1))
                            if m2:
                                tokens.append(m2.group(1))
        except FileNotFoundError:
            pass
        if len(tokens) >= occurrence:
            return tokens[occurrence - 1]
        time.sleep(0.5)
    return ""


if not SEED_JSON:
    print("FAIL: falta SEED_JSON (bun scripts/seed-verificacion-correo.ts)")
    sys.exit(1)
seed = json.loads(SEED_JSON)

print("=" * 72)
print("E2E Verificación de correo electrónico al crear la cuenta")
print("=" * 72)

# ── [1] Registro nuevo → NO VERIFICADO, sin sesión ──
print("\n[1] Registro nuevo → cuenta NO VERIFICADA y sin sesión")
EMAIL_A = "e2e-verify-a@vbr-test.local"
st, hd, body = req("POST", "/api/auth/registrarse", {
    "nombre": "Alicia", "apellido": "Verificada",
    "email": EMAIL_A, "password": "secreto123",
    "documentType": "CEDULA", "cedula": "20111222",
})
d = json.loads(body) if body[:1] == b"{" else {}
check("POST registrarse → 200", st == 200, f"{st} {err_of(body)}")
check("verificationRequired=true", d.get("verificationRequired") is True, str(d.get("verificationRequired")))
check("verificationSent=false (sin RESEND_API_KEY en pruebas)", d.get("verificationSent") is False, str(d.get("verificationSent")))
check("SIN cookie de sesión (no inicia sesión)", cookie_of(hd) == "")
check("sin devVerificationUrl en producción (token no expuesto)", "devVerificationUrl" not in d)

# ── [2] Sin sesión tras el registro ──
print("\n[2] Sin sesión tras el registro")
st, hd, body = req("GET", "/api/auth/me")
check("GET /api/auth/me sin cookie → 401", st == 401, str(st))

# ── [3] Login bloqueado sin confirmar ──
print("\n[3] Login inmediato sin confirmar → bloqueado")
st, hd, body = req("POST", "/api/auth/iniciar-sesion", {
    "email": EMAIL_A, "password": "secreto123",
})
d = json.loads(body) if body[:1] == b"{" else {}
check("login → 403 (no 200/401)", st == 403, str(st))
check("needsVerification=true", d.get("needsVerification") is True, str(d.get("needsVerification")))
check("SIN cookie en el bloqueo", cookie_of(hd) == "")
check("mensaje pide revisar correo/spam", "confirmada" in err_of(body) and "spam" in err_of(body).lower(), err_of(body)[:90])

# ── [4] Guard central: sesión fabricada de cuenta sin confirmar ──
print("\n[4] Guard central: cookie de cuenta sin confirmar = sin sesión")
ck_guard = "vbr_user_token=" + seed["guard"]["token"]
st, hd, body = req("GET", "/api/auth/me", cookie=ck_guard)
check("GET /api/auth/me con cookie de NO verificado → 401", st == 401, str(st))

# ── [5] Token inválido ──
print("\n[5] Token inválido → 400 claro")
st, hd, body = req("GET", "/api/auth/verificar-correo?token=token-inventado-xyz")
check("GET verificar-correo inventado → 400", st == 400, str(st))
check("mensaje de enlace no válido", "no es válido" in err_of(body), err_of(body)[:90])

# ── [6] Confirmación del enlace ──
print("\n[6] Confirmación del enlace (24 h)")
tok_a = respaldo_token(EMAIL_A)
check("enlace de confirmación en el log del servidor", bool(tok_a))
st, hd, body = req("GET", "/api/auth/verificar-correo?token=" + tok_a)
d = json.loads(body) if body[:1] == b"{" else {}
check("confirmar → 200 ok", st == 200, f"{st} {err_of(body)}")
check("devuelve el email confirmado", d.get("email") == EMAIL_A, str(d.get("email")))
st, hd, body = req("GET", "/api/auth/verificar-correo?token=" + tok_a)
check("REUSO del mismo enlace → 400 «ya está confirmado»", st == 400 and "ya está confirmado" in err_of(body), f"{st} {err_of(body)[:80]}")

# ── [7] Login tras confirmar ──
print("\n[7] Login tras confirmar → sesión activa")
st, hd, body = req("POST", "/api/auth/iniciar-sesion", {
    "email": EMAIL_A, "password": "secreto123",
})
ck_a = cookie_of(hd)
check("login → 200 con cookie", st == 200 and bool(ck_a), f"{st}")
st, hd, body = req("GET", "/api/auth/me", cookie=ck_a)
d = json.loads(body) if body[:1] == b"{" else {}
check("GET /api/auth/me → 200 con su ficha", st == 200 and (d.get("user") or {}).get("email") == EMAIL_A, f"{st}")

# ── [8] Reenvío: invalida el anterior, el nuevo confirma ──
print("\n[8] Reenvío de enlace: invalida el anterior y el nuevo confirma")
EMAIL_B = "e2e-verify-b@vbr-test.local"
st, hd, body = req("POST", "/api/auth/registrarse", {
    "nombre": "Benito", "apellido": "Reenvio",
    "email": EMAIL_B, "password": "secreto123",
    "documentType": "CEDULA", "cedula": "20333444",
})
check("registro B → 200", st == 200, f"{st} {err_of(body)}")
tok_b1 = respaldo_token(EMAIL_B, occurrence=1)
check("enlace 1 de B emitido", bool(tok_b1))

st, hd, body = req("POST", "/api/auth/verificar-correo/reenviar", {"email": EMAIL_B})
d = json.loads(body) if body[:1] == b"{" else {}
check("reenviar → 200 con mensaje genérico", st == 200 and bool(d.get("message")), f"{st}")
check("reenvío NO expone token en producción", "devVerificationUrl" not in d)
tok_b2 = respaldo_token(EMAIL_B, occurrence=2)
check("enlace 2 de B emitido (log del servidor)", bool(tok_b2))
check("el enlace reenviado es NUEVO (diferente)", tok_b2 != tok_b1)

st, hd, body = req("GET", "/api/auth/verificar-correo?token=" + tok_b1)
check("enlace ANTIGUO invalidado → 400 «invalidado»", st == 400 and "invalidado" in err_of(body), f"{st} {err_of(body)[:80]}")

st, hd, body = req("GET", "/api/auth/verificar-correo?token=" + tok_b2)
check("enlace REENVIADO confirma → 200", st == 200, f"{st} {err_of(body)}")
st, hd, body = req("POST", "/api/auth/iniciar-sesion", {"email": EMAIL_B, "password": "secreto123"})
check("login de B tras confirmar → 200", st == 200, f"{st} {err_of(body)}")

# ── [9] Anti-enumeración + rate limit del reenvío (ÚLTIMO: 5/15 min) ──
print("\n[9] Anti-enumeración y rate limit del reenvío (5/15 min)")
FANTASMA = "nadie-e2e-verify@vbr-test.local"
for i in range(4):
    st, hd, body = req("POST", "/api/auth/verificar-correo/reenviar", {"email": FANTASMA})
    d = json.loads(body) if body[:1] == b"{" else {}
    check(f"reenvío #{i+1} de correo INEXISTENTE → 200 genérico", st == 200 and bool(d.get("message")), str(st))
    check(f"reenvío #{i+1} NO emite enlace (sin correo)", "devVerificationUrl" not in d)
st, hd, body = req("POST", "/api/auth/verificar-correo/reenviar", {"email": FANTASMA})
check("6.º reenvío seguido → 429 (rate limit 5/15 min)", st == 429, str(st))

# ── [10] Regresión: cuenta PRE-FEATURE sigue entrando ──
print("\n[10] Regresión: cuenta pre-feature (emailVerified default true)")
st, hd, body = req("POST", "/api/auth/iniciar-sesion", {
    "email": seed["pre"]["email"], "password": seed["pre"]["password"],
})
ck_pre = cookie_of(hd)
check("login de cuenta anterior → 200 con cookie", st == 200 and bool(ck_pre), str(st))
st, hd, body = req("GET", "/api/auth/me", cookie=ck_pre)
d = json.loads(body) if body[:1] == b"{" else {}
check("me de cuenta anterior → 200", st == 200 and (d.get("user") or {}).get("nombre") == "Ancestro Preverificacion", str(st))

# ── Resumen ──
print(f"\nRESULTADO: {PASSED} OK, {FAILED} FAIL")
if FAILED:
    sys.exit(1)
print("TODO OK")
