#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Actualiza PROYECTO-ESTADO.md y SESSION-RESUME.md con la entrada de
TALLAS DE FRANELA POR EVENTO (demote de la anterior a «Anterior»)."""
import io

NEW_ESTADO = (
    "> Última actualización: **2026-12-22 — TALLAS DE FRANELA POR EVENTO: "
    "CATÁLOGO MAESTRO ESTANDARIZADO (4,6,8,10,12,14 + XS,S,M,L,XL,2XL,3XL), "
    "SELECCIÓN POR EVENTO EN EL PANEL Y COMPATIBILIDAD RETROACTIVA (SS/XXL/XXXL) "
    "— GLOBAL RUNNING Y CICLISMO/MTB**: **(1) NUEVO MÓDULO `src/lib/shirt-sizes.ts`**: "
    "catálogo maestro de 13 tallas en orden oficial (infantiles 4–14 con «Infantil» "
    "+ adultos XS–3XL), tallas LEGADAS SS/XXL/XXXL reconocidas pero no seleccionables, "
    "`parseShirtSizesEnabled` (solo maestro, dedup, SIEMPRE reordena al catálogo aunque "
    "el JSON guardado llegue desordenado), `serializeShirtSizesEnabled` (JSON canónico; "
    "[] → \"\"), `fallbackShirtSizeValues` (franela XS–XXL / maillot XS–3XL — el "
    "comportamiento histórico exacto), `shirtSizeOptionsForEvent`, "
    "`isShirtSizeAllowedForEvent`, `shirtSizeProfileOptions` y `sortShirtSizeValues`. "
    "**(2) PERSISTENCIA `Event.shirtSizesEnabled`** (TEXT NOT NULL DEFAULT ''): "
    "schema.prisma + migración runtime en db.ts (CREATE TABLE + EXPECTED_COLUMNS que SÍ "
    "corre en producción Turso al primer acceso) y db-init.ts — sin migraciones "
    "rompedoras; eventos existentes nacen con '' = sin configuración. **(3) EDITOR DEL "
    "PANEL (Módulo 6 · Kit, EventFormPage)**: bloque «Tallas habilitadas para este "
    "evento» con 13 pills seleccionables (acento rojo franela / índigo maillot), "
    "PRESETS rápidos (S·M·L / Adulto XS–3XL / Infantil 4–14 / Todo el catálogo / "
    "Limpiar) y resumen vivo («N talla(s) activa(s)» o aviso de catálogo clásico); el "
    "valor legado \"\" NO se prellena (fijar tallas es decisión del organizador); "
    "normalización en PUT /api/admin/events/[id], POST /api/events y clon de eventos "
    "(SS/XXL/XXXL/desconocidos descartados al guardar). **(4) WIZARD PÚBLICO "
    "(RegistrationWizard)**: `ShirtSizeButtons` recibe SIEMPRE las tallas habilitadas "
    "del evento (franela y maillot, titular e integrante 2 de la dupla; rejilla "
    "adaptable 13 tallas); el autollenado del perfil (sesión y lookup de cédula) solo "
    "propone la talla guardada si ESTE evento la habilita; evento legado sin "
    "configuración → fallback clásico sin fallar. **(5) VALIDACIÓN SERVER-SIDE** en "
    "/register, /register-dupla (ambos integrantes; rechazo ÍNTEGRO de la dupla) y "
    "/register-group (cada participante) + /api/admin/registrations/quick (inscripción "
    "en sitio): talla enviada fuera del catálogo del evento → 400 «La talla «X» no está "
    "disponible para este evento. Tallas habilitadas: …»; evento legado acepta su "
    "fallback completo (XXL en franela, 2XL/3XL en maillot); talla vacía sigue la regla "
    "incluida/opcional de siempre. **(6) PANEL DE INSCRIPCIONES**: nuevo filtro "
    "«Talla: todas» con CONTEOS por talla del servidor (`tallaCounts`, GROUP BY con los "
    "filtros activos SIN la talla — producción de kits a la vista), opciones derivadas "
    "de la configuración del evento + tallas realmente presentes (legadas incluidas), "
    "opción «Sin talla», reset al cambiar de evento; la EXPORTACIÓN EXCEL respeta el "
    "mismo filtro (param `shirtSize`, también `__sin_talla__`). **(7) PERFIL DEL ATLETA "
    "(mi-perfil + panel usuarios)**: selector con el catálogo maestro completo; la talla "
    "legada guardada (SS/XXL/XXXL o valor no catalogado) se mantiene visible/editable al "
    "final del listado — nunca se reescribe en BD. **VERIFICACIÓN**: unitarios nuevos "
    "**`scripts/test_tallas_evento.ts` 44/44 TODO OK** (catálogo/orden oficial, parse "
    "canónico que reordena, serialize con descarte de legados, fallbacks históricos "
    "exactos, configuraciones reales del organizador — solo talla 4 / S,M,L / mixto / "
    "infantiles, validación server-side con minúsculas, compat SS/XXL/XXXL legible y "
    "ordenable, perfil sin duplicados); **E2E nuevo contra dev real "
    "**`scripts/e2e_tallas_evento.py` 37/37 TODO OK** con seed "
    "`scripts/seed-tallas-evento.ts` (registro con tallas habilitadas → 201 y BD "
    "guardada, XL/XXL fuera de configuración → 400 con mensaje y orden del catálogo, "
    "evento legado franela XXL→201 y 2XL→400, maillot legado 3XL→201 y XXL→400, dupla "
    "guarda 4 y L en AMBAS filas y rechaza ÍNTEGRA con talla inválida, filtro exacto "
    "XXXL legado + `tallaCounts` + `__sin_talla__`, export Excel «Talla Franela» con "
    "filtro, PUT normaliza [\"SS\",\"M\",\"XL\",\"m\"]→[\"M\",\"XL\"] y L deja de "
    "pasar, quick respeta el catálogo, limpieza 0 residuales); **REGRESIÓN TODO "
    "VERDE**: `e2e_metodos_pago 19/19`, `e2e_check_cedula 18/18`, "
    "`e2e_transferencia_banco 31/31`, `test_cuentas_pago_campos TODO OK`, "
    "`test_email_siteurl TODO OK`, `test_cronometraje_ciclismo 48/48`, "
    "`test_reglamento_liberacion_ciclismo TODO OK`; tsc **14 preexistentes, 0 nuevos** "
    "(baseline exacta tras `prisma generate`); **`next build` OK** (64 páginas, rutas "
    "registradas). **FIX COLATERAL**: un «;» dentro del comentario SQL del DDL de Event "
    "en db.ts rompía el splitter de statements del arranque (warning «incomplete "
    "input») — reescrito sin punto y coma. **NO SE TOCARON**: flujo de pago y los 6 "
    "métodos/Cashea, comprobantes/storage Blob, Turnstile, wizard paso 1 (datos) y "
    "paso 3 (pago), reglamento/liberación, dorsales/categorías/lotización, correos de "
    "aprobación/notificación, auth/rate-limit, check-cedula, aprobación "
    "individual/masiva, importador masivo."
)

# ── PROYECTO-ESTADO.md ──
with io.open("PROYECTO-ESTADO.md", "r", encoding="utf-8") as f:
    lines = f.read().split("\n")

# Busca la línea de la última actualización (prefijo '> Última actualización:')
idx = next(i for i, l in enumerate(lines) if l.startswith("> Última actualización:"))
lines[idx] = lines[idx].replace(
    "> Última actualización:", "> Anterior: Última actualización:", 1
)
lines.insert(idx, NEW_ESTADO)
with io.open("PROYECTO-ESTADO.md", "w", encoding="utf-8") as f:
    f.write("\n".join(lines))
print("PROYECTO-ESTADO.md actualizado")

# ── SESSION-RESUME.md ──
NEW_RESUME = """== LO MÁS RECIENTE (2026-12-22 — TALLAS DE FRANELA POR EVENTO: CATÁLOGO MAESTRO 4–14 + XS–3XL, SELECCIÓN POR EVENTO EN EL PANEL, COMPATIBILIDAD RETROACTIVA SS/XXL/XXXL) ==

Pedido del usuario (español original): las tallas de franela dejan de ser fijas para
todas las carreras; el organizador selecciona cuáles tallas estarán activas en CADA
evento (ej. Divina Pastora solo talla 4; otros S,M,L o S,M,L,XL,2XL,3XL o infantiles
4,6,8,10,12); estandarizar el catálogo maestro (4,6,8,10,12,14 y XS,S,M,L,XL,2XL,3XL);
compatibilidad retroactiva con registros anteriores que tengan SS, XXL o XXXL (sin
romper datos ni cédulas); el formulario público muestra SOLO las tallas habilitadas
con fallback sin fallar para eventos viejos; panel, filtros, conteos y exportaciones
reflejan esas tallas sin errores; guardar todo en Git sin dañar producción.

Implementación (12 archivos tocados + 3 nuevos):
- NUEVO src/lib/shirt-sizes.ts: SHIRT_SIZES_MASTER (13 tallas en orden oficial),
  LEGACY_SHIRT_SIZES (SS/XXL/XXXL reconocidas, no seleccionables),
  parseShirtSizesEnabled (solo maestro, dedup, SIEMPRE reordena al catálogo),
  serializeShirtSizesEnabled (JSON canónico, [] → ""), fallbackShirtSizeValues
  (franela XS–XXL / maillot XS–3XL = comportamiento histórico exacto),
  shirtSizeOptionsForEvent / shirtSizeValuesForEvent / isShirtSizeAllowedForEvent,
  shirtSizeProfileOptions (maestro + talla legada del atleta al final),
  sortShirtSizeValues (catálogo → legado → desconocidas).
- Event.shirtSizesEnabled TEXT NOT NULL DEFAULT '': prisma/schema.prisma +
  migración runtime en src/lib/db.ts (CREATE TABLE y EXPECTED_COLUMNS — la que SÍ
  corre en producción Turso al primer acceso) y src/lib/db-init.ts. Sin migraciones
  rompedoras; eventos existentes con '' = fallback clásico.
- APIs: PUT /api/admin/events/[id] y POST /api/events normalizan el JSON (solo
  maestro, orden oficial); clon copia el campo; GET /api/events (?fresh=1) expone
  shirtSizesEnabled + includesJersey al panel; el detalle público /api/events/[slug]
  lo sirve completo (flujo entero del evento).
- Wizard público (RegistrationWizard.tsx): Event interface + InscribirseClient
  pasan shirtSizesEnabled; ShirtSizeButtons refactorizado a opciones del evento
  (valor + sub «Infantil»/medida) con acento red/indigo y rejilla adaptable a 13;
  renderStep2 calcula eventShirtSizes = shirtSizeOptionsForEvent(event, maillot)
  para titular e integrante 2; autollenado de perfil (sesión + lookup) solo con
  tallas habilitadas del evento (runnerLookupToForm/PartnerForm con
  tallasPermitidas); legado sin configuración → fallback clásico sin fallar.
- Validación server-side: /register, /register-dupla (ambos integrantes, rechazo
  íntegro), /register-group (cada participante) y /quick (inscripción en sitio)
  rechazan 400 con «La talla «X» no está disponible para este evento. Tallas
  habilitadas: …»; evento legado acepta su fallback; talla vacía = regla
  incluida/opcional intacta.
- Editor del panel (EventFormPage Módulo 6 · Kit): bloque «Tallas habilitadas para
  este evento» con 13 pills + presets (S·M·L / Adulto XS–3XL / Infantil 4–14 / Todo
  el catálogo / Limpiar) + resumen vivo; "" NO se prellena (decisión del
  organizador); payload serializa canónico. EventEditPage mapea el campo.
- Panel de inscripciones (inscripciones/page.tsx): filtro «Talla: todas» con
  conteos del servidor (tallaCounts en GET /api/admin/registrations, GROUP BY con
  los filtros activos SIN la talla; solo con evento seleccionado), opciones =
  configuradas + presentes (legadas incluidas) ordenadas por el catálogo + «Sin
  talla» (__sin_talla__), reset al cambiar evento; la exportación Excel
  (/api/admin/export/inscripciones) acepta el mismo param shirtSize; inscripción
  rápida con selector «Talla de franela» (tallas del evento o fallback).
- Perfil (mi-perfil + admin usuarios): selector con catálogo maestro completo; la
  talla legada guardada del atleta se mantiene visible/editable al final (nunca se
  reescribe en BD). TALLAS_FRANELA sigue exportada en venezuela-data (compat).
- FIX COLATERAL: un «;» dentro del comentario SQL del DDL de Event en db.ts rompía
  el splitter de statements del arranque (warning «SQLITE_ERROR: incomplete input»)
  — reescrito sin punto y coma (0 warnings en seed/build).

VERIFICACIÓN: unitarios NUEVOS scripts/test_tallas_evento.ts 44/44 TODO OK
(catálogo y orden oficial, parse que reordena al catálogo, serialize con descarte
de legados, fallbacks históricos exactos XS–XXL y XS–3XL, configuraciones reales
del organizador, validación server-side con minúsculas, compat SS/XXL/XXXL legible
y ordenable, perfil sin duplicados; 3 checks corregidos durante el desarrollo
detectaron 2 bugs reales: parse sin reordenar y perfil sin legadas). E2E NUEVO
contra dev real scripts/e2e_tallas_evento.py 37/37 TODO OK con seed
scripts/seed-tallas-evento.ts (tallas habilitadas → 201 y BD guardada; XL/XXL
fuera de configuración → 400 con mensaje en orden de catálogo; evento legado
franela XXL→201 y 2XL→400; maillot legado 3XL→201 y XXL→400; dupla guarda 4 y L
en AMBAS filas y rechaza ÍNTEGRA con talla inválida sin dejar filas; filtro
exacto de talla legada XXXL + tallaCounts + __sin_talla__; export Excel «Talla
Franela» filtrada; PUT normaliza ["SS","M","XL","m"]→["M","XL"] y L deja de
pasar; quick con talla inválida 400 / válida 201; limpieza 0 residuales; con
reintentos anti-429 por ventanas alineadas al reloj). REGRESIÓN TODO VERDE:
e2e_metodos_pago 19/19, e2e_check_cedula 18/18, e2e_transferencia_banco 31/31,
test_cuentas_pago_campos TODO OK, test_email_siteurl TODO OK,
test_cronometraje_ciclismo 48/48, test_reglamento_liberacion_ciclismo TODO OK;
tsc 14 preexistentes 0 nuevos (tras prisma generate con el schema actualizado);
next build OK (64 páginas). Backup previo en backup/pre-tallas-evento-*.

NO SE TOCARON: flujo de pago y los 6 métodos/Cashea, comprobantes/storage Blob,
Turnstile, wizard paso 1 (datos) y paso 3 (pago), reglamento/liberación,
dorsales/categorías/lotización, correos de aprobación/notificación,
auth/rate-limit, check-cedula, aprobación individual/masiva, importador masivo.

Pendiente: verificar en producción tras el deploy de Vercel (la columna se
auto-migra al primer acceso); configurar las tallas de los eventos reales desde
el panel (hoy todos quedan en fallback clásico hasta que el organizador guarde
una selección).

"""
with io.open("SESSION-RESUME.md", "r", encoding="utf-8") as f:
    content = f.read()

old_header = "== LO MÁS RECIENTE (2026-12-22 — PAGO TRANSFERENCIA NACIONAL Bs:"
idx = content.find(old_header)
assert idx >= 0, "no se encontró el bloque LO MÁS RECIENTE"
# Demote del bloque anterior
content = content.replace(
    "== LO MÁS RECIENTE (2026-12-22 — PAGO TRANSFERENCIA NACIONAL Bs:",
    "== ANTERIOR (2026-12-22 — PAGO TRANSFERENCIA NACIONAL Bs:",
    1,
)
content = content[:idx] + NEW_RESUME + content[idx:]
with io.open("SESSION-RESUME.md", "w", encoding="utf-8") as f:
    f.write(content)
print("SESSION-RESUME.md actualizado")
