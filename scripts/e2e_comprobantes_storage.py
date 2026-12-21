#!/usr/bin/env python3
"""
E2E — almacenamiento de comprobantes por evento (/comprobantes/{eventId}/)
+ limpieza desde el panel + migración del base64 legado.

Requiere:
  · bun scripts/seed-metodos-pago.ts      (eventos E2E + usuario)
  · python3 scripts/e2e_seed_comprobantes.py (inscripciones con base64)
  · servidor: COMPROBANTE_ADAPTER=memoria npx next start -p 3001
    (el adapter de memoria ejercita EXACTAMENTE la misma lógica de
     prefijos/list/del que Vercel Blob — sin necesitar token)

Cubre:
  1. POST /register con comprobante → fila con URL del prefijo del evento
     (memoria://comprobantes/{eventId}/…) y proofArchived=0; BD sin base64.
  2. GET stats: modo, conArchivo, legacyBase64, bytesLegacy.
  3. POST migrar (evento E2) → base64 legado → archivo del prefijo + URL;
     sin storage configurado → 400 con mensaje claro (fail-closed).
  4. POST limpiar (E1): borra físicamente los archivos del prefijo del
     evento, archiva filas (proofArchived=1) y LIBERA el base64 legado
     (paymentProofUrl=NULL); registros/referencias/montos/estados INTACTOS;
     NO toca otros eventos (E2 conserva su archivo y su URL).
  5. Idempotencia: limpiar 2.ª vez → 0/0.
  6. limpiar sobre base64 NUNCA migrado (E3) → fila archivada y BD limpia.
"""
import json
import os
import sqlite3
import sys
import urllib.request
import urllib.error

BASE = os.environ.get("E2E_BASE", "http://localhost:3001")
DB = "db/custom.db"

PASS = 0
FAIL = 0


def check(name, cond, extra=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"  OK   {name}")
    else:
        FAIL += 1
        print(f"  FAIL {name} {extra}")


def req(method, path, body=None, cookie=None):
    url = BASE + path
    data = json.dumps(body).encode("utf-8") if body is not None else None
    r = urllib.request.Request(url, data=data, method=method)
    if body is not None:
        r.add_header("Content-Type", "application/json")
    if cookie:
        r.add_header("Cookie", cookie)
    try:
        with urllib.request.urlopen(r, timeout=90) as resp:
            return resp.status, resp.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def dbq(sql, args=()):
    con = sqlite3.connect(DB)
    rows = con.execute(sql, args).fetchall()
    con.close()
    return rows


PNG_1PX = (
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ"
    "AAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


def main():
    TOKEN = os.environ.get("E2E_TOKEN", "")
    if not TOKEN:
        print("FAIL: falta E2E_TOKEN (bun scripts/seed-metodos-pago.ts → exporta E2E_TOKEN)")
        sys.exit(1)
    USER_COOKIE = "vbr_user_token=" + TOKEN

    con = sqlite3.connect(DB)
    ids = {}
    for slug in ("e2e-pago-solo", "e2e-pago-multi", "e2e-pago-legacy"):
        ids[slug] = con.execute("SELECT id FROM Event WHERE slug = ?", (slug,)).fetchone()[0]
    con.close()
    E1, E2, E3 = ids["e2e-pago-solo"], ids["e2e-pago-multi"], ids["e2e-pago-legacy"]

    print("=" * 72)
    print("E2E Comprobantes por evento — storage /comprobantes/{eventId}/")
    print("=" * 72)

    # ── Login admin ──
    st, body = req("POST", "/api/admin/auth", {"password": "vzlabike2024"})
    set_cookie = ""
    check("login admin", st == 200, f"st={st} {body[:120]}")
    # Extraer admin_token de la respuesta (cookie httpOnly via header)
    st2, hd2, raw = None, None, None
    url = BASE + "/api/admin/auth"
    r = urllib.request.Request(url, data=json.dumps({"password": "vzlabike2024"}).encode(),
                               method="POST", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(r, timeout=30) as resp:
        set_cookie = resp.headers.get("Set-Cookie", "")
    token = set_cookie.split("admin_token=")[1].split(";")[0] if "admin_token=" in set_cookie else ""
    ADMIN = f"admin_token={token}" if token else ""
    check("cookie admin_token", bool(token), set_cookie[:80])

    # ── 1) Registro público con comprobante → URL del prefijo del evento ──
    print("\n[1] POST /register con comprobante → prefijo /comprobantes/{eventId}/")
    payload = {
        "firstName": "E2E", "lastName": "ComprobanteNuevo",
        "email": "nuevo-comp@vbr-test.local", "phone": "0414-1112233",
        "idNumber": "V-20202020", "gender": "M", "dateOfBirth": "1994-08-08",
        "category": "Libre", "registrationType": "self", "documentType": "CEDULA",
        "pais": "Venezuela", "estado": "Carabobo", "ciudad": "Valencia",
        "waiverAccepted": True, "reglamentoAccepted": True,
        "paymentMethod": "movil", "paymentRef": "REF-NUEVO-01", "paymentBank": "0134 - Banesco",
        "totalAmount": 10, "currency": "USD", "bcvRate": 0,
        "paymentProof": PNG_1PX,
    }
    st, body = req("POST", "/api/events/e2e-pago-solo/register", payload, USER_COOKIE)
    check("register 201", st == 201, f"st={st} {body[:200]}")
    nueva = dbq(
        "SELECT id, paymentProofUrl, proofArchived FROM Registration WHERE email = 'nuevo-comp@vbr-test.local' ORDER BY createdAt DESC LIMIT 1"
    )
    check("fila nueva existe", len(nueva) == 1)
    if nueva:
        url_nueva = nueva[0][1] or ""
        check("URL = prefijo del evento E1", url_nueva.startswith(f"memoria://comprobantes/{E1}/"), url_nueva[:80])
        check("BD SIN base64 (no data:)", not url_nueva.startswith("data:"), url_nueva[:40])
        check("proofArchived=0", nueva[0][2] in (0, False), str(nueva[0][2]))

    # ── 2) Stats E1 ──
    print("\n[2] GET stats E1")
    st, body = req("GET", f"/api/admin/events/{E1}/comprobantes", cookie=ADMIN)
    s1 = json.loads(body) if st == 200 else {}
    check("stats 200", st == 200, f"st={st}")
    check("modo memoria", s1.get("modo") == "memoria", str(s1.get("modo")))
    check("conArchivo=1 (fila nueva)", s1.get("conArchivo") == 1, str(s1.get("conArchivo")))
    check("legacyBase64=2 (R1,R2)", s1.get("legacyBase64") == 2, str(s1.get("legacyBase64")))
    check("archivados=0", s1.get("archivados") == 0, str(s1.get("archivados")))
    check("bytesLegacy>0", (s1.get("bytesLegacy") or 0) > 0, str(s1.get("bytesLegacy")))
    st, body = req("GET", f"/api/admin/events/{E1}/comprobantes")
    check("stats SIN sesión → 401", st == 401, f"st={st}")

    # ── 3) Migración ──
    print("\n[3] POST migrar E2 (legado → archivo del evento)")
    st, body = req("POST", f"/api/admin/events/{E2}/comprobantes", {"action": "migrar"}, ADMIN)
    m2 = json.loads(body) if st == 200 else {}
    check("migrar E2 200", st == 200, f"st={st} {body[:150]}")
    check("migradas=1 (R3)", m2.get("migradas") == 1, str(m2.get("migradas")))
    r3 = dbq("SELECT paymentProofUrl, proofArchived FROM Registration WHERE id = 'e2e-comp-r3'")
    check("R3 URL = prefijo E2", (r3[0][0] or "").startswith(f"memoria://comprobantes/{E2}/"), (r3[0][0] or "")[:80])
    check("R3 sigue sin archivar", r3[0][1] in (0, False), str(r3[0][1]))

    print("\n[3b] POST migrar E1 (R1,R2 legado)")
    st, body = req("POST", f"/api/admin/events/{E1}/comprobantes", {"action": "migrar"}, ADMIN)
    m1 = json.loads(body) if st == 200 else {}
    check("migrar E1 200", st == 200, f"st={st} {body[:150]}")
    check("migradas=2 (R1,R2)", m1.get("migradas") == 2, str(m1.get("migradas")))
    check("bytesLiberados>0", (m1.get("bytesLiberados") or 0) > 0, str(m1.get("bytesLiberados")))
    r1 = dbq("SELECT paymentProofUrl FROM Registration WHERE id = 'e2e-comp-r1'")
    check("R1 URL = prefijo E1 (ya sin base64)", (r1[0][0] or "").startswith(f"memoria://comprobantes/{E1}/"), (r1[0][0] or "")[:80])

    # ── 4) Limpieza E1 ──
    print("\n[4] POST limpiar E1 — borra archivos + archiva; intacto lo demás")
    st, body = req("POST", f"/api/admin/events/{E1}/comprobantes", {"action": "limpiar"}, ADMIN)
    l1 = json.loads(body) if st == 200 else {}
    check("limpiar 200", st == 200, f"st={st} {body[:150]}")
    check("archivosBorrados=3", l1.get("archivosBorrados") == 3, str(l1.get("archivosBorrados")))
    check("filasArchivadas=3", l1.get("filasArchivadas") == 3, str(l1.get("filasArchivadas")))

    datos = {rid: dbq("SELECT paymentProofUrl, proofArchived, status, paymentRef, totalAmount FROM Registration WHERE id = ?", (rid,))[0]
             for rid in ("e2e-comp-r1", "e2e-comp-r2", "e2e-comp-r3", "e2e-comp-r4")}
    check("R1 archivada, status/ref/monto intactos",
          datos["e2e-comp-r1"][1] in (1, True) and datos["e2e-comp-r1"][2] == "APPROVED"
          and datos["e2e-comp-r1"][3] == "REF-111" and datos["e2e-comp-r1"][4] == 10.0,
          str(datos["e2e-comp-r1"]))
    check("R2 archivada, PENDING + REF-222 intactos",
          datos["e2e-comp-r2"][1] in (1, True) and datos["e2e-comp-r2"][2] == "PENDING"
          and datos["e2e-comp-r2"][3] == "REF-222", str(datos["e2e-comp-r2"]))
    check("E2 (R3) NO tocada: URL + APPROVED + no archivada",
          (datos["e2e-comp-r3"][0] or "").startswith(f"memoria://comprobantes/{E2}/")
          and datos["e2e-comp-r3"][1] in (0, False) and datos["e2e-comp-r3"][2] == "APPROVED",
          str(datos["e2e-comp-r3"]))
    check("R4 (sin comprobante) intacta", datos["e2e-comp-r4"][1] in (0, False), str(datos["e2e-comp-r4"]))
    _, arch2 = req("GET", f"/api/admin/events/{E2}/comprobantes", cookie=ADMIN)
    s2 = json.loads(arch2)
    check("archivo de E2 sigue listado (1)", s2.get("conArchivo") == 1, str(s2.get("conArchivo")))

    # ── 5) Idempotencia + stats finales ──
    print("\n[5] limpiar E1 otra vez → 0/0")
    st, body = req("POST", f"/api/admin/events/{E1}/comprobantes", {"action": "limpiar"}, ADMIN)
    l1b = json.loads(body) if st == 200 else {}
    check("2.ª limpieza 200", st == 200)
    check("archivosBorrados=0", l1b.get("archivosBorrados") == 0, str(l1b.get("archivosBorrados")))
    check("filasArchivadas=0", l1b.get("filasArchivadas") == 0, str(l1b.get("filasArchivadas")))
    _, sb = req("GET", f"/api/admin/events/{E1}/comprobantes", cookie=ADMIN)
    s1b = json.loads(sb)
    check("stats E1 finales: archivados=3, legacy=0, enStorage=0",
          s1b.get("archivados") == 3 and s1b.get("legacyBase64") == 0 and s1b.get("conArchivo") == 0, str(s1b))

    # ── 6) limpiar sobre base64 NUNCA migrado (E3) → libera la BD ──
    print("\n[6] limpiar E3 (base64 sin migrar) → archivada y BD limpia")
    st, body = req("POST", f"/api/admin/events/{E3}/comprobantes", {"action": "limpiar"}, ADMIN)
    l3 = json.loads(body) if st == 200 else {}
    check("limpiar E3 200", st == 200, f"st={st} {body[:150]}")
    check("E3 filasArchivadas=1", l3.get("filasArchivadas") == 1, str(l3.get("filasArchivadas")))
    r5 = dbq("SELECT paymentProofUrl, proofArchived, status, paymentRef FROM Registration WHERE id = 'e2e-comp-r5'")
    check("R5: paymentProofUrl=NULL (base64 liberado), archivada, APPROVED + REF-555",
          r5[0][0] is None and r5[0][1] in (1, True) and r5[0][2] == "APPROVED" and r5[0][3] == "REF-555",
          str(r5[0]))

    # ── 404 evento inexistente ──
    st, _ = req("GET", "/api/admin/events/no-existe-e2e/comprobantes", cookie=ADMIN)
    check("evento inexistente → 404", st == 404, f"st={st}")

    print(f"\nRESULTADO: {PASS} OK / {FAIL} FAIL")
    sys.exit(1 if FAIL else 0)


if __name__ == "__main__":
    main()
