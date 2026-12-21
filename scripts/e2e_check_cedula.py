#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E — VALIDACIÓN TEMPRANA DE CÉDULA DUPLICADA (endpoint + server authority)
===========================================================================

Prueba contra un servidor local (next start) tras sembrar con
`bun scripts/seed-check-cedula.ts`:

  1. POST /api/events/e2e-cedula-dup/check-cedula
     - cédula exacta sembrada            → exists:true
     - variantes de formato (dígitos, con espacios, con letra pegada) → true
     - cédula NO inscrita                → exists:false
     - cédula vacía/corta                → exists:false (sin 500)
     - evento inexistente                → 404
     - rate limit 30/min → al saturar, 429
  2. Autoridad final del servidor intacta:
     - POST /register con la cédula duplicada → 400 «Ya existe…»
     - POST /register con cédula NUEVA        → 201
     - check-cedula de la nueva               → exists:true
  3. Limpieza total (0 filas residuales).

Uso:  E2E_BASE=http://localhost:3001 python3 scripts/e2e_check_cedula.py
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
TOKEN = os.environ.get("E2E_TOKEN", "")
SLUG = "e2e-cedula-dup"
CEDULA = "V-17.234.567"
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
    data = json.dumps(body).encode("utf-8") if body is not None else None
    r = urllib.request.Request(BASE + path, data=data, method=method)
    if body is not None:
        r.add_header("Content-Type", "application/json")
    if cookie:
        r.add_header("Cookie", cookie)
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def limpiar():
    """Borra el evento de prueba y TODO lo colgante (idempotente)."""
    st, body = req("GET", f"/api/events/{SLUG}")
    if st != 200:
        return
    d = json.loads(body)
    ev = d.get("event", d)
    eid = ev.get("id")
    if not eid:
        return
    # El borrado directo va por Prisma en el seed; aquí usamos la misma vía:
    # el cleanup es parte del SEED de la próxima corrida, y además el admin
    # no está disponible en E2E sin password → dejamos la limpieza al seed.
    # (Este script deja los datos y el seed de la próxima corrida los borra.)
    print(f"  [cleanup] evento {SLUG} queda para limpieza del seed (id {eid})")


print("=" * 72)
print("E2E Validación temprana de cédula duplicada (check-cedula)")
print("=" * 72)
if not TOKEN:
    print("FAIL: falta E2E_TOKEN (bun scripts/seed-check-cedula.ts)")
    sys.exit(1)
USER_COOKIE = "vbr_user_token=" + TOKEN

# ── 1. Endpoint check-cedula ──
print("\n[1] POST /api/events/e2e-cedula-dup/check-cedula")
casos_true = [
    CEDULA,                      # exacta
    "17234567",                  # solo dígitos
    " V-17.234.567 ",            # espacios
    "V17234567",                 # letra pegada
    "v-17.234.567",              # minúscula
]
for c in casos_true:
    st, body = req("POST", f"/api/events/{SLUG}/check-cedula", {"cedula": c})
    d = json.loads(body) if st == 200 else {}
    check(f"inscrita {c!r} → exists:true", st == 200 and d.get("exists") is True, f"{st} {d}")

for c in ["V-18.999.999", "", "123", "abc??", None]:
    st, body = req("POST", f"/api/events/{SLUG}/check-cedula", {"cedula": c})
    d = json.loads(body) if st == 200 else {}
    check(f"NO inscrita {c!r} → exists:false", st == 200 and d.get("exists") is False, f"{st} {d}")

st, body = req("POST", "/api/events/no-existe-e2e-xyz/check-cedula", {"cedula": CEDULA})
check("evento inexistente → 404", st == 404, str(st))

# ── 2. Autoridad final del servidor /register ──
print("\n[2] POST /register — el check del servidor sigue mandando")
BASE_BODY = {
    "firstName": "E2E",
    "lastName": "CedulaDup",
    "email": "e2e-cedula-nueva@vbr-test.local",
    "phone": "0424-776.61.48",
    "idNumber": CEDULA,
    "gender": "F",
    "dateOfBirth": "1995-03-20",
    "category": "Libre",
    "registrationType": "self",
    "documentType": "CEDULA",
    "pais": "Venezuela",
    "estado": "Carabobo",
    "ciudad": "Valencia",
    "paymentMethod": "movil",
    "paymentRef": "E2ECEDULA2",
    "paymentBank": "VENEZUELA",
    "waiverAccepted": True,
    "reglamentoAccepted": True,
}

# variante de formato para probar la tolerancia del SERVIDOR (no solo del check)
b = dict(BASE_BODY, idNumber="17234567")
st, body = req("POST", f"/api/events/{SLUG}/register", b, USER_COOKIE)
err = ""
try:
    err = json.loads(body).get("error", "")
except Exception:
    pass
check("duplicada (variante 17234567) → 400", st == 400, f"{st} {err[:80]}")
check("mensaje «Ya existe…» presente", "Ya existe" in err, err[:90])

b = dict(BASE_BODY, idNumber="V-19.888.777", paymentRef="E2ECEDULA3")
st, body = req("POST", f"/api/events/{SLUG}/register", b, USER_COOKIE)
check("cédula NUEVA → 201", st == 201, str(st))

st, body = req("POST", f"/api/events/{SLUG}/check-cedula", {"cedula": "V19888777"})
d = json.loads(body) if st == 200 else {}
check("recién inscrita V19888777 → exists:true", st == 200 and d.get("exists") is True, f"{st} {d}")

# ── 3. Rate limit 30/min (el más laxo al final para no quemar la ventana) ──
print("\n[3] Rate limit del endpoint (30/min por IP)")
codigos = []
for i in range(40):
    st, body = req("POST", f"/api/events/{SLUG}/check-cedula", {"cedula": f"V-20.000.{i:04d}"})
    codigos.append(st)
    if st == 429:
        break
n_429 = codigos.count(429)
check("al saturar llega el 429", n_429 >= 1, f"{len(codigos)} requests, {n_429} × 429")
check("las primeras respuestas son 200", codigos[0] == 200 and codigos[1] == 200, str(codigos[:6]))

print(f"\n{'=' * 72}")
print(f"RESULTADO: {PASSED} OK · {FAILED} FAIL")
print("=" * 72)

# ── 4. Limpieza total: el seed en modo --limpiar borra evento + filas ──
import subprocess
try:
    out = subprocess.run(
        ["bun", "scripts/seed-check-cedula.ts", "--limpiar"],
        capture_output=True, text=True, timeout=120,
    ).stdout.strip().splitlines()[-1]
    d = json.loads(out) if out else {}
    print(f"[cleanup] bun seed --limpiar → {d}")
    if not d.get("limpiado"):
        FAILED += 1
        print("  FAIL cleanup no confirmó")
    else:
        PASSED += 1
        print("  OK   0 filas residuales del evento E2E")
except Exception as e:
    FAILED += 1
    print(f"  FAIL cleanup: {e}")

print(f"\nRESULTADO FINAL: {PASSED} OK · {FAILED} FAIL")
sys.exit(1 if FAILED else 0)
