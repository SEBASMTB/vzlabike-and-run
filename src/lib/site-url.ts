/**
 * Origen PÚBLICO del sitio derivado de la PETICIÓN entrante.
 *
 * Los correos automáticos (aprobación con su paquete de liberación +
 * reglamento y «Ver detalles del evento») deben apuntar al MISMO dominio
 * desde el que el organizador ejecutó la acción: si la app corre en el
 * dominio Vercel, en un dominio propio o en un preview, los enlaces del
 * correo siempre llevan ahí — sin depender de variables de entorno.
 *
 * - `request.nextUrl.origin` refleja el dominio público (Next lo construye
 *   desde x-forwarded-host/proto en producción).
 * - SANEAMIENTO: solo se acepta un http(s) con host; cualquier valor raro,
 *   vacío o que lance → undefined y el call-site cae al fallback de
 *   APP_BASE_URL / SITE_URL (comportamiento seguro de siempre).
 *
 * Tipo estructural minimalista (compatible con NextRequest) para poder
 * probarlo en unit tests sin el runtime de Next.
 */

interface SiteUrlRequestLike {
  nextUrl?: { origin?: string };
}

export function siteOriginFromRequest(
  request: SiteUrlRequestLike | null | undefined
): string | undefined {
  try {
    const origin = request?.nextUrl?.origin;
    if (
      typeof origin === "string" &&
      /^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin)
    ) {
      return origin.replace(/\/+$/, "");
    }
  } catch {
    // petición sin URL utilizable → undefined (fallback del call-site)
  }
  return undefined;
}
