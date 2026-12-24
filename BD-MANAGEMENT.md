# Gestión de Base de Datos — vzlabike-and-run

> Guía operativa del flujo de datos (Turso/libSQL en producción, SQLite local en desarrollo),
> migraciones automáticas, importaciones/actualizaciones y respaldos.
> Última revisión: 2026-12-03 (madrugada) — añade tabla `BcvRate` y columnas `currency`
> (Event, EventDistance, Registration) del módulo de tasas BCV.

---

## 1. Arquitectura y cadena de conexión

La app usa **Prisma ORM** sobre **libSQL** (el fork de SQLite de Turso) mediante el adaptador
`@prisma/adapter-libsql`. El cliente Prisma se crea una sola vez por instancia (`src/lib/db.ts`)
y decide a dónde conectarse con este orden de prioridad:

| Prioridad | Condición (`src/lib/db.ts` → `createPrismaClient`) | Destino |
|---|---|---|
| 1 | `TURSO_DATABASE_URL` empieza con `libsql://` | Turso (producción, **preferido**) |
| 2 | `DATABASE_URL` empieza con `libsql://` | Turso (alternativa equivalente) |
| 3 | `DATABASE_URL` empieza con `file:` y `NODE_ENV !== 'production'` | Archivo SQLite local (desarrollo) |
| 4 | `NODE_ENV === 'production'` sin libsql | `/tmp/vzlabike.db` **EFÍMERO** (solo con aviso en consola; NO usar así en producción) |
| 5 | Fallback | Prisma directo (dev local) |

- En **producción (Vercel)** están definidas las variables `DATABASE_URL` (libsql://…) y
  `TURSO_AUTH_TOKEN`; todo dato real vive en Turso y sobrevive redeploys.
- En **desarrollo** la BD local es un archivo SQLite (ver `.env` local o `DATABASE_URL=file:...`);
  si no existe se crea vacía y se rellena con el seed de 8 eventos demo (`SEED_EVENTS` en
  `src/lib/db.ts`, con IDs fijos `evt-…` — el seed NUNCA modifica datos existentes).
- Los **IDs difieren entre local y producción** (cuid al crear): no asumas el mismo `id` de un
  evento en ambos entornos; usa el `slug`.

## 2. Migraciones automáticas (idempotentes, sin pérdida de datos)

No hay sistema de migraciones versionado (`prisma migrate`); el proyecto usa un mecanismo
propio de **auto-migración al arranque** en `src/lib/db.ts` (`ensureSchema`, dentro de
`getDb()`/`initPromise`). Cada inicialización ejecuta, en orden:

1. **`CREATE_TABLES_SQL`** — `CREATE TABLE IF NOT EXISTS` para todas las tablas + índices.
   Si ya existen, es un no-op. Cada statement lleva su propio `catch`: un fallo puntual
   (p. ej. índice único sobre datos históricos sucios) NO tumba la inicialización.
2. **`EXPECTED_COLUMNS`** — para cada tabla se compara `PRAGMA table_info(...)` con la lista
   esperada y se hace `ALTER TABLE ... ADD COLUMN` **solo** para las columnas que faltan.
   En SQLite/Prisma estos `ADD COLUMN` son **aditivos puros**: crean la columna con su
   `DEFAULT` y **no tocan ninguna fila existente**.
3. **Normalizaciones idempotentes** — p. ej. homogeneizar `Registration.status` a la
   taxonomía `PENDING | APPROVED | REJECTED` y flags booleanos del maillot que una sesión
   escribió como texto. Solo corrigen valores mal tipados; no borran ni reescriben datos
   válidos.

**Garantías del flujo:**
- Es **idempotente**: correr N veces produce el mismo resultado que correrlo 1 vez.
- Es **aditivo**: nunca hay `DROP COLUMN`, `DROP TABLE`, `DELETE` ni `UPDATE` destructivo en
  las migraciones.
- Es **tolerante a fallos**: errores por columna/tabla se registran y continúan; la app
  arranca igualmente.

**Endpoints auxiliares (solo administrador, verificados con `requireAuth`):**
- `GET /api/setup-db` — fuerza la creación de tablas/columnas legacy a demanda; reporta lo
  que hizo (`Added column: …` / `already exists`). Seguro de invocar varias veces.
- `GET /api/setup-db-migration` — diagnóstico sin secretos: si la BD es Turso, cuántas
  tablas hay y los siguientes pasos si no lo es.

### Cómo agregar un campo nuevo (checklist obligatoria)

1. `prisma/schema.prisma` — agregar el campo al modelo (con `@default` cuando pueda
   añadirse a BDs antiguas; SQLite exige DEFAULT para `NOT NULL` en `ADD COLUMN`).
2. `src/lib/db.ts` → `EXPECTED_COLUMNS.<Tabla>` — agregar `"campo": "TIPO NOT NULL DEFAULT …"`.
   Sin este paso el campo NO se crea en producción.
3. **API de escritura**: incluir el campo en el `fieldMap` del `PUT /api/admin/events/[id]`
   (edición) y/o en el `data:` del `POST /api/events` (creación).
4. **UI admin**: campo en `EventFormPage.tsx` (interfaz + `defaultFormData` + payload) y
   mapeo en `EventEditPage.tsx` para precargar.
5. Si es sensible (correos, teléfonos), **excluirlo de la API pública** (`/api/events/[slug]`).

## 2.bis Tabla `BcvRate` — tasas oficiales del BCV (USD/EUR → Bolívares)

Una fila por divisa (índice único `currency`: 'USD' | 'EUR'). Se crea sola por auto-migración.

| Columna | Tipo | Significado |
|---|---|---|
| `currency` | TEXT único | 'USD' o 'EUR' |
| `rate` | REAL | Bolívares por 1 unidad de la divisa |
| `source` | TEXT | `auto:ve.dolarapi.com (BCV oficial)` (automática) o `manual` (respaldo del admin) |
| `fetchedAt` | DATETIME | Momento de la última consulta/fijación |

Actualización:
- **Diaria automática**: cron de Vercel (`vercel.json` → `GET /api/cron/bcv-rates`, 13:30 UTC =
  09:30 Caracas) + refresh perezoso al leer si la fila tiene más de 20 h (`src/lib/bcv.ts`).
  Si defines `CRON_SECRET` en Vercel, el cron exige `Authorization: Bearer` (Vercel lo envía solo).
- **Respaldo manual**: `PUT /api/admin/bcv-rates {currency, rate}` (source='manual') — no lo pisa
  la actualización automática durante 48 h; el botón "Actualizar ahora" (force) sí lo reemplaza.
- Nunca se borra ni se pone a cero: si todas las fuentes externas fallan, se conserva la última tasa.

Columnas nuevas relacionadas (con DEFAULT, compatibles con datos existentes):
- `Event.currency` DEFAULT 'USD' — moneda base de los precios del evento.
- `EventDistance.currency` DEFAULT '' — moneda de la pestaña ('' = hereda del evento).
- `Registration.currency` DEFAULT '' — divisa del monto congelado al inscribirse.

Cada inscripción guarda el trío exacto: `totalAmount` (divisa), `bcvRate` (tasa aplicada) y
`totalAmountBs` (monto exacto en Bolívares recalculado SERVER-SIDE con la tasa de BD).


## 3. Importaciones y actualizaciones de datos (sin borrar vigentes)

Reglas aplicadas por el sistema y por operación manual:

- **Importación de corredores (CSV)** y cualquier escritura masiva debe ser
  **upsert**, nunca `DELETE`+`INSERT`: los atletas existen una vez (`Runner.cedula` único) y
  sus datos de contacto se actualizan sin duplicar el perfil (`src/app/api/events/[slug]/register/route.ts`).
- **Referencias de pago únicas por evento**: índice único parcial
  (`Registration_ref_event_unique`) + validación server-side; una re-importación no
  puede crear duplicados de referencia.
- **Dorsales**: solo se asignan al APROBAR, dentro del lote `bibStart–bibEnd` de la
  categoría (primer número libre) — una importación o reordenamiento **no quema ni
  reasigna dorsales** de inscripciones vigentes.
- **Reordenar categorías** (`POST /api/admin/events/[id]/categories/reorder`) solo toca
  `sortOrder` y lotes declarados explícitamente; devuelve `lotsUpdated`.
- **Borrado de evento** (admin) elimina sus inscripciones: es la ÚNICA operación destructiva
  del sistema y requiere sesión admin. Antes de borrar un evento con historial, respaldar
  (sección 5).
- No se exponen datos sensibles por API pública: `notificationEmails` (correos del
  organizador) se elimina de la respuesta de `/api/events/[slug]`; credenciales y tokens
  viven solo en variables de entorno de Vercel.

## 4. Autenticación y roles alrededor de la BD

- Toda escritura administrativa exige cookie de sesión admin firmada (`requireAuth`);
  las inscripciones públicas exigen sesión de usuario (`requireUser`) + rate limiting.
- Los endpoints de setup/migración (`/api/setup-db`, `/api/setup-db-migration`) son
  admin-only y su diagnóstico **no devuelve valores de entorno**, solo banderas.
- El token de Turso (`TURSO_AUTH_TOKEN`) y la cadena `DATABASE_URL` nunca se escriben en el
  repo ni en logs.

## 5. Respaldos y exportación (Turso)

Recomendación: respaldo **antes de** operaciones masivas (importar CSV grande, borrar
evento, cambiar lotes de dorsales) y como mínimo **semanal**.

### Opción A — Dump completo con Turso CLI (oficial)

```bash
turso db list                      # ver la BD
turso db dump <nombre-bd> --output backup-$(date +%Y%m%d).sql
# Restaurar / inspeccionar:
sqlite3 backup-20261203.sql "SELECT COUNT(*) FROM Registration;"
```

### Opción B — Exportación desde la app (SQL selectivo)

Desde `/api/setup-db` solo hay DDL; para datos, usar `turso db shell`:

```bash
turso db shell <nombre-bd> ".dump"          > backup-completo.sql
turso db shell <nombre-bd> "SELECT * FROM Registration WHERE eventId='<id>';" > inscripciones-evento.csv
turso db shell <nombre-bd> "SELECT id,title,slug,date,status FROM Event;"    > inventario-eventos.csv
```

### Opción C — Réplica puntuales (Turso replicas / db copy)

```bash
turso db create backup-vzla --from <nombre-bd>   # copia puntual completa
```

### Qué respaldar
- Tablas operativas: `Registration`, `Runner`, `Event`, `Category`, `PaymentRecord`, `User`,
  `EventDistance`, `ImportBatch` y `AuditLog` (rastro inmutable de acciones de admin).
- Los COMPROBANTES DE PAGO NO viven en la BD: desde 2026-12-20 son archivos en **Vercel Blob**
  (carpeta `comprobantes/{eventId}/`, URLs públicas en `Registration.paymentProofUrl`) — el
  respaldo de BD los referencia pero NO incluye la imagen. Respaldar Blob aparte si se quiere
  doble copia (el storage de Vercel es persistente y duradero; ver `src/lib/comprobante-storage.ts`
  y `scripts/verify_blob_produccion.py`).

## 5.1 Respaldo desde el PANEL (sin consola) — nuevo

El panel de inscripciones tiene el botón **«Respaldo»** (endpoint
`GET /api/admin/export/backup`, solo admin):

- **JSON completo** por evento o GLOBAL: eventos + categorías (con lotes Desde–Hasta) +
  modalidades (pestañas) + inscripciones (con TODOS los campos de pago y dorsal) + pagos
  (`PaymentRecord`) + usuarios + corredores + lotes de importación. Los usuarios van
  **sin hashes de contraseña** (una fuga del archivo no puede convertirse en fuga de
  contraseñas; las cuentas se recuperan por correo).
- **CSV por dataset**: inscripciones · pagos · usuarios · dorsales (UTF-8 con BOM,
  separado por punto y coma — abre directo en Excel es-VE).

Para cronometraje, además de ChuckScore/IPICO (.xlsx) existe **RACE RESULT 14 (.csv)**
(`GET /api/admin/export/raceresult?eventId=…`): solo aprobados, dorsal limpio sin «#»,
`Contest` = modalidad, fecha DD/MM/YYYY — listo para «Participants → Import».

## 5.2 Snapshots / point-in-time recovery en Turso

La plataforma Turso gestiona sus propios respaldos del servicio (backups automáticos del
plan y copias bajo demanda); NO requieren configuración en el código:

1. Verificar en **console.turso.net → base de datos → Backups**: la lista de snapshots
   automáticos y su retención según el plan.
2. **Point-in-time recovery** (restaurar la BD a un momento exacto) se opera desde esa
   misma pantalla o con `turso db create <nueva> --timestamp <RFC3339>` (plan que lo incluya).
3. Copia puntual manual equivalente: `turso db create backup-vzla --from <nombre-bd>`
   (Opción C) — conserve N copias con fecha antes de cada operación masiva.
4. Práctica recomendada antes del corte de DNS: dump semanal (Opción A) + copia `--from`
   (Opción C) + respaldo JSON del panel (5.1) guardado fuera de la plataforma.

## 6. Verificación post-deploy (routine)

1. `GET https://<dominio>/api/health` → la app está viva y la BD responde.
2. Log del deploy / consola: no debe aparecer `Using ephemeral /tmp/vzlabike.db` en
   producción (signo de que Turso no está configurado).
3. Tras agregar columnas nuevas: abrir un evento en `/admin`, guardar y confirmar que el
   campo persiste; la primera petición tras el deploy ejecuta la auto-migración.
4. Verificar que la lista pública `/api/events` y el detalle `/api/events/<slug>` responden
   con los campos esperados (y SIN `notificationEmails`).

## 7. Historial de columnas añadidas vía auto-migración

| Fecha | Tabla.Columna | Definición | Origen |
|---|---|---|---|
| 2026-11-05 | Event.shirtImage, kitInfoDetails, prizesImages, rulesFile, sponsorsLogos, bannerHorizontalUrl, bannerVerticalUrl | TEXT / JSON | wizard v2 |
| 2026-11-30 | Event.paymentAccounts | JSON cuentas de pago | paso 3 wizard |
| 2026-12-02 | Event.bibBoxSize | INTEGER DEFAULT 100 | cajas de dorsales |
| 2026-12-02 | Event.includesJersey, hasJerseyGuide | BOOLEAN | maillot FIT |
| 2026-12-03 | Event.notificationEmails | TEXT DEFAULT '' | copia de inscripción al organizador (Resend) |
| 2026-12-03 | Event.registrationOpensAt / registrationClosesAt | DATETIME NULL | ventana de inscripción autoprogramada |
| 2026-12-03 | Event.registrationForceOpen | BOOLEAN DEFAULT 0 | forzar apertura manual |
| 2026-12-03 | **TABLA NUEVA EventDistance** (id, eventId FK→Event ON DELETE CASCADE, label, distanceKm REAL NULL, isRecreativa, maxParticipants, price, priceBs, sortOrder, active) | CREATE TABLE IF NOT EXISTS + índice eventId | pestañas de distancia (módulo de distancias 1–42 km / recreativa) |
| 2026-12-03 | Category.distanceId | TEXT NULL (FK lógica → EventDistance ON DELETE SET NULL) + índice | categoría por pestaña de distancia (NULL = general del evento) |
| 2026-12-03 | Registration.distanceId, Registration.distanceLabel | TEXT NULL / TEXT DEFAULT '' | snapshot de la distancia elegida al inscribirse |

**Verificación en práctica (2026-12-03):** server de producción local con BD /tmp VACÍA →
el auto-init creó `EventDistance` y las columnas nuevas en el primer request, y el E2E
completo del módulo (49 pruebas API) corrió sobre esa BD recién migrada. En la BD local
existente (9 eventos / 1 inscripción) la migración fue no-destructiva: 0 filas tocadas.
