#!/usr/bin/env python3
"""
Limpieza total de los seeds E2E de /api/runners/lookup y del seed de
métodos de pago (espejo del bloque de limpieza de e2e_metodos_pago.py).
EJECUTAR DESPUÉS de parar el servidor.
"""
import sqlite3
import sys

DB = "db/custom.db"
SLUGS = ["e2e-pago-solo", "e2e-pago-multi", "e2e-pago-legacy"]

con = sqlite3.connect(DB)
cur = con.cursor()

event_ids = [r[0] for r in cur.execute(
    "SELECT id FROM Event WHERE slug IN (%s)" % ",".join("?" * len(SLUGS)), SLUGS
).fetchall()]

# 1) Seeds propios del lookup
cur.execute("DELETE FROM Registration WHERE email IN ('luisa-e2e@vbr-test.local','e2e-legacy@vbr-test.local') OR runnerId IN ('e2e-lookup-A','e2e-lookup-B') OR id = 'e2e-lookup-reg-B'")
cur.execute("DELETE FROM Runner WHERE id IN ('e2e-lookup-A','e2e-lookup-B') OR cedula IN ('V-30111111','V-30222222')")

# 2) Seed de métodos de pago (eventos + usuario), igual que e2e_metodos_pago.py
if event_ids:
    cur.execute("DELETE FROM Registration WHERE eventId IN (%s)" % ",".join("?" * len(event_ids)), event_ids)
    cur.execute("DELETE FROM EventDistance WHERE eventId IN (%s)" % ",".join("?" * len(event_ids)), event_ids)
    cur.execute("DELETE FROM Category WHERE eventId IN (%s)" % ",".join("?" * len(event_ids)), event_ids)
cur.execute("DELETE FROM Event WHERE slug IN (%s)" % ",".join("?" * len(SLUGS)), SLUGS)
cur.execute("DELETE FROM User WHERE email = 'e2e-pago-user@vbr-test.local'")
cur.execute("DELETE FROM Runner WHERE cedula = 'V-28.765.432' OR email LIKE 'e2e-pago-%' OR email LIKE 'luisa-e2e@%'")

con.commit()
left_r = cur.execute("SELECT COUNT(*) FROM Runner WHERE id LIKE 'e2e-lookup-%' OR cedula IN ('V-30111111','V-30222222')").fetchone()[0]
left_reg = cur.execute("SELECT COUNT(*) FROM Registration WHERE id LIKE 'e2e-lookup-%' OR email LIKE '%@vbr-test.local'").fetchone()[0]
left_e = cur.execute("SELECT COUNT(*) FROM Event WHERE slug IN (%s)" % ",".join("?" * len(SLUGS)), SLUGS).fetchone()[0]
con.close()
print(f"CLEANUP OK: residuos runners={left_r} registrations={left_reg} eventos={left_e} (esperado 0,0,0)")
sys.exit(0 if (left_r == 0 and left_reg == 0 and left_e == 0) else 1)
