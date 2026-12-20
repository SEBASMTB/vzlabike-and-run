/**
 * Verificación SERVER-SIDE OBLIGATORIA de Cloudflare Turnstile.
 *
 * Se aplica en los formularios públicos de VBR:
 *  - POST /api/auth/registrarse            (registro de cuenta)
 *  - POST /api/auth/verificar-correo/reenviar (reenvío de verificación)
 *  - POST /api/events/[slug]/register      (inscripción individual)
 *  - POST /api/events/[slug]/register-dupla (inscripción dupla)
 *  - POST /api/events/[slug]/register-group (inscripción grupal)
 *
 * Comportamiento (fail-closed en producción):
 *  - Con TURNSTILE_SECRET_KEY configurada (Vercel Production): el token del
 *    widget es OBLIGATORIO y se valida contra siteverify de Cloudflare.
 *    Token ausente, reutilizado (los tokens son de un solo uso) o inválido
 *    → la solicitud se rechaza con 400.
 *  - Sin TURNSTILE_SECRET_KEY (p. ej. desarrollo/E2E local): se degrada de
 *    forma controlada dejando pasar la solicitud (con warning en el log)
 *    para no romper los flujos locales — en producción la clave siempre
 *    está presente, así que la verificación siempre es obligatoria.
 *
 * El widget cliente vive en src/components/TurnstileWidget.tsx.
 */
import { NextResponse } from "next/server";

const SITEVERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export interface TurnstileCheck {
  ok: boolean;
  /** HTTP status sugerido para la respuesta de rechazo (0 si ok) */
  status: number;
  /** Mensaje user-facing para la respuesta JSON */
  message: string;
}

export function turnstileConfigured(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY);
}

/** Traduce los códigos de error de siteverify a un mensaje claro. */
function turnstileErrorMessage(codes: string[]): string {
  if (
    codes.includes("timeout-or-duplicate") ||
    codes.includes("invalid-input-response")
  ) {
    return "La verificación humana expiró o ya fue usada: completa el captcha «No soy un robot» de nuevo e intenta otra vez.";
  }
  return "La verificación humana falló. Completa el captcha «No soy un robot» e intenta de nuevo.";
}

/**
 * Verifica el token de Turnstile de una solicitud.
 *
 * @param request Solicitud entrante (para extraer la IP del visitante)
 * @param token   Valor `captchaToken` del body (string | undefined)
 */
export async function verifyTurnstile(
  request: Request,
  token: unknown
): Promise<TurnstileCheck> {
  const secret = process.env.TURNSTILE_SECRET_KEY;

  if (!secret) {
    // Solo entornos sin configurar (dev/E2E local). En producción la clave
    // existe → este bloque jamás se ejecuta y la verificación es obligatoria.
    console.warn(
      "[turnstile] TURNSTILE_SECRET_KEY no configurada: la verificación humana está DESACTIVADA en este entorno."
    );
    return { ok: true, status: 0, message: "" };
  }

  const responseToken = typeof token === "string" ? token.trim() : "";
  if (!responseToken) {
    return {
      ok: false,
      status: 400,
      message:
        "Falta la verificación humana: completa el captcha «No soy un robot» y vuelve a intentarlo.",
    };
  }

  // IP real del visitante (Vercel/Cloudflare la exponen en estos headers)
  const ip = (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0] ||
    ""
  ).trim();

  try {
    const params = new URLSearchParams({ secret, response: responseToken });
    if (ip) params.set("remoteip", ip);

    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      body: params,
      cache: "no-store",
    });
    const data = (await res.json().catch(() => null)) as {
      success?: boolean;
      "error-codes"?: string[];
    } | null;

    if (data && data.success === true) {
      return { ok: true, status: 0, message: "" };
    }

    const codes = Array.isArray(data?.["error-codes"])
      ? data!["error-codes"]!
      : [];
    console.error(
      `[turnstile] verificación rechazada por Cloudflare: ${codes.join(", ") || "(sin códigos)"}`
    );
    return { ok: false, status: 400, message: turnstileErrorMessage(codes) };
  } catch (err) {
    // Fail-closed: si no podemos consultar a Cloudflare, se rechaza.
    console.error("[turnstile] error de red contra siteverify:", err);
    return {
      ok: false,
      status: 502,
      message:
        "No pudimos validar la verificación humana en este momento. Intenta de nuevo en unos segundos.",
    };
  }
}

/** Convierte un TurnstileCheck fallido en la respuesta JSON del endpoint. */
export function turnstileErrorResponse(check: TurnstileCheck): NextResponse {
  return NextResponse.json({ error: check.message }, { status: check.status });
}
