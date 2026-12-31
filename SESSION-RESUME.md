# 🔄 SESSION-RESUME.md — Prompt para nuevas sesiones

> **Copia y pega este prompt al inicio de una nueva sesión para retomar el trabajo sin perder contexto.**

---

## 📋 PROMPT DE RESUMEN Y ESTADO ACTUAL

```
Estoy trabajando en el proyecto VzlaBike and Run

== LO MÁS RECIENTE (2026-12-31, §FLUJO-2P / §COTIZADOR / §PORTADA-CRONO de PROYECTO-ESTADO.md) ==
- FLUJO 2 PASOS DORSALES/CORREOS: lotes/cargas masivas pueden nacer BORRADOR (dorsal asignado, sin
  correos) con la casilla «Retener correos hasta revisión» del importador; auditoría por categoría con
  alertas (duplicado/fuera de tramo/edad/correo) en /admin/importaciones; aprobar dorsales por categoría
  (BIB_APROBADO + audit log congelado) y enviar correos con botón explícito (conteo exacto, idempotente,
  reintenta solo fallidos). Columnas aditivas bibStatus/bibApprovedAt/holdReview. Flujo web individual
  INTACTO. FIX CRÍTICO: comentarios DDL sin «;» (partían el CREATE TABLE). e2e_flujo_lotes_2pasos 47/47.
- COTIZADOR /cotizar: wizard 4 pasos (modalidad/recorrido/volumen+extras/datos) → POST /api/cotizar
  (whitelists + rate-limit + Turnstile) → guarda en QuoteRequest (asunto cotiza-evento) + wa.me pre-cargado;
  panel /admin/cotizaciones con badge sin-leer en el sidebar; columnas aditivas
  recorrido/chips/extras/isRead; /api/presupuesto intacto. e2e_cotizador 52/52.
- PORTADA: ilustración isométrica del ecosistema de cronometraje (alfombras AZULES IPICO Sport) en
  ServicesSection (cronometraje-ecosistema.webp 2688×1512/213KB) con logo oficial blanco + sellos IPICO y
  disciplinas + CTA al cotizador. Histórico:
- CUPOS AL PÚBLICO: 4 columnas nuevas en Event (showQuotaBar, publicSpotsRemaining,
  publicSpotsMax, showParticipantsList) — interruptores y números de vitrina
  («25 de 1400») editables desde el panel SIN tocar el conteo real de Turso:
  la inscripción, el botón de agotado y el panel siguen gobernados por
  quotaTaken/maxParticipants reales. Página /inscritos bloqueada con 403 cuando
  el enlace está oculto. UI en EventFormPage (editor completo) y en el diálogo
  del listado. Banner CUPOS AGOTADOS con tipografía industrial + botón rojo sólido.
  Campos obligatorios (*) del wizard destacados con CSS :has() (.req-star +
  .vbr-wizard en globals.css). E2E e2e_cupos_publico.py 33/33.
, una plataforma de cronometraje deportivo
en Next.js 16 + Prisma 6 + Tailwind CSS 4 + Turso.

== ESTADO DEL PROYECTO ==
- Repo GitHub: https://github.com/SEBASMTB/vzlabike-and-run (rama main) — clone con
  `git clone https://github.com/SEBASMTB/vzlabike-and-run` y lee PROYECTO-ESTADO.md
  (ESTE ARCHIVO AHORA VIVE EN EL REPO, raíz del proyecto).
- ✅ 2026-11-27: PUSH REALIZADO. El flujo de comunidad está en producción:
  cuentas de atleta + /mi-perfil + gate de inscripción + header con sesión +
  importador incremental. Commits: 178db28 (auth) · 033f471 (páginas) · bbea7c6
  (gate+wizard) · d66a34b (header) · b71a487 (importador) · d5d7e92 (refactor) ·
  6061dbe (fix getDb) · docs incluidos en el repo.
- ⚠️ HISTORIA (para no repetir errores): 2 sesiones previas implementaron lo mismo
  pero se PERDIÓ por reciclado del sandbox SIN push. Esta reconstrucción final está
  verificada E2E con navegador real y PUESTA EN main.
- Deploy Vercel: https://vzlabike-and-run.vercel.app
- Admin: https://vzlabike-and-run.vercel.app/admin/login — la contraseña vive SOLO en la
  variable de entorno ADMIN_PASSWORD de Vercel (NO está en el repo; rotada 2026-12-21 —
  la antigua vzlabike2024 ya no sirve).
- Base de datos: Turso (libsql://vzlabikeandrun-vbrresult.aws-us-west-2.turso.io)
- Sandbox sin credenciales GitHub: para push el usuario debe pasar un token
  (usarlo SOLO en el comando git push y recomendar rotarlo; jamás escribirlo en archivos).

== ARCHIVO DE ESTADO COMPLETO ==
Lee PROYECTO-ESTADO.md (raíz del repo) para: funciones operativas, pendientes,
arquitectura, tests, historial de commits y cómo cargar corredores.

== LO MÁS RECIENTE (2026-12-24 — IMPORTADOR SAN SEBASTIÁN: GÉNERO REAL SIEMPRE + AUDITORÍA PREVIA POR FILA + CORREO MASIVO COMPLETO + HORA VENEZUELA EN REVERTIDO) ==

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
  guarda el texto cruzado (cat.categoryName || (specialRechazadaMotivo ? "" :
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
- revert/route.ts: la nota REVERTIDO usa toLocaleString("es-VE", { timeZone:
  "America/Caracas" }) + sufijo «(hora Venezuela)» — el server en UTC imprimía con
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


== ANTERIOR (2026-12-24 — IMPORTADOR MASIVO BLINDADO: HISTORIAL Y BORADO AISLADOS POR EVENTO + LOTE DE DORSALES GUARDADO POR EVENTO CON DORSAL REAL EN LA VISTA PREVIA + UN CORREO = UNA INSCRIPCIÓN REAL) ==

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


== ANTERIOR (2026-12-22 — IMPORTADOR MASIVO: MODALIDAD TOLERANTE «10k»≡«CARRERA 10K» + MOTIVO EXACTO DEL AVISO POR FILA + CORREOS COMPARTIDOS ENTRE CÉDULAS CONFIRMADOS) ==

Pedido del usuario (español original): probando el módulo de Importaciones masivas con
el evento 2DA EDICION DIVINA PASTORA MANGOCENTER y un CSV de 25 registros (data
prueva.csv), la vista previa leía las 25 filas pero todas salían en «0 listas / 25 con
avisos», con la columna Modalidad en «—» y Cuenta en «Ya tiene». Pidió: (1) que la
Modalidad normalice mayúsculas/minúsculas y espacios (10k, 10K, 5k, 5K, etc.) al
emparejar con las modalidades del evento para que no quede en «—»; (2) que la vista
previa muestre EXACTAMENTE por qué una fila tiene Aviso (texto corto o tooltip por
fila, ej. correo ya existente o modalidad no reconocida); (3) confirmar si varias
cédulas distintas que comparten un mismo correo (pruebas o familiares) importan con
normalidad sin bloquearse y qué pasa al enviar el lote de correos. Guardar todo sin
dañar lo que ya funciona.

Causa raíz (reproducida localmente ANTES de tocar nada — scripts/_tmp con el CSV real:
filas=25 ok=0 warning=25 sinModalidad=25, idéntico al reporte): las pestañas reales
del evento son «CARRERA 10K» y «CAMINATA 5K» (dato documentado en este archivo) y el
emparejador de import-parse.ts era EXACTO tras lowercase/acentos/trim → «10k»/«5k» no
casaban → aviso + modalidad vacía («—») en las 25 filas; encima todas comparten
venezuelabike@gmail.com (cuenta existente) → segundo aviso por fila.

Implementación (3 archivos tocados):
- src/lib/import-parse.ts: NUEVO matchDistanceLabel() exportado con 4 niveles
  deterministas de MÁS exacto a MÁS flexible — T1 igualdad exacta tras normalizar
  (acentos, minúsculas, espacios múltiples colapsados), T2 igualdad IGNORANDO todos
  los espacios («10 k»≡«10K», «21 K»≡«21K»), T3 contención con FRONTERA DE PALABRA
  en un ÚNICO candidato («10k»⊂«CARRERA 10K», «caminata»⊂«CAMINATA 5K», «caminata»
  suelto también casa; «1k» NO cae dentro de «10k» porque la frontera exige carácter
  no-alnum alrededor), T4 token numérico de distancia en un ÚNICO candidato (mismo
  número y unidad compatible tras normalizar km→k: «10km»≡«CARRERA 10K», «5 KM»≡
  «CAMINATA 5K», «10» sin unidad casa con «CARRERA 10K», decimales «10.5k»; unidades
  incompatibles m≠k no casan). AMBIGUO (2+ candidatos) → null y la fila AVISA (no
  adivina: pestañas «10K»+«10K RECREATIVA» con «10k» queda sin modalidad y con
  motivo). parseAndValidateFile lo usa y NUEVO campo ParsedRow.distanceLabelRaw
  conserva el texto ORIGINAL de la columna Modalidad (para pintarlo en la tabla
  cuando no casa); el motivo de modalidad no reconocida ahora CITA las modalidades
  válidas del evento («Modalidad "10k" no coincide con las modalidades del evento
  (CARRERA 10K, CAMINATA 5K) — se deja sin modalidad», hasta 3 + «+N más»); avisos
  de correo reescritos por caso exacto: fila 1 «Correo con cuenta existente (se
  vincula, no se duplica)», filas siguientes «Correo repetido en el archivo y con
  cuenta existente (no se duplica la cuenta)» (antes el mismo texto engañoso para
  ambos casos).
- src/app/api/admin/importaciones/apply/route.ts: el MISMO emparejador tolerante en
  la re-validación server-side (lo que el organizador valida en la vista previa es
  EXACTAMENTE lo que se guarda); Registration.distanceLabel guarda la etiqueta
  CANÓNICA del evento («CARRERA 10K», no «10k») y el evento de UNA sola pestaña con
  columna vacía asigna id + etiqueta; parsedRows acepta distanceLabelRaw del
  navegador con fallback al propio label.
- src/app/admin/(protected)/importaciones/page.tsx: la columna Estado muestra
  «Aviso» / «Error (se omite)» + el MOTIVO EXACTO debajo (texto pequeño ámbar/rojo
  con tooltip completo — antes el aviso era solo la palabra con tooltip hover
  invisible en móvil); la columna Modalidad muestra el texto original del archivo en
  ámbar con tooltip cuando no casa (antes «—»); tooltips de Cuenta ampliados («Ya
  tiene» = el correo ya tiene cuenta, ej. prueba o familiar: se vincula y NO se
  duplica; cada inscripción recibe su propio correo); caja ámbar «Los avisos NO
  bloquean la importación…» bajo los badges; el texto de ayuda del paso 1 documenta
  la nueva tolerancia de modalidad.

Respuesta al punto (3) — correos compartidos (verificado E2E): IMPORTAN CON
NORMALIDAD sin bloqueo (la clave anti-duplicado es la CÉDULA; el correo solo
informa): 25/25 insertadas con 25 cédulas distintas, SOLO 1 cuenta vinculada al
Runner de la fila 1 (User.runnerId único por diseño; el resto «cuenta existente sin
cambios»), 0 duplicados. AL ENVIAR EL LOTE: notificar-bulk procesa UN CORREO POR
INSCRIPCIÓN (no por dirección) → con 25 filas y 1 buzón, el buzón recibe 25 correos
INDIVIDUALES (cada uno con nombre/dorsal/categoría de SU corredor); el estado por
fila es independiente (PENDIENTE→ENVIADO/ERROR), un fallo NO detiene la cola, una
fila ERROR se puede REINTENTAR y el anti-reenvío solo aplica sobre ENVIADO (409
alreadySent). Sin RESEND_API_KEY cada fila queda ERROR con el motivo guardado en
notificationError (probado: 5 ids → 5 resultados independientes, las otras 20
filas PENDIENTE intactas).

VERIFICACIÓN: unitarios NUEVOS scripts/test_importador_modalidad.ts 53/53 TODO OK
(T1–T4, frontera de palabra «1k» vs «10k», ambiguo→null, «10.5k», m≠k, CSV REAL del
usuario con 24×CARRERA 10K + 1×CAMINATA 5K (fila 14 Anahis) y motivo EXACTO por
fila, distanceLabelRaw conservado, mismatch cita modalidades válidas, regresión:
etiquetas exactas sin avisos, cédula V-0012.345.678==12345678, fecha bisiesta
29/02/1992, evento de 1 pestaña auto-asigna). E2E NUEVO scripts/
e2e_importador_divina.py 46/46 TODO OK contra next start real con seed
scripts/seed-importador-divina.ts (evento réplica «2DA EDICION DIVINA PASTORA
MANGOCENTER» + pestañas CARRERA 10K/CAMINATA 5K + 8 categorías con los nombres del
CSV + venezuelabike@gmail.com preexistente; SUBE EL CSV REAL del organizador:
preview 25 filas / 0 errores / 25 avisos con motivo, 0 filas con «—», 24 CARRERA
10K + 1 CAMINATA 5K, cuentas 25 «Ya tiene», Silla de Ruedas → categoría especial;
apply 25/25 insertadas / 0 omitidas, 0 cuentas creadas + 1 vinculada, distanceLabel
canónico + distanceId real en BD, APPROVED, dorsales 100–124, PENDIENTE ×25,
revert borra las 25 y libera dorsales; notificar-bulk con 5 ids sin RESEND → 5
resultados independientes ERROR con motivo en BD, otras 20 PENDIENTE, reintento
permitido). REGRESIÓN TODO VERDE: e2e_importador_masivo 83/83, e2e_notificar_bulk
24/24; tsc 14 preexistentes 0 nuevos; next build OK. VERIFICACIÓN VISUAL en
navegador real (Chrome + sesión admin): tabla con CARRERA 10K en todas las filas,
«Aviso» + motivo legible debajo de cada fila, caja «Los avisos NO bloquean», botón
«Confirmar e importar 25 inscripciones». BD local restaurada al estado commiteado
(0 residuales).

NO SE TOCARON: flujo de pago y los 6 métodos/Cashea, wizard público, reglamento/
liberación, dorsales/categorías/lotización (resolverCategoria intacto), correos de
aprobación/notificación y su plantilla, auth/rate-limit, check-cedula, aprobación
individual/masiva, tallas por evento y la talla del importador (sigue aceptando la
columna Talla del archivo tal cual — decisión de la tarea anterior).

Pendiente: re-importar data prueva.csv en producción tras el deploy de Vercel; si
el organizador prefiere UN solo correo por buzón compartido (familiares), sería una
mejora nueva (hoy: 1 correo por inscripción por diseño).

== ANTERIOR (2026-12-22 — TALLAS DE FRANELA POR EVENTO: CATÁLOGO MAESTRO 4–14 + XS–3XL, SELECCIÓN POR EVENTO EN EL PANEL, COMPATIBILIDAD RETROACTIVA SS/XXL/XXXL) ==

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

== ANTERIOR (2026-12-22 — PAGO TRANSFERENCIA NACIONAL Bs: TELÉFONO SOLO EN PAGO MÓVIL + BANCO EMISOR OBLIGATORIO EN LA TRANSFERENCIA — GLOBAL RUNNING Y CICLISMO/MTB) ==

Pedido del usuario (español original): corregir el formulario de inscripción (sección de pago)
para eventos con Transferencia Bancaria Nacional (Bs) sin dañar nada de lo funcionando:
(1) NO mostrar teléfono en Transferencia Nacional — las tarjetas Banesco/Provincial mostraban
«Teléfono: 04145487191» aunque ese dato no está agregado para transferencias en el panel;
separar campos: el teléfono se muestra ÚNICAMENTE en Pago Móvil (Bs), nunca heredado; de paso
limpiar la línea «Banco:» cuando repite el número de cuenta al lado del nombre (justo abajo
está «Cuenta:»). (2) Selector de banco emisor OBLIGATORIO en el paso 2 al elegir Transferencia
Bancaria Nacional — debajo de «Número de referencia» y junto/antes del comprobante — con TODA
la lista de bancos nacionales de Venezuela; el banco queda guardado en la inscripción, visible
en el panel administrativo y en reportes/exportaciones. (3) Verificación global running y
ciclismo/MTB. Guardar en Git y actualizar PROYECTO-ESTADO.md / SESSION-RESUME.md.

IMPLEMENTACIÓN:
- src/lib/payment-accounts.ts: (a) accountLines() pinta «Teléfono:» SOLO con method === "movil"
  — jamás en transferencia/zelle/binance/divisas/cashea/otro aunque el JSON legacy lo traiga;
  (b) línea «Banco:» LIMPIA: bancoLineSinCuenta() recorta del nombre del banco cualquier
  aparición de la cuenta (exacta o solo-dígitos con/sin guiones) y si tras recortar queda puro
  número o vacío, la línea no se pinta (el número ya no se repite con «Cuenta:»); banco limpio
  o cuenta ausente → línea intacta; (c) parsePaymentAccounts() DESCARTA telefono de toda
  cuenta no-móvil (el público jamás lo recibe; BD sin tocar). Solo se usa en el wizard
  (visualización) — el editor admin parsea su propio JSON para poder editar.
- RegistrationWizard.tsx: al elegir «Transferencia Bancaria Nacional (Bs)» aparece «Banco
  emisor de la transferencia (desde donde transferiste)*» (BancoEmisorSelector reutilizado:
  26 bancos venezolanos activos con código SCCE + «Otro banco (no listado)», buscable por
  nombre o código) debajo de «Número de referencia» y ANTES del comprobante; validación
  «Selecciona el banco desde el que realizaste la transferencia»; el radio de método ya
  limpiaba paymentBank al cambiar (un banco del Pago Móvil no se cuela); recibo de éxito
  incluye el banco emisor.
- Persistencia: POST /api/events/[slug]/register y /register-dupla guardan paymentBank
  también para "transferencia" (lista ["movil","transferencia","zelle","divisas"]; misma
  columna Registration.paymentBank — SIN migraciones); recibo de dupla con banco emisor en el
  correo de cada integrante; panel admin /admin/inscripciones ya lo mostraba (bajo el método);
  exportación Excel /api/admin/export/inscripciones estrena columna «Banco Emisor» justo tras
  «Referencia» (SELECT + encabezado + valor; índice texto «Fecha de Inscripción» 26→27).
- EventFormPage.tsx (editor admin de cuentas): al CAMBIAR el método de una cuenta se conservan
  SOLO etiqueta + notas (móvil/cashea/otro) + campos relevantes del NUEVO método
  (ACCOUNT_FIELDS_BY_METHOD) — el teléfono del Pago Móvil no sobrevive a un cambio a
  Transferencia Nacional ni el número de cuenta se cuela en Zelle (sin datos heredados).

VERIFICACIÓN:
- Unitarios nuevos scripts/test_cuentas_pago_campos.ts 26/26 TODO OK (teléfono ausente en 6
  métodos no-móvil y presente en móvil; parse sanea el JSON legacy exacto del bug;
  línea Banco recortada en 4 formatos + banco=puro número omitido + banco sin Cuenta:
  conservado; regresión móvil/zelle/binance/cashea/transferencia intactas).
- E2E nuevo scripts/e2e_transferencia_banco.py 31/31 TODO OK contra dev real (seed
  scripts/seed-transferencia-banco.ts con las cuentas legacy EXACTAS del bug): registro
  transferencia con «0134 - Banesco» → BD lo guarda; Pago Móvil conserva el suyo; dupla
  guarda el banco en AMBAS filas; panel admin expone paymentBank; export Excel con «Banco
  Emisor» tras «Referencia» y valores correctos; guard anti-cédula-duplicada dispara al
  repetir persona (correcto); limpieza 0 residuales.
- Visual en navegador real (Chrome + cookie de corredor): tarjetas «Transferencia Banesco» y
  «Provincial» SIN «Teléfono» y con «Banco:» limpio + «Cuenta:» intacta; «Pago Móvil Banesco»
  SÍ con «Teléfono: 0424-776.61.48»; combobox buscable bajo la referencia con opciones
  «0102 Banco de Venezuela»… «0134 Banesco»; avanzar sin banco bloquea con el mensaje; elegir
  Banesco llena «0134 - Banesco»; envío completo con comprobante y waivers → recibo
  «¡Inscripción Registrada!» con «Banco emisor: 0134 - Banesco» y BD paymentBank='0134 -
  Banesco'; editor admin: ciclo móvil→transferencia→móvil deja «Teléfono afiliado» VACÍO
  (dato limpiado, sin guardar).
- REGRESIÓN TODO VERDE: e2e_metodos_pago 19/19, e2e_check_cedula 18/18, e2e_notificar_bulk
  24/24, test_email_siteurl TODO OK, test_cuentas_pago_campos 26/26; tsc 14 preexistentes
  (0 nuevos); next build OK (/api/admin/export/inscripciones registrada).

NO SE TOCARON: los 6 métodos/Cashea y tarjetas móviles, comprobantes/storage Blob, Turnstile,
wizard pasos 1-2, reglamento/liberación, dorsales/categorías/lotización, correos de
aprobación/notificación (paymentBank solo se rellena si existe), auth/rate-limit,
check-cedula, aprobación individual/masiva.

== ANTERIOR (2026-12-22 — PANEL ADMIN: 2 MEJORAS DE USABILIDAD GLOBALES — TABLA ARRIBA / DORSALES COLAPSABLES ABAJO + ENVÍO MASIVO DE CORREOS CON UN SOLO CLIC POR BLOQUES SERVER-SIDE) ==

Pedido del usuario (español original): las dos mejoras de usabilidad del panel admin de
inscripciones deben ser GLOBALES (aplicables a TODOS los eventos en producción y futuros,
sin importar si son de running o ciclismo/MTB), sin dañar nada de lo ya funcionando:
(1) reordenar la vista — tabla de corredores ARRIBA, cajas de «Disposición de los dorsales»
ABAJO (colapsable si es sencillo) con la barra de acciones por lote primero tras los filtros;
(2) envío masivo de correos con UN SOLO CLIC — «Seleccionar los siguientes 50 pendientes de
correo» + «Enviar notificaciones (N)» envía todo de una vez, backend/API en cola o bloques
pequeños con pausa (rate-limit de Resend), indicador de progreso y resumen final claro
(enviados/fallados sin bloquear el resto), plantilla según la disciplina del evento.
Guardar en Git y actualizar PROYECTO-ESTADO.md / SESSION-RESUME.md.

IMPLEMENTACIÓN:
- Layout (src/app/admin/(protected)/inscripciones/page.tsx): filtros → barra de acciones por
  lote (al seleccionar) → progreso/resumen del envío → TABLA → «Disposición de los dorsales»
  al FINAL y COLAPSABLE (cerrada por defecto; encabezado clicable con chevron + badge
  «N tramos»; expande con el contenido intacto: tramos por categoría, modalidad, caja y
  ocupación real). Global para todos los eventos.
- Envío 1 clic: sin window.confirm — «Enviar notificaciones (N)» manda todas; NUEVA API
  POST /api/admin/registrations/notificar-bulk (máx. 5 ids, pausa 0,9 s entre envíos,
  dedup de ids, un fallo no detiene el bloque, maxDuration=60); lógica por fila EXTRAÍDA a
  src/lib/notificar-registro.ts compartida por /notificar y /notificar-bulk (estado por fila
  ENVIADO/ERROR/SIN_CORREO, anti reenvío alreadySent, activación de cuentas sin contraseña);
  cliente nuevo sendNotificationBatchBlocks (bloques de 5, progreso por fila, Cancelar entre
  bloques) → indicador «Enviando correos… X/N · bloques de 5 · pausa 0,9 s» + RESUMEN FINAL
  PERSISTENTE (enviados · ya enviados omitidos · fallados con nombre+motivo por fila y consejo
  de reenvío, cerrable con X); importador masivo migrado al mismo motor.
- Plantilla POR DISCIPLINA (src/lib/email.ts): ImportNotificationEmailData.eventSportType
  (leído de Event.sportType en el helper) — ciclismo/MTB (esSportCiclismo: cycling/mtb/
  ciclismo/mtb-ruta) → guía MTB del chip (chip-guia-mtb.jpg del dominio real) + devolución
  obligatoria + $50.00 USD por daño/modificación del PVC (marcado extraído a
  chipGuiaCiclismoHTML(), byte-idéntico al correo de aprobación); running y demás → plantilla
  histórica SIN sección ciclística.

VERIFICACIÓN (todo verde):
- Unitarios nuevos scripts/test_correos_bulk_usabilidad.ts 72/72 OK (plantilla por disciplina
  en 9 sportTypes + cliente de bloques con fetch simulado: 5/5/2, fallo mixto, bloque 500 sin
  detener la cola, cancelación entre bloques).
- E2E contra next start real: e2e_notificar_bulk.py 24/24 (suite nueva), e2e_importador_masivo
  83/83, e2e_eliminacion_lotes 41/41, e2e_metodos_pago 19/19, e2e_check_cedula 18/18,
  e2e_dupla_correos 9/9; test_email_siteurl TODO OK, test_cronometraje_ciclismo 48/48,
  test_reglamento_liberacion_ciclismo TODO OK, test_pdfs_vbr TODO OK.
- tsc 14 preexistentes (0 nuevos) · next build OK (notificar + notificar-bulk registradas).
- Visual en navegador real (Chrome + sesión admin, seed scripts/seed_panel_visual.py): tabla
  arriba, mapa colapsado abajo («2 tramos», aria-expanded=false), expande con 200–249/Caja 5/
  «2 asignados · 0 reservados · 48 libres», barra de acciones ARRIBA de la tabla, envío 1 clic
  sin diálogo → progreso + Cancelar → resumen con detalle por fila y tabla refrescada; BD local
  restaurada al estado commiteado (0 residuales).

NO SE TOCARON: flujo de pago y 6 métodos/Cashea, comprobantes/storage Blob, Turnstile, wizard
público, reglamento/liberación, dorsales/categorías, auth/rate-limit, check-cedula, aprobación
individual/masiva (notify:false intacto).

== ANTERIOR (2026-12-22 — REGLAMENTO Y LIBERACIÓN DE RESPONSABILIDAD CICLISMO/MTB: ARTÍCULO 13 DE SEGURIDAD + CLÁUSULAS POR DISCIPLINA; SOLO RAMA CICLISMO) ==
== ANTERIOR (2026-12-22 — REGLAMENTO Y LIBERACIÓN DE RESPONSABILIDAD CICLISMO/MTB: ARTÍCULO 13 DE SEGURIDAD + CLÁUSULAS POR DISCIPLINA; SOLO RAMA CICLISMO) ==

Pedido del usuario (español original): aplicar la adaptación del reglamento y la liberación de
responsabilidad para Ciclismo / MTB únicamente sobre la rama/flujo de ciclismo, SIN modificar ni
dañar nada de lo ya funcionando en producción (running, formularios, validaciones de cédula,
pagos, correos, lotes ni almacenamiento en Blob). Antes del push: verificar que las pruebas de
regresión de running, pagos y duplicados sigan en verde; commit atómico, git pull --rebase
origin main, git push origin main y actualizar PROYECTO-ESTADO.md / SESSION-RESUME.md.

IMPLEMENTACIÓN:
- src/lib/reglamento.ts (fuente única: página pública + PDF + snapshot del wizard): NUEVO
  ARTÍCULO 13 — SOLO CICLISMO/DMTB (ES+EN) «SEGURIDAD, EQUIPO OBLIGATORIO Y CONDUCTA EN RUTA»:
  CASCO OBLIGATORIO (certificado y abrochado TODA la competencia; sin casco no se larga y en el
  recorrido es descalificación inmediata) · BICICLETA EN BUEN ESTADO (responsabilidad del
  participante: adecuada a la modalidad MTB/ruta/gravel, frenos/llantas/dirección/transmisión
  revisados; la Organización puede retirar de la salida bicicletas inseguras) · EQUIPO OBLIGATORIO
  (tapones/bar-ends en MTB, número de manubrio visible y chip según Artículo 7, prohibidos
  audífonos y teléfono en la mano) · CONDUCTA EN RUTA (en línea sin zigzag ni bloqueo, adelantamiento
  seguro, ceder el paso, NUNCA agarrarse de vehículos ni recibir empuje, respetar señalización/
  voluntarios/comisarios/autoridades, precaución en descensos y zonas técnicas, normas de tránsito
  en tramos abiertos, prohibida asistencia externa fuera de los puntos oficiales salvo emergencias)
  · SANCIONES (retiro/descalificación + informe a la Federación Venezolana de Ciclismo, Art. 9).
  Ciclismo pasa a 13 artículos; RUNNING conserva EXACTAMENTE sus 12 (REGLAMENTO_TOTAL_ARTICULOS=12
  + REGLAMENTO_TOTAL_ARTICULOS_CICLISMO=13). Artículos 6/8/10 con VARIANTES por disciplina:
  ciclismo «número de manubrio (dorsal)» / «ceder el chip a otro ciclista» / «REINGRESO POR META
  PARA BUSCAR A OTRO CICLISTA» (frase histórica «quien cruzó, cruzó» conservada); running VERBATIM
  («corredor», «dorsal»).
- src/lib/waiver.ts (página /eventos/[slug]/liberacion + PDF /api/events/[slug]/liberacion/pdf +
  enlaces del correo de aprobación; los 2 llamadores ya pasaban disciplina):
  COMPACTO — ciclismo: línea «Disciplina: Ciclismo (MTB/Ruta)» + 7 cláusulas (nueva «2. Casco y
  bicicleta»; riesgos de ciclismo/MTB en la 3 — colisiones/fallas mecánicas/terreno; «6. No
  transferibilidad y chip» con devolución del chip en la meta y $50.00 USD por daño/modificación
  del PVC — coherente con el Art. 7; destreza técnica en la 1) · running: sus 6 cláusulas
  históricas BYTE-IDÉNTICAS a HEAD (comparado programáticamente contra git show HEAD:src/lib/waiver.ts).
  LARGO — ciclismo: «la Competencia» (sin «la Carrera»), cláusula 6 «CASCO, BICICLETA Y RODADA»,
  riesgos ciclísticos en la 7, cláusula 10 «NO TRANSFERIBILIDAD Y CHIP» con $50 USD, 10 cláusulas ·
  running: texto histórico íntegro (9 cláusulas, «la Carrera», sin casco).
- src/components/LiabilityWaiver.tsx: espejo con prop opcional disciplina (default = texto
  histórico sin cambios; componente sin llamadores, solo consistencia legal).
- src/components/registration/RegistrationWizard.tsx (Paso 3, SOLO rama ciclismo): descripción del
  check de Liberación añade riesgos de rodada + casco/bicicleta; la del Reglamento dice «sus 13
  artículos (incluido el Artículo 13 de casco, equipo obligatorio y conducta en ruta)»; el texto de
  running quedó idéntico al anterior.
- scripts/test_pdfs_vbr.ts: aserción de artículos ciclismo 12→13 + 4 expectativas obsoletas del
  compacto (que YA fallaban en HEAD antes de esta tarea) realineadas al texto actual.

VERIFICACIÓN: scripts/test_reglamento_liberacion_ciclismo.ts TODOS OK (Art. 13 ES/EN, Art. 6/8/10
por disciplina, running 12 artículos sin vocabulario ciclismo y con cláusulas históricas, doc 13
vs 12, compacto/largo ciclismo, running verbatim) · test_cronometraje_ciclismo.ts 48/48 (Art. 7
de la Tarea D intacto) · test_pdfs_vbr.ts TODO OK · test-rediseno-reglamento.ts OK ·
test-waiver-pdf.ts OK · test_email_siteurl.ts TODO OK · E2E contra `next start` real:
reglamento_aceptacion (running) TODO OK (400 sin aceptación / 201 con aceptación + snapshot
sha256 8490 chars), metodos_pago 19/19 TODO OK, check_cedula 18/18 OK (0 residuos) · tsc 14
preexistentes (0 nuevos) · next build OK · backup backup/pre-reglamento-ciclismo-* con estado
previo + diff. NO SE TOCARON: pagos/Cashea, comprobantes/Blob, Turnstile, dorsales, categorías,
panel admin, auth/rate-limit, check-cedula, correos (solo el contenido disciplinario de los
documentos que enlazan).

MAPEO POR DISCIPLINA (fix 6033da9): el flujo ciclismo solo disparaba con sportType="cycling"
exacto, pero el panel ofrece MTB ("mtb") y Ciclismo ("ciclismo") — nuevo esSportCiclismo() en
reglamento.ts con el mismo criterio que clubesParaDisciplina (ciclismo/mtb/mtb-ruta/cycling),
adoptado por disciplinaOf, disciplinaLabel (waiver-doc), el gate del correo (mtb/ciclismo → guía
MTB + devolución/$50) y los textos del wizard; running/trail/atletismo/triatlon/multi/vacío
siguen siendo RUNNING (histórico intacto). NOTA DE DATOS PRODUCCIÓN: el evento real DIVINA
PASTORA tiene sportType=running correcto (distancias CARRERA 10K + CAMINATA 5K) — el flujo
ciclismo/Artículo 13 aplica cuando el organizador configure un evento MTB/Ciclismo.

FIX COLATERAL (33b973b, bug PREEXISTENTE hallado al verificar): los params de PÁGINAS en Next 16
viajan SIN decodificar (%20 literal) mientras los API handlers sí llegan decodificados — la
página /eventos/{slug}/liberacion decía «Evento no encontrado» para slugs con espacio (San
Sebastián) aunque los API resolvieran. Fallback decodeURIComponent en liberacion/page.tsx y en
loadWaiverContext (waiver-doc.ts; repara también el PDF firmado); sin cambio para slugs sin
espacio. Verificación solo-lectura en producción 19/19 TODO OK con
scripts/verify_produccion_ciclismo_legal.py (running 12 artículos verbatim + liberación histórica
+ bundle con textos ciclísticos del wizard; sin crear ni tocar datos).

== ANTERIOR (2026-12-22 — INSTRUCCIONES DE CRONOMETRAJE CICLISMO/MTB: DEVOLUCIÓN OBLIGATORIA + PENALIZACIÓN $50 POR DAÑO/MODIFICACIÓN DEL PVC) ==

Pedido del usuario (español original): actualizar las instrucciones de cronometraje para eventos de
ciclismo/MTB (en la web y en el correo de confirmación) con la guía oficial «Cómo colocar tu chip y
número» (chip RFID en la PARTE TRASERA del número de manubrio; 1. UBICACIÓN CORRECTA con tirrajes;
2. ¡CUIDA TU CHIP! — nunca doblar/enrollar/arrugar, nunca perforar/recortar, nunca retirar, cables
por detrás; 3. COMPROBACIÓN — visible, plano y hacia adelante) y AGREGAR la cláusula «⚠️ DEVOLUCIÓN
OBLIGATORIA Y PENALIZACIÓN ($50 USD)»: chips propiedad de Venezuela Bike and Run, DEBEN devolverse
al finalizar la competencia en la zona de meta, estrictamente prohibido modificar/cortar/picar/
perforar/despegar el PVC, extravío/daño/corte/modificación del PVC o del chip → $50.00 USD de
reposición. Guardar todo en Git y actualizar los docs sin dañar lo que funciona.

IMPLEMENTACIÓN:
- src/lib/reglamento.ts (fuente única del reglamento: página pública del evento + PDF oficial +
  snapshot que el wizard hace aceptar): el Artículo 7 ahora es POR DISCIPLINA — con
  sportType="cycling" la colocación es la guía MTB completa (5 párrafos ES, 5 EN: RFID tras el
  número de manubrio, UBICACIÓN CORRECTA, ¡CUIDA TU CHIP!, COMPROBACIÓN con la frase histórica de
  responsabilidad exclusiva conservada, DEVOLUCIÓN OBLIGATORIA Y PENALIZACIÓN $50 USD) que
  COMPLEMENTA la garantía histórica cédula/depósito 50 $ del mismo artículo (intacta); RUNNING
  conserva VERBATIM su cláusula (empeine/trenzas) y no recibe texto de ciclismo.
- src/lib/email.ts: ApprovalEmailData.eventSportType nuevo; generateApprovalHTML elige la guía del
  chip por disciplina: cycling → sección roja «Instrucciones importantes de cronometraje
  (Ciclismo)» con los 3 puntos numerados + imagen public/chip-guia-mtb.jpg (poster oficial,
  servida del dominio que aprobó vía siteUrl) + caja roja de borde fuerte «⚠️ Devolución
  obligatoria y penalización ($50 USD)» (propiedad/devolución en meta; prohibido tocar el PVC;
  $50.00 USD resaltado); running/triathlon/sin sportType → guía clásica (empeine/trenzas +
  chip-guia.jpg) VERBATIM, cero cambio visual para los eventos running existentes.
- 3 puertas de aprobación pasan eventSportType (leído de Event.sportType en BD):
  /api/admin/registrations/[id] (PATCH individual) · /quick (inscripción rápida) · /bulk (masiva).

VERIFICACIÓN: scripts/test_cronometraje_ciclismo.ts 48/48 (bun; reglamento ciclismo ES/EN,
running verbatim sin texto MTB, documento completo, correo cycling/running/triathlon,
disciplina en mayúsculas, disciplinaOf) · regresión test_email_siteurl.ts TODO OK (enlaces, PDF,
fallback intactos) · E2E contra `next start` real 14/14: /api/events/{slug}/reglamento de un
evento ciclismo temporal contiene las cláusulas nuevas y el running las NIEGA, PDF 200 (236KB),
chip-guia-mtb.jpg 200 image/jpeg (evento temporal borrado tras el test) · tsc 14 preexistentes
(0 en archivos tocados) · next build OK · vista previa del correo ciclismo renderizada y revisada
(scripts/preview_correo_aprobacion.ts → download/preview_correo_aprobacion_ciclismo.html).

CONTEXTO 2026-12-19/21 (ya en producción y sin tocar): correos de dupla con recibo individual por
integrante + organizador con montos reales + reintentos Resend (commit 1253654) · 3 mejoras
globales del wizard d02a4ec («1. Datos bancarios del evento» vs «2. Selecciona cómo pagaste»,
DECLARACIÓN DE ACEPTACIÓN en el recibo, check-cedula con bloqueo temprano) verificadas 18/18 en
producción · storage de comprobantes modo=blob (607d645) · bun.lock sincronizado (dae3105).

PENDIENTE: decisión de activar Cashea en San Sebastián / La Ruta de la Campaña + datos de cuenta
Cashea por evento (PUT parcial listo en /api/admin/events/[id]) · dominio del remitente verificado
en Resend para FROM_EMAIL · usuario debe revocar el PAT entregado por chat y rotar ADMIN_PASSWORD.

== ANTERIOR (2026-12-21 — CORREOS DE DUPLA: RECIBO INDIVIDUAL POR INTEGRANTE + ORGANIZADOR CON MONTOS REALES + REINTENTOS RESEND) ==

Pedido del usuario (español original): en /api/register-dupla y en los correos de confirmación de
Dupla (Mixta y Familiar): (1) correo individual para CADA integrante con el MONTO INDIVIDUAL exacto
de lo que eligió ese corredor (kit/maillot propio) + tasa BCV + conversión a Bs, y debajo la nota
«Este recibo corresponde a tu inscripción individual dentro de la dupla. Total pagado por la dupla:
$XX.XX USD (Bs. XX)»; (2) copia para el organizador con la tabla de ambos integrantes indicando
opción/kit y monto individual de cada uno en su fila, y al pie el Total declarado (suma real de
ambos montos, NO 2×); (3) los 3 envíos (integrante 1, integrante 2 y organizador) independientes y
tolerantes a fallos/rate-limit. Guardar todo en Git y no dañar nada.

IMPLEMENTACIÓN:
- src/lib/email.ts: EmailRegistrationData.duplaContext { totalDupla, totalDuplaBs, currency } +
  kitNote → caja azul «Este recibo corresponde a tu inscripción individual dentro de la dupla» +
  fila «OPCIÓN DE KIT»; OrganizerNotificationData.isDupla + participant.kitLabel → columnas
  «Kit / Talla» y «Monto» por fila + «Tipo: Inscripción en DUPLA» + Total declarado con aclaración
  «suma real… no es el doble»; cashea etiquetado «Cashea (cuotas)»; export de
  generatePreRegistrationHTML/generateOrganizerHTML SOLO para tests (patrón generateApprovalHTML).
- register-dupla/route.ts: validación de emails (integrante 1 válido → recibo; integrante 2 solo
  si válido Y distinto; mismo buzón → 1 solo recibo con log); kitLabelDe() (maillot/franela ×
  OPTIONAL con precio/INCLUDED/NONE); duplaContext con la suma real de las 2 filas congeladas;
  los 3 after() separados conservados (independientes por diseño).
- Reintentos: enviarConReintentosResend (3 intentos, espera 1s/3s/7s; SOLO transitorios:
  429/rate_limit_exceeded, 5xx, fetch/ECONNRESET/timeout; NO reintenta validación/API key/cuota)
  dentro de sendPreRegistrationEmail + sendOrganizerNotificationEmail (beneficia también /register
  y /register-group); jamás lanza.

VERIFICACIÓN: test-correos-dupla.ts 30/30 (unitarios de HTML y reintentos) · test-dupla-ciclo.ts
REPARADO y ampliado 33/33 (scripts/polyfill-next-als.ts para after() fuera del runtime — Next
busca globalThis.AsyncLocalStorage; shim encola correos; reglamentoAccepted que el test viejo no
enviaba; montos individuales 17/10 con kit OPTIONAL $7 y combinado 27; 3 correos con emails
distintos / 2 con email compartido) · e2e_dupla_correos.py 11/11 contra `next start` real (201,
montos, respuesta <6s, correo inválido no rompe, logs confirman after() independientes) ·
e2e_metodos_pago 18 funcionales OK (1 FAIL de higiene por residuos de suites interrumpidas —
limpiados con scripts/limpiar-residuos-test.ts; BD local 0 residuos) · tsc 13 preexistentes (0
nuevos) · next build OK · seed-dupla-correos.ts (—limpiar).

CONTEXTO 2026-12-20/21 (ya en producción): storage Blob verificado modo=blob en los 3 eventos,
BD 0 base64, aislamiento de borrado (607d645, scripts/verify_blob_produccion.py) · 3 MEJORAS
GLOBALES del wizard (d02a4ec): «1. Datos bancarios del evento (Realiza tu pago aquí)» bloque
informativo crema vs «2. Selecciona cómo pagaste…» interactivo (borde en la opción elegida, cuenta
resaltada «Tu método»), DECLARACIÓN DE ACEPTACIÓN en el recibo final (sello+documento+fecha/hora
del createdAt del servidor), validación temprana de cédula duplicada via POST /api/events/[slug]/
check-cedula (comparación normalizada compartida src/lib/cedula.ts; wizard consulta onBlur/debounce
y BLOQUEA el avance) — 18/18 en producción con scripts/verify_produccion_mejoras.py · bun.lock
sincronizado con @vercel/blob@3.0.0 (dae3105).

PENDIENTE: decisión de activar Cashea en San Sebastián / La Ruta de la Campaña + datos de cuenta
Cashea por evento (PUT parcial listo en /api/admin/events/[id]) · dominio del remitente verificado
en Resend para FROM_EMAIL · usuario debe revocar el PAT entregado por chat y rotar ADMIN_PASSWORD.

== ANTERIOR (2026-12-04 — CATEGORÍA DISCAPACIDAD POR DISTANCIA, Task B) ==

Pedido: categoría Discapacidad (personas con discapacidad) activable por distancia desde el admin,
casilla en el formulario público, identificable en inscritos y conservando la edad/fecha de
nacimiento reales (depende de las reglas de aislamiento por pestaña y de UNA categoría por corredor
de Task A, ya implementadas).

IMPLEMENTACIÓN (3 columnas nuevas vía DDL idempotente en db.ts, sin db push):
- EventDistance.discapacidadEnabled (toggle por pestaña) · Category.isDiscapacidad (fila Discapacidad)
  · Registration.discapacidad (marcador explícito en la inscripción).
- src/lib/discapacidad.ts (helpers puros): splitByDiscapacidad, pickDiscapacidadCategory (género
  exacto > Mixto), poolForRunner (sin declarar → excluye Discapacidad), canRegisterDiscapacidad,
  discapacidadRejectionMessage, defaultDiscapacidadRow, DISCAPACIDAD_LABEL.
- Admin (EventFormPage): checkbox "Categoría Discapacidad en esta distancia" por pestaña +
  withGuaranteedDiscapacidadRows (garantiza la fila al cargar/activar/aplicar presets y plantillas),
  chip en la pestaña, insignia en la tabla; payload discapacidadEnabled / isDiscapacidad.
- Wizard (RegistrationWizard): casilla "Persona con discapacidad" solo si la distancia elegida la
  tiene; poolForRunner; tarjeta con edad real; payload discapacidad; reset al cambiar de distancia.
- API: /categories expone flags; /register valida y resuelve la categoría Discapacidad de la pestaña
  (fila borrada → marcada sin bloquear); register-group y quick marcan el flag; admin /distances y
  /categories/bulk persisten flags y los conservan si un cliente viejo no los envía; lista admin
  devuelve discapacidad; export Excel con columna "Discapacidad".
- Fix colateral: registro grupal repartía la misma paymentRef a todas las fichas (chocaba con el
  índice único eventId+paymentRef) → sufijo -1, -2… por participante.

VERIFICACIÓN: bun scripts/test-discapacidad.ts 59/59 (correr con bun, no tsx: exceljs) + regresión
(category-sync 20/20, bib-lots 21/21, bib-blocks 29/29, free-distances 24/24, legacy 12/12,
password-reset 41/41) + bun run build OK + tsc 9 errores preexistentes (0 nuevos) + navegador real.

PENDIENTE CONOCIDO: el envío real de correos con Resend requiere que el dominio del remitente
esté verificado en Resend (FROM_EMAIL). Ver sección de Task C.

== ANTERIOR (2026-12-04 — RECUPERACIÓN DE CONTRASEÑA "¿OLVIDASTE TU CONTRASEÑA?", Task C) ==

Pedido del usuario (español original): implementar el flujo de recuperación de contraseña en la
pantalla de inicio de sesión para los usuarios registrados en la base de datos: (1) enlace
"¿Olvidaste tu contraseña?" en el login → formulario de correo; (2) token seguro con expiración
de 1 hora guardado en Turso, sin revelar si el correo existe, y envío del enlace con Resend
(RESEND_API_KEY); si la key no está configurada, mensaje claro de "envío en configuración" y
permitir que un administrador restablezca o asigne clave temporal desde el panel de usuarios;
(3) pantalla de nueva contraseña: validar token, ingresar y confirmar, guardar cifrada (hash) en
Turso e invalidar el token usado; (4) mantener el acceso administrativo SEPARADO (ADMIN_PASSWORD)
sin exponerlo en el flujo público.

IMPLEMENTACIÓN:
- Schema: modelo `PasswordResetToken` (userId FK→User CASCADE, tokenHash @unique, expiresAt,
  usedAt) + DDL idempotente en db.ts (CREATE TABLE IF NOT EXISTS + índices; db push NO usado —
  protege mtbProfile). En la BD SOLO se guarda el hash SHA-256 del token: el crudo (32 bytes
  base64url) vive únicamente en el enlace del correo.
- src/lib/password-reset.ts: generateResetToken / hashResetToken / resetTokenExpiry (1 h) /
  generateTemporaryPassword (8 chars legibles sin 0/O/1/I).
- API pública: POST /api/auth/recuperar-contrasena (anti-abuso 5/15 min; invalida tokens previos
  sin usar; envía email con enlace {origin}/restablecer-contrasena?token=…; RESPUESTA IDÉNTICA
  exista o no el correo — el texto cambia SOLO según RESEND_API_KEY) y POST
  /api/auth/restablecer-contrasena (10/15 min; genérico si inválido/expirado/usado; mínimo 6
  chars igual que el registro; scrypt hashPassword; usedAt + invalida los demás pendientes).
- src/lib/email.ts: sendPasswordResetEmail (HTML branding VBR, botón + enlace copiable, aviso
  "no solicitaste este cambio"; patrón de degradación: sin RESEND_API_KEY no lanza).
- Páginas públicas: /olvidar-contrasena (email → mensaje verde) y /restablecer-contrasena?token=
  (sin token → "Enlace incompleto"; con token → nueva + confirmación → éxito + "Ir a iniciar
  sesión"); enlace "¿Olvidaste tu contraseña?" añadido en iniciar-sesion.
- Panel admin NUEVO: /admin/usuarios (tabla con búsqueda por correo/nombre, cédula Runner
  vinculada, badge rol, fecha) + API /api/admin/users (GET, requireAuth, nunca expone
  passwordHash) + PATCH /api/admin/users/[id] (clave escrita por el admin o temporal generada,
  se muestra UNA sola vez con botón copiar; invalida tokens pendientes). Sidebar: "Usuarios"
  (icono Users) tras Inscripciones. El admin (ADMIN_PASSWORD) sigue 100% separado del flujo
  público.

VERIFICACIÓN: 41/41 E2E nuevos (scripts/test-password-reset.ts contra handlers reales: roundtrip
hash/expiry, anti-enumeración byte a byte, re-solicitud invalida, usado/expirado/falsificado →
400 genérico, corta → 400, scrypt valida nueva y rechaza vieja, admin 401/temporal/manual/404,
cascade) · regresión verde (category-sync 20/20, bib-lots 21/21, bib-blocks 29/29,
free-distances 24/24, legacy 12/12) · build OK · 9 errores tsc TODOS preexistentes (0 nuevos) ·
navegador real 4 fases (solicitud → mensaje "envío en configuración", reset sin token → Enlace
incompleto, token válido → Contraseña actualizada, login con la nueva → /mi-perfil).
⚠️ Nota sandbox: los scripts tsx y el servidor local pueden apuntar a DB distintas
(DATABASE_URL global file:/home/z/my-project/db/custom.db vs /tmp/vzlabike.db en producción sin
env) — para E2E HTTP local arranca el servidor con DATABASE_URL apuntando al MISMO archivo que
ven los scripts; en producción Vercel es Turso (libsql://) y no aplica.

== ANTERIOR (2026-12-03 noche II — DISTANCIAS LIBRES + FIX VISUAL DORSALES, commit b55673a) ==

El usuario pidió 4 refinamientos sobre el módulo de distancias/categorías (admin + formulario
público): (1) DISTANCIAS LIBRES — poder escribir y agregar CUALQUIER distancia ("1 Milla",
"2K", "3K", "6K", "10K", "21K", la que escriba) sin lista cerrada ni nombres predefinidos, cada
una con su pestaña/bloque independiente; (2) categorías y plantillas (cada 5/10 años) aisladas
POR DISTANCIA — nunca en bloque común, y género (Masculino/Femenino/Mixto) cambiable con un clic
en la fila sin borrar; (3) corregir el bloque visual de dorsales/cajas (espacio vacío + texto
aplastado a la derecha) unificando tamaño de caja (100/150/otro) + "Empezar en" con asignación
limpia sin partir cajas; (4) en el formulario público el corredor elige distancia (pestañas/
selector claro) y al ingresar fecha de nacimiento + género el sistema calcula la edad y le asigna
ÚNICAMENTE la categoría que corresponde a esa distancia y rango de edad.

DIAGNÓSTICO: la sesión anterior (c4499d1) ya dejó pestañas por distancia, género en línea y
bloques alineados a caja. Lo que faltaba: el km competitivo era OBLIGATORIO y estaba limitado
1–42 (bloqueaba "1 Milla" sin km y ultras >42K) — la "lista cerrada" percibida; y el panel
unificado de dorsales tenía el párrafo descriptivo en la MISMA fila flex de los controles
(lg:max-w-sm) → texto aplastado a la derecha con espacio vacío.

FIX (commit b55673a — src/lib/distances.ts + legacy-distances.ts + EventFormPage):
- DISTANCIAS LIBRES: normalizeDistanceKm acepta cualquier valor positivo (cota anti-typo 999,
  2 decimales, ej. 1.61 = 1 Milla; 50K/100K ok); el km es OPCIONAL en TODAS las pestañas —
  validateDistancesPayload ya NO exige km en competitivas (la etiqueta es lo que ve el público).
  kmFromLabel del parseo legacy sin tope 42. Se retiraron MIN/MAX_DISTANCE_KM.
- EventFormPage: validación cliente alineada; intro "Distancias libres — escribe cualquier
  nombre"; placeholder 'Ej: "21K", "1 Milla", "2K"'; campo km "— opcional" con hint; toast del
  generador nombra la pestaña activa; pista visible "las plantillas y los botones Generar SOLO
  llenan la pestaña seleccionada arriba".
- FIX VISUAL panel "Dorsales y Cajas": reestructurado en 2 filas (controles arriba: select
  100/150/otro + Empezar en + botón; explicación debajo a TODO el ancho) — medido en navegador:
  paraWidth 812/846 y paraBelowControls true. Lógica de bloques limpios intacta.
- (2) y (4) quedaron cubiertos por c4499d1 + verificación E2E en navegador real: admin muestra
  pestañas "Estás editando las categorías de: 1 Milla (1) · 2K (1) · 50K Ultra (2) · General (0)";
  wizard público (tras el gate de sesión de atleta) muestra tarjetas por distancia con USD+Bs y
  asigna UNA categoría: born 1995-06-15 + Masculino + 50K Ultra → "ELITE 18-39" bloqueada.

VERIFICACIÓN: 24/24 unitarios nuevos (scripts/test-free-distances.ts) · 21/21 E2E HTTP nuevo
(scripts/smoke-free-distances-e2e.ts: pestañas libres con "1 Milla" km null y 50K >42 guardadas,
categorías bulk por distanceId sin fuga entre pestañas, wizard asigna única por edad×género,
15 años fuera de rango → null, género PUT M→F en línea, idempotencia) · regresión verde:
bib-lots 21/21 + bib-blocks 29/29 + legacy-migration 12/12 + window 16/16 + smoke-legacy 11/11 ·
build OK · tsc 9 errores TODOS preexistentes (0 en archivos tocados) · verificación VISUAL con
navegador real (admin + wizard público, capturas en scripts/shots/). Push b55673a → Vercel.
⚠️ PENDIENTE DEL USUARIO: revocar tokens anteriores en GitHub; opcionales en Vercel:
CRON_SECRET, AUTH_SECRET, RESEND_API_KEY.

== ANTERIOR (2026-12-03 noche — 4 FALLOS FIX: DISTANCIAS LEGACY + GÉNERO EN LÍNEA + DORSALES/CAJAS UNIFICADOS) ==

El usuario reportó 4 fallos sobre MMISS (Media Maratón Internacional de San Sebastián):
(1) el formulario público no muestra selector de distancia (6K/10K/21K) ni filtra categorías por
edad/género; (2) el admin no tiene pestañas por distancia; (3) el género de la tabla de categorías
debe poder cambiarse con UN CLIC en la fila; (4) unificar "Tamaño de caja de entrega" y "Dorsales
por categoría" con "Empezar en" en bloques limpios (100 → 1–99, 100–199… y 150) sin partir cajas.

DIAGNÓSTICO (producción real): MMISS es un evento LEGACY — guarda las distancias como TEXTO
(`distance: "6K, 10K, 21K"`) y tiene CERO filas EventDistance (`distances: []` en ambas APIs).
El selector público y las pestañas admin solo aparecen con pestañas; el wizard YA filtra/asigna
categoría por edad×género. Fallos 1 y 2 = MISMA causa raíz (datos, no código). Además "LIBRE
FEMENINO" tiene gender "" (legacy). Fallo 3: el género era un Badge de solo lectura. Fallo 4:
coexistían 2 controles y el botón "Auto-calcular lotes" generaba bloques que CRUZAN bordes de caja.

FIX (src/lib/legacy-distances.ts NUEVO + bib-lots.ts + EventFormPage/EventEditPage + 3 puertas):
- ensureLegacyDistanceTabs(eventId): migración automática IDEMPOTENTE — si 0 pestañas y el texto
  tiene 2+ etiquetas (coma / ";" / "/" / " y ", dedupe, máx. 12), crea pestañas reales (km parseado,
  precio/moneda heredados, cupo propio 0, activas) en transacción con re-chequeo. Categorías
  generales intactas (respaldo de cada pestaña). Eventos de UNA distancia ("18K" LA RUTA) sin tocar.
  Invocada desde GET /api/events/[slug], GET /api/events/[slug]/categories y admin/eventos/[id]/editar.
- Género editable con un clic (Select Masculino/Femenino/Mixto estilo badge en la fila; el gender
  vacío legacy se muestra como MIXTO al cargar el editor).
- Panel UNIFICADO "Dorsales y Cajas — tamaño de bloque" (Cajas de 100 / Cajas de 150 / Otro) +
  "Empezar en" + "Asignar automáticamente (bloques limpios)" — computeBoxAlignedBlocks() alinea
  cada bloque a caja (mismo criterio que bibBoxLabel del servidor): cada categoría vive en UNA
  caja, la columna "Caja kit" muestra una sola caja. Se retiraron los 2 paneles viejos y
  "Auto-calcular lotes". Persistencia instantánea (reorder/lots) intacta.

VERIFICACIÓN: 29/29 unitarios nuevos (test-bib-blocks.ts: alineación + propiedad "ningún bloque
cruza caja" contra bibBoxLabel + parseo) · 12/12 integración migración (test-legacy-migration.ts,
BD con esquema actual) · 16/16 ventana + 21/21 bib-lots (regresión) · E2E HTTP 11/11
(smoke-legacy-fix.ts: next start producción + evento legacy → 3 pestañas en ambas APIs,
idempotente, categorías generales intactas) · build OK · tsc 9 errores TODOS preexistentes.
Push a main → redeploy Vercel Ready; verificar en producción:
GET /api/events/media-maraton-internacional-de-sansebastian debe traer distances[3] (6K,10K,21K).
⚠️ NOTA ORGANIZADOR: en la tabla de categorías de MMISS, cambiar "LIBRE FEMENINO" a Femenino con
un clic y Guardar (legacy la traía sin género; mientras tanto el wizard la trata como mixta).
⚠️ PENDIENTE DEL USUARIO: revocar los tokens anteriores en GitHub; opcionales en Vercel:
CRON_SECRET, AUTH_SECRET, RESEND_API_KEY.

== ANTERIOR (2026-12-03 tarde — FIX: FOTO DE EVENTOS NO CARGABA EN /eventos) ==

El usuario reportó "NO CARGA LA FOTO DEL EVENTO" con captura de /eventos (cards en degradado,
badge de categoría vacío). Diagnóstico sobre producción real:
- La foto SÍ está en BD (imageUrl 243KB base64; /api/events/[slug]/image → 200 image/jpeg).
- La lista /api/events es liviana a propósito (2.3MB → ~50KB) y NO envía base64: marca hasImage=1
  para que las tarjetas pidan /api/events/[slug]/image?v=updatedAt — mecanismo que SOLO la portada
  (EventCard + EventsSection) había implementado. La página /eventos usa su PROPIO EventListCard,
  que solo pintaba base64 inline → degradado SIEMPRE.
- Además el badge de categoría salía VACÍO (el modelo Event no tiene columna `category`, solo
  sportType) y hasImage contaba cualquier valor no vacío (imageUrl históricos basura → <img> rota).

FIX (commit a04527c, 4 archivos, sin cambios de esquema ni API):
- /eventos EventListCard ahora usa el mismo mecanismo de la portada (inline → endpoint dedicado
  con versión para invalidar caché → degradado).
- Helper compartido sportTypeToCategory() (running/trail→Carrera, mtb/cycling→MTB,
  triathlon→Triatlón, virtual→Virtual) en EventCard.tsx, usado por /eventos y la portada.
- hasImage exige LIKE 'data:%' (coherente con el endpoint; evita <img> rotas).
- Verificado en navegador real (build producción local + imagen inyectada): /eventos pinta la
  foto (2560×1440), badges Carrera/MTB correctos, sin imagen → degradado limpio, portada sin
  regresión. tsc 9 errores TODOS preexistentes. Push a main → redeploy Vercel.
- ⚠️ PENDIENTE DEL USUARIO: revocar los tokens anteriores en GitHub; opcionales en Vercel:
  CRON_SECRET, AUTH_SECRET, RESEND_API_KEY.

== ANTERIOR (2026-12-03 continuación — TOKEN NUEVO + BCV ACTIVADO EN PRODUCCIÓN + FIX after()) ==

El usuario pasó un token GitHub NUEVO para esta sesión (usado SOLO en comandos git, jamás en archivos).
- Verificado: HTTP 200 con permiso push. Repo clonado: main = origin/main = 4768603, working tree
  limpio — la especificación definitiva (distancias/pestañas, BCV, cédula primero, Resend,
  autoprogramación, doc BD) ya estaba implementada y en producción.
- ⚠️ HALLAZGO EN PRODUCCIÓN: /api/bcv-rate devolvía null (tabla BcvRate de Turso VACÍA). Causa raíz:
  el refresh perezoso era fire-and-forget y Vercel serverless CONGELA el proceso al responder → el
  trabajo en segundo plano moría antes de persistir (local no lo sufre; el cron sí es síncrono).
- FIX (único archivo src/lib/bcv.ts): el refresh en segundo plano se registra con `after()` de
  next/server (el runtime lo espera tras responder); try/catch cae al fire-and-forget fuera de
  request scope. Sin cambios de API ni de esquema.
- Verificación: unitarios 16/16 ventana + 21/21 bib-lots; build OK (9 errores tsc todos
  preexistentes, 0 en archivos tocados); BD vacía local → 1ª lectura null, 2ª lectura (14 s)
  USD 932,0864 + EUR 1.012,2924 persistidos; smoke 5 rutas 200 + admin 307.
- ACTIVADO EN PRODUCCIÓN: GET /api/cron/bcv-rates sembró Turso → USD 932,0864 / EUR 1.012,2924
  (fuente oficial ve.dolarapi.com); /api/bcv-rate público ya sirve ambas divisas. El cron diario
  09:30 Caracas toma el relevo; el push de esta sesión redeploya con el fix after().
- ⚠️ PENDIENTE DEL USUARIO: revocar en GitHub los tokens entregados antes en el chat; opcionales
  en Vercel: CRON_SECRET (protege el endpoint del cron), AUTH_SECRET, RESEND_API_KEY (copias por
  correo; sin ella la inscripción NO falla).

== ANTERIOR (2026-12-03 madrugada — TASAS BCV USD/EUR + ORDEN EXACTO DEL FORMULARIO) ==

Punto 4 de la especificación definitiva implementado y verificado E2E (commit en main):
- Moneda base configurable USD/EUR por evento y por pestaña de distancia, con cálculo automático
  a tasa BCV. Tabla nueva `BcvRate` (una fila por divisa) + columnas `currency` en
  Event/EventDistance/Registration — auto-migración idempotente, sin pérdida de datos.
- Actualización DIARIA automática: cron de Vercel (`vercel.json` → /api/cron/bcv-rates, 13:30 UTC
  = 09:30 Caracas; usa CRON_SECRET si está definido) + refresh perezoso al leer (tasa >20 h) +
  botón "Actualizar ahora" del admin. Respaldo MANUAL del admin protegido 48 h.
- Fuentes: ve.dolarapi.com (USD+EUR oficiales) → bcv-api.deno.dev → pydolarve.org; si todas
  fallan se conserva la última tasa y la inscripción NUNCA falla.
- Panel admin: página nueva /admin/tasas-bcv (menú lateral) + tarjeta BCV en el formulario del
  evento + selector de moneda por evento y por pestaña + "≈ Bs. X — usar tasa BCV".
- Formulario público con ORDEN EXACTO: Cédula PRIMERO (sin precargar datos de sesión) → datos
  personales + edad calculada → selector de Modalidad/Distancia con cupos, precio €/$ y ≈ Bs →
  categoría automática cruzando edad×género contra las categorías de ESA distancia.
- Montos SERVER-SIDE al inscribir: el servidor recalcula el total y multiplica por la tasa BCV
  GUARDADA EN BD de la divisa de la pestaña; guarda totalAmount + currency + bcvRate +
  totalAmountBs exactos (verificado: 10 EUR × 1.012,2924 = Bs. 10.122,92; 5 USD × 932,0864 =
  Bs. 4.660,43). El monto del cliente nunca se confía.
- Correos Resend (pre-registro + copia organizador) con monto, Bs y tasa; sin RESEND_API_KEY
  no falla (degradación elegante).
- Pruebas: migración sobre BD existente sin tocar filas; cron + manual + lock 48 h verificados;
  E2E navegador real del flujo completo; 16/16 unitarios ventana + 21/21 bib-lots + build OK.
- ⚠️ Para activar el cron en Vercel: hacer push ya crea el schedule desde vercel.json
  (opcional definir CRON_SECRET). El admin fija tasas a mano en /admin/tasas-bcv si la API
  externa falla un día.

== ANTERIOR (2026-12-02 housekeeping — ROTACIÓN DE TOKEN GITHUB, sin cambios de código) ==

El usuario pasó un token de GitHub NUEVO tras el aviso de exposición en el chat. Verificado vía API:
HTTP 200 con permiso push sobre SEBASMTB/vzlabike-and-run (repo público, rama main). Remote origin
actualizado con el token nuevo + fetch OK (refs refrescadas d9f40d2..dffd3c3): el "ahead 3" era un ref
de rastreo viejo — origin/main real ya era dffd3c3, SIN commits pendientes ni cambios sin commit
(working tree limpio). Push de la documentación validado con el token nuevo.
⚠️ PENDIENTE DEL USUARIO: el token ANTERIOR sigue ACTIVO (HTTP 200) — revocarlo en GitHub → Settings →
Developer settings → Personal access tokens. Regla vigente: jamás escribir tokens en archivos del repo
ni en los docs; usarlos SOLO en el comando git push. El token nuevo también quedó en el chat: idealmente
fine-grained limitado a este repo y rotarlo periódicamente.

== LO ÚLTIMO QUE SE HIZO (2026-12-03 noche — MÓDULO DEFINITIVO DE DISTANCIAS/PESTÁÑAS 1–42 km + RECREATIVA, E2E 49+26+23 VERDES) ==

Especificación definitiva del organizador para el módulo de creación/edición de eventos,
implementada COMPLETA y probada (pendiente push en el momento de este bloque):

1. DATOS (migración aditiva idempotente, sin pérdida): tabla nueva EventDistance (label,
   distanceKm 1–42 NULL si recreativa, isRecreativa, maxParticipants 0=sin límite propio,
   price, priceBs, sortOrder, active) vía CREATE TABLE IF NOT EXISTS + EXPECTED_COLUMNS;
   Category.distanceId (NULL = categoría general clásica); Registration.distanceId +
   distanceLabel (snapshot al inscribirse). Identidad de upsert de categorías ahora incluye
   la pestaña → la MISMA categoría ("Libre M") vive en 21K y 5K sin chocar. Endpoint
   POST /api/admin/events/[id]/distances: upsert por id + borrado PROTEGIDO (distancia con
   inscripciones NO se borra → keptWithRegistrations; sus categorías vuelven a generales).
   Crear evento con pestañas = una transacción. VERIFICADO EN PRÁCTICA: prod local con BD
   /tmp VACÍA migró sola al primer request y todo el E2E corrió ahí; BD local con 9 eventos
   intacta (0 filas tocadas). Entradas nuevas documentadas en BD-MANAGEMENT.md §7.

2. ADMIN (EventFormPage): sección "Distancias del Evento (Pestañas)" con barra de pestañas
   dinámicas (+ Agregar), badges por pestaña (Agotada / N libres / sin límite / inactiva),
   panel por pestaña (nombre, km, Recreativa/Caminata, cupo propio, precio USD/Bs, activa)
   con cupo EN VIVO ("Quedan X de Y (Z tomados)" / "AGOTADA: X/Y cupos tomados"); módulo de
   categorías con chips "Estás editando las categorías de:" (plantillas/generador/especial
   insertan SOLO en la pestaña activa; tabla filtrada; drag&drop y ↑/↓ dentro de la pestaña;
   auto-cálculo y bloques de dorsales por pestaña); columna nueva "Caja kit" en la tabla
   (Caja 1–99 / Cajas 1–99 y 100–199 — mismo criterio que bibBoxLabel al aprobar); dorsales
   flexibles por pestaña sin rangos rígidos, unicidad anti-solape a nivel EVENTO. Sin
   pestañas → modo clásico intacto.

3. PÚBLICO: página del evento con sección "Distancias y Cupos" (tarjetas con precio propio,
   cupos vivos, badge AGOTADA; API pública expone distances con taken/remaining/soldOut sin
   datos sensibles); wizard Paso 2 con "Elige tu distancia" (radio-cards, agotada
   deshabilitada, auto-selección de la primera disponible), categoría asignada SOLO dentro
   de la pestaña elegida, precio desde la pestaña (fallback generales → sintética con el
   precio de la distancia para recreativas sin categorías), recibo con DISTANCIA; server-side
   en register/register-group valida distancia activa + cupo propio (400 "está AGOTADA"),
   desambigua categorías por pestaña, exige distancia si el evento no tiene categorías
   generales; mis-inscripciones expone distanceId/distanceLabel.

PRUEBAS: e2e-distancias-api.sh 49/49 (prod local BD recién migrada), e2e-distancias-ui.sh
26/26 (agent-browser: público AGOTADA, wizard completo con club/pago/waiver + verificación
BD distanceLabel=5K, admin pestañas + Caja kit), regresión e2e-ventana-api.sh 23/23,
build producción OK, TypeScript sin errores nuevos (11 preexistentes). Capturas en
download/distancias-ui-*.png. Scripts E2E guardados en ~/scripts del sandbox (fuera del repo).

== LO ÚLTIMO QUE SE HIZO (2026-12-03 — 3 FUNCIONES OPERATIVAS: DOC BD + COPIA RESEND + AUTOPROGRAMACIÓN, PUSH REALIZADO) ==

El usuario pidió 3 funciones SIN dañar nada: (1) documentar el manejo de BD (Turso/libSQL) verificando
que el flujo sea seguro/idempotente/sin pérdida de datos; (2) copia de cada inscripción al correo del
cliente tipo Gravity Forms vía Resend; (3) autoprogramación del formulario de inscripción con fecha/hora
en America/Caracas, aviso al público y apertura manual del admin. TODO implementado, probado y en main.

1. BD-MANAGEMENT.md (NUEVO, raíz del repo): arquitectura de conexión (Turso → DATABASE_URL → local →
   /tmp efímero), auditoría del mecanismo de auto-migración (CREATE IF NOT EXISTS + PRAGMA → ALTER TABLE
   ADD COLUMN solo faltantes + normalizaciones idempotentes; ADITIVO: nunca DROP/DELETE), checklist para
   agregar campos, reglas de importación (upsert por cédula, referencias únicas, dorsales solo al aprobar)
   y respaldos con Turso CLI (dump/shell/replica) + verificación post-deploy.
2. COPIA AL CLIENTE: campo Event.notificationEmails (correos separados por coma, normalizados y
   deduplicados server-side) + sección verde en el form de crear/editar evento +
   sendOrganizerNotificationEmail() en email.ts (tabla de participantes + resumen del evento; grupos =
   1 correo con todos). SIN RESEND_API_KEY la inscripción NO falla: se salta con log y register → 201
   (probado). notificationEmails JAMÁS se expone en GET /api/events/[slug] (privacidad).
3. AUTOPROGRAMACIÓN: Event.registrationOpensAt/registrationClosesAt (UTC) + registrationForceOpen.
   Helper central src/lib/registration-window.ts (Caracas UTC-4 vía Intl; evaluateRegistrationWindow con
   estados open/before/after + mensajes en hora Venezuela; 16/16 unitarios). Form admin: sección
   "Programación de la inscripción" (apertura/cierre datetime-local hora Venezuela + checkbox forzar) con
   precarga ida y vuelta. Bloqueo server-side en register y register-group: fuera de ventana → 403 con
   mensaje; forceOpen → 201; SIN fechas → siempre abierta (retrocompatibilidad). Público: caja de aviso
   verde/ámbar/roja + botón deshabilitado "Próximamente/Cerradas" (re-evalúa cada 60 s) y gate dedicado
   en /inscribirse (CalendarClock/CalendarX).
4. BUG DETECTADO POR EL E2E Y CORREGIDO: quitar Loader2 del import de InscribirseClient lo dejaba
   usándose en el estado de carga → "Algo salió mal" en el gate; re-agregado y todo verde.
5. PRUEBAS: unitarios 16/16 (tests-window.ts) · API E2E 23/23 (scripts/e2e-ventana-api.sh: creación,
   conversión Caracas⇄UTC, normalización de correos, ocultamiento público, 403 antes/después, 201 con
   forceOpen y sin ventana, regresión LA RUTA, limpieza) · UI E2E 13/13 (scripts/e2e-ventana-ui.sh con
   cookie de sesión inyectada vía `agent-browser cookies set NOMBRE VALOR --domain localhost`; capturas
   ventana-ui-*.png) · build producción OK. Migración verificada en BD local: 4 columnas nuevas creadas
   al primer request con 9 eventos/1 inscripción intactos.

== LO ÚLTIMO QUE SE HIZO (2026-12-02 continuación — VERIFICACIÓN EN PRODUCCIÓN + EDAD "19+", commits 5a96e5f y 654a721, PUSH REALIZADO) ==

Tras ccc96f4 el usuario pidió "continua". Se verificó EN PRODUCCIÓN con teclado real (CDP): ArrowRight
mueve la tabla de categorías lateralmente (scrollLeft 40), ArrowDown vertical (scrollTop 40); tablas
Eventos/Inscripciones con el CSS aplicado — la barra solo aparece si hay desborde (con pocas filas la
tabla cabe, correcto). Barrido de regresión VERDE: 401s de seguridad (reorder/debug/chuckscore/register
sin sesión; setup-db 405 GET), 10 páginas públicas 200, imagen del evento 200 image/jpeg, admin
no-store, teléfono header tel:+58, wizard /inscribirse redirige a /iniciar-sesion (gate atleta activo),
nombre completo de categoría visible. EL ORGANIZADOR YA USÓ LA ASIGNACIÓN AUTOMÁTICA EN PRODUCCIÓN
(lotes de LA RUTA en bloques de 99: 1, 100, 199, 298…). PULIDO: columna Edad de la tabla de categorías
ahora muestra "19+"/"60+" para edad abierta (el generador crea maxAge=999 como sin tope y se leía
"19-999"; primer intento dejó "19-+", formato final maxAge >= 99 → minAge+). Solo presentación: BD y
emparejamiento por edad intactos; páginas públicas solo muestran nombres de categoría. Capturas sandbox:
prod-teclado-tabla.png, prod-inscripciones-scroll.png, prod-bloque-asignacion.png, prod-tabla-scroll-h.png.

== LO ÚLTIMO QUE SE HIZO (2026-12-02 — SCROLL HORIZONTAL REAL + ASIGNACIÓN AUTOMÁTICA DE DORSALES POR BLOQUE, commit ccc96f4, PUSH REALIZADO) ==

El usuario pidió: 1) scroll para mover la tabla de categorías HORIZONTALMENTE, y 2) que al tener la
tabla ordenada como quiera, los dorsales se asignen automáticamente al hacer clic en opciones (ej. del
1 al 99), SIN limitar el rango — opciones de 10, más, o menos, y poder elegir cuántos dorsales por
categoría. Implementado y verificado E2E en local (dev server + navegador real + BD real), PUSH a main.

1. SCROLL HORIZONTAL REAL (causa raíz): la <Table> de shadcn envuelve la tabla en un contenedor interno
   (data-slot="table-container") con SU PROPIO overflow-x-auto — el desplazamiento lateral ocurría ahí
   dentro (sin barra visible .vbr-scroll, sin teclado) y la barra inferior del contenedor exterior nunca
   aparecía. FIX: 1 regla CSS en globals.css (`.vbr-scroll [data-slot="table-container"] { overflow-x:
   visible !important; }`) → la tabla desborda al contenedor .vbr-scroll con barra inferior gruesa
   SIEMPRE visible + foco Tab/clic + flechas/AvPág/RePág/Inicio/Fin. Aplica a las 3 tablas del panel
   (Categorías, Eventos, Inscripciones) automáticamente.
2. ASIGNACIÓN AUTOMÁTICA POR BLOQUE (EventFormPage.tsx, módulo categorías, sirve para crear y editar):
   bloque nuevo sobre la tabla con Select "Dorsales por categoría" (10/25/50/99/100/150/200/500/1000 +
   "Otro (número libre)…" con campo Cantidad exacta SIN límite de rango), "Empezar en" (default 1) y
   botón "Asignar en orden de la tabla" → bloques correlativos EN EL ORDEN ACTUAL de la tabla (fila 1 =
   números más bajos; sin solaparse). Toast con resumen. En EDICIÓN persiste AL INSTANTE; en creación
   se guarda con el evento.
3. ENDPOINT reorder ADITIVO: POST /api/admin/events/[id]/categories/reorder acepta opcionalmente
   `lots: [{id, bibStart, bibEnd}]` — misma transacción del orden, SOLO bibStart/bibEnd por ID propio
   del evento (validados: enteros ≥ 1, bibEnd ≥ bibStart, pertenecen al evento; inválidos ignorados;
   respuesta con lotsUpdated). Llamadas {ids} previas intactas (lotsUpdated: 0). Jamás toca categoryId,
   inscripciones ni dorsales ya asignados.

VERIFICACIÓN: DOM (scrollWidth 1098 > clientWidth 844 en el contenedor con barra; interno overflowX
visible; scroll máx exacto 254 px; columnas Dorsal desde/hasta visibles tras desplazar). UI preset 50 →
16 bloques 1..800 en BD al instante; UI "Otro" 80 → 16 bloques 1..1280. API: {ids,lots} aplica, {ids}
compat, lotes inválidos ignorados, 401 sin auth. Regresión scripts/test-bib-lots.ts 21/21 (motor de
asignación intacto). tsc --noEmit: mismos 8 errores pre-existentes antes/después. Archivos: globals.css,
EventFormPage.tsx, reorder/route.ts, scripts/test-lots-api.sh (nuevo). Capturas: download/
fix-scroll-horizontal-tabla.png y fix-scroll-h-con-dorsales.png (sandbox).

== LO ÚLTIMO QUE SE HIZO (2026-12-01 noche — REVISIÓN DE SEGURIDAD COMPLETA, commit bf41c78, E2E 32/32) ==

El usuario pidió: revisión de seguridad (auth admin/atletas, cookies, rate-limiting, validación de
entradas, exposición de datos sensibles y rutas de debug), corregir sin romper, documentar y pushear.
SE AUDITARON los 46 route handlers, middleware, libs de auth/cookies/rate-limit, cabeceras HTTP y
secretos en el repo. SE CORRIGIERON 11 puntos débiles (5 críticos + 6 altos):

1. C1 EXPORTADOR CHUCKSCORE SIN AUTH (crítico): /api/admin/export/chuckscore descargaba Excel con
   TODO el PII (teléfono, emergencia, grupo sanguíneo) y el eventId es público → requireAuth + SQL
   parametrizado. 2. C2 /api/debug exponía DATABASE_URL/TURSO completos → solo admin + flags booleanos.
   3. C3 /api/setup-db ejecutaba DDL público → requireAuth. 4. C4 TOKENS NO FIRMADOS (crítico): el
   formato era SECRETO.payload — el secreto viajaba dentro del token y el fallback era público en
   GitHub → forja de sesión admin/atleta. AHORA: HMAC-SHA256 payload.firma (src/lib/token-hmac.ts
   nuevo; auth.ts + user-auth.ts en Node; middleware.ts reescrito con WebCrypto async para edge).
   El formato antiguo NO valida → tras el deploy TODOS re-inician sesión (una vez). 5. C5
   /api/setup-db-migration solo miraba presencia de cookie → requireAuth real. 6. A1 /api/runners/
   search (datos médicos, sin caller) → solo admin. 7. A2 /api/runners/lookup devolvía contacto de
   CUALQUIER cédula (secuenciales → scraping) → máscara por sesión: perfil completo SOLO si el
   usuario autenticado tiene ese runner vinculado (auto-completado "yo" intacto: el wizard nace
   pre-cargado desde /api/auth/me); terceros: solo nombres/género/estado/ciudad/equipo/talla;
   rate limit 10/min. 8. A3 login atletas 60/min → 10/min dedicado. 9. A4 registro cuentas → 8/min.
   10. A5 register y register-group SIN sesión server-side → requireUser (wizard siempre tiene
   sesión; register-group no tiene caller). 11. A6 /api/events/[slug]/registrations (legado, sin
   caller) exponía CÉDULA + fecha de nacimiento → campos fuera del select + rate limit.
   Menor: /api/health ya no devuelve dbError crudo.

VERIFICACIÓN: script test-security-e2e.sh (sandbox) — 32/32: 401 en los 5 endpoints críticos sin
sesión, token ANTIGUO forjado rechazado, token manipulado rechazado, login admin+operaciones con
HMAC, debug sin valores de entorno, middleware redirect/permitir, lookup sin sesión sin PII y con
nombres, registro+login atleta → lookup DUEÑO con perfil completo, register 401 sin sesión,
registrations sin cédula/DOB, health sin error crudo, 11º intento de login → 429. tsc --noEmit:
mismos 9 errores pre-existentes antes/después (ninguno introducido). SIN SECRETO en repo (grep
exhaustivo limpio). COOKIES revisadas: httpOnly/sameSite lax/secure-prod correctas; scrypt+
timingSafeEqual correcto; roles user/admin no intercambiables (probado con forja).

PENDIENTE/RECOMENDADO: definir ADMIN_PASSWORD, TOKEN_SECRET y AUTH_SECRET fuertes en Vercel
(Settings → Environment Variables) — con HMAC ya no hay forja posible, y con las variables el
fallback público deja de tener efecto. ROTAR el token de GitHub compartido por chat.
NOTA: /api/setup-db y /api/setup-db-migration ahora piden sesión admin (flujo: login admin y abrir URL).

== LO ÚLTIMO QUE SE HIZO (2026-12-01 — SEIS FIXES DEL USUARIO, E2E verificados, PUSH REALIZADO) ==

El usuario reportó: teléfono del header mal montado (captura), no poder ordenar categorías en el admin,
y que "Tamaño de caja de entrega" (Bloques de 100) debía vivir en el módulo de categorías. Se implementó,
verificó en navegador real (localhost) y SUBIÓ A main (commit 5fdcddb + fix TS imagen). Vercel redeploya
y Turso auto-crea las columnas nuevas al primer request:

1. TELÉFONO HEADER (whitespace-nowrap): Header.tsx muestra el número desde xl+ con whitespace-nowrap
   shrink-0 (nunca se parte en vertical); TopBar/Footer también protegidos. Verificado con screenshot.
2. TAMAÑO DE CAJA DE ENTREGA → MÓDULO DE CATEGORÍAS: bloque movido fuera de "Datos de Pago y Cajas de
   Entrega" a "Módulo y Generador de Categorías", junto al auto-cálculo de lotes. Un solo formulario
   sirve a crear y editar (EventFormPage).
3. ORDEN MANUAL DE CATEGORÍAS (drag & drop + ↑/↓ persistente): columna "Orden" con grip y número,
   filas draggable, botones subir/bajar. Persistencia instantánea en edición con el endpoint NUEVO
   POST /api/admin/events/[id]/categories/reorder (solo UPDATE Category.sortOrder por ID; jamás toca
   categoryId, bibStart/bibEnd ni inscripciones). Bulk también guarda orden: índice de fila.
   Lecturas ordenadas por sortOrder ASC (editar + público). Category.sortOrder añadida a
   prisma/schema.prisma y al mapa EXPECTED_COLUMNS de db.ts (Turso la auto-crea).
   VERIFICADO: click ↓/↑ y drag & drop cambian el orden, BD al instante, API pública refleja el orden,
   lotes intactos (1-41, 42-82, 83-123, 329-369, 411-451).
4. IMAGEN DEL EVENTO EN TARJETAS PÚBLICAS: /api/events ahora envía hasImage (0/1) sin exponer base64;
   endpoint NUEVO /api/events/[slug]/image sirve la imagen como binario (caché 60s, ?variant=
   horizontal|vertical); EventCard la usa cuando hasImage. VERIFICADO: la foto de LA RUTA se ve en la
   tarjeta de portada; sin imagen → gradiente como antes.
5. MAILLOT/JERSEY (AJUSTE FIT): /admin/eventos → Configuración de Kit → "¿El evento incluye Maillot /
   Jersey?" Sí/No (persista includesJersey + hasJerseyGuide). Página pública: guía ilustrada
   (JerseySizeGuide.tsx: SVG con líneas de medición + tablas HOMBRE y MUJER — Pecho y Largo de talle,
   XS a 3XL — + pasos de medición). Wizard paso 2: selector de talla + botón "Ver guía de tallas"
   (modal) + fila en OrderSummary + chip en el comprobante; Registration.jerseySize persiste.
   LA RUTA (cmx3ycyw20000u50a2rw7751d) ya está con jersey Sí. VERIFICADO en público y wizard.
6. AUDITORÍA "CAMBIOS SIN REFLEJARSE": Next 16 es dinámico por defecto; se fijó igual
   dynamic="force-dynamic" + Cache-Control no-store en /api/events/[slug], /categories,
   /mi-inscripcion y /participantes (defensa CDN). La caché de lista (15s) ya se invalida al guardar.

REPARACIONES DE DATOS: la sesión perdida había escrito hasJerseyGuide='yes' como TEXTO y Prisma
fallaba ("Inconsistent column data"). Columnas reconstruidas con afinidad BOOLEAN en la BD local y
normalización idempotente Step 2.6 en db.ts (convierte 'yes'/'true'/'si' → 1 al arrancar; protege
también a Turso). La columna Category.orden (huérfana) NO se usa: el orden oficial es sortOrder.

FIX EXTRA (mismo día, tarde): NOMBRE DE CATEGORÍA COMPLETO en la tabla del admin — el input de la
columna Nombre se aplastaba contra las columnas fijas y recortaba ("Élite Mas…", "Juvenil M").
Ahora el input se dimensiona al largo real del texto (width: max(14, len+3)ch + tooltip) y la
tabla hace scroll horizontal. Verificado con captura en el formulario (crear/editar, mismo archivo).

FIX EXTRA 2 (mismo día, tarde): SCROLL VISIBLE + TECLADO en las tablas del admin — nueva utilidad
CSS .vbr-scroll (globals.css) con barras SIEMPRE visibles lateral e inferior (scrollbar-color
estándar + fallback ::-webkit-scrollbar 12px). Contenedor de la tabla de categorías con
tabIndex={0} + role=region + aria-label: clic/Tab para enfocar y FLECHAS / AvPág / Inicio-Fin
para moverse; altura max-h-96 → max-h-[70vh]; anillo rojo focus-visible. Aplicado también a las
tablas de Eventos e Inscripciones. VERIFICADO: ↓↓↓ mueve 120px, AvPág llega al fondo, estilos
computados aplicados. NOTA SANDBOX: el sandbox se recicló entre mensajes — repo reclonado de
GitHub (41ed463), bun install + .env (DATABASE_URL local + AUTH_SECRET) recreados; la BD
/home/z/my-project/db/custom.db sobrevivió con LA RUTA y sus categorías.

PENDIENTE AL CERRAR ESTA SESIÓN:
- ✅ PUSH REALIZADO (2026-12-01): 5fdcddb + fix TS del endpoint /image (regex sin flag /s, Buffer tipado)
  en main. Tras el deploy de Vercel: probar en producción el orden (drag & drop), la imagen pública,
  la guía de tallas y el teléfono; Turso crea Category.sortOrder / Event.includesJersey /
  Event.hasJerseyGuide / Registration.jerseySize solas al primer request.
- ROTAR el token de GitHub compartido por chat (quedó expuesto en la conversación).
- URLS: regla de oro — dar SIEMPRE las direcciones de entrada al terminar (ver PROYECTO-ESTADO.md).

== LO ÚLTIMO QUE SE HIZO (2026-11-27 — FLUJO DE COMUNIDAD DE PUNTA A PUNTA) ==

El usuario reportó en producción: /registrarse 404, sin botones de sesión en navbar/portada,
"Próximos Eventos" sin eventos. Se implementó y verificó:

1. AUTH DE ATLETAS (178db28): modelo User (email único, passwordHash scrypt con sal +
   constant-time, nombre, role, runnerId @unique → vínculo 1:1 con Runner; la CÉDULA vive
   solo en Runner). DDL CREATE IF NOT EXISTS + índices añadidos a db.ts Y db-init.ts →
   Turso crea la tabla sola al primer request (sin migración manual). APIs rate-limited:
   POST /api/auth/registrarse (cédula obligatoria → busca Runner, vincula, cookie inmediata;
   409 email/cédula duplicadas), POST /api/auth/iniciar-sesion (correo O cédula — la cédula
   resuelve vía runner.cedula; error genérico), POST /api/auth/cerrar-sesion,
   GET|PATCH /api/auth/me (ficha propia + edición por secciones + vincular cédula si no hay
   vínculo), GET /api/auth/mis-inscripciones (runnerId o cédula en filas legacy
   recipientCedula/idNumber; agrupa PENDING/APPROVED/REJECTED con dorsal+caja+motivo).
   Cookie vbr_user_token httpOnly SameSite=Lax secure-prod 30 días; token firmado con
   AUTH_SECRET || TOKEN_SECRET || fallback dev (roles user/admin NO intercambiables).
   getDb() explícito en rutas que tocan BD antes de la sesión (6061dbe) y en getSessionUser.

2. PÁGINAS DE USUARIO (033f471): src/app/{iniciar-sesion,registrarse,mi-perfil}/page.tsx
   (top-level, con Header/Footer propios). /registrarse: cédula con vista previa en vivo
   vía /api/runners/lookup → banner verde "¡Historial encontrado!"; ?redirect= validado
   ANTI OPEN-REDIRECT (solo rutas internas). /mi-perfil: menú lateral (tarjeta iniciales +
   badge "Cédula verificada"), Información Personal (cédula read-only), Información Médica
   (grupo sanguíneo + alergias), Contacto de Emergencia, Mis Inscripciones agrupadas
   (Pendientes / Aprobadas con dorsal grande + caja / Rechazadas con motivo), banner
   "Vincula tu cédula" si la cuenta no tiene Runner.

3. GATE + WIZARD (bbea7c6): /eventos/[slug]/inscribirse/page.tsx (server) llama
   getSessionUserFromServer() y redirige con redirect() de next/navigation (Next 16
   NO soporta meta-refresh/NextResponse en gate de server component) a
   /iniciar-sesion?redirect=/eventos/[slug]/inscribirse. Tras login/registro el usuario
   VUELVE SOLO al wizard. RegistrationWizard recibió prop sessionRunner (opcional):
   si hay sesión con Runner vinculado, el Paso 1 nace prellenado con banner verde;
   "Para otra persona" sigue disponible (inscribir a un tercero).

4. HEADER + PORTADA (d66a34b): Header.tsx con sesión real (fetch /api/auth/me): sin sesión
   → Iniciar Sesión + Registrarse (con ?redirect= a la página actual); con sesión → chip
   con nombre + Mi Perfil + Cerrar sesión (desktop y móvil). EventCard CTA ahora dice
   "Inscribirme". La sección "Próximos Eventos" quedó funcionando (el reporte del usuario
   era por falta de eventos: se creó uno el 25-nov y /api/events ya lo devuelve).

5. IMPORTADOR (b71a487): scripts/import-runners.ts — CSV UTF-8 (BOM ok), detecta
   delimitador , o ; ; lotes de 500 con Promise.allSettled; pre-query de existentes por
   lote y MERGE SIN BORRAR (valor no-vacío del CSV gana; vacío conserva el dato vigente);
   upsert por cédula normalizada (src/lib/cedula.ts, V-12.345.678 → V12345678) — jamás
   duplica. Encabezados EXACTOS (plantilla download/plantilla-corredores-vbr.csv):
   CEDULA,NOMBRE,APELLIDO,FECHA_NACIMIENTO,SEXO,EMAIL,TELEFONO,ESTADO,CIUDAD,DIRECCION,
   CLUB,TALLA,GRUPO_SANGUINEO,ALERGIAS,EMERGENCIA_NOMBRE,EMERGENCIA_TELEFONO,
   EMERGENCIA_PARENTESCO (obligatorios CEDULA/NOMBRE/APELLIDO) + alias históricos
   (FECA DE NAC, FECHA NAC, E MAIL, TEAM). --dry-run. Reporte: leídos/únicos/omitidos/
   creados/actualizados/errores/total BD. ELIMINADO prisma/import-runners.ts legacy
   (sobrescribía con vacíos). Uso: npx tsx scripts/import-runners.ts mi.csv [--dry-run];
   en producción exportar TURSO_DATABASE_URL + TURSO_AUTH_TOKEN.

VERIFICACIÓN LOCAL (build producción + navegador real agent-browser + curl):
build limpio; /registrarse /iniciar-sesion /mi-perfil 200; gate sin sesión aterriza en
/iniciar-sesion?redirect=%2Feventos%2F…; registro con V-12.345.678 → banner historial →
auto-login → /mi-perfil con ficha JUAN PÉREZ + "Cédula verificada · V12345678"; logout
restaura botones; login por CÉDULA ok; con redirect pendiente vuelve SOLO al wizard;
wizard prellenado (nombres/email/emergencia de la ficha); importador: crea → re-carga no
duplica (0 creados/2 actualizados) → merge conserva alergias "Penicilina" con CSV parcial;
privacidad: /api/auth/me sin sesión 401.

== PENDIENTES DEL USUARIO (no del código) ==
- Opcional: cargar AUTH_SECRET en Vercel (si no, sesiones comparten secreto con admin,
  seguro pero aislable). - Cargar RESEND_API_KEY para correos (sin key todo funciona).
- Cargar los 4.000 corredores con el importador cuando tenga el CSV final.
- Rotar el token de GitHub que compartió en el chat (buena práctica).

== REGLAS DE ORO ==
1. SIEMPRE terminar la respuesta con TODAS las URLs de acceso (ver PROYECTO-ESTADO.md).
2. Privacidad estricta: ningún endpoint público expone PII de otros corredores.
3. Commits atómicos con mensajes descriptivos + push a main al cierre de cada sesión.
4. Actualizar PROYECTO-ESTADO.md y SESSION-RESUME.md (AHORA en el repo) al final de
   cada sesión y commitearlos para que el contexto nunca se pierda.
```

---

## 📝 NOTAS TÉCNICAS QUE SALVARON TIEMPO (leer antes de tocar auth/gate)

1. **Gate en server component de Next 16**: usar `redirect("/ruta?redirect=…")` de
   `next/navigation` — el HTML llega 200 con payload RSC y el navegador navega solo.
   Un `NextResponse.redirect()` o meta-refresh NO funciona ahí.
2. **`getDb()` explícito** al inicio de las rutas API que consultan BD antes de validar
   sesión: el proxy de `db.ts` solo auto-inicia DDL/seed en producción; en dev hay que
   garantizarlo (pérdida de horas en la reconstrucción anterior).
3. **Prisma generate**: usar el CLI local (`./node_modules/.bin/prisma generate`).
   Un `npx prisma` global (v8) no genera cliente v6 y lanza error confuso de contrato.
4. **Prisma 1:1**: `User.runnerId` DEBE llevar `@unique` o la validación del esquema
   falla con P1012 al generar cliente.
5. **Turbopack build**: el gate vive en chunks `server/chunks/ssr/…` — buscar strings
   del gate ahí, no en `page.js` directo, al auditar builds.
6. **Prueba local de producción**: `NODE_ENV=production DATABASE_URL=file:/tmp/vzlabike.db
   ./node_modules/.bin/next start -p 3100` (db.ts fuerza /tmp en prod local; crear
   esquema antes con `prisma db push` si se quieren datos del importador).

---

## 📝 SESIÓN 2026-12-04 — GENERADOR DE CATEGORÍAS: 4 AJUSTES (Task D)

Pedido del organizador ("para trabajar más rápido y sin errores") sobre `EventFormPage.tsx`
(el Dialog viejo de la lista de eventos es código muerto — no tocar):

1. **Nombre ↔ Edad sincronizados**: editar el Nombre de una fila con rango claro
   ("15-18", "Elite 18-24 M", "19+") actualiza minAge/maxAge SOLO. Parser
   `parseAgeRangeFromName` (exportado) excluye km ("10K", "5-10K") y años
   ("2024-2025"); edades 0–120; abierto → max 99 (se muestra "19+").
2. **Clonar por fila**: icono Copia junto a ↑/↓/Eliminar — inserta "… (copia)"
   DEBAJO del original con los mismos datos, SIN id y SIN lote de dorsales
   (evita solapes; los dorsales se reparten después).
3. **Género completo**: Select de fila de 92px → 120px (texto "Masculino" 55px,
   isClamped=false medido) + encabezado 132px. Masculino/Femenino/Mixto completos.
4. **Mis plantillas guardadas**: panel ámbar en el módulo de categorías.
   - Modelo nuevo `CategoryTemplate` (schema.prisma + DDL en db.ts + EXPECTED_COLUMNS).
     ⚠️ NO usar `prisma db push` en esta BD: intenta DROPEAR `Registration.mtbProfile`
     (contiene datos) — la migración real es el DDL `CREATE TABLE IF NOT EXISTS` de db.ts
     (idempotente, ya creada a mano en db/custom.db con libsql client).
   - API `/api/admin/category-templates` (GET lista + POST crea) y
     `/api/admin/category-templates/[id]` (DELETE) — `requireAuth`, filas normalizadas
     (sin ids/lotes; gender→M/F/MIXTO; max<min corregido).
   - UI: "Guardar pestaña actual como plantilla" (nombre + POST) → chip clickeable con
     papelera; APLICAR reemplaza SOLO la pestaña activa (aislamiento por distancia),
     sin dorsales; hint visible. window.confirm antes de borrar plantilla.

Verificación: test-category-sync.ts 20/20 + bib-lots 21/21 + bib-blocks 29/29 +
free-distances 24/24 + legacy-migration 12/12 + API E2E (401 sin sesión, CRUD,
validación) + build OK + 9 errores tsc preexistentes (0 nuevos) + navegador real
(generar→renombrar→sincronización, clonar, guardar/aplicar plantilla, género completo).


---

## SESIÓN 2026-12-24 (B) — BLINDAJE PARA EL CORTE DE DNS: RESPALDOS · DORSALES ATÓMICOS · AUDITORÍA · SEGURIDAD

Antes de abrir inscripciones masivas (San Sebastián + Campaña Admirable) se blindó la plataforma en 5 frentes pedidos por el organizador: (1) RESPALDO DESCARGABLE en el panel (Inscripciones → «Respaldo»): JSON completo por evento y GLOBAL (eventos+categorías con lotes+modalidades+inscripciones con campos de pago y dorsal+pagos+usuarios SIN passwordHash+corredores+lotes) y CSV plano por dataset (inscripciones/pagos/usuarios/dorsales) vía `GET /api/admin/export/backup` (requireAuth); comprobantes confirmados en Vercel Blob (`comprobantes/{eventId}/`, verifiable con verify_blob_produccion.py) y snapshots/PITR de Turso documentados en BD-MANAGEMENT.md §5.1/§5.2 (console.turso.net → Backups + `turso db create --from` / `--timestamp`). (2) ASIGNACIÓN ATÓMICA: assignBibForRegistration mueve la sección crítica (leer tomados→elegir→escribir) a `db.$transaction` con reintento P2002 (8 intentos) y fallback si el runtime no soporta transacciones interactivas — PROBADO con scripts/test_dorsales_concurrencia.ts 15/15 ×2: 20 simultáneas en lote 100–129 → secuencia contigua EXACTA sin duplicados ni saltos; 15 sobre lote de 10 → 10 + 5 «lote lleno» sin invadir; 10+10 en dos categorías → cero cruce. (3) SEGURIDAD: scripts/verificar_seguridad_admin.py 76/76 (requireAuth en CADA método de TODAS las rutas /api/admin/**, middleware HMAC, sin .env en git, sin secretos reales versionados); src/middleware.ts ELIMINADO (duplicado obsoleto con validador viejo `secreto.payload` que si se activara bloqueaba el panel entero); Turnstile añadido a recuperación de contraseña (widget en /olvidar-contrasena + verifyTurnstile en la ruta, fail-open en dev/E2E); rate limits verificados (login 10/min, registro 8/min, recuperación 5/15min, admin 10/min). (4) MÓVIL+CORREOS: compresión con SEGUNDA PASADA (1600px/0.82 → si >1.4MB otra a mitad/0.7) en file-upload.tsx; indicador server-side Enviados/Fallidos/Pendientes (notificationCounts en GET /api/admin/registrations, chips clicables) + botón «Reintentar fallidos» (solo ERROR, por la cola anti-Resend; sendNotificationIds refactorizado como núcleo compartido). (5) AUDITORÍA+CRONOMETRAJE: tabla AuditLog nueva (DDL en db.ts sin punto y coma en comentarios — el splitter parte por ';'—, schema.prisma, solo INSERT), registrarAccion() en src/lib/audit.ts (jamás lanza; detalle JSON post-procesado — el replacer de JSON.stringify serializaba el root a "") enganchado en PATCH/PUT/DELETE de registrations, categorías (create/update/delete con lote antes/después), importaciones apply/revert/eliminar; GET /api/admin/audit (solo lectura) + visor en el Dashboard (fecha VE); exportación RACE RESULT 14 (GET /api/admin/export/raceresult?eventId=): CSV BOM UTF-8 punto y coma, solo aprobados, Bib sin «#», Contest=modalidad, DD/MM/YYYY — junto al ChuckScore/IPICO existente. VERIFICADO: e2e_blindaje_corte_dns.py 64/64 contra next start real (401 sin sesión en las 3 rutas nuevas + /admin redirige 307 a login con cookie ausente y 200 con sesión; JSON global/por evento parsea con todos los datasets y passwordHash ausente; CSVs con BOM y encabezados exactos; RACE RESULT exacto con 2 aprobados sin «#»; notificationCounts 1/1/1/0 exacto y null sin evento; auditoría registra dorsal_manual (antes/después), estado_inscripcion, categoria_editada (lote 599→699), lote_revertido (archivo+1 eliminada) y POST /audit → 405 inmutable) · regresión VERDE: e2e_importador_masivo 83/83, e2e_importador_aislamiento 81/81, e2e_importador_divina 46/46, e2e_eliminacion_lotes 41/41, e2e_notificar_bulk 24/24, e2e_tallas_evento 37/37, test_importador_modalidad/lote_dorsales/tallas TODO OK, test-password-reset 40 pass + 1 preexistente (recuperar email inválido → 400: la ruta trata «no-es-un-email» sin @ como cédula — IGUAL EN HEAD, no introducido por esta sesión) · tsc 14 preexistentes 0 nuevos · next build OK · verificar_seguridad_admin 76/76 · BD local restaurada al estado commiteado (0 residuales; nota: los E2E que hacen git checkout de custom.db invalidan el inode que un servidor `next start` ya tenía abierto — reiniciar el servidor tras cualquier restore). NO SE TOCARON: flujo de pago y 6 métodos/Cashea, wizard público, emparejador T1–T4, guards de historial/revert, correos de aprobación individual, tallas por evento, check-cedula, importador (lógica intacta — solo hooks de auditoría).

## 📝 SESIÓN 2026-12-26 — CATEGORÍAS ALTERNATIVAS MTB/CICLISMO (LA RUTA DE LA CAMPAÑA ADMIRABLE)

**Qué se pidió:** el formulario de la Campaña Admirable encasillaba al corredor en una sola categoría por edad. El organizador pidió que el formulario sugiera la categoría por edad Y habilite como alternativas seleccionables las categorías compatibles, con recálculo instantáneo al cambiar edad/sexo, sin romper nada.

**Reglas (cliente+servidor, idénticas):** M: base por edad + Recreativo (25+), 100 kg (auto-declarado), E-bike (SOLO masculino), Organismos de Seguridad. F: base Sport 15-29 / Máster A 30-39 / Máster 40+ + SOLO Organismos de Seguridad como alternativa — sin E-bike/Recreativo/100 kg.

**Dónde quedó:** `src/lib/categories.ts` (tipoCategoriaEspecialMTB / validarReglaAlternativaMTB / filtrarAlternativasMTB / notaAlternativaMTB + getMTBCategoryOptions sin E-bike en femenino), `RegistrationWizard.tsx` (categoriaSugerida + alternativasCategoria + esEleccionManual; efecto auto-asignación respeta la elección manual vigente y revierte si deja de aplicar; bloque «Otras categorías disponibles para ti» en el Paso 2 con badge «Elegida por ti»), register/register-group (rama MTB con BD: nombre especial → regla de negocio; solo esSportCiclismo).

**Tests:** `bun scripts/test_categorias_alternativas.ts` (unitarios) + `bun scripts/seed-categorias-alternativas.ts && E2E_BASE=… python3 scripts/e2e_categorias_alternativas.py` (41/41 con sesión vbr_user_token). El test e2e_edad_competencia.py queda OBSOLETO (no envía reglamentoAccepted — requisito cf72661) y NO forma parte de las regresiones mantenidas.

**Importante:** la detección es por NOMBRE de la fila de categoría (data-driven) — funciona con las categorías reales del evento en Turso sin importar el nombre exacto que configuró el organizador. El campo guardado sigue siendo categoryId/category: cronometraje sin cambios.

## 📝 SESIÓN 2026-12-27 — EDADES Y CATEGORÍAS 100% DINÁMICAS (ENLAZADAS AL PANEL ADMIN)

**Qué se pidió:** que la edad mínima/máxima del formulario NO sea un valor quemado (el «5 años» fijo bloqueaba carreras infantiles o de 15+ creadas desde el panel) — el formulario y el servidor deben leer el rango de las CATEGORÍAS configuradas en el admin para cada evento y adaptarse solos; lo mismo para las alternativas (Recreativo/100 kg/E-bike/Organismos), que deben cruzarse con la edad y sexo según SU fila del panel; y mostrar «1 año» en singular cuando la edad da 1.

**Qué se implementó (todo data-driven, cero valores quemados):**
- `src/lib/categories.ts`: NUEVO `edadTexto(n)` («1 año» / «N años», compartido cliente+servidor) + `rangoEdadDesdeCategorias(filas)` (piso = menor minAge, techo = mayor maxAge efectivo; maxAge 0/≥100 = abierto; hasCats=false si no hay filas) + `validarReglaAlternativaMTB()` ahora GOBERNADA POR LA FILA del panel (género M/F de la fila manda — el organizador puede crear «E-Bike Femenino» y sale para damas; fila mixta «»/MIXTO = abierta; rango explícito de la fila manda: Seguridad 18+, 100 kg 15+, E-bike 15+; fallback histórico SOLO sin fila: Recreativo 25+, E-bike/100 kg solo M) + `notaAlternativaMTB()` dinámica («Desde N años · Varones/Damas/Mixto») + `filtrarAlternativasMTB()` pasa el rango de la fila.
- `RegistrationWizard.tsx`: NUEVO `rangoEdad` (useMemo del pool efectivo de la pestaña, excluye sintéticas `__…`) + `limitesFechaNacimiento` (min/max del `<input type="date">` calculados: Año Calendario → 31/12 de (año evento − piso) y 01/01 de (año evento − techo); event_day → fecha evento − N años; los DOS campos, titular y dupla). El sanity de la fecha ya NO contiene el «5 años» quemado: piso/techo los impone `ageCategoryIssue` con el rango del panel; el anti-error tipográfico >100 queda SOLO cuando el techo del evento es abierto (si el organizador cerró el rango, ageCategoryIssue bloquea con el rango exacto). Todos los mensajes de edad usan `edadTexto` (singular correcto incl. «No hay categoría disponible para 1 año»).
- `register/route.ts`: piso DINÁMICO tras cargar el evento (menor minAge de sus categorías; sin categorías → piso LEGADO de 5, compatibilidad con eventos antiguos) — comparado contra la EDAD DE COMPETENCIA (misma regla del evento), mensaje exacto «no alcanza la edad mínima del evento (4 años), configurada en sus categorías»; el >100 queda como anti-error tipográfico; rama MTB especial pasa `row.minAge/maxAge` a la regla; mensajes no-MTB con `edadTexto`.
- `register-dupla/route.ts`: el evento se carga ANTES de validar a los integrantes; `validateMember(m, piso, event)` compara la edad de COMPETENCIA contra el piso dinámico del evento (misma regla que /register — un muchacho que cumple el piso durante el año de la carrera pasa aunque hoy no lo haya cumplido); mensaje por integrante con `edadTexto`.
- `register-group/route.ts`: rama MTB especial pasa el rango de la fila; mensaje de grupo con `edadTexto` (singular).
- NOTA: el registro grupal ya aplicaba el bloqueo dinámico por categorías (ageFits) — sin cambios de comportamiento.

**Efecto práctico para el organizador:** crea en el panel una carrera infantil con categoría «Infantil (4-12)» → el selector de nacimiento solo ofrece fechas dentro del rango y el servidor rechaza con el motivo exacto lo que se escriba a mano; una carrera «solo mayores de 18» → piso 18; una carrera desde 1 año → «1 año» singular y bebés aceptados; cambia un rango o género de una fila → el formulario se adapta al instante (recarga de /categories sin caché).

**VERIFICADO:** unitarios NUEVOS `scripts/test_edades_dinamicas.ts` 57/57 (edadTexto singular/casos límite; rango desde filas infantil 4+/15+/piso 1/abiertas; regla alternativa gobernada por fila — «E-Bike Femenino» OK, fila M vs dama rechaza con «masculino», Seguridad 18+ rechaza 17, 100 kg 15+ rechaza 13, techo de fila, fallback histórico sin fila intacto, «desde 1 año» singular; notas dinámicas; pool configurable — niño 12 → []) + unitario previo `test_categorias_alternativas.ts` TODO OK (compatibilidad); E2E NUEVO `scripts/seed-edades-dinamicas.ts` + `scripts/e2e_edades_dinamicas.py` 25/25 contra next start real (infantil 4+: niño 6 → 201 con SU fila; niña 3 → 400 citando «4 años»; 14 → 201 en Junior; carrera 18+: 16 → 400 «18 años», 30 → 201; LEGADO sin categorías: 4 → 400 piso legado 5, 30 → 201; piso 1: bebé competencia 1 → 201 con fila Bebés; género/waiver/reglamento intactos); REGRESIÓN VERDE: `e2e_categorias_alternativas.py` 41/41 (La Ruta intacta — las filas reales del evento ya llevaban las reglas: Recreativo M 25+, 100 kg/E-bike M 15+, Seguridad mixta 18+), `e2e_edad_competencia.py` 33/33 REPARADO (añadía reglamentoAccepted a los payloads — quedaba obsoleto por cf72661 — y actualizada la aserción del motivo de dupla: el piso dinámico rechaza al menor con el mensaje exacto del panel), `e2e_dupla_correos.py` 9/9, `e2e_tallas_evento.py` 37/37; tsc 14 preexistentes (0 nuevos); `next build` OK; VERIFICACIÓN VISUAL navegador real con sesión: evento infantil → input fecha min=2010-01-01/max=2023-12-31 y niño de 3 muestra «no alcanza la edad mínima de esta modalidad (4 años)»; evento piso 1 → min=2024-01-01/max=hoy y nacimiento 2026 muestra **«1 año»** en singular; La Ruta → input max=2012-12-31 (piso 15, techo abierto), Paso 2 con las 4 alternativas y notas DINÁMICAS desde las filas («Desde 25 años · Varones», «Desde 15 años · Varones · peso auto-declarado», «Desde 18 años · Mixto · personal de seguridad»), selección E-Bike → badge «Elegida por ti» + resumen al instante, cambio a Femenino → SOLO Seguridad; BD local restaurada al estado commiteado (0 residuales; las suites con seeds auto-limpian al re-ejecutar).

**NO SE TOCARON:** flujo de pago y 6 métodos/Cashea, wizard fuera de los diagnósticos de fecha/categoría, dupla (flujo y selector intactos — solo su validación de piso), Discapacidad (casilla y filas 0-99 intactas), edad de competencia (Año Calendario), lote de dorsales por evento y su asignador, correos, reglamento/liberación, importador, panel admin (las categorías YA se editan ahí con minAge/maxAge/género por fila — son la fuente única de verdad), auth/rate-limit/Turnstile, tallas por evento, cronometraje ChuckScore/IPICO/RACE RESULT 14 (leen el mismo campo `category`/`categoryId`).
