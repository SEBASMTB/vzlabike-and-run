# ESTADO DEL PROYECTO — VzlaBike and Run

> Mapa de recuperación: todo lo necesario para reconstruir el proyecto desde cero
> en cualquier momento, sin depender de ninguna conversación previa.
> Última actualización: 2026-12-06

## Direcciones principales

| Qué | Dirección |
|---|---|
| **App producción** | https://vzlabike-and-run.vercel.app |
| **Panel admin** | https://vzlabike-and-run.vercel.app/admin/login |
| **GitHub (fuente de verdad)** | https://github.com/SEBASMTB/vzlabike-and-run (rama `main`) |
| Vercel (deploy automático desde `main`) | https://vercel.com/dashboard → proyecto `vzlabike-and-run` |
| Turso (BD producción, libSQL) | https://console.turso.net → BD `vzlabikeandrun` |
| Resend (correos transaccionales) | https://resend.com → dominio verificado `vzlabikeandrun.com` |
| Dominio propio (hosting TepuyServer) | https://vzlabikeandrun.com |
| ⚠️ NO usar | `vzlabikeandrun.vercel.app` (sin guiones) es OTRO deployment antiguo, no este proyecto |

## Rutas de la aplicación (producción)

- Inicio `/` · Eventos `/eventos` · Detalle `/eventos/<slug>` · Inscripción `/eventos/<slug>/inscribirse`
- Resultados `/resultados` · Tienda `/tienda`
- Comunidad: `/registrarse` · `/iniciar-sesion` · `/mi-perfil`
- Recuperación: `/olvidar-contrasena` → enlace 1 h → `/restablecer-contrasena?token=…`
- Admin: `/admin/login` (independiente de las cuentas de usuario)

## Variables de entorno (solo NOMBRES — los valores viven en Vercel)

- `DATABASE_URL`, `DATABASE_AUTH_TOKEN` — Turso (BD producción)
- `RESEND_API_KEY`, `FROM_EMAIL` (`no-reply@vzlabikeandrun.com`), `FROM_NAME` — correos
- `ADMIN_PASSWORD`, `TOKEN_SECRET` — panel admin (token HMAC firmado, 24 h)
- `NEXT_PUBLIC_BASE_URL` — opcional: dominio para enlaces de los correos

## Estado funcional (todo verificado en producción)

1. **Generador de categorías**: sync Nombre↔Edad, clonar por fila, géneros completos, plantillas reutilizables (commit `664bc3e`).
2. **Recuperación de contraseña**: token 1 h de un solo uso (solo hash en BD), Resend entrega real confirmada por E2E, anti-enumeración, admin independiente con `ADMIN_PASSWORD` (commit `bcee1fc`).
3. **Discapacidad por distancia**: toggle por pestaña, casilla en el wizard, badge en inscritos, columna Excel, edad/fecha de nacimiento reales (commit `f4f445b`).
4. **Anteriores**: distancias libres de texto, categorías aisladas por distancia, dorsales/cajas unificados, un solo servicio por inscripción.
5. **Baja de cuenta propia**: Mi Perfil → Mi Cuenta — el usuario elimina su cuenta
   con confirmación por contraseña (`DELETE /api/auth/mi-cuenta`, rate limit
   5/15 min). Limpia sus PasswordResetToken y la cookie de sesión; el Runner
   vinculado y las inscripciones SE CONSERVAN (historial deportivo). Sin correos.

## Bloque 1 · Limpieza de cuentas de prueba (CERRADO 2026-12-06)

Decidido y horneado en `scripts/limpieza-produccion.sql` (v4 FINAL, probado con
FK activadas contra réplica del estado real — test `scripts/test-limpieza-v4.py`):

- **Cuentas protegidas por ID** (blindadas con `NOT IN`): `cmwy7k6j90001l607kqjux9dk`
  (venezuelabike@gmail.com → Vicente Sebastián Hernández Díaz, role `admin`) y
  `cmwy9ezdz0001js08pz9j88ql` (Nathalie Moreno, colaboradora, role `user`).
- **Huella de prueba**: email LIKE `vbrprueba%` OR LIKE `%guerrillamail%` OR
  nombre = `Prueba Correos VBR`. Borrado hijos→padres: Runner protegido →
  PasswordResetToken → Registration (por email; no tiene FK a User) →
  PaymentRecord colgante → User.
- **Seguro por diseño**: el token de sesión firma `role:"user"` fijo
  (user-auth.ts) — subir `role` a `admin` no afecta el login; el panel admin
  usa `ADMIN_PASSWORD` y no depende de la tabla User.
- Ejecutar desde console.turso.net → Console (sección por sección) o
  `turso db shell vzlabikeandrun < scripts/limpieza-produccion.sql`.
- Sección 4 OPCIONAL: cero de inscripciones (deja los 2 eventos reales listos
  para seguir probando desde cero). Eventos/distancias/categorías/BcvRate
  NUNCA se tocan.

## Bloque 2 · Panel admin con acordeones (CERRADO 2026-12-06)

El editor de eventos (`EventFormPage.tsx`) quedó organizado en **9 acordeones
desplegables en este orden exacto** (solo presentación: campos, handlers y
lógica de guardado intactos; el contenido colapsado permanece montado con
`hidden` para no perder estado interno):

1. Editar evento (abierto por defecto)
2. Distancias del evento — **libres, sin listas ni rangos cerrados** (500 m = 0.5 km, 1 km, 2 km, 5 km…)
3. Datos de pago y cajas de entrega — **incluye el panel "Dorsales y Cajas"**
   (movido desde el módulo de categorías; con selector de pestaña de distancia
   sincronizado al mismo estado `activeCatKey`)
4. Módulo generador de categorías (solo categorías/plantillas)
5. Banners / Media
6. Configuración del kit (incluye el campo legacy "Info del Kit (resumen)")
7. Información del evento (organizador + descripción + módulo de premios)
8. Reglamento (texto + PDF/imagen)
9. Patrocinantes (logos + texto)

Acordeón = componente local `FormSection` (Card + botón con chevron +
`aria-expanded`; contenido siempre montado). Verificado en navegador local:
orden exacto, abrir/cerrar, distancia libre "500 m" con km 0.5 aceptada,
guardado del evento OK (redirect a /admin/eventos) y 0 errores de consola.
`tsc` mantiene el baseline de **9 errores**. No se tocaron formulario público,
panel de eventos/inscripciones ni correos.

## Bloque 3 · Inscripción: dupla + liberación automática + ciclo de correos (2026-12-06)

Tres entregables sobre el flujo público de inscripción, sin tocar pagos ni
guardado existente:

1. **Cuenta previa** (ya existía, verificada): `/inscribirse` redirige a
   `/iniciar-sesion?redirect=…` sin sesión (gate server-side + `requireUser`
   en las APIs); el login enlaza a `/registrarse?redirect=…` para usuarios
   nuevos. Despliegue por cédula (`/api/runners/lookup`), edad calculada en
   vivo, todas las pestañas de distancia con cupos.
2. **DUPLA (2 integrantes)**: selector de modalidad en el Paso 1 del wizard
   (Individual / Dupla). El integrante 2 tiene lookup por cédula, edad en vivo
   y las MISMAS validaciones. Nueva API `POST /api/events/[slug]/register-dupla`:
   2 filas PENDING enlazadas en una transacción (`registrationType="dupla"`,
   `recipientName`/`recipientCedula` cruzados — sin migración de esquema),
   categoría compartida validada por integrante (solo MTB valida, igual que
   `/register`), cobro por persona (2 × precio + franela propia de cada uno,
   montos BCV congelados server-side), UN pago: integrante 1 lleva la
   referencia y el integrante 2 la misma con sufijo `-D2` (el índice único
   `Registration_ref_event_unique` del DDL lo exige). Dorsales: uno por
   integrante al APROBAR cada fila. Correos: pre-registro a CADA integrante +
   copia organizador con ambos.
3. **Liberación automática + paquete de aprobación**: `src/lib/waiver.ts`
   genera el documento con las cláusulas del proyecto. Cada evento tiene su
   plantilla automática (datos y fecha) en `/eventos/<slug>/liberacion`
   (imprimible, noindex); con `?reg=<id>&t=<HMAC>` sale PRE-RELLENADA con el
   atleta y su dupla + línea de firmas. El correo de APROBACIÓN (envíos
   individual PATCH + bulk + quick) ahora incluye el botón "Liberación de
   responsabilidad (imprimir)" con el enlace firmado y "Ver reglamento del
   evento". Ciclo de correos: preinscripción (24–48 h, ya existía) →
   APROBADO (confirmación + paquete) → RECHAZADO (motivo + cómo reenviar el
   soporte, ya existía).

Banco de pruebas: `scripts/test-dupla-ciclo.ts`
(`DATABASE_URL="file:./db/custom.db" bunx tsx scripts/test-dupla-ciclo.ts`)
— **28/28 pass**: regresión individual, dupla completa, cédulas iguales
→ 400, cédula repetida → 400, sin sesión → 401, tokens HMAC, plantilla /
pre-rellenado / dupla del documento, PATCH admin APPROVED sin crash y
limpieza total. `tsc` mantiene el baseline de **9 errores**. Build de
producción OK (ruta nueva `/eventos/[slug]/liberacion`).

## Herramientas de mantenimiento (en `scripts/`)

- `limpieza-produccion.sql` — limpieza v4 FINAL de la BD producción en orden
  correcto de FK (protege por ID a Vicente y Nathalie; conserva admin +
  BcvRate + eventos; borrado de inscripción opcional). Ejecutar desde
  console.turso.net o `turso db shell vzlabikeandrun < scripts/limpieza-produccion.sql`.
- `test-limpieza-v4.py` — banco de pruebas del SQL (FK activadas): corre
  `python3 scripts/test-limpieza-v4.py` y debe decir "TODOS LOS TESTS PASARON".
- `test-email-reset-prod.py` — E2E de correos contra producción:
  `python3 scripts/test-email-reset-prod.py [mail.tm|guerrilla] [--wait 240]`.
  Crea buzón temporal, registra usuario, pide recuperación y verifica entrega
  real + restablecimiento + un solo uso del token.
- Suite de regresión local (requiere BD local + servidor en :3100):
  `test-category-sync.ts` (20), `test-bib-lots.ts` (21), `test-bib-blocks.ts` (29),
  `test-free-distances.ts` (24), `test-legacy-migration.ts` (12),
  `test-password-reset.ts` (41), `test-discapacidad.ts` (59, **con `bun`**),
  `test-mi-cuenta.ts` (18 — baja de cuenta).

## Cómo reconstruir el entorno local (sandbox desechable)

```bash
git clone https://github.com/SEBASMTB/vzlabike-and-run.git
cd vzlabike-and-run
bun install && bunx prisma generate
# BD local de desarrollo: db/custom.db (se auto-inicializa con DDL idempotente)
DATABASE_URL="file:./db/custom.db" bunx next dev -p 3100
```

`db.ts` auto-inicializa y añade columnas faltantes (EXPECTED_COLUMNS) — nunca
hace `DROP TABLE`. Baseline de `tsc`: **9 errores preexistentes** (no añadir más).

## Regla de oro

Cualquier cambio: rama local → pruebas locales → commit a `main` → Vercel
despliega solo → smoke en producción. El repo en GitHub es la única fuente de
verdad; si el sandbox se recicla, `git clone` restaura todo.
