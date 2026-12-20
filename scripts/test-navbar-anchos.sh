#!/bin/bash
# Verificación del navbar VBR en anchos intermedios:
# mide desborde real (px), visibilidad de Presupuesto/teléfono/textos y logo en cada ancho.
# Uso: E2E_BASE=https://vzlabike-and-run.vercel.app bash scripts/test-navbar-anchos.sh
set -u
BASE="${E2E_BASE:-http://localhost:3001}"
mkdir -p scripts/shots

MEASURE='JSON.stringify((() => {
  const header = document.querySelector("header");
  if (!header) return {error:"no header"};
  const row = header.querySelector(":scope > div > div");
  if (!row) return {error:"no row"};
  const iw = window.innerWidth;
  let maxRight = 0, maxEl = "";
  for (const el of row.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") continue;
    if (r.width === 0 && r.height === 0) continue;
    if (r.right > maxRight) { maxRight = r.right; maxEl = el.tagName + ":" + (el.textContent||"").trim().slice(0,20); }
  }
  let presu = {visible:false};
  for (const b of row.querySelectorAll("button")) {
    const t = (b.textContent||"").trim();
    if (t.startsWith("Solicitar")) {
      const r = b.getBoundingClientRect();
      presu = {visible: getComputedStyle(b).display !== "none", right: Math.round(r.right), w: Math.round(r.width), clip: Math.round(r.right - iw)};
    }
  }
  const phone = row.querySelector("a[href^=\"tel:\"]");
  const logo = row.querySelector("img");
  const texts = Array.from(row.querySelectorAll("span"))
    .filter(s => ["Iniciar Sesión","Registrarse"].includes((s.textContent||"").trim()))
    .filter(s => getComputedStyle(s).display !== "none")
    .map(s => (s.textContent||"").trim());
  return {
    iw,
    overflow: Math.round(maxRight - iw),
    maxRight: Math.round(maxRight),
    maxEl,
    logo: logo ? Math.round(logo.getBoundingClientRect().width) + "x" + Math.round(logo.getBoundingClientRect().height) : "0",
    presu,
    phone: phone ? getComputedStyle(phone).display !== "none" : false,
    texts,
    docScroll: document.documentElement.scrollWidth - iw
  };
})())'

agent-browser open "$BASE" > /dev/null 2>&1
agent-browser wait --load networkidle > /dev/null 2>&1

for W in 1024 1180 1280 1366 1425 1536 1570 1600 1920; do
  agent-browser set viewport $W 800 > /dev/null 2>&1
  agent-browser wait 500 > /dev/null 2>&1
  OUT=$(agent-browser eval "$MEASURE" 2>&1)
  echo "=== $W ==="
  echo "$OUT"
done

# Capturas de evidencia en los anchos clave
for W in 1280 1366 1425 1570 1920; do
  agent-browser set viewport $W 800 > /dev/null 2>&1
  agent-browser wait 500 > /dev/null 2>&1
  agent-browser screenshot "scripts/shots/navbar-${W}.png" > /dev/null 2>&1
done
echo "capturas: scripts/shots/navbar-{1280,1366,1425,1570,1920}.png"
