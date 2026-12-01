#!/bin/bash
# Prueba E2E local del endpoint reorder con el parámetro aditivo `lots`
BASE=http://localhost:3000
JAR=/tmp/vbr-cookies.txt
EVT=cmx3ycyw20000u50a2rw7751d

echo "== 1) Login admin =="
curl -s -c $JAR -X POST $BASE/api/admin/auth \
  -H "Content-Type: application/json" \
  -d '{"password":"vzlabike2024"}' | head -c 200; echo

echo "== 2) Estado actual de categorias (id | nombre | bibStart-bibEnd | sortOrder) =="
python3 - <<'EOF'
import sqlite3
con = sqlite3.connect('/home/z/my-project/db/custom.db')
for r in con.execute("SELECT id, name, bibStart, bibEnd, sortOrder FROM Category WHERE eventId='cmx3ycyw20000u50a2rw7751d' ORDER BY sortOrder LIMIT 20"):
    print(r)
EOF

echo "== 3) reorder con {ids, lots} (bloques de 50, empezar en 1) =="
python3 - > /tmp/lots-payload.json <<'EOF'
import sqlite3, json
con = sqlite3.connect('/home/z/my-project/db/custom.db')
rows = con.execute("SELECT id FROM Category WHERE eventId='cmx3ycyw20000u50a2rw7751d' ORDER BY sortOrder").fetchall()
ids = [r[0] for r in rows]
lots = [{"id": cid, "bibStart": 1 + i*50, "bibEnd": 50 + i*50} for i, cid in enumerate(ids)]
print(json.dumps({"ids": ids, "lots": lots}))
EOF
curl -s -b $JAR -X POST $BASE/api/admin/events/$EVT/categories/reorder \
  -H "Content-Type: application/json" -d @/tmp/lots-payload.json | head -c 300; echo

echo "== 4) Verificar en BD =="
python3 - <<'EOF'
import sqlite3
con = sqlite3.connect('/home/z/my-project/db/custom.db')
for r in con.execute("SELECT name, bibStart, bibEnd, sortOrder FROM Category WHERE eventId='cmx3ycyw20000u50a2rw7751d' ORDER BY sortOrder"):
    print(r)
EOF

echo "== 5) Compatibilidad: reorder SOLO {ids} (sin lots) =="
IDS_ONLY=$(python3 -c "
import sqlite3, json
con = sqlite3.connect('/home/z/my-project/db/custom.db')
rows = con.execute(\"SELECT id FROM Category WHERE eventId='cmx3ycyw20000u50a2rw7751d' ORDER BY sortOrder\").fetchall()
print(json.dumps({'ids': [r[0] for r in rows]}))
")
curl -s -b $JAR -X POST $BASE/api/admin/events/$EVT/categories/reorder \
  -H "Content-Type: application/json" -d "$IDS_ONLY"; echo

echo "== 6) lots invalidos (rango invertido / id ajeno / texto) se ignoran =="
BAD='{"ids":[],"lots":[{"id":"no-existe","bibStart":1,"bibEnd":5},{"bibStart":10,"bibEnd":2}]}'
curl -s -b $JAR -X POST $BASE/api/admin/events/$EVT/categories/reorder \
  -H "Content-Type: application/json" -d "$BAD" | python3 -c "import sys,json; d=json.load(sys.stdin); print('lotsUpdated =', d.get('lotsUpdated'), '(debe ser 0)')"

echo "== 7) Sin auth debe dar 401 =="
curl -s -o /dev/null -w "%{http_code}\n" -X POST $BASE/api/admin/events/$EVT/categories/reorder \
  -H "Content-Type: application/json" -d '{"ids":[]}'
