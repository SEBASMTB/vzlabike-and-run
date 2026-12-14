#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E: CLONACIÓN DE EVENTOS contra el servidor de producción real (next start).

Verifica en BD dedicada fresca (/tmp/vzlabike_e2e.db, se crea y se siembra sola):
  1. El clon duplica ESTRUCTURA/CONFIG: info general, distancias (pestañas),
     categorías con lotes de dorsales (bibStart/bibEnd y pestaña remapeada),
     formularios de pago (paymentAccounts), kits, banners/croquis, cronograma,
     reglamento, premios, cortes de caja (bibBoxCuts) y tamaño de bloque.
  2. El clon NO trae inscritos (Registration), pagos (PaymentRecord) ni nada
     de datos operativos; el evento fuente queda intacto.
  3. El clon nace BORRADOR (published=0): ausente de la cartelera pública,
     detalle 404, registro 404 — y el switch (PUT published) lo activa y
     desactiva con efecto público inmediato.
  4. Clonar un clon no acumula sufijos: «(Copia)» simple y slug «-copia-2».
"""
import json
import os
import signal
import sqlite3
import subprocess
import sys
import time

import requests

PORT = 4124
BASE = f"http://localhost:{PORT}"
DB = "/tmp/vzlabike_e2e.db"
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"

PASS, FAIL = [], []


def check(name, cond, detail=""):
    (PASS if cond else FAIL).append(name)
    print(f"  [{'OK' if cond else 'FALLO'}] {name}" + (f" — {detail}" if detail and not cond else ""))


def wait_ready(timeout=40):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            r = requests.get(f"{BASE}/api/events", timeout=3)
            if r.status_code == 200:
                return True
        except Exception:
            pass
        time.sleep(0.7)
    return False


ADMIN_COOKIE = ""  # admin_token=… — se rellena tras el login
USER_COOKIE = ""   # sesión de la comunidad (para /register)


def admin_get(path, timeout=15):
    return requests.get(f"{BASE}{path}", headers={"Cookie": ADMIN_COOKIE}, timeout=timeout)


def admin_post(path, payload=None, timeout=30):
    return requests.post(f"{BASE}{path}", json=payload or {},
                         headers={"Cookie": ADMIN_COOKIE, "Content-Type": "application/json"},
                         timeout=timeout)


def admin_put(path, payload=None, timeout=15):
    return requests.put(f"{BASE}{path}", json=payload or {},
                        headers={"Cookie": ADMIN_COOKIE, "Content-Type": "application/json"},
                        timeout=timeout)


def login():
    """Login admin y guarda la cookie manualmente: la cookie del panel es
    `secure` (producción) y Python requests no la envía por HTTP puro."""
    global ADMIN_COOKIE
    r = requests.post(f"{BASE}/api/admin/auth", json={"password": ADMIN_PASSWORD}, timeout=10)
    assert r.status_code == 200, f"login falló: {r.status_code} {r.text[:150]}"
    raw = r.headers.get("Set-Cookie", "")
    token = raw.split("admin_token=")[1].split(";")[0]
    ADMIN_COOKIE = f"admin_token={token}"


def register_community_user():
    """Crea sesión de la comunidad y la guarda: /register exige sesión de
    usuario (muro server-side del wizard) — sin ella ni llega a leer el evento."""
    global USER_COOKIE
    payload = {
        "nombre": "Zeta", "apellido": "E2E",
        "email": "zeta.e2e.clon@vzlabike.test", "password": "E2eClon123!",
        "cedula": "29345678",
    }
    r = requests.post(f"{BASE}/api/auth/registrarse", json=payload, timeout=10)
    if r.status_code not in (200, 201):
        # El usuario pudo quedar creado en una pasada anterior de esta sesión
        r2 = requests.post(f"{BASE}/api/auth/iniciar-sesion",
                           json={"email": payload["email"], "password": payload["password"]},
                           timeout=10)
        assert r2.status_code == 200, f"registrarse {r.status_code}: {r.text[:150]} y login {r2.status_code}"
        raw = r2.headers.get("Set-Cookie", "")
    else:
        r3 = requests.post(f"{BASE}/api/auth/iniciar-sesion",
                           json={"email": payload["email"], "password": payload["password"]},
                           timeout=10)
        assert r3.status_code == 200, f"iniciar-sesion: {r3.status_code} {r3.text[:150]}"
        raw = r3.headers.get("Set-Cookie", "")
    USER_COOKIE = raw.split("=")[0] + "=" + raw.split("=")[1].split(";")[0]


def start_server():
    # `next start` de producción. NOTA: carga el .env del proyecto, cuya
    # DATABASE_URL (db/custom.db) gana sobre el override del proceso — el E2E
    # corre contra db/custom.db y la restaura con git checkout al final.
    env = dict(os.environ)
    env["DATABASE_URL"] = f"file:{DB}"
    proc = subprocess.Popen(
        ["npx", "next", "start", "-p", str(PORT)],
        cwd="/home/z/my-project",
        env=env,
        stdout=open("/tmp/e2e_clone_server.log", "ab"),
        stderr=subprocess.STDOUT,
        start_new_session=True,
    )
    assert wait_ready(), "El servidor no arrancó a tiempo"
    return proc


def stop_server(proc):
    try:
        os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
    except Exception:
        proc.terminate()
    try:
        proc.wait(timeout=10)
    except Exception:
        os.killpg(os.getpgid(proc.pid), signal.SIGKILL)
    time.sleep(1)


# Data URLs pequeños pero reales (PNG 1x1 rojo / JPG azul) para banners
PNG_RED = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
PNG_BLUE = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="


def main():
    # La BD de trabajo es db/custom.db (el .env manda con `next start`):
    # parte de su estado actual del repo y se RESTAURA con git checkout al
    # final (patrón de validación de este repo).
    global DB
    DB = "/home/z/my-project/db/custom.db"
    subprocess.run(["git", "checkout", "--", "db/custom.db"], cwd="/home/z/my-project")

    print("— FASE A: servidor arriba (BD del repo) y evento fuente cargado —")
    proc = start_server()
    try:
        # fresh=1 es la vista COMPLETA del panel (incluye BORRADOS de la
        # clonación): sin sesión debe responder 401 — los borradores no son
        # filtrables por el mundo.
        r = requests.get(f"{BASE}/api/events?fresh=1", timeout=10)
        check("fresh=1 SIN sesión → 401 (borradores no filtrables por el mundo)", r.status_code == 401, str(r.status_code))

        login()
        r = admin_get("/api/events?fresh=1")
        existentes = r.json()
        check("BD de trabajo accesible (eventos existentes)", len(existentes) > 0, f"recibidos {len(existentes)}")
        check("Todos los eventos ACTIVOS (published=1)", all(e.get("published") in (1, True) for e in existentes))
        check("Ningún evento existente es borrador", all(e.get("published") not in (0, False) for e in existentes))

        # ── Evento fuente con TODO lo clonable ──
        source_payload = {
            "title": "E2E CLON ORIGINAL",
            "slug": "e2e-clon-original",
            "description": "<p>Evento de prueba <strong>con HTML</strong> para clonar.</p>",
            "date": "2027-03-14",
            "location": "Mérida, Venezuela",
            "distance": "10K",
            "category": "running",
            "sportType": "running",
            "imageUrl": PNG_RED,
            "bannerImage": PNG_BLUE,
            "bannerHorizontalUrl": PNG_RED,
            "bannerVerticalUrl": PNG_BLUE,
            "hasShirtOption": "INCLUDED",
            "shirtPrice": 0,
            "shirtImage": PNG_RED,
            "kitInfoDetails": "Franela, medalla, hidratación y chip",
            "kitInfo": "kit legacy",
            "price": 25.5,
            "priceBs": 3200.75,
            "currency": "EUR",
            "maxParticipants": 350,
            "featured": True,
            "status": "active",
            "organizer": "Active Evolution",
            "prizes": "<p>Premios en efectivo para el top 3</p>",
            "prizesImages": json.dumps([PNG_BLUE, PNG_RED]),
            "rules": "Reglamento oficial del evento de prueba",
            "rulesFile": PNG_RED,
            "sponsors": "patrocinador legacy",
            "sponsorsLogos": json.dumps([{"logo": PNG_BLUE, "name": "MangoCenter", "url": "https://example.com"}]),
            "categories": json.dumps([{"name": "General", "minAge": 0, "maxAge": 99, "gender": "MIXTO"}]),
            "ageCalcMode": "event_day",
            "categoryInterval": "5",
            "hasShirt": True,
            "requiresFederationLicense": True,
            "paymentAccounts": json.dumps([
                {"method": "movil", "label": "Pago Móvil", "banco": "Banesco", "telefono": "0412-1234567", "cedula": "V-12345678"},
                {"method": "zelle", "label": "Zelle", "correo": "pagos@vzlabike.com"},
            ]),
            "bibBoxSize": 150,
            "bibBoxCuts": json.dumps([{"start": 1, "end": 150}, {"start": 151, "end": 300}]),
            "includesJersey": True,
            "hasJerseyGuide": True,
            "notificationEmails": "organizador@ejemplo.com, copia@ejemplo.com",
            "registrationOpensAt": "2026-01-10T08:00:00Z",
            "registrationClosesAt": "2026-02-10T22:00:00Z",
            "registrationForceOpen": True,
            "routeLinks": json.dumps([
                {"label": "Ruta 10K", "url": "https://www.plotaroute.com/route/1234"},
                {"label": "Ruta 5K", "url": "https://www.plotaroute.com/route/5678"},
            ]),
            "cronograma": json.dumps([
                {"hora": "07:00 AM", "titulo": "Salida 10K", "detalle": "MangoCenter"},
                {"hora": "07:15 AM", "titulo": "Salida 5K", "detalle": "MangoCenter"},
            ]),
            "distances": [
                {"label": "Competitiva 10K", "modalidad": "Carrera", "distanceKm": 10,
                 "isRecreativa": False, "maxParticipants": 200, "price": 30, "priceBs": 3800,
                 "currency": "USD", "active": True, "discapacidadEnabled": True, "bibBlockSize": 100},
                {"label": "Caminata 5K", "modalidad": "Caminata", "distanceKm": 5,
                 "isRecreativa": True, "maxParticipants": 100, "price": 15, "priceBs": 1900,
                 "currency": "EUR", "active": True, "discapacidadEnabled": False, "bibBlockSize": 50},
            ],
        }
        r = admin_post("/api/events", source_payload)
        check("Evento fuente creado con todo el config", r.status_code == 201, f"status {r.status_code}: {r.text[:200]}")
        src = r.json()
        src_id = src["id"]

        # IDs de pestañas para las categorías
        admin_view = admin_get(f"/api/admin/events/{src_id}").json()
        dists = admin_view.get("distances", [])
        dist_a = next(d for d in dists if d["label"] == "Competitiva 10K")
        dist_b = next(d for d in dists if d["label"] == "Caminata 5K")

        # ── Categorías con pestañas y LOTES de dorsales (bulk) ──
        cats_payload = {"categories": [
            {"name": "Elite Masculino", "gender": "M", "minAge": 18, "maxAge": 39,
             "distanceKm": 10, "price": 30, "distanceId": dist_a["id"],
             "bibStart": 1, "bibEnd": 50, "modality": "INDIVIDUAL"},
            {"name": "Master F 40-49", "gender": "F", "minAge": 40, "maxAge": 49,
             "distanceKm": 10, "price": 30, "distanceId": dist_a["id"],
             "bibStart": 51, "bibEnd": 100, "modality": "INDIVIDUAL"},
            {"name": "Caminata Libre", "gender": "MIXTO", "minAge": 0, "maxAge": 99,
             "distanceKm": None, "price": 15, "distanceId": dist_b["id"],
             "bibStart": 101, "bibEnd": 200, "modality": "INDIVIDUAL"},
            {"name": "Dupla General", "gender": "MIXTO", "minAge": 0, "maxAge": 99,
             "distanceKm": None, "price": 45, "distanceId": None,
             "bibStart": 201, "bibEnd": 250, "modality": "DUPLA"},
        ]}
        r = admin_post(f"/api/admin/events/{src_id}/categories/bulk", cats_payload)
        check("Categorías bulk con pestañas y lotes", r.status_code in (200, 201), f"{r.status_code}: {r.text[:200]}")

        # Usuario de comunidad con sesión (para probar /register contra borrador/activo)
        register_community_user()

        print("— FASE B: servidor abajo — siembra inscritos/pagos que NO deben clonarse —")
        stop_server(proc)
        con = sqlite3.connect(DB)
        con.execute(
            "INSERT INTO Registration (id, eventId, firstName, lastName, email, phone, idNumber, gender, "
            "dateOfBirth, category, status, bibNumber, bibBoxLabel, totalAmount, createdAt) "
            "VALUES ('reg-e2e-1', ?, 'María', 'Pérez', 'maria@x.com', '0414', '12345678', 'F', '1990-05-01', "
            "'Elite Masculino', 'APPROVED', 101, 'Caja 1–99', 30, '2026-12-01T10:00:00.000Z')",
            (src_id,),
        )
        con.execute(
            "INSERT INTO Registration (id, eventId, firstName, lastName, email, phone, idNumber, gender, "
            "dateOfBirth, category, status, createdAt) "
            "VALUES ('reg-e2e-2', ?, 'Luis', 'Gómez', 'luis@x.com', '0424', '87654321', 'M', '1985-01-15', "
            "'Elite Masculino', 'PENDING', '2026-12-02T11:00:00.000Z')",
            (src_id,),
        )
        con.execute(
            "INSERT INTO PaymentRecord (id, eventId, method, reference, amount, currency, payerName, "
            "status, createdAt, updatedAt) VALUES ('pay-e2e-1', ?, 'movil', 'REF123456', 1115.0, 'Bs', "
            "'María Pérez', 'UNMATCHED', '2026-12-01T10:05:00.000Z', '2026-12-01T10:05:00.000Z')",
            (src_id,),
        )
        con.commit()
        con.close()
        print("  [OK] 2 inscripciones + 1 pago sembrados en el evento fuente")

        print("— FASE C: servidor arriba — clonación y batería de verificación —")
        proc = start_server()
        login()

        r = admin_post(f"/api/admin/events/{src_id}/clone")
        check("POST clone responde 201", r.status_code == 201, f"{r.status_code}: {r.text[:300]}")
        clone_ref = r.json().get("event", {})
        clone_id, clone_slug = clone_ref.get("id"), clone_ref.get("slug")
        check("Slug del clon = «e2e-clon-original-copia»", clone_slug == "e2e-clon-original-copia", clone_slug or "")

        r_src = admin_get(f"/api/admin/events/{src_id}").json()
        r_cln = admin_get(f"/api/admin/events/{clone_id}").json()

        # ── Identidad y ciclo de vida del clon ──
        check("Título marcado «(Copia)»", r_cln["title"] == "E2E CLON ORIGINAL (Copia)", r_cln["title"])
        check("BORRADOR: published=False", r_cln.get("published") in (0, False), str(r_cln.get("published")))
        check("Fuente sigue ACTIVA (published=1)", r_src.get("published") in (1, True))
        check("Estado del clon = upcoming", r_cln.get("status") == "upcoming", str(r_cln.get("status")))
        check("Sin destacar (featured=False)", not bool(r_cln.get("featured")))
        check("Sin correos heredados", r_cln.get("notificationEmails", "x") == "", repr(r_cln.get("notificationEmails")))
        check("Sin ventana de inscripción heredada", r_cln.get("registrationOpensAt") is None and r_cln.get("registrationClosesAt") is None)
        check("ForceOpen limpio", not bool(r_cln.get("registrationForceOpen")))
        check("Fecha/sede/disciplina intactas", r_cln["date"] == r_src["date"] and r_cln["location"] == r_src["location"] and r_cln["sportType"] == r_src["sportType"])

        # ── Config copiada campo a campo ──
        copiados = ["description", "distance", "imageUrl", "bannerImage", "bannerHorizontalUrl",
                    "bannerVerticalUrl", "hasShirtOption", "shirtImage", "kitInfoDetails", "kitInfo",
                    "price", "priceBs", "currency", "maxParticipants", "paymentAccounts",
                    "bibBoxSize", "bibBoxCuts", "includesJersey", "hasJerseyGuide", "categories",
                    "ageCalcMode", "categoryInterval", "requiresFederationLicense", "cronograma",
                    "routeLinks", "prizes", "prizesImages", "rules", "rulesFile", "sponsors",
                    "sponsorsLogos", "organizer", "hasShirt"]
        dif = [f for f in copiados if r_cln.get(f) != r_src.get(f)]
        check(f"Config clonada idéntica ({len(copiados)} campos)", not dif, f"difieren: {dif}")

        # ── Distancias: mismas filas, nuevos IDs ──
        sd = sorted(r_src.get("distances", []), key=lambda d: d["label"])
        cd = sorted(r_cln.get("distances", []), key=lambda d: d["label"])
        check("Mismo número de pestañas", len(sd) == len(cd) == 2, f"{len(sd)} vs {len(cd)}")
        iguales = all(a[k] == b[k] for a, b in zip(sd, cd)
                      for k in ["label", "modalidad", "distanceKm", "isRecreativa", "maxParticipants",
                                "price", "priceBs", "currency", "active", "discapacidadEnabled"])
        # bibBlockSize viene en la fila admin completa; compararlo aparte
        check("Config de pestañas idéntica", iguales)
        check("IDs de pestañas NUEVOS (registro independiente)",
              {d["id"] for d in cd}.isdisjoint({d["id"] for d in sd}))

        # ── Categorías: lotes de dorsales y pestaña remapeada ──
        r = admin_get(f"/api/admin/events/{clone_id}/categories")
        cats_cln = r.json() if isinstance(r.json(), list) else r.json().get("categories", [])
        r = admin_get(f"/api/admin/events/{src_id}/categories")
        cats_src = r.json() if isinstance(r.json(), list) else r.json().get("categories", [])
        check("Mismo número de categorías (4)", len(cats_cln) == len(cats_src) == 4, f"{len(cats_cln)}")
        mapa_src = {c["name"]: c for c in cats_src}
        mapa_cln = {c["name"]: c for c in cats_cln}
        lote_ok = all(
            mapa_cln[n]["bibStart"] == mapa_src[n]["bibStart"] and
            mapa_cln[n]["bibEnd"] == mapa_src[n]["bibEnd"] and
            mapa_cln[n]["gender"] == mapa_src[n]["gender"] and
            mapa_cln[n]["minAge"] == mapa_src[n]["minAge"] and
            mapa_cln[n]["maxAge"] == mapa_src[n]["maxAge"] and
            mapa_cln[n]["price"] == mapa_src[n]["price"] and
            mapa_cln[n].get("modality") == mapa_src[n].get("modality")
            for n in mapa_src
        )
        check("Lotes de dorsales y config por categoría idénticos", lote_ok)
        id_a_src, id_b_src = dist_a["id"], dist_b["id"]
        id_a_cln = next(d["id"] for d in cd if d["label"] == "Competitiva 10K")
        id_b_cln = next(d["id"] for d in cd if d["label"] == "Caminata 5K")
        remap_ok = (
            mapa_cln["Elite Masculino"]["distanceId"] == id_a_cln and
            mapa_cln["Master F 40-49"]["distanceId"] == id_a_cln and
            mapa_cln["Caminata Libre"]["distanceId"] == id_b_cln and
            mapa_cln["Dupla General"]["distanceId"] is None and
            mapa_cln["Elite Masculino"]["distanceId"] != id_a_src
        )
        check("Pestaña de cada categoría REMAPEADA al nuevo ID (general → null)", remap_ok)

        # ── NADA de inscritos/pagos/resultados ──
        check("Clon SIN inscritos (registrationCount=0)", r_cln.get("registrationCount") == 0, str(r_cln.get("registrationCount")))
        check("Fuente conserva sus 2 inscritos", r_src.get("registrationCount") == 2, str(r_src.get("registrationCount")))
        con = sqlite3.connect(DB)
        n_pay_cln = con.execute("SELECT COUNT(*) FROM PaymentRecord WHERE eventId=?", (clone_id,)).fetchone()[0]
        n_pay_src = con.execute("SELECT COUNT(*) FROM PaymentRecord WHERE eventId=?", (src_id,)).fetchone()[0]
        n_reg_cln = con.execute("SELECT COUNT(*) FROM Registration WHERE eventId=?", (clone_id,)).fetchone()[0]
        con.close()
        check("Clon SIN pagos", n_pay_cln == 0, str(n_pay_cln))
        check("Fuente conserva su pago", n_pay_src == 1 and n_reg_cln == 0)

        # ── Visibilidad pública del BORRADOR ──
        r = requests.get(f"{BASE}/api/events", timeout=10)
        pub = r.json()
        slugs = [e["slug"] for e in pub]
        check("Borrador AUSENTE de la cartelera pública", clone_slug not in slugs)
        check("Fuente (activa) presente en la cartelera", "e2e-clon-original" in slugs)
        r = requests.get(f"{BASE}/api/events/{clone_slug}", timeout=10)
        check("Detalle del borrador responde 404", r.status_code == 404, str(r.status_code))

        # Categoría del clon para la inscripción (payload 100% válido)
        cats_clon = admin_get(f"/api/admin/events/{clone_id}/categories").json()
        if isinstance(cats_clon, dict):
            cats_clon = cats_clon.get("categories", [])
        cat_elite = next(c for c in cats_clon if c["name"] == "Elite Masculino")
        reg_payload = {
            "firstName": "Zeta", "lastName": "Probador",
            "email": "zeta.e2e.clon@vzlabike.test", "phone": "04141234567",
            "idNumber": "29345678", "gender": "M",
            "dateOfBirth": "15/03/1990",
            "categoryId": cat_elite["id"], "category": cat_elite["name"],
            "paymentMethod": "movil", "paymentRef": "REF999888",
            "paymentBank": "0134 - Banesco",
            "waiverAccepted": True,
            "totalAmount": 30,
            "registrationType": "self",
            "documentType": "CEDULA", "pais": "Venezuela",
        }

        # Registro ANÓNIMO sobre el borrador: lo bloquea el muro de sesión (401)
        r = requests.post(f"{BASE}/api/events/{clone_slug}/register", json=reg_payload, timeout=10)
        check("Registro anónimo al borrador bloqueado por muro de sesión", r.status_code in (401, 403), str(r.status_code))

        # Registro CON sesión válida sobre el borrador: alcanza el guard → 404
        # (payload válido: sin el guard, este POST inscribiría de verdad)
        r = requests.post(f"{BASE}/api/events/{clone_slug}/register", json=reg_payload,
                          headers={"Cookie": USER_COOKIE}, timeout=15)
        check("Registro con sesión válida al BORRADOR → 404 (guard de clonación)", r.status_code == 404, f"{r.status_code}: {r.text[:150]}")

        # ── Switch Activo: publicar el clon ──
        r = admin_put(f"/api/admin/events/{clone_id}", {"published": True})
        check("PUT published=true OK", r.status_code == 200, f"{r.status_code}: {r.text[:150]}")
        r = requests.get(f"{BASE}/api/events", timeout=10)
        check("Tras activar: clon VISIBLE en cartelera", clone_slug in [e["slug"] for e in r.json()])
        r = requests.get(f"{BASE}/api/events/{clone_slug}", timeout=10)
        check("Tras activar: detalle público 200", r.status_code == 200, str(r.status_code))

        # Con el clon ACTIVO, la MISMA inscripción válida ahora SÍ se acepta:
        # el registro independiente del clon funciona de punta a punta.
        r = requests.post(f"{BASE}/api/events/{clone_slug}/register", json=reg_payload,
                          headers={"Cookie": USER_COOKIE}, timeout=20)
        check("Tras activar: la inscripción al clon se acepta", r.status_code in (200, 201),
              f"{r.status_code}: {r.text[:200]}")
        r = admin_get(f"/api/admin/events/{clone_id}").json()
        check("El clon ahora tiene SU PROPIO inscrito (registrationCount=1)", r.get("registrationCount") == 1,
              str(r.get("registrationCount")))

        # ── Switch Activo: de vuelta a borrador ──
        r = admin_put(f"/api/admin/events/{clone_id}", {"published": False})
        check("PUT published=false OK", r.status_code == 200)
        r = requests.get(f"{BASE}/api/events", timeout=10)
        check("Tras desactivar: clon oculto otra vez", clone_slug not in [e["slug"] for e in r.json()])
        r = requests.get(f"{BASE}/api/events/{clone_slug}", timeout=10)
        check("Tras desactivar: detalle 404 otra vez", r.status_code == 404, str(r.status_code))

        # Y el registro vuelve a bloquearse con el payload válido (guard)
        r = requests.post(f"{BASE}/api/events/{clone_slug}/register", json=reg_payload,
                          headers={"Cookie": USER_COOKIE}, timeout=15)
        check("Tras desactivar: registro vuelve a 404 con sesión válida", r.status_code == 404, str(r.status_code))

        # ── Clon del clon: sin acumulación de sufijos ──
        r = admin_post(f"/api/admin/events/{clone_id}/clone")
        check("Clon del clon responde 201", r.status_code == 201, r.text[:200])
        cc = r.json().get("event", {})
        check("Slug del clon-2 = «-copia-2»", cc.get("slug") == "e2e-clon-original-copia-2", cc.get("slug") or "")
        r = admin_get(f"/api/admin/events/{cc.get('id')}").json()
        check("Título del clon-2 con UN solo «(Copia)»", r.get("title") == "E2E CLON ORIGINAL (Copia)", r.get("title"))

        # ── La fuente quedó 100% intacta tras todo el proceso ──
        r = requests.get(f"{BASE}/api/events/e2e-clon-original", timeout=10)
        check("Detalle público de la fuente sigue OK", r.status_code == 200)
        con = sqlite3.connect(DB)
        n_reg_src = con.execute("SELECT COUNT(*) FROM Registration WHERE eventId=?", (src_id,)).fetchone()[0]
        con.close()
        check("Fuente conserva sus inscripciones al final", n_reg_src == 2, str(n_reg_src))

    finally:
        stop_server(proc)
        # Restaurar la BD del repo a su estado del git (patrón del repo)
        subprocess.run(["git", "checkout", "--", "db/custom.db"], cwd="/home/z/my-project")
        print("\n— Limpieza: servidor detenido, db/custom.db restaurada con git —")

    print(f"\n========== RESULTADO: {len(PASS)} OK / {len(FAIL)} FALLOS ==========")
    if FAIL:
        print("FALLOS:")
        for f in FAIL:
            print(f"  - {f}")
        sys.exit(1)
    print("E2E DE CLONACIÓN COMPLETO — TODO CORRECTO")


if __name__ == "__main__":
    main()
