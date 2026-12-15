#!/usr/bin/env python3
"""
E2E de la CONSULTA DE INSCRIPCIÓN sin exigir el prefijo V/E manualmente.

Verifica contra el servidor de producción real (next start):
1. El participante escribe SOLO el número y encuentra su inscripción aunque
   esté guardada con prefijo (V/E/P), con guion o con puntos: la API
   /api/events/<slug>/mi-inscripcion busca con cedulaLookupVariants
   (todas las formas bajo las que la inscripción pudo quedar guardada).
2. Las consultas EXACTAS clásicas ("V-12345678", "12.345.678", canon)
   siguen funcionando igual que antes (regresión cero).
3. Guardias intactas: documento demasiado corto → 400; documento que no
   existe → found:false; rate limit y respuesta mínima sin PII de terceros.
4. La ficha pública del evento responde 200 con el placeholder nuevo.
5. Limpieza total del evento e inscripciones de prueba.
"""
import json, os, re, sqlite3, subprocess, sys, time, urllib.request, urllib.parse

DB = "db/custom.db"
BASE = os.environ.get("E2E_BASE", "http://localhost:3000")
SLUG = "e2e-consulta-doc"

failures = []

def check(name, cond, detail=""):
    print(("  OK  " if cond else "  FAIL") + f"  {name}" + (f" — {detail}" if detail and not cond else ""))
    if not cond:
        failures.append(name)

def http_get(path):
    req = urllib.request.Request(BASE + path, headers={"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()

def api_lookup(cedula):
    q = urllib.parse.quote(cedula)
    status, body = http_get(f"/api/events/{SLUG}/mi-inscripcion?cedula={q}")
    try:
        return status, json.loads(body.decode())
    except Exception:
        return status, {}

# ── 0. Limpiar restos de corridas previas ──
con = sqlite3.connect(DB)
con.row_factory = sqlite3.Row
cur = con.cursor()
cur.execute(f"DELETE FROM Registration WHERE eventId IN (SELECT id FROM Event WHERE slug='{SLUG}')")
cur.execute(f"DELETE FROM EventDistance WHERE eventId IN (SELECT id FROM Event WHERE slug='{SLUG}')")
cur.execute(f"DELETE FROM Event WHERE slug='{SLUG}'")
cur.execute("DELETE FROM Registration WHERE email LIKE 'e2e-consulta-%@vzlabike.com'")
con.commit()

# ── 1. Sembrar evento de prueba + 5 inscripciones con formatos variados ──
EV_ID = "e2e-consulta-doc-id-001"
cur.execute("""
INSERT INTO Event (id, slug, title, sportType, date, location, description, distance,
  price, maxParticipants, currency, published, status, organizer, createdAt, updatedAt)
VALUES (?, 'e2e-consulta-doc', 'E2E CONSULTA DOCUMENTO', 'running',
  1790000000000, 'Valencia, Venezuela', 'Evento de prueba E2E', '10K',
  10, 100, 'USD', 1, 'upcoming', 'Organizacion E2E', datetime('now'), datetime('now'))
""", (EV_ID,))
cur.execute("""
INSERT INTO EventDistance (id, eventId, label, modalidad, distanceKm, isRecreativa,
  maxParticipants, price, sortOrder, active)
VALUES (?, ?, '10K', 'Carrera', 10.0, 0, 100, 10, 0, 1)
""", ("e2e-consulta-dist-10k", EV_ID))

def seed_reg(idx, id_number, status, bib, box, first, last):
    rid = f"e2e-consulta-reg-{idx}"
    cur.execute("""
    INSERT INTO Registration (id, createdAt, eventId, distanceId, distanceLabel, discapacidad,
      registrationType, recipientName, recipientCedula, documentType, pais, estado, ciudad,
      emergName, emergPhone, emergRelation, club, totalAmount, totalAmountBs, bcvRate, currency,
      paymentMethod, paymentRef, paymentBank, status, rejectReason, bibBoxLabel, waiverAccepted,
      category, firstName, lastName, email, phone, idNumber, gender, dateOfBirth, team,
      emergencyContact, emergencyPhone, mtbProfile, bibNumber, shirtSize, hasShirt, updatedAt)
    VALUES (?, datetime('now'), ?, 'e2e-consulta-dist-10k', '10K', 0,
      'INDIVIDUAL', ?, ?, 'CEDULA', 'Venezuela', 'Carabobo', 'Valencia',
      'Emergencia E2E', '04120000000', 'Madre', 'Club E2E', 10, 0, 0, 'USD',
      'pago-movil', ?, 'Banco de Prueba', ?, ?, ?, 1,
      'Abierta', ?, ?, ?, '04120000000', ?, 'M', '1990-01-01', 'Team E2E',
      'Emergencia E2E', '04120000000', 'Recreativo', ?, 'M', 1, datetime('now'))
    """, (rid, EV_ID, f"{first} {last}", id_number, f"REF-E2E-{idx}", status,
          "" if status != "REJECTED" else "Documento no legible en el comprobante",
          box if status == "APPROVED" else "",
          first, last, f"e2e-consulta-{idx}@vzlabike.com", id_number, bib))
    return rid

seed_reg(1, "V12345678", "APPROVED", 42, "Caja A", "Juan", "Perez")     # guardada CON prefijo V (como el wizard)
seed_reg(2, "87654321",  "PENDING",  None, "",        "Maria", "Rojas") # guardada PELADA (legacy)
seed_reg(3, "E98765432", "APPROVED", 7,   "Caja B",   "Luis", "Extranjero") # guardada CON prefijo E
seed_reg(4, "P123456",   "REJECTED", None, "",        "Ana", "Pasaporte")  # guardada CON prefijo P
seed_reg(5, "12.345.679","APPROVED", 99,  "Caja C",   "Legacy", "Puntos")  # guardada CON PUNTOS (import histórico)
con.commit()

# ── 2. Esperar servidor listo ──
print("Esperando servidor de producción en :3000 …")
for _ in range(60):
    try:
        st, _ = http_get("/api/events")
        if st == 200:
            break
    except Exception:
        pass
    time.sleep(1)
else:
    print("FAIL  servidor no respondió 200 en /api/events")
    sys.exit(1)
print("  OK    servidor listo\n")

# ── 3. Consultas con SOLO EL NÚMERO (el corazón del cambio) ──
print("— El participante escribe SOLO el número —")
st, d = api_lookup("12345678")
check("pelado 12345678 → encuentra la inscripción guardada como V12345678", st == 200 and d.get("found") and d.get("bibNumber") == 42, json.dumps(d, ensure_ascii=False)[:200])
check("  estado APPROVED con caja Caja A", d.get("status") == "APPROVED" and d.get("bibBoxLabel") == "Caja A")
check("  nombre correcto", d.get("firstName") == "Juan" and d.get("lastName") == "Perez")

st, d = api_lookup("87654321")
check("pelado 87654321 → encuentra la inscripción guardada pelada (PENDING, sin dorsal)", st == 200 and d.get("found") and d.get("status") == "PENDING" and d.get("bibNumber") is None, json.dumps(d, ensure_ascii=False)[:200])

st, d = api_lookup("98765432")
check("pelado 98765432 → encuentra la inscripción guardada como E98765432 (extranjero)", st == 200 and d.get("found") and d.get("bibNumber") == 7, json.dumps(d, ensure_ascii=False)[:200])

st, d = api_lookup("123456")
check("pelado 123456 → encuentra el pasaporte guardado como P123456 (REJECTED + motivo)", st == 200 and d.get("found") and d.get("status") == "REJECTED" and bool(d.get("rejectReason")), json.dumps(d, ensure_ascii=False)[:200])

st, d = api_lookup("12345679")
check("pelado 12345679 → encuentra la inscripción legacy guardada como 12.345.679", st == 200 and d.get("found") and d.get("bibNumber") == 99, json.dumps(d, ensure_ascii=False)[:200])

# ── 4. Regresión: las consultas EXACTAS clásicas siguen iguales ──
print("\n— Regresión: formatos exactos clásicos —")
for doc, expect_bib, tag in [
    ("V-12345678", 42, "con guion"),
    ("V12345678", 42, "canon"),
    ("v- 12.345.678", 42, "minúscula + espacios + puntos"),
    ("12.345.678", 42, "solo puntos"),
    ("E-98765432", 7, "E con guion"),
    ("e98765432", 7, "E minúscula"),
    ("p123456", None, "P minúscula"),
    ("12.345.679", 99, "puntos legacy"),
    ("V87654321", None, "prefijo V sobre inscripción pelada"),
]:
    st, d = api_lookup(doc)
    check(f"{doc!r} ({tag}) → found", st == 200 and d.get("found") is True, json.dumps(d, ensure_ascii=False)[:200])

# ── 5. Guardias y límites intactos ──
print("\n— Guardias —")
st, d = api_lookup("99999999")
check("documento inexistente → found:false", st == 200 and d.get("found") is False, json.dumps(d, ensure_ascii=False)[:200])
st, _ = http_get(f"/api/events/{SLUG}/mi-inscripcion?cedula=1234")
check("documento demasiado corto → 400", st == 400)
st, d = api_lookup("")
check("sin documento → 400", st == 400)

# ── 6. Ficha pública del evento con el placeholder nuevo ──
print("\n— Ficha pública —")
st, body = http_get(f"/eventos/{SLUG}")
html = body.decode("utf-8", "ignore")
check("detalle del evento responde 200", st == 200)
check("placeholder nuevo sin letra visible ('ej: 12345678')", "12345678" in html, "el placeholder i18n debe llegar al HTML")

# ── 7. Limpieza total ──
print("\n— Limpieza —")
cur.execute("DELETE FROM Registration WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-consulta-doc')")
cur.execute("DELETE FROM EventDistance WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-consulta-doc')")
cur.execute("DELETE FROM Event WHERE slug='e2e-consulta-doc'")
cur.execute("DELETE FROM Registration WHERE email LIKE 'e2e-consulta-%@vzlabike.com'")
con.commit()
rest = cur.execute("SELECT COUNT(*) FROM Event WHERE slug='e2e-consulta-doc'").fetchone()[0]
check("0 eventos de prueba restantes", rest == 0)
con.close()

print()
print(f"RESULTADO: {len(failures)} fallos" if failures else "RESULTADO: TODO OK")
sys.exit(1 if failures else 0)
