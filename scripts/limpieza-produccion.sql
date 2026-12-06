-- ============================================================
-- LIMPIEZA DE PRODUCCIÓN — BD "vzlabikeandrun" (Turso/libSQL) · v4 FINAL
-- Generado: 2026-12-06 · Zeta · Bloque 1 para Vicente Hernández (VBR)
--
-- OBJETIVO (exacto a lo pedido):
--   1. Corregir TU cuenta: nombre "Vicente Sebastián Hernández Díaz"
--      y rol admin, por ID exacto — sin tocar tu runnerId ni tu email.
--   2. Borrar las cuentas de prueba y SUS registros (inscripciones,
--      runners, tokens de recuperación y pagos que queden colgantes),
--      sin romper llaves foráneas.
--   3. Conservar intacto: Nathalie (colaboradora), los 2 eventos reales,
--      BcvRate, y tu acceso al panel admin (que NO vive en esta BD).
--
-- CUENTAS PROTEGIDAS (nunca se borran, blindadas por ID):
--   · cmwy7k6j90001l607kqjux9dk  → venezuelabike@gmail.com (tú)
--   · cmwy9ezdz0001js08pz9j88ql  → nathaliemoreno… (Nathalie, colaboradora)
--
-- HUELLA DE LAS CUENTAS DE PRUEBA (ninguna cuenta real coincide):
--   email LIKE 'vbrprueba%'  ·  email LIKE '%guerrillamail%'  ·
--   nombre = 'Prueba Correos VBR'
--
-- POR QUÉ ES SEGURO:
--   · El login de comunidad FIRMA el token con role "user" fijo
--     (src/lib/user-auth.ts) y valida contra eso, no contra la columna:
--     poner role='admin' en tu fila NO puede bloquear tu sesión.
--   · Tu acceso al PANEL ADMIN usa ADMIN_PASSWORD (variable en Vercel):
--     es imposible perderlo limpiando esta base de datos.
--   · Registration no tiene FK hacia User/Runner (se vincula por email):
--     borrarla por email no puede violar ninguna llave foránea.
--   · Los DELETE van de hijos → padres y protegen los runners de las
--     2 cuentas vivas antes de tocar nada.
--
-- EJECUCIÓN (elige una):
--   A) Consola web: console.turso.net → BD vzlabikeandrun → Console
--      (pega y ejecuta sección por sección, revisando los resultados).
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

-- Lista completa de cuentas: deben verse solo tú, Nathalie y las de prueba
SELECT id, email, nombre, role, runnerId, createdAt FROM "User" ORDER BY createdAt;

-- Tu runner vinculado (si lo tienes): revisa si arrastra el nombre cruzado
SELECT r.id, r.cedula, r.nombres, r.apellidos, r.email
FROM "Runner" r
JOIN "User" u ON u.runnerId = r.id
WHERE u.id = 'cmwy7k6j90001l607kqjux9dk';


-- ------------------------------------------------------------
-- SECCIÓN 1 · CORRECCIÓN DE TU CUENTA (obligatoria, 1 sola fila)
-- ------------------------------------------------------------
-- Por ID exacto: cambia el nombre cruzado y sube el rol. No toca email,
-- ni contraseña, ni tu runnerId (queda como está hoy).
UPDATE "User"
SET nombre   = 'Vicente Sebastián Hernández Díaz',
    role     = 'admin',
    updatedAt = CURRENT_TIMESTAMP
WHERE id = 'cmwy7k6j90001l607kqjux9dk';

-- Nathalie queda EXACTAMENTE como está (colaboradora, role 'user'):
-- ninguna sentencia de este script toca su fila.

-- OPCIONAL (solo si el pre-chequeo mostró tu runner con el nombre cruzado
-- "NATHALIE MORENO"): descomenta estas 3 líneas. El filtro de nombre
-- impide tocar cualquier otro runner:
-- UPDATE "Runner" SET nombres = 'Vicente Sebastián', apellidos = 'Hernández Díaz'
-- WHERE id = (SELECT runnerId FROM "User" WHERE id = 'cmwy7k6j90001l607kqjux9dk')
--   AND nombres || ' ' || apellidos = 'NATHALIE MORENO';


-- ------------------------------------------------------------
-- SECCIÓN 2 · SIMULACRO (dry-run, solo lectura): cuántas filas se borrarán
-- ------------------------------------------------------------
-- Los números que salgan aquí deben coincidir con lo borrado en la Sección 3.

SELECT 'Cuentas de prueba (User)' AS concepto, COUNT(*) AS filas FROM "User"
WHERE (email LIKE 'vbrprueba%' OR email LIKE '%guerrillamail%' OR nombre = 'Prueba Correos VBR')
  AND id NOT IN ('cmwy7k6j90001l607kqjux9dk', 'cmwy9ezdz0001js08pz9j88ql');

SELECT 'Runners de prueba' AS concepto, COUNT(*) AS filas FROM "Runner"
WHERE (
    email LIKE 'vbrprueba%' OR email LIKE '%guerrillamail%'
    OR id IN (
      SELECT runnerId FROM "User"
      WHERE runnerId IS NOT NULL
        AND (email LIKE 'vbrprueba%' OR email LIKE '%guerrillamail%' OR nombre = 'Prueba Correos VBR')
    )
  )
  AND id NOT IN (           -- JAMÁS borra el runner de tu cuenta ni el de Nathalie
    SELECT runnerId FROM "User"
    WHERE id IN ('cmwy7k6j90001l607kqjux9dk', 'cmwy9ezdz0001js08pz9j88ql')
      AND runnerId IS NOT NULL
  );

SELECT 'Tokens de recuperación de prueba' AS concepto, COUNT(*) AS filas FROM "PasswordResetToken"
WHERE userId IN (
  SELECT id FROM "User"
  WHERE (email LIKE 'vbrprueba%' OR email LIKE '%guerrillamail%' OR nombre = 'Prueba Correos VBR')
    AND id NOT IN ('cmwy7k6j90001l607kqjux9dk', 'cmwy9ezdz0001js08pz9j88ql')
);

SELECT 'Inscripciones de prueba (por email)' AS concepto, COUNT(*) AS filas FROM "Registration"
WHERE email LIKE 'vbrprueba%' OR email LIKE '%guerrillamail%';

SELECT 'Pagos que quedarían colgantes' AS concepto, COUNT(*) AS filas FROM "PaymentRecord"
WHERE matchedRegistrationId IS NOT NULL
  AND matchedRegistrationId NOT IN (SELECT id FROM "Registration");


-- ------------------------------------------------------------
-- SECCIÓN 3 · BORRADO DE PRUEBA (hijos → padres; obligatorio)
-- ------------------------------------------------------------
-- 3.1 Runners creados por las cuentas de prueba. El guard final protege
--     el runner vinculado a TU cuenta y al de Nathalie (SET NULL imposible).
DELETE FROM "Runner"
WHERE (
    email LIKE 'vbrprueba%' OR email LIKE '%guerrillamail%'
    OR id IN (
      SELECT runnerId FROM "User"
      WHERE runnerId IS NOT NULL
        AND (email LIKE 'vbrprueba%' OR email LIKE '%guerrillamail%' OR nombre = 'Prueba Correos VBR')
    )
  )
  AND id NOT IN (
    SELECT runnerId FROM "User"
    WHERE id IN ('cmwy7k6j90001l607kqjux9dk', 'cmwy9ezdz0001js08pz9j88ql')
      AND runnerId IS NOT NULL
  );

-- 3.2 Tokens de recuperación de las cuentas de prueba (explícito: no
--     dependemos del ON DELETE CASCADE de la FK)
DELETE FROM "PasswordResetToken"
WHERE userId IN (
  SELECT id FROM "User"
  WHERE (email LIKE 'vbrprueba%' OR email LIKE '%guerrillamail%' OR nombre = 'Prueba Correos VBR')
    AND id NOT IN ('cmwy7k6j90001l607kqjux9dk', 'cmwy9ezdz0001js08pz9j88ql')
);

-- 3.3 Inscripciones hechas con correos de prueba (Registration no tiene
--     FK hacia User/Runner: por email, cero riesgo de llaves)
DELETE FROM "Registration"
WHERE email LIKE 'vbrprueba%' OR email LIKE '%guerrillamail%';

-- 3.4 Pagos que apuntaban a inscripciones ya borradas (quedarían colgantes
--     en la bandeja de conciliación). Los pagos vivos NO se tocan aquí.
DELETE FROM "PaymentRecord"
WHERE matchedRegistrationId IS NOT NULL
  AND matchedRegistrationId NOT IN (SELECT id FROM "Registration");

-- 3.5 Las cuentas de prueba. Blindaje doble: patrón único + ID que excluye
--     a ti y a Nathalie aunque algo coincidiera.
DELETE FROM "User"
WHERE (email LIKE 'vbrprueba%' OR email LIKE '%guerrillamail%' OR nombre = 'Prueba Correos VBR')
  AND id NOT IN ('cmwy7k6j90001l607kqjux9dk', 'cmwy9ezdz0001js08pz9j88ql');


-- ------------------------------------------------------------
-- SECCIÓN 4 · OPCIONAL ⚠️ CERO DE INSCRIPCIONES (para seguir probando limpio)
-- ------------------------------------------------------------
-- Deja los 2 eventos reales (SE CONSERVAN: MEDIA MARATON INTERNACIONAL DE
-- SANSEBASTIAN 2027-01-30 y LA RUTA DE LA CAMPAÑA ADMIRABLE 2027-02-14)
-- con 0 inscritos, 0 pagos y 0 plantillas/productos de prueba, listos para
-- una nueva ronda de pruebas desde cero.
-- ⚠️ También borra inscripciones hechas con tu correo o el de Nathalie y
--    runners sin cuenta vinculada (importados por CSV o alta rápida).
-- NO toca: Event, EventDistance, Category, BcvRate, User, Runner vinculados.
-- Ejecuta SOLO si quieres ese cero absoluto — descomenta las 6 líneas:
-- DELETE FROM "PaymentRecord";
-- DELETE FROM "Registration";
-- DELETE FROM "CategoryTemplate";
-- DELETE FROM "ProductOrder";
-- DELETE FROM "Product";
-- DELETE FROM "Runner" WHERE id NOT IN (
--   SELECT runnerId FROM "User" WHERE runnerId IS NOT NULL
-- );
-- ------------------------------------------------------------


-- ------------------------------------------------------------
-- SECCIÓN 5 · VERIFICACIÓN FINAL
-- ------------------------------------------------------------
SELECT 'User' AS tabla, COUNT(*) AS filas FROM "User"
UNION ALL SELECT 'Runner',             COUNT(*) FROM "Runner"
UNION ALL SELECT 'Event (intacto)',    COUNT(*) FROM "Event"
UNION ALL SELECT 'EventDistance',      COUNT(*) FROM "EventDistance"
UNION ALL SELECT 'Category',           COUNT(*) FROM "Category"
UNION ALL SELECT 'Registration',       COUNT(*) FROM "Registration"
UNION ALL SELECT 'PaymentRecord',      COUNT(*) FROM "PaymentRecord"
UNION ALL SELECT 'Product',            COUNT(*) FROM "Product"
UNION ALL SELECT 'ProductOrder',       COUNT(*) FROM "ProductOrder"
UNION ALL SELECT 'CategoryTemplate',   COUNT(*) FROM "CategoryTemplate"
UNION ALL SELECT 'PasswordResetToken', COUNT(*) FROM "PasswordResetToken"
UNION ALL SELECT 'BcvRate (intacto)',  COUNT(*) FROM "BcvRate";

-- Tus 2 cuentas deben verse así:
--   venezuelabike@gmail.com  · Vicente Sebastián Hernández Díaz · admin
--   nathaliemoreno…          · Nathalie Moreno · user (intacta)
SELECT id, email, nombre, role, runnerId FROM "User" ORDER BY createdAt;

-- Integridad referencial: debe devolver CERO filas
-- (si la consola no acepta PRAGMA, sáltalo: los DELETE ya van hijos→padres)
PRAGMA foreign_key_check;
