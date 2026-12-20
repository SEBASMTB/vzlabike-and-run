#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — Métodos y pasarelas de pago respetados (bug del filtro ignorado):
  1. Sesión de corredor (Runner + User sembrados por seed-metodos-pago.ts)
  2. GET /api/events/[slug] expone paymentMethodsEnabled tal cual se guardó
     (la vía de datos que alimenta el wizard público — BUG: el cliente lo
      descartaba y el wizard pintaba SIEMPRE las 5 tarjetas)
  3. Guard server-side en /register (individual, dupla y grupo):
     - método DESHABILITADO → 400 «no está disponible para este evento»
     - método HABILITADO → pasa el guard (registro completo 200)
     - evento legado "" → catálogo completo, cualquier método pasa
  4. Limpieza total (eventos, inscripciones, Runner, User, categorías, distancias)

Uso:  E2E_BASE=http://localhost:3001 python3 scripts/e2e_metodos_pago.py
      (antes: bun scripts/seed-metodos-pago.ts  → exporta E2E_TOKEN)
"""
import json
import os
import sqlite3
import sys
import urllib.request
import urllib.error

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
DB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "db", "custom.db")
TOKEN = os.environ.get("E2E_TOKEN", "")

SLUGS = ["e2e-pago-solo", "e2e-pago-multi", "e2e-pago-legacy"]
EVENT_IDS = ["e2e-pago-solo-id", "e2e-pago-multi-id", "e2e-pago-legacy-id"]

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


print("=" * 72)
print("E2E Métodos de pago habilitados (filtro del wizard + guard server)")
print("=" * 72)

if not TOKEN:
    print("FAIL: falta E2E_TOKEN (bun scripts/seed-metodos-pago.ts)")
    sys.exit(1)

USER_COOKIE = "vbr_user_token=" + TOKEN

# ── 1. La vía de datos del wizard: paymentMethodsEnabled llega al cliente ──
print("\n[1] GET /api/events/[slug] — paymentMethodsEnabled tal cual se guardó")
st, hd, body = req("GET", "/api/events/e2e-pago-solo")
d_solo = json.loads(body)
check("detalle solo → 200", st == 200, str(st))
check('solo expone ["movil"]', d_solo.get("paymentMethodsEnabled") == '["movil"]', repr(d_solo.get("paymentMethodsEnabled")))
check("solo lleva su cuenta Pago Móvil (paso 3)", "Pago Móvil Banco de Venezuela" in str(d_solo.get("paymentAccounts", "")))

st, hd, body = req("GET", "/api/events/e2e-pago-multi")
d_multi = json.loads(body)
check('multi expone ["movil","zelle","binance"] (orden preservado)', d_multi.get("paymentMethodsEnabled") == '["movil","zelle","binance"]', repr(d_multi.get("paymentMethodsEnabled")))

st, hd, body = req("GET", "/api/events/e2e-pago-legacy")
d_legacy = json.loads(body)
check("legado expone '' (catálogo completo)", d_legacy.get("paymentMethodsEnabled") == "", repr(d_legacy.get("paymentMethodsEnabled")))

# ── 2. Guard server-side: /register rechaza método deshabilitado ──
# NOTA rate limit: RATE_LIMITS.register = 5 POST/minuto por IP. Esta suite
# agrupa sus POST en 2 ventanas de ≤5 con una pausa intermedia.
print("\n[2] POST /register — método deshabilitado → 400 (guard nuevo)")
BASE_BODY = {
    "firstName": "E2E",
    "lastName": "MetodosPago",
    "email": "e2e-pago-user@vbr-test.local",
    "phone": "0424-776.61.48",
    "idNumber": "V-28.765.432",
    "gender": "M",
    "dateOfBirth": "1990-06-15",
    "category": "Libre",
    "registrationType": "self",
    "documentType": "CEDULA",
    "pais": "Venezuela",
    "estado": "Carabobo",
    "ciudad": "Valencia",
    "waiverAccepted": True,
    "reglamentoAccepted": True,
}

b = dict(BASE_BODY, paymentMethod="zelle", paymentRef="E2EZELLE01")
st, hd, body = req("POST", "/api/events/e2e-pago-solo/register", b, USER_COOKIE)
err = ""
try:
    err = json.loads(body).get("error", "")
except Exception:
    pass
check("zelle en evento solo-movil → 400", st == 400, f"{st} {err}")
check("mensaje del guard presente", "no está disponible" in err, err[:80])

b = dict(BASE_BODY, paymentMethod="transferencia", paymentRef="E2ETRANS01")
st, hd, body = req("POST", "/api/events/e2e-pago-multi/register", b, USER_COOKIE)
try:
    err = json.loads(body).get("error", "")
except Exception:
    pass
check("transferencia en evento 3-métodos → 400", st == 400, f"{st} {err}")

# ── 3. Guard también en dupla (mismo contrato) ──
print("\n[3] POST /register-dupla — método deshabilitado → 400")
MEMBER = {
    "firstName": "E2E", "lastName": "MetodosPago", "idNumber": "V-28.765.432",
    "documentType": "CEDULA", "gender": "M", "dateOfBirth": "1990-06-15",
    "email": "e2e-pago-user@vbr-test.local", "phone": "0424-776.61.48",
}
PARTNER = {
    "firstName": "Dupla", "lastName": "E2E", "idNumber": "V-28.999.001",
    "documentType": "CEDULA", "gender": "F", "dateOfBirth": "1991-01-01",
    "email": "e2e-pago-dupla@vbr-test.local", "phone": "0414-111.22.33",
}
b = dict({"member": MEMBER, "partner": PARTNER, "category": "Libre",
          "estado": "Carabobo", "ciudad": "Valencia", "pais": "Venezuela"},
         paymentMethod="divisas", paymentRef="E2EDUPLA01", waiverAccepted=True,
         reglamentoAccepted=True)
st, hd, body = req("POST", "/api/events/e2e-pago-solo/register-dupla", b, USER_COOKIE)
try:
    err = json.loads(body).get("error", "")
except Exception:
    err = body.decode("utf-8", "ignore")[:80]
check("divisas en dupla solo-movil → 400", st == 400, f"{st} {err[:80]}")
check("guard de dupla con mensaje claro", "no está disponible" in err, err[:80])

# ── 4. Sin sesión → 401 (la sesión sigue siendo obligatoria) ──
print("\n[4] POST /register sin sesión → 401 (gate intacto)")
b = dict(BASE_BODY, paymentMethod="movil", paymentRef="E2ENOGATE01")
st, hd, body = req("POST", "/api/events/e2e-pago-solo/register", b)
check("sin cookie → 401/403 (no registra)", st in (401, 403), str(st))

# ── 5. Método habilitado → el guard NO bloquea (registro completo 200) ──
# Nueva ventana de rate limit (60 s) para no chocar con el tope de 5/min.
print("\n[5] POST /register — método habilitado pasa y registra (200) [ventana nueva]")
import time
time.sleep(62)

b = dict(BASE_BODY, paymentMethod="movil", paymentRef="E2EMOVIL01", paymentBank="Banesco")
st, hd, body = req("POST", "/api/events/e2e-pago-solo/register", b, USER_COOKIE)
ok_json = {}
try:
    ok_json = json.loads(body)
except Exception:
    pass
check("movil en evento solo-movil → 201 Created", st in (200, 201), f"{st} {str(ok_json)[:120]}")
check("registro crea inscripción con método movil", ok_json.get("paymentMethod") == "movil", str(ok_json.get("paymentMethod")))

b = dict(BASE_BODY, paymentMethod="zelle", paymentRef="E2EZELLE02", paymentProof="")
st, hd, body = req("POST", "/api/events/e2e-pago-multi/register", b, USER_COOKIE)
check("zelle en evento 3-métodos → 201 (habilitado)", st in (200, 201), str(st))

# ── 6. Evento legado ("") → catálogo completo, cualquier método pasa ──
print("\n[6] POST /register — evento legado sin selección: catálogo completo")
b = dict(BASE_BODY, paymentMethod="binance", paymentRef="E2EBINANCE01")
st, hd, body = req("POST", "/api/events/e2e-pago-legacy/register", b, USER_COOKIE)
check("binance en legado → 201 (compatibilidad intacta)", st in (200, 201), str(st))

# ── 7. Limpieza total ──
print("\n[7] Limpieza: eventos + inscripciones + Runner + User al snapshot")
con = sqlite3.connect(DB)
cur = con.cursor()
cur.execute("DELETE FROM Registration WHERE eventId IN (%s)" % ",".join("?" * len(EVENT_IDS)), EVENT_IDS)
cur.execute("DELETE FROM EventDistance WHERE eventId IN (%s)" % ",".join("?" * len(EVENT_IDS)), EVENT_IDS)
cur.execute("DELETE FROM Category WHERE eventId IN (%s)" % ",".join("?" * len(EVENT_IDS)), EVENT_IDS)
cur.execute("DELETE FROM Event WHERE slug IN (%s)" % ",".join("?" * len(SLUGS)), SLUGS)
cur.execute("DELETE FROM User WHERE email = 'e2e-pago-user@vbr-test.local'")
cur.execute("DELETE FROM Runner WHERE cedula = 'V-28.765.432' OR email LIKE 'e2e-pago-%'")
con.commit()
rest = cur.execute("SELECT COUNT(*) FROM Event WHERE slug IN (%s)" % ",".join("?" * len(SLUGS)), SLUGS).fetchone()[0]
regs = cur.execute("SELECT COUNT(*) FROM Registration WHERE paymentRef LIKE 'E2E%'").fetchone()[0]
users = cur.execute("SELECT COUNT(*) FROM User WHERE email LIKE 'e2e-pago-%'").fetchone()[0]
runners = cur.execute("SELECT COUNT(*) FROM Runner WHERE cedula = 'V-28.765.432' OR email LIKE 'e2e-pago-%'").fetchone()[0]
con.close()
check("0 eventos E2E restantes", rest == 0, str(rest))
check("0 inscripciones E2E restantes", regs == 0, str(regs))
check("0 usuarios E2E restantes", users == 0, str(users))
check("0 runners E2E restantes", runners == 0, str(runners))

print()
print("=" * 72)
print(f"RESULTADO: {PASSED} OK / {FAILED} FAIL" + (" — TODO OK" if FAILED == 0 else " — HAY FALLOS"))
print("=" * 72)
sys.exit(1 if FAILED else 0)
