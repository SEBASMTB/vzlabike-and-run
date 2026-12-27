#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — Edad de competencia por Año Calendario (regla general por evento):
  1. GET /api/events/[slug]/categories expone ageCalcMode (calendar_year default,
     event_day cuando el evento lo configuró)
  2. Regla AÑO CALENDARIO (default): nacido 31/12/2015 para evento 2030 →
     edad de competencia 15 → SÍ puede inscribirse (categoría Juvenil auto)
  3. Regla FECHA EXACTA: el mismo muchacho en el evento event_day → 14 años
     al día de la carrera → 400 «no entra en ninguna categoría»
  4. Ni por año calendario llega (nacido 2016 → 14) → 400 en ambos eventos
  5. Reasignación automática backend: 30 años que envía «Juvenil Varones» →
     la inscripción nace en «Master Varones» (la fila que sí le corresponde)
  6. Dupla compartida: 30 + 14(calendario) → 400 (ninguna fila acepta a ambos);
     25 + 16 → 201 en «Libre»
  7. Evento sin categorías configuradas → fallback estándar, adulto registra OK
  8. Sin sesión → 401
  9. Limpieza total (eventos, inscripciones, Runner, User)

Uso:  E2E_BASE=http://localhost:3001 python3 scripts/e2e_edad_competencia.py
      (antes: bun scripts/seed-edad-competencia.ts → exporta E2E_TOKEN)
"""
import json
import os
import sqlite3
import sys
import time
import urllib.request
import urllib.error

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
DB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "db", "custom.db")
TOKEN = os.environ.get("E2E_TOKEN", "")

SLUGS = ["e2e-edad-cal", "e2e-edad-dia", "e2e-edad-sincat"]
EVENT_IDS = ["e2e-edad-cal-id", "e2e-edad-dia-id", "e2e-edad-sincat-id"]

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


print("=" * 72)
print("E2E Edad de competencia — Año Calendario (default) configurable por evento")
print("=" * 72)

if not TOKEN:
    print("FAIL: falta E2E_TOKEN (bun scripts/seed-edad-competencia.ts)")
    sys.exit(1)

USER_COOKIE = "vbr_user_token=" + TOKEN

# ── 1. La regla llega al formulario público ──
print("\n[1] GET /categories — ageCalcMode expuesto por evento")
st, hd, body = req("GET", "/api/events/e2e-edad-cal/categories")
d = json.loads(body)
check("calendario → 200", st == 200, str(st))
check('calendario expone ageCalcMode="calendar_year"', d.get("ageCalcMode") == "calendar_year", repr(d.get("ageCalcMode")))
check("calendario sirve 7 categorías 15+ de BD (source=db)", d.get("source") == "db" and len(d.get("categories", [])) == 7, f"source={d.get('source')} n={len(d.get('categories', []))}")
check("eventDate incluido en la respuesta", "eventDate" in d, str(d.get("eventDate"))[:24])

st, hd, body = req("GET", "/api/events/e2e-edad-dia/categories")
d2 = json.loads(body)
check('fecha exacta expone ageCalcMode="event_day"', d2.get("ageCalcMode") == "event_day", repr(d2.get("ageCalcMode")))

st, hd, body = req("GET", "/api/events/e2e-edad-cal")
det = json.loads(body)
check("detalle público incluye ageCalcMode (vía de datos del wizard)", det.get("ageCalcMode") == "calendar_year", repr(det.get("ageCalcMode")))

# ── 2. CASO ESTRELLA — Año Calendario: cumple 15 dentro del año del evento ──
# Nacido 31/12/2015, evento 15/03/2030: edad real hoy ~10 (sanity 5-100 OK),
# edad de competencia 2030-2015 = 15 → entra en «Juvenil Varones» (15-18).
print("\n[2] POST /register — año calendario: 15 por calendario SÍ inscribe")
B14 = {
    "firstName": "Miguel", "lastName": "CumpleQuince",
    "email": "e2e-edad-kid@vbr-test.local",
    "phone": "0412-555.10.15",
    "idNumber": "V-31.111.001",
    "gender": "M",
    "dateOfBirth": "2015-12-31",
    "registrationType": "self",
    "documentType": "CEDULA",
    "pais": "Venezuela",
    "estado": "Distrito Capital",
    "ciudad": "Caracas",
    "waiverAccepted": True,
    "reglamentoAccepted": True,
}
b = dict(B14, category="Juvenil Varones", paymentMethod="movil", paymentRef="E2EEDADCAL01", paymentBank="Banesco")
st, hd, body = req("POST", "/api/events/e2e-edad-cal/register", b, USER_COOKIE)
ok = {}
try:
    ok = json.loads(body)
except Exception:
    pass
check("nacido 31/12/2015 en evento calendario → 201", st in (200, 201), f"{st} {err_of(body)[:100]}")
check("categoría por calendario = Juvenil Varones (15-18) aceptada", ok.get("category") == "Juvenil Varones", repr(ok.get("category")))

# ── 3. El MISMO muchacho en el evento FECHA EXACTA → 14 años → 400 ──
print("\n[3] POST /register — fecha exacta: el mismo muchacho → bloqueado")
b = dict(B14, category="Libre", paymentMethod="movil", paymentRef="E2EEDADDIA01")
st, hd, body = req("POST", "/api/events/e2e-edad-dia/register", b, USER_COOKIE)
err = err_of(body)
check("nacido 31/12/2015 en evento fecha-exacta → 400", st == 400, f"{st} {err[:100]}")
check("mensaje clara de edad de competencia", "edad de competencia" in err, err[:110])
check("menciona la edad mínima del evento (15 años)", "edad mínima del evento (15 años)" in err, err[:130])

# ── 4. Ni por año calendario llega (nacido 2016 → 14) → 400 en ambos ──
print("\n[4] POST /register — 14 ni por calendario → 400 en ambas reglas")
B13 = dict(B14, dateOfBirth="2016-06-01", idNumber="V-31.111.002", lastName="CumpleCatorce")
b = dict(B13, category="Libre", paymentMethod="movil", paymentRef="E2EEDADCAL02")
st, hd, body = req("POST", "/api/events/e2e-edad-cal/register", b, USER_COOKIE)
err = err_of(body)
check("nacido 2016 en evento calendario → 400", st == 400, f"{st} {err[:100]}")
check("mensaje de edad mínima del evento (15 años)", "edad mínima del evento (15 años)" in err, err[:130])
b = dict(B13, category="Libre", paymentMethod="movil", paymentRef="E2EEDADDIA02")
st, hd, body = req("POST", "/api/events/e2e-edad-dia/register", b, USER_COOKIE)
check("nacido 2016 en evento fecha-exacta → 400", st == 400, str(st))

# ── 5. Reasignación automática: 30 años que envía «Juvenil Varones» ──
# Nacido 2000-01-01 → competencia 2030-2000 = 30. Juvenil (15-18) NO le
# corresponde: el backend reasigna a «Master Varones» (30-99, fila que sí
# encaja) ANTES del snapshot de precio.
print("\n[5] POST /register — reasignación automática a la categoría correcta")
B30 = {
    "firstName": "Elena", "lastName": "Reasignada",
    "email": "e2e-edad-m30@vbr-test.local",
    "phone": "0414-555.30.30",
    "idNumber": "V-31.111.003",
    "gender": "F",
    "dateOfBirth": "2000-01-01",
    "registrationType": "self",
    "documentType": "CEDULA",
    "pais": "Venezuela",
    "estado": "Distrito Capital",
    "ciudad": "Caracas",
    "waiverAccepted": True,
    "reglamentoAccepted": True,
}
b = dict(B30, category="Juvenil Damas", paymentMethod="movil", paymentRef="E2EEDADRE01")
st, hd, body = req("POST", "/api/events/e2e-edad-cal/register", b, USER_COOKIE)
ok = {}
try:
    ok = json.loads(body)
except Exception:
    pass
check("30 años enviando «Juvenil Damas» → 201 (no se rechaza)", st in (200, 201), f"{st} {err_of(body)[:100]}")
check("categoría reasignada a la fila correcta = Master Damas", ok.get("category") == "Master Damas", repr(ok.get("category")))

# ── 6. Adulto en evento con categorías: nombre correcto se respeta [ventana nueva] ──
print("\n[6] POST /register — adulto 25 enviando su categoría correcta [ventana nueva]")
time.sleep(62)
B25 = dict(B30, dateOfBirth="2005-03-01", idNumber="V-31.111.004", firstName="Carla", lastName="Veinticinco", email="e2e-edad-m25@vbr-test.local")
b = dict(B25, category="Élite Damas", paymentMethod="movil", paymentRef="E2EEDADAD01")
st, hd, body = req("POST", "/api/events/e2e-edad-cal/register", b, USER_COOKIE)
ok = {}
try:
    ok = json.loads(body)
except Exception:
    pass
check("25 años → 201", st in (200, 201), f"{st} {err_of(body)[:100]}")
check("categoría respetada = Élite Damas (19-29)", ok.get("category") == "Élite Damas", repr(ok.get("category")))

# ── 6b. Nombre sin match en BD → auto-asignación backend por edad ──
print("\n[6b] POST /register — nombre sin match → auto-asignación backend")
B25B = dict(B25, idNumber="V-31.111.012", lastName="SinMatch")
b = dict(B25B, category="Categoría Inventada X", paymentMethod="movil", paymentRef="E2EEDADAD02")
st, hd, body = req("POST", "/api/events/e2e-edad-cal/register", b, USER_COOKIE)
ok = {}
try:
    ok = json.loads(body)
except Exception:
    pass
check("25 años con nombre sin match → 201", st in (200, 201), f"{st} {err_of(body)[:100]}")
check("auto-asignada = Élite Damas (rango más estrecho que encaja)", ok.get("category") == "Élite Damas", repr(ok.get("category")))

# ── 7. Evento SIN categorías configuradas → fallback estándar, sin bloqueo ──
print("\n[7] POST /register — evento sin categorías: fallback estándar")
b = dict(B25, category="Libre", paymentMethod="movil", paymentRef="E2EEDADSIN01")
st, hd, body = req("POST", "/api/events/e2e-edad-sincat/register", b, USER_COOKIE)
ok = {}
try:
    ok = json.loads(body)
except Exception:
    pass
check("25 años en evento sin categorías → 201", st in (200, 201), f"{st} {err_of(body)[:100]}")
check("recibe la categoría estándar enviada (fallback sin bloqueo)", ok.get("category") == "Libre", repr(ok.get("category")))

# ── 8. Dupla: categoría COMPARTIDA bajo la regla del evento ──
print("\n[8] POST /register-dupla — regla conjunta de edades")
MEMBER30 = {
    "firstName": "Dupla", "lastName": "Treinta", "idNumber": "V-31.111.005",
    "documentType": "CEDULA", "gender": "M", "dateOfBirth": "2000-01-01",
    "email": "e2e-edad-d1@vbr-test.local", "phone": "0414-111.30.30",
}
PARTNER14 = {
    "firstName": "Dupla", "lastName": "Menor", "idNumber": "V-31.111.006",
    "documentType": "CEDULA", "gender": "F", "dateOfBirth": "2016-06-01",
    "email": "e2e-edad-d2@vbr-test.local", "phone": "0414-111.14.14",
}
PARTNER16 = {
    "firstName": "Dupla", "lastName": "Dieciseis", "idNumber": "V-31.111.007",
    "documentType": "CEDULA", "gender": "F", "dateOfBirth": "2014-06-01",
    "email": "e2e-edad-d3@vbr-test.local", "phone": "0414-111.16.16",
}
b = dict({"member": MEMBER30, "partner": PARTNER14, "category": "Libre",
          "estado": "Distrito Capital", "ciudad": "Caracas", "pais": "Venezuela"},
         paymentMethod="movil", paymentRef="E2EEDADDUP01", waiverAccepted=True, reglamentoAccepted=True)
st, hd, body = req("POST", "/api/events/e2e-edad-cal/register-dupla", b, USER_COOKIE)
err = err_of(body)
check("dupla 30 + 14(calendario) → 400 (ninguna fila acepta a ambos)", st == 400, f"{st} {err[:110]}")
# El piso DINÁMICO del evento (categorías del panel: 15+) rechaza al menor
# ANTES del chequeo conjunta — mismo 400, motivo más preciso.
check("motivo cita la edad mínima del evento (15 años)", "15 años" in err, err[:110])

b = dict({"member": MEMBER30, "partner": PARTNER16, "category": "Libre",
          "estado": "Distrito Capital", "ciudad": "Caracas", "pais": "Venezuela"},
         paymentMethod="movil", paymentRef="E2EEDADDUP02", waiverAccepted=True, reglamentoAccepted=True)
st, hd, body = req("POST", "/api/events/e2e-edad-cal/register-dupla", b, USER_COOKIE)
check("dupla 30 + 16 → 201 (Libre 15-99 acepta a ambos)", st in (200, 201), f"{st} {err_of(body)[:110]}")

# ── 9. Grupo: participante menor bloquea TODO el grupo [ventana nueva] ──
print("\n[9] POST /register-group — participante 14 bloquea el grupo [ventana nueva]")
time.sleep(62)
GRUPO_OK = {
    "firstName": "Grupo", "lastName": "Adulto", "idNumber": "V-31.111.008",
    "gender": "M", "dateOfBirth": "1995-05-05", "category": "Libre",
}
GRUPO_KID = {
    "firstName": "Grupo", "lastName": "Menor", "idNumber": "V-31.111.009",
    "gender": "F", "dateOfBirth": "2016-06-01", "category": "Libre",
}
b = {
    "participants": [GRUPO_OK, GRUPO_KID],
    "email": "e2e-edad-resp@vbr-test.local",
    "phone": "0414-999.88.77",
    "paymentMethod": "movil",
    "paymentRef": "E2EEDADGRP01",
    "waiverAccepted": True,
    "reglamentoAccepted": True,
    "estado": "Distrito Capital",
    "ciudad": "Caracas",
    "pais": "Venezuela",
}
st, hd, body = req("POST", "/api/events/e2e-edad-cal/register-group", b, USER_COOKIE)
err = err_of(body)
check("grupo con participante 14 → 400 (grupo rechazado completo)", st == 400, f"{st} {err[:110]}")
check("el mensaje identifica al participante", "Grupo Menor" in err, err[:110])

# ── 9b. Grupo completo válido → 201 para los 2 ──
b2 = dict(b)
b2["participants"] = [
    dict(GRUPO_OK, idNumber="V-31.111.010"),
    dict(GRUPO_KID, dateOfBirth="2014-06-01", idNumber="V-31.111.011"),
]
b2["paymentRef"] = "E2EEDADGRP02"
st, hd, body = req("POST", "/api/events/e2e-edad-cal/register-group", b2, USER_COOKIE)
check("grupo 35 + 16(calendario) → 201 (ambos en Libre)", st in (200, 201), f"{st} {err_of(body)[:110]}")

# ── 10. Sin sesión → 401 [ventana nueva] ──
print("\n[10] POST /register sin sesión → 401 (gate intacto) [ventana nueva]")
time.sleep(62)
b = dict(B14, category="", paymentMethod="movil", paymentRef="E2EEDADNOAUTH")
st, hd, body = req("POST", "/api/events/e2e-edad-cal/register", b)
check("sin cookie → 401/403 (no registra)", st in (401, 403), str(st))

# ── 11. Limpieza total ──
print("\n[11] Limpieza: eventos + inscripciones + Runner + User al snapshot")
con = sqlite3.connect(DB)
cur = con.cursor()
cur.execute("DELETE FROM Registration WHERE eventId IN (%s)" % ",".join("?" * len(EVENT_IDS)), EVENT_IDS)
cur.execute("DELETE FROM EventDistance WHERE eventId IN (%s)" % ",".join("?" * len(EVENT_IDS)), EVENT_IDS)
cur.execute("DELETE FROM Category WHERE eventId IN (%s)" % ",".join("?" * len(EVENT_IDS)), EVENT_IDS)
cur.execute("DELETE FROM Event WHERE slug IN (%s)" % ",".join("?" * len(SLUGS)), SLUGS)
cur.execute("DELETE FROM User WHERE email = 'e2e-edad-user@vbr-test.local'")
cur.execute("DELETE FROM Runner WHERE cedula = 'V-28.876.543' OR email LIKE 'e2e-edad-%'")
con.commit()
rest = cur.execute("SELECT COUNT(*) FROM Event WHERE slug IN (%s)" % ",".join("?" * len(SLUGS)), SLUGS).fetchone()[0]
regs = cur.execute("SELECT COUNT(*) FROM Registration WHERE paymentRef LIKE 'E2EEDAD%'").fetchone()[0]
users = cur.execute("SELECT COUNT(*) FROM User WHERE email LIKE 'e2e-edad-%'").fetchone()[0]
runners = cur.execute("SELECT COUNT(*) FROM Runner WHERE email LIKE 'e2e-edad-%'").fetchone()[0]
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
