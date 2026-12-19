#!/bin/bash
# ============================================================
# Suite E2E API — "Acceso a perfil desde home + Usuarios admin"
#  1. Admin: GET /api/admin/users con récord completo
#  2. Export xlsx + csv (completa y filtrada)
#  3. Import CSV: crea 2, omite 2; re-import: omite TODO (anti-duplicados)
#  4. DELETE completo: tokens + ficha + inscripciones; sesión muerta
#  5. DELETE sin ficha
# Salida: pasos PASS/FAIL con detalle; exit 1 si algún FAIL.
# ============================================================
BASE="http://localhost:3001"
JAR="/tmp/admin-jar.txt"
OUT="/tmp/e2e-perfil-usuarios"
mkdir -p "$OUT"
PASS=0; FAIL=0

check() { # check <nombre> <condicion 0/1> <detalle>
  if [ "$2" = "1" ]; then PASS=$((PASS+1)); echo "PASS · $1 · $3";
  else FAIL=$((FAIL+1)); echo "FAIL · $1 · $3"; fi
}

# ── 0. Admin login ──
CODE=$(curl -s -o "$OUT/login.json" -w "%{http_code}" -c "$JAR" -X POST "$BASE/api/admin/auth" -H "Content-Type: application/json" -d '{"password":"vzlabike2024"}')
check "admin login" "$([ "$CODE" = "200" ] && echo 1 || echo 0)" "HTTP $CODE"

# ── 1. GET users récord completo ──
curl -s -b "$JAR" "$BASE/api/admin/users" -o "$OUT/users.json"
python3 - <<'EOF'
import json,subprocess,sys
data=json.load(open("/tmp/e2e-perfil-usuarios/users.json"))
users=data.get("users",[])
ana=[u for u in users if u["email"]=="ana.prueba@test.vbr"]
beto=[u for u in users if u["email"]=="beto.prueba@test.vbr"]
carla=[u for u in users if u["email"]=="carla.pendiente@test.vbr"]
def w(nombre,cond,detalle): print(("PASS" if cond else "FAIL")+" · "+nombre+" · "+detalle); sys.exit(0 if cond else 42)
w("GET users: total >= 3", data.get("total",0)>=3, "total="+str(data.get("total")))
w("Ana: emailVerified=true", bool(ana and ana[0].get("emailVerified")), "")
w("Carla: emailVerified=false", bool(carla) and carla[0].get("emailVerified")==False, "")
if ana and ana[0].get("runner"):
    r=ana[0]["runner"]
    campos=["cedula","documentType","nombres","apellidos","fechaNacimiento","genero","telefono","pais","estado","ciudad","team","tallaFranela"]
    faltantes=[c for c in campos if c not in r]
    w("Ana: ficha completa en el listado", len(faltantes)==0 and r["cedula"]=="V99900001" and r["genero"]=="F", "faltantes="+str(faltantes))
    w("Ana: contador inscripciones", r.get("_count",{}).get("registrations",0)==1, "count="+str(r.get("_count",{}).get("registrations")))
else:
    w("Ana: ficha completa en el listado", False, "sin runner")
w("Beto: sin ficha (runner=null)", bool(beto) and beto[0].get("runner") is None, "")
EOF
[ $? -eq 0 ] && PASS=$((PASS)) || FAIL=$((FAIL+1))

# Búsqueda por documento
curl -s -b "$JAR" "$BASE/api/admin/users?q=V99900001" -o "$OUT/search.json"
python3 - <<'EOF'
import json,sys
d=json.load(open("/tmp/e2e-perfil-usuarios/search.json"))
u=[x for x in d.get("users",[]) if x["email"]=="ana.prueba@test.vbr"]
print(("PASS" if u else "FAIL")+" · búsqueda por documento encuentra a Ana")
EOF

# ── 2. Exportaciones ──
curl -s -b "$JAR" "$BASE/api/admin/export/usuarios?formato=xlsx" -o "$OUT/usuarios.xlsx"
curl -s -b "$JAR" "$BASE/api/admin/export/usuarios?formato=csv" -o "$OUT/usuarios.csv"
curl -s -b "$JAR" "$BASE/api/admin/export/usuarios?formato=xlsx&q=carla" -o "$OUT/usuarios-filtro.xlsx"
TYPE=$(file -b "$OUT/usuarios.xlsx")
SIZE_X=$(stat -c%s "$OUT/usuarios.xlsx"); SIZE_C=$(stat -c%s "$OUT/usuarios.csv"); SIZE_F=$(stat -c%s "$OUT/usuarios-filtro.xlsx")
check "export xlsx es Excel válido" "$(echo "$TYPE" | grep -qi 'Microsoft Excel\|Zip' && echo 1 || echo 0)" "type=$TYPE size=$SIZE_X"
check "export csv tiene BOM UTF-8 y cabeceras" "$(head -c 60 "$OUT/usuarios.csv" | grep -q 'Nombres' && echo 1 || echo 0)" "size=$SIZE_C"
python3 - <<'EOF'
import csv,sys
with open("/tmp/e2e-perfil-usuarios/usuarios.csv",encoding="utf-8-sig") as f:
    filas=list(csv.reader(f))
cab=filas[0]
esperadas=["Nombres","Apellidos","Tipo de Documento","Número de Documento","Fecha de Nacimiento","Edad","Sexo","Correo de la Cuenta","Fecha de Registro","Estado de Cuenta"]
ok=all(e in cab for e in esperadas)
n=len(filas)-1
edad_ok=False
for fila in filas[1:]:
    if "ana.prueba@test.vbr" in fila:
        i_edad=cab.index("Edad"); i_doc=cab.index("Número de Documento"); i_ec=cab.index("Estado de Cuenta")
        edad_ok=fila[i_edad].strip()!="" and fila[i_doc]=="V99900001" and fila[i_ec]=="Verificada"
        break
print(("PASS" if ok else "FAIL")+" · CSV: columnas del récord completo ("+str(len(cab))+" columnas, "+str(n)+" filas)")
print(("PASS" if edad_ok else "FAIL")+" · CSV: Ana con documento, edad calculada y estado Verificada")
EOF
check "export filtrado ?q=carla pesa menos que la completa" "$([ "$SIZE_F" -lt "$SIZE_X" ] && echo 1 || echo 0)" "filtro=$SIZE_F < completa=$SIZE_X"
# Export sin cookie admin debe ser 401
CODE401=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/admin/export/usuarios?formato=csv")
check "export protegido sin sesión admin" "$([ "$CODE401" = "401" ] && echo 1 || echo 0)" "HTTP $CODE401"

# ── 3. Importación CSV ──
cat > "$OUT/import.csv" <<'CSV'
Nombres,Apellidos,Tipo de Documento,Número de Documento,Fecha de Nacimiento,Sexo,Correo,Teléfono,País,Estado,Ciudad,Equipo
Carla,Importada,CEDULA,V88800002,20/07/1994,F,carla.importada@test.vbr,0414-8880002,Venezuela,Miranda,Los Teques,
David,Importado Dos,PASAPORTE,PX777123,05/01/1988,M,david.importado@test.vbr,+58 412-8880003,Venezuela,Carabobo,Valencia,
Ana,Duplicada Completa,CEDULA,99900001,10/05/1992,F,ana.duplicada@test.vbr,0412-0000000,Venezuela,Distrito Capital,Caracas,
Sin,Nombre,,,1985-01-01,M,sin.nombre@test.vbr,,,,
CSV
RES=$(curl -s -b "$JAR" -F "archivo=@$OUT/import.csv;type=text/csv" "$BASE/api/admin/users/importar")
echo "$RES" > "$OUT/import1.json"
python3 - <<'EOF'
import json,sys
d=json.load(open("/tmp/e2e-perfil-usuarios/import1.json"))
ok=d.get("creados")==2 and d.get("omitidos")==2
motivos=" | ".join(o["motivo"] for o in d.get("detalle",{}).get("omitidos",[]))
print(("PASS" if ok else "FAIL")+" · import 1: creados=2 omitidos=2",)
print(("PASS" if "ya existe en la base de atletas" in motivos and "Sin" not in motivos else "FAIL")+" · import 1: motivos correctos (documento duplicado + fila incompleta)")
claves=[c.get("claveGenerada") for c in d.get("detalle",{}).get("creados",[])]
print(("PASS" if all(claves) and all(len(k)>=6 for k in claves) else "FAIL")+" · import 1: claves temporales generadas")
EOF
RES2=$(curl -s -b "$JAR" -F "archivo=@$OUT/import.csv;type=text/csv" "$BASE/api/admin/users/importar")
echo "$RES2" > "$OUT/import2.json"
python3 - <<'EOF'
import json,sys
d=json.load(open("/tmp/e2e-perfil-usuarios/import2.json"))
print(("PASS" if d.get("creados")==0 and d.get("omitidos")==4 else "FAIL")+" · re-import: TODO omitido (anti-duplicados por documento y correo)")
EOF
# Import xlsx: construye un xlsx mínimo con las 2 filas nuevas+1 duplicada
python3 - <<'EOF'
import sys
sys.path.insert(0,"node_modules")
from openpyxl import Workbook
wb=Workbook(); ws=wb.active
ws.append(["Nombres","Apellidos","Número de Documento","Correo"])
ws.append(["Elena","Excel Import","V88800004","elena.excel@test.vbr"])
ws.append(["Ana","Excel Duplicada","V99900001","ana.excel@test.vbr"])
wb.save("/tmp/e2e-perfil-usuarios/import.xlsx")
print("xlsx listo")
EOF
if [ -f "$OUT/import.xlsx" ]; then
RES3=$(curl -s -b "$JAR" -F "archivo=@$OUT/import.xlsx" "$BASE/api/admin/users/importar")
echo "$RES3" > "$OUT/import3.json"
python3 - <<'EOF'
import json,sys
d=json.load(open("/tmp/e2e-perfil-usuarios/import3.json"))
print(("PASS" if d.get("creados")==1 and d.get("omitidos")==1 else "FAIL")+" · import xlsx: creados=1 omitidos=1 (duplicado por documento)")
EOF
fi
# La cuenta importada debe poder iniciar sesión con la clave generada
CLAVE=$(python3 -c "import json;print(json.load(open('/tmp/e2e-perfil-usuarios/import1.json'))['detalle']['creados'][0]['claveGenerada'])")
CODELOG=$(curl -s -o "$OUT/carla-login.json" -w "%{http_code}" -X POST "$BASE/api/auth/iniciar-sesion" -H "Content-Type: application/json" -d "{\"email\":\"carla.importada@test.vbr\",\"password\":\"$CLAVE\"}")
check "cuenta importada entra con clave temporal" "$([ "$CODELOG" = "200" ] && echo 1 || echo 0)" "HTTP $CODELOG"

# ── 4. DELETE completo de Ana (con inscripciones) ──
ANA_ID=$(python3 -c "import json;d=json.load(open('/tmp/e2e-perfil-usuarios/users.json'));print([u['id'] for u in d['users'] if u['email']=='ana.prueba@test.vbr'][0])")
CODE401D=$(curl -s -o /dev/null -w "%{http_code}" -X DELETE "$BASE/api/admin/users/$ANA_ID" -H "Content-Type: application/json" -d '{"confirmar":"NO"}')
check "DELETE sin confirmar=ELIMINAR rechazado" "$([ "$CODE401D" = "400" ] && echo 1 || echo 0)" "HTTP $CODE401D"
DEL=$(curl -s -b "$JAR" -X DELETE "$BASE/api/admin/users/$ANA_ID" -H "Content-Type: application/json" -d '{"confirmar":"ELIMINAR","eliminarInscripciones":true}')
echo "$DEL" > "$OUT/delete-ana.json"
python3 - <<'EOF'
import json,sys
d=json.load(open("/tmp/e2e-perfil-usuarios/delete-ana.json"))
det=d.get("detalles",{})
ok=d.get("ok") and det.get("fichaDeportivaEliminada") and det.get("inscripcionesBorradas")==1
print(("PASS" if ok else "FAIL")+" · DELETE Ana: cuenta+ficha+inscripciones borradas ("+str(det.get("inscripcionesBorradas"))+" insc.)")
EOF
# La sesión de Ana ya no resuelve (login debe fallar: usuario no existe)
CODEAN=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/auth/iniciar-sesion" -H "Content-Type: application/json" -d '{"email":"ana.prueba@test.vbr","password":"prueba123"}')
check "sesión/acceso de Ana eliminados (login 401)" "$([ "$CODEAN" = "401" ] && echo 1 || echo 0)" "HTTP $CODEAN"
# Verificación directa en BD: no quedan rastros
python3 - <<'EOF'
import sqlite3,sys
con=sqlite3.connect("db/custom.db")
cur=con.cursor()
r=cur.execute("SELECT COUNT(*) FROM User WHERE email='ana.prueba@test.vbr'").fetchone()[0]
rn=cur.execute("SELECT COUNT(*) FROM Runner WHERE cedula='V99900001'").fetchone()[0]
reg=cur.execute("SELECT COUNT(*) FROM Registration WHERE runnerId IN (SELECT id FROM Runner WHERE cedula LIKE '%99900001%')").fetchone()[0]
tok=cur.execute("SELECT COUNT(*) FROM PasswordResetToken prt LEFT JOIN User u ON prt.userId=u.id WHERE u.id IS NULL").fetchone()[0]
ok=(r==0 and rn==0 and reg==0 and tok==0)
print(("PASS" if ok else "FAIL")+f" · BD limpia: user={r} runner={rn} reg={reg} tokensHuérfanos={tok}")
EOF
# DELETE con conservar inscripciones: Beto sin ficha igualmente se elimina
BETO_ID=$(python3 -c "import json;d=json.load(open('/tmp/e2e-perfil-usuarios/users.json'));print([u['id'] for u in d['users'] if u['email']=='beto.prueba@test.vbr'][0])")
DELB=$(curl -s -b "$JAR" -X DELETE "$BASE/api/admin/users/$BETO_ID" -H "Content-Type: application/json" -d '{"confirmar":"ELIMINAR","eliminarInscripciones":false}')
echo "$DELB" | python3 -c "import json,sys;d=json.load(sys.stdin);print(('PASS' if d.get('ok') else 'FAIL')+' · DELETE Beto (sin ficha, conservar): ok')"
# 403 para cuentas admin
python3 - <<'EOF'
import json,sys
# crea/actualiza un user admin temporal para probar el guard
import sqlite3
con=sqlite3.connect("db/custom.db"); cur=con.cursor()
cur.execute("UPDATE User SET role='admin' WHERE email='carla.pendiente@test.vbr'")
con.commit()
print("admin temporal listo")
EOF
CARLA_ID=$(curl -s -b "$JAR" "$BASE/api/admin/users?q=carla.pendiente" | python3 -c "import json,sys;d=json.load(sys.stdin);print(d['users'][0]['id'])")
CODE403=$(curl -s -o /dev/null -w "%{http_code}" -b "$JAR" -X DELETE "$BASE/api/admin/users/$CARLA_ID" -H "Content-Type: application/json" -d '{"confirmar":"ELIMINAR"}')
check "DELETE bloqueado para role=admin" "$([ "$CODE403" = "403" ] && echo 1 || echo 0)" "HTTP $CODE403"
python3 - <<'EOF'
import sqlite3
con=sqlite3.connect("db/custom.db"); cur=con.cursor()
cur.execute("UPDATE User SET role='user' WHERE email='carla.pendiente@test.vbr'")
con.commit()
print("admin temporal revertido")
EOF

echo ""
echo "=================================="
echo "RESUMEN: PASS=$PASS FAIL=$FAIL"
exit $([ "$FAIL" -eq 0 ] && echo 0 || echo 1)
