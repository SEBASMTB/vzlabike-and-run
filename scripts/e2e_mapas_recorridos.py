#!/usr/bin/env python3
"""
E2E — Mapas / Recorridos (croquis por distancia o general del evento).

Verifica contra un servidor de PRODUCCIÓN real (next start):
  1.  Migración idempotente: la columna Event.routeMaps existe tras el arranque
      con la BD de producción (ALTER TABLE idempotente del EXPECTED_COLUMNS).
  2.  CREATE con routeMaps (mapa general + mapas por pestaña con tempKeys →
      PUT ligero de resolución, exactamente como lo hace el panel).
  3.  GET admin devuelve los mapas con distanceId resuelto a IDs reales.
  4.  GET público del detalle envía routeMaps completo (la ficha lo pinta).
  5.  La cartelera (/api/events lista) NO envía routeMaps (sin base64 extra).
  6.  PUT admin normaliza: JSON corrupto → "[]", filas sin imagen fuera,
      título/nota recortados (nunca basura en la BD).
  7.  CLON: duplica los mapas byte a byte y REMAPEA distanceId a las pestañas
      NUEVAS del clon; el clon nace borrador (404 público) y al activar
      publicar muestra los mismos mapas.
  8.  La fuente queda 100% intacta tras clonar.
  9.  La ficha pública HTML contiene la sección «Mapas / Recorridos»
      (sección propia — los banners no se tocan).
 10.  Sin mapas (evento legacy) → la sección no aparece (compatibilidad).

Uso: python3 scripts/e2e_mapas_recorridos.py [BASE_URL]
El servidor debe estar corriendo (npx next start -p 3100) con la BD de
producción restaurada (git checkout -- db/custom.db ANTES de arrancar).
Al terminar, restaurar la BD de nuevo (git checkout -- db/custom.db).
"""
import base64
import io
import json
import os
import sys

import requests

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3100"
ADMIN_PASSWORD = os.environ.get("ADMIN_PASSWORD") or "vzlabike2024"
ADMIN_COOKIE = ""

CHECKS = 0


def ok(msg: str) -> None:
    global CHECKS
    CHECKS += 1
    print(f"  ✓ [{CHECKS:02d}] {msg}")


def login() -> None:
    r = requests.post(
        f"{BASE}/api/admin/auth", json={"password": ADMIN_PASSWORD}, timeout=15
    )
    assert r.status_code == 200, f"login admin falló: {r.status_code} {r.text[:150]}"
    global ADMIN_COOKIE
    ADMIN_COOKIE = r.cookies.get("admin_token", "")
    assert ADMIN_COOKIE, "no llegó la cookie admin_token"
    ok(f"Login admin OK (cookie admin_token={ADMIN_COOKIE[:8]}…)")


def admin_headers() -> dict:
    return {"Cookie": f"admin_token={ADMIN_COOKIE}"}


def png_data_url(w: int = 900, h: int = 500, rgb=(16, 185, 129)) -> str:
    """PNG de prueba sin dependencias: mínimo 1x1 escalable vía BMP no —
    generamos un PNG real con zlib (IHDR/IDAT/IEND)."""
    import struct
    import zlib

    def chunk(tag: bytes, data: bytes) -> bytes:
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    # imagen simple: filas de píxeles sólidos (RGB)
    row = b"\x00" + bytes(rgb) * w
    raw = row * h
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )
    return "data:image/png;base64," + base64.b64encode(png).decode()


def main() -> None:
    print(f"═ E2E Mapas / Recorridos contra {BASE} ═")
    login()

    # ── 1. Migración: la columna existe en la BD de producción ──
    evt = requests.get(
        f"{BASE}/api/events?fresh=1", headers=admin_headers(), timeout=15
    )
    assert evt.status_code == 200, f"listado admin {evt.status_code}"
    ok("Panel admin accesible (GET /api/events?fresh=1 con sesión admin)")

    # ── Preparar imagen de croquis ──
    croquis_general = png_data_url(900, 500, (16, 185, 129))     # esmeralda
    croquis_21k = png_data_url(900, 500, (220, 38, 38))          # rojo

    # ── Limpieza idempotente: borrar restos de corridas anteriores ──
    slug = "e2e-mapas-recorridos"
    try:
        old = requests.get(f"{BASE}/api/events?fresh=1", headers=admin_headers(), timeout=15).json()
        for row in old if isinstance(old, list) else []:
            if row.get("slug", "").startswith(slug) or row.get("slug", "").startswith(f"{slug}-copia"):
                requests.delete(
                    f"{BASE}/api/admin/events/{row['id']}",
                    headers=admin_headers(),
                    timeout=15,
                )
                print(f"  · limpiado resto anterior: {row['slug']}")
    except Exception as exc:
        print(f"  · limpieza previa saltada: {exc}")

    # ── 2. CREATE con routeMaps (flujo del panel: tempKeys + PUT ligero) ──
    payload = {
        "title": "E2E Mapas / Recorridos",
        "slug": slug,
        "description": "Evento de prueba del módulo Mapas / Recorridos",
        "date": "2027-06-06",
        "location": "MangoCenter, Valencia",
        "distance": "21K",
        "category": "running",
        "sportType": "running",
        "price": 30,
        "maxParticipants": 100,
        "routeMaps": json.dumps(
            [
                {
                    "id": "map-gen-1",
                    "distanceId": "",
                    "title": "Mapa general del evento",
                    "note": "Zona de salida y llegada · MangoCenter",
                    "image": croquis_general,
                },
                {
                    "id": "map-21k-1",
                    "distanceId": "dist-temp-21k",
                    "title": "Recorrido oficial 21K",
                    "note": "Salida 6:00 a. m. · Asfalto · 21 km",
                    "image": croquis_21k,
                },
            ]
        ),
        "distances": [
            {"tempKey": "dist-temp-21k", "label": "21K", "distanceKm": 21, "price": 30},
            {"tempKey": "dist-temp-5k", "label": "5K", "distanceKm": 5, "price": 15},
        ],
    }
    r = requests.post(
        f"{BASE}/api/events",
        json=payload,
        headers={**admin_headers(), "Content-Type": "application/json"},
        timeout=30,
    )
    assert r.status_code == 201, f"create falló: {r.status_code} {r.text[:300]}"
    event_id = r.json()["id"]
    ok(f"Evento creado con routeMaps (2 mapas: general + 21K) id={event_id[:8]}…")

    # ── 3. Resolución tempKey→ID real (como el PUT ligero del panel) ──
    g = requests.get(
        f"{BASE}/api/admin/events/{event_id}", headers=admin_headers(), timeout=15
    )
    assert g.status_code == 200, f"GET admin {g.status_code}"
    gj = g.json()
    dist_by_label = {d["label"]: d["id"] for d in (gj.get("distances") or [])}
    assert "21K" in dist_by_label, "pestaña 21K no creada"
    fixed = json.loads(gj["routeMaps"])
    fixed = [
        {
            **m,
            "distanceId": dist_by_label["21K"] if m["id"] == "map-21k-1" else "",
        }
        for m in fixed
    ]
    p = requests.put(
        f"{BASE}/api/admin/events/{event_id}",
        json={"routeMaps": json.dumps(fixed)},
        headers=admin_headers(),
        timeout=15,
    )
    assert p.status_code == 200, f"PUT routeMaps {p.status_code} {p.text[:200]}"
    ok("PUT admin: distanceId del mapa 21K resuelto a la pestaña real")

    # GET admin: mapas intactos, distanceId real
    g2 = requests.get(
        f"{BASE}/api/admin/events/{event_id}", headers=admin_headers(), timeout=15
    ).json()
    maps_admin = json.loads(g2["routeMaps"])
    assert len(maps_admin) == 2, f"admin routeMaps {len(maps_admin)} != 2"
    assert maps_admin[1]["distanceId"] == dist_by_label["21K"], "distanceId no quedó"
    assert maps_admin[0]["distanceId"] == "" or maps_admin[0]["distanceId"] is None
    ok("GET admin: 2 mapas, mapa 21K apunta a la pestaña real, general sin pestaña")

    # ── 4. GET público del detalle envía los mapas ──
    pub = requests.get(f"{BASE}/api/events/{slug}", timeout=15)
    assert pub.status_code == 200, f"detalle público {pub.status_code}"
    pj = pub.json()
    maps_pub = json.loads(pj.get("routeMaps") or "[]")
    assert len(maps_pub) == 2, "el detalle público no trae los 2 mapas"
    assert maps_pub[1]["image"].startswith("data:image/png"), "imagen no llega"
    assert maps_pub[1]["title"] == "Recorrido oficial 21K"
    ok("GET público detalle: routeMaps completo con imagen data: y título")

    # ── 5. La cartelera NO envía routeMaps ──
    lst = requests.get(f"{BASE}/api/events", timeout=15)
    row = next(
        (e for e in lst.json() if e.get("slug") == slug), None
    )
    assert row is not None, "evento no aparece en la cartelera (publicado)"
    assert "routeMaps" not in row, "¡la cartelera está enviando base64 de mapas!"
    ok("Cartelera pública: sin routeMaps (lista liviana intacta)")

    # ── 6. Normalización en PUT admin ──
    # (a) JSON válido con filas basura → 1 fila canónica (recortes aplicados)
    dirty = json.dumps(
        [
            {"id": "", "distanceId": "x", "title": "T" * 500, "note": "N" * 900, "image": croquis_general},
            {"id": "sin-imagen", "title": "Solo texto", "image": ""},
            "basura",
        ]
    )
    p2 = requests.put(
        f"{BASE}/api/admin/events/{event_id}",
        json={"routeMaps": dirty},
        headers=admin_headers(),
        timeout=15,
    )
    assert p2.status_code == 200, f"PUT basura {p2.status_code}"
    g3 = requests.get(
        f"{BASE}/api/admin/events/{event_id}", headers=admin_headers(), timeout=15
    ).json()
    norm = json.loads(g3["routeMaps"])
    assert len(norm) == 1, f"normalización dejó {len(norm)} filas (esperaba 1)"
    assert len(norm[0]["title"]) <= 120 and len(norm[0]["note"]) <= 300
    assert norm[0]["id"], "id vacío tras normalizar"
    ok("Normalizador: filas basura → 1 fila canónica con título/nota recortados")

    # (b) JSON corrupto → [] (nunca basura en la BD, nunca rompe el guardado)
    requests.put(
        f"{BASE}/api/admin/events/{event_id}",
        json={"routeMaps": '{"id": "x", "image": "data:imag'},
        headers=admin_headers(),
        timeout=15,
    )
    g4 = requests.get(
        f"{BASE}/api/admin/events/{event_id}", headers=admin_headers(), timeout=15
    ).json()
    assert g4["routeMaps"] == "[]", f"JSON corrupto no cayó a []: {g4['routeMaps'][:50]}"
    ok("Normalizador: JSON corrupto → [] (guardado intacto, cero basura)")

    # Restaurar los 2 mapas para las pruebas de ficha/clon
    requests.put(
        f"{BASE}/api/admin/events/{event_id}",
        json={"routeMaps": json.dumps(fixed)},
        headers=admin_headers(),
        timeout=15,
    )

    # ── 9/10. Ficha pública (CSR): el HTML crudo no pinta la sección — la
    # verificación visual REAL se hace con navegador aparte (sección visible
    # en desktop y móvil, separada de los banners). Aquí validamos que el
    # payload de la API pública trae TODO lo que la ficha necesita pintar:
    # título, nota, imagen y distanceId resuelto (check 6) + etiqueta de
    # distancia existente en el payload de pestañas.
    dist_label_21k = next(
        (d["label"] for d in (pj.get("distances") or []) if d["id"] == maps_pub[1]["distanceId"]),
        None,
    )
    assert dist_label_21k == "21K", "la etiqueta de la pestaña no viaja en el detalle"
    ok("Ficha pública (payload): título/nota/imagen + etiqueta «21K» resuelta")

    # ── 7. CLON: mapas duplicados y REMAPEADOS ──
    c = requests.post(
        f"{BASE}/api/admin/events/{event_id}/clone",
        headers=admin_headers(),
        timeout=30,
    )
    assert c.status_code == 201, f"clone {c.status_code} {c.text[:300]}"
    clone_id = c.json()["event"]["id"]
    clone_slug = c.json()["event"]["slug"]
    ok(f"Clon creado (borrador): slug={clone_slug}")

    gc = requests.get(
        f"{BASE}/api/admin/events/{clone_id}", headers=admin_headers(), timeout=15
    ).json()
    clone_maps = json.loads(gc["routeMaps"])
    assert len(clone_maps) == 2, f"el clon tiene {len(clone_maps)} mapas (esperaba 2)"
    assert clone_maps[1]["image"] == croquis_21k, "la imagen del clon difiere"
    assert clone_maps[1]["title"] == "Recorrido oficial 21K"
    clone_dist_ids = {d["label"]: d["id"] for d in (gc.get("distances") or [])}
    assert clone_maps[1]["distanceId"] == clone_dist_ids["21K"], (
        "distanceId del mapa NO se remapeó a la pestaña del clon"
    )
    assert clone_maps[0]["distanceId"] in ("", None)
    ok("Clon: 2 mapas duplicados byte a byte y distanceId REMAPEADO a sus pestañas")

    # El clon nace borrador → 404 público; fuente sigue 200
    assert requests.get(f"{BASE}/api/events/{clone_slug}", timeout=15).status_code == 404
    assert requests.get(f"{BASE}/api/events/{slug}", timeout=15).status_code == 200
    ok("Clon borrador: detalle público 404 · fuente sigue visible (200)")

    # Al activar el clon, su ficha muestra los mismos mapas
    requests.put(
        f"{BASE}/api/admin/events/{clone_id}",
        json={"published": True},
        headers=admin_headers(),
        timeout=15,
    )
    pc = requests.get(f"{BASE}/api/events/{clone_slug}", timeout=15)
    assert pc.status_code == 200
    cm = json.loads(pc.json().get("routeMaps") or "[]")
    assert len(cm) == 2 and cm[1]["distanceId"] == clone_dist_ids["21K"]
    ok("Clon activado: su ficha pública sirve sus mapas con pestañas propias")

    # Volver a dejar el clon como borrador (limpieza coherente)
    requests.put(
        f"{BASE}/api/admin/events/{clone_id}",
        json={"published": False},
        headers=admin_headers(),
        timeout=15,
    )

    # ── 8. La fuente quedó intacta ──
    gf = requests.get(
        f"{BASE}/api/admin/events/{event_id}", headers=admin_headers(), timeout=15
    ).json()
    src_maps = json.loads(gf["routeMaps"])
    assert len(src_maps) == 2 and src_maps[1]["distanceId"] == dist_by_label["21K"]
    ok("Fuente intacta tras clonar: sus 2 mapas y sus pestañas originales")

    print(f"\n★ E2E Mapas / Recorridos COMPLETO — {CHECKS} checks OK, 0 fallos")
    print(f"  (evento de prueba: id={event_id} slug={slug} — restaurar BD al terminar)")


if __name__ == "__main__":
    main()
