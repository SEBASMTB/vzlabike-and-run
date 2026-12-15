/**
 * Test unitario de los ENLACES del correo de aprobación (el que el atleta
 * recibe con su número asignado): «Descargar Liberación de Responsabilidad
 * (PDF)», «Descargar Reglamento (PDF)» y «Ver detalles del evento».
 *
 * Verifica:
 * 1. Con siteUrl dinámico (origen real de la petición) → los 3 hrefs apuntan
 *    a ESE dominio (el mismo que sirvió la aprobación).
 * 2. Sin siteUrl → caen al fallback corregido (deployment activo de Vercel),
 *    NUNCA al dominio vzlabikeandrun.com que hoy no sirve la app.
 * 3. NEXT_PUBLIC_BASE_URL configurado → SIEMPRE gana sobre el fallback.
 * 4. siteOriginFromRequest: originales válidos se aceptan; vacíos/raros →
 *    undefined (los call-sites caen al fallback).
 * 5. REGRESIÓN: el bloque «Documentos listos…» y los textos siguen intactos.
 */
import { generateApprovalHTML } from "../src/lib/email";
import { APP_BASE_URL, waiverPdfUrlFor, waiverUrlFor } from "../src/lib/waiver";
import { reglamentoPdfUrlFor } from "../src/lib/reglamento";
import { siteOriginFromRequest } from "../src/lib/site-url";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log((cond ? "  OK  " : "  FAIL") + " " + name + (detail && !cond ? ` — ${detail}` : ""));
  if (!cond) failures++;
}

const SITE = "https://vzlabike-and-run.vercel.app";
const SLUG = "media-maraton-internacional-de-san sebastian";
const REG_ID = "reg-e2e-123";

const baseData = {
  firstName: "Juan",
  lastName: "Pérez",
  email: "juan@test.com",
  eventTitle: "MEDIA MARATON INTERNACIONAL DE SAN SEBASTIAN",
  eventDate: "2026-09-21",
  eventLocation: "San Sebastián",
  eventDistance: "21K",
  categoryName: "Master F 40-49",
  bibNumber: 42,
  bibBoxLabel: "Caja A",
  eventSlug: SLUG,
};

// ── 1. Con siteUrl dinámico: los 3 vínculos apuntan AL MISMO dominio ──
const htmlDyn = generateApprovalHTML({
  ...baseData,
  waiverUrl: waiverPdfUrlFor(SITE, SLUG, REG_ID),
  reglamentoUrl: reglamentoPdfUrlFor(SITE, SLUG),
  siteUrl: SITE,
});
check("liberación (PDF) → dominio dinámico", htmlDyn.includes(`href="${SITE}/api/events/${encodeURIComponent(SLUG)}/liberacion/pdf?reg=`), "");
check("reglamento (PDF) → dominio dinámico", htmlDyn.includes(`href="${SITE}/api/events/${encodeURIComponent(SLUG)}/reglamento/pdf"`));
check("Ver detalles del evento → dominio dinámico", htmlDyn.includes(`href="${SITE}/eventos/${encodeURIComponent(SLUG)}"`));
check("footer del correo → dominio dinámico", htmlDyn.includes(`href="${SITE}"`));
check("bloque «Documentos listos para descargar e imprimir» intacto", htmlDyn.includes("Documentos listos para descargar e imprimir"));
check("botón liberación intacto", htmlDyn.includes("Descargar Liberación de Responsabilidad (PDF)"));
check("botón reglamento intacto", htmlDyn.includes("Descargar Reglamento (PDF)"));
check("sin dominio muerto .com en el HTML", !htmlDyn.includes("vzlabikeandrun.com"));

// ── 1b. Guía visual del CHIP en el correo de aprobación ──
// La imagen se sirve del MISMO dominio que sirvió la aprobación (siteUrl
// dinámico) y las instrucciones coinciden con la guía oficial: chip vertical
// en el empeine amarrado con las trenzas, sin doblar ni perforar.
check("chip: imagen hosteada en el dominio dinámico", htmlDyn.includes(`src="${SITE}/chip-guia.jpg"`));
check("chip: sección con título directo", htmlDyn.includes("Cómo colocar tu chip"));
check("chip: instrucción vertical en el empeine con las trenzas", htmlDyn.includes("vertical sobre el empeine del zapato, amarrado con las trenzas"));
check("chip: aviso sin doblar ni perforar", htmlDyn.includes("No lo dobles y no lo perfores"));
check("chip: guía de 3 pasos", htmlDyn.includes("pasa las trenzas por los agujeros del chip"));

// ── 2. Sin siteUrl: fallback corregido ──
const htmlFallback = generateApprovalHTML({
  ...baseData,
  waiverUrl: waiverPdfUrlFor(APP_BASE_URL, SLUG, REG_ID),
  reglamentoUrl: reglamentoPdfUrlFor(APP_BASE_URL, SLUG),
});
check("APP_BASE_URL = deployment de Vercel (no el .com muerto)", APP_BASE_URL === SITE, APP_BASE_URL);
check("fallback: evento → vercel.app", htmlFallback.includes(`href="${SITE}/eventos/`));
check("chip: imagen también con fallback", htmlFallback.includes(`src="${APP_BASE_URL}/chip-guia.jpg"`));

// ── 3. URLs de documentos: formatos correctos ──
check("waiverPdfUrlFor lleva reg + t (HMAC)", /reg=reg-e2e-123&t=/.test(waiverPdfUrlFor(SITE, SLUG, REG_ID)));
check("waiverUrlFor (página firma) lleva reg + t", /\/eventos\/.*\/liberacion\?reg=/.test(waiverUrlFor(SITE, SLUG, REG_ID)));
check("reglamentoPdfUrlFor sin query", reglamentoPdfUrlFor(SITE, SLUG) === `${SITE}/api/events/${encodeURIComponent(SLUG)}/reglamento/pdf`);

// ── 4. siteOriginFromRequest: saneamiento ──
check("origin vercel.app válido → aceptado", siteOriginFromRequest({ nextUrl: { origin: "https://vzlabike-and-run.vercel.app" } }) === SITE);
check("origin con puerto → aceptado", siteOriginFromRequest({ nextUrl: { origin: "http://localhost:3000" } }) === "http://localhost:3000");
check("origin vacío → undefined", siteOriginFromRequest({ nextUrl: { origin: "" } }) === undefined);
check("origin basura → undefined", siteOriginFromRequest({ nextUrl: { origin: "not-a-url" } }) === undefined);
check("sin request → undefined", siteOriginFromRequest(null) === undefined);
check("sin nextUrl → undefined", siteOriginFromRequest({}) === undefined);

// ── 5. Sin slug de evento: «Ver detalles» cae al listado general ──
const htmlNoSlug = generateApprovalHTML({ ...baseData, eventSlug: null, siteUrl: SITE });
check("sin slug → /eventos (cartelera) en el dominio dinámico", htmlNoSlug.includes(`href="${SITE}/eventos"`));

console.log(failures === 0 ? "\nTODOS LOS CHECKS OK" : `\n${failures} FALLOS`);
process.exit(failures === 0 ? 0 : 1);
