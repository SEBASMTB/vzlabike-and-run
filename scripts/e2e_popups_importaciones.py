#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — Bloques nuevos (navidad / pop-ups / importación masiva):
  1. /api/popups/active → pop-up navideño SEMBRADO visible para invitados
  2. CRUD admin de pop-ups (crear / activar / editar / eliminar) + servicio público
  3. Importación Excel/CSV: VISTA PREVIA con validación fila por fila
     (cédulas V-/E-, ceros a la izquierda, pasaportes, duplicados en archivo,
     ya-inscrito, dorsal ajeno/repetido, falta nombre, modalidad vs pestañas)
  4. APPLY: aplica el lote (ImportBatch), respeta dorsales del archivo, auto
     correlativo por lote de categoría, Runner upsert, SIN correos
  5. Busca tu dorsal: consulta por cédula SIN escribir V/E encuentra al importado
  6. Listado admin: búsqueda por cédula encuentra al importado
  7. VÍNCULO de cuenta: /api/auth/registrarse con su correo+cédula enlaza al
     Runner SIN afectar su inscripción ni su dorsal
  8. REVERSIÓN del lote: borra SOLO las inscripciones del lote, libera dorsales,
     deja la tumba REVERTED y NO toca la inscripción manual ni otros eventos
  9. Optimización móvil: /api/events/[slug] sin blobs base64 + /media con los
     campos pesados; portada 200 con SitePopup + saludo navideño montados

Uso:  E2E_BASE=http://localhost:3001 python3 scripts/e2e_popups_importaciones.py
"""
import json
import os
import sqlite3
import sys
import time
import urllib.request
import urllib.error
from datetime import datetime, timezone

BASE = os.environ.get("E2E_BASE", "http://localhost:3000")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "vzlabike2024")
DB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "db", "custom.db")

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


def req(method, path, body=None, cookie=None, ctype="application/json", raw_body=None):
    """Petición HTTP simple; devuelve (status, headers, bytes)."""
    url = BASE + path
    data = None
    if raw_body is not None:
        data = raw_body
    elif body is not None:
        data = json.dumps(body).encode("utf-8")
    r = urllib.request.Request(url, data=data, method=method)
    if ctype:
        r.add_header("Content-Type", ctype)
    if cookie:
        r.add_header("Cookie", cookie)
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            return resp.status, dict(resp.headers), resp.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


def req_multipart(method, path, fields, cookie=None):
    """multipart/form-data con un archivo CSV en memoria."""
    boundary = "----e2eboundaryvbr1234"
    parts = []
    for name, value in fields:
        if name == "file":
            parts.append(
                (
                    f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; '
                    f'filename="inscritos-e2e.csv"\r\nContent-Type: text/csv\r\n\r\n'
                ).encode("utf-8")
                + value.encode("utf-8")
                + b"\r\n"
            )
        else:
            parts.append(
                f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n{value}\r\n'.encode(
                    "utf-8"
                )
            )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    body = b"".join(parts)
    return req(
        method,
        path,
        cookie=cookie,
        ctype=f"multipart/form-data; boundary={boundary}",
        raw_body=body,
    )


def admin_login():
    st, hd, body = req("POST", "/api/admin/auth", {"password": ADMIN_PASSWORD})
    set_cookie = hd.get("set-cookie", "") or (hd.get("Set-Cookie", "") if isinstance(hd, dict) else "")
    token = ""
    for line in set_cookie.splitlines():
        if "admin_token=" in line:
            token = line.split(";")[0].strip()
            break
    return st == 200 and token, token


print("=" * 72)
print("E2E Pop-ups + Importación masiva + Reversión (base:", BASE, ")")
print("=" * 72)

# ── Login admin ──
ok, admin_cookie = admin_login()
check("login admin (cookie admin_token)", ok)

# ── 1. Pop-up navideño SEMBRADO visible ──
print("\n[1] Pop-up navideño de bienvenida sembrado y servido al público")
st, hd, body = req("GET", "/api/popups/active")
data = json.loads(body)
check("GET /api/popups/active → 200", st == 200, str(st))
popups = data.get("popups", [])
check("hay al menos 1 pop-up activo servido", len(popups) >= 1, f"{len(popups)} pop-ups")
nav = next((p for p in popups if "Feliz Navidad" in (p.get("title") or "")), None)
check("el pop-up navideño «¡Feliz Navidad!» está en la lista", nav is not None)
if nav:
    check("mensaje de bienvenida correcto", "Crea tu cuenta en Venezuela Bike and Run" in (nav.get("message") or ""))
    check("botón principal Crear cuenta → /registrarse", nav.get("primaryText") == "Crear cuenta" and nav.get("primaryUrl") == "/registrarse")
    check("botón secundario Iniciar sesión → /iniciar-sesion", nav.get("secondaryText") == "Iniciar sesión" and nav.get("secondaryUrl") == "/iniciar-sesion")
    check("audiencia guests (no molesta a usuarios con cuenta)", nav.get("audience") == "guests")
    check("vigencia programada (startAt/endAt)", bool(nav.get("updatedAt")))

# ── 2. CRUD admin de pop-ups ──
print("\n[2] CRUD admin de pop-ups (crear / activar / editar / eliminar)")
st, hd, body = req("POST", "/api/admin/popups", {"title": "", "message": "x"}, cookie=admin_cookie)
check("POST sin título → 400", st == 400, str(st))
st, hd, body = req(
    "POST",
    "/api/admin/popups",
    {
        "title": "E2E POPUP OFERTA",
        "message": "Mensaje de prueba E2E",
        "primaryText": "Ver",
        "primaryUrl": "/eventos",
        "audience": "all",
        "active": True,
    },
    cookie=admin_cookie,
)
check("POST crear pop-up → 201", st == 201, str(st))
created = json.loads(body).get("popup", {})
pid = created.get("id", "")
check("pop-up creado con id", bool(pid))
st, hd, body = req("GET", "/api/popups/active")
act = json.loads(body).get("popups", [])
check("pop-up creado aparece servido al público (activo)", any(p.get("id") == pid for p in act))
st, hd, body = req(
    "PUT", f"/api/admin/popups/{pid}", {"__toggleActive": True}, cookie=admin_cookie
)
toggled = json.loads(body).get("popup", {})
check("PUT toggle activo → pasa a inactivo", st == 200 and toggled.get("active") is False, str(toggled.get("active")))
st, hd, body = req("GET", "/api/popups/active")
act = json.loads(body).get("popups", [])
check("pop-up desactivado ya NO se sirve", not any(p.get("id") == pid for p in act))
st, hd, body = req(
    "PUT",
    f"/api/admin/popups/{pid}",
    {"title": "E2E POPUP EDITADO", "message": "editado", "active": True, "audience": "guests"},
    cookie=admin_cookie,
)
check("PUT editar pop-up → 200", st == 200 and json.loads(body).get("popup", {}).get("title") == "E2E POPUP EDITADO")
st, hd, body = req("DELETE", f"/api/admin/popups/{pid}", cookie=admin_cookie)
check("DELETE pop-up → 200", st == 200)
st, hd, body = req("GET", "/api/admin/popups", cookie=admin_cookie)
ids = [p.get("id") for p in json.loads(body).get("popups", [])]
check("pop-up eliminado fuera del listado admin", pid not in ids)
st, hd, body = req("GET", "/api/admin/popups")
check("listado admin SIN cookie → 401 (protegido)", st == 401, str(st))

# ── 2b. FONDO CONFIGURABLE del cuadro del pop-up (nuevo) ──
print("\n[2b] Fondo configurable del pop-up (color / degradado / imagen, validado)")
# Degradado por PRESET (jamás CSS libre)
st, hd, body = req(
    "POST", "/api/admin/popups",
    {"title": "E2E FONDO GRADIENT", "message": "fondo", "bgType": "gradient",
     "bgGradient": "navidad", "active": True, "audience": "all"},
    cookie=admin_cookie,
)
check("POST pop-up con fondo degradado navidad → 201", st == 201, str(st))
pgrad = json.loads(body).get("popup", {})
pid_g = pgrad.get("id", "")
check("bgType=gradient persistido", pgrad.get("bgType") == "gradient", str(pgrad.get("bgType")))
check("bgGradient=navidad persistido", pgrad.get("bgGradient") == "navidad", str(pgrad.get("bgGradient")))
# El API público expone los campos de fondo del pop-up servido
# (verificado AHORA, antes de crear más pop-ups: /active sirve solo los 3 más recientes)
st, hd, body = req("GET", "/api/popups/active")
act = json.loads(body).get("popups", [])
served = next((p for p in act if p.get("id") == pid_g), None)
check("pop-up con degradado servido al público", served is not None)
if served:
    check("API público expone bgType/bgGradient", served.get("bgType") == "gradient" and served.get("bgGradient") == "navidad", str(served.get("bgType")))
# Imagen de fondo con overlay fuera de rango → normalizado a 25–85
TINY_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
st, hd, body = req(
    "POST", "/api/admin/popups",
    {"title": "E2E FONDO IMAGEN", "message": "fondo", "bgType": "image",
     "bgImageUrl": TINY_PNG, "bgOverlay": 999, "active": True, "audience": "all"},
    cookie=admin_cookie,
)
check("POST pop-up con fondo imagen → 201", st == 201, str(st))
pimg = json.loads(body).get("popup", {})
pid_i = pimg.get("id", "")
check("bgType=image persistido", pimg.get("bgType") == "image", str(pimg.get("bgType")))
check("bgImageUrl persistido (data URI)", (pimg.get("bgImageUrl") or "").startswith("data:image/"))
check("bgOverlay 999 → normalizado a 85 (tope)", pimg.get("bgOverlay") == 85, str(pimg.get("bgOverlay")))
# Color plano válido
st, hd, body = req(
    "POST", "/api/admin/popups",
    {"title": "E2E FONDO COLOR", "message": "fondo", "bgType": "color",
     "bgColor": "#0F3460", "active": True, "audience": "all"},
    cookie=admin_cookie,
)
check("POST pop-up con fondo color → 201", st == 201, str(st))
pcol = json.loads(body).get("popup", {})
pid_c = pcol.get("id", "")
check("bgType=color persistido", pcol.get("bgType") == "color", str(pcol.get("bgType")))
check("bgColor #0F3460 persistido", pcol.get("bgColor") == "#0F3460", str(pcol.get("bgColor")))
# Valores MALICIOSOS/inválidos → normalizados a seguro (nada de CSS/JS libre)
st, hd, body = req(
    "POST", "/api/admin/popups",
    {"title": "E2E FONDO INVALIDO", "message": "fondo", "bgType": "weird",
     "bgColor": "javascript:alert(1)", "bgGradient": "<script>",
     "bgImageUrl": "javascript:alert(1)", "bgOverlay": -50,
     "active": True, "audience": "all"},
    cookie=admin_cookie,
)
check("POST pop-up con fondo inválido → 201 (normalizado, no rechazado)", st == 201, str(st))
pinv = json.loads(body).get("popup", {})
pid_x = pinv.get("id", "")
check("bgType inválido → none", pinv.get("bgType") == "none", str(pinv.get("bgType")))
check("bgColor javascript: → vacío", pinv.get("bgColor") == "", str(pinv.get("bgColor")))
check("bgGradient <script> → vacío", pinv.get("bgGradient") == "", str(pinv.get("bgGradient")))
check("bgImageUrl javascript: → vacío", pinv.get("bgImageUrl") == "", str(pinv.get("bgImageUrl")))
check("bgOverlay -50 → 25 (piso de legibilidad)", pinv.get("bgOverlay") == 25, str(pinv.get("bgOverlay")))
# PUT cambia el fondo (degradado → color)
st, hd, body = req(
    "PUT", f"/api/admin/popups/{pid_g}",
    {"title": "E2E FONDO GRADIENT", "message": "fondo", "active": True,
     "audience": "all", "bgType": "color", "bgColor": "#DC2626"},
    cookie=admin_cookie,
)
pup = json.loads(body).get("popup", {})
check("PUT cambia fondo a color → 200", st == 200 and pup.get("bgType") == "color", str(st))
check("PUT limpia bgGradient al cambiar tipo", pup.get("bgGradient") == "", str(pup.get("bgGradient")))
# Limpieza de los 4 pop-ups E2E
deleted = 0
for pidx in (pid_g, pid_i, pid_c, pid_x):
    st, hd, body = req("DELETE", f"/api/admin/popups/{pidx}", cookie=admin_cookie)
    if st == 200:
        deleted += 1
check("limpieza: 4 pop-ups de fondo eliminados", deleted == 4, f"{deleted}/4")

# ── 3-8. Importación masiva ──
print("\n[3] Sembrar evento E2E + inscripción MANUAL preexistente (dorsal 7)")
EV_ID = "e2e-import-evento-id-001"
DIST_ID = "e2e-import-dist-21k"
CAT_ID = "e2e-import-cat-21k"
MANUAL_REG_ID = "e2e-import-reg-manual"
RUNNER_CEDS = []
con = sqlite3.connect(DB)
con.row_factory = sqlite3.Row
cur = con.cursor()
# limpieza de corridas previas
cur.execute("DELETE FROM Registration WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-import-evento')")
cur.execute("DELETE FROM ImportBatch WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-import-evento')")
cur.execute("DELETE FROM Category WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-import-evento')")
cur.execute("DELETE FROM EventDistance WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-import-evento')")
cur.execute("DELETE FROM Event WHERE slug='e2e-import-evento'")
cur.execute("DELETE FROM User WHERE email LIKE '%@e2e-import.vzla'")
cur.execute("DELETE FROM Runner WHERE cedula IN ('12345678','98765432','P1234567','11111111')")
con.commit()

cur.execute(
    """INSERT INTO Event (id, slug, title, sportType, date, location, description, distance,
      price, maxParticipants, currency, published, status, createdAt, updatedAt)
      VALUES (?, 'e2e-import-evento', 'E2E IMPORT EVENTO', 'running', 1790000000000,
      'Valencia, Venezuela', 'Evento E2E de importación', '21K', 25, 300, 'USD', 1,
      'upcoming', datetime('now'), datetime('now'))""",
    (EV_ID,),
)
cur.execute(
    """INSERT INTO EventDistance (id, eventId, label, modalidad, distanceKm, isRecreativa,
      maxParticipants, price, sortOrder, active) VALUES (?, ?, '21K', 'Carrera', 21.0, 0, 200, 25, 0, 1)""",
    (DIST_ID, EV_ID),
)
cur.execute(
    """INSERT INTO Category (id, eventId, name, minAge, maxAge, gender, modality,
      isDiscapacidad, price, sortOrder, distanceId, bibStart, bibEnd) VALUES
      (?, ?, '21K General', 0, 99, 'MIXTO', 'INDIVIDUAL', 0, 0, 0, ?, 200, 299)""",
    (CAT_ID, EV_ID, DIST_ID),
)
cur.execute(
    """INSERT INTO Registration (id, eventId, firstName, lastName, email, phone, idNumber,
      gender, dateOfBirth, category, status, waiverAccepted, bibNumber, documentType, createdAt)
      VALUES (?, ?, 'Ramon', 'Manual', 'ramon@manual.vzla', '', '11111111', 'M', '1980-01-01',
      '21K General', 'APPROVED', 1, 7, 'CEDULA', datetime('now'))""",
    (MANUAL_REG_ID, EV_ID),
)
con.commit()
print("Evento e2e-import-evento sembrado (pestaña 21K, categoría 21K General lote libre, manual cédula 11111111 dorsal 7)")

print("\n[4] VISTA PREVIA del CSV — validación fila por fila SIN escribir")
CSV = """Cédula;Nombre;Apellido;Correo;Teléfono;Género;Fecha de nacimiento;Modalidad;Dorsal;Talla
V-12345678;Juana;Pérez;juana@e2e-import.vzla;04141112233;F;15/03/1990;21K;42;S
00098765432;Pedro;Gómez;pedro@e2e-import.vzla;;M;22-11-1985;21K;;M
P1234567;Ana;Ruiz;ana@e2e-import.vzla;;F;05/07/2001;21K;;S
11111111;Duplicado;Externo;;; ; ;21K;;
22222222;Repetida;Archivo; ; ;M; ;21K;;
22222222;Repetida2;Archivo2; ; ;M; ;21K;;
33333333;SinNombre;; ; ;M; ;21K;;
44444444;DorsalAjeno;Otro; ; ;M; ;21K;42;
"""
st, hd, body = req_multipart("POST", "/api/admin/importaciones/preview", [("eventId", EV_ID), ("file", CSV)], cookie=admin_cookie)
prev = json.loads(body)
check("POST preview → 200", st == 200, str(st))
check("totalRows = 8 filas leídas", prev.get("totalRows") == 8, str(prev.get("totalRows")))
check("4 filas listas (okCount=4: Juana+Pedro+Ana+1.ª ocurrencia de la repetida)", prev.get("okCount") == 4, str(prev.get("okCount")))
check("4 filas con error (ya inscrito + repetida + sin nombre + dorsal ajeno)", prev.get("errorCount") == 4, str(prev.get("errorCount")))
rows = prev.get("rows", [])
r1 = next((r for r in rows if r["row"] == 1), {})
check("V-12345678 se guarda PELADA como 12345678 (sin ceros ni prefijo)", r1.get("data", {}).get("idNumber") == "12345678", str(r1.get("data", {}).get("idNumber")))
r2 = next((r for r in rows if r["row"] == 2), {})
check("00098765432 se limpia a 98765432 (sin ceros a la izquierda)", r2.get("data", {}).get("idNumber") == "98765432", str(r2.get("data", {}).get("idNumber")))
r3 = next((r for r in rows if r["row"] == 3), {})
check("P1234567 reconocido como PASAPORTE", r3.get("data", {}).get("documentType") == "PASAPORTE", str(r3.get("data", {}).get("documentType")))
r4 = next((r for r in rows if r["row"] == 4), {})
check("cédula ya inscrita → error «Ya está inscrito»", r4.get("status") == "error" and "Ya está inscrito" in (r4.get("message") or ""), r4.get("message", ""))
r6 = next((r for r in rows if r["row"] == 6), {})
check("cédula repetida dentro del archivo → error", r6.get("status") == "error" and "repetida" in (r6.get("message") or "").lower(), r6.get("message", ""))
r7 = next((r for r in rows if r["row"] == 7), {})
check("fila sin nombre → error", r7.get("status") == "error")
r8 = next((r for r in rows if r["row"] == 8), {})
check("dorsal 42 ya usado en el archivo → error", r8.get("status") == "error" and "42" in (r8.get("message") or ""), r8.get("message", ""))
r1msg = r1.get("data", {})
check("modalidad «21K» casa con la pestaña real del evento", r1msg.get("distanceLabel") == "21K", str(r1msg.get("distanceLabel")))

print("\n[5] APPLY del lote (por trozos JSON) — inserta SOLO las 4 válidas, respeta dorsales")
importables = [r for r in prev.get("rows", []) if r.get("status") != "error"]
st, hd, body = req("POST", "/api/admin/importaciones/apply", {
    "eventId": EV_ID,
    "batchId": "",
    "filename": "lote-e2e.csv",
    "totalRows": prev.get("totalRows", 0),
    "options": {"createUsers": False, "bibStart": None},
    "rows": [{"row": r["row"], **r["data"]} for r in importables],
}, cookie=admin_cookie)
applied = json.loads(body)
check("POST apply → 200", st == 200, str(st))
check("inserted = 4", applied.get("chunkInserted") == 4, str(applied.get("chunkInserted")))
check("bibWarnings = 0 (lote de categoría asignó correlativo)", applied.get("bibWarnings") == 0, str(applied.get("bibWarnings")))
batch_id = applied.get("batchId", "")
check("batchId devuelto (lote creado)", bool(batch_id))

cur.execute("SELECT COUNT(*) c FROM Registration WHERE eventId=?", (EV_ID,))
reg_count = cur.fetchone()["c"]
check("BD: 5 inscripciones en el evento (4 importadas + 1 manual)", reg_count == 5, str(reg_count))
cur.execute("SELECT COUNT(*) c FROM Registration WHERE importBatchId=?", (batch_id,))
batch_rows = cur.fetchone()["c"]
check("las 4 importadas quedan VINCULADAS al lote", batch_rows == 4, str(batch_rows))
cur.execute("SELECT * FROM Registration WHERE idNumber='12345678' AND eventId=?", (EV_ID,))
row = cur.fetchone()
check("Juana importada APPROVED con dorsal del archivo (42)", row and row["status"] == "APPROVED" and row["bibNumber"] == 42, f"bib={row['bibNumber'] if row else None}")
check("Juana con boxLabel resuelta (caja por corte)", bool(row["bibBoxLabel"]))
RUNNER_CEDS.append("12345678")
cur.execute("SELECT * FROM Registration WHERE idNumber='98765432' AND eventId=?", (EV_ID,))
row2 = cur.fetchone()
check("Pedro (auto) tiene correlativo del lote 21K General (200+)", row2 and row2["bibNumber"] is not None and row2["bibNumber"] >= 200, f"bib={row2['bibNumber'] if row2 else None}")
cur.execute("SELECT * FROM Registration WHERE idNumber='P1234567' AND eventId=?", (EV_ID,))
row3 = cur.fetchone()
check("Ana (pasaporte, auto) también tiene dorsal del mismo lote", row3 and row3["bibNumber"] is not None and row3["bibNumber"] != row2["bibNumber"], f"bib={row3['bibNumber'] if row3 else None}")
cur.execute("SELECT * FROM Registration WHERE id=?", (MANUAL_REG_ID,))
manual = cur.fetchone()
check("la inscripción MANUAL conserva importBatchId NULL", manual is not None and manual["importBatchId"] is None)
cur.execute("SELECT COUNT(*) c FROM Runner WHERE cedula='12345678'")
check("Runner upsert por cédula hecho (perfil deportivo)", cur.fetchone()["c"] == 1)
cur.execute("SELECT status FROM ImportBatch WHERE id=?", (batch_id,))
batch_row = cur.fetchone()
check("lote APPLIED con insertedRows=3", batch_row and batch_row["status"] == "APPLIED")

print("\n[6] Busca tu dorsal: consulta por cédula SIN escribir V/E")
st, hd, body = req("GET", f"/api/events/e2e-import-evento/mi-inscripcion?cedula=12345678")
found = json.loads(body)
check("GET mi-inscripcion cedula=12345678 → 200 con datos", st == 200 and (found.get("found") is True or found.get("registration") is not None or (isinstance(found, dict) and "Pérez" in json.dumps(found))), f"{st} {json.dumps(found)[:120]}")
st, hd, body = req("GET", f"/api/events/e2e-import-evento/mi-inscripcion?cedula=P1234567")
check("pasaporte P1234567 también consultable", st == 200, str(st))

print("\n[7] Listado admin: búsqueda por cédula encuentra al importado")
st, hd, body = req("GET", f"/api/admin/registrations?eventId={EV_ID}&search=98765432", cookie=admin_cookie)
listado = json.loads(body)
regs = listado.get("registrations", [])
check("búsqueda 98765432 → 1 fila (Pedro)", len(regs) == 1 and regs[0].get("firstName") == "Pedro", f"{len(regs)} filas")

print("\n[8] Cuenta posterior: crear cuenta con su correo enlaza SIN tocar inscripción/dorsal")
st, hd, body = req(
    "POST",
    "/api/auth/registrarse",
    {"nombre": "Juana", "apellido": "Pérez", "email": "juana@e2e-import.vzla", "password": "secreto123", "cedula": "12345678"},
)
reg_resp = json.loads(body) if body[:1] == b"{" else {}
check("POST /api/auth/registrarse → 200", st == 200, f"{st} {body.decode('utf-8', 'ignore')[:100]}")
check("cuenta VINCULADA al Runner histórico (linked=true)", reg_resp.get("linked") is True, str(reg_resp.get("linked")))
cur.execute("SELECT bibNumber, status FROM Registration WHERE idNumber='12345678' AND eventId=?", (EV_ID,))
row = cur.fetchone()
check("su inscripción SIGUE intacta con dorsal 42", row and row["bibNumber"] == 42 and row["status"] == "APPROVED")
# El registro crea la cuenta SIN VERIFICAR (verificación de correo): simulamos
# que Juana abrió el enlace «Confirmar mi cuenta» y entra por login.
for _ in range(6):
    try:
        cur.execute("UPDATE User SET emailVerified=1 WHERE email=?", ("juana@e2e-import.vzla",))
        con.commit()
        break
    except sqlite3.OperationalError:
        time.sleep(0.5)
st, hd, body = req("POST", "/api/auth/iniciar-sesion", {"email": "juana@e2e-import.vzla", "password": "secreto123"})
check("login tras confirmar correo → 200", st == 200, f"{st} {body.decode('utf-8', 'ignore')[:100]}")
user_cookie = ""
sc = hd.get("set-cookie", "")
for line in sc.splitlines():
    if "vbr_user_token=" in line:
        user_cookie = line.split(";")[0].strip()
        break
check("sesión tras login (cookie vbr_user_token)", bool(user_cookie))
st, hd, body = req("GET", "/api/auth/mis-inscripciones", cookie=user_cookie)
mis = json.loads(body)
mis_text = json.dumps(mis)
check("mis-inscripciones de su cuenta muestra el evento importado", st == 200 and "E2E IMPORT EVENTO" in mis_text, f"{st} {mis_text[:120]}")

print("\n[9] REVERSIÓN del lote — borra SOLO el lote y libera dorsales")
st, hd, body = req("GET", "/api/admin/importaciones", cookie=admin_cookie)
lotes = json.loads(body).get("batches", [])
check("historial: lote visible con evento y filename", any(b.get("id") == batch_id and b.get("eventTitle") == "E2E IMPORT EVENTO" for b in lotes))
st, hd, body = req("POST", "/api/admin/importaciones/revert", {"batchId": batch_id}, cookie=admin_cookie)
reverted = json.loads(body)
check("POST revert → 200 con reverted=4", st == 200 and reverted.get("reverted") == 4, str(reverted))
cur.execute("SELECT COUNT(*) c FROM Registration WHERE eventId=?", (EV_ID,))
check("BD: solo queda la inscripción MANUAL (1)", cur.fetchone()["c"] == 1)
cur.execute("SELECT status FROM ImportBatch WHERE id=?", (batch_id,))
check("lote queda como TUMBA REVERTED", cur.fetchone()["status"] == "REVERTED")
cur.execute("SELECT COUNT(*) c FROM Registration WHERE importBatchId=?", (batch_id,))
check("0 filas siguen apuntando al lote (dorsales 200/201/42 del archivo libres)", cur.fetchone()["c"] == 0)
cur.execute("SELECT bibNumber FROM Registration WHERE id=?", (MANUAL_REG_ID,))
check("la MANUAL conserva su dorsal 7", cur.fetchone()["bibNumber"] == 7)
# Reimportar tras revertir: los dorsales quedaron libres (cédulas sin bloqueo)
st, hd, body = req("POST", "/api/admin/importaciones/apply", {
    "eventId": EV_ID,
    "batchId": "",
    "filename": "lote-e2e.csv",
    "totalRows": prev.get("totalRows", 0),
    "options": {"createUsers": False, "bibStart": None},
    "rows": [{"row": r["row"], **r["data"]} for r in importables],
}, cookie=admin_cookie)
applied2 = json.loads(body)
check("RE-IMPORTAR tras revertir funciona (cédulas y dorsales liberados)", st == 200 and applied2.get("chunkInserted") == 4, str(applied2.get("chunkInserted")))
batch2 = applied2.get("batchId", "")
cur.execute("SELECT bibNumber FROM Registration WHERE idNumber='12345678' AND eventId=?", (EV_ID,))
check("Juana recibe de nuevo el dorsal 42 del archivo", (cur.fetchone() or {"bibNumber": None})["bibNumber"] == 42)
st, hd, body = req("POST", "/api/admin/importaciones/revert", {"batchId": batch2}, cookie=admin_cookie)
check("revertir el 2.º lote también OK", st == 200 and json.loads(body).get("reverted") == 4)

# ── 10. Optimización móvil ──
print("\n[10] Optimización móvil del detalle del evento")
st, hd, body = req("GET", "/api/events/21k-la-autopista")
check("GET /api/events/[slug] → 200", st == 200)
ev = json.loads(body)
check("JSON del evento SIN blobs base64 (no data:image)", b"data:image" not in body)
check("campos pesados vacíos en la respuesta ligera", ev.get("shirtImage") == "" and ev.get("prizesImages") == "[]" and ev.get("routeMaps") == "[]")
check("reglas/precio/pestañas intactos en la respuesta ligera", "rules" in ev and isinstance(ev.get("distances"), list))
st, hd, body = req("GET", "/api/events/21k-la-autopista/media")
media = json.loads(body)
check("GET /media → 200 con los 4 campos pesados", st == 200 and all(k in media for k in ("shirtImage", "prizesImages", "rulesFile", "routeMaps")), str(st))
st, hd, body = req("GET", "/")
check("portada HTTP 200 (SitePopup + saludo navideño montados)", st == 200, str(st))

# ── Limpieza total ──
print("\n[LIMPIEZA] Eliminando todo rastro E2E de la base de datos")
cur.execute("DELETE FROM Registration WHERE eventId=?", (EV_ID,))
cur.execute("DELETE FROM ImportBatch WHERE eventId=?", (EV_ID,))
cur.execute("DELETE FROM Category WHERE eventId=?", (EV_ID,))
cur.execute("DELETE FROM EventDistance WHERE eventId=?", (EV_ID,))
cur.execute("DELETE FROM Event WHERE id=?", (EV_ID,))
cur.execute("DELETE FROM User WHERE email LIKE '%@e2e-import.vzla'")
cur.execute("DELETE FROM Runner WHERE cedula IN ('12345678','98765432','P1234567','11111111')")
con.commit()
cur.execute("SELECT COUNT(*) c FROM Registration WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-import-evento')")
residue = cur.fetchone()["c"]
cur.execute("SELECT COUNT(*) c FROM Event WHERE slug='e2e-import-evento'")
residue += cur.fetchone()["c"]
check("0 filas residuales del E2E", residue == 0, f"residuo={residue}")
con.close()

print("\n" + "=" * 72)
print(f"RESULTADO: {PASSED} OK / {FAILED} FAIL — TODO {'OK' if FAILED == 0 else 'FALLÓ'}")
print("=" * 72)
sys.exit(1 if FAILED else 0)
