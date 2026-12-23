#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Actualiza PROYECTO-ESTADO.md y SESSION-RESUME.md con la entrada del
blindaje del importador (aislamiento por evento + lote de dorsales por
evento + un correo = una inscripción real)."""

import re
import io

ESTADO_NUEVO = (
    "> Última actualización: **2026-12-24 — IMPORTADOR MASIVO BLINDADO: "
    "HISTORIAL Y BORADO AISLADOS POR EVENTO + LOTE DE DORSALES GUARDADO POR "
    "EVENTO (VISTA PREVIA CON EL DORSAL REAL DE CADA FILA) + UN CORREO = UNA "
    "INSCRIPCIÓN REAL** — pedido del organizador antes de seguir cargando "
    "eventos, para que los lotes de un evento jamás se mezclen ni se borren "
    "entre sí y que ningún correo «sume» modalidades cuando varias filas "
    "comparten un buzón (pruebas/familiares). (1) AISLAMIENTO POR EVENTO: el "
    "panel de Importaciones ya solo muestra el historial DEL EVENTO "
    "seleccionado (GET /api/admin/importaciones?eventId=…), sin evento "
    "seleccionado no se lista nada; NUEVO POST /api/admin/importaciones/eliminar "
    "{batchId, eventId} elimina del historial SOLO lotes del evento ACTUAL y "
    "con 0 inscripciones activas (2 guardas server-side con 409: «lote de otro "
    "evento» y «lote con N inscripciones activas — reviértelo primero»), borrando "
    "ÚNICAMENTE la fila ImportBatch (ningún delete de Registration existe en "
    "esa ruta) — con confirmación en el panel (botón «Eliminar del historial» "
    "visible solo con currentRows===0); revertir sigue borrando solo las filas "
    "de SU lote y liberando sus dorsales. (2) LOTE DE DORSALES POR EVENTO: "
    "NUEVA COLUMNA Event.importBibStart (schema.prisma + DDL + EXPECTED_COLUMNS "
    "migración runtime en db.ts y db-init.ts — nullable, eventos existentes "
    "nacen sin lote = comportamiento histórico); el panel carga el lote guardado "
    "al seleccionar el evento (GET /api/admin/importaciones/config), lo edita "
    "SIN ceros a la izquierda («0100»→100, solo dígitos ≥1) y lo guarda en el "
    "evento (POST config con null = limpiar) o automáticamente al importar "
    "(apply persiste el valor usado); apply usa options.bibStart ?? "
    "Event.importBibStart (el evento conserva y respeta su rango aunque el "
    "navegador no lo envíe) y el correlativo salta SOLO los dorsales realmente "
    "ocupados → sin saltos raros tipo #183 y sin huecos al revertir (la "
    "re-importación vuelve a partir del mismo lote guardado); NUEVO "
    "planDorsalesImport() en import-parse.ts replica el algoritmo del apply en "
    "la VISTA PREVIA: la columna Dorsal muestra el dorsal REAL de cada fila "
    "(«archivo» si la columna Dorsal del archivo trae uno libre · «lote» "
    "correlativo desde el lote del evento · «auto» sin lote configurado = motor "
    "del panel por categoría) y las filas con error NO queman números; el "
    "prefill que sobreescribía el input con «siguiente libre» en cada validación "
    "se eliminó (ya no pisaba el lote del organizador). (3) UN CORREO = UNA "
    "INSCRIPCIÓN REAL: NUEVO distanciaUnicaDeEvento() en email.ts — el respaldo "
    "Event.distance SOLO se usa cuando describe UNA sola modalidad («10K», "
    "«10K Virtual», «Distancia Olímpica» pasan intactos; listas «6K, 10K, 21K», "
    "«6K y 10K», «10K 21K» → null y la plantilla OMITE la línea MODALIDAD) y "
    "NUEVA cascada distanciaCorreoDeInscripcion() en notificar-registro.ts "
    "(distanceLabel de la fila → pestaña de su distanceId → Event.distance solo "
    "si única) adoptada por la confirmación masiva (/notificar + /notificar-bulk), "
    "la aprobación individual y por lotes ([id]/route.ts + bulk/route.ts) y el "
    "rechazo — las filas sin modalidad propia ya no reciben correos que «suman» "
    "todas las modalidades del evento. VERIFICADO: unitarios NUEVOS "
    "test_importador_lote_dorsales.ts (67 checks TODO OK: normalización del lote, "
    "plan idéntico al apply — archivo/lote/auto, errores no consumen, "
    "takenBibs intacto, tras revertir vuelve a 100-102 —, lista trampa "
    "«6K, 10K, 21K»→null, valores legítimos intactos, plantilla sin fila "
    "MODALIDAD cuando no hay distancia propia y con fila cuando la hay); E2E "
    "NUEVO e2e_importador_aislamiento.py 60/60 TODO OK contra next start real "
    "con seed seed-importador-aislamiento.ts (2 eventos + lote preexistente en B: "
    "config GET/POST normaliza «0100»→100 y limpia con null; preview con dorsales "
    "reales [100,150,101,null,102] y fuentes [lote,archivo,lote,auto,lote]; el "
    "input del panel manda para el plan (300); apply sin bibStart en el body usa "
    "el lote guardado del evento; apply con 500 lo PERSISTE en Event.importBibStart; "
    "revert no borra la configuración y la re-importación vuelve a 500/501 sin "
    "huecos; notificar sobre fila sin modalidad en evento con distance «6K, 10K, "
    "21K» procesa sin crash y deja ERROR con motivo por fila; historial "
    "?eventId= devuelve SOLO los lotes de ese evento; eliminar: 409 otro evento "
    "/ 409 con inscripciones activas / 400 sin eventId / 404 inexistente / 401 "
    "sin sesión / OK tras revertir y la tumba desaparece; la inscripción manual "
    "de control y los lotes de A sobreviven a todos los reverts/eliminaciones; "
    "revert de B borra SOLO la inscripción de B); REGRESIÓN TODO VERDE: "
    "e2e_importador_masivo 83/83, e2e_importador_divina 46/46, "
    "e2e_eliminacion_lotes 41/41, e2e_notificar_bulk 24/24 (los 11 «fallos» "
    "iniciales eran el proceso del server anterior con el INODE viejo de "
    "db/custom.db tras las semillas — reiniciado el servidor: 24/24); "
    "test_importador_modalidad 53/53, test_tallas_evento TODO OK, "
    "test_correos_bulk_usabilidad 72/72 (bun), test_email_siteurl TODO OK; "
    "tsc 14 preexistentes (0 nuevos); next build OK. BD local restaurada al "
    "estado commiteado (0 residuales). NO SE TOCARON: flujo de pago y los 6 "
    "métodos/Cashea, wizard público, reglamento/liberación, emparejador de "
    "modalidad T1-T4, categorías/lotización del panel, correos de aprobación "
    "(contenido), tallas por evento, auth/rate-limit, check-cedula, "
    "aprobación individual/masiva (comportamiento)."
)

SESION_TITULO = (
    "== LO MÁS RECIENTE (2026-12-24 — IMPORTADOR MASIVO BLINDADO: HISTORIAL Y "
    "BORADO AISLADOS POR EVENTO + LOTE DE DORSALES GUARDADO POR EVENTO CON "
    "DORSAL REAL EN LA VISTA PREVIA + UN CORREO = UNA INSCRIPCIÓN REAL) =="
)

SESION_ANTERIOR_TITULO = (
    "== ANTERIOR (2026-12-22 — IMPORTADOR MASIVO: MODALIDAD TOLERANTE "
    "«10k»≡«CARRERA 10K» + MOTIVO EXACTO DEL AVISO POR FILA + CORREOS "
    "COMPARTIDOS ENTRE CÉDULAS CONFIRMADOS) =="
)

SESION_NUEVO = SESION_TITULO + """

Pedido del usuario (español original): «Z, necesito blindar dos cosas en
Importaciones masivas y en el envío de correos antes de seguir cargando eventos:
(Aislamiento por evento en historial y borrado) poder eliminar del historial solo
lotes que pertenezcan al evento actual y tengan 0 inscripciones activas (con
confirmación), garantizando que nunca se borren inscripciones de otros eventos ni
cargas manuales/públicas. (Lote de dorsales guardado por evento) que cada evento
conserve y respete su lote/rango inicial configurado (sin ceros a la izquierda,
sin saltos raros como #183 ni huecos al revertir), mostrando en la vista previa el
dorsal real de cada fila antes de confirmar. (Un correo = una inscripción real)
corregir el correo para que no sume todas las modalidades (6K, 10K, 21K) cuando
varias filas comparten correo en pruebas. Guarda todo el código actualizado y no
dañes nada de lo que ya está funcionando.»

Diagnóstico previo: (1) el historial del panel cargaba TODOS los lotes de TODOS
los eventos (GET sin eventId) y no existía forma de limpiar tumbas revertidas;
(2) el «Dorsal inicial» era un estado volátil del navegador: la validación lo
sobreescribía con «siguiente libre» (maxBib+1), no se guardaba en ningún sitio y
sin valor el importador delegaba en el motor del panel (tramo de la categoría →
los saltos tipo #183); (3) el correo de confirmación masiva caía de
Registration.distanceLabel a Event.distance SIN validar si ese texto era una
LISTA de modalidades («6K, 10K, 21K» escrito a mano por el organizador) → cada
fila sin modalidad propia mostraba el evento entero en su correo.

Implementación (archivos tocados):
- prisma/schema.prisma + src/lib/db.ts (DDL CREATE TABLE Event + EXPECTED_COLUMNS
  migración runtime ALTER TABLE) + src/lib/db-init.ts (espejo): NUEVA columna
  Event.importBibStart INTEGER nullable — eventos existentes nacen sin lote y el
  importador mantiene el comportamiento histórico (motor del panel).
- src/lib/import-parse.ts: NUEVO normalizeBibStartImport() (solo dígitos, sin
  ceros a la izquierda «0100»→100, ≥1, acepta number/string/BD, jamás lanza) y
  NUEVO planDorsalesImport() — replica EXACTAMENTE la asignación del apply para
  la vista previa: dorsal del archivo si trae y está libre («archivo»), si no
  correlativo desde el lote del evento saltando ocupados («lote»), sin lote →
  null («auto» = motor del panel por categoría); SOLO las filas importables
  consumen dorsal (las error se omiten y no queman números); no muta el set de
  ocupados del llamador.
- src/app/api/admin/importaciones/preview/route.ts: lee Event.importBibStart,
  acepta el campo opcional «bibStart» del formulario (el valor del input del
  panel manda para el plan; si va vacío cae al lote guardado del evento) y
  adjunta a cada fila plan.dorsal / plan.dorsalFuente / plan.dorsalNota; la
  respuesta incluye bibStartGuardado y bibStartUsado.
- src/app/api/admin/importaciones/apply/route.ts: bibStart = options.bibStart ??
  Event.importBibStart (el evento conserva y respeta su rango aunque el navegador
  no lo envíe); PERSISTE el valor usado en Event.importBibStart (idempotente,
  nunca bloquea la importación) → cada importación del evento parte del MISMO
  lote guardado: sin saltos raros ni huecos al revertir (los dorsales liberados
  por el revert vuelven a ser alcanzables por el correlativo).
- NUEVA src/app/api/admin/importaciones/eliminar/route.ts (POST {batchId,
  eventId}): elimina del historial con 2 GUARDAS server-side — (1) el lote DEBE
  pertenecer al evento ACTUAL (batch.eventId===eventId, 409 «lote de otro
  evento»), (2) 0 inscripciones activas (COUNT Registration.importBatchId===0,
  409 con el número y la instrucción de revertir primero) — y borra ÚNICAMENTE
  la fila ImportBatch (no existe ningún delete de Registration en la ruta) → por
  diseño jamás puede tocar inscripciones manuales, públicas, de otros eventos
  ni de otros lotes.
- NUEVA src/app/api/admin/importaciones/config/route.ts (GET ?eventId → bibStart;
  POST {eventId, bibStart|null} → normaliza y guarda/limpia Event.importBibStart).
- src/app/admin/(protected)/importaciones/page.tsx: loadBatches AISLADO POR
  EVENTO (sin eventId no carga nada y la tarjeta pide seleccionar evento; la
  lista siempre viaja con ?eventId=…); al cambiar de evento se carga el lote
  guardado (config GET) en el input; NUEVO botón «Guardar en el evento» (POST
  config, toast de confirmación); el input acepta solo dígitos ≥1 SIN ceros a la
  izquierda; la validación ya NO sobreescribe el input con «siguiente libre»
  (usa bibStartUsado del plan); la columna Dorsal de la vista previa muestra el
  DORSAL REAL por fila (#N con tooltip de su fuente «archivo»/«lote», «auto» con
  tooltip cuando no hay lote, «—» en filas de error); NUEVO botón «Eliminar del
  historial» visible SOLO con 0 inscripciones activas, con confirmación explícita
  («NO se borrará ninguna inscripción…») y texto del pie ampliado; el diálogo de
  confirmación de importar explica si el dorsal inicial es el LOTE DEL EVENTO
  (se guardará para respetarlo) o automático.
- src/lib/email.ts: NUEVO distanciaUnicaDeEvento() — separadores de lista
  (coma/;/barra/·/|/«y»/«e»/&/+) y 2+ tokens de distancia distintos → null; un
  solo valor («10K», «10K Virtual», «Distancia Olímpica») pasa intacto.
- src/lib/notificar-registro.ts: NUEVA distanciaCorreoDeInscripcion(reg,
  fallbackEvento) exportada — cascada (1) distanceLabel de la fila, (2) label de
  su pestaña distanceId (filas legadas sin etiqueta), (3) Event.distance SOLO si
  es una única modalidad; la confirmación masiva (/notificar y /notificar-bulk
  comparten este archivo) la usa en su correo.
- src/app/api/admin/registrations/[id]/route.ts y bulk/route.ts: los correos de
  aprobación y rechazo (individual y por lotes) usan la MISMA cascada — un
  correo jamás muestra la lista completa del evento como si fuera la modalidad
  de ESA inscripción.
- NUEVOS scripts: seed-importador-aislamiento.ts (eventos A/B + lote
  preexistente en B + limpiador de runners huérfanos), cleanup-importador-aislamiento.ts,
  e2e_importador_aislamiento.py (60 checks), test_importador_lote_dorsales.ts
  (67 checks).

VERIFICACIÓN (todo verde): unitarios test_importador_lote_dorsales 67/67
(normalización, plan ≡ apply, errores no consumen, takenBibs intacto, tras
revertir vuelve a 100-102, lista trampa «6K, 10K, 21K»→null, «10K Virtual»/
«Distancia Olímpica» intactos, plantilla SIN fila MODALIDAD sin distancia propia
y CON fila cuando la hay, regresión T1-T4/parseBibImport); E2E
e2e_importador_aislamiento 60/60 contra next start real (config normaliza
«0100»→100 y limpia; preview dorsales [100,150,101,null,102] con fuentes
[lote,archivo,lote,auto,lote]; el input manda para el plan; apply sin bibStart
usa el lote guardado; apply con 500 lo persiste en el evento; revert no borra la
configuración; re-importación vuelve a 500/501 SIN huecos; notificar sobre fila
sin modalidad con evento «6K, 10K, 21K» → ERROR con motivo sin crash; historial
?eventId= devuelve SOLO los lotes de ese evento; eliminar 409/409/400/404/401 y
OK tras revertir; la inscripción manual de control sobrevive a todo; revert de B
borra SOLO su inscripción); REGRESIÓN: e2e_importador_masivo 83/83,
e2e_importador_divina 46/46, e2e_eliminacion_lotes 41/41, e2e_notificar_bulk
24/24, test_importador_modalidad 53/53, test_tallas_evento TODO OK,
test_correos_bulk_usabilidad 72/72 (con bun — top-level await), test_email_siteurl
TODO OK; tsc 14 preexistentes (0 nuevos); next build OK; BD local restaurada al
estado commiteado (0 residuales). NOTA DE ENTORNO: e2e_notificar_bulk semilla con
sqlite3 crudo — si el proceso next start anterior sigue vivo tras sembrar con
tsx/otras suites, su conexión libsql puede quedar anclada al INODE viejo de
db/custom.db y «no ver» filas nuevas (11 fallos falsos): matar el next-server por
PID (ps aux | grep next-server; kill -9 <pid> — pkill no matchea: Next 16 renombra
el proceso) y arrancar de nuevo antes de correrla.

NO SE TOCARON: flujo de pago y los 6 métodos/Cashea, wizard público,
reglamento/liberación, emparejador de modalidad T1-T4 y sus avisos, categorías/
lotización del panel (resolverCategoria intacto), correos de aprobación
(contenido/ plantillas), tallas por evento, auth/rate-limit, check-cedula,
aprobación individual y masiva (comportamiento), revertir lote (comportamiento
existente intacto).

"""

def main():
    # ── PROYECTO-ESTADO.md ──
    with io.open("PROYECTO-ESTADO.md", "r", encoding="utf-8") as f:
        content = f.read()
    content = re.sub(
        r"> Última actualización: \*\*.*?\*\*",
        ESTADO_NUEVO.replace("\\", "\\\\"),
        content,
        count=1,
        flags=re.S,
    )
    with io.open("PROYECTO-ESTADO.md", "w", encoding="utf-8") as f:
        f.write(content)

    # ── SESSION-RESUME.md ──
    with io.open("SESSION-RESUME.md", "r", encoding="utf-8") as f:
        sr = f.read()
    # El bloque previo LO MÁS RECIENTE pasa a ANTERIOR
    sr = sr.replace(
        "== LO MÁS RECIENTE (2026-12-22 — IMPORTADOR MASIVO: MODALIDAD TOLERANTE «10k»≡«CARRERA 10K» + MOTIVO EXACTO DEL AVISO POR FILA + CORREOS COMPARTIDOS ENTRE CÉDULAS CONFIRMADOS) ==",
        "== ANTERIOR (2026-12-22 — IMPORTADOR MASIVO: MODALIDAD TOLERANTE «10k»≡«CARRERA 10K» + MOTIVO EXACTO DEL AVISO POR FILA + CORREOS COMPARTIDOS ENTRE CÉDULAS CONFIRMADOS) ==",
        1,
    )
    # Insertar el nuevo bloque justo después de «== ARCHIVO DE ESTADO COMPLETO ==» + su párrafo
    ancla = "arquitectura, tests, historial de commits y cómo cargar corredores.\n"
    idx = sr.find(ancla)
    assert idx > 0, "ancla no encontrada en SESSION-RESUME.md"
    insert_at = idx + len(ancla)
    sr = sr[:insert_at] + "\n" + SESION_NUEVO + sr[insert_at:]
    with io.open("SESSION-RESUME.md", "w", encoding="utf-8") as f:
        f.write(sr)

    print("Docs actualizados: PROYECTO-ESTADO.md + SESSION-RESUME.md")


if __name__ == "__main__":
    main()
