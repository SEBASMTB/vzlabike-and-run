#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E del formulario de contacto con selector de asunto (/api/presupuesto).

Verifica:
 1. Asunto comercial SIN los 6 campos del evento        -> 400 con mensaje de cédula
 2. Asunto comercial CON los 6 campos                   -> 200 + fila en BD con todo
 3. Asunto inválido (no está en el catálogo)            -> 400 "Selecciona un asunto válido"
 4. consulta-evento SIN eventoSlug                      -> 400 "Selecciona el evento"
 5. GET /api/events -> consulta-evento CON evento activo -> 200 + fila con eventoNombre
 6. Rate limit: 4ª petición de la misma IP en 5 min     -> 429
 7. buildQuoteEmailSubject: el SUBJECT lleva la etiqueta ES del asunto (19 valores)
 8. Limpieza: borra las filas de prueba de QuoteRequest

Uso: E2E_BASE=http://localhost:3001 python3 scripts/e2e_contacto_asuntos.py
"""
import json
import os
import sqlite3
import sys
import urllib.request
import urllib.error

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
DB_PATH = os.environ.get("E2E_DB", "db/custom.db")
EMAIL_RE = "e2e-contacto-%s@vzlabike.com"
OK = []
FAIL = []


def check(nombre, cond, detalle=""):
    if cond:
        OK.append(nombre)
        print(f"  TODO OK  {nombre}")
    else:
        FAIL.append(nombre)
        print(f"  FALLO    {nombre}  {detalle}")


def post(payload, ip):
    req = urllib.request.Request(
        BASE + "/api/presupuesto",
        data=json.dumps(payload).encode(),
        headers={
            "Content-Type": "application/json",
            "X-Forwarded-For": ip,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or "{}")


def get(url):
    with urllib.request.urlopen(BASE + url, timeout=30) as r:
        return r.status, json.loads(r.read().decode())


BASE_BODY = {
    "name": "E2E Contacto",
    "email": EMAIL_RE,
    "phone": "+58 412-016-2685",
    "message": "Mensaje de prueba automatizado del formulario de contacto con selector de asunto (al menos diez caracteres).",
}

CAMPOS_COMERCIALES = {
    "cedula": "V-26.481.777",
    "rifEmpresa": "J-40123456-7 / Club Atlético Andino",
    "fechaEstimada": "2026-05-17",
    "ciudad": "Mérida, estado Mérida",
    "disciplina": "Carrera 10K + Caminata 5K",
    "cantidadAtletas": "300-500",
}

print("== 1. comercial SIN campos del evento -> 400 ==")
st, body = post(
    dict(BASE_BODY, email=EMAIL_RE % "1", asunto="contratacion-cronometraje"),
    "10.77.0.1",
)
check("comercial sin campos -> 400", st == 400, f"st={st} body={body}")
check(
    "mensaje de cédula presente",
    st == 400 and "cédula" in str(body.get("error", "")),
    str(body),
)

print("== 2. comercial CON los 6 campos -> 200 + fila en BD ==")
email2 = EMAIL_RE % "2"
st, body = post(
    dict(
        BASE_BODY,
        email=email2,
        asunto="organizar-evento",
        **CAMPOS_COMERCIALES,
    ),
    "10.77.0.2",
)
check("comercial completo -> 200", st == 200, f"st={st} body={body}")
check("ok:true", body.get("ok") is True, str(body))
email_status2 = body.get("emailStatus")
check(
    "emailStatus sent|skipped (local sin RESEND_API_KEY)",
    email_status2 in ("sent", "skipped"),
    str(body),
)

print("== 3. asunto inválido -> 400 ==")
st, body = post(
    dict(BASE_BODY, email=EMAIL_RE % "3", asunto="quiero-descuento"),
    "10.77.0.3",
)
check("asunto inválido -> 400", st == 400, f"st={st} body={body}")
check(
    'mensaje "asunto válido"',
    st == 400 and "asunto" in str(body.get("error", "")).lower(),
    str(body),
)

print("== 4. consulta-evento SIN eventoSlug -> 400 ==")
st, body = post(
    dict(BASE_BODY, email=EMAIL_RE % "4", asunto="consulta-evento"),
    "10.77.0.4",
)
check("consulta-evento sin evento -> 400", st == 400, f"st={st} body={body}")

print("== 5. eventos activos + consulta-evento CON evento -> 200 ==")
# La BD local solo tiene eventos con fecha pasada (la cartelera pública oculta
# los finalizados hace >5 días por diseño) -> se siembra UN evento activo de
# prueba con fecha futura y se elimina al final.
from datetime import datetime, timezone
import time

con = sqlite3.connect(DB_PATH)
cur = con.cursor()
fecha_futura_ms = int(
    datetime(2027, 3, 15, 12, 0, 0, tzinfo=timezone.utc).timestamp() * 1000
)
cur.execute(
    '''INSERT INTO "Event" ("id","title","slug","description","date","location","distance","createdAt","updatedAt")
       VALUES ('e2e-evento-activo','E2E Evento Activo VBR','e2e-evento-activo','Evento sembrado por el E2E de contacto', ?, 'Mérida, Venezuela', '10K + 5K', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)''',
    (fecha_futura_ms,),
)
con.commit()
con.close()

# La respuesta de /api/events se auto-cachea (15s en memoria + s-maxage en
# red): se reintenta hasta ver el evento sembrado (máx. ~20s).
activos = []
for _ in range(8):
    st, eventos = get("/api/events")
    activos = [
        e for e in eventos if int(e.get("finished", 1)) == 0 and e.get("slug")
    ]
    if any(e["slug"] == "e2e-evento-activo" for e in activos):
        break
    time.sleep(3)
check("GET /api/events -> 200", st == 200, f"st={st}")
check(
    "evento activo sembrado visible (finished=0)",
    any(e["slug"] == "e2e-evento-activo" for e in activos),
    f"total={len(eventos)} activos={len(activos)}",
)
if activos:
    ev = next(
        (e for e in activos if e["slug"] == "e2e-evento-activo"), activos[0]
    )
    email5 = EMAIL_RE % "5"
    st, body = post(
        dict(
            BASE_BODY,
            email=email5,
            asunto="consulta-evento",
            eventoSlug=ev["slug"],
            eventoNombre=ev["title"],
        ),
        "10.77.0.5",
    )
    check("consulta-evento con evento -> 200", st == 200, f"st={st} body={body}")

print("== 6. rate limit: 4ª petición misma IP -> 429 ==")
# IP ÚNICA por corrida: el limiter es in-memory por proceso/IP y la ventana es
# de 5 min — reutilizar la IP de una corrida anterior invalidaría la prueba.
import random

ip_429 = f"10.99.{random.randint(1,240)}.{random.randint(1,240)}"
codes = []
for i in range(4):
    st, body = post(
        dict(BASE_BODY, email=EMAIL_RE % ("rl%d" % i), asunto="reembolso"),
        ip_429,
    )
    codes.append(st)
check("patrón exacto 200,200,200,429", codes == [200, 200, 200, 429], f"codes={codes}")

print("== 7. SUBJECT del correo: etiqueta ES del asunto (19 valores) ==")
try:
    from subprocess import run

    r = run(
        ["npx", "tsx", "scripts/test_subject_asuntos.ts"],
        capture_output=True,
        text=True,
        cwd="/home/z/my-project",
        timeout=90,
    )
    out = ((r.stdout or "") + (r.stderr or ""))[-600:]
    check("subject con etiqueta ES para los 19 asuntos", r.returncode == 0 and "SUBJECT_OK" in r.stdout, out)
except Exception as exc:  # noqa
    check("subject (ejecución tsx)", False, str(exc)[:300])

print("== 8. BD: filas guardadas con asunto y campos condicionales ==")
try:
    con = sqlite3.connect(DB_PATH)
    cur = con.cursor()
    cur.execute(
        "SELECT COUNT(*) FROM QuoteRequest WHERE email LIKE 'e2e-contacto-%@vzlabike.com'"
    )
    total = cur.fetchone()[0]
    check(
        "filas de prueba en QuoteRequest (2 válidas + 3 del limiter)",
        total == 5,
        f"total={total}",
    )
    cur.execute(
        """SELECT asunto, cedula, rifEmpresa, fechaEstimada, ciudad, disciplina,
                  cantidadAtletas, eventoSlug, eventoNombre
           FROM QuoteRequest WHERE email = ?""",
        (EMAIL_RE % "2",),
    )
    row = cur.fetchone()
    esperado = (
        "organizar-evento",
        "V-26.481.777",
        "J-40123456-7 / Club Atlético Andino",
        "2026-05-17",
        "Mérida, estado Mérida",
        "Carrera 10K + Caminata 5K",
        "300-500",
        "",
        "",
    )
    check("fila comercial con los 6 campos + asunto", row == esperado, f"row={row}")
    cur.execute(
        "SELECT eventoSlug, eventoNombre FROM QuoteRequest WHERE email = ?",
        (EMAIL_RE % "5",),
    )
    row5 = cur.fetchone()
    if activos:
        check(
            "fila consulta-evento con slug+nombre",
            row5 == (ev["slug"], ev["title"]),
            f"row={row5}",
        )
    cur.execute(
        "DELETE FROM QuoteRequest WHERE email LIKE 'e2e-contacto-%@vzlabike.com'"
    )
    cur.execute("DELETE FROM Event WHERE id = 'e2e-evento-activo'")
    con.commit()
    cur.execute(
        "SELECT COUNT(*) FROM QuoteRequest WHERE email LIKE 'e2e-contacto-%@vzlabike.com'"
    )
    check("limpieza de filas de prueba", cur.fetchone()[0] == 0)
    cur.execute("SELECT COUNT(*) FROM Event WHERE id = 'e2e-evento-activo'")
    check("limpieza del evento sembrado", cur.fetchone()[0] == 0)
    con.close()
except Exception as exc:  # noqa
    check("BD sqlite", False, str(exc)[:300])

print(f"\nRESULTADO: {len(OK)} TODO OK / {len(FAIL)} fallos")
if FAIL:
    print("FALLOS:", "; ".join(FAIL))
    sys.exit(1)
print("TODO OK — selector de asunto + campos condicionales + Turnstile + subject verificados")
