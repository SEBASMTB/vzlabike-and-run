/**
 * POST /api/auth/registrarse
 *
 * Registro de cuenta de la comunidad VBR.
 *
 * Flujo de vinculación por documento de identidad:
 * 1. Se recibe { nombre, apellido?, email, password, documentType?, cedula }.
 *    documentType: CEDULA (V venezolano) / EXTRANJERO (E) / PASAPORTE / OTRO —
 *    corredores internacionales (Colombia y resto del mundo) registran su
 *    cuenta con pasaporte o extranjería SIN bloqueos de formato venezolano.
 * 2. Si el documento existe en la tabla Runner (4.000 corredores iniciales
 *    y lotes futuros), se VINCULA la cuenta al Runner: el historial de
 *    inscripciones y la ficha personal se despliegan al instante en
 *    "Mi Perfil" y el formulario de inscripción se auto-completa. La
 *    búsqueda es TOLERANTE por variantes de formato ("V12345678",
 *    "12345678", "V-12345678", "E-12345678", "12.345.678"…).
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
  createUserToken,
  hashPassword,
  setSessionCookie,
} from "@/lib/user-auth";
import {
  cedulaVariants,
  finalizeDocument,
  inferDocumentType,
} from "@/lib/cedula";
import { rateLimit, RATE_LIMITS } from "@/lib/rate-limit";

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
      return NextResponse.json(
        {
          error:
            "Este documento ya está vinculado a otra cuenta. Inicia sesión con el correo registrado o escríbenos por WhatsApp.",
        },
        { status: 409 }
      );
    }

    // --- Crear cuenta (passwordHash con scrypt) ---
    const displayName = apellido ? `${nombre} ${apellido}`.trim() : nombre;
    const user = await db.user.create({
      data: {
        email,
        passwordHash: hashPassword(password),
        nombre: displayName,
        role: "user",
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

    // --- Sesión iniciada de inmediato ---
    const token = createUserToken(user.id);
    const response = NextResponse.json({
      ok: true,
      linked: Boolean(runner),
      runner: runner
        ? { nombres: runner.nombres, apellidos: runner.apellidos }
        : null,
      user: { id: user.id, email: user.email, nombre: user.nombre },
    });
    return setSessionCookie(response, token);
  } catch (err) {
    console.error("[auth/registrarse]", err);
    return NextResponse.json(
      { error: "No pudimos crear tu cuenta. Intenta de nuevo." },
      { status: 500 }
    );
  }
}
