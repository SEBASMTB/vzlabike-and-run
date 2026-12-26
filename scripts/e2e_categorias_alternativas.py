#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — CATEGORÍAS ALTERNATIVAS MTB/CICLISMO
(La Ruta de la Campaña Admirable · vzlabikeandrun.com)

Verifica contra servidor real (next start) que el flujo de inscripciones
acepta las ALTERNATIVAS compatibles sin romper la categoría por edad:

  A. Varón 30 (ageCalcMode calendar_year, evento 2027) — categoría por edad
     «Máster A Varones (30-39)» → 201, guardada con su categoryId (base intacta).
  B. El MISMO varón elige alternativas y se guardan por el MISMO campo:
     Recreativo (25+) / 100 Kilos / E-Bike / Organismos de Seguridad → 201
     con categoryId de SU fila (BD/Turso y cronometraje sin cambios).
  C. REGLAS — varón 24 con Recreativo → 400 «desde los 25».
  D. REGLAS — DAMA: E-Bike → 400 «solo está disponible en masculino»
     (regla clave: sin E-bike en femenino); Recreativo → 400;
     100 Kilos → 400; Organismos de Seguridad → 201 (cualquier rango);
     Sport Damas (15-29) → 201 (base por edad intacta).
  E. Varón con categoría de damas → 400 (validación genérica intacta).
  F. RUNNING (regresión): registro normal → 201 sin cambios.
  G. BD: cada inscripción 201 guarda category (texto) + categoryId real de
     la fila esperada + género/fecha intactos + reglamento/waiver snapshot.

Uso:  bun scripts/seed-categorias-alternativas.ts
      E2E_BASE=http://localhost:3001 python3 scripts/e2e_categorias_alternativas.py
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
SLUG_MTB = "e2e-categorias-alternativas"
SLUG_RUN = "e2e-categorias-alt-running"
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
        # Rate limit 5/min por IP con ventana alineada al reloj: un 429
        # espera a la ventana siguiente y reintenta (mismo patrón de las
        # demás suites E2E — determinista sin importar dónde cae el bucket).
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


def db_all(where, args=()):
    con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    con.row_factory = sqlite3.Row
    rows = con.execute(where, args).fetchall()
    con.close()
    return [dict(r) for r in rows]


CEDULA_SEQ = [35291001 + i for i in range(30)]


def payload_mtb(seq, genero, nac, category, **kw):
    return {
        "firstName": "E2E",
        "lastName": f"Alt{seq}",
        "email": f"e2e-catalt-{seq}@vbr-test.local",
        "phone": "+58 412-1112233",
        "idNumber": str(CEDULA_SEQ[seq]),
        "documentType": "CEDULA",
        "gender": genero,
        "dateOfBirth": nac,
        "category": category,
        "team": "",
        "emergencyContact": "Contacto E2E",
        "emergencyPhone": "+58 412-4445566",
        "emergRelation": "Hermano/a",
        "estado": "Distrito Capital",
        "ciudad": "Caracas",
        "pais": "Venezuela",
        "paymentMethod": "zelle",
        "paymentRef": f"E2ECATALT{uuid.uuid4().hex[:10].upper()}",
        "waiverAccepted": True,
        "reglamentoAccepted": True,
        "registrationType": "self",
        **kw,
    }


def expected_cat_row(category_name):
    return db_row(
        "SELECT id, name, bibStart, bibEnd FROM Category WHERE eventId=(SELECT id FROM Event WHERE slug=?) AND name=?",
        (SLUG_MTB, category_name),
    )


def verify_saved(name, cedula, category_name):
    """La inscripción guarda category=nombre y categoryId = SU fila real."""
    row = db_row(
        "SELECT r.id, r.category, r.categoryId, r.gender, r.firstName, r.lastName FROM Registration r WHERE r.eventId=(SELECT id FROM Event WHERE slug=?) AND r.idNumber=?",
        (SLUG_MTB, cedula),
    )
    check(f"{name}: inscripción existe en BD", row is not None)
    if not row:
        return None
    cat = expected_cat_row(category_name)
    check(f"{name}: category = «{category_name}»", row.get("category") == category_name, f"got={row.get('category')!r}")
    check(f"{name}: categoryId enlaza SU fila", cat and row.get("categoryId") == cat.get("id"), f"got={row.get('categoryId')!r} want={cat and cat.get('id')!r}")
    return row


def main():
    if not TOKEN:
        print("FAIL: falta E2E_TOKEN (bun scripts/seed-categorias-alternativas.ts)")
        sys.exit(1)

    print("═══ A. Varón 30 — categoría por edad (base intacta) ═══")
    st, body = http("POST", f"/api/events/{SLUG_MTB}/register", payload_mtb(0, "M", "15/05/1997", "Máster A Varones (30-39)"))
    check("varón 30 con su categoría por edad → 201", st == 201, f"status={st} body={body}")
    verify_saved("A", CEDULA_SEQ[0], "Máster A Varones (30-39)")

    print("═══ B. Varón 30 — ALTERNATIVAS elegibles (mismo campo categoryId) ═══")
    for seq, catname in [(1, "Recreativo (25+)"), (2, "100 Kilos (Libre)"), (3, "E-Bike (Libre)"), (4, "Organismos de Seguridad del Estado (Libre)")]:
        st, body = http("POST", f"/api/events/{SLUG_MTB}/register", payload_mtb(seq, "M", "15/05/1997", catname))
        check(f"varón 30 elige «{catname}» → 201", st == 201, f"status={st} body={body}")
        verify_saved(f"B·{catname}", CEDULA_SEQ[seq], catname)

    print("═══ C. REGLA Recreativo: solo desde 25 años ═══")
    st, body = http("POST", f"/api/events/{SLUG_MTB}/register", payload_mtb(5, "M", "20/08/2003", "Recreativo (25+)"))
    check("varón 24 + Recreativo → 400", st == 400, f"status={st} body={body}")
    check("varón 24 + Recreativo → motivo «25»", "25" in json.dumps(body, ensure_ascii=False), f"body={body}")

    print("═══ D. REGLAS DAMA: sin E-bike / Recreativo / 100 kg · SÍ seguridad y base ═══")
    st, body = http("POST", f"/api/events/{SLUG_MTB}/register", payload_mtb(6, "F", "10/03/1999", "E-Bike (Libre)"))
    check("dama 28 + E-Bike → 400", st == 400, f"status={st} body={body}")
    check("dama 28 + E-Bike → motivo «masculino»", "masculino" in json.dumps(body, ensure_ascii=False), f"body={body}")

    st, body = http("POST", f"/api/events/{SLUG_MTB}/register", payload_mtb(7, "F", "10/03/1999", "Recreativo (25+)"))
    check("dama 28 + Recreativo → 400", st == 400, f"status={st} body={body}")

    st, body = http("POST", f"/api/events/{SLUG_MTB}/register", payload_mtb(8, "F", "10/03/1999", "100 Kilos (Libre)"))
    check("dama 28 + 100 Kilos → 400", st == 400, f"status={st} body={body}")

    st, body = http("POST", f"/api/events/{SLUG_MTB}/register", payload_mtb(9, "F", "10/03/1999", "Organismos de Seguridad del Estado (Libre)"))
    check("dama 28 + Organismos de Seguridad → 201", st == 201, f"status={st} body={body}")
    verify_saved("D·seguridad", CEDULA_SEQ[9], "Organismos de Seguridad del Estado (Libre)")

    st, body = http("POST", f"/api/events/{SLUG_MTB}/register", payload_mtb(10, "F", "10/03/1999", "Sport Damas (15-29)"))
    check("dama 28 + Sport Damas (base por edad) → 201", st == 201, f"status={st} body={body}")
    verify_saved("D·base", CEDULA_SEQ[10], "Sport Damas (15-29)")

    st, body = http("POST", f"/api/events/{SLUG_MTB}/register", payload_mtb(11, "F", "05/11/1987", "Máster Damas (40+)"))
    check("dama 42 (nac. 1987 → 40 años en 2027) + Máster Damas (40+) → 201", st == 201, f"status={st} body={body}")

    print("═══ E. Varón con categoría de DAMAS → 400 (validación genérica intacta) ═══")
    st, body = http("POST", f"/api/events/{SLUG_MTB}/register", payload_mtb(12, "M", "15/05/1997", "Sport Damas (15-29)"))
    check("varón 30 + Sport Damas → 400", st == 400, f"status={st} body={body}")

    print("═══ F. RUNNING — regresión (sin alternativas, flujo intacto) ═══")
    st, body = http("POST", f"/api/events/{SLUG_RUN}/register", payload_mtb(13, "M", "15/05/2000", "Libre Varones (20-29)"))
    check("running: varón 27 (nac. 2000 → 2027) + Libre Varones → 201", st == 201, f"status={st} body={body}")
    row = db_row(
        "SELECT r.category, r.categoryId FROM Registration r WHERE r.eventId=(SELECT id FROM Event WHERE slug=?) AND r.idNumber=?",
        (SLUG_RUN, CEDULA_SEQ[13]),
    )
    check("running: categoría guardada", row and row.get("category") == "Libre Varones (20-29)", f"got={row}")

    print("═══ G. BD — snapshots de waiver y género intactos ═══")
    row = db_row(
        "SELECT r.gender, r.firstName, r.lastName, r.waiverAccepted, r.reglamentoVersion FROM Registration r WHERE r.eventId=(SELECT id FROM Event WHERE slug=?) AND r.idNumber=?",
        (SLUG_MTB, CEDULA_SEQ[1]),
    )
    check("género M guardado", row and row.get("gender") == "M", f"got={row and row.get('gender')}")
    check("waiver aceptado + reglamento con versión", row and bool(row.get("waiverAccepted")) and (row.get("reglamentoVersion") or "") != "", f"got={row}")

    total = db_row("SELECT COUNT(*) AS n FROM Registration r WHERE r.eventId=(SELECT id FROM Event WHERE slug=?)", (SLUG_MTB,))
    check("total inscripciones MTB = 8 (4 rechazadas fuera)", total and total["n"] == 8, f"got={total and total['n']}")

    print("")
    if FAILED > 0:
        print(f"✗ {FAILED} fallos · {PASSED} OK")
        sys.exit(1)
    print(f"✓ TODO OK — {PASSED} verificaciones E2E categorías alternativas")


if __name__ == "__main__":
    main()
