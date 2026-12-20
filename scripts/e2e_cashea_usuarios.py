#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — Cashea (nuevo método manual de pago) + ficha de atleta vinculada:

  [1] Catálogo: el evento expone cashea habilitado + cuenta con comercio /
      enlacePago / instrucciones (vía de datos del wizard y del panel).
  [2] POST /register con cashea → 201; guarda paymentMethod=cashea,
      paymentRef (código de la operación) y comprobante.
  [3] Vinculación automática "Para mí": el usuario de la sesión inscribe con
      SU correo → User.runnerId queda vinculado a la ficha creada.
  [4] GET /api/admin/users/[id] — cadena de resolución del modal:
      B (por correo exacto) → vinculado al vuelo; C (inscripción con runnerId)
      → vinculado; A (solo snapshot) → ficha visual con datos reales.
  [5] PUT del modal: A guarda → ficha CREADA con los datos del snapshot y
      vinculada (runnerCreated=true); F2 con cédula de Runner sin dueño →
      ADOPCIÓN (runnerAdopted=true, sin 409); G con cédula de Runner de otro
      usuario → 409 (nunca se roba una ficha).
  [6] Segundo GET de A → ficha real completa (nombres, cédula, teléfono…).
  [7] Limpieza total (evento, inscripciones, usuarios, runners).

Uso:  E2E_BASE=http://localhost:3001 python3 scripts/e2e_cashea_usuarios.py
      (antes: bun scripts/seed-cashea-usuarios.ts → exporta E2E_SEED con el JSON)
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
SEED = os.environ.get("E2E_SEED", "")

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
print("E2E Cashea (método manual) + ficha de atleta vinculada (Usuarios)")
print("=" * 72)

if not SEED:
    print("FAIL: falta E2E_SEED (bun scripts/seed-cashea-usuarios.ts)")
    sys.exit(1)

S = json.loads(SEED)
SLUG = S["slug"]
EV = S["eventId"]
EMAILS = S["emails"]
UID = S["userIds"]
RID = S["runnerIds"]
CED = S["cedulas"]

ADMIN_COOKIE = "admin_token=" + S["adminToken"]
USER_D_COOKIE = "vbr_user_token=" + S["userTokenD"]

# ── 1. Catálogo: cashea visible y cuenta completa ──────────────────────────
print("\n[1] GET /api/events/[slug] — cashea habilitado + cuenta Cashea")
st, hd, body = req("GET", f"/api/events/{SLUG}")
d = json.loads(body)
check("detalle del evento → 200", st == 200, str(st))
check('paymentMethodsEnabled = ["cashea"]', d.get("paymentMethodsEnabled") == '["cashea"]', repr(d.get("paymentMethodsEnabled")))
accs = d.get("paymentAccounts")
accs_list = json.loads(accs) if isinstance(accs, str) else (accs or [])
cashea_acc = next((a for a in accs_list if a.get("method") == "cashea"), None)
check("cuenta Cashea presente", cashea_acc is not None, json.dumps(cashea_acc, ensure_ascii=False)[:120] if cashea_acc else "ausente")
if cashea_acc:
    check("comercio guardado", cashea_acc.get("comercio") == "VBR Running C.A.", str(cashea_acc.get("comercio")))
    check("enlace/código/RIF guardado", cashea_acc.get("enlacePago") == "RIF J-40123456-7", str(cashea_acc.get("enlacePago")))
    check("instrucciones para el corredor guardadas", "realiza tu inicial" in str(cashea_acc.get("notas", "")), str(cashea_acc.get("notas"))[:60])

# ── 2. Registro con Cashea → 201 y snapshot del pago ───────────────────────
print("\n[2] POST /register con paymentMethod=cashea → inscripción creada")
BASE_BODY = {
    "firstName": "E2E",
    "lastName": "Cashea",
    "email": EMAILS["D"],
    "phone": "+58 424-111-2233",
    "idNumber": "V32444555",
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
b = dict(
    BASE_BODY,
    paymentMethod="cashea",
    paymentRef="CH-E2E-0001",
    paymentProof="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
)
st, hd, body = req("POST", f"/api/events/{SLUG}/register", b, USER_D_COOKIE)
reg_json = {}
try:
    reg_json = json.loads(body)
except Exception:
    pass
check("cashea aceptado server-side → 201", st in (200, 201), f"{st} {str(reg_json)[:120]}")
check("paymentMethod=cashea guardado", reg_json.get("paymentMethod") == "cashea", str(reg_json.get("paymentMethod")))
check("paymentRef (código operación) guardado", reg_json.get("paymentRef") == "CH-E2E-0001", str(reg_json.get("paymentRef")))
REG_ID = reg_json.get("registrationId") or reg_json.get("id")

# ── 3. Vinculación automática "Para mí" ────────────────────────────────────
print("\n[3] Vinculación automática: sesión 'Para mí' con SU correo → runnerId")
con = sqlite3.connect(DB)
cur = con.cursor()
row = cur.execute("SELECT runnerId FROM User WHERE id = ?", (UID["D"],)).fetchone()
con.close()
check("User.runnerId NO nulo tras inscribirse", bool(row and row[0]), str(row))

# ── 4. Cadena de resolución del modal GET /api/admin/users/[id] ────────────
print("\n[4] GET /api/admin/users/[id] — correo exacto / inscripción / snapshot")
st, hd, body = req("GET", f"/api/admin/users/{UID['B']}", None, ADMIN_COOKIE)
b4 = json.loads(body)
check("B → 200", st == 200, str(st))
check("B resuelto por CORREO EXACTO", b4.get("runnerFuente") == "email", str(b4.get("runnerFuente")))
check("B vinculó al vuelo (vinculado=true)", b4.get("vinculado") is True, str(b4.get("vinculado")))
brun = b4.get("user", {}).get("runner") or {}
check("B ficha con nombres reales del Runner", brun.get("nombres") == "Marta" and brun.get("apellidos") == "Correo", f"{brun.get('nombres')} {brun.get('apellidos')}")
check("B runnerId asignado", b4.get("user", {}).get("runnerId") is not None, str(b4.get("user", {}).get("runnerId"))[:30])

st, hd, body = req("GET", f"/api/admin/users/{UID['C']}", None, ADMIN_COOKIE)
c4 = json.loads(body)
check("C → 200", st == 200, str(st))
check("C resuelto desde la INSCRIPCIÓN (runnerId)", c4.get("runnerFuente") == "inscripcion" and c4.get("vinculado") is True, f"fuente={c4.get('runnerFuente')} vinc={c4.get('vinculado')}")
check("C vinculado al Runner real", c4.get("user", {}).get("runnerId") == RID["C"], str(c4.get("user", {}).get("runnerId"))[:30])

st, hd, body = req("GET", f"/api/admin/users/{UID['A']}", None, ADMIN_COOKIE)
a4 = json.loads(body)
check("A → 200", st == 200, str(st))
check("A ficha visual desde SNAPSHOT (fuente=inscripcion, sin vínculo aún)", a4.get("runnerFuente") == "inscripcion" and a4.get("vinculado") is False, f"fuente={a4.get('runnerFuente')} vinc={a4.get('vinculado')}")
arun = a4.get("user", {}).get("runner") or {}
check("A nombres reales (Karla Snapshot)", arun.get("nombres") == "Karla" and arun.get("apellidos") == "Snapshot", f"{arun.get('nombres')} {arun.get('apellidos')}")
check("A cédula del snapshot", arun.get("cedula") == CED["snapshotA"], str(arun.get("cedula")))
check("A teléfono del snapshot", "424-555-6677" in str(arun.get("telefono")), str(arun.get("telefono")))
check("A fecha de nacimiento convertida (1992-04-12)", "1992-04-12" in str(arun.get("fechaNacimiento")), str(arun.get("fechaNacimiento")))
check("A género del snapshot", arun.get("genero") == "F", str(arun.get("genero")))
check("A contacto de emergencia del snapshot", arun.get("contactoEmergenciaNombre") == "Luis Emergencia", str(arun.get("contactoEmergenciaNombre")))
check("A runnerId sigue null (se vincula al guardar)", a4.get("user", {}).get("runnerId") is None, str(a4.get("user", {}).get("runnerId")))

# ── 5. PUT del modal: crear desde snapshot / adoptar / 409 ────────────────
print("\n[5] PUT /api/admin/users/[id] — crear ficha, ADOPCIÓN y 409")
FORM_A = {
    "accountEmail": EMAILS["A"],
    "documentType": "CEDULA",
    "cedula": CED["snapshotA"],
    "nombres": "Karla",
    "apellidos": "Snapshot",
    "fechaNacimiento": "1992-04-12",
    "genero": "F",
    "emailContacto": EMAILS["A"],
    "pais": "Venezuela",
    "phoneCode": "+58",
    "telefono": "+58 424-555-6677",
    "tallaFranela": "M",
    "team": "Equipo E2E",
    "ciudad": "Valencia",
    "contactoEmergenciaNombre": "Luis Emergencia",
    "contactoEmergenciaTelefono": "+58 414-888-9900",
    "contactoEmergenciaParentesco": "Esposo",
}
st, hd, body = req("PUT", f"/api/admin/users/{UID['A']}", FORM_A, ADMIN_COOKIE)
p5 = json.loads(body) if st != 500 else {}
check("A guardar ficha desde snapshot → 200", st == 200, f"{st} {str(p5)[:150]}")
check("A ficha CREADA", p5.get("runnerCreated") is True, str(p5.get("runnerCreated")))
check("A respuestas con runnerId real", (p5.get("user") or {}).get("runnerId") is not None, str((p5.get('user') or {}).get('runnerId'))[:30])

time.sleep(2)
FORM_F2 = {
    "accountEmail": EMAILS["F2"],
    "documentType": "CEDULA",
    "cedula": CED["E"],
    "nombres": "Adoptado",
    "apellidos": "PorPut",
    "fechaNacimiento": "1993-03-03",
    "genero": "M",
    "pais": "Venezuela",
    "phoneCode": "+58",
    "telefono": "+58 412-333-1122",
}
st, hd, body = req("PUT", f"/api/admin/users/{UID['F2']}", FORM_F2, ADMIN_COOKIE)
p5b = json.loads(body) if st != 500 else {}
check("F2 cédula de Runner SIN dueño → 200 (NO 409)", st == 200, f"{st} {str(p5b)[:150]}")
check("F2 ficha ADOPTADA", p5b.get("runnerAdopted") is True, str(p5b.get("runnerAdopted")))
check("F2 vinculada al Runner E", (p5b.get("user") or {}).get("runnerId") == RID["E"], str((p5b.get('user') or {}).get('runnerId'))[:30])
check("F2 Runner actualizado con datos del formulario", (p5b.get("runner") or {}).get("nombres") == "Adoptado", str((p5b.get('runner') or {}).get('nombres')))

FORM_G = dict(FORM_F2, accountEmail=EMAILS["G"], cedula=CED["owned"])
st, hd, body = req("PUT", f"/api/admin/users/{UID['G']}", FORM_G, ADMIN_COOKIE)
err5 = ""
try:
    err5 = json.loads(body).get("error", "")
except Exception:
    pass
check("G cédula DE OTRO usuario → 409", st == 409, f"{st} {err5[:80]}")

# ── 6. Segundo GET de A: ficha real completa y vinculada ───────────────────
print("\n[6] GET de A tras guardar — datos completos sin reescribir a mano")
st, hd, body = req("GET", f"/api/admin/users/{UID['A']}", None, ADMIN_COOKIE)
a6 = json.loads(body)
check("A → 200", st == 200, str(st))
check("A ahora tiene runnerId", a6.get("user", {}).get("runnerId") is not None, str(a6.get("user", {}).get("runnerId"))[:30])
a6r = a6.get("user", {}).get("runner") or {}
completos = all(
    str(a6r.get(k) or "").strip()
    for k in ("nombres", "apellidos", "cedula", "fechaNacimiento", "genero", "telefono")
)
check("A campos completos (nombres/apellidos/cédula/fecha/género/teléfono)", completos, json.dumps({k: a6r.get(k) for k in ('nombres','apellidos','cedula','genero')}, ensure_ascii=False))
con = sqlite3.connect(DB)
cur = con.cursor()
linked_b = cur.execute("SELECT runnerId FROM User WHERE id = ?", (UID["B"],)).fetchone()
con.close()
check("B persistió el vínculo por correo en BD", bool(linked_b and linked_b[0]), str(linked_b))

# ── 7. Limpieza total ──────────────────────────────────────────────────────
print("\n[7] Limpieza: evento + inscripciones + usuarios + runners")
con = sqlite3.connect(DB)
cur = con.cursor()
cur.execute("DELETE FROM Registration WHERE eventId = ?", (EV,))
cur.execute("DELETE FROM Category WHERE eventId = ?", (EV,))
cur.execute("DELETE FROM EventDistance WHERE eventId = ?", (EV,))
cur.execute("DELETE FROM Event WHERE id = ?", (EV,))
emails = [EMAILS[k] for k in ("A", "B", "C", "D", "F2", "G", "owner")]
qm = ",".join("?" * len(emails))
cur.execute(f"DELETE FROM User WHERE email IN ({qm})", emails)
runners_del = [RID["E"], RID["C"], RID["owned"], RID.get("B", "")]
qm = ",".join("?" * len(runners_del))
cur.execute(f"DELETE FROM Runner WHERE id IN ({qm}) OR email LIKE 'e2e-cashea-%'", runners_del)
con.commit()
left_ev = cur.execute("SELECT COUNT(*) FROM Event WHERE slug = ?", (SLUG,)).fetchone()[0]
left_reg = cur.execute("SELECT COUNT(*) FROM Registration WHERE email LIKE 'e2e-cashea-%' OR email = ?", (EMAILS["D"],)).fetchone()[0]
left_users = cur.execute("SELECT COUNT(*) FROM User WHERE email LIKE 'e2e-cashea-%'").fetchone()[0]
left_runners = cur.execute("SELECT COUNT(*) FROM Runner WHERE email LIKE 'e2e-cashea-%' OR cedula IN (?, ?)", (CED["E"], CED["owned"])).fetchone()[0]
# la inscripción "self" de D también creó un Runner por cédula
cur.execute(
    "DELETE FROM Runner WHERE cedula IN ('V32444555','V-32.444.555')",
)
cur.execute("DELETE FROM Runner WHERE cedula IN ('V-30.555.666','V-33.111.222','V-33.333.444','V-30.999.888','V-31.222.333')")
cur.execute("DELETE FROM Registration WHERE email LIKE 'e2e-cashea-%'")
con.commit()
con.close()
check("0 eventos E2E restantes", left_ev == 0, str(left_ev))
check("0 inscripciones E2E restantes", left_reg == 0, str(left_reg))
check("0 usuarios E2E restantes", left_users == 0, str(left_users))
check("0 runners E2E restantes", left_runners == 0, str(left_runners))

print()
print("=" * 72)
print(f"RESULTADO: {PASSED} OK / {FAILED} FAIL" + (" — TODO OK" if FAILED == 0 else " — HAY FALLOS"))
print("=" * 72)
sys.exit(1 if FAILED else 0)
