#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E "Lote Z — Control de cupos, liberación, interruptor manual e imagen
«Cupos agotados»" — contra servidor real (next start -p 3001).

Cubre:
  [A] API pública expone quotaTaken / soldOutManual y pestañas con soldOut
  [B] Conteo anti-sobreventa: cupo 2 → 2 pendientes llenan; la 3.ª → 400
  [C] Rechazar LIBERA cupo (server-side): tras rechazar, la 3.ª entra
  [D] Cuota POR distancia: 10K (cupo 1) llena → la 2.ª a esa pestaña → 400;
      la misma persona entra por 21K (sin límite propio)
  [E] Interruptor manual «Cupos agotados»: ON → 403 incluso con cupos libres;
      OFF → vuelve a regir el conteo real
  [F] Imagen «Cupos agotados»: PUT con data URL → image?variant=soldout 200
      con el MIME correcto; sin imagen → 404 (el público cae al respaldo VBR)

Uso:  bun scripts/seed-cupos-lote.ts
      SERVER_LOG=/tmp/next3001.log E2E_BASE=http://localhost:3001 python3 scripts/e2e_cupos_lote.py
      bun scripts/cleanup-cupos-lote.ts
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
SERVER_LOG = os.environ.get("SERVER_LOG", "/tmp/next3001.log")
SLUG = "e2e-cupos-lote"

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


def req(method, path, body=None, cookie=None, ip=None, headers=None):
    url = BASE + path
    data = json.dumps(body).encode("utf-8") if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    if body is not None:
        r.add_header("Content-Type", "application/json")
    if cookie:
        r.add_header("Cookie", cookie)
    if headers:
        for k, v in headers.items():
            if k.lower() != "cookie":
                r.add_header(k, v)
    if ip:  # aísla las ventanas de rate-limit por "cliente"
        r.add_header("X-Forwarded-For", ip)
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            return resp.status, dict(resp.headers), resp.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


def err_of(body):
    try:
        return json.loads(body).get("error", "")
    except Exception:
        return body.decode("utf-8", "ignore")[:120]


def cookie_of(headers, name):
    sc = headers.get("set-cookie", "") or ""
    for line in sc.splitlines():
        if f"{name}=" in line:
            return line.split(";")[0].strip()
    return ""


def count_respaldo(email):
    try:
        with open(SERVER_LOG, "r", encoding="utf-8", errors="ignore") as f:
            return sum(1 for line in f if email in line and "Enlace de respaldo:" in line)
    except FileNotFoundError:
        return 0


def poll_respaldo(email, occurrence=1, timeout=20):
    """Espera en el log el «Enlace de respaldo: <URL>» del registro (N-ésimo)."""
    pat = re.compile(r"Enlace de respaldo: (\S+)")
    deadline = time.time() + timeout
    while time.time() < deadline:
        urls = []
        try:
            with open(SERVER_LOG, "r", encoding="utf-8", errors="ignore") as f:
                for line in f:
                    if email in line and "Enlace de respaldo:" in line:
                        m = pat.search(line)
                        if m:
                            urls.append(m.group(1))
        except FileNotFoundError:
            pass
        if len(urls) >= occurrence:
            return urls[occurrence - 1]
        time.sleep(0.5)
    return ""


RUNNERS = [
    {"email": "e2e-cupo-r1@vbr-test.local", "ced": "28000001", "n": "Runner Uno"},
    {"email": "e2e-cupo-r2@vbr-test.local", "ced": "28000002", "n": "Runner Dos"},
    {"email": "e2e-cupo-r3@vbr-test.local", "ced": "28000003", "n": "Runner Tres"},
    {"email": "e2e-cupo-r4@vbr-test.local", "ced": "28000004", "n": "Runner Cuatro"},
    {"email": "e2e-cupo-r5@vbr-test.local", "ced": "28000005", "n": "Runner Cinco"},
    {"email": "e2e-cupo-r6@vbr-test.local", "ced": "28000006", "n": "Runner Seis"},
]


def register_runner(idx):
    """Alta de cuenta + confirmación por enlace del log + login. Devuelve cookie."""
    r = RUNNERS[idx]
    ip = f"10.77.0.{idx + 10}"
    prev_links = count_respaldo(r["email"])  # enlaces de corridas anteriores
    st, hd, body = req("POST", "/api/auth/registrarse", {
        "nombre": r["n"].split()[0], "apellido": r["n"].split()[1],
        "email": r["email"], "password": "secreto123",
        "documentType": "CEDULA", "cedula": r["ced"],
    }, ip=ip)
    if st != 200:
        return None, f"registrarse {st} {err_of(body)}"
    url = poll_respaldo(r["email"], occurrence=prev_links + 1, timeout=25)
    if not url:
        return None, f"sin enlace de respaldo para {r['email']}"
    m = re.search(r"token=([^&]+)", url)
    if not m:
        return None, "enlace sin token"
    st, _, body = req("GET", f"/api/auth/verificar-correo?token={m.group(1)}", ip=ip)
    if st != 200:
        return None, f"verificar-correo {st}"
    st, hd, body = req("POST", "/api/auth/iniciar-sesion", {
        "email": r["email"], "password": "secreto123",
    }, ip=ip)
    if st != 200:
        return None, f"iniciar-sesion {st} {err_of(body)}"
    return cookie_of(hd, "vbr_user_token"), ""


def inscripcion(cookie, idx, distance_id=None):
    r = RUNNERS[idx]
    payload = {
        "firstName": r["n"].split()[0],
        "lastName": r["n"].split()[1],
        "email": r["email"],
        "phone": "0414123456" + str(idx),
        "idNumber": r["ced"],
        "gender": "M",
        "dateOfBirth": "15/05/1990",
        "category": "General 20-49",
        "documentType": "CEDULA",
        "pais": "Venezuela",
        "estado": "Distrito Capital",
        "ciudad": "Caracas",
        "waiverAccepted": True,
        "paymentMethod": "otro",
        "registrationType": "self",
    }
    if distance_id:
        payload["distanceId"] = distance_id
    return req("POST", f"/api/events/{SLUG}/register", payload,
               cookie=cookie, ip=f"10.88.0.{idx + 10}")


def event_json():
    st, _, body = req("GET", f"/api/events/{SLUG}")
    return st, json.loads(body) if st == 200 else {}


def admin_cookie():
    req_ = urllib.request.Request(
        f"{BASE}/api/admin/auth",
        data=json.dumps({"password": os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"}).encode(),
        method="POST", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req_, timeout=30) as r:
        m = re.search(r"admin_token=([^;]+)", r.headers.get("Set-Cookie", ""))
        return f"admin_token={m.group(1)}" if m else ""


print("=" * 72)
print("E2E Lote Z: control de cupos + liberación + interruptor manual + imagen")
print("=" * 72)

# ── Login admin ──
try:
    ADM = admin_cookie()
    check("login admin", ADM != "")
except Exception as e:
    print(f"FAIL login admin: {e}")
    sys.exit(1)
AH = {"Origin": BASE}  # Cookie viaja por el parámetro cookie=

# ── Ids de las pestañas ──
st, ev = event_json()
if st != 200:
    print("FAIL evento no encontrado — ¿corriste seed-cupos-lote.ts?")
    sys.exit(1)
dist_by_label = {d["label"]: d for d in ev.get("distances", [])}
D10 = dist_by_label.get("10K", {}).get("id", "")
D21 = dist_by_label.get("21K", {}).get("id", "")

# ── [A] API pública: campos nuevos + cupos vivos ──
print("\n[A] API pública expone cupo real / interruptor / pestañas")
check("GET detalle 200", st == 200)
check("quotaTaken=0 inicial", ev.get("quotaTaken") == 0, str(ev.get("quotaTaken")))
check("soldOutManual=false inicial", ev.get("soldOutManual") is False, str(ev.get("soldOutManual")))
check("soldOutImage NO viaja en JSON público", ev.get("soldOutImage") == "", repr(ev.get("soldOutImage"))[:40])
check("10K visible con soldOut=false", dist_by_label.get("10K", {}).get("soldOut") is False)

# ── Cuentas de corredor ──
print("\n[·] Cuentas de corredor (registro + confirmación + login)")
COOKIES = {}
for i in range(6):
    ck, err = register_runner(i)
    COOKIES[i] = ck
    check(f"cuenta {i + 1} lista", ck is not None, err)

# ── [B] Cupo global: 2 pendientes llenan; la 3.ª → 400 ──
print("\n[B] Conteo anti-sobreventa (aprobadas + pendientes)")
st, hd, body = inscripcion(COOKIES[0], 0)
check("runner1 inscribe (pendiente) → 201", st in (200, 201), f"{st} {err_of(body)}")
st, ev = event_json()
check("quotaTaken=1 tras 1ª", ev.get("quotaTaken") == 1, str(ev.get("quotaTaken")))
st, hd, body = inscripcion(COOKIES[1], 1)
check("runner2 inscribe → 201", st in (200, 201), f"{st} {err_of(body)}")
st, ev = event_json()
check("quotaTaken=2 tras 2ª", ev.get("quotaTaken") == 2, str(ev.get("quotaTaken")))
check("spotsLeft=0", ev.get("maxParticipants") - ev.get("quotaTaken", 0) == 0)
st, hd, body = inscripcion(COOKIES[2], 2)
check("runner3 → 400 CUPOS AGOTADOS", st == 400 and "CUPOS AGOTADOS" in err_of(body), f"{st} {err_of(body)}")

# ── [C] Rechazar LIBERA cupo (server-side) ──
print("\n[C] Rechazo libera cupo con validación en servidor")
st, _, body = req("GET", "/api/admin/registrations?page=1&perPage=50&status=todos", headers=AH, cookie=ADM)
regs = json.loads(body).get("registrations", []) if st == 200 else []
r1 = next((x for x in regs if x.get("email") == RUNNERS[0]["email"]), None)
check("inscripción runner1 visible en admin", r1 is not None)
if r1:
    st, _, body = req("PATCH", f"/api/admin/registrations/{r1['id']}",
                      {"status": "REJECTED", "rejectReason": "E2E: liberar cupo"}, headers=AH, cookie=ADM)
    check("rechazo → 200", st == 200, f"{st} {err_of(body)}")
    st, ev = event_json()
    check("quotaTaken vuelve a 1 (cupo liberado)", ev.get("quotaTaken") == 1, str(ev.get("quotaTaken")))
    st, hd, body = inscripcion(COOKIES[2], 2)
    check("runner3 AHORA entra → 201", st in (200, 201), f"{st} {err_of(body)}")
    st, ev = event_json()
    check("quotaTaken=2 de nuevo", ev.get("quotaTaken") == 2, str(ev.get("quotaTaken")))

# ── [D] Cuota POR distancia (10K cupo propio 1) ──
print("\n[D] Cuota por pestaña de distancia (modalidad)")
st, _, body = req("GET", "/api/admin/registrations?page=1&perPage=50&status=todos", headers=AH, cookie=ADM)
regs = json.loads(body).get("registrations", []) if st == 200 else []
for x in regs:
    if x.get("email") in (RUNNERS[1]["email"], RUNNERS[2]["email"]):
        req("PATCH", f"/api/admin/registrations/{x['id']}",
            {"status": "REJECTED", "rejectReason": "E2E: liberar para fase D"}, headers=AH, cookie=ADM)
st, ev = event_json()
check("cupo liberado para fase D (quotaTaken=0)", ev.get("quotaTaken") == 0, str(ev.get("quotaTaken")))
# Ampliar el cupo global vía admin para aislar la cuota de la pestaña
st, _, body = req("PUT", f"/api/admin/events/{ev['id']}", {"maxParticipants": 50}, headers=AH, cookie=ADM)
check("admin amplía cupo global a 50", st == 200, f"{st} {err_of(body)}")
st, hd, body = inscripcion(COOKIES[3], 3, distance_id=D10)
check("runner4 inscribe por 10K (cupo propio 1/1) → 201", st in (200, 201), f"{st} {err_of(body)}")
st, ev = event_json()
d10 = next((d for d in ev.get("distances", []) if d["id"] == D10), {})
check("10K soldOut=true en API", d10.get("soldOut") is True, str(d10.get("soldOut")))
st, hd, body = inscripcion(COOKIES[4], 4, distance_id=D10)
check("runner5 → 400 CUPOS AGOTADOS por 10K", st == 400 and "CUPOS AGOTADOS" in err_of(body), f"{st} {err_of(body)}")
st, hd, body = inscripcion(COOKIES[4], 4, distance_id=D21)
check("runner5 entra por 21K (sin límite propio) → 201", st in (200, 201), f"{st} {err_of(body)}")

# ── [E] Interruptor manual «Cupos agotados» ──
print("\n[E] Interruptor manual de cierre por agotamiento")
st, ev = event_json()
st, _, body = req("PUT", f"/api/admin/events/{ev['id']}", {"maxParticipants": 2}, headers=AH, cookie=ADM)
st, _, body = req("PUT", f"/api/admin/events/{ev['id']}", {"soldOutManual": True}, headers=AH, cookie=ADM)
check("admin activa soldOutManual", st == 200, f"{st} {err_of(body)}")
st, ev = event_json()
check("detalle público soldOutManual=true", ev.get("soldOutManual") is True)
# El cupo está lleno (r4+r5... r4 en 10K y r5 en 21K → quotaTaken=2) — para
# probar que el interruptor bloquea AUNQUE QUEDEN CUPOS: rechazar a r5 primero
st, _, body = req("GET", "/api/admin/registrations?page=1&perPage=50&status=todos", headers=AH, cookie=ADM)
regs = json.loads(body).get("registrations", []) if st == 200 else []
for x in regs:
    if x.get("email") == RUNNERS[4]["email"]:
        req("PATCH", f"/api/admin/registrations/{x['id']}",
            {"status": "REJECTED", "rejectReason": "E2E: espacio para interruptor"}, headers=AH, cookie=ADM)
st, ev = event_json()
check("quotaTaken=1 (hay espacio real)", ev.get("quotaTaken") == 1, str(ev.get("quotaTaken")))
st, hd, body = inscripcion(COOKIES[5], 5)
check("runner6 → 403 por CIERRE MANUAL (aun con cupo libre)", st == 403 and "CUPOS AGOTADOS" in err_of(body), f"{st} {err_of(body)}")
st, _, body = req("PUT", f"/api/admin/events/{ev['id']}", {"soldOutManual": False}, headers=AH, cookie=ADM)
check("admin desactiva soldOutManual", st == 200)
st, hd, body = inscripcion(COOKIES[5], 5)
check("runner6 entra tras reabrir → 201", st in (200, 201), f"{st} {err_of(body)}")

# ── [F] Imagen «Cupos agotados» ──
print("\n[F] Imagen de «Cupos agotados» por evento")
# Sin imagen → 404 (respaldo VBR en el cliente)
st, _, _ = req("GET", f"/api/events/{SLUG}/image?variant=soldout")
check("sin imagen configurada → 404", st == 404, str(st))
# 1px PNG de prueba
PNG_1PX = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
st, _, body = req("PUT", f"/api/admin/events/{ev['id']}", {"soldOutImage": PNG_1PX}, headers=AH, cookie=ADM)
check("PUT soldOutImage → 200", st == 200, f"{st} {err_of(body)}")
st, hd, body = req("GET", f"/api/events/{SLUG}/image?variant=soldout")
check("image?variant=soldout → 200", st == 200, str(st))
check("Content-Type image/png", (hd.get("content-type") or "") == "image/png", str(hd.get("content-type")))
st, ev = event_json()
check("soldOutImage sigue SIN exponerse en JSON", ev.get("soldOutImage") == "")

print("\n" + "=" * 72)
print(f"RESULTADO: {PASSED} OK · {FAILED} FAIL")
print("=" * 72)
sys.exit(1 if FAILED else 0)
