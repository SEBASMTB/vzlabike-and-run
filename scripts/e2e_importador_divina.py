#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E «Importador Divina Pastora» — reproduce EXACTAMENTE el caso reportado por
el organizador contra servidor real (next start -p 3001):

  Evento:  2DA EDICION DIVINA PASTORA MANGOCENTER (pestañas CARRERA 10K +
           CAMINATA 5K), cuenta venezuelabike@gmail.com YA existente.
  Archivo: el CSV REAL subido por el usuario (data prueva.csv, 25 filas con
           Modalidad «10k»/«5k» y TODAS compartiendo ese correo).

Cubre:
  [A] PREVIEW: 25 filas leídas · 0 errores · modalidad resuelta en TODAS
      (24 CARRERA 10K + 1 CAMINATA 5K — nada en «—») · texto original del
      archivo conservado (distanceLabelRaw) · motivo EXACTO del aviso por
      fila (cuenta existente en la fila 1; repetido en archivo + existente
      en las demás) · plan de cuentas: 25 «Ya tiene», 0 nuevas
  [B] APPLY: las 25 se importan SIN bloqueo por correo compartido ·
      25 CONFIRMADAS (APPROVED) · SOLO 1 cuenta vinculada (no se duplica) ·
      distanceLabel canónico en BD + distanceId real · dorsales correlativos
      desde bibStart · notificationStatus PENDIENTE en las 25
  [C] CORREOS: notificar-bulk con 5 ids SIN RESEND → cada fila se intenta
      por separado, falla con motivo guardado en BD y NO bloquea al resto
      (comportamiento esperado del lote con correos compartidos)
  [D] REVERSIÓN del lote: borra las 25 y libera dorsales

Uso:  bun scripts/seed-importador-divina.ts
      SERVER_LOG=/tmp/next3001.log E2E_BASE=http://localhost:3001 python3 scripts/e2e_importador_divina.py
      bun scripts/cleanup-importador-divina.ts
"""
import io
import json
import os
import re
import sqlite3
import sys
import urllib.error
import urllib.request

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
SERVER_LOG = os.environ.get("SERVER_LOG", "/tmp/next3001.log")
SLUG = "e2e-importador-divina"
DB_PATH = os.environ.get("E2E_DB", "db/custom.db")
CSV_PATH = "/home/z/my-project/upload/data prueva.csv"
EMAIL_COMPARTIDO = "venezuelabike@gmail.com"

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


print("=" * 72)
print("E2E Importador Divina Pastora: modalidad tolerante (10k → CARRERA 10K),")
print("motivo del aviso por fila y correos compartidos entre cédulas")
print("=" * 72)

# ── Login admin ──
try:
    ADM = admin_cookie()
    check("login admin", bool(ADM))
except Exception as e:
    print(f"  FAIL login admin — {e}")
    print(f"  ¿Servidor arriba? tail -5 {SERVER_LOG}")
    sys.exit(1)

# ── Evento del seed ──
st, ev = req("GET", f"/api/events/{SLUG}?fresh=1", cookie=ADM)
ev_data = ev.get("event") if isinstance(ev, dict) and isinstance(ev.get("event"), dict) else ev
EID = (ev_data or {}).get("id", "") if isinstance(ev_data, dict) else ""
check("evento seed visible", st == 200 and bool(EID), f"status={st}")

with open(CSV_PATH, "rb") as f:
    CSV_CONTENT = f.read()
check("CSV real disponible (25 filas)", CSV_CONTENT.count(b"\n") >= 25, f"{len(CSV_CONTENT)} bytes")

# ════════════════════════════════════════════════════════════════════════
# [A] PREVIEW con el CSV real del organizador
# ════════════════════════════════════════════════════════════════════════
print("\n[A] PREVIEW — 25 filas, modalidad tolerante y motivo por fila")
hdr, body = multipart("file", "data prueva.csv", CSV_CONTENT, {"eventId": EID})
st, prev = req("POST", "/api/admin/importaciones/preview", raw_body=body, cookie=ADM, headers=hdr)
check("preview 200", st == 200, str(prev)[:200] if st != 200 else "")
rows = prev.get("rows", []) if isinstance(prev, dict) else []

check("25 filas leídas", prev.get("totalRows") == 25, str(prev.get("totalRows")))
check("0 con error", prev.get("errorCount") == 0, str(prev.get("errorCount")))
check("25 con avisos (solo correos compartidos)", prev.get("warningCount") == 25, str(prev.get("warningCount")))

# Modalidad resuelta en TODAS — nada en «—»
sin_modalidad = [r for r in rows if not r["data"].get("distanceLabel")]
check("ninguna fila con Modalidad «—»", len(sin_modalidad) == 0, f"{len(sin_modalidad)} filas sin modalidad")
dieces = [r for r in rows if r["data"].get("distanceLabel") == "CARRERA 10K"]
cincos = [r for r in rows if r["data"].get("distanceLabel") == "CAMINATA 5K"]
check("24 filas → CARRERA 10K (desde «10k»)", len(dieces) == 24, str(len(dieces)))
check("1 fila → CAMINATA 5K (desde «5k»)", len(cincos) == 1, str(len(cincos)))

# Texto original del archivo conservado en la fila (para mostrarlo en la tabla)
raw_dieces = [r for r in rows if r["data"].get("distanceLabelRaw") == "10k"]
raw_cincos = [r for r in rows if r["data"].get("distanceLabelRaw") == "5k"]
check("distanceLabelRaw conserva «10k» ×24", len(raw_dieces) == 24, str(len(raw_dieces)))
check("distanceLabelRaw conserva «5k» ×1", len(raw_cincos) == 1, str(len(raw_cincos)))

# Motivo EXACTO del aviso por fila
fila1 = next((r for r in rows if r["row"] == 1), None)
check(
    "fila 1 motivo: «Correo con cuenta existente (se vincula, no se duplica)»",
    fila1 and fila1.get("message") == "Correo con cuenta existente (se vincula, no se duplica)",
    (fila1 or {}).get("message", ""),
)
demas = [r for r in rows if r["row"] > 1]
check(
    "filas 2-25 motivo: «Correo repetido en el archivo y con cuenta existente (no se duplica la cuenta)»",
    all(r.get("message") == "Correo repetido en el archivo y con cuenta existente (no se duplica la cuenta)" for r in demas),
    (demas[0].get("message") if demas else ""),
)
check("ningún aviso de modalidad", all("Modalidad" not in (r.get("message") or "") for r in rows))

# Plan de cuentas: todas «existente» (Ya tiene) — nunca bloquea
check("cuentas: 0 nuevas", prev.get("cuentas", {}).get("nuevas") == 0, str(prev.get("cuentas")))
check("cuentas: 25 existentes (Ya tiene)", prev.get("cuentas", {}).get("existentes") == 25, str(prev.get("cuentas")))
check("cuentas: 0 sin correo", prev.get("cuentas", {}).get("sinCorreo") == 0, str(prev.get("cuentas")))
plan_cuenta = all(r.get("plan", {}).get("accountAction") == "existente" for r in rows)
check("plan accountAction «existente» en las 25", plan_cuenta)

# La fila de Silla de Ruedas (25) cae en la categoría especial por nombre
fila25 = next((r for r in rows if r["row"] == 25), None)
check(
    "fila 25 «Silla de Ruedas» → categoría especial",
    fila25 and fila25.get("plan", {}).get("categoriaMode") == "especial" and "Silla de Ruedas" in (fila25.get("plan", {}).get("categoryName") or ""),
    json.dumps(fila25.get("plan", {}), ensure_ascii=False) if fila25 else "sin fila",
)

# ════════════════════════════════════════════════════════════════════════
# [B] APPLY — las 25 importan sin bloqueo; 1 sola cuenta vinculada
# ════════════════════════════════════════════════════════════════════════
print("\n[B] APPLY — importación sin bloqueo por correo compartido")
importables = [r for r in rows if r["status"] in ("ok", "warning")]
check("25 importables (avisos no bloquean)", len(importables) == 25, str(len(importables)))

payload = {
    "eventId": EID,
    "batchId": "",
    "filename": "data prueva.csv",
    "totalRows": 25,
    "options": {"createUsers": True, "bibStart": 100},
    "rows": [
        {"row": r["row"], **r["data"]}
        for r in importables
    ],
}
st, app = req("POST", "/api/admin/importaciones/apply", body=payload, cookie=ADM)
check("apply 200", st == 200, str(app)[:300] if st != 200 else "")
BATCH_ID = app.get("batchId", "") if isinstance(app, dict) else ""
check("lote creado", bool(BATCH_ID))
check("25 insertadas / 0 omitidas", app.get("chunkInserted") == 25 and app.get("chunkSkipped") == 0,
      f"inserted={app.get('chunkInserted')} skipped={app.get('chunkSkipped')}")
check("0 cuentas creadas (correo ya tenía cuenta)", app.get("accountsCreated") == 0, str(app.get("accountsCreated")))
check("1 cuenta vinculada al Runner de la fila 1", app.get("accountsLinked") == 1, str(app.get("accountsLinked")))

# BD: modalidad canónica + distanceId real + estado de correos
regs = sql("SELECT id, idNumber, distanceLabel, distanceId, bibNumber, status, notificationStatus, email, importBatchId FROM Registration WHERE eventId=?", (EID,))
check("25 inscripciones en BD", len(regs) == 25, str(len(regs)))
check("distanceLabel canónico CARRERA 10K ×24", len([r for r in regs if r["distanceLabel"] == "CARRERA 10K"]) == 24)
check("distanceLabel canónico CAMINATA 5K ×1", len([r for r in regs if r["distanceLabel"] == "CAMINATA 5K"]) == 1)
check("distanceId real en las 25", all(r["distanceId"] for r in regs))
check("todas APPROVED (CONFIRMADAS)", all(r["status"] == "APPROVED" for r in regs))
check("dorsales correlativos 100-124", sorted(r["bibNumber"] for r in regs if r["bibNumber"] is not None) == list(range(100, 125)),
      str(sorted(r["bibNumber"] for r in regs if r["bibNumber"] is not None)[:5]))
check("notificationStatus PENDIENTE ×25", len([r for r in regs if r["notificationStatus"] == "PENDIENTE"]) == 25)
check("todas vinculadas al lote", all(r["importBatchId"] == BATCH_ID for r in regs))
check("las 25 guardan el correo compartido", all(r["email"] == EMAIL_COMPARTIDO for r in regs))
ceds = [r["idNumber"] for r in regs]
check("25 cédulas distintas (no se pierde ninguna persona)", len(set(ceds)) == 25, str(len(set(ceds))))

# ════════════════════════════════════════════════════════════════════════
# [C] CORREOS — qué pasa al enviar el lote con un correo compartido
# ════════════════════════════════════════════════════════════════════════
print("\n[C] CORREOS — notificar-bulk con 5 ids SIN RESEND (comportamiento real)")
ids5 = [r["id"] for r in regs[:5]]
st, bulk = req("POST", "/api/admin/registrations/notificar-bulk", body={"ids": ids5}, cookie=ADM)
check("notificar-bulk 200", st == 200, str(bulk)[:200] if st != 200 else "")
results = bulk.get("results", []) if isinstance(bulk, dict) else []
check("5 resultados (uno por inscripción, no por correo)", len(results) == 5, str(len(results)))
# Sin RESEND_API_KEY cada fila intenta y falla INDEPENDIENTE con motivo claro
statuses = {r.get("status") for r in results}
check("cada fila procesada por separado (sin bloqueo por correo repetido)",
      statuses.issubset({"ERROR", "ENVIADO"}), str(statuses))
check("ninguna fila quedó ENVIADO sin servidor de correo", "ENVIADO" not in statuses, str(statuses))
errs = sql("SELECT notificationStatus, notificationError FROM Registration WHERE id IN (?,?,?,?,?)", tuple(ids5))
check("BD guarda ERROR + motivo por fila", all(r["notificationStatus"] == "ERROR" and (r["notificationError"] or "").strip() for r in errs),
      str(errs[0] if errs else ""))
check("las otras 20 siguen PENDIENTE (no tocadas)",
      len([r for r in regs[5:] if True]) == 20 and
      len(sql("SELECT id FROM Registration WHERE eventId=? AND notificationStatus='PENDIENTE'", (EID,))) == 20)

# Reenviar las mismas filas → cada una reintenta (ERROR no es ENVIADO; no hay
# anti-reenvío para ERROR, y la cola nunca se detiene por el correo repetido)
st, bulk2 = req("POST", "/api/admin/registrations/notificar-bulk", body={"ids": ids5}, cookie=ADM)
results2 = bulk2.get("results", []) if isinstance(bulk2, dict) else []
check("reintento de las mismas 5 filas permitido (ERROR no bloquea)", st == 200 and len(results2) == 5, str(len(results2)))

# ════════════════════════════════════════════════════════════════════════
# [D] REVERSIÓN del lote — borra las 25 y libera dorsales
# ════════════════════════════════════════════════════════════════════════
print("\n[D] REVERSIÓN del lote completo")
st, rev = req("POST", "/api/admin/importaciones/revert", body={"batchId": BATCH_ID}, cookie=ADM)
check("revert 200", st == 200, str(rev)[:200] if st != 200 else "")
check("25 revertidas", rev.get("reverted") == 25, str(rev.get("reverted")))
restantes = sql("SELECT COUNT(*) c FROM Registration WHERE eventId=?", (EID,))
check("0 inscripciones del evento tras revertir", restantes[0]["c"] == 0, str(restantes[0]["c"]))

# ════════════════════════════════════════════════════════════════════════
print("\n" + "=" * 72)
print(f"RESULTADO: {PASSED} OK · {FAILED} FAIL")
print("=" * 72)
sys.exit(1 if FAILED else 0)
