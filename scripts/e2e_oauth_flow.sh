#!/bin/bash
# ============================================================
# E2E — Turnstile fail-closed + «Continuar con Google» + acceso sin contraseña
# Fase 1: TURNSTILE_SECRET_KEY activa → rechazos 400 sin token (fail-closed)
# Fase 2: sin TURNSTILE (dev) → flujo completo magic link + OAuth con mock
# ============================================================
set -u
cd /home/z/my-project
BASE="http://localhost:3001"
LOG=/tmp/e2e-server.log
PASS=0; FAIL=0

ck() { # ck <desc> <expected> <actual>
  if [ "$2" = "$3" ]; then PASS=$((PASS+1)); echo "  PASS: $1";
  else FAIL=$((FAIL+1)); echo "  FAIL: $1 — esperado [$2] obtenido [$3]"; fi
}

kill_server() {
  # El worker se renombra a "next-server (vN)": matar por AMBOS patrones
  pkill -f "next start -p 3001" 2>/dev/null
  pkill -f "next-server" 2>/dev/null
  sleep 1
  for i in $(seq 1 10); do
    if ! ss -tln 2>/dev/null | grep -q ":3001 "; then return 0; fi
    pkill -9 -f "next-server" 2>/dev/null; sleep 1
  done
  echo "  AVISO: puerto 3001 sigue ocupado"
}

jqval() { # jqval <campo> <archivo-json>
  python3 -c "import json,sys;d=json.load(open('$2'));print(d.get('$1',''))" 2>/dev/null
}

echo "══ SEED ══"
node scripts/e2e_seed_oauth.mjs seed || { echo "SEED ERROR"; exit 1; }
node scripts/e2e_seed_oauth.mjs clean > /dev/null 2>&1
node scripts/e2e_seed_oauth.mjs seed > /dev/null

echo "══ ARRANQUE SERVIDOR (fase 1: TURNSTILE activa) ══"
kill_server
node scripts/e2e_oauth_mock.mjs > /tmp/e2e-mock.log 2>&1 &
sleep 0.5
TURNSTILE_SECRET_KEY=secret-test-e2e \
GOOGLE_CLIENT_ID=test-client-id.apps.googleusercontent.com \
GOOGLE_CLIENT_SECRET=test-secret \
GOOGLE_TOKEN_URL=http://localhost:3101/token \
GOOGLE_USERINFO_URL=http://localhost:3101/userinfo \
AUTH_SECRET=e2e-secret-0123456789 \
npx next start -p 3001 > "$LOG" 2>&1 &
for i in $(seq 1 30); do
  curl -s -o /dev/null "$BASE/iniciar-sesion" && break; sleep 1
done
curl -s -o /dev/null "$BASE/iniciar-sesion" || { echo "SERVER NO RESPONDE"; exit 1; }
echo "servidor listo"

echo "══ FASE 1: Turnstile fail-closed ══"
R=$(curl -s -X POST "$BASE/api/auth/registrarse" -H "Content-Type: application/json" -d '{}' -w "|%{http_code}")
ck "registrarse sin token → 400" "400" "${R##*|}"
echo "$R" | grep -q "Falta la verificación humana" && ck "mensaje captcha presente" "y" "y" || ck "mensaje captcha presente" "y" "n"

R=$(curl -s -X POST "$BASE/api/auth/acceso-sin-contrasena" -H "Content-Type: application/json" -d '{"email":"e2e.magic@vbrtest.com"}' -w "|%{http_code}")
ck "acceso-sin-contrasena sin token → 400" "400" "${R##*|}"

R=$(curl -s -X POST "$BASE/api/auth/registrarse" -H "Content-Type: application/json" -d '{"email":"nuevo@vbrtest.com","password":"secreto123","nombre":"A","apellido":"B","captchaToken":"token-falso-abc"}' -w "|%{http_code}")
ck "registrarse token inválido → 400 (siteverify rechaza)" "400" "${R##*|}"

D=$(node scripts/e2e_seed_oauth.mjs dump | grep -c '"email"')
ck "BD intacta tras rechazos (4 usuarios de prueba, 0 basura)" "4" "$D"

echo "══ FASE 1: Google inicio + state ══"
H=$(curl -s -D - -o /dev/null -c /tmp/jar1.txt "$BASE/api/auth/google/inicio?redirect=/mi-perfil" | tr -d '\r')
echo "$H" | grep -qi "location: https://accounts.google.com/o/oauth2/v2/auth" && ck "302 a accounts.google.com" "y" "y" || ck "302 a accounts.google.com" "y" "n"
echo "$H" | grep -q "state=" && ck "state en la URL" "y" "y" || ck "state en la URL" "y" "n"
grep -q "vbr_oauth_state" /tmp/jar1.txt && ck "cookie vbr_oauth_state puesta" "y" "y" || ck "cookie vbr_oauth_state puesta" "y" "n"
STATE=$(echo "$H" | grep -o "state=[^&]*" | head -1 | cut -d= -f2)
H=$(curl -s -D - -o /dev/null -b /tmp/jar1.txt "$BASE/api/auth/google/callback?code=x&state=manipulado")
echo "$H" | grep -q "google=error" && ck "callback con state manipulado → error" "y" "y" || ck "callback con state manipulado → error" "y" "n"
H=$(curl -s -D - -o /dev/null "$BASE/api/auth/google/callback?code=x&state=$STATE")
echo "$H" | grep -q "google=error" && ck "callback SIN cookie → error (anti-CSRF)" "y" "y" || ck "callback SIN cookie → error (anti-CSRF)" "y" "n"

echo "══ REINICIO fase 2: sin TURNSTILE (flujo completo) ══"
kill_server
GOOGLE_CLIENT_ID=test-client-id.apps.googleusercontent.com \
GOOGLE_CLIENT_SECRET=test-secret \
GOOGLE_TOKEN_URL=http://localhost:3101/token \
GOOGLE_USERINFO_URL=http://localhost:3101/userinfo \
AUTH_SECRET=e2e-secret-0123456789 \
npx next start -p 3001 > "$LOG" 2>&1 &
for i in $(seq 1 30); do curl -s -o /dev/null "$BASE/iniciar-sesion" && break; sleep 1; done
echo "servidor listo (fase 2)"

echo "══ FASE 2: acceso sin contraseña (magic link) ══"
: > "$LOG"
R=$(curl -s -X POST "$BASE/api/auth/acceso-sin-contrasena" -H "Content-Type: application/json" -d '{"email":"e2e.magic@vbrtest.com"}' -w "|%{http_code}")
ck "solicitud de enlace → 200" "200" "${R##*|}"
sleep 1
LINK=$(grep -ao "http://localhost:3001/api/auth/acceso-sin-contrasena/confirmar?token=[^ ]*" "$LOG" | tail -1)
[ -n "$LINK" ] && ck "enlace en el log del servidor" "y" "y" || ck "enlace en el log del servidor" "y" "n"
H=$(curl -s -D - -o /dev/null -c /tmp/jar-magic.txt "$LINK")
echo "$H" | grep -qi "location: /" && ck "consume → 302 a /" "y" "y" || ck "consume → 302 a /" "y" "n"
grep -q "vbr_user_token" /tmp/jar-magic.txt && ck "cookie de sesión puesta" "y" "y" || ck "cookie de sesión puesta" "y" "n"
R=$(curl -s -b /tmp/jar-magic.txt "$BASE/api/auth/me" -w "|%{http_code}")
echo "$R" | grep -q "e2e.magic@vbrtest.com" && ck "/api/auth/me con sesión del enlace" "y" "y" || ck "/api/auth/me con sesión del enlace" "y" "n"

# pendiente de confirmar → el enlace confirma el correo
curl -s -X POST "$BASE/api/auth/acceso-sin-contrasena" -H "Content-Type: application/json" -d '{"email":"e2e.pendiente@vbrtest.com"}' > /dev/null
sleep 1
LINK=$(grep -ao "http://localhost:3001/api/auth/acceso-sin-contrasena/confirmar?token=[^ ]*" "$LOG" | tail -1)
curl -s -D - -o /dev/null -c /tmp/jar-pend.txt "$LINK" > /dev/null
P=$(node scripts/e2e_seed_oauth.mjs dump | python3 -c "
import json,sys
rows=json.load(sys.stdin)
row=[r for r in rows if r['email']=='e2e.pendiente@vbrtest.com']
print(row[0]['emailVerified'] if row else '?')")
ck "enlace confirmó el correo pendiente (emailVerified=1)" "1" "$P"

# cuenta importada (sin contraseña) → misma ficha, sin duplicar
curl -s -X POST "$BASE/api/auth/acceso-sin-contrasena" -H "Content-Type: application/json" -d '{"email":"e2e.importado@vbrtest.com"}' > /dev/null
sleep 1
LINK=$(grep -ao "http://localhost:3001/api/auth/acceso-sin-contrasena/confirmar?token=[^ ]*" "$LOG" | tail -1)
curl -s -D - -o /dev/null -c /tmp/jar-imp.txt "$LINK" > /dev/null
R=$(curl -s -b /tmp/jar-imp.txt "$BASE/api/auth/me")
echo "$R" | grep -q "Importado Precreado" && ck "importado entra con el enlace" "y" "y" || ck "importado entra con el enlace" "y" "n"

# token manipulado/expirado
H=$(curl -s -D - -o /dev/null "$BASE/api/auth/acceso-sin-contrasena/confirmar?token=xyz.manipulado")
echo "$H" | grep -q "magic=expirado" && ck "token inválido → magic=expirado" "y" "y" || ck "token inválido → magic=expirado" "y" "n"

echo "══ FASE 2: «Continuar con Google» (mock) ══"
google_cb() { # google_cb <code> <jar-destino> [redirect]
  local code="$1" jar="$2" redir="${3:-/}"
  local H ST
  H=$(curl -s -D - -o /dev/null -c "$jar" "$BASE/api/auth/google/inicio?redirect=$redir" | tr -d '\r')
  ST=$(echo "$H" | grep -o "state=[^&]*" | head -1 | cut -d= -f2)
  [ -z "$ST" ] && { echo "NO_STATE"; return; }
  curl -s -D - -o /dev/null -b "$jar" -c "$jar" "$BASE/api/auth/google/callback?code=$code&state=$ST" | tr -d '\r'
}

H=$(google_cb new /tmp/jar-g-new /mi-perfil)
echo "$H" | grep -qi "location: /mi-perfil" && ck "correo NUEVO → 302 al redirect firmado" "y" "y" || ck "correo NUEVO → 302 al redirect firmado" "y" "n"
echo "$H" | grep -qi "set-cookie: vbr_user_token" && ck "correo NUEVO → cookie de sesión" "y" "y" || ck "correo NUEVO → cookie de sesión" "y" "n"
R=$(curl -s -b /tmp/jar-g-new "$BASE/api/auth/me" -w "|%{http_code}")
echo "$R" | grep -q "Usuario Nuevo Prueba" && ck "correo NUEVO → cuenta limpia con nombre de Google" "y" "y" || ck "correo NUEVO → cuenta limpia con nombre de Google" "y" "n"
N=$(node scripts/e2e_seed_oauth.mjs dump | python3 -c "
import json,sys
rows=json.load(sys.stdin)
print(sum(1 for r in rows if r['email']=='e2e.nuevo@vbrtest.com'))")
ck "correo NUEVO → exactamente 1 usuario creado" "1" "$N"
H=$(grep -A1 "e2e.nuevo" /tmp/jar-g-new | head -2); [ -n "$H" ] && true

H=$(google_cb importado /tmp/jar-g-imp)
echo "$H" | grep -qi "location: /" && ck "importado → 302 OK" "y" "y" || ck "importado → 302 OK" "y" "n"
R=$(curl -s -b /tmp/jar-g-imp "$BASE/api/auth/me")
echo "$R" | grep -q "Importado Precreado" && ck "importado → entra a la MISMA ficha" "y" "y" || ck "importado → entra a la MISMA ficha" "y" "n"

H=$(google_cb upper /tmp/jar-g-upp)
R=$(curl -s -b /tmp/jar-g-upp "$BASE/api/auth/me")
echo "$R" | grep -q "Importado Precreado" && ck "MAYÚSCULAS → misma ficha (lower fallback)" "y" "y" || ck "MAYÚSCULAS → misma ficha (lower fallback)" "y" "n"

H=$(google_cb blocked /tmp/jar-g-blk)
echo "$H" | grep -qi "google=bloqueada" && ck "bloqueada → rechazada con aviso" "y" "y" || ck "bloqueada → rechazada con aviso" "y" "n"
R=$(curl -s -b /tmp/jar-g-blk "$BASE/api/auth/me" -w "|%{http_code}")
echo "$R" | grep -qE '"user":null\|401$' && ck "bloqueada → SIN sesión (/me sin usuario)" "y" "y" || {
  echo "$R" | grep -qE '\|401$' && ck "bloqueada → SIN sesión (/me 401)" "y" "y" || ck "bloqueada → SIN sesión (/me)" "y" "n"
}

H=$(google_cb unverif /tmp/jar-g-unv)
echo "$H" | grep -q "google=error" && ck "email_verified=false → rechazado" "y" "y" || ck "email_verified=false → rechazado" "y" "n"

N=$(node scripts/e2e_seed_oauth.mjs dump | grep -c '"email"')
ck "SIN duplicados (5 filas: 4 semilla + 1 nuevo; importado/upper reutilizaron ficha)" "5" "$N"

echo "══ LIMPIEZA ══"
node scripts/e2e_seed_oauth.mjs clean > /dev/null
kill_server
pkill -f "e2e_oauth_mock" 2>/dev/null
echo ""
echo "══ RESULTADO: $PASS PASS / $FAIL FAIL ══"
[ "$FAIL" = "0" ] && echo "E2E_OK" || echo "E2E_CON_FALLOS"
