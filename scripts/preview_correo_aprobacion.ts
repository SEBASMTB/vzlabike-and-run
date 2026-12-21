/**
 * Vista previa HTML del correo de aprobación por disciplina:
 *   bun scripts/preview_correo_aprobacion.ts
 * Genera en download/:
 *   preview_correo_aprobacion_ciclismo.html (guía MTB + devolución/$50)
 *   preview_correo_aprobacion_running.html  (guía clásica empeine/trenzas)
 */
import { writeFileSync } from "node:fs";
import { generateApprovalHTML } from "../src/lib/email";

const SITE = "https://vzlabike-and-run.vercel.app";
const SLUG = "2da-edicion-divina-pastora-mangocenter";
const base = {
  firstName: "María",
  lastName: "Rondón",
  email: "maria@test.com",
  eventTitle: "2DA EDICIÓN DIVINA PASTORA MTB",
  eventDate: "2026-03-15",
  eventLocation: "Barquisimeto, Lara",
  eventDistance: "40K",
  categoryName: "Master F 30-39",
  bibNumber: 452,
  bibBoxLabel: "Caja B",
  eventSlug: SLUG,
  siteUrl: SITE,
};

writeFileSync(
  "download/preview_correo_aprobacion_ciclismo.html",
  generateApprovalHTML({ ...base, eventSportType: "cycling" })
);
writeFileSync(
  "download/preview_correo_aprobacion_running.html",
  generateApprovalHTML({ ...base })
);
console.log("OK: previews en download/ (ciclismo + running)");
