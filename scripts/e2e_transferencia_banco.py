#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — Transferencia Nacional (Bs):
  A. Teléfono SOLO en Pago Móvil: la tarjeta de transferencia NO muestra
     teléfono aunque el JSON legacy lo traiga (saneo client-side del
     wizard: parsePaymentAccounts/accountLines) — verificado aquí a nivel
     API/BD: el público registra con banco emisor y el panel/export lo ven.
  B. Banco EMISOR obligatorio en Transferencia Nacional: el corredor envía
     "0134 - Banesco" (lista venezolana del selector) y queda GUARDADO en
     la inscripción (BD), visible en el panel admin y en la exportación
     Excel (columna nueva "Banco Emisor").
  C. REGRESIÓN: Pago Móvil sigue guardando su banco; dupla con
     transferencia guarda el banco en AMBAS inscripciones.

Uso:  bun scripts/seed-transferencia-banco.ts  → exporta E2E_TOKEN
      E2E_BASE=http://localhost:3001 python3 scripts/e2e_transferencia_banco.py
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
SLUG = "e2e-trans-banco"
EVENT_ID = "e2e-trans-banco-id"
CEDULA = "V-26.551.903"
TEL_LEGACY = "04145487191"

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
            return e.code, dict(e.headers), b  # bytes SIEMPRE en modo raw
        try:
            return e.code, dict(e.headers), json.loads(b)
        except Exception:
            return e.code, dict(e.headers), b


def cookie_of(headers):
    """Cookie admin_token del Set-Cookie (claves de cabecera en cualquier caso)."""
    for k, v in headers.items():
        if k.lower() == "set-cookie":
            mm = re.search(r"admin_token=([^;]+)", v)
            if mm:
                return f"admin_token={mm.group(1)}"
    return ""


def xlsx_cells(data_bytes):
    """Lee la primera hoja de un xlsx (zip) y devuelve filas como listas de strings."""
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
print("E2E Transferencia Nacional: teléfono solo en Pago Móvil + banco emisor")
print("=" * 72)

if not TOKEN:
    print("FAIL: falta E2E_TOKEN (bun scripts/seed-transferencia-banco.ts)")
    sys.exit(1)

USER_COOKIE = "vbr_user_token=" + TOKEN

# ── 1. El evento expone los métodos y las cuentas (JSON crudo de la BD) ──
print("\n[1] GET /api/events/[slug] — métodos y cuentas legado")
st, hd, d = req("GET", f"/api/events/{SLUG}")
check("detalle → 200", st == 200, str(st))
check('paymentMethodsEnabled ["transferencia","movil"]', json.loads(d.get("paymentMethodsEnabled") or "[]") == ["transferencia", "movil"], repr(d.get("paymentMethodsEnabled")))
raw_accounts = str(d.get("paymentAccounts", ""))
check("cuentas legado presentes (Banesco + Provincial)", "Transferencia Banesco" in raw_accounts and "Transferencia Provincial" in raw_accounts, "")
check("el JSON crudo aún trae el teléfono legacy (BD sin tocar)", TEL_LEGACY in raw_accounts, "")

# ── 2. Registro con Transferencia + banco emisor ──
print("\n[2] POST /register — transferencia CON banco emisor (200)")
BASE_BODY = {
    "firstName": "E2E",
    "lastName": "TransBanco",
    "email": "e2e-trans-user@vbr-test.local",
    "phone": "0412-555.01.02",
    "idNumber": "V-26.551.903",
    "gender": "M",
    "dateOfBirth": "1992-03-10",
    "category": "Libre",
    "registrationType": "self",
    "documentType": "CEDULA",
    "pais": "Venezuela",
    "estado": "Carabobo",
    "ciudad": "Valencia",
    "waiverAccepted": True,
    "reglamentoAccepted": True,
}
b = dict(BASE_BODY, paymentMethod="transferencia", paymentRef="E2ETRANS10",
         paymentBank="0134 - Banesco")
st, hd, ok = req("POST", f"/api/events/{SLUG}/register", b, USER_COOKIE)
check("transferencia + banco → 201", st in (200, 201), f"{st} {str(ok)[:140]}")

# ── 3. El banco QUEDA GUARDADO en la inscripción (BD) ──
print("\n[3] BD — paymentBank persistido para transferencia")
con = sqlite3.connect(DB)
cur = con.cursor()
row = cur.execute(
    "SELECT paymentMethod, paymentBank, paymentRef FROM Registration WHERE paymentRef = 'E2ETRANS10'"
).fetchone()
check("fila transferencia existe", row is not None, str(row))
if row:
    check("método transferencia", row[0] == "transferencia", str(row[0]))
    check('banco guardado = "0134 - Banesco"', row[1] == "0134 - Banesco", repr(row[1]))
    check("referencia guardada", row[2] == "E2ETRANS10", repr(row[2]))

# ── 4. REGRESIÓN: Pago Móvil sigue guardando su banco ──
print("\n[4] POST /register — Pago Móvil conserva su banco (regresión)")
time.sleep(62)  # ventana nueva de rate limit (5 POST/min por IP)
# Persona DISTINTA (el guard anti-cédula-duplicada por evento es correcto)
MOVIL_BODY = dict(BASE_BODY,
    firstName="E2E", lastName="MovilBanco", email="e2e-trans-movil@vbr-test.local",
    idNumber="V-26.551.910", phone="0414-333.44.55")
b = dict(MOVIL_BODY, paymentMethod="movil", paymentRef="E2EMOVIL10",
         paymentBank="0134 - Banesco")
st, hd, ok = req("POST", f"/api/events/{SLUG}/register", b, USER_COOKIE)
check("movil + banco → 201", st in (200, 201), f"{st} {str(ok)[:120]}")
row_m = cur.execute(
    "SELECT paymentMethod, paymentBank FROM Registration WHERE paymentRef = 'E2EMOVIL10'"
).fetchone()
check("fila móvil existe", row_m is not None, str(row_m))
if row_m:
    check("banco del móvil guardado", row_m[1] == "0134 - Banesco", repr(row_m[1]))

# ── 5. DUPLA con transferencia: banco en AMBAS inscripciones ──
print("\n[5] POST /register-dupla — transferencia guarda banco en ambas filas")
MEMBER = {
    "firstName": "E2E", "lastName": "DuplaBanco", "idNumber": "V-26.551.920",
    "documentType": "CEDULA", "gender": "M", "dateOfBirth": "1992-03-10",
    "email": "e2e-trans-dupla@vbr-test.local", "phone": "0412-555.66.77",
}
PARTNER = {
    "firstName": "Dupla", "lastName": "DosE2E", "idNumber": "V-26.551.930",
    "documentType": "CEDULA", "gender": "F", "dateOfBirth": "1993-05-05",
    "email": "e2e-trans-dupla2@vbr-test.local", "phone": "0414-222.33.44",
}
b = dict({"member": MEMBER, "partner": PARTNER, "category": "Libre",
          "estado": "Carabobo", "ciudad": "Valencia", "pais": "Venezuela"},
         paymentMethod="transferencia", paymentRef="E2EDUPLA10",
         paymentBank="0102 - Banco de Venezuela", waiverAccepted=True,
         reglamentoAccepted=True)
st, hd, ok = req("POST", f"/api/events/{SLUG}/register-dupla", b, USER_COOKIE)
check("dupla transferencia → 201", st in (200, 201), f"{st} {str(ok)[:120]}")
dupla_rows = cur.execute(
    "SELECT paymentMethod, paymentBank FROM Registration WHERE paymentRef LIKE 'E2EDUPLA10%'"
).fetchall()
check("2 filas de dupla", len(dupla_rows) == 2, str(dupla_rows))
check(
    "AMBAS filas con banco emisor",
    len(dupla_rows) == 2 and all(r[1] == "0102 - Banco de Venezuela" for r in dupla_rows),
    str(dupla_rows),
)
con.close()

# ── 6. PANEL ADMIN — la inscripción expone paymentBank ──
print("\n[6] Panel admin — GET /api/admin/registrations con paymentBank")
st, hd, login = req("POST", "/api/admin/auth", {"password": os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"})
admin_cookie = cookie_of(hd)
check("login admin", st == 200 and admin_cookie != "", str(st))

st, hd, lst = req("GET", f"/api/admin/registrations?eventId={EVENT_ID}", cookie=admin_cookie)
check("listado panel → 200", st == 200, str(st))
items = lst if isinstance(lst, list) else lst.get("registrations", lst.get("items", []))
trans_item = next((x for x in items if x.get("paymentRef") == "E2ETRANS10"), None)
check("inscripción transferencia visible en el panel", trans_item is not None, str(len(items)))
check(
    'panel muestra el banco emisor "0134 - Banesco"',
    trans_item is not None and trans_item.get("paymentBank") == "0134 - Banesco",
    repr(trans_item.get("paymentBank") if trans_item else None),
)

# ── 7. EXPORTACIÓN EXCEL — columna nueva «Banco Emisor» ──
print("\n[7] Export Excel — columna Banco Emisor con el valor guardado")
st, hd, blob = req("GET", f"/api/admin/export/inscripciones?eventId={EVENT_ID}", cookie=admin_cookie, raw=True)
check("export → 200 y es xlsx", st == 200 and isinstance(blob, (bytes, bytearray)) and blob[:2] == b"PK", f"{st} {str(blob)[:80]}")
rows = xlsx_cells(blob)
headers = rows[0]
check('"Banco Emisor" en encabezados', "Banco Emisor" in headers, str(headers))
idx_bank = headers.index("Banco Emisor") if "Banco Emisor" in headers else -1
idx_ref = headers.index("Referencia") if "Referencia" in headers else -1
check("columna va tras «Referencia»", idx_bank == idx_ref + 1, f"ref={idx_ref} bank={idx_bank}")
trans_row = next((r for r in rows if idx_ref < len(r) and r[idx_ref] == "E2ETRANS10"), None)
check("fila de transferencia en el Excel", trans_row is not None, "")
check(
    "Excel trae el banco de la transferencia",
    trans_row is not None and idx_bank < len(trans_row) and trans_row[idx_bank] == "0134 - Banesco",
    str(trans_row[idx_bank:idx_bank + 1]) if trans_row else "",
)
mov_row = next((r for r in rows if idx_ref < len(r) and r[idx_ref] == "E2EMOVIL10"), None)
check("Excel trae el banco del Pago Móvil", mov_row is not None and mov_row[idx_bank] == "0134 - Banesco", str(mov_row[idx_bank:idx_bank + 1]) if mov_row else "")
dupla_bank_rows = [r for r in rows if idx_ref < len(r) and r[idx_ref].startswith("E2EDUPLA10")]
check(
    "Excel trae el banco de la dupla (2 filas)",
    len(dupla_bank_rows) == 2 and all(len(r) > idx_bank and r[idx_bank] == "0102 - Banco de Venezuela" for r in dupla_bank_rows),
    str([r[idx_bank:idx_bank + 1] for r in dupla_bank_rows]),
)
# La fecha de inscripción sigue alineada (no corrimiento de columnas)
idx_fecha = headers.index("Fecha de Inscripción") if "Fecha de Inscripción" in headers else -1
check("encabezado «Fecha de Inscripción» presente tras insertar columna", idx_fecha > idx_bank, f"fecha={idx_fecha}")

# ── 8. Limpieza total ──
print("\n[8] Limpieza: evento + inscripciones + Runner + User al snapshot")
con = sqlite3.connect(DB)
cur = con.cursor()
cur.execute("DELETE FROM Registration WHERE eventId = ?", (EVENT_ID,))
cur.execute("DELETE FROM EventDistance WHERE eventId = ?", (EVENT_ID,))
cur.execute("DELETE FROM Category WHERE eventId = ?", (EVENT_ID,))
cur.execute("DELETE FROM Event WHERE slug = ?", (SLUG,))
cur.execute("DELETE FROM User WHERE email LIKE 'e2e-trans-%'")
cur.execute("DELETE FROM Runner WHERE cedula IN (?, ?, ?, ?) OR email LIKE 'e2e-trans-%'", (CEDULA, "V-26.551.910", "V-26.551.920", "V-26.551.930"))
con.commit()
rest_e = cur.execute("SELECT COUNT(*) FROM Event WHERE slug = ?", (SLUG,)).fetchone()[0]
rest_r = cur.execute("SELECT COUNT(*) FROM Registration WHERE paymentRef LIKE 'E2E%TRANS%' OR paymentRef LIKE 'E2EDUPLA10%' OR paymentRef LIKE 'E2EMOVIL10%'").fetchone()[0]
rest_u = cur.execute("SELECT COUNT(*) FROM User WHERE email LIKE 'e2e-trans-%'").fetchone()[0]
rest_runner = cur.execute("SELECT COUNT(*) FROM Runner WHERE email LIKE 'e2e-trans-%'").fetchone()[0]
con.close()
check("0 eventos E2E restantes", rest_e == 0, str(rest_e))
check("0 inscripciones E2E restantes", rest_r == 0, str(rest_r))
check("0 usuarios E2E restantes", rest_u == 0, str(rest_u))
check("0 runners E2E restantes", rest_runner == 0, str(rest_runner))

print()
print("=" * 72)
print(f"RESULTADO: {PASSED} OK / {FAILED} FAIL" + (" — TODO OK" if FAILED == 0 else " — HAY FALLOS"))
print("=" * 72)
sys.exit(1 if FAILED else 0)
