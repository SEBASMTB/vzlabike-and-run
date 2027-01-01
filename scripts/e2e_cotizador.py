#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E VZLABIKE — COTIZADOR «COTIZA TU EVENTO» (/cotizar + /api/cotizar +
panel /admin/cotizaciones) (vzlabikeandrun.com)

Configurador estilo Race Result para organizadores, INDEPENDIENTE del flujo
de inscripciones:

  A. POST /api/cotizar válido → 200 con waLink al número oficial de WhatsApp
     y la fila guardada en QuoteRequest (asunto «cotiza-evento», isRead=0).
     A/A2 usan recorrido=«splits» — hoy es el CAMINO LEGADO de clientes
     viejos, debe seguir funcionando byte a byte.
  A3. Checkbox acumulable de splits (nuevo): funciona con CUALQUIER
     recorrido (punto-a-punto + «5+», circuito + «2»), cantidad inválida o
     checkbox apagado → la línea de puntos se IGNORA sin rechazar (200).
  B. Whitelists server-side: modalidad/recorrido/volumen/chips inválidos →
     400; extras desconocidos se FILTRAN (solo entran los del catálogo).
  C. Validaciones del paso 4: nombre, WhatsApp, correo, fecha y ciudad.
  D. Rate limit: 3 solicitudes por 5 min por IP → la 4ª sale 429 (IP propia
     de la prueba vía X-Forwarded-For).
  E. Panel: sin sesión → 401; con sesión → la solicitud aparece sin leer;
     marcar leída → unread baja; no leída → vuelve; ?resumen=1 → {unread}.
  F. Eliminar → la fila desaparece y queda registro «cotizacion_eliminada»
     en el audit log.
  G. REGRESIÓN CONTACTO: /api/presupuesto sigue funcionando EXACTAMENTE
     igual (asunto comercial con sus 6 campos) — la fila nace con
     isRead=0/sin recorrido y aparece en el mismo panel (1 bandeja única).
  H. Página /cotizar pública → 200 con el wizard.

Uso:  python3 scripts/e2e_cotizador.py   (arranca next start él solo;
      requiere build de producción previo: npx next build)
"""
import json
import os
import sqlite3
import subprocess
import sys
import time
import urllib.request
import urllib.error

PROJECT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get("E2E_BASE", "http://localhost:3023")
PORT = 3023
DB = os.path.join(PROJECT, "db", "custom.db")
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"

PASSED = 0
FAILED = 0


def check(name, cond, extra=""):
    global PASSED, FAILED
    if cond:
        PASSED += 1
        print(f"  OK   {name}")
    else:
        FAILED += 1
        print(f"  FAIL {name} {extra}")


def req(path, data=None, headers=None, method=None):
    url = BASE + path
    hdrs = {"Content-Type": "application/json"}
    if headers:
        hdrs.update(headers)
    body = json.dumps(data).encode() if data is not None else None
    r = urllib.request.Request(url, data=body, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or "{}")
        except Exception:
            return e.code, {}


def db_rows(sql, args=()):
    c = sqlite3.connect(DB)
    rows = c.execute(sql, args).fetchall()
    c.close()
    return rows


VALID = {
    "modalidad": "running",
    "recorrido": "splits",
    "volumen": "500-1000",
    "chips": "desechables",
    "extras": ["inscripcion-web", "pantalla-led", "extra-fantasma"],
    "organizador": "Club Deportivo E2E",
    "whatsapp": "+58 412 1112233",
    "correo": "organizador-e2e@vbr-test.local",
    "fechaTentativa": "2026-06-15",
    "ciudadEstado": "Caracas, Miranda",
    "notas": "Dos distancias 5K y 21K",
}


def main():
    # ── Limpieza de residuos de corridas anteriores (idempotencia) ──
    import sqlite3 as _sq
    _c = _sq.connect(DB)
    _c.execute("DELETE FROM QuoteRequest WHERE email LIKE '%@vbr-test.local'")
    _c.commit()
    _c.close()

    # ── Servidor de producción propio (puerto 3023) ──
    env = dict(os.environ)
    env.pop("TURNSTILE_SECRET_KEY", None)  # dev/E2E: verificación degradada
    # Matar TODOS los servidores residuales del puerto (el terminate() de
    # npx no mata el hijo next-server — sin esto el E2E golpearía un
    # servidor viejo con su rate-limit store de la corrida anterior).
    subprocess.run(
        ["pkill", "-f", f"next start -p {PORT}"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    subprocess.run(
        ["pkill", "-f", f"next-server.*:{PORT}"],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    time.sleep(2)

    proc = subprocess.Popen(
        ["npx", "next", "start", "-p", str(PORT)],
        cwd=PROJECT,
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,  # grupo propio para matarlo COMPLETO al final
    )
    try:
        time.sleep(6)
        print("═══ A. Envío válido del wizard ═══")
        ip = "10.99.0.10"
        st, res = req("/api/cotizar", VALID, headers={"X-Forwarded-For": ip})
        check("POST /api/cotizar → 200", st == 200, str(res))
        check("ok:true con id", res.get("ok") is True and bool(res.get("id")))
        wa = str(res.get("waLink") or "")
        check("waLink al número oficial 584120162685", "wa.me/584120162685" in wa, wa[:60])
        from urllib.parse import unquote_plus, parse_qs, urlparse
        qs = parse_qs(urlparse(wa).query)
        texto_wa = unquote_plus(qs.get("text", [""])[0])
        check("WhatsApp pre-cargado con modalidad", "Running / Calle" in texto_wa)
        check("WhatsApp pre-cargado con recorrido", "puntos de control" in texto_wa.lower())
        check("WhatsApp pre-cargado con extras", "Pantalla LED" in texto_wa)

        fila = db_rows(
            "SELECT asunto, disciplina, recorrido, cantidadAtletas, chips, extras, isRead, name, email, phone, ciudad FROM QuoteRequest WHERE email='organizador-e2e@vbr-test.local'"
        )
        check("fila guardada en QuoteRequest", len(fila) == 1)
        if fila:
            f = fila[0]
            check("asunto «cotiza-evento»", f[0] == "cotiza-evento")
            check("modalidad → disciplina (columna existente)", f[1] == "Running / Calle")
            check("recorrido guardado (columna nueva)", "puntos de control" in f[2].lower())
            check("volumen → cantidadAtletas (columna existente)", "500" in f[3])
            check("chips guardados", "desechables" in f[4].lower())
            extras = json.loads(f[5])
            check(
                "extras desconocidos FILTRADOS (solo catálogo)",
                extras == ["inscripcion-web", "pantalla-led"],
                str(extras),
            )
            check("nace SIN LEER (badge del panel)", f[6] == 0)
            check("WhatsApp del organizador → phone", "4121112233" in f[9].replace(" ", ""))
            check("ciudad/estado guardada", "Caracas" in f[10])
        else:
            check("fila guardada con todos los campos", False)
            return fin(proc)

        print("═══ A2. Campos nuevos del paso 4 (opciones / club / puntos) ═══")
        ip = "10.99.0.11"
        nuevo = {
            "modalidad": "triatlon",
            "recorrido": "splits",
            "puntosControl": "3",
            "volumen": "200-500",
            "chips": "retornables",
            "extras": ["pantalla-led", "video-meta", "extra-hack"],
            "organizador": "Equipo Tricampeones E2E",
            "clubEmpresa": "Club Andes Multisport",
            "whatsapp": "+58 414 9998877",
            "correo": "wizard-nuevo@vbr-test.local",
            "fechaTentativa": "2026-08-10",
            "ciudadEstado": "Mérida, Mérida",
            "notas": "Triatlón sprint + relevo",
            "opciones": ["alquilar-cronometraje", "llamenme", "opcion-hack"],
        }
        st, res = req("/api/cotizar", nuevo, headers={"X-Forwarded-For": ip})
        check("POST con campos nuevos → 200", st == 200, str(res))
        fila_nueva = db_rows(
            "SELECT message, rifEmpresa, extras FROM QuoteRequest WHERE email='wizard-nuevo@vbr-test.local'"
        )
        check("fila nueva guardada", len(fila_nueva) == 1)
        if fila_nueva:
            msg, rif, extras_json = fila_nueva[0]
            check(
                "puntos de control en el resumen (splits + 3)",
                "Puntos de control: 3 intermedios (además de salida y meta)" in msg,
                msg[:140],
            )
            check("club/empresa en el resumen", "Club/Empresa: Club Andes Multisport" in msg)
            check(
                "opciones rápidas en el resumen (desconocida FILTRADA)",
                "Opciones rápidas: Quiero alquilar/contratar el servicio de cronometraje · Por favor llámenme" in msg,
                msg[-240:],
            )
            check("opción desconocida NO entra al resumen", "opcion-hack" not in msg)
            check(
                "extras desconocidos siguen filtrados",
                json.loads(extras_json) == ["pantalla-led", "video-meta"],
                extras_json,
            )
            check(
                "club/empresa → rifEmpresa (columna existente, cero esquema)",
                rif == "Club Andes Multisport",
            )
            wa2 = str(res.get("waLink") or "")
            texto2 = unquote_plus(parse_qs(urlparse(wa2).query).get("text", [""])[0])
            check("WhatsApp lleva los puntos de control", "Puntos de control: 3 intermedios" in texto2)
            check("WhatsApp lleva las opciones rápidas", "Opciones rápidas:" in texto2)
            check("WhatsApp lleva el club/empresa", "Club/Empresa: Club Andes Multisport" in texto2)

        print("═══ A3. Checkbox acumulable de splits (nuevo paso 2) ═══")
        # El checkbox de splits ahora funciona con CUALQUIER recorrido y el
        # selector acepta «5+». Cada POST con IP propia (rate limit por IP).
        p2p = {
            "modalidad": "ruta",
            "recorrido": "punto-a-punto",
            "splits": True,
            "puntosControl": "5+",
            "volumen": "mas-1000",
            "chips": "retornables",
            "extras": ["inscripcion-web"],
            "organizador": "Ruta P2P Splits E2E",
            "whatsapp": "+58 412 3334455",
            "correo": "splits-p2p@vbr-test.local",
            "fechaTentativa": "2026-10-05",
            "ciudadEstado": "Maracaibo, Zulia",
        }
        st, res = req("/api/cotizar", p2p, headers={"X-Forwarded-For": "10.99.0.12"})
        check("POST punto-a-punto + splits 5+ → 200", st == 200, str(res))
        fila_p2p = db_rows(
            "SELECT message, recorrido FROM QuoteRequest WHERE email='splits-p2p@vbr-test.local'"
        )
        check("fila punto-a-punto+splits guardada", len(fila_p2p) == 1)
        if fila_p2p:
            msg_p2p, rec_p2p = fila_p2p[0]
            check("recorrido base guardado (Punto a punto)", "Punto a punto" in rec_p2p, rec_p2p)
            check(
                "resumen: 5+ intermedios con Punto a punto",
                "Puntos de control: 5+ intermedios (además de salida y meta)" in msg_p2p,
                msg_p2p[:160],
            )
            wa3 = str(res.get("waLink") or "")
            # OJO: parse_qs ya decodifica (%2B → «+»); un unquote_plus EXTRA
            # convertiría el «+» de «5+» en espacio — por eso solo parse_qs.
            texto3 = parse_qs(urlparse(wa3).query).get("text", [""])[0]
            check("WhatsApp lleva 5+ intermedios", "Puntos de control: 5+ intermedios" in texto3)

        circ = {
            **p2p,
            "recorrido": "circuito",
            "puntosControl": "2",
            "correo": "splits-circuito@vbr-test.local",
            "organizador": "Circuito Splits E2E",
        }
        st, res = req("/api/cotizar", circ, headers={"X-Forwarded-For": "10.99.0.15"})
        check("POST circuito + splits 2 → 200", st == 200, str(res))
        fila_circ = db_rows(
            "SELECT message, recorrido FROM QuoteRequest WHERE email='splits-circuito@vbr-test.local'"
        )
        check("fila circuito+splits guardada", len(fila_circ) == 1)
        if fila_circ:
            msg_circ, rec_circ = fila_circ[0]
            check("recorrido base guardado (Circuito)", "Circuito" in rec_circ, rec_circ)
            check(
                "resumen: 2 intermedios con Circuito",
                "Puntos de control: 2 intermedios (además de salida y meta)" in msg_circ,
                msg_circ[:160],
            )

        sin_pc = {
            **circ,
            "puntosControl": "9",
            "correo": "splits-sinpc@vbr-test.local",
            "organizador": "Sin PC E2E",
        }
        st, res = req("/api/cotizar", sin_pc, headers={"X-Forwarded-For": "10.99.0.16"})
        check("POST splits con cantidad inválida → 200 (se ignora)", st == 200, str(res))
        fila_sp = db_rows(
            "SELECT message FROM QuoteRequest WHERE email='splits-sinpc@vbr-test.local'"
        )
        check("fila con cantidad inválida guardada", len(fila_sp) == 1)
        if fila_sp:
            check(
                "cantidad inválida NO genera línea de puntos",
                "Puntos de control:" not in fila_sp[0][0],
            )

        off = {
            **circ,
            "splits": False,
            "puntosControl": "3",
            "correo": "splits-off@vbr-test.local",
            "organizador": "Splits OFF E2E",
        }
        st, res = req("/api/cotizar", off, headers={"X-Forwarded-For": "10.99.0.17"})
        check("POST splits:false → 200", st == 200, str(res))
        fila_off = db_rows(
            "SELECT message FROM QuoteRequest WHERE email='splits-off@vbr-test.local'"
        )
        check("fila con checkbox apagado guardada", len(fila_off) == 1)
        if fila_off:
            check(
                "checkbox apagado NO genera línea de puntos",
                "Puntos de control:" not in fila_off[0][0],
            )

        print("═══ B. Whitelists server-side (pasos 1-3) ═══")
        # Cada intento con IP PROPIA (el rate limit es 3 por 5 min por IP y
        # aquí cada intento debe llegar hasta la VALIDACIÓN → 400, no al 429).
        for i, (campo, valor) in enumerate([
            ("modalidad", "hack"),
            ("recorrido", "hack"),
            ("volumen", "9999"),
            ("chips", "gratis"),
        ]):
            ip_b = f"10.99.0.3{1 + i}"
            st, res = req(
                "/api/cotizar", {**VALID, campo: valor}, headers={"X-Forwarded-For": ip_b}
            )
            check(f"{campo} fuera de whitelist → 400", st == 400, str(st))

        print("═══ C. Validaciones del paso 4 ═══")
        for i, (campo, valor) in enumerate([
            ("organizador", ""),
            ("whatsapp", "123"),
            ("correo", "sin-arroba"),
            ("fechaTentativa", ""),
            ("ciudadEstado", ""),
        ]):
            ip_c = f"10.99.0.4{1 + i}"
            st, res = req(
                "/api/cotizar", {**VALID, campo: valor}, headers={"X-Forwarded-For": ip_c}
            )
            check(f"{campo} inválido → 400", st == 400, str(st))

        print("═══ D. Rate limit: 3 por 5 min por IP ═══")
        ip = "10.99.0.13"
        ok3 = 0
        st4 = 0
        for i in range(4):
            st, res = req(
                "/api/cotizar",
                {**VALID, "correo": f"rl-{i}@vbr-test.local", "organizador": f"RL Prueba {i}"},
                headers={"X-Forwarded-For": ip},
            )
            if st == 200:
                ok3 += 1
            st4 = st
        check("3 solicitudes pasan", ok3 == 3, f"pasaron {ok3}")
        check("la 4ª → 429 anti-spam", st4 == 429, str(st4))

        print("═══ E. Panel de cotizaciones ═══")
        st, res = req("/api/admin/cotizaciones")
        check("GET sin sesión → 401", st == 401, str(st))
        st, res = req("/api/admin/cotizaciones?resumen=1")
        check("resumen sin sesión → 401", st == 401, str(st))
        st, res = req("/api/admin/auth", {"password": ADMIN_PASSWORD})
        cookie = ""
        if st == 200:
            set_cookie = None
            r = urllib.request.Request(BASE + "/api/admin/auth", data=json.dumps({"password": ADMIN_PASSWORD}).encode(), headers={"Content-Type": "application/json"})
            with urllib.request.urlopen(r, timeout=30) as resp:
                set_cookie = resp.headers.get("Set-Cookie", "")
            cookie = set_cookie.split(";")[0] if set_cookie else ""
        check("sesión admin obtenida", bool(cookie))
        H = {"Cookie": cookie}

        st, res = req("/api/admin/cotizaciones?resumen=1", headers=H)
        unread0 = res.get("unread")
        check("?resumen=1 → {unread} ≥ 1", st == 200 and unread0 >= 1, str(res))

        st, res = req("/api/admin/cotizaciones", headers=H)
        check("GET lista → 200", st == 200)
        mias = [s for s in res.get("solicitudes", []) if s["email"] == "organizador-e2e@vbr-test.local"]
        check("la solicitud del wizard aparece", len(mias) == 1)
        if mias:
            s = mias[0]
            check("badge sin leer activo", s["isRead"] is False)
            check("campos del wizard expuestos", "recorrido" in s and "extras" in s)

        sid = mias[0]["id"] if mias else ""
        st, res = req("/api/admin/cotizaciones", {"id": sid, "action": "read"}, headers=H)
        check("marcar leída → ok", st == 200)
        st, res = req("/api/admin/cotizaciones?resumen=1", headers=H)
        check("unread baja a unread0-1", res.get("unread") == unread0 - 1, str(res))
        st, res = req("/api/admin/cotizaciones", {"id": sid, "action": "unread"}, headers=H)
        st, res = req("/api/admin/cotizaciones?resumen=1", headers=H)
        check("marcar no leída → unread vuelve", res.get("unread") == unread0, str(res))
        st, res = req("/api/admin/cotizaciones", {"id": sid, "action": "chau"}, headers=H)
        check("acción inválida → 400", st == 400)

        print("═══ F. Eliminar con audit log ═══")
        antes = db_rows("SELECT COUNT(*) FROM AuditLog WHERE action='cotizacion_eliminada'")[0][0]
        st, res = req("/api/admin/cotizaciones", {"id": sid, "action": "delete"}, headers=H)
        check("delete → 200", st == 200, str(res))
        filas = db_rows("SELECT COUNT(*) FROM QuoteRequest WHERE id=?", (sid,))
        check("fila eliminada de la BD", filas[0][0] == 0)
        despues = db_rows("SELECT COUNT(*) FROM AuditLog WHERE action='cotizacion_eliminada'")[0][0]
        check("audit log «cotizacion_eliminada» escrito", despues == antes + 1)

        print("═══ G. REGRESIÓN: contacto /api/presupuesto intacto ═══")
        ip = "10.99.0.14"
        contacto = {
            "name": "Contacto E2E Regresión",
            "email": "contacto-reg@vbr-test.local",
            "phone": "+58 414 5556677",
            "asunto": "contratacion-cronometraje",
            "message": "Quiero cronometraje para mi carrera de prueba E2E de regresión",
            "cedula": "12345678",
            "rifEmpresa": "J-12345678-9",
            "fechaEstimada": "2026-09-20",
            "ciudad": "Valencia, Carabobo",
            "disciplina": "Running / Calle",
            "cantidadAtletas": "300",
        }
        st, res = req("/api/presupuesto", contacto, headers={"X-Forwarded-For": ip})
        check("POST /api/presupuesto → 200 (flujo intacto)", st == 200, str(res))
        filas = db_rows(
            "SELECT isRead, recorrido, chips, asunto FROM QuoteRequest WHERE email='contacto-reg@vbr-test.local'"
        )
        check("fila del contacto guardada", len(filas) == 1)
        if filas:
            check("contacto nace sin leer (mismo panel)", filas[0][0] == 0)
            check("columnas del wizard vacías en el contacto (compatibilidad)", filas[0][1] == "" and filas[0][2] == "")
            check("asunto comercial intacto", filas[0][3] == "contratacion-cronometraje")

        print("═══ H. Página pública /cotizar ═══")
        r = urllib.request.Request(BASE + "/cotizar")
        with urllib.request.urlopen(r, timeout=30) as resp:
            html = resp.read().decode()
        check("GET /cotizar → 200", resp.status == 200)
        check("wizard presente en la página", "Cotiza tu evento" in html or "Arma tu presupuesto" in html)
        check("paso 1 con las 5 modalidades", "Ciclismo de Ruta" in html and "Triatlón" in html)
        r2 = urllib.request.Request(BASE + "/")
        with urllib.request.urlopen(r2, timeout=30) as resp:
            home = resp.read().decode()
        check("portada sirve la ilustración isométrica", "cronometraje-ecosistema.webp" in home)
        check("portada enlaza el cotizador", 'href="/cotizar"' in home)
        check("portada sin marca IPICO", "IPICO" not in home)
        check(
            "portada: CTA integrado UNA sola vez (movido arriba, no duplicado)",
            home.count("Arma tu presupuesto en 4 pasos") == 1
            and home.count('href="/cotizar"') == 1,
            f"sub={home.count('Arma tu presupuesto en 4 pasos')} links={home.count(chr(34) + '/cotizar' + chr(34))}",
        )

        print("═══ I. Página pública /soluciones + pre-marcado ═══")
        r = urllib.request.Request(BASE + "/soluciones")
        with urllib.request.urlopen(r, timeout=30) as resp:
            sol = resp.read().decode()
        check("GET /soluciones → 200", resp.status == 200)
        check("bloque ejemplos de eventos", "Ejemplos de eventos" in sol)
        check("bloque suministros", "Suministros para eventos" in sol)
        check("badge fabricación directa", "Fabricación directa — sin intermediarios" in sol)
        check(
            "tarjetas por modalidad (5)",
            all(
                k in sol
                for k in [
                    "Running / Calle",
                    "MTB (Montaña)",
                    "Ciclismo de Ruta",
                    "Triatlón / Duatlón",
                    "Trail / Trekking",
                ]
            ),
        )
        check("catálogo medallas + tamaños", "Medallas metálicas" in sol and "Desde 8 cm" in sol)
        check("dorsales: 3 materiales", "Banner 8 mm" in sol and "paracaídas" in sol and "Tyvek" in sol)
        check("franelas Dri-Fit", "Dri-Fit" in sol)
        check(
            "colocación de chips real (zapato / placa PVC / tobillo)",
            "zapato" in sol and "placa de PVC" in sol and "tobillo" in sol,
        )
        check(
            "sin «chip en el dorsal» ni «montado en la bici»",
            "en el dorsal" not in sol and "montado en la bici" not in sol,
        )
        check("sin marca IPICO en /soluciones", "IPICO" not in sol)
        check(
            "alfombras genéricas en /soluciones",
            "alfombras azules de cronometraje" in sol,
        )
        check(
            "CTA con pre-marcado de modalidad",
            "cotizar?modalidad=running" in sol and "cotizar?modalidad=mtb" in sol,
        )
        check(
            "CTA con pre-marcado de interés",
            "cotizar?interes=medallas" in sol and "cotizar?interes=franelas" in sol,
        )
        check("nav con enlace a /soluciones", 'href="/soluciones"' in sol)
        for foto in [
            "/soluciones/medallas-1.webp",
            "/soluciones/medallas-2.webp",
            "/soluciones/ejemplo-ruta.webp",
        ]:
            rf = urllib.request.Request(BASE + foto)
            try:
                with urllib.request.urlopen(rf, timeout=30) as respf:
                    ok_foto = (
                        respf.status == 200
                        and respf.headers.get("Content-Type", "").startswith("image")
                    )
            except Exception:
                ok_foto = False
            check(f"imagen real servida {foto}", ok_foto)
        rq = urllib.request.Request(BASE + "/cotizar?interes=medallas")
        with urllib.request.urlopen(rq, timeout=30) as respq:
            check("GET /cotizar?interes=medallas → 200", respq.status == 200)
        rq2 = urllib.request.Request(BASE + "/cotizar?modalidad=mtb")
        with urllib.request.urlopen(rq2, timeout=30) as respq2:
            check("GET /cotizar?modalidad=mtb → 200", respq2.status == 200)

        return fin(proc)
    finally:
        pass


def fin(proc):
    global PASSED, FAILED
    # Matar el GRUPO completo (npx + next-server hijo) — no solo npx
    try:
        os.killpg(os.getpgid(proc.pid), 15)
    except Exception:
        proc.terminate()
    try:
        proc.wait(timeout=20)
    except Exception:
        pass
    print(f"\n{'✓ TODO OK' if FAILED == 0 else '✗ HAY FALLOS'} — {PASSED} pass, {FAILED} fail")
    return 0 if FAILED == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
