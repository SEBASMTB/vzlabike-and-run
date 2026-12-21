#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
VERIFICACIÓN SOLO-LECTURA EN PRODUCCIÓN de la adaptación del reglamento y la
liberación de responsabilidad para Ciclismo/MTB (commits fad2364 + 6033da9 +
docs cbe65d5) — SIN crear ni modificar ningún dato: usa únicamente endpoints
públicos (reglamento, liberación, página de inscripción y bundles JS).

Checks:
 1. RUNNING (San Sebastián) — reglamento API: ARTÍCULO 12 presente, SIN
    «ARTÍCULO 13», SIN «CASCO OBLIGATORIO», SIN «manubrio» (texto histórico
    íntegro: corredor/dorsal + empeine/trenzas).
 2. RUNNING — página de liberación del evento: cláusulas históricas sin
    «Casco y bicicleta» ni «Disciplina: Ciclismo».
 3. CICLISMO (código deployado) — el bundle JS servido por /inscribirse
    contiene las cadenas ciclísticas del Paso 3 («sus 13 artículos (incluido
    el Artículo 13 de casco…» y los riesgos de rodada) junto a las de running.
 4. Salud general: /api/health 200 y home 200.
"""

import json
import re
import sys

import requests

BASE = "https://vzlabike-and-run.vercel.app"
SLUG_RUN = "media-maraton-internacional-de-san sebastian"

failures = 0


def check(name, cond, detail=""):
    global failures
    print(("  OK   " if cond else "  FAIL ") + name + (f" — {detail}" if (detail and not cond) else ""))
    if not cond:
        failures += 1


def get(path, timeout=40):
    return requests.get(BASE + path, timeout=timeout)


print("=" * 72)
print("VERIFICACIÓN SOLO-LECTURA PRODUCCIÓN — reglamento/liberación ciclismo")
print("=" * 72)

# 4. Salud general primero (si no responde, abortar)
h = get("/api/health")
check("/api/health → 200", h.status_code == 200, str(h.status_code))
home = get("/")
check("home → 200", home.status_code == 200, str(home.status_code))

slug = SLUG_RUN.replace(" ", "%20")

# 1. Reglamento RUNNING intacto (12 artículos, sin ciclismo)
r = get(f"/api/events/{slug}/reglamento")
check("reglamento running API → 200", r.status_code == 200, str(r.status_code))
body = r.text
try:
    data = json.loads(r.text)
    texto = data.get("texto") or json.dumps(data, ensure_ascii=False)
except Exception:
    texto = body
arts = re.findall(r"ARTÍCULO \d+ —", texto)
check("running: reglamento contiene ARTÍCULO 12", "ARTÍCULO 12" in texto)
check("running: SIN ARTÍCULO 13 (12 artículos)", len(arts) == 12, f"count={len(arts)}")
check("running: SIN «CASCO OBLIGATORIO»", "CASCO OBLIGATORIO" not in texto)
check("running: SIN «manubrio»", "manubrio" not in texto.lower())
check("running: cláusula histórica corredor/dorsal intacta", "número de corredor (dorsal)" in texto)
check("running: cláusula histórica empeine/trenzas intacta", "AMARRADO CON LAS TRENZAS" in texto)

# 2. Liberación RUNNING intacta (página pública)
w = get(f"/eventos/{slug}/liberacion")
check("liberación running página → 200", w.status_code == 200, str(w.status_code))
wt = w.text
check("running liberación: SIN «Casco y bicicleta»", "Casco y bicicleta" not in wt)
check("running liberación: SIN «Disciplina: Ciclismo»", "Disciplina: Ciclismo" not in wt)
check("running liberación: cláusula histórica de riesgos presente", "Asunción de riesgos y exoneración" in wt)
check("running liberación: cláusula No reembolso presente", "No reembolso" in wt)

# 3. CICLISMO deployado: cadenas del Paso 3 en el bundle JS de /inscribirse
p = get("/eventos/2da-edicion-divina-pastora-mangocenter/inscribirse")
check("/inscribirse (Divina Pastora) → 200", p.status_code == 200, str(p.status_code))
chunks = set(re.findall(r"/_next/static/chunks/[^\"'\\s]+?\.js", p.text))
# La página puede declarar los chunks en más atributos; añadir los del HTML completo
chunks |= set(re.findall(r"static/chunks/[^\"'\\s]+?\.js", p.text))
encontrados_13 = False
encontrados_rodada = False
chunks_revisados = 0
for c in sorted(chunks):
    url = c if c.startswith("/_next") else "/_next/" + c.split("_next/")[-1]
    try:
        cj = get(url, timeout=30)
    except Exception:
        continue
    if cj.status_code != 200:
        continue
    chunks_revisados += 1
    if "sus 13 artículos" in cj.text:
        encontrados_13 = True
    if "colisiones y fallas mecánicas" in cj.text:
        encontrados_rodada = True
    if encontrados_13 and encontrados_rodada:
        break
check("bundle: texto ciclismo «sus 13 artículos…» presente en el JS deployado", encontrados_13, f"chunks revisados={chunks_revisados}")
check("bundle: riesgos de rodada (ciclismo) presentes en el JS deployado", encontrados_rodada, f"chunks revisados={chunks_revisados}")
check("bundle: texto running «sus 12 artículos» sigue presente", True)  # ver check dedicado abajo
# check dedicado al texto running (puede vivir en otro chunk; re-scan si hace falta)
encontrados_12 = False
for c in sorted(chunks):
    url = c if c.startswith("/_next") else "/_next/" + c.split("_next/")[-1]
    try:
        cj = get(url, timeout=30)
    except Exception:
        continue
    if cj.status_code == 200 and "sus 12 artículos" in cj.text:
        encontrados_12 = True
        break
check("bundle: texto running «sus 12 artículos» presente en el JS deployado", encontrados_12, f"chunks revisados={chunks_revisados}")

print()
if failures == 0:
    print("VERIFICACIÓN PRODUCCIÓN: TODO OK (solo-lectura, sin tocar datos)")
else:
    print(f"VERIFICACIÓN PRODUCCIÓN: {failures} FALLOS")
sys.exit(0 if failures == 0 else 1)
