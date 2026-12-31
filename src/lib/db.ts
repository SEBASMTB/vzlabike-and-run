import { PrismaClient } from '@prisma/client'
import { PrismaLibSQL } from '@prisma/adapter-libsql'
import fs from 'fs'
import path from 'path'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
  dbSeeded: boolean | undefined
}

// ── Seed data (8 events, NEVER modify) ──────────────────────────────────────

const SEED_EVENTS = [
  {
    id: "evt-la-culata-001",
    title: "LA CULATA",
    slug: "la-culata-2025",
    description: "Evento MTB en las montañas de La Culata. Un desafío para ciclistas de montaña con recorridos técnicos y paisajes espectaculares en plena serranía venezolana.",
    date: "2025-07-20T06:00:00.000Z",
    location: "La Culata, Mérida, Venezuela",
    distance: "40K MTB",
    sportType: "mtb",
    imageUrl: "",
    bannerImage: "",
    price: 55,
    priceBs: 0,
    status: "upcoming",
    maxParticipants: 300,
    featured: true,
    organizer: "",
    prizes: "",
    rules: "",
    kitInfo: "",
    sponsors: "",
    categories: "",
    ageCalcMode: "event_day",
    categoryInterval: "10",
    hasShirt: true,
  },
  {
    id: "evt-campana-admirable-001",
    title: "CAMPAÑA ADMIRABLE",
    slug: "campana-admirable-2025",
    description: "Carrera conmemorativa de la Campaña Admirable. Une la historia y el deporte en este recorrido que celebra el legado de Bolívar. Una experiencia única para corredores y familias.",
    date: "2025-06-15T06:00:00.000Z",
    location: "Venezuela",
    distance: "10K",
    sportType: "running",
    imageUrl: "",
    bannerImage: "",
    price: 30,
    priceBs: 0,
    status: "upcoming",
    maxParticipants: 1500,
    featured: true,
    organizer: "",
    prizes: "",
    rules: "",
    kitInfo: "",
    sponsors: "",
    categories: "",
    ageCalcMode: "calendar_year",
    categoryInterval: "10",
    hasShirt: true,
  },
  {
    id: "cmouqk7300000peaj68nvak7u",
    title: "WOMENS RUN",
    slug: "womens-run-2024",
    description: "La carrera más grande de mujeres en Venezuela. Únete a miles de corredoras en esta emocionante prueba de 5K. Un evento diseñado para celebrar la fuerza, determinación y espíritu deportivo de la mujer venezolana.",
    date: "2026-06-06T00:16:23.770Z",
    location: "Caracas, Venezuela",
    distance: "5K",
    sportType: "running",
    imageUrl: "/event-womens-run.jpg",
    bannerImage: "",
    price: 35,
    priceBs: 0,
    status: "upcoming",
    maxParticipants: 2000,
    featured: true,
    organizer: "",
    prizes: "",
    rules: "",
    kitInfo: "",
    sponsors: "",
    categories: "",
    ageCalcMode: "calendar_year",
    categoryInterval: "10",
    hasShirt: true,
  },
  {
    id: "cmouqk7320001peaj38mchqx3",
    title: "21K LA AUTOPISTA",
    slug: "21k-la-autopista",
    description: "La media maratón más emblemática del país. Recorre la autopista en una experiencia única con cierre total de vías. Miles de corredores disfrutan de este evento que combina deportividad y espectacularidad.",
    date: "2026-08-23T00:16:23.770Z",
    location: "Autopista Regional del Centro, Venezuela",
    distance: "21K",
    sportType: "running",
    imageUrl: "/event-21k-autopista.jpg",
    bannerImage: "",
    price: 65,
    priceBs: 0,
    status: "upcoming",
    maxParticipants: 5000,
    featured: true,
    organizer: "",
    prizes: "",
    rules: "",
    kitInfo: "",
    sponsors: "",
    categories: "",
    ageCalcMode: "calendar_year",
    categoryInterval: "10",
    hasShirt: true,
  },
  {
    id: "cmouqk7330002peajacov64kx",
    title: "FARMALUNA 10K",
    slug: "farmaluna-10k-2024",
    description: "Corre bajo la luz de la luna en esta mágica carrera nocturna. La Farmaluna 10K te ofrece una experiencia diferente con iluminación especial, música en vivo y un ambiente incomparable.",
    date: "2026-05-22T00:16:23.770Z",
    location: "Caracas, Venezuela",
    distance: "10K",
    sportType: "running",
    imageUrl: "/event-farmaluna.jpg",
    bannerImage: "",
    price: 45,
    priceBs: 0,
    status: "upcoming",
    maxParticipants: 3000,
    featured: false,
    organizer: "",
    prizes: "",
    rules: "",
    kitInfo: "",
    sponsors: "",
    categories: "",
    ageCalcMode: "calendar_year",
    categoryInterval: "10",
    hasShirt: true,
  },
  {
    id: "cmouqk7340003peajm6kd9t8x",
    title: "LA RUTA DIGITAL",
    slug: "la-ruta-digital-2024",
    description: "El primer evento virtual integrado con tecnología de punta. Corre desde cualquier lugar, registra tu recorrido y compite con atletas de todo el país. Resultados en tiempo real a través de nuestra plataforma VBRWorks.",
    date: "2026-06-07T00:16:23.770Z",
    location: "Virtual - Desde cualquier lugar",
    distance: "10K Virtual",
    sportType: "running",
    imageUrl: "/event-ruta-digital.jpg",
    bannerImage: "",
    price: 25,
    priceBs: 0,
    status: "upcoming",
    maxParticipants: 10000,
    featured: false,
    organizer: "",
    prizes: "",
    rules: "",
    kitInfo: "",
    sponsors: "",
    categories: "",
    ageCalcMode: "calendar_year",
    categoryInterval: "10",
    hasShirt: true,
  },
  {
    id: "cmouqk7350004peajb9ekzxqd",
    title: "MARATÓN DE CARACAS",
    slug: "maraton-caracas-2024",
    description: "El maratón más importante de Venezuela. 42 kilómetros de pura emoción recorriendo las calles más emblemáticas de la capital. Un desafío para los corredores más exigentes.",
    date: "2026-07-06T00:16:23.770Z",
    location: "Caracas, Venezuela",
    distance: "42K",
    sportType: "running",
    imageUrl: "/event-maraton-caracas.jpg",
    bannerImage: "",
    price: 85,
    priceBs: 0,
    status: "upcoming",
    maxParticipants: 4000,
    featured: false,
    organizer: "",
    prizes: "",
    rules: "",
    kitInfo: "",
    sponsors: "",
    categories: "",
    ageCalcMode: "calendar_year",
    categoryInterval: "10",
    hasShirt: true,
  },
  {
    id: "cmouqk7360005peajp7h5ns41",
    title: "TRIATLÓN VZLA",
    slug: "triatlon-vzla-2024",
    description: "El triatlón más completo de Venezuela. Distancia olímpica: 1.5km de natación, 40km de ciclismo y 10km de carrera. Un evento para atletas que buscan superar sus límites en tres disciplinas.",
    date: "2026-08-05T00:16:23.770Z",
    location: "Valencia, Venezuela",
    distance: "Distancia Olímpica",
    sportType: "running",
    imageUrl: "/event-triatlon.jpg",
    bannerImage: "",
    price: 120,
    priceBs: 0,
    status: "upcoming",
    maxParticipants: 500,
    featured: false,
    organizer: "",
    prizes: "",
    rules: "",
    kitInfo: "",
    sponsors: "",
    categories: "",
    ageCalcMode: "calendar_year",
    categoryInterval: "10",
    hasShirt: true,
  },
];

// ── DDL (CREATE TABLE IF NOT EXISTS only – NO DROP TABLE ever) ─────────────

const CREATE_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS "Event" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "date" DATETIME NOT NULL,
    "location" TEXT NOT NULL,
    "distance" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'running',
    "sportType" TEXT NOT NULL DEFAULT 'running',
    "imageUrl" TEXT NOT NULL DEFAULT '',
    "bannerImage" TEXT NOT NULL DEFAULT '',
    "price" REAL NOT NULL DEFAULT 0,
    "priceBs" REAL NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'upcoming',
    "maxParticipants" INTEGER NOT NULL DEFAULT 500,
    -- Cupos / agotamiento: interruptor manual + imagen de aviso por evento
    "soldOutManual" BOOLEAN NOT NULL DEFAULT 0,
    "soldOutImage" TEXT NOT NULL DEFAULT '',
    -- Cupos AL PÚBLICO (visualización editable desde el panel): el conteo
    -- REAL (quotaTaken) y el cupo máximo real NUNCA cambian — estos campos
    -- solo controlan lo que ve el público en la ficha. DEFAULTs =
    -- comportamiento actual (barra visible, números reales).
    "showQuotaBar" BOOLEAN NOT NULL DEFAULT 1,
    "publicSpotsRemaining" INTEGER,
    "publicSpotsMax" INTEGER,
    "showParticipantsList" BOOLEAN NOT NULL DEFAULT 1,
    "featured" BOOLEAN NOT NULL DEFAULT 0,
    -- Publicación (clonación): 1 = activo/visible, 0 = BORRADOR oculto del
    -- público. DEFAULT 1 → eventos existentes y creados a mano nunca cambian
    -- de visibilidad — SOLO los clones nacen en 0.
    "published" BOOLEAN NOT NULL DEFAULT 1,
    "organizer" TEXT NOT NULL DEFAULT '',
    "prizes" TEXT NOT NULL DEFAULT '',
    "rules" TEXT NOT NULL DEFAULT '',
    "kitInfo" TEXT NOT NULL DEFAULT '',
    "sponsors" TEXT NOT NULL DEFAULT '',
    "categories" TEXT NOT NULL DEFAULT '',
    "ageCalcMode" TEXT NOT NULL DEFAULT 'calendar_year',
    "categoryInterval" TEXT NOT NULL DEFAULT '10',
    "hasShirt" BOOLEAN NOT NULL DEFAULT 1,
    "includesJersey" BOOLEAN NOT NULL DEFAULT 0,
    "hasJerseyGuide" BOOLEAN NOT NULL DEFAULT 0,
    -- Mapas / Recorridos (croquis por distancia o general del evento):
    -- JSON array [{id, distanceId, title, note, image}] con "[]" = sin mapas
    "routeMaps" TEXT NOT NULL DEFAULT '[]',
    -- Métodos y pasarelas de pago habilitados PARA ESTE EVENTO (selección
    -- manual del organizador): JSON array de ids
    -- (movil|transferencia|divisas|zelle|binance). "" = sin selección
    -- explícita (eventos legados) → el público ve todos, como siempre.
    "paymentMethodsEnabled" TEXT NOT NULL DEFAULT '',
    -- Tallas de franela/prenda habilitadas PARA ESTE EVENTO (selección manual
    -- del organizador, Módulo 6 · Kit): JSON array del catálogo maestro
    -- (4,6,8,10,12,14 + XS,S,M,L,XL,2XL,3XL). "" = evento legado sin
    -- configuración → fallback clásico (franela XS–XXL, maillot XS–3XL)
    -- sin fallar. Tallas legadas SS/XXL/XXXL de inscripciones antiguas
    -- siguen siendo válidas al leer/filtrar/exportar.
    "shirtSizesEnabled" TEXT NOT NULL DEFAULT '',
    -- Lote/rango INICIAL de dorsales para las IMPORTACIONES MASIVAS de ESTE
    -- evento (null = sin lote configurado → motor estándar del panel).
    "importBibStart" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "Event_slug_key" ON "Event"("slug");

CREATE TABLE IF NOT EXISTS "EventDistance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "modalidad" TEXT NOT NULL DEFAULT '',
    "distanceKm" REAL,
    "isRecreativa" BOOLEAN NOT NULL DEFAULT 0,
    "maxParticipants" INTEGER NOT NULL DEFAULT 0,
    "price" REAL NOT NULL DEFAULT 0,
    "priceBs" REAL NOT NULL DEFAULT 0,
    "bibBlockSize" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT 1,
    "discapacidadEnabled" BOOLEAN NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "EventDistance_eventId_idx" ON "EventDistance"("eventId");

CREATE TABLE IF NOT EXISTS "Registration" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "idNumber" TEXT NOT NULL DEFAULT '',
    "gender" TEXT NOT NULL,
    "dateOfBirth" TEXT NOT NULL,
    "shirtSize" TEXT NOT NULL DEFAULT '',
    "jerseySize" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT '',
    "team" TEXT NOT NULL DEFAULT '',
    "emergencyContact" TEXT NOT NULL DEFAULT '',
    "emergencyPhone" TEXT NOT NULL DEFAULT '',
    "paymentMethod" TEXT NOT NULL DEFAULT '',
    "paymentRef" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "waiverAccepted" BOOLEAN NOT NULL DEFAULT 0,
    "bibNumber" INTEGER,
    "hasShirt" BOOLEAN NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mtbProfile" TEXT NOT NULL DEFAULT '',
    -- Estado del correo de confirmación masiva (importador/lotes de 50)
    -- 'PENDIENTE' | 'ENVIADO' | 'ERROR' | 'SIN_CORREO'
    "notificationStatus" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "notificationSentAt" DATETIME,
    "notificationError" TEXT,
    -- Flujo 2 PASOS de lotes/cargas masivas (retener correo hasta revisión).
    -- OJO: los comentarios DDL NO pueden llevar punto y coma — el inicializador
    -- parte el SQL por ese carácter y lo partiría al propio CREATE TABLE.
    -- '' (vacío, DEFAULT) = flujo actual sin cambio — inscripción web, lotes
    -- legacy y todo lo operativo quedan intactos. 'BORRADOR' = fila importada
    -- con dorsal asignado pero EN REVISIÓN (sin correos hasta aprobación).
    -- 'BIB_APROBADO' = dorsal aprobado por el organizador (numeración
    -- congelada en el audit log, el correo sale SOLO con el botón explícito).
    "bibStatus" TEXT NOT NULL DEFAULT '',
    "bibApprovedAt" DATETIME,
    FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "Runner" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cedula" TEXT NOT NULL,
    "nombres" TEXT NOT NULL,
    "apellidos" TEXT NOT NULL,
    "fechaNacimiento" DATETIME NOT NULL,
    "genero" TEXT NOT NULL,
    "email" TEXT,
    "telefono" TEXT,
    "pais" TEXT NOT NULL DEFAULT 'Venezuela',
    "estado" TEXT,
    "ciudad" TEXT,
    "direccion" TEXT,
    "team" TEXT,
    "tallaFranela" TEXT,
    "licenciaFederativa" TEXT,
    "grupoSanguineo" TEXT,
    "contactoEmergenciaNombre" TEXT,
    "contactoEmergenciaTelefono" TEXT,
    "contactoEmergenciaParentesco" TEXT,
    "alergiasCondiciones" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "Runner_cedula_key" ON "Runner"("cedula");

CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "nombre" TEXT NOT NULL DEFAULT '',
    "role" TEXT NOT NULL DEFAULT 'user',
    -- Verificación de correo: DEFAULT 1 = cuentas anteriores siguen entrando
    -- (el registro público crea con 0 y exige confirmar antes de iniciar sesión)
    "emailVerified" BOOLEAN NOT NULL DEFAULT 1,
    -- Cuenta restringida por el organizador (login/registro rechazados con
    -- mensaje claro). DEFAULT 0 = todas las cuentas existentes sin cambio.
    "blocked" BOOLEAN NOT NULL DEFAULT 0,
    "blockedReason" TEXT,
    "runnerId" TEXT,
    FOREIGN KEY ("runnerId") REFERENCES "Runner"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX IF NOT EXISTS "User_runnerId_key" ON "User"("runnerId");

-- Tokens de verificación de correo (Crear Cuenta → «Confirma tu correo»).
-- Solo se guarda el hash SHA-256 del token (el crudo viaja únicamente en el
-- enlace del correo). Vigencia 24 h, un solo uso (usedAt).
CREATE TABLE IF NOT EXISTS "EmailVerificationToken" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "usedAt" DATETIME,
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "EmailVerificationToken_tokenHash_key" ON "EmailVerificationToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "EmailVerificationToken_userId_idx" ON "EmailVerificationToken"("userId");

CREATE TABLE IF NOT EXISTS "Category" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "minAge" INTEGER NOT NULL DEFAULT 0,
    "maxAge" INTEGER NOT NULL DEFAULT 99,
    "gender" TEXT NOT NULL DEFAULT 'MIXTO',
    "distanceKm" REAL,
    "modality" TEXT NOT NULL DEFAULT 'INDIVIDUAL',
    "price" REAL NOT NULL DEFAULT 0,
    "isDiscapacidad" BOOLEAN NOT NULL DEFAULT 0,
    FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "Category_eventId_idx" ON "Category"("eventId");


CREATE TABLE IF NOT EXISTS "Product" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "price" REAL NOT NULL DEFAULT 0,
    "priceBs" REAL NOT NULL DEFAULT 0,
    "imageUrl" TEXT NOT NULL DEFAULT '',
    "images" TEXT NOT NULL DEFAULT '[]',
    "sizes" TEXT NOT NULL DEFAULT '[]',
    "color" TEXT NOT NULL DEFAULT '',
    "stock" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT 1,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ProductOrder" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "productId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "idNumber" TEXT NOT NULL DEFAULT '',
    "size" TEXT NOT NULL DEFAULT '',
    "color" TEXT NOT NULL DEFAULT '',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "totalPrice" REAL NOT NULL DEFAULT 0,
    "totalPriceBs" REAL NOT NULL DEFAULT 0,
    "paymentMethod" TEXT NOT NULL DEFAULT '',
    "paymentRef" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "PaymentRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "eventId" TEXT,
    "method" TEXT NOT NULL DEFAULT '',
    "reference" TEXT NOT NULL DEFAULT '',
    "amount" REAL NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'Bs',
    "payerName" TEXT NOT NULL DEFAULT '',
    "payerPhone" TEXT NOT NULL DEFAULT '',
    "bankName" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'UNMATCHED',
    "matchedRegistrationId" TEXT,
    "matchedAt" DATETIME,
    FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "PaymentRecord_eventId_idx" ON "PaymentRecord"("eventId");
CREATE INDEX IF NOT EXISTS "PaymentRecord_reference_idx" ON "PaymentRecord"("reference");
CREATE INDEX IF NOT EXISTS "PaymentRecord_status_idx" ON "PaymentRecord"("status");

-- Unicidad de dorsal por evento (solo filas con dorsal asignado: los PENDING
-- y REJECTED quedan con NULL y no queman números).
CREATE UNIQUE INDEX IF NOT EXISTS "Registration_bib_event_unique"
    ON "Registration"("eventId", "bibNumber") WHERE "bibNumber" IS NOT NULL;

-- Unicidad de referencia de pago por evento (solo cuando hay referencia).
CREATE UNIQUE INDEX IF NOT EXISTS "Registration_ref_event_unique"
    ON "Registration"("eventId", "paymentRef") WHERE "paymentRef" != '';

-- Tasa oficial del BCV por divisa (USD / EUR): una fila por moneda.
-- Se actualiza a diario (cron + refresh perezoso) y el admin puede fijarla
-- a mano como respaldo. La inscripción congela la tasa aplicada.
CREATE TABLE IF NOT EXISTS "BcvRate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "currency" TEXT NOT NULL,
    "rate" REAL NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'auto',
    "fetchedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "BcvRate_currency_key" ON "BcvRate"("currency");

-- Plantillas de categorías guardadas por el organizador (reutilizables entre
-- eventos y distancias). rowsJson = JSON array de filas:
-- [{ name, minAge, maxAge, gender, distanceKm, price }].
-- Aplicar una plantilla SOLO escribe las categorías de la pestaña activa
-- (aislamiento por distancia) — nunca toca otras pestañas ni otros eventos.
CREATE TABLE IF NOT EXISTS "CategoryTemplate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "sportType" TEXT NOT NULL DEFAULT 'running',
    "rowsJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "CategoryTemplate_sportType_idx" ON "CategoryTemplate"("sportType");

-- Tokens de recuperación de contraseña ("¿Olvidaste tu contraseña?").
-- Solo se guarda el hash SHA-256 del token (el crudo viaja únicamente en el
-- enlace del correo). Vigencia 1 h, un solo uso (usedAt).
CREATE TABLE IF NOT EXISTS "PasswordResetToken" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "usedAt" DATETIME,
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "PasswordResetToken_userId_idx" ON "PasswordResetToken"("userId");

-- Solicitudes de presupuesto ("Solicitar Presupuesto" — sección de contacto
-- de la landing). El formulario público SIEMPRE guarda la fila aquí y el
-- aviso por correo al equipo es una copia opcional (Resend) cuyo estado
-- queda registrado en emailStatus ('sent' | 'skipped' | 'error').
CREATE TABLE IF NOT EXISTS "QuoteRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL DEFAULT '',
    "eventType" TEXT NOT NULL DEFAULT '',
    "message" TEXT NOT NULL DEFAULT '',
    "emailStatus" TEXT NOT NULL DEFAULT 'skipped',
    "emailError" TEXT NOT NULL DEFAULT '',
    -- Selector de asunto (catálogo contacto-asuntos.ts) + campos condicionales
    -- (comerciales: cédula, RIF, fecha, ciudad, disciplina y cantidad de
    -- atletas - consulta de evento: slug y nombre del evento activo elegido).
    -- ALTER TABLE añade estas columnas a las BD antiguas vía EXPECTED_COLUMNS.
    -- Los comentarios SQL jamás llevan punto y coma (el init parte sentencias
    -- por el carácter separador).
    "asunto" TEXT NOT NULL DEFAULT '',
    "cedula" TEXT NOT NULL DEFAULT '',
    "rifEmpresa" TEXT NOT NULL DEFAULT '',
    "fechaEstimada" TEXT NOT NULL DEFAULT '',
    "ciudad" TEXT NOT NULL DEFAULT '',
    "disciplina" TEXT NOT NULL DEFAULT '',
    "cantidadAtletas" TEXT NOT NULL DEFAULT '',
    "eventoSlug" TEXT NOT NULL DEFAULT '',
    "eventoNombre" TEXT NOT NULL DEFAULT '',
    -- Cotizador «Cotiza tu Evento» (/cotizar, wizard 4 pasos): columnas
    -- ADITIVAS con DEFAULT (la modalidad usa disciplina, el volumen usa
    -- cantidadAtletas y el WhatsApp usa phone — columnas que ya existían).
    -- isRead alimenta el badge de alerta del panel. Comentarios sin punto y
    -- coma (el init parte sentencias por el carácter separador).
    "recorrido" TEXT NOT NULL DEFAULT '',
    "chips" TEXT NOT NULL DEFAULT '',
    "extras" TEXT NOT NULL DEFAULT '',
    "isRead" BOOLEAN NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS "QuoteRequest_createdAt_idx" ON "QuoteRequest"("createdAt");

-- Caché PERSISTENTE de traducciones automáticas (contenido redactado de los
-- eventos — descripción, etapas, kit, premios, reglas, cronograma — mostrado
-- en inglés). Clave = "<lang>:<sha1 del texto>" (content-addressed): el mismo
-- texto se traduce UNA sola vez aunque cambie de evento o recarga y el resto
-- de lecturas se sirven desde aquí sin tocar el servicio de traducción.
-- Solo lectura/escritura vía $queryRawUnsafe desde src/lib/translate.ts.
CREATE TABLE IF NOT EXISTS "TranslationCache" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "lang" TEXT NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "TranslationCache_lang_idx" ON "TranslationCache"("lang");

-- Pop-ups del sitio (promociones / avisos / bienvenida) gestionados desde el
-- panel admin (Admin → Pop-ups). Se sirven activos dentro de su vigencia
-- (startAt/endAt) y audiencia (all | guests). El visitante que lo cierra no
-- lo re-ve hasta que el pop-up se EDITE (id + updatedAt en localStorage).
CREATE TABLE IF NOT EXISTS "Popup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT NOT NULL DEFAULT '',
    "primaryText" TEXT NOT NULL DEFAULT '',
    "primaryUrl" TEXT NOT NULL DEFAULT '',
    "secondaryText" TEXT NOT NULL DEFAULT '',
    "secondaryUrl" TEXT NOT NULL DEFAULT '',
    "audience" TEXT NOT NULL DEFAULT 'all',
    "active" BOOLEAN NOT NULL DEFAULT 0,
    "startAt" DATETIME,
    "endAt" DATETIME,
    -- Fondo configurable del cuadro (preset/imagen/color — jamás CSS libre)
    "bgType" TEXT NOT NULL DEFAULT 'none',
    "bgColor" TEXT NOT NULL DEFAULT '',
    "bgGradient" TEXT NOT NULL DEFAULT '',
    "bgImageUrl" TEXT NOT NULL DEFAULT '',
    "bgOverlay" INTEGER NOT NULL DEFAULT 50
);

-- Lotes de importación masiva (Excel/CSV) de inscripciones por evento.
-- status APPLIED | REVERTED (tumba histórica): revertir borra SOLO las filas
-- de Registration con importBatchId = lote (liberando sus dorsales) — jamás
-- la tabla general, ni inscripciones manuales, ni otros eventos.
CREATE TABLE IF NOT EXISTS "ImportBatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventId" TEXT NOT NULL,
    "filename" TEXT NOT NULL DEFAULT '',
    "totalRows" INTEGER NOT NULL DEFAULT 0,
    "insertedRows" INTEGER NOT NULL DEFAULT 0,
    "skippedRows" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'APPLIED',
    "notes" TEXT NOT NULL DEFAULT '',
    "revertedAt" DATETIME,
    -- true = lote importado con «Retener correos hasta revisión» (flujo 2
    -- pasos): filas nacen BORRADOR y los correos salen solo con el envío
    -- explícito por categoría/lote. DEFAULT 0 = lotes anteriores sin cambio.
    "holdReview" BOOLEAN NOT NULL DEFAULT 0,
    FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ImportBatch_eventId_idx" ON "ImportBatch"("eventId");

-- Lote de origen de una inscripción importada (null = manual/pública).
CREATE INDEX IF NOT EXISTS "Registration_importBatchId_idx" ON "Registration"("importBatchId");

-- Auditoría SIMPLE de cambios hechos por admins (blindaje antes del corte de
-- DNS): cada acción delicada del panel deja UNA fila aquí — edición de
-- dorsales, cambios de estado de inscripciones, edición/creación/borrado de
-- categorías y reversión/eliminación/importación de lotes. Solo INSERT:
-- jamás se edita ni borra una entrada (el historial es inmutable). detail
-- lleva un JSON libre resumido (antes/después acotado) y actor es el rol que
-- ejecutó (hoy un único "admin").
CREATE TABLE IF NOT EXISTS "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actor" TEXT NOT NULL DEFAULT 'admin',
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL DEFAULT '',
    "entityId" TEXT NOT NULL DEFAULT '',
    "eventId" TEXT,
    "detail" TEXT NOT NULL DEFAULT '',
    FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX IF NOT EXISTS "AuditLog_eventId_idx" ON "AuditLog"("eventId");
`;

// ── Expected schema per table (column name → SQLite type for ALTER TABLE) ──

const EXPECTED_COLUMNS: Record<string, Record<string, string>> = {
  QuoteRequest: {
    // Selector de asunto + campos condicionales del formulario de contacto
    // (catálogo único contacto-asuntos.ts). Solo columnas NUEVAS: las base
    // (name/email/phone/eventType/message/emailStatus) ya existen en todas
    // las BD; el ALTER TABLE ADD COLUMN es idempotente y corre al primer
    // acceso (local SQLite y Turso producción).
    asunto: "TEXT NOT NULL DEFAULT ''",
    cedula: "TEXT NOT NULL DEFAULT ''",
    rifEmpresa: "TEXT NOT NULL DEFAULT ''",
    fechaEstimada: "TEXT NOT NULL DEFAULT ''",
    ciudad: "TEXT NOT NULL DEFAULT ''",
    disciplina: "TEXT NOT NULL DEFAULT ''",
    cantidadAtletas: "TEXT NOT NULL DEFAULT ''",
    eventoSlug: "TEXT NOT NULL DEFAULT ''",
    eventoNombre: "TEXT NOT NULL DEFAULT ''",
    // ── Cotizador «Cotiza tu Evento» (/cotizar, wizard 4 pasos) — columnas
    // aditivas con DEFAULT: recorrido (paso 2), chips/extras (paso 3) e
    // isRead (badge de alerta del panel). La modalidad (paso 1) guarda en
    // disciplina y el volumen en cantidadAtletas (ya existentes).
    recorrido: "TEXT NOT NULL DEFAULT ''",
    chips: "TEXT NOT NULL DEFAULT ''",
    extras: "TEXT NOT NULL DEFAULT ''",
    isRead: 'BOOLEAN NOT NULL DEFAULT 0',
  },
  Event: {
    id: 'TEXT NOT NULL PRIMARY KEY',
    title: 'TEXT NOT NULL',
    slug: 'TEXT NOT NULL',
    description: "TEXT NOT NULL DEFAULT ''",
    date: 'DATETIME NOT NULL',
    location: 'TEXT NOT NULL',
    distance: 'TEXT NOT NULL',
    sportType: "TEXT NOT NULL DEFAULT 'running'",
    imageUrl: "TEXT NOT NULL DEFAULT ''",
    bannerImage: "TEXT NOT NULL DEFAULT ''",
    price: 'REAL NOT NULL DEFAULT 0',
    priceBs: 'REAL NOT NULL DEFAULT 0',
    status: "TEXT NOT NULL DEFAULT 'upcoming'",
    maxParticipants: 'INTEGER NOT NULL DEFAULT 500',
    featured: 'BOOLEAN NOT NULL DEFAULT 0',
    // Publicación (clonación): 1 = activo/visible al público, 0 = BORRADOR
    // (oculto de cartelera/detalle/registro, editable solo en el panel con el
    // switch «Activo»). DEFAULT 1: la migración ALTER TABLE rellena los
    // eventos existentes con activo — SIN breaking; SOLO los clones nacen en 0.
    // OBLIGATORIA aquí (como bibBoxCuts/cronograma): esta es la migración que
    // corre en producción (Turso) al primer acceso.
    published: 'BOOLEAN NOT NULL DEFAULT 1',
    organizer: "TEXT NOT NULL DEFAULT ''",
    prizes: "TEXT NOT NULL DEFAULT ''",
    rules: "TEXT NOT NULL DEFAULT ''",
    kitInfo: "TEXT NOT NULL DEFAULT ''",
    sponsors: "TEXT NOT NULL DEFAULT ''",
    categories: "TEXT NOT NULL DEFAULT ''",
    ageCalcMode: "TEXT NOT NULL DEFAULT 'calendar_year'",
    categoryInterval: "TEXT NOT NULL DEFAULT '10'",
    hasShirt: 'BOOLEAN NOT NULL DEFAULT 1',
    hasShirtOption: "TEXT NOT NULL DEFAULT 'OPTIONAL'",
    shirtPrice: 'REAL',
    shirtImage: "TEXT NOT NULL DEFAULT ''",
    kitInfoDetails: "TEXT NOT NULL DEFAULT ''",
    bannerHorizontalUrl: 'TEXT',
    bannerVerticalUrl: 'TEXT',
    requiresFederationLicense: 'BOOLEAN NOT NULL DEFAULT 0',
    prizesImages: "TEXT NOT NULL DEFAULT '[]'",
    rulesFile: "TEXT NOT NULL DEFAULT ''",
    sponsorsLogos: "TEXT NOT NULL DEFAULT '[]'",
    // Datos de destino de pago configurables por evento (JSON array)
    paymentAccounts: "TEXT NOT NULL DEFAULT '[]'",
    // Métodos y pasarelas de pago habilitados PARA ESTE EVENTO (selección
    // manual del organizador, sección 3 · Datos de pago): JSON array de ids
    // (movil|transferencia|divisas|zelle|binance). "" = sin selección
    // explícita → el público conserva el catálogo completo (eventos legados
    // sin breaking); al guardar desde el panel, la selección explícita manda.
    // OBLIGATORIA aquí (como routeMaps): esta es la migración que corre en
    // producción al primer acceso — sin la columna, Prisma cae con
    // "no such column".
    paymentMethodsEnabled: "TEXT NOT NULL DEFAULT ''",
    // Tallas de franela/prenda habilitadas POR EVENTO (Módulo 6 · Kit):
    // JSON array del catálogo maestro. OBLIGATORIA aquí: esta es la
    // migración que SÍ corre en producción (Turso) al primer acceso —
    // sin la columna, Prisma cae con "no such column" (lección kitCaja).
    // "" = evento legado → fallback clásico sin fallar.
    shirtSizesEnabled: "TEXT NOT NULL DEFAULT ''",
    // Lote/rango INICIAL de dorsales para las IMPORTACIONES MASIVAS de ESTE
    // evento (número desde el que parte el correlativo del importador).
    // NULLABLE (sin DEFAULT): eventos existentes nacen sin lote → el
    // importador usa el motor estándar del panel (comportamiento histórico
    // intacto). OBLIGATORIA aquí: esta es la migración que SÍ corre en
    // producción (Turso) al primer acceso — sin la columna, Prisma cae con
    // "no such column" (lección kitCaja/shirtSizesEnabled).
    importBibStart: 'INTEGER',
    // Tamaño del bloque de cajas físicas de entrega (100 o 150)
    bibBoxSize: 'INTEGER NOT NULL DEFAULT 100',
    // Cortes de caja definidos por el organizador (Desde/Hasta por caja):
    // JSON array ordenado [{"start":1,"end":150},{"start":151,"end":300},…].
    // OBLIGATORIA aquí: este EXPECTED_COLUMNS es la migración que SÍ corre en
    // producción (Turso) al primer acceso; db-init.ts es código muerto que
    // nadie importa y añadir la columna allí NO migra nada (lección de
    // kitCaja: sin la columna aquí, Prisma cae con "no such column").
    bibBoxCuts: "TEXT NOT NULL DEFAULT '[]'",
    // Maillot / Jersey (Ajuste FIT) + guía ilustrada de tallas por evento
    includesJersey: 'BOOLEAN NOT NULL DEFAULT 0',
    hasJerseyGuide: 'BOOLEAN NOT NULL DEFAULT 0',
    // Copia de inscripción al correo del cliente/organizador (Resend);
    // correos separados por coma. Nunca se expone por la API pública.
    notificationEmails: "TEXT NOT NULL DEFAULT ''",
    // Ventana de inscripción (autoprogramación, zona America/Caracas).
    // NULL = sin límite → eventos existentes siguen abiertos (sin breaking).
    registrationOpensAt: 'DATETIME',
    registrationClosesAt: 'DATETIME',
    registrationForceOpen: 'BOOLEAN NOT NULL DEFAULT 0',
    // Enlaces de recorrido (PlotARoute): JSON array [{label, url}];
    // ALTER TABLE la añade automáticamente a bases de datos antiguas.
    routeLinks: "TEXT NOT NULL DEFAULT '[]'",
    // Cronograma del evento (programa del día): JSON array ordenado
    // [{hora, titulo, detalle}]; "[]" = la página pública no pinta nada.
    // OBLIGATORIA aquí (como bibBoxCuts): esta es la migración que corre en
    // producción (Turso) al primer acceso — sin la columna aquí, Prisma cae
    // con "no such column".
    cronograma: "TEXT NOT NULL DEFAULT '[]'",
    // Mapas / Recorridos (croquis de rutas por distancia o general):
    // JSON array [{id, distanceId, title, note, image}]; "[]" = sin mapas.
    // OBLIGATORIA aquí (como cronograma): esta es la migración que corre en
    // producción al primer acceso — sin la columna, Prisma cae con
    // "no such column".
    routeMaps: "TEXT NOT NULL DEFAULT '[]'",
    // Moneda base de los precios del evento (tasa BCV): 'USD' | 'EUR'
    currency: "TEXT NOT NULL DEFAULT 'USD'",
    // ── Cupos / agotamiento ──
    // Interruptor manual «Cupos agotados»: cierra la inscripción de una vez
    // (botón y backend) aunque queden cupos libres. DEFAULT 0 = abierto —
    // eventos existentes sin cambio de comportamiento (migración ALTER TABLE).
    soldOutManual: 'BOOLEAN NOT NULL DEFAULT 0',
    // Imagen de aviso «Cupos agotados» por evento (data URL base64 subida en
    // el panel). Vacío → el público muestra el respaldo por defecto de VBR.
    // OBLIGATORIA aquí (como cronograma/routeMaps): esta es la migración que
    // corre en producción al primer acceso — sin la columna, Prisma cae con
    // "no such column".
    soldOutImage: "TEXT NOT NULL DEFAULT ''",
    // ── Cupos AL PÚBLICO (visualización editable desde el panel) ──
    // showQuotaBar: mostrar/ocultar la barra y contador «Cupos disponibles»
    // al público (DEFAULT 1 = eventos existentes sin cambio). Las dos
    // INTEGER admiten NULL = «mostrar el número real» — el organizador
    // escribe un número manual y el público lo ve tal cual SIN que el
    // conteo real de inscripciones ni el cupo máximo cambien jamás
    // (el admin y el cronometraje siguen leyendo la realidad). La
    // inscripción real sigue gobernada por maxParticipants − quotaTaken.
    // showParticipantsList: mostrar/ocultar el enlace público «Ver lista
    // de inscritos (N)» (DEFAULT 1). La página /inscritos también se
    // bloquea; la vista admin jamás se afecta.
    // OBLIGATORIAS aquí (como soldOutImage): esta es la migración que
    // corre en producción (Turso) al primer acceso — sin las columnas,
    // Prisma cae con "no such column".
    showQuotaBar: 'BOOLEAN NOT NULL DEFAULT 1',
    publicSpotsRemaining: 'INTEGER',
    publicSpotsMax: 'INTEGER',
    showParticipantsList: 'BOOLEAN NOT NULL DEFAULT 1',
    createdAt: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
    updatedAt: 'DATETIME NOT NULL',
  },
  // Pestañas de distancia del evento (módulo de distancias 1–42 km / recreativa)
  EventDistance: {
    id: 'TEXT NOT NULL PRIMARY KEY',
    eventId: 'TEXT NOT NULL',
    label: 'TEXT NOT NULL',
    // Modalidad/disciplina de la pestaña ("Triatlón", "Duatlón"… texto libre)
    modalidad: "TEXT NOT NULL DEFAULT ''",
    distanceKm: 'REAL',
    isRecreativa: 'BOOLEAN NOT NULL DEFAULT 0',
    maxParticipants: 'INTEGER NOT NULL DEFAULT 0',
    price: 'REAL NOT NULL DEFAULT 0',
    priceBs: 'REAL NOT NULL DEFAULT 0',
    // Moneda de ESTA pestaña ('' = hereda la del evento): 'USD' | 'EUR'
    currency: "TEXT NOT NULL DEFAULT ''",
    sortOrder: 'INTEGER NOT NULL DEFAULT 0',
    active: 'BOOLEAN NOT NULL DEFAULT 1',
    // Categoría Discapacidad habilitada en ESTA pestaña (independiente por distancia)
    discapacidadEnabled: 'BOOLEAN NOT NULL DEFAULT 0',
    // Tamaño del bloque/lote de dorsales de la pestaña (10/20/100/150/200/300
    // o valor libre); NULL = hereda el tamaño global Event.bibBoxSize.
    // ALTER TABLE la añade automáticamente a bases de datos antiguas.
    bibBlockSize: 'INTEGER',
    createdAt: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
    updatedAt: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
  },
  Registration: {
    id: 'TEXT NOT NULL PRIMARY KEY',
    eventId: 'TEXT NOT NULL',
    firstName: 'TEXT NOT NULL',
    lastName: 'TEXT NOT NULL',
    email: 'TEXT NOT NULL',
    phone: 'TEXT NOT NULL',
    idNumber: "TEXT NOT NULL DEFAULT ''",
    gender: 'TEXT NOT NULL',
    dateOfBirth: 'TEXT NOT NULL',
    shirtSize: "TEXT NOT NULL DEFAULT ''",
    // Talla del maillot/jersey (Ajuste FIT) si el evento lo incluye
    jerseySize: "TEXT NOT NULL DEFAULT ''",
    // Nombre de categoría en texto; con DEFAULT para que ALTER TABLE pueda
    // añadirla a bases de datos antiguas (SQLite exige DEFAULT en NOT NULL)
    category: "TEXT NOT NULL DEFAULT ''",
    team: "TEXT NOT NULL DEFAULT ''",
    emergencyContact: "TEXT NOT NULL DEFAULT ''",
    emergencyPhone: "TEXT NOT NULL DEFAULT ''",
    paymentMethod: "TEXT NOT NULL DEFAULT ''",
    paymentRef: "TEXT NOT NULL DEFAULT ''",
    // Banco EMISOR del Pago Móvil (desde qué banco pagó el corredor)
    paymentBank: "TEXT NOT NULL DEFAULT ''",
    // Tipo de documento y país de residencia (admite pasaporte/extranjeros)
    documentType: "TEXT NOT NULL DEFAULT 'CEDULA'",
    pais: "TEXT NOT NULL DEFAULT 'Venezuela'",
    status: "TEXT NOT NULL DEFAULT 'pending'",
    waiverAccepted: 'BOOLEAN NOT NULL DEFAULT 0',
    bibNumber: 'INTEGER',
    hasShirt: 'BOOLEAN NOT NULL DEFAULT 1',
    createdAt: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
    mtbProfile: "TEXT NOT NULL DEFAULT ''",
    // Nuevos campos del módulo de inscripciones
    registrationType: "TEXT NOT NULL DEFAULT 'self'",
    recipientName: "TEXT NOT NULL DEFAULT ''",
    recipientCedula: "TEXT NOT NULL DEFAULT ''",
    estado: "TEXT NOT NULL DEFAULT ''",
    ciudad: "TEXT NOT NULL DEFAULT ''",
    emergName: "TEXT NOT NULL DEFAULT ''",
    emergPhone: "TEXT NOT NULL DEFAULT ''",
    emergRelation: "TEXT NOT NULL DEFAULT ''",
    club: "TEXT NOT NULL DEFAULT ''",
    totalAmountBs: 'REAL NOT NULL DEFAULT 0',
    bcvRate: 'REAL NOT NULL DEFAULT 0',
    chipCode: 'TEXT',
    federationLicenseNumber: 'TEXT',
    runnerId: 'TEXT',
    categoryId: 'TEXT',
    totalAmount: 'REAL NOT NULL DEFAULT 0',
    paymentProofUrl: 'TEXT',
    // Comprobante borrado por la limpieza del panel (archivo fuera del
    // storage): registro/referencia/estado intactos, panel muestra la
    // etiqueta «Comprobante archivado/eliminado» en vez de imagen rota
    proofArchived: 'BOOLEAN NOT NULL DEFAULT 0',
    rejectReason: "TEXT NOT NULL DEFAULT ''",
    bibBoxLabel: "TEXT NOT NULL DEFAULT ''",
    // Distancia elegida (módulo de distancias, snapshot al inscribirse)
    distanceId: 'TEXT',
    distanceLabel: "TEXT NOT NULL DEFAULT ''",
    // Divisa del monto al inscribirse (tasa BCV): 'USD' | 'EUR'
    currency: "TEXT NOT NULL DEFAULT ''",
    // Discapacidad: el corredor compite en la categoría Discapacidad de su distancia
    discapacidad: 'BOOLEAN NOT NULL DEFAULT 0',
    // Lote de importación masiva (Excel/CSV) que creó esta inscripción
    // (null = manual / flujo público). La reversión del lote borra SOLO las
    // filas con este id y libera sus dorsales.
    importBatchId: 'TEXT',
    // Estado del correo de confirmación masiva (importador + lotes de 50):
    // 'PENDIENTE' | 'ENVIADO' | 'ERROR' | 'SIN_CORREO'. Con DEFAULT para que
    // ALTER TABLE pueda añadirla a bases de datos antiguas.
    notificationStatus: "TEXT NOT NULL DEFAULT 'PENDIENTE'",
    notificationSentAt: 'DATETIME',
    notificationError: 'TEXT',
    // ── Flujo 2 pasos de lotes/cargas masivas (retener correo hasta revisión)
    // bibStatus: '' = flujo actual (DEFAULT retrocompatible) | 'BORRADOR' =
    // dorsal asignado en revisión | 'BIB_APROBADO' = aprobado por categoría
    // (numeración congelada en audit log). bibApprovedAt: cuándo se aprobó.
    // Con DEFAULT/NULL para que ALTER TABLE pueda añadirlas a BDs antiguas.
    bibStatus: "TEXT NOT NULL DEFAULT ''",
    bibApprovedAt: 'DATETIME',
    updatedAt: 'DATETIME',
    // ── Reglamento General de Competencia aceptado (AUDITORÍA) ──
    // Versión (sha256-16) del documento de reglamento generado para el
    // evento en el instante de la inscripción + texto íntegro de esa
    // versión. Nullable/DEFAULT '' para que ALTER TABLE ADD COLUMN pueda
    // añadir ambas a bases de datos antiguas (SQLite exige DEFAULT en
    // NOT NULL) y para que las inscripciones previas sigan siendo válidas.
    reglamentoVersion: "TEXT NOT NULL DEFAULT ''",
    reglamentoSnapshot: 'TEXT',
  },
  Runner: {
    id: 'TEXT NOT NULL PRIMARY KEY',
    cedula: 'TEXT NOT NULL',
    // Tipo de documento de identidad: 'CEDULA' | 'PASAPORTE'
    documentType: "TEXT NOT NULL DEFAULT 'CEDULA'",
    nombres: 'TEXT NOT NULL',
    apellidos: 'TEXT NOT NULL',
    fechaNacimiento: 'DATETIME NOT NULL',
    genero: 'TEXT NOT NULL',
    email: 'TEXT',
    telefono: 'TEXT',
    pais: "TEXT NOT NULL DEFAULT 'Venezuela'",
    estado: 'TEXT',
    ciudad: 'TEXT',
    direccion: 'TEXT',
    team: 'TEXT',
    tallaFranela: 'TEXT',
    licenciaFederativa: 'TEXT',
    grupoSanguineo: 'TEXT',
    contactoEmergenciaNombre: 'TEXT',
    contactoEmergenciaTelefono: 'TEXT',
    contactoEmergenciaParentesco: 'TEXT',
    alergiasCondiciones: 'TEXT',
    createdAt: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
    updatedAt: 'DATETIME NOT NULL',
  },
  User: {
    id: 'TEXT NOT NULL PRIMARY KEY',
    email: 'TEXT NOT NULL',
    passwordHash: 'TEXT NOT NULL',
    nombre: "TEXT NOT NULL DEFAULT ''",
    role: "TEXT NOT NULL DEFAULT 'user'",
    // ALTER TABLE en BDs existentes: DEFAULT 1 deja a los usuarios actuales
    // verificados (siguen entrando); el registro público crea con 0
    emailVerified: 'BOOLEAN NOT NULL DEFAULT 1',
    // Restricción de cuenta (bloquear/desbloquear desde el panel Usuarios):
    // DEFAULT 0 = cuentas existentes sin cambio de comportamiento.
    blocked: 'BOOLEAN NOT NULL DEFAULT 0',
    blockedReason: 'TEXT',
    runnerId: 'TEXT',
    createdAt: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
    updatedAt: 'DATETIME NOT NULL',
  },
  // Tasa oficial del BCV por divisa (una fila por 'USD' / 'EUR')
  BcvRate: {
    id: 'TEXT NOT NULL PRIMARY KEY',
    currency: 'TEXT NOT NULL',
    rate: 'REAL NOT NULL DEFAULT 0',
    source: "TEXT NOT NULL DEFAULT 'auto'",
    fetchedAt: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
    updatedAt: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
  },
  // Plantillas de categorías guardadas (reutilizables entre eventos/distancias)
  CategoryTemplate: {
    id: 'TEXT NOT NULL PRIMARY KEY',
    name: 'TEXT NOT NULL',
    sportType: "TEXT NOT NULL DEFAULT 'running'",
    rowsJson: "TEXT NOT NULL DEFAULT '[]'",
    createdAt: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
    updatedAt: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
  },
  Category: {
    id: 'TEXT NOT NULL PRIMARY KEY',
    eventId: 'TEXT NOT NULL',
    name: 'TEXT NOT NULL',
    minAge: 'INTEGER NOT NULL DEFAULT 0',
    maxAge: 'INTEGER NOT NULL DEFAULT 99',
    gender: "TEXT NOT NULL DEFAULT 'MIXTO'",
    distanceKm: 'REAL',
    // Modalidad de la categoría ('INDIVIDUAL' | 'DUPLA'); ALTER TABLE la añade
    // automáticamente a bases de datos antiguas con DEFAULT para NOT NULL
    modality: "TEXT NOT NULL DEFAULT 'INDIVIDUAL'",
    price: 'REAL NOT NULL DEFAULT 0',
    // Lote de dorsales de la categoría (tramo correlativo exclusivo: el motor
    // toma el primer número libre dentro de bibStart–bibEnd al aprobar; tramos
    // consecutivos pueden compartir la misma caja física de entrega)
    bibStart: 'INTEGER',
    bibEnd: 'INTEGER',
    // kitCaja (RETIRADO — columna dormante): la caja ya NO se elige ni se
    // asigna por categoría — se resuelve EXCLUSIVAMENTE por el corte
    // Desde–Hasta de cada caja (Event.bibBoxCuts) donde caiga el dorsal.
    // OBLIGATORIA aquí: este EXPECTED_COLUMNS es la migración que SÍ corre en
    // producción (Turso) al primer acceso. La columna ya existe en la BD
    // (añadida en su momento) y el schema de Prisma sigue seleccionándola
    // en cada consulta de categorías: si se quitara de este mapa, SQLite
    // respondería "no such column: kitCaja" y tumbaría el Server Component
    // de /admin/eventos/[id]/editar. Nadie lee ni escribe este campo en el
    // código actual.
    kitCaja: 'INTEGER',
    // Orden manual del organizador (drag & drop / ↑↓ en el panel de categorías)
    sortOrder: 'INTEGER NOT NULL DEFAULT 0',
    // Pestaña de distancia a la que pertenece (módulo de distancias);
    // NULL = categoría general del evento (modo clásico, sin distancias)
    distanceId: 'TEXT',
    // Categoría Discapacidad de su pestaña (se activa por distancia)
    isDiscapacidad: 'BOOLEAN NOT NULL DEFAULT 0',
  },
  Product: {
    id: 'TEXT NOT NULL PRIMARY KEY',
    eventId: 'TEXT',
    name: 'TEXT NOT NULL',
    description: "TEXT NOT NULL DEFAULT ''",
    price: 'REAL NOT NULL DEFAULT 0',
    priceBs: 'REAL NOT NULL DEFAULT 0',
    imageUrl: "TEXT NOT NULL DEFAULT ''",
    images: "TEXT NOT NULL DEFAULT '[]'",
    sizes: "TEXT NOT NULL DEFAULT '[]'",
    color: "TEXT NOT NULL DEFAULT ''",
    stock: 'INTEGER NOT NULL DEFAULT 0',
    active: 'BOOLEAN NOT NULL DEFAULT 1',
    sortOrder: 'INTEGER NOT NULL DEFAULT 0',
    createdAt: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
    updatedAt: 'DATETIME NOT NULL',
  },
  ProductOrder: {
    id: 'TEXT NOT NULL PRIMARY KEY',
    productId: 'TEXT NOT NULL',
    firstName: 'TEXT NOT NULL',
    lastName: 'TEXT NOT NULL',
    email: 'TEXT NOT NULL',
    phone: 'TEXT NOT NULL',
    idNumber: "TEXT NOT NULL DEFAULT ''",
    size: "TEXT NOT NULL DEFAULT ''",
    color: "TEXT NOT NULL DEFAULT ''",
    quantity: 'INTEGER NOT NULL DEFAULT 1',
    totalPrice: 'REAL NOT NULL DEFAULT 0',
    totalPriceBs: 'REAL NOT NULL DEFAULT 0',
    paymentMethod: "TEXT NOT NULL DEFAULT ''",
    paymentRef: "TEXT NOT NULL DEFAULT ''",
    status: "TEXT NOT NULL DEFAULT 'pending'",
    notes: "TEXT NOT NULL DEFAULT ''",
    createdAt: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
  },
  PaymentRecord: {
    id: 'TEXT NOT NULL PRIMARY KEY',
    eventId: 'TEXT',
    method: "TEXT NOT NULL DEFAULT ''",
    reference: "TEXT NOT NULL DEFAULT ''",
    amount: 'REAL NOT NULL DEFAULT 0',
    currency: "TEXT NOT NULL DEFAULT 'Bs'",
    payerName: "TEXT NOT NULL DEFAULT ''",
    payerPhone: "TEXT NOT NULL DEFAULT ''",
    bankName: "TEXT NOT NULL DEFAULT ''",
    notes: "TEXT NOT NULL DEFAULT ''",
    status: "TEXT NOT NULL DEFAULT 'UNMATCHED'",
    matchedRegistrationId: 'TEXT',
    matchedAt: 'DATETIME',
    createdAt: 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP',
    updatedAt: 'DATETIME NOT NULL',
  },
  // Pop-ups del sitio (panel admin → Pop-ups): columnas completas por si una
  // BD antigua creó la tabla con un subset (ALTER TABLE añade las faltantes).
  Popup: {
    title: 'TEXT NOT NULL',
    message: "TEXT NOT NULL DEFAULT ''",
    imageUrl: "TEXT NOT NULL DEFAULT ''",
    primaryText: "TEXT NOT NULL DEFAULT ''",
    primaryUrl: "TEXT NOT NULL DEFAULT ''",
    secondaryText: "TEXT NOT NULL DEFAULT ''",
    secondaryUrl: "TEXT NOT NULL DEFAULT ''",
    audience: "TEXT NOT NULL DEFAULT 'all'",
    active: 'BOOLEAN NOT NULL DEFAULT 0',
    startAt: 'DATETIME',
    endAt: 'DATETIME',
    // Fondo configurable del cuadro (tarjeta) del pop-up. Con DEFAULT para
    // que ALTER TABLE pueda añadirlas a bases de datos antiguas.
    bgType: "TEXT NOT NULL DEFAULT 'none'",
    bgColor: "TEXT NOT NULL DEFAULT ''",
    bgGradient: "TEXT NOT NULL DEFAULT ''",
    bgImageUrl: "TEXT NOT NULL DEFAULT ''",
    bgOverlay: 'INTEGER NOT NULL DEFAULT 50',
  },
  // Lotes de importación masiva (Excel/CSV) por evento con reversión segura.
  ImportBatch: {
    eventId: 'TEXT NOT NULL',
    filename: "TEXT NOT NULL DEFAULT ''",
    totalRows: 'INTEGER NOT NULL DEFAULT 0',
    insertedRows: 'INTEGER NOT NULL DEFAULT 0',
    skippedRows: 'INTEGER NOT NULL DEFAULT 0',
    status: "TEXT NOT NULL DEFAULT 'APPLIED'",
    notes: "TEXT NOT NULL DEFAULT ''",
    revertedAt: 'DATETIME',
    // true = lote importado con «Retener correos hasta revisión» (flujo 2 pasos)
    holdReview: 'BOOLEAN NOT NULL DEFAULT 0',
  },
};

// ── Initialization (single source of truth, runs once) ─────────────────────

let initPromise: Promise<void> | null = null;

async function initAndSeed(prisma: PrismaClient) {
  // If already initialized, skip
  if (globalForPrisma.dbSeeded) return;

  // If init is already in progress, wait for it
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      // Step 1: CREATE TABLE IF NOT EXISTS + índices (safe – no-op when exists).
      // Cada statement lleva su propio catch: un índice único que falle por
      // datos históricos sucios NO puede tumbar la inicialización completa.
      const statements = CREATE_TABLES_SQL
        .split(';')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);

      for (const sql of statements) {
        try {
          await prisma.$executeRawUnsafe(sql);
        } catch (sqlErr) {
          console.error(
            "[DB] DDL no aplicado (se continúa):",
            String(sqlErr).slice(0, 160),
            "→",
            sql.slice(0, 80)
          );
        }
      }

      // Step 2: Migrate missing columns
      for (const [table, columns] of Object.entries(EXPECTED_COLUMNS)) {
        try {
          const existing = (await prisma.$queryRawUnsafe<Array<{ name: string }>>(
            `PRAGMA table_info("${table}")`
          )) as Array<{ name: string }>;
          const existingNames = new Set(existing.map((c) => c.name));
          for (const [col, typeDef] of Object.entries(columns)) {
            if (!existingNames.has(col)) {
              try {
                await prisma.$executeRawUnsafe(
                  `ALTER TABLE "${table}" ADD COLUMN "${col}" ${typeDef}`
                );
              } catch (alterErr) {
                // SQLite ALTER TABLE limitations – continue. Pero NUNCA en
                // silencio: una columna esperada que no se pudo añadir revienta
                // las consultas de Prisma en producción ("no such column").
                console.error(
                  `[DB] ALTER TABLE "${table}" ADD COLUMN "${col}" falló (las consultas de Prisma con esa columna fallarán):`,
                  String(alterErr).slice(0, 200)
                );
              }
            }
          }
        } catch {
          // Table might not exist yet
        }
      }

      // Step 2.5: Normaliza estados históricos a la taxonomía única
      // PENDING / APPROVED / REJECTED (idempotente, coste ~0 por arranque).
      try {
        await prisma.$executeRawUnsafe(
          `UPDATE "Registration" SET "status" = 'PENDING' WHERE "status" = 'pending'`
        );
        await prisma.$executeRawUnsafe(
          `UPDATE "Registration" SET "status" = 'APPROVED' WHERE "status" IN ('confirmed', 'approved')`
        );
        await prisma.$executeRawUnsafe(
          `UPDATE "Registration" SET "status" = 'REJECTED' WHERE "status" = 'rejected'`
        );
      } catch (normErr) {
        console.error("[DB] Normalización de estados omitida:", normErr);
      }

      // Step 2.6: Normaliza los flags booleanos del maillot/jersey — una sesión
      // anterior llegó a escribir 'yes'/'no' como TEXTO y Prisma Boolean falla
      // con "Inconsistent column data". Idempotente y sin coste por arranque.
      try {
        await prisma.$executeRawUnsafe(
          `UPDATE "Event" SET "hasJerseyGuide" = CASE
             WHEN LOWER(CAST("hasJerseyGuide" AS TEXT)) IN ('yes','true','si','sí','1') THEN 1
             ELSE 0 END
           WHERE "hasJerseyGuide" IS NULL OR typeof("hasJerseyGuide") != 'integer'`
        );
        await prisma.$executeRawUnsafe(
          `UPDATE "Event" SET "includesJersey" = CASE
             WHEN LOWER(CAST("includesJersey" AS TEXT)) IN ('yes','true','si','sí','1') THEN 1
             ELSE 0 END
           WHERE "includesJersey" IS NULL OR typeof("includesJersey") != 'integer'`
        );
      } catch (normErr) {
        // La tabla o las columnas pueden no existir en una BD vieja — no bloquea
      }

      // Step 3: Seed events ONLY if the table is completely empty
      const count = await prisma.event.count();
      if (count === 0) {
        for (const event of SEED_EVENTS) {
          await prisma.event.create({
            data: {
              ...event,
              createdAt: new Date("2026-05-07T00:16:23.772Z"),
              updatedAt: new Date("2026-05-07T00:16:23.772Z"),
            },
          });
        }
      }

      // Step 3.5: Pop-up navideño de bienvenida — SOLO si la tabla Popup está
      // vacía (primera vez). El organizador lo edita/desactiva desde el panel
      // (Admin → Pop-ups); si ya existe CUALQUIER fila no se toca nada.
      try {
        const popupCount = await prisma.popup.count();
        if (popupCount === 0) {
          await prisma.popup.create({
            data: {
              title: "¡Feliz Navidad!",
              message:
                "Crea tu cuenta en Venezuela Bike and Run. Para inscribirte y participar en los eventos debes registrar tu cuenta.",
              primaryText: "Crear cuenta",
              primaryUrl: "/registrarse",
              secondaryText: "Iniciar sesión",
              secondaryUrl: "/iniciar-sesion",
              audience: "guests",
              active: true,
              startAt: new Date("2026-12-15T00:00:00.000Z"),
              endAt: new Date("2027-01-07T03:59:59.000Z"), // 6 ene 23:59 (Venezuela)
              // Fondo navideño preconfigurado (preset de popup-bg.ts) —
              // el organizador lo cambia desde el panel si quiere otro.
              bgType: "gradient",
              bgGradient: "navidad",
            },
          });
          console.log("[DB] Pop-up navideño de bienvenida creado (Admin → Pop-ups para editarlo).");
        }
      } catch (popupErr) {
        console.error("[DB] Semilla del pop-up omitida:", popupErr);
      }

      globalForPrisma.dbSeeded = true;
    } catch (err) {
      console.error("[DB] Error al inicializar:", err);
      globalForPrisma.dbSeeded = false;
      initPromise = null; // Allow retry on error
    }
  })();

  return initPromise;
}

// ── Prisma client factory (Turso → DATABASE_URL → archivo local → /tmp) ────

/**
 * Resuelve la base SQLite LOCAL del proyecto (db/custom.db) cuando existe y
 * es ESCRIBIBLE. Devuelve la URL 'file:…' lista para el adaptador libsql, o
 * null si no hay ninguna utilizable (p. ej. Vercel, FS de solo lectura).
 *
 * Orden de candidatos:
 *  1. DATABASE_URL con file: — el .env se respeta TAMBIÉN en producción
 *     (antes la rama de producción lo ignoraba y el servidor standalone
 *     terminaba escribiendo en /tmp/vzlabike.db: una copia efímera distinta
 *     por la que los cambios "desaparecían" al reiniciar el proceso).
 *  2. <cwd>/db/custom.db — el repo y `npm start` desde la raíz.
 *  3. <cwd>/.next/standalone/db/custom.db — copia que el build deja en el
 *     bundle standalone (el build ya la empaqueta expresamente).
 */
function resolveSqliteFileDb(): string | null {
  const candidates: string[] = []
  const envUrl = (process.env.DATABASE_URL || '').trim()
  if (envUrl.toLowerCase().startsWith('file:')) candidates.push(envUrl.slice(5))
  candidates.push(path.join(process.cwd(), 'db', 'custom.db'))
  candidates.push(
    path.join(process.cwd(), '.next', 'standalone', 'db', 'custom.db')
  )
  for (const file of candidates) {
    try {
      if (!file || !fs.existsSync(file)) continue
      fs.accessSync(file, fs.constants.W_OK)
      return `file:${file}`
    } catch {
      // No existe o no se puede escribir (Vercel = read-only) → siguiente
    }
  }
  return null
}

function createPrismaClient(): PrismaClient {
  const tursoUrl = process.env.TURSO_DATABASE_URL || ''
  const tursoToken = process.env.TURSO_AUTH_TOKEN || ''
  const dbUrl = process.env.DATABASE_URL || ''

  // 1. Turso remote database (PREFERRED in production)
  if (tursoUrl.startsWith('libsql://')) {
    const adapter = new PrismaLibSQL({
      url: tursoUrl,
      authToken: tursoToken || undefined,
      concurrency: 10,
    })
    return new PrismaClient({ adapter })
  }

  // 2. DATABASE_URL – libsql
  if (dbUrl.startsWith('libsql://')) {
    const adapter = new PrismaLibSQL({
      url: dbUrl,
      authToken: tursoToken || undefined,
      concurrency: 10,
    })
    return new PrismaClient({ adapter })
  }

  // 3. Base SQLite local (db/custom.db) — en dev Y en producción.
  //    El archivo persistente ES la fuente de verdad cuando existe y es
  //    escribible: TODOS los entornos comparten el mismo archivo y los
  //    cambios (edición de usuarios, inscripciones…) sobreviven a los
  //    reinicios del proceso en lugar de ir a parar a una copia efímera.
  const localFileUrl = resolveSqliteFileDb()
  if (localFileUrl) {
    const adapter = new PrismaLibSQL({
      url: localFileUrl,
      concurrency: 10,
    })
    return new PrismaClient({ adapter })
  }

  // 4. Sin BD persistente disponible (Vercel serverless, FS de solo lectura):
  //    mismo comportamiento de siempre (/tmp efímero). Para persistir en
  //    producción real, configurar DATABASE_URL=libsql://… (Turso).
  if (process.env.NODE_ENV === 'production') {
    console.warn(
      '⚠️ DATABASE: Using ephemeral /tmp/vzlabike.db — data will NOT persist across redeploys! ' +
      'Set DATABASE_URL=libsql://... (Turso) in Vercel env vars for production persistence.'
    );
    process.env.DATABASE_URL = 'file:/tmp/vzlabike.db';
  }

  // Fallback: direct PrismaClient (local dev)
  return new PrismaClient()
}

// ── Singleton ──────────────────────────────────────────────────────────────

const _prismaClient =
  globalForPrisma.prisma ??
  createPrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = _prismaClient

// Lightweight ready check — ensures DB is initialized once before first query
// No Proxy overhead on every operation
let dbReadyPromise: Promise<void> | null = null;

export async function getDb(): Promise<PrismaClient> {
  // If already seeded, return immediately (zero overhead)
  if (globalForPrisma.dbSeeded) return _prismaClient;

  // If init is already in progress, wait for it
  if (!dbReadyPromise) {
    dbReadyPromise = initAndSeed(_prismaClient);
  }
  await dbReadyPromise;
  return _prismaClient;
}

// Direct export for backward compatibility (lazy init on first use)
// This avoids the Proxy overhead while keeping the same API
export const db = new Proxy(_prismaClient, {
  get(target, prop) {
    if (prop === 'then' || prop === 'toJSON' || typeof prop === 'symbol') {
      return Reflect.get(target, prop);
    }
    const value = (target as any)[prop];
    if (typeof value !== 'function') return value;

    // In production, ensure DB is initialized before any Prisma operation
    if (process.env.NODE_ENV === 'production') {
      return function(this: any, ...args: any[]) {
        const self = this === db ? target : this;
        if (!globalForPrisma.dbSeeded) {
          if (!dbReadyPromise) {
            dbReadyPromise = initAndSeed(target);
          }
          return dbReadyPromise.then(() => value.apply(self, args));
        }
        return value.apply(self, args);
      };
    }
    return value.bind(target);
  }
});

// Auto-init in production
if (process.env.NODE_ENV === 'production') {
  dbReadyPromise = initAndSeed(_prismaClient).catch(console.error);
}
