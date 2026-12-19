/**
 * POST /api/auth/registrarse
 *
 * Registro de cuenta de la comunidad VBR con VERIFICACIÓN DE CORREO.
 *
 * Flujo:
 * 0. La cuenta se crea NO VERIFICADA (emailVerified=false) + token único de
 *    confirmación (24 h, un solo uso) y se envía automáticamente el correo
 *    «Confirmar mi cuenta» (Resend). La respuesta NO inicia sesión: el login
 *    queda bloqueado (403 needsVerification) hasta confirmar el enlace.
 *
 * Vinculación por documento de identidad:
 * 1. Se recibe { nombre, apellido?, email, password, documentType?, cedula }.
 *    documentType: CEDULA (V venezolano) / EXTRANJERO (E) / PASAPORTE / OTRO —
 *    corredores internacionales (Colombia y resto del mundo) registran su
 *    cuenta con pasaporte o extranjería SIN bloqueos de formato venezolano.
 * 2. Si el documento existe en la tabla Runner (4.000 corredores iniciales
 *    y lotes futuros), se VINCULA la cuenta al Runner: el historial de
 *    inscripciones y la ficha personal se despliegan al instante en
 *    "Mi Perfil" (al confirmar el correo) y el formulario de inscripción se
 *    auto-completa. La búsqueda es TOLERANTE por variantes de formato
 *    ("V12345678", "12345678", "V-12345678", "E-12345678", "12.345.678"…).
 * 3. Si el documento NO existe, la cuenta se crea sin vinculación: cuando
 *    el organizador importe sus datos (scripts/import-runners.ts) o el
 *    corredor complete su ficha en Mi Perfil, quedará vinculada.
 *
 * Reglas de privacidad:
 * - El documento NUNCA puede vincularse a dos cuentas: si ya está tomado
 *   por otro usuario se rechaza con error claro.
 * - Si el Runner vinculado no tiene email, se rellena con el de la cuenta.
 */
import { NextRequest, NextResponse } from "next/server";
import { db, getDb } from "@/lib/db";
import {
  hashPassword,
} from "@/lib/user-auth";
import {
  cedulaVariants,
  finalizeDocument,
  inferDocumentType,
} from "@/lib/cedula";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { verifyTurnstile, turnstileErrorResponse } from "@/lib/turnstile";
import {
  generateVerificationToken,
  hashVerificationToken,
  verificationTokenExpiry,
} from "@/lib/email-verification";
import {
  generateResetToken,
  hashResetToken,
  resetTokenExpiry,
} from "@/lib/password-reset";
import {
  sendEmailVerificationEmail,
  sendPasswordResetEmail,
} from "@/lib/email";

export async function POST(request: NextRequest) {
  try {
    // Límite dedicado anti-spam de cuentas: 8/min por IP
    // (antes usaba el límite general de 60/min)
    const limit = rateLimit(request, RATE_LIMITS.userRegister);
    if (!limit.success) {
      return NextResponse.json(
        { error: "Demasiadas solicitudes. Intenta de nuevo en unos minutos." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
      );
    }

    // Asegura init/DDL de BD también en desarrollo
    await getDb();

    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
    }

    // ── Verificación humana OBLIGATORIA (Cloudflare Turnstile) ──
    // Primero que cualquier consulta de BD: gate anti-spam para el alta de
    // cuentas y para los mensajes de «correo/documento ya registrado».
    const turnstile = await verifyTurnstile(request, body.captchaToken);
    if (!turnstile.ok) {
      return turnstileErrorResponse(turnstile);
    }

    const nombre = String(body.nombre || "").trim();
    const apellido = String(body.apellido || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");

    // ── Tipo de documento (V/E/P/Otro) — misma validación de PATCH /api/auth/me ──
    const docTypeReq =
      typeof body.documentType === "string"
        ? body.documentType.trim().toUpperCase()
        : "";
    const docTypeValido = [
      "CEDULA",
      "EXTRANJERO",
      "PASAPORTE",
      "OTRO",
    ].includes(docTypeReq)
      ? docTypeReq
      : "";

    // Documento FINAL canónico: la letra del tipo elegido se antepone SOLO
    // cuando el usuario escribió dígitos pelados ("12345678" + V → "V12345678",
    // + E → "E12345678"); pasaporte/documento extranjero con letras se respeta
    // limpio ("AB123456" → "AB123456") — el alta NUNCA se bloquea por formato.
    // Sin tipo explícito, se infiere del valor escrito (E…/P…/dígitos).
    const cedulaRaw = String(body.cedula || "").trim();
    const cedula = cedulaRaw
      ? finalizeDocument(docTypeValido || inferDocumentType(cedulaRaw), cedulaRaw)
      : "";

    // --- Validaciones ---
    if (!nombre || !email || !password) {
      return NextResponse.json(
        { error: "Nombre, correo y contraseña son obligatorios" },
        { status: 400 }
      );
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "El correo electrónico no es válido" },
        { status: 400 }
      );
    }
    if (password.length < 6) {
      return NextResponse.json(
        { error: "La contraseña debe tener al menos 6 caracteres" },
        { status: 400 }
      );
    }
    if (!cedula || cedula.length < 5) {
      return NextResponse.json(
        {
          error:
            "El documento de identidad es obligatorio: con él vinculamos tu historial deportivo",
        },
        { status: 400 }
      );
    }

    // --- Correo ya registrado ---
    const existingEmail = await db.user.findUnique({ where: { email } });
    if (existingEmail) {
      // Cuenta RESTRINGIDA por el organizador: mensaje claro y profesional
      // SIEMPRE (tenga o no contraseña) — nunca se filtra si tiene clave.
      if (existingEmail.blocked) {
        return NextResponse.json(
          {
            error:
              "Tu cuenta está temporalmente restringida por el organizador. Contáctanos por WhatsApp o con el equipo del evento para revisarlo y desbloquearla.",
            blocked: true,
          },
          { status: 403 }
        );
      }
      // Cuenta IMPORTADA por el organizador SIN CONTRASEÑA (passwordHash=""):
      // NO duplicamos el registro ni mostramos un error confuso — generamos
      // el enlace de activación (flujo estándar de recuperación, 1 h, un solo
      // uso) y lo enviamos al correo: al crear su contraseña la cuenta queda
      // activa con su ficha e inscripciones precargadas.
      if (existingEmail.passwordHash === "") {
        await db.passwordResetToken.updateMany({
          where: { userId: existingEmail.id, usedAt: null },
          data: { usedAt: new Date() },
        });
        const actToken = generateResetToken();
        await db.passwordResetToken.create({
          data: {
            userId: existingEmail.id,
            tokenHash: hashResetToken(actToken),
            expiresAt: resetTokenExpiry(),
          },
        });
        const actOrigin =
          process.env.NEXT_PUBLIC_BASE_URL || new URL(request.url).origin;
        const activationUrl = `${actOrigin.replace(/\/$/, "")}/restablecer-contrasena?token=${encodeURIComponent(actToken)}`;
        const actMail = await sendPasswordResetEmail({
          email: existingEmail.email,
          nombre: existingEmail.nombre,
          resetUrl: activationUrl,
        });
        if (!actMail.sent) {
          console.error(
            `[auth/registrarse] enlace de activación NO enviado a ${email} (${actMail.error || "desconocido"}). Enlace de respaldo: ${activationUrl}`
          );
        }
        return NextResponse.json({
          ok: true,
          activationSent: true,
          activationSentMail: actMail.sent,
          message:
            "Ya estás pre-registrado por el organizador (sin duplicar tu registro). Te enviamos un enlace a tu correo para crear tu contraseña y activar tu cuenta: al entrar verás tu ficha e inscripciones ya cargadas.",
        });
      }
      return NextResponse.json(
        {
          error:
            "Ya existe una cuenta con este correo. Inicia sesión o recupera tu acceso.",
        },
        { status: 409 }
      );
    }

    // ── Buscar Runner histórico por documento — búsqueda TOLERANTE por
    // variantes de formato: el histórico guarda el documento tal como se
    // escribió en cada inscripción ("V12345678", "12345678", "V-12345678",
    // "E-12345678", "12.345.678"…). Se buscan las variantes del documento
    // FINAL (con su letra V/E si aplicó) Y las del valor crudo escrito —
    // así corredores nacionales e internacionales vinculan su historial
    // VBR sin bloqueos, haya quedado guardado en cualquiera de esos formatos.
    const variants = [
      ...new Set([...cedulaVariants(cedula), ...cedulaVariants(cedulaRaw)]),
    ];
    const runner =
      variants.length > 0
        ? await db.runner.findFirst({
            where: { OR: variants.map((v) => ({ cedula: v })) },
          })
        : null;

    // ── Documento ya vinculado a otra cuenta ──
    const existingByCedula = runner
      ? await db.user.findFirst({ where: { runnerId: runner.id } })
      : null;
    if (existingByCedula) {
      // ¿Está restringida esa cuenta? Mensaje claro sin exponer datos
      if (existingByCedula.blocked) {
        return NextResponse.json(
          {
            error:
              "Tu cuenta está temporalmente restringida por el organizador. Contáctanos por WhatsApp o con el equipo del evento para revisarlo y desbloquearla.",
            blocked: true,
          },
          { status: 403 }
        );
      }
      return NextResponse.json(
        {
          error:
            "Este documento ya está vinculado a otra cuenta. Inicia sesión con el correo registrado o escríbenos por WhatsApp.",
        },
        { status: 409 }
      );
    }

    // --- Crear cuenta NO VERIFICADA (passwordHash con scrypt) ---
    // emailVerified=false: la cuenta queda inactiva hasta que el corredor
    // confirme su correo con el enlace enviado (verificación 24 h).
    const displayName = apellido ? `${nombre} ${apellido}`.trim() : nombre;
    const user = await db.user.create({
      data: {
        email,
        passwordHash: hashPassword(password),
        nombre: displayName,
        role: "user",
        emailVerified: false,
        runnerId: runner ? runner.id : null,
      },
      select: { id: true, email: true, nombre: true, runnerId: true },
    });

    // Si el Runner histórico no tenía email, se rellena con el de la cuenta
    if (runner && !runner.email) {
      await db.runner.update({
        where: { id: runner.id },
        data: { email },
      });
    }

    // ── Token de verificación (24 h, un solo uso) ──
    // En la BD solo se guarda el hash SHA-256; el token crudo vive
    // únicamente en el enlace «/verificar-correo?token=…» del correo.
    const verifyToken = generateVerificationToken();
    await db.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: hashVerificationToken(verifyToken),
        expiresAt: verificationTokenExpiry(),
      },
    });

    // Origen real de la request (en Vercel es la URL pública del deploy);
    // NEXT_PUBLIC_BASE_URL tiene prioridad si está configurado.
    const origin =
      process.env.NEXT_PUBLIC_BASE_URL || new URL(request.url).origin;
    const verificationUrl = `${origin.replace(/\/$/, "")}/verificar-correo?token=${encodeURIComponent(verifyToken)}`;

    // Envío automático del correo de confirmación. El registro NUNCA falla
    // por el correo: si el envío no puede hacerse el usuario puede pulsar
    // «Reenviar enlace» (y la URL queda en el log del servidor como respaldo).
    const mail = await sendEmailVerificationEmail({
      email: user.email,
      nombre: user.nombre,
      verificationUrl,
    });
    if (!mail.sent) {
      console.error(
        `[auth/registrarse] correo de verificación NO enviado a ${email} (${mail.error || "desconocido"}). Enlace de respaldo: ${verificationUrl}`
      );
    }

    // ── SIN sesión: la cuenta se activa al confirmar el correo ──
    // El login queda bloqueado (403 needsVerification) hasta la confirmación.
    const response = NextResponse.json({
      ok: true,
      verificationRequired: true,
      verificationSent: mail.sent,
      linked: Boolean(runner),
      runner: runner
        ? { nombres: runner.nombres, apellidos: runner.apellidos }
        : null,
      // SOLO desarrollo/E2E (NODE_ENV !== "production") y con el servicio de
      // correo sin configurar: permite probar el ciclo completo sin Resend.
      // En producción JAMÁS se expone el token.
      ...(mail.sent
        ? {}
        : process.env.NODE_ENV !== "production"
          ? { devVerificationUrl: verificationUrl }
          : {}),
    });
    return response;
  } catch (err) {
    console.error("[auth/registrarse]", err);
    return NextResponse.json(
      { error: "No pudimos crear tu cuenta. Intenta de nuevo." },
      { status: 500 }
    );
  }
}
