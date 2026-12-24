import { Resend } from "resend";
import { formatEventDate } from "@/lib/date-utils";
import { asuntoLabelEs } from "@/lib/contacto-asuntos";
import { esSportCiclismo } from "@/lib/reglamento";

const FROM_EMAIL = process.env.FROM_EMAIL || "venezuelabikeandrun@gmail.com";
const FROM_NAME = process.env.FROM_NAME || "Venezuela Bike and Run";
// Base pública de los enlaces del correo. Fallback: el deployment ACTIVO
// de Vercel (vzlabike-and-run.vercel.app) — vzlabikeandrun.com hoy no sirve
// la app (pantalla de verificación) y ningún enlace llegaría a su destino.
// Si se configura NEXT_PUBLIC_BASE_URL, ese valor SIEMPRE gana. Las rutas
// de aprobación además pasan el ORIGEN REAL de la petición (siteOriginFromRequest).
const SITE_URL =
  process.env.NEXT_PUBLIC_BASE_URL || "https://vzlabike-and-run.vercel.app";

interface EmailRegistrationData {
  firstName: string;
  lastName: string;
  email: string;
  eventTitle: string;
  eventDate: string;
  eventLocation: string;
  eventDistance: string;
  category: string;
  paymentMethod: string;
  // Banco EMISOR del Pago Móvil (opcional — solo se muestra si viene)
  paymentBank?: string;
  // Montos congelados al inscribirse (tasa BCV) — opcionales: si faltan no
  // se muestra la fila (degradación elegante)
  distanceLabel?: string;
  totalAmount?: number;
  currency?: string;   // 'USD' | 'EUR'
  bcvRate?: number;
  totalAmountBs?: number;
  // CONTEXTO DUPLA (opcional): cuando la inscripción es en dupla, cada correo
  // muestra el MONTO INDIVIDUAL del integrante y aclara el total real pagado
  // por la dupla (suma de las 2 filas congeladas — no 2× un solo monto).
  duplaContext?: {
    totalDupla: number;
    totalDuplaBs: number;
    currency?: string;
  };
  // Opción de kit/maillot elegida por ESTE integrante (afecta su monto
  // individual: «Con maillot (talla M, +$7.00…)» / «Sin maillot»)
  kitNote?: string;
}

/** Etiqueta de la divisa para correos (USD default, EUR, COP) */
function currencySymbol(currency?: string): string {
  const c = String(currency || "").toUpperCase();
  return c === "EUR" ? "EUR" : c === "COP" ? "COP" : "USD";
}

/**
 * UN CORREO = UNA INSCRIPCIÓN REAL — la «Modalidad» del correo es la de ESA
 * inscripción, nunca la lista completa del evento.
 *
 * El campo Event.distance es el TEXTO LIBRE del organizador y a veces trae
 * TODAS las modalidades juntas («6K, 10K, 21K»). Ese texto SOLO puede usarse
 * como respaldo cuando describe UNA sola modalidad; si es una lista, el
 * correo la mostraría como si el atleta estuviera inscrito en todas → se
 * devuelve null y la plantilla OMITE la línea «Modalidad».
 *
 * Reglas (deterministas, sin lanzar):
 *  - vacío → null
 *  - separadores de lista (coma, punto y coma, barra, «y», «&», «+») → null
 *  - 2+ tokens de distancia DISTINTOS (10K 21K, 6K/10K, 6 y 10 km) → null
 *  - un solo valor («10K», «10K Virtual», «Distancia Olímpica») → tal cual
 */
export function distanciaUnicaDeEvento(
  eventDistance?: string | null
): string | null {
  const raw = String(eventDistance ?? "").trim();
  if (!raw) return null;
  // Separadores clásicos de lista de modalidades
  if (/[,;/·•|]| y | e |&|\+/.test(raw.toLowerCase())) return null;
  // Tokens numéricos de distancia: si hay 2+ DISTINTOS es una lista
  // («10K 21K», «6 k y 12 km», «10, 21» ya cayó por la coma; esto cubre
  // «10K 21K» con espacio o «6K-10K» con guion como separador suelto).
  const tokens = raw.match(/\d+(?:[.,]\d+)?\s*(?:km|k|m)?/gi) || [];
  const distintas = new Set(
    tokens.map((t) => t.toLowerCase().replace(/\s+/g, "").replace(/km?s?$/, "k"))
  );
  if (distintas.size > 1) return null;
  return raw;
}

// Exportado SOLO para pruebas unitarias (test-correos-dupla): el HTML del
// recibo individual debe verificarse con contexto dupla y kit.
export function generatePreRegistrationHTML(data: EmailRegistrationData): string {
  const formattedDate = formatEventDate(data.eventDate, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const paymentLabels: Record<string, string> = {
    binance: "Binance (USDT)",
    zelle: "Zelle",
    pago_movil: "Pago Movil",
    transferencia: "Transferencia Bancaria",
    efectivo: "Efectivo",
    cashea: "Cashea (cuotas)",
  };

  const paymentLabel = paymentLabels[data.paymentMethod] || data.paymentMethod;

  // Fila de montos (divisa + Bolívares a tasa BCV congelada) — solo si hay datos
  const cur = currencySymbol(data.currency);
  const fmtBs = (n: number) =>
    n.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const amountRow =
    typeof data.totalAmount === "number" && data.totalAmount > 0
      ? `<tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">MONTO DE INSCRIPCION</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${cur === "EUR" ? "€" : "$"}${data.totalAmount.toFixed(2)} ${cur}</span>
                          ${typeof data.totalAmountBs === "number" && data.totalAmountBs > 0 ? `<br><span style="color: #333333; font-size: 14px; font-weight: 600;">Bs. ${fmtBs(data.totalAmountBs)}</span>` : ""}
                          ${typeof data.bcvRate === "number" && data.bcvRate > 0 ? `<br><span style="color: #888888; font-size: 12px;">Tasa BCV aplicada: Bs. ${fmtBs(data.bcvRate)} / ${cur}</span>` : ""}
                        </td>
                      </tr>`
      : "";

  // Fila de kit/maillot (opción elegida por ESTE integrante — lo que puede
  // diferenciar su monto del de su compañero de dupla)
  const kitRow = data.kitNote
    ? `<tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">OPCIÓN DE KIT</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.kitNote}</span>
                        </td>
                      </tr>`
    : "";

  // Caja de contexto DUPLA: este recibo es individual + total real de la dupla
  const duplaBox = (() => {
    if (!data.duplaContext) return "";
    const curD = currencySymbol(data.duplaContext.currency || data.currency);
    const simboloD = curD === "EUR" ? "€" : "$";
    const bsD =
      typeof data.duplaContext.totalDuplaBs === "number" &&
      data.duplaContext.totalDuplaBs > 0
        ? ` (Bs. ${fmtBs(data.duplaContext.totalDuplaBs)})`
        : "";
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #eef2ff; border: 1px solid #c7d2fe; border-radius: 8px; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <p style="margin: 0; color: #3730a3; font-size: 14px; line-height: 1.6;">
                      <strong>Este recibo corresponde a tu inscripción individual dentro de la dupla.</strong><br>
                      Total pagado por la dupla: <strong>${simboloD}${data.duplaContext.totalDupla.toFixed(2)} ${curD}</strong>${bsD}.
                    </p>
                  </td>
                </tr>
              </table>`;
  })();

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- MODOS CLAROS: los clientes de correo (Gmail/Outlook/Apple en modo
       oscuro) invertian la tarjeta blanca dejando el texto oscuro ilegible.
       "only light" desactiva esa inversion para TODO el correo. -->
  <meta name="color-scheme" content="only light">
  <meta name="supported-color-schemes" content="only light">
  <style>
    :root { color-scheme: only light; supported-color-schemes: only light; }
    body { background-color: #f5f5f5 !important; color: #333333; }
  </style>
  <title>Pre-Registro Confirmado - ${data.eventTitle}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f5f5; font-family: Arial, Helvetica, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">

          <!-- Header Banner -->
          <tr>
            <td style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%); padding: 30px 40px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: bold;">
                VzlaBike and Run
              </h1>
              <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.7); font-size: 14px;">
                Confirmacion de Pre-Registro
              </p>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 40px;">
              <p style="margin: 0 0 20px 0; font-size: 16px; color: #333333;">
                Hola <strong>${data.firstName} ${data.lastName}</strong>,
              </p>
              <p style="margin: 0 0 24px 0; font-size: 16px; color: #555555; line-height: 1.6;">
                Hemos recibido tu pre-registro con exito para el siguiente evento:
              </p>

              <!-- Event Card -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 20px;">
                    <h2 style="margin: 0 0 16px 0; font-size: 20px; color: #1a1a2e;">
                      ${data.eventTitle}
                    </h2>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">FECHA</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${formattedDate}</span>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">UBICACION</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.eventLocation}</span>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">DISTANCIA</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.eventDistance}</span>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">CATEGORIA</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.category}</span>
                        </td>
                      </tr>
                      ${amountRow}
                      ${kitRow}
                      <tr>
                        <td style="padding: 8px 0;">
                          <span style="color: #888888; font-size: 13px;">METODO DE PAGO</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${paymentLabel}</span>
                        </td>
                      </tr>
                      ${data.paymentBank ? `<tr>
                        <td style="padding: 8px 0;">
                          <span style="color: #888888; font-size: 13px;">BANCO EMISOR</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.paymentBank}</span>
                        </td>
                      </tr>` : ""}
                    </table>
                  </td>
                </tr>
              </table>

              ${duplaBox}

              <!-- Important Notice -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #fffbeb; border-radius: 8px; border: 1px solid #fbbf24; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <p style="margin: 0; color: #92400e; font-size: 14px; line-height: 1.5;">
                      <strong>Aviso Importante:</strong> En un lapso de 24 a 48 horas recibiras la confirmacion definitiva de tu inscripcion al evento. Si tienes alguna duda, puedes contactarnos a traves de nuestro WhatsApp.
                    </p>
                  </td>
                </tr>
              </table>

              <p style="margin: 0 0 8px 0; font-size: 14px; color: #777777; line-height: 1.6;">
                Asegurate de haber completado tu metodo de pago correspondiente para garantizar tu cupo en el evento.
              </p>
              <p style="margin: 0 0 24px 0; font-size: 14px; color: #777777; line-height: 1.6;">
                Te esperamos en la linea de partida. Mucha suerte!
              </p>

              <!-- WhatsApp Button -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 24px;">
                <tr>
                  <td align="center">
                    <a href="https://wa.me/584120162685" style="display: inline-block; background-color: #25d366; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 600; font-size: 14px;">
                      Contactanos por WhatsApp
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f8fafc; padding: 24px 40px; border-top: 1px solid #e2e8f0; text-align: center;">
              <p style="margin: 0 0 4px 0; font-size: 14px; color: #333333; font-weight: 600;">
                VzlaBike and Run
              </p>
              <p style="margin: 0 0 4px 0; font-size: 12px; color: #999999;">
                ${FROM_EMAIL}
              </p>
              <p style="margin: 0; font-size: 12px; color: #bbb;">
                <a href="${SITE_URL}" style="color: #0f3460; text-decoration: none;">${SITE_URL}</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ============================================================
// REINTENTOS TOLERANTES PARA RESEND (rate-limit / fallos transitorios)
// Los envíos NO pueden romper el flujo de inscripción y SÍ deben resistir
// un 429 puntual o un fallo de red: se reintenta SOLO ante errores
// transitorios con espera exponencial; los errores permanentes (API key
// inválida, dirección rechazada, validación, cuota) NO se reintentan.
// ============================================================

type ResendErrorShape = {
  name?: string;
  message?: string;
  statusCode?: number | null;
};
type ResendSendOutcome = { error: ResendErrorShape | null };

/** ¿El error es transitorio (merece reintento)? 429/5xx/red SÍ; validación, API key o cuota NO. */
function esErrorTransitorioResend(
  err?: ResendErrorShape | null,
  thrown?: unknown
): boolean {
  const partes = [
    err?.name || "",
    err?.message || "",
    err?.statusCode != null ? String(err.statusCode) : "",
    thrown
      ? String((thrown as { message?: string; code?: string })?.message || thrown)
      : "",
    thrown ? String((thrown as { code?: string })?.code || "") : "",
  ]
    .join(" ")
    .toLowerCase();
  return /rate.?limit|too many requests|\b429\b|internal_server_error|application_error|\b500\b|\b502\b|\b503\b|\b504\b|bad gateway|service unavailable|gateway timeout|fetch failed|failed to fetch|network|econnreset|etimedout|eai_again|econnrefused|ehostunreach|socket hang up|timeout/.test(
    partes
  );
}

const ESPERA_REINTENTO_MS = [1000, 3000, 7000];

/**
 * Ejecuta un envío a Resend con reintentos ante errores TRANSITORIOS
 * (rate limit 429, sobrecarga 5xx, fallo de red puntual). Devuelve el error
 * final — null si el envío salió bien. JAMÁS lanza.
 * Exportado SOLO para pruebas unitarias (test-correos-dupla).
 */
export async function enviarConReintentosResend(
  etiqueta: string,
  intentar: () => Promise<ResendSendOutcome>,
  intentosMax = 3
): Promise<ResendErrorShape | null> {
  for (let intento = 1; intento <= intentosMax; intento++) {
    let resultado: ResendSendOutcome;
    try {
      resultado = await intentar();
    } catch (thrown) {
      // Excepción de red SIN respuesta del proveedor
      const transitorio = esErrorTransitorioResend(null, thrown);
      console.error(
        `[email] ${etiqueta}: intento ${intento}/${intentosMax} falló${transitorio ? " (transitorio — se reintenta)" : ""}:`,
        String((thrown as { message?: string })?.message || thrown).slice(
          0,
          180
        )
      );
      if (!transitorio || intento === intentosMax) {
        return { name: "network_error", message: String(thrown).slice(0, 200) };
      }
      await new Promise((r) =>
        setTimeout(
          r,
          ESPERA_REINTENTO_MS[Math.min(intento - 1, ESPERA_REINTENTO_MS.length - 1)]
        )
      );
      continue;
    }
    if (!resultado.error) return null; // éxito
    const transitorio = esErrorTransitorioResend(resultado.error);
    console.error(
      `[email] ${etiqueta}: intento ${intento}/${intentosMax} rechazado${transitorio ? " (transitorio — se reintenta)" : ""}: ${resultado.error.name || "error"} ${String(resultado.error.message || "").slice(0, 140)}${resultado.error.statusCode != null ? ` (HTTP ${resultado.error.statusCode})` : ""}`
    );
    if (!transitorio || intento === intentosMax) return resultado.error;
    await new Promise((r) =>
      setTimeout(
        r,
        ESPERA_REINTENTO_MS[Math.min(intento - 1, ESPERA_REINTENTO_MS.length - 1)]
      )
    );
  }
  return null;
}

export async function sendPreRegistrationEmail(data: EmailRegistrationData): Promise<boolean> {
  try {
    if (!process.env.RESEND_API_KEY) {
      console.log("Email: RESEND_API_KEY no configurada, saltando envio de correo");
      return false;
    }

    const resend = new Resend(process.env.RESEND_API_KEY);
    const error = await enviarConReintentosResend(
      `pre-registro → ${data.email}`,
      () =>
        resend.emails.send({
          from: `${FROM_NAME} <${FROM_EMAIL}>`,
          to: [data.email],
          subject: `Pre-Registro Confirmado - ${data.eventTitle}`,
          html: generatePreRegistrationHTML(data),
        }) as unknown as Promise<ResendSendOutcome>
    );
    if (error) {
      console.error(`Resend rechazó el pre-registro a ${data.email}:`, error);
      return false;
    }

    console.log(`Email de pre-registro enviado a ${data.email} para ${data.eventTitle}`);
    return true;
  } catch (error) {
    console.error("Error enviando email de pre-registro:", error);
    return false;
  }
}

// ============================================================
// CORREO DE INSCRIPCIÓN APROBADA (dorsal + caja de retiro)
// ============================================================

interface ApprovalEmailData {
  firstName: string;
  lastName: string;
  email: string;
  eventTitle: string;
  eventDate?: string | null;
  eventLocation?: string | null;
  eventDistance?: string | null;
  categoryName?: string | null;
  bibNumber: number | null;
  bibBoxLabel?: string | null;
  eventSlug?: string | null;
  // Disciplina del evento (Event.sportType: "cycling", "running", …):
  // cycling → el correo muestra las INSTRUCCIONES DE CRONOMETRAJE DE
  // CICLISMO/MTB (chip RFID en la parte trasera del número de manubrio +
  // DEVOLUCIÓN OBLIGATORIA y PENALIZACIÓN de $50 USD por daño o
  // modificación del PVC); cualquier otro valor → guía clásica de running
  // (chip vertical en el empeine, amarrado con las trenzas).
  eventSportType?: string | null;
  // Enlaces automáticos del paquete de aprobación:
  // - waiverUrl: liberación de responsabilidad YA RELLENADA (datos del
  //   atleta/dupla, evento y fecha) lista para descargar e imprimir.
  // - reglamentoUrl: reglas/reglamento del evento en su página pública.
  waiverUrl?: string | null;
  reglamentoUrl?: string | null;
  // Origen PÚBLICO REAL desde el que el organizador aprobó (siteOriginFromRequest):
  // el «Ver detalles del evento» y el footer apuntan al mismo dominio que sirvió
  // la aprobación; si no viene, se usa SITE_URL (fallback del deployment).
  siteUrl?: string | null;
}

/**
 * Bloque de la guía del chip para CICLISMO/MTB (marcado HTML): instrucciones
 * de cronometraje (chip RFID en la parte trasera del número de manubrio) +
 * DEVOLUCIÓN OBLIGATORIA y PENALIZACIÓN de $50 USD por daño o modificación
 * del PVC. Único punto de verdad compartido por el correo de APROBACIÓN
 * (generateApprovalHTML) y el de CONFIRMACIÓN MASIVA
 * (generateImportNotificationHTML) — el marcado del correo de aprobación es
 * byte-idéntico al histórico.
 */
function chipGuiaCiclismoHTML(siteUrl: string): string {
  return `
              <!-- Instrucciones de CRONOMETRAJE (CICLISMO/MTB): chip RFID en el manubrio -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #fef2f2; border-radius: 8px; border: 1px solid #fecaca; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 18px 20px;">
                    <p style="margin: 0 0 10px 0; color: #b91c1c; font-size: 13px; text-transform: uppercase; letter-spacing: 1px; font-weight: bold; text-align: center;">
                      Instrucciones importantes de cronometraje (Ciclismo)
                    </p>
                    <p style="margin: 0 0 12px 0; color: #555555; font-size: 14px; line-height: 1.6;">
                      Tu tiempo en carrera se registra mediante el chip electrónico RFID integrado en la <strong>parte trasera de tu número de manubrio</strong>. Para asegurar que tu tiempo se lea correctamente en salida, puntos de control y meta, sigue estrictamente estas indicaciones:
                    </p>
                    <p style="margin: 0 0 10px 0; color: #333333; font-size: 14px; line-height: 1.6;">
                      <strong>1. Ubicación correcta:</strong> coloca el número plano en la parte delantera del manubrio/volante, mirando completamente hacia el frente, y sujétalo firmemente con amarras plásticas (tirrajes) utilizando los orificios superiores e inferiores.
                    </p>
                    <p style="margin: 0 0 10px 0; color: #333333; font-size: 14px; line-height: 1.6;">
                      <strong>2. ¡Cuida tu chip! (el chip va en la parte trasera):</strong> NUNCA dobles, enrolles ni arrugues el número (doblarlo rompe la antena interna del chip); NUNCA perfores el área del chip ni lo recortes o piques con tijeras; NUNCA lo retires del número: el chip debe permanecer adherido tal como se te entrega. Asegúrate de que los cables de freno o cambios queden por detrás del número, NUNCA tapándolo por el frente.
                    </p>
                    <p style="margin: 0 0 14px 0; color: #333333; font-size: 14px; line-height: 1.6;">
                      <strong>3. Comprobación:</strong> el número debe quedar totalmente visible, plano y mirando hacia adelante. Si no se coloca correctamente, el sistema de cronometraje electrónico podría no registrar tu tiempo.
                    </p>
                    <img
                      src="${siteUrl}/chip-guia-mtb.jpg"
                      alt="Guía oficial: cómo colocar tu chip y número en el manubrio"
                      width="400"
                      style="width: 100%; max-width: 400px; height: auto; border-radius: 8px; border: 1px solid #e5e7eb; display: block; margin: 0 auto;"
                    />
                    <p style="margin: 10px 0 0 0; color: #888888; font-size: 12px; line-height: 1.5; text-align: center;">
                      Guía oficial: 1) pasa los tirrajes por los agujeros del número, 2) colócalo plano al frente del manubrio, 3) amarra firme y centrado. El chip va en la parte trasera del número.
                    </p>
                  </td>
                </tr>
              </table>
              <!-- DEVOLUCIÓN OBLIGATORIA Y PENALIZACIÓN ($50 USD) -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #fef2f2; border-radius: 8px; border: 2px solid #dc2626; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <p style="margin: 0 0 10px 0; color: #b91c1c; font-size: 14px; font-weight: bold;">
                      ⚠️ Devolución obligatoria y penalización ($50 USD)
                    </p>
                    <p style="margin: 0 0 8px 0; color: #555555; font-size: 14px; line-height: 1.6;">
                      Todos los chips de cronometraje son <strong>propiedad de Venezuela Bike and Run</strong> y <strong>DEBEN ser devueltos al finalizar la competencia en la zona de meta</strong>.
                    </p>
                    <p style="margin: 0 0 8px 0; color: #555555; font-size: 14px; line-height: 1.6;">
                      Está estrictamente prohibido <strong>modificar, cortar, picar, perforar o despegar el PVC</strong> que se entrega con el chip.
                    </p>
                    <p style="margin: 0; color: #555555; font-size: 14px; line-height: 1.6;">
                      En caso de <strong>extravío, daño, corte o modificación del PVC o del chip</strong>, el participante deberá pagar el monto de <strong style="color: #b91c1c;">$50.00 USD</strong> por concepto de reposición.
                    </p>
                  </td>
                </tr>
              </table>`;
}

/**
 * Bloque de la guía del chip para RUNNING (marcado HTML): instrucciones de
 * cronometraje (chip vertical en el empeine, amarrado con las trenzas).
 * COMPARTIDO byte-idéntico por el correo de aprobación (flujo web/app) y el
 * de confirmación masiva (importaciones) — un atleta importado recibe
 * EXACTAMENTE la misma guía que uno aprobado desde el panel.
 */
function chipGuiaRunningHTML(siteUrl: string): string {
  return `
              <!-- Guía visual del CHIP (cómo colocarlo correctamente) -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #fef2f2; border-radius: 8px; border: 1px solid #fecaca; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 18px 20px; text-align: center;">
                    <p style="margin: 0 0 6px 0; color: #b91c1c; font-size: 13px; text-transform: uppercase; letter-spacing: 1px; font-weight: bold;">
                      Cómo colocar tu chip
                    </p>
                    <p style="margin: 0 0 12px 0; color: #555555; font-size: 14px; line-height: 1.6;">
                      El chip de cronometraje va <strong>vertical sobre el empeine del zapato, amarrado con las trenzas</strong>. No lo dobles y no lo perfores: así se registra tu tiempo. Te retiramos el chip en la meta.
                    </p>
                    <img
                      src="${siteUrl}/chip-guia.jpg"
                      alt="Guia visual: como colocar tu chip de cronometraje"
                      width="400"
                      style="width: 100%; max-width: 400px; height: auto; border-radius: 8px; border: 1px solid #e5e7eb; display: block; margin: 0 auto;"
                    />
                    <p style="margin: 10px 0 0 0; color: #888888; font-size: 12px; line-height: 1.5;">
                      Guía rápida: 1) pasa las trenzas por los agujeros del chip, 2) colócalo en vertical sobre el empeine, 3) amarra firme y centrado. No lo pongas horizontal, no lo dejes suelto y no lo dobles ni perfores.
                    </p>
                  </td>
                </tr>
              </table>`;
}

/**
 * Bloque «Documentos listos para descargar e imprimir» (marcado HTML):
 * liberación de responsabilidad YA RELLENADA + reglamento del evento — el
 * MISMO paquete del correo de aprobación, también en la confirmación masiva
 * de importaciones.
 */
function documentosDescargaHTML(waiverUrl: string, reglamentoUrl: string): string {
  return `
              <!-- Paquete de aprobación: liberación rellenada + reglamento -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #eff6ff; border-radius: 8px; border: 1px solid #bfdbfe; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 18px 20px;">
                    <p style="margin: 0 0 6px 0; color: #1e40af; font-size: 13px; text-transform: uppercase; letter-spacing: 1px; font-weight: bold;">
                      Documentos listos para descargar e imprimir
                    </p>
                    <p style="margin: 0 0 14px 0; color: #555555; font-size: 14px; line-height: 1.6;">
                      Tu liberación de responsabilidad ya viene rellenada con tus datos, el evento y la fecha. Descárgala, imprímela y fírmala para presentarla el día del evento junto con el reglamento.
                    </p>
                    <table role="presentation" cellpadding="0" cellspacing="0" align="center">
                      <tr>
                        <td style="padding: 0 6px;">
                          <a href="${waiverUrl}" style="display: inline-block; background-color: #0f3460; color: #ffffff; text-decoration: none; padding: 12px 22px; border-radius: 8px; font-weight: 600; font-size: 14px;">
                            Descargar Liberación de Responsabilidad (PDF)
                          </a>
                        </td>
                        <td style="padding: 0 6px;">
                          <a href="${reglamentoUrl}" style="display: inline-block; background-color: #ffffff; color: #0f3460; text-decoration: none; padding: 12px 22px; border-radius: 8px; font-weight: 600; font-size: 14px; border: 2px solid #93c5fd;">
                            Descargar Reglamento (PDF)
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>`;
}

export function generateApprovalHTML(data: ApprovalEmailData): string {
  // Exportado para pruebas unitarias (test_email_siteurl): el HTML que
  // recibirá el atleta debe verificar sus enlaces con y sin siteUrl dinámico.
  const formattedDate = data.eventDate
    ? formatEventDate(data.eventDate, {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "";
  const siteUrl = (data.siteUrl || SITE_URL).replace(/\/+$/, "");
  // Slug encodeURIComponent: slugs con espacio (ej. «…de-san sebastian»)
  // romperían el href del correo — el cliente que corta la URL en el espacio.
  const eventUrl = `${siteUrl}${data.eventSlug ? `/eventos/${encodeURIComponent(data.eventSlug)}` : "/eventos"}`;

  // Disciplina del evento: cycling/MTB → guía oficial de CRONOMETRAJE en
  // ciclismo (chip RFID en la parte trasera del número de manubrio + cláusula
  // de devolución obligatoria y penalización de $50 USD por daño o
  // modificación del PVC). Resto → guía clásica de running (empeine/trenzas).
  const esCiclismo = esSportCiclismo(data.eventSportType);

  // Bloque de la guía del chip (marcado HTML) según la disciplina del evento.
  // MISMO marcado byte-idéntico (extraído a chipGuiaCiclismoHTML y
  // chipGuiaRunningHTML, compartido con el correo de confirmación masiva).
  const chipGuia = esCiclismo
    ? chipGuiaCiclismoHTML(siteUrl)
    : chipGuiaRunningHTML(siteUrl);

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- MODOS CLAROS: los clientes de correo (Gmail/Outlook/Apple en modo
       oscuro) invertian la tarjeta blanca dejando el texto oscuro ilegible.
       "only light" desactiva esa inversion para TODO el correo. -->
  <meta name="color-scheme" content="only light">
  <meta name="supported-color-schemes" content="only light">
  <style>
    :root { color-scheme: only light; supported-color-schemes: only light; }
    body { background-color: #f5f5f5 !important; color: #333333; }
  </style>
  <title>Inscripcion Aprobada - ${data.eventTitle}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f5f5; font-family: Arial, Helvetica, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">

          <!-- Header Banner -->
          <tr>
            <td style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%); padding: 30px 40px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: bold;">
                VzlaBike and Run
              </h1>
              <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.7); font-size: 14px;">
                Inscripcion Aprobada
              </p>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 40px;">
              <p style="margin: 0 0 8px 0; font-size: 16px; color: #333333;">
                Hola <strong>${data.firstName} ${data.lastName}</strong>,
              </p>
              <p style="margin: 0 0 24px 0; font-size: 16px; color: #16a34a; font-weight: bold;">
                Tu pago fue aprobado. Ya estas inscrito en el evento.
              </p>

              <!-- Dorsal Destacado -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background: linear-gradient(135deg, #0f3460 0%, #16213e 100%); border-radius: 12px; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 28px 20px; text-align: center;">
                    <p style="margin: 0; color: rgba(255,255,255,0.75); font-size: 13px; text-transform: uppercase; letter-spacing: 1px;">Tu numero de corredor</p>
                    <p style="margin: 8px 0 0 0; color: #ffffff; font-size: 52px; font-weight: bold; line-height: 1;">${
                      data.bibNumber != null ? `#${data.bibNumber}` : "En asignacion"
                    }</p>
                    ${
                      data.bibBoxLabel
                        ? `<p style="margin: 12px 0 0 0; color: #fbbf24; font-size: 16px; font-weight: 600;">Caja de retiro del kit: ${data.bibBoxLabel}</p>`
                        : ""
                    }
                  </td>
                </tr>
              </table>

              <!-- Event Card -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 20px;">
                    <h2 style="margin: 0 0 16px 0; font-size: 20px; color: #1a1a2e;">
                      ${data.eventTitle}
                    </h2>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      ${
                        formattedDate
                          ? `<tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">FECHA</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${formattedDate}</span>
                        </td>
                      </tr>`
                          : ""
                      }
                      ${
                        data.eventLocation
                          ? `<tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">LUGAR</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.eventLocation}</span>
                        </td>
                      </tr>`
                          : ""
                      }
                      ${
                        data.eventDistance
                          ? `<tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">DISTANCIA</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.eventDistance}</span>
                        </td>
                      </tr>`
                          : ""
                      }
                      ${
                        data.categoryName
                          ? `<tr>
                        <td style="padding: 8px 0;">
                          <span style="color: #888888; font-size: 13px;">CATEGORIA</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.categoryName}</span>
                        </td>
                      </tr>`
                          : ""
                      }
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Important Notice -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #fffbeb; border-radius: 8px; border: 1px solid #fbbf24; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <p style="margin: 0; color: #92400e; font-size: 14px; line-height: 1.5;">
                      <strong>El dia del evento:</strong> presenta este correo o tu cedula en la caja de retiro${data.bibBoxLabel ? ` (${data.bibBoxLabel})` : ""} para recibir tu kit: franela, numero de corredor y chip de cronometraje.
                    </p>
                  </td>
                </tr>
              </table>

              <!-- Guía del chip según la disciplina (ciclismo/MTB o running) -->
              ${chipGuia}

              <!-- Paquete de aprobación: liberación rellenada + reglamento -->
              ${
                data.waiverUrl || data.reglamentoUrl
                  ? `
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #eff6ff; border-radius: 8px; border: 1px solid #bfdbfe; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 18px 20px;">
                    <p style="margin: 0 0 6px 0; color: #1e40af; font-size: 13px; text-transform: uppercase; letter-spacing: 1px; font-weight: bold;">
                      Documentos listos para descargar e imprimir
                    </p>
                    <p style="margin: 0 0 14px 0; color: #555555; font-size: 14px; line-height: 1.6;">
                      Tu liberación de responsabilidad ya viene rellenada con tus datos, el evento y la fecha. Descárgala, imprímela y fírmala para presentarla el día del evento junto con el reglamento.
                    </p>
                    <table role="presentation" cellpadding="0" cellspacing="0" align="center">
                      <tr>
                        ${
                          data.waiverUrl
                            ? `<td style="padding: 0 6px;">
                          <a href="${data.waiverUrl}" style="display: inline-block; background-color: #0f3460; color: #ffffff; text-decoration: none; padding: 12px 22px; border-radius: 8px; font-weight: 600; font-size: 14px;">
                            Descargar Liberación de Responsabilidad (PDF)
                          </a>
                        </td>`
                            : ""
                        }
                        ${
                          data.reglamentoUrl
                            ? `<td style="padding: 0 6px;">
                          <a href="${data.reglamentoUrl}" style="display: inline-block; background-color: #ffffff; color: #0f3460; text-decoration: none; padding: 12px 22px; border-radius: 8px; font-weight: 600; font-size: 14px; border: 2px solid #93c5fd;">
                            Descargar Reglamento (PDF)
                          </a>
                        </td>`
                            : ""
                        }
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>`
                  : ""
              }

              <!-- CTA Button -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 24px;">
                <tr>
                  <td align="center">
                    <a href="${eventUrl}" style="display: inline-block; background-color: #0f3460; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 600; font-size: 14px;">
                      Ver detalles del evento
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin: 0; font-size: 14px; color: #777777; line-height: 1.6;">
                Te esperamos en la linea de partida. Mucha suerte!
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f8fafc; padding: 24px 40px; border-top: 1px solid #e2e8f0; text-align: center;">
              <p style="margin: 0 0 4px 0; font-size: 14px; color: #333333; font-weight: 600;">
                VzlaBike and Run
              </p>
              <p style="margin: 0 0 4px 0; font-size: 12px; color: #999999;">
                ${FROM_EMAIL}
              </p>
              <p style="margin: 0; font-size: 12px; color: #bbb;">
                <a href="${siteUrl}" style="color: #0f3460; text-decoration: none;">${siteUrl}</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Correo de INSCRIPCIÓN APROBADA: dorsal, categoría, caja de retiro y datos
 * del evento. No lanza excepciones — devuelve {sent:false, error} si no hay
 * API key o el envío falla, para que la aprobación nunca se bloquee.
 */
export async function sendApprovalEmail(
  data: ApprovalEmailData
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  try {
    if (!data.email || !data.email.includes("@")) {
      return { sent: false, skipped: true, error: "El corredor no tiene correo registrado" };
    }
    if (!process.env.RESEND_API_KEY) {
      console.log(
        `Email: RESEND_API_KEY no configurada — aprobación de ${data.firstName} ${data.lastName} (${data.email}) no notificada por correo`
      );
      return { sent: false, skipped: true, error: "RESEND_API_KEY no configurada" };
    }

    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: `${FROM_NAME} <${FROM_EMAIL}>`,
      to: [data.email],
      subject: `Inscripcion aprobada${data.bibNumber != null ? ` — Dorsal #${data.bibNumber}` : ""} — ${data.eventTitle}`,
      html: generateApprovalHTML(data),
    });
    if (error) {
      console.error(`Resend rechazó la aprobación a ${data.email}:`, error);
      return { sent: false, error: `${error.name || "error"}: ${error.message}`.slice(0, 200) };
    }

    console.log(`Email de aprobación enviado a ${data.email} (dorsal ${data.bibNumber ?? "n/d"})`);
    return { sent: true };
  } catch (error) {
    console.error("Error enviando email de aprobación:", error);
    return { sent: false, error: String(error).slice(0, 200) };
  }
}

// ============================================================
// CORREO DE INSCRIPCIÓN RECHAZADA (motivo + cómo corregir)
// ============================================================

interface RejectionEmailData {
  firstName: string;
  lastName: string;
  email: string;
  eventTitle: string;
  eventDate?: string | null;
  eventLocation?: string | null;
  eventDistance?: string | null;
  categoryName?: string | null;
  rejectReason: string;
  eventSlug?: string | null;
}

function generateRejectionHTML(data: RejectionEmailData): string {
  const formattedDate = data.eventDate
    ? formatEventDate(data.eventDate, {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "";
  const eventUrl = `${SITE_URL}${data.eventSlug ? `/eventos/${encodeURIComponent(data.eventSlug)}` : "/eventos"}`;
  // Escape básico para que el motivo escrito por el organizador no rompa el HTML
  const reason = String(data.rejectReason || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- MODOS CLAROS: los clientes de correo (Gmail/Outlook/Apple en modo
       oscuro) invertian la tarjeta blanca dejando el texto oscuro ilegible.
       "only light" desactiva esa inversion para TODO el correo. -->
  <meta name="color-scheme" content="only light">
  <meta name="supported-color-schemes" content="only light">
  <style>
    :root { color-scheme: only light; supported-color-schemes: only light; }
    body { background-color: #f5f5f5 !important; color: #333333; }
  </style>
  <title>Inscripcion Rechazada - ${data.eventTitle}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f5f5; font-family: Arial, Helvetica, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">

          <!-- Header Banner -->
          <tr>
            <td style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%); padding: 30px 40px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: bold;">
                VzlaBike and Run
              </h1>
              <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.7); font-size: 14px;">
                Inscripcion Rechazada
              </p>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 40px;">
              <p style="margin: 0 0 8px 0; font-size: 16px; color: #333333;">
                Hola <strong>${data.firstName} ${data.lastName}</strong>,
              </p>
              <p style="margin: 0 0 24px 0; font-size: 16px; color: #555555; line-height: 1.6;">
                Revisamos tu inscripcion para el evento <strong>${data.eventTitle}</strong> y en esta
                ocasion <strong style="color: #dc2626;">no pudimos aprobar tu pago</strong>. Tu inscripcion
                sigue en nuestro sistema: corrige lo indicado y vuelve a reportar tu pago para participar.
              </p>

              <!-- Motivo del rechazo -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #fef2f2; border-radius: 8px; border: 1px solid #fecaca; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 18px 20px;">
                    <p style="margin: 0 0 6px 0; color: #991b1b; font-size: 13px; text-transform: uppercase; letter-spacing: 1px; font-weight: bold;">
                      Motivo del rechazo
                    </p>
                    <p style="margin: 0; color: #991b1b; font-size: 16px; font-weight: 600; line-height: 1.5;">
                      ${reason}
                    </p>
                  </td>
                </tr>
              </table>

              <!-- Que puedes hacer ahora -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 20px;">
                    <p style="margin: 0 0 14px 0; font-size: 16px; font-weight: bold; color: #1a1a2e;">
                      Que puedes hacer ahora
                    </p>
                    <p style="margin: 0 0 10px 0; font-size: 14px; color: #555555; line-height: 1.6;">
                      <strong>1.</strong> Revisa el motivo indicado arriba: normalmente es un comprobante ilegible,
                      una referencia no encontrada o datos incompletos.
                    </p>
                    <p style="margin: 0 0 10px 0; font-size: 14px; color: #555555; line-height: 1.6;">
                      <strong>2.</strong> Vuelve a reportar tu pago por WhatsApp: envianos una foto clara del
                      comprobante donde se lean monto, fecha y referencia (o la correccion de tus datos).
                    </p>
                    <p style="margin: 0 0 10px 0; font-size: 14px; color: #555555; line-height: 1.6;">
                      <strong>3.</strong> El organizador verificara tu reporte: al aprobarlo recibiras un correo
                      con tu <strong>numero de corredor (dorsal)</strong> y tu <strong>caja de retiro del kit</strong>.
                    </p>
                    <p style="margin: 0; font-size: 14px; color: #555555; line-height: 1.6;">
                      <strong>4.</strong> Puedes consultar el estado de tu inscripcion en la pagina del evento
                      con tu cedula.
                    </p>
                  </td>
                </tr>
              </table>

              <!-- Event Card -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 20px;">
                    <h2 style="margin: 0 0 16px 0; font-size: 20px; color: #1a1a2e;">
                      ${data.eventTitle}
                    </h2>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      ${
                        formattedDate
                          ? `<tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">FECHA</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${formattedDate}</span>
                        </td>
                      </tr>`
                          : ""
                      }
                      ${
                        data.eventLocation
                          ? `<tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">LUGAR</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.eventLocation}</span>
                        </td>
                      </tr>`
                          : ""
                      }
                      ${
                        data.eventDistance
                          ? `<tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">DISTANCIA</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.eventDistance}</span>
                        </td>
                      </tr>`
                          : ""
                      }
                      ${
                        data.categoryName
                          ? `<tr>
                        <td style="padding: 8px 0;">
                          <span style="color: #888888; font-size: 13px;">CATEGORIA</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.categoryName}</span>
                        </td>
                      </tr>`
                          : ""
                      }
                    </table>
                  </td>
                </tr>
              </table>

              <!-- Important Notice -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #fffbeb; border-radius: 8px; border: 1px solid #fbbf24; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <p style="margin: 0; color: #92400e; font-size: 14px; line-height: 1.5;">
                      <strong>Importante:</strong> si crees que este rechazo es un error o ya corregiste el pago,
                      escribenos por WhatsApp y lo revisamos de inmediato.
                    </p>
                  </td>
                </tr>
              </table>

              <!-- WhatsApp Button -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 24px;">
                <tr>
                  <td align="center">
                    <a href="https://wa.me/584120162685" style="display: inline-block; background-color: #25d366; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 600; font-size: 14px;">
                      Corregir / reportar mi pago por WhatsApp
                    </a>
                  </td>
                </tr>
              </table>

              <!-- CTA Button -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 24px;">
                <tr>
                  <td align="center">
                    <a href="${eventUrl}" style="display: inline-block; background-color: #0f3460; color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 600; font-size: 14px;">
                      Ver detalles del evento
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin: 0; font-size: 14px; color: #777777; line-height: 1.6;">
                Te esperamos en la linea de partida. Mucha suerte!
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f8fafc; padding: 24px 40px; border-top: 1px solid #e2e8f0; text-align: center;">
              <p style="margin: 0 0 4px 0; font-size: 14px; color: #333333; font-weight: 600;">
                VzlaBike and Run
              </p>
              <p style="margin: 0 0 4px 0; font-size: 12px; color: #999999;">
                ${FROM_EMAIL}
              </p>
              <p style="margin: 0; font-size: 12px; color: #bbb;">
                <a href="${SITE_URL}" style="color: #0f3460; text-decoration: none;">${SITE_URL}</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Correo de INSCRIPCIÓN RECHAZADA: motivo obligatorio del organizador +
 * instrucciones claras para corregir o volver a reportar el pago.
 * No lanza excepciones — devuelve {sent:false, error} si no hay API key
 * o el envío falla, para que el rechazo nunca se bloquee.
 */
export async function sendRejectionEmail(
  data: RejectionEmailData
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  try {
    if (!data.email || !data.email.includes("@")) {
      return { sent: false, skipped: true, error: "El corredor no tiene correo registrado" };
    }
    if (!process.env.RESEND_API_KEY) {
      console.log(
        `Email: RESEND_API_KEY no configurada — rechazo de ${data.firstName} ${data.lastName} (${data.email}) no notificado por correo`
      );
      return { sent: false, skipped: true, error: "RESEND_API_KEY no configurada" };
    }

    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: `${FROM_NAME} <${FROM_EMAIL}>`,
      to: [data.email],
      subject: `Inscripcion rechazada — accion requerida — ${data.eventTitle}`,
      html: generateRejectionHTML(data),
    });
    if (error) {
      console.error(`Resend rechazó el envío del rechazo a ${data.email}:`, error);
      return { sent: false, error: `${error.name || "error"}: ${error.message}`.slice(0, 200) };
    }

    console.log(`Email de rechazo enviado a ${data.email} (${data.eventTitle})`);
    return { sent: true };
  } catch (error) {
    console.error("Error enviando email de rechazo:", error);
    return { sent: false, error: String(error).slice(0, 200) };
  }
}

// ============================================================
// COPIA DE INSCRIPCIÓN AL CLIENTE / ORGANIZADOR (tipo Gravity Forms)
// ============================================================

interface OrganizerNotificationData {
  eventTitle: string;
  eventDate?: string | null;
  eventLocation?: string | null;
  eventDistance?: string | null;
  /** Correos destino separados por coma (configurados en el evento) */
  notificationEmails: string;
  /** true si la inscripción vino del flujo grupal */
  isGroup?: boolean;
  /** Nombre del responsable (flujo grupal) */
  responsibleName?: string;
  participants: Array<{
    firstName: string;
    lastName: string;
    idNumber?: string;
    email?: string;
    phone?: string;
    gender?: string;
    dateOfBirth?: string;
    shirtSize?: string;
    jerseySize?: string;
    category?: string;
    team?: string;
    estado?: string;
    ciudad?: string;
    paymentMethod?: string;
    paymentRef?: string;
    totalAmount?: number;
    totalAmountBs?: number;
    // Divisa del monto + tasa BCV aplicada (congeladas al inscribirse)
    currency?: string;
    bcvRate?: number;
    registrationType?: string;
    // Opción de kit/maillot de ESTE integrante («Con maillot (talla M)…» /
    // «Sin maillot» / «Franela incluida (talla M)») — va en su propia fila
    kitLabel?: string;
  }>;
  /** true si la inscripción vino del flujo DUPLA (2 integrantes, pago conjunto) */
  isDupla?: boolean;
}

// Exportado SOLO para pruebas unitarias (test-correos-dupla): la copia al
// organizador en dupla debe verificar montos por fila y total real.
export function generateOrganizerHTML(data: OrganizerNotificationData): string {
  const formattedDate = data.eventDate
    ? formatEventDate(data.eventDate, {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "";

  const paymentLabels: Record<string, string> = {
    binance: "Binance (USDT)",
    zelle: "Zelle",
    pago_movil: "Pago Móvil",
    transferencia: "Transferencia Bancaria",
    efectivo: "Efectivo",
    cashea: "Cashea (cuotas)",
  };

  const fmtBsO = (n: number) =>
    n.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Monto INDIVIDUAL de cada integrante en su propia fila (divisa + Bs a la
  // tasa congelada); en dupla NUNCA se asume 2× un mismo monto.
  const montoCellDe = (
    p: OrganizerNotificationData["participants"][number]
  ): string => {
    if (typeof p.totalAmount !== "number" || p.totalAmount <= 0) return "-";
    const cur = currencySymbol(p.currency);
    const simbolo = cur === "EUR" ? "€" : "$";
    const bs =
      typeof p.totalAmountBs === "number" && p.totalAmountBs > 0
        ? `<br><span style="font-size:11px;color:#666;">Bs. ${fmtBsO(p.totalAmountBs)}</span>`
        : "";
    return `${simbolo}${p.totalAmount.toFixed(2)} ${cur}${bs}`;
  };

  const rows = data.participants
    .map(
      (p) => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #eee;font-size:13px;color:#111;">${p.firstName} ${p.lastName}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #eee;font-size:13px;color:#333;">${p.idNumber || "-"}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #eee;font-size:13px;color:#333;">${p.category || "-"}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #eee;font-size:13px;color:#333;">${p.kitLabel || `${p.shirtSize || "-"}${p.jerseySize ? ` / Jersey ${p.jerseySize}` : ""}`}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #eee;font-size:13px;color:#333;">${montoCellDe(p)}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #eee;font-size:13px;color:#333;">${p.phone || p.email || "-"}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #eee;font-size:13px;color:#333;">${paymentLabels[p.paymentMethod || ""] || p.paymentMethod || "-"}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #eee;font-size:13px;color:#333;">${p.paymentRef || "-"}</td>
      </tr>`
    )
    .join("");

  const totalUsd = data.participants.reduce(
    (acc, p) =>
      acc +
      (typeof p.totalAmount === "number" && String(p.currency || "").toUpperCase() !== "EUR"
        ? p.totalAmount
        : 0),
    0
  );
  const totalEur = data.participants.reduce(
    (acc, p) =>
      acc +
      (typeof p.totalAmount === "number" && String(p.currency || "").toUpperCase() === "EUR"
        ? p.totalAmount
        : 0),
    0
  );
  const totalBs = data.participants.reduce(
    (acc, p) => acc + (typeof p.totalAmountBs === "number" ? p.totalAmountBs : 0),
    0
  );
  // Nota de tasa aplicada (si todos los participantes con monto comparten tasa)
  const rates = Array.from(
    new Set(
      data.participants
        .filter((p) => typeof p.bcvRate === "number" && p.bcvRate > 0)
        .map((p) =>
          String(p.currency || "").toUpperCase() === "EUR"
            ? `EUR Bs. ${p.bcvRate!.toFixed(2)}`
            : String(p.currency || "").toUpperCase() === "COP"
              ? `COP Bs. ${p.bcvRate!.toFixed(2)}`
              : `USD Bs. ${p.bcvRate!.toFixed(2)}`
        )
    )
  );
  const rateNote = rates.length === 1 ? `Tasa BCV aplicada: ${rates[0]}` : "";

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- MODOS CLAROS: los clientes de correo (Gmail/Outlook/Apple en modo
       oscuro) invertian la tarjeta blanca dejando el texto oscuro ilegible.
       "only light" desactiva esa inversion para TODO el correo. -->
  <meta name="color-scheme" content="only light">
  <meta name="supported-color-schemes" content="only light">
  <style>
    :root { color-scheme: only light; supported-color-schemes: only light; }
    body { background-color: #f5f5f5 !important; color: #333333; }
  </style>
  <title>Nueva Inscripción - ${data.eventTitle}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f5f5; font-family: Arial, Helvetica, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table role="presentation" width="640" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">

          <!-- Header Banner -->
          <tr>
            <td style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%); padding: 30px 40px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 22px; font-weight: bold;">
                Nueva inscripción recibida
              </h1>
              <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.75); font-size: 14px;">
                Copia para el organizador — ${data.eventTitle}
              </p>
            </td>
          </tr>

          <!-- Resumen del evento -->
          <tr>
            <td style="padding: 24px 40px 8px 40px;">
              <table role="presentation" width="100%" style="background-color:#f8f9fa;border-radius:8px;">
                <tr>
                  <td style="padding: 14px 18px; font-size: 14px; color: #333;">
                    <strong>Evento:</strong> ${data.eventTitle}<br>
                    ${formattedDate ? `<strong>Fecha:</strong> ${formattedDate}<br>` : ""}
                    ${data.eventLocation ? `<strong>Lugar:</strong> ${data.eventLocation}<br>` : ""}
                    ${data.eventDistance ? `<strong>Distancia:</strong> ${data.eventDistance}<br>` : ""}
                    ${data.isGroup ? `<strong>Tipo:</strong> Inscripción grupal (${data.participants.length} participantes)${data.responsibleName ? ` — Responsable: ${data.responsibleName}` : ""}` : ""}
                    ${data.isDupla ? `<strong>Tipo:</strong> Inscripción en DUPLA (2 integrantes — pago conjunto)<br>` : ""}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Tabla de participantes -->
          <tr>
            <td style="padding: 16px 40px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eee;border-radius:6px;overflow:hidden;">
                <tr style="background-color:#1a1a2e;">
                  <th align="left" style="padding:8px 10px;font-size:12px;color:#fff;">Atleta</th>
                  <th align="left" style="padding:8px 10px;font-size:12px;color:#fff;">Cédula</th>
                  <th align="left" style="padding:8px 10px;font-size:12px;color:#fff;">Categoría</th>
                  <th align="left" style="padding:8px 10px;font-size:12px;color:#fff;">Kit / Talla</th>
                  <th align="left" style="padding:8px 10px;font-size:12px;color:#fff;">Monto</th>
                  <th align="left" style="padding:8px 10px;font-size:12px;color:#fff;">Contacto</th>
                  <th align="left" style="padding:8px 10px;font-size:12px;color:#fff;">Pago</th>
                  <th align="left" style="padding:8px 10px;font-size:12px;color:#fff;">Ref.</th>
                </tr>
                ${rows}
              </table>
            </td>
          </tr>

          <!-- Totales -->
          ${totalUsd > 0 || totalEur > 0 || totalBs > 0 ? `
          <tr>
            <td style="padding: 0 40px 8px 40px;">
              <p style="margin:0;font-size:14px;color:#111;">
                <strong>Total declarado:</strong> ${totalUsd > 0 ? `$${totalUsd.toFixed(2)} USD` : ""}${totalUsd > 0 && totalEur > 0 ? " + " : ""}${totalEur > 0 ? `€${totalEur.toFixed(2)} EUR` : ""}${totalBs > 0 ? ` / Bs. ${fmtBsO(totalBs)}` : ""}
                ${data.isDupla ? `<span style="font-size:12px;color:#777;"> (suma real de los montos individuales de los 2 integrantes — no es el doble de un solo monto)</span>` : ""}
              </p>
              ${rateNote ? `<p style="margin:4px 0 0 0;font-size:12px;color:#777;">${rateNote}</p>` : ""}
            </td>
          </tr>` : ""}

          <!-- Nota -->
          <tr>
            <td style="padding: 12px 40px 8px 40px;">
              <p style="margin:0;font-size:12px;color:#777;line-height:1.6;">
                Este es un aviso automático de vzlabikeandrun.com con los detalles de la inscripción.
                Los dorsales se asignan al aprobar la inscripción desde el panel de administración.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #1a1a2e; padding: 18px 40px; text-align: center;">
              <p style="margin: 0; color: rgba(255,255,255,0.6); font-size: 12px;">
                © ${new Date().getFullYear()} VzlaBike and Run
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Copia de cada inscripción al correo del cliente/organizador (configurado
 * por evento, uno o varios separados por coma). Tipo Gravity Forms.
 *
 * REGLA CRÍTICA: NUNCA debe romper el flujo de inscripción:
 *  - Sin RESEND_API_KEY → se salta en silencio (log) y devuelve {sent:false}.
 *  - Sin correos configurados → skipped.
 *  - Un correo inválido no impide enviar a los demás válidos.
 *  - Errores de red/Resend se capturan y se loguean.
 */
export async function sendOrganizerNotificationEmail(
  data: OrganizerNotificationData
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  try {
    const recipients = String(data.notificationEmails || "")
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s));
    // Deduplicar conservando orden
    const to = Array.from(new Set(recipients.map((r) => r.toLowerCase())));

    if (to.length === 0) {
      return { sent: false, skipped: true, error: "El evento no tiene correos de notificación configurados" };
    }

    if (!process.env.RESEND_API_KEY) {
      console.log(
        `Email: RESEND_API_KEY no configurada — copia al organizador (${to.join(", ")}) no enviada para "${data.eventTitle}"; la inscripción continúa con normalidad`
      );
      return { sent: false, skipped: true, error: "RESEND_API_KEY no configurada" };
    }

    const resend = new Resend(process.env.RESEND_API_KEY);
    const error = await enviarConReintentosResend(
      `copia organizador (${to.join(", ")})`,
      () =>
        resend.emails.send({
          from: `${FROM_NAME} <${FROM_EMAIL}>`,
          to,
          subject:
            data.participants.length > 1
              ? `Nuevas inscripciones (${data.participants.length}) — ${data.eventTitle}`
              : `Nueva inscripción: ${data.participants[0]?.firstName || ""} ${data.participants[0]?.lastName || ""} — ${data.eventTitle}`,
          html: generateOrganizerHTML(data),
        }) as unknown as Promise<ResendSendOutcome>
    );

    if (error) {
      console.error(
        `Resend rechazó la copia al organizador (${to.join(", ")}):`,
        error
      );
      return { sent: false, error: `${error.name || "error"}: ${error.message}`.slice(0, 200) };
    }

    console.log(
      `Copia de inscripción enviada al organizador (${to.join(", ")}) — ${data.eventTitle}`
    );
    return { sent: true };
  } catch (error) {
    // JAMÁS propagar: el flujo de inscripción no puede fallar por la copia
    console.error("Error enviando copia al organizador:", error);
    return { sent: false, error: String(error).slice(0, 200) };
  }
}

// ============================================================
// SOLICITUD DE PRESUPUESTO ("Solicitar Presupuesto" — landing)
// Aviso al equipo con los datos del formulario de contacto. La solicitud
// SIEMPRE queda guardada en BD (/api/presupuesto); este correo es la copia
// para el equipo. Mismo patrón de degradación que el resto de correos:
// sin RESEND_API_KEY no lanza, solo reporta.
//
// CONFIGURACIÓN DE CORREO (para cuando se indique el destinatario final):
//  - QUOTE_EMAIL_TO   → correo(es) destino del aviso (separados por coma).
//    Vacío → se usa FROM_EMAIL (el correo del servidor configurado).
//  - QUOTE_FROM_EMAIL → remitente del aviso. Vacío → FROM_EMAIL.
//  - El correo del interesado viaja en Reply-To: "responder" llega directo
//    a quien pidió el presupuesto.
// ============================================================

export interface QuoteRequestEmailData {
  name: string;
  email: string;
  phone: string;
  /** Clave estable del catálogo contacto-asuntos.ts (obligatoria) */
  asunto: string;
  /** Legado: selector «tipo de evento» anterior a los asuntos (vacío hoy) */
  eventType?: string;
  // ── Campos condicionales (asuntos comerciales / consulta de evento) ──
  cedula?: string;
  rifEmpresa?: string;
  fechaEstimada?: string;
  ciudad?: string;
  disciplina?: string;
  cantidadAtletas?: string;
  eventoSlug?: string;
  eventoNombre?: string;
  message: string;
  receivedAt: string; // ISO de createdAt de la fila guardada
}

/**
 * SUBJECT del aviso al equipo: el ASUNTO elegido va SIEMPRE primero y en
 * español (asuntoLabelEs del catálogo único), independiente del idioma en
 * que se llenó el formulario — la organización lo lee de un vistazo.
 */
export function buildQuoteEmailSubject(
  data: Pick<QuoteRequestEmailData, "asunto" | "name">
): string {
  return `Contacto web VBR: ${asuntoLabelEs(data.asunto)} — ${data.name}`;
}

const QUOTE_EVENT_LABELS: Record<string, string> = {
  carrera: "Carrera (Running)",
  triatlon: "Triatlón",
  mtb: "MTB / Ciclismo",
  virtual: "Evento Virtual",
  otro: "Otro",
};

function escapeQuoteHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function generateQuoteRequestHTML(data: QuoteRequestEmailData): string {
  const eventTypeLabel =
    QUOTE_EVENT_LABELS[data.eventType || ""] || escapeQuoteHtml(data.eventType || "");
  const recibido = new Date(data.receivedAt);
  const recibidoTxt = isNaN(recibido.getTime())
    ? ""
    : recibido.toLocaleString("es-VE", { timeZone: "America/Caracas" });

  const fila = (label: string, value: string) => `
              <tr>
                <td style="padding: 8px 0; color: #666666; font-size: 13px; width: 140px; vertical-align: top;">${label}</td>
                <td style="padding: 8px 0; color: #1a1a2e; font-size: 14px; font-weight: bold;">${value}</td>
              </tr>`;

  // Fila del evento consultado: nombre + enlace a la ficha pública
  const eventoRow = data.eventoNombre
    ? fila(
        "Evento",
        `${escapeQuoteHtml(data.eventoNombre)}${
          data.eventoSlug
            ? ` &nbsp;<a href="https://vzlabikeandrun.com/eventos/${escapeQuoteHtml(data.eventoSlug)}" style="color: #0f3460;">ver ficha</a>`
            : ""
        }`
      )
    : "";

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- MODOS CLAROS: los clientes de correo (Gmail/Outlook/Apple en modo
       oscuro) invertian la tarjeta blanca dejando el texto oscuro ilegible.
       "only light" desactiva esa inversion para TODO el correo. -->
  <meta name="color-scheme" content="only light">
  <meta name="supported-color-schemes" content="only light">
  <style>
    :root { color-scheme: only light; supported-color-schemes: only light; }
    body { background-color: #f5f5f5 !important; color: #333333; }
  </style>
  <title>Nueva solicitud de contacto - VzlaBike and Run</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f5f5; font-family: Arial, Helvetica, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">

          <!-- Header Banner -->
          <tr>
            <td style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%); padding: 30px 40px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 22px; font-weight: bold;">
                VzlaBike and Run
              </h1>
              <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.75); font-size: 14px;">
                Nueva solicitud de contacto
              </p>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 36px 40px;">
              <p style="margin: 0 0 20px 0; font-size: 15px; color: #555555; line-height: 1.6;">
                Llegó una solicitud desde el formulario de contacto de la
                página web. El ASUNTO elegido va en el título de este correo y
                en la primera fila. Responder este correo escribe directamente
                al interesado.
              </p>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #fafafa; border: 1px solid #eeeeee; border-radius: 10px; padding: 18px 22px;">
                ${fila("Asunto", `<span style="color: #e11d48;">${escapeQuoteHtml(asuntoLabelEs(data.asunto))}</span>`)}
                ${fila("Nombre", escapeQuoteHtml(data.name))}
                ${fila("Correo", `<a href="mailto:${escapeQuoteHtml(data.email)}" style="color: #0f3460;">${escapeQuoteHtml(data.email)}</a>`)}
                ${data.phone ? fila("Teléfono", escapeQuoteHtml(data.phone)) : ""}
                ${data.cedula ? fila("Cédula", escapeQuoteHtml(data.cedula)) : ""}
                ${data.rifEmpresa ? fila("RIF / Empresa", escapeQuoteHtml(data.rifEmpresa)) : ""}
                ${data.fechaEstimada ? fila("Fecha estimada", escapeQuoteHtml(data.fechaEstimada)) : ""}
                ${data.ciudad ? fila("Ciudad", escapeQuoteHtml(data.ciudad)) : ""}
                ${data.disciplina ? fila("Disciplina", escapeQuoteHtml(data.disciplina)) : ""}
                ${data.cantidadAtletas ? fila("Cant. estimada de atletas", escapeQuoteHtml(data.cantidadAtletas)) : ""}
                ${eventoRow}
                ${data.eventType ? fila("Tipo de evento", eventTypeLabel) : ""}
                ${recibidoTxt ? fila("Recibido", recibidoTxt) : ""}
              </table>

              ${
                data.message
                  ? `
              <p style="margin: 24px 0 8px 0; font-size: 13px; color: #666666; font-weight: bold;">
                Mensaje del interesado:
              </p>
              <div style="background-color: #ffffff; border-left: 3px solid #0f3460; padding: 12px 16px; font-size: 14px; color: #333333; line-height: 1.6; white-space: pre-wrap;">${escapeQuoteHtml(data.message)}</div>
              `
                  : ""
              }
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #fafafa; padding: 20px 40px; border-top: 1px solid #eeeeee;">
              <p style="margin: 0; font-size: 12px; color: #999999; text-align: center;">
                Aviso automático de vzlabikeandrun.com — la solicitud quedó
                registrada en la base de datos del panel.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Copia del formulario "Solicitar Presupuesto" al correo del equipo.
 *  - REMITENTE: exactamente el mismo canal verificado de los correos de
 *    inscripción — FROM_NAME <QUOTE_FROM_EMAIL || FROM_EMAIL>. Definir
 *    QUOTE_FROM_EMAIL solo si apunta a un remitente verificado en Resend;
 *    vacío o ausente cae SIEMPRE al remitente de las inscripciones.
 *  - DESTINO: QUOTE_EMAIL_TO (uno o varios separados por coma); vacío →
 *    el propio remitente.
 *  - Sin RESEND_API_KEY → se salta (log) y devuelve {sent:false, skipped:true};
 *    la solicitud ya está guardada en BD, nada se pierde.
 *  - Sin destino válido (QUOTE_EMAIL_TO/FROM_EMAIL) → skipped.
 *  - Errores de red/Resend se capturan y se reportan en {error}.
 */
export async function sendQuoteRequestEmail(
  data: QuoteRequestEmailData
): Promise<{ sent: boolean; skipped?: boolean; error?: string; to?: string[] }> {
  try {
    // Misma resolución de remitente que los correos de inscripción:
    // QUOTE_FROM_EMAIL si existe, si no FROM_EMAIL (process.env.FROM_EMAIL
    // o el remitente por defecto del servidor).
    const fromEmail = (process.env.QUOTE_FROM_EMAIL || FROM_EMAIL).trim();
    const recipients = Array.from(
      new Set(
        String(process.env.QUOTE_EMAIL_TO || fromEmail)
          .split(/[,;\s]+/)
          .map((s) => s.trim().toLowerCase())
          .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s))
      )
    );

    if (recipients.length === 0) {
      return {
        sent: false,
        skipped: true,
        error:
          "Sin correo destino configurado (QUOTE_EMAIL_TO o FROM_EMAIL)",
      };
    }

    if (!process.env.RESEND_API_KEY) {
      console.log(
        `Email: RESEND_API_KEY no configurada — aviso de presupuesto de ${data.name} (${data.email}) no enviado; la solicitud quedó guardada en BD`
      );
      return {
        sent: false,
        skipped: true,
        error: "RESEND_API_KEY no configurada",
        to: recipients,
      };
    }

    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: `${FROM_NAME} <${fromEmail}>`,
      to: recipients,
      replyTo: data.email,
      subject: buildQuoteEmailSubject(data),
      html: generateQuoteRequestHTML(data),
    });

    if (error) {
      console.error(
        `Resend rechazó el aviso de presupuesto (${recipients.join(", ")}) desde ${FROM_NAME} <${fromEmail}>:`,
        error
      );
      return {
        sent: false,
        error: `${error.name || "error"}: ${error.message}`.slice(0, 200),
        to: recipients,
      };
    }

    console.log(
      `Aviso de presupuesto enviado al equipo (${recipients.join(", ")}) desde ${FROM_NAME} <${fromEmail}> — ${data.name} <${data.email}>`
    );
    return { sent: true, to: recipients };
  } catch (error) {
    // La solicitud ya está guardada: el correo es solo la copia
    console.error("Error enviando aviso de presupuesto:", error);
    return { sent: false, error: String(error).slice(0, 200) };
  }
}

// ============================================================
// CORREO DE RECUPERACIÓN DE CONTRASEÑA ("¿Olvidaste tu contraseña?")
// Enlace con token de 1 hora → /restablecer-contrasena?token=…
// Mismo patrón de degradación: sin RESEND_API_KEY no lanza, solo reporta.
// ============================================================

export interface PasswordResetEmailData {
  email: string;
  nombre: string;
  resetUrl: string;
}

function generatePasswordResetHTML(data: PasswordResetEmailData): string {
  const saludo = data.nombre ? `Hola <strong>${data.nombre}</strong>` : "Hola";
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- MODOS CLAROS: los clientes de correo (Gmail/Outlook/Apple en modo
       oscuro) invertian la tarjeta blanca dejando el texto oscuro ilegible.
       "only light" desactiva esa inversion para TODO el correo. -->
  <meta name="color-scheme" content="only light">
  <meta name="supported-color-schemes" content="only light">
  <style>
    :root { color-scheme: only light; supported-color-schemes: only light; }
    body { background-color: #f5f5f5 !important; color: #333333; }
  </style>
  <title>Recuperar contraseña - VzlaBike and Run</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f5f5; font-family: Arial, Helvetica, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">

          <!-- Header Banner -->
          <tr>
            <td style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%); padding: 30px 40px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: bold;">
                VzlaBike and Run
              </h1>
              <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.7); font-size: 14px;">
                Recuperar tu contraseña
              </p>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 40px;">
              <p style="margin: 0 0 16px 0; font-size: 16px; color: #333333;">
                ${saludo},
              </p>
              <p style="margin: 0 0 24px 0; font-size: 15px; color: #555555; line-height: 1.6;">
                Recibimos una solicitud para restablecer la contraseña de tu cuenta.
                Haz clic en el botón de abajo para crear una nueva. El enlace expira
                en <strong>1 hora</strong> y solo puede usarse una vez.
              </p>

              <!-- Botón -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 24px;">
                <tr>
                  <td align="center" style="padding: 0 20px;">
                    <a href="${data.resetUrl}"
                       style="display: inline-block; background: linear-gradient(135deg, #0f3460 0%, #16213e 100%); color: #ffffff; text-decoration: none; font-weight: bold; font-size: 16px; padding: 16px 40px; border-radius: 10px;">
                      Crear nueva contraseña
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Alternativa copiable -->
              <p style="margin: 0 0 8px 0; font-size: 13px; color: #666666;">
                Si el botón no funciona, copia y pega este enlace en tu navegador:
              </p>
              <p style="margin: 0 0 24px 0; font-size: 12px; color: #0f3460; word-break: break-all;">
                ${data.resetUrl}
              </p>

              <!-- Aviso seguridad -->
              <div style="background-color: #fff7ed; border: 1px solid #fdba74; border-radius: 8px; padding: 14px 16px; margin-bottom: 8px;">
                <p style="margin: 0; font-size: 13px; color: #9a3412; line-height: 1.5;">
                  ¿No solicitaste este cambio? Puedes ignorar este correo: tu
                  contraseña actual sigue funcionando y nadie más podrá usar el enlace.
                </p>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f8f8f8; padding: 20px 40px; text-align: center; border-top: 1px solid #eeeeee;">
              <p style="margin: 0 0 4px 0; font-size: 14px; color: #333333; font-weight: 600;">
                VzlaBike and Run
              </p>
              <p style="margin: 0 0 4px 0; font-size: 12px; color: #999999;">
                ${FROM_EMAIL}
              </p>
              <p style="margin: 0; font-size: 12px; color: #bbb;">
                <a href="${SITE_URL}" style="color: #0f3460; text-decoration: none;">${SITE_URL}</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ── Verificación de correo electrónico (Crear Cuenta) ───────────────────────

export interface EmailVerificationEmailData {
  email: string;
  nombre: string;
  verificationUrl: string;
}

function generateEmailVerificationHTML(data: EmailVerificationEmailData): string {
  const saludo = data.nombre ? `Hola <strong>${data.nombre}</strong>` : "Hola";
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- MODOS CLAROS: los clientes de correo (Gmail/Outlook/Apple en modo
       oscuro) invertian la tarjeta blanca dejando el texto oscuro ilegible.
       "only light" desactiva esa inversion para TODO el correo. -->
  <meta name="color-scheme" content="only light">
  <meta name="supported-color-schemes" content="only light">
  <style>
    :root { color-scheme: only light; supported-color-schemes: only light; }
    body { background-color: #f5f5f5 !important; color: #333333; }
  </style>
  <title>Confirma tu correo - VzlaBike and Run</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f5f5; font-family: Arial, Helvetica, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">

          <!-- Header Banner -->
          <tr>
            <td style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%); padding: 30px 40px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: bold;">
                VzlaBike and Run
              </h1>
              <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.7); font-size: 14px;">
                Confirmar tu correo electrónico
              </p>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 40px;">
              <p style="margin: 0 0 16px 0; font-size: 16px; color: #333333;">
                ${saludo},
              </p>
              <p style="margin: 0 0 24px 0; font-size: 15px; color: #555555; line-height: 1.6;">
                ¡Bienvenido/a a la comunidad VBR! Para activar tu cuenta haz clic
                en el botón de abajo <strong>«Confirmar mi cuenta»</strong>. El
                enlace expira en <strong>24 horas</strong> y solo puede usarse
                una vez.
              </p>

              <!-- Botón -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 24px;">
                <tr>
                  <td align="center" style="padding: 0 20px;">
                    <a href="${data.verificationUrl}"
                       style="display: inline-block; background: linear-gradient(135deg, #0f3460 0%, #16213e 100%); color: #ffffff; text-decoration: none; font-weight: bold; font-size: 16px; padding: 16px 40px; border-radius: 10px;">
                      Confirmar mi cuenta
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Alternativa copiable -->
              <p style="margin: 0 0 8px 0; font-size: 13px; color: #666666;">
                Si el botón no funciona, copia y pega este enlace en tu navegador:
              </p>
              <p style="margin: 0 0 24px 0; font-size: 12px; color: #0f3460; word-break: break-all;">
                ${data.verificationUrl}
              </p>

              <!-- Avisos -->
              <div style="background-color: #eff6ff; border: 1px solid #93c5fd; border-radius: 8px; padding: 14px 16px; margin-bottom: 8px;">
                <p style="margin: 0; font-size: 13px; color: #1e3a8a; line-height: 1.5;">
                  ¿No ves el correo en tu bandeja de entrada? Revisa las carpetas
                  de <strong>spam</strong> o <strong>promociones</strong> y marca
                  el remitente como seguro para recibir tus futuras
                  notificaciones (aprobaciones, dorsales, eventos).
                </p>
              </div>
              <div style="background-color: #fff7ed; border: 1px solid #fdba74; border-radius: 8px; padding: 14px 16px; margin-bottom: 8px;">
                <p style="margin: 0; font-size: 13px; color: #9a3412; line-height: 1.5;">
                  ¿No creaste esta cuenta? Puedes ignorar este correo: sin
                  confirmación, la cuenta queda inactiva y nadie podrá usarla.
                </p>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f8f8f8; padding: 20px 40px; text-align: center; border-top: 1px solid #eeeeee;">
              <p style="margin: 0 0 4px 0; font-size: 14px; color: #333333; font-weight: 600;">
                VzlaBike and Run
              </p>
              <p style="margin: 0 0 4px 0; font-size: 12px; color: #999999;">
                ${FROM_EMAIL}
              </p>
              <p style="margin: 0; font-size: 12px; color: #bbb;">
                <a href="${SITE_URL}" style="color: #0f3460; text-decoration: none;">${SITE_URL}</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendEmailVerificationEmail(
  data: EmailVerificationEmailData
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  try {
    if (!process.env.RESEND_API_KEY) {
      console.log(
        `Email: RESEND_API_KEY no configurada — enlace de verificación para ${data.email} NO enviado: ${data.verificationUrl}`
      );
      return { sent: false, skipped: true, error: "RESEND_API_KEY no configurada" };
    }

    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: `${FROM_NAME} <${FROM_EMAIL}>`,
      to: [data.email],
      subject: "Confirma tu cuenta - VzlaBike and Run",
      html: generateEmailVerificationHTML(data),
    });

    if (error) {
      console.error(`Resend rechazó el correo de verificación a ${data.email}:`, error);
      return { sent: false, error: `${error.name || "error"}: ${error.message}`.slice(0, 200) };
    }

    console.log(`Email de verificación enviado a ${data.email}`);
    return { sent: true };
  } catch (error) {
    // JAMÁS propagar: la respuesta pública es igual haya key o no
    console.error("Error enviando email de verificación:", error);
    return { sent: false, error: String(error).slice(0, 200) };
  }
}

export async function sendPasswordResetEmail(
  data: PasswordResetEmailData
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  try {
    if (!process.env.RESEND_API_KEY) {
      console.log(
        `Email: RESEND_API_KEY no configurada — enlace de recuperación para ${data.email} NO enviado (el flujo continúa, el usuario debe pedir la clave temporal al admin)`
      );
      return { sent: false, skipped: true, error: "RESEND_API_KEY no configurada" };
    }

    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: `${FROM_NAME} <${FROM_EMAIL}>`,
      to: [data.email],
      subject: "Recuperar tu contraseña - VzlaBike and Run",
      html: generatePasswordResetHTML(data),
    });

    if (error) {
      console.error(`Resend rechazó el correo de recuperación a ${data.email}:`, error);
      return { sent: false, error: `${error.name || "error"}: ${error.message}`.slice(0, 200) };
    }

    console.log(`Email de recuperación enviado a ${data.email}`);
    return { sent: true };
  } catch (error) {
    // JAMÁS propagar: la respuesta pública es igual haya key o no
    console.error("Error enviando email de recuperación:", error);
    return { sent: false, error: String(error).slice(0, 200) };
  }
}

// ============================================================
// CORREO DE ACCESO SIN CONTRASEÑA («Iniciar sesión sin contraseña»)
// ============================================================
// Enlace de un solo destino: al abrirlo el atleta queda con sesión
// iniciada (vbr_user_token 30 días). Vigencia 15 minutos.

export interface MagicLoginEmailData {
  email: string;
  nombre: string;
  loginUrl: string;
}

function generateMagicLoginHTML(data: MagicLoginEmailData): string {
  const saludo = data.nombre ? `Hola <strong>${data.nombre}</strong>` : "Hola";
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <!-- MODOS CLAROS: los clientes de correo (Gmail/Outlook/Apple en modo
       oscuro) invertian la tarjeta blanca dejando el texto oscuro ilegible.
       "only light" desactiva esa inversion para TODO el correo. -->
  <meta name="color-scheme" content="only light">
  <meta name="supported-color-schemes" content="only light">
  <style>
    :root { color-scheme: only light; supported-color-schemes: only light; }
    body { background-color: #f5f5f5 !important; color: #333333; }
  </style>
  <title>Enlace de acceso - VzlaBike and Run</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f5f5; font-family: Arial, Helvetica, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">

          <!-- Header Banner -->
          <tr>
            <td style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%); padding: 30px 40px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: bold;">
                VzlaBike and Run
              </h1>
              <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.7); font-size: 14px;">
                Acceso sin contraseña
              </p>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 40px;">
              <p style="margin: 0 0 16px 0; font-size: 16px; color: #333333;">
                ${saludo},
              </p>
              <p style="margin: 0 0 24px 0; font-size: 15px; color: #555555; line-height: 1.6;">
                Recibimos una solicitud para entrar a tu cuenta <strong>sin
                contraseña</strong>. Haz clic en el botón de abajo y quedarás
                dentro: verás tu ficha, tu historial y tus inscripciones. El
                enlace expira en <strong>15 minutos</strong>.
              </p>

              <!-- Botón -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-bottom: 24px;">
                <tr>
                  <td align="center" style="padding: 0 20px;">
                    <a href="${data.loginUrl}"
                       style="display: inline-block; background: linear-gradient(135deg, #0f3460 0%, #16213e 100%); color: #ffffff; text-decoration: none; font-weight: bold; font-size: 16px; padding: 16px 40px; border-radius: 10px;">
                      Entrar a mi cuenta
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Alternativa copiable -->
              <p style="margin: 0 0 8px 0; font-size: 13px; color: #666666;">
                Si el botón no funciona, copia y pega este enlace en tu navegador:
              </p>
              <p style="margin: 0 0 24px 0; font-size: 12px; color: #0f3460; word-break: break-all;">
                ${data.loginUrl}
              </p>

              <!-- Aviso seguridad -->
              <div style="background-color: #fff7ed; border: 1px solid #fdba74; border-radius: 8px; padding: 14px 16px; margin-bottom: 8px;">
                <p style="margin: 0; font-size: 13px; color: #9a3412; line-height: 1.5;">
                  ¿No fuiste tú? Ignora este correo: nadie puede entrar a tu
                  cuenta sin este enlace y tu contraseña (si tienes una)
                  sigue funcionando igual.
                </p>
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #f8f8f8; padding: 20px 40px; text-align: center; border-top: 1px solid #eeeeee;">
              <p style="margin: 0 0 4px 0; font-size: 14px; color: #333333; font-weight: 600;">
                VzlaBike and Run
              </p>
              <p style="margin: 0 0 4px 0; font-size: 12px; color: #999999;">
                ${FROM_EMAIL}
              </p>
              <p style="margin: 0; font-size: 12px; color: #bbb;">
                <a href="${SITE_URL}" style="color: #0f3460; text-decoration: none;">${SITE_URL}</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendMagicLoginEmail(
  data: MagicLoginEmailData
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  try {
    if (!process.env.RESEND_API_KEY) {
      // Sin Resend (desarrollo/E2E): el flujo continúa y el enlace queda
      // en el log del servidor para poder probarlo.
      console.log(
        `[magic-login] RESEND_API_KEY no configurada — enlace de acceso para ${data.email} NO enviado por correo. Enlace: ${data.loginUrl}`
      );
      return { sent: false, skipped: true, error: "RESEND_API_KEY no configurada" };
    }

    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: `${FROM_NAME} <${FROM_EMAIL}>`,
      to: [data.email],
      subject: "Enlace para entrar a tu cuenta - VzlaBike and Run",
      html: generateMagicLoginHTML(data),
    });

    if (error) {
      console.error(`Resend rechazó el correo de acceso a ${data.email}:`, error);
      return { sent: false, error: `${error.name || "error"}: ${error.message}`.slice(0, 200) };
    }

    console.log(`Email de acceso sin contraseña enviado a ${data.email}`);
    return { sent: true };
  } catch (error) {
    // JAMÁS propagar: la respuesta pública es igual haya key o no
    console.error("Error enviando email de acceso sin contraseña:", error);
    return { sent: false, error: String(error).slice(0, 200) };
  }
}

// ============================================================
// CORREO DE CONFIRMACIÓN MASIVA (importador / lotes de 50)
// ============================================================
// Aviso al atleta importado del Excel: «ya estás CONFIRMADO en el evento».
// Incluye su dorsal, categoría, talla y, si su cuenta fue pre-creada SIN
// contraseña, el enlace OPCIONAL para activarla creando su contraseña
// (el enlace es el flujo estándar /restablecer-contrasena?token=…).

export interface ImportNotificationEmailData {
  firstName: string;
  lastName: string;
  email: string;
  eventTitle: string;
  eventDate?: string | null;
  eventLocation?: string | null;
  eventDistance?: string | null;
  categoryName?: string | null;
  bibNumber: number | null;
  shirtSize?: string | null;
  eventSlug?: string | null;
  /** Enlace OPCIONAL para activar la cuenta (crear contraseña). Solo se
   *  incluye cuando la cuenta fue importada sin contraseña. */
  activationUrl?: string | null;
  /** Origen público real de la petición (siteOriginFromRequest). */
  siteUrl?: string | null;
  /** Caja de retiro del kit («Caja 1: 1–99»…): la MISMA etiqueta del flujo
   *  web (Registration.bibBoxLabel). null = sin dorsal/caja aún. */
  bibBoxLabel?: string | null;
  /** PDF de la liberación de responsabilidad YA RELLENADA (waiverPdfUrlFor)
   *  y del reglamento (reglamentoPdfUrlFor): el MISMO paquete de documentos
   *  del correo de aprobación web/app — la confirmación masiva no puede ser
   *  un correo «menor» que la aprobación individual. */
  waiverUrl?: string | null;
  reglamentoUrl?: string | null;
  // Disciplina del evento (Event.sportType: "cycling", "running", …):
  // cycling/mtb/ciclismo/mtb-ruta → el correo de confirmación muestra las
  // INSTRUCCIONES DE CRONOMETRAJE DE CICLISMO/MTB (chip RFID en la parte
  // trasera del número de manubrio) + DEVOLUCIÓN OBLIGATORIA y PENALIZACIÓN
  // de $50 USD por daño o modificación del PVC. Running y demás valores →
  // plantilla histórica SIN sección ciclística (cero cambios visuales).
  eventSportType?: string | null;
}

// Exportado SOLO para pruebas unitarias (test_email_siteurl / test_correos_bulk):
// verifica la plantilla por disciplina (ciclismo vs running) y sus enlaces.
export function generateImportNotificationHTML(data: ImportNotificationEmailData): string {
  const formattedDate = data.eventDate
    ? formatEventDate(data.eventDate, {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "";
  const siteUrl = (data.siteUrl || SITE_URL).replace(/\/+$/, "");
  // PLANTILLA POR DISCIPLINA: eventos de ciclismo/MTB reciben la guía oficial
  // de cronometraje en ciclismo (chip RFID en el manubrio) + devolución
  // obligatoria y penalización $50 USD; RUNNING recibe la MISMA guía de chip
  // (empeine/trenzas) del flujo web/app. Ambas + nota de retiro de kit +
  // liberación y reglamento: la confirmación masiva ahora es COMPLETA, igual
  // que la aprobación individual.
  const esCiclismo = esSportCiclismo(data.eventSportType);
  const chipGuia = esCiclismo
    ? chipGuiaCiclismoHTML(siteUrl)
    : chipGuiaRunningHTML(siteUrl);
  const eventUrl = `${siteUrl}${data.eventSlug ? `/eventos/${encodeURIComponent(data.eventSlug)}` : "/eventos"}`;
  const bibText =
    data.bibNumber != null ? `#${data.bibNumber}` : "Se asignará pronto";

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="only light">
  <meta name="supported-color-schemes" content="only light">
  <style>
    :root { color-scheme: only light; supported-color-schemes: only light; }
    body { background-color: #f5f5f5 !important; color: #333333; }
  </style>
  <title>Confirmado - ${data.eventTitle}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f5f5f5; font-family: Arial, Helvetica, sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f5f5f5; padding: 40px 20px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.08);">

          <!-- Header Banner -->
          <tr>
            <td style="background: linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%); padding: 30px 40px; text-align: center;">
              <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: bold;">
                VzlaBike and Run
              </h1>
              <p style="margin: 8px 0 0 0; color: rgba(255,255,255,0.7); font-size: 14px;">
                Inscripcion Confirmada
              </p>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 40px;">
              <p style="margin: 0 0 8px 0; font-size: 16px; color: #333333;">
                Hola <strong>${data.firstName} ${data.lastName}</strong>,
              </p>
              <p style="margin: 0 0 24px 0; font-size: 16px; color: #16a34a; font-weight: bold;">
                Ya estas CONFIRMADO en ${data.eventTitle}. ¡Nos vemos en la salida!
              </p>

              <!-- Dorsal Destacado -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background: linear-gradient(135deg, #0f3460 0%, #16213e 100%); border-radius: 12px; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 28px 20px; text-align: center;">
                    <p style="margin: 0; color: rgba(255,255,255,0.75); font-size: 13px; text-transform: uppercase; letter-spacing: 1px;">Tu numero de corredor</p>
                    <p style="margin: 8px 0 0 0; color: #ffffff; font-size: 52px; font-weight: bold; line-height: 1;">${bibText}</p>
                  </td>
                </tr>
              </table>

              <!-- Event Card -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 20px;">
                    <h2 style="margin: 0 0 16px 0; font-size: 20px; color: #1a1a2e;">
                      ${data.eventTitle}
                    </h2>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                      ${formattedDate ? `<tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">FECHA</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${formattedDate}</span>
                        </td>
                      </tr>` : ""}
                      ${data.eventLocation ? `<tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">LUGAR</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.eventLocation}</span>
                        </td>
                      </tr>` : ""}
                      ${data.eventDistance ? `<tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">MODALIDAD</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.eventDistance}</span>
                        </td>
                      </tr>` : ""}
                      ${data.categoryName ? `<tr>
                        <td style="padding: 8px 0; border-bottom: 1px solid #e2e8f0;">
                          <span style="color: #888888; font-size: 13px;">CATEGORIA</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.categoryName}</span>
                        </td>
                      </tr>` : ""}
                      ${data.shirtSize ? `<tr>
                        <td style="padding: 8px 0;">
                          <span style="color: #888888; font-size: 13px;">TALLA DE FRANELA</span><br>
                          <span style="color: #333333; font-size: 15px; font-weight: 600;">${data.shirtSize}</span>
                        </td>
                      </tr>` : ""}
                    </table>
                  </td>
                </tr>
              </table>

              ${
                data.bibBoxLabel
                  ? `<!-- Caja de retiro del kit (igual que el flujo web/app) -->
              <p style="margin: -12px 0 24px 0; text-align: center; color: #b45309; font-size: 15px; font-weight: 600;">
                Caja de retiro del kit: ${data.bibBoxLabel}
              </p>`
                  : ""
              }

              <!-- Importante: retiro del kit el día del evento (igual que el
                   correo de aprobación del flujo web/app) -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #fffbeb; border-radius: 8px; border: 1px solid #fbbf24; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 16px 20px;">
                    <p style="margin: 0; color: #92400e; font-size: 14px; line-height: 1.5;">
                      <strong>El dia del evento:</strong> presenta este correo o tu cedula en la caja de retiro${data.bibBoxLabel ? ` (${data.bibBoxLabel})` : ""} para recibir tu kit: franela, numero de corredor y chip de cronometraje.
                    </p>
                  </td>
                </tr>
              </table>

              <!-- Guía del chip según la disciplina (ciclismo/MTB o running) -->
              ${chipGuia}

              ${
                data.waiverUrl && data.reglamentoUrl
                  ? documentosDescargaHTML(data.waiverUrl, data.reglamentoUrl)
                  : ""
              }

              ${
                data.activationUrl
                  ? `<!-- Activacion de cuenta (opcional) -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #eff6ff; border-radius: 8px; border: 1px solid #93c5fd; margin-bottom: 24px;">
                <tr>
                  <td style="padding: 20px;">
                    <p style="margin: 0 0 8px 0; color: #1e3a8a; font-size: 14px; line-height: 1.5;">
                      <strong>Tu cuenta ya esta lista.</strong> La creamos por ti para que veas tu inscripcion e historial en la app. Cuando quieras, crea tu contrasena para entrar con tu correo:
                    </p>
                    <a href="${data.activationUrl}" style="display: inline-block; background-color: #0f3460; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px; margin-top: 4px;">
                      Crear mi contrasena y activar mi cuenta
                    </a>
                    <p style="margin: 12px 0 0 0; color: #64748b; font-size: 12px;">
                      El enlace expira en 1 hora. Si ya tienes contrasena, ignora este mensaje. Tambien puedes activarla desde «¿Olvidaste tu contrasena?» en la app.
                    </p>
                  </td>
                </tr>
              </table>`
                  : ""
              }

              <div style="text-align: center; margin-bottom: 24px;">
                <a href="${eventUrl}" style="display: inline-block; background-color: #0f3460; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 14px;">
                  Ver detalles del evento
                </a>
              </div>

              <p style="margin: 0 0 8px 0; color: #666666; font-size: 13px; line-height: 1.6;">
                El dia del evento llega con tiempo para recoger tu kit. Si tienes alguna duda, contactanos por WhatsApp.
              </p>
              <p style="margin: 0; color: #999999; font-size: 12px;">
                Si no esperabas este mensaje, puedes ignorarlo.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color: #1a1a2e; padding: 24px 40px; text-align: center;">
              <p style="margin: 0; color: rgba(255,255,255,0.6); font-size: 12px;">
                ${FROM_NAME} · Este correo es parte de tu inscripcion
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendImportNotificationEmail(
  data: ImportNotificationEmailData
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  try {
    if (!data.email || !data.email.includes("@")) {
      return { sent: false, skipped: true, error: "El atleta no tiene correo registrado" };
    }
    if (!process.env.RESEND_API_KEY) {
      console.log(
        `Email: RESEND_API_KEY no configurada — confirmación masiva de ${data.firstName} ${data.lastName} (${data.email}) no enviada`
      );
      return { sent: false, skipped: true, error: "RESEND_API_KEY no configurada" };
    }
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: `${FROM_NAME} <${FROM_EMAIL}>`,
      to: [data.email],
      subject: `Ya estas confirmado${data.bibNumber != null ? ` — Dorsal #${data.bibNumber}` : ""} — ${data.eventTitle}`,
      html: generateImportNotificationHTML(data),
    });
    if (error) {
      console.error(`Resend rechazó la confirmación masiva a ${data.email}:`, error);
      return { sent: false, error: `${error.name || "error"}: ${error.message}`.slice(0, 200) };
    }
    console.log(`Email de confirmación masiva enviado a ${data.email} (dorsal ${data.bibNumber ?? "n/d"})`);
    return { sent: true };
  } catch (error) {
    console.error("Error enviando email de confirmación masiva:", error);
    return { sent: false, error: String(error).slice(0, 200) };
  }
}
