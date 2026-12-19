#!/usr/bin/env python3
"""
E2E del PAQUETE DE DOCUMENTOS del correo de aprobación (liberación + reglamento).

Verifica contra el servidor de producción real (next start):
1. Evento de prueba COMPLETO (2 pestañas de distancia, 4 categorías — dupla y
   discapacidad incluidas —, cronograma de 3 ítems, ventana de inscripciones y
   cláusulas propias del organizador):
   - /api/events/<slug>/reglamento/pdf → 200 PDF con FICHA TÉCNICA DEL EVENTO
     (distancias, categorías, cronograma, ventana) + cláusulas propias.
   - /api/events/<slug>/liberacion/pdf → plantilla 200 y pre-rellenada con
     ?reg=&t= HMAC (datos del atleta, distancia, categoría, dorsal).
2. Evento REAL (21k-la-autopista, modo clásico sin pestañas): ficha con la
   distancia principal y sus 8 categorías; headers de descarga correctos.
3. URLs EXACTAS que pega el correo de aprobación (waiverPdfUrlFor +
   reglamentoPdfUrlFor) responden 200 PDF.
4. Limpieza total (evento de prueba + inscripción de prueba, cascada).
"""
import base64, hashlib, hmac, json, os, sqlite3, subprocess, sys, time, urllib.request, urllib.parse

DB = "db/custom.db"
BASE = os.environ.get("E2E_BASE", "http://localhost:3000")
SECRET = "vzlabike-admin-secret-key"  # fallback local (.env solo tiene DATABASE_URL)

failures = []

def check(name, cond, detail=""):
    print(("  OK  " if cond else "  FAIL") + f"  {name}" + (f" — {detail}" if detail and not cond else ""))
    if not cond:
        failures.append(name)

def get_bytes(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)"})
    with urllib.request.urlopen(req) as r:
        return r.status, dict((k.lower(), v) for k, v in r.headers.items()), r.read()

def hmac_token(reg_id):
    msg = f"waiver:{reg_id}".encode()
    return base64.urlsafe_b64encode(hmac.new(SECRET.encode(), msg, hashlib.sha256).digest()).decode().rstrip("=")

def pdf_text(path_or_bytes):
    if isinstance(path_or_bytes, bytes):
        open("/tmp/_chk.pdf", "wb").write(path_or_bytes)
        path_or_bytes = "/tmp/_chk.pdf"
    raw = subprocess.run(["pdftotext", path_or_bytes, "-"], capture_output=True, text=True, timeout=60).stdout
    # Normalizar: pdftotext corta líneas largas y los saltos romperían las
    # expectativas; además el PDF sanitiza el guión largo «—» a «-».
    return __import__("re").sub(r"\s+", " ", raw)

con = sqlite3.connect(DB)
con.row_factory = sqlite3.Row
cur = con.cursor()

# ── 0. Limpiar restos de corridas previas ──
cur.execute("DELETE FROM Registration WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-pdf-evento')")
cur.execute("DELETE FROM Category WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-pdf-evento')")
cur.execute("DELETE FROM EventDistance WHERE eventId IN (SELECT id FROM Event WHERE slug='e2e-pdf-evento')")
cur.execute("DELETE FROM Event WHERE slug='e2e-pdf-evento'")
cur.execute("DELETE FROM Registration WHERE email='e2e-pdf-test@vzlabike.com'")
con.commit()

# ── 1. Sembrar evento de prueba COMPLETO ──
EV_ID = "e2e-pdf-evento-id-001"
D1, D2 = "e2e-pdf-dist-21k", "e2e-pdf-dist-cam"
cur.execute("""
INSERT INTO Event (id, slug, title, sportType, date, location, description, distance,
  price, maxParticipants, currency, published, status, organizer, rules,
  cronograma, registrationOpensAt, registrationClosesAt, createdAt, updatedAt)
VALUES (?, 'e2e-pdf-evento', 'E2E MEDIA MARATON DE PRUEBA', 'running',
  1790000000000, 'Valencia, Venezuela', 'Evento de prueba E2E', '21K',
  25, 300, 'USD', 1, 'upcoming', 'Organizacion E2E',
  'Articulo 1: cada corredor firma la planilla de inscripcion.
Articulo 2: el tiempo limite de la prueba es de 3 horas.',
  '[{"hora":"06:00 AM","titulo":"Entrega de kits","detalle":"Punto de partida"},{"hora":"07:00 AM","titulo":"Salida 21K","detalle":""},{"hora":"09:30 AM","titulo":"Cierre de meta","detalle":"Tiempo limite 2:30"}]',
  1789000000000, 1789600000000, datetime('now'), datetime('now'))
""", (EV_ID,))
cur.execute("""
INSERT INTO EventDistance (id, eventId, label, modalidad, distanceKm, isRecreativa,
  maxParticipants, price, sortOrder, active) VALUES
 (?, ?, '21K', 'Carrera', 21.0, 0, 200, 25, 0, 1),
 (?, ?, 'Caminata 5K', '', NULL, 1, 100, 10, 1, 1)
""", (D1, EV_ID, D2, EV_ID))
cur.execute("""
INSERT INTO Category (id, eventId, name, minAge, maxAge, gender, modality,
  isDiscapacidad, price, sortOrder, distanceId) VALUES
 ('e2e-pdf-cat-1', ?, 'Elite Masculino', 18, 39, 'M', 'INDIVIDUAL', 0, 0, 0, ?),
 ('e2e-pdf-cat-2', ?, 'Master F 40-49', 40, 49, 'F', 'INDIVIDUAL', 0, 0, 1, ?),
 ('e2e-pdf-cat-3', ?, 'Dupla Mixta', 18, 99, 'MIXTO', 'DUPLA', 0, 0, 2, ?),
 ('e2e-pdf-cat-4', ?, 'Discapacidad Visual', 0, 99, 'MIXTO', 'INDIVIDUAL', 1, 0, 3, ?)
""", (EV_ID, D1, EV_ID, D1, EV_ID, D1, EV_ID, D2))
con.commit()
print("Evento de prueba sembrado: e2e-pdf-evento (2 pestañas, 4 categorías, cronograma, ventana, rules)")

# ── 2. REGLAMENTO PDF del evento completo: ficha técnica ──
print("\n[1] Reglamento PDF del evento completo — ficha técnica del evento")
st, hd, body = get_bytes(f"{BASE}/api/events/e2e-pdf-evento/reglamento/pdf")
check("status 200", st == 200)
check("Content-Type application/pdf", hd.get("content-type") == "application/pdf")
check("Content-Disposition attachment", "attachment" in hd.get("content-disposition", ""))
check("filename reglamento-e2e-pdf-evento.pdf", "reglamento-e2e-pdf-evento.pdf" in hd.get("content-disposition", ""))
check("Content-Length presente y correcto", hd.get("content-length") == str(len(body)), f"{hd.get('content-length')} vs {len(body)}")
check("es un PDF real", body[:5] == b"%PDF-")
txt = pdf_text(body)
for needle in [
    "FICHA TÉCNICA DEL EVENTO",
    "DISTANCIAS Y MODALIDADES",
    "21K - Carrera · 21 km · Cupo: 200",
    "Caminata 5K - Recreativa / caminata · Cupo: 100",
    "CATEGORÍAS POR EDAD",
    "MASCULINO",
    "FEMENINO",
    "Elite (18-39)",
    "Master 40-49",
    "Mixto: Dupla (18+)",
    "CATEGORÍAS ESPECIALES",
    "Discapacidad Visual",
    "Mixto · todas las edades · Discapacidad",
    "CRONOGRAMA OFICIAL DEL EVENTO",
    "06:00 AM - Entrega de kits · Punto de partida",
    "07:00 AM - Salida 21K",
    "09:30 AM - Cierre de meta · Tiempo limite 2:30",
    "VENTANA DE INSCRIPCIONES",
    "Apertura de inscripciones:",
    "Cierre de inscripciones:",
    "hora de Venezuela",
    "REGLAMENTO GENERAL DE COMPETENCIA - RUNNING",
    "ARTÍCULO 1",
    "ARTÍCULO 12",
    "MONITOR LIVE",
    "20 (veinte) minutos",
    "POR ESCRITO",
    "DEPÓSITO DE 50 $",
    "DISPOSICIÓN FINAL Y ACEPTACIÓN OFICIAL",
    "Organización y Cronometraje Oficial",
    "vzlabikeandrun.com",
    "E2E MEDIA MARATON DE PRUEBA",
    "CLÁUSULAS PROPIAS DEL ORGANIZADOR",
    "Articulo 1: cada corredor firma",
    "tiempo limite de la prueba es de 3 horas",
]:
    check(f"contiene «{needle[:48]}»", needle in txt)
check("fecha del evento presente", "FECHA:" in txt.upper())
check("marcador de categorías JAMÁS visible en el PDF", "@@CATEGORIAS_PDF@@" not in txt)

# ── 3. LIBERACIÓN PDF: plantilla + pre-rellenada (firma HMAC) ──
print("\n[2] Liberación PDF — plantilla y pre-rellenada del evento de prueba")
st, hd, body = get_bytes(f"{BASE}/api/events/e2e-pdf-evento/liberacion/pdf")
check("plantilla status 200", st == 200)
check("plantilla es PDF", body[:5] == b"%PDF-")
check("filename liberacion-e2e-pdf-evento.pdf", "liberacion-e2e-pdf-evento.pdf" in hd.get("content-disposition", ""))
tpl = pdf_text(body)
check("plantilla lleva el nombre del evento", "E2E MEDIA MARATON DE PRUEBA" in tpl)
check("plantilla SIN datos personales", "Juan Pérez" not in tpl)

REG_ID = "e2e-pdf-reg-0001"
cur.execute("""
INSERT INTO Registration (id, eventId, firstName, lastName, email, phone, idNumber,
  gender, dateOfBirth, shirtSize, category, status, paymentMethod, paymentRef,
  waiverAccepted, distanceLabel, bibNumber, bibBoxLabel, createdAt, updatedAt)
VALUES (?, ?, 'Juan', 'Pérez', 'e2e-pdf-test@vzlabike.com', '04121234567', 'V-12345678',
  'M', '1990-05-20', 'M', 'Master F 40-49', 'APPROVED', 'pago_movil', 'E2E-REF-0001',
  1, '21K', 42, 'Caja 1-99', datetime('now'), datetime('now'))
""", (REG_ID, EV_ID))
con.commit()
sig = urllib.parse.quote(hmac_token(REG_ID))
st, hd, body = get_bytes(f"{BASE}/api/events/e2e-pdf-evento/liberacion/pdf?reg={REG_ID}&t={sig}")
check("pre-rellenada status 200", st == 200)
check("filename con sufijo -atleta", "liberacion-e2e-pdf-evento-atleta.pdf" in hd.get("content-disposition", ""))
txt2 = pdf_text(body)
for needle in ["Juan Pérez", "V-12345678", "E2E MEDIA MARATON DE PRUEBA", "21K", "Master F 40-49", "42", "No reembolso", "No transferibilidad", "Declaro de manera libre, espontánea y voluntaria"]:
    check(f"pre-rellenada contiene «{needle[:30]}»", needle in txt2)

# Firma inválida → plantilla (nunca datos personales)
st, hd, body = get_bytes(f"{BASE}/api/events/e2e-pdf-evento/liberacion/pdf?reg={REG_ID}&t=firma-mala")
check("firma inválida → plantilla 200", st == 200)
check("firma inválida SIN datos personales", "Juan Pérez" not in pdf_text(body))

# ── 4. Evento REAL (modo clásico): ficha con distancia principal y categorías ──
print("\n[3] Reglamento PDF del evento real 21k-la-autopista (modo clásico)")
st, hd, body = get_bytes(f"{BASE}/api/events/21k-la-autopista/reglamento/pdf")
check("status 200", st == 200)
txt3 = pdf_text(body)
check("ficha técnica presente", "FICHA TÉCNICA DEL EVENTO" in txt3)
check("distancia principal", "21K - Carrera" in txt3)
check("cuadrícula de categorías (clásico)", "CATEGORÍAS DEL EVENTO" in txt3)
check("chips compactos de categorías", "Elite (18-39)" in txt3 and "Master 60+" in txt3)
check("sin cronograma (BD vacía) → sección omitida", "CRONOGRAMA OFICIAL" not in txt3)
check("sin ventana (BD vacía) → sección omitida", "VENTANA DE INSCRIPCIONES" not in txt3)
check("normativa World Athletics", "World Athletics" in txt3)

# ── 5. Las URLs EXACTAS que pega el correo de aprobación responden PDF ──
print("\n[4] URLs del correo de aprobación (waiverPdfUrlFor / reglamentoPdfUrlFor)")
# Respeta E2E_BASE (como el resto de las suites): antes estaba fijo al
# servidor de desarrollo :3000 y fallaba con «Connection refused» cuando
# ese proceso no está corriendo (p. ej. pruebas contra next start :3001).
APP = os.environ.get("E2E_BASE", "http://localhost:3000")
mail_waiver = f"{APP}/api/events/e2e-pdf-evento/liberacion/pdf?reg={REG_ID}&t={sig}"
mail_reglamento = f"{APP}/api/events/e2e-pdf-evento/reglamento/pdf"
st, hd, body = get_bytes(mail_waiver)
check(f"waiverUrl del correo → 200 PDF ({len(body)} bytes)", st == 200 and body[:5] == b"%PDF-")
st, hd, body = get_bytes(mail_reglamento)
check(f"reglamentoUrl del correo → 200 PDF ({len(body)} bytes)", st == 200 and body[:5] == b"%PDF-")

# ── 6. Página pública del reglamento intacta (llamador existente sin ficha) ──
print("\n[5] Página pública del evento: sección reglamento sin cambios")
st, hd, body = get_bytes(f"{BASE}/api/events/e2e-pdf-evento")
check("API pública del evento 200", st == 200)
data = json.loads(body)
check("API pública expone rules", "rules" in data)

# ── 7. Limpieza total ──
cur.execute("DELETE FROM Registration WHERE eventId=?", (EV_ID,))
cur.execute("DELETE FROM Category WHERE eventId=?", (EV_ID,))
cur.execute("DELETE FROM EventDistance WHERE eventId=?", (EV_ID,))
cur.execute("DELETE FROM Event WHERE id=?", (EV_ID,))
cur.execute("DELETE FROM Registration WHERE email='e2e-pdf-test@vzlabike.com'")
con.commit()
left = cur.execute("SELECT COUNT(*) c FROM Event WHERE slug='e2e-pdf-evento'").fetchone()["c"]
check("limpieza: evento de prueba eliminado", left == 0)

print()
if failures:
    print(f"RESULTADO: {len(failures)} FALLOS: {failures}")
    sys.exit(1)
print("RESULTADO: TODO OK — paquete de PDF del correo completo y con la ficha del evento")
