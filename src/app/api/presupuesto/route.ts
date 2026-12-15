import { db, getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { sendQuoteRequestEmail } from "@/lib/email";

/**
 * API: /api/presupuesto  (público)
 *
 * POST → registra la solicitud del formulario "Solicitar Presupuesto"
 * (sección de contacto de la landing, alcanzada desde los botones del
 * header y del hero).
 *
 * Flujo: se valida el formulario, se GUARDA la solicitud en la tabla
 * QuoteRequest (la fila es la fuente de verdad — jamás se pierde una
 * solicitud aunque el correo falle) y se intenta enviar el aviso por
 * correo al equipo con la configuración de prueba actual (Resend, la misma
 * del resto de la aplicación). Sin RESEND_API_KEY el aviso se SALTA
 * (emailStatus='skipped') y la respuesta sigue siendo ok: la solicitud
 * quedó registrada.
 *
 * Estado del aviso en la fila: emailStatus = 'sent' | 'skipped' | 'error'.
 *
 * CONFIGURACIÓN DE CORREO (para cuando se indique el destinatario final):
 *  - QUOTE_EMAIL_TO   → correo(es) destino del aviso (separados por coma).
 *    Vacío → se usa FROM_EMAIL (el correo del servidor configurado).
 *  - QUOTE_FROM_EMAIL → remitente del aviso. Vacío → FROM_EMAIL, el MISMO
 *    remitente verificado que usan los correos de inscripción (definirlo
 *    solo si apunta a un remitente verificado en Resend).
 *  - RESEND_API_KEY   → la misma clave de prueba que usan los demás correos.
 *
 * Respuestas:
 *  - 200 { ok:true, id, emailStatus }        → guardada (aviso enviado o omitido)
 *  - 400 { error }                            → validación del formulario
 *  - 429 { error }                            → anti-spam (3 por 5 min por IP)
 *  - 500 { error }                            → fallo al guardar en BD
 */

const EVENT_TYPES = new Set(["carrera", "triatlon", "mtb", "virtual", "otro"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

export async function POST(request: NextRequest) {
  // Anti-spam del formulario público (3 solicitudes por 5 minutos por IP)
  const limit = rateLimit(request, RATE_LIMITS.presupuesto);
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
        { error: "Solicitud inválida. Revisa los datos del formulario." },
        { status: 400 }
      );
    }

    // ── Validación (misma regla que el cliente) ──
    const name = clean(body.name, 120);
    const email = clean(body.email, 200).toLowerCase();
    const phone = clean(body.phone, 40);
    const eventType = clean(body.eventType, 20).toLowerCase();
    const message = clean(body.message, 4000);

    if (name.length < 2) {
      return NextResponse.json({ error: "Ingresa tu nombre" }, { status: 400 });
    }
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json(
        { error: "Ingresa un correo válido" },
        { status: 400 }
      );
    }
    if (phone.replace(/\D/g, "").length < 7) {
      return NextResponse.json(
        { error: "Ingresa un teléfono válido" },
        { status: 400 }
      );
    }
    if (!EVENT_TYPES.has(eventType)) {
      return NextResponse.json(
        { error: "Selecciona el tipo de evento" },
        { status: 400 }
      );
    }
    if (message.length < 10) {
      return NextResponse.json(
        { error: "El mensaje debe tener al menos 10 caracteres" },
        { status: 400 }
      );
    }

    await getDb();

    // ── 1) LA SOLICITUD SE GUARDA SIEMPRE (fuente de verdad) ──
    const saved = await db.quoteRequest.create({
      data: { name, email, phone, eventType, message },
    });

    // ── 2) Copia por correo al equipo (config de prueba; opcional) ──
    let emailStatus = "error";
    let emailError = "";
    try {
      const mail = await sendQuoteRequestEmail({
        name,
        email,
        phone,
        eventType,
        message,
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

    console.log(
      `[API presupuesto] solicitud registrada ${saved.id} — ${name} <${email}> tipo=${eventType} correo=${emailStatus}`
    );

    return NextResponse.json({
      ok: true,
      id: saved.id,
      emailStatus,
    });
  } catch (err) {
    console.error("[API presupuesto] error:", err);
    return NextResponse.json(
      {
        error:
          "No pudimos registrar tu solicitud. Intenta de nuevo en unos minutos.",
      },
      { status: 500 }
    );
  }
}
