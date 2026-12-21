/**
 * ============================================================
 * Cargador de contexto de la Liberación de Responsabilidad
 * (compartido por la página /eventos/[slug]/liberacion y el
 * endpoint de descarga directa en PDF).
 *
 * Devuelve el evento + atleta (+ compañero/a de dupla) con los
 * datos REALES de la inscripción: modalidad/distancia, categoría
 * y dorsal cuando están asignados. Solo con firma HMAC válida se
 * cargan datos personales; sin firma válida → plantilla del evento.
 * ============================================================
 */

import { db } from "@/lib/db";
import { verifyWaiverToken, type WaiverAthlete } from "@/lib/waiver";
import { esSportCiclismo } from "@/lib/reglamento";
import { fixKnownTypos } from "@/lib/ortografia";

/** Fecha de nacimiento DD/MM/YYYY o ISO → edad en años cumplidos */
export function ageFromDob(raw: string | null | undefined): number | null {
  if (!raw) return null;
  let d: Date | null = null;
  const m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
  else {
    const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (iso) d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    else {
      const parsed = new Date(raw);
      if (!isNaN(parsed.getTime())) d = parsed;
    }
  }
  if (!d || isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const md = now.getMonth() - d.getMonth();
  if (md < 0 || (md === 0 && now.getDate() < d.getDate())) age--;
  return age;
}

export interface WaiverContext {
  event: {
    id: string;
    slug: string;
    title: string;
    date: Date;
    organizer: string | null;
    location: string | null;
    sportType: string;
    // Imágenes del evento para el MEMBRETE del PDF (miniatura a la derecha):
    // mismos campos que la página pública usa para su banner principal.
    imageUrl?: string | null;
    bannerImage?: string | null;
  } | null;
  athlete: WaiverAthlete | null;
  partner: WaiverAthlete | null;
  isDupla: boolean;
}

/** Disciplina legible desde el sportType del evento (mismo criterio que
 *  disciplinaOf/esSportCiclismo de reglamento.ts: cycling/mtb/mtb-ruta/
 *  ciclismo → CICLISMO; cualquier otro valor → RUNNING histórico) */
export function disciplinaLabel(sportType: string | null | undefined): string {
  return esSportCiclismo(sportType) ? "CICLISMO" : "RUNNING";
}

export async function loadWaiverContext(
  slug: string,
  regId?: string,
  token?: string
): Promise<WaiverContext> {
  const out: WaiverContext = {
    event: null,
    athlete: null,
    partner: null,
    isDupla: false,
  };

  // Los slugs históricos pueden contener ESPACIO («…de-san sebastian»): el
  // param de las PÁGINAS de Next viaja SIN decodificar (%20) mientras los API
  // handlers lo reciben decodificado — el findUnique exacto fallaría. Segundo
  // intento con el slug decodificado (sin cambio cuando el primero funciona).
  let event = await db.event.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      title: true,
      date: true,
      organizer: true,
      location: true,
      sportType: true,
      imageUrl: true,
      bannerImage: true,
    },
  });
  if (!event) {
    try {
      const decoded = decodeURIComponent(slug);
      if (decoded && decoded !== slug) {
        event = await db.event.findUnique({
          where: { slug: decoded },
          select: {
            id: true,
            slug: true,
            title: true,
            date: true,
            organizer: true,
            location: true,
            sportType: true,
            imageUrl: true,
            bannerImage: true,
          },
        });
      }
    } catch {}
  }
  out.event = event;
  if (!event) return out;

  // Ortografía CONOCIDA corregida en lectura (la BD no se toca): la
  // liberación generada —pantalla y PDF— muestra organizer/location ya
  // corregidos (VENEZUELABIKEANDRUN, SAN CRISTÓBAL) sin importar cómo
  // quedaron guardados en el panel.
  if (event) {
    event.organizer = fixKnownTypos(event.organizer);
    event.location = fixKnownTypos(event.location);
  }

  // ── Documento pre-rellenado (solo con firma HMAC válida) ──
  if (regId && token && verifyWaiverToken(regId, token)) {
    try {
      const row = await db.registration.findUnique({ where: { id: regId } });
      // La inscripción debe pertenecer a ESTE evento (el slug manda)
      if (row && row.eventId === event.id) {
        // Nombre real de la categoría (si está vinculada por ID)
        let categoryName: string | null = row.category || null;
        if (row.categoryId) {
          try {
            const cat = await db.category.findUnique({
              where: { id: row.categoryId },
              select: { name: true },
            });
            if (cat) categoryName = cat.name;
          } catch {}
        }
        const distLabel = row.distanceLabel || "";
        out.athlete = {
          nombre: `${row.firstName} ${row.lastName}`.trim(),
          cedula: row.idNumber || "",
          fechaNacimiento: row.dateOfBirth || null,
          edad: ageFromDob(row.dateOfBirth),
          distancia: distLabel || null,
          categoria: categoryName,
          dorsal: row.bibNumber ?? null,
        };
        if (row.registrationType === "dupla" && row.recipientCedula) {
          // El par enlazado: su fila hermana guarda los datos reales
          const pairRow = await db.registration.findFirst({
            where: {
              eventId: event.id,
              idNumber: row.recipientCedula.toUpperCase(),
            },
          });
          out.partner = {
            nombre:
              (pairRow
                ? `${pairRow.firstName} ${pairRow.lastName}`.trim()
                : "") ||
              row.recipientName ||
              "",
            cedula: row.recipientCedula,
            fechaNacimiento: pairRow?.dateOfBirth || null,
            edad: ageFromDob(pairRow?.dateOfBirth),
            distancia: pairRow?.distanceLabel || distLabel || null,
            categoria: categoryName,
            dorsal: pairRow?.bibNumber ?? null,
          };
          out.isDupla = true;
        }
      }
    } catch {
      out.athlete = null; // fallback seguro: plantilla del evento
    }
  }

  return out;
}
