#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E: IMPORTACIONES MASIVAS BLINDADAS — contra next start real (db/custom.db).

Cubre los 3 blindajes pedidos por el organizador:
  [A] Lote de dorsales GUARDADO POR EVENTO: config GET/POST normaliza sin
      ceros a la izquierda («0100» → 100), limpiar → null, por evento aislado.
  [B] Vista previa con el DORSAL REAL de cada fila ANTES de confirmar:
      columna del archivo (libre) se respeta; correlativo desde el lote del
      evento saltando ocupados; filas con error NO queman números; input del
      panel manda para el plan; sin lote → «auto».
  [C] Apply RESPETA y PERSISTE el lote del evento: sin bibStart en el body
      usa el guardado; con bibStart nuevo lo persiste en Event.importBibStart;
      tras REVERTIR y re-importar, los dorsales vuelven a partir del lote
      guardado (sin huecos raros tipo #183).
  [D] UN CORREO = UNA INSCRIPCIÓN REAL: filas sin modalidad propia en un
      evento con distance «6K, 10K, 21K» pasan por la cascada sin crash
      (notificar → ERROR sin RESEND, estado por fila en BD). El CONTENIDO del
      correo (línea MODALIDAD omitida) se verifica en test_importador_lote_dorsales.
  [E] AISLAMIENTO POR EVENTO en historial y borrado: GET ?eventId= solo
      devuelve los lotes de ESE evento; eliminar del historial exige lote del
      evento ACTUAL + 0 inscripciones activas (409 en caso contrario), nunca
      toca inscripciones de otros eventos ni cargas manuales/públicas.
Limpieza: scripts/cleanup-importador-aislamiento.ts + git checkout db/custom.db
"""
import csv
import io
import json
import os
import re
import signal
import sqlite3
import subprocess
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

PORT = 4147
BASE = f"http://localhost:{PORT}"
PROJECT = "/home/z/my-project"
DB_PATH = os.path.join(PROJECT, "db/custom.db")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"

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


def req(method, path, body=None, cookie=None, headers=None, raw_body=None, timeout=60):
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
        with urllib.request.urlopen(r, timeout=timeout) as resp:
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


ADM = ""


def login():
    global ADM
    st, _ = req("POST", "/api/admin/auth",
                body={"password": ADMIN_PASSWORD}, timeout=30)
    assert st == 200, f"login admin falló: {st}"
    r = urllib.request.Request(f"{BASE}/api/admin/auth",
                               data=json.dumps({"password": ADMIN_PASSWORD}).encode(),
                               method="POST", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=30) as resp:
        m = re.search(r"admin_token=([^;]+)", resp.headers.get("Set-Cookie", ""))
        ADM = f"admin_token={m.group(1)}" if m else ""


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


def csv_bytes(rows):
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    for r in rows:
        w.writerow(r)
    return buf.getvalue().encode("utf-8")


def preview(event_id, content, bib_start=None):
    fields = {"eventId": event_id}
    if bib_start is not None:
        fields["bibStart"] = bib_start
    hdr, body = multipart("file", "lote.csv", content, fields)
    return req("POST", "/api/admin/importaciones/preview", raw_body=body,
               cookie=ADM, headers=hdr)


def apply_chunk(event_id, rows, bib_start="__unset__", batch_id="", filename="lote.csv", total=None):
    options = {"createUsers": True}
    if bib_start != "__unset__":
        options["bibStart"] = bib_start
    payload = {
        "eventId": event_id,
        "batchId": batch_id,
        "filename": filename,
        "totalRows": total if total is not None else len(rows),
        "options": options,
        "rows": rows,
    }
    return req("POST", "/api/admin/importaciones/apply", body=payload, cookie=ADM)


def regs_of(event_id):
    return sql("SELECT id, firstName, idNumber, bibNumber, email, distanceLabel, distanceId, importBatchId, status FROM Registration WHERE eventId=? ORDER BY createdAt ASC", (event_id,))


def wait_ready(timeout=90):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            r = urllib.request.urlopen(f"{BASE}/api/health", timeout=3)
            if r.status == 200:
                return True
        except Exception:
            pass
        time.sleep(0.8)
    return False


def start_server():
    env = dict(os.environ)
    proc = subprocess.Popen(
        ["npx", "next", "start", "-p", str(PORT)],
        cwd=PROJECT,
        env=env,
        stdout=open("/tmp/e2e_aisl_server.log", "ab"),
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    assert wait_ready(), "El servidor no arrancó a tiempo (ver /tmp/e2e_aisl_server.log)"
    return proc


def stop_server(proc):
    try:
        os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
    except Exception:
        proc.terminate()
    try:
        proc.wait(timeout=10)
    except Exception:
        os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
    time.sleep(1)


def main():
    global ADM
    # ── Seed ──
    seed = subprocess.run(
        ["npx", "tsx", "scripts/seed-importador-aislamiento.ts"],
        cwd=PROJECT, capture_output=True, text=True, timeout=180,
    )
    assert seed.returncode == 0, f"seed falló: {seed.stderr[-600:]}"
    m = re.search(r"A=([a-z0-9]+) .*?B=([a-z0-9]+).*?batchB=([a-z0-9]+)", seed.stdout)
    assert m, f"seed sin ids: {seed.stdout[-300:]}"
    EA, EB, BATCH_B = m.group(1), m.group(2), m.group(3)

    proc = start_server()
    try:
        login()

        # Inscripción MANUAL/PÚBLICA de control en A (jamás debe ser borrada)
        st, q = req("POST", "/api/admin/registrations/quick", body={
            "eventId": EA, "firstName": "Manual", "lastName": "Publico",
            "idNumber": "E2EAISLMANUAL1", "gender": "M",
        }, cookie=ADM)
        check("[setup] inscripción manual de control en A (201/200)", st in (200, 201), str(st))
        manual_id = q.get("id") if isinstance(q, dict) else None

        # ── [A] Config del lote inicial POR EVENTO ──
        print("\n[A] Lote inicial guardado por evento")
        st, r = req("GET", f"/api/admin/importaciones/config?eventId={EA}", cookie=ADM)
        check("GET config A → 200", st == 200, str(st))
        check("evento nuevo nace SIN lote (null)", r.get("bibStart") is None, json.dumps(r))

        st, r = req("POST", "/api/admin/importaciones/config",
                    body={"eventId": EA, "bibStart": "0100"}, cookie=ADM)
        check("POST config «0100» → ok", st == 200, str(st))
        check("POST normaliza sin ceros a la izquierda → 100", r.get("bibStart") == 100, json.dumps(r))
        st, r = req("GET", f"/api/admin/importaciones/config?eventId={EA}", cookie=ADM)
        check("GET confirma 100 guardado", r.get("bibStart") == 100, json.dumps(r))
        row = sql("SELECT importBibStart FROM Event WHERE id=?", (EA,))
        check("BD Event.importBibStart = 100", row and row[0]["importBibStart"] == 100)

        st, r = req("POST", "/api/admin/importaciones/config",
                    body={"eventId": EA, "bibStart": None}, cookie=ADM)
        check("POST null limpia el lote", st == 200 and r.get("bibStart") is None, json.dumps(r))
        st, r = req("GET", f"/api/admin/importaciones/config?eventId={EA}", cookie=ADM)
        check("GET tras limpiar → null (automático)", r.get("bibStart") is None, json.dumps(r))
        req("POST", "/api/admin/importaciones/config", body={"eventId": EA, "bibStart": 100}, cookie=ADM)

        st, r = req("GET", f"/api/admin/importaciones/config?eventId={EB}", cookie=ADM)
        check("GET config B → null (aislado por evento)", r.get("bibStart") is None, json.dumps(r))
        st, _ = req("GET", "/api/admin/importaciones/config")
        check("config sin sesión → 401", st == 401, str(st))
        st, _ = req("POST", "/api/admin/importaciones/config", body={"bibStart": 5}, cookie=ADM)
        check("config sin eventId → 400", st == 400, str(st))
        st, _ = req("GET", "/api/admin/importaciones/config?eventId=no-existe", cookie=ADM)
        check("config evento inexistente → 404", st == 404, str(st))

        # ── [B] Vista previa con DORSAL REAL por fila ──
        print("\n[B] Vista previa — dorsal real antes de confirmar")
        rows1 = [
            ["Cédula", "Nombre", "Apellido", "Correo", "Género", "Fecha de nacimiento", "Modalidad", "Dorsal"],
            ["V-20.111.111", "Juan", "Pérez", "familia@aisl-e2e.com", "M", "15/03/1995", "10k", ""],
            ["20111222", "Ana", "Gómez", "familia@aisl-e2e.com", "F", "07/11/1985", "10K", "150"],
            ["20.112.333", "Luis", "Martín", "familia@aisl-e2e.com", "M", "", "10k", ""],
            ["V20111111", "Juan2", "Duplicado", "familia@aisl-e2e.com", "M", "15/03/1995", "10k", ""],
            ["20144444", "María", "Torres", "familia@aisl-e2e.com", "F", "20/05/2005", "10k", ""],
        ]
        st, prev = preview(EA, csv_bytes(rows1))
        check("preview A → 200", st == 200, str(st))
        check("5 filas leídas", prev.get("totalRows") == 5, str(prev.get("totalRows")))
        check("bibStartUsado cae al lote GUARDADO del evento (100)",
              prev.get("bibStartUsado") == 100 and prev.get("bibStartGuardado") == 100,
              json.dumps({k: prev.get(k) for k in ("bibStartUsado", "bibStartGuardado")}))
        dorsales = [row.get("plan", {}).get("dorsal") for row in prev.get("rows", [])]
        fuentes = [row.get("plan", {}).get("dorsalFuente") for row in prev.get("rows", [])]
        check("dorsales reales [100,150,101,null,102] (error no consume)",
              dorsales == [100, 150, 101, None, 102], json.dumps(dorsales))
        check("fuentes [lote,archivo,lote,auto,lote]",
              fuentes == ["lote", "archivo", "lote", "auto", "lote"], json.dumps(fuentes))
        check("fila con modalidad «10k» emparejada a la pestaña «10K»",
              prev["rows"][0]["data"]["distanceLabel"] == "10K",
              prev["rows"][0]["data"]["distanceLabel"])
        check("fila duplicada → error",
              prev["rows"][3]["status"] == "error", prev["rows"][3]["status"])

        st, prev300 = preview(EA, csv_bytes(rows1), bib_start="300")
        check("input del panel manda para el plan (300)",
              prev300.get("bibStartUsado") == 300, str(prev300.get("bibStartUsado")))
        d300 = [row.get("plan", {}).get("dorsal") for row in prev300.get("rows", [])]
        check("plan con 300 → [300,150,301,null,302]", d300 == [300, 150, 301, None, 302], json.dumps(d300))

        # Sin lote guardado → «auto»
        req("POST", "/api/admin/importaciones/config", body={"eventId": EA, "bibStart": None}, cookie=ADM)
        st, prevauto = preview(EA, csv_bytes(rows1))
        dauto = [row.get("plan", {}).get("dorsal") for row in prevauto.get("rows", [])]
        check("sin lote en el evento → plan null/auto en importables",
              dauto[0] is None and dauto[1] == 150 and dauto[4] is None, json.dumps(dauto))
        req("POST", "/api/admin/importaciones/config", body={"eventId": EA, "bibStart": 100}, cookie=ADM)

        # ── [C] Apply respeta y persiste el lote del evento ──
        print("\n[C] Apply — respeta y persiste el lote; sin huecos al revertir")
        importables = [row for row in prev["rows"] if row["status"] != "error"]
        rows_payload = [{"row": r["row"], **r["data"]} for r in importables]
        st, ap1 = apply_chunk(EA, rows_payload, bib_start=None, filename="tanda1.csv", total=5)
        check("apply tanda1 (bibStart null en body) → 200", st == 200, str(st))
        check("tanda1: 4 insertadas (la fila con error ya fue filtrada por el preview)",
              ap1.get("chunkInserted") == 4 and ap1.get("chunkSkipped") == 0,
              f"ins={ap1.get('chunkInserted')} skip={ap1.get('chunkSkipped')}")
        b1 = ap1.get("batchId")
        bibs1 = {r["firstName"]: r["bibNumber"] for r in regs_of(EA) if r["importBatchId"] == b1}
        check("tanda1 dorsales BD: Juan=100, Ana=150 (archivo), Luis=101, María=102",
              bibs1.get("Juan") == 100 and bibs1.get("Ana") == 150 and
              bibs1.get("Luis") == 101 and bibs1.get("María") == 102,
              json.dumps(bibs1, ensure_ascii=False))
        row = sql("SELECT importBibStart FROM Event WHERE id=?", (EA,))
        check("evento conserva lote 100 tras apply", row[0]["importBibStart"] == 100)

        # tanda 2 con lote NUEVO 500 → se persiste en el evento
        rows2 = [
            ["Cédula", "Nombre", "Apellido", "Correo", "Género", "Fecha de nacimiento", "Modalidad"],
            ["20222222", "Beatriz", "Uno", "familia@aisl-e2e.com", "F", "01/01/1990", "10k"],
            ["20223333", "Carlos", "Dos", "familia@aisl-e2e.com", "M", "02/02/1992", "10k"],
        ]
        st, p2 = preview(EA, csv_bytes(rows2))
        imp2 = [{"row": r["row"], **r["data"]} for r in p2["rows"] if r["status"] != "error"]
        st, ap2 = apply_chunk(EA, imp2, bib_start=500, filename="tanda2.csv", total=2)
        check("apply tanda2 con bibStart 500 → 200", st == 200, str(st))
        b2 = ap2.get("batchId")
        bibs2 = {r["firstName"]: r["bibNumber"] for r in regs_of(EA) if r["importBatchId"] == b2}
        check("tanda2 dorsales 500 y 501",
              bibs2.get("Beatriz") == 500 and bibs2.get("Carlos") == 501, json.dumps(bibs2, ensure_ascii=False))
        row = sql("SELECT importBibStart FROM Event WHERE id=?", (EA,))
        check("apply PERSISTE el lote 500 en el evento", row[0]["importBibStart"] == 500)

        st, rv = req("POST", "/api/admin/importaciones/revert", body={"batchId": b2}, cookie=ADM)
        check("revert tanda2 → ok (2 eliminadas)", st == 200 and rv.get("reverted") == 2, json.dumps(rv))
        row = sql("SELECT importBibStart FROM Event WHERE id=?", (EA,))
        check("revert NO borra la configuración del lote (500 intacto)",
              row[0]["importBibStart"] == 500)

        # tanda 3 SIN bibStart → usa el lote guardado 500 (sin huecos raros)
        rows3 = [
            ["Cédula", "Nombre", "Apellido", "Correo", "Género", "Fecha de nacimiento", "Modalidad"],
            ["20333333", "Diana", "Tres", "familia@aisl-e2e.com", "F", "03/03/1993", "10k"],
            ["20344444", "Elena", "Cuatro", "familia@aisl-e2e.com", "F", "04/04/1994", "10k"],
        ]
        st, p3 = preview(EA, csv_bytes(rows3))
        check("preview tanda3 parte del lote guardado 500",
              p3.get("bibStartUsado") == 500 and
              [r["plan"]["dorsal"] for r in p3["rows"]] == [500, 501],
              json.dumps({"u": p3.get("bibStartUsado"), "d": [r["plan"]["dorsal"] for r in p3["rows"]]}))
        imp3 = [{"row": r["row"], **r["data"]} for r in p3["rows"]]
        st, ap3 = apply_chunk(EA, imp3, filename="tanda3.csv", total=2)
        b3 = ap3.get("batchId")
        bibs3 = {r["firstName"]: r["bibNumber"] for r in regs_of(EA) if r["importBatchId"] == b3}
        check("tanda3 SIN bibStart en body → dorsales 500 y 501 (lote del evento respetado, sin saltos #183)",
              bibs3.get("Diana") == 500 and bibs3.get("Elena") == 501, json.dumps(bibs3, ensure_ascii=False))

        # ── [D] Correos compartidos — un correo = una inscripción real ──
        print("\n[D] Correos — filas sin modalidad propia no suman la lista del evento")
        # La fila de Juan queda sin modalidad propia (legado) + evento con
        # distance «6K, 10K, 21K» → la cascada no debe colar la lista.
        sql("UPDATE Registration SET distanceLabel='', distanceId=NULL WHERE importBatchId=? AND firstName='Juan'", (b1,), write=True)
        juan = sql("SELECT id, email FROM Registration WHERE importBatchId=? AND firstName='Juan'", (b1,))[0]
        st, nf = req("POST", "/api/admin/registrations/notificar", body={"id": juan["id"]}, cookie=ADM)
        check("notificar fila sin modalidad → procesa sin crash (502/ERROR sin RESEND)",
              st == 502, str(st))
        row = sql("SELECT notificationStatus, notificationError FROM Registration WHERE id=?", (juan["id"],))
        check("estado por fila ERROR con motivo en BD",
              row and row[0]["notificationStatus"] == "ERROR" and (row[0]["notificationError"] or "") != "",
              json.dumps(row, ensure_ascii=False))
        ana = sql("SELECT id FROM Registration WHERE importBatchId=? AND firstName='Ana'", (b1,))[0]
        st, nf2 = req("POST", "/api/admin/registrations/notificar", body={"id": ana["id"]}, cookie=ADM)
        check("notificar fila CON modalidad propia («10K») → mismo camino sin crash",
              st == 502, str(st))
        check("anti-reenvío intacto: fila ENVIADO no existe (sin RESEND ambas ERROR)",
              sql("SELECT COUNT(*) c FROM Registration WHERE notificationStatus='ENVIADO'")[0]["c"] == 0)

        # ── [E] Historial aislado por evento + eliminar con guards ──
        print("\n[E] Historial aislado + eliminar del historial con guards")
        st, hA = req("GET", f"/api/admin/importaciones?eventId={EA}", cookie=ADM)
        idsA = {b["id"] for b in hA.get("batches", [])}
        check("historial A → 200", st == 200, str(st))
        check("historial A contiene SOLO lotes de A (tandas 1-3)",
              idsA == {b1, b2, b3}, json.dumps(sorted(idsA)))
        st, hB = req("GET", f"/api/admin/importaciones?eventId={EB}", cookie=ADM)
        idsB = {b["id"] for b in hB.get("batches", [])}
        check("historial B contiene SOLO el lote de B",
              idsB == {BATCH_B}, json.dumps(sorted(idsB)))

        st, r = req("POST", "/api/admin/importaciones/eliminar",
                    body={"batchId": BATCH_B, "eventId": EA}, cookie=ADM)
        check("eliminar lote de OTRO evento → 409", st == 409, f"{st} {json.dumps(r, ensure_ascii=False)}")
        check("la inscripción del lote B sigue viva tras el intento",
              sql("SELECT COUNT(*) c FROM Registration WHERE importBatchId=?", (BATCH_B,))[0]["c"] == 1)
        st, r = req("POST", "/api/admin/importaciones/eliminar",
                    body={"batchId": b3, "eventId": EA}, cookie=ADM)
        check("eliminar lote con inscripciones activas → 409", st == 409, f"{st}")
        st, _ = req("POST", "/api/admin/importaciones/eliminar", body={"batchId": b3}, cookie=ADM)
        check("eliminar sin eventId → 400", st == 400, str(st))
        st, _ = req("POST", "/api/admin/importaciones/eliminar",
                    body={"batchId": "no-existe", "eventId": EA}, cookie=ADM)
        check("eliminar lote inexistente → 404", st == 404, str(st))
        st, _ = req("POST", "/api/admin/importaciones/eliminar",
                    body={"batchId": b3, "eventId": EA})
        check("eliminar sin sesión → 401", st == 401, str(st))

        # Revertir tanda 3 y eliminar su tumba del historial
        st, rv3 = req("POST", "/api/admin/importaciones/revert", body={"batchId": b3}, cookie=ADM)
        check("revert tanda3 → ok (2)", st == 200 and rv3.get("reverted") == 2, json.dumps(rv3))
        check("inscripción manual/pública de control SIGUE viva",
              sql("SELECT COUNT(*) c FROM Registration WHERE id=?", (manual_id,))[0]["c"] == 1)
        check("tanda1 sigue viva (no la tocó el revert de tanda3)",
              sql("SELECT COUNT(*) c FROM Registration WHERE importBatchId=?", (b1,))[0]["c"] == 4)
        st, r = req("POST", "/api/admin/importaciones/eliminar",
                    body={"batchId": b3, "eventId": EA}, cookie=ADM)
        check("eliminar tumba revertida (0 activas) → ok", st == 200 and r.get("ok"), json.dumps(r))
        st, hA2 = req("GET", f"/api/admin/importaciones?eventId={EA}", cookie=ADM)
        idsA2 = {b["id"] for b in hA2.get("batches", [])}
        check("historial A ya NO contiene la tumba eliminada", b3 not in idsA2, json.dumps(sorted(idsA2)))
        check("las tumbas de tandas 1 y 2 siguen en el historial de A",
              b1 in idsA2 and b2 in idsA2)

        # Lote de B: revertirlo desde B borra SOLO la inscripción de B
        st, r = req("POST", "/api/admin/importaciones/eliminar",
                    body={"batchId": BATCH_B, "eventId": EB}, cookie=ADM)
        check("eliminar lote B con 1 activa → 409", st == 409, str(st))
        st, rvB = req("POST", "/api/admin/importaciones/revert", body={"batchId": BATCH_B}, cookie=ADM)
        check("revert lote B → ok (1, SOLO su evento)", st == 200 and rvB.get("reverted") == 1, json.dumps(rvB))
        check("revert B no tocó las inscripciones de A",
              sql("SELECT COUNT(*) c FROM Registration WHERE importBatchId=?", (b1,))[0]["c"] == 4)
        st, r = req("POST", "/api/admin/importaciones/eliminar",
                    body={"batchId": BATCH_B, "eventId": EB}, cookie=ADM)
        check("eliminar tumba de B → ok", st == 200 and r.get("ok"), json.dumps(r))
        st, hB2 = req("GET", f"/api/admin/importaciones?eventId={EB}", cookie=ADM)
        check("historial B vacío tras eliminar su tumba", hB2.get("batches") == [], json.dumps(hB2))
        check("inscripción manual de control sigue viva al final",
              sql("SELECT COUNT(*) c FROM Registration WHERE id=?", (manual_id,))[0]["c"] == 1)
        check("dorsal 555 de B liberado por SU revert (0 regs en B)",
              sql("SELECT COUNT(*) c FROM Registration WHERE eventId=?", (EB,))[0]["c"] == 0)

        # ── [F] AUDITORÍA PREVIA A CARGA REAL — verificación por fila ──
        print("\n[F] Auditoría previa — sexo_csv/nacimiento/modalidad/categoría/dorsal/rango_match")
        # Tramo Desde–Hasta en la categoría «Abierta» de A (como en el generador
        # del evento real): el correlativo del lote (500) y los dorsales del
        # archivo dentro del tramo casan; uno fuera del tramo se marca.
        sql("UPDATE Category SET bibStart=100, bibEnd=899 WHERE eventId=? AND name='Abierta'", (EA,), write=True)

        rowsF = [
            ["Cédula", "Nombre", "Apellido", "Correo", "Género", "Fecha de nacimiento", "Modalidad", "Dorsal"],
            ["20455555", "Fabio", "EnRango", "familia@aisl-e2e.com", "Masculino", "05/05/1995", "10k", ""],
            ["20466666", "Gloria", "FueraRango", "familia@aisl-e2e.com", "Femenino", "06/06/1996", "10k", "1200"],
        ]
        st, pF = preview(EA, csv_bytes(rowsF))
        check("preview auditoría → 200", st == 200, str(st))
        check("respuesta incluye rangoFuera", "rangoFuera" in pF, json.dumps(pF.get("rangoFuera")))
        f0, f1 = pF["rows"][0]["plan"], pF["rows"][1]["plan"]
        check("sexo_csv conserva el texto del archivo («Masculino»)", f0.get("sexoCsv") == "Masculino", str(f0.get("sexoCsv")))
        check("nacimiento normalizada por fila (1995-05-05)", f0.get("nacimiento") == "1995-05-05", str(f0.get("nacimiento")))
        check("modalidad_csv conserva «10k» del archivo", f0.get("modalidadCsv") == "10k", str(f0.get("modalidadCsv")))
        check("categoria_asignada por fila («Abierta»)", f0.get("categoriaAsignada") == "Abierta", str(f0.get("categoriaAsignada")))
        check("dorsal_asignado por fila (correlativo del lote 500)", f0.get("dorsalAsignado") == 500 and f0.get("dorsal") == 500, str(f0.get("dorsalAsignado")))
        check("rango_match TRUE: dorsal 500 dentro del tramo 100–899", f0.get("rangoMatch") is True, str(f0.get("rangoMatch")))
        check("rango_match FALSE: dorsal 1200 del archivo fuera del tramo",
              f1.get("rangoMatch") is False and "1200" in (f1.get("rangoNota") or "") and "100–899" in (f1.get("rangoNota") or ""),
              str(f1.get("rangoNota")))
        check("rangoFuera = 1 (la fila de Fabio entra, la de Gloria queda fuera)", pF.get("rangoFuera") == 1, str(pF.get("rangoFuera")))

        # ── [G] Categoría cruzada DESCARTADA (género real manda) + snapshot limpio ──
        print("\n[G] Género ignorado / categoría cruzada — caso Villamizar (#276)")
        cat_id_jf = "cat-juv-f-e2e"
        sql(
            "INSERT INTO Category (id, eventId, name, minAge, maxAge, gender, distanceId, price, modality, isDiscapacidad, sortOrder) "
            "VALUES (?, ?, 'JUVENIL (15-18) F', 15, 18, 'F', NULL, 0, 'INDIVIDUAL', 0, 9)",
            (cat_id_jf, EA), write=True,
        )
        rowsG = [
            ["Cédula", "Nombre", "Apellido", "Correo", "Género", "Fecha de nacimiento", "Modalidad", "Categoría"],
            ["20577777", "Ángel", "Cruzado", "familia@aisl-e2e.com", "Masculino", "12/12/2013", "10k", "JUVENIL (15-18) F"],
        ]
        st, pG = preview(EA, csv_bytes(rowsG))
        check("preview cruzado → 200", st == 200, str(st))
        planG = pG["rows"][0]["plan"]
        check("el texto «JUVENIL (15-18) F» NO cruza a un Masculino de 13",
              planG["categoryName"] != "JUVENIL (15-18) F" and planG["categoryId"] != cat_id_jf,
              json.dumps(planG, ensure_ascii=False))
        check("motivo del descarte visible en la vista previa",
              "no corresponde al género real" in (planG.get("categoriaDetalle") or ""),
              planG.get("categoriaDetalle", ""))
        st, apG = apply_chunk(EA, [{"row": pG["rows"][0]["row"], **pG["rows"][0]["data"]}],
                              filename="cruzado.csv", total=1)
        check("apply fila cruzada → 200 (1 insertada)", st == 200 and apG.get("chunkInserted") == 1, str(st))
        bG = apG.get("batchId")
        regG = sql("SELECT category, categoryId, gender, dateOfBirth FROM Registration WHERE importBatchId=?", (bG,))[0]
        check("BD: el snapshot NO guarda la categoría cruzada",
              regG["category"] != "JUVENIL (15-18) F", str(regG["category"]))
        check("BD: categoryId NO es la categoría F (cae en SU pestaña/género)",
              regG["categoryId"] != cat_id_jf, str(regG["categoryId"]))
        check("BD: género real M guardado", regG["gender"] == "M", str(regG["gender"]))
        check("BD: nacimiento 2013-12-12 guardada", regG["dateOfBirth"] == "2013-12-12", str(regG["dateOfBirth"]))

        # ── [H] Etiqueta REVERTIDO en hora de Venezuela (UTC-4, no UTC) ──
        print("\n[H] Desfase horario REVERTIDO — America/Caracas explícito")
        st, rvG = req("POST", "/api/admin/importaciones/revert", body={"batchId": bG}, cookie=ADM)
        check("revert del lote cruzado → ok (1)", st == 200 and rvG.get("reverted") == 1, json.dumps(rvG))
        row = sql("SELECT notes, revertedAt FROM ImportBatch WHERE id=?", (bG,))[0]
        dt = datetime.fromisoformat(str(row["revertedAt"]).replace(" ", "T").replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        ve = dt.astimezone(ZoneInfo("America/Caracas"))
        check("la nota REVERTIDO declara «hora Venezuela»", "hora Venezuela" in (row["notes"] or ""), row["notes"])
        check("la hora impresa coincide con America/Caracas (no con UTC)",
              f"{ve.day}/{ve.month}/{ve.year}" in (row["notes"] or "")
              and f"{ve.hour % 12 or 12}:{ve.minute:02d}" in (row["notes"] or ""),
              f"notes={row['notes']} ve={ve}")

    finally:
        stop_server(proc)

    print(f"\n{'TODOS OK' if FAILED == 0 else f'FALLARON {FAILED}'} — e2e_importador_aislamiento: {PASSED} OK / {FAILED} FAIL")
    if FAILED > 0:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
