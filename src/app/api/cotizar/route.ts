import { db, getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { sendQuoteRequestEmail } from "@/lib/email";
import { verifyTurnstile, turnstileErrorResponse } from "@/lib/turnstile";

/**
 * API: /api/cotizar  (público)
 *
 * POST → wizard «Cotiza tu Evento» (/cotizar) — configurador estilo Race
 * Result para que organizadores armen su presupuesto de cronometraje y
 * organización. NO calcula montos automáticos (evita errores): guarda la
 * solicitud en la MISMA tabla QuoteRequest del contacto (con el asunto
 * «cotiza-evento» del catálogo) para la alerta del panel
 * (/admin/cotizaciones) y devuelve el enlace de WhatsApp con los datos
 * pre-cargados para cotizar formalmente.
 *
 * Flujo:
 *  1. Rate limit anti-spam (3 solicitudes por 5 min por IP, prefijo propio).
 *  2. Validación con WHITELISTS server-side de cada respuesta del wizard
 *     (modalidad / recorrido / volumen / chips / extras) — jamás texto libre
 *     en los pasos 1-3. Paso 4 con reglas claras (nombre, WhatsApp, correo,
 *     fecha tentativa y ciudad/estado).
 *  3. VERIFICACIÓN HUMANA Cloudflare Turnstile (igual que /api/presupuesto:
 *     obligatoria en producción, degrada en dev/E2E sin clave).
 *  4. Guarda en QuoteRequest: modalidad → disciplina, volumen →
 *     cantidadAtletas, WhatsApp → phone (columnas existentes) + recorrido /
 *     chips / extras (columnas nuevas aditivas con DEFAULT) + message =
 *     resumen limpio del wizard (es el texto que se ve en el panel y llega
 *     al correo del equipo).
 *  5. Copia por correo al equipo (sendQuoteRequestEmail — misma máquina del
 *     contacto: QUOTE_EMAIL_TO / QUOTE_FROM_EMAIL / RESEND_API_KEY; sin clave
 *     se SALTA y la solicitud sigue guardada — fuente de verdad en BD).
 *  6. Devuelve waLink: wa.me al número oficial con el resumen pre-cargado.
 *
 * NO SE TOCA /api/presupuesto (flujo de contacto existente intacto) — este
 * endpoint es INDEPENDIENTE y solo AÑADE el camino del wizard.
 *
 * Respuestas:
 *  - 200 { ok:true, id, waLink, emailStatus }
 *  - 400 { error }   → validación / Turnstile
 *  - 429 { error }   → anti-spam
 *  - 500 { error }   → fallo al guardar en BD
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Número oficial de WhatsApp de VzlaBike and Run (el mismo del botón flotante
// y de la sección de contacto) — +58 412-0162685.
const WHATSAPP_NUMBER = "584120162685";

/** Whitelist del PASO 1 — Modalidad (value estable → etiqueta ES). */
const MODALIDADES: Record<string, string> = {
  "running": "Running / Calle",
  "mtb": "MTB (Montaña)",
  "ruta": "Ciclismo de Ruta",
  "triatlon": "Triatlón / Duatlón",
  "trail": "Trail / Trekking",
};

/** Whitelist del PASO 2 — Tipo de recorrido. */
const RECORRIDOS: Record<string, string> = {
  "circuito": "Circuito (Salida = Meta)",
  "punto-a-punto": "Punto a punto (Salida ≠ Meta — requiere doble equipo)",
  "splits": "Con puntos de control intermedios / Splits",
};

/** Whitelist del PASO 3 — Volumen estimado de atletas. */
const VOLUMENES: Record<string, string> = {
  "menos-200": "Menos de 200 atletas",
  "200-500": "200 – 500 atletas",
  "500-1000": "500 – 1000 atletas",
  "mas-1000": "Más de 1000 atletas",
};

/** Whitelist del PASO 3 — Chips de cronometraje. */
const CHIPS: Record<string, string> = {
  "retornables": "Chips retornables",
  "desechables": "Chips desechables",
};

/** Whitelist del PASO 3 — Extras seleccionables (multi). */
const EXTRAS: Record<string, string> = {
  "inscripcion-web": "Inscripción web",
  "pantalla-led": "Pantalla LED en vivo",
  "dorsales-personalizados": "Dorsales personalizados",
  "video-meta": "Video de meta",
};

/** Whitelist del PASO 4 — opciones rápidas de contacto (checkboxes). Lo
    desconocido se FILTRA (sin ruido en la solicitud), nunca rechaza. */
const OPCIONES: Record<string, string> = {
  "alquilar-cronometraje": "Quiero alquilar/contratar el servicio de cronometraje",
  "llamenme": "Por favor llámenme",
  "propuesta-detallada": "Enviar propuesta detallada",
};

/** Whitelist del selector de puntos de control intermedios (checkbox
    acumulable «splits» — aplica a CUALQUIER recorrido; el valor viejo
    recorrido=«splits» de clientes anteriores también lo implica).
    Valor fuera de la whitelist → se ignora, sin rutas de error nuevas. */
const PUNTOS_CONTROL_VALIDOS = new Set(["1", "2", "3", "4", "5+"]);

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

export async function POST(request: NextRequest) {
  // Anti-spam del wizard público (3 solicitudes por 5 minutos por IP)
  const limit = rateLimit(request, {
    windowMs: 300,
    maxRequests: 3,
    keyPrefix: "cotizar",
  });
  if (!limit.success) {
    return NextResponse.json(
      {
        error:
          "Demasiadas solicitudes seguidas. Espera unos minutos e intenta de nuevo.",
      },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter || 300) } }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Solicitud inválida. Vuelve a armar tu cotización." },
        { status: 400 }
      );
    }

    // ── Whitelists server-side de los pasos 1-3 (claves estables) ──
    const modalidadKey = clean(body.modalidad, 30);
    const recorridoKey = clean(body.recorrido, 30);
    const volumenKey = clean(body.volumen, 30);
    const chipsKey = clean(body.chips, 30);
    const modalidad = MODALIDADES[modalidadKey];
    const recorrido = RECORRIDOS[recorridoKey];
    const volumen = VOLUMENES[volumenKey];
    const chips = CHIPS[chipsKey];
    if (!modalidad) {
      return NextResponse.json(
        { error: "Selecciona la modalidad de tu evento (paso 1)" },
        { status: 400 }
      );
    }
    if (!recorrido) {
      return NextResponse.json(
        { error: "Selecciona el tipo de recorrido (paso 2)" },
        { status: 400 }
      );
    }
    if (!volumen) {
      return NextResponse.json(
        { error: "Selecciona la cantidad estimada de atletas (paso 3)" },
        { status: 400 }
      );
    }
    if (!chips) {
      return NextResponse.json(
        { error: "Selecciona el tipo de chips (paso 3)" },
        { status: 400 }
      );
    }

    // Extras: array de claves conocidas (multi-selección del paso 3). Se
    // deduplica y se descarta lo desconocido — sin ruido en la solicitud.
    const extrasKeys: string[] = Array.isArray(body.extras)
      ? body.extras.map((e: unknown) => clean(e, 40)).filter(Boolean)
      : [];
    const extrasList: string[] = Array.from(new Set(extrasKeys)).filter(
      (k): k is string => Object.prototype.hasOwnProperty.call(EXTRAS, k)
    );
    const extrasLabels = extrasList.map((k) => EXTRAS[k]);
    const extrasJson = JSON.stringify(extrasList);

    // ── Paso 2 (opcional) — puntos de control intermedios: checkbox
    //    acumulable que funciona con CUALQUIER recorrido (Circuito o Punto a
    //    punto). El recorrido «splits» de clientes viejos también lo implica
    //    (compatibilidad). Valor fuera de la whitelist → se ignora (cero
    //    rutas de error nuevas para clientes viejos). ──
    const pideSplits =
      recorridoKey === "splits" ||
      body.splits === true ||
      body.splits === "true";
    let puntosControlLine = "";
    if (pideSplits) {
      const pc = clean(body.puntosControl, 2);
      if (PUNTOS_CONTROL_VALIDOS.has(pc)) {
        puntosControlLine = `Puntos de control: ${pc} intermedio${pc === "1" ? "" : "s"} (además de salida y meta)`;
      }
    }

    // ── Paso 4 (opcional) — opciones rápidas de contacto: claves conocidas,
    //    deduplicadas; lo desconocido se descarta sin romper el envío. ──
    const opcionesKeys: string[] = Array.isArray(body.opciones)
      ? body.opciones.map((e: unknown) => clean(e, 40)).filter(Boolean)
      : [];
    const opcionesList: string[] = Array.from(new Set(opcionesKeys)).filter(
      (k): k is string => Object.prototype.hasOwnProperty.call(OPCIONES, k)
    );
    const opcionesLabels = opcionesList.map((k) => OPCIONES[k]);

    // ── Paso 4 — Datos del organizador (reglas claras) ──
    const organizador = clean(body.organizador, 120);
    const clubEmpresa = clean(body.clubEmpresa, 120);
    const whatsapp = clean(body.whatsapp, 40);
    const correo = clean(body.correo, 200).toLowerCase();
    const fechaTentativa = clean(body.fechaTentativa, 40);
    const ciudadEstado = clean(body.ciudadEstado, 120);
    const notas = clean(body.notas, 2000);

    if (organizador.length < 2) {
      return NextResponse.json(
        { error: "Ingresa tu nombre o el del organizador (paso 4)" },
        { status: 400 }
      );
    }
    if (whatsapp.replace(/\D/g, "").length < 7) {
      return NextResponse.json(
        { error: "Ingresa un número de WhatsApp válido (paso 4)" },
        { status: 400 }
      );
    }
    if (!EMAIL_RE.test(correo)) {
      return NextResponse.json(
        { error: "Ingresa un correo válido (paso 4)" },
        { status: 400 }
      );
    }
    if (!fechaTentativa) {
      return NextResponse.json(
        { error: "Indica la fecha tentativa del evento (paso 4)" },
        { status: 400 }
      );
    }
    if (ciudadEstado.length < 2) {
      return NextResponse.json(
        { error: "Indica la ciudad/estado del evento (paso 4)" },
        { status: 400 }
      );
    }

    // ── Verificación humana Cloudflare Turnstile (igual que el contacto:
    //    producción obligatoria, dev/E2E degrada). El token de un solo uso
    //    se verifica DESPUÉS de la validación de campos. ──
    const turnstile = await verifyTurnstile(request, body.captchaToken);
    if (!turnstile.ok) {
      return turnstileErrorResponse(turnstile);
    }

    await getDb();

    // ── Resumen limpio (queda en `message`: es lo que muestra el panel y el
    //    cuerpo del correo) — SIN montos automáticos. ──
    const resumen = [
      `Modalidad: ${modalidad}`,
      `Recorrido: ${recorrido}`,
      puntosControlLine,
      `Volumen estimado: ${volumen}`,
      `Chips: ${chips}`,
      extrasLabels.length
        ? `Extras: ${extrasLabels.join(", ")}`
        : "Extras: ninguno",
      `Fecha tentativa: ${fechaTentativa}`,
      `Ciudad/Estado: ${ciudadEstado}`,
      clubEmpresa ? `Club/Empresa: ${clubEmpresa}` : "",
      notas ? `Notas del organizador: ${notas}` : "",
      opcionesLabels.length
        ? `Opciones rápidas: ${opcionesLabels.join(" · ")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    // ── 1) LA SOLICITUD SE GUARDA SIEMPRE (misma tabla del contacto) ──
    const saved = await db.quoteRequest.create({
      data: {
        name: organizador,
        email: correo,
        phone: whatsapp,
        asunto: "cotiza-evento",
        message: resumen,
        disciplina: modalidad,
        recorrido,
        cantidadAtletas: volumen,
        chips,
        extras: extrasJson,
        fechaEstimada: fechaTentativa,
        ciudad: ciudadEstado,
        // Club/empresa (opcional del wizard) reutiliza la columna EXISTENTE
        // del contacto — cero cambios de esquema.
        rifEmpresa: clubEmpresa,
        eventType: "",
      },
    });

    // ── 2) Copia por correo al equipo (misma máquina del contacto) ──
    let emailStatus = "error";
    let emailError = "";
    try {
      const mail = await sendQuoteRequestEmail({
        name: organizador,
        email: correo,
        phone: whatsapp,
        asunto: "cotiza-evento",
        message: resumen,
        cedula: "",
        rifEmpresa: "",
        fechaEstimada: fechaTentativa,
        ciudad: ciudadEstado,
        disciplina: modalidad,
        cantidadAtletas: volumen,
        eventoSlug: "",
        eventoNombre: "",
        receivedAt: saved.createdAt.toISOString(),
      });
      emailStatus = mail.sent ? "sent" : mail.skipped ? "skipped" : "error";
      emailError = mail.error ? mail.error.slice(0, 300) : "";
    } catch (mailErr) {
      emailError = String(mailErr).slice(0, 300);
    }
    if (emailStatus !== "sent") {
      await db.quoteRequest
        .update({ where: { id: saved.id }, data: { emailStatus, emailError } })
        .catch(() => {});
    }

    // ── 3) Enlace de WhatsApp con los datos pre-cargados ──
    const waText = [
      `¡Hola VzlaBike and Run! Quiero cotizar mi evento 🏁`,
      ``,
      `Organizador: ${organizador}`,
      `WhatsApp: ${whatsapp}`,
      `Correo: ${correo}`,
      ``,
      resumen,
    ].join("\n");
    const waLink = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(waText)}`;

    console.log(
      `[API cotizar] solicitud registrada ${saved.id} — ${organizador} <${correo}> modalidad=${modalidadKey} recorrido=${recorridoKey} volumen=${volumenKey} puntos=${puntosControlLine ? "sí" : "no"} opciones=${opcionesList.length} correo=${emailStatus}`
    );

    return NextResponse.json({
      ok: true,
      id: saved.id,
      waLink,
      emailStatus,
    });
  } catch (err) {
    console.error("[API cotizar] error:", err);
    return NextResponse.json(
      {
        error:
          "No pudimos registrar tu cotización. Intenta de nuevo en unos minutos.",
      },
      { status: 500 }
    );
  }
}
