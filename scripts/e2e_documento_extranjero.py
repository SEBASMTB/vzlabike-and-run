#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E "Tipo de documento (V/E/Pasaporte) en Registro Principal + Estado según
país en Mi Perfil" — contra servidor real (next start -p 3001).

Cubre:
  [1] Registro con PASAPORTE alfanumérico → alta SIN bloqueo (linked=false)
  [2] Registro con EXTRANJERO (E) → alta SIN bloqueo
  [3] Vinculación tolerante con históricos en los 4 formatos:
        V + "98765431"  → histórico "V-98765431"  (formato guion)
        E + "98765432"  → histórico "E98765432"
        P + "AB123456"  → histórico "AB123456"    (pasaporte)
        V + "12.345.678"→ histórico "12.345.678"  (puntuado, estilo import)
  [4] Documento ya vinculado a otra cuenta → 409 claro
  [5] Compatibilidad: registro SIN documentType (cliente viejo) → 200
  [6] Mi Perfil persiste país + división territorial según el país:
        Colombia → "Cundinamarca", España → "Comunidad de Madrid" (texto
        libre), Venezuela → "Miranda"; y tipo/número de documento
  [7] Banner de vinculación SIN documentType: pasaporte/extranjería quedan
      clasificados por el tipo INFERIDO (no como cédula V)

Uso:  SERVER_LOG=/tmp/next_start_3001.log E2E_BASE=http://localhost:3001 python3 scripts/e2e_documento_extranjero.py
      (antes: bun scripts/seed-doc-extranjero.ts → exporta E2E_TOKEN)
Limpieza posterior: bun scripts/cleanup-doc-extranjero.ts

Nota verificación de correo: el registro crea la cuenta SIN VERIFICAR y sin
sesión. En el servidor de pruebas (sin RESEND_API_KEY) el enlace de
confirmación queda en el log (SERVER_LOG) como «Enlace de respaldo»: la suite
lo consume y entra por login para obtener la sesión.
"""
import json
import os
import sys
import urllib.request
import urllib.error

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
TOKEN = os.environ.get("E2E_TOKEN", "")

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


def poll_respaldo(log_path, email, occurrence=1, timeout=15):
    """Espera en el log del servidor la línea «… Enlace de respaldo: <URL>» del
    registro/reenvío para el correo dado (la N-ésima) y devuelve el token."""
    import re
    import time
    pat = re.compile(r"Enlace de respaldo: (\S+)")
    deadline = time.time() + timeout
    while time.time() < deadline:
        urls = []
        try:
            with open(log_path, "r", encoding="utf-8", errors="ignore") as f:
                for line in f:
                    if email in line and "Enlace de respaldo:" in line:
                        m = pat.search(line)
                        if m:
                            urls.append(m.group(1))
        except FileNotFoundError:
            pass
        if len(urls) >= occurrence:
            return urls[occurrence - 1]
        time.sleep(0.5)
    return ""


print("=" * 72)
print("E2E Registro: tipo de documento V/E/Pasaporte + Estado según país")
print("=" * 72)

if not TOKEN:
    print("FAIL: falta E2E_TOKEN (bun scripts/seed-doc-extranjero.ts)")
    sys.exit(1)

registrar = {}
SERVER_LOG = os.environ.get("SERVER_LOG", "/tmp/next_start_3001.log")

# ── [1] Registro con PASAPORTE — sin bloqueo ──
print("\n[1] Registro con PASAPORTE alfanumérico (sin histórico)")
st, hd, body = req("POST", "/api/auth/registrarse", {
    "nombre": "Pablo", "apellido": "Pasaporte",
    "email": "e2e-doc-reg-p@vbr-test.local", "password": "secreto123",
    "documentType": "PASAPORTE", "cedula": "XY987654",
})
d = json.loads(body) if body[:1] == b"{" else {}
check("POST → 200 (alta NO bloqueada por formato)", st == 200, f"{st} {err_of(body)}")
check("cuenta creada sin historial (linked=false)", d.get("linked") is False, str(d.get("linked")))
registrar["p"] = cookie_of(hd)
check("registro NO inicia sesión (sin cookie)", registrar["p"] == "")
check("cuenta creada NO VERIFICADA (verificationRequired=true)",
      d.get("verificationRequired") is True, str(d.get("verificationRequired")))

# Sin RESEND_API_KEY el correo no sale: el enlace queda en el log del servidor
link1 = poll_respaldo(SERVER_LOG, "e2e-doc-reg-p@vbr-test.local")
check("enlace de confirmación emitido (log del servidor)", bool(link1))
st, hd, body = req("GET", "/api/auth/verificar-correo?token=" + link1.split("token=")[-1])
check("confirmar correo → 200 ok", st == 200, f"{st} {err_of(body)}")
st, hd, body = req("POST", "/api/auth/iniciar-sesion", {
    "email": "e2e-doc-reg-p@vbr-test.local", "password": "secreto123",
})
registrar["p"] = cookie_of(hd)
check("login tras confirmar → sesión (cookie)", bool(registrar["p"]))

# ── [2] Registro con EXTRANJERO (E) — sin bloqueo ──
print("\n[2] Registro con EXTRANJERO E-98765430 (sin histórico)")
st, hd, body = req("POST", "/api/auth/registrarse", {
    "nombre": "Elena", "apellido": "Extranjera",
    "email": "e2e-doc-reg-e@vbr-test.local", "password": "secreto123",
    "documentType": "EXTRANJERO", "cedula": "98765430",
})
d = json.loads(body) if body[:1] == b"{" else {}
check("POST → 200 (alta NO bloqueada)", st == 200, f"{st} {err_of(body)}")
check("linked=false", d.get("linked") is False, str(d.get("linked")))
registrar["e"] = cookie_of(hd)
check("registro E NO inicia sesión (sin cookie)", registrar["e"] == "")

# Confirmar el correo de la cuenta E y entrar por login (sesión para [7])
link2 = poll_respaldo(SERVER_LOG, "e2e-doc-reg-e@vbr-test.local")
check("enlace E de confirmación emitido (log del servidor)", bool(link2))
st, hd, body = req("GET", "/api/auth/verificar-correo?token=" + link2.split("token=")[-1])
check("confirmar correo E → 200 ok", st == 200, f"{st} {err_of(body)}")
st, hd, body = req("POST", "/api/auth/iniciar-sesion", {
    "email": "e2e-doc-reg-e@vbr-test.local", "password": "secreto123",
})
registrar["e"] = cookie_of(hd)
check("login E tras confirmar → sesión (cookie)", bool(registrar["e"]))

# ── [3] Vinculación tolerante con históricos (4 formatos) ──
print("\n[3] Vinculación del historial VBR con históricos en 4 formatos")
CASOS = [
    ("V", "98765431", "e2e-doc-link-v@vbr-test.local", "Ana", "histórico V-98765431 (guion)"),
    ("EXTRANJERO", "98765432", "e2e-doc-link-e@vbr-test.local", "Eduardo", "histórico E98765432"),
    ("PASAPORTE", "AB123456", "e2e-doc-link-p@vbr-test.local", "Alice", "histórico AB123456 (pasaporte)"),
    ("CEDULA", "14.987.654", "e2e-doc-link-punt@vbr-test.local", "Carmen", "histórico 14.987.654 (puntuado)"),
]
for tipo, doc, email, nombre, desc in CASOS:
    st, hd, body = req("POST", "/api/auth/registrarse", {
        "nombre": nombre, "apellido": "Vinculada",
        "email": email, "password": "secreto123",
        "documentType": tipo, "cedula": doc,
    })
    d = json.loads(body) if body[:1] == b"{" else {}
    check(f"{tipo} + {doc} → 200 y VINCULADO ({desc})",
          st == 200 and d.get("linked") is True,
          f"{st} linked={d.get('linked')} {err_of(body)}")
    runner = d.get("runner") or {}
    check(f"  ficha correcta: {nombre} …", runner.get("nombres") == nombre,
          str(runner))

# ── [4] Documento ya vinculado a otra cuenta ──
print("\n[4] Documento duplicado → rechazo claro (409)")
st, hd, body = req("POST", "/api/auth/registrarse", {
    "nombre": "Luis", "apellido": "Duplicado",
    "email": "e2e-doc-reg-dup@vbr-test.local", "password": "secreto123",
    "documentType": "V", "cedula": "V-98765431",
})
check("POST → 409", st == 409, f"{st} {err_of(body)}")
check("mensaje correcto «Este documento ya está vinculado a otra cuenta»",
      "ya está vinculado a otra cuenta" in err_of(body), err_of(body))

# ── [5] Compatibilidad: cliente viejo SIN documentType ──
print("\n[5] Registro SIN documentType (cliente antiguo) → sigue funcionando")
st, hd, body = req("POST", "/api/auth/registrarse", {
    "nombre": "Olga", "apellido": "ClienteViejo",
    "email": "e2e-doc-reg-old@vbr-test.local", "password": "secreto123",
    "cedula": "87654321",
})
d = json.loads(body) if body[:1] == b"{" else {}
check("POST → 200 (compatibilidad intacta)", st == 200, f"{st} {err_of(body)}")
check("linked=false", d.get("linked") is False, str(d.get("linked")))

# ── [6] Mi Perfil: persistencia país + división territorial + documento ──
# La cuenta del [1] se creó SIN Runner (registro sin histórico): el primer
# PATCH con cedula la crea (mismo flujo del banner de Mi Perfil).
print("\n[6] Mi Perfil — PATCH /api/auth/me persiste país, estado y documento")
ck = registrar["p"]

st, hd, body = req("PATCH", "/api/auth/me", {
    "documentType": "PASAPORTE", "cedula": "XY987654",
}, cookie=ck)
check("PATCH documento (crea Runner) → 200", st == 200, f"{st} {err_of(body)}")
st, hd, body = req("GET", "/api/auth/me", cookie=ck)
r = json.loads(body).get("runner") or {}
check("documentType persistido = PASAPORTE", r.get("documentType") == "PASAPORTE", str(r.get("documentType")))
check("número de pasaporte persistido = XY987654 (sin prefijo espurio)", r.get("cedula") == "XY987654", str(r.get("cedula")))

st, hd, body = req("PATCH", "/api/auth/me", {
    "pais": "Colombia", "estado": "Cundinamarca", "ciudad": "Bogotá",
    "nombres": "Pablo", "apellidos": "Pasaporte",
}, cookie=ck)
check("PATCH Colombia + Cundinamarca → 200", st == 200, f"{st} {err_of(body)}")
st, hd, body = req("GET", "/api/auth/me", cookie=ck)
r = json.loads(body).get("runner") or {}
check("país persistido = Colombia", r.get("pais") == "Colombia", str(r.get("pais")))
check("división territorial persistida = Cundinamarca", r.get("estado") == "Cundinamarca", str(r.get("estado")))

st, hd, body = req("PATCH", "/api/auth/me", {
    "pais": "España", "estado": "Comunidad de Madrid",
}, cookie=ck)
check("PATCH España + texto libre → 200", st == 200, f"{st} {err_of(body)}")
st, hd, body = req("GET", "/api/auth/me", cookie=ck)
r = json.loads(body).get("runner") or {}
check("país persistido = España", r.get("pais") == "España", str(r.get("pais")))
check("estado libre persistido = Comunidad de Madrid", r.get("estado") == "Comunidad de Madrid", str(r.get("estado")))

st, hd, body = req("PATCH", "/api/auth/me", {
    "pais": "Venezuela", "estado": "Miranda",
}, cookie=ck)
st, hd, body = req("GET", "/api/auth/me", cookie=ck)
r = json.loads(body).get("runner") or {}
check("Venezuela + Miranda persistido", r.get("pais") == "Venezuela" and r.get("estado") == "Miranda",
      f"{r.get('pais')}/{r.get('estado')}")

# ── [7] Banner de vinculación SIN documentType → tipo INFERIDO ──
print("\n[7] Vinculación por banner (sin documentType): pasaporte/extranjería clasifican bien")
ck_e = registrar["e"]
st, hd, body = req("PATCH", "/api/auth/me", {"cedula": "E98765429"}, cookie=ck_e)
check("PATCH banner E98765429 → 200 (runner creado)", st == 200, f"{st} {err_of(body)}")
st, hd, body = req("GET", "/api/auth/me", cookie=ck_e)
r = json.loads(body).get("runner") or {}
check("runnerCreated con documento E", bool(r), str(r.get("cedula")))
check("tipo INFERIDO = EXTRANJERO (no CEDULA)", r.get("documentType") == "EXTRANJERO", str(r.get("documentType")))
check("cedula canónica = E98765429", r.get("cedula") == "E98765429", str(r.get("cedula")))

# ── Resumen ──
print(f"\nRESULTADO: {PASSED} OK, {FAILED} FAIL")
if FAILED:
    sys.exit(1)
print("TODO OK")
