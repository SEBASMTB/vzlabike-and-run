#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
v3 — Retoque definitivo de public/cronometraje-ecosistema.webp (marca IPICO).

Coordenadas tomadas de crops con retícula (scripts/quitar_ipico_arte_v2.py y
hoja de contactos). Estrategia por elemento, no por zona:

A) Lector azul junto al arco FINISH/META (texto IPICO + logo) → TELEA sobre
   fondo azul uniforme (probó limpio en v1/v2).
B) Tarjeta BIB del registro (arriba-izq): DOS cajas mínimas separadas:
   - texto blanco «IPICO» + subtítulo → caja (478,665)-(552,745), solo claro
   - logo dorado → caja (445,700)-(486,762), solo dorado
   Relleno = azul local (convolución normalizada: solo píxeles azules votan),
   así jamás arrastra el marco oscuro ni la ventana blanca.
C) Pantalla «INSCRIPCIÓN DIGITAL»: SOLO el escudo dorado (máscara dorado
   pura). El encabezado blanco y la firma decorativa NO se tocan.
"""
import cv2
import numpy as np

SRC = "public/cronometraje-ecosistema.webp"
img = cv2.imread(SRC, cv2.IMREAD_COLOR)
H, W = img.shape[:2]
print("webp:", W, "x", H)

hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV).astype(np.int16)
b, g, r = img[:, :, 0].astype(np.int16), img[:, :, 1].astype(np.int16), img[:, :, 2].astype(np.int16)

claro = (hsv[:, :, 2] > 150) & (hsv[:, :, 1] < 90)
# dorado real del arte: amarillo apagado/khaki (R y G por encima de B), con
# sombras oscuras hasta ~RGB(66,73,45). Excluye blanco (R≈G≈B) y azul.
dorado = (r > 60) & (g > 60) & ((r - b) > 12) & ((g - b) > 8)
azul = (b > 110) & (b > r + 30) & (b >= g)


def caja_mask(x0, y0, x1, y1, color_mask, cerca_r, dil=3):
    caja = np.zeros((H, W), np.uint8)
    caja[y0:y1, x0:x1] = 1
    cerca = cv2.dilate(azul.astype(np.uint8), np.ones((cerca_r, cerca_r), np.uint8))
    m = ((color_mask & (caja == 1) & (cerca > 0)).astype(np.uint8)) * 255
    return cv2.dilate(m, np.ones((dil, dil), np.uint8))


def fill_azul_local(im, m, radio=21):
    azul3 = (azul[:, :, None] * im.astype(np.float32))
    wsum = cv2.blur(azul.astype(np.float32), (radio, radio))[..., None]
    csum = cv2.blur(azul3, (radio, radio))
    lleno = np.where(wsum > 1e-3, csum / np.maximum(wsum, 1e-3), 0).astype(np.uint8)
    return np.where((m > 0)[..., None], lleno, im)


# A — TELEA
mA = caja_mask(2160, 240, 2520, 470, claro | dorado, 21, dil=5)
print("A:", int((mA > 0).sum()), "px")
img = cv2.inpaint(img, mA, 5, cv2.INPAINT_TELEA)

# B1 — texto IPICO (claro)
mB1 = caja_mask(478, 663, 553, 748, claro, 15)
print("B1 texto:", int((mB1 > 0).sum()), "px")
# B2 — logo dorado
mB2 = caja_mask(445, 700, 486, 762, claro | dorado, 15, dil=5)
print("B2 logo:", int((mB2 > 0).sum()), "px")
mB = cv2.bitwise_or(mB1, mB2)
img = fill_azul_local(img, mB, radio=21)

# C — solo escudo dorado
mC = caja_mask(1165, 1150, 1320, 1290, dorado, 15, dil=5)
print("C:", int((mC > 0).sum()), "px")
img = fill_azul_local(img, mC, radio=21)

cv2.imwrite(SRC, img, [cv2.IMWRITE_WEBP_QUALITY, 92])
print("guardado:", SRC)

from PIL import Image, ImageDraw
pim = Image.open(SRC).convert("RGB")
zonas = {"A-lector": (2160, 240, 2520, 470), "B-banda-bib": (380, 620, 600, 780), "C-emblema": (1120, 1100, 1340, 1300)}
tiles = []
for nombre, (x0, y0, x1, y1) in zonas.items():
    c = pim.crop((max(0, x0 - 40), max(0, y0 - 40), min(W, x1 + 40), min(H, y1 + 40)))
    c = c.resize((c.width * 2, c.height * 2), Image.LANCZOS)
    tiles.append((nombre, c))
tw = max(t.width for _, t in tiles)
th = max(t.height for _, t in tiles)
sheet = Image.new("RGB", (tw, sum(t.height + 40 for _, t in tiles)), (15, 15, 15))
d = ImageDraw.Draw(sheet)
y = 0
for nombre, t in tiles:
    sheet.paste(t, (0, y + 40))
    d.text((8, y + 8), nombre, fill=(255, 255, 0))
    y += t.height + 40
sheet.save("/tmp/render/patch-preview-v3.png")
print("preview: /tmp/render/patch-preview-v3.png", sheet.size)
