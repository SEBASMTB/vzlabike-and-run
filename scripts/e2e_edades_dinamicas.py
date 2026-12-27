#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — EDADES Y CATEGORÍAS 100% DINÁMICAS (enlazadas al panel)
(vzlabikeandrun.com)

Verifica contra servidor real (next start) que el piso de edad del
formulario y del servidor sale de las CATEGORÍAS configuradas en el panel
administrativo — nada de valores quemados:

  A. Carrera INFANTIL (4+): niño de competencia 6 → 201 con SU fila.
  B. Carrera INFANTIL: niño de competencia 3 → 400 con el motivo EXACTO
     «4 años» (antes el piso quemado de 5 rechazaba con mensaje vago).
  C. Carrera INFANTIL: 14 años → 201 con la fila Junior (13-17) — los
     rangos por fila siguen rigiendo la asignación.
  D. Carrera SOLO MAYORES (18+): 16 años → 400 «18 años».
  E. Carrera SOLO MAYORES: 30 años → 201 Adultos (18-59).
  F. LEGADO sin categorías: 4 años → 400 con el piso legado de 5; 30 años
     → 201 (el flujo antiguo sin configuración sigue intacto).
  G. PISO 1 (Bebés 1-3): bebé de competencia 1 → 201 — si el organizador
     configura desde 1 año, el formulario lo acepta (y los textos usan
     «1 año» en singular).
  H. BD: cada 201 guarda category + categoryId real de SU fila.

Uso:  bun scripts/seed-edades-dinamicas.ts
      E2E_BASE=http://localhost:3001 E2E_TOKEN=… python3 scripts/e2e_edades_dinamicas.py
"""
import json
import os
import sqlite3
import sys
import time
import uuid

import urllib.request
import urllib.error

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
DB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "db", "custom.db")
SLUG_INF = "e2e-edades-infantil"
SLUG_MAY = "e2e-edades-mayores"
SLUG_LEG = "e2e-edades-legacy"
SLUG_BEB = "e2e-edades-bebes"
TOKEN = os.environ.get("E2E_TOKEN", "")
USER_COOKIE = f"vbr_user_token={TOKEN}" if TOKEN else ""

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


def http(method, path, payload=None, reintentos=3):
    url = f"{BASE}{path}"
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if USER_COOKIE:
        req.add_header("Cookie", USER_COOKIE)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            return resp.status, json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try:
            body = json.loads(e.read().decode() or "{}")
        except Exception:
            body = {}
        if e.code == 429 and reintentos > 0:
            print("  ..   429 rate limit — esperando ventana (65 s)")
            time.sleep(65)
            return http(method, path, payload, reintentos - 1)
        return e.code, body


def db_row(where, args):
    con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    row = con.execute(where, args).fetchone()
    con.close()
    return dict(row) if row else None


CEDULA_SEQ = [35301001 + i for i in range(20)]
SEQ = 0


def payload(genero, nac, category, **kw):
    global SEQ
    seq = SEQ
    SEQ += 1
    return {
        "firstName": "E2E",
        "lastName": f"Ed{seq}",
        "email": f"e2e-edades-{seq}@vbr-test.local",
        "phone": "+58 412-2223344",
        "idNumber": str(CEDULA_SEQ[seq]),
        "documentType": "CEDULA",
        "gender": genero,
        "dateOfBirth": nac,
        "category": category,
        "team": "",
        "emergencyContact": "Contacto E2E",
        "emergencyPhone": "+58 412-5556677",
        "emergRelation": "Madre/Padre",
        "estado": "Distrito Capital",
        "ciudad": "Caracas",
        "pais": "Venezuela",
        "paymentMethod": "zelle",
        "paymentRef": f"E2EEDDES{uuid.uuid4().hex[:10].upper()}",
        "waiverAccepted": True,
        "reglamentoAccepted": True,
        "registrationType": "self",
        **kw,
    }


def cat_row(event_slug, category_name):
    return db_row(
        "SELECT id, name FROM Category WHERE eventId=(SELECT id FROM Event WHERE slug=?) AND name=?",
        (event_slug, category_name),
    )


def verify_saved(name, event_slug, cedula, category_name):
    row = db_row(
        "SELECT r.id, r.category, r.categoryId, r.gender FROM Registration r WHERE r.eventId=(SELECT id FROM Event WHERE slug=?) AND r.idNumber=?",
        (event_slug, cedula),
    )
    check(f"{name}: inscripción existe en BD", row is not None)
    if not row:
        return
    cat = cat_row(event_slug, category_name)
    check(f"{name}: category = «{category_name}»", row.get("category") == category_name, f"got={row.get('category')!r}")
    check(f"{name}: categoryId enlaza SU fila", cat and row.get("categoryId") == cat.get("id"), f"got={row.get('categoryId')!r}")


def main():
    if not TOKEN:
        print("FAIL: falta E2E_TOKEN (bun scripts/seed-edades-dinamicas.ts)")
        sys.exit(1)

    print("═══ A-B. CARRERA INFANTIL (4-12) — piso dinámico desde el panel ═══")
    # A. Niño de competencia 6 (nac. 2021, evento 2027): ANTES el piso quemado
    #    de 5 no afectaba (6≥5), pero ahora su fecha cae DENTRO del rango
    #    configurado → 201 con su fila real.
    st, body = http("POST", f"/api/events/{SLUG_INF}/register", payload("M", "20/07/2021", "Infantil (4-12)"))
    check("niño de competencia 6 en carrera infantil (4+) → 201", st == 201, f"status={st} body={body}")
    verify_saved("A", SLUG_INF, CEDULA_SEQ[0], "Infantil (4-12)")

    # B. Niño de competencia 3 (nac. 2024) → 400 con el motivo EXACTO «4 años»
    #    (el piso sale de la categoría configurada, no de un valor quemado).
    st, body = http("POST", f"/api/events/{SLUG_INF}/register", payload("F", "10/04/2024", "Infantil (4-12)"))
    check("niña de competencia 3 → 400", st == 400, f"status={st} body={body}")
    check("niña de competencia 3 → motivo cita «4 años»", "4 años" in json.dumps(body, ensure_ascii=False), f"body={body}")

    print("═══ C. Rangos por fila: 14 años → fila Junior (13-17) ═══")
    st, body = http("POST", f"/api/events/{SLUG_INF}/register", payload("M", "03/09/2013", "Junior (13-17)"))
    check("adolescente de competencia 14 → 201", st == 201, f"status={st} body={body}")
    verify_saved("C", SLUG_INF, CEDULA_SEQ[2], "Junior (13-17)")

    print("═══ D-E. CARRERA SOLO MAYORES (18+) — el panel decide el piso ═══")
    st, body = http("POST", f"/api/events/{SLUG_MAY}/register", payload("M", "15/06/2011", "Adultos (18-59)"))
    check("16 años en carrera 18+ → 400", st == 400, f"status={st} body={body}")
    check("16 años en carrera 18+ → motivo cita «18 años»", "18 años" in json.dumps(body, ensure_ascii=False), f"body={body}")

    st, body = http("POST", f"/api/events/{SLUG_MAY}/register", payload("F", "15/05/1997", "Adultos (18-59)"))
    check("30 años en carrera 18+ → 201", st == 201, f"status={st} body={body}")
    verify_saved("E", SLUG_MAY, CEDULA_SEQ[4], "Adultos (18-59)")

    print("═══ F. LEGADO sin categorías — piso legado de 5 sin tocar código ═══")
    st, body = http("POST", f"/api/events/{SLUG_LEG}/register", payload("M", "05/02/2023", "General"))
    check("4 años en evento sin categorías → 400 (piso legado 5)", st == 400, f"status={st} body={body}")
    check("4 años → motivo cita «5 años»", "5 años" in json.dumps(body, ensure_ascii=False), f"body={body}")

    st, body = http("POST", f"/api/events/{SLUG_LEG}/register", payload("M", "15/05/1997", "General"))
    check("30 años en evento sin categorías → 201 (flujo legado intacto)", st == 201, f"status={st} body={body}")

    print("═══ G. PISO 1 (Bebés 1-3) — «1 año» singular y bebé aceptado ═══")
    # Nac. 15/03/2026 (pasada): ageToday 0, competencia calendar_year 2027−2026=1
    st, body = http("POST", f"/api/events/{SLUG_BEB}/register", payload("F", "15/03/2026", "Bebés (1-3)"))
    check("bebé de competencia 1 en carrera piso 1 → 201", st == 201, f"status={st} body={body}")
    verify_saved("G", SLUG_BEB, CEDULA_SEQ[7], "Bebés (1-3)")

    print("═══ H. BD — snapshots de waiver y género intactos ═══")
    row = db_row(
        "SELECT r.gender, r.waiverAccepted, r.reglamentoVersion FROM Registration r WHERE r.eventId=(SELECT id FROM Event WHERE slug=?) AND r.idNumber=?",
        (SLUG_INF, CEDULA_SEQ[0]),
    )
    check("género M guardado (A)", row and row.get("gender") == "M", f"got={row and row.get('gender')}")
    check("waiver + reglamento con versión (A)", row and bool(row.get("waiverAccepted")) and (row.get("reglamentoVersion") or "") != "", f"got={row}")

    print("")
    if FAILED > 0:
        print(f"✗ {FAILED} fallos · {PASSED} OK")
        sys.exit(1)
    print(f"✓ TODO OK — {PASSED} verificaciones E2E edades dinámicas")


if __name__ == "__main__":
    main()
