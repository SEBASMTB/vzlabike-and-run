#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E "Importador masivo + categorías por edad + cuentas sin contraseña +
correos por lotes + bloqueo de cuentas" — contra servidor real (next start -p 3001).

Cubre:
  [A] PREVIEW: validación fila por fila (dedup cédula archivo/evento, avisos
      de correo repetido/cuenta existente), plan de EDAD y CATEGORÍA automática
      (el texto de categoría del Excel se ignora salvo especial), plan de cuenta
  [B] APPLY por trozos: CONFIRMADO (APPROVED), dorsales correlativos desde el
      número inicial (respetando la columna Dorsal del archivo), normalización
      de cédula (sin puntos ni espacios), Runner + User SIN CONTRASEÑA,
      sin duplicar cuentas por correo, cupos reales del evento (quotaTaken)
  [C] ACTIVACIÓN de cuentas importadas: login con cédula → needsActivation;
      recuperación con cédula (tolerante V-/puntuado); restablecer → login OK
      con ficha; registro con correo importado → activationSent sin duplicar
  [D] BLOQUEO: bulk bloquear por cédula → login 403 blocked; guard de sesión
      (cookie vieja → 401); desbloquear → recupera; registro → 403; export CSV
  [E] CORREOS POR LOTES: filtro notificationStatus, notificar (sin RESEND →
      ERROR con motivo), anti reenvío (409 alreadySent), bulk approve SIN
      correos (notify:false → emailsSent=0)
  [F] REVERSIÓN del lote: borra solo las filas del lote y libera cupos

Uso:  bun scripts/seed-importador-masivo.ts
      SERVER_LOG=/tmp/next3001.log E2E_BASE=http://localhost:3001 python3 scripts/e2e_importador_masivo.py
      bun scripts/cleanup-importador-masivo.ts
"""
import csv
import hashlib
import io
import json
import os
import re
import sqlite3
import sys
import time
import urllib.error
import urllib.request

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
SERVER_LOG = os.environ.get("SERVER_LOG", "/tmp/next3001.log")
SLUG = "e2e-importador-masivo"
DB_PATH = os.environ.get("E2E_DB", "db/custom.db")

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


def req(method, path, body=None, cookie=None, headers=None, raw_body=None):
    url = BASE + path
    data = raw_body if raw_body is not None else (
        json.dumps(body).encode("utf-8") if body is not None else None
    )
    r = urllib.request.Request(url, data=data, method=method)
    if body is not None or raw_body is not None:
        r.add_header("Content-Type", "application/json")
    if cookie:
        r.add_header("Cookie", cookie)
    if headers:
        for k, v in headers.items():
            if k.lower() != "cookie":
                r.add_header(k, v)
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            text = resp.read().decode("utf-8", "replace")
            try:
                return resp.status, json.loads(text)
            except Exception:
                return resp.status, text
    except urllib.error.HTTPError as e:
        text = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(text)
        except Exception:
            return e.code, text


def admin_cookie():
    req_ = urllib.request.Request(
        f"{BASE}/api/admin/auth",
        data=json.dumps({"password": os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"}).encode(),
        method="POST", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req_, timeout=30) as r:
        m = re.search(r"admin_token=([^;]+)", r.headers.get("Set-Cookie", ""))
        return f"admin_token={m.group(1)}" if m else ""


def sql(query, params=(), write=False):
    con = sqlite3.connect(DB_PATH, timeout=20)
    con.row_factory = sqlite3.Row
    try:
        cur = con.execute(query, params)
        if write:
            con.commit()
            return cur.rowcount
        return [dict(row) for row in cur.fetchall()]
    finally:
        con.close()


def build_csv():
    """Archivo estilo export de WordPress (San Sebastián): separador ';',
    cédulas puntuadas, categoría con texto WP, fechas dd/mm/yyyy y columna
    Dorsal (vacía para casi todos; 777 y 502 para probar el respeto/salto)."""
    rows = []
    # Encabezado estilo WP (con columna Dorsal)
    header = ["Cédula", "Nombre", "Apellido", "Correo", "Teléfono",
              "Género", "Fecha de nacimiento", "Modalidad", "Categoría",
              "Talla", "Equipo", "Estado", "Ciudad", "Dorsal"]
    rows.append(header)
    # 1. Carlos — 1995 → 35 en 2030 → Senior 30-39 (WP dirá otra cosa)
    rows.append(["V-89.123.456", "Carlos", "Pérez", "carlos@import-e2e.com",
                 "04141234567", "M", "15/03/1995", "21K", "15 - 18", "S",
                 "Team A", "Distrito Capital", "Caracas", ""])
    # 2. Ana — 1985 F → 45 → Master F 40-99 (texto WP ignorado) + DORSAL 502
    #    del archivo: el correlativo automático de los siguientes debe saltarlo
    rows.append(["12.345.679", "Ana", "Gómez", "ana@import-e2e.com",
                 "04241234567", "F", "07/11/1985", "21K", "15 - 18", "M",
                 "", "Miranda", "Los Teques", "502"])
    # 3. Luis — pasaporte SIN correo → SIN_CORREO
    rows.append(["AB123456", "Luis", "Martín", "", "04121234567", "M",
                 "", "21K", "", "L", "", "", "Caracas", ""])
    # 4. Sofía — 2005 F → 25, texto WP "Élite" → especial
    rows.append(["89.234.567", "Sofía", "Torres", "sofia@import-e2e.com",
                 "04161234567", "F", "20/05/2005", "21K", "Élite", "S",
                 "", "", "Caracas", ""])
    # 5. Pedro — 2012 M → 18 → Juvenil 15-18
    rows.append(["89345678", "Pedro", "Rojas", "pedro@import-e2e.com",
                 "04121234568", "M", "10/01/2012", "21K", "", "M",
                 "", "", "Caracas", ""])
    # 6. Duplicada de Carlos (misma cédula en el archivo) → ERROR
    rows.append(["V89123456", "Carlos", "Pérez 2", "carlos2@import-e2e.com",
                 "", "M", "15/03/1995", "21K", "", "S", "", "", "", ""])
    # 7. Marta — correo de la CUENTA PREEXISTENTE → warning + cuenta existente
    rows.append(["89456789", "Marta", "Bravo", "existente@import-e2e.com",
                 "04141234569", "F", "03/08/1992", "21K", "", "S",
                 "", "", "Caracas", ""])
    # 8. Correo repetido dentro del archivo (mismo de Sofía) → warning
    rows.append(["89567890", "Elena", "Díaz", "sofia@import-e2e.com",
                 "", "F", "22/07/1999", "21K", "", "S", "", "", "", ""])
    # 9. Raúl — DORSAL EXPLÍCITO del archivo (777) → se respeta
    rows.append(["89678901", "Raúl", "Castro", "raul@import-e2e.com",
                 "", "M", "05/02/1978", "21K", "", "S", "", "", "", "777"])
    # 10. Julia — correo inválido → SIN_CORREO
    rows.append(["89789012", "Julia", "Mora", "correo-invalido", "", "F",
                 "30/09/1995", "21K", "", "S", "", "", "", ""])
    # Lote generado: 60 atletas más
    for i in range(60):
        ced = f"8911{1000 + i}"
        email = f"lote{i}@import-e2e.com"
        year = 1960 + (i % 40)
        gen = "M" if i % 2 == 0 else "F"
        rows.append([ced, f"Atleta{i}", f"Prueba{i}", email, f"0412{i:08d}",
                     gen, f"01/06/{year}", "21K", "", "M", "", "", "", ""])
    return rows


def csv_bytes(rows):
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    for r in rows:
        w.writerow(r)
    return buf.getvalue().encode("utf-8")


def multipart(field_file, filename, content, fields):
    boundary = "----vbre2eboundary7MA4YWxkTrZu0gW"
    parts = []
    for k, v in fields.items():
        parts.append(
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode()
        )
    parts.append(
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"{field_file}\"; filename=\"{filename}\"\r\nContent-Type: text/csv\r\n\r\n".encode()
    )
    parts.append(content)
    parts.append(f"\r\n--{boundary}--\r\n".encode())
    body = b"".join(parts)
    return {
        "Content-Type": f"multipart/form-data; boundary={boundary}",
        "Content-Length": str(len(body)),
    }, body


def event_json():
    return req("GET", f"/api/events/{SLUG}?fresh=1")


print("=" * 72)
print("E2E Importador masivo: confirmados, dorsales, categorías por edad,")
print("cuentas sin contraseña, correos por lotes y bloqueo de cuentas")
print("=" * 72)

# ── Login admin ──
try:
    ADM = admin_cookie()
    check("login admin", ADM != "")
except Exception as e:
    print(f"FAIL login admin: {e}")
    sys.exit(1)

# ── Ids del evento y pestañas ──
st, ev = event_json()
if st != 200:
    print("FAIL evento no encontrado — ¿corriste seed-importador-masivo.ts?")
    sys.exit(1)
EID = ev["id"]
check("evento seed presente", EID != "", SLUG)
quota0 = ev.get("quotaTaken", 0)
check("quotaTaken=0 inicial", quota0 == 0, str(quota0))

ROWS = build_csv()
CONTENT = csv_bytes(ROWS)
total_data = len(ROWS) - 1

# ════════════════════════════════════════════════════════════════════
print("\n[A] PREVIEW — validación + plan de categoría/cuenta")
# ════════════════════════════════════════════════════════════════════
hdr, body = multipart("file", "lote-san-sebastian.csv", CONTENT, {"eventId": EID})
st, prev = req("POST", "/api/admin/importaciones/preview", raw_body=body, cookie=ADM, headers=hdr)
check("preview 200", st == 200, str(st))
if st != 200:
    print(json.dumps(prev, ensure_ascii=False)[:600])
    sys.exit(1)

check("filas leídas", prev.get("totalRows") == total_data, f"{prev.get('totalRows')}/{total_data}")
check("siguienteDorsalLibre=1 (evento vacío)", prev.get("siguienteDorsalLibre") == 1)
rows_by_cedula = {}
for r in prev.get("rows", []):
    key = r["data"]["idNumber"] or f"fila{r['row']}"
    rows_by_cedula[key] = r

# Dedup dentro del archivo (Carlos 2 → misma cédula pelada)
dup = rows_by_cedula.get("89123456") or {}
check("dedup cédula repetida dentro del archivo", dup.get("status") == "error",
      dup.get("message", ""))
carlos = rows_by_cedula.get("89123456", dup) if dup.get("status") != "error" else None
# Carlos original es la PRIMERA fila con esa cédula; localízalo por nombre
carlos = next((r for r in prev["rows"] if r["data"]["firstName"] == "Carlos" and r["status"] == "ok"), None)
check("Carlos ok y con edad 35 (1995 → 2030)", carlos and carlos["plan"]["edad"] == 35,
      str(carlos["plan"]["edad"]) if carlos else "—")
check("Carlos → Senior 30-39 (por edad)",
      carlos and carlos["plan"]["categoryName"] == "Senior 30-39",
      carlos["plan"]["categoryName"] if carlos else "—")

ana = next((r for r in prev["rows"] if r["data"]["firstName"] == "Ana"), None)
check("Ana edad 45 y Master F 40-99 (texto WP ignorado)",
      ana and ana["plan"]["edad"] == 45 and ana["plan"]["categoryName"] == "Master F 40-99" and ana["plan"]["categoriaMode"] == "edad",
      f"{ana['plan']['edad']} → {ana['plan']['categoryName']}" if ana else "—")

sofia = next((r for r in prev["rows"] if r["data"]["firstName"] == "Sofía"), None)
check("Sofía → Élite por texto ESPECIAL del archivo",
      sofia and sofia["plan"]["categoriaMode"] == "especial" and sofia["plan"]["categoryName"] == "Élite",
      sofia["plan"]["categoryName"] if sofia else "—")

pedro = next((r for r in prev["rows"] if r["data"]["firstName"] == "Pedro"), None)
check("Pedro (18) → Juvenil 15-18 y NO el rango amplio 16-99",
      pedro and pedro["plan"]["categoryName"] == "Juvenil 15-18",
      pedro["plan"]["categoryName"] if pedro else "—")

luis = next((r for r in prev["rows"] if r["data"]["firstName"] == "Luis"), None)
check("Luis sin correo → plan sin-correo",
      luis and luis["plan"]["accountAction"] == "sin-correo",
      luis["plan"]["accountAction"] if luis else "—")
check("Luis sin fecha → sin categoría automática",
      luis and luis["plan"]["edad"] is None and luis["plan"]["categoryId"] is None)

marta = next((r for r in prev["rows"] if r["data"]["firstName"] == "Marta"), None)
check("Marta con cuenta EXISTENTE → warning (no se duplica la cuenta)",
      marta and marta["status"] == "warning" and marta["plan"]["accountAction"] == "existente",
      f"{marta['status']} / {marta['plan']['accountAction']}" if marta else "—")

elena = next((r for r in prev["rows"] if r["data"]["firstName"] == "Elena"), None)
check("Elena correo repetido en archivo → warning",
      elena and elena["status"] == "warning", elena["message"] if elena else "—")

raul = next((r for r in prev["rows"] if r["data"]["firstName"] == "Raúl"), None)
check("Raúl dorsal del archivo (777) reconocido",
      raul and raul["data"]["bibNumber"] == 777)

julia = next((r for r in prev["rows"] if r["data"]["firstName"] == "Julia"), None)
check("Julia correo inválido → sin-correo",
      julia and julia["plan"]["accountAction"] == "sin-correo")

nuevas = prev.get("cuentas", {}).get("nuevas", 0)
# 70 filas de datos: 69 importables; planes de cuenta: 65 nuevas (incluye la
# fila error del duplicado), 2 existentes/repetidas, 2 sin correo, 1 sin clave
check("cuentas nuevas esperadas", nuevas == 66, str(nuevas))

# ════════════════════════════════════════════════════════════════════
print("\n[B] APPLY por trozos — confirmados, dorsales, Runner + User sin clave")
# ════════════════════════════════════════════════════════════════════
importables = [r for r in prev["rows"] if r["status"] != "error"]
check("filas importables = ok + warning", len(importables) == total_data - 1,
      f"{len(importables)}")

CHUNK = 25
batch_id = ""
inserted_total = 0
accounts_created = 0
accounts_linked = 0
all_ids = []
for ci in range(0, len(importables), CHUNK):
    chunk = importables[ci:ci + CHUNK]
    st, data = req("POST", "/api/admin/importaciones/apply", cookie=ADM, body={
        "eventId": EID,
        "batchId": batch_id,
        "filename": "lote-san-sebastian.csv",
        "totalRows": total_data,
        "options": {"createUsers": True, "bibStart": 500},
        "rows": [{"row": r["row"], **r["data"]} for r in chunk],
    })
    check(f"apply trozo {ci//CHUNK + 1} 200", st == 200, str(st))
    if st != 200:
        print(json.dumps(data, ensure_ascii=False)[:800])
        sys.exit(1)
    batch_id = data.get("batchId", batch_id)
    inserted_total += data.get("chunkInserted", 0)
    accounts_created += data.get("accountsCreated", 0)
    accounts_linked += data.get("accountsLinked", 0)
    all_ids.extend(data.get("insertedIds", []))

check("batchId creado una sola vez", batch_id != "")
check("insertadas totales", inserted_total == len(importables),
      f"{inserted_total}/{len(importables)}")
check("cuentas nuevas creadas", accounts_created == 65, str(accounts_created))
check("cuenta existente vinculada (Marta)", accounts_linked == 1, str(accounts_linked))

# Verificación BD: estado, dorsales, normalización, usuario sin contraseña
regs = sql(
    "SELECT id, firstName, idNumber, documentType, bibNumber, status, "
    "notificationStatus, categoryId, runnerId, email, importBatchId "
    "FROM Registration WHERE eventId = ? ORDER BY createdAt ASC, rowid ASC",
    (EID,))
check("inscripciones en BD", len(regs) == len(importables), str(len(regs)))
check("todas CONFIRMADAS (APPROVED)", all(r["status"].upper() == "APPROVED" for r in regs))
check("todas vinculadas al lote", all(r["importBatchId"] == batch_id for r in regs))
pend = [r for r in regs if r["notificationStatus"] == "PENDIENTE"]
sin_correo = [r for r in regs if r["notificationStatus"] == "SIN_CORREO"]
check("PENDIENTE para las que traen correo", len(pend) == len(importables) - 2,
      f"{len(pend)} (2 sin correo válido)")
check("SIN_CORREO para Luis y Julia", len(sin_correo) == 2,
      ", ".join(r["firstName"] for r in sin_correo))

reg_carlos = next((r for r in regs if r["firstName"] == "Carlos"), None)
check("cédula normalizada sin puntos/espacios (89123456)",
      reg_carlos and reg_carlos["idNumber"] == "89123456",
      reg_carlos["idNumber"] if reg_carlos else "—")
check("dorsal correlativo desde 500 para el 1er auto",
      reg_carlos and reg_carlos["bibNumber"] == 500,
      str(reg_carlos["bibNumber"]) if reg_carlos else "—")
reg_raul = next((r for r in regs if r["firstName"] == "Raúl"), None)
check("dorsal del ARCHIVO (777) respetado",
      reg_raul and reg_raul["bibNumber"] == 777)
reg_ana = next((r for r in regs if r["firstName"] == "Ana"), None)
check("dorsal del ARCHIVO (502) respetado (Ana)",
      reg_ana and reg_ana["bibNumber"] == 502)
bibs = [r["bibNumber"] for r in regs if r["bibNumber"] is not None]
check("dorsales únicos", len(bibs) == len(set(bibs)), f"{len(bibs)} dorsales")
check("dorsal 502 del archivo ocupado (Ana)", 502 in bibs)
sofia_reg = next((r for r in regs if r["firstName"] == "Sofía"), None)
check("correlativo SALTA el 502 del archivo (Sofía → 503)",
      sofia_reg and sofia_reg["bibNumber"] == 503,
      str(sofia_reg["bibNumber"]) if sofia_reg else "—")
check("correlativo compacto (67 autos terminan en 567)",
      max(b for b in bibs if b != 777) == 500 + 67,
      f"max_auto={max(b for b in bibs if b != 777)}")

# Categorías reales en BD (join con Category)
cat_by_reg = sql(
    "SELECT r.firstName, c.name AS cat FROM Registration r "
    "LEFT JOIN Category c ON r.categoryId = c.id WHERE r.eventId = ?",
    (EID,))
cat_map = {r["firstName"]: r["cat"] for r in cat_by_reg}
check("Carlos → Senior 30-39 en BD", cat_map.get("Carlos") == "Senior 30-39", cat_map.get("Carlos", "—"))
check("Ana → Master F 40-99 en BD", cat_map.get("Ana") == "Master F 40-99", cat_map.get("Ana", "—"))
check("Sofía → Élite en BD", cat_map.get("Sofía") == "Élite", cat_map.get("Sofía", "—"))
check("Pedro → Juvenil 15-18 en BD", cat_map.get("Pedro") == "Juvenil 15-18", cat_map.get("Pedro", "—"))

# Runner normalizado + usuario sin contraseña vinculado
run_carlos = sql("SELECT id, cedula, email FROM Runner WHERE cedula = '89123456'")
check("Runner Carlos con cédula pelada", len(run_carlos) == 1 and run_carlos[0]["email"] == "carlos@import-e2e.com")
u_carlos = sql(
    "SELECT u.id, u.passwordHash, u.emailVerified, u.runnerId, u.nombre "
    "FROM User u JOIN Runner r ON u.runnerId = r.id WHERE r.cedula = '89123456'")
check("User Carlos SIN CONTRASEÑA (hash vacío) y verificado",
      len(u_carlos) == 1 and u_carlos[0]["passwordHash"] == "" and u_carlos[0]["emailVerified"] == 1,
      f"hash_len={len(u_carlos[0]['passwordHash']) if u_carlos else '—'}")

# No duplicar cuenta pre-existente; el Runner se vinculó a ella
u_exist = sql("SELECT id, runnerId FROM User WHERE email = 'existente@import-e2e.com'")
check("cuenta preexistente sigue en 1 y quedó vinculada al Runner de Marta",
      len(u_exist) == 1 and u_exist[0]["runnerId"] is not None)
n_lote_users = sql("SELECT COUNT(*) AS n FROM User WHERE email LIKE 'lote%@import-e2e.com'")
check("cuentas del lote creadas sin contraseña",
      n_lote_users[0]["n"] == 60)
sin_hash = sql(
    "SELECT COUNT(*) AS n FROM User WHERE email LIKE '%@import-e2e.com' AND passwordHash = ''")
check("TODAS las cuentas importadas sin hash de contraseña",
      sin_hash[0]["n"] == 65, str(sin_hash[0]["n"]))

# Re-aplicar el MISMO lote → todo omitido (dedup contra el evento)
st, data2 = req("POST", "/api/admin/importaciones/apply", cookie=ADM, body={
    "eventId": EID,
    "batchId": batch_id,
    "filename": "lote-san-sebastian.csv",
    "totalRows": total_data,
    "options": {"createUsers": True, "bibStart": 500},
    "rows": [{"row": r["row"], **r["data"]} for r in importables[:5]],
})
check("re-aplicar → 200", st == 200)
check("re-aplicar → 0 insertadas (sin duplicar)",
      data2.get("chunkInserted") == 0 and data2.get("chunkSkipped") == 5,
      f"inserted={data2.get('chunkInserted')} skipped={data2.get('chunkSkipped')}")

# Cupos reales del evento (la API pública)
st, ev2 = event_json()
check("quotaTaken = inscripciones confirmadas",
      ev2.get("quotaTaken") == len(importables),
      f"{ev2.get('quotaTaken')}/{len(importables)}")

# ════════════════════════════════════════════════════════════════════
print("\n[C] ACTIVACIÓN de cuentas importadas (login/recuperación/restablecer)")
# ════════════════════════════════════════════════════════════════════
# C1: login con cédula pelada de cuenta sin contraseña → needsActivation
st, r = req("POST", "/api/auth/iniciar-sesion", body={"email": "89123456", "password": "cualquier123"})
check("login cuenta importada → 403 needsActivation",
      st == 403 and r.get("needsActivation") is True, str(st))
# C1b: tolerante con formato V- y puntuado
st, r = req("POST", "/api/auth/iniciar-sesion", body={"email": "V-89.123.456", "password": "otraclave"})
check("login tolerante V-89.123.456 → needsActivation",
      st == 403 and r.get("needsActivation") is True, str(st))

# C2: recuperación POR CÉDULA → respuesta genérica + token creado
tok_before = sql(
    "SELECT COUNT(*) AS n FROM PasswordResetToken p JOIN User u ON p.userId = u.id "
    "JOIN Runner r ON u.runnerId = r.id WHERE r.cedula = '89123456'")[0]["n"]
st, r = req("POST", "/api/auth/recuperar-contrasena", body={"email": "V-89123456"})
check("recuperar-contrasena con cédula → 200 genérico", st == 200 and r.get("ok") is True)
tok_after = sql(
    "SELECT COUNT(*) AS n FROM PasswordResetToken p JOIN User u ON p.userId = u.id "
    "JOIN Runner r ON u.runnerId = r.id WHERE r.cedula = '89123456'")[0]["n"]
check("token de activación creado para la cuenta", tok_after == tok_before + 1,
      f"{tok_before}→{tok_after}")

# C3: registro con correo importado → activationSent, sin duplicar cuenta
n_users_before = sql("SELECT COUNT(*) AS n FROM User WHERE email LIKE '%@import-e2e.com'")[0]["n"]
st, r = req("POST", "/api/auth/registrarse", body={
    "nombre": "Carlos", "apellido": "Pérez", "documentType": "CEDULA",
    "cedula": "89123456", "email": "carlos@import-e2e.com",
    "password": "clave123", "captchaToken": ""})
check("registro con correo importado → activationSent (modo E2E sin captcha)",
      st == 200 and r.get("activationSent") is True, f"{st} {str(r)[:120]}")
n_users_after = sql("SELECT COUNT(*) AS n FROM User WHERE email LIKE '%@import-e2e.com'")[0]["n"]
check("NO se duplicó la cuenta", n_users_after == n_users_before,
      f"{n_users_before}→{n_users_after}")

# C4: restablecer con token fabricado → contraseña activa → login → ficha
u_id = u_carlos[0]["id"]
raw = "E2ETokenActivacion123abc"
th = hashlib.sha256(raw.encode()).hexdigest()
sql("DELETE FROM PasswordResetToken WHERE userId = ?", (u_id,), write=True)
sql("INSERT INTO PasswordResetToken (id, createdAt, userId, tokenHash, expiresAt) "
    "VALUES ('e2etok0001', CURRENT_TIMESTAMP, ?, ?, datetime('now', '+1 hour'))",
    (u_id, th), write=True)
st, r = req("POST", "/api/auth/restablecer-contrasena", body={"token": raw, "password": "claveSegura9"})
check("restablecer contraseña → 200", st == 200 and r.get("ok") is True, str(st))
st, r = req("POST", "/api/auth/iniciar-sesion", body={"email": "carlos@import-e2e.com", "password": "claveSegura9"})
check("login tras activar → 200 con cookie", st == 200, str(st))
COOKIE_USER = ""
setc = None
try:
    req_ = urllib.request.Request(
        f"{BASE}/api/auth/iniciar-sesion",
        data=json.dumps({"email": "carlos@import-e2e.com", "password": "claveSegura9"}).encode(),
        method="POST", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req_, timeout=30) as resp:
        setc = resp.headers.get("Set-Cookie", "")
except Exception:
    pass
m = re.search(r"vbr_user_token=([^;]+)", setc or "")
COOKIE_USER = f"vbr_user_token={m.group(1)}" if m else ""
check("cookie de sesión del atleta activado", COOKIE_USER != "")
st, me = req("GET", "/api/auth/me", cookie=COOKIE_USER)
runner_ficha = me.get("runner") if isinstance(me, dict) else None
cedula_ficha = (runner_ficha or {}).get("cedula") if isinstance(runner_ficha, dict) else None
check("ficha del atleta precargada (Runner vinculado)", st == 200 and cedula_ficha == "89123456",
      str(cedula_ficha))
st, mis = req("GET", "/api/auth/mis-inscripciones", cookie=COOKIE_USER)
mis_n = len(mis.get("aprobadas", [])) if isinstance(mis, dict) else -1
check("su inscripción importada visible en Mis Inscripciones (aprobadas)",
      st == 200 and mis_n >= 1, f"{mis_n} aprobada(s) · cédula={mis.get('cedula') if isinstance(mis, dict) else '—'}")

# ════════════════════════════════════════════════════════════════════
print("\n[D] BLOQUEO de cuentas (bulk por cédula + guard de sesión)")
# ════════════════════════════════════════════════════════════════════
# D1: bloquear POR CÉDULA con formato V- (tolerante) — Carlos ya activado
st, r = req("POST", "/api/admin/users/bulk", cookie=ADM, body={
    "action": "bloquear", "cedulas": ["V-89.123.456"], "reason": "Prueba E2E de restricción"})
check("bulk bloquear por cédula → ok=1", st == 200 and r.get("ok") == 1,
      f"{st} {str(r)[:120]}")

# D2: login bloqueado → 403 blocked con mensaje claro
st, r = req("POST", "/api/auth/iniciar-sesion", body={"email": "carlos@import-e2e.com", "password": "claveSegura9"})
check("login bloqueado → 403 blocked", st == 403 and r.get("blocked") is True, str(st))

# D3: guard de sesión — cookie válida previa → me 401 mientras bloqueado
st, me = req("GET", "/api/auth/me", cookie=COOKIE_USER)
check("guard: sesión de cuenta bloqueada → 401", st == 401, str(st))

# D4: registro con correo de cuenta bloqueada → 403 blocked
st, r = req("POST", "/api/auth/registrarse", body={
    "nombre": "X", "apellido": "Y", "documentType": "CEDULA",
    "cedula": "89999999", "email": "carlos@import-e2e.com",
    "password": "clave123", "captchaToken": ""})
check("registro con correo bloqueado → 403 blocked",
      st == 403 and r.get("blocked") is True, str(st))

# D5: desbloquear → la cuenta vuelve (me 200 con la MISMA cookie)
st, r = req("POST", "/api/admin/users/bulk", cookie=ADM, body={
    "action": "desbloquear", "cedulas": ["89123456"]})
check("bulk desbloquear → ok=1", st == 200 and r.get("ok") == 1)
st, me = req("GET", "/api/auth/me", cookie=COOKIE_USER)
check("tras desbloquear, la sesión vuelve a ser válida (me 200)", st == 200, str(st))

# D6: export CSV incluye estado de restricción
st, csv_text = req("GET", "/api/admin/export/usuarios?formato=csv", cookie=ADM)
bloqueadas = 0
if st == 200 and isinstance(csv_text, str):
    lines = csv_text.splitlines()
    check("export CSV trae columna «Estado de Restricción»",
          any("Estado de Restricción" in l for l in lines[:2]))
    # bloquear a alguien y volver a exportar
    st2, _ = req("POST", "/api/admin/users/bulk", cookie=ADM, body={
        "action": "bloquear", "ids": [u_id], "reason": "E2E"})
    st3, csv2 = req("GET", "/api/admin/export/usuarios?formato=csv", cookie=ADM)
    if st3 == 200 and isinstance(csv2, str):
        bloqueadas = csv2.count("Bloqueada")
        check("export refleja la cuenta Bloqueada", bloqueadas >= 1, f"{bloqueadas}")
    req("POST", "/api/admin/users/bulk", cookie=ADM, body={
        "action": "desbloquear", "ids": [u_id]})
else:
    check("export CSV 200", False, str(st))

# ════════════════════════════════════════════════════════════════════
print("\n[E] CORREOS por lotes (filtro, estados, anti reenvío, bulk sin correos)")
# ════════════════════════════════════════════════════════════════════
# E1: el filtro notificationStatus devuelve solo PENDIENTE (capado a 50 por página)
st, data = req("GET", f"/api/admin/registrations?eventId={EID}&status=todos&notificationStatus=pendiente-envio&limit=50&page=1", cookie=ADM)
regs_pend = data.get("registrations", []) if isinstance(data, dict) else []
check("filtro pendiente-envio → solo PENDIENTE",
      st == 200 and len(regs_pend) == min(50, len(pend)) and
      all(r.get("notificationStatus") == "PENDIENTE" for r in regs_pend),
      f"{len(regs_pend)} de {len(pend)}")
check("«siguientes 50 pendientes» cubre el lote", len(regs_pend) == 50,
      f"{len(regs_pend)}")

# E2: notificar SIN RESEND → estado ERROR con motivo visible
target = regs_pend[0]["id"] if regs_pend else None
st, r = req("POST", "/api/admin/registrations/notificar", cookie=ADM, body={"id": target})
check("notificar sin RESEND → ERROR con motivo",
      st == 502 and r.get("status") == "ERROR" and "RESEND" in str(r.get("error", "")),
      f"{st} {str(r.get('error'))[:60]}")
row = sql("SELECT notificationStatus, notificationError FROM Registration WHERE id = ?", (target,))
check("fila queda en ERROR con el motivo guardado",
      row and row[0]["notificationStatus"] == "ERROR" and "RESEND" in str(row[0]["notificationError"]))

# E3: anti reenvío — fila ENVIADO → 409 alreadySent
sql("UPDATE Registration SET notificationStatus = 'ENVIADO', notificationSentAt = CURRENT_TIMESTAMP WHERE id = ?", (regs_pend[1]["id"],), write=True)
st, r = req("POST", "/api/admin/registrations/notificar", cookie=ADM, body={"id": regs_pend[1]["id"]})
check("reenvío sobre ENVIADO → 409 alreadySent",
      st == 409 and r.get("alreadySent") is True, str(st))

# E4: bulk approve SIN correos (notify:false) → emailsSent=0
aprobable = regs_pend[2]["id"] if len(regs_pend) > 2 else target
st, r = req("POST", "/api/admin/registrations/bulk", cookie=ADM, body={
    "action": "approve", "ids": [aprobable], "notify": False})
check("bulk approve notify:false → 0 correos enviados",
      st == 200 and r.get("emailsSent") == 0, str(r.get("emailsSent")))

# E5: campo de notificación presente en el listado (estructura del panel)
st, data = req("GET", f"/api/admin/registrations?eventId={EID}&status=todos&limit=1&page=1", cookie=ADM)
first = (data.get("registrations") or [{}])[0] if isinstance(data, dict) else {}
check("listado expone notificationStatus/SentAt/Error",
      "notificationStatus" in first and "notificationSentAt" in first and "notificationError" in first)

# ════════════════════════════════════════════════════════════════════
print("\n[F] REVERSIÓN del lote — borra SOLO las filas del lote")
# ════════════════════════════════════════════════════════════════════
st, r = req("POST", "/api/admin/importaciones/revert", cookie=ADM, body={"batchId": batch_id})
check("revert 200", st == 200, f"{st} {str(r)[:120]}")
st, r = req("POST", "/api/admin/importaciones/revert", cookie=ADM, body={"batchId": batch_id})
check("revert doble → lote ya revertido (sin filas que borrar)",
      st == 200 or st == 409, str(st))
regs_left = sql("SELECT COUNT(*) AS n FROM Registration WHERE eventId = ?", (EID,))
check("evento sin inscripciones tras revertir", regs_left[0]["n"] == 0, str(regs_left[0]["n"]))
st, ev3 = event_json()
check("cupos liberados (quotaTaken=0)", ev3.get("quotaTaken") == 0, str(ev3.get("quotaTaken")))
# Los runners y cuentas importadas PERMANECEN (historial del atleta, no del evento)
n_runners = sql("SELECT COUNT(*) AS n FROM Runner WHERE cedula LIKE '89%' AND cedula LIKE '89%'")[0]["n"]
check("runners importados permanecen tras revertir (perfil del atleta)", n_runners >= 60, str(n_runners))

# ── Resumen ──
print("\n" + "=" * 72)
print(f"RESULTADO: {PASSED} OK · {FAILED} FAIL")
print("=" * 72)
sys.exit(1 if FAILED else 0)
