#!/usr/bin/env python3
"""E2E: /api/translate contra el servidor real — los nombres propios NUNCA se
traducen (Divina Pastora no puede salir Divine Shepherdess) y el resto sí."""
import json, time, urllib.request, sys

PAYLOAD = {
    "to": "en",
    "items": {
        "hidratacion": "Hidratación oficial cortesía de Divina Pastora",
        "html": "Patrocinado por <strong>Divina Pastora</strong> y MangoCenter en el circuito de Mérida",
        "multi": "Evento organizado por Active Evolution con la marca aliada Divina Pastora MangoCenter y la cronometraje de VBRWorks",
        "minuscula": "Gracias a divina pastora por el apoyo en cada prueba",
        "sin_nombres": "En sus marcas: la prueba 10K comienza a las 7:00 a. m. con franela oficial",
    },
}

req = urllib.request.Request(
    "http://localhost:3111/api/translate",
    data=json.dumps(PAYLOAD).encode(),
    headers={"Content-Type": "application/json"},
    method="POST",
)

t0 = time.time()
with urllib.request.urlopen(req, timeout=60) as r:
    data = json.loads(r.read())
dt = time.time() - t0

# Segunda llamada: debe salir de la caché (rápida)
t1 = time.time()
with urllib.request.urlopen(urllib.request.Request(req.full_url, data=req.data, headers=req.headers, method="POST"), timeout=60) as r:
    data2 = json.loads(r.read())
dt2 = time.time() - t1

out = data["out"]
errores = []

def check(cond, msg):
    print(("OK  " if cond else "FALLO ") + msg)
    if not cond:
        errores.append(msg)

todo = " ".join(out.values())
check("Divine Shepherdess" not in todo, "Ningún output contiene 'Divine Shepherdess'")
check("Divina Pastora" in out["hidratacion"], f"hidratacion conserva 'Divina Pastora': {out['hidratacion']}")
check("<strong>Divina Pastora</strong>" in out["html"] and "MangoCenter" in out["html"], f"html conserva etiqueta y ambos nombres: {out['html']}")
check("Active Evolution" in out["multi"] and "Divina Pastora" in out["multi"] and "VBRWorks" in out["multi"], f"multi conserva los 3+ nombres: {out['multi']}")
check("divina pastora" in out["minuscula"].lower(), f"minuscula conserva el nombre en su caja original: {out['minuscula']}")
check("english" in out["minuscula"].lower() or "support" in out["minuscula"].lower(), f"minuscula SÍ se tradujo el resto: {out['minuscula']}")
low = out["sin_nombres"].lower()
check("on your marks" in low and "7:00 a.m." in low and "flannel" not in low and "test" not in low, f"sin_nombres traducido con glosario+normalización: {out['sin_nombres']}")
check(data2["out"] == out, "Segunda llamada: resultados idénticos (caché)")
check(dt2 < dt, f"Caché más rápida: 1ª {dt:.2f}s → 2ª {dt2:.2f}s")

print("\n--- Outputs EN ---")
for k, v in out.items():
    print(f"{k}: {v}")
sys.exit(1 if errores else 0)
