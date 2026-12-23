#!/usr/bin/env python3
"""Seed VISUAL del panel de inscripciones (chequeo de las 2 mejoras de
usabilidad): 1 evento con categorías/tramos + inscripciones pendientes y
aprobadas. Limpia todo al terminar (scripts/seed_panel_visual.py --limpiar).
"""
import json
import os
import sqlite3
import sys

DB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "db", "custom.db")
SLUG = "e2e-panel-visual"
EV = "e2e-panel-visual-ev"
DIST = "e2e-panel-visual-dist"
CATS = [("e2e-panel-cat1", "Juvenil 15-18", 200, 249), ("e2e-panel-cat2", "Abierta 19-39", 250, 299)]
REGS = [
    ("e2e-panel-reg-1", "Ana Visual", "APPROVED", 201, "PENDIENTE"),
    ("e2e-panel-reg-2", "Beto Visual", "APPROVED", 202, "PENDIENTE"),
    ("e2e-panel-reg-3", "Carla Visual", "PENDING", None, "PENDIENTE"),
    ("e2e-panel-reg-4", "Diana Visual", "PENDING", None, "PENDIENTE"),
]


def limpiar():
    con = sqlite3.connect(DB)
    cur = con.cursor()
    cur.execute("DELETE FROM Registration WHERE id LIKE 'e2e-panel-reg-%'")
    cur.execute("DELETE FROM Category WHERE id LIKE 'e2e-panel-cat%'")
    cur.execute("DELETE FROM EventDistance WHERE id=?", (DIST,))
    cur.execute("DELETE FROM Event WHERE id=? OR slug=?", (EV, SLUG))
    con.commit()
    res = cur.execute("SELECT COUNT(*) FROM Registration WHERE id LIKE 'e2e-panel-reg-%'").fetchone()[0]
    con.close()
    return res


if "--limpiar" in sys.argv:
    print(json.dumps({"ok": True, "residuales": limpiar()}))
    sys.exit(0)

limpiar()
con = sqlite3.connect(DB)
cur = con.cursor()
cur.execute("""INSERT INTO Event (id, slug, title, sportType, date, location, description,
  distance, price, maxParticipants, currency, published, status, organizer, bibBoxSize,
  createdAt, updatedAt)
  VALUES (?, ?, 'E2E PANEL VISUAL', 'running', 1790000000000, 'Valencia', 'x',
  '10K', 10, 100, 'USD', 1, 'upcoming', 'E2E', 50, datetime('now'), datetime('now'))""", (EV, SLUG))
cur.execute("""INSERT INTO EventDistance (id, eventId, label, modalidad, distanceKm, isRecreativa,
  maxParticipants, price, sortOrder, active)
  VALUES (?, ?, '10K', 'Carrera', 10.0, 0, 100, 10, 0, 1)""", (DIST, EV))
for cid, nombre, bs, be in CATS:
    cur.execute("""INSERT INTO Category (id, eventId, name, minAge, maxAge, gender, distanceKm,
      modality, distanceId, isDiscapacidad, price, bibStart, bibEnd, kitCaja, sortOrder)
      VALUES (?, ?, ?, 15, 99, 'MIXTO', 10, 'Libre', ?, 0, 10, ?, ?, NULL, ?)""",
      (cid, EV, nombre, DIST, bs, be, 1 if cid.endswith('cat1') else 2))
for rid, nombre, estado, bib, notif in REGS:
    cur.execute("""INSERT INTO Registration (id, createdAt, eventId, distanceId, distanceLabel,
      discapacidad, registrationType, recipientName, recipientCedula, documentType, pais, estado,
      ciudad, emergName, emergPhone, emergRelation, club, totalAmount, totalAmountBs, bcvRate,
      currency, paymentMethod, paymentRef, paymentBank, status, rejectReason, bibBoxLabel,
      waiverAccepted, category, categoryId, firstName, lastName, email, phone, idNumber, gender,
      dateOfBirth, team, emergencyContact, emergencyPhone, mtbProfile, bibNumber, shirtSize,
      hasShirt, notificationStatus, updatedAt)
      VALUES (?, datetime('now'), ?, ?, '10K', 0, 'INDIVIDUAL', ?, ?, 'CEDULA', 'Venezuela',
      'Carabobo', 'Valencia', 'Em', '0400', 'M', 'C', 10, 0, 0, 'USD', 'pago-movil', ?, 'Banco',
      ?, '', 'Caja 4-5', 1, 'Abierta', ?, ?, 'VBR', ?, '0400', ?, 'F', '1990-01-01', 'T', 'Em',
      '0400', 'Rec', ?, 'M', 1, ?, datetime('now'))""",
      (rid, EV, DIST, nombre, f"V-{rid[-8:]}", f"REF-{rid[-6:]}", estado,
       CATS[0][0] if estado == "APPROVED" else None, nombre, f"e2e-visual-{rid[-1]}@vzlabike.com",
       f"V-{rid[-8:]}", bib, notif))
con.commit()
n = cur.execute("SELECT COUNT(*) FROM Registration WHERE id LIKE 'e2e-panel-reg-%'").fetchone()[0]
con.close()
print(json.dumps({"ok": True, "slug": SLUG, "registrations": n}))
