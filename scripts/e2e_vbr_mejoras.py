#!/usr/bin/env python3
"""
E2E de las mejoras VBR contra servidor real (next start):

1. LISTADO DE INSCRITOS — filtro y orden por MODALIDAD (sincronizado con
   las pestañas del evento) + búsqueda por CÉDULA pelada dentro del listado.
2. PDFs con MEMBRETE: liberación (1 SOLA HOJA, logo VBR + miniatura del
   evento, datos del atleta y dorsal) y reglamento (logo + miniatura,
   ficha técnica intacta) — verificación dura con pdfimages/pdftotext.
3. Guía del CHIP servida como asset estático (/chip-guia.jpg) para el correo.
4. Regresión del flujo de aprobación (PATCH → APPROVED + dorsal asignado).
5. Limpieza total de los datos de prueba (0 filas e2e restantes).
"""
import json, os, re, sqlite3, subprocess, sys, time, urllib.request, urllib.parse
import hmac, hashlib, base64

DB = "db/custom.db"
BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
SLUG = "e2e-vbr-mejoras"

failures = []

def check(name, cond, detail=""):
    print(("  OK  " if cond else "  FAIL") + f"  {name}" + (f" — {detail}" if detail and not cond else ""))
    if not cond:
        failures.append(name)

def http(url, method="GET", body=None, headers=None, timeout=60):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method,
        headers={"Content-Type": "application/json", **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read(), r.headers
    except urllib.error.HTTPError as e:
        return e.code, e.read(), e.headers
    except Exception as e:
        return 0, str(e).encode(), None

# ── 0. Limpieza previa ──
con = sqlite3.connect(DB)
cur = con.cursor()
cur.execute("DELETE FROM Registration WHERE eventId IN (SELECT id FROM Event WHERE slug=?)", (SLUG,))
cur.execute("DELETE FROM Category WHERE eventId IN (SELECT id FROM Event WHERE slug=?)", (SLUG,))
cur.execute("DELETE FROM EventDistance WHERE eventId IN (SELECT id FROM Event WHERE slug=?)", (SLUG,))
cur.execute("DELETE FROM Event WHERE slug=?", (SLUG,))
con.commit()

# ── 1. Sembrar evento con 2 MODALIDADES + categorías + inscripciones ──
EV = "e2e-vbr-mejoras-id"
D1 = "e2e-dist-carrera"   # CARRERA 10K
D2 = "e2e-dist-caminata"  # CAMINATA 5K
cur.execute("""INSERT INTO Event (id, slug, title, sportType, date, location, description,
  distance, price, maxParticipants, currency, published, status, organizer, imageUrl, createdAt, updatedAt)
  VALUES (?, ?, 'E2E VBR MEJORAS', 'running', 1790000000000, 'Valencia',
  'x', '10K', 10, 100, 'USD', 1, 'upcoming', 'E2E VBR', '/event-21k-autopista.jpg', datetime('now'), datetime('now'))""",
  (EV, SLUG))
for did, label, km, sort in [(D1, "CARRERA 10K", 10.0, 0), (D2, "CAMINATA 5K", 5.0, 1)]:
    cur.execute("""INSERT INTO EventDistance (id, eventId, label, modalidad, distanceKm, isRecreativa,
      maxParticipants, price, sortOrder, active)
      VALUES (?, ?, ?, 'Carrera', ?, 0, 100, 10, ?, 1)""", (did, EV, label, km, sort))
# Categorías: 2 por modalidad (tramos de dorsales)
cur.execute("""INSERT INTO Category (id, eventId, name, minAge, maxAge, gender, distanceId, sortOrder)
  VALUES ('e2e-cat-1', ?, 'Abierta 10K', 0, 99, 'MIXTO', ?, 0)""", (EV, D1))
cur.execute("""INSERT INTO Category (id, eventId, name, minAge, maxAge, gender, distanceId, sortOrder)
  VALUES ('e2e-cat-2', ?, 'Abierta 5K', 0, 99, 'MIXTO', ?, 1)""", (EV, D2))
# 4 inscripciones: 2 por modalidad, con formatos de cédula variados
def seed_reg(rid, cat_id, dist_id, dlabel, ced, first, last):
    cur.execute("""INSERT INTO Registration (id, createdAt, eventId, categoryId, distanceId, distanceLabel,
      discapacidad, registrationType, documentType, pais, estado, ciudad, club, totalAmount, totalAmountBs,
      bcvRate, currency, paymentMethod, paymentRef, status, rejectReason, bibBoxLabel, waiverAccepted,
      category, firstName, lastName, email, phone, idNumber, gender, dateOfBirth, updatedAt)
      VALUES (?, datetime('now'), ?, ?, ?, ?, 0, 'INDIVIDUAL', 'CEDULA', 'Venezuela', 'X', 'X', '',
      10, 0, 0, 'USD', 'pago-movil', ?, 'PENDING', '', '', 1, ?, ?, ?, ?, ?, ?, 'F', '1990-01-01', datetime('now'))""",
      (rid, EV, cat_id, dist_id, dlabel, f"REF-{rid[-4:]}", cat_id, first, last, f"{last.lower()}@e2e.vzla", "0400", ced))
seed_reg("e2e-reg-1", "e2e-cat-1", D1, "CARRERA 10K", "V12345678", "Juana", "Carrera")
seed_reg("e2e-reg-2", "e2e-cat-2", D2, "CAMINATA 5K", "V-87654321", "Rosa", "Caminata")
seed_reg("e2e-reg-3", "e2e-cat-1", D1, "CARRERA 10K", "E98765432", "Elena", "Extranjera")
seed_reg("e2e-reg-4", "e2e-cat-2", D2, "CAMINATA 5K", "P123456", "Paola", "Pasaporte")
con.commit()

# ── 2. Servidor listo + login admin ──
print("Esperando servidor …")
for _ in range(60):
    try:
        st, _, _ = http(f"{BASE}/api/events", timeout=10)
        if st == 200:
            break
    except Exception:
        pass
    time.sleep(1)
else:
    print("FAIL  servidor no respondió")
    sys.exit(1)
print("  OK    servidor listo")

def login():
    req = urllib.request.Request(f"{BASE}/api/admin/auth",
        data=json.dumps({"password": os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"}).encode(),
        method="POST", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        m = re.search(r"admin_token=([^;]+)", r.headers.get("Set-Cookie", ""))
        return f"admin_token={m.group(1)}" if m else ""

try:
    cookie = login()
    check("login admin (cookie Set-Cookie)", cookie != "")
    H = {"Cookie": cookie}

    # ── 3. Endpoint de modalidades (sincronizado con las pestañas del evento) ──
    st, body, _ = http(f"{BASE}/api/admin/events/{EV}/distances", headers=H)
    dists = {}
    try:
        dists = json.loads(body.decode())
    except Exception:
        pass
    labels = [d.get("label") for d in dists.get("distances", [])]
    check("GET distances → 200 con las 2 pestañas", st == 200 and set(labels) == {"CARRERA 10K", "CAMINATA 5K"}, f"{st} {labels}")
    check("GET distances → ids de pestaña correctos", set(d.get("id") for d in dists.get("distances", [])) == {D1, D2})

    # ── 4. FILTRO por modalidad en el listado de inscritos ──
    def list_regs(**extra):
        q = {"eventId": EV, "status": "todos", "limit": "50"}
        q.update({k: str(v) for k, v in extra.items()})
        st, body, _ = http(f"{BASE}/api/admin/registrations?{urllib.parse.urlencode(q)}", headers=H)
        try:
            data = json.loads(body.decode())
        except Exception:
            data = {}
        return st, data

    st, data = list_regs()
    ids = sorted(r["id"] for r in data.get("registrations", []))
    check("listado sin filtro → las 4 inscripciones", st == 200 and ids == ["e2e-reg-1", "e2e-reg-2", "e2e-reg-3", "e2e-reg-4"], f"{st} {ids}")

    st, data = list_regs(distanceId=D1, distanceLabel="CARRERA 10K")
    ids = sorted(r["id"] for r in data.get("registrations", []))
    check("filtro modalidad CARRERA 10K → solo sus 2", st == 200 and ids == ["e2e-reg-1", "e2e-reg-3"], f"{ids}")
    lbls = set((r.get("distanceLabel") or "") for r in data.get("registrations", []))
    check("filas traen modalidad (distanceLabel)", lbls == {"CARRERA 10K"}, str(lbls))

    st, data = list_regs(distanceId=D2, distanceLabel="CAMINATA 5K")
    ids = sorted(r["id"] for r in data.get("registrations", []))
    check("filtro modalidad CAMINATA 5K → solo sus 2", st == 200 and ids == ["e2e-reg-2", "e2e-reg-4"], f"{ids}")

    # ── 5. ORDEN por modalidad (A-Z: CAMINATA < CARRERA) ──
    st, data = list_regs(sort="modalidad")
    order = [(r.get("distanceLabel") or "") for r in data.get("registrations", [])]
    check("orden por modalidad: primero CAMINATA 5K (A-Z)", st == 200 and order[:2] == ["CAMINATA 5K", "CAMINATA 5K"] and order[2:] == ["CARRERA 10K", "CARRERA 10K"], str(order))
    st, data = list_regs()  # sin sort → histórico (createdAt DESC, misma marca → orden de inserción inverso posible)
    check("orden por defecto intacto (4 filas)", st == 200 and len(data.get("registrations", [])) == 4)

    # ── 6. BÚSQUEDA por cédula pelada (y con prefijo) dentro del listado ──
    st, data = list_regs(search="12345678")
    ids = [r["id"] for r in data.get("registrations", [])]
    check("buscar SOLO el número 12345678 → encuentra V12345678", st == 200 and ids == ["e2e-reg-1"], str(ids))
    st, data = list_regs(search="87654321")
    ids = [r["id"] for r in data.get("registrations", [])]
    check("buscar 87654321 pelado → encuentra V-87654321", st == 200 and ids == ["e2e-reg-2"], str(ids))
    st, data = list_regs(search="P123456")
    ids = [r["id"] for r in data.get("registrations", [])]
    check("buscar pasaporte P123456 → encuentra", st == 200 and ids == ["e2e-reg-4"], str(ids))
    # búsqueda CON filtro de modalidad activo (todo conectado)
    st, data = list_regs(search="87654321", distanceId=D2, distanceLabel="CAMINATA 5K")
    ids = [r["id"] for r in data.get("registrations", [])]
    check("búsqueda + filtro modalidad combinados", st == 200 and ids == ["e2e-reg-2"], str(ids))

    # ── 7. PDFs con membrete contra el servidor real ──
    st, b, hdr = http(f"{BASE}/api/events/{urllib.parse.quote(SLUG)}/liberacion/pdf", timeout=90)
    check("liberación plantilla → 200 application/pdf", st == 200 and "pdf" in (hdr.get("Content-Type") or "").lower(), f"{st}")
    with open("/tmp/e2e-lib-plantilla.pdf", "wb") as f:
        f.write(b)

    st, b, hdr = http(f"{BASE}/api/events/{urllib.parse.quote(SLUG)}/reglamento/pdf", timeout=90)
    check("reglamento → 200 application/pdf", st == 200 and "pdf" in (hdr.get("Content-Type") or "").lower(), f"{st}")
    with open("/tmp/e2e-reg.pdf", "wb") as f:
        f.write(b)

    # Aprobar reg-1 (flujo real) → PDF pre-rellenado de la aprobación
    st, body, _ = http(f"{BASE}/api/admin/registrations/e2e-reg-1", "PATCH", {"status": "APPROVED"},
                       headers={**H, "Origin": BASE})
    resp = {}
    try:
        resp = json.loads(body.decode())
    except Exception:
        pass
    check("PATCH aprobar → 200 + APPROVED", st == 200 and resp.get("status") == "APPROVED", f"{st} {json.dumps(resp)[:200]}")
    check("dorsal asignado (regresión intacta)", resp.get("bibNumber") is not None, json.dumps(resp)[:300])

    # PDFs: conteo de páginas e imágenes embebidas (evidencia dura)
    def pdfinfo(path):
        out = subprocess.run(["pdfinfo", path], capture_output=True, text=True).stdout
        pages = int(re.search(r"Pages:\s+(\d+)", out).group(1)) if re.search(r"Pages:\s+(\d+)", out) else -1
        imgs = subprocess.run(["pdfimages", "-list", path], capture_output=True, text=True).stdout
        n_imgs = len([l for l in imgs.splitlines() if re.match(r"\s+\d+\s+\d+\s+image", l)])
        return pages, n_imgs

    # Token HMAC del paquete de aprobación (mismo secreto/token-hmac que la app)
    def waiver_token(reg_id):
        secret = os.environ.get("AUTH_SECRET") or os.environ.get("TOKEN_SECRET") or "vzlabike-admin-secret-key"
        sig = hmac.new(secret.encode(), f"waiver:{reg_id}".encode(), hashlib.sha256).digest()
        return base64.urlsafe_b64encode(sig).rstrip(b"=").decode()

    st, b, hdr = http(
        f"{BASE}/api/events/{urllib.parse.quote(SLUG)}/liberacion/pdf?reg=e2e-reg-1&t={urllib.parse.quote(waiver_token('e2e-reg-1'))}",
        timeout=90,
    )
    check("liberación PRE-RELLENADA (correo) → 200 application/pdf", st == 200 and "pdf" in (hdr.get("Content-Type") or "").lower(), f"{st}")
    with open("/tmp/e2e-lib-atleta.pdf", "wb") as f:
        f.write(b)
    pages_at, imgs_at = pdfinfo("/tmp/e2e-lib-atleta.pdf")
    check("liberación PRE-RELLENADA → 1 SOLA HOJA", pages_at == 1, f"pages={pages_at}")
    check("liberación PRE-RELLENADA → membrete embebido (≥2 imágenes)", imgs_at >= 2, f"imgs={imgs_at}")
    lib_txt = subprocess.run(["pdftotext", "/tmp/e2e-lib-atleta.pdf", "-"], capture_output=True, text=True).stdout
    check("liberación: datos del atleta y dorsal en el PDF", "Juana" in lib_txt and "V12345678" in lib_txt and "Dorsal: #" in lib_txt, lib_txt[:200])
    check("liberación: 100% VBR sin terceros (sin CAF/Abbott)", not re.search(r"caf|abbott", lib_txt, re.I))

    pages_lib, imgs_lib = pdfinfo("/tmp/e2e-lib-plantilla.pdf")
    check("liberación plantilla → 1 SOLA HOJA", pages_lib == 1, f"pages={pages_lib}")
    check("liberación → logo + miniatura embebidos (≥2 imágenes)", imgs_lib >= 2, f"imgs={imgs_lib}")

    pages_reg, imgs_reg = pdfinfo("/tmp/e2e-reg.pdf")
    check("reglamento generado", pages_reg >= 1, f"pages={pages_reg}")
    check("reglamento → logo + miniatura embebidos (≥2 imágenes)", imgs_reg >= 2, f"imgs={imgs_reg}")
    reg_txt = subprocess.run(["pdftotext", "/tmp/e2e-reg.pdf", "-"], capture_output=True, text=True).stdout
    check("reglamento: ficha técnica del evento presente", "DISTANCIAS Y MODALIDADES" in reg_txt and "CAMINATA 5K" in reg_txt, reg_txt[:150])

    # Guía del chip servida como asset estático (el correo la referencia)
    st, b, hdr = http(f"{BASE}/chip-guia.jpg", timeout=30)
    check("chip-guia.jpg → 200 image/jpeg", st == 200 and "image/jpeg" in (hdr.get("Content-Type") or "").lower(), f"{st}")
    st, b, hdr = http(f"{BASE}/logo-vbr-horizontal.png", timeout=30)
    check("logo-vbr-horizontal.png → 200 image/png", st == 200 and "image/png" in (hdr.get("Content-Type") or "").lower(), f"{st}")

finally:
    # ── 8. Limpieza total ──
    cur.execute("DELETE FROM Registration WHERE eventId IN (SELECT id FROM Event WHERE slug=?)", (SLUG,))
    cur.execute("DELETE FROM Category WHERE eventId IN (SELECT id FROM Event WHERE slug=?)", (SLUG,))
    cur.execute("DELETE FROM EventDistance WHERE eventId IN (SELECT id FROM Event WHERE slug=?)", (SLUG,))
    cur.execute("DELETE FROM Event WHERE slug=?", (SLUG,))
    con.commit()
    left_ev = cur.execute("SELECT COUNT(*) FROM Event WHERE slug=?", (SLUG,)).fetchone()[0]
    left_rg = cur.execute("SELECT COUNT(*) FROM Registration WHERE id LIKE 'e2e-reg-%'").fetchone()[0]
    con.close()
    check("limpieza: 0 eventos e2e restantes", left_ev == 0 and left_rg == 0, f"ev={left_ev} reg={left_rg}")

print("\n" + ("TODO OK" if len(failures) == 0 else f"{len(failures)} FALLOS: {failures}"))
sys.exit(0 if len(failures) == 0 else 1)
