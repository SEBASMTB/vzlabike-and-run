#!/usr/bin/env python3
"""
Seed para e2e_comprobantes_storage.py — EJECUTAR ANTES de arrancar el
servidor (snapshot libsql) y DESPUÉS de `bun scripts/seed-metodos-pago.ts`
(del que toma los ids de los 3 eventos E2E).

Siembra inscripciones con comprobantes LEGADO (base64 en la BD, como los
que hoy produce producción sin storage configurado):
  · e2e-pago-solo   (E1): R1 APPROVED REF-111 $10 con base64, R2 PENDING
                          REF-222 con base64, R4 APPROVED sin comprobante
  · e2e-pago-multi  (E2): R3 APPROVED REF-333 con base64
  · e2e-pago-legacy (E3): R5 APPROVED REF-555 con base64
"""
import sqlite3
import sys
import time

DB = "db/custom.db"
PNG_1PX = (
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ"
    "AAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)

con = sqlite3.connect(DB)
cur = con.cursor()

ids = {}
for slug in ("e2e-pago-solo", "e2e-pago-multi", "e2e-pago-legacy"):
    row = cur.execute("SELECT id FROM Event WHERE slug = ?", (slug,)).fetchone()
    if not row:
        print(f"FAIL: falta el evento {slug} — corre antes: bun scripts/seed-metodos-pago.ts")
        sys.exit(1)
    ids[slug] = row[0]

# Idempotente: limpiar restos previos del seed
cur.execute("DELETE FROM Registration WHERE id LIKE 'e2e-comp-%'")

now_ms = int(time.time() * 1000)
filas = [
    # id, evento, nombre, apellido, email, status, ref, monto, proof, archivado
    ("e2e-comp-r1", "e2e-pago-solo", "Ana", "PruebaUno", "ana-comp@vbr-test.local", "APPROVED", "REF-111", 10.0, PNG_1PX, 0),
    ("e2e-comp-r2", "e2e-pago-solo", "Beto", "PruebaDos", "beto-comp@vbr-test.local", "PENDING", "REF-222", 12.5, PNG_1PX, 0),
    ("e2e-comp-r3", "e2e-pago-multi", "Caro", "PruebaTres", "caro-comp@vbr-test.local", "APPROVED", "REF-333", 15.0, PNG_1PX, 0),
    ("e2e-comp-r4", "e2e-pago-solo", "Diana", "PruebaCuatro", "diana-comp@vbr-test.local", "APPROVED", "", 10.0, None, 0),
    ("e2e-comp-r5", "e2e-pago-legacy", "Elena", "PruebaCinco", "elena-comp@vbr-test.local", "APPROVED", "REF-555", 20.0, PNG_1PX, 0),
]
for rid, slug, nom, ape, email, status, ref, monto, proof, _ in filas:
    cur.execute(
        """INSERT INTO Registration (id, eventId, firstName, lastName, email, phone,
           idNumber, gender, dateOfBirth, category, paymentMethod, paymentRef,
           totalAmount, currency, status, paymentProofUrl, proofArchived,
           createdAt, updatedAt)
           VALUES (?, ?, ?, ?, ?, '0414-0000000', 'V-10101010', 'F', '1992-02-02',
           'Libre', 'movil', ?, ?, 'USD', ?, ?, 0, ?, ?)""",
        (rid, ids[slug], nom, ape, email, ref, monto, status, proof, now_ms, now_ms),
    )

con.commit()
n = cur.execute("SELECT COUNT(*) FROM Registration WHERE id LIKE 'e2e-comp-%'").fetchone()[0]
con.close()
print(f"SEED OK: inscripciones={n} (esperado 5)")
print(f"E1={ids['e2e-pago-solo']} E2={ids['e2e-pago-multi']} E3={ids['e2e-pago-legacy']}")
sys.exit(0 if n == 5 else 1)
