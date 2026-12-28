#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — CUPOS AL PÚBLICO (control y manipulación desde el panel)
(vzlabikeandrun.com)

Verifica contra servidor real (next start) que el organizador controla TODO
lo que el público ve de los cupos SIN tocar la realidad de la BD:

  A. Defaults del evento recién sembrado: barra visible, números reales
     (null) y lista de inscritos visible en la API pública.
  B. PUT admin guarda los 4 controles (2 switches + 2 números de vitrina).
  C. La API pública refleja la config y el conteo REAL queda INTACTO
     (quotaTaken/maxParticipants jamás cambian).
  D. Lista de inscritos OCULTADA → /participantes responde 403 con mensaje
     claro; reactivada → 200.
  E. Número «de vitrina» (publicSpotsRemaining=5) NO afecta la inscripción
     real: el servidor acepta mientras el cupo REAL tenga espacio.
  F. Vaciar los números (null) vuelve a exponer los reales.
  G. Valores inválidos (negativo/texto) se ignoran sin romper el guardado.
  H. La lista ?fresh=1 del panel trae los 4 campos para el diálogo.

Uso:  python3 scripts/e2e_cupos_publico.py   (arranca next start él solo)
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
BASE = os.environ.get("E2E_BASE", "http://localhost:3013")
PORT = 3013
DB = os.path.join(PROJECT, "db", "custom.db")
SLUG = "e2e-cupos-publico"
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


def req(method, path, payload=None, cookie=None, timeout=60):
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


def db_row(sql, args):
    con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    row = con.execute(sql, args).fetchone()
    con.close()
    return dict(row) if row else None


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


def register_payload(seq, cedula):
    return {
        "firstName": "E2E",
        "lastName": f"Cup{seq}",
        "email": f"e2e-cupos-insc-{seq}@vbr-test.local",
        "phone": "+58 412-3334455",
        "idNumber": str(cedula),
        "documentType": "CEDULA",
        "gender": "M",
        "dateOfBirth": "15/05/1997",
        "category": "General",
        "team": "",
        "emergencyContact": "Contacto E2E",
        "emergencyPhone": "+58 412-5556677",
        "emergRelation": "Madre/Padre",
        "estado": "Distrito Capital",
        "ciudad": "Caracas",
        "pais": "Venezuela",
        "paymentMethod": "zelle",
        "paymentRef": f"E2ECUP{seq}{int(time.time())%100000}",
        "waiverAccepted": True,
        "reglamentoAccepted": True,
        "registrationType": "self",
    }


def main():
    # ── Seed + servidor ──
    print("== Seed ==")
    out = subprocess.run(
        ["npx", "tsx", "scripts/seed-cupos-publico.ts"], cwd=PROJECT,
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

        print("═══ A. Defaults: barra visible, números reales, lista visible ═══")
        st, ev = req("GET", f"/api/events/{SLUG}")
        check("evento público 200", st == 200, f"status={st}")
        check("showQuotaBar default true", ev.get("showQuotaBar") is True, f"got={ev.get('showQuotaBar')!r}")
        check("showParticipantsList default true", ev.get("showParticipantsList") is True, f"got={ev.get('showParticipantsList')!r}")
        check("publicSpotsRemaining default null", "publicSpotsRemaining" in ev and ev.get("publicSpotsRemaining") is None, f"got={ev.get('publicSpotsRemaining')!r}")
        check("publicSpotsMax default null", "publicSpotsMax" in ev and ev.get("publicSpotsMax") is None, f"got={ev.get('publicSpotsMax')!r}")
        check("maxParticipants real = 20", ev.get("maxParticipants") == 20, f"got={ev.get('maxParticipants')!r}")

        st, part = req("GET", f"/api/events/{SLUG}/participantes")
        check("lista de inscritos visible → 200", st == 200, f"status={st}")

        print("═══ B-C. PUT admin con números de vitrina + switches OFF ═══")
        # Seguridad: sin cookie de admin la edición no procede (401).
        st, body = req("PUT", f"/api/admin/events/ev-xx", {"showQuotaBar": False})
        check("PUT admin SIN sesión → 401", st == 401, f"status={st}")

        evt_id = db_row("SELECT id FROM Event WHERE slug=?", (SLUG,))["id"]
        st, body = req(
            "PUT",
            f"/api/admin/events/{evt_id}",
            {
                "showQuotaBar": False,
                "showParticipantsList": False,
                "publicSpotsRemaining": 5,
                "publicSpotsMax": 100,
            },
            cookie=ADM,
        )
        check("PUT admin (4 controles) → 200", st == 200, f"status={st} body={body}")

        st, ev = req("GET", f"/api/events/{SLUG}")
        check("showQuotaBar=false en API pública", ev.get("showQuotaBar") is False, f"got={ev.get('showQuotaBar')!r}")
        check("showParticipantsList=false en API pública", ev.get("showParticipantsList") is False, f"got={ev.get('showParticipantsList')!r}")
        check("publicSpotsRemaining=5 (vitrina)", ev.get("publicSpotsRemaining") == 5, f"got={ev.get('publicSpotsRemaining')!r}")
        check("publicSpotsMax=100 (vitrina)", ev.get("publicSpotsMax") == 100, f"got={ev.get('publicSpotsMax')!r}")
        check("CONTENIDO REAL intacto: maxParticipants sigue 20", ev.get("maxParticipants") == 20, f"got={ev.get('maxParticipants')!r}")
        row = db_row(
            'SELECT "showQuotaBar" AS bar, "showParticipantsList" AS lista, "publicSpotsRemaining" AS rem, "publicSpotsMax" AS mx, "maxParticipants" AS mxr FROM Event WHERE id=?',
            (evt_id,),
        )
        check("BD: switches guardados 0/1", row["bar"] == 0 and row["lista"] == 0, f"got={row}")
        check("BD: vitrina 5/100 y máximo real 20", row["rem"] == 5 and row["mx"] == 100 and row["mxr"] == 20, f"got={row}")

        print("═══ D. Lista de inscritos ocultada → 403; visible → 200 ═══")
        st, body = req("GET", f"/api/events/{SLUG}/participantes")
        check("lista oculta → 403", st == 403, f"status={st}")
        check("mensaje claro de lista no disponible", "no está disponible" in json.dumps(body, ensure_ascii=False), f"body={body}")

        st, _ = req("PUT", f"/api/admin/events/{evt_id}", {"showParticipantsList": True}, cookie=ADM)
        st, part = req("GET", f"/api/events/{SLUG}/participantes")
        check("lista reactivada → 200", st == 200, f"status={st}")

        print("═══ E. La vitrina NO gobierna la inscripción real ═══")
        # Vitrina muestra 5 disponibles pero la REAL es 20−2=18: inscribir 2
        # corredores y un tercero → todos aceptados mientras el REAL aguante.
        st, b = req("POST", f"/api/events/{SLUG}/register", register_payload(1, 38901201), cookie=USER)
        check("inscripción real #1 → 201 (vitrina dice 5, real 18)", st == 201, f"status={st} body={b}")
        st, b = req("POST", f"/api/events/{SLUG}/register", register_payload(2, 38901202), cookie=USER)
        check("inscripción real #2 → 201", st == 201, f"status={st} body={b}")
        st, ev = req("GET", f"/api/events/{SLUG}")
        check("quotaTaken REAL creció a 2", ev.get("quotaTaken") == 2, f"got={ev.get('quotaTaken')!r}")
        check("vitrina sigue en 5 (sin tocar)", ev.get("publicSpotsRemaining") == 5, f"got={ev.get('publicSpotsRemaining')!r}")

        print("═══ F. Vaciar los números → el público ve los reales otra vez ═══")
        st, _ = req("PUT", f"/api/admin/events/{evt_id}", {"publicSpotsRemaining": "", "publicSpotsMax": ""}, cookie=ADM)
        row = db_row('SELECT "publicSpotsRemaining" AS rem, "publicSpotsMax" AS mx FROM Event WHERE id=?', (evt_id,))
        check("BD: NULL al vaciar los inputs", row["rem"] is None and row["mx"] is None, f"got={row}")
        st, ev = req("GET", f"/api/events/{SLUG}")
        check("API pública: null = mostrar reales", ev.get("publicSpotsRemaining") is None and ev.get("publicSpotsMax") is None, f"got={ev.get('publicSpotsRemaining')!r}/{ev.get('publicSpotsMax')!r}")

        print("═══ G. Valores inválidos se ignoran sin romper el guardado ═══")
        st, _ = req("PUT", f"/api/admin/events/{evt_id}", {"publicSpotsRemaining": -5, "publicSpotsMax": "abc"}, cookie=ADM)
        check("PUT con valores inválidos → 200 (guardado no se rompe)", st == 200, f"status={st}")
        row = db_row('SELECT "publicSpotsRemaining" AS rem, "publicSpotsMax" AS mx FROM Event WHERE id=?', (evt_id,))
        check("BD conserva los valores anteriores (NULL)", row["rem"] is None and row["mx"] is None, f"got={row}")

        print("═══ H. Panel ?fresh=1 trae la config para el diálogo ═══")
        st, lista = req("GET", "/api/events?fresh=1", cookie=ADM)
        fila = next((e for e in lista if e.get("slug") == SLUG), None) if isinstance(lista, list) else None
        check("fresh=1 lista al evento", fila is not None)
        if fila:
            check("fresh=1 trae showQuotaBar", "showQuotaBar" in fila, f"keys={sorted(k for k in fila if 'uota' in k or 'how' in k)}")
            check("fresh=1 trae showParticipantsList", "showParticipantsList" in fila)
            check("fresh=1 trae publicSpotsRemaining/Max", "publicSpotsRemaining" in fila and "publicSpotsMax" in fila)
            check("fresh=1 quotaTaken real presente", fila.get("quotaTaken") == 2, f"got={fila.get('quotaTaken')!r}")

        print("")
    finally:
        os.killpg(os.getpgid(proc.pid), 15)
        try:
            proc.wait(timeout=15)
        except Exception:
            os.killpg(os.getpgid(proc.pid), 9)

    if FAILED > 0:
        print(f"✗ {FAILED} fallos · {PASSED} OK")
        sys.exit(1)
    print(f"✓ TODO OK — {PASSED} verificaciones E2E cupos al público")


if __name__ == "__main__":
    main()
