#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
E2E "Reglamento de la ficha" (browser real vía agent-browser):
la sección Reglamento se pinta SOLO con el contenido propio del organizador
y desaparece por completo si el evento no tiene reglamento cargado.

4 eventos de prueba (scripts/seed-reglamentos.ts — crearlos ANTES):
  e2e-reg-sin    → sin reglamento      → sección AUSENTE del DOM
  e2e-reg-texto  → solo texto          → texto del organizador, SIN botón
  e2e-reg-pdf    → solo archivo subido → botón de descarga, SIN marco vacío
  e2e-reg-ambos  → texto + archivo     → texto del organizador + botón

Anti-reglamento-fijo: en NINGÚN escenario debe aparecer texto de la
plantilla automática (ARTÍCULO/DISPOSICIONES) ni el botón del PDF auto
(/reglamento/pdf). El endpoint del PDF auto NO se toca (lo usan los
correos de aprobación) — solo se verifica que sigue vivo.

Requiere: servidor en BASE (next start) + agent-browser instalado.
Limpieza posterior: scripts/cleanup-reglamentos.ts
"""
import json
import subprocess
import sys
import urllib.request

BASE = "http://localhost:3001"
OK = []
FAIL = []


def check(nombre, cond, detalle=""):
    if cond:
        OK.append(nombre)
        print(f"  OK    {nombre}")
    else:
        FAIL.append(nombre)
        print(f"  FAIL  {nombre} {detalle}")


def ab(*args):
    """Ejecuta agent-browser y devuelve stdout."""
    return subprocess.run(
        ["agent-browser", *args], capture_output=True, text=True, timeout=120
    ).stdout.strip()


def ab_open(url, texto_espera):
    ab("open", url)
    ab("wait", "--load", "networkidle")
    r = ab("wait", "--text", texto_espera)
    if texto_espera not in r:
        ab("wait", texto_espera)
    ab("wait", "800")


def ab_eval_json(expr):
    raw = ab("eval", expr)
    try:
        return json.loads(json.loads(raw)) if raw.startswith('"') else json.loads(raw)
    except Exception:
        return {"_raw": raw}


SEC_JS = """
JSON.stringify((() => {
  const sec = document.querySelector('#reglamento');
  if (!sec) return { seccion: false, tituloEnPagina: document.body.innerText.includes('%s') };
  const t = sec.innerText;
  const hrefs = Array.from(sec.querySelectorAll('a')).map(a => a.getAttribute('href'));
  return {
    seccion: true,
    tieneTextoOrg: %s,
    tieneTextoAuto: /ARTÍCULO|ARTICLE|DISPOSICIONES GENERALES/.test(t),
    botones: hrefs,
    marcoProse: !!sec.querySelector('.prose'),
  };
})())
"""

PDF_HREF = "/uploads/reglamentos/reglamento-e2e.pdf"

# ─── 1. Evento SIN reglamento → sección completamente ausente ───
print("[1] e2e-reg-sin — SIN reglamento cargado")
ab_open(f"{BASE}/eventos/e2e-reg-sin", "E2E REGLAMENTO SIN")
r = ab_eval_json(SEC_JS % ("E2E REGLAMENTO SIN", "false"))
check("sección #reglamento AUSENTE del DOM", not r.get("seccion"))
check("el resto de la ficha carga (título visible)", r.get("tituloEnPagina") is True)

# ─── 2. Evento con SOLO texto authored ───
print("[2] e2e-reg-texto — SOLO texto del organizador")
ab_open(f"{BASE}/eventos/e2e-reg-texto", "E2E REGLAMENTO TEXTO")
r = ab_eval_json(SEC_JS % ("E2E REGLAMENTO TEXTO", "t.includes('REGLA 1: El participante debe recoger su kit')"))
check("sección #reglamento presente", r.get("seccion") is True)
check("muestra el TEXTO del organizador", r.get("tieneTextoOrg") is True)
check("SIN botón de descarga (no hay archivo subido)", r.get("botones") == [])
check("SIN reglamento automático (plantilla)", r.get("tieneTextoAuto") is False)
check("texto dentro del marco prose", r.get("marcoProse") is True)

# ─── 3. Evento con SOLO archivo subido ───
print("[3] e2e-reg-pdf — SOLO archivo subido")
ab_open(f"{BASE}/eventos/e2e-reg-pdf", "E2E REGLAMENTO PDF")
r = ab_eval_json(SEC_JS % ("E2E REGLAMENTO PDF", "false"))
check("sección #reglamento presente", r.get("seccion") is True)
check("botón de descarga del ARCHIVO SUBIDO presente",
      r.get("botones") == [PDF_HREF])
check("SIN marco de texto vacío (sin div.prose)", r.get("marcoProse") is False)
check("SIN reglamento automático (plantilla)", r.get("tieneTextoAuto") is False)

# ─── 4. Evento con texto + archivo ───
print("[4] e2e-reg-ambos — texto + archivo subido")
ab_open(f"{BASE}/eventos/e2e-reg-ambos", "E2E REGLAMENTO AMBOS")
r = ab_eval_json(SEC_JS % ("E2E REGLAMENTO AMBOS", "t.includes('audífonos')"))
check("sección #reglamento presente", r.get("seccion") is True)
check("muestra el TEXTO del organizador", r.get("tieneTextoOrg") is True)
check("botón de descarga del ARCHIVO SUBIDO presente",
      r.get("botones") == [PDF_HREF])
check("SIN reglamento automático (plantilla)", r.get("tieneTextoAuto") is False)

# ─── 5. Regla anti-reglamento-fijo en TODOS los escenarios ───
print("[5] Anti-reglamento-fijo en la ficha (los 4 escenarios)")
for slug in ["e2e-reg-sin", "e2e-reg-texto", "e2e-reg-pdf", "e2e-reg-ambos"]:
    r = ab_eval_json("JSON.stringify({auto: /ARTÍCULO \\d|DISPOSICIONES GENERALES/.test(document.body.innerText), pdfAuto: document.body.innerHTML.includes('/reglamento/pdf')})")
    check(f"{slug}: sin plantilla fija ni botón PDF auto",
          r.get("auto") is False and r.get("pdfAuto") is False)

# ─── 6. El PDF auto del CORREO sigue vivo (flujo de aprobación intacto) ───
print("[6] Endpoint /reglamento/pdf (correos) sigue vivo")
try:
    with urllib.request.urlopen(f"{BASE}/api/events/e2e-reg-ambos/reglamento/pdf", timeout=30) as resp:
        head = resp.headers.get("Content-Type", "")
        body = resp.read()
        check("PDF auto responde 200 con application/pdf",
              resp.status == 200 and "pdf" in head.lower() and body[:4] == b"%PDF")
except Exception as e:
    check("PDF auto responde 200", False, str(e))

# ─── Resumen ───
print(f"\nRESULTADO: {len(OK)} OK, {len(FAIL)} FAIL")
if FAIL:
    print("FALLOS:", FAIL)
    sys.exit(1)
print("TODO OK")
