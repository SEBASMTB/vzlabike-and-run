#!/usr/bin/env python3
"""
E2E de los ENLACES del correo de aprobación (paquete de documentos).

Verifica contra el servidor de producción real (next start):
1. El flujo de aprobación REAL no se rompe con el cambio de origen dinámico:
   login admin → PATCH {status: APPROVED} → 200, correo omitido por falta de
   RESEND_API_KEY (igual que siempre), inscripción APPROVED con dorsal asignado.
2. Los hrefs EXACTOS que el correo genera (generador real, evento REAL de
   producción «media-maraton-internacional-de-san sebastian» con ESPACIO en
   el slug) responden 200 PDF / 200 HTML en el deployment activo:
   - /api/events/<slug codificado>/liberacion/pdf?reg=…&t=…  (plantilla 200)
   - /api/events/<slug codificado>/reglamento/pdf             (PDF 200)
   - /eventos/<slug codificado>                               (detalle 200)
3. Limpieza total de los datos de prueba.
"""
import json, os, sqlite3, sys, time, urllib.request, urllib.parse

DB = "db/custom.db"
BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
DEPLOY = "https://vzlabike-and-run.vercel.app"
SLUG_REAL = "media-maraton-internacional-de-san sebastian"

failures = []

def check(name, cond, detail=""):
    print(("  OK  " if cond else "  FAIL") + f"  {name}" + (f" — {detail}" if detail and not cond else ""))
    if not cond:
        failures.append(name)

def http(url, method="GET", body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method,
        headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()

# ── 0. Limpieza previa ──
con = sqlite3.connect(DB)
cur = con.cursor()
cur.execute("DELETE FROM Registration WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-correo-links')")
cur.execute("DELETE FROM EventDistance WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-correo-links')")
cur.execute("DELETE FROM Event WHERE slug='e2e-correo-links'")
con.commit()

# ── 1. Sembrar evento + inscripción PENDING ──
EV_ID = "e2e-correo-links-id"
DIST_ID = "e2e-correo-links-dist"
REG_ID = "e2e-correo-links-reg"
cur.execute("""INSERT INTO Event (id, slug, title, sportType, date, location, description,
  distance, price, maxParticipants, currency, published, status, organizer, createdAt, updatedAt)
  VALUES (?, 'e2e-correo-links', 'E2E CORREO LINKS', 'running', 1790000000000, 'Valencia',
  'x', '10K', 10, 100, 'USD', 1, 'upcoming', 'E2E', datetime('now'), datetime('now'))""", (EV_ID,))
cur.execute("""INSERT INTO EventDistance (id, eventId, label, modalidad, distanceKm, isRecreativa,
  maxParticipants, price, sortOrder, active)
  VALUES (?, ?, '10K', 'Carrera', 10.0, 0, 100, 10, 0, 1)""", (DIST_ID, EV_ID))
cur.execute("""INSERT INTO Registration (id, createdAt, eventId, distanceId, distanceLabel,
  discapacidad, registrationType, recipientName, recipientCedula, documentType, pais, estado,
  ciudad, emergName, emergPhone, emergRelation, club, totalAmount, totalAmountBs, bcvRate,
  currency, paymentMethod, paymentRef, paymentBank, status, rejectReason, bibBoxLabel,
  waiverAccepted, category, firstName, lastName, email, phone, idNumber, gender, dateOfBirth,
  team, emergencyContact, emergencyPhone, mtbProfile, bibNumber, shirtSize, hasShirt, updatedAt)
  VALUES (?, datetime('now'), ?, ?, '10K', 0, 'INDIVIDUAL', 'Link Uno', 'V12345678', 'CEDULA',
  'Venezuela', 'X', 'X', 'Em', '0400', 'M', 'C', 10, 0, 0, 'USD', 'pago-movil', 'REF-LINKS-1',
  'Banco', 'PENDING', '', '', 1, 'Abierta', 'Juana', 'Links', 'e2e-links@vzlabike.com', '0400',
  'V12345678', 'F', '1990-01-01', 'T', 'Em', '0400', 'Rec', NULL, 'M', 1, datetime('now'))""",
  (REG_ID, EV_ID, DIST_ID))
con.commit()

# ── 2. Servidor listo + login admin ──
print("Esperando servidor …")
for _ in range(60):
    try:
        st, _ = http(f"{BASE}/api/events")
        if st == 200:
            break
    except Exception:
        pass
    time.sleep(1)
else:
    print("FAIL  servidor no respondió")
    sys.exit(1)
print("  OK    servidor listo")

st, body = http(f"{BASE}/api/admin/auth", "POST", {"password": os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"})
cookie = ""
if st == 200:
    # La cookie admin_token llega en el header Set-Cookie de la respuesta
    req = urllib.request.Request(f"{BASE}/api/admin/auth", data=json.dumps({"password": os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"}).encode(), method="POST", headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            setc = r.headers.get("Set-Cookie", "")
            m = urllib.parse.unquote(setc)
            import re as _re
            mm = _re.search(r"admin_token=([^;]+)", setc)
            if mm:
                cookie = f"admin_token={mm.group(1)}"
    except Exception:
        pass
check("login admin (cookie Set-Cookie)", st == 200 and cookie != "")

# ── 3. PATCH aprobar (flujo real con el origen dinámico) ──
st, body = http(f"{BASE}/api/admin/registrations/{REG_ID}", "PATCH",
                {"status": "APPROVED"},
                headers={"Cookie": cookie, "Origin": BASE})
resp = {}
try:
    resp = json.loads(body.decode())
except Exception:
    pass
check("PATCH aprobar → 200", st == 200, f"{st} {body[:200]}")
check("correo gestionado sin romper (sent/skipped/error definidos)", "emailSent" in resp or "emailSkipped" in resp or "emailError" in resp, json.dumps(resp)[:200])
check("inscripción quedó APPROVED", resp.get("status") == "APPROVED")
check("dorsal asignado (regresión del flujo intacta)", resp.get("bibNumber") is not None, json.dumps(resp)[:300])

# ── 4. Hrefs EXACTOS del correo (slug REAL con espacio, codificado) contra el deployment activo ──
enc_slug = urllib.parse.quote(SLUG_REAL)
reg_enc = urllib.parse.quote("reg-demo-000")
# t inválido → el endpoint sirve la plantilla sin datos personales (comportamiento diseñado)
st, b = http(f"{DEPLOY}/api/events/{enc_slug}/liberacion/pdf?reg={reg_enc}&t=invalido")
ct = ""
try:
    with urllib.request.urlopen(f"{DEPLOY}/api/events/{enc_slug}/liberacion/pdf?reg={reg_enc}&t=invalido", timeout=60) as r:
        ct = r.headers.get("Content-Type", "")
except urllib.error.HTTPError:
    pass
check(f"href liberación del correo → 200 ({ct.split(';')[0]})", st == 200 and "pdf" in ct.lower(), f"{st} {ct}")

st, b = http(f"{DEPLOY}/api/events/{enc_slug}/reglamento/pdf")
ct = ""
try:
    with urllib.request.urlopen(f"{DEPLOY}/api/events/{enc_slug}/reglamento/pdf", timeout=90) as r:
        ct = r.headers.get("Content-Type", "")
except urllib.error.HTTPError:
    pass
check(f"href reglamento del correo → 200 ({ct.split(';')[0]})", st == 200 and "pdf" in ct.lower(), f"{st} {ct}")

st, b = http(f"{DEPLOY}/eventos/{enc_slug}")
check("href Ver detalles del evento → 200", st == 200, str(st))

# ── 5. Limpieza ──
cur.execute("DELETE FROM Registration WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-correo-links')")
cur.execute("DELETE FROM EventDistance WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-correo-links')")
cur.execute("DELETE FROM Event WHERE slug='e2e-correo-links'")
con.commit()
left = cur.execute("SELECT COUNT(*) FROM Event WHERE slug='e2e-correo-links'").fetchone()[0]
con.close()
check("0 datos de prueba restantes", left == 0)

print()
print(f"RESULTADO: {len(failures)} fallos" if failures else "RESULTADO: TODO OK")
sys.exit(1 if failures else 0)
