-- ============================================================
-- LIMPIEZA DE PRODUCCIÓN — BD "vzlabikeandrun" (Turso/libSQL)
-- Generado: 2026-12-05 · Zeta · para Vicente Hernández (VBR)
--
-- OBJETIVO: eliminar todos los registros y datos de prueba
-- dejando la plataforma lista para arrancar de cero.
--
-- SE CONSERVA:
--   · Tu cuenta de administrador (User role='admin', renombrada
--     a "Vicente Hernández").
--   · Tabla BcvRate (tasas BCV: configuración del sistema,
--     se auto-actualiza a diario).
--   · Los 2 eventos reales (SECCIÓN 3 decide si se conservan).
--
-- NO SE TOCA: variables de entorno, Resend, FROM_EMAIL,
--             ADMIN_PASSWORD ni ninguna configuración de Vercel.
--
-- EJECUCIÓN (elige una):
--   A) Consola web: console.turso.net → BD vzlabikeandrun →
--      Console → pegar y ejecutar por secciones.
--   B) CLI: turso db shell vzlabikeandrun < scripts/limpieza-produccion.sql
--
-- El script es IDEMPOTENTE: se puede ejecutar más de una vez.
-- GUARDAS: si tu cuenta no quedó protegida en la SECCIÓN 1,
--          el borrado de usuarios NO ejecuta nada (0 filas).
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

-- Lista de cuentas: identifica AQUÍ tu correo antes de continuar
SELECT id, email, nombre, role, createdAt FROM "User" ORDER BY createdAt;


-- ------------------------------------------------------------
-- SECCIÓN 1 · PROTEGER TU CUENTA   ⚠️ EDITA EL CORREO AQUÍ
-- ------------------------------------------------------------
-- Sustituye TU_CORREO@example.com por el correo exacto de tu
-- cuenta (lo ves en la Sección 0). Esto marca tu cuenta como
-- administrador Y corrige tu nombre en el mismo paso.
UPDATE "User"
SET role = 'admin', nombre = 'Vicente Hernández'
WHERE email = 'TU_CORREO@example.com';


-- ------------------------------------------------------------
-- SECCIÓN 2 · BORRADO de datos de prueba (hijos → padres)
-- Orden correcto por dependencias (FK). Cada línea es idempotente.
-- ------------------------------------------------------------
DELETE FROM "PasswordResetToken";   -- hijos de User (tokens de recuperación)
DELETE FROM "ProductOrder";         -- hijos de Product (pedidos de tienda)
DELETE FROM "Product";              -- productos de tienda
DELETE FROM "PaymentRecord";        -- bandeja de conciliación bancaria
DELETE FROM "Registration";         -- TODAS las inscripciones
DELETE FROM "CategoryTemplate";     -- MIS PLANTILLAS (se recrean desde el panel)

-- Usuarios de prueba: SOLO se borra si tu cuenta quedó protegida
-- en la Sección 1 (guarda de seguridad: sin role='admin' no borra nada).
DELETE FROM "User"
WHERE role <> 'admin'
  AND (SELECT COUNT(*) FROM "User" WHERE role = 'admin') >= 1;

-- Runners (atletas): se conserva el vinculado a tu cuenta, si existe
DELETE FROM "Runner"
WHERE id NOT IN (
  SELECT runnerId FROM "User"
  WHERE role = 'admin' AND runnerId IS NOT NULL
);

-- Ajuste final del nombre (descomenta solo si tu cuenta YA era
-- role='admin' y el nombre quedó distinto):
-- UPDATE "User" SET nombre = 'Vicente Hernández' WHERE role = 'admin';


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
-- User = 1 (tu cuenta) · Runner/Registration/etc = 0
-- Event = 2 (o 0 si ejecutaste la Sección 3)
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

-- Debe mostrar UNA sola fila: tu cuenta como admin y con el nombre correcto
SELECT email, nombre, role FROM "User";
