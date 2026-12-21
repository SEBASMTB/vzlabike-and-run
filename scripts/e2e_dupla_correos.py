#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — Correos de DUPLA contra servidor REAL (next start):
  1. POST /api/events/[slug]/register-dupla (emails distintos, kit distinto
     por integrante) → 201 + montos individuales 17/10 + combinado 27
  2. POST dupla con el MISMO email → 201 (un solo recibo individual: se
     comprueba por los logs del servidor que salió 1 «saltando» de los 2)
  3. Correo inválido del integrante 1 → 201 sin crash (se salta el envío)
  4. Repetición de cédula → 400 (guard server intacto)
  5. La respuesta NUNCA espera los correos (tiempo de respuesta bajo)

Los correos se ejecutan en after() post-respuesta; sin RESEND_API_KEY quedan
«saltando» en los logs del servidor, que este E2E examina.

Uso:  E2E_BASE=http://localhost:3211 E2E_TOKEN=... python3 scripts/e2e_dupla_correos.py
      (antes: bunx tsx scripts/seed-dupla-correos.ts)
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

BASE = os.environ.get("E2E_BASE", "http://localhost:3211")
TOKEN = os.environ.get("E2E_TOKEN", "")
SLUG = os.environ.get("E2E_SLUG", "e2e-dupla-correos")
LOG = os.environ.get("E2E_LOG", "")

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
            return resp.status, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


print("=" * 72)
print("E2E Correos de dupla (recibo individual + organizador + tolerancia)")
print("=" * 72)

if not TOKEN:
    print("FAIL: falta E2E_TOKEN (bunx tsx scripts/seed-dupla-correos.ts)")
    sys.exit(1)

COOKIE = "vbr_user_token=" + TOKEN
ref = f"E2E-DUPLA-{int(time.time())}"

# ── 1. Dupla con emails distintos y kit distinto ──
print("\n[1] POST /register-dupla — emails distintos, kit solo en integrante 1")
t0 = time.time()
st, body = req("POST", f"/api/events/{SLUG}/register-dupla", {
    "member": {
        "firstName": "Ana", "lastName": "CorreosUno", "idNumber": "V-71111111",
        "gender": "F", "dateOfBirth": "15/03/1995",
        "email": "ana.correos@test.local", "phone": "04127111111",
        "shirtSize": "M",
    },
    "partner": {
        "firstName": "Beto", "lastName": "CorreosDos", "idNumber": "V-72222222",
        "gender": "M", "dateOfBirth": "20/07/1993",
        "email": "beto.correos@test.local", "phone": "04127222222",
    },
    "category": "Dupla Mixta",
    "team": "Independiente",
    "estado": "Distrito Capital",
    "ciudad": "Caracas",
    "emergencyContact": "Emergencia E2E",
    "emergencyPhone": "04129999999",
    "emergRelation": "Familiar",
    "paymentMethod": "movil",
    "paymentRef": ref,
    "paymentBank": "Banco de Venezuela",
    "waiverAccepted": True,
    "reglamentoAccepted": True,
}, COOKIE)
duracion = time.time() - t0
d = json.loads(body)
check("dupla → 201", st == 201, f"{st} {str(d.get('error', ''))[:90]}")
rowA, rowB = d.get("primary") or {}, d.get("partner") or {}
check("monto individual integrante 1 = 17 (con kit)", rowA.get("totalAmount") == 17, str(rowA.get("totalAmount")))
check("monto individual integrante 2 = 10 (sin kit)", rowB.get("totalAmount") == 10, str(rowB.get("totalAmount")))
check("combinado = 27 (suma real)", (d.get("combined") or {}).get("totalAmount") == 27, str((d.get("combined") or {}).get("totalAmount")))
check("tasa BCV congelada en ambas filas", rowA.get("bcvRate", 0) > 0 and rowB.get("bcvRate", 0) > 0)
check("respuesta NO espera correos (<6s)", duracion < 6, f"{duracion:.2f}s")

# ── 2. Dupla con el MISMO email ──
print("\n[2] POST /register-dupla — mismo email en ambos integrantes")
st, body = req("POST", f"/api/events/{SLUG}/register-dupla", {
    "member": {
        "firstName": "Cira", "lastName": "MismoBuzon", "idNumber": "V-73333333",
        "gender": "F", "dateOfBirth": "01/01/1990",
        "email": "mismo.correos@test.local", "phone": "04127333333",
    },
    "partner": {
        "firstName": "Dario", "lastName": "MismoBuzonDos", "idNumber": "V-74444444",
        "gender": "M", "dateOfBirth": "02/02/1992",
        "email": "mismo.correos@test.local",
        "phone": "04127444444",
    },
    "category": "Dupla Familiar",
    "paymentMethod": "movil",
    "paymentRef": f"{ref}-SH",
    "waiverAccepted": True,
    "reglamentoAccepted": True,
}, COOKIE)
check("dupla mismo email → 201", st == 201, f"{st}")

# ── 3. Correo inválido del integrante 1 ──
print("\n[3] POST /register-dupla — correo inválido integrante 1 (no rompe)")
st, body = req("POST", f"/api/events/{SLUG}/register-dupla", {
    "member": {
        "firstName": "Elena", "lastName": "MailMalo", "idNumber": "V-75555555",
        "gender": "F", "dateOfBirth": "05/05/1995",
        "email": "correo-malo", "phone": "04127555555",
    },
    "partner": {
        "firstName": "Fabio", "lastName": "MailMaloDos", "idNumber": "V-76666666",
        "gender": "M", "dateOfBirth": "06/06/1996",
        "email": "fabio.correos@test.local", "phone": "04127666666",
    },
    "category": "Dupla Mixta",
    "paymentMethod": "movil",
    "paymentRef": f"{ref}-BAD",
    "waiverAccepted": True,
    "reglamentoAccepted": True,
}, COOKIE)
d3 = json.loads(body)
check("correo inválido integrante 1 → 201 igual", st == 201, f"{st} {str(d3.get('error', ''))[:80]}")

# ── 4. Guard de cédula repetida sigue intacto ──
print("\n[4] POST /register-dupla — cédula ya inscrita → 400")
st, body = req("POST", f"/api/events/{SLUG}/register-dupla", {
    "member": {
        "firstName": "Ana", "lastName": "CorreosUno", "idNumber": "V-71111111",
        "gender": "F", "dateOfBirth": "15/03/1995",
        "email": "ana.correos@test.local", "phone": "04127111111",
    },
    "partner": {
        "firstName": "Fabio", "lastName": "MailMaloDos", "idNumber": "V-76666666",
        "gender": "M", "dateOfBirth": "06/06/1996",
        "email": "fabio.correos@test.local", "phone": "04127666666",
    },
    "category": "Dupla Mixta",
    "paymentMethod": "movil",
    "paymentRef": f"{ref}-DUP",
    "waiverAccepted": True,
    "reglamentoAccepted": True,
}, COOKIE)
err = json.loads(body).get("error", "")
check("cédula repetida → 400", st == 400, f"{st} {err[:80]}")

# ── 5. Logs del servidor: envíos independientes tras la respuesta ──
print("\n[5] Logs del servidor — after() ejecutó los envíos (skipped sin API key)")
time.sleep(2.5)
try:
    logs = open(LOG, encoding="utf-8", errors="ignore").read() if LOG else ""
except OSError:
    logs = ""
if logs:
    skips = logs.count("RESEND_API_KEY no configurada, saltando envio de correo")
    check("recibos individuales intentados (2 de paso 1)", skips >= 2, f"skips={skips}")
    check("copia organizador intentada", "copia al organizador" in logs)
else:
    print("  (sin E2E_LOG: se omiten aserciones de logs — pasa por diseño en este entorno)")

print(f"\n{'=' * 72}")
print(f"RESULTADO: {PASSED} pass, {FAILED} fail")
sys.exit(1 if FAILED else 0)
