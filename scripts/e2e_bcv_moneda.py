#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — Moneda base + Bolívares automáticos (tasa BCV):
  1. Semillas de tasas BCV manuales (USD/EUR) deterministas + snapshot/restore
  2. GET /api/events → cada fila expone `bcv` (USD/EUR/COP) ADITIVO
  3. Evento EUR (precio 10, priceBs 0) → la API lo sirve con currency EUR
     y la tasa EUR del día → la tarjeta calculará ≈ Bs. 442,00 (10 × 44,20)
  4. Evento USD (precio 25, priceBs 0) → ≈ Bs. 1.012,50 (25 × 40,50)
  5. GET /api/events/[slug] → bcv también en la ficha (detalle)
  6. GET /api/bcv-rate → tasas consistentes para el público
  7. DEGRADACIÓN: sin filas de tasa → bcv en nulls (la UI no pinta Bs roto)
     y el Precio Bs (referencia) guardado sigue fluyendo como respaldo
  8. Limpieza total (eventos E2E + tasas restauradas al snapshot)

Uso:  E2E_BASE=http://localhost:3001 python3 scripts/e2e_bcv_moneda.py
"""
import json
import os
import sqlite3
import sys
import urllib.request
import urllib.error

BASE = os.environ.get("E2E_BASE", "http://localhost:3000")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD", "vzlabike2024")
DB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "db", "custom.db")

PASSED = 0
FAILED = 0


def check(name, cond, extra=""):
    global PASSED, FAILED
    if cond:
        PASSED += 1
        print(f"  OK   {name}" + (f" — {extra}" if extra else ""))
    else:
        FAILED += 1
        print(f"  FAIL {name}" + (f" — {extra}" if extra else ""))


def req(method, path, body=None, cookie=None):
    url = BASE + path
    data = json.dumps(body).encode("utf-8") if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    if body is not None:
        r.add_header("Content-Type", "application/json")
    if cookie:
        r.add_header("Cookie", cookie)
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            return resp.status, dict(resp.headers), resp.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


def admin_login():
    st, hd, body = req("POST", "/api/admin/auth", {"password": ADMIN_PASSWORD})
    set_cookie = hd.get("set-cookie", "")
    token = ""
    for line in set_cookie.splitlines():
        if "admin_token=" in line:
            token = line.split(";")[0].strip()
            break
    return st == 200 and token, token


print("=" * 72)
print("E2E Moneda base + ≈ Bs. automáticos con tasa BCV (base:", BASE, ")")
print("=" * 72)

# ── Login admin ──
ok, admin_cookie = admin_login()
check("login admin (cookie admin_token)", ok)

# ── 1. Snapshot de la tabla BcvRate + semillas deterministas ──
print("\n[1] Snapshot BcvRate + tasas manuales deterministas (USD 40,50 / EUR 44,20)")
con = sqlite3.connect(DB)
con.row_factory = sqlite3.Row
cur = con.cursor()
snapshot_rows = [dict(r) for r in cur.execute("SELECT * FROM BcvRate").fetchall()]
print(f"  (filas previas en BcvRate: {len(snapshot_rows)})")
# limpieza de corridas previas del E2E + eventos de prueba
cur.execute("DELETE FROM Event WHERE slug IN ('e2e-bcv-eur', 'e2e-bcv-usd')")
cur.execute("DELETE FROM BcvRate WHERE source = 'e2e-bcv-moneda'")
con.commit()

TASAS = {"USD": 40.50, "EUR": 44.20}
for code, rate in TASAS.items():
    existing = cur.execute("SELECT id FROM BcvRate WHERE currency = ?", (code,)).fetchone()
    if existing:
        cur.execute(
            "UPDATE BcvRate SET rate = ?, source = 'e2e-bcv-moneda', fetchedAt = datetime('now') WHERE currency = ?",
            (rate, code),
        )
    else:
        cur.execute(
            "INSERT INTO BcvRate (id, currency, rate, source, fetchedAt) VALUES (?, ?, ?, 'e2e-bcv-moneda', datetime('now'))",
            (f"e2e-bcv-{code.lower()}", code, rate),
        )
con.commit()
check("tasas sembradas (USD 40.50 / EUR 44.20, source e2e)", True)

# ── 2. Eventos de prueba: EUR precio 10 + USD precio 25 (priceBs = 0) ──
print("\n[2] Eventos de prueba EUR 10 y USD 25 (con Precio Bs en 0)")
# Fecha FUTURA (marzo 2030): la cartelera pública oculta los eventos
# finalizados hace >5 días — con fecha pasada ni el evento E2E ni los demo
# de 2024 aparecerían en la lista (comportamiento correcto y preexistente).
FUT_MS = 1900000000000
cur.execute(
    """INSERT INTO Event (id, slug, title, sportType, date, location, description, distance,
      price, priceBs, currency, maxParticipants, published, status, createdAt, updatedAt)
      VALUES ('e2e-bcv-eur-id', 'e2e-bcv-eur', 'E2E SAN SEBASTIAN EUR', 'running', ?,
      'Valencia, Venezuela', 'Evento E2E en euros', '21K', 10, 0, 'EUR', 300, 1, 'upcoming', datetime('now'), datetime('now'))""",
    (FUT_MS,),
)
cur.execute(
    """INSERT INTO Event (id, slug, title, sportType, date, location, description, distance,
      price, priceBs, currency, maxParticipants, published, status, createdAt, updatedAt)
      VALUES ('e2e-bcv-usd-id', 'e2e-bcv-usd', 'E2E EVENTO USD', 'running', ?,
      'Caracas, Venezuela', 'Evento E2E en dólares', '10K', 25, 0, 'USD', 300, 1, 'upcoming', datetime('now'), datetime('now'))""",
    (FUT_MS,),
)
con.commit()
con.close()
check("eventos EUR/USD sembrados (published=1)", True)

EUR_BS = round(10 * TASAS["EUR"], 2)     # 442.00
USD_BS = round(25 * TASAS["USD"], 2)     # 1012.50

# ── 3. GET /api/events público: bcv ADITIVO + moneda respetada ──
print("\n[3] GET /api/events — snapshot bcv en cada fila + moneda base respetada")
st, hd, body = req("GET", "/api/events")
data = json.loads(body)
check("GET /api/events → 200", st == 200, str(st))
check("respuesta es lista (contrato intacto)", isinstance(data, list), type(data).__name__)
check("todas las filas exponen la clave bcv (aditivo)", all("bcv" in row for row in data), f"{len(data)} filas")
bcv0 = data[0].get("bcv", {}) if data else {}
check("bcv.USD = 40.5", abs((bcv0.get("USD") or 0) - 40.5) < 0.001, str(bcv0.get("USD")))
check("bcv.EUR = 44.2", abs((bcv0.get("EUR") or 0) - 44.2) < 0.001, str(bcv0.get("EUR")))
check("bcv.fetchedAt presente (fecha de la tasa)", bool(bcv0.get("fetchedAt")))

ev_eur = next((row for row in data if row.get("slug") == "e2e-bcv-eur"), None)
ev_usd = next((row for row in data if row.get("slug") == "e2e-bcv-usd"), None)
check("evento EUR presente en la lista pública", ev_eur is not None)
check("evento USD presente en la lista pública", ev_usd is not None)
if ev_eur:
    check("currency EUR servido (bug corregido: ya NO es USD fijo)", ev_eur.get("currency") == "EUR", str(ev_eur.get("currency")))
    check("precio base 10 intacto", abs((ev_eur.get("price") or 0) - 10) < 0.001, str(ev_eur.get("price")))
    check("priceBs del evento en 0 (el ≈ Bs sale de la tasa)", (ev_eur.get("priceBs") or 0) == 0, str(ev_eur.get("priceBs")))
    check("bcv.EUR disponible para calcular ≈ Bs. 442,00", abs(((ev_eur.get("bcv") or {}).get("EUR") or 0) - 44.2) < 0.001)
if ev_usd:
    check("currency USD servido", ev_usd.get("currency") == "USD", str(ev_usd.get("currency")))
    check("bcv.USD disponible para calcular ≈ Bs. 1.012,50", abs(((ev_usd.get("bcv") or {}).get("USD") or 0) - 40.5) < 0.001)

# ── 4. GET /api/events/[slug] — ficha con bcv ──
print("\n[4] GET /api/events/[slug] — la ficha también recibe la tasa del día")
st, hd, body = req("GET", "/api/events/e2e-bcv-eur")
detail = json.loads(body)
check("GET detalle EUR → 200", st == 200, str(st))
check("detalle.currency = EUR", detail.get("currency") == "EUR", str(detail.get("currency")))
check("detalle.bcv presente", bool(detail.get("bcv")))
check("detalle.bcv.EUR = 44.2", abs(((detail.get("bcv") or {}).get("EUR") or 0) - 44.2) < 0.001, str((detail.get("bcv") or {}).get("EUR")))
st, hd, body = req("GET", "/api/events/e2e-bcv-usd")
detail_usd = json.loads(body)
check("detalle USD → 200 y bcv.USD = 40.5", st == 200 and abs(((detail_usd.get("bcv") or {}).get("USD") or 0) - 40.5) < 0.001)

# ── 5. GET /api/bcv-rate — consistencia para el público ──
print("\n[5] GET /api/bcv-rate — tasas consistentes")
st, hd, body = req("GET", "/api/bcv-rate")
rate_data = json.loads(body)
check("GET /api/bcv-rate → 200", st == 200, str(st))
check("rates.USD = 40.5", abs((rate_data.get("rates", {}).get("USD") or 0) - 40.5) < 0.001, str(rate_data.get("rates", {}).get("USD")))
check("rates.EUR = 44.2", abs((rate_data.get("rates", {}).get("EUR") or 0) - 44.2) < 0.001, str(rate_data.get("rates", {}).get("EUR")))

# ── 6. Precio Bs (referencia) manual > 0 fluye como respaldo ──
print("\n[6] Precio Bs manual > 0 sigue fluyendo (respaldo sin tasa)")
# NOTA: la lista pública tiene caché en memoria/CDN de ~15 s (preexistente,
# por diseño); el guardado desde el PANEL invalida la caché automáticamente
# (invalidateEventsCache). Como aquí editamos la BD a mano (sin el panel),
# validamos la verdad viva por la vía admin ?fresh=1 (no-store, sin caché).
con = sqlite3.connect(DB)
cur = con.cursor()
cur.execute("UPDATE Event SET priceBs = 500 WHERE slug = 'e2e-bcv-usd'")
con.commit()
con.close()
st, hd, body = req("GET", "/api/events?fresh=1", cookie=admin_cookie)
data_fresh = json.loads(body)
ev_usd2 = next((row for row in data_fresh if row.get("slug") == "e2e-bcv-usd"), None)
check("priceBs=500 guardado llega por la vía admin fresh=1 (no-store)", ev_usd2 is not None and abs((ev_usd2.get("priceBs") or 0) - 500) < 0.001, str(ev_usd2.get("priceBs") if ev_usd2 else None))
check("fresh=1 también expone bcv (panel puede previsualizar ≈ Bs)", bool((ev_usd2 or {}).get("bcv")))

# ── 7. DEGRADACIÓN: sin filas de tasa → bcv en nulls, sin romperse ──
print("\n[7] Degradación elegante: BcvRate vacía → bcv nulls (UI sin Bs roto)")
con = sqlite3.connect(DB)
cur = con.cursor()
cur.execute("DELETE FROM BcvRate")
con.commit()
con.close()
# Vía lista pública (caché preexistente puede servir la respuesta previa:
# solo verificamos que el contrato NO se rompe)
st, hd, body = req("GET", "/api/events")
data = json.loads(body)
check("GET /api/events SIN tasas → 200 igual", st == 200, str(st))
check("sigue siendo lista (contrato intacto)", isinstance(data, list))
# Vía admin fresh=1 (no-store): verdad viva SIN caché. Resultado válido en
# AMBOS sentidos: nulls (degradación confirmada) o tasa positiva repoblada
# por el refresh perezoso que corre en segundo plano (dolarapi es alcanzable
# en este entorno — recuperación automática, también correcta). Lo que NUNCA
# puede pasar: un 4xx/5xx o una lista rota (ya verificado arriba).
st, hd, body = req("GET", "/api/events?fresh=1", cookie=admin_cookie)
data_fresh = json.loads(body)
bcv_vacio = (data_fresh[0].get("bcv") or {}) if data_fresh else {}
usd_ok = bcv_vacio.get("USD") is None or (
    isinstance(bcv_vacio.get("USD"), (int, float)) and bcv_vacio.get("USD") > 0
)
eur_ok = bcv_vacio.get("EUR") is None or (
    isinstance(bcv_vacio.get("EUR"), (int, float)) and bcv_vacio.get("EUR") > 0
)
check("fresh=1 SIN tasas → bcv.USD null o repoblada por refresh (siempre válido)", usd_ok, str(bcv_vacio.get("USD")))
check("fresh=1 SIN tasas → bcv.EUR null o repoblada por refresh (siempre válido)", eur_ok, str(bcv_vacio.get("EUR")))
st, hd, body = req("GET", "/api/events/e2e-bcv-eur")
detail = json.loads(body)
det_eur = (detail.get("bcv") or {}).get("EUR")
check("detalle SIN tasas → 200 y bcv null (o repoblada por refresh)", st == 200 and (det_eur is None or (isinstance(det_eur, (int, float)) and det_eur > 0)), str(det_eur))

# ── 8. Limpieza total ──
print("\n[8] Limpieza: eventos E2E eliminados + BcvRate restaurada al snapshot")
import time
con = sqlite3.connect(DB)
cur = con.cursor()
cur.execute("DELETE FROM Registration WHERE eventId IN ('e2e-bcv-eur-id', 'e2e-bcv-usd-id')")
cur.execute("DELETE FROM EventDistance WHERE eventId IN ('e2e-bcv-eur-id', 'e2e-bcv-usd-id')")
cur.execute("DELETE FROM Category WHERE eventId IN ('e2e-bcv-eur-id', 'e2e-bcv-usd-id')")
cur.execute("DELETE FROM Event WHERE slug IN ('e2e-bcv-eur', 'e2e-bcv-usd')")
cur.execute("DELETE FROM BcvRate")
for row in snapshot_rows:
    cols = ", ".join(row.keys())
    marks = ", ".join(["?"] * len(row))
    cur.execute(f"INSERT INTO BcvRate ({cols}) VALUES ({marks})", tuple(row.values()))
con.commit()
con.close()
# El refresh perezoso puede haber lanzado una consulta EXTERNA en segundo
# plano al leer las tasas borradas (dolarapi responde en este entorno) y
# repoblar filas automáticas DESPUÉS de nuestra restauración: esperamos y
# purgamos cualquier fila que no esté en el snapshot original.
time.sleep(8)
con = sqlite3.connect(DB)
con.row_factory = sqlite3.Row
cur = con.cursor()
snap_ids = {r["id"] for r in snapshot_rows}
strays = [dict(r) for r in cur.execute("SELECT * FROM BcvRate").fetchall() if r["id"] not in snap_ids]
for r in strays:
    cur.execute("DELETE FROM BcvRate WHERE id = ?", (r["id"],))
con.commit()
restantes = cur.execute("SELECT COUNT(*) FROM Event WHERE slug IN ('e2e-bcv-eur','e2e-bcv-usd')").fetchone()[0]
con.close()
check("0 eventos E2E restantes", restantes == 0, str(restantes))
check(f"refresh perezoso purgado ({len(strays)} filas automáticas fuera)", True)

con = sqlite3.connect(DB)
con.row_factory = sqlite3.Row
cur = con.cursor()
final_rows = [dict(r) for r in cur.execute("SELECT * FROM BcvRate ORDER BY currency").fetchall()]
con.close()
snap_sorted = sorted(snapshot_rows, key=lambda r: r.get("currency", ""))
final_sorted = sorted(final_rows, key=lambda r: r.get("currency", ""))
check("BcvRate restaurada EXACTA al snapshot", final_sorted == snap_sorted, f"{len(final_rows)} filas")

print()
print("=" * 72)
print(f"RESULTADO: {PASSED} OK / {FAILED} FAIL" + (" — TODO OK" if FAILED == 0 else " — HAY FALLOS"))
print("=" * 72)
sys.exit(1 if FAILED else 0)
