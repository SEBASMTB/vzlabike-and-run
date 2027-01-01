"""
Prepara las imágenes de la nueva sección /soluciones — SIN regenerar nada:
1) Las 2 fotos REALES de medallas del usuario (upload/) se convierten a WebP
   optimizado (mismo contenido, mismo encuadre — solo formato y peso para web).
2) Recorte de la ilustración hero-eventos.webp (ilustración propia de la web)
   para la tarjeta de «Ciclismo de Ruta» (el ciclista de ruta ocupa el tercio
   izquierdo del arte).
Salidas en public/soluciones/ con nombres estables que la página consume
directamente (medallas-N.webp, ejemplo-ruta.webp).
"""
from PIL import Image
import os

OUT = "public/soluciones"
os.makedirs(OUT, exist_ok=True)

def a_webp(origen, destino, calidad=82, max_ancho=None):
    im = Image.open(origen)
    im = im.convert("RGB")
    if max_ancho and im.width > max_ancho:
        ratio = max_ancho / im.width
        im = im.resize((max_ancho, int(im.height * ratio)), Image.LANCZOS)
    im.save(destino, "WEBP", quality=calidad, method=6)
    print(f"{destino}: {im.size} {os.path.getsize(destino)//1024} KB (desde {origen})")

# 1) Medallas REALES del usuario — contenido intacto, solo optimización web
a_webp("upload/medalla final.jpg", f"{OUT}/medallas-1.webp", calidad=84)
a_webp("upload/WhatsApp Image 2026-11-09 at 1.37.19 PM.jpeg", f"{OUT}/medallas-2.webp", calidad=84)

# 2) Recorte para «Ciclismo de Ruta» desde la ilustración hero-eventos.webp
#    (el ciclista de ruta con casco rojo ocupa el tercio izquierdo del arte)
hero = Image.open("public/hero-eventos.webp").convert("RGB")
recorte = hero.crop((0, 0, 1080, hero.height))  # 1080x1440 vertical
recorte.save(f"{OUT}/ejemplo-ruta.webp", "WEBP", quality=82, method=6)
print(f"{OUT}/ejemplo-ruta.webp: {recorte.size} {os.path.getsize(f'{OUT}/ejemplo-ruta.webp')//1024} KB")

print("Listo.")
