#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — VITRINA DE CUPOS EN LA LISTA DE INSCRITOS (regla global)
(vzlabikeandrun.com)

Regla obligatoria del organizador: la tarjeta «Cupos libres» del hero y el
recuadro inferior de la lista de inscritos (el bloque que muestra
«Quedan N cupos disponibles para este evento») deben leer el MISMO estado y
el MISMO valor configurado en el admin que la tarjeta principal del evento
— o esconderse si el organizador apaga el contador (showQuotaBar = 0).

Verifica contra servidor real (next start) que la API pública
/api/events/[slug]/participantes expone:
  A. Defaults retrocompatibles: showQuotaBar=true y cupos REALES
     (publicSpotsRemaining/Max NULL) para cualquier evento existente.
  B. Números «de vitrina» del admin (5 de 1400) servidos a la lista de
     inscritos — el MISMO número que la tarjeta del evento.
  C. El conteo REAL queda INTACTO (quotaTaken/maxParticipants) y la vitrina
     NO gobierna la inscripción real.
  D. Apagar el contador (showQuotaBar=false) se refleja en la lista de
     inscritos (el cliente esconde «Cupos libres» y «Quedan N cupos…»).
  E. Vaciar los números de vitrina vuelve a exponer los reales.
  F. La lista en sí sigue gobernada por SU interruptor independiente
     (showParticipantsList → 403 / 200), sin alterar la config de cupos.

Uso:  python3 scripts/e2e_inscritos_vitrina.py   (arranca next start él solo;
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
BASE = os.environ.get("E2E_BASE", "http://localhost:3021")
PORT = 3021
DB = os.path.join(PROJECT, "db", "custom.db")
SLUG = "e2e-cupos-publico"  # mismo seed que e2e_cupos_publico (evento LEGADO, real máx 20)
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
        "lastName": f"Vit{seq}",
        "email": f"e2e-vitrina-{seq}@vbr-test.local",
        "phone": "+58 412-7778899",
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
        "paymentRef": f"E2EVIT{seq}{int(time.time())%100000}",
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

        print("═══ A. Defaults retrocompatibles: lista ve los REALES ═══")
        st, b1 = req("POST", f"/api/events/{SLUG}/register", register_payload(1, 38901301), cookie=USER)
        check("inscripción real #1 → 201", st == 201, f"status={st} body={b1}")
        st, b2 = req("POST", f"/api/events/{SLUG}/register", register_payload(2, 38901302), cookie=USER)
        check("inscripción real #2 → 201", st == 201, f"status={st} body={b2}")

        st, part = req("GET", f"/api/events/{SLUG}/participantes")
        check("lista de inscritos → 200", st == 200, f"status={st}")
        stats = part.get("stats", {}) if isinstance(part, dict) else {}
        check("showQuotaBar=true por defecto (contador encendido)", part.get("showQuotaBar") is True, f"got={part.get('showQuotaBar')!r}")
        check("cupos REALES: 20 máx − 2 inscritos = 18", stats.get("cupos") == 18, f"got={stats.get('cupos')!r}")
        check("cuposMax real = 20", stats.get("cuposMax") == 20, f"got={stats.get('cuposMax')!r}")
        check("total publicado = 2 (lista intacta)", stats.get("total") == 2, f"got={stats.get('total')!r}")
        st, ev = req("GET", f"/api/events/{SLUG}")
        check("REAL intacto: quotaTaken=2 / maxParticipants=20", ev.get("quotaTaken") == 2 and ev.get("maxParticipants") == 20, f"got={ev.get('quotaTaken')!r}/{ev.get('maxParticipants')!r}")

        print("═══ B. Vitrina del admin (5 de 1400) servida a la lista ═══")
        evt_id = db_row("SELECT id FROM Event WHERE slug=?", (SLUG,))["id"]
        st, _ = req(
            "PUT", f"/api/admin/events/{evt_id}",
            {"publicSpotsRemaining": 5, "publicSpotsMax": 1400},
            cookie=ADM,
        )
        check("PUT admin vitrina 5/1400 → 200", st == 200, f"status={st}")
        st, part = req("GET", f"/api/events/{SLUG}/participantes")
        stats = part.get("stats", {}) if isinstance(part, dict) else {}
        check("lista de inscritos lee el MISMO valor: cupos=5", stats.get("cupos") == 5, f"got={stats.get('cupos')!r}")
        check("lista de inscritos lee el MISMO tope: cuposMax=1400", stats.get("cuposMax") == 1400, f"got={stats.get('cuposMax')!r}")
        check("contador sigue encendido", part.get("showQuotaBar") is True, f"got={part.get('showQuotaBar')!r}")
        check("REAL intacto: quotaTaken sigue 2", (req("GET", f"/api/events/{SLUG}")[1] or {}).get("quotaTaken") == 2)

        print("═══ C. La vitrina de la lista NO gobierna la inscripción real ═══")
        # La lista muestra «5 cupos» pero el REAL tiene 17 libres → acepta.
        st, b3 = req("POST", f"/api/events/{SLUG}/register", register_payload(3, 38901303), cookie=USER)
        check("inscripción #3 → 201 (vitrina dice 5, real 17)", st == 201, f"status={st} body={b3}")
        st, ev = req("GET", f"/api/events/{SLUG}")
        check("quotaTaken REAL creció a 3", ev.get("quotaTaken") == 3, f"got={ev.get('quotaTaken')!r}")
        st, part = req("GET", f"/api/events/{SLUG}/participantes")
        check("vitrina de la lista sigue en 5 (no se recalcula sola)", (part.get("stats") or {}).get("cupos") == 5, f"got={(part.get('stats') or {}).get('cupos')!r}")

        print("═══ D. Apagar el contador → la lista lo refleja ═══")
        st, _ = req("PUT", f"/api/admin/events/{evt_id}", {"showQuotaBar": False}, cookie=ADM)
        check("PUT showQuotaBar=false → 200", st == 200, f"status={st}")
        st, part = req("GET", f"/api/events/{SLUG}/participantes")
        check("lista de inscritos recibe showQuotaBar=false (esconde «Cupos libres» y «Quedan N…»)", part.get("showQuotaBar") is False, f"got={part.get('showQuotaBar')!r}")
        check("la lista en sí sigue visible → 200", st == 200, f"status={st}")
        st, _ = req("PUT", f"/api/admin/events/{evt_id}", {"showQuotaBar": True}, cookie=ADM)
        st, part = req("GET", f"/api/events/{SLUG}/participantes")
        check("contador reencendido → showQuotaBar=true", part.get("showQuotaBar") is True, f"got={part.get('showQuotaBar')!r}")

        print("═══ E. Vaciar la vitrina → el público ve los reales otra vez ═══")
        st, _ = req("PUT", f"/api/admin/events/{evt_id}", {"publicSpotsRemaining": "", "publicSpotsMax": ""}, cookie=ADM)
        st, part = req("GET", f"/api/events/{SLUG}/participantes")
        stats = part.get("stats", {}) if isinstance(part, dict) else {}
        check("cupos vuelven a los REALES: 20 − 3 = 17", stats.get("cupos") == 17, f"got={stats.get('cupos')!r}")
        check("cuposMax vuelve al REAL: 20", stats.get("cuposMax") == 20, f"got={stats.get('cuposMax')!r}")

        print("═══ F. La lista obedece SU interruptor independiente ═══")
        st, _ = req("PUT", f"/api/admin/events/{evt_id}", {"showParticipantsList": False}, cookie=ADM)
        st, body = req("GET", f"/api/events/{SLUG}/participantes")
        check("lista oculta → 403", st == 403, f"status={st}")
        check("mensaje claro de lista no disponible", "no está disponible" in json.dumps(body, ensure_ascii=False), f"body={body}")
        # La config de cupos NO se altera al togglear la lista.
        row = db_row(
            'SELECT "showQuotaBar" AS bar, "publicSpotsRemaining" AS rem, "publicSpotsMax" AS mx FROM Event WHERE id=?',
            (evt_id,),
        )
        check("config de cupos intacta mientras la lista se oculta", row["bar"] == 1 and row["rem"] is None and row["mx"] is None, f"got={row}")
        st, _ = req("PUT", f"/api/admin/events/{evt_id}", {"showParticipantsList": True}, cookie=ADM)
        st, part = req("GET", f"/api/events/{SLUG}/participantes")
        check("lista reactivada → 200", st == 200, f"status={st}")
        check("showQuotaBar sigue true tras restaurar", part.get("showQuotaBar") is True, f"got={part.get('showQuotaBar')!r}")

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
    print(f"✓ TODO OK — {PASSED} verificaciones E2E vitrina en lista de inscritos")


if __name__ == "__main__":
    main()
