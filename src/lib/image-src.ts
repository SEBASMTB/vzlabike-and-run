/**
 * Utilidades compartidas para las URLs/imágenes de los eventos.
 *
 * ── Por qué existe ──
 * (1) Saneo de basura histórica en la BD: en producción quedó guardado el
 *     STRING literal "null" en bannerVerticalUrl de algunos eventos (un
 *     guardado antiguo del panel lo serializó con String(null)). Como ese
 *     string es "truthy", la ficha lo trataba como una URL real y en móvil
 *     el <picture><source srcSet="null"> pedía GET /null → 404 → el banner
 *     DESAPARECÍA solo en el celular. safeImageSrc() devuelve "" para esos
 *     literales (y para null/undefined/vacío) → la ficha cae al banner
 *     principal sin montar <source> inválidos.
 *
 * (2) Slugs con ESPACIO (p. ej. "media-maraton-internacional-de-san
 *     sebastian"): una URL sin codificar dentro de srcSet ROMPE el parser
 *     de candidatas (el espacio es el separador entre candidatas) → el
 *     navegador pedía una URL truncada → 404 en móvil. eventImageUrl()
 *     codifica SIEMPRE el slug con encodeURIComponent — en un atributo src
 *     normal el navegador escapaba el espacio solo, pero en srcSet no.
 *
 * Funciones PURAS, sin dependencias — reutilizables por la ficha del
 * evento, la cartelera (EventCard / eventos/page.tsx) y la API.
 */

const BROKEN_LITERALS = new Set(["null", "undefined"]);

/**
 * Devuelve la URL de imagen utilizable por <img src> / <source srcSet>.
 * "" (vacío) cuando el valor es null/undefined/vacío o el literal "null"/
 * "undefined" guardado por guardados antiguos del panel — nunca devuelve
 * basura que el navegador intente descargar.
 */
export function safeImageSrc(value: unknown): string {
  if (typeof value !== "string") return "";
  const v = value.trim();
  if (!v || BROKEN_LITERALS.has(v.toLowerCase())) return "";
  return v;
}

/**
 * URL cacheable del endpoint binario de imágenes del evento
 * (/api/events/[slug]/image?variant=...) con el slug SIEMPRE codificado:
 * los espacios de slugs históricos rompían srcSet en móvil (404).
 */
export function eventImageUrl(
  slug: string,
  variant: string = "main",
  version?: string
): string {
  const v = encodeURIComponent(String(version ?? ""));
  return `/api/events/${encodeURIComponent(
    String(slug ?? "")
  )}/image?variant=${variant}&v=${v}`;
}
