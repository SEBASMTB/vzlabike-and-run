#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E: BLINDAJE ANTES DEL CORTE DE DNS — contra next start real (db/custom.db).

Cubre los 5 puntos pedidos por el organizador antes de abrir inscripciones
masivas (Media Maratón San Sebastián + Ruta Campaña Admirable):

  [A] SEGURIDAD DE LAS RUTAS NUEVAS: /api/admin/audit, /api/admin/export/
      backup y /api/admin/export/raceresult exigen sesión (401 sin cookie)
      y las páginas /admin sin cookie redirigen a login (middleware HMAC).
  [B] RESPALDO DESCARGABLE: JSON global (eventos, categorías, modalidades,
      inscripciones, pagos, usuarios SIN passwordHash, corredores y lotes)
      y JSON por evento; CSV por dataset (inscripciones/pagos/usuarios/
      dorsales) con BOM UTF-8 y encabezados correctos.
  [C] EXPORTACIÓN RACE RESULT 14: CSV con BOM, encabezados exactos, solo
      APROBADAS, dorsal limpio SIN '#', Contest con la modalidad y fecha
      DD/MM/YYYY.
  [D] INDICADOR DE CORREOS: notificationCounts (enviados/fallidos/
      pendientes/sinCorreo) server-side en GET /api/admin/registrations.
  [E] AUDITORÍA: dorsal manual → 'dorsal_manual' con antes/después; cambio
      de estado → 'estado_inscripcion'; categoría editada →
      'categoria_editada' con lote antes/después; lote revertido →
      'lote_revertido' (solo INSERT, la consulta GET es de solo lectura).

Uso: python3 scripts/e2e_blindaje_corte_dns.py
Limpieza: scripts/cleanup_blindaje_corte_dns.ts + git checkout db/custom.db
"""
import json
import os
import re
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request

PORT = 4155
BASE = f"http://localhost:{PORT}"
PROJECT = "/home/z/my-project"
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


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


opener_no_redirect = urllib.request.build_opener(NoRedirect)


def req(method, path, body=None, cookie=None, timeout=60):
    url = BASE + path
    data = json.dumps(body).encode("utf-8") if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    if body is not None:
        r.add_header("Content-Type", "application/json")
    if cookie:
        r.add_header("Cookie", cookie)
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


def req_raw(method, path, cookie=None, timeout=60):
    """Devuelve (status, bytes, headers) sin decodificar"""
    url = BASE + path
    r = urllib.request.Request(url, method=method)
    if cookie:
        r.add_header("Cookie", cookie)
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            return resp.status, resp.read(), dict(resp.headers)
    except urllib.error.HTTPError as e:
        return e.code, e.read(), dict(e.headers)


def login():
    r = urllib.request.Request(
        BASE + "/api/admin/auth",
        data=json.dumps({"password": ADMIN_PASSWORD}).encode("utf-8"),
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(r, timeout=30) as resp:
        m = re.search(r"admin_token=([^;]+)", resp.headers.get("Set-Cookie", ""))
        return f"admin_token={m.group(1)}" if m else ""


def wait_server(proc, timeout=120):
    t0 = time.time()
    while time.time() - t0 < timeout:
        if proc.poll() is not None:
            print(proc.stdout.read().decode(errors="replace")[-2000:])
            raise RuntimeError("next start murió antes de responder")
        try:
            with urllib.request.urlopen(BASE + "/api/health", timeout=3) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(1.5)
    raise RuntimeError("servidor no respondió a tiempo")


def main():
    # ── Seed ──
    print("== Seed ==")
    subprocess.run(
        ["npx", "tsx", "scripts/seed_blindaje_corte_dns.ts"], cwd=PROJECT, check=True
    )

    proc = subprocess.Popen(
        ["npx", "next", "start", "-p", str(PORT)],
        cwd=PROJECT,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        env={
            **os.environ,
            "NODE_ENV": "production",
            "COMPROBANTE_ADAPTER": "memoria",
        },
        preexec_fn=os.setsid,
    )
    try:
        wait_server(proc)
        ADM = login()
        check("login admin devuelve cookie", ADM.startswith("admin_token="))

        print("\n== [A] Seguridad de las rutas nuevas y middleware ==")
        for path in ("/api/admin/audit", "/api/admin/export/backup?format=json", "/api/admin/export/raceresult?eventId=x"):
            st, body = req("GET", path)
            check(f"GET {path} sin sesión → 401", st == 401, f"status={st}")
        st, body = req("GET", "/api/admin/registrations", cookie=None)
        check("GET /api/admin/registrations sin sesión → 401", st == 401, f"status={st}")

        try:
            resp = opener_no_redirect.open(BASE + "/admin/inscripciones", timeout=20)
            st2 = resp.status
            loc = ""
        except urllib.error.HTTPError as e:
            st2 = e.code
            loc = e.headers.get("Location", "")
        check("página /admin/inscripciones sin cookie → redirige a login", st2 in (301, 302, 307, 308) and "/admin/login" in loc, f"status={st2} location={loc}")

        # Con cookie de sesión la página responde 200
        st3, _bytes, _h = req_raw("GET", "/admin/inscripciones", cookie=ADM)
        check("página /admin/inscripciones con sesión → 200", st3 == 200, f"status={st3}")

        print("\n== [B] Respaldo descargable (JSON y CSV) ==")
        st, backup, _h = req_raw("GET", "/api/admin/export/backup?scope=global&format=json", cookie=ADM)
        check("JSON global → 200", st == 200, f"status={st}")
        try:
            data = json.loads(backup.decode("utf-8"))
            es_json = True
        except Exception:
            es_json = False
            data = {}
        check("JSON global parsea", es_json)
        check("_respaldo con alcance GLOBAL", data.get("_respaldo", {}).get("alcance", "").startswith("GLOBAL"), data.get("_respaldo", {}).get("alcance", ""))
        for k in ("eventos", "categorias", "modalidades", "inscripciones", "pagos", "usuarios", "corredores", "lotesImportacion"):
            check(f"dataset '{k}' presente", k in data)
        check("el evento de prueba está en el respaldo", any(e.get("slug") == "e2e-blindaje-corte-dns" for e in data.get("eventos", [])))
        check("usuarios SIN passwordHash (seguridad)", all("passwordHash" not in u for u in data.get("usuarios", [])))
        hash_en_json = "passwordHash" in backup.decode("utf-8")
        check("passwordHash NO aparece en ninguna parte del JSON", not hash_en_json)
        check("inscripciones con dorsal y caja", any(r.get("bibNumber") == 500 and r.get("bibBoxLabel") for r in data.get("inscripciones", [])))
        check("categorías con lote Desde–Hasta", any(c.get("bibStart") == 500 and c.get("bibEnd") == 599 for c in data.get("categorias", [])))

        # JSON por evento
        ev_id = None
        for e in data.get("eventos", []):
            if e.get("slug") == "e2e-blindaje-corte-dns":
                ev_id = e.get("id")
        check("evento de prueba con id", bool(ev_id))
        st, bpe, _h = req_raw("GET", f"/api/admin/export/backup?scope=event&eventId={ev_id}&format=json", cookie=ADM)
        pe = json.loads(bpe.decode("utf-8"))
        check("JSON por evento → 200 y solo SU inscripción/evento", st == 200 and all(r["eventId"] == ev_id for r in pe["inscripciones"]))
        check("JSON por evento → conteo inscripciones = 3", pe["_respaldo"]["conteo"]["inscripciones"] == 3, str(pe["_respaldo"]["conteo"]))

        st_sin, _b, _h = req_raw("GET", "/api/admin/export/backup?scope=event&format=json", cookie=ADM)
        check("scope=event sin eventId → 400", st_sin == 400, f"status={st_sin}")

        # CSV datasets
        for ds, expected_first in (
            ("inscripciones", "dorsal;caja;nombre;cedula"),
            ("pagos", "fecha;metodo;referencia"),
            ("usuarios", "fecha;correo;nombre;rol"),
            ("dorsales", "dorsal;caja;nombre;cedula"),
        ):
            st, bcsv, _h = req_raw("GET", f"/api/admin/export/backup?scope=event&eventId={ev_id}&format=csv&dataset={ds}", cookie=ADM)
            text = bcsv.decode("utf-8-sig")
            check(f"CSV {ds} → 200 con BOM", st == 200 and bcsv.startswith(b"\xef\xbb\xbf"), f"status={st}")
            check(f"CSV {ds} encabezados correctos", text.splitlines()[0].replace('"', "").startswith(expected_first), text.splitlines()[0][:60])
        st, bdors, _h = req_raw("GET", f"/api/admin/export/backup?scope=event&eventId={ev_id}&format=csv&dataset=dorsales", cookie=ADM)
        textd = bdors.decode("utf-8-sig")
        filas = textd.splitlines()
        check("CSV dorsales: SOLO filas con dorsal (2 aprobadas)", len(filas) == 3, f"filas={len(filas)}")

        print("\n== [C] Exportación RACE RESULT 14 ==")
        st, brr, _h = req_raw("GET", f"/api/admin/export/raceresult?eventId={ev_id}", cookie=ADM)
        check("CSV RACE RESULT → 200 con BOM UTF-8", st == 200 and brr.startswith(b"\xef\xbb\xbf"), f"status={st}")
        trr = brr.decode("utf-8-sig")
        check("encabezado RACE RESULT exacto", trr.splitlines()[0].replace('"', "") == "Bib;First Name;Last Name;Gender;Date of Birth;Category;Contest;Team;City;Phone;Email;Emergency Contact;Emergency Phone;Chip;Kit Box", trr.splitlines()[0][:90])
        cuerpo = [l for l in trr.splitlines()[1:] if l.strip()]
        check("solo APROBADAS (2 filas de datos)", len(cuerpo) == 2, f"filas={len(cuerpo)}")
        bibs_rr = [l.replace('"', "").split(";")[0] for l in cuerpo]
        check("dorsales limpios sin # (501 y 500)", sorted(bibs_rr) == ["500", "501"], str(bibs_rr))
        check("Contest lleva la modalidad (CARRERA 10K)", any("CARRERA 10K" in l for l in cuerpo))
        check("fecha DD/MM/YYYY", any(re.search(r"\d{2}/\d{2}/\d{4}", l) for l in cuerpo))
        check("punto y coma separador (estándar es-VE)", trr.count(";") >= 20)

        print("\n== [D] Indicador de correos (notificationCounts) ==")
        st, regs = req("GET", f"/api/admin/registrations?eventId={ev_id}&limit=10&page=1&status=todos", cookie=ADM)
        check("GET registrations → 200", st == 200)
        nc = regs.get("notificationCounts")
        check("notificationCounts presente con evento", nc is not None)
        check("conteos exactos: 1 enviado · 1 fallido · 1 pendiente", nc and nc["enviados"] == 1 and nc["fallidos"] == 1 and nc["pendientes"] == 1, str(nc))
        check("sinCorreo en conteo (0 aquí)", nc and nc["sinCorreo"] == 0, str(nc))
        st2, regs_all = req("GET", "/api/admin/registrations?limit=1&page=1&status=todos", cookie=ADM)
        check("SIN evento → notificationCounts null", regs_all.get("notificationCounts") is None)

        print("\n== [E] Auditoría de cambios de admin ==")
        # 1) Dorsal manual en la inscripción pendiente
        pending_id = None
        for r in regs["registrations"]:
            if r["status"] == "PENDING":
                pending_id = r["id"]
        check("inscripción pendiente encontrada", bool(pending_id))
        st, upd = req("PATCH", f"/api/admin/registrations/{pending_id}", cookie=ADM, body={"bibNumber": 777})
        check("dorsal manual 777 aceptado", st == 200 and upd.get("bibNumber") == 777, f"status={st}")

        # 2) Aprobar (cambio de estado + auditoría)
        st2, upd2 = req("PATCH", f"/api/admin/registrations/{pending_id}", cookie=ADM, body={"status": "APPROVED"})
        check("aprobación → 200 con dorsal asignado", st2 == 200 and upd2.get("bibNumber") == 777, f"status={st2} bib={upd2.get('bibNumber')}")

        # 3) Categoría editada (lote antes/después)
        cat_id = None
        stc, cats = req("GET", f"/api/admin/events/{ev_id}/categories", cookie=ADM)
        cat_id = cats[0]["id"] if st2 == 200 and cats else None
        st3, _ = req("PUT", f"/api/admin/events/{ev_id}/categories", cookie=ADM, body={"categoryId": cat_id, "bibStart": 500, "bibEnd": 699})
        check("categoría editada (lote ampliado a 599→699)", st3 == 200, f"status={st3}")

        # 4) Lote revertido
        batch_id = None
        stb, batches = req("GET", f"/api/admin/importaciones?eventId={ev_id}", cookie=ADM)
        if stb == 200:
            bl = batches.get("batches") if isinstance(batches, dict) else batches
            if isinstance(bl, list) and bl:
                batch_id = bl[0].get("id")
        check("lote importado en historial", bool(batch_id))
        if batch_id:
            st4, rev = req("POST", "/api/admin/importaciones/revert", cookie=ADM, body={"batchId": batch_id})
            check("revert → 200", st4 == 200, f"status={st4} body={str(rev)[:80]}")

        # Consultar auditoría
        sta, aud = req("GET", f"/api/admin/audit?eventId={ev_id}&limit=50", cookie=ADM)
        check("GET audit → 200", sta == 200)
        acciones = [e["action"] for e in aud.get("entries", [])]
        check("auditoría registra dorsal_manual", "dorsal_manual" in acciones, str(acciones))
        check("auditoría registra estado_inscripcion", "estado_inscripcion" in acciones)
        check("auditoría registra categoria_editada", "categoria_editada" in acciones)
        check("auditoría registra lote_revertido", "lote_revertido" in acciones)
        dm = next((e for e in aud["entries"] if e["action"] == "dorsal_manual"), None)
        check("dorsal_manual con antes/después", dm and dm["detail"].get("dorsalAntes") is None and dm["detail"].get("dorsalNuevo") == 777, str(dm and dm["detail"]))
        ce = next((e for e in aud["entries"] if e["action"] == "categoria_editada"), None)
        check("categoria_editada con lote antes/después", ce and ce["detail"].get("loteDespues", {}).get("bibEnd") == 699, str(ce and ce["detail"]))
        lr = next((e for e in aud["entries"] if e["action"] == "lote_revertido"), None)
        check("lote_revertido con archivo y nº eliminadas", lr and lr["detail"].get("archivo") == "data-prueba-blindaje.csv" and lr["detail"].get("inscripcionesEliminadas") == 1, str(lr and lr["detail"]))
        check("entradas con actor admin y eventId", all(e["actor"] == "admin" and e["eventId"] == ev_id for e in aud["entries"] if e["action"] in ("dorsal_manual", "lote_revertido")))

        # La auditoría es de solo lectura: sin métodos de escritura
        stw, _ = req("POST", "/api/admin/audit", cookie=ADM, body={"x": 1})
        check("POST /api/admin/audit no existe (405/404 — historial inmutable)", stw in (404, 405), f"status={stw}")

    finally:
        # ── Limpieza ──
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except Exception:
            proc.terminate()
        try:
            proc.wait(timeout=15)
        except Exception:
            os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
        subprocess.run(
            ["npx", "tsx", "scripts/cleanup_blindaje_corte_dns.ts"], cwd=PROJECT, check=True
        )

    print(f"\n═══ RESULTADO: {PASSED} OK · {FAILED} FALLO ═══")
    sys.exit(1 if FAILED else 0)


if __name__ == "__main__":
    main()
