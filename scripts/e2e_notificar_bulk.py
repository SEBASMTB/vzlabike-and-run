#!/usr/bin/env python3
"""
E2E de /api/admin/registrations/notificar-bulk — envío masivo del correo de
confirmación en PEQUEÑOS BLOQUES server-side con pausa (mejora de usabilidad
del panel de inscripciones, GLOBal para todos los eventos).

Cubre:
  [A] Seguridad y validación: 401 sin sesión, 400 sin ids, 400 con más de
      TAM_MAX_BLOQUE ids, dedup de ids repetidos dentro del bloque.
  [B] Procesamiento en cola con la MISMA lógica por fila de /notificar:
      sin RESEND_API_KEY local → ERROR guardado por fila (estado por fila
      SIEMPRE actualizado), fila sin correo → SIN_CORREO, fila ya ENVIADO →
      alreadySent/skipped SIN reenviar.
  [C] Un fallo NO detiene el bloque: el resto de los ids se procesa.
  [D] Regresión de /notificar (1 id por llamada) intacta tras el refactor al
      helper compartido (mismas respuestas y estados).

Uso:
      SERVER_LOG=/tmp/next3001.log E2E_BASE=http://localhost:3001 \
        python3 scripts/e2e_notificar_bulk.py
"""
import json
import os
import sqlite3
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
DB = os.environ.get("E2E_DB", "db/custom.db")
SLUG = "e2e-notificar-bulk"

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


def http(url, method="GET", body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method,
        headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()


def login_admin():
    st, _ = http(f"{BASE}/api/admin/auth", "POST",
                 {"password": os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"})
    cookie = ""
    req = urllib.request.Request(
        f"{BASE}/api/admin/auth",
        data=json.dumps({"password": os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"}).encode(),
        method="POST", headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            import re as _re
            mm = _re.search(r"admin_token=([^;]+)", r.headers.get("Set-Cookie", ""))
            if mm:
                cookie = f"admin_token={mm.group(1)}"
    except Exception:
        pass
    return st, cookie


def db_row(reg_id):
    con = sqlite3.connect(DB, timeout=20)
    cur = con.cursor()
    row = cur.execute(
        "SELECT notificationStatus, notificationError FROM Registration WHERE id=?",
        (reg_id,)).fetchone()
    con.close()
    return row


print("=" * 72)
print("E2E notificar-bulk: envío masivo por bloques server-side con pausa")
print("=" * 72)

if os.environ.get("RESEND_API_KEY"):
    print("FAIL  RESEND_API_KEY está configurada en este entorno: el E2E")
    print("      enviaría correos REALES. Ejecútalo sin esa variable.")
    sys.exit(1)

# ── 0. Limpieza previa (por slug Y por ids fijos: alcanza filas huérfanas) ──
EV_ID = "e2e-notificar-bulk-ev"
DIST_ID = "e2e-notificar-bulk-dist"
REG_IDS = [f"e2e-bulk-reg-{i}" for i in range(1, 6)]  # 5 con correo válido
REG_SIN_CORREO = "e2e-bulk-reg-sin-correo"
REG_ENVIADO = "e2e-bulk-reg-ya-enviado"

con = sqlite3.connect(DB)
cur = con.cursor()
cur.execute("DELETE FROM Registration WHERE eventId IN (SELECT id FROM Event WHERE slug=?) OR id LIKE 'e2e-bulk-reg-%'", (SLUG,))
cur.execute("DELETE FROM EventDistance WHERE eventId IN (SELECT id FROM Event WHERE slug=?) OR id=? OR eventId=?", (SLUG, DIST_ID, EV_ID))
cur.execute("DELETE FROM Event WHERE slug=? OR id=?", (SLUG, EV_ID))
con.commit()

# ── 1. Sembrar evento (ciclismo para cruzar la disciplina) + inscripciones ──
cur.execute("""INSERT INTO Event (id, slug, title, sportType, date, location, description,
  distance, price, maxParticipants, currency, published, status, organizer, createdAt, updatedAt)
  VALUES (?, ?, 'E2E NOTIFICAR BULK', 'cycling', 1790000000000, 'Valencia',
  'x', 'MTB 50K', 10, 100, 'USD', 1, 'upcoming', 'E2E', datetime('now'), datetime('now'))""",
  (EV_ID, SLUG))
cur.execute("""INSERT INTO EventDistance (id, eventId, label, modalidad, distanceKm, isRecreativa,
  maxParticipants, price, sortOrder, active)
  VALUES (?, ?, 'MTB 50K', 'MTB', 50.0, 0, 100, 10, 0, 1)""", (DIST_ID, EV_ID))


def insert_reg(reg_id, nombre, email, notif_status=None):
    # La columna notificationStatus es NOT NULL con default 'PENDIENTE'
    estado = notif_status if notif_status else "PENDIENTE"
    cur.execute("""INSERT INTO Registration (id, createdAt, eventId, distanceId, distanceLabel,
      discapacidad, registrationType, recipientName, recipientCedula, documentType, pais, estado,
      ciudad, emergName, emergPhone, emergRelation, club, totalAmount, totalAmountBs, bcvRate,
      currency, paymentMethod, paymentRef, paymentBank, status, rejectReason, bibBoxLabel,
      waiverAccepted, category, firstName, lastName, email, phone, idNumber, gender, dateOfBirth,
      team, emergencyContact, emergencyPhone, mtbProfile, bibNumber, shirtSize, hasShirt,
      notificationStatus, updatedAt)
      VALUES (?, datetime('now'), ?, ?, 'MTB 50K', 0, 'INDIVIDUAL', ?, ?, 'CEDULA',
      'Venezuela', 'X', 'X', 'Em', '0400', 'M', 'C', 10, 0, 0, 'USD', 'pago-movil', ?, 'Banco',
      'APPROVED', '', '', 1, 'Abierta', ?, 'VBR', ?, '0400', ?, 'F', '1990-01-01', 'T', 'Em',
      '0400', 'Rec', NULL, 'M', 1, ?, datetime('now'))""",
      (reg_id, EV_ID, DIST_ID, nombre, f"V{reg_id[-8:]}", f"REF-{reg_id[-6:]}",
       nombre, email, f"V{reg_id[-8:]}", estado))


for i, rid in enumerate(REG_IDS):
    insert_reg(rid, f"Atleta{i+1}", f"e2e-bulk-{i+1}@vzlabike.com")
insert_reg(REG_SIN_CORREO, "SinCorreo", "")  # sin correo válido (email vacío)
insert_reg(REG_ENVIADO, "YaEnviado", "e2e-bulk-enviado@vzlabike.com", "ENVIADO")
con.commit()

# ── 2. Servidor listo + login admin ──
print("Esperando servidor …")
for _ in range(60):
    try:
        st, _ = http(f"{BASE}/api/events")
        if st == 200:
            break
    except Exception:
        pass
    time.sleep(1)
else:
    print("FAIL  servidor no respondió")
    sys.exit(1)
print("  OK    servidor listo")

st, cookie = login_admin()
check("login admin (cookie Set-Cookie)", st == 200 and cookie != "", str(st))

# ── 3. [A] Seguridad y validación ──
st, b = http(f"{BASE}/api/admin/registrations/notificar-bulk", "POST", {"ids": REG_IDS})
check("401 sin sesión admin", st == 401, str(st))

st, b = http(f"{BASE}/api/admin/registrations/notificar-bulk", "POST",
             {"ids": []}, headers={"Cookie": cookie})
check("400 sin ids", st == 400, f"{st} {b[:120]}")

st, b = http(f"{BASE}/api/admin/registrations/notificar-bulk", "POST",
             {"ids": REG_IDS + ["e2e-bulk-extra"]}, headers={"Cookie": cookie})
check("400 con más de TAM_MAX_BLOQUE (5) ids", st == 400, f"{st} {b[:160]}")

st, b = http(f"{BASE}/api/admin/registrations/notificar-bulk", "POST",
             {"ids": [REG_IDS[0]] * 8}, headers={"Cookie": cookie})
data = json.loads(b.decode()) if st == 200 else {}
check("ids duplicados se deduplican (8 repetidos → bloque de 1)", st == 200 and len(data.get("results", [])) == 1, f"{st} {b[:160]}")
check("el id repetido NO cuenta doble en el resumen", data.get("failed") + data.get("sent") + data.get("skipped") == 1, json.dumps(data)[:160])

# ── 4. [B/C] Bloque completo de 5 ids: cola server-side con pausa ──
t0 = time.time()
st, b = http(f"{BASE}/api/admin/registrations/notificar-bulk", "POST",
             {"ids": REG_IDS}, headers={"Cookie": cookie})
dt = time.time() - t0
data = json.loads(b.decode()) if st == 200 else {}
check("POST bloque de 5 ids → 200", st == 200, f"{st} {b[:200]}")
check("resultados por fila (5 resultados con id/ok/status)", len(data.get("results", [])) == 5 and all(set(("id", "ok", "status")).issubset(r) for r in data.get("results", [])), json.dumps(data)[:300])
check("sin RESEND local → 0 enviados y 5 fallados (estado ERROR por fila)", data.get("sent") == 0 and data.get("failed") == 5, json.dumps(data)[:200])
check("el motivo del fallo viaja por fila (RESEND_API_KEY no configurada)", all("RESEND_API_KEY" in r.get("error", "") for r in data.get("results", [])), json.dumps(data.get("results", []))[:240])
check("pausa server-side entre envíos visible (≥ 3 × 0,9 s ≈ 2,7 s)", dt >= 2.5, f"{dt:.1f}s")
estados_ok = all((db_row(r) or ("", ""))[0] == "ERROR" for r in REG_IDS)
check("BD: las 5 filas quedaron notificationStatus=ERROR (estado por fila actualizado)", estados_ok)
err_guardado = all("RESEND" in ((db_row(r) or ("", ""))[1] or "") for r in REG_IDS)
check("BD: notificationError guarda el motivo", err_guardado)

# ── 5. [B] Bloque MIXTO: válido + sin correo + ya enviado (un fallo no detiene) ──
st, b = http(f"{BASE}/api/admin/registrations/notificar-bulk", "POST",
             {"ids": [REG_IDS[0], REG_SIN_CORREO, REG_ENVIADO]}, headers={"Cookie": cookie})
data = json.loads(b.decode()) if st == 200 else {}
res_map = {r["id"]: r for r in data.get("results", [])}
check("bloque mixto → 200 con 3 resultados", st == 200 and len(res_map) == 3, json.dumps(data)[:240])
check("fila sin correo → SIN_CORREO", res_map.get(REG_SIN_CORREO, {}).get("status") == "SIN_CORREO", json.dumps(res_map)[:240])
check("BD: fila sin correo quedó SIN_CORREO", (db_row(REG_SIN_CORREO) or ("",))[0] == "SIN_CORREO")
check("fila ya ENVIADO → alreadySent y NO se reenvía (skipped)", res_map.get(REG_ENVIADO, {}).get("alreadySent") is True and data.get("skipped") == 1, json.dumps(data)[:240])
check("la fila ENVIADO conserva su estado y NO cuenta como fallo (los 2 fallos son ERROR + SIN_CORREO)", (db_row(REG_ENVIADO) or ("",))[0] == "ENVIADO" and data.get("failed") == 2 and data.get("skipped") == 1, json.dumps(data)[:240])
check("el resto del bloque continuó tras el fallo del sin-correo", res_map.get(REG_IDS[0], {}).get("status") == "ERROR", json.dumps(res_map)[:200])

# ── 6. [D] Regresión de /notificar (1 id por llamada) tras el refactor ──
st, b = http(f"{BASE}/api/admin/registrations/notificar", "POST",
             {"id": REG_IDS[1]}, headers={"Cookie": cookie})
data = json.loads(b.decode()) if st else {}
check("/notificar 1 id → 502 con estado ERROR (sin RESEND)", st == 502 and data.get("status") == "ERROR", f"{st} {b[:160]}")
check("BD: /notificar también actualizó el estado por fila", (db_row(REG_IDS[1]) or ("",))[0] == "ERROR")

cur.execute("UPDATE Registration SET notificationStatus='ENVIADO', notificationSentAt=datetime('now') WHERE id=?", (REG_IDS[2],))
con.commit()
st, b = http(f"{BASE}/api/admin/registrations/notificar", "POST",
             {"id": REG_IDS[2]}, headers={"Cookie": cookie})
data = json.loads(b.decode()) if st else {}
check("/notificar anti reenvío → 409 alreadySent", st == 409 and data.get("alreadySent") is True, f"{st} {b[:160]}")

st, b = http(f"{BASE}/api/admin/registrations/notificar", "POST", {"id": ""}, headers={"Cookie": cookie})
check("/notificar 400 sin id (validación histórica intacta)", st == 400, str(st))

# ── 7. Limpieza ──
cur.execute("DELETE FROM Registration WHERE eventId IN (SELECT id FROM Event WHERE slug=?) OR id LIKE 'e2e-bulk-reg-%'", (SLUG,))
cur.execute("DELETE FROM EventDistance WHERE eventId IN (SELECT id FROM Event WHERE slug=?) OR id=? OR eventId=?", (SLUG, DIST_ID, EV_ID))
cur.execute("DELETE FROM Event WHERE slug=? OR id=?", (SLUG, EV_ID))
con.commit()
resid = cur.execute("SELECT COUNT(*) FROM Registration WHERE id LIKE 'e2e-bulk-reg-%'").fetchone()[0]
con.close()
check("limpieza: 0 filas residuales", resid == 0, str(resid))

print("-" * 72)
print(f"RESULTADO: {PASSED} OK · {FAILED} FAIL")
sys.exit(0 if FAILED == 0 else 1)
