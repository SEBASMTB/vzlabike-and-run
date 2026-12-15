#!/usr/bin/env python3
"""Inserta banners de PRUEBA (data URLs) en un evento de la BD local:
vertical (400x800, texto VERTICAL) + horizontal (800x400, texto HORIZONTAL),
para verificar el render responsivo. NO toca producción."""
import sqlite3, io, base64, sys
from PIL import Image, ImageDraw

# Vertical: 400x800 — mitad superior roja con "VERTICAL", inferior azul
img_v = Image.new("RGB", (400, 800), (220, 38, 38))
d = ImageDraw.Draw(img_v)
d.rectangle([0, 0, 400, 400], fill=(220, 38, 38))
d.rectangle([0, 400, 400, 800], fill=(30, 64, 175))
d.text((130, 190), "VERTICAL", fill="white")
d.text((140, 590), "(movil)", fill="white")
buf_v = io.BytesIO()
img_v.save(buf_v, "PNG")
data_v = "data:image/png;base64," + base64.b64encode(buf_v.getvalue()).decode()

# Horizontal: 800x400 — verde con "HORIZONTAL"
img_h = Image.new("RGB", (800, 400), (5, 122, 85))
d2 = ImageDraw.Draw(img_h)
d2.text((320, 190), "HORIZONTAL", fill="white")
buf_h = io.BytesIO()
img_h.save(buf_h, "PNG")
data_h = "data:image/png;base64," + base64.b64encode(buf_h.getvalue()).decode()

con = sqlite3.connect("db/custom.db")
cur = con.cursor()
cur.execute(
    "UPDATE Event SET bannerVerticalUrl=?, bannerHorizontalUrl=?, bannerImage=?, updatedAt=CURRENT_TIMESTAMP WHERE slug=?",
    (data_v, data_h, data_h, "womens-run-2024"),
)
if cur.rowcount != 1:
    print("FALLO: evento womens-run-2024 no encontrado")
    sys.exit(1)
con.commit()
cur.execute(
    "SELECT slug, length(bannerVerticalUrl), length(bannerHorizontalUrl) FROM Event WHERE slug='womens-run-2024'"
)
print("Insertado:", cur.fetchone())
con.close()
