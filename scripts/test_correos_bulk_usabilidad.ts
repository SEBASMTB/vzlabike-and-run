/**
 * Test unitario de las 2 mejoras de usabilidad del panel de inscripciones
 * (GLOBALES para todos los eventos, running y ciclismo/MTB):
 *
 * 1. PLANTILLA POR DISCIPLINA del correo de confirmación masiva
 *    (generateImportNotificationHTML + sendImportNotificationEmail):
 *    - ciclismo/MTB (cycling/mtb/ciclismo/mtb-ruta) → INSTRUCCIONES DE
 *      CRONOMETRAJE DE CICLISMO (chip RFID en la parte trasera del número de
 *      manubrio) + DEVOLUCIÓN OBLIGATORIA y PENALIZACIÓN de $50 USD.
 *    - running y valores desconocidos/vacíos → SIN sección ciclística (sin
 *      manubrio ni $50) y CON la guía clásica del chip de running
 *      (empeine/trenzas) + el paquete completo de documentos/caja cuando
 *      llega waiverUrl/reglamentoUrl/bibBoxLabel (igual que el flujo web).
 *    - siteUrl dinámico → las imágenes de las guías apuntan al MISMO dominio.
 *
 * 2. CLIENTE DE ENVÍO POR BLOQUES (sendNotificationBatchBlocks): reparte los
 *    ids en bloques de 5 hacia /api/admin/registrations/notificar-bulk,
 *    avanza el progreso por bloque, los fallos NO detienen la cola, la
 *    cancelación toma efecto entre bloques y el resumen final distingue
 *    enviados / ya-enviados / fallados.
 */
import { generateImportNotificationHTML } from "../src/lib/email";
import {
  sendNotificationBatchBlocks,
  TAM_BLOQUE_NOTIFICAR,
  type BlockBatchProgress,
} from "../src/lib/notificaciones-cliente";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log((cond ? "  OK  " : "  FAIL") + " " + name + (detail && !cond ? ` — ${detail}` : ""));
  if (!cond) failures++;
}

const SITE = "https://vzlabike-and-run.vercel.app";

const baseData = {
  firstName: "María",
  lastName: "González",
  email: "maria@test.com",
  eventTitle: "EVENTO PRUEBA VBR",
  eventDate: "2026-03-15",
  eventLocation: "Caracas",
  eventDistance: "MTB 50K",
  categoryName: "Master M 30-39",
  bibNumber: 77,
  eventSlug: "evento-prueba-vbr",
  siteUrl: SITE,
};

// ────────────────────────────────────────────────────────────────
// 1) PLANTILLA POR DISCIPLINA — CICLISMO/MTB
// ────────────────────────────────────────────────────────────────
console.log("\n== Plantilla por disciplina: CICLISMO/MTB ==");

for (const sportType of ["cycling", "mtb", "ciclismo", "mtb-ruta", "MTB"]) {
  const html = generateImportNotificationHTML({
    ...baseData,
    eventSportType: sportType,
  });
  check(
    `sportType="${sportType}" → sección cronometraje ciclismo`,
    html.includes("Instrucciones importantes de cronometraje (Ciclismo)")
  );
  check(
    `sportType="${sportType}" → chip RFID en la parte trasera del número de manubrio`,
    html.includes("parte trasera de tu número de manubrio")
  );
  check(
    `sportType="${sportType}" → imagen de la guía MTB con siteUrl dinámico`,
    html.includes(`${SITE}/chip-guia-mtb.jpg`)
  );
  check(
    `sportType="${sportType}" → devolución obligatoria (propiedad de VBR, zona de meta)`,
    html.includes("propiedad de Venezuela Bike and Run") &&
      html.includes("DEBEN ser devueltos al finalizar la competencia en la zona de meta")
  );
  check(
    `sportType="${sportType}" → penalización $50.00 USD por daño/modificación del PVC`,
    html.includes("$50.00 USD") && html.includes("modificar, cortar, picar, perforar o despegar el PVC")
  );
  check(
    `sportType="${sportType}" → el resto del correo queda intacto (dorsal, confirmado, evento)`,
    html.includes("#77") && html.includes("Ya estas CONFIRMADO") && html.includes("EVENTO PRUEBA VBR")
  );
}

// ────────────────────────────────────────────────────────────────
// 2) PLANTILLA POR DISCIPLINA — RUNNING y SIN DISCIPLINA (histórico intacto)
// ────────────────────────────────────────────────────────────────
console.log("\n== Plantilla por disciplina: RUNNING / vacío / desconocido ==");

for (const sportType of ["running", "trail", "atletismo", "triatlon", "", null, undefined, "nadar"]) {
  const html = generateImportNotificationHTML({
    ...baseData,
    eventSportType: sportType as string | null | undefined,
  });
  check(
    `sportType=${JSON.stringify(sportType)} → SIN sección ciclística`,
    !html.includes("Instrucciones importantes de cronometraje (Ciclismo)")
  );
  check(
    `sportType=${JSON.stringify(sportType)} → SIN imagen MTB y SIN penalización`,
    !html.includes("chip-guia-mtb.jpg") && !html.includes("$50.00 USD")
  );
  check(
    `sportType=${JSON.stringify(sportType)} → plantilla base intacta`,
    html.includes("Ya estas CONFIRMADO") &&
      html.includes("#77") &&
      html.includes("Tu numero de corredor") &&
      html.includes(`${SITE}/eventos/evento-prueba-vbr`)
  );
}

// Enlace de activación sigue funcionando en AMBAS disciplinas
const actC = generateImportNotificationHTML({
  ...baseData,
  eventSportType: "mtb",
  activationUrl: `${SITE}/restablecer-contrasena?token=abc`,
});
const actR = generateImportNotificationHTML({
  ...baseData,
  eventSportType: "running",
  activationUrl: `${SITE}/restablecer-contrasena?token=abc`,
});
check(
  "bloque de activación de cuenta intacto en ciclismo",
  actC.includes("Crear mi contrasena y activar mi cuenta") && actC.includes("token=abc")
);
check(
  "bloque de activación de cuenta intacto en running",
  actR.includes("Crear mi contrasena y activar mi cuenta") && actR.includes("token=abc")
);

// ────────────────────────────────────────────────────────────────
// 3) CLIENTE DE ENVÍO POR BLOQUES (fetch simulado)
// ────────────────────────────────────────────────────────────────
console.log("\n== Cliente de envío por bloques ==");

check("tamaño de bloque exportado = 5", TAM_BLOQUE_NOTIFICAR === 5);

/** Instala un fetch simulado que responde por llamada */
function instalarFetchMock(
  respuestas: Array<{ status?: number; body: unknown }>
) {
  const llamadas: Array<{ url: string; body: { ids: string[] } }> = [];
  let llamada = 0;
  (globalThis as { fetch: unknown }).fetch = (async (
    url: string,
    init?: { method?: string; body?: string }
  ) => {
    llamadas.push({ url, body: JSON.parse(init?.body || "{}") });
    const r = respuestas[Math.min(llamada, respuestas.length - 1)];
    llamada++;
    return {
      ok: (r.status ?? 200) === 200,
      status: r.status ?? 200,
      json: async () => r.body,
    } as Response;
  }) as typeof fetch;
  return { llamadas, get llamada() { return llamada; } };
}

const ids12 = Array.from({ length: 12 }, (_, i) => `id-${i + 1}`);

// Caso feliz: 12 ids → 3 bloques (5/5/2), todos enviados
{
  const mock = instalarFetchMock(
    Array.from({ length: 3 }, (_, b) => ({
      body: {
        sent: 5,
        failed: 0,
        skipped: 0,
        results: ids12.slice(b * 5, b * 5 + 5).map((id) => ({ id, ok: true, status: "ENVIADO" })),
      },
    }))
  );
  const progresos: BlockBatchProgress[] = [];
  const res = await sendNotificationBatchBlocks(ids12, {
    onProgress: (p) => progresos.push({ ...p }),
  });
  check("12 ids → 3 llamadas a /notificar-bulk", mock.llamada === 3, `fueron ${mock.llamada}`);
  check(
    "todas las llamadas usan la URL del endpoint bulk",
    mock.llamadas.every((l) => l.url === "/api/admin/registrations/notificar-bulk")
  );
  check(
    "los bloques traen 5/5/2 ids en orden",
    JSON.stringify(mock.llamadas.map((l) => l.body.ids.length)) === "[5,5,2]" &&
      mock.llamadas[0].body.ids[0] === "id-1" &&
      mock.llamadas[2].body.ids[1] === "id-12"
  );
  check("resumen: 12 enviados, 0 fallados, sin cancelación", res.sent === 12 && res.failed === 0 && !res.canceled);
  check(
    "progreso llega a 12/12 con incrementos",
    progresos.length > 0 && progresos[progresos.length - 1].done === 12 && progresos[progresos.length - 1].total === 12
  );
}

// Caso con fallos MIXTOS: fallos de una fila NO detienen el resto
{
  const mock = instalarFetchMock([
    {
      body: {
        sent: 3,
        failed: 1,
        skipped: 1,
        results: [
          { id: "id-1", ok: true, status: "ENVIADO" },
          { id: "id-2", ok: false, status: "ERROR", error: "Resend rechazó" },
          { id: "id-3", ok: true, status: "ENVIADO" },
          { id: "id-4", ok: false, status: "ENVIADO", error: "ya fue enviado antes", alreadySent: true },
          { id: "id-5", ok: true, status: "ENVIADO" },
        ],
      },
    },
    {
      body: {
        sent: 5,
        failed: 0,
        skipped: 0,
        results: ["id-6", "id-7", "id-8", "id-9", "id-10"].map((id) => ({ id, ok: true, status: "ENVIADO" })),
      },
    },
    {
      body: {
        sent: 2,
        failed: 0,
        skipped: 0,
        results: [{ id: "id-11", ok: true, status: "ENVIADO" }, { id: "id-12", ok: true, status: "ENVIADO" }],
      },
    },
  ]);
  const res = await sendNotificationBatchBlocks(ids12);
  check("bloque con fallo → el resto del lote continúa (3 llamadas)", mock.llamada === 3);
  check("resumen mixto: 10 enviados · 1 ya enviado · 1 fallado", res.sent === 10 && res.skippedAlreadySent === 1 && res.failed === 1);
  check("el error queda listado con su id y motivo", res.errors.length === 1 && res.errors[0].id === "id-2" && res.errors[0].error === "Resend rechazó");
}

// Caso bloque entero caído (HTTP 500): esas filas fallan SIN detener la cola
{
  const mock = instalarFetchMock([
    { status: 500, body: { error: "boom" } },
    { body: { sent: 5, failed: 0, skipped: 0, results: ["id-6", "id-7", "id-8", "id-9", "id-10"].map((id) => ({ id, ok: true, status: "ENVIADO" })) } },
    { body: { sent: 2, failed: 0, skipped: 0, results: [{ id: "id-11", ok: true, status: "ENVIADO" }, { id: "id-12", ok: true, status: "ENVIADO" }] } },
  ]);
  const res = await sendNotificationBatchBlocks(ids12);
  check("bloque 500 → 5 fallos y la cola continúa (3 llamadas)", mock.llamada === 3 && res.failed === 5);
  check("las filas del bloque caído quedan con su motivo", res.errors.length === 5 && res.errors.every((e) => e.error === "boom"));
  check("el resto del lote se envió (7 enviados)", res.sent === 7);
}

// Caso cancelación: tras el primer bloque NO salen más llamadas
{
  const mock = instalarFetchMock([
    { body: { sent: 5, failed: 0, skipped: 0, results: ["id-1", "id-2", "id-3", "id-4", "id-5"].map((id) => ({ id, ok: true, status: "ENVIADO" })) } },
  ]);
  let turno = 0;
  const res = await sendNotificationBatchBlocks(ids12, {
    shouldContinue: () => ++turno <= 1, // true solo para el primer bloque
  });
  check("cancelación entre bloques → solo 1 llamada", mock.llamada === 1, `fueron ${mock.llamada}`);
  check("resumen marcado como cancelado", res.canceled === true);
  check("los ya enviados antes de cancelar cuentan", res.sent === 5);
}

// ────────────────────────────────────────────────────────────────
console.log(`\n${failures === 0 ? "TODO OK" : `FALLOS: ${failures}`}`);
process.exit(failures === 0 ? 0 : 1);
