#!/usr/bin/env python3
"""Cobertura i18n: claves usadas en el código vs definidas en el diccionario.
Solo cuenta claves con formato i18n (segmento.minuscula...) — los literales
de labels de tablas ("Banco", "asc", "H2") NO son claves de traducción.
Los prefijos dinámicos (t(`detalle.sport.${x}`)) se validan por prefijo.
"""
import re, glob, sys

src = open("/home/z/my-project/src/lib/i18n.tsx", encoding="utf-8").read()
defined = set(re.findall(r'"([a-zA-Z0-9_.\-]+)"\s*:\s*\{\s*es\s*:', src))

# Clave i18n plausible: empieza con segmento en minúscula + punto, sin espacios
KEY_RE = re.compile(r'"([a-z][a-z0-9_]*(?:\.[a-zA-Z0-9_.\-]+)+)"')
T_CALL = re.compile(r'\bt\(\s*(["\'`])([a-zA-Z0-9_.\-]+)\1')

used, dyn_prefixes = set(), set()
for f in glob.glob("/home/z/my-project/src/**/*.tsx", recursive=True) + glob.glob("/home/z/my-project/src/**/*.ts", recursive=True):
    if "i18n.tsx" in f:
        continue
    text = open(f, encoding="utf-8").read()
    for m in T_CALL.finditer(text):
        quote, key = m.group(1), m.group(2)
        if quote == "`" and key.endswith("."):
            dyn_prefixes.add(key)  # prefijo dinámico: t(`detalle.sport.${x}`)
        elif "." in key:
            used.add(key)
    # label: "clave" solo si parece clave i18n (navLinks del Header/Footer)
    for m in re.finditer(r'label:\s*"([a-z][a-z0-9_]*\.[a-zA-Z0-9_.\-]+)"', text):
        used.add(m.group(1))

missing = sorted(k for k in used if k not in defined)
bad_prefix = sorted(p for p in dyn_prefixes if not any(k.startswith(p) for k in defined))
print(f"Definidas: {len(defined)} | Usadas estáticas: {len(used)} | Prefijos dinámicos: {len(dyn_prefixes)}")
for k in missing:
    print(f"  FALTA: {k}")
for p in bad_prefix:
    print(f"  PREFIJO SIN CLAVES: {p}")
sys.exit(1 if (missing or bad_prefix) else 0)
