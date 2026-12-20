import { db, getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { sendQuoteRequestEmail } from "@/lib/email";
import { verifyTurnstile, turnstileErrorResponse } from "@/lib/turnstile";
import {
  ASUNTOS_SET,
  ASUNTOS_COMERCIALES,
} from "@/lib/contacto-asuntos";

/**
 * API: /api/presupuesto  (público)
 *
 * POST → registra la solicitud del formulario de CONTACTO de la landing
 * (sección "Contáctanos", alcanzada desde el footer, el header y los botones
 * del hero). El formulario lleva un SELECTOR DE ASUNTO con 3 grupos
 * (Atleta/Inscripciones, Comercial/B2B, Otros — catálogo único en
 * src/lib/contacto-asuntos.ts).
 *
 * Flujo:
 *  1. Rate limit anti-spam (3 solicitudes por 5 min por IP).
 *  2. Validación de los datos (misma regla que el cliente).
 *  3. VERIFICACIÓN HUMANA Cloudflare Turnstile (obligatoria en producción
 *     con TURNSTILE_SECRET_KEY: token ausente/reutilizado/inválido → 400;
 *     sin clave —dev/E2E— degrada igual que el resto de formularios).
 *  4. Campos CONDICIONALES: los asuntos comerciales (cronometraje, organizar
 *     evento, alquiler de infraestructura, inscripciones corporativas)
 *     exigen cédula, RIF/empresa, fecha estimada, ciudad, disciplina y
 *     cantidad estimada de atletas → filtrar cotizaciones serias desde el
 *     primer contacto. «Consulta sobre evento específico» exige el evento
 *     (selector dinámico de eventos activos).
 *  5. Se GUARDA la solicitud en la tabla QuoteRequest (la fila es la fuente
 *     de verdad — jamás se pierde una solicitud aunque el correo falle) y se
 *     intenta enviar el aviso por correo al equipo con el ASUNTO elegido en
 *     el SUBJECT (Resend, la misma del resto de la aplicación). Sin
 *     RESEND_API_KEY el aviso se SALTA (emailStatus='skipped') y la
 *     respuesta sigue siendo ok.
 *
 * Estado del aviso en la fila: emailStatus = 'sent' | 'skipped' | 'error'.
 *
 * CONFIGURACIÓN DE CORREO:
 *  - QUOTE_EMAIL_TO   → correo(es) destino del aviso (separados por coma).
 *    Vacío → se usa FROM_EMAIL (el correo del servidor configurado).
 *  - QUOTE_FROM_EMAIL → remitente del aviso. Vacío → FROM_EMAIL, el MISMO
 *    remitente verificado que usan los correos de inscripción.
 *  - RESEND_API_KEY   → la misma clave que usan los demás correos.
 *
 * Respuestas:
 *  - 200 { ok:true, id, emailStatus }        → guardada (aviso enviado o omitido)
 *  - 400 { error }                            → validación / Turnstile
 *  - 429 { error }                            → anti-spam (3 por 5 min por IP)
 *  - 500 { error }                            → fallo al guardar en BD
 */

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
    const message = clean(body.message, 4000);
    // Asunto: clave estable del catálogo (whitelist server-side — nunca se
    // acepta texto libre como asunto).
    const asunto = clean(body.asunto, 40).toLowerCase();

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
    if (!ASUNTOS_SET.has(asunto)) {
      return NextResponse.json(
        { error: "Selecciona un asunto válido" },
        { status: 400 }
      );
    }
    if (message.length < 10) {
      return NextResponse.json(
        { error: "El mensaje debe tener al menos 10 caracteres" },
        { status: 400 }
      );
    }

    // ── Campos condicionales (se limpian SIEMPRE; se exigen solo para los
    //    asuntos comerciales y la consulta de evento) ──
    const cedula = clean(body.cedula, 40);
    const rifEmpresa = clean(body.rifEmpresa, 120);
    const fechaEstimada = clean(body.fechaEstimada, 40);
    const ciudad = clean(body.ciudad, 80);
    const disciplina = clean(body.disciplina, 60);
    const cantidadAtletas = clean(body.cantidadAtletas, 40);
    const eventoSlug = clean(body.eventoSlug, 200);
    const eventoNombre = clean(body.eventoNombre, 200);

    if (ASUNTOS_COMERCIALES.has(asunto)) {
      // Filtro de cotizaciones serias: los 6 datos del evento son obligatorios
      if (!cedula) {
        return NextResponse.json(
          { error: "Ingresa tu cédula (o la de la persona de contacto)" },
          { status: 400 }
        );
      }
      if (!rifEmpresa) {
        return NextResponse.json(
          { error: "Ingresa el RIF o el nombre de la empresa / club" },
          { status: 400 }
        );
      }
      if (!fechaEstimada) {
        return NextResponse.json(
          { error: "Indica la fecha estimada del evento" },
          { status: 400 }
        );
      }
      if (!ciudad) {
        return NextResponse.json(
          { error: "Indica la ciudad del evento" },
          { status: 400 }
        );
      }
      if (!disciplina) {
        return NextResponse.json(
          { error: "Indica la disciplina del evento" },
          { status: 400 }
        );
      }
      if (!cantidadAtletas) {
        return NextResponse.json(
          { error: "Indica la cantidad estimada de atletas" },
          { status: 400 }
        );
      }
    }
    if (asunto === "consulta-evento" && !eventoSlug) {
      return NextResponse.json(
        { error: "Selecciona el evento de tu consulta" },
        { status: 400 }
      );
    }

    // ── Verificación humana Cloudflare Turnstile (DESPUÉS de la validación
    //    de campos: un formulario incompleto no consume el token de un solo
    //    uso). En producción el token es OBLIGATORIO. ──
    const turnstile = await verifyTurnstile(request, body.captchaToken);
    if (!turnstile.ok) {
      return turnstileErrorResponse(turnstile);
    }

    await getDb();

    // ── 1) LA SOLICITUD SE GUARDA SIEMPRE (fuente de verdad) ──
    // eventType queda vacío en las nuevas filas: el selector «tipo de evento»
    // fue reemplazado por el catálogo de asuntos (columna legado).
    const saved = await db.quoteRequest.create({
      data: {
        name,
        email,
        phone,
        asunto,
        message,
        cedula,
        rifEmpresa,
        fechaEstimada,
        ciudad,
        disciplina,
        cantidadAtletas,
        eventoSlug,
        eventoNombre,
        eventType: "",
      },
    });

    // ── 2) Copia por correo al equipo (config de prueba; opcional) ──
    // El SUBJECT lleva el asunto elegido en español (asuntoLabelEs) — ver
    // buildQuoteEmailSubject en src/lib/email.ts.
    let emailStatus = "error";
    let emailError = "";
    try {
      const mail = await sendQuoteRequestEmail({
        name,
        email,
        phone,
        asunto,
        message,
        cedula,
        rifEmpresa,
        fechaEstimada,
        ciudad,
        disciplina,
        cantidadAtletas,
        eventoSlug,
        eventoNombre,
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
      `[API presupuesto] solicitud registrada ${saved.id} — ${name} <${email}> asunto=${asunto} correo=${emailStatus}`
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
