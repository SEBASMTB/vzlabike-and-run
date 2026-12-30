#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — FLUJO 2 PASOS DE LOTES (auditoría → aprobar dorsales → envío
explícito de correos) (vzlabikeandrun.com)

Regla global del organizador para cargas masivas / lotes preestablecidos,
sin tocar el flujo individual por la web:

  A. Importar con «Retener correos hasta revisión» (holdReview): filas
     BIB_STATUS='BORRADOR' con dorsal asignado por el motor y SU tramo
     preestablecido, notificationStatus='PENDIENTE' (NINGÚN correo disparado)
     y el lote marcado holdReview.
  B. Auditoría por categoría: resumen dinámico con tramo preestablecido,
     totales, estados de dorsal y de correo — sin alertas en el lote limpio.
  C. Anomalías inyectadas en BD → alertas automáticas: dorsal duplicado,
     fuera de rango, edad inconsistente por año calendario, correo inválido.
  D. Aprobación por categoría (Adultos): bibStatus='BIB_APROBADO' +
     bibApprovedAt + audit log «dorsal_aprobado» con la numeración congelada
     — Juvenil SIGUE en borrador (independiente) y NINGÚN correo sale.
  E. Selección de envío: Adultos → exactamente 3 ids; Juvenil → 0 (retenidos
     por estar en borrador).
  F. Idempotencia: una fila marcada ENVIADO en BD sale de la selección
     (nunca se reenvía a quien ya recibió el correo).
  G. Envío real por notificar-bulk: guarda email_sent_at / email_failed por
     corredor; los fallidos vuelven a entrar al reintento.
  H. Regresión del flujo WEB: inscripción individual PENDING → aprobación
     individual → dorsal por el motor, bibStatus='' (flujo actual intacto,
     sin borradores).
  I. Legado: importación SIN holdReview → bibStatus='' exactamente como hoy.

Uso:  python3 scripts/e2e_flujo_lotes_2pasos.py   (arranca next start él solo;
      requiere build de producción previo: npx next build)
"""
import json
import os
import re
import sqlite3
import subprocess
import sys
import time
import urllib.request
import urllib.error

PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get("E2E_BASE", "http://localhost:3022")
PORT = 3022
DB = os.path.join(PROJECT, "db", "custom.db")
SLUG = "e2e-lotes-2pasos"
ID_EVT = "e2e-lotes-id-evt"
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"

PASSED = 0
FAILED = 0


def check(name, cond, extra=""):
    global PASSED, FAILED
    if cond:
        PASSED += 1
        print(f"  OK   {name}")
    else:
        FAILED += 1
        print(f"  FAIL {name}" + (f" — {extra}" if extra else ""))


def req(method, path, payload=None, cookie=None, timeout=90):
    url = BASE + path
    data = json.dumps(payload).encode() if payload is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    r.add_header("Content-Type", "application/json")
    if cookie:
        r.add_header("Cookie", cookie)
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            body = resp.read().decode()
            try:
                return resp.status, json.loads(body or "{}")
            except Exception:
                return resp.status, {}
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or "{}")
        except Exception:
            return e.code, {}


def db_rows(sql, args=()):
    con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    rows = con.execute(sql, args).fetchall()
    con.close()
    return [dict(r) for r in rows]


def db_exec(sql, args=()):
    con = sqlite3.connect(DB)
    con.execute(sql, args)
    con.commit()
    con.close()


def db_one(sql, args=()):
    rows = db_rows(sql, args)
    return rows[0] if rows else None


def login_admin():
    r = urllib.request.Request(
        BASE + "/api/admin/auth",
        data=json.dumps({"password": ADMIN_PASSWORD}).encode(),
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


def row_importado(seq, dob, email):
    return {
        "row": seq,
        "firstName": f"Corredor{seq}",
        "lastName": "Lotes",
        "idNumber": f"28.10{seq:04d}",
        "documentType": "CEDULA",
        "email": email,
        "phone": "+58 412-0000000",
        "gender": "M",
        "genderRaw": "",
        "dateOfBirth": dob,
        "distanceLabel": "10K",
        "distanceLabelRaw": "10K",
        "bibNumber": None,
        "category": "",
        "shirtSize": "",
        "team": "",
        "estado": "Distrito Capital",
        "ciudad": "Caracas",
    }


def register_payload(cedula):
    return {
        "firstName": "Web",
        "lastName": "Individual",
        "email": "e2e-lotes-web@vbr-test.local",
        "phone": "+58 412-1112233",
        "idNumber": cedula,
        "documentType": "CEDULA",
        "gender": "M",
        "dateOfBirth": "15/05/1997",
        "category": "Adultos (18-59)",
        "team": "",
        "emergencyContact": "Contacto E2E",
        "emergencyPhone": "+58 412-5556677",
        "emergRelation": "Madre/Padre",
        "estado": "Distrito Capital",
        "ciudad": "Caracas",
        "pais": "Venezuela",
        "paymentMethod": "zelle",
        "paymentRef": f"E2ELOT{int(time.time())%1000000}",
        "waiverAccepted": True,
        "reglamentoAccepted": True,
        "registrationType": "self",
    }


def main():
    # ── Seed + servidor ──
    print("== Seed ==")
    out = subprocess.run(
        ["npx", "tsx", "scripts/seed-flujo-lotes.ts"], cwd=PROJECT,
        capture_output=True, text=True,
    )
    token_line = [l for l in out.stdout.splitlines() if l.startswith("E2E_TOKEN=")]
    if not token_line:
        print(out.stdout[-1500:], out.stderr[-1500:])
        sys.exit(1)
    USER = f"vbr_user_token={token_line[0].split('=', 1)[1]}"

    proc = subprocess.Popen(
        ["npx", "next", "start", "-p", str(PORT)],
        cwd=PROJECT,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        env={**os.environ, "NODE_ENV": "production", "COMPROBANTE_ADAPTER": "memoria"},
        preexec_fn=os.setsid,
    )
    try:
        wait_server(proc)
        ADM = login_admin()
        check("login admin", ADM.startswith("admin_token="))

        print("═══ A. Importar con «Retener correos hasta revisión» ═══")
        chunk1 = {
            "eventId": ID_EVT,
            "filename": "lote-revision.xlsx",
            "totalRows": 5,
            "options": {"createUsers": False, "holdReview": True},
            "rows": [
                row_importado(1, "2010-03-20", "j1@vbr-test.local"),   # 17 → Juvenil
                row_importado(2, "2011-08-05", "j2@vbr-test.local"),   # 16 → Juvenil
                row_importado(3, "1990-01-10", "a1@vbr-test.local"),   # 37 → Adultos
                row_importado(4, "1985-02-20", "a2@vbr-test.local"),   # 42 → Adultos
            ],
        }
        st, data = req("POST", "/api/admin/importaciones/apply", chunk1, cookie=ADM)
        check("apply chunk 1 → 200", st == 200, f"status={st} body={data}")
        batch_id = data.get("batchId", "")
        check("lote creado con id", bool(batch_id))
        check("chunk 1: 4 insertadas", data.get("chunkInserted") == 4, f"got={data.get('chunkInserted')}")

        chunk2 = {
            "eventId": ID_EVT,
            "batchId": batch_id,
            "filename": "lote-revision.xlsx",
            "totalRows": 5,
            "options": {"createUsers": False, "holdReview": True},
            "rows": [row_importado(5, "1992-12-01", "a3@vbr-test.local")],  # 35 → Adultos
        }
        st, data = req("POST", "/api/admin/importaciones/apply", chunk2, cookie=ADM)
        check("apply chunk 2 (mismo lote) → 200", st == 200 and data.get("chunkInserted") == 1, f"status={st} body={data}")

        batch = db_one('SELECT "holdReview" AS hr, "insertedRows" AS ins FROM ImportBatch WHERE id=?', (batch_id,))
        check("lote marcado holdReview=1 en BD", batch and batch["hr"] == 1, f"got={batch}")
        filas = db_rows(
            'SELECT id, "firstName" AS fn, "bibNumber" AS bib, "bibStatus" AS bs, "notificationStatus" AS ns, "categoryId" AS cid, status FROM Registration WHERE "importBatchId"=?',
            (batch_id,),
        )
        check("5 filas del lote en BD", len(filas) == 5, f"got={len(filas)}")
        check("TODAS en BORRADOR (flujo 2 pasos)", all(f["bs"] == "BORRADOR" for f in filas), f"got={[f['bs'] for f in filas]}")
        check("NINGÚN correo disparado: todas PENDIENTE", all(f["ns"] == "PENDIENTE" for f in filas), f"got={[f['ns'] for f in filas]}")
        check("estado APPROVED (suman cupo, como el importador actual)", all(f["status"] == "APPROVED" for f in filas))
        juv_bibs = sorted(f["bib"] for f in filas if f["fn"] in ("Corredor1", "Corredor2"))
        adu_bibs = sorted(f["bib"] for f in filas if f["fn"] not in ("Corredor1", "Corredor2"))
        check("dorsales del TRAMO preestablecido: Juvenil 100/101", juv_bibs == [100, 101], f"got={juv_bibs}")
        check("dorsales del TRAMO preestablecido: Adultos 200/201/202", adu_bibs == [200, 201, 202], f"got={adu_bibs}")

        print("═══ B. Auditoría por categoría (lote limpio, sin alertas) ═══")
        st, aud = req("GET", f"/api/admin/importaciones/auditoria?eventId={ID_EVT}", cookie=ADM)
        check("auditoría → 200", st == 200, f"status={st}")
        check("totalGeneral = 5", aud.get("totalGeneral") == 5, f"got={aud.get('totalGeneral')}")
        cats = {c["nombre"]: c for c in aud.get("categorias", [])}
        juv = cats.get("Juvenil (15-17)")
        adu = cats.get("Adultos (18-59)")
        check("resumen dinámico por las 2 categorías del evento", juv is not None and adu is not None, f"got={list(cats)}")
        check("Juvenil: rango preestablecido 100–110", juv and juv["rango"] == {"desde": 100, "hasta": 110}, f"got={juv and juv['rango']}")
        check("Juvenil: 2 en revisión, 0 aprobados", juv and juv["borradores"] == 2 and juv["aprobados"] == 0)
        check("Adultos: 3 en revisión", adu and adu["borradores"] == 3)
        check("sin alertas en el lote limpio", all(
            c["alertas"]["duplicados"] == [] and c["alertas"]["fueraRango"] == []
            and c["alertas"]["edadInconsistente"] == [] and c["alertas"]["correoInvalido"] == []
            for c in aud.get("categorias", [])
        ))
        st, aud2 = req("GET", f"/api/admin/importaciones/auditoria?eventId={ID_EVT}&batchId={batch_id}", cookie=ADM)
        check("auditoría filtrada por lote: mismo alcance", st == 200 and aud2.get("totalGeneral") == 5 and aud2.get("lote", {}).get("holdReview") is True, f"got={aud2.get('totalGeneral')}")

        print("═══ C. Anomalías inyectadas → alertas automáticas ═══")
        j1 = next(f["id"] for f in filas if f["fn"] == "Corredor1")
        j2 = next(f["id"] for f in filas if f["fn"] == "Corredor2")
        a1 = next(f["id"] for f in filas if f["fn"] == "Corredor3")
        a2 = next(f["id"] for f in filas if f["fn"] == "Corredor4")
        # La BD ya BLINDA contra duplicados (índice UNIQUE parcial por evento):
        # se levanta brevemente SOLO en la BD local para ejercitar la detección
        # de la auditoría (defensa en profundidad) y se restaura al instante.
        db_exec('DROP INDEX IF EXISTS "Registration_bib_event_unique"')
        db_exec('UPDATE Registration SET "bibNumber"=100 WHERE id=?', (j2,))          # duplicado
        db_exec('UPDATE Registration SET "bibNumber"=150 WHERE id=?', (a1,))         # fuera de rango (200-210)
        db_exec('UPDATE Registration SET "dateOfBirth"=\'2010-06-15\' WHERE id=?', (a2,))  # edad 17 vs 18-59
        db_exec('UPDATE Registration SET email=\'no-arroba\' WHERE id=?', (j1,))     # correo inválido
        st, aud = req("GET", f"/api/admin/importaciones/auditoria?eventId={ID_EVT}", cookie=ADM)
        cats = {c["nombre"]: c for c in aud.get("categorias", [])}
        juv, adu = cats.get("Juvenil (15-17)"), cats.get("Adultos (18-59)")
        # Ambos portadores del 100 son JUVENILES (Corredor1 y Corredor2):
        # Juvenil marca 2 alertas, Adultos 0.
        check("alerta dorsal duplicado en Juvenil (2 filas con el 100)", len(juv["alertas"]["duplicados"]) == 2, f"jv={len(juv['alertas']['duplicados'])}")
        check("Adultos sin duplicados", len(adu["alertas"]["duplicados"]) == 0, f"ad={len(adu['alertas']['duplicados'])}")
        check("alerta fuera de rango (150 fuera de 200–210)", len(adu["alertas"]["fueraRango"]) == 1)
        check("alerta edad inconsistente por año calendario (17 < 18)", len(adu["alertas"]["edadInconsistente"]) == 1)
        check("alerta correo inválido", len(juv["alertas"]["correoInvalido"]) == 1)
        # ── Restaurar los datos originales y el índice UNIQUE (blindaje) ──
        db_exec('UPDATE Registration SET "bibNumber"=101 WHERE id=?', (j2,))
        db_exec('UPDATE Registration SET "bibNumber"=200 WHERE id=?', (a1,))
        db_exec('UPDATE Registration SET "dateOfBirth"=\'1985-02-20\' WHERE id=?', (a2,))
        db_exec('UPDATE Registration SET email=\'j1@vbr-test.local\' WHERE id=?', (j1,))
        db_exec('CREATE UNIQUE INDEX IF NOT EXISTS "Registration_bib_event_unique" ON "Registration"("eventId", "bibNumber") WHERE "bibNumber" IS NOT NULL')

        print("═══ D. Aprobar dorsales SOLO de Adultos (sin correos) ═══")
        id_adu = adu["categoryId"]
        st, ap = req("POST", "/api/admin/importaciones/aprobar-bibs", {
            "eventId": ID_EVT, "categoryId": id_adu, "expectedCount": 3,
        }, cookie=ADM)
        check("aprobar-bibs Adultos → 200", st == 200, f"status={st} body={ap}")
        check("3 dorsales aprobados", ap.get("aprobados") == 3, f"got={ap.get('aprobados')}")
        filas2 = db_rows(
            'SELECT id, "firstName" AS fn, "bibStatus" AS bs, "bibApprovedAt" AS ba, "notificationStatus" AS ns FROM Registration WHERE "importBatchId"=?',
            (batch_id,),
        )
        adultos = [f for f in filas2 if f["fn"] not in ("Corredor1", "Corredor2")]
        juveniles = [f for f in filas2 if f["fn"] in ("Corredor1", "Corredor2")]
        check("Adultos: BIB_APROBADO + bibApprovedAt", all(f["bs"] == "BIB_APROBADO" and f["ba"] for f in adultos), f"got={[(f['bs'], bool(f['ba'])) for f in adultos]}")
        check("INDEPENDENCIA: Juvenil sigue en BORRADOR", all(f["bs"] == "BORRADOR" for f in juveniles), f"got={[f['bs'] for f in juveniles]}")
        check("NINGÚN correo al aprobar: estados intactos", all(f["ns"] == "PENDIENTE" for f in filas2 if f["ns"] != "SIN_CORREO"), f"got={[f['ns'] for f in filas2]}")
        aud_row = db_one(
            "SELECT entity, entityId, detail FROM AuditLog WHERE action='dorsal_aprobado' ORDER BY createdAt DESC LIMIT 1"
        )
        check("audit log «dorsal_aprobado» congeló la numeración", aud_row is not None and aud_row["entityId"] == id_adu, f"got={aud_row and aud_row['entityId']}")
        check("detail del audit con la numeración aprobada", aud_row and "200" in (aud_row["detail"] or "") and "aprobados" in (aud_row["detail"] or ""), f"got={aud_row and (aud_row['detail'] or '')[:160]}")

        print("═══ E. Selección de envío: conteo exacto por alcance ═══")
        st, sel = req("GET", f"/api/admin/importaciones/enviar-correos?eventId={ID_EVT}&categoryId={id_adu}", cookie=ADM)
        check("Adultos aprobados: 3 correos seleccionables", st == 200 and sel.get("total") == 3, f"got={sel.get('total')} body={sel}")
        st, sel_j = req("GET", f"/api/admin/importaciones/enviar-correos?eventId={ID_EVT}&categoryId={juv['categoryId']}", cookie=ADM)
        check("Juvenil en BORRADOR: 0 correos, 2 retenidos", sel_j.get("total") == 0 and sel_j.get("retenidos") == 2, f"got={sel_j.get('total')}/{sel_j.get('retenidos')}")
        check("NINGÚN correo disparado tras aprobar", all(f["ns"] == "PENDIENTE" for f in db_rows('SELECT "notificationStatus" AS ns FROM Registration WHERE "importBatchId"=? AND email LIKE "%@%"', (batch_id,))))

        print("═══ F. Idempotencia: ya ENVIADO sale de la selección ═══")
        db_exec('UPDATE Registration SET "notificationStatus"=\'ENVIADO\', "notificationSentAt"=CURRENT_TIMESTAMP WHERE id=?', (a1,))
        st, sel = req("GET", f"/api/admin/importaciones/enviar-correos?eventId={ID_EVT}&categoryId={id_adu}", cookie=ADM)
        check("ya enviado: yaEnviados=1 y fuera de los ids", sel.get("yaEnviados") == 1 and a1 not in (sel.get("ids") or []) and sel.get("total") == 2, f"got={sel.get('yaEnviados')}/{sel.get('total')}")

        print("═══ G. Envío real: guarda email_sent_at / email_failed por corredor ═══")
        st, envio = req("POST", "/api/admin/registrations/notificar-bulk", {"ids": [a2]}, cookie=ADM)
        check("notificar-bulk procesa el id del alcance", st == 200, f"status={st} body={envio}")
        a2row = db_one('SELECT "notificationStatus" AS ns, "notificationSentAt" AS sa, "notificationError" AS ne FROM Registration WHERE id=?', (a2,))
        check("estado por fila actualizado (ENVIADO con fecha o ERROR con motivo)", a2row["ns"] == "ENVIADO" and a2row["sa"] or (a2row["ns"] == "ERROR" and a2row["ne"]), f"got={dict(a2row) if a2row else None}")
        st, sel = req("GET", f"/api/admin/importaciones/enviar-correos?eventId={ID_EVT}&categoryId={id_adu}", cookie=ADM)
        if a2row["ns"] == "ERROR":
            check("fallido VUELVE a entrar al reintento (erroresPrevios=1)", sel.get("erroresPrevios") == 1 and a2 in (sel.get("ids") or []), f"got={sel.get('erroresPrevios')}")
        else:
            check("enviado exitosamente queda fuera de la selección", sel.get("total") == 1, f"got={sel.get('total')}")

        print("═══ H. Regresión: flujo WEB individual intacto ═══")
        st, reg = req("POST", f"/api/events/{SLUG}/register", register_payload("28.999.001"), cookie=USER)
        check("inscripción web → 201", st == 201, f"status={st} body={reg}")
        web = db_one(
            'SELECT id, status, "bibNumber" AS bib, "bibStatus" AS bs FROM Registration WHERE email=? AND "importBatchId" IS NULL',
            ("e2e-lotes-web@vbr-test.local",),
        )
        check("web: PENDING sin dorsal (como siempre)", web and web["status"].upper() == "PENDING" and web["bib"] is None, f"got={web}")
        st, ap2 = req("PATCH", f"/api/admin/registrations/{web['id']}", {"status": "APPROVED"}, cookie=ADM)
        check("aprobación individual → 200", st == 200, f"status={st} body={ap2}")
        web2 = db_one('SELECT "bibNumber" AS bib, "bibStatus" AS bs, "bibApprovedAt" AS ba FROM Registration WHERE id=?', (web["id"],))
        check("web aprobada: dorsal del motor (203, siguiente libre de Adultos)", web2 and web2["bib"] == 203, f"got={web2}")
        check("web aprobada: bibStatus='' (flujo normal, SIN borrador)", web2 and web2["bs"] == "" and web2["ba"] is None, f"got={web2}")

        print("═══ I. Legado: importación SIN holdReview = flujo actual ═══")
        st, leg = req("POST", "/api/admin/importaciones/apply", {
            "eventId": ID_EVT,
            "filename": "lote-legacy.xlsx",
            "totalRows": 1,
            "options": {"createUsers": False},
            "rows": [row_importado(9, "1995-04-04", "leg@vbr-test.local")],  # 32 → Adultos
        }, cookie=ADM)
        check("apply sin holdReview → 200", st == 200, f"status={st}")
        legrow = db_one('SELECT "bibStatus" AS bs, "notificationStatus" AS ns FROM Registration WHERE "importBatchId"=?', (leg.get("batchId", ""),))
        check("legado: bibStatus='' exactamente como hoy", legrow and legrow["bs"] == "", f"got={legrow}")
        check("legado: notificationStatus PENDIENTE (envío manual como siempre)", legrow and legrow["ns"] == "PENDIENTE", f"got={legrow}")

        print("")
    finally:
        # Limpieza de rastro: devolver TODAS las filas de este evento a
        # PENDIENTE — la sección F marca una ENVIADO para probar el
        # anti-reenvío, y otras suites cuentan ENVIADO globalmente.
        try:
            db_exec('UPDATE Registration SET "notificationStatus"=\'PENDIENTE\', "notificationSentAt"=NULL WHERE "eventId"=?', (ID_EVT,))
        except Exception:
            pass
        os.killpg(os.getpgid(proc.pid), 15)
        try:
            proc.wait(timeout=15)
        except Exception:
            os.killpg(os.getpgid(proc.pid), 9)

    if FAILED > 0:
        print(f"✗ {FAILED} fallos · {PASSED} OK")
        sys.exit(1)
    print(f"✓ TODO OK — {PASSED} verificaciones E2E flujo 2 pasos de lotes")


if __name__ == "__main__":
    main()
