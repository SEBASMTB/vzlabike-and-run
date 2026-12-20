#!/usr/bin/env python3
"""
Seed para e2e_lookup_autocompletado.py — EJECUTAR ANTES de arrancar el
servidor (el cliente libsql toma snapshot al conectar; los INSERTS externos
posteriores al arranque no son visibles para next start).

Siembra:
  · Runner A «ficha completa»: V-30111111 con país/estado/ciudad + contacto
    de emergencia (nombre/teléfono/parentesco) en la FICHA.
  · Runner B «ficha legada»: V-30222222 con estado/ciudad/emergencia NULOS
    (columnas añadidas después de su registro) — sus datos solo existen en
    el SNAPSHOT de su inscripción (Registration), ligada por email.
Requiere el evento e2e-pago-solo creado por `bun scripts/seed-metodos-pago.ts`
para el eventId del snapshot.
"""
import sqlite3
import sys
import time
from datetime import datetime, timezone

DB = "db/custom.db"

CEDULA_A = "V-30111111"
CEDULA_B = "V-30222222"

con = sqlite3.connect(DB)
cur = con.cursor()

# Idempotente: limpiar restos previos antes de sembrar
cur.execute("DELETE FROM Registration WHERE email IN ('luisa-e2e@vbr-test.local','e2e-legacy@vbr-test.local') OR runnerId IN ('e2e-lookup-A','e2e-lookup-B')")
cur.execute("DELETE FROM Runner WHERE cedula IN (?, ?) OR email LIKE '%@vbr-test.local' AND id LIKE 'e2e-lookup-%'", (CEDULA_A, CEDULA_B))
cur.execute("DELETE FROM Runner WHERE id IN ('e2e-lookup-A','e2e-lookup-B')")

# Evento del seed de métodos de pago para el eventId del snapshot
row = cur.execute("SELECT id FROM Event WHERE slug = 'e2e-pago-solo'").fetchone()
if not row:
    print("FAIL: falta el evento e2e-pago-solo — corre antes: bun scripts/seed-metodos-pago.ts")
    sys.exit(1)
event_id = row[0]

now_ms = int(time.time() * 1000)
# 1995-04-12 UTC → epoch ms (Prisma guarda DateTime como NUMERIC epoch ms)
dob_a = int(datetime(1995, 4, 12, tzinfo=timezone.utc).timestamp() * 1000)
dob_b = int(datetime(1988, 9, 30, tzinfo=timezone.utc).timestamp() * 1000)

# Runner A — ficha COMPLETA (emergencia vive en la ficha)
cur.execute(
    """INSERT INTO Runner (id, cedula, nombres, apellidos, fechaNacimiento, genero,
       email, telefono, pais, estado, ciudad,
       contactoEmergenciaNombre, contactoEmergenciaTelefono, contactoEmergenciaParentesco,
       createdAt, updatedAt)
       VALUES ('e2e-lookup-A', ?, 'Luisa', 'Martínez Rojas', ?, 'F',
       'luisa-e2e@vbr-test.local', '+58 414-2223344', 'Venezuela', 'Miranda', 'Caracas',
       'María Pérez', '+58 412-1111111', 'Esposa',
       ?, ?)""",
    (CEDULA_A, dob_a, now_ms, now_ms),
)

# Runner B — ficha LEGADA: estado/ciudad/emergencia NULOS (datos solo en el snapshot)
cur.execute(
    """INSERT INTO Runner (id, cedula, nombres, apellidos, fechaNacimiento, genero,
       email, telefono, pais, estado, ciudad,
       contactoEmergenciaNombre, contactoEmergenciaTelefono, contactoEmergenciaParentesco,
       createdAt, updatedAt)
       VALUES ('e2e-lookup-B', ?, 'Pedro', 'Rondón Silva', ?, 'M',
       'e2e-legacy@vbr-test.local', '+58 424-5556677', 'Venezuela', NULL, NULL,
       NULL, NULL, NULL,
       ?, ?)""",
    (CEDULA_B, dob_b, now_ms, now_ms),
)

# Snapshot (Registration) de la última inscripción de B — por email
cur.execute(
    """INSERT INTO Registration (id, eventId, runnerId, email, pais, estado, ciudad,
       emergName, emergPhone, emergRelation, createdAt, updatedAt)
       VALUES ('e2e-lookup-reg-B', ?, 'e2e-lookup-B', 'e2e-legacy@vbr-test.local',
       'Venezuela', 'Carabobo', 'Valencia',
       'José Gómez', '+58 424-2222222', 'Hermano',
       ?, ?)""",
    (event_id, now_ms, now_ms),
)

con.commit()
a = cur.execute("SELECT COUNT(*) FROM Runner WHERE id IN ('e2e-lookup-A','e2e-lookup-B')").fetchone()[0]
b = cur.execute("SELECT COUNT(*) FROM Registration WHERE id = 'e2e-lookup-reg-B'").fetchone()[0]
con.close()
print(f"SEED OK: runners={a} (esperado 2), registration={b} (esperado 1)")
sys.exit(0 if (a == 2 and b == 1) else 1)
