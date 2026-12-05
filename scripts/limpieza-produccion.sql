-- ============================================================
-- LIMPIEZA DE PRODUCCIÓN — BD "vzlabikeandrun" (Turso/libSQL) · v2
-- Generado: 2026-12-05 · Zeta · para Vicente Hernández (VBR)
--
-- OBJETIVO: eliminar los datos de prueba dejando la plataforma
-- lista para arrancar de cero.
--
-- SE CONSERVA SIEMPRE:
--   · TU cuenta de comunidad (el borrado de usuarios solo aplica a
--     las cuentas de prueba identificadas por patrón único).
--   · Tu acceso al PANEL ADMIN: /admin/login usa ADMIN_PASSWORD
--     (variable de entorno en Vercel) y NO vive en la tabla User —
--     es imposible perderlo limpiando la base de datos.
--   · Tabla BcvRate (configuración del sistema, se auto-actualiza).
--   · Los 2 eventos reales (Sección 3 decide si se conservan).
--
-- NO SE TOCA: variables de entorno, Resend, FROM_EMAIL, ADMIN_PASSWORD.
--
-- EJECUCIÓN (elige una):
--   A) Consola web: console.turso.net → BD vzlabikeandrun → Console
--      (pega y ejecuta sección por sección).
--   B) CLI: turso db shell vzlabikeandrun < scripts/limpieza-produccion.sql
--
-- IDEMPOTENTE: se puede ejecutar más de una vez sin efecto doble.
-- ============================================================


-- ------------------------------------------------------------
-- SECCIÓN 0 · PRE-CHEQUEO (solo lectura — ejecuta y REVISA)
-- ------------------------------------------------------------
SELECT 'User' AS tabla, COUNT(*) AS filas FROM "User"
UNION ALL SELECT 'Runner',            COUNT(*) FROM "Runner"
UNION ALL SELECT 'Event',             COUNT(*) FROM "Event"
UNION ALL SELECT 'EventDistance',     COUNT(*) FROM "EventDistance"
UNION ALL SELECT 'Category',          COUNT(*) FROM "Category"
UNION ALL SELECT 'Registration',      COUNT(*) FROM "Registration"
UNION ALL SELECT 'PaymentRecord',     COUNT(*) FROM "PaymentRecord"
UNION ALL SELECT 'Product',           COUNT(*) FROM "Product"
UNION ALL SELECT 'ProductOrder',      COUNT(*) FROM "ProductOrder"
UNION ALL SELECT 'CategoryTemplate',  COUNT(*) FROM "CategoryTemplate"
UNION ALL SELECT 'PasswordResetToken',COUNT(*) FROM "PasswordResetToken"
UNION ALL SELECT 'BcvRate (se conserva)', COUNT(*) FROM "BcvRate";

-- Lista completa de cuentas: aquí ves cuál es tuya
SELECT id, email, nombre, role, createdAt FROM "User" ORDER BY createdAt;


-- ------------------------------------------------------------
-- SECCIÓN 1 · CUENTAS — borrar SOLO las de prueba identificables
-- ------------------------------------------------------------
-- Las cuentas creadas por los tests E2E de correo tienen huella
-- única (email empieza por "vbrprueba" y/o nombre exacto
-- "Prueba Correos VBR"). Ninguna cuenta real coincide con esto.
DELETE FROM "PasswordResetToken"
WHERE userId IN (
  SELECT id FROM "User"
  WHERE email LIKE 'vbrprueba%' OR nombre LIKE 'Prueba Correos VBR'
);
DELETE FROM "User"
WHERE email LIKE 'vbrprueba%' OR nombre LIKE 'Prueba Correos VBR';

-- Si tras la limpieza TU cuenta quedó como la ÚNICA del sistema,
-- se corrige el nombre automáticamente (nombre completo, sin cruces):
UPDATE "User"
SET nombre = 'Vicente Sebastián Hernández Díaz'
WHERE (SELECT COUNT(*) FROM "User") = 1;

-- Si hay MÁS de una cuenta real restante, el UPDATE no cambia nada:
-- dime cuál es tu correo y lo dejo horneado, o ejecuta tú:
-- UPDATE "User" SET nombre = 'Vicente Sebastián Hernández Díaz' WHERE email = 'TU_CORREO@…';

-- OPCIONAL ⚠️ "cero absoluto" de cuentas (borra TODAS las demás).
-- Solo si quieres quedarte sin ninguna otra cuenta del sistema:
-- UPDATE "User" SET role = 'admin' WHERE email = 'TU_CORREO@…';
-- DELETE FROM "User"
-- WHERE role <> 'admin'
--   AND (SELECT COUNT(*) FROM "User" WHERE role = 'admin') >= 1;


-- ------------------------------------------------------------
-- SECCIÓN 2 · BORRADO de datos de prueba (hijos → padres)
-- ------------------------------------------------------------
DELETE FROM "PasswordResetToken";   -- hijos de User (tokens de recuperación)
DELETE FROM "ProductOrder";         -- hijos de Product (pedidos de tienda)
DELETE FROM "Product";              -- productos de tienda
DELETE FROM "PaymentRecord";        -- bandeja de conciliación bancaria
DELETE FROM "Registration";         -- TODAS las inscripciones
DELETE FROM "CategoryTemplate";     -- MIS PLANTILLAS (se recrean desde el panel)

-- Runners (atletas): se conservan SOLO los vinculados a cuentas vivas
DELETE FROM "Runner"
WHERE id NOT IN (
  SELECT runnerId FROM "User" WHERE runnerId IS NOT NULL
);

-- ------------------------------------------------------------
-- SECCIÓN 3 · OPCIONAL ⚠️ BORRAR TAMBIÉN LOS EVENTOS
-- Por defecto SE CONSERVAN los 2 eventos reales:
--   · MEDIA MARATON INTERNACIONAL DE SANSEBASTIAN (2027-01-30)
--   · LA RUTA DE LA CAMPAÑA ADMIRABLE  (2027-02-14)
-- Solo descomenta las 3 líneas si quieres cero absoluto:
-- DELETE FROM "Category";
-- DELETE FROM "EventDistance";
-- DELETE FROM "Event";
-- ------------------------------------------------------------


-- ------------------------------------------------------------
-- SECCIÓN 4 · VERIFICACIÓN (resultado esperado)
-- ------------------------------------------------------------
SELECT 'User' AS tabla, COUNT(*) AS filas FROM "User"
UNION ALL SELECT 'Runner',             COUNT(*) FROM "Runner"
UNION ALL SELECT 'Event',              COUNT(*) FROM "Event"
UNION ALL SELECT 'EventDistance',      COUNT(*) FROM "EventDistance"
UNION ALL SELECT 'Category',           COUNT(*) FROM "Category"
UNION ALL SELECT 'Registration',       COUNT(*) FROM "Registration"
UNION ALL SELECT 'PaymentRecord',      COUNT(*) FROM "PaymentRecord"
UNION ALL SELECT 'Product',            COUNT(*) FROM "Product"
UNION ALL SELECT 'ProductOrder',       COUNT(*) FROM "ProductOrder"
UNION ALL SELECT 'CategoryTemplate',   COUNT(*) FROM "CategoryTemplate"
UNION ALL SELECT 'PasswordResetToken', COUNT(*) FROM "PasswordResetToken";

-- Debe mostrar tu cuenta (y solo ella, si no había más cuentas reales)
SELECT email, nombre, role FROM "User";
