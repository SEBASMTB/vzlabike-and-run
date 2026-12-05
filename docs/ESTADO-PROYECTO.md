# ESTADO DEL PROYECTO — VzlaBike and Run

> Mapa de recuperación: todo lo necesario para reconstruir el proyecto desde cero
> en cualquier momento, sin depender de ninguna conversación previa.
> Última actualización: 2026-12-05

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
   La limpieza de la BD producción está en `scripts/limpieza-produccion.sql` (v3):
   borra cuentas de prueba por patrón único (`vbrprueba…` / "Prueba Correos VBR")
   y renombra la cuenta única restante a "Vicente Sebastián Hernández Díaz".

## Herramientas de mantenimiento (en `scripts/`)

- `limpieza-produccion.sql` — limpieza de la BD producción en orden correcto de
  FK (conserva admin + BcvRate; eventos opcionales). Ejecutar desde
  console.turso.net o `turso db shell vzlabikeandrun < scripts/limpieza-produccion.sql`.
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
