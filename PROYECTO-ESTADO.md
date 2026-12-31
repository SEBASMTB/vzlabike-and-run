# 📋 PROYECTO-ESTADO.md — VzlaBike and Run

> **Archivo de estado técnico del proyecto.**  
> Última actualización: **CUPOS AL PÚBLICO CONTROLADOS DESDE EL PANEL (la barra/contador «Cupos disponibles» y el enlace «Ver lista de inscritos» se muestran u ocultan con INTERRUPTORES del admin; los NÚMEROS que ve el público son EDITABLES a mano — «25 de 1400» — para crear urgencia, SIN tocar jamás el conteo real de inscripciones ni el cupo máximo real de la BD, que siguen mandando en la inscripción, el panel y el cronometraje; la página /inscritos también se bloquea server-side) + BANNER «CUPOS AGOTADOS» CON TIPOGRAFÍA DEPORTIVA INDUSTRIAL condensada (estilo Hyrox: CUPOS/AGOTADOS apilados, sesgo de velocidad, gradiente rojo) + BOTÓN «Cupos agotados» ROJO SÓLIDO de alto contraste (adiós al naranja pálido del disabled) + CAMPOS OBLIGATORIOS (*) DEL WIZARD DESTACADOS EN MÓVIL (borde definido, fondo ámbar sutil vacío, etiqueta reforzada, target táctil 44px) — ver §CUPOS-PUB abajo · histórico: 2026-12-27 — EDADES Y CATEGORÍAS 100% DINÁMICAS ENLAZADAS AL PANEL ADMIN (el «5 años» quemado del formulario y del servidor fue ELIMINADO: el piso/techo de edad y los límites del selector de nacimiento salen de las CATEGORÍAS configuradas en el admin para cada evento — carreras infantiles 4+, 15+, desde 1 año, sin tocar código —; las alternativas especiales se cruzan con edad/sexo según SU fila del panel — el organizador puede crear «E-Bike Femenino» y sale para damas, Seguridad 18+ manda por fila —; y «1 año» en SINGULAR en todos los mensajes) — ver §EDAD-DIN abajo · histórico: 2026-12-26 — CATEGORÍAS ALTERNATIVAS MTB/CICLISMO — LA RUTA DE LA CAMPAÑA ADMIRABLE (el formulario sugiere y habilita «Otras categorías disponibles para ti»: Recreativo 25+ Varones · 100 kg auto-declarado Varones · E-bike SOLO masculino · Organismos de Seguridad Varones y Damas — recálculo instantáneo al cambiar edad/sexo, misma regla cliente+servidor, sin tocar el campo guardado ni el cronometraje) — ver §CAT-ALT abajo · histórico: 2026-12-24 — BLINDAJE CORTE DE DNS (RESPALDO PANEL + DORSALES ATÓMICOS EN TRANSACCIÓN + AUDITORÍA DE ADMIN + RACE RESULT 14 + CORREOS ENVIADOS/FALLIDOS/PENDIENTES CON REINTENTO + TURNSTILE EN RECUPERACIÓN) — ver §BLINDAJE abajo · histórico: 2026-12-24 — IMPORTADOR SAN SEBASTIÁN: GÉNERO REAL SIEMPRE (CATEGORÍA CRUZADA DEL ARCHIVO DESCARTADA) + AUDITORÍA PREVIA A CARGA REAL POR FILA (SEXO_CSV · NACIMIENTO · MODALIDAD_CSV · CATEGORÍA · DORSAL · RANGO_MATCH) + CORREO DE CONFIRMACIÓN MASIVA COMPLETO (REGLAMENTO + LIBERACIÓN + GUÍA DE CHIP + CAJA, IGUAL QUE EL FLUJO WEB) + HORA DE VENEZUELA EN LA ETIQUETA REVERTIDO** — validación del lote real (data-prueba-carga-limpio-v2.csv contra la tabla oficial 1–1400 y el CSV de Gravity Forms): los rangos de 21K/10K asignan bien, pero Ángel Esteban Villamizar Rivera (#276, CI 35208218, nac. 12/12/2013, Masculino, 6.5k) quedó guardado como «JUVENIL (15-18) F» con dorsal del lote de 10K (igual que las filas sin etiqueta de modalidad #275 y #491–#493) porque el texto de la columna Categoría del archivo manda sin importar género ni edad. (1) GÉNERO Y EDAD REALES MANDAN: resolverCategoria() (import-categorias.ts) ahora DESCARTA el texto de Categoría del archivo cuando casó con una categoría real pero es INCOMPATIBLE con la fila — género contrario (JUVENIL F ≠ Masculino) o edad fuera de una BANDA DE EDAD REAL (ancho ≤ 60 años; las filas amplias «ÉLITE», «15 - 99 SILLA», «15 - 99 CAMINATA» quedan exentas para no romper Divina Pastora/Silla/Caminata) — y manda el cálculo por edad + género + pestaña de su modalidad (Villamizar → categoría de SU pestaña 6.5K → bloque 1179–1400, jamás 10K); el motivo del descarte queda escrito en el detalle de la vista previa y NUEVO campo specialRechazadaMotivo evita que el snapshot Registration.category guarde el texto cruzado; el emparejador T1–T4 ya casa «6.5k»/«6,5k»/«6.5 KM» con su pestaña (verificado). (2) AUDITORÍA PREVIA POR FILA: NUEVO verificarRangoDorsal() — la vista previa devuelve por fila sexo_csv (texto ORIGINAL de Género vía NUEVO ParsedRow.genderRaw), nacimiento normalizada, modalidad_csv original, categoria_asignada, dorsal_asignado y rango_match (¿el dorsal previsto — columna del archivo o correlativo del lote inicial — cae dentro del tramo Desde–Hasta bibStart/bibEnd de SU categoría? con motivo exacto cuando queda fuera) + rangoFuera total; el panel (importaciones/page.tsx) estrena columnas Sexo (con el texto del archivo cuando no se reconoce), Nacimiento y Rango («✓ en rango»/«fuera» con motivo) + caja roja «Auditoría de rangos: N fila(s) fuera del tramo» + advertencia ⚠ en el diálogo de confirmación — el organizador confirma el lote completo viendo TODO antes de aplicar. (3) CORREO DE CONFIRMACIÓN MASIVA COMPLETO: la plantilla de importaciones (generateImportNotificationHTML) ahora lleva la MISMA guía del chip por disciplina (running: empeine/trenzas — NUEVA función compartida chipGuiaRunningHTML; ciclismo/MTB: manubrio + $50 intacta), la nota «El dia del evento» con la caja de retiro (bibBoxLabel persistida por el motor de dorsales) y el paquete de documentos de la aprobación web — NUEVO helper documentosDescargaHTML con «Descargar Liberación de Responsabilidad (PDF)» (waiverPdfUrlFor, YA RELLENADA con los datos de la inscripción) y «Descargar Reglamento (PDF)» (reglamentoPdfUrlFor); enviarNotificacionRegistro los calcula con el origen real de la petición — manteniendo UN CORREO = UNA INSCRIPCIÓN (distanciaCorreoDeInscripcion intacta, una sola modalidad por correo). (4) HORA DE VENEZUELA: revert/route.ts formatea la etiqueta REVERTIDO con toLocaleString("es-VE", { timeZone: "America/Caracas" }) (el server en UTC imprimía la hora con 4 h de desfase) y añade «(hora Venezuela)»; el panel pinta createdAt/revertedAt con la MISMA zona fija (helper fechaVE) — ya no depende de la zona del navegador. VERIFICADO: unitarios NUEVOS test_importador_auditoria.ts 48/48 TODO OK (caso Villamizar: descarte por género con motivo y re-caída en SU pestaña 6.5K; «LIBRE (19-29) M» descartado por edad con 13 años y respetado con 20; ÉLITE amplio y «15 - 99 SILLA» intactos — regresión Divina Pastora; fila sin género mantiene comportamiento histórico; verificarRangoDorsal true/false/sin-veredicto; parseAndValidateFile conserva «Masculino»/«6.5k» originales; plantilla running con chip+caja+documentos y SIN sección ciclística, ciclismo con MTB+$50+documentos, sin docs no rompe, «6K, 10K, 21K»→null; hora 01:30 UTC → 21:30 del día anterior en Caracas); E2E e2e_importador_aislamiento 81/81 (NUEVAS secciones: [F] auditoría por fila con sexoCsv/nacimiento/modalidadCsv/categoriaAsignada/dorsalAsignado/rangoMatch true-false+rangoFuera; [G] categoría cruzada «JUVENIL (15-18) F» para un Masculino de 13 → descartada en preview con motivo visible, apply guarda snapshot «Abierta» + género M + nacimiento real; [H] REVERTIDO declara «hora Venezuela» y la hora coincide con America/Caracas); REGRESIÓN TODO VERDE: e2e_importador_masivo 83/83, e2e_importador_divina 46/46, e2e_notificar_bulk 24/24, e2e_eliminacion_lotes 41/41, e2e_popups_importaciones 90/90, test_importador_modalidad 53/53, test_importador_lote_dorsales TODO OK, test_correos_bulk_usabilidad TODO OK, test_email_siteurl TODO OK, test_tallas_evento TODO OK, test_cronometraje_ciclismo TODO OK; tsc 14 preexistentes (0 nuevos); next build OK; BD local restaurada al estado commiteado (0 residuales). Docs PROYECTO-ESTADO.md + SESSION-RESUME.md actualizados. NO SE TOCARON: flujo de pago y los 6 métodos/Cashea, wizard público, emparejador de modalidad T1–T4, historial/borrado/revertir lote (guards de aislamiento intactos), lote de dorsales por evento (persistencia y plan intactos), correos de aprobación individual (contenido), tallas por evento, auth/rate-limit, check-cedula, aprobación individual/masiva.**
> Anterior: Última actualización: **2026-12-24 — IMPORTADOR MASIVO BLINDADO: HISTORIAL Y BORADO AISLADOS POR EVENTO + LOTE DE DORSALES GUARDADO POR EVENTO (VISTA PREVIA CON EL DORSAL REAL DE CADA FILA) + UN CORREO = UNA INSCRIPCIÓN REAL** — pedido del organizador antes de seguir cargando eventos, para que los lotes de un evento jamás se mezclen ni se borren entre sí y que ningún correo «sume» modalidades cuando varias filas comparten un buzón (pruebas/familiares). (1) AISLAMIENTO POR EVENTO: el panel de Importaciones ya solo muestra el historial DEL EVENTO seleccionado (GET /api/admin/importaciones?eventId=…), sin evento seleccionado no se lista nada; NUEVO POST /api/admin/importaciones/eliminar {batchId, eventId} elimina del historial SOLO lotes del evento ACTUAL y con 0 inscripciones activas (2 guardas server-side con 409: «lote de otro evento» y «lote con N inscripciones activas — reviértelo primero»), borrando ÚNICAMENTE la fila ImportBatch (ningún delete de Registration existe en esa ruta) — con confirmación en el panel (botón «Eliminar del historial» visible solo con currentRows===0); revertir sigue borrando solo las filas de SU lote y liberando sus dorsales. (2) LOTE DE DORSALES POR EVENTO: NUEVA COLUMNA Event.importBibStart (schema.prisma + DDL + EXPECTED_COLUMNS migración runtime en db.ts y db-init.ts — nullable, eventos existentes nacen sin lote = comportamiento histórico); el panel carga el lote guardado al seleccionar el evento (GET /api/admin/importaciones/config), lo edita SIN ceros a la izquierda («0100»→100, solo dígitos ≥1) y lo guarda en el evento (POST config con null = limpiar) o automáticamente al importar (apply persiste el valor usado); apply usa options.bibStart ?? Event.importBibStart (el evento conserva y respeta su rango aunque el navegador no lo envíe) y el correlativo salta SOLO los dorsales realmente ocupados → sin saltos raros tipo #183 y sin huecos al revertir (la re-importación vuelve a partir del mismo lote guardado); NUEVO planDorsalesImport() en import-parse.ts replica el algoritmo del apply en la VISTA PREVIA: la columna Dorsal muestra el dorsal REAL de cada fila («archivo» si la columna Dorsal del archivo trae uno libre · «lote» correlativo desde el lote del evento · «auto» sin lote configurado = motor del panel por categoría) y las filas con error NO queman números; el prefill que sobreescribía el input con «siguiente libre» en cada validación se eliminó (ya no pisaba el lote del organizador). (3) UN CORREO = UNA INSCRIPCIÓN REAL: NUEVO distanciaUnicaDeEvento() en email.ts — el respaldo Event.distance SOLO se usa cuando describe UNA sola modalidad («10K», «10K Virtual», «Distancia Olímpica» pasan intactos; listas «6K, 10K, 21K», «6K y 10K», «10K 21K» → null y la plantilla OMITE la línea MODALIDAD) y NUEVA cascada distanciaCorreoDeInscripcion() en notificar-registro.ts (distanceLabel de la fila → pestaña de su distanceId → Event.distance solo si única) adoptada por la confirmación masiva (/notificar + /notificar-bulk), la aprobación individual y por lotes ([id]/route.ts + bulk/route.ts) y el rechazo — las filas sin modalidad propia ya no reciben correos que «suman» todas las modalidades del evento. VERIFICADO: unitarios NUEVOS test_importador_lote_dorsales.ts (67 checks TODO OK: normalización del lote, plan idéntico al apply — archivo/lote/auto, errores no consumen, takenBibs intacto, tras revertir vuelve a 100-102 —, lista trampa «6K, 10K, 21K»→null, valores legítimos intactos, plantilla sin fila MODALIDAD cuando no hay distancia propia y con fila cuando la hay); E2E NUEVO e2e_importador_aislamiento.py 60/60 TODO OK contra next start real con seed seed-importador-aislamiento.ts (2 eventos + lote preexistente en B: config GET/POST normaliza «0100»→100 y limpia con null; preview con dorsales reales [100,150,101,null,102] y fuentes [lote,archivo,lote,auto,lote]; el input del panel manda para el plan (300); apply sin bibStart en el body usa el lote guardado del evento; apply con 500 lo PERSISTE en Event.importBibStart; revert no borra la configuración y la re-importación vuelve a 500/501 sin huecos; notificar sobre fila sin modalidad en evento con distance «6K, 10K, 21K» procesa sin crash y deja ERROR con motivo por fila; historial ?eventId= devuelve SOLO los lotes de ese evento; eliminar: 409 otro evento / 409 con inscripciones activas / 400 sin eventId / 404 inexistente / 401 sin sesión / OK tras revertir y la tumba desaparece; la inscripción manual de control y los lotes de A sobreviven a todos los reverts/eliminaciones; revert de B borra SOLO la inscripción de B); REGRESIÓN TODO VERDE: e2e_importador_masivo 83/83, e2e_importador_divina 46/46, e2e_eliminacion_lotes 41/41, e2e_notificar_bulk 24/24 (los 11 «fallos» iniciales eran el proceso del server anterior con el INODE viejo de db/custom.db tras las semillas — reiniciado el servidor: 24/24); test_importador_modalidad 53/53, test_tallas_evento TODO OK, test_correos_bulk_usabilidad 72/72 (bun), test_email_siteurl TODO OK; tsc 14 preexistentes (0 nuevos); next build OK. BD local restaurada al estado commiteado (0 residuales). NO SE TOCARON: flujo de pago y los 6 métodos/Cashea, wizard público, reglamento/liberación, emparejador de modalidad T1-T4, categorías/lotización del panel, correos de aprobación (contenido), tallas por evento, auth/rate-limit, check-cedula, aprobación individual/masiva (comportamiento).: el caso real «2DA EDICION DIVINA PASTORA MANGOCENTER + data prueva.csv (25 filas)» daba «0 listas / 25 con avisos» con Modalidad en «—» porque las pestañas reales del evento son CARRERA 10K / CAMINATA 5K y el emparejador era EXACTO tras lowercase/acentos/trim. (1) NUEVO matchDistanceLabel() en src/lib/import-parse.ts con 4 niveles deterministas de más exacto a más flexible: T1 igualdad exacta tras normalizar (acentos/minúsculas/espacios múltiples), T2 igualdad IGNORANDO todos los espacios («10 k»≡«10K»), T3 contención con FRONTERA DE PALABRA en un ÚNICO candidato («10k»⊂«CARRERA 10K», «caminata»⊂«CAMINATA 5K»; «1k» NO cae dentro de «10k»), T4 token numérico de distancia en un ÚNICO candidato con unidad compatible («10km»≡«CARRERA 10K», «5 KM»≡«CAMINATA 5K», «10» sin unidad, decimales; m≠k incompatible); AMBIGUO (2+ candidatos) → null y la fila AVISA (no adivina). parseAndValidateFile lo usa y NUEVO ParsedRow.distanceLabelRaw conserva el texto ORIGINAL de la columna para pintarlo en la tabla cuando no casa; el motivo de modalidad no reconocida CITA las modalidades válidas del evento (hasta 3 + «+N más»). (2) apply/route.ts usa el MISMO emparejador en la re-validación server-side (lo que se valida es EXACTAMENTE lo que se guarda) y Registration.distanceLabel guarda la etiqueta CANÓNICA del evento; evento de 1 pestaña con columna vacía asigna id + etiqueta. (3) VISTA PREVIA DEL PANEL (importaciones/page.tsx): columna Estado muestra «Aviso»/«Error (se omite)» + el MOTIVO EXACTO debajo por fila (texto pequeño ámbar/rojo + tooltip completo — antes solo un «Aviso» con tooltip hover invisible en móvil); Modalidad muestra el texto original del archivo en ámbar cuando no casa (antes «—»); tooltips de Cuenta ampliados (Ya tiene = correo con cuenta existente, ej. pruebas o familiares: se vincula y NO se duplica); caja ámbar «Los avisos NO bloquean la importación»; avisos de correo reescritos por caso exacto (fila 1 «Correo con cuenta existente (se vincula, no se duplica)», siguientes «Correo repetido en el archivo y con cuenta existente (no se duplica la cuenta)»). (4) CORREOS COMPARTIDOS CONFIRMADOS E2E: cédulas distintas con el mismo correo importan SIN bloqueo (la clave anti-duplicado es la CÉDULA; 25/25 insertadas, SOLO 1 cuenta vinculada por diseño de User.runnerId único); el lote de correos envía UN correo POR INSCRIPCIÓN (no por dirección) → 25 filas con 1 buzón reciben 25 correos individuales (cada uno con nombre/dorsal/categoría de SU corredor); estado por fila independiente (PENDIENTE→ENVIADO/ERROR), un fallo NO detiene la cola, una fila ERROR se REINTENTA y el anti-reenvío solo aplica sobre ENVIADO (409 alreadySent). VERIFICADO: unitarios NUEVOS scripts/test_importador_modalidad.ts 53/53 TODO OK (T1–T4, «1k» vs «10k», ambiguo→null, «10.5k», m≠k, CSV REAL del usuario con 24×CARRERA 10K + 1×CAMINATA 5K (fila 14) y motivo EXACTO por fila, distanceLabelRaw, mismatch cita modalidades válidas, regresión etiquetas exactas/cédula V-0012.345.678==12345678/fecha bisiesta/1 pestaña); E2E NUEVO scripts/e2e_importador_divina.py 46/46 TODO OK contra next start real con seed scripts/seed-importador-divina.ts (evento réplica del real + 8 categorías con los nombres del CSV + venezuelabike@gmail.com preexistente; SUBE EL CSV REAL del organizador: preview 25 filas / 0 errores / 25 avisos con motivo y 0 «—», cuentas 25 «Ya tiene», Silla de Ruedas → categoría especial; apply 25/25 insertadas + 0 omitidas + 0 cuentas creadas + 1 vinculada + distanceLabel canónico + distanceId real + APPROVED + dorsales 100–124 + PENDIENTE ×25; notificar-bulk 5 ids sin RESEND → 5 resultados independientes ERROR con motivo en BD y las otras 20 PENDIENTE intactas; reintento permitido; revert borra las 25 y libera dorsales); REGRESIÓN TODO VERDE: e2e_importador_masivo 83/83, e2e_notificar_bulk 24/24; tsc 14 preexistentes 0 nuevos; next build OK; VERIFICACIÓN VISUAL en navegador real (Chrome + sesión admin): tabla con CARRERA 10K en todas las filas, «Aviso» + motivo legible debajo de cada fila, caja «Los avisos NO bloquean», botón «Confirmar e importar 25 inscripciones»; BD local restaurada al estado commiteado (0 residuales). NO SE TOCARON: flujo de pago y los 6 métodos/Cashea, wizard público, reglamento/liberación, dorsales/categorías/lotización (resolverCategoria intacto), correos de aprobación/notificación y su plantilla, auth/rate-limit, check-cedula, aprobación individual/masiva, tallas por evento (la talla del importador sigue aceptando la columna del archivo tal cual — decisión de la tarea anterior). Pendiente: re-importar data prueva.csv en producción tras el deploy de Vercel; si se desea UN solo correo por buzón compartido (familiares) sería una mejora nueva (hoy: 1 correo por inscripción por diseño).
> Anterior: Última actualización: **2026-12-22 — TALLAS DE FRANELA POR EVENTO: CATÁLOGO MAESTRO ESTANDARIZADO (4,6,8,10,12,14 + XS,S,M,L,XL,2XL,3XL), SELECCIÓN POR EVENTO EN EL PANEL Y COMPATIBILIDAD RETROACTIVA (SS/XXL/XXXL) — GLOBAL RUNNING Y CICLISMO/MTB**: **(1) NUEVO MÓDULO `src/lib/shirt-sizes.ts`**: catálogo maestro de 13 tallas en orden oficial (infantiles 4–14 con «Infantil» + adultos XS–3XL), tallas LEGADAS SS/XXL/XXXL reconocidas pero no seleccionables, `parseShirtSizesEnabled` (solo maestro, dedup, SIEMPRE reordena al catálogo aunque el JSON guardado llegue desordenado), `serializeShirtSizesEnabled` (JSON canónico; [] → ""), `fallbackShirtSizeValues` (franela XS–XXL / maillot XS–3XL — el comportamiento histórico exacto), `shirtSizeOptionsForEvent`, `isShirtSizeAllowedForEvent`, `shirtSizeProfileOptions` y `sortShirtSizeValues`. **(2) PERSISTENCIA `Event.shirtSizesEnabled`** (TEXT NOT NULL DEFAULT ''): schema.prisma + migración runtime en db.ts (CREATE TABLE + EXPECTED_COLUMNS que SÍ corre en producción Turso al primer acceso) y db-init.ts — sin migraciones rompedoras; eventos existentes nacen con '' = sin configuración. **(3) EDITOR DEL PANEL (Módulo 6 · Kit, EventFormPage)**: bloque «Tallas habilitadas para este evento» con 13 pills seleccionables (acento rojo franela / índigo maillot), PRESETS rápidos (S·M·L / Adulto XS–3XL / Infantil 4–14 / Todo el catálogo / Limpiar) y resumen vivo («N talla(s) activa(s)» o aviso de catálogo clásico); el valor legado "" NO se prellena (fijar tallas es decisión del organizador); normalización en PUT /api/admin/events/[id], POST /api/events y clon de eventos (SS/XXL/XXXL/desconocidos descartados al guardar). **(4) WIZARD PÚBLICO (RegistrationWizard)**: `ShirtSizeButtons` recibe SIEMPRE las tallas habilitadas del evento (franela y maillot, titular e integrante 2 de la dupla; rejilla adaptable 13 tallas); el autollenado del perfil (sesión y lookup de cédula) solo propone la talla guardada si ESTE evento la habilita; evento legado sin configuración → fallback clásico sin fallar. **(5) VALIDACIÓN SERVER-SIDE** en /register, /register-dupla (ambos integrantes; rechazo ÍNTEGRO de la dupla) y /register-group (cada participante) + /api/admin/registrations/quick (inscripción en sitio): talla enviada fuera del catálogo del evento → 400 «La talla «X» no está disponible para este evento. Tallas habilitadas: …»; evento legado acepta su fallback completo (XXL en franela, 2XL/3XL en maillot); talla vacía sigue la regla incluida/opcional de siempre. **(6) PANEL DE INSCRIPCIONES**: nuevo filtro «Talla: todas» con CONTEOS por talla del servidor (`tallaCounts`, GROUP BY con los filtros activos SIN la talla — producción de kits a la vista), opciones derivadas de la configuración del evento + tallas realmente presentes (legadas incluidas), opción «Sin talla», reset al cambiar de evento; la EXPORTACIÓN EXCEL respeta el mismo filtro (param `shirtSize`, también `__sin_talla__`). **(7) PERFIL DEL ATLETA (mi-perfil + panel usuarios)**: selector con el catálogo maestro completo; la talla legada guardada (SS/XXL/XXXL o valor no catalogado) se mantiene visible/editable al final del listado — nunca se reescribe en BD. **VERIFICACIÓN**: unitarios nuevos **`scripts/test_tallas_evento.ts` 44/44 TODO OK** (catálogo/orden oficial, parse canónico que reordena, serialize con descarte de legados, fallbacks históricos exactos, configuraciones reales del organizador — solo talla 4 / S,M,L / mixto / infantiles, validación server-side con minúsculas, compat SS/XXL/XXXL legible y ordenable, perfil sin duplicados); **E2E nuevo contra dev real **`scripts/e2e_tallas_evento.py` 37/37 TODO OK** con seed `scripts/seed-tallas-evento.ts` (registro con tallas habilitadas → 201 y BD guardada, XL/XXL fuera de configuración → 400 con mensaje y orden del catálogo, evento legado franela XXL→201 y 2XL→400, maillot legado 3XL→201 y XXL→400, dupla guarda 4 y L en AMBAS filas y rechaza ÍNTEGRA con talla inválida, filtro exacto XXXL legado + `tallaCounts` + `__sin_talla__`, export Excel «Talla Franela» con filtro, PUT normaliza ["SS","M","XL","m"]→["M","XL"] y L deja de pasar, quick respeta el catálogo, limpieza 0 residuales); **REGRESIÓN TODO VERDE**: `e2e_metodos_pago 19/19`, `e2e_check_cedula 18/18`, `e2e_transferencia_banco 31/31`, `test_cuentas_pago_campos TODO OK`, `test_email_siteurl TODO OK`, `test_cronometraje_ciclismo 48/48`, `test_reglamento_liberacion_ciclismo TODO OK`; tsc **14 preexistentes, 0 nuevos** (baseline exacta tras `prisma generate`); **`next build` OK** (64 páginas, rutas registradas). **FIX COLATERAL**: un «;» dentro del comentario SQL del DDL de Event en db.ts rompía el splitter de statements del arranque (warning «incomplete input») — reescrito sin punto y coma. **NO SE TOCARON**: flujo de pago y los 6 métodos/Cashea, comprobantes/storage Blob, Turnstile, wizard paso 1 (datos) y paso 3 (pago), reglamento/liberación, dorsales/categorías/lotización, correos de aprobación/notificación, auth/rate-limit, check-cedula, aprobación individual/masiva, importador masivo.
> Anterior: Última actualización: **2026-12-22 — FORMULARIO DE PAGO (TRANSFERENCIA BANCARIA NACIONAL Bs): TELÉFONO SOLO EN PAGO MÓVIL + SELECTOR OBLIGATORIO DE BANCO EMISOR EN LA TRANSFERENCIA (GLOBAL — RUNNING Y CICLISMO/MTB)**: **(1) TELÉFONO EXCLUSIVO DEL PAGO MÓVIL** (`src/lib/payment-accounts.ts`): las tarjetas de «1. Datos bancarios del evento» del Paso 3 ya NO muestran «Teléfono:» en Transferencia Nacional (Banesco/Provincial…) ni en ningún método distinto de `movil`, aunque el JSON legacy de la cuenta lo traiga poblado (dato heredado del editor antiguo / cambios de método sin limpieza) — garantía doble: `accountLines()` solo pinta el teléfono con `method === 'movil'` y `parsePaymentAccounts()` DESCARTA el campo telefono de toda cuenta no-móvil al parsear (el público jamás lo recibe; los datos en BD no se tocan); **línea «Banco:» limpia**: si el campo banco viaja con el número de cuenta pegado (p. ej. «Banesco 0134-0123…») se recorta por coincidencia exacta o solo-dígitos de la cuenta, y si tras recortar queda puro número o vacío la línea «Banco:» no se pinta (justo abajo está «Cuenta:» — el número ya no aparece dos veces); con banco limpio o sin campo cuenta la línea se conserva intacta. **(2) SELECTOR DE BANCO EMISOR OBLIGATORIO EN TRANSFERENCIA** (`RegistrationWizard.tsx`): al elegir «Transferencia Bancaria Nacional (Bs)» aparece — debajo de «Número de referencia» y ANTES de subir el comprobante — «Banco emisor de la transferencia (desde donde transferiste)*» con la MISMA lista buscable/filtrable de los 26 bancos venezolanos activos del Pago Móvil (código SCCE + nombre, ej. «0134 - Banesco») + «Otro banco (no listado)»; VALIDACIÓN cliente «Selecciona el banco desde el que realizaste la transferencia» al intentar avanzar sin elegirlo; el banco viaja en el payload del recibo de éxito. **(3) PERSISTENCIA Y VISIBILIDAD**: `POST /register` y `POST /register-dupla` ahora guardan `paymentBank` también para `transferencia` (lista de métodos ampliada movil/transferencia/zelle/divisas — misma columna `Registration.paymentBank`, sin migraciones); el recibo de dupla incluye el banco emisor en el correo de cada integrante; el panel admin (`/admin/inscripciones`) ya lo mostraba (aparece bajo el método con icono Landmark) y la **EXPORTACIÓN EXCEL de inscripciones** (`/api/admin/export/inscripciones`) estrena columna **«Banco Emisor» justo tras «Referencia»** (SELECT + encabezado + valor; índice de formato-texto de «Fecha de Inscripción» reajustado 26→27 para que las fechas sigan siendo texto). **(4) EDITOR ADMIN SIN DATOS HEREDADOS** (`EventFormPage.tsx` — PaymentAccountsEditor): al CAMBIAR el método de una cuenta se conservan SOLO la etiqueta, las notas (móvil/cashea/otro) y los campos relevantes del NUEVO método (`ACCOUNT_FIELDS_BY_METHOD`) — el teléfono afiliado del Pago Móvil jamás sobrevive a un cambio a Transferencia Nacional y viceversa (sin campos ocultos viajando en el JSON). **VERIFICACIÓN**: unitarios nuevos **`scripts/test_cuentas_pago_campos.ts` 26/26 TODO OK** (teléfono ausente en 6 métodos no-móvil y presente en móvil, saneo de parsePaymentAccounts con el JSON legacy exacto del bug Banesco/Provincial, línea Banco recortada en 4 formatos + banco=puro número omitido + banco sin Cuenta: conservado, regresión móvil/zelle/binance/cashea/transferencia intactas); **E2E nuevo contra dev real `scripts/e2e_transferencia_banco.py` 31/31 TODO OK** (evento con las cuentas legacy exactas del bug + registro transferencia con banco «0134 - Banesco» → BD lo guarda, Pago Móvil conserva el suyo, dupla guarda el banco en AMBAS filas, panel admin expone paymentBank, export Excel con «Banco Emisor» tras «Referencia» con los valores correctos en transferencia/móvil/dupla y fechas aún en texto, guard anti-cédula-duplicada dispara correctamente al repetir persona, limpieza 0 residuales); **verificación VISUAL en navegador real** (Chrome + sesión de corredor por cookie): tarjetas «Transferencia Banesco» y «Transferencia Provincial» SIN «Teléfono» y con «Banco: Banesco»/«Banco: Provincial» limpios + «Cuenta:» intacta, «Pago Móvil Banesco» SÍ con «Teléfono: 0424-776.61.48»; al elegir Transferencia aparece el combobox buscable bajo la referencia (opciones «0102 Banco de Venezuela»… «0134 Banesco»), avanzar sin banco bloquea con «Selecciona el banco desde el que realizaste la transferencia», elegir Banesco llena «0134 - Banesco», envío completo con comprobante → recibo «¡Inscripción Registrada!» con fila «Banco emisor: 0134 - Banesco» y BD `paymentBank='0134 - Banesco'`; en el editor admin el ciclo móvil→transferencia→móvil deja el campo «Teléfono afiliado» VACÍO (dato limpiado, sin guardar); **REGRESIÓN TODO VERDE**: `e2e_metodos_pago 19/19`, `e2e_check_cedula 18/18` (17+1 cleanup), `e2e_notificar_bulk 24/24`, `test_email_siteurl TODO OK`, `test_cuentas_pago_campos 26/26`; tsc **14 preexistentes, 0 nuevos** (baseline exacta); **`next build` OK** (ruta `/api/admin/export/inscripciones` registrada). **NO SE TOCARON**: los 6 métodos/Cashea y sus tarjetas móviles, comprobantes/storage Blob, Turnstile, wizard pasos 1-2, reglamento/liberación, dorsales/categorías/lotización, correos de aprobación/notificación (paymentBank solo se rellena cuando existe), auth/rate-limit, check-cedula, aprobación individual y masiva.
> Anterior: Última actualización: **2026-12-22 — ADAPTACIÓN DEL REGLAMENTO Y LA LIBERACIÓN DE RESPONSABILIDAD PARA CICLISMO/MTB (SOLO RAMA CICLISMO; RUNNING VERBATIM)**: el flujo legal de la plataforma ahora es POR DISCIPLINA de punta a punta, tocando únicamente la rama ciclismo (`sportType="cycling"` / `disciplina="CICLISMO"`) y sin alterar ni un carácter el texto histórico de running. **(1) REGLAMENTO — NUEVO ARTÍCULO 13 «SEGURIDAD, EQUIPO OBLIGATORIO Y CONDUCTA EN RUTA (CICLISMO/DMTB)»** (`src/lib/reglamento.ts`, fuente única de la página pública, del PDF oficial y del snapshot que el wizard hace aceptar — ES+EN): CASCO OBLIGATORIO (casco certificado y correctamente abrochado durante TODA la competencia, de la largada a la meta; rodar sin casco o suelto impide la participación en la largada y acarrea DESCALIFICACIÓN inmediata en el recorrido); BICICLETA EN BUEN ESTADO (responsabilidad exclusiva del participante: bicicleta adecuada a la modalidad inscrita — MTB/ruta/gravel — y en buen estado mecánico y de seguridad: frenos, llantas, dirección, transmisión, revisada antes de la largada; la Organización puede retirar de la línea de salida cualquier bicicleta que considere insegura); EQUIPO OBLIGATORIO (en MTB el manubrio debe llevar tapones/bar-ends en sus extremos; número de manubrio totalmente visible y chip colocado exactamente como lo exige el Artículo 7; PROHIBIDO usar audífonos/auriculares y llevar el teléfono en la mano durante toda la rodada); CONDUCTA EN RUTA (circular en línea sin zigzag ni bloqueo, adelantar con seguridad y solo donde las condiciones lo permitan, ceder inmediatamente el paso cuando sea indicado, NUNCA agarrarse de vehículos ni recibir empuje de ellos, respetar señalización/voluntarios/comisarios/autoridades de tránsito, precaución extrema en descensos y zonas técnicas, normas de circulación en tramos abiertos, prohibida la asistencia técnica o física externa fuera de los puntos oficiales de apoyo salvo emergencias); SANCIONES (retiro del recorrido o descalificación inmediata + informe formal y envío a la Federación Venezolana de Ciclismo descrito en el Artículo 9; el participante responde exclusivamente por los daños o lesiones que cause una rodada temeraria). **El reglamento de ciclismo pasa a 13 artículos y RUNNING conserva EXACTAMENTE sus 12** (`REGLAMENTO_TOTAL_ARTICULOS=12` base + `REGLAMENTO_TOTAL_ARTICULOS_CICLISMO=13`); además los Artículos compartidos 6/8/10 reciben VARIANTES POR DISCIPLINA con vocabulario ciclístico («El número de manubrio (dorsal)…», «ceder el chip a otro ciclista», «REINGRESO POR META PARA BUSCAR A OTRO CICLISTA» — la frase histórica «quien cruzó, cruzó» se conserva en ambas), mientras running mantiene VERBATIM «número de corredor (dorsal)», «ceder el chip a otro corredor» y «REINGRESO POR META PARA BUSCAR A OTRO CORREDOR». **(2) LIBERACIÓN DE RESPONSABILIDAD por disciplina** (`src/lib/waiver.ts` — alimenta la página `/eventos/[slug]/liberacion`, el PDF de descarga directa `GET /api/events/[slug]/liberacion/pdf` y los enlaces del correo de aprobación; los 2 llamadores ya pasaban `disciplina: disciplinaLabel(event.sportType)`, ahora el generador la usa): **COMPACTO (1 hoja carta)** — ciclismo recibe línea de encabezado «Disciplina: Ciclismo (MTB/Ruta)» y 7 cláusulas (nueva **cláusula 2 «Casco y bicicleta»**: casco certificado abrochado toda la competencia + bicicleta en buen estado mecánico + respeto a normas de circulación/señalización/instrucciones; riesgos ampliados en la cláusula 3 con los propios del ciclismo/MTB — colisiones con otros ciclistas/vehículos/obstáculos, fallas mecánicas, terreno o vía; cláusula 6 «No transferibilidad y chip» con número de manubrio, chip y PVC, devolución obligatoria en la zona de meta y **$50.00 USD de reposición** por extravío/daño/corte/modificación del PVC o del chip — coherente con el Artículo 7; destreza técnica sobre la bicicleta en la cláusula 1), mientras **running conserva VERBATIM sus 6 cláusulas históricas byte a byte** (verificado contra `git HEAD`). **LARGO (documento íntegro)** — ciclismo: vocabulario «la Competencia» (sin «la Carrera»), cláusula 6 «CASCO, BICICLETA Y RODADA», riesgos ciclísticos en la cláusula 7, cláusula 10 «NO TRANSFERIBILIDAD Y CHIP» con devolución + $50 USD, y 10 cláusulas numeradas; running mantiene su texto histórico íntegro (9 cláusulas, «la Carrera», sin casco). Espejo en `src/components/LiabilityWaiver.tsx` con prop opcional `disciplina` (comportamiento legacy sin cambiar). **(3) WIZARD (Paso 3)** (`RegistrationWizard.tsx`): con eventos ciclismo la descripción del check de Liberación añade los riesgos propios de la rodada (caídas/colisiones/fallas mecánicas + casco y bicicleta en buen estado) y la del check del Reglamento dice «sus 13 artículos (incluido el Artículo 13 de casco, equipo obligatorio y conducta en ruta de ciclismo/MTB)»; **el texto de running quedó idéntico al anterior**. **VERIFICACIÓN**: unitarios nuevos **`scripts/test_reglamento_liberacion_ciclismo.ts` TODOS OK** (70 checks: Art. 13 ES/EN completo, Art. 6/8/10 ciclismo, running 12 artículos sin vocabulario ciclismo con sus cláusulas históricas, doc 13 vs 12 artículos, compacto/largo ciclismo y running verbatim); **output RUNNING del waiver BYTE-IDÉNTICO a HEAD** (comparado programáticamente contra `git show HEAD:src/lib/waiver.ts`); regresión **`test_cronometraje_ciclismo.ts` 48/48** (Art. 7 de la Tarea D intacto), **`test_pdfs_vbr.ts` TODO OK** (aserción ciclismo actualizada 12→13 + 4 expectativas obsoletas del compacto ya fallaban ANTES en HEAD y se realinearon al texto actual), **`test-rediseno-reglamento.ts` OK**, **`test-waiver-pdf.ts` OK** (1 página plantilla/dupla), **`test_email_siteurl.ts` TODO OK**; **E2E contra `next start` real**: reglamento_aceptacion (running) TODO OK (400 sin aceptación, 201 con aceptación + snapshot sha256/8490 chars con artículos 1–12), **metodos_pago 19/19 TODO OK**, **check_cedula 18/18 OK** (0 filas residuales); tsc **14 preexistentes, 0 nuevos** (baseline exacta); `next build` OK. Snapshot de auditoría (`Registration.reglamentoVersion/Snapshot`) se regenera solo para inscripciones NUEVAS — el histórico queda intacto. **MAPEO POR DISCIPLINA corregido (fix `6033da9`)**: el flujo ciclismo solo disparaba con `sportType="cycling"` exacto, pero el panel admin ofrece **MTB («mtb») y Ciclismo («ciclismo»)** — nuevo `esSportCiclismo()` en reglamento.ts con el MISMO criterio que `clubesParaDisciplina` (ciclismo/mtb/mtb-ruta/cycling) y adoptado por `disciplinaOf`, `disciplinaLabel` (waiver-doc), el gate del correo de aprobación (mtb/ciclismo → guía MTB + devolución/$50) y los textos del wizard Paso 3; running/trail/atletismo/triatlon/multi/vacío siguen mapeando RUNNING exactamente como antes (test_cronometraje_ciclismo 48/48 intacto). **NOTA DE DATOS PRODUCCIÓN**: el evento real «2DA EDICION DIVINA PASTORA MANGOCENTER» tiene sportType=running CORRECTO (sus distancias son CARRERA 10K + CAMINATA 5K) — el flujo ciclismo/Artículo 13 aplica cuando el organizador configure un evento con Tipo de Deporte MTB o Ciclismo. **FIX COLATERAL DE LA VERIFICACIÓN (commit `33b973b`, bug PREEXISTENTE)**: en Next 16 los params de las PÁGINAS viajan SIN decodificar (%20 literal) mientras los API handlers sí los reciben decodificados — la página /eventos/{slug}/liberacion mostraba «Evento no encontrado» para slugs con espacio (San Sebastián) aunque los API resolvieran; fallback mínimo con decodeURIComponent en la página y en loadWaiverContext (waiver-doc.ts, también repara el PDF firmado), sin cambio alguno para slugs que ya funcionaban — reproducido y verificado localmente con evento de prueba borrado. **VERIFICACIÓN SOLO-LECTURA EN PRODUCCIÓN 19/19 TODO OK** (`scripts/verify_produccion_ciclismo_legal.py`, sin crear ni tocar datos): running San Sebastián con reglamento de 12 artículos verbatim (SIN Art. 13/casco/manubrio, cláusulas corredor/dorsal y empeine/trenzas íntegras) + liberación con cláusulas históricas; bundle JS deployado con los textos ciclísticos del wizard («sus 13 artículos…», riesgos de rodada) y los de running; health/home 200. **NO SE TOCARON**: flujo de pago y 6 métodos/Cashea, comprobantes/storage Blob, Turnstile, dorsales, categorías, correos (solo el contenido disciplinario de los documentos que enlazan), panel admin, auth/rate-limit, check-cedula. ⚠️ Usuario: revocar el PAT entregado por chat y rotar ADMIN_PASSWORD. Pendiente: decisión de activar Cashea en San Sebastián / La Ruta de la Campaña + datos de cuenta Cashea por evento.
> Anterior: **2026-12-22 — INSTRUCCIONES DE CRONOMETRAJE CICLISMO/MTB (WEB + CORREO): DEVOLUCIÓN OBLIGATORIA Y PENALIZACIÓN DE $50 USD POR DAÑO O MODIFICACIÓN DEL PVC**: se alinean el reglamento y el correo de aprobación con la guía oficial de VBR «Cómo colocar tu chip y número» (poster oficial, ahora en `public/chip-guia-mtb.jpg`). **(1) REGLAMENTO — Artículo 7 por disciplina** (`src/lib/reglamento.ts`, fuente única que sirve la página pública del evento, el PDF oficial y el snapshot que el wizard hace aceptar): para `sportType="cycling"` la cláusula de colocación DEJA de ser la de running y pasa a la guía MTB completa (ES+EN): chip electrónico RFID integrado en la **PARTE TRASERA del número de manubrio**; UBICACIÓN CORRECTA (número PLANO al frente del manubrio/volante mirando hacia el frente, sujeto con amarras plásticas/tirrajes por los orificios superiores e inferiores, cables de freno o cambios por detrás NUNCA tapándolo al frente); ¡CUIDA TU CHIP! (NUNCA dobles/enrolles/arrugues el número — doblarlo rompe la antena interna; NUNCA perfores el área del chip ni lo recortes/piques con tijeras; NUNCA lo retires del número); COMPROBACIÓN (visible, plano y mirando hacia adelante; mal colocado el sistema podría NO registrar el tiempo — responsabilidad exclusiva del participante, sin derecho a reclamo, texto histórico conservado); y cláusula nueva **«DEVOLUCIÓN OBLIGATORIA Y PENALIZACIÓN ($50 USD)»**: chips propiedad de Venezuela Bike and Run, DEBEN devolverse al finalizar la competencia en la zona de meta, estrictamente prohibido modificar/cortar/picar/perforar/despegar el PVC, extravío/daño/corte/modificación del PVC o del chip → **$50.00 USD por concepto de reposición** (complementa la garantía histórica cédula/depósito 50 $ del mismo artículo, intacta). RUNNING conserva VERBATIM su cláusula histórica (empeine/trenzas, sin doblar ni perforar) y NO recibe texto de ciclismo. **(2) CORREO DE APROBACIÓN por disciplina** (`src/lib/email.ts`): `ApprovalEmailData.eventSportType` nuevo (pasado desde las 3 puertas de aprobación: PATCH individual `/api/admin/registrations/[id]`, rápida `/quick` y masiva `/bulk` — las 3 leen `event.sportType` de BD); con `cycling` el correo muestra la sección roja **«Instrucciones importantes de cronometraje (Ciclismo)»** (los 3 puntos numerados + imagen `chip-guia-mtb.jpg` servida del dominio que aprobó, patrón siteUrl existente) y una **caja roja de borde fuerte «⚠️ Devolución obligatoria y penalización ($50 USD)»** con las 3 líneas (propiedad/devolución en meta; prohibido tocar el PVC; $50.00 USD de reposición resaltado); con running/triathlon/sin sportType el correo mantiene la guía clásica (empeine/trenzas + `chip-guia.jpg`) VERBATIM — cero cambios visuales para los eventos existentes de running. **VERIFICACIÓN**: unitarios nuevos **`scripts/test_cronometraje_ciclismo.ts` 48/48** (reglamento ciclismo ES/EN completo, running verbatim sin texto MTB, documento completo ciclismo/running, correo cycling con imagen+caja y SIN guía running, correo running/triathlon clásico, disciplina en mayúsculas, `disciplinaOf`); regresión **`test_email_siteurl.ts` TODO OK** (enlaces/PDF/fallback intactos); **E2E contra `next start` real 14/14**: `/api/events/{slug}/reglamento` de un evento ciclismo temporal contiene las cláusulas nuevas y el de un evento running las NIEGA, PDF del reglamento 200 (236KB), `chip-guia-mtb.jpg` 200 image/jpeg; **tsc 14 preexistentes (0 en archivos tocados)**; `next build` OK; vista previa del correo ciclismo renderizada y revisada (título, 3 puntos, pie de imagen y caja de penalización). **NO SE TOCARON**: flujo de pago, 6 métodos/Cashea, comprobantes/storage, Turnstile, dorsales, categorías, panel admin (solo se añadió `eventSportType` al payload del correo), wizard UI, correos de dupla/registro. ⚠️ Usuario: revocar el PAT entregado por chat y rotar ADMIN_PASSWORD. Pendiente: decisión de activar Cashea en San Sebastián / La Ruta de la Campaña + datos de cuenta Cashea por evento.
> Anterior: **2026-12-21 — CORREOS DE DUPLA: RECIBO INDIVIDUAL POR INTEGRANTE + COPIA AL ORGANIZADOR CON MONTOS REALES + REINTENTOS TOLERANTES EN RESEND** (sobre las 3 mejoras del wizard `d02a4ec` y la verificación del storage Blob `607d645`, ya en producción): **(1) RECIBO INDIVIDUAL PARA CADA INTEGRANTE** (register-dupla → sendPreRegistrationEmail ×2): el integrante 1 recibe su recibo si su correo es válido; el integrante 2 SOLO si el suyo es válido Y DISTINTO (buzón compartido → UN solo recibo, log claro); cada recibo muestra el **MONTO INDIVIDUAL exacto** de lo que eligió ese corredor (kit/maillot propio) con **tasa BCV aplicada y conversión a Bs** (ya congeladas por fila), la fila nueva **«OPCIÓN DE KIT»** («Con maillot/franela (talla X, +$N incluidos en tu monto)» / «Sin maillot» / «…incluida» — helper `kitLabelDe` cubre maillot×OPTIONAL/INCLUDED y franela×OPTIONAL/INCLUDED, NONE sin maillot no tiene kit) y una **caja azul de contexto** con el texto pedido: «Este recibo corresponde a tu inscripción individual dentro de la dupla. Total pagado por la dupla: $XX.XX USD (Bs. XX)» — total real de la dupla = suma de las 2 filas congeladas, nunca 2×. **(2) COPIA AL ORGANIZADOR** (sendOrganizerNotificationEmail + `isDupla`): mantiene la tabla con ambos integrantes y añade columnas **«Kit / Talla»** y **«Monto»** (monto individual de cada uno en su fila, divisa + Bs a la tasa congelada), línea «Tipo: Inscripción en DUPLA (2 integrantes — pago conjunto)» y al pie **«Total declarado» = suma real de ambos montos** con aclaración «(suma real de los montos individuales de los 2 integrantes — no es el doble de un solo monto)»; además `cashea` ahora se etiqueta «Cashea (cuotas)» (antes salía crudo). **(3) ENVÍO CONFIABLE EN RESEND** (`enviarConReintentosResend` en email.ts): hasta 3 intentos con espera 1s/3s/7s reintentando SOLO errores transitorios (rate limit 429/`rate_limit_exceeded`, 5xx, fallos de red fetch/ECONNRESET/timeout); errores permanentes (validación, API key, cuota) NO se reintentan; aplicado a `sendPreRegistrationEmail` y `sendOrganizerNotificationEmail` (beneficia también /register y /register-group); los 3 envíos siguen en callbacks `after()` SEPARADOS — si uno falla los demás continúan y la respuesta NUNCA espera correos (0.08s medido). **VERIFICACIÓN**: unitarios nuevos **test-correos-dupla.ts 30/30**; **test-dupla-ciclo.ts REPARADO Y AMPLIADO 33/33** (nuevo `scripts/polyfill-next-als.ts`); **e2e_dupla_correos.py 11/11 NUEVO contra `next start` real**; **e2e_metodos_pago 18 funcionales OK**; tsc **13 preexistentes, 0 nuevos**; `next build` OK. **CONTEXTO DE LA MISMA SESIÓN YA EN PRODUCCIÓN**: verificación real del storage de comprobantes (`607d645`) y las **3 mejoras globales del formulario** (`d02a4ec`) — **18/18 en producción** con `scripts/verify_produccion_mejoras.py`. **NO SE TOCARON**: los 6 métodos de pago y Cashea (solo etiqueta en el correo), comprobantes/storage, Turnstile, reglamento, dorsales, categorías, panel admin, wizard UI. ⚠️ Usuario: revocar el PAT entregado por chat y rotar ADMIN_PASSWORD.
> Anterior: **2026-12-04 — CATEGORÍA DISCAPACIDAD POR DISTANCIA (Task B, sobre las reglas de aislamiento por pestaña de Task A)**: categoría para **personas con discapacidad** que el organizador activa de forma **INDEPENDIENTE en cada pestaña de distancia**. **(1) Admin** — en el panel de la distancia (junto a "Activa") checkbox "Categoría Discapacidad en esta distancia" (`EventDistance.discapacidadEnabled`); al activarlo el formulario **garantiza la fila "Discapacidad"** (Mixto, 0–99, precio de la pestaña, sin lote) en la tabla de ESA pestaña (`Category.isDiscapacidad`; se puede editar, cambiar el género en la fila, clonar para variantes M/F o cambiar el precio); la fila lleva insignia morada, la pestaña un chip "Discapacidad"; presets/plantillas que reemplazan la pestaña vuelven a garantizar la fila; al desactivar NO se borra nada (el público deja de ver la casilla). **(2) Wizard público** — la casilla **"Persona con discapacidad"** SOLO aparece si la distancia elegida la tiene habilitada; sin marcarla las categorías Discapacidad NUNCA entran al pool (nadie cae en ellas por error); marcada, la categoría asignada es la Discapacidad de ESA pestaña (género exacto > Mixto, nombre del cliente si coincide) y la tarjeta muestra "Todas las edades (fecha de nacimiento real) · tu edad real: N años"; al cambiar a otra distancia la casilla se limpia. **(3) Servidor** — POST /register acepta `discapacidad` (400 con mensaje claro si la distancia no la tiene o no se eligió distancia); resuelve la categoría Discapacidad de la pestaña (si el organizador borró la fila la inscripción NO se bloquea: queda marcada con categoryId null y nombre "Discapacidad"); guarda **`Registration.discapacidad` = marcador explícito** independiente del nombre de la categoría; **fecha de nacimiento y edad REALES intactas**; registro grupal e inscripción rápida marcan el flag si la categoría elegida es Discapacidad. API pública /categories expone `distances[].discapacidad` y `categories[].isDiscapacidad`. **(4) Admin inscripciones** — insignia morada "Discapacidad" en la lista (junto a la categoría) y en el detalle; **columna "Discapacidad" (Sí/No) en el export Excel** tras "Categoría". **Compatibilidad**: clientes antiguos que no envíen los campos nuevos no apagan los flags (se conservan los guardados); DDL idempotente (3 columnas nuevas vía EXPECTED_COLUMNS, sin db push). Fix colateral: el registro grupal repartía la MISMA referencia de pago a todas las fichas y chocaba con el índice único (eventId, paymentRef) → ahora cada ficha lleva `ref-1, ref-2…`. Verificación: **59/59 test-discapacidad.ts** (bun; helpers puros, fila garantizada, validación, /categories, registro 201/400, variante F/Mixto, fila borrada, grupal, rápida, distancias/bulk con cliente viejo, lista y export Excel) + regresión verde (category-sync 20/20, bib-lots 21/21, bib-blocks 29/29, free-distances 24/24, legacy 12/12, password-reset 41/41) + build OK + 9 errores tsc preexistentes (0 nuevos) + navegador real (admin: toggle/chip/fila con insignia; wizard: casilla en 5K, oculta en 10K, tarjeta Discapacidad con edad real, envío real → inscripción con flag true y fecha real).
> Anterior: **2026-12-04 — RECUPERACIÓN DE CONTRASEÑA "¿OLVIDASTE TU CONTRASEÑA?" (Task C)**: flujo completo para las cuentas de la comunidad (User, NO el admin — el acceso admin sigue separado con ADMIN_PASSWORD y sin exposición pública): **(1) Pantalla de solicitud** — enlace "¿Olvidaste tu contraseña?" en /iniciar-sesion → nueva página pública `/olvidar-contrasena` (mismo estilo dark) que pide el correo; **(2) Token seguro + envío** — POST `/api/auth/recuperar-contrasena` genera un token crudo de 32 bytes base64url que SOLO viaja en el enlace `/restablecer-contrasena?token=…`; en Turso se guarda únicamente su hash SHA-256 (tabla nueva `PasswordResetToken`: userId, tokenHash único, expiresAt = 1 h, usedAt) — una fuga de BD no permite usar los enlaces; ANTI-ENUMERACIÓN: la respuesta es idéntica exista o no el correo (mensaje dependiente SOLO de RESEND_API_KEY); re-solicitud invalida los tokens previos sin usar; envío con `sendPasswordResetEmail` (nuevo, src/lib/email.ts, patrón de degradación existente: sin RESEND_API_KEY el mensaje público indica claramente que "el envío de correos está en configuración" y que un administrador puede asignar clave temporal); **(3) Pantalla de nueva contraseña** — `/restablecer-contrasena?token=…` valida el token (genérico si inválido/expirado/usado), pide nueva contraseña + confirmación (mínimo 6, misma regla del registro), guarda scrypt salt:hash (mismo esquema `hashPassword` de user-auth.ts), marca usedAt e invalida cualquier otro token pendiente del usuario; **(4) Panel admin "Usuarios" NUEVO** — página `/admin/usuarios` + API `/api/admin/users` (GET lista con búsqueda q= por correo/nombre, nunca expone passwordHash) y PATCH `/api/admin/users/[id]` (asignar contraseña escrita por el admin o generar temporal legible de 8 chars sin 0/O/1/I que se muestra UNA sola vez para copiar; invalida tokens pendientes) — es el rescate oficial mientras RESEND_API_KEY no esté configurada; enlace añadido a la sidebar (icono Users tras Inscripciones); rate limits dedicados (passwordRecovery 5/15 min, passwordReset 10/15 min por IP). Tabla `PasswordResetToken` creada por DDL idempotente en db.ts (sin db push — protege mtbProfile). Verificación: **41/41 unitarios E2E nuevos (test-password-reset.ts: roundtrip token/hash, expiry, anti-enumeración byte a byte, re-solicitud invalida, token usado/expirado/falsificado → 400 genérico, contraseña corta, scrypt valida nueva y rechaza vieja, admin 401/PATCH temporal/PATCH manual/404, cascade al borrar usuario) + regresión verde (category-sync 20/20, bib-lots 21/21, bib-blocks 29/29, free-distances 24/24, legacy 12/12) + build OK + 9 errores tsc TODOS preexistentes (0 en archivos nuevos) + navegador real 4 fases: formulario → mensaje verde "envío en configuración", reset sin token → "Enlace incompleto", token válido → "Contraseña actualizada", login con la nueva contraseña → /mi-perfil**.
> Anterior: **2026-12-04 — GENERADOR DE CATEGORÍAS: 4 AJUSTES DE RAPIDEZ (Task D)** (commit `664bc3e`): pedido por el organizador "para trabajar más rápido y sin errores" en el generador y la tabla de categorías (`EventFormPage.tsx`, módulo definitivo de crear/editar eventos; el Dialog viejo de la lista es código muerto): **(1) SINCRONIZAR NOMBRE ↔ EDAD** — al editar el Nombre de una fila, si contiene un rango claro ("15-18", "Elite 18-24 M", "30 – 34", también abierto "19+"/"60+") la columna Edad se actualiza SOLA (minAge/maxAge) — se acabó el "15-18 en Nombre y 18-24 en Edad"; el parser `parseAgeRangeFromName` excluye falsos positivos (km "10K", "5-10K", años "2024-2025"; edades acotadas 0–120, cerrado exige min<=max) y NO toca nombres sin rango; **(2) BOTÓN CLONAR por fila** — icono Copia junto a ↑/↓/Eliminar: duplica la categoría en la pestaña activa como "… (copia)" INSERTADA DEBAJO del original, con edades/género/km/precio idénticos, SIN id y SIN lote de dorsales (cero riesgo de solapar rangos; se reparten después con Dorsales y Cajas); **(3) GÉNERO COMPLETO SIN RECORTES** — el Select de la fila pasaba de "Masculin…/Femenin…" por ancho fijo de 92px (44px útiles para texto); ahora 120px (medido en navegador: texto 55px, isClamped=false) + columna de encabezado a 132px — Masculino/Femenino/Mixto se leen completos y se cambian con un clic; **(4) MIS PLANTILLAS GUARDADAS (reutilizables)** — nuevo panel ámbar "Mis plantillas guardadas" en el módulo de categorías: además de generar cada 5/10 años, el organizador puede GUARDAR la pestaña actual como plantilla con nombre (POST/GET/DELETE `/api/admin/category-templates`, solo admin) y aplicar un clic más tarde en CUALQUIER evento o distancia; modelo nuevo `CategoryTemplate` (schema.prisma + DDL `CREATE TABLE IF NOT EXISTS` en db.ts + EXPECTED_COLUMNS, migración idempotente — db push manual NO usado para evitar el drop de mtbProfile); las filas se guardan normalizadas (sin ids ni lotes; gender fuera de M/F → MIXTO; max<min corregido; nombre recortado a 80) y APLICAR una plantilla SOLO reemplaza las categorías de la PESTAÑA ACTIVA (aislamiento por distancia intacto — las demás pestañas y eventos nunca se tocan), con pista visible y toast que nombra la pestaña. Verificación: **20/20 unitarios nuevos (test-category-sync.ts: rangos cerrados/abiertos/falsos positivos/bloques limpios con clon/normalización API) + regresión verde (bib-lots 21/21, bib-blocks 29/29, free-distances 24/24, legacy-migration 12/12) + API E2E real (401 sin sesión, POST/GET/DELETE, rechazo de plantilla sin nombre) + build OK + 9 errores tsc TODOS preexistentes (0 en archivos tocados) + navegador real: generar 5 años → renombrar "18-24 M"→"16-19 M" (Edad se actualizó sola), "60+ M"→"65+ M" (Edad "65+"), Clonar insertó "(copia)" debajo sin dorsales, plantilla guardada ("Test E2E cada 10 · 19 cat.") y aplicada restaurando exactamente las 19 filas sin lotes, género "Masculino" completo (55px/120px, sin clamp)**.
> Anterior: **2026-12-03 (noche II) — DISTANCIAS LIBRES + FIX VISUAL DORSALES** (commit `b55673a`): refinamientos del módulo de distancias/categorías pedido por el usuario: **(1) DISTANCIAS LIBRES** — el km competitivo era OBLIGATORIO y limitado 1–42 (la "lista cerrada" percibida: "1 Milla" sin km o ultras >42K no cabían); ahora `normalizeDistanceKm` acepta cualquier valor positivo (cota anti-typo 999, 2 decimales), el km es OPCIONAL en TODAS las pestañas y `validateDistancesPayload` ya no lo exige — la etiqueta libre es lo que ve el público ("1 Milla", "2K", "3K", "6K", "10K", "21K", la que escriba), cada una con su pestaña/bloque independiente; parseo legacy sin tope 42; **(2) categorías/plantillas aisladas POR DISTANCIA** (ya existía desde `c4499d1`) — reforzado con pista visible "las plantillas y los botones Generar SOLO llenan la pestaña seleccionada" y toast del generador que nombra la pestaña activa; género cambiable con un clic en la fila (ya existía, verificado); **(3) FIX VISUAL panel "Dorsales y Cajas"** — reestructurado en 2 filas (controles arriba: tamaño 100/150/otro + "Empezar en" + asignación automática; explicación debajo a TODO el ancho) eliminando el espacio vacío y el texto aplastado a la derecha (medido en navegador: párrafo 812/846px, bajo los controles); lógica de bloques limpios sin partir cajas intacta; **(4) formulario público** (ya existía) verificado en navegador real: tarjetas por distancia con USD+Bs y categoría ÚNICA asignada por fecha de nacimiento × género dentro de la pestaña (1995 + Masculino + 50K Ultra → ELITE 18-39 bloqueada). Verificación: **24/24 unitarios nuevos (test-free-distances.ts) + 21/21 E2E HTTP nuevo (smoke-free-distances-e2e.ts: "1 Milla" km null y 50K >42 guardadas, categorías bulk por distanceId sin fuga entre pestañas, fuera de rango → null, género PUT en línea, idempotencia) + regresión verde (bib-lots 21/21, bib-blocks 29/29, legacy-migration 12/12, window 16/16, smoke-legacy 11/11) + build OK + 9 errores tsc TODOS preexistentes (0 en archivos tocados) + verificación VISUAL con navegador real**. ⚠️ Usuario: revocar en GitHub los tokens entregados antes en el chat; opcionales en Vercel: `CRON_SECRET`, `AUTH_SECRET`, `RESEND_API_KEY`.
> Anterior: **2026-12-03 (noche) — 4 FALLOS DEL MÓDULO DE EVENTOS (distancias/categorías/dorsales) FIX COMPLETO**: reporte del usuario sobre MMISS (Media Maratón Internacional de San Sebastián): (1) el formulario público no mostraba selector de distancia ni filtraba categorías por edad/género; (2) el admin no tenía pestañas por distancia; (3) el género de una categoría no se podía cambiar sin borrarla; (4) había DOS controles separados ("Tamaño de caja de entrega" y "Dorsales por categoría") y los lotes partían cajas en varios rangos. **Causa raíz 1+2**: MMISS es un evento LEGACY — guarda sus distancias como TEXTO (`distance: "6K, 10K, 21K"`) y tiene CERO filas `EventDistance`; todo el módulo (selector público, pestañas admin, filtro edad×género por pestaña) solo aparece con pestañas — el código NUNCA estuvo roto. **Fix**: migración automática IDEMPOTENTE `ensureLegacyDistanceTabs()` (nueva `src/lib/legacy-distances.ts`) que convierte el texto en pestañas reales (precio/moneda heredados, cupo propio 0, categorías generales intactas como respaldo) la primera vez que el evento se carga — invocada desde las 3 puertas: API pública del evento, API de categorías del wizard y página de edición del admin; eventos de UNA distancia (LA RUTA "18K") quedan en modo clásico SIN tocar. **Fix 3**: género editable CON UN CLIC en la fila (Select Masculino/Femenino/Mixto estilo badge) — y el gender vacío legacy ("LIBRE FEMENINO" con "") se muestra como MIXTO al cargar el editor para que se corrija con un clic. **Fix 4**: panel UNIFICADO "Dorsales y Cajas" — el tamaño de caja (100 → 1–99, 100–199…; 150 → 1–149, 150–299…; Otro) ES el bloque de cada categoría, con "Empezar en" y asignación automática alineada a caja (`computeBoxAlignedBlocks`) — NINGÚN bloque cruza una caja; se retiraron los 2 paneles viejos y el botón "Auto-calcular lotes" (partía cajas). Verificación: **29/29 unitarios nuevos (bloques+parseo) + 12/12 integración de migración + 16/16 ventana + 21/21 bib-lots + E2E HTTP 11/11 con servidor de producción local (evento legacy → 3 pestañas visibles en ambas APIs, idempotente) + build OK + 9 errores tsc TODOS preexistentes (0 nuevos)**. ⚠️ Usuario: revocar en GitHub los tokens entregados antes en el chat; opcionales en Vercel: `CRON_SECRET`, `AUTH_SECRET`, `RESEND_API_KEY`.
> Anterior: **2026-12-03 (tarde) — FIX: LA FOTO DE LOS EVENTOS NO CARGABA EN /eventos** (commit `a04527c`): reporte del usuario con captura (cards de MEDIA MARATÓN y LA RUTA en degradado, badge de categoría VACÍO). **Causa raíz triple**: (1) la página `/eventos` usa su propio componente `EventListCard` que SOLO pintaba imagen inline base64 — pero la lista `/api/events` es liviana (~50KB) y NO envía base64: la foto existe en BD (endpoint `/api/events/[slug]/image` devuelve 200 image/jpeg) y la tarjeta nunca la pedía; (2) el Badge de categoría salía VACÍO porque el modelo Event no tiene columna `category` (solo `sportType`) y la lista tampoco la manda — la portada ya lo sufría también; (3) `hasImage` contaba CUALQUIER valor no vacío, y hay imageUrl históricos basura de ~20 caracteres → habría `<img>` rota. **Fix**: `EventListCard` ahora usa el MISMO mecanismo de la portada (`hasImage` → `/api/events/[slug]/image?v=updatedAt`, caché invalidable al editar); nuevo helper compartido `sportTypeToCategory()` (running/trail→Carrera, mtb/cycling→MTB, triathlon→Triatlón, virtual→Virtual) derivado en las mapeos de `/eventos`, portada (`EventsSection`) y `EventCard`; `hasImage` ahora exige `LIKE 'data:%'` (coherente con el endpoint, que 404 para lo demás). **Verificado en navegador real**: build de producción local con imagen inyectada → `/eventos` pinta la foto (2560×1440, img complete) + badges "Carrera"/"MTB" correctos, portada sin regresión; 9 errores tsc TODOS preexistentes (0 nuevos); build OK. ⚠️ Usuario: revocar en GitHub los tokens entregados antes en el chat; opcionales en Vercel: `CRON_SECRET`, `AUTH_SECRET`, `RESEND_API_KEY`.
> Anterior: **2026-12-03 (continuación) — ROTACIÓN DE TOKEN + BCV ACTIVADO EN PRODUCCIÓN + FIX after() DEL REFRESH PEREZOSO**: token nuevo verificado (HTTP 200, permiso push). Repo clonado: main = origin/main = `4768603`, working tree limpio — la especificación definitiva (4 puntos + 3 acompañantes) quedó implementada en `fc50389`/`00e92a4`/`4768603`. **HALLAZGO EN PRODUCCIÓN**: `/api/bcv-rate` devolvía null — la tabla `BcvRate` de Turso estaba VACÍA porque el refresh perezoso era un fire-and-forget simple y Vercel serverless CONGELA el proceso al terminar la respuesta (el trabajo en segundo plano muere antes de persistir; local no lo sufre). **Fix** (`src/lib/bcv.ts`): el refresh en segundo plano se registra con `after()` de `next/server` para que el runtime lo espere; fuera de request scope cae al fire-and-forget clásico. Verificado local sobre build de producción con BD vacía: 1ª lectura null → 14 s después USD 932,0864 / EUR 1.012,2924 persistidos; smoke 5 rutas públicas 200 + admin 307; 16/16 + 21/21 unitarios; build OK (9 errores tsc, TODOS preexistentes — 0 en archivos tocados). **ACTIVADO EN PRODUCCIÓN**: primera carga vía `/api/cron/bcv-rates` → USD 932,0864 + EUR 1.012,2924 (fuente oficial ve.dolarapi.com) ya en Turso; `/api/bcv-rate` público ya sirve ambas divisas; el cron diario de las 09:30 Caracas toma el relevo.
> Anterior: **2026-12-03 (madrugada) — TASAS BCV (USD/EUR → BOLÍVARES) + ORDEN EXACTO DEL FORMULARIO**: moneda base configurable USD/EUR por evento y por pestaña de distancia con cálculo automático a tasa BCV; tabla nueva `BcvRate` (una fila por divisa) con actualización DIARIA automática (cron de Vercel 09:30 Caracas + refresh perezoso al leer + respaldo MANUAL del admin con protección de 48 h); panel admin nuevo "Tasas BCV" + tarjeta BCV en el formulario del evento; el formulario público muestra SIEMPRE el monto en Bolívares de la distancia elegida y el servidor guarda el trío exacto al inscribirse (`currency` + `bcvRate` + `totalAmountBs` recalculado SERVER-SIDE — nunca se confía en el cliente); orden exacto del wizard: **Cédula primero (sin precargar datos de sesión) → datos personales + edad → selector de Modalidad/Distancia con cupos, precio y ≈ Bs (tasa BCV) → categoría automática cruzando edad×género contra las categorías de ESA distancia**. Verificado E2E en navegador real: registro EUR 10 € × 1.012,2924 = Bs. 10.122,92 y USD 5 $ × 932,0864 = Bs. 4.660,43 guardados exactos; cruce por distancia con categorías propias ("Libre Varones 21K") y generales. **16/16 unitarios ventana + 21/21 bib-lots + build producción OK; migración idempotente verificada (BcvRate + 3 columnas currency sobre BD existente sin tocar datos).**
> Anterior: **2026-12-03 (noche) — MÓDULO DEFINITIVO DE DISTANCIAS/PESTÁÑAS (1–42 km + recreativa)** (commit `00e92a4`, en producción): pestañas dinámicas por distancia con cupo y precio PROPIOS (cupos vivos y "Agotada" por pestaña), categorías independientes por pestaña (misma categoría permitida en DOS distancias; Única Masc/Fem y Recreativa sin categorías incluidas), dorsales flexibles por pestaña con Caja de 100 visible y unicidad a nivel EVENTO, formulario público con selector de distancia (aplica solo las reglas de esa pestaña), validación server-side de cupo por distancia; tabla nueva `EventDistance` + `Category.distanceId` + `Registration.distanceId/distanceLabel` creadas por auto-migración IDEMPOTENTE y no destructiva. **49/49 API E2E + 26/26 UI E2E + 23/23 regresión ventana + build producción OK.**
> Anterior: **2026-12-03 — 3 FUNCIONES OPERATIVAS: DOC BD + COPIA AL CLIENTE POR RESEND + AUTOPROGRAMACIÓN DE INSCRIPCIÓN (America/Caracas)** (commit `fc50389`, en producción): `BD-MANAGEMENT.md` nuevo, campo `notificationEmails` por evento (correos separados por coma; sin `RESEND_API_KEY` la inscripción NO falla), ventana `registrationOpensAt/ClosesAt/ForceOpen` con aviso público y bloqueo server-side; 16/16 unitarios + 23/23 API E2E + 13/13 UI E2E. ⚠️ El usuario debe REVOCAR los tokens ANTERIORES en GitHub (siguen activos).
> Anterior: **2026-12-02 (housekeeping) — ROTACIÓN DE TOKEN GITHUB** (sin cambios de código): token nuevo verificado (HTTP 200, permiso push), remote `origin` actualizado y refs refrescadas — `origin/main` ya era `dffd3c3`, TODO en producción, cero commits pendientes. ⚠️ El usuario debe REVOCAR el token anterior en GitHub (sigue activo).
> Anterior: **2026-12-02 (continuación) — VERIFICACIÓN EN PRODUCCIÓN + EDAD ABIERTA "19+"** (commits `5a96e5f`/`654a721`): teclado REAL verificado en producción (flecha derecha mueve la tabla lateralmente, flecha abajo verticalmente — eventos de teclado confiables), tablas Eventos/Inscripciones verificadas (la barra aparece solo cuando hay desborde — con pocas filas la tabla cabe, correcto), barrido de regresión completo verde (401s de seguridad, 10 páginas públicas 200, imagen del evento 200 image/jpeg, anti-caché no-store, teléfono header, gate de sesión en inscribirse). El organizador **ya usó la asignación automática en producción** (bloques de 99: 1, 100, 199, 298…). Pulido: columna Edad ahora muestra "19+" para edad abierta (antes "19-999"; el generador usa 999 como "sin tope").
> Anterior: **2026-12-02 — SCROLL HORIZONTAL REAL + ASIGNACIÓN AUTOMÁTICA DE DORSALES POR BLOQUE** (commit `ccc96f4`): tabla de categorías con barra lateral/inferior visibles movible con teclado, bloque "Asignar en orden de la tabla" con dorsales por categoría (10…1000 + Otro sin límite), bloques correlativos guardados al instante vía reorder (`lots` aditivo).
> Anterior: **2026-12-01 (noche) — REVISIÓN DE SEGURIDAD COMPLETA**: 11 puntos débiles corregidos (5 críticos, 6 altos), 32/32 E2E.
> Mantener siempre actualizado tras cada cambio funcional.

---

## 🆕 SESIÓN 2026-12-28 — CUPOS AL PÚBLICO DESDE EL PANEL + BANNER AGOTADO DEPORTIVO + CAMPOS OBLIGATORIOS EN MÓVIL (§CUPOS-PUB)

Pedido del organizador: controlar TODO lo que el público ve de los cupos sin tocar la realidad de la BD, banner «CUPOS AGOTADOS» con más impacto, y campos obligatorios bien visibles en teléfono.

(1) CUPOS AL PÚBLICO — 4 columnas NUEVAS en Event (DDL db.ts + db-init.ts + EXPECTED_COLUMNS con ALTER TABLE idempotente + schema.prisma; migración probada en BD local y corre sola en Turso al primer acceso): `showQuotaBar` (BOOLEAN default 1 — muestra/oculta la barra y el contador «Cupos disponibles»), `publicSpotsRemaining` (INTEGER NULL — número de disponibles que ve el público; NULL = el real), `publicSpotsMax` (INTEGER NULL — cupo máximo que ve el público «X de N»; NULL = el real), `showParticipantsList` (BOOLEAN default 1 — enlace «Ver lista de inscritos (N)»). La tarjeta pública (EventDetailPage) pinta los números de vitrina «25 de 1400» con la barra derivada de esos valores, los avisos de pocos cupos reaccionan al número MOSTRADO (la urgencia funciona), pero el estado AGOTADO del botón y toda la validación de inscripción siguen usando quotaTaken/maxParticipants REALES — el conteo real de Turso queda intacto para el admin y el cronometraje. El widget «Busca tu dorsal» sigue visible aunque se oculte la barra. El enlace de inscritos oculto BLOQUEA también la página /inscritos (GET /api/events/[slug]/participantes responde 403 «La lista de inscritos de este evento no está disponible.» — nadie la abre por URL directa; la vista admin nunca cambia porque lee por otra ruta). APIs: lista pública ?fresh=1 del panel trae los 4 campos (COALESCE para BD viejas), GET público del evento los expone, PUT /api/admin/events/[id] los guarda (booleans 0/1 por fieldMap; los INTEGER NULL van por bloque dedicado con fragmento «= NULL» + sentinel — el interpolador del SET jamás persiste el string 'null'; valores inválidos (negativos/NaN/texto) se IGNORAN sin romper el guardado), POST /api/events (crear) los acepta con los mismos defaults. UI ADMIN en DOS entradas: el editor completo EventFormPage (el que usa el organizador) suma el bloque «CupOS que ve el PÚBLICO (urgencia)» dentro de la tarjeta ámbar «Cupos y cierre por agotamiento» (2 checkboxes + 2 inputs numéricos con placeholder del valor real y ayuda), y el diálogo básico del listado de eventos suma la sección «Cupos al público (urgencia)» con la línea «Real en BD (solo tu control interno)…». EventEditPage precarga los valores al editar (0/1→bool, NULL→«»).

(2) BANNER «CUPOS AGOTADOS» — /public/cupos-agotados-default.svg REESTRENADO: tipografía condensada industrial estilo Hyrox (CUPOS blanco + AGOTADOS en gradiente rojo apilados, sesgo de velocidad skewX(-6), contorno negro + sombra, textLength fija el ancho con cualquier fuente de respaldo, rayas diagonales y subrayado rojo deportivo, logo VBR oficial conservado). El botón inferior «Cupos agotados» pasa de naranja pálido (disabled:opacity-50 del sistema) a ROJO SÓLIDO de alto contraste vía estilo inline (inline gana siempre al CSS del disabled) con h-11.

(3) CAMPOS OBLIGATORIOS EN MÓVIL — RequiredMark del wizard lleva clase `req-star` y globals.css añade el bloque «CAMPOS OBLIGATORIOS»: con `:has()` cada grupo `<div>` con `label` que contiene la estrella se destaca SIN tocar los 30+ campos del JSX — borde slate-500 más definido y contrastado, fondo ámbar sutil MIENTRAS ESTÁ VACÍO (`:placeholder-shown`), rojo dominante con `aria-invalid`, etiqueta en semibold, y en ≤640px targets táctiles de 44px, font 16px (evita el zoom de iOS) y respiración vertical extra. Scoping `.vbr-wizard` (solo el wizard; sin :has() el aspecto actual se conserva sin rotura).

VERIFICADO: E2E NUEVO scripts/e2e_cupos_publico.py 33/33 contra next start real (defaults de evento nuevo; PUT admin con los 4 controles; BD guarda 0/1 y 5/100 con máximo real 20 intacto; lista oculta → 403 con mensaje y visible → 200; la vitrina «5 disponibles» NO gobierna la inscripción — dos 201 con real 18; vaciar inputs → NULL y el público ve los reales; inválidos ignorados; ?fresh=1 trae la config + quotaTaken real); unitarios edades dinámicas y categorías alternativas TODO OK (regresión del commit c02e9f0 intacta), E2E e2e_edades_dinamicas.py 25/25 y e2e_categorias_alternativas.py 41/41; tsc 0 errores nuevos (los 6 preexistentes de src/ sin tocar); next build OK; VISUAL en navegador real PC+móvil: ficha con «25 de 1400», ficha móvil sin barra ni enlace, banner+botón rojo sólido, wizard móvil con obligatorios destacados, fecha 0001 → «2026 años» + «supera 100 años» bloqueado, fecha 2024 → piso dinámico citando la edad mínima, editor del panel con la sección nueva y valores precargados de BD. NO SE TOCARON: flujo de pago y 6 métodos/Cashea, validación de edades/categorías de c02e9f0 (piso dinámico, alternativas, «1 año» singular), dupla/grupo, Discapacidad, dorsales/lotes/cronometraje, correos, Turnstile/rate-limit/auth, tallas por evento, cronograma/mapas/reglamento.

## 🆕 SESIÓN 2026-12-27 — EDADES Y CATEGORÍAS 100% DINÁMICAS ENLAZADAS AL PANEL ADMIN (§EDAD-DIN)

**Pedido del organizador:** la edad mínima del formulario era un valor FIJO quemado en el código («5 años» en el sanity del wizard y `ageToday < 5` en el servidor) que no reflejaba lo configurado en las categorías de cada carrera — una carrera infantil desde 4 o 6 años o una «solo mayores de 15/18» creadas desde el panel habrían seguido bloqueadas por el valor quemado. Nuevo comportamiento: **el formulario y el servidor leen el rango de edad de las CATEGORÍAS activas del evento (fuente única de verdad configurada en el panel admin: minAge/maxAge/género/año de referencia por fila) y se adaptan SOLO, sin tocar código.** El selector de Fecha de nacimiento recibe min/max dinámicos, la validación en vivo y el servidor bloquean cualquier fecha fuera del rango configurado, y las alternativas especiales se cruzan con la edad y el sexo según SU fila del panel. Además «1 año» en singular (nunca «1 años»).

**Implementación (data-driven, cero valores quemados):**
- `src/lib/categories.ts`: NUEVO `edadTexto(n)` (singular correcto, compartido cliente+servidor) + `rangoEdadDesdeCategorias(filas)` (piso = menor minAge de las filas del evento; techo = mayor maxAge efectivo; maxAge 0/≥100 = abierto; `hasCats=false` si no hay filas) + **`validarReglaAlternativaMTB()` GOBERNADA POR LA FILA del panel**: género M/F de la fila manda (el organizador puede crear «E-Bike Femenino» y sale para damas — el mensaje cita «solo para masculino/femenino»), fila mixta («»/MIXTO) = abierta a ambos, y el RANGO EXPLÍCITO de la fila manda en edad (Seguridad 18+, 100 kg 15+, E-bike 15+ según las filas reales del evento); el fallback histórico (Recreativo 25+, E-bike/100 kg solo M) queda SOLO para llamadas sin fila (compatibilidad con las versiones anteriores y el emparejador legacy). `notaAlternativaMTB()` dinámica («Desde N años · Varones/Damas/Mixto · …») y `filtrarAlternativasMTB()` pasa minAge/maxAge de la fila.
- `RegistrationWizard.tsx`: NUEVO `rangoEdad` (useMemo sobre el pool EFECTIVO de la pestaña — el mismo que el bloqueo por categoría — excluyendo filas sintéticas `__…`) + `limitesFechaNacimiento` (min/max del `<input type="date">` derivados del rango: Año Calendario → el más joven que cumple el piso nace el 31/12 de (año del evento − piso), el más viejo del techo el 01/01 de (año − techo); event_day → fecha del evento − N años; aplicado a los DOS campos, titular e integrante 2 de dupla, pasados como props). El sanity de la fecha ya NO contiene el «5 años»: el piso lo impone `ageCategoryIssue` (edad de COMPETENCIA vs rango del panel, con mensaje exacto «no alcanza la edad mínima de esta modalidad (4 años)»); el anti-error tipográfico >100 queda SOLO cuando el techo del evento es abierto (si el organizador cerró el rango por debajo de 100, ageCategoryIssue bloquea con el rango exacto). TODOS los mensajes de edad del wizard usan `edadTexto` (dupla, bloqueos, resumen, «No hay categoría disponible para 1 año», discapacidad, badge…).
- `register/route.ts`: piso DINÁMICO tras cargar el evento — el MENOR minAge de sus categorías (una sola consulta con select minAge/maxAge); sin categorías configuradas → piso LEGADO de 5 (compatibilidad con eventos antiguos sin configuración); comparado contra la EDAD DE COMPETENCIA (misma regla ageCalcMode del evento — un niño que cumple el piso durante el año de la carrera pasa aunque hoy no lo haya cumplido); mensaje exacto «La edad de competencia (3 años) no alcanza la edad mínima del evento (4 años), configurada en sus categorías. No se completó la inscripción.»; el >100 queda como anti-error tipográfico. Rama MTB especial pasa `row.minAge/maxAge` a `validarReglaAlternativaMTB`; mensajes del bloque no-MTB con `edadTexto`.
- `register-dupla/route.ts`: el evento se carga ANTES de validar a los integrantes (la edad mínima es dinámica y depende del evento); `validateMember(m, piso, event)` compara la edad de COMPETENCIA bajo `event.ageCalcMode` contra el piso del evento (misma regla que /register y el wizard); mensaje por integrante con `edadTexto`; sin carga duplicada del evento.
- `register-group/route.ts`: rama MTB especial pasa el rango de la fila; mensaje de rechazo del grupo con `edadTexto`. (El bloqueo dinámico por categorías del grupo ya existía — ageFits — sin cambios de comportamiento.)

**Efecto práctico:** el organizador crea en el panel una categoría «Infantil (4-12)» → el selector de nacimiento solo ofrece fechas dentro del rango (min=2010-01-01, max=2023-12-31 para evento 2027 en 2026) y lo escrito a mano lo bloquea la validación en vivo y el servidor con el motivo exacto; «Adultos (18-59)» → piso 18; «Bebés (1-3)» → piso 1 y «1 año» singular; cambia un rango o el género de una fila → el formulario se adapta al instante (el endpoint /categories es force-dynamic). El panel admin NO necesitó cambios: las categorías YA se editan ahí por fila (minAge/maxAge/género) — son la fuente única de verdad.

**VERIFICADO:** unitarios NUEVOS `scripts/test_edades_dinamicas.ts` 57/57 (edadTexto singular y casos límite; rango desde filas reales — infantil 4+/15+/piso 1/abiertas/sin filas; regla alternativa gobernada por fila — «E-Bike Femenino» OK, fila M vs dama rechaza citando «masculino», Seguridad 18+ rechaza 17, 100 kg 15+ rechaza 13, techo de fila, fallback histórico sin fila intacto, «desde 1 año» singular; notas dinámicas; pool configurable — niño 12 → [] y dupla jamás) + unitario previo `test_categorias_alternativas.ts` TODO OK (compatibilidad 100%); E2E NUEVO `scripts/seed-edades-dinamicas.ts` + `scripts/e2e_edades_dinamicas.py` 25/25 contra next start real (carrera infantil 4+: niño de competencia 6 → 201 con SU fila; niña de 3 → 400 citando «4 años»; 14 → 201 en la fila Junior; carrera 18+: 16 → 400 «18 años», 30 → 201; evento LEGADO sin categorías: 4 → 400 con el piso legado de 5 y 30 → 201 (flujo antiguo intacto); piso 1: bebé de competencia 1 → 201 con SU fila Bebés; género/waiver/reglamento snapshot intactos); REGRESIÓN TODO VERDE: `e2e_categorias_alternativas.py` 41/41 (La Ruta intacta — las filas reales del evento ya llevaban las reglas: Recreativo M 25+, 100 kg/E-bike M 15+, Seguridad mixta 18+ → mismo resultado que antes con la regla ahora saliendo del PANEL), `e2e_edad_competencia.py` **33/33 REPARADO** (le faltaba `reglamentoAccepted` en los payloads — requisito cf72661 que lo había vuelto obsoleto — y su aserción del motivo de dupla actualizada: el piso dinámico rechaza al menor con el mensaje exacto del panel, mismo 400), `e2e_dupla_correos.py` 9/9, `e2e_tallas_evento.py` 37/37; tsc 14 preexistentes (0 nuevos); `next build` OK; VERIFICACIÓN VISUAL en navegador real con sesión: evento infantil → input fecha min=2010-01-01/max=2023-12-31 y un niño de 3 muestra en vivo «no alcanza la edad mínima de esta modalidad (4 años)»; evento piso 1 → min=2024-01-01/max=hoy y nacimiento 2026-03-15 muestra **«1 año»** en singular; La Ruta → input max=2012-12-31 (piso 15, techo abierto → sin min), Paso 2 con las 4 alternativas y notas DINÁMICAS desde las filas («Desde 25 años · Varones», «Desde 15 años · Varones · peso auto-declarado», «Desde 15 años · Varones» E-Bike, «Desde 18 años · Mixto · personal de seguridad»), selección de E-Bike → badge «Elegida por ti» + «tu categoría por edad sigue siendo Máster A Varones (30-39)» + RESUMEN al instante, cambio a Femenino → SOLO Organismos de Seguridad (E-bike/100 kg/Recreativo desaparecen al instante); BD local restaurada al estado commiteado (0 residuales; las suites con seed auto-limpian al re-ejecutar).

**NO SE TOCARON:** flujo de pago y 6 métodos/Cashea, wizard fuera de los diagnósticos de fecha/categoría, dupla (flujo y selector intactos — solo su validación de piso), Discapacidad (casilla y filas 0-99 intactas — nunca bloquean), cálculo de edad de competencia (Año Calendario/event_day intacto), lote de dorsales por evento y su asignador, correos, reglamento/liberación, importador, panel admin, auth/rate-limit/Turnstile, tallas por evento, cronometraje ChuckScore/IPICO/RACE RESULT 14 (leen el mismo campo `category`/`categoryId`).

---

## 🆕 SESIÓN 2026-12-26 — CATEGORÍAS ALTERNATIVAS MTB/CICLISMO — LA RUTA DE LA CAMPAÑA ADMIRABLE

**Pedido del organizador:** en el formulario de La Ruta de la Campaña Admirable (ciclismo, vzlabikeandrun.com), el sistema encasillaba al corredor en UNA sola categoría por edad sin dejarle ver ni elegir las otras donde también califica. Nuevo comportamiento: el formulario sugiere la categoría principal por edad (regla de año calendario intacta) y muestra un bloque **«Otras categorías disponibles para ti»** con las alternativas compatibles como opciones seleccionables — sin bloquear el envío, sin pisar el campo guardado en BD/Turso (`Registration.category`/`categoryId`) y sin cambiar los reportes de cronometraje (ChuckScore / RACE RESULT 14 leen el mismo campo).

**Reglas implementadas (idénticas en cliente y servidor):**
- **Masculino (Caballeros):** base por edad + alternativas: **Recreativo** desde los 25 años (ej. 30 años ve su categoría de edad y puede elegir Recreativo); **100 kg** como alternativa auto-declarada por el corredor (solo varones); **E-bike SOLO masculino** (jamás se ofrece ni se acepta en femenino); **Organismos de Seguridad** para personal de seguridad.
- **Femenino (Damas):** base por edad Sport 15-29 / Máster A 30-39 / Máster 40+ (filas del evento, data-driven) + alternativa **Organismos de Seguridad** en cualquier rango de edad. **SIN E-bike, SIN Recreativo, SIN 100 kg.**
- Al cambiar edad o sexo las alternativas se recalculan al instante (`useMemo`); si la alternativa elegida deja de aplicar, el wizard vuelve solo a la categoría por edad.

**Implementación:**
- `src/lib/categories.ts`: `tipoCategoriaEspecialMTB()` (detección data-driven por NOMBRE de la fila, tolerante a acentos/variantes: «Recreativa», «100 Kilos», «E-Bike», «Bicicleta Eléctrica», «Organismos de Seguridad del Estado», «Policía», «Bomberos»…), `validarReglaAlternativaMTB()` (regla de negocio compartida), `filtrarAlternativasMTB()` (pool de la pestaña, excluye duplas/discapacidad/sintéticas), `notaAlternativaMTB()`. `getMTBCategoryOptions()` (legacy MTB codes): E-bike ya NO sale en femenino.
- `RegistrationWizard.tsx`: `categoriaSugerida` (mismo criterio histórico de auto-asignación) + `alternativasCategoria` + `esEleccionManual`; el efecto de auto-asignación RESPETA la elección manual mientras siga vigente y revierte sola si deja de aplicar; Paso 2 con badge «Elegida por ti» (azul) vs «Asignada automáticamente» (rojo), bloque azul «Otras categorías disponibles para ti» con RadioGroup (alternativas + «Volver a mi categoría por edad»), notas por tipo y precio de la fila.
- Servidor (`register/route.ts` + `register-group/route.ts`, rama MTB con categorías de BD): si el nombre elegido es una categoría especial manda la REGLA DE NEGOCIO (mismo `validarReglaAlternativaMTB`) — el rango de edad de la fila no rechaza (son auto-declaradas); el resto usa `validateGenericCategory` intacto. Solo aplica a eventos ciclismo/MTB (`esSportCiclismo`); **running/otros quedan 100% intactos**.

**VERIFICADO:** unitarios NUEVOS `scripts/test_categorias_alternativas.ts` (detección 25 variantes + reglas + pool real del evento + legacy MTB: dama 28/45 sin E-bike/Recreativo/100 kg y con Seguridad; varón 24 sin Recreativo) TODO OK; E2E NUEVO `scripts/e2e_categorias_alternativas.py` 41/41 contra next start real (varón 30 inscribe por edad y por cada alternativa con categoryId de SU fila; varón 24 + Recreativo → 400 «desde los 25»; dama + E-Bike → 400 «solo está disponible en masculino»; dama + Recreativo/100 kg → 400; dama + Seguridad → 201; varón con categoría de damas → 400; running de regresión → 201; snapshot de waiver/reglamento y género intactos); tsc 14 preexistentes (0 nuevos); `next build` OK; verificación VISUAL en navegador real con sesión: bloque y radios correctos para varón 30 (4 alternativas con notas), selección → badge «Elegida por ti» + RESUMEN actualizado + opción «Volver a mi categoría por edad», cambio a Femenino → base Máster A Damas + SOLO Seguridad al instante, cambio a 24 años → sin Recreativo. BD local restaurada al estado commiteado (0 residuales). Respaldo previo: rama `backup/pre-categorias-alternativas-20261226-194246` + snapshot de BD.

**NO SE TOCARON:** flujo de pago y 6 métodos/Cashea, wizard público fuera del Paso 2 (datos, pagos, popups), dupla (su selector propio intacto), Discapacidad (su casilla intacta y excluida de alternativas), cálculo de edad de competencia (Año Calendario), lote de dorsales por evento y su asignador, correos, reglamento/liberación, importador, panel admin, auth/rate-limit/Turnstile, tallas por evento, cronometraje ChuckScore/IPICO/RACE RESULT 14 (leen el mismo campo `category`).

---

## 🆕 SESIÓN 2026-12-03 (noche II) — DISTANCIAS LIBRES + FIX VISUAL DORSALES (commit `b55673a`)

**Pedido del usuario (4 refinamientos sobre el módulo admin + formulario público):**
1. **Distancias libres (sin lista cerrada)**: poder escribir y agregar CUALQUIER distancia
   ("1 Milla", "2K", "3K", "6K", "10K", "21K", la que escriba) sin valores fijos ni nombres
   predefinidos; cada distancia con su pestaña/bloque independiente.
2. **Categorías y plantillas aisladas por distancia**: las plantillas (cada 5 años, cada 10 años)
   NO en bloque común; cada distancia con sus propias categorías/reglas; género
   (Masculino/Femenino/Mixto) cambiable con UN CLIC en la fila sin borrar la categoría.
3. **Dorsales y cajas unificados**: corregir el bloque visual (espacio vacío + texto aplastado a
   la derecha), unificando tamaño de caja/bloque (100, 150 u otro) y "Empezar en" con asignación
   limpia sin partir cajas en rangos cruzados.
4. **Formulario público**: elegir entre las distancias configuradas (pestañas/selector claro) y,
   al ingresar fecha de nacimiento y género, que el sistema calcule la edad y asigne ÚNICAMENTE
   la categoría que corresponde a esa distancia y rango de edad.

**Diagnóstico**: la sesión anterior (`c4499d1`) ya cubría pestañas por distancia, género en línea
y bloques alineados a caja. Faltaba: el km competitivo era OBLIGATORIO y estaba limitado 1–42
(en `src/lib/distances.ts`: `MIN/MAX_DISTANCE_KM`) — impedía "1 Milla" sin km y ultras >42K; y el
panel unificado de dorsales ponía el párrafo descriptivo en la MISMA fila flex de los controles
(`lg:max-w-sm` sin shrink) → texto aplastado a la derecha con hueco.

**Fix (b55673a — src/lib/distances.ts + src/lib/legacy-distances.ts + EventFormPage.tsx):**
- `normalizeDistanceKm`: cualquier valor positivo hasta cota anti-typo 999, 2 decimales
  (1.61 = 1 Milla; 50K/100K ok); `validateDistancesPayload` NO exige km en ninguna pestaña
  (etiqueta libre = lo que ve el público); retirados `MIN/MAX_DISTANCE_KM`;
  `kmFromLabel` del parseo legacy sin tope 42.
- Admin: intro "Distancias libres — escribe cualquier nombre", placeholder 'Ej: "21K",
  "1 Milla", "2K"', campo "Distancia (km) — opcional" con hint; toast del generador nombra la
  pestaña activa; pista visible "las plantillas y los botones Generar SOLO llenan la pestaña
  seleccionada arriba".
- Panel "Dorsales y Cajas": reestructurado en 2 filas — controles arriba (tamaño 100/150/otro +
  "Empezar en" + "Asignar automáticamente (bloques limpios)") y explicación debajo a TODO el
  ancho. Medido con navegador real: párrafo 812/846 px y `paraBelowControls: true` (antes
  aplastado a la derecha). Lógica de bloques limpios (`computeBoxAlignedBlocks`) INTACTA.

**Verificación**: 24/24 unitarios nuevos (`scripts/test-free-distances.ts`) · 21/21 E2E HTTP
nuevo (`scripts/smoke-free-distances-e2e.ts`: "1 Milla" km null + "50K Ultra" km 50 guardadas
via admin API, categorías bulk por distanceId SIN fuga entre pestañas, wizard asigna UNA
categoría por edad×género — 30M→ELITE 18-39, 45F→MASTER 40+, 45M→null (categoría solo F),
15 años→null fuera de rango, 2K infantil 7-12 aislado, género PUT M→F en línea, re-GET no
duplica) · regresión verde: bib-lots 21/21, bib-blocks 29/29, legacy-migration 12/12, window
16/16, smoke-legacy 11/11 · build producción OK · tsc 9 errores TODOS preexistentes (0 en
archivos tocados) · verificación VISUAL con navegador real: admin con pestañas "1 Milla (1) ·
2K (1) · 50K Ultra (2) · General (0)", km opcional visible, panel dorsales sin texto aplastado,
género "Mixto" editable en fila; wizard público (gate de sesión de atleta → login vía API) con
tarjetas por distancia (USD + ≈ Bs con tasa BCV) y categoría "ELITE 18-39" asignada
automáticamente (nac. 1995-06-15 + Masculino + 50K Ultra). Capturas en `scripts/shots/`.

---

## 🆕 SESIÓN 2026-12-03 (noche) — 4 FALLOS FIX: DISTANCIAS LEGACY + GÉNERO EN LÍNEA + DORSALES/CAJAS UNIFICADOS

**Pedido del usuario (MMISS — Media Maratón Internacional de San Sebastián):**
1. En el formulario público no aparece la opción de elegir distancia (6K, 10K, 21K) ni se filtran
   automáticamente las categorías según fecha de nacimiento/edad y género para esa distancia.
2. En el admin no hay pestañas independientes por distancia para crear/editar categorías separadas.
3. En la tabla de categorías, el género (Masculino/Femenino/Mixto) debe poder cambiarse con UN CLIC
   en la fila, sin borrar la categoría.
4. Unificar "Tamaño de caja de entrega" y "Dorsales por categoría" con "Empezar en" y asignación
   automática en bloques limpios (100 → 1–99, 100–199… y bloques de 150) sin partir cajas.

### 1) Diagnóstico (producción real)

- `GET /api/events/media-maraton-internacional-de-sansebastian` → `distance: "6K, 10K, 21K"` (TEXTO
  plano) y **`distances: []`** — el evento es LEGACY: se creó ANTES del módulo de pestañas y NO tiene
  filas `EventDistance`. 4 categorías generales (`distanceId: null`), una con `gender: ""`
  ("LIBRE FEMENINO") — datos legacy, no bug de código.
- El selector público y las pestañas admin solo aparecen con `distances.length > 0`; el wizard YA
  filtra/asigna categoría por edad×género (`eligibleCategories`) — sin pestañas no había nada que
  mostrar. Fallos 1 y 2 = MISMA causa raíz (datos, no código).
- Fallo 3: el género en la tabla admin era un Badge de solo lectura.
- Fallo 4: coexistían "Tamaño de caja de entrega" (bibBoxSize 100/150) y "Dorsales por categoría"
  (bibBlockSize libre) + botón "Auto-calcular lotes" con bloques proporcionales que CRUZAN bordes de
  caja ("Cajas 1–99 y 100–199").

### 2) Fix (código)

- **NUEVO `src/lib/legacy-distances.ts`** — `ensureLegacyDistanceTabs(eventId)`: si el evento tiene
  CERO pestañas y su texto `distance` contiene 2+ etiquetas (coma / ";" / "/" / " y ", dedupe,
  máx. 12), crea las pestañas REALES (km parseado de la etiqueta "6K" → 6, precio/moneda heredados,
  cupo propio 0 = aplica el global, activas) dentro de una transacción con re-chequeo (dos cargas
  simultáneas no duplican). Las categorías generales NO se tocan: cada pestaña las usa como
  respaldo hasta que el organizador cree las suyas. Idempotente y a prueba de fallos (cualquier
  error se traga y no rompe el GET). Eventos de UNA distancia (LA RUTA "18K") NO se tocan.
- **3 puertas de invocación** (la migración corre sea cual sea la puerta que el usuario abra):
  `GET /api/events/[slug]`, `GET /api/events/[slug]/categories` y la página de edición
  `admin/eventos/[id]/editar` (al abrir el editor las pestañas ya existen).
- **Fallo 3**: la celda Género de la tabla admin ahora es un Select (Masculino/Femenino/Mixto) con
  estilo badge azul/rosa/lila; se cambia con un clic en la fila y se guarda con el evento. En
  `EventEditPage` el gender vacío legacy se muestra como MIXTO (explícito y corregible).
- **Fallo 4**: panel UNIFICADO "Dorsales y Cajas — tamaño de bloque" (Cajas de 100 / Cajas de 150 /
  Otro tamaño) + "Empezar en" + botón "Asignar automáticamente (bloques limpios)". Nueva lógica
  pura `boxEndOf()` + `computeBoxAlignedBlocks()` en `src/lib/bib-lots.ts` (mismo criterio de caja
  que el servidor `bibBoxLabel`): cada categoría recibe UNA caja completa (la primera puede ser
  parcial si "Empezar en" no cae en el inicio de caja) — la columna "Caja kit" muestra SIEMPRE una
  sola caja. Persistencia instantánea intacta (reorder con `lots`). Se retiraron el panel naranja
  "Tamaño de caja", el panel verde "Dorsales por categoría" y el botón "Auto-calcular lotes".

### 3) Verificación

| Prueba | Resultado |
|--------|-----------|
| Unitarios nuevos `scripts/test-bib-blocks.ts` (bloques alineados + parseo legacy, propiedad "ningún bloque cruza caja" contra `bibBoxLabel`) | ✅ 29/29 |
| Integración `scripts/test-legacy-migration.ts` (BD nueva con esquema actual: crea 3 pestañas, hereda precio, idempotente, "18K" no migra, categorías intactas, ID inexistente sin error) | ✅ 12/12 |
| Regresión: `tests-window.ts` + `scripts/test-bib-lots.ts` | ✅ 16/16 + 21/21 |
| E2E HTTP `scripts/smoke-legacy-fix.ts` (next start producción + evento legacy tipo MMISS con 4 categorías) | ✅ 11/11 |
| Build producción; tsc 9 errores TODOS preexistentes (0 nuevos) | ✅ |
| Push a main → redeploy Vercel Ready + verificación en producción | ✅ (ver abajo) |

**Nota para el organizador:** tras el despliegue, MMISS tendrá sus 3 pestañas (6K/10K/21K) solas.
En la tabla de categorías, cambiar el género de "LIBRE FEMENINO" a Femenino con un clic y Guardar
(los datos legacy la traían sin género; el wizard la trata como mixta mientras tanto). Los dorsales
se reparten con el panel unificado "Dorsales y Cajas" (100 → 1–99, 100–199…).

---

## 📌 SESIÓN 2026-12-03 (tarde) — FIX: LA FOTO DE LOS EVENTOS NO CARGABA EN /eventos

**Pedido:** el usuario reportó "NO CARGA LA FOTO DEL EVENTO" con captura de `/eventos`:
MEDIA MARATÓN INTERNACIONAL y LA RUTA en DEGRADADO rojo, badge de categoría VACÍO.

### 1) Diagnóstico (producción real, datos comprobados)

- **La foto SÍ está en la BD**: `GET /api/events/media-maraton-…` → `imageUrl` 243 KB base64 +
  `bannerVerticalUrl` 383 KB; `GET /api/events/[slug]/image` → **200 image/jpeg** para AMBOS eventos.
- La lista `/api/events` es LIVIANA a propósito (2.3MB → ~50KB, comentario en el código): NO envía
  base64. Para eso marca `hasImage=1` + `updatedAt`, y la tarjeta de la PORTADA (`EventCard` +
  `EventsSection`) pide `/api/events/[slug]/image?v=updatedAt` — ese mecanismo ya existía.
- **Causa raíz 1**: la página `/eventos` usa SU PROPIO componente `EventListCard` que solo pintaba
  `event.bannerImage || event.imageUrl` (base64 inline, que la lista no trae) y NUNCA implementó
  el mecanismo `hasImage` → degradado SIEMPRE, para todos los eventos.
- **Causa raíz 2** (visible en la misma captura): el badge de categoría salía VACÍO — el modelo
  Event NO tiene columna `category` (solo `sportType`) y la lista tampoco la envía.
- **Causa raíz 3** (latente): `hasImage` contaba cualquier valor no vacío; hay imageUrl históricos
  basura (~20 caracteres) en la BD local → con la causa 1 arreglada habrían aparecido `<img>` ROTAS
  (el endpoint 404 para valores que no son `data:`).

### 2) Fix (commit `a04527c` — 4 archivos, sin cambios de esquema ni API)

- `src/app/(main)/eventos/page.tsx`: `EventListCard` usa el mecanismo de la portada (inline →
  `/api/events/[slug]/image?v=` → degradado); el mapeo del fetch deriva `hasImage` (Boolean),
  `imageVersion` (updatedAt) y `category` (`sportTypeToCategory`).
- `src/components/EventCard.tsx`: helper compartido y exportado `sportTypeToCategory()`
  (running/trail → Carrera, mtb/cycling → MTB, triathlon → Triatlón, virtual → Virtual,
  fallback Carrera).
- `src/components/EventsSection.tsx`: añade `category` derivada (arregla el badge vacío de la
  portada).
- `src/app/api/events/route.ts`: `hasImage` ahora exige `LIKE 'data:%'` en las 2 rutas de SELECT
  (caché y fresh) — coherente con el endpoint de imagen (404 para lo demás), evita `<img>` rotas.

### 3) Verificación

| Prueba | Resultado |
|--------|-----------|
| Producción ANTES del fix: imagen en BD (200 image/jpeg), tarjeta en degradado | 🔍 diagnosticado |
| Build producción + tsc: 9 errores TODOS preexistentes (0 nuevos) | ✅ |
| Local con imagen inyectada (BD semilla): `/eventos` pinta la FOTO real (img complete, 2560×1440) | ✅ navegador real |
| Badges: "Carrera" (running) y "MTB" (sportType mtb) en vez de cápsula vacía | ✅ navegador real |
| Evento SIN imagen → degradado de su categoría (sin `<img>` rota; basura histórica → hasImage 0) | ✅ |
| Portada `/` con el mismo helper: foto + badge correctos, sin regresión | ✅ navegador real |
| Push `a04527c` a main → redeploy Vercel | ✅ |

---

## 🆕 SESIÓN 2026-12-03 (continuación) — TOKEN NUEVO + BCV ACTIVADO EN PRODUCCIÓN + FIX after()

**Pedido:** el usuario entregó un token GitHub nuevo para esta sesión. Sin cambios funcionales
pedidos: la especificación definitiva ya estaba implementada y en `main`
(`fc50389` doc BD + Resend + autoprogramación · `00e92a4` distancias/pestañas · `4768603`
tasas BCV + orden del formulario).

### 1) Verificación y hallazgo

- Token verificado vía API: HTTP 200 con permisos push/maintain sobre `SEBASMTB/vzlabike-and-run`.
  Clonado y confirmado: `main = origin/main = 4768603`, working tree limpio, cero commits pendientes.
- **Hallazgo en producción** (verificación real del sitio): `GET /api/bcv-rate` devolvía
  `rates: { USD: null, EUR: null }` — la tabla `BcvRate` de Turso estaba **vacía**.
- **Causa raíz:** el refresh perezoso (`maybeRefreshInBackground`) lanzaba la promesa y no la
  esperaba nadie (fire-and-forget). En un servidor Node local el proceso sigue vivo y el refresh
  termina (por eso el E2E local fue verde); en **Vercel serverless el proceso se congela justo
  después de responder** y el trabajo en segundo plano muere antes de persistir. Resultado: la
  primera petición tras un deploy/frío nunca sembraba las tasas.
- El cron de Vercel (`/api/cron/bcv-rates`) NO estaba afectado: hace el refresh SINCRONO (await).

### 2) Fix (src/lib/bcv.ts — único archivo tocado)

- `maybeRefreshInBackground` ahora registra la promesa con **`after()` de `next/server`** (Next 16):
  el runtime espera el trabajo tras responder — patrón correcto para serverless.
- `try/catch` alrededor de `after()`: fuera de request scope (scripts, unitarios, dev sin request)
  cae al fire-and-forget clásico, que sigue funcionando en Node local.
- Sin cambios de API, de esquema ni de comportamiento visible: solo garantiza que el refresh
  en segundo plano TERMINE también en Vercel.

### 3) Pruebas de esta sesión

| Prueba | Resultado |
|--------|-----------|
| Token: HTTP 200 + permiso push (API GitHub) | ✅ |
| Unitarios ventana (tests-window.ts) | ✅ 16/16 |
| Unitarios bib-lots (scripts/test-bib-lots.ts) | ✅ 21/21 |
| Build producción + `tsc`: 9 errores, TODOS preexistentes (0 en `bcv.ts`) | ✅ |
| BD vacía (prod local /tmp): 1ª lectura → null; 2ª lectura tras 14 s → **USD 932,0864 + EUR 1.012,2924** persistidos | ✅ fix efectivo |
| Log del servidor sin errores after()/invariant | ✅ |
| Smoke local: / · /eventos · /api/events · /api/bcv-rate · /iniciar-sesion → 200; /admin y /admin/tasas-bcv → 307 protegidos | ✅ |
| **PRODUCCIÓN**: `GET /api/cron/bcv-rates` → `updated: [USD, EUR]`, fuente `auto:ve.dolarapi.com (BCV oficial)` | ✅ tasas sembradas en Turso |
| **PRODUCCIÓN**: `/api/bcv-rate` → USD 932,0864 / EUR 1.012,2924 | ✅ público sirviendo Bs |
| **PRODUCCIÓN**: home 200; `/admin/tasas-bcv` 307 → login (protegido) | ✅ |

### 4) Estado de producción tras esta sesión

- Tasas BCV **ya cargadas en Turso**: el formulario público muestra los montos en Bolívares de
  inmediato (sin esperar al primer cron).
- Cron de Vercel registrado desde el deploy de `4768603` (vercel.json); primera ejecución
  programada a las 09:30 Caracas del día siguiente al deploy.
- Tras el push de esta sesión, Vercel redeploya con el fix `after()`: si un día el cron falla,
  el refresh perezoso al leer SÍ completa en serverless (antes se perdía).

---

## 🆕 SESIÓN 2026-12-03 (madrugada) — TASAS BCV + ORDEN EXACTO DEL FORMULARIO (punto 4 de la especificación + ajuste fino)

**Pedido:** (4) moneda base configurable USD/EUR a tasa BCV por evento y por distancia, fórmula
automática con tasas oficiales del BCV actualizadas a diario + campo editable en el panel admin
como respaldo manual, monto exacto en Bolívares en el formulario público y guardado en Turso del
monto en divisa + tasa aplicada + monto exacto en Bs al inscribirse. Ajuste fino: orden exacto del
formulario público — **Cédula primero SIN precargar datos de sesión** → datos personales + edad →
selector de Modalidad/Distancia con cupos y monto en Bolívares → categoría automática cruzando
edad×género contra las categorías de ESA distancia. Admin: pestaña independiente por distancia con
sus categorías, cupo, precio USD/EUR a tasa BCV y dorsales por cajas de 100 sin duplicados.

### 1) Modelo de datos (aditivo, idempotente, sin pérdida)

- **Tabla nueva `BcvRate`**: una fila por divisa (`currency` ÚNICO: 'USD' | 'EUR'), `rate`,
  `source` ('auto:ve.dolarapi.com (BCV oficial)' | 'manual'), `fetchedAt`, `updatedAt`.
  Creada por el auto-init (`CREATE TABLE IF NOT EXISTS` + índice único + `EXPECTED_COLUMNS`).
- **Columnas nuevas** (ALTER TABLE con DEFAULT, sin tocar datos): `Event.currency`
  (DEFAULT 'USD' — eventos existentes siguen en dólares), `EventDistance.currency`
  (DEFAULT '' = hereda la moneda del evento), `Registration.currency` (divisa del monto congelado).
  `Registration` ya tenía `totalAmount`, `bcvRate` y `totalAmountBs`.
- Migración verificada sobre la BD local de producción (/tmp, 8 eventos) y sobre BD con datos:
  0 filas perdidas, eventos existentes quedan USD y siguen funcionando igual.

### 2) Servicio de tasas (`src/lib/bcv.ts`)

- **Fuentes en orden**: `ve.dolarapi.com/v1/dolares|euros/oficial` (primaria, USD y EUR oficiales)
  → `bcv-api.deno.dev` (USD) → `pydolarve.org` (USD+EUR). Timeout 6,5 s por fuente.
- **Actualización diaria automática** por tres vías: (a) cron de Vercel `vercel.json`
  → `GET /api/cron/bcv-rates` a las **13:30 UTC = 09:30 Caracas** (justo tras la publicación del BCV),
  protegido con `CRON_SECRET` si está definido (Vercel manda `Authorization: Bearer` solo);
  (b) **refresh perezoso**: al leer las tasas, si la fila tiene más de 20 h se refresca best-effort
  en segundo plano (throttle 1 intento/hora por instancia); (c) botón "Actualizar ahora" del admin
  (force: pisa incluso el respaldo manual).
- **Respaldo manual del admin** (`source='manual'`): protegido de sobreescritura automática durante
  **48 h** — el cron/poll no lo pisa; solo el botón force lo reemplaza.
- **Degradación elegante**: si todas las fuentes fallan se conservan las tasas guardadas (nunca
  se borran ni se ponen a cero) y la inscripción NUNCA falla por la tasa.
- `computeRegistrationAmounts()`: redondeo Bs a 2 decimales; si no hay tasa guardada usa la del
  cliente como último recurso; moneda efectiva = pestaña elegida ('' = hereda evento) → evento → USD.

### 3) APIs

- `GET /api/bcv-rate` — reescrito: sirve AMBAS divisas desde BD (`rates.USD`, `rates.EUR`,
  `usd`, `eur` con fuente y fecha) manteniendo campos legacy (`rate` = USD) para compatibilidad.
- `GET /api/cron/bcv-rates` — refresh diario (ver arriba).
- `GET/PUT/POST /api/admin/bcv-rates` (solo admin) — leer tasas; fijar respaldo manual
  (`{currency, rate}`); actualizar ahora (`{action:'refresh', force?}`).
- `POST /api/events` (crear) y `PUT /api/admin/events/[id]` aceptan `currency` del evento;
  `POST /api/admin/events/[id]/distances` persiste la moneda de cada pestaña.
- **Montos SERVER-SIDE en register y register-group**: el total NO se confía al cliente — se
  recalcula (categoría real → precio de la pestaña → precio del evento + franela) y se multiplica
  por la tasa BCV GUARDADA EN BD para la divisa de la pestaña elegida; se guardan `totalAmount`,
  `currency`, `bcvRate` y `totalAmountBs` exactos del momento. Comprobado: cliente mandó tasa 932
  (USD) para una distancia EUR y el servidor guardó 1.012,2924 → Bs. 10.122,92 exactos.

### 4) Panel admin

- **Formulario de evento**: selector "Moneda base (tasa BCV)" (USD/EUR) con etiqueta de precio
  dinámica ("Precio base (EUR €)"); **tarjeta BCV** con tasas vigentes (fuente + fecha), botón
  "Actualizar ahora" y campos de respaldo manual por divisa; botón "≈ Bs. X — usar tasa BCV" bajo
  cada campo "Precio Bs (referencia)".
- **Pestañas de distancia**: cada pestaña tiene su selector "Moneda de la pestaña"
  (Heredar (USD|EUR) / USD / EUR) + precio en su moneda + cálculo de Bs con un clic.
- **Página nueva `/admin/tasas-bcv`** en el menú lateral: tasa actual por divisa (fuente, fecha,
  si es manual), "Actualizar ahora", respaldo manual por divisa y notas operativas.
- Dorsales (ya existente, verificado): bloques por categoría dentro de la pestaña, Caja de 100
  ("Caja 1–99", "Cajas 1–99 y 100–199…"), validación anti-solape a nivel evento + **índice único
  parcial `(eventId, bibNumber)` en BD** con reintento ante carreras simultáneas — sin duplicados.

### 5) Formulario público (orden exacto, verificado en navegador real)

1. **Cédula PRIMERO y sin precarga de sesión**: con sesión activa el wizard abre limpio — solo el
   toggle "Para mí / Para otra persona" + el campo Cédula + aviso "Escribe la cédula para comenzar".
   La sesión SOLO habilita el acceso (gate); NADA se rellena de antemano.
2. Al escribir la cédula: el lookup carga el perfil (del atleta vinculado a la cuenta = ficha
   completa; de un tercero = solo datos de publicación por privacidad) y SE DESPLIEGAN los datos
   personales con la **edad calculada en vivo**.
3. Paso 2 — **selector de Modalidad/Distancia** con cupos en vivo ("48 cupos disponibles"),
   "Agotada" deshabilitada, precio en la divisa de la pestaña (€/$) y **≈ Bs. (tasa BCV)** en cada
   tarjeta ("21K · 48 cupos · €10.00 EUR · ≈ Bs. 10.122,92").
4. Al elegir la distancia se **cruza edad×género contra las categorías DE ESA pestaña** y se asigna
   la categoría automáticamente (verificado: con categorías propias de 21K → "Libre Varones 21K";
   recreativa sin categorías → categoría general de la pestaña "Caminata 5K"; al cambiar de
   pestaña se recalcula).
5. Paso 3 — "MONTO TOTAL A PAGAR €10.00 / Bs. 10.122,92" con **"Tasa BCV bloqueada
   Bs. 1.012,29 / EUR"** y fuente; recibo final con Total EUR + Total Bolívares + tasa aplicada.
- Correos (Resend): pre-registro y copia al organizador incluyen monto en divisa, Bs y tasa
  (opcionales — sin datos no se muestra la fila; sin `RESEND_API_KEY` nada falla).

### 6) Pruebas de esta sesión

| Prueba | Resultado |
|--------|-----------|
| Build producción (tsc solo errores preexistentes — 0 nuevos) | ✅ |
| Migración idempotente: BcvRate + 3 columnas currency sobre BD existente | ✅ 0 filas tocadas |
| `GET /api/cron/bcv-rates` → USD 932,0864 + EUR 1.012,2924 (fuente oficial) | ✅ |
| Respaldo manual USD/EUR vía admin + protección 48 h (cron NO pisa manual) | ✅ |
| "Actualizar ahora" force pisa el manual y restaura auto | ✅ |
| Registro EUR (21K hereda): 10 EUR × 1.012,29243472 = **Bs. 10.122,92** en BD | ✅ exacto |
| Registro USD (Caminata): 5 USD × 932,0864 = **Bs. 4.660,43** en BD | ✅ exacto |
| Wizard con sesión: abre LIMPIO (solo cédula), sin precarga ni banner | ✅ |
| Cédula propia → ficha completa + edad; tercero → solo datos públicos | ✅ |
| Selector de distancia: cupos + €10 EUR ≈ Bs. 10.122,92 / $5 USD ≈ Bs. 4.660,43 | ✅ |
| Categoría automática por pestaña: 21K → "Libre Varones 21K"; Caminata → "Caminata 5K" | ✅ |
| Paso 3: €10.00 / Bs. 10.122,92 + "Tasa BCV bloqueada / EUR" | ✅ |
| Registro UI completo → recibo Total EUR + Bs + tasa; admin lo muestra con divisa | ✅ |
| 16/16 unitarios ventana + 21/21 bib-lots (regresión) | ✅ |
| Panel /admin/tasas-bcv + tarjeta BCV + selector moneda evento/pestaña (UI) | ✅ |

## 🆕 SESIÓN 2026-12-03 (noche) — MÓDULO DEFINITIVO DE DISTANCIAS/PESTÁÑAS (especificación cerrada del organizador)

**Pedido (especificación definitiva, sin toques futuros a esta estructura):** (1) distancias
1–42 km libres + opción recreativa/caminata, cada una con PESTAÑA independiente;
(2) por pestaña: cupo y precio propios con cupos en vivo y "Agotada" individual,
categorías independientes (rangos cada 5/10 años, Libre Masc/Fem, Juvenil, Máster,
Categoría Única, Recreativa sin categorías) y dorsales flexibles sin rangos rígidos
con Caja de 100 (1–99, 100–199…) y unicidad por evento; (3) formulario público que
aplica solo las reglas de la pestaña elegida + autoprogramación + copia al cliente +
Turso idempotente sin perder datos. (La autoprogramación, la copia por Resend y la
doc BD ya estaban hechas en `fc50389`; este módulo se integra con ellas.)

### 1) Modelo de datos (migración aditiva, idempotente, sin pérdida)

- **Tabla nueva `EventDistance`**: label, distanceKm (1–42, NULL si recreativa),
  isRecreativa, maxParticipants (0 = sin límite propio), price, priceBs, sortOrder,
  active + FK CASCADE a Event. Creada por el auto-init (`CREATE TABLE IF NOT EXISTS`
  + `EXPECTED_COLUMNS`).
- **`Category.distanceId`** (NULL = categoría general/clásica) y
  **`Registration.distanceId` + `distanceLabel`** (snapshot congelado al inscribirse).
- **Identidad de upsert de categorías incluye la pestaña**: la MISMA categoría
  ("Libre M") puede existir en 21K y en 5K sin chocar.
- Endpoint `POST /api/admin/events/[id]/distances`: UPSERT por id + BORRADO
  PROTEGIDO (una distancia con inscripciones NO se borra; se reporta en
  `keptWithRegistrations`; sus categorías vuelven a generales — jamás se pierde
  un registro). Validación: label único, km 1–42 (opcional solo en recreativa).
- Crear evento con pestañas = UNA transacción (evento + distancias).
- Verificado en práctica: BD /tmp VACÍA (prod local) migró sola en el primer request
  y todo el E2E corrió sobre ella; BD local con datos intacta (0 filas tocadas).

### 2) Panel admin (crear/editar evento)

- Nueva sección **"Distancias del Evento (Pestañas)"**: barra de pestañas dinámicas
  (+ Agregar distancia), cada pestaña con badge de estado ("Agotada", "N libres",
  "sin límite", "inactiva"), panel con Nombre visible, km, Recreativa/Caminata,
  Cupo propio, Precio USD y Bs, Activa, cupo EN VIVO ("Quedan X de Y (Z tomados)"
  o "AGOTADA: X/Y cupos tomados"), Quitar distancia (avisa si tiene inscripciones).
- **Módulo de categorías por pestaña**: chips "Estás editando las categorías de:"
  (21K, 5K, General) con conteo; plantillas/generador/agregar especial insertan en
  la pestaña ACTIVA sin tocar las demás; tabla filtrada por pestaña; drag & drop
  y ↑/↓ reordenan DENTRO de la pestaña; auto-cálculo y asignación por bloques
  operan sobre la pestaña activa (el orden global persiste coherente).
- **Caja de 100 visible**: columna nueva "Caja kit" en la tabla de categorías —
  muestra la caja física del lote ("Caja 1–99", o "Cajas 1–99 y 100–199" si cruza),
  mismo criterio que el dorsal impreso al aprobar (`bibBoxLabel`, tamaño
  configurable 100/150). Los dorsales siguen siendo flexibles: sin rangos rígidos,
  se empieza donde se quiera por pestaña; validación anti-solape a nivel EVENTO.
- Sin pestañas el evento funciona 100% como siempre (modo clásico).

### 3) Público (detalle + wizard)

- Página del evento: sección **"Distancias y Cupos"** con tarjetas por distancia
  (km, precio propio, cupos vivos, badge AGOTADA). API pública expone `distances`
  con taken/remaining/soldOut (sin datos sensibles).
- Wizard Paso 2: **"Elige tu distancia"** (radio-cards con precio, cupos restantes
  y "Agotada — cupo completo" deshabilitada); auto-selección de la primera
  disponible; la categoría se asigna SOLO entre las categorías de ESA pestaña y
  el precio sale de esa pestaña (fallback: generales → sintética con el precio de
  la distancia, para recreativas sin categorías); recibo muestra la DISTANCIA.
- Server-side reforzado en `register` y `register-group`: distancia válida y
  activa, cupo PROPIO por distancia (además del global), "Libre M" en dos
  distancias se desambigua por pestaña, sin distanceId en evento solo-distancias
  → 400 con mensaje claro, distanceId inexistente → 400, cupo agotado → 400
  "La distancia X está AGOTADA". `mis-inscripciones` ahora expone distanceId/
  distanceLabel. Sin pestañas → todo idéntico a antes (compatibilidad total).

### Pruebas (todas verdes)

- **API E2E** `e2e-distancias-api.sh` (producción local, BD /tmp recién migrada):
  **49/49** — creación con pestañas, cupos vivos, categorías por pestaña (misma
  categoría en 2 distancias), registro por distancia, AGOTADA por pestaña, reglas
  (sin distancia/distancia inexistente), snapshot distanceId/label, dorsales por
  lote + Caja de 100 al aprobar, upsert/borrado protegido, validaciones (km 1–42,
  labels repetidos), seguridad 401, regresión clásica sin distancias.
- **UI E2E** `e2e-distancias-ui.sh` (agent-browser, dev + BD local): **26/26** —
  tarjetas públicas con AGOTADA, wizard (selector, categoría por pestaña, precio),
  inscripción COMPLETA por UI (club→Independiente, pago, waiver) con verificación
  en BD (distanceLabel=5K), admin (pestañas, cupo en vivo, chips de categorías,
  columna Caja kit). Capturas en `download/distancias-ui-*.png`.
- **Regresión** `e2e-ventana-api.sh`: **23/23** (ventana, Resend, LA RUTA).
- **Build producción** OK; TypeScript sin errores nuevos (11 preexistentes).

### Archivos

- Nuevos: `src/lib/distances.ts`, `src/app/api/admin/events/[id]/distances/route.ts`,
  scripts `e2e-distancias-api.sh` / `e2e-distancias-ui.sh` (en ~/scripts del sandbox).
- Modificados: `prisma/schema.prisma`, `src/lib/db.ts` (DDL/EXPECTED_COLUMNS),
  `src/app/api/events/route.ts` (POST con distancias), `src/app/api/events/[slug]/
  route.ts` + `categories/route.ts` (distancias públicas), `register/route.ts`,
  `register-group/route.ts`, `mis-inscripciones/route.ts`, `categories/bulk/route.ts`
  (identidad con pestaña), `EventFormPage.tsx` (pestañas + Caja kit), `EventEditPage.tsx`
  + `editar/page.tsx` (carga distancias + cupos vivos), `EventDetailPage.tsx`
  (sección Distancias y Cupos), `InscribirseClient.tsx` + `RegistrationWizard.tsx`
  (selector de distancia), `BD-MANAGEMENT.md` (historial de migración).

---

## 🆕 SESIÓN 2026-12-03 — DOC BD + COPIA DE INSCRIPCIÓN AL CLIENTE (RESEND) + AUTOPROGRAMACIÓN DE INSCRIPCIÓN

**Pedido del usuario (3 funciones sin dañar nada):** (1) documentar el manejo de la BD (Turso/libSQL) revisando que el flujo sea seguro e idempotente; (2) copia de cada inscripción al correo del cliente tipo Gravity Forms vía Resend; (3) autoprogramación del formulario de inscripción con fecha/hora (zona America/Caracas), aviso al público y apertura manual del admin.

### 1) Documentación de BD — `BD-MANAGEMENT.md` (nuevo en la raíz)

- Cadena de conexión real (`src/lib/db.ts`): Turso → `DATABASE_URL` libsql:// → archivo local → /tmp efímero (con aviso). IDs difieren local vs producción: usar `slug`.
- Mecanismo de auto-migración auditado y documentado: `CREATE TABLE IF NOT EXISTS` + `PRAGMA table_info` → `ALTER TABLE ADD COLUMN` solo para columnas faltantes + normalizaciones idempotentes. **Garantías: aditivo (nunca DROP/DELETE), idempotente y tolerante a fallos por statement.** No hay pérdida de datos posibles por deploy.
- Checklist obligatoria para agregar campos (schema → EXPECTED_COLUMNS → fieldMap PUT/POST → UI admin → excluir de API pública si es sensible).
- Reglas de importaciones (upsert por cédula, referencias de pago únicas, dorsales solo al aprobar) y respaldos con Turso CLI (`turso db dump/shell/db create --from`) + rutina de verificación post-deploy.
- Verificado en práctica: las 4 columnas nuevas se crearon solas en la BD local (9 eventos / 1 inscripción intactos) al primer request.

### 2) Copia de inscripción al correo del cliente (Resend, tipo Gravity Forms)

- **Campo nuevo `Event.notificationEmails`** (TEXT, correos separados por coma/punto y coma, normalizados y deduplicados server-side).
- UI admin: sección verde "Copia de cada inscripción al correo del cliente" en crear/editar evento con placeholder y ayuda.
- `sendOrganizerNotificationEmail()` en `src/lib/email.ts`: HTML con tabla de participantes (atleta, cédula, categoría, talla, contacto, método de pago, referencia, totales USD/Bs) y resumen del evento; para grupos un solo correo con todos los participantes.
- **REGLA CRÍTICA cumplida**: sin `RESEND_API_KEY` → se salta en silencio (log) y la inscripción continúa (probado: register → 201 y log "no enviada … la inscripción continúa con normalidad"). Correos inválidos se filtran; un fallo de Resend no puede romper el flujo (catch + `.catch(()=>{})`).
- **Privacidad**: `notificationEmails` se elimina de la respuesta pública `GET /api/events/[slug]`; solo el admin lo lee vía `/api/admin/events/[id]`.

### 3) Autoprogramación del formulario de inscripción (America/Caracas)

- **Campos nuevos `Event.registrationOpensAt` / `registrationClosesAt` (DATETIME, guardan UTC) y `registrationForceOpen` (BOOLEAN)**.
- Helper central `src/lib/registration-window.ts`: conversión datetime-local Caracas ⇄ UTC vía `Intl` (Venezuela UTC-4 fijo), formato legible es-VE y `evaluateRegistrationWindow()` con estados `open/before/after`, mensaje público y soporte de forzar. 16/16 tests unitarios.
- UI admin: sección azul "Programación de la inscripción" (apertura, cierre opcional, checkbox "Abrir inscripciones ahora") con ayuda "Hora de Venezuela (UTC-4)"; edición precarga en hora Caracas (ida y vuelta verificada).
- **Bloqueo server-side** en `register` y `register-group`: fuera de ventana → 403 con mensaje con fecha en hora Venezuela (probado antes/after); forzado → 201; **sin fechas → siempre abierta (retrocompatibilidad total)**.
- **Aviso público** en la página del evento (caja verde/ámbar/roja según estado, se re-evalúa cada 60 s) + botón deshabilitado "Inscripciones Próximamente"/"Inscripciones Cerradas"; gate en `/inscribirse` con pantalla dedicada (CalendarClock/CalendarX) en vez del wizard.
- El E2E de UI detectó un bug real (Loader2 eliminado del import seguía usándose → pantalla "Algo salió mal") y quedó corregido: el gate ahora renderiza perfecto (captura `ventana-ui-gate-antes.png`).

### Archivos

- Nuevo: `BD-MANAGEMENT.md`, `src/lib/registration-window.ts`.
- Modificados: `prisma/schema.prisma`, `src/lib/db.ts` (EXPECTED_COLUMNS), `src/lib/email.ts`, `src/app/api/events/route.ts` (POST), `src/app/api/admin/events/[id]/route.ts` (PUT), `src/app/api/events/[slug]/register/route.ts`, `src/app/api/events/[slug]/register-group/route.ts`, `src/app/api/events/[slug]/route.ts` (sanitización), `EventFormPage.tsx`, `EventEditPage.tsx`, `EventDetailPage.tsx`, `InscribirseClient.tsx`.

### Pruebas (todas verdes)

- **Unitarios** `tests-window.ts`: 16/16 (conversiones Caracas⇄UTC, estados de ventana, forzado, mensajes, normalización de correos).
- **API E2E** `scripts/e2e-ventana-api.sh`: 23/23 — creación/persistencia/normalización, ocultamiento en API pública, 403 antes/después con mensajes, 201 con forceOpen y sin ventana, DELETE de limpieza, regresión LA RUTA.
- **UI E2E** `scripts/e2e-ventana-ui.sh`: 13/13 — avisos y botón en página pública, gate en inscribirse con sesión real (cookie inyectada), secciones nuevas del form admin precargadas, capturas en `download/`.
- **Build producción** OK (39/39 páginas).

### Respaldo

El token de GitHub se rotó en esta sesión (verificado HTTP 200); tokens jamás en archivos del repo.

---

## 🆕 SESIÓN 2026-12-02 (housekeeping) — ROTACIÓN DE TOKEN GITHUB (sin cambios de código)

**Mantenimiento de credenciales; código y BD intactos:**

- El usuario pasó un token de GitHub NUEVO tras el aviso de exposición en el chat (regla: jamás
  escribir tokens en archivos del repo ni en estos docs; usarlos SOLO en el comando `git push`).
- Verificado con la API de GitHub: HTTP 200 con permiso `push` sobre `SEBASMTB/vzlabike-and-run`
  (repo público, rama `main`).
- Remote `origin` actualizado con el token nuevo + `fetch` OK (`d9f40d2..dffd3c3`). El "ahead 3" que
  mostraba `git status` era un ref de rastreo viejo (los push previos vía URL ad-hoc no actualizaban
  `origin/main`): el estado real ya era `dffd3c3` — los fixes de edad "19+" (`5a96e5f`/`654a721`) y su
  verificación (`dffd3c3`) YA estaban en producción; working tree limpio, cero commits pendientes.
- Push de esta documentación validado con el token nuevo.
- ⚠️ **Pendiente del usuario:** REVOCAR el token ANTERIOR en GitHub → Settings → Developer settings →
  Personal access tokens (sigue activo, HTTP 200). El token nuevo también quedó expuesto en el chat;
  idealmente usar un fine-grained token limitado a este repo y rotarlo periódicamente.

---

## 🆕 SESIÓN 2026-12-02 (continuación) — VERIFICACIÓN EN PRODUCCIÓN + EDAD ABIERTA "19+" (commits `5a96e5f`, `654a721`)

**Continuación tras `ccc96f4`** (el usuario pidió "continua"): verificación en producción de lo que quedaba sin probar + un pulido detectado en las capturas.

### Verificación en producción (navegador real + curl)

1. **Teclado real sobre la tabla de categorías** (eventos de teclado confiables vía CDP): foco en el contenedor + `ArrowRight` → `scrollLeft: 40` (movimiento lateral), `ArrowDown` → `scrollTop: 40` (vertical). `End` salta al final vertical (comportamiento nativo de contenedores enfocables). Captura: `prod-teclado-tabla.png`.
2. **Tabla Eventos** (`/admin/eventos`): contenedor `.vbr-scroll` enfocable, CSS interno `overflow-x: visible` aplicado; con viewport 1280px la tabla CABE (scrollWidth = clientWidth) → sin barra porque no hay desborde, correcto.
3. **Tabla Inscripciones** (`/admin/inscripciones`): ídem — con 5 filas comprime y cabe; con la tabla de 16 categorías (que sí desborda) el scroll lateral + teclado ya quedaron demostrados. La barra aparece solo cuando el contenido lo exige.
4. **Regresión de seguridad** (herencia de `bf41c78`): reorder sin sesión → 401, `/api/debug` → 401, export ChuckScore → 401, `register` sin sesión de atleta → 401, `setup-db` → 405 en GET (POST-only y protegido).
5. **Regresión de fixes anteriores**: 10 páginas públicas → 200 (home, eventos, detalle, inscritos, inscribirse, tienda, resultados, iniciar-sesión, registrarse, mi-perfil); imagen pública del evento → 200 `image/jpeg`; admin con `cache-control: no-store…`; teléfono del header con `tel:+58…` en una sola línea; el wizard `/inscribirse` redirige a `/iniciar-sesion?redirect=…` (gate de sesión de atleta activo); nombre completo de categoría visible en la tabla.
6. **El organizador ya aplicó la función en producción**: los lotes de LA RUTA quedaron en bloques de 99 (Élite 1–99, siguiente 100–198…) — exactamente el caso de uso pedido ("del 1 al 99").

### Pulido: edad abierta se muestra "19+" (no "19-999")

El generador/importador crea categorías con `maxAge = 999` como "sin tope" (`admin/eventos/page.tsx` línea ~421); la tabla mostraba `minAge-maxAge` salvo `=== 99`. Primer intento (`5a96e5f`) dejó "19-+"; formato final (`654a721`): `maxAge >= 99 → "minAge+"` (ej. "19+", "60+"), cerradas "30-39". Solo presentación — valores en BD intactos y el emparejamiento por edad no cambia. Las páginas públicas solo muestran nombres de categoría (no rangos de edad), sin cambios ahí.

**Archivo:** `src/app/admin/(protected)/eventos/nuevo/EventFormPage.tsx` (columna Edad).

---

## 🆕 SESIÓN 2026-12-02 — SCROLL HORIZONTAL REAL + ASIGNACIÓN AUTOMÁTICA DE DORSALES POR BLOQUE (commit `ccc96f4`)

**Pedido del usuario:** "es importante colocar un scroll también para mover esta tabla horizontalmente" y "en cuanto yo tenga la tabla ordenada como yo quiera, se asignen los números automáticamente al hacer yo click en las opciones… no quiero limitar el rango… una opción de seleccionar cuántos adicionales por categoría daré".

### Causa raíz del scroll horizontal (por qué no se veía la barra)

El componente `<Table>` de shadcn envuelve la tabla en un contenedor interno `data-slot="table-container"` con SU PROPIO `overflow-x-auto`: el desplazamiento lateral ocurría ahí dentro (sin barra visible `.vbr-scroll`, sin esquina estilizada y sin poder moverse con el teclado) y la barra inferior del contenedor exterior enfocable nunca llegaba a aparecer — `scrollWidth` del exterior nunca superaba a su `clientWidth`.

**Corrección (1 regla CSS en `globals.css`):** `.vbr-scroll [data-slot="table-container"] { overflow-x: visible !important; }` — la tabla desborda ahora hacia el contenedor `.vbr-scroll` que SÍ tiene barra inferior gruesa siempre visible + foco con Tab/clic + flechas, AvPág/RePág e Inicio/Fin. **Se aplica automáticamente a las 3 tablas del panel** (Categorías, Eventos, Inscripciones), que ya usaban `.vbr-scroll` exterior.

### Nueva funcionalidad: asignación automática de dorsales por bloque

En `EventFormPage.tsx` (módulo de categorías, compartido por crear/editar), bloque nuevo sobre la tabla:

- **"Dorsales por categoría"**: Select con 10 / 25 / 50 / 99 / 100 / 150 / 200 / 500 / 1000 + **"Otro (número libre)…"** que muestra el campo "Cantidad exacta" — **sin límite de rango** (cualquier entero ≥ 1).
- **"Empezar en"** (default 1) por si el evento arranca en un número distinto.
- **Botón "Asignar en orden de la tabla"**: recorre las categorías EN EL ORDEN ACTUAL de la tabla (el que el organizador acomodó con drag & drop / ↑↓), asignando bloques correlativos sin solaparse: fila 1 → 1–N, fila 2 → N+1–2N… Toast con resumen (n.º de bloques, primer rango y último dorsal).
- **Persistencia instantánea en modo edición** cuando todas las filas están guardadas: llama al endpoint de reorder con el nuevo parámetro **aditivo** `lots`; si algo falla, los lotes quedan en el formulario y se aplican al Guardar (mismo comportamiento que "Auto-calcular"). En creación se guarda con el evento.

### Endpoint `POST /api/admin/events/[id]/categories/reorder` — cambio ADITIVO

- Body acepta opcionalmente `lots: [{ id, bibStart, bibEnd }]`: en la MISMA transacción del orden actualiza SOLO `bibStart`/`bibEnd` de categorías POR SU ID (validando pertenencia al evento, enteros ≥ 1 y bibEnd ≥ bibStart; entradas inválidas se ignoran; respuesta incluye `lotsUpdated`).
- Las llamadas previas `{ ids }` **no cambian de comportamiento** (`lotsUpdated: 0`). Garantías intactas: nunca crea/renombra/elimina categorías, jamás toca `categoryId` ni inscripciones/dorsales ya asignados.

### Verificación E2E (local, dev server + navegador real + BD real)

1. DOM: `scrollWidth` 1098 > `clientWidth` 844 en el contenedor `.vbr-scroll` (antes 0 overflow), interno `overflowX: visible`; scroll programático hasta el máximo exacto (254 px) y columnas "Dorsal desde/hasta" visibles tras desplazar (captura).
2. UI preset 50: toast "Dorsales asignados y guardados — 16 bloques de 50 — Élite: 1–50 … último dorsal 800" y BD con 16 bloques consecutivos 1..800.
3. UI custom "Otro" 80: 16 bloques 1..1280 persistidos al instante.
4. API: `{ids, lots}` aplica; `{ids}` a secas → `lotsUpdated: 0`; lotes inválidos (rango invertido, ID ajeno, texto) ignorados; sin auth → 401.
5. Regresión `scripts/test-bib-lots.ts`: **21/21 pass** — motor de asignación intacto (no se tocó `bib-lots.ts` ni `bib-assignment.ts`).
6. `tsc --noEmit`: mismos 8 errores pre-existentes antes/después (ninguno introducido).

**Archivos:** `src/app/globals.css` · `src/app/admin/(protected)/eventos/nuevo/EventFormPage.tsx` · `src/app/api/admin/events/[id]/categories/reorder/route.ts` · `scripts/test-lots-api.sh` (nuevo, pruebas de API).

---

## 🆕 SESIÓN 2026-12-01 (noche) — REVISIÓN DE SEGURIDAD COMPLETA (11 fixes, E2E 32/32)

**Commit:** `bf41c78` (push a `main` realizado; Vercel despliega automáticamente).

**Pedido del usuario:** "haz una revisión de seguridad de la plataforma (autenticación de admin y atletas, cookies, rate-limiting, validación de entradas, exposición de datos sensibles y rutas de debug), corrige cualquier punto débil sin dañar lo que ya funciona, deja todo documentado y haz push al terminar."

**Alcance auditado:** los 46 route handlers bajo `/api`, middleware.ts, `lib/auth.ts`, `lib/user-auth.ts`, `lib/admin-auth.ts`, `lib/rate-limit.ts`, cookies de sesión, cabeceras HTTP (next.config.ts), secretos en el repo (grep de tokens/contraseñas), scripts y carpetas auxiliares (`examples/`, `mini-services/`, `Caddyfile`).

### Hallazgos y correcciones (todo corregido en esta sesión)

| # | Severidad | Hallazgo | Corrección | Archivo(s) |
|---|-----------|----------|------------|------------|
| C1 | 🔴 CRÍTICO | **Exportador ChuckScore SIN auth**: `/api/admin/export/chuckscore?eventId=…` descargaba Excel con TODO el PII de participantes aprobados (nombre, DOB, género, teléfono, contacto de emergencia, grupo sanguíneo) — el eventId es público vía `/api/events` | `requireAuth` de admin + SQL parametrizado (`?` placeholders, nunca concatenar eventId) | `api/admin/export/chuckscore/route.ts` |
| C2 | 🔴 CRÍTICO | **`/api/debug` público** devolvía `DATABASE_URL` y `TURSO_DATABASE_URL` COMPLETOS + esquema | Solo admin + respuesta sanitizada (flags booleanos `hasDatabaseUrl/hasTursoUrl/hasTursoToken`, jamás valores) | `api/debug/route.ts` |
| C3 | 🔴 CRÍTICO | **`/api/setup-db` público**: cualquiera ejecutaba DDL/migraciones contra la BD de producción | `requireAuth` de admin | `api/setup-db/route.ts` |
| C4 | 🔴 CRÍTICO | **Tokens de sesión no firmados**: formato `SECRETO.payload` — el secreto VIAJABA dentro del token y el fallback (`vzlabike-admin-secret-key`) es público en GitHub → cualquiera podía forjar sesión admin y de atletas | **Firma HMAC-SHA256**: `payload.firma`; el secreto ya no viaja en el token y la firma es irrefabricable sin él; comparación timing-safe; rechaza formato antiguo → tras el deploy todos re-inician sesión | `lib/token-hmac.ts` (nuevo), `lib/auth.ts`, `lib/user-auth.ts`, `middleware.ts` (WebCrypto en edge) |
| C5 | 🔴 CRÍTICO | **`/api/setup-db-migration`** solo comprobaba PRESENCIA de cookie (no la verificaba) y exponía URL de BD truncada | `requireAuth` real + respuesta sin valores de entorno | `api/setup-db-migration/route.ts` |
| A1 | 🟠 ALTO | **`/api/runners/search` público sin rate-limit** con datos MÉDICOS (grupo sanguíneo, alergias), dirección y licencia federativa; sin uso en el frontend | `requireAuth` de admin | `api/runners/search/route.ts` |
| A2 | 🟠 ALTO | **`/api/runners/lookup` devolvía email/teléfono/DOB/contacto de emergencia de CUALQUIER cédula** (cédulas venezolanas secuenciales → scraping masivo a 60/min) | Máscara por sesión: perfil COMPLETO solo si el usuario autenticado tiene ese runner vinculado (auto-completado "yo" intacto — el wizard nace pre-cargado desde `/api/auth/me`); para terceros/sin sesión solo nombres, género, estado, ciudad, equipo y talla; rate limit dedicado 10/min | `api/runners/lookup/route.ts` |
| A3 | 🟠 ALTO | **Login de atletas con límite general 60/min** → fuerza bruta viable | Límite dedicado 10/min (`RATE_LIMITS.userAuth`) | `api/auth/iniciar-sesion/route.ts`, `lib/rate-limit.ts` |
| A4 | 🟠 ALTO | **Registro de cuentas 60/min** → spam de cuentas | Límite dedicado 8/min (`RATE_LIMITS.userRegister`) | `api/auth/registrarse/route.ts` |
| A5 | 🟠 ALTO | **`/api/events/[slug]/register` y `/register-group` sin sesión server-side**: el gate era solo de página; bots podían inscribir llamando la API directo | `requireUser` (sesión de atleta obligatoria); el wizard siempre la tiene (gate de página) — flujo de usuario intacto; `register-group` no tiene caller en UI | `api/events/[slug]/register/route.ts`, `register-group/route.ts` |
| A6 | 🟠 ALTO | **`/api/events/[slug]/registrations` (legado, sin caller)** exponía cédula completa + fecha de nacimiento de todos los inscritos, sin rate-limit | Campos sensibles fuera del select (queda nombre+categoría, igual que `/participantes`) + rate limit general | `api/events/[slug]/registrations/route.ts` |
| — | 🟡 MENOR | `/api/health` devolvía `dbError` crudo (puede filtrar detalles de conexión) | Error genérico; diagnóstico en logs | `api/health/route.ts` |

### Lo que se revisó y está BIEN (sin cambios)

- Cookies de sesión: `httpOnly`, `sameSite=lax`, `secure` en producción, `path=/`, expiración corta (admin 4h) — correctas en ambos sistemas.
- Contraseñas de atletas: scrypt con sal aleatoria por usuario + `timingSafeEqual`; comparación de contraseña admin en tiempo constante.
- Separación de roles: el token `role:"user"` jamás valida como admin y viceversa (verificado con forja).
- Middleware protege todas las páginas `/admin` con redirect a login; las 17 rutas `/api/admin/*` de datos verifican token correctamente (21 endpoints con `requireAuth/getAuthPayload`, los 4 sin auth son login/logout/verify/check que corresponde).
- `comparePassword` con padding anti-timing; cabeceras HTTP ya presentes (X-Content-Type-Options, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy, no-store en admin).
- Sin secretos en el repo: no hay `.env` commiteado, ni tokens GitHub, ni claves API en el código (grep exhaustivo).
- Lista pública `/participantes` y consulta `/mi-inscripcion` ya devuelven el mínimo de datos por diseño.
- Mensajes de error genéricos en login de atletas (no revela si existe el correo/cédula).

### Verificación (32/32 pasaron — script `scripts/test-security-e2e.sh` en el sandbox)

1. Los 5 endpoints críticos sin sesión → 401 ✓ · 2. Token ANTIGUO forjado (`secreto.payload`) rechazado ✓ · 3. Token manipulado rechazado ✓ · 4. Login admin + operaciones con token HMAC ✓ · 5. `/api/debug` sin valores de entorno ✓ · 6. Middleware redirige sin sesión y permite con sesión ✓ · 7. Lookup sin sesión sin email/teléfono/emergencia/DOB y con nombres ✓ · 8. Registro+login de atleta → lookup como DUEÑO con perfil completo (auto-completado intacto) ✓ · 9/13. Fuerza bruta: 11º intento → 429 ✓ · 10. `register`/`register-group` sin sesión → 401 ✓ · 11. Lista legacy sin cédula/DOB y estructura intacta ✓ · 12. `/api/health` sin error crudo y status ok ✓. `tsc --noEmit`: mismos 9 errores pre-existentes antes y después (ninguno introducido).

### Impacto operativo (avisar al organizador)

- **Tras el deploy: TODOS deben iniciar sesión de nuevo** (admin y atletas) porque el formato de token cambia; los usuarios con sesión activa son redirigidos al login automáticamente — es un re-login de una vez, sin pérdida de datos.
- `/api/setup-db` y `/api/setup-db-migration` ahora exigen estar logueado como admin (antes cualquiera los podía llamar). El flujo de migración en producción sigue igual: iniciar sesión en `/admin/login` y abrir la URL.
- **Recomendación URGENTE de configuración en Vercel** (no requiere código): definir `ADMIN_PASSWORD`, `TOKEN_SECRET` y `AUTH_SECRET` con valores fuertes y únicos en Settings → Environment Variables. Con HMAC los tokens ya no son forjables aunque el secreto real no sea el fallback; con las variables definidas, además, el fallback público deja de tener cualquier efecto.
- **Rotar el token de GitHub usado en sesiones anteriores** (quedó expuesto en el chat).

---

## 🆕 SESIÓN 2026-12-01 — SEIS FIXES DEL USUARIO (E2E verificados + PUSH REALIZADO)

**Reporte del usuario:** "esto sigue saliendo mal" (teléfono), "no puedo ordenar la sección de categorías",
"te pedí que esto lo quiero en el módulo de las categorías" (Tamaño de caja de entrega / Bloques de 100).

**FIX ADICIONAL (2026-12-01, tarde) — NOMBRE COMPLETO DE CATEGORÍA en la tabla del admin:**
la columna Nombre era la única flexible y quedaba aplastada por las columnas de ancho fijo
(Género/Edad/Dist/Precio/Dorsales) → el `<input>` recortaba los nombres ("Élite Mas…", "Juvenil M").
Solución: el input del nombre ahora se dimensiona dinámicamente al largo real del texto
(`width: max(14, len+3)ch` + tooltip `title`), la tabla hace scroll horizontal si hace falta.
Verificado con captura en /admin/eventos/[id]/editar: "Élite Masculino (Libre)",
"Juvenil Masculino (15-18)", "Máster A Femenino (30-39)" etc. se leen completos.

**FIX ADICIONAL 2 (2026-12-01, tarde) — SCROLL VISIBLE + NAVEGACIÓN POR TECLADO en las tablas del admin
(pedido: "colócale una barra de scroll, bien sea lateral y abajo, para poder moverme con las teclas"):**
- Nueva utilidad CSS `.vbr-scroll` en globals.css: barras de scroll SIEMPRE visibles
  (`scrollbar-color` estándar fuerza barras clásicas en Chrome/Edge/Firefox ≥121; fallback
  `::-webkit-scrollbar` 12px para Safari/Chrome viejos) — lateral e inferior, con pulgar gris
  oscuro y pista clara.
- Tabla de categorías (EventFormPage): contenedor con `tabIndex={0}` + `role="region"` +
  `aria-label` → se enfoca con Tab/clic y se mueve con FLECHAS (40px), AvPág/RePág e
  Inicio/Fin (nativo de contenedores con scroll enfocados); `max-h-96` → `max-h-[70vh]`
  (mucho más alto visible); anillo rojo al enfocar (`focus-visible`).
- Misma utilidad aplicada a la tabla de Eventos y a la de Inscripciones del admin.
- Texto de ayuda bajo la tabla explica cómo moverse.
- VERIFICADO en navegador: ↓↓↓ desplaza 120px, AvPág hasta el fondo (420px), estilos
  computados aplicados, las 16 categorías se ven y la tabla navega completa.

| # | Fix | Archivos | Verificación E2E (navegador real, localhost) |
|---|-----|----------|---------------------------------------------|
| 1 | **Teléfono header en UNA línea**: `whitespace-nowrap` + `shrink-0`; el número se muestra desde `xl` (donde hay espacio real) y en pantallas menores queda visible en la barra superior; nunca se parte en vertical ni se monta | `Header.tsx`, `TopBar.tsx`, `Footer.tsx` | ✅ Screenshot 1440px: "Contacto ☎ +58 412-016-2685" en una línea limpia |
| 2 | **"Tamaño de caja de entrega" movido de "Datos de Pago y Cajas de Entrega" → "Módulo y Generador de Categorías"** (bloque naranja junto al auto-cálculo de lotes, con el texto que citó el usuario) | `EventFormPage.tsx` | ✅ Screenshot: el bloque vive dentro del módulo de categorías; "Datos de Pago" quedó solo con cuentas de pago |
| 3 | **Orden manual de categorías**: columna "Orden" con grip + número, filas `draggable` (drag & drop), botones ↑/↓; persistencia INSTANTÁNEA en modo edición vía nuevo endpoint `POST /api/admin/events/[id]/categories/reorder` (solo UPDATE `sortOrder` por ID — jamás toca categoryId, lotes ni dorsales); el guardado masivo también envía `orden`; lectura en `sortOrder ASC` en editar/público | `EventFormPage.tsx`, `bulk/route.ts`, `reorder/route.ts` (nuevo), `editar/page.tsx`, `events/[slug]/categories/route.ts`, `db.ts` + `schema.prisma` (Category.`sortOrder`) | ✅ Click ↓ en Élite → BD actualizada al instante; drag & drop verificado; público refleja el nuevo orden; lotes intactos (1-41, 42-82, 83-123, 329-369, 411-451) |
| 4 | **Imagen del evento en tarjetas públicas**: el listado `/api/events` excluye base64 por peso → ahora envía `hasImage` (0/1) y la tarjeta sirve `/api/events/[slug]/image` (endpoint nuevo que convierte la data URL a binario con caché 60s); versionado por `updatedAt` | `api/events/route.ts`, `api/events/[slug]/image/route.ts` (nuevo), `EventCard.tsx`, `EventsSection.tsx` | ✅ Screenshot portada: LA RUTA DE LA CAMPAÑA ADMIRABLE muestra su foto en la tarjeta; evento sin imagen conserva el gradiente |
| 5 | **Maillot / Jersey (Ajuste FIT)**: selector **Sí/No por evento** en Configuración de Kit; al guardar persiste `includesJersey` + `hasJerseyGuide`; la página pública muestra la **guía ilustrada** (SVG con líneas de medición, tablas HOMBRE y MUJER: Pecho y Largo de talle, XS–3XL, pasos de medición); el wizard (paso 2) muestra **selector de talla** + botón "Ver guía de tallas" (modal) + fila en el resumen; se guarda `Registration.jerseySize` | `EventFormPage.tsx`, `EventEditPage.tsx`, `api/events/route.ts`, `admin/events/[id]/route.ts`, `EventDetailPage.tsx`, `JerseySizeGuide.tsx` (nuevo), `RegistrationWizard.tsx`, `OrderSummary.tsx`, `InscribirseClient.tsx`, `register/route.ts`, `db.ts` + `schema.prisma` | ✅ LA RUTA (id `cmx3ycyw20000u50a2rw7751d`) cargó "Sí"; guía pública con 2 tablas renderizada; wizard: talla XL elegida se refleja en el resumen |
| 6 | **Cambios del admin sin reflejarse** (auditoría): Next 16 ya es dinámico por defecto, pero se fijó `export const dynamic = "force-dynamic"` + `Cache-Control: no-store` en `/api/events/[slug]`, `/categories`, `/mi-inscripcion`, `/participantes` (defensa contra caché de build/CDN); la caché de la lista (15s) ya se invalida al guardar | `api/events/[slug]/*` | ✅ curl: `no-store` presente; el orden nuevo y la imagen aparecen al instante |

**Hallazgos y reparaciones de datos (BD local `db/custom.db`):**
- Una sesión perdida había escrito `hasJerseyGuide = 'yes'/'no'` como **TEXTO** (columna creada TEXT) → Prisma reventaba con "Inconsistent column data: Could not convert value "yes" to Boolean". **Reparado**: columnas `includesJersey`/`hasJerseyGuide` reconstruidas con afinidad BOOLEAN (DROP COLUMN + ADD COLUMN) y LA RUTA = 1. Se añadió **Step 2.6 de normalización en `db.ts`** (idempotente, convierte 'yes'/'true'/'si' → 1 al arrancar) para que ninguna BD vieja (local o Turso) vuelva a romperse.
- `Category.orden` (columna huérfana TEXT de la sesión perdida) NO se usa: el orden oficial es **`sortOrder`** (INTEGER, prisma + migración automática en Turso).

**COMPLETADO de esta sesión:**
1. **Push a GitHub REALIZADO** (2026-12-01) — commits `5fdcddb` + fix TS del endpoint de imagen (regex sin flag `/s`, Buffer tipado) subidos a `main`.
2. Vercel despliega automáticamente y **Turso auto-crea** las columnas nuevas (`Category.sortOrder`, `Event.includesJersey/hasJerseyGuide`, `Registration.jerseySize`) al primer request (patrón ALTER TABLE probado).
3. Si el organizador quiere su secuencia canónica aplicada de una vez en producción, basta abrir el evento y arrastrar las filas (se guarda al instante).
4. **Verificación local adicional (post-commit, pre-push):** endpoint de imagen devuelve JPEG real de LA RUTA (200, 173 KB); reorder API probada con login admin — invierte y restaura el orden con `updated:5`, lotes intactos; header renderiza `+58 412-016-2685` con `whitespace-nowrap`; LA RUTA tiene `includesJersey=1`, `bibBoxSize=100`.

---

## 🎯 IDENTIFICACIÓN DEL PROYECTO

| Campo | Valor |
|-------|-------|
| **Nombre** | VzlaBike and Run® |
| **Tipo** | Plataforma de cronometraje deportivo y organización de eventos |
| **Stack** | Next.js 16 + Prisma 6 + Tailwind CSS 4 + shadcn/ui |
| **Repo GitHub** | https://github.com/SEBASMTB/vzlabike-and-run |
| **Deploy Vercel** | https://vzlabike-and-run.vercel.app |
| **Base de datos** | Turso (libSQL) — `libsql://vzlabikeandrun-vbrresult.aws-us-west-2.turso.io` |
| **Guía staging** | `STAGING-SETUP.md` (subdominio + Turso separada, $0) |

---

## 🔑 CREDENCIALES Y ACCESO

| Servicio | Dato |
|----------|------|
| **Admin URL** | https://vzlabike-and-run.vercel.app/admin/login |
| **Admin Password** | `vzlabike2024` |
| **GitHub User** | `SEBASMTB` |
| **Vercel Team** | `venezuelabike-9338s-projects` |
| **Turso Org** | `vbrresult` (Free plan) |
| **Turso DB** | `vzlabikeandrun` (prod) |

**Variables de entorno (Vercel + .env local):**
- `DATABASE_URL` = `libsql://vzlabikeandrun-vbrresult.aws-us-west-2.turso.io`
- `TURSO_AUTH_TOKEN` = (en Vercel Environment Variables + .env local, NO en git)
- `AUTH_SECRET` = secreto de las sesiones de atleta (OPCIONAL: si no está cargado, usa `TOKEN_SECRET` y, al final, el fallback de desarrollo — **recomendado cargarlo en Vercel** para sesiones independientes del admin)
- `RESEND_API_KEY` = (pendiente del usuario, ver Notificaciones)

---

## 🌐 DIRECCIONES DE ACCESO (REGLA: SIEMPRE darlas al usuario)

> ⭐ **REGLA DE ORO impuesta por el usuario (2026-11-25):** *"RECUERDA SIEMPRE DARME LAS DIRECCIONES PARA ENTRAR"*.
> Al final de CADA cambio funcional, CADA sesión y CADA entregable, listar SIEMPRE las URLs
> actualizadas de todo lo que se creó o modificó + las de acceso general. Nunca terminar una
> respuesta sin direcciones de entrada.

### Generales
| Página | URL |
|--------|-----|
| **Inicio** | https://vzlabike-and-run.vercel.app/ |
| **Eventos (lista pública)** | https://vzlabike-and-run.vercel.app/eventos |
| **Tienda** | https://vzlabike-and-run.vercel.app/tienda |
| **Resultados** | https://vzlabike-and-run.vercel.app/resultados |
| **Monitor Live** | https://vzlabike-and-run.vercel.app/#monitor-live |

### Cuentas de atleta (2026-11-27)
| Página | URL |
|--------|-----|
| **Iniciar Sesión** (correo **o** cédula) | https://vzlabike-and-run.vercel.app/iniciar-sesion |
| **Registrarse** (vincula el historial por cédula al instante) | https://vzlabike-and-run.vercel.app/registrarse |
| **Mi Perfil** (Personal · Médica · Emergencia · Mis Inscripciones) | https://vzlabike-and-run.vercel.app/mi-perfil |

> **Flujo:** el público navega toda la web sin sesión (incluye detalle del evento y lista de inscritos). Al pulsar **"Inscribirme"** sin sesión → `/iniciar-sesion?redirect=/eventos/[slug]/inscribirse` (con enlace a `/registrarse?redirect=…`). Al registrarse con su **cédula**, si está en el histórico (tabla `Runner`) la cuenta queda **vinculada** y su ficha se pre-llena al instante; tras entrar, el navegador **vuelve solo** al wizard interrumpido con los datos desplegados.

### Panel Admin (contraseña: `vzlabike2024`)
| Página | URL |
|--------|-----|
| **Login Admin** | https://vzlabike-and-run.vercel.app/admin/login |
| **Dashboard** | https://vzlabike-and-run.vercel.app/admin |
| **Gestión de Eventos** (lotes de dorsales, cajas, cuentas de pago) | https://vzlabike-and-run.vercel.app/admin/eventos |
| **Inscripciones** (aprobar/rechazar, dorsales, ⚡ inscripción rápida, "Pagos sin Ficha", Excel/ChuckScore) | https://vzlabike-and-run.vercel.app/admin/inscripciones |
| **Admin Tienda** | https://vzlabike-and-run.vercel.app/admin/tienda |
| **Pedidos** | https://vzlabike-and-run.vercel.app/admin/pedidos |
| **Salir** | https://vzlabike-and-run.vercel.app/admin/logout |

### Por evento (patrón + eventos activos)
- Detalle: `/eventos/{slug}` · **Inscribirse (wizard 3 pasos):** `/eventos/{slug}/inscribirse` · **Lista inscritos:** `/eventos/{slug}/inscritos`
- Ejemplo completo (LA RUTA DE LA CAMPAÑA ADMIRABLE):
  - https://vzlabike-and-run.vercel.app/eventos/la-ruta-de-la-campana-admirable
  - https://vzlabike-and-run.vercel.app/eventos/la-ruta-de-la-campana-admirable/inscribirse
  - https://vzlabike-and-run.vercel.app/eventos/la-ruta-de-la-campana-admirable/inscritos

**Slugs activos (8):** `farmaluna-10k-2024` · `womens-run-2024` · `la-ruta-digital-2024` · `maraton-caracas-2024` · `triatlon-vzla-2024` · `21k-la-autopista` · `la-ruta-de-la-campana-admirable` · `miss`

---

## ✅ FUNCIONES OPERATIVAS (Implementadas y funcionando)

### 👤 CUENTAS DE ATLETA + MI PERFIL (2026-11-27, commits `178db28` + `033f471` + `bbea7c6` + `d66a34b` + `d5d7e92` + `6061dbe` — verificado E2E local con navegador real + curl)
- [x] **Modelo `User`** (email único + `passwordHash` scrypt con sal + `nombre` + `role` + `runnerId` @unique → vínculo 1:1 con `Runner`; la cédula vive SOLO en Runner). DDL `CREATE TABLE IF NOT EXISTS` + índices únicos añadidos a `db.ts` y `db-init.ts` → **Turso crea la tabla sola al primer request** (sin migración manual)
- [x] **`/registrarse`** — cuenta con nombre, apellido, **CÉDULA** (obligatoria), email y contraseña. Al escribir la cédula busca en el histórico (`/api/runners/lookup`, debounce): si existe muestra **"¡Historial encontrado!"** con el nombre de la ficha; al enviar, la cuenta queda **VINCULADA** (`runnerId`) y ya ve su ficha pre-llenada. 409 si el email o la cédula ya tienen cuenta (nunca secuestra un Runner vinculado a otro usuario). Si el Runner no tenía email, se rellena con el de la cuenta
- [x] **`/iniciar-sesion`** — login por **correo O cédula** + contraseña (la cédula resuelve vía Runner vinculado). `?redirect=` validado **anti open-redirect** (solo rutas internas) y devuelto al flujo interrumpido. Si ya hay sesión, la página re-direcciona al destino
- [x] **Acceso obligatorio al inscribirse** — el público ve toda la web sin sesión (detalle, inscritos, resultados); `/eventos/[slug]/inscribirse` (server component con `cookies()`) redirige con **`redirect()` de next/navigation** (el meta-refresh/NextResponse NO funciona en Next 16/Turbopack) a `/iniciar-sesion?redirect=/eventos/[slug]/inscribirse`. Tras entrar o registrarse, vuelve **solo** al wizard
- [x] **Wizard con auto-despliegue** — logueado, los datos del atleta se despliegan solos en el Paso 1 (banner verde con nombre, via prop `sessionRunner` alimentada por `/api/auth/me`); **"Para otra persona"** sigue disponible para inscribir a un tercero y resetea el formulario
- [x] **`/mi-perfil`** — panel del atleta con menú lateral VBR (tarjeta con iniciales + badge **"Cédula verificada · {cédula}"**): **Información Personal** (nombre, apellido, cédula solo-lectura, correo de la cuenta, fecha nacimiento, sexo, teléfono/WhatsApp, estado, ciudad, club, talla), **Información Médica** (grupo sanguíneo + alergias/condiciones) y **Contacto de Emergencia** (nombre, teléfono, parentesco) — cada sección con guardado propio → **Mis Inscripciones** agrupadas en **Pendientes / Aprobadas (dorsal grande + caja de retiro) / Rechazadas (con motivo)**, con enlace al evento y estado vacío amable
- [x] **Sin vínculo → banner "Vincula tu cédula"** en /mi-perfil: PATCH con la cédula busca el Runner histórico y lo vincula (404 si no existe en el histórico, 409 si es de otra cuenta)
- [x] **APIs** (todas con rate-limit y privacidad estricta):
  - `POST /api/auth/registrarse` — crea cuenta + vincula Runner por cédula + **cookie de sesión inmediata**
  - `POST /api/auth/iniciar-sesion` — correo o cédula; mensaje de error genérico
  - `POST /api/auth/cerrar-sesion` — borra la cookie
  - `GET|PATCH /api/auth/me` — ficha propia (runner completo incl. médica) / edición de la ficha propia + vinculación por cédula + nombre visible
  - `GET /api/auth/mis-inscripciones` — historial propio (`runnerId` o cédula en filas legacy `recipientCedula/idNumber`) agrupado por estado; **401 sin sesión**; nunca expone PII de terceros
- [x] **`getDb()` explícito** en registrarse/iniciar-sesion y en `getSessionUser()` — el init/DDL de BD queda garantizado también en desarrollo (el proxy de `db.ts` solo auto-inicia en producción). Patrón comprobado de la reconstrucción anterior
- [x] **Header con sesión** — sin sesión: **Iniciar Sesión** + **Registrarse** (desktop y móvil, con `?redirect=` a la página actual); con sesión: chip con el nombre → **Mi Perfil** + botón **Cerrar sesión**. **EventCard** de la portada ahora dice **"Inscribirme"** (acceso directo al evento)
- [x] **Seguridad** — scrypt con sal aleatoria por usuario + comparación constant-time, cookie `vbr_user_token` httpOnly/SameSite=Lax/secure en producción (30 días), token firmado con `AUTH_SECRET` (fallback `TOKEN_SECRET`, fallback dev); roles separados: el token user (role:"user") jamás valida como admin y viceversa

### 📥 IMPORTACIÓN INCREMENTAL DE CORREDORES (2026-11-27, commit `b71a487` — probado: crear, re-carga idempotente sin duplicar y merge sin borrar sobre SQLite desechable)
- [x] **`scripts/import-runners.ts`** — CSV UTF-8 (con o sin BOM) en **lotes de 500**, **upsert por CÉDULA NORMALIZADA** (`V-12.345.678` → `V12345678`, convención compartida en `src/lib/cedula.ts`): si la cédula ya existe **JAMÁS duplica** el corredor. **MERGE SIN BORRAR**: pre-query de los existentes del lote y campo a campo gana el valor no-vacío del CSV; los vacíos conservan el dato vigente → un lote nuevo con columnas en blanco NUNCA borra información válida
- [x] **Encabezados EXACTOS del CSV (plantilla oficial `plantilla-corredores-vbr.csv`):**
  ```
  CEDULA,NOMBRE,APELLIDO,FECHA_NACIMIENTO,SEXO,EMAIL,TELEFONO,ESTADO,CIUDAD,DIRECCION,CLUB,TALLA,GRUPO_SANGUINEO,ALERGIAS,EMERGENCIA_NOMBRE,EMERGENCIA_TELEFONO,EMERGENCIA_PARENTESCO
  ```
  (obligatorios: `CEDULA`, `NOMBRE`, `APELLIDO` — resto opcional) + alias históricos aceptados: `FECA DE NAC`, `FECHA NAC`, `FECHA DE NACIMIENTO`, `E MAIL`, `TEAM`
- [x] Detecta delimitador `,` o `;` (Excel español), fechas ISO / DD-MM-YYYY / MM-DD-YYYY (ambiguo → latino) y normaliza sexo (M/F/MASC/FEM…), talla (XS–XXXL) y grupo sanguíneo; duplicados DENTRO del mismo CSV se consolidan (gana el último no-vacío); fecha faltante se estima 01/01/1990 con aviso
- [x] `--dry-run` para simular; reporte final: leídos, válidos únicos, omitidos (fila y motivo), creados, actualizados, errores, total en BD y tiempo
- [x] **Uso:** `npx tsx scripts/import-runners.ts corredores_vbr.csv [--dry-run]` — en producción exportar `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` (o `DATABASE_URL=libsql://…`). Compatible con los 4.000 corredores iniciales y los lotes futuros
- [x] Eliminado `prisma/import-runners.ts` (legacy): su rama UPDATE sobrescribía los campos con los valores del CSV **incluso vacíos** → riesgo de borrado de datos históricos

### 🏠 Páginas públicas
- [x] `/` — Landing page (Hero, Features, Events, Services, Contact)
  - [x] Tipografía **Figtree** global (estilo Active Network) — commit `faf9474`
  - [x] Sección **¿Por Qué Elegirnos?** como **ficha técnica de cronometraje** negro/rojo — commit `f6dad5d`: fondo `#0B0B0F` con retícula blueprint, cabecera mono con punto pulsante, 6 tarjetas oscuras con iconos técnicos y pies de spec monospace. **Diferenciación visual deliberada** vs Próximos Eventos (claro, foto, contadores)
  - [x] **Commit `847abda`**: countdown dinámico al próximo evento real de BD, copy del monitor live (QR + LED + certificado), aliados gestionables con `src/config/partners.ts`
- [x] `/eventos` — Listado público con filtros y buscador + hero multi-disciplina (`0bfe73a`)
- [x] `/eventos/[slug]` — Detalle de evento
  - [x] **Cupos disponibles en vivo** — `registrationCount` real con barra (`0b1b979`)
  - [x] Enlace "Ver lista de inscritos (N)" (`0b1b979`)
  - [x] **Consulta "¿Ya te inscribiste?"** — cédula → estado + **dorsal + caja de retiro** (`71b6595`, `BibLookupWidget` + `GET /api/events/[slug]/mi-inscripcion`, rate-limited, sin PII)
- [x] `/eventos/[slug]/inscritos` — Lista pública por evento (stats, buscador, imprimir, sin PII; con **columna Caja** para aprobados)
- [x] **Sección Monitor Live** (`/#monitor-live`) — foto real del monitor, bisel, badge EN VIVO, 4 beneficios y CTAs — `1b9a1e4`
- [x] `/eventos/[slug]/inscribirse` — **Wizard de 3 pasos estilo Hipereventos** (`0f7fcdc`) + **gate de sesión** (2026-11-27)
  - **Paso 1 Datos del Corredor:** tipo (para mí/otro), autocompletado por cédula desde `Runner` (`/api/runners/lookup`) **y ahora prellenado instantáneo con la sesión** (banner con nombre), identidad, contacto, estado/ciudad y contacto de emergencia
  - **Paso 2 Categoría y Talla:** club/team, **categoría asignada automáticamente y bloqueada** por fecha de nacimiento + género, talla de franela
  - **Paso 3 Pago:** **monto y tasa BCV congelados**, **cuentas de destino configurables por evento** (Pago Móvil/Transferencia/Zelle/Binance/Divisas, solo en este paso), referencia única por evento, comprobante comprimido (≤3MB) y waiver
  - Recibo final imprimible; el dorsal se muestra como "se asigna al aprobar"
- [x] `/tienda` — Tienda de productos · `/resultados` — Redirige a resultados externos

### 🔐 Panel Admin (`/admin/*`)
- [x] Login con contraseña + middleware de auth + guard server-side
- [x] **Gestión de eventos** (CRUD completo): banners, kit, premios, reglas, patrocinadores; **tamaño de caja física** (bloques 100/150), **editor de cuentas de pago** (`Event.paymentAccounts`), **categorías con lotes de dorsales** (`Category.bibStart/bibEnd` + auto-cálculo correlativo Élite primero + validación de solapamientos) — `1d796da`
- [x] **Gestión de inscripciones REDISEÑADA** (`1a6313b`): pendientes por defecto, acciones masivas, rechazo con motivo obligatorio (correo automático), aprobación con dorsal+caja al instante, bandeja **"Pagos sin Ficha"** con conciliación y aprobación 1-clic, **"Inscripción rápida en sitio / WhatsApp"** (⚡ APPROVED con dorsal+caja), vista detalle completa
- [x] **Exportación Excel general** (28 columnas incl. Caja y Motivo de rechazo) y **ChuckScore** (solo APROBADOS, por dorsal, con Kit Box)

### ⚙️ Motor de dorsales (`d739ff1`, corregido `75eb592`)
- [x] **ORDEN CANÓNICO**: números más bajos → **Élite**, luego **Juvenil**, resto de menor a mayor edad; un corredor SOLO recibe números de SU lote — jamás el #1 de otra categoría
- [x] **Margen de reserva +10 por categoría** (`RESERVA_PRESENCIAL=10` en `src/lib/bib-lots.ts`)
- [x] **Lote explícito** (`Category.bibStart/bibEnd`) estricto; **sin lote → lote IMPLÍCITO** con el mismo orden; lote lleno → error claro, nunca invade
- [x] **Asignación atómica** (`src/lib/bib-assignment.ts`) con reintentos ante concurrencia
- [x] **Bulk de categorías = UPSERT** que preserva IDs → `Registration.categoryId` no se rompe
- [x] **APLICADO EN PRODUCCIÓN**: CAMPAÑA ADMIRABLE con 16 lotes; 3 inscripciones re-asignadas (616/493/575)
- [x] **PENDING/REJECTED nunca queman dorsales** + índice único parcial `(eventId, bibNumber)` + referencia de pago única por evento + estados únicos PENDING/APPROVED/REJECTED + modelo `PaymentRecord`
- [x] Test unitario 21/21 (`scripts/test-bib-lots.ts`)

### 🔔 Notificaciones al corredor (`b0aeace` + `f9bb411` + `8ad440b`)
- [x] **Correo al APROBAR** (dorsal destacado + caja + categoría + datos del evento) y **al RECHAZAR** (motivo + pasos para corregir) — jamás bloquean la operación; `emailSent/emailSentTo/emailError` en la respuesta admin
- [x] **Botón WhatsApp en /admin** (`src/lib/notify.ts`): por fila APPROVED, en detalle y en inscripción rápida — `wa.me` con mensaje armado (normaliza teléfonos VE)
- [x] **Consulta pública sin PII** (`GET /api/events/[slug]/mi-inscripcion`): solo nombre/categoría/estado/dorsal/caja/talla (+ motivo SOLO si REJECTED); rate-limited
- [x] **⚠️ CONFIGURACIÓN PENDIENTE DEL USUARIO (5 min)**: cargar `RESEND_API_KEY` (y opcional `FROM_EMAIL` con dominio verificado) en Vercel → Environment Variables. Sin la key TODO funciona; solo se saltan los correos (`emailSkipped`)

### 🧹 Limpieza y seguridad (`71b6595`)
- [x] Eliminado código muerto con fuga PII (`/api/registrations/lookup`, dialogs legacy, `/api/register*`, `/api/eligibility`)
- [x] `GET /api/registrations` exige auth; serialización BigInt segura en `/api/events` (`467052e`)

### 🗄️ Base de datos
- [x] Turso configurado; migración automática al primer request (`src/lib/db.ts`: CREATE TABLE IF NOT EXISTS + ALTER TABLE + índices, cada statement con catch propio)
- [x] **Tabla `User` nueva (2026-11-27)** con vínculo 1:1 a Runner — se crea sola en Turso al primer request tras el deploy
- [x] 9 eventos existentes + persistencia garantizada

---

## 📁 ARQUITECTURA DE ARCHIVOS CLAVE

```
/home/z/my-project/vzlabike-and-run/
├── PROYECTO-ESTADO.md             # ← ESTE ARCHIVO (también en el repo)
├── SESSION-RESUME.md              # Prompt de reanudación (también en el repo)
├── prisma/schema.prisma           # Runner + User(nuevo) + Event + Category(+bibStart/End) + Registration(+rejectReason/bibBoxLabel) + PaymentRecord + Product
├── scripts/import-runners.ts      # ⭐ Importación incremental CSV por cédula (lotes 500, upsert merge sin borrar)
├── src/lib/db.ts                  # Prisma factory (Turso→file→/tmp) + DDL + EXPECTED_COLUMNS + índices únicos (+ tabla User)
├── src/lib/db-init.ts             # Init explícito alternativo (mismo DDL con User)
├── src/lib/user-auth.ts           # ⭐ Sesiones de atleta (scrypt, token AUTH_SECRET, cookie vbr_user_token, guards)
├── src/lib/cedula.ts              # ⭐ normalizeCedula compartida (importación/registro/cuentas)
├── src/lib/bib-assignment.ts      # ⭐ Asignación atómica de dorsales
├── src/lib/bib-lots.ts            # ⭐ Orden canónico + RESERVA_PRESENCIAL=10
├── src/lib/payment-accounts.ts    # ⭐ Cuentas de pago + normalizePaymentRef + bibBoxLabel
├── src/lib/email.ts               # ⭐ Correos Resend (pre-registro/aprobación/rechazo)
├── src/lib/notify.ts              # ⭐ WhatsApp aprobación (wa.me)
├── src/middleware.ts              # Auth middleware /admin/*
├── src/app/
│   ├── page.tsx                   # Landing (+ EventsSection con CTA Inscribirme)
│   ├── iniciar-sesion/            # ⭐ Login por correo o cédula + ?redirect= anti open-redirect
│   ├── registrarse/               # ⭐ Cuenta por cédula + vista previa "¡Historial encontrado!"
│   ├── mi-perfil/                 # ⭐ Menú lateral: Personal/Médica/Emergencia/Mis Inscripciones
│   ├── (main)/eventos/[slug]/
│   │   ├── EventDetailPage.tsx    # Detalle + BibLookupWidget
│   │   ├── inscribirse/page.tsx   # ⭐ GATE server: exige sesión con redirect() + ?redirect=
│   │   ├── inscribirse/InscribirseClient.tsx  # ⭐ Carga /api/auth/me y pasa sessionRunner al wizard
│   │   └── inscritos/             # Lista pública (+ Caja)
│   ├── admin/(protected)/…        # Panel admin completo
│   └── api/
│       ├── auth/                  # ⭐ registrarse · iniciar-sesion (correo o cédula) · cerrar-sesion · me(GET/PATCH) · mis-inscripciones
│       ├── events/[slug]/…        # register · mi-inscripcion · participantes · categories
│       ├── runners/lookup         # Autocompletado por cédula (usado por registro y wizard)
│       └── admin/…                # registrations (PATCH/bulk/quick) · payments · export
├── src/components/
│   ├── Header.tsx                 # ⭐ Botones de sesión (desktop+móvil) con estado real
│   ├── EventCard.tsx              # ⭐ CTA "Inscribirme"
│   └── registration/RegistrationWizard.tsx  # ⭐ prop sessionRunner (prellenado con sesión)
└── download/
    ├── plantilla-corredores-vbr.csv   # Plantilla oficial 17 columnas del importador
    └── STAGING-SETUP.md               # Guía staging
```

---

## 📊 ESTADO DE LA BASE DE DATOS (Turso)

- **Tablas:** Event (40 cols), Registration (35 cols), Runner, **User (nuevo 2026-11-27: email/passwordHash/nombre/role/runnerId únicos)**, Category (8 cols), PaymentRecord (14 cols), Product, ProductOrder
- **Eventos:** 9 totales (8 seed/demo + MISS restaurado)
- **Inscripciones reales:** 3 (FELIPI MORENO bib 616, NATHALIE MORENO bib 493, FUNDACION VENEZUELABIKE bib 575 — APPROVED, evento LA RUTA DE LA CAMPAÑA ADMIRABLE; verificado 2026-11-25)
- **⚠️ Pendiente usuario:** re-subir la imagen del evento MISS desde el panel (perdida en el incidente 2026-11-10)

---

## 🧪 RESULTADOS DE PRUEBAS (2026-11-27 — reconstrucción final, navegador real + curl sobre build de producción local)

| Prueba | Resultado |
|--------|-----------|
| Build de producción completo sin errores de TS | ✅ |
| `/registrarse`, `/iniciar-sesion`, `/mi-perfil`, `/eventos` → 200 | ✅ |
| Header sin sesión: botones Iniciar Sesión + Registrarse (desktop y móvil) | ✅ |
| Gate: `/eventos/{slug}/inscribirse` sin sesión → navegador aterriza en `/iniciar-sesion?redirect=%2Feventos%2F…` | ✅ |
| Registro con cédula histórica `V-12.345.678` → banner "¡Historial encontrado! JUAN PÉREZ" | ✅ |
| Registro enviado → auto-login → /mi-perfil con ficha pre-llenada (JUAN PÉREZ) + badge "Cédula verificada · V12345678" | ✅ |
| Mis Inscripciones: estado vacío amable ("Todavía no te has inscrito…") | ✅ |
| Cerrar sesión → home; header vuelve a Iniciar Sesión/Registrarse | ✅ |
| Login por CÉDULA `V-12.345.678` → ok (resuelve vía Runner vinculado) | ✅ |
| Login por EMAIL → ok; contraseña mala → error genérico | ✅ |
| Tras login con redirect pendiente → vuelve SOLO a la inscripción del evento | ✅ |
| Wizard pre-llenado con sesión: nombres, email histórico y emergencia de la ficha | ✅ |
| "Para otra persona" disponible (inscribir a un tercero) | ✅ |
| Importador: 1ª carga crea; 2ª carga idéntica NO duplica (2 creados → 0 creados/2 actualizados) | ✅ |
| Importador merge sin borrar: CSV parcial con teléfono nuevo actualiza teléfono y CONSERVA alergias "Penicilina" y club vacíos en CSV | ✅ |
| Importador --dry-run: preview sin escribir BD | ✅ |
| Privacidad: `/api/auth/me` sin sesión → 401; cookie httpOnly; roles user/admin no intercambiables | ✅ |

### Producción (E2E históricos, datos de prueba eliminados al final)
| Prueba | Resultado |
|--------|-----------|
| Wizard: registro → PENDING sin dorsal; ref duplicada → 400 | ✅ |
| Aprobar → dorsal + Caja; rechazo con motivo → libera dorsal + correo | ✅ |
| mi-inscripcion público: aprobado ve dorsal+caja; rechazado ve motivo; sin PII | ✅ |
| ChuckScore/Excel 200; /api/registrations sin auth → 401 | ✅ |
| Conciliación por referencia (66-0123 ↔ 660123) | ✅ |

---

## ⚠️ ERRORES PENDIENTES / ISSUES CONOCIDOS

| # | Issue | Estado | Nota |
|---|-------|--------|------|
| 1-18 | (históricos 1–18) | ✅ Resueltos | Detalle en SESSION-RESUME.md |
| 19 | `src/app/api/debug/route.ts` puede exponer info | **Baja prioridad** | Solo accesible con auth |
| 20 | PUT/DELETE admin usan interpolación de strings con escape `''` | ⚠️ Aceptable | Refactorizar si el adaptador soporta params |
| 23 | Correo al aprobar/rechazar | ✅ Resuelto (`b0aeace`+`f9bb411`) | Falta SOLO acción del usuario: cargar `RESEND_API_KEY` en Vercel |
| 24 | **PUSH de la reconstrucción** (2 sesiones perdidas por reciclado del sandbox sin credenciales) | ✅ **RESUELTO 2026-11-27** | El usuario proveyó un token de push; commits `178db28…6061dbe` + docs puestos en `main`. Tras el deploy, Turso crea la tabla `User` al primer request |
| 25 | **Lotería de eventos en portada** — reporte del usuario "Próximos Eventos sin eventos" | ✅ Resuelto | El evento activo se creó el 25-nov (después del reporte); `/api/events` devuelve 1 evento y la portada lo renderiza (verificado con navegador). La sección muestra cards con CTA Inscribirme |
| 26 | `AUTH_SECRET` en Vercel | ⚠️ Recomendado (no bloqueante) | Sin él las sesiones de atleta comparten secreto con el admin (roles separados, seguro); cargar `AUTH_SECRET` aísla los sistemas |

---

## 🔄 HISTORIAL DE COMMITS (git log)

```
bf41c78 security: revision de seguridad completa — 11 fixes (5 criticos, 6 altos): tokens HMAC-SHA256, chuckscore/debug/setup-db solo admin, lookup con mascara de PII, sesion server-side en register, rate limits dedicados, registrations publico sin cedula/DOB, health sin error crudo
e269b91 feat(admin): barras de scroll siempre visibles (lateral e inferior) + navegacion por teclado en tablas del panel (.vbr-scroll, tabIndex=0, flechas/AvPag/Inicio-Fin, max-h-70vh)
41ed463 fix(admin): nombre completo de categoria visible en la tabla — input dimensionado al largo real del texto (max(14,len+3)ch) + tooltip
abfa894 fix(api): endpoint imagen sin flag regex /s (compat ES2017) y Buffer tipado
5fdcddb feat(panel+publico): 6 fixes del usuario (telefono nowrap, caja de entrega en categorias, orden manual drag&drop con sortOrder+reorder API, imagen publica, maillot/jersey FIT con guia de tallas, anti-cache force-dynamic)
6061dbe fix(auth): getDb() explicito en registro y login (init/DDL garantizado tambien en dev) y en getSessionUser
docs    PROYECTO-ESTADO.md + SESSION-RESUME.md incluidos en el repo (persistencia de contexto)
b71a487 feat(import): importador incremental scripts/import-runners.ts - upsert por cedula normalizada en lotes de 500 con merge sin borrar datos validos
d5d7e92 refactor(auth): login tambien por cedula, AUTH_SECRET dedicado con fallbacks, lib/cedula.ts, guard anti open-redirect, importador acepta delimitador ; (elimina prisma/import-runners.ts legacy)
d66a34b feat(header): botones Iniciar Sesion/Registrarse en cabecera y menu movil, chip Mi Perfil + Cerrar sesion, CTA Inscribirme en tarjetas
bbea7c6 feat(inscripcion): acceso obligatorio al inscribirse - gate server con redirect al login y wizard prellenado con la ficha del Runner vinculado
033f471 feat(usuarios): paginas /iniciar-sesion, /registrarse y /mi-perfil (redirect ?redirect=, vista previa de historial, panel con pestañas)
178db28 feat(auth): cuentas de comunidad - modelo User vinculado a Runner por cedula (scrypt + cookie 30d) y APIs registrarse/iniciar-sesion/cerrar-sesion/me/mis-inscripciones
847abda feat(home): conteo +500 eventos, countdown dinamico al proximo evento real, monitor live QR+LED+certificado y aliados gestionables
9060377 36bf27aa-… (accidental: solo db/custom.db)
b2555c8 docs: estado y session-resume actualizados a f6dad5d
f6dad5d feat(diseno): 'Por que elegirnos' como ficha tecnica de cronometraje (negro/rojo)
3026a0d docs: estado y session-resume a 8ad440b (correo de rechazo verificado)
8ad440b fix(email): reportar el error real de Resend (SDK v6 devuelve error)
f9bb411 feat(rechazo): correo automatico al rechazar (motivo + pasos)
3cbb3b0 docs: estado y session-resume a b0aeace
b0aeace feat(notificaciones): correo al aprobar + WhatsApp en panel + PII verificado
3410b9e docs · 75eb592 fix(dorsales) orden canonico · 040a3ea docs regla de oro URLs · cb25c17 fix(admin) filtro pagos
```

---

## 🛡️ BLINDAJE PARA EL CORTE DE DNS / INSCRIPCIONES MASIVAS (2026-12-24)

Antes de abrir inscripciones masivas (Media Maratón Internacional de San Sebastián y La Ruta
de la Campaña Admirable) la plataforma quedó blindada en respaldos, seguridad y estabilidad:

1. **RESPALDO DESCARGABLE EN EL PANEL** — botón «Respaldo» en Inscripciones →
   `GET /api/admin/export/backup` (requireAuth): JSON COMPLETO por evento y GLOBAL
   (eventos, categorías con lotes, modalidades, inscripciones con todos los campos de pago
   y dorsal, pagos `PaymentRecord`, usuarios SIN hashes de contraseña, corredores y lotes de
   importación) + CSV plano por dataset (inscripciones / pagos / usuarios / dorsales; UTF-8
   BOM, punto y coma). Dónde vive cada cosa: comprobantes en **Vercel Blob**
   (`comprobantes/{eventId}/`, URLs en `paymentProofUrl` — persistente, verificado con
   `scripts/verify_blob_produccion.py`); snapshots/PITR de Turso se gestionan desde
   console.turso.net → Backups (ver BD-MANAGEMENT.md §5.1/§5.2).
2. **ASIGNACIÓN ATÓMICA DE DORSALES** — `assignBibForRegistration` (bib-assignment.ts) corre
   la sección crítica (leer tomados → elegir → escribir) dentro de UNA transacción
   interactiva de BD (`db.$transaction`): SQLite/libSQL serializa escritores, así que dos
   aprobaciones simultáneas jamás ven el mismo takenSet — sin duplicados y SIN SALTOS.
   Índice único parcial `(eventId, bibNumber)` como última barrera + reintento P2002 (hasta 8).
   Fallback automático si el runtime no soporta transacciones interactivas.
   PROBADO: `scripts/test_dorsales_concurrencia.ts` 15/15 — 20 simultáneas en lote 100–129 →
   secuencia EXACTA contigua 100..129; 15 sobre lote de 10 → 10 asignados + 5 con motivo
   «lote lleno»; 10+10 en dos categorías al mismo tiempo → cero invasión de tramos.
3. **SEGURIDAD Y ACCESOS** — verificador automático `scripts/verificar_seguridad_admin.py`
   (76 verificaciones): TODA ruta `/api/admin/**` exige sesión en CADA método HTTP
   (requireAuth), páginas /admin protegidas por middleware HMAC (WebCrypto) +
   `checkAdminAuth` server-side en el layout; `src/middleware.ts` (duplicado obsoleto con el
   validador VIEJO `secreto.payload`) ELIMINADO — un solo middleware, formato HMAC.
   Turnstile server-side verificado en registro, dupla, grupo, reenvío de verificación y
   NUEVO en recuperación de contraseña (widget en /olvidar-contrasena + verifyTurnstile en la
   ruta; fail-open sin clave en dev/E2E, fail-closed en producción). Rate limits propios en
   login (10/min), registro (8/min), recuperación (5/15 min), admin auth (10/min). Escaneo de
   credenciales versionadas: cero secretos reales en el repo (sin .env en git; el token del
   push lo rota el organizador).
4. **MÓVIL Y CORREOS** — compresión en navegador REFORZADA (file-upload.tsx): 1600px/JPEG
   0,82 y SI el data URL sigue > 1,4 MB una SEGUNDA PASADA a la mitad de tamaño y calidad 0,7
   (fotos de 12 MP+ con señal móvil lenta dejan de bloquear la subida). Panel de
   inscripciones: indicador server-side de correos **Enviados / Fallidos / Pendientes** por
   evento (`notificationCounts` en GET /api/admin/registrations, chips clicables que aplican
   el filtro) + botón **«Reintentar fallidos»** que reenvía SOLO los ERROR por la misma cola
   anti-límite de Resend (los ENVIADO jamás se repiten por el anti doble envío 409).
5. **AUDITORÍA Y CRONOMETRAJE** — nueva tabla `AuditLog` (DDL + schema; SOLO INSERT, jamás se
   edita/borra): `registrarAccion()` (src/lib/audit.ts) deja rastro en dorsal manual, cambios
   de estado, edición/eliminación de inscripciones, creación/edición/borrado de categorías
   (con lote antes/después) e importación/reversión/eliminación de lotes; API de consulta
   `GET /api/admin/audit` (solo lectura, 401 sin sesión) y visor «Auditoría de cambios de
   admin» en el Dashboard (hora Venezuela). Exportación cronometraje: ChuckScore/IPICO
   (.xlsx) existente + NUEVO **RACE RESULT 14 (.csv)** por evento (solo aprobados, Bib sin
   «#», Contest = modalidad, fecha DD/MM/YYYY, punto y coma, BOM UTF-8).

VERIFICADO: e2e_blindaje_corte_dns 64/64 (auth de las rutas nuevas, JSON/CSV de respaldo,
RACE RESULT, notificationCounts, auditoría con antes/después) · test_dorsales_concurrencia
15/15 ×2 · verificar_seguridad_admin 76/76 · regresión e2e_importador_masivo 83/83,
e2e_importador_aislamiento 81/81, e2e_importador_divina 46/46, e2e_eliminacion_lotes 41/41,
e2e_notificar_bulk 24/24, e2e_tallas_evento 37/37, test-password-reset 40 pass (1 preexistente
igual en HEAD), test_importador_modalidad / test_importador_lote_dorsales / test_tallas_evento
TODO OK · tsc 14 preexistentes (0 nuevos) · next build OK · BD local restaurada al estado
commiteado. NO SE TOCARON: flujo de pago y 6 métodos/Cashea, wizard público, emparejador
T1–T4, historial/borrado/revertir (guards intactos), correos de aprobación individual,
tallas por evento, check-cedula.

---

## 📥 IMPORTACIÓN — CÓMO CARGAR LOS 4.000 CORREDORES Y LOTES FUTUROS

1. Descargar la plantilla: `download/plantilla-corredores-vbr.csv` (17 columnas, ejemplo incluido)
2. Llenarla con los datos del Excel histórico (UTF-8; obligatorios: `CEDULA`, `NOMBRE`, `APELLIDO`)
3. Local: `npx tsx scripts/import-runners.ts corredores_vbr.csv --dry-run` (revisar reporte) y sin `--dry-run` para importar
4. En producción (Turso): `TURSO_DATABASE_URL=libsql://… TURSO_AUTH_TOKEN=… npx tsx scripts/import-runners.ts corredores_vbr.csv`
5. Lotes futuros: repetir con el mismo CSV o nuevos; **nunca duplica** y **nunca borra** datos válidos


---

## ⚡ FLUJO 2 PASOS DE DORSALES/CORREOS + COTIZADOR + PORTADA (2026-12-31, §FLUJO-2P / §COTIZADOR / §PORTADA-CRONO)

### §FLUJO-2P — Dorsal y correo desacoplados para lotes/cargas masivas (regla global, flujo web intacto)
- **Columnas ADITIVAS** (retrocompatibles, con DEFAULT): `Registration.bibStatus` ('' = flujo actual |
  'BORRADOR' = dorsal asignado EN REVISIÓN sin correos | 'BIB_APROBADO' = aprobado por categoría, numeración
  congelada) + `Registration.bibApprovedAt` + `ImportBatch.holdReview` (BOOLEAN 0). DDL en db.ts + db-init.ts +
  EXPECTED_COLUMNS + schema.prisma. FIX CRÍTICO: los comentarios DDL no pueden llevar «;» — el inicializador
  parte el SQL por punto y coma y el «;» de un comentario partía el CREATE TABLE Registration (BDs nuevas nunca
  habrían creado la tabla). Reescritos sin «;» (verificado con grep).
- **Importador**: casilla «Retener correos hasta revisión (flujo 2 pasos)» → apply guarda holdReview, filas
  nacen BORRADOR con dorsal del motor y SU tramo, NINGÚN correo; el envío automático se salta si holdReview.
- **Lib bib-auditoria.ts** (pura): resumen dinámico por categorías del evento (tramo preestablecido,
  BORRADOR/Aprobados/flujo normal, correo PENDIENTE/ENVIADO/ERROR/SIN_CORREO) + 4 alertas (duplicado
  evento-completo, fuera de tramo, edad por año calendario/event_day — Discapacidad nunca alerta, correo
  inválido) + comprimirNumeros + correoValido. Unitarios test_bib_auditoria.ts 29/29.
- **APIs** (requireAuth): GET /importaciones/auditoria (solo lectura, filtro por lote) · POST
  /importaciones/aprobar-bibs (asigna faltantes con el motor, BIB_APROBADO+bibApprovedAt, audit log
  «dorsal_aprobado» con numeración congelada por categoría, idempotente, expectedCount→409 sin tocar nada) ·
  GET /importaciones/enviar-correos (conteo exacto; excluye ya ENVIADOS y BORRADOR; ERROR vuelve a entrar) ·
  el envío real reutiliza /notificar-bulk (bloques de 5, pausa Resend) con notificationSentAt/notificationError.
- **Panel**: sección «Auditoría y aprobación por categoría» en Importaciones — filtro por lote, tarjetas por
  categoría con tramo/badges/conteos/alertas rojas y botones INDEPENDIENTES por categoría; envío explícito con
  confirmación del conteo exacto y progreso por bloques.
- VERIFICADO: e2e_flujo_lotes_2pasos 47/47 (incluye regresión web: individual → bibStatus='' y legado sin
  holdReview → '' exactamente como hoy).

### §COTIZADOR — «Cotiza tu Evento» (/cotizar, wizard estilo Race Result)
- **Ruta pública NUEVA /cotizar** (página cliente independiente con Header/Footer): wizard 4 pasos — 1)
  Modalidad (Running, MTB, Ruta, Triatlón/Duatlón, Trail/Trekking) 2) Recorrido (Circuito / Punto a punto con
  nota de doble equipo / Splits) 3) Volumen (<200, 200-500, 500-1000, +1000) + chips (retornables/desechables)
  + extras multi (inscripción web, pantalla LED, dorsales personalizados, video de meta) 4) Datos (organizador,
  WhatsApp, correo, fecha tentativa, ciudad/estado, notas) + Turnstile. Resumen lateral sticky. NUNCA calcula
  montos.
- **API pública NUEVA POST /api/cotizar**: rate-limit propio (3/5 min por IP) + whitelists server-side de cada
  respuesta + Turnstile (igual que contacto) + guarda en la MISMA tabla QuoteRequest del contacto (asunto
  «cotiza-evento» del catálogo; modalidad→disciplina, volumen→cantidadAtletas, WhatsApp→phone columnas
  existentes) + columnas ADITIVAS nuevas `recorrido/chips/extras/isRead` (con DEFAULT) + copia por correo al
  equipo (sendQuoteRequestEmail) + devuelve waLink (wa.me/584120162685 con resumen pre-cargado).
  /api/presupuesto (contacto) queda byte a byte igual.
- **Panel NUEVO**: página /admin/cotizaciones (badge SIN LEER en el sidebar AdminShell con contador rojo;
  tarjetas con datos clave del wizard, WhatsApp/Correo al solicitante, marcar leída/no leída, eliminar con
  audit log «cotizacion_eliminada») + API /api/admin/cotizaciones (GET lista + ?resumen=1 solo unread; POST
  read/unread/delete). Una bandeja única para contacto + wizard.
- **CTA en la portada**: bloque oscuro al final de Servicios («¿Organizas un evento?» → /cotizar).
- VERIFICADO: e2e_cotizador 52/52 (waLink, whitelist, validaciones, rate-limit 429, panel 401/lista/badge/
  read/unread/delete+audit, REGRESIÓN /api/presupuesto intacto con sus 6 campos comerciales, página 200).

### §PORTADA-CRONO — Ilustración isométrica del ecosistema en la sección Servicios
- **public/cronometraje-ecosistema.webp** (2688×1512, 213 KB, WebP q80 — el JPEG original pesa 1,8 MB).
- **ServicesSection**: bloque oscuro (#0B0D17, mismo lenguaje del Monitor Live) con la ilustración (arcos
  START/SALIDA y FINISH/META, alfombras AZULES IPICO Sport, BIB digital, LIVE TIMING, mapa GPS, podio,
  transición de triatlón, trail), chip superior con el LOGO OFICIAL blanco (`brightness-0 invert`, técnica del
  sidebar admin), sellos inferiores «Alfombras azules IPICO Sport — salida, meta y puntos intermedios» +
  «Running · Ciclismo de Ruta · MTB · Triatlón · Trail / Trekking» (claves i18n es/en nuevas), animación
  framer-motion consistente.
- VERIFICADO EN NAVEGADOR PC+iPhone: wizard 4 pasos completo con envío real → pantalla «¡Solicitud recibida!»
  con botón WhatsApp; portada con la ilustración nítida, logo blanco y sellos; panel /admin/cotizaciones con
  badge y tarjeta completa; BD local restaurada al estado commiteado.
- NO SE TOCARON: rutas/auth/pagos/BCV/cédulas/tallas/imports existentes, /api/presupuesto, dorsales atómicos,
  cupos/vitrina, edades dinámicas, correos, cronometraje, backups/PITR.
