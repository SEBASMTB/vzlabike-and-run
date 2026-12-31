"""Convierte la ilustración isométrica del ecosistema de cronometraje a WebP.

Entrada: upload/Gemini_Generated_Image_fb9452bbf7c5a4c1.jpeg (2688x1512)
Salida:  public/cronometraje-ecosistema.webp (alta resolución, calidad 80,
         WebP — 3-5x más liviano que el JPEG original para la portada).
"""
from PIL import Image

SRC = "upload/Gemini_Generated_Image_fb9452bbf7c5a4c1.jpeg"
DST = "public/cronometraje-ecosistema.webp"

img = Image.open(SRC)
print("origen:", img.size, img.mode)

# Alta resolución: se conserva el ancho original (2688) — la sección lo
# sirve responsivo y el navegador solo descarga lo que necesita.
img.save(DST, "WEBP", quality=80, method=6)
out = Image.open(DST)
import os
print("salida:", out.size, out.mode, f"{os.path.getsize(DST)/1024:.0f} KB")
