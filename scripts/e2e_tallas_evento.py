#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — TALLAS DE FRANELA POR EVENTO (catálogo maestro + legacy):
  A. Configuración por evento: el evento con shirtSizesEnabled=["S","M","L","4"]
     guarda solo tallas habilitadas (M y 4 → 201; XL y XXL → 400 con mensaje).
  B. Evento LEGADO sin configuración NO falla: franela acepta el fallback
     clásico XS–XXL (XXL → 201) y RECHAZA 2XL (no estaba en el catálogo
     histórico); maillot legado acepta 2XL/3XL y rechaza XXL.
  C. Compatibilidad retroactiva: la inscripción LEGADA con shirtSize="XXXL"
     sigue legible — filtro exacto del panel, conteos y exportación Excel.
  D. Panel admin: PUT del editor guarda JSON canónico (SS/XXL descartados),
     el detalle público lo expone, los conteos por talla llegan al panel y
     la exportación respeta el filtro de talla.
  E. Inscripción rápida admin respeta las tallas del evento.
  F. DUPLA: ambas filas guardan tallas habilitadas; una talla inválida en el
     integrante 2 rechaza TODO el registro.

Uso:  bun scripts/seed-tallas-evento.ts  → exporta E2E_TOKEN
      E2E_BASE=http://localhost:3001 python3 scripts/e2e_tallas_evento.py
"""
import json
import os
import sqlite3
import sys
import time
import urllib.request
import urllib.error
import zipfile
import re
from xml.etree import ElementTree as ET

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
DB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "db", "custom.db")
TOKEN = os.environ.get("E2E_TOKEN", "")
SLUG_A = "e2e-tallas-evento"
SLUG_B = "e2e-tallas-legacy"
SLUG_C = "e2e-tallas-maillot"
ID_A = "e2e-tallas-id-a"
ID_B = "e2e-tallas-id-b"
ID_C = "e2e-tallas-id-c"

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


def req(method, path, body=None, cookie=None, raw=False):
    url = BASE + path
    data = json.dumps(body).encode("utf-8") if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    if body is not None:
        r.add_header("Content-Type", "application/json")
    if cookie:
        r.add_header("Cookie", cookie)
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            b = resp.read()
            return resp.status, dict(resp.headers), b if raw else json.loads(b)
    except urllib.error.HTTPError as e:
        b = e.read()
        if raw:
            return e.code, dict(e.headers), b
        try:
            return e.code, dict(e.headers), json.loads(b)
        except Exception:
            return e.code, dict(e.headers), b


def req_register(path, body, cookie, reintentos=3):
    """POST de registro CON reintento: el rate limit es 5/min por IP con
    ventana ALINEADA al reloj (buckets de 60 s) — un 429 espera a la
    ventana siguiente y reintenta (hasta 3 veces) para que la suite sea
    determinista sin importar dónde cae el bucket."""
    st, hd, data = req("POST", path, body, cookie)
    while st == 429 and reintentos > 0:
        reintentos -= 1
        print("  ..   429 rate limit — esperando ventana (65 s)")
        time.sleep(65)
        st, hd, data = req("POST", path, body, cookie)
    return st, hd, data


def cookie_of(headers):
    for k, v in headers.items():
        if k.lower() == "set-cookie":
            mm = re.search(r"admin_token=([^;]+)", v)
            if mm:
                return f"admin_token={mm.group(1)}"
    return ""


def xlsx_cells(data_bytes):
    with zipfile.ZipFile(__import__("io").BytesIO(data_bytes)) as z:
        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
            for si in root.findall("m:si", ns):
                shared.append("".join(t.text or "" for t in si.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")))
        root = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
        ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        rows = []
        for row in root.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}row"):
            vals = []
            for c in row.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}c"):
                v = c.find("m:v", ns)
                if v is None:
                    vals.append("")
                    continue
                if c.get("t") == "s":
                    vals.append(shared[int(v.text)])
                else:
                    vals.append(v.text or "")
            rows.append(vals)
        return rows


print("=" * 72)
print("E2E Tallas por evento: catálogo maestro + compatibilidad legacy")
print("=" * 72)

if not TOKEN:
    print("FAIL: falta E2E_TOKEN (bun scripts/seed-tallas-evento.ts)")
    sys.exit(1)

USER_COOKIE = "vbr_user_token=" + TOKEN

CEDULAS = []


def cedula_nueva():
    n = 27351000 + len(CEDULAS) + 10
    c = f"V-{n}"
    CEDULAS.append(c)
    return c


def body_registro(slug_talla=None, talla=None, extra=None):
    b = {
        "firstName": "E2E",
        "lastName": "Tallas",
        "email": f"e2e-tallas-{len(CEDULAS)}@vbr-test.local",
        "phone": "0412-555.00.00",
        "idNumber": cedula_nueva(),
        "gender": "M",
        "dateOfBirth": "1994-07-20",
        "category": "Libre",
        "registrationType": "self",
        "documentType": "CEDULA",
        "pais": "Venezuela",
        "estado": "Carabobo",
        "ciudad": "Valencia",
        "paymentMethod": "efectivo",
        "waiverAccepted": True,
        "reglamentoAccepted": True,
    }
    if talla is not None:
        b["shirtSize"] = talla
    if extra:
        b.update(extra)
    return b


con = sqlite3.connect(DB)
cur = con.cursor()

# ── 1. El detalle público expone la configuración de tallas ──
print("\n[1] GET /api/events/[slug] — shirtSizesEnabled expuesto")
st, hd, d = req("GET", f"/api/events/{SLUG_A}")
check("detalle evento A → 200", st == 200, str(st))
check(
    'shirtSizesEnabled = ["S","M","L","4"]',
    json.loads(d.get("shirtSizesEnabled") or "[]") == ["S", "M", "L", "4"],
    repr(d.get("shirtSizesEnabled")),
)
st, hd, d = req("GET", f"/api/events/{SLUG_B}")
check(
    'evento legado expone "" (sin configuración)',
    d.get("shirtSizesEnabled") == "",
    repr(d.get("shirtSizesEnabled")),
)

# ── 2. Registro en evento configurado: solo tallas habilitadas ──
print("\n[2] POST /register — evento A (S,M,L,4)")
st, hd, ok = req_register(f"/api/events/{SLUG_A}/register", body_registro(talla="M"), USER_COOKIE)
check("talla M (habilitada) → 201", st in (200, 201), f"{st} {str(ok)[:120]}")
row = cur.execute(
    "SELECT shirtSize FROM Registration WHERE idNumber = ? AND eventId = ?",
    (CEDULAS[-1], ID_A),
).fetchone()
check("BD shirtSize = M", row is not None and row[0] == "M", str(row))

st, hd, ok = req_register(f"/api/events/{SLUG_A}/register", body_registro(talla="4"), USER_COOKIE)
check("talla 4 infantil (habilitada) → 201", st in (200, 201), f"{st} {str(ok)[:120]}")

st, hd, ok = req_register(f"/api/events/{SLUG_A}/register", body_registro(talla="XL"), USER_COOKIE)
check("talla XL NO habilitada → 400", st == 400, f"{st} {str(ok)[:120]}")
check(
    "mensaje menciona las tallas habilitadas (orden del catálogo)",
    "no está disponible" in str(ok.get("error", "")) and "4, S, M, L" in str(ok.get("error", "")),
    str(ok.get("error", ""))[:90],
)

st, hd, ok = req_register(f"/api/events/{SLUG_A}/register", body_registro(talla="XXL"), USER_COOKIE)
check("talla legada XXL rechazada en evento configurado → 400", st == 400, f"{st} {str(ok)[:100]}")

# ── 3. Evento legado SIN configuración: fallback clásico sin fallar ──
print("\n[Pausa 62 s — rate limit 5 POST/min por IP]")
time.sleep(62)
print("\n[3] POST /register — evento B legado (fallback franela XS–XXL)")
st, hd, ok = req_register(f"/api/events/{SLUG_B}/register", body_registro(talla="XXL"), USER_COOKIE)
check("talla XXL del fallback clásico → 201 (sin fallar)", st in (200, 201), f"{st} {str(ok)[:120]}")
row = cur.execute(
    "SELECT shirtSize FROM Registration WHERE idNumber = ? AND eventId = ?",
    (CEDULAS[-1], ID_B),
).fetchone()
check("BD shirtSize = XXL", row is not None and row[0] == "XXL", str(row))

st, hd, ok = req_register(f"/api/events/{SLUG_B}/register", body_registro(talla="2XL"), USER_COOKIE)
check("talla 2XL NO estaba en el catálogo histórico franela → 400", st == 400, f"{st} {str(ok)[:100]}")

# ── 4. Maillot legado: fallback XS–3XL ──
print("\n[4] POST /register — evento C maillot legado (fallback XS–3XL)")
st, hd, ok = req_register(f"/api/events/{SLUG_C}/register", body_registro(talla="3XL"), USER_COOKIE)
check("talla 3XL del fallback maillot → 201", st in (200, 201), f"{st} {str(ok)[:120]}")

st, hd, ok = req_register(f"/api/events/{SLUG_C}/register", body_registro(talla="XXL"), USER_COOKIE)
check("talla XXL rechazada en maillot legado (no estaba en su catálogo) → 400", st == 400, f"{st} {str(ok)[:100]}")

# ── 5. DUPLA en evento configurado: ambas filas con talla habilitada ──
print("\n[Pausa 62 s — rate limit 5 POST/min por IP]")
time.sleep(62)
print("\n[5] POST /register-dupla — tallas de ambos integrantes")
MEMBER = {
    "firstName": "E2E", "lastName": "DuplaTalla", "idNumber": cedula_nueva(),
    "documentType": "CEDULA", "gender": "M", "dateOfBirth": "1994-07-20",
    "email": "e2e-tallas-dupla@vbr-test.local", "phone": "0412-555.11.11",
    "shirtSize": "4",
}
PARTNER = {
    "firstName": "Dupla", "lastName": "DosTallas", "idNumber": cedula_nueva(),
    "documentType": "CEDULA", "gender": "F", "dateOfBirth": "1995-02-02",
    "email": "e2e-tallas-dupla2@vbr-test.local", "phone": "0414-222.33.44",
    "shirtSize": "L",
}
b = dict({"member": MEMBER, "partner": PARTNER, "category": "Libre",
          "estado": "Carabobo", "ciudad": "Valencia", "pais": "Venezuela"},
         paymentMethod="efectivo", waiverAccepted=True, reglamentoAccepted=True)
st, hd, ok = req_register(f"/api/events/{SLUG_A}/register-dupla", b, USER_COOKIE)
check("dupla con tallas 4 y L → 201", st in (200, 201), f"{st} {str(ok)[:120]}")
dupla_rows = cur.execute(
    "SELECT shirtSize FROM Registration WHERE idNumber IN (?, ?) AND eventId = ?",
    (MEMBER["idNumber"], PARTNER["idNumber"], ID_A),
).fetchall()
check(
    "AMBAS filas con su talla (4 y L)",
    sorted(r[0] for r in dupla_rows) == ["4", "L"],
    str(dupla_rows),
)

# Integrante 2 con talla inválida → rechaza todo
MEMBER2 = dict(MEMBER, idNumber=cedula_nueva(), email="e2e-tallas-dupla3@vbr-test.local", shirtSize="M")
PARTNER2 = dict(PARTNER, idNumber=cedula_nueva(), email="e2e-tallas-dupla4@vbr-test.local", shirtSize="XL")
b2 = dict({"member": MEMBER2, "partner": PARTNER2, "category": "Libre",
           "estado": "Carabobo", "ciudad": "Valencia", "pais": "Venezuela"},
          paymentMethod="efectivo", waiverAccepted=True, reglamentoAccepted=True)
st, hd, ok = req_register(f"/api/events/{SLUG_A}/register-dupla", b2, USER_COOKIE)
check("dupla con talla XL en integrante 2 → 400", st == 400, f"{st} {str(ok)[:100]}")
n2 = cur.execute(
    "SELECT COUNT(*) FROM Registration WHERE idNumber IN (?, ?)",
    (MEMBER2["idNumber"], PARTNER2["idNumber"]),
).fetchone()[0]
check("dupla rechazada NO dejó filas", n2 == 0, str(n2))

# ── 6. Panel admin: login + filtro por talla exacta (legacy XXXL) ──
print("\n[6] Panel admin — filtro por talla + conteos")
st, hd, login = req("POST", "/api/admin/auth", {"password": os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"})
admin_cookie = cookie_of(hd)
check("login admin", st == 200 and admin_cookie != "", str(st))

st, hd, d = req("GET", f"/api/admin/registrations?eventId={ID_B}&shirtSize=XXXL", cookie=admin_cookie)
_total = (d.get("pagination") or {}).get("total", d.get("total"))
check("filtro talla=XXXL (legada) devuelve la fila legacy", st == 200 and _total == 1, f"total={_total}")
rows = d.get("registrations") or []
check("la fila legacy conserva XXXL SIN reescritura", rows and rows[0].get("shirtSize") == "XXXL", str(rows[:1]))

st, hd, d = req("GET", f"/api/admin/registrations?eventId={ID_B}", cookie=admin_cookie)
talla_counts = d.get("tallaCounts") or []
check(
    "tallaCounts del evento legado incluye XXXL (conteo por talla)",
    any(tc.get("talla") == "XXXL" and tc.get("count") == 1 for tc in talla_counts),
    json.dumps(talla_counts),
)

st, hd, d = req("GET", f"/api/admin/registrations?eventId={ID_A}&shirtSize=__sin_talla__", cookie=admin_cookie)
check("filtro __sin_talla__ funciona (filas sin talla)", st == 200, str(st))

# ── 7. Exportación Excel con filtro de talla ──
print("\n[7] Exportación Excel — columna Talla Franela + filtro")
st, hd, raw = req(
    "GET",
    f"/api/admin/export/inscripciones?eventId={ID_B}&shirtSize=XXXL",
    cookie=admin_cookie,
    raw=True,
)
check("export con filtro talla → 200", st == 200, str(st))
try:
    sheet = xlsx_cells(raw)
    header = sheet[0] if sheet else []
    idx_talla = header.index("Talla Franela") if "Talla Franela" in header else -1
    check("encabezado 'Talla Franela' presente", idx_talla >= 0, str(header[:14]))
    tallas = [r[idx_talla] for r in sheet[1:] if len(r) > idx_talla]
    check("todas las filas exportadas son XXXL", tallas and all(t == "XXXL" for t in tallas), str(tallas))
except Exception as e:
    check("xlsx legible", False, str(e))

# ── 8. Editor admin: PUT guarda JSON canónico (SS descartado) ──
print("\n[8] PUT /api/admin/events/[id] — normalización de la configuración")
st, hd, ok = req("PUT", f"/api/admin/events/{ID_A}", {"shirtSizesEnabled": ["SS", "M", "XL", "m"]}, admin_cookie)
check("PUT con valores legados/raros → 200", st in (200, 201), f"{st} {str(ok)[:100]}")
st, hd, d = req("GET", f"/api/events/{SLUG_A}")
check(
    "solo maestro queda: [\"M\",\"XL\"] (SS descartado, minúsculas normalizadas, orden catálogo)",
    json.loads(d.get("shirtSizesEnabled") or "[]") == ["M", "XL"],
    repr(d.get("shirtSizesEnabled")),
)

st, hd, ok = req_register(f"/api/events/{SLUG_A}/register", body_registro(talla="L"), USER_COOKIE)
check("talla L ya NO está habilitada tras el PUT → 400", st == 400, f"{st} {str(ok)[:100]}")

# ── 9. Inscripción rápida admin respeta las tallas del evento ──
print("\n[9] POST /api/admin/registrations/quick — tallas por evento")
quick_body = {
    "eventId": ID_A,
    "firstName": "Quick",
    "lastName": "Talla",
    "idNumber": cedula_nueva(),
    "gender": "M",
    "dateOfBirth": "1990-01-01",
    "shirtSize": "Z",
    "paymentMethod": "efectivo",
}
st, hd, ok = req("POST", "/api/admin/registrations/quick", quick_body, admin_cookie)
check("quick con talla inválida Z → 400", st == 400, f"{st} {str(ok)[:100]}")
quick_body["shirtSize"] = "M"
st, hd, ok = req("POST", "/api/admin/registrations/quick", quick_body, admin_cookie)
check("quick con talla M (habilitada) → 200", st in (200, 201), f"{st} {str(ok)[:100]}")
row = cur.execute(
    "SELECT shirtSize FROM Registration WHERE idNumber = ? AND eventId = ?",
    (quick_body["idNumber"], ID_A),
).fetchone()
check("BD quick shirtSize = M", row is not None and row[0] == "M", str(row))

# ── 10. Limpieza total (0 residuos) ──
print("\n[10] Limpieza — 0 residuales")
for eid in [ID_A, ID_B, ID_C]:
    cur.execute("DELETE FROM Registration WHERE eventId = ?", (eid,))
    cur.execute("DELETE FROM Category WHERE eventId = ?", (eid,))
    cur.execute("DELETE FROM EventDistance WHERE eventId = ?", (eid,))
    cur.execute("DELETE FROM Event WHERE id = ?", (eid,))
cur.execute("DELETE FROM Runner WHERE email = 'e2e-tallas-runner@vbr-test.local'")
cur.execute("DELETE FROM User WHERE email = 'e2e-tallas-user@vbr-test.local'")
cur.execute("DELETE FROM Runner WHERE email LIKE 'e2e-tallas-%@vbr-test.local'")
cur.execute("DELETE FROM User WHERE email LIKE 'e2e-tallas-%@vbr-test.local'")
con.commit()
for slug in [SLUG_A, SLUG_B, SLUG_C]:
    n = cur.execute("SELECT COUNT(*) FROM Event WHERE slug = ?", (slug,)).fetchone()[0]
    check(f"evento {slug} eliminado", n == 0, str(n))
n = cur.execute(
    "SELECT COUNT(*) FROM Registration WHERE idNumber LIKE 'V-2735%' OR firstName IN ('E2E','Quick','Legacy','Dupla') AND lastName LIKE '%Talla%'"
).fetchone()[0]
check("0 inscripciones residuales", n == 0, str(n))
n = cur.execute("SELECT COUNT(*) FROM Runner WHERE email LIKE 'e2e-tallas-%' OR email LIKE 'legacy-xxxl%'").fetchone()[0]
check("0 runners residuales", n == 0, str(n))
con.close()

print()
print(f"TOTAL: {PASSED} OK · {FAILED} FAIL" + (" — TODO OK" if FAILED == 0 else " — REVISAR"))
sys.exit(0 if FAILED == 0 else 1)
