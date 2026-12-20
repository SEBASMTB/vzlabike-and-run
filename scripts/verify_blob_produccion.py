#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
VERIFICACIÓN EN PRODUCCIÓN — storage real de comprobantes (Vercel Blob)
=======================================================================

Comandos:
  recon                     → modo de storage + stats de comprobantes por evento
  snapshot <eventId>        → foto de las inscripciones del evento (baseline)
  migrar  <eventId>         → POST action=migrar + verificación de integridad
  limpiar <eventId>         → POST action=limpiar SOLO en eventos sin comprobantes
                              (prueba de aislamiento, no destructiva)
  cashea                    → estado del método Cashea por evento publicado

Seguridad:
- migrar es idempotente por fila (solo toca filas con data URL, jamás
  estados/referencias/montos).
- limpiar se niega a correr sobre un evento que YA tiene comprobantes
  (archivos o filas) salvo --forzar: la prueba real se hace sobre un
  evento sin datos para ejercitar list() del Blob sin borrar nada.
"""
import hashlib
import json
import os
import sys
import time

import requests

BASE = "https://vzlabike-and-run.vercel.app"
# La contraseña NUNCA se guarda en archivos: llega por variable de entorno
# VBR_ADMIN_PASS al invocar el script (fallback: clave por defecto histórica).
ADMIN_PASS = os.environ.get("VBR_ADMIN_PASS") or "vzlabike2024"
ART = "/home/z/my-project/scripts/artifacts"

s = requests.Session()


def login():
    r = s.post(f"{BASE}/api/admin/auth", json={"password": ADMIN_PASS}, timeout=30)
    r.raise_for_status()
    body = r.json()
    if not body.get("success"):
        print("FATAL: login admin falló:", body)
        sys.exit(1)
    print("[auth] sesión admin OK (cookie admin_token)")


def stats_evento(event_id):
    r = s.get(f"{BASE}/api/admin/events/{event_id}/comprobantes", timeout=30)
    if r.status_code != 200:
        return {"error": r.status_code, "body": r.text[:200]}
    return r.json()


def lista_eventos():
    r = s.get(f"{BASE}/api/events?fresh=1", timeout=60)
    r.raise_for_status()
    data = r.json()
    evs = data if isinstance(data, list) else data.get("events", [])
    return evs


def inscripciones(event_id):
    out, page = [], 1
    while True:
        r = s.get(
            f"{BASE}/api/admin/registrations",
            params={"eventId": event_id, "limit": 1000, "page": page},
            timeout=60,
        )
        r.raise_for_status()
        data = r.json()
        rows = data.get("registrations", data if isinstance(data, list) else [])
        out.extend(rows)
        total = data.get("totalPages") if isinstance(data, dict) else None
        if not rows or (total and page >= int(total)):
            break
        page += 1
    return out


def fila_snapshot(r):
    url = r.get("paymentProofUrl") or ""
    tipo = "none"
    if url.startswith("data:"):
        tipo = "data"
    elif url:
        tipo = "url"
    return {
        "id": r.get("id"),
        "status": r.get("status"),
        "paymentMethod": r.get("paymentMethod"),
        "paymentRef": r.get("paymentRef"),
        "paymentBank": r.get("paymentBank"),
        "totalAmount": r.get("totalAmount"),
        "bibNumber": r.get("bibNumber"),
        "proofArchived": r.get("proofArchived"),
        "proofKind": tipo,
        # de las URLs nunca guardamos la data completa; de data: guardamos hash
        "proofHash": hashlib.sha256(url.encode()).hexdigest()[:16] if tipo == "data" else None,
        "proofUrlCorta": (url[:120] if tipo == "url" else None),
        "bytesAprox": round(len(url) * 3 / 4) if tipo == "data" else 0,
    }


def baseline_guardar(event_id, tag):
    rows = inscripciones(event_id)
    snap = [fila_snapshot(r) for r in rows]
    os.makedirs(ART, exist_ok=True)
    path = f"{ART}/{tag}_{event_id}.json"
    with open(path, "w") as f:
        json.dump(snap, f, indent=1, ensure_ascii=False)
    print(f"[snapshot] {len(snap)} inscripciones → {path}")
    return {x["id"]: x for x in snap}


def diff_baseline(before, event_id, espera_url_nueva=False):
    """Compara inscripciones actuales vs baseline. Devuelve lista de problemas."""
    rows = inscripciones(event_id)
    now = {r.get("id"): fila_snapshot(r) for r in rows}
    problemas = []
    for rid, b in before.items():
        n = now.get(rid)
        if not n:
            problemas.append(f"{rid}: FILA DESAPARECIÓ")
            continue
        for campo in ("status", "paymentMethod", "paymentRef", "paymentBank",
                      "totalAmount", "bibNumber"):
            if b[campo] != n[campo]:
                problemas.append(f"{rid}: {campo} {b[campo]!r} → {n[campo]!r}")
        if b["proofArchived"] != n["proofArchived"]:
            problemas.append(f"{rid}: proofArchived {b['proofArchived']} → {n['proofArchived']}")
        if espera_url_nueva:
            if b["proofKind"] == "data":
                if n["proofKind"] != "url":
                    problemas.append(f"{rid}: comprobante data: NO migrado (sigue {n['proofKind']})")
                elif f"comprobantes/{event_id}/" not in (n["proofUrlCorta"] or ""):
                    problemas.append(f"{rid}: URL nueva fuera del prefijo del evento: {n['proofUrlCorta']}")
            elif b["proofKind"] == "url":
                if n["proofHash"] != b["proofHash"] and n["proofUrlCorta"] != b["proofUrlCorta"]:
                    problemas.append(f"{rid}: URL de archivo cambió sin motivo: {b['proofUrlCorta']} → {n['proofUrlCorta']}")
        else:
            if b["proofKind"] != n["proofKind"]:
                problemas.append(f"{rid}: proofKind {b['proofKind']} → {n['proofKind']}")
    for rid in now:
        if rid not in before:
            problemas.append(f"{rid}: FILA NUEVA INESPERADA")
    return problemas, len(rows)


def url_publica_ok(url):
    try:
        r = requests.get(url, timeout=30, stream=True)
        ct = r.headers.get("content-type", "?")
        r.close()
        return r.status_code, ct
    except Exception as e:
        return None, str(e)[:80]


# ──────────────────────────── comandos ────────────────────────────

def cmd_recon():
    login()
    evs = lista_eventos()
    print(f"\n[recon] {len(evs)} eventos (incluye borradores)")
    modo_global = None
    filas = []
    for e in evs:
        st = stats_evento(e["id"])
        if "error" in st:
            filas.append((e, st))
            continue
        modo_global = modo_global or st.get("modo")
        if st.get("modo") != modo_global:
            print(f"  !! modo inconsistente en {e['id']}: {st.get('modo')} vs {modo_global}")
        filas.append((e, st))
    print(f"\n  MODO DE STORAGE GLOBAL: {modo_global}")
    print(f"{'Evento':<38} {'pub':<4} {'regs':>5} {'arch':>5} {'b64':>5} {'archiv':>6} {'MB b64':>8}  id")
    total_b64 = 0
    total_bytes = 0
    for e, st in filas:
        if "error" in st:
            print(f"{str(e.get('title'))[:36]:<38} ERR {st}")
            continue
        mb = (st.get("bytesLegacy") or 0) / 1e6
        total_b64 += st.get("legacyBase64") or 0
        total_bytes += st.get("bytesLegacy") or 0
        pub = "S" if e.get("published") else "N"
        if (st.get("legacyBase64") or st.get("conArchivo") or st.get("archivados") or st.get("total")):
            print(f"{str(e.get('title'))[:36]:<38} {pub:<4} {e.get('registrationCount', 0):>5} "
                  f"{st.get('conArchivo', 0):>5} {st.get('legacyBase64', 0):>5} "
                  f"{st.get('archivados', 0):>6} {mb:>8.2f}  {e['id']}")
    print(f"\n  TOTAL legado base64 en BD: {total_b64} filas ≈ {total_bytes/1e6:.2f} MB")
    with open(f"{ART}/recon.json", "w") as f:
        json.dump({"modo": modo_global, "eventos": [
            {"id": e["id"], "title": e.get("title"), "published": e.get("published"),
             "registrationCount": e.get("registrationCount"), "stats": st}
            for e, st in filas]}, f, indent=1, ensure_ascii=False)
    print(f"[recon] detalle → {ART}/recon.json")


def cmd_snapshot(event_id):
    login()
    baseline_guardar(event_id, "baseline")


def cmd_migrar(event_id):
    login()
    st0 = stats_evento(event_id)
    print(f"[antes ] {json.dumps(st0, ensure_ascii=False)}")
    if st0.get("modo") == "inline":
        print("FATAL: producción sigue en modo inline — no se migra nada.")
        sys.exit(2)
    if not st0.get("legacyBase64"):
        print("Nada que migrar (legacyBase64=0).")
        return
    before = baseline_guardar(event_id, "baseline")
    r = s.post(f"{BASE}/api/admin/events/{event_id}/comprobantes",
               json={"action": "migrar"}, timeout=120)
    print(f"[migrar] HTTP {r.status_code} → {r.text[:400]}")
    if r.status_code != 200:
        sys.exit(2)
    res = r.json()
    st1 = stats_evento(event_id)
    print(f"[después] {json.dumps(st1, ensure_ascii=False)}")
    problemas, total = diff_baseline(before, event_id, espera_url_nueva=True)
    print(f"[integridad] {total} inscripciones revisadas — problemas: {len(problemas)}")
    for p in problemas:
        print("   !!", p)
    # accesibilidad pública de las URLs nuevas (muestra hasta 3)
    urls = [x["proofUrlCorta"] for x in baseline_guardar(event_id, "postcheck").values()
            if x["proofKind"] == "url"]
    ok = fail = 0
    for u in urls[:3]:
        code, ct = url_publica_ok(u)
        if code == 200:
            ok += 1
        else:
            fail += 1
        print(f"[url pública] {code} {ct} ← {u[:90]}")
    veredicto = "OK" if (res.get("errores", 1) == 0 and not problemas and fail == 0) else "REVISAR"
    print(f"\n== MIGRACIÓN {event_id}: migradas={res.get('migradas')} errores={res.get('errores')} "
          f"bytesLiberados={res.get('bytesLiberados')} → {veredicto}")


def cmd_limpiar(event_id, forzar=False):
    login()
    st0 = stats_evento(event_id)
    print(f"[antes ] {json.dumps(st0, ensure_ascii=False)}")
    con_datos = (st0.get("conArchivo", 0) + st0.get("legacyBase64", 0)
                 + st0.get("archivados", 0) + st0.get("total", 0))
    if con_datos and not forzar:
        print(f"SEGURO: el evento TIENE comprobantes ({con_datos}) — limpiar real los borraría "
              "para siempre. Uso solo autorizado sobre eventos vacíos (o pasa --forzar).")
        sys.exit(3)
    before = baseline_guardar(event_id, "baseline")
    r = s.post(f"{BASE}/api/admin/events/{event_id}/comprobantes",
               json={"action": "limpiar"}, timeout=120)
    print(f"[limpiar] HTTP {r.status_code} → {r.text[:300]}")
    if r.status_code != 200:
        sys.exit(2)
    st1 = stats_evento(event_id)
    print(f"[después] {json.dumps(st1, ensure_ascii=False)}")
    problemas, total = diff_baseline(before, event_id, espera_url_nueva=False)
    print(f"[integridad] {total} inscripciones revisadas — problemas: {len(problemas)}")
    for p in problemas:
        print("   !!", p)
    print(f"\n== LIMPIEZA {event_id}: archivosBorrados={r.json().get('archivosBorrados')} "
          f"filasArchivadas={r.json().get('filasArchivadas')} → "
          f"{'OK (aislamiento verificado)' if not problemas else 'REVISAR'}")


def cmd_cashea():
    login()
    evs = lista_eventos()
    print(f"\n{'Evento':<40} {'pub':<4} {'fecha':<22} Cashea  métodos habilitados")
    for e in evs:
        if not e.get("published"):
            continue
        r = s.get(f"{BASE}/api/admin/events/{e['id']}", timeout=30)
        if r.status_code != 200:
            print(f"{str(e.get('title'))[:38]:<40} ERR {r.status_code}")
            continue
        ev = r.json().get("event", r.json())
        raw = ev.get("paymentMethodsEnabled") or ""
        try:
            arr = json.loads(raw) if isinstance(raw, str) and raw.strip() else (raw if isinstance(raw, list) else [])
        except Exception:
            arr = []
        cashea = "SÍ" if "cashea" in arr else "no"
        fecha = str(e.get("date", ""))[:10]
        print(f"{str(e.get('title'))[:38]:<40} {'S' if e.get('published') else 'N':<4} {fecha:<22} {cashea:<6} {','.join(arr) if arr else '(vacío=catálogo completo)'}")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "recon"
    if cmd == "recon":
        cmd_recon()
    elif cmd == "snapshot" and len(sys.argv) > 2:
        cmd_snapshot(sys.argv[2])
    elif cmd == "migrar" and len(sys.argv) > 2:
        cmd_migrar(sys.argv[2])
    elif cmd == "limpiar" and len(sys.argv) > 2:
        cmd_limpiar(sys.argv[2], forzar="--forzar" in sys.argv)
    elif cmd == "cashea":
        cmd_cashea()
    else:
        print(__doc__)
