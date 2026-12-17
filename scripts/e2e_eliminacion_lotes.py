#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E: ELIMINACIÓN POR LOTES de inscripciones (panel admin) contra next start real.

Verifica contra db/custom.db (se restaura con git checkout al final):
  A. GET /api/admin/registrations/bulk?eventId=… — conteos por estado
     (PENDING/APPROVED/REJECTED/ALL) exactos para el diálogo del panel.
  B. delete-scope — seguridad:
     sin sesión → 401; estado inválido → 400; sin eventId → 400;
     evento inexistente → 404; expectedCount que no coincide → 409 y NO
     borra nada (aborta atómicamente).
  C. delete-scope — borrado real por lote:
     Pendientes → borra SOLO esas filas; los dorsales de las Aprobadas
     quedan intactos (bib-summary sin fantasmas); Rechazadas y Todas igual;
     el evento sobrevive y las inscripciones de OTROS eventos jamás se
     tocan; lote vacío → deleted 0 (idempotente).
  D. Regresión sin cambios: bulk delete por ids, borrado individual,
     bulk reject (motivo) y bulk approve siguen funcionando igual.
Limpieza: git checkout -- db/custom.db (patrón de validación de este repo).
"""
import json
import os
import signal
import subprocess
import time

import requests

PORT = 4131
BASE = f"http://localhost:{PORT}"
PROJECT = "/home/z/my-project"
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"

PASS, FAIL = [], []


def check(name, cond, detail=""):
    (PASS if cond else FAIL).append(name)
    print(f"  [{'OK' if cond else 'FALLO'}] {name}" + (f" — {detail}" if detail and not cond else ""))


def wait_ready(timeout=60):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            r = requests.get(f"{BASE}/api/health", timeout=3)
            if r.status_code == 200:
                return True
        except Exception:
            pass
        time.sleep(0.7)
    return False


ADMIN_COOKIE = ""  # admin_token=… — se rellena tras el login


def admin_get(path, timeout=15):
    return requests.get(f"{BASE}{path}", headers={"Cookie": ADMIN_COOKIE}, timeout=timeout)


def admin_post(path, payload=None, timeout=30):
    return requests.post(f"{BASE}{path}", json=payload or {},
                         headers={"Cookie": ADMIN_COOKIE, "Content-Type": "application/json"},
                         timeout=timeout)


def admin_patch(path, payload=None, timeout=15):
    return requests.patch(f"{BASE}{path}", json=payload or {},
                          headers={"Cookie": ADMIN_COOKIE, "Content-Type": "application/json"},
                          timeout=timeout)


def admin_delete(path, timeout=15):
    return requests.delete(f"{BASE}{path}", headers={"Cookie": ADMIN_COOKIE}, timeout=timeout)


def login():
    """Login admin: la cookie del panel es `secure` y Python no la envía por
    HTTP puro — se extrae del Set-Cookie y se manda a mano."""
    global ADMIN_COOKIE
    r = requests.post(f"{BASE}/api/admin/auth", json={"password": ADMIN_PASSWORD}, timeout=10)
    assert r.status_code == 200, f"login falló: {r.status_code} {r.text[:150]}"
    raw = r.headers.get("Set-Cookie", "")
    token = raw.split("admin_token=")[1].split(";")[0]
    ADMIN_COOKIE = f"admin_token={token}"


def start_server():
    env = dict(os.environ)
    proc = subprocess.Popen(
        ["npx", "next", "start", "-p", str(PORT)],
        cwd=PROJECT,
        env=env,
        stdout=open("/tmp/e2e_lotes_server.log", "ab"),
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    assert wait_ready(), "El servidor no arrancó a tiempo"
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


def quick_reg(event_id, n):
    """Inscripción rápida (nace APPROVED con dorsal + caja)."""
    r = admin_post("/api/admin/registrations/quick", {
        "eventId": event_id,
        "firstName": f"Lote{n}",
        "lastName": "E2E",
        "idNumber": f"E2E-LOTE-{n}",
        "gender": "M" if n % 2 else "F",
        "phone": "0412-0000000",
    })
    assert r.status_code in (200, 201), f"quick {n} falló: {r.status_code} {r.text[:200]}"
    return r.json()


def bulk_counts(event_id):
    r = admin_get(f"/api/admin/registrations/bulk?eventId={event_id}")
    assert r.status_code == 200, f"conteos falló: {r.status_code} {r.text[:200]}"
    return r.json()["counts"]


def bib_summary(event_id):
    r = admin_get(f"/api/admin/events/{event_id}/bib-summary")
    assert r.status_code == 200, f"bib-summary falló: {r.status_code} {r.text[:200]}"
    return r.json()


def delete_scope(event_id, status, expected=None, extra=None):
    payload = {"action": "delete-scope", "eventId": event_id, "status": status}
    if expected is not None:
        payload["expectedCount"] = expected
    if extra:
        payload.update(extra)
    return admin_post("/api/admin/registrations/bulk", payload)


def list_ids(event_id, status=None):
    params = [f"eventId={event_id}", "limit=100"]
    if status:
        params.append(f"status={status}")
    r = admin_get(f"/api/admin/registrations?{'&'.join(params)}")
    assert r.status_code == 200, f"listado falló: {r.status_code} {r.text[:200]}"
    return [row["id"] for row in r.json()["registrations"]]


def main():
    # La BD de trabajo es db/custom.db (el .env manda con `next start`):
    # parte del estado del repo y se RESTAURA con git checkout al final.
    subprocess.run(["git", "checkout", "--", "db/custom.db"], cwd=PROJECT)

    print("— FASE A: servidor arriba + evento con inscripciones en 3 estados —")
    proc = start_server()
    try:
        login()

        # ── Evento A (lote a probar) y evento B (aislamiento) ──
        r = admin_post("/api/events", {
            "title": "E2E LOTES EVENTO A",
            "slug": "e2e-lotes-a",
            "date": "2027-06-15",
            "location": "Valencia, Venezuela",
            "distance": "10K",
            "category": "running",
            "sportType": "running",
            "price": 10,
            "currency": "USD",
            "maxParticipants": 500,
            "published": True,
            "status": "upcoming",
            "bibBoxSize": 100,
            "paymentMethodsEnabled": json.dumps(["movil"]),
        })
        assert r.status_code == 201, f"evento A falló: {r.status_code} {r.text[:200]}"
        ev_a = r.json()["id"]

        r = admin_post("/api/events", {
            "title": "E2E LOTES EVENTO B",
            "slug": "e2e-lotes-b",
            "date": "2027-07-15",
            "location": "Mérida, Venezuela",
            "distance": "5K",
            "category": "running",
            "sportType": "running",
            "price": 5,
            "currency": "USD",
            "maxParticipants": 200,
            "published": True,
            "status": "upcoming",
            "bibBoxSize": 100,
            "paymentMethodsEnabled": json.dumps(["movil"]),
        })
        assert r.status_code == 201, f"evento B falló: {r.status_code} {r.text[:200]}"
        ev_b = r.json()["id"]

        # Evento A: 5 inscripciones nacen APROBADAS con dorsal; luego 2 →
        # PENDING (libera dorsal) y 1 → REJECTED (con motivo). Queda:
        # 2 Aprobadas con dorsal, 2 Pendientes, 1 Rechazada.
        regs_a = [quick_reg(ev_a, i) for i in range(1, 6)]
        bibs_aprobadas = sorted(
            reg["bibNumber"] for reg in regs_a if reg["bibNumber"] is not None
        )
        check("5 inscripciones rápidas nacen aprobadas con dorsal", len(bibs_aprobadas) == 5, str(bibs_aprobadas))

        pend1 = admin_patch(f"/api/admin/registrations/{regs_a[0]['id']}", {"status": "PENDING"})
        pend2 = admin_patch(f"/api/admin/registrations/{regs_a[1]['id']}", {"status": "PENDING"})
        rej1 = admin_patch(f"/api/admin/registrations/{regs_a[2]['id']}",
                           {"status": "REJECTED", "rejectReason": "E2E lote rechazadas"})
        check("2 → PENDING y 1 → REJECTED (PATCH individual intacto)",
              pend1.status_code == 200 and pend2.status_code == 200 and rej1.status_code == 200)

        # Evento B: 1 inscripción (debe sobrevivir a TODOS los lotes de A)
        reg_b = quick_reg(ev_b, 90)

        print("— FASE B: conteos por estado (GET bulk) —")
        counts = bulk_counts(ev_a)
        check("PENDING=2 en evento A", counts.get("PENDING") == 2, json.dumps(counts))
        check("APPROVED=2 en evento A", counts.get("APPROVED") == 2, json.dumps(counts))
        check("REJECTED=1 en evento A", counts.get("REJECTED") == 1, json.dumps(counts))
        check("ALL=5 en evento A", counts.get("ALL") == 5, json.dumps(counts))

        r = admin_get("/api/admin/registrations/bulk")
        check("GET conteos sin eventId → 400", r.status_code == 400, str(r.status_code))
        r = admin_get("/api/admin/registrations/bulk?eventId=no-existe-xyz")
        check("GET conteos de evento inexistente → 404", r.status_code == 404, str(r.status_code))
        r = requests.get(f"{BASE}/api/admin/registrations/bulk?eventId={ev_a}", timeout=10)
        check("GET conteos SIN sesión → 401", r.status_code == 401, str(r.status_code))

        print("— FASE C: delete-scope — seguridad —")
        r = requests.post(f"{BASE}/api/admin/registrations/bulk",
                          json={"action": "delete-scope", "eventId": ev_a, "status": "PENDING"},
                          timeout=10)
        check("delete-scope SIN sesión → 401", r.status_code == 401, str(r.status_code))
        r = delete_scope(ev_a, "BORRADOR")
        check("delete-scope estado inválido → 400", r.status_code == 400, str(r.status_code))
        r = delete_scope("", "PENDING")
        check("delete-scope sin eventId → 400", r.status_code == 400, str(r.status_code))
        r = delete_scope("evento-fantasma-e2e", "PENDING")
        check("delete-scope evento inexistente → 404", r.status_code == 404, str(r.status_code))
        r = delete_scope(ev_a, "PENDING", expected=99)
        check("expectedCount que NO coincide → 409", r.status_code == 409, str(r.status_code))
        check("409 reporta el conteo real (currentCount)",
              r.json().get("currentCount") == 2, r.text[:150])
        check("409 NO borra nada (ALL sigue en 5)", bulk_counts(ev_a).get("ALL") == 5)

        print("— FASE D: delete-scope — borrado real por lote —")
        # 1) PENDIENTES: borra solo las 2 pendientes; las aprobadas conservan dorsal
        r = delete_scope(ev_a, "PENDING", expected=2)
        check("Lote Pendientes → deleted=2", r.status_code == 200 and r.json().get("deleted") == 2, r.text[:150])
        counts = bulk_counts(ev_a)
        check("Tras el lote: PENDING=0", counts.get("PENDING") == 0, json.dumps(counts))
        check("Tras el lote: APPROVED=2 intactas", counts.get("APPROVED") == 2, json.dumps(counts))
        check("Tras el lote: REJECTED=1 intacta", counts.get("REJECTED") == 1, json.dumps(counts))
        sum1 = bib_summary(ev_a)
        # Las dos filas que quedaron APROBADAS son regs_a[3] y regs_a[4]:
        # sus dorsales deben seguir en el mapa intactos
        bibs_esperadas = sorted(
            reg["bibNumber"] for reg in regs_a[3:] if reg["bibNumber"] is not None
        )
        check("Dorsales de las Aprobadas intactos en el mapa",
              sorted(sum1.get("taken") or []) == bibs_esperadas,
              f"taken={sum1.get('taken')} esperadas={bibs_esperadas}")
        check("Sin dorsales reservados fantasma", not (sum1.get("reserved") or []), str(sum1.get("reserved")))

        # 2) RECHAZADAS
        r = delete_scope(ev_a, "REJECTED", expected=1)
        check("Lote Rechazadas → deleted=1", r.status_code == 200 and r.json().get("deleted") == 1, r.text[:150])
        check("Tras el lote: REJECTED=0", bulk_counts(ev_a).get("REJECTED") == 0)

        # 3) APROBADAS: dorsales liberados (números vuelven al lote)
        r = delete_scope(ev_a, "APPROVED", expected=2)
        check("Lote Aprobadas → deleted=2", r.status_code == 200 and r.json().get("deleted") == 2, r.text[:150])
        sum2 = bib_summary(ev_a)
        check("Mapa de dorsales SIN fantasmas tras borrar aprobadas",
              not (sum2.get("taken") or []) and not (sum2.get("reserved") or []),
              f"taken={sum2.get('taken')} reserved={sum2.get('reserved')}")
        check("Evento A sigue vivo (GET admin)", admin_get(f"/api/admin/events/{ev_a}").status_code == 200)

        # 4) Lote vacío → 0 borradas (idempotente, sin error)
        r = delete_scope(ev_a, "ALL", expected=0)
        check("Lote vacío → deleted=0 sin error", r.status_code == 200 and r.json().get("deleted") == 0, r.text[:150])

        print("— FASE E: aislamiento — otros eventos jamás se tocan —")
        r = delete_scope(ev_a, "ALL", expected=0)
        check("Lote Todas del evento A vacío no toca nada", r.status_code == 200 and r.json().get("deleted") == 0)
        check("Inscripción del evento B intacta", list_ids(ev_b) == [reg_b["id"]])
        # El expectedCount de A no cruza al conteo de B: borrar "Todas" en A
        # con 0 no altera la inscripción de B
        r = delete_scope(ev_b, "ALL", expected=1)
        check("Lote Todas del evento B → deleted=1 (solo su lote)",
              r.status_code == 200 and r.json().get("deleted") == 1, r.text[:150])
        check("Evento B sin inscripciones", list_ids(ev_b) == [])
        check("Evento B sigue vivo", admin_get(f"/api/admin/events/{ev_b}").status_code == 200)
        check("Evento A nunca fue tocado por el lote de B", bulk_counts(ev_a).get("ALL") == 0)

        print("— FASE F: regresión — acciones masivas e individuales SIN cambios —")
        # Re-sembrar 2 inscripciones para las regresiones
        r1 = quick_reg(ev_a, 91)
        r2 = quick_reg(ev_a, 92)
        # bulk delete por ids (la ruta usada por la barra de selección)
        r = admin_post("/api/admin/registrations/bulk",
                       {"action": "delete", "ids": [r1["id"]]})
        check("bulk delete por ids sigue funcionando",
              r.status_code == 200 and r.json().get("ok") == 1, r.text[:150])
        check("La no seleccionada sobrevive", list_ids(ev_a) == [r2["id"]])
        # rechazo masivo con motivo + re-aprobación (flujos del panel)
        r = admin_post("/api/admin/registrations/bulk",
                       {"action": "reject", "ids": [r2["id"]], "reason": "E2E regresión rechazo"})
        check("bulk reject con motivo sigue funcionando",
              r.status_code == 200 and r.json().get("ok") == 1, r.text[:150])
        r = admin_post("/api/admin/registrations/bulk",
                       {"action": "approve", "ids": [r2["id"]]})
        check("bulk approve sigue funcionando",
              r.status_code == 200 and len(r.json().get("approved") or []) == 1, r.text[:150])
        # borrado individual
        r = admin_delete(f"/api/admin/registrations/{r2['id']}")
        check("DELETE individual sigue funcionando", r.status_code == 200, r.text[:150])
        check("Evento A quedó vacío tras la regresión", list_ids(ev_a) == [])

        # Conteos del evento B tras todo: 0 en todos los lotes
        counts_b = bulk_counts(ev_b)
        check("Conteos de B en cero al cerrar",
              counts_b.get("ALL") == 0 and counts_b.get("PENDING") == 0,
              json.dumps(counts_b))
    finally:
        stop_server(proc)

    # ── Limpieza: la BD vuelve al estado commiteado (0 filas residuales) ──
    subprocess.run(["git", "checkout", "--", "db/custom.db"], cwd=PROJECT)

    print(f"\n{'='*60}")
    print(f"RESULTADO: {len(PASS)} OK / {len(FAIL)} FALLOS")
    if FAIL:
        print("FALLOS:")
        for name in FAIL:
            print(f"  - {name}")
        raise SystemExit(1)
    print("TODO OK")


if __name__ == "__main__":
    main()
