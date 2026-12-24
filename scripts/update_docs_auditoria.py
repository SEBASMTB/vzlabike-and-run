#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Actualiza PROYECTO-ESTADO.md y SESSION-RESUME.md con la entrada de esta
sesión (patrón del proyecto: «Última actualización» arriba + «Anterior»)."""

NUEVA_ESTADO = "> Última actualización: **2026-12-24 — IMPORTADOR SAN SEBASTIÁN: GÉNERO REAL SIEMPRE (CATEGORÍA CRUZADA DEL ARCHIVO DESCARTADA) + AUDITORÍA PREVIA A CARGA REAL POR FILA (SEXO_CSV · NACIMIENTO · MODALIDAD_CSV · CATEGORÍA · DORSAL · RANGO_MATCH) + CORREO DE CONFIRMACIÓN MASIVA COMPLETO (REGLAMENTO + LIBERACIÓN + GUÍA DE CHIP + CAJA, IGUAL QUE EL FLUJO WEB) + HORA DE VENEZUELA EN LA ETIQUETA REVERTIDO** — validación del lote real (data-prueba-carga-limpio-v2.csv contra la tabla oficial 1–1400 y el CSV de Gravity Forms): los rangos de 21K/10K asignan bien, pero Ángel Esteban Villamizar Rivera (#276, CI 35208218, nac. 12/12/2013, Masculino, 6.5k) quedó guardado como «JUVENIL (15-18) F» con dorsal del lote de 10K (igual que las filas sin etiqueta de modalidad #275 y #491–#493) porque el texto de la columna Categoría del archivo manda sin importar género ni edad. (1) GÉNERO Y EDAD REALES MANDAN: resolverCategoria() (import-categorias.ts) ahora DESCARTA el texto de Categoría del archivo cuando casó con una categoría real pero es INCOMPATIBLE con la fila — género contrario (JUVENIL F ≠ Masculino) o edad fuera de una BANDA DE EDAD REAL (ancho ≤ 60 años; las filas amplias «ÉLITE», «15 - 99 SILLA», «15 - 99 CAMINATA» quedan exentas para no romper Divina Pastora/Silla/Caminata) — y manda el cálculo por edad + género + pestaña de su modalidad (Villamizar → categoría de SU pestaña 6.5K → bloque 1179–1400, jamás 10K); el motivo del descarte queda escrito en el detalle de la vista previa y NUEVO campo specialRechazadaMotivo evita que el snapshot Registration.category guarde el texto cruzado; el emparejador T1–T4 ya casa «6.5k»/«6,5k»/«6.5 KM» con su pestaña (verificado). (2) AUDITORÍA PREVIA POR FILA: NUEVO verificarRangoDorsal() — la vista previa devuelve por fila sexo_csv (texto ORIGINAL de Género vía NUEVO ParsedRow.genderRaw), nacimiento normalizada, modalidad_csv original, categoria_asignada, dorsal_asignado y rango_match (¿el dorsal previsto — columna del archivo o correlativo del lote inicial — cae dentro del tramo Desde–Hasta bibStart/bibEnd de SU categoría? con motivo exacto cuando queda fuera) + rangoFuera total; el panel (importaciones/page.tsx) estrena columnas Sexo (con el texto del archivo cuando no se reconoce), Nacimiento y Rango («✓ en rango»/«fuera» con motivo) + caja roja «Auditoría de rangos: N fila(s) fuera del tramo» + advertencia ⚠ en el diálogo de confirmación — el organizador confirma el lote completo viendo TODO antes de aplicar. (3) CORREO DE CONFIRMACIÓN MASIVA COMPLETO: la plantilla de importaciones (generateImportNotificationHTML) ahora lleva la MISMA guía del chip por disciplina (running: empeine/trenzas — NUEVA función compartida chipGuiaRunningHTML; ciclismo/MTB: manubrio + $50 intacta), la nota «El dia del evento» con la caja de retiro (bibBoxLabel persistida por el motor de dorsales) y el paquete de documentos de la aprobación web — NUEVO helper documentosDescargaHTML con «Descargar Liberación de Responsabilidad (PDF)» (waiverPdfUrlFor, YA RELLENADA con los datos de la inscripción) y «Descargar Reglamento (PDF)» (reglamentoPdfUrlFor); enviarNotificacionRegistro los calcula con el origen real de la petición — manteniendo UN CORREO = UNA INSCRIPCIÓN (distanciaCorreoDeInscripcion intacta, una sola modalidad por correo). (4) HORA DE VENEZUELA: revert/route.ts formatea la etiqueta REVERTIDO con toLocaleString(\"es-VE\", { timeZone: \"America/Caracas\" }) (el server en UTC imprimía la hora con 4 h de desfase) y añade «(hora Venezuela)»; el panel pinta createdAt/revertedAt con la MISMA zona fija (helper fechaVE) — ya no depende de la zona del navegador. VERIFICADO: unitarios NUEVOS test_importador_auditoria.ts 48/48 TODO OK (caso Villamizar: descarte por género con motivo y re-caída en SU pestaña 6.5K; «LIBRE (19-29) M» descartado por edad con 13 años y respetado con 20; ÉLITE amplio y «15 - 99 SILLA» intactos — regresión Divina Pastora; fila sin género mantiene comportamiento histórico; verificarRangoDorsal true/false/sin-veredicto; parseAndValidateFile conserva «Masculino»/«6.5k» originales; plantilla running con chip+caja+documentos y SIN sección ciclística, ciclismo con MTB+$50+documentos, sin docs no rompe, «6K, 10K, 21K»→null; hora 01:30 UTC → 21:30 del día anterior en Caracas); E2E e2e_importador_aislamiento 81/81 (NUEVAS secciones: [F] auditoría por fila con sexoCsv/nacimiento/modalidadCsv/categoriaAsignada/dorsalAsignado/rangoMatch true-false+rangoFuera; [G] categoría cruzada «JUVENIL (15-18) F» para un Masculino de 13 → descartada en preview con motivo visible, apply guarda snapshot «Abierta» + género M + nacimiento real; [H] REVERTIDO declara «hora Venezuela» y la hora coincide con America/Caracas); REGRESIÓN TODO VERDE: e2e_importador_masivo 83/83, e2e_importador_divina 46/46, e2e_notificar_bulk 24/24, e2e_eliminacion_lotes 41/41, e2e_popups_importaciones 90/90, test_importador_modalidad 53/53, test_importador_lote_dorsales TODO OK, test_correos_bulk_usabilidad TODO OK, test_email_siteurl TODO OK, test_tallas_evento TODO OK, test_cronometraje_ciclismo TODO OK; tsc 14 preexistentes (0 nuevos); next build OK; BD local restaurada al estado commiteado (0 residuales). Docs PROYECTO-ESTADO.md + SESSION-RESUME.md actualizados. NO SE TOCARON: flujo de pago y los 6 métodos/Cashea, wizard público, emparejador de modalidad T1–T4, historial/borrado/revertir lote (guards de aislamiento intactos), lote de dorsales por evento (persistencia y plan intactos), correos de aprobación individual (contenido), tallas por evento, auth/rate-limit, check-cedula, aprobación individual/masiva."

lines = open("PROYECTO-ESTADO.md").readlines()
if not lines[3].startswith("> Última actualización: **2026-12-24 — IMPORTADOR SAN SEBASTIÁN"):
    vieja = lines[3]
    if vieja.startswith("> Última actualización: **2026-12-24 — IMPORTADOR MASIVO BLINDADO"):
        vieja = vieja.replace("> Última actualización:", "> Anterior: Última actualización:", 1)
    lines[3] = NUEVA_ESTADO + "\n"
    lines.insert(4, vieja if vieja.endswith("\n") else vieja + "\n")
    open("PROYECTO-ESTADO.md", "w").writelines(lines)
    print("PROYECTO-ESTADO.md actualizado")
else:
    print("PROYECTO-ESTADO.md ya tenía la entrada")

# ── SESSION-RESUME.md ──
NUEVA_RESUME = """== LO MÁS RECIENTE (2026-12-24 — IMPORTADOR SAN SEBASTIÁN: GÉNERO REAL SIEMPRE + AUDITORÍA PREVIA POR FILA + CORREO MASIVO COMPLETO + HORA VENEZUELA EN REVERTIDO) ==

Pedido del usuario (español original): validó el lote de Media Maratón Internacional de
San Sebastián (data-prueba-carga-limpio-v2.csv) contra su tabla oficial de dorsales
(1–1400) y el CSV original de Gravity Forms. Los rangos de 21K y 10K sí asignan
(#183, #307, #631, #952), pero pidió corregir ANTES de cargar lotes reales: (1) GÉNERO
IGNORADO / CATEGORÍA CRUZADA en 6.5k — Ángel Esteban Villamizar Rivera (#276, CI
35208218, nac. 12/12/2013) trae Masculino y 6.5k en el CSV y el detalle, pero el
importador lo guardó como JUVENIL (15-18) F y lo metió en lote de 10K (igual que filas
sin etiqueta de modalidad #275, #491–#493): el cálculo/asignación debe usar SIEMPRE el
género real de la fila y casar 6.5k/6K con su bloque (1179–1400) sin caer por defecto
en 10K ni en rangos incompatibles con la edad; (2) correos de importación masiva
INCOMPLETOS — al notificar desde lotes importados faltan el Reglamento, la Liberación
de responsabilidad y las instrucciones de cómo colocar el chip (deben ir igual que en
el flujo web/app), manteniendo una sola modalidad por inscripción; (3) historial
aislado y borrado seguro (ya blindado en el commit anterior) + corregir el DESFASE
HORARIO en la etiqueta REVERTIDO; (4) AUDITORÍA PREVIA A CARGA REAL — en la vista
previa/resumen del lote, verificación por fila (cédula, nacimiento, sexo_csv,
modalidad_csv, categoria_asignada, dorsal_asignado, rango_match) para confirmar el
lote completo antes de aplicar. Guardar todo sin dañar nada de lo que funciona.

Causa raíz de la categoría cruzada: la columna Categoría del export de Gravity Forms
traía «JUVENIL (15-18) F» y resolverCategoria() (import-categorias.ts) le daba
prioridad ABSOLUTA al texto del archivo cuando casaba con el nombre de una categoría
real (modo «especial») SIN verificar género ni edad → un Masculino de 13 años recibía
la categoría F de la pestaña 10K y por su tramo el dorsal del bloque de 10K.

Implementación (7 archivos + test/e2e):
- import-categorias.ts: resolverCategoria() DESCARTA el texto especial incompatible
  (generoIncompatible: categoría M/F vs fila M/F reales; edadIncompatible SOLO contra
  BANDAS DE EDAD REALES — esBandaEdadReal: ancho ≤ 60 y tope < 999; las filas amplias
  «ÉLITE», «15 - 99 SILLA», «15 - 99 CAMINATA» quedan exentas = Divina Pastora
  intacta) y manda el cálculo por edad+género+pestaña; rechazoEspecial queda en el
  detalle y NUEVO campo specialRechazadaMotivo (en las 3 salidas). NUEVO
  verificarRangoDorsal(cat, dorsal): true dentro del tramo bibStart/bibEnd de la
  categoría, false fuera (con nota «El dorsal #N queda FUERA del tramo de la
  categoría asignada (X–Y)»), null sin veredicto (sin categoría/dorsal/tramo).
- import-parse.ts: NUEVO ParsedRow.genderRaw (texto ORIGINAL de Género; como
  distanceLabelRaw para la modalidad) — el parseo T1–T4 de «6.5k» ya casaba con la
  pestaña «6.5K» (verificado sin cambios).
- apply/route.ts: reconstruye genderRaw; el snapshot Registration.category ya NO
  guarda el texto cruzado (cat.categoryName || (specialRechazadaMotivo ? \"\" :
  row.category)).
- preview/route.ts: categories select añade bibStart/bibEnd; plan por fila añade
  sexoCsv/nacimiento/modalidadCsv/categoriaAsignada/dorsalAsignado/rangoMatch/
  rangoNota + rangoFuera acumulado (solo importables).
- importaciones/page.tsx: columnas NUEVAS Sexo (texto del archivo en ámbar cuando no
  se reconoce) y Nacimiento; columna NUEVA Rango («✓ en rango» verde / «fuera» rojo
  con motivo); caja roja «Auditoría de rangos» cuando rangoFuera>0; el diálogo de
  confirmar muestra la línea de auditoría (⚠ N fuera de tramo u OK); fechas del
  historial con helper fechaVE (timeZone America/Caracas FIJA, ya no la del
  navegador).
- revert/route.ts: la nota REVERTIDO usa toLocaleString(\"es-VE\", { timeZone:
  \"America/Caracas\" }) + sufijo «(hora Venezuela)» — el server en UTC imprimía con
  4 h de desfase.
- email.ts: NUEVAS funciones compartidas chipGuiaRunningHTML(siteUrl) (verbatum de la
  guía histórica de running) y documentosDescargaHTML(waiver, reglamento) (el bloque
  «Documentos listos para descargar e imprimir» de la aprobación); la plantilla de
  IMPORTACIÓN MASIVA ahora lleva: nota «El dia del evento» + caja de retiro
  (bibBoxLabel NUEVO), guía de chip por disciplina (running empeine / ciclismo
  manubrio+$50) y el paquete de documentos (waiverUrl NUEVO ya rellenada +
  reglamentoUrl NUEVO) — sendApprovalHTML usa los mismos helpers (un solo marcado).
- notificar-registro.ts: enviarNotificacionRegistro pasa bibBoxLabel (persistida por
  el motor de dorsales), waiverPdfUrlFor(siteUrl||APP_BASE_URL, slug, reg.id) y
  reglamentoPdfUrlFor(...) — el atleta importado recibe el MISMO correo completo que
  uno aprobado del flujo web (UN CORREO = UNA INSCRIPCIÓN intacto).

VERIFICACIÓN: unitarios NUEVOS scripts/test_importador_auditoria.ts 48/48 TODO OK
(Villamizar: descarte por género con motivo y re-caída en SU pestaña 6.5K — jamás
JUVENIL F; «LIBRE (19-29) M» descartado por edad con 13 y respetado con 20; ÉLITE
amplio y «15 - 99 SILLA» con edad 10 intactos; fila sin género mantiene el histórico;
verificarRangoDorsal 6 casos; parse conserva «Masculino»/«6.5k» originales y «6.5k»
casa con pestaña «6.5K»; plantilla running COMPLETA con chip+caja+documentos y sin
sección ciclística, ciclismo MTB+$50+documentos, sin docs/caja no rompe,
«6K, 10K, 21K»→null; hora Venezuela 01:30 UTC → 21:30 del día anterior);
E2E e2e_importador_aislamiento 81/81 con 3 secciones NUEVAS: [F] auditoría por fila
(sexoCsv «Masculino», nacimiento 1995-05-05, modalidadCsv «10k», categoriaAsignada,
dorsalAsignado, rangoMatch true con tramo 100–899 / false con dorsal 1200 fuera +
motivo, rangoFuera=1); [G] categoría cruzada «JUVENIL (15-18) F» para un Masculino de
13: descartada en preview con motivo visible y el apply guarda snapshot «Abierta» +
género M + nacimiento real (snapshot NO cruza); [H] REVERTIDO declara «hora
Venezuela» y la hora impresa coincide con America/Caracas (no UTC); REGRESIÓN TODO
VERDE: e2e_importador_masivo 83/83, e2e_importador_divina 46/46, e2e_notificar_bulk
24/24, e2e_eliminacion_lotes 41/41, e2e_popups_importaciones 90/90,
test_importador_modalidad 53/53, test_importador_lote_dorsales TODO OK,
test_correos_bulk_usabilidad TODO OK (docstring actualizado: running ahora SÍ lleva
su guía de chip), test_email_siteurl TODO OK, test_tallas_evento TODO OK,
test_cronometraje_ciclismo TODO OK; tsc 14 preexistentes (0 nuevos); next build OK;
BD local restaurada al estado commiteado (0 residuales). NOTA DE ENTORNO: el mismo
INODE de antes — matar next-server por PID (kill -9 vía ss -tlnp) antes de cada
suite; pkill no matchea en Next 16.

NO SE TOCARON: flujo de pago y los 6 métodos/Cashea, wizard público, emparejador de
modalidad T1–T4 y sus avisos, historial/borrado/revertir lote (guards de aislamiento
del commit anterior intactos), lote de dorsales por evento (persistencia y plan
intactos), correos de aprobación individual (contenido), tallas por evento,
auth/rate-limit, check-cedula, aprobación individual/masiva (comportamiento).

"""

lines = open("SESSION-RESUME.md").readlines()
idx = None
for i, l in enumerate(lines):
    if l.startswith("== LO MÁS RECIENTE (2026-12-24 — IMPORTADOR MASIVO BLINDADO"):
        idx = i
        break
if idx is not None:
    nueva = NUEVA_RESUME.rstrip("\n").split("\n")
    nuevas_lineas = [l + "\n" for l in nueva]
    demote = lines[idx].replace("== LO MÁS RECIENTE (", "== ANTERIOR (", 1)
    lines[idx] = demote
    for j in range(idx, len(lines)):
        if lines[j].startswith("== ANTERIOR (2026-12-22 — IMPORTADOR MASIVO: MODALIDAD"):
            lines[j] = lines[j].replace("== ANTERIOR (", "== ANTERIOR (", 1)
    # Insertar la nueva sección completa antes de la vieja
    lines[idx:idx] = nuevas_lineas + ["\n", "\n"]
    open("SESSION-RESUME.md", "w").writelines(lines)
    print("SESSION-RESUME.md actualizado")
else:
    print("SESSION-RESUME.md: no se encontró la sección LO MÁS RECIENTE esperada")
