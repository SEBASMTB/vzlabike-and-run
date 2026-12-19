#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E — FIX CASILLA «PERSONA CON DISCAPACIDAD» (Divina Pastora / SILLA legacy).

Replica el bug real de producción:
  - DP legacy: CARRERA 10K con toggle ON y filas «15 - 99 SILLA» M/F SIN el
    marcador isDiscapacidad → antes: sin casilla pública, sin badge morado y
    con SILLA compitiendo en el pool normal (un corredor de 74 años podía caer
    en SILLA en vez de 65+ M).
  - SS flag: «SILLA DE RUEDAS M/F» SÍ marcadas → comportamiento que NUNCA
    debía cambiar (regresión).

Uso:
  npx tsx scripts/seed-discapacidad-legacy.ts   (guardar el USER_COOKIE impreso)
  E2E_TOKEN=<token> python3 scripts/e2e_discapacidad_legacy.py
  (servidor: npx next start -p 3001)
"""
import json
import os
import sys
import time
import urllib.request
import urllib.error

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
TOKEN = os.environ.get("E2E_TOKEN", "")

OK = 0
FAIL = 0


def check(cond, msg, extra=""):
    global OK, FAIL
    if cond:
        OK += 1
        print(f"  OK  {msg}")
    else:
        FAIL += 1
        print(f"  FAIL {msg} — {extra}")


def req(method, path, data=None, cookie=None):
    r = urllib.request.Request(BASE + path, method=method)
    r.add_header("Content-Type", "application/json")
    if cookie:
        r.add_header("Cookie", cookie)
    body = json.dumps(data).encode() if data is not None else None
    try:
        with urllib.request.urlopen(r, body, timeout=60) as resp:
            return resp.status, dict(resp.headers), resp.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


def j(body):
    try:
        return json.loads(body)
    except Exception:
        return {}


def err_of(body):
    d = j(body)
    return d.get("error", body.decode("utf-8", "ignore")[:140])


print("=" * 76)
print("E2E Discapacidad legacy (Divina Pastora SILLA) — casilla + asignación + dorsales")
print("=" * 76)

if not TOKEN:
    print("FAIL: falta E2E_TOKEN (npx tsx scripts/seed-discapacidad-legacy.ts)")
    sys.exit(1)

USER_COOKIE = "vbr_user_token=" + TOKEN

# ══════════════════════════ [A] DP legacy (bug) ══════════════════════════
print("\n[A1] GET /categories DP — la casilla ahora SÍ se ofrece en CARRERA 10K")
st, _, body = req("GET", "/api/events/prueba-dp-legacy-silla/categories")
d = j(body)
check(st == 200, "GET categories → 200", f"{st} {err_of(body)}")
check(d.get("source") == "db", "source=db (categorías reales de BD)", repr(d.get("source")))

dists = {x["label"]: x for x in d.get("distances", [])}
d10 = dists.get("CARRERA 10K", {})
d5 = dists.get("CAMINATA 5K", {})
check(d10.get("discapacidad") is True, "CARRERA 10K expone discapacidad=true (toggle ON + filas SILLA detectadas por nombre)", repr(d10.get("discapacidad")))
check(d5.get("discapacidad") is False, "CAMINATA 5K sigue SIN discapacidad (toggle OFF)", repr(d5.get("discapacidad")))

cats = {c["name"]: c for c in d.get("categories", [])}
silla_m = cats.get("15 - 99 SILLA", {})
silla_f = cats.get("15 - 99 SILLA ", {})
caminata_m = cats.get("15 - 99 CAMINATA", {})
m65 = cats.get("65+ M", {})
check(silla_m.get("isDiscapacidad") is True, "«15 - 99 SILLA» (M) marcada Discapacidad por NOMBRE (tolerante)", repr(silla_m.get("isDiscapacidad")))
check(silla_f.get("isDiscapacidad") is True, "«15 - 99 SILLA » (F, espacio final) marcada Discapacidad", repr(silla_f.get("isDiscapacidad")))
check(caminata_m.get("isDiscapacidad") is False, "«15 - 99 CAMINATA» NO es Discapacidad", repr(caminata_m.get("isDiscapacidad")))
check(m65.get("isDiscapacidad") is False, "«65+ M» NO es Discapacidad", repr(m65.get("isDiscapacidad")))
check(silla_m.get("minAge") == 15 and silla_m.get("maxAge") == 99, "rango de SILLA intacto (15-99)", repr((silla_m.get("minAge"), silla_m.get("maxAge"))))

BASE_REG = {
    "email": "e2e-disc-legacy@vbr-test.local",
    "phone": "0414-555.77.77",
    "registrationType": "self",
    "documentType": "CEDULA",
    "pais": "Venezuela",
    "estado": "Lara",
    "ciudad": "Barquisimeto",
    "waiverAccepted": True,
    # Check obligatorio del Paso 3 (servidor lo EXIGE desde su introducción);
    # este test valida categorías/dorsales, no la aceptación → se envía en True.
    "reglamentoAccepted": True,
    "distanceId": d10.get("id"),
}

# Rate limit del endpoint: 5 inscripciones por minuto por IP → pausa prudente
time.sleep(12)

print("\n[A2] POST /register DP — 74 años (19/10/1953) SIN casilla → 65+ M (no SILLA)")
b = dict(BASE_REG, firstName="Ambrosio", lastName="Setentaycuatro",
         idNumber="V-12.345.601", gender="M", dateOfBirth="1953-10-19",
         category="65+ M", categoryId=m65.get("id"),
         paymentMethod="efectivo", paymentRef="E2EDISCA001")
st, _, body = req("POST", "/api/events/prueba-dp-legacy-silla/register", b, USER_COOKIE)
r = j(body)
check(st in (200, 201), "inscripción aceptada", f"{st} {err_of(body)}")
check(r.get("category") == "65+ M", "categoría asignada = 65+ M", repr(r.get("category")))
check(r.get("discapacidad") in (False, None), "inscripción SIN marca discapacidad", repr(r.get("discapacidad")))

print("\n[A3] POST /register DP — hint SILLA SIN casilla (peor caso, cliente manipulado) → el servidor REASIGNA a 65+ M")
time.sleep(12)
b = dict(BASE_REG, firstName="Bernardo", lastName="HintSilla",
         idNumber="V-12.345.602", gender="M", dateOfBirth="1953-10-19",
         category="15 - 99 SILLA", categoryId=silla_m.get("id"),
         paymentMethod="efectivo", paymentRef="E2EDISCA002")
st, _, body = req("POST", "/api/events/prueba-dp-legacy-silla/register", b, USER_COOKIE)
r = j(body)
check(st in (200, 201), "inscripción aceptada", f"{st} {err_of(body)}")
check(r.get("category") == "65+ M", "hint SILLA reasignado → 65+ M (nadie cae en Discapacidad sin la casilla)", repr(r.get("category")))

print("\n[A4] POST /register DP — 74 años CON casilla → «15 - 99 SILLA» (M) + marca")
time.sleep(12)
b = dict(BASE_REG, firstName="Carlos", lastName="EnSilla",
         idNumber="V-12.345.603", gender="M", dateOfBirth="1953-10-19",
         category="15 - 99 SILLA", categoryId=silla_m.get("id"),
         discapacidad=True,
         paymentMethod="efectivo", paymentRef="E2EDISCA003")
st, _, body = req("POST", "/api/events/prueba-dp-legacy-silla/register", b, USER_COOKIE)
r = j(body)
check(st in (200, 201), "inscripción aceptada", f"{st} {err_of(body)}")
check(r.get("category") == "15 - 99 SILLA", "categoría = «15 - 99 SILLA» (M)", repr(r.get("category")))
check(r.get("discapacidad") is True, "Registration.discapacidad = true (fecha de nacimiento real intacta)", repr(r.get("discapacidad")))

print("\n[A5] POST /register DP — 74 años F con casilla → «15 - 99 SILLA » (F, espacio final respetado)")
time.sleep(12)
b = dict(BASE_REG, firstName="Doris", lastName="EnSillaF",
         idNumber="V-12.345.604", gender="F", dateOfBirth="1953-10-19",
         category="15 - 99 SILLA ", categoryId=silla_f.get("id"),
         discapacidad=True,
         paymentMethod="efectivo", paymentRef="E2EDISCA004")
st, _, body = req("POST", "/api/events/prueba-dp-legacy-silla/register", b, USER_COOKIE)
r = j(body)
check(st in (200, 201), "inscripción aceptada", f"{st} {err_of(body)}")
check((r.get("category") or "") == "15 - 99 SILLA ", "categoría = fila F (espacio final intacto)", repr(r.get("category")))

print("\n[A6] POST /register DP — 30 años M sin casilla → 30-34 M (pool normal sano)")
time.sleep(12)
m3034 = cats.get("30-34 M", {})
b = dict(BASE_REG, firstName="Eduardo", lastName="Treinta",
         idNumber="V-12.345.605", gender="M", dateOfBirth="1996-05-05",
         category="30-34 M", categoryId=m3034.get("id"),
         paymentMethod="efectivo", paymentRef="E2EDISCA005")
st, _, body = req("POST", "/api/events/prueba-dp-legacy-silla/register", b, USER_COOKIE)
r = j(body)
check(st in (200, 201), "inscripción aceptada", f"{st} {err_of(body)}")
check(r.get("category") == "30-34 M", "categoría = 30-34 M", repr(r.get("category")))

print("\n[A7] POST /register DP — nombre de categoría inexistente → el servidor reasigna 65+ M (rango más estrecho del pool normal)")
time.sleep(12)
b = dict(BASE_REG, firstName="Fernando", lastName="SinCategoria",
         idNumber="V-12.345.606", gender="M", dateOfBirth="1953-10-19",
         category="CATEGORIA QUE NO EXISTE", paymentMethod="efectivo", paymentRef="E2EDISCA006")
st, _, body = req("POST", "/api/events/prueba-dp-legacy-silla/register", b, USER_COOKIE)
r = j(body)
check(st in (200, 201), "inscripción aceptada", f"{st} {err_of(body)}")
check(r.get("category") == "65+ M", "auto-asignación del servidor = 65+ M", repr(r.get("category")))

# ═══════════════════ [B] SS flag (regresión exacta) ═══════════════════
print("\n[B1] GET /categories SS gemelo — San Sebastián NO cambia")
st, _, body = req("GET", "/api/events/prueba-ss-flag-silla/categories")
d = j(body)
dists = {x["label"]: x for x in d.get("distances", [])}
check(dists.get("10K", {}).get("discapacidad") is True, "10K discapacidad=true (como siempre)", repr(dists.get("10K", {}).get("discapacidad")))
scats = {c["name"]: c for c in d.get("categories", [])}
check(scats.get("SILLA DE RUEDAS M", {}).get("isDiscapacidad") is True, "«SILLA DE RUEDAS M» marcada (flag BD)", repr(scats.get("SILLA DE RUEDAS M", {}).get("isDiscapacidad")))
check(scats.get("MASTER D (55-99) M", {}).get("isDiscapacidad") is False, "MASTER D sigue normal", repr(scats.get("MASTER D (55-99) M", {}).get("isDiscapacidad")))

print("\n[B2] POST /register SS — 74 años sin casilla → MASTER D (55-99) M")
time.sleep(12)
md = scats.get("MASTER D (55-99) M", {})
ss10 = dists.get("10K", {})
b = dict(BASE_REG, distanceId=ss10.get("id"),
         firstName="Gustavo", lastName="MasterD",
         idNumber="V-12.345.607", gender="M", dateOfBirth="1953-10-19",
         category="MASTER D (55-99) M", categoryId=md.get("id"),
         paymentMethod="efectivo", paymentRef="E2EDISCA007")
st, _, body = req("POST", "/api/events/prueba-ss-flag-silla/register", b, USER_COOKIE)
r = j(body)
check(st in (200, 201), "inscripción aceptada", f"{st} {err_of(body)}")
check(r.get("category") == "MASTER D (55-99) M", "categoría = MASTER D (55-99) M", repr(r.get("category")))

print("\n[B3] POST /register SS — con casilla → SILLA DE RUEDAS M")
time.sleep(12)
srm = scats.get("SILLA DE RUEDAS M", {})
b = dict(BASE_REG, distanceId=ss10.get("id"),
         firstName="Hugo", lastName="SillaFlag",
         idNumber="V-12.345.608", gender="M", dateOfBirth="1953-10-19",
         category="SILLA DE RUEDAS M", categoryId=srm.get("id"),
         discapacidad=True,
         paymentMethod="efectivo", paymentRef="E2EDISCA008")
st, _, body = req("POST", "/api/events/prueba-ss-flag-silla/register", b, USER_COOKIE)
r = j(body)
check(st in (200, 201), "inscripción aceptada", f"{st} {err_of(body)}")
check(r.get("category") == "SILLA DE RUEDAS M", "categoría = SILLA DE RUEDAS M", repr(r.get("category")))

# ════════════════ [C] Self-heal del panel (bulk API) ════════════════
print("\n[C1] POST bulk SIN el flag en el cuerpo → la fila SILLA se persiste MARCADA (self-heal, conservando ID y tramo)")
# Cookie admin: leer TODOS los headers Set-Cookie (dict() puede colapsarlos)
_r = urllib.request.Request(BASE + "/api/admin/auth", method="POST")
_r.add_header("Content-Type", "application/json")
try:
    with urllib.request.urlopen(_r, json.dumps({"password": os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"}).encode(), timeout=60) as resp:
        _st = resp.status
        _set_cookies = resp.headers.get_all("Set-Cookie") or []
except urllib.error.HTTPError as e:
    _st = e.code
    _set_cookies = e.headers.get_all("Set-Cookie") or []
admin_cookie = ""
for sc in _set_cookies:
    if sc.strip().startswith("admin_token="):
        admin_cookie = sc.split(";")[0].strip()
        break
check(_st == 200 and admin_cookie.startswith("admin_token="), "sesión admin obtenida", f"{_st} cookies={_set_cookies}")

st, _, body = req("GET", "/api/events/prueba-dp-legacy-silla")
dp_id = j(body).get("id")
check(bool(dp_id), "id del evento DP obtenido", repr(dp_id)[:40])

# Payload como el panel real: TODAS las filas con su id, precio y tramo
# Desde–Hasta (el GET público no expone bibStart/bibEnd → se conocen del seed)
tramos = {"65+ M": (950, 959), "15 - 99 SILLA": (900, 909), "15 - 99 SILLA ": (910, 919)}
dp_rows = [
    {"id": c["id"], "name": c["name"], "minAge": c["minAge"], "maxAge": c["maxAge"],
     "gender": c["gender"], "price": c["price"], "distanceId": c["distanceId"], "orden": i,
     **({"bibStart": tramos[c["name"]][0], "bibEnd": tramos[c["name"]][1]} if c["name"] in tramos else {})}
    for i, c in enumerate(cats.values())
]
st, _, body = req("POST", f"/api/admin/events/{dp_id}/categories/bulk", {"categories": dp_rows}, admin_cookie)
check(st in (200, 201), "bulk guardado (filas actualizadas conservando ID)", f"{st} {err_of(body)}")

st, _, body = req("GET", "/api/events/prueba-dp-legacy-silla/categories")
d = j(body)
cats2 = {c["name"]: c for c in d.get("categories", [])}
check(cats2.get("15 - 99 SILLA", {}).get("isDiscapacidad") is True, "post-bulk: «15 - 99 SILLA» (M) marcada en BD (self-heal)", repr(cats2.get("15 - 99 SILLA", {}).get("isDiscapacidad")))
check(cats2.get("15 - 99 SILLA ", {}).get("isDiscapacidad") is True, "post-bulk: «15 - 99 SILLA » (F) marcada en BD", repr(cats2.get("15 - 99 SILLA ", {}).get("isDiscapacidad")))
check(cats2.get("15 - 99 SILLA", {}).get("id") == silla_m.get("id"), "ID de la fila CONSERVADO (inscripciones y tramo intactos)", repr(cats2.get("15 - 99 SILLA", {}).get("id") == silla_m.get("id")))

print("\n" + "=" * 76)
print(f"RESULTADO: {OK} OK / {FAIL} FAIL")
print("=" * 76)
sys.exit(1 if FAIL else 0)
