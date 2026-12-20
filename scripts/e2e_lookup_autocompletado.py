#!/usr/bin/env python3
"""
E2E — /api/runners/lookup (autocompletado por cédula) + campos que faltaban.

Cubre la corrección del reporte del usuario: al escribir la cédula en el
formulario de inscripción NO se autocompletaban
  · Persona / contacto de emergencia
  · Parentesco
  · Teléfono de emergencia
  · País
  · Estado
Causas verificadas en el código:
  A) el endpoint /api/runners/lookup excluía SIEMPRE los 3 campos de
     emergencia (el wizard ya los mapeaba desde runnerLookupToForm);
  B) fichas legadas con país/estado vacíos no se complementaban con el
     snapshot de la última inscripción (Registration).

Escenarios (sembrados con sqlite3 directo sobre db/custom.db, ANTES de
arrancar el servidor — el cliente libsql toma snapshot al conectar):
  1. Runner A «ficha completa»: emergencia + país/estado en la ficha.
  2. Runner B «ficha legada»: emergencia/país/estado VACÍOS en la ficha y
     snapshot de inscripción con los datos → el endpoint debe fusionar.
  3. Cédula inexistente → found:false.
  4. Sufijo numérico (30111111 sin «V-») → coincide con Runner A.

Uso:
  python3 scripts/e2e_seed_lookup.py          # sembrar (antes del server)
  E2E_BASE=http://localhost:3001 python3 scripts/e2e_lookup_autocompletado.py
  python3 scripts/e2e_cleanup_lookup.py       # limpiar (tras parar server)
"""
import json
import os
import sys
import urllib.request
import urllib.error

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")

CEDULA_A = "V-30111111"   # se siembra tal cual y se consulta igual (exacta)
CEDULA_B = "V-30222222"

PASS = 0
FAIL = 0


def check(name, cond, extra=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"  OK   {name}")
    else:
        FAIL += 1
        print(f"  FAIL {name} {extra}")


def get(path):
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "e2e-lookup"})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        body = e.read().decode()
        try:
            return e.code, json.loads(body)
        except Exception:
            return e.code, {}


def main():
    print("== /api/runners/lookup — autocompletado por cédula ==")

    # 1) Runner A — ficha completa (emergencia en la ficha Runner)
    st, d = get(f"/api/runners/lookup?cedula={CEDULA_A}")
    check("A: found", st == 200 and d.get("found") is True, f"st={st} d={d}")
    r = d.get("runner") or {}
    check("A: nombres/apellidos", r.get("nombres") == "Luisa" and r.get("apellidos") == "Martínez Rojas",
          f"{r.get('nombres')} {r.get('apellidos')}")
    check("A: fechaNacimiento YYYY-MM-DD", r.get("fechaNacimiento") == "1995-04-12", r.get("fechaNacimiento"))
    check("A: genero", r.get("genero") == "F", r.get("genero"))
    check("A: pais (ficha)", r.get("pais") == "Venezuela", r.get("pais"))
    check("A: estado (ficha)", r.get("estado") == "Miranda", r.get("estado"))
    check("A: ciudad", r.get("ciudad") == "Caracas", r.get("ciudad"))
    check("A: emergencia NOMBRE", r.get("contactoEmergenciaNombre") == "María Pérez", r.get("contactoEmergenciaNombre"))
    check("A: emergencia TELÉFONO", r.get("contactoEmergenciaTelefono") == "+58 412-1111111", r.get("contactoEmergenciaTelefono"))
    check("A: emergencia PARENTESCO", r.get("contactoEmergenciaParentesco") == "Esposa", r.get("contactoEmergenciaParentesco"))
    check("A: email", r.get("email") == "luisa-e2e@vbr-test.local", r.get("email"))
    check("A: telefono", r.get("telefono") == "+58 414-2223344", r.get("telefono"))

    # 2) Runner B — ficha legada VACÍA + snapshot de la última inscripción
    st, d = get(f"/api/runners/lookup?cedula={CEDULA_B}")
    check("B: found (ficha legada)", st == 200 and d.get("found") is True, f"st={st} d={d}")
    r = d.get("runner") or {}
    check("B: estado desde SNAPSHOT", r.get("estado") == "Carabobo", r.get("estado"))
    check("B: ciudad desde SNAPSHOT", r.get("ciudad") == "Valencia", r.get("ciudad"))
    check("B: pais desde SNAPSHOT", r.get("pais") == "Venezuela", r.get("pais"))
    check("B: emergencia NOMBRE desde SNAPSHOT", r.get("contactoEmergenciaNombre") == "José Gómez", r.get("contactoEmergenciaNombre"))
    check("B: emergencia TELÉFONO desde SNAPSHOT", r.get("contactoEmergenciaTelefono") == "+58 424-2222222", r.get("contactoEmergenciaTelefono"))
    check("B: emergencia PARENTESCO desde SNAPSHOT", r.get("contactoEmergenciaParentesco") == "Hermano", r.get("contactoEmergenciaParentesco"))

    # 3) Cédula inexistente
    st, d = get("/api/runners/lookup?cedula=V-99999999")
    check("inexistente: found:false", st == 200 and d.get("found") is False, f"st={st} d={d}")

    # 4) Sufijo numérico encuentra la ficha (sin «V-»)
    st, d = get("/api/runners/lookup?cedula=30111111")
    check("sufijo numérico: found + emergencia",
          st == 200 and d.get("found") is True
          and (d.get("runner") or {}).get("contactoEmergenciaNombre") == "María Pérez",
          f"st={st} d={d}")

    print(f"\nRESULTADO: {PASS} OK / {FAIL} FAIL")
    sys.exit(1 if FAIL else 0)


if __name__ == "__main__":
    main()
