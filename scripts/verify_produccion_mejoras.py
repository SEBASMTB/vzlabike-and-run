#!/usr/bin/env python3
"""
VERIFICACIÓN EN PRODUCCIÓN de las 3 MEJORAS GLOBALES del formulario de
inscripción (commit d02a4ec) + que el storage Blob sigue intacto:

  B1. «1. Datos bancarios del evento (Realiza tu pago aquí)» como bloque
      informativo + «2. Selecciona cómo pagaste para registrar tu comprobante»
      → se comprueba que los textos nuevos están en el bundle servido al
      navegador en /eventos/{slug}/inscribirse.
  B2. DECLARACIÓN DE ACEPTACIÓN en el recibo final (+ documento y fecha/hora)
      → texto legal presente en el bundle del wizard.
  B3. Validación temprana de cédula duplicada:
      POST /api/events/{slug}/check-cedula
      → inscrita exacta = exists:true, variante de formato = exists:true,
        cédula nueva = exists:false, evento inexistente = 404,
        rate limit 30/min = 429 al saturar.
  Extra: comprobantes admin sigue en modo «blob» (nada dañado por el deploy).

Contraseña admin SOLO por variable de entorno VBR_ADMIN_PASS (jamás en archivos).
Sin escrituras en la BD: todo es de solo lectura (el rate-limit test se hace
con cédulas que no existen y solo toca el límite por IP, se espera la ventana).
"""
import json
import os
import re
import sys
import time
import urllib.parse

import requests

BASE = "https://vzlabike-and-run.vercel.app"
SLUG_DP = "2da-edicion-divina-pastora-mangocenter"
SLUG_SS = "media-maraton-internacional-de-san sebastian"  # con espacio, real

PASS = os.environ.get("VBR_ADMIN_PASS")
if not PASS:
    print("ERROR: exporta VBR_ADMIN_PASS antes de ejecutar.")
    sys.exit(2)

s = requests.Session()
s.headers["User-Agent"] = "verify-mejoras/1.0"
resultados = []


def check(nombre, ok, detalle=""):
    resultados.append((nombre, ok, detalle))
    print(f"  [{'PASS' if ok else 'FAIL'}] {nombre}" + (f" — {detalle}" if detalle else ""))


def login():
    r = s.post(f"{BASE}/api/admin/auth", json={"password": PASS}, timeout=30)
    if r.status_code != 200:
        print(f"ERROR login admin: {r.status_code}")
        sys.exit(2)
    return r


def obtener_cedula_real():
    """Cédula real de una inscripción de Divina Pastora (solo lectura)."""
    r = s.get(f"{BASE}/api/admin/registrations", timeout=30)
    r.raise_for_status()
    data = r.json()
    regs = data.get("registrations") or data.get("data") or data
    if isinstance(regs, dict):
        regs = regs.get("registrations") or []
    for reg in regs:
        if reg.get("eventId") == ID_DP and (reg.get("idNumber") or reg.get("cedula")):
            return (reg.get("idNumber") or reg.get("cedula")).strip()
    return None


def check_cedula(slug, cedula):
    url = f"{BASE}/api/events/{urllib.parse.quote(slug, safe='')}/check-cedula"
    return s.post(url, json={"cedula": cedula}, timeout=30)


def textos_del_bundle(slug):
    """Descarga el HTML de inscribirse + todos los chunks JS y busca textos."""
    pagina = f"{BASE}/eventos/{urllib.parse.quote(slug, safe='')}/inscribirse"
    r = s.get(pagina, timeout=30)
    html = r.text
    trozos = set(re.findall(r"/_next/static/chunks/[^\"']+?\.js", html))
    # el HTML de la página puede traer el payload RSC con textos server-side;
    # los textos del wizard (client) viven en los chunks.
    texto_total = html
    for t in list(trozos)[:60]:
        rc = s.get(f"{BASE}{t}", timeout=30)
        if rc.status_code == 200:
            texto_total += rc.text
    return texto_total, r.status_code


print("== 0. LOGIN ADMIN ==")
login()
print("  ok")

print("\n== 1. EVENTO DIVINA PASTORA (id/slug) ==")
r = s.get(f"{BASE}/api/events?fresh=1", timeout=60)
evs = r.json()
if isinstance(evs, dict):
    evs = evs.get("events") or evs.get("eventos") or []
ev_dp = next((e for e in evs if e.get("slug") == SLUG_DP), None)
check("evento Divina Pastora presente", ev_dp is not None)
ID_DP = ev_dp["id"] if ev_dp else None

print("\n== 2. B3 — CHECK-CEDULA EN PRODUCCIÓN ==")
ced_real = obtener_cedula_real()
print(f"  cédula real inscrita: {'presente (no se imprime por privacidad)' if ced_real else 'NO encontrada'}")

if ced_real:
    r = check_cedula(SLUG_DP, ced_real)
    check("inscrita exacta → exists:true", r.status_code == 200 and r.json().get("exists") is True,
          f"HTTP {r.status_code} {r.json()}")

    # variante de formato: prefijo + puntos (ej. V-12.345.678)
    digitos = re.sub(r"\D", "", ced_real)
    variante = f"V-{digitos[:-6]}.{digitos[-6:-3]}.{digitos[-3:]}" if len(digitos) >= 7 else None
    if variante and variante != ced_real:
        r = check_cedula(SLUG_DP, variante)
        check(f"variante formateada → exists:true", r.status_code == 200 and r.json().get("exists") is True,
              f"HTTP {r.status_code} {r.json()}")

r = check_cedula(SLUG_DP, "30000000")
check("cédula NO inscrita → exists:false", r.status_code == 200 and r.json().get("exists") is False,
      f"HTTP {r.status_code} {r.json()}")

r = check_cedula(SLUG_DP, "")
check("vacía → exists:false", r.status_code == 200 and r.json().get("exists") is False,
      f"HTTP {r.status_code} {r.json()}")

r = check_cedula("slug-que-no-existe-xyz", "12345678")
check("evento inexistente → 404", r.status_code == 404, f"HTTP {r.status_code}")

r = check_cedula(SLUG_SS, "30000000")
check("slug San Sebastián (con espacio) → 200", r.status_code == 200,
      f"HTTP {r.status_code} {r.json()}")

print("\n== 3. B3 — RATE LIMIT (30/min por IP) ==")
codigos = []
for i in range(35):
    rr = check_cedula(SLUG_DP, f"9{i:07d}")
    codigos.append(rr.status_code)
    if rr.status_code == 429:
        break
hubo_429 = 429 in codigos
check("saturación → 429 con Retry-After", hubo_429 and "retry-after" in {k.lower() for k in s.head(f"{BASE}/api/events", timeout=10).headers} | {k.lower() for k in (rr.headers or {}).keys()},
      f"tras {len(codigos)} llamadas: {codigos[-1]}")
time.sleep(65)  # esperar ventana para no dejar bloqueada la IP del sandbox

print("\n== 4. B1/B2 — TEXTOS NUEVOS EN EL BUNDLE DEL WIZARD ==")
texto, st = textos_del_bundle(SLUG_DP)
check("página /inscribirse responde 200", st == 200, f"HTTP {st}")
check("«Datos bancarios del evento» presente (B1)", "Datos bancarios del evento" in texto)
check("«Realiza tu pago aquí» presente (B1)", "Realiza tu pago aquí" in texto)
check("«Selecciona cómo pagaste» presente (B1)", "Selecciona cómo pagaste" in texto)
check("«DECLARACIÓN DE ACEPTACIÓN» presente (B2)", "DECLARACIÓN DE ACEPTACIÓN" in texto)
check("«Exoneración de Responsabilidad» presente (B2)", "Exoneración de Responsabilidad" in texto)
check("«Ya te encuentras inscrito en este evento» presente (B3 alerta)",
      "Ya te encuentras inscrito en este evento" in texto)

print("\n== 5. STORAGE COMPROBANTES SIGUE EN MODO blob (nada dañado) ==")
for e in evs:
    r = s.get(f"{BASE}/api/admin/events/{e['id']}/comprobantes", timeout=30)
    if r.status_code == 200:
        modo = r.json().get("modo")
        check(f"modo storage «{e['slug'][:35]}» = blob", modo == "blob", f"modo={modo}")
    else:
        check(f"comprobantes «{e['slug'][:35]}» consultable", False, f"HTTP {r.status_code}")

print("\n== RESUMEN ==")
fails = [n for n, ok, _ in resultados if not ok]
print(f"  total={len(resultados)}  pass={len(resultados) - len(fails)}  fail={len(fails)}")
if fails:
    print("  FALLARON:")
    for n in fails:
        print(f"   - {n}")
    sys.exit(1)
print("  TODO VERDE")
