/**
 * ============================================================
 * FICHA TÉCNICA DEL EVENTO — datos reales de la BD para los
 * documentos PDF (reglamento y liberación).
 *
 * Los PDF del paquete de aprobación (correo con el dorsal) deben
 * llevar la información ESPECÍFICA del evento inscrito: nombre,
 * fecha, distancias/modalidades, categorías por edad, tiempos
 * (cronograma del día y ventana de inscripciones) y condiciones
 * particulares. Esta ficha se compone DINÁMICAMENTE del evento
 * real — nada hardcodeado — y se renderiza como texto plano con
 * las heurísticas de estilo de src/lib/pdf.ts:
 *   - Líneas EN MAYÚSCULAS  → subtítulo rojo corporativo.
 *   - Líneas "- detalle"    → viñeta normal.
 *
 * El PDF SIEMPRE se genera en español (igual que el reglamento).
 * Cualquier dato ausente (pestañas, cronograma, ventana, etc.)
 * simplemente NO añade su sección: nunca se pintan secciones vacías.
 * ============================================================
 */

import { db } from "@/lib/db";
import {
  formatCaracasDateTime,
  CARACAS_TZ_LABEL,
} from "@/lib/registration-window";
import { isDiscapacidadCategory } from "@/lib/discapacidad";

// ── Estructura de la ficha ───────────────────────────────────────

export interface FichaDistancia {
  label: string;
  modalidad: string;
  km: number | null;
  isRecreativa: boolean;
  cupo: number | null;
}

export interface FichaCategoria {
  distanceLabel: string | null; // pestaña a la que pertenece (null = general)
  name: string;
  gender: string;
  minAge: number;
  maxAge: number;
  modality: string;
  isDiscapacidad: boolean;
}

export interface FichaCronogramaItem {
  hora: string;
  titulo: string;
  detalle?: string;
}

export interface EventFicha {
  mainDistance: string; // distancia principal clásica del evento
  maxParticipants: number | null;
  distances: FichaDistancia[]; // pestañas reales (vacío = modo clásico)
  categories: FichaCategoria[];
  cronograma: FichaCronogramaItem[];
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
}

// ── Carga desde la BD (jamás lanza: los PDF degradan con gracia) ─

const MAX_DISTANCIAS = 20;
const MAX_CATEGORIAS = 60;
const MAX_CRONOGRAMA = 20;

export async function loadEventFicha(eventId: string): Promise<EventFicha> {
  const event = await db.event.findUnique({
    where: { id: eventId },
    select: {
      distance: true,
      maxParticipants: true,
      cronograma: true,
      registrationOpensAt: true,
      registrationClosesAt: true,
    },
  });

  const ficha: EventFicha = {
    mainDistance: event?.distance?.trim() || "",
    maxParticipants: event?.maxParticipants ?? null,
    distances: [],
    categories: [],
    cronograma: [],
    registrationOpensAt: event?.registrationOpensAt ?? null,
    registrationClosesAt: event?.registrationClosesAt ?? null,
  };

  // Pestañas de distancia reales (modo módulo de distancias)
  try {
    const tabs = await db.eventDistance.findMany({
      where: { eventId, active: true },
      orderBy: [{ sortOrder: "asc" }],
      take: MAX_DISTANCIAS,
      select: {
        label: true,
        modalidad: true,
        distanceKm: true,
        isRecreativa: true,
        maxParticipants: true,
      },
    });
    ficha.distances = tabs.map((t) => ({
      label: t.label,
      modalidad: (t.modalidad || "").trim(),
      km: t.distanceKm ?? null,
      isRecreativa: t.isRecreativa,
      cupo: t.maxParticipants > 0 ? t.maxParticipants : null,
    }));
  } catch {}

  // Categorías por edad (tabla normalizada; incluye etiqueta de su pestaña)
  try {
    const [rows, tabs] = await Promise.all([
      db.category.findMany({
        where: { eventId },
        orderBy: [{ sortOrder: "asc" }],
        take: MAX_CATEGORIAS,
        select: {
          name: true,
          gender: true,
          minAge: true,
          maxAge: true,
          modality: true,
          isDiscapacidad: true,
          distanceId: true,
        },
      }),
      db.eventDistance.findMany({
        where: { eventId },
        select: { id: true, label: true },
      }),
    ]);
    const tabLabel = new Map(tabs.map((t) => [t.id, t.label]));
    ficha.categories = rows.map((c) => ({
      distanceLabel: c.distanceId ? tabLabel.get(c.distanceId) || null : null,
      name: c.name,
      gender: c.gender,
      minAge: c.minAge,
      maxAge: c.maxAge,
      modality: c.modality,
      // Tolerante: el marcador O el nombre («15 - 99 SILLA» legacy)
      isDiscapacidad: isDiscapacidadCategory(c),
    }));
  } catch {}

  // Cronograma del día (JSON del organizador)
  try {
    const parsed = JSON.parse(event?.cronograma || "[]");
    if (Array.isArray(parsed)) {
      ficha.cronograma = parsed
        .filter(
          (it) =>
            it && (String(it.titulo || "").trim() || String(it.hora || "").trim())
        )
        .slice(0, MAX_CRONOGRAMA)
        .map((it) => ({
          hora: String(it.hora || "").trim(),
          titulo: String(it.titulo || "").trim(),
          detalle: String(it.detalle || "").trim() || undefined,
        }));
    }
  } catch {
    // JSON corrupto → sin cronograma (nunca rompe el PDF)
  }

  return ficha;
}

// ── Texto plano de la ficha (estilo de pdf.ts) ──────────────────

/** Etiqueta legible del género (texto libre del panel → normalizado) */
function genderLabel(raw: string): string {
  const g = String(raw || "").trim().toUpperCase();
  if (g === "M") return "Masculino";
  if (g === "F") return "Femenino";
  if (g === "MIXTO") return "Mixto";
  return String(raw || "").trim();
}

/** Rango de edad legible: "18 a 39 años" · "60 años" · "todas las edades" */
function ageRangeLabel(min: number, max: number): string {
  if (min <= 0 && max >= 99) return "todas las edades";
  if (min === max) return `${min} años`;
  return `${min} a ${max} años`;
}

/** Modalidad legible: Dupla / Individual */
function modalityLabel(modality: string): string {
  return String(modality || "").trim().toUpperCase() === "DUPLA"
    ? "Dupla"
    : "Individual";
}

/** Una línea de distancia de la ficha */
function distanciaLine(d: FichaDistancia): string {
  const parts: string[] = [d.label];
  const detalle: string[] = [];
  if (d.modalidad) detalle.push(d.modalidad);
  else if (!d.isRecreativa) detalle.push("Carrera");
  if (d.isRecreativa) detalle.push("Recreativa / caminata");
  if (d.km != null && d.km > 0) detalle.push(`${d.km} km`);
  if (d.cupo != null) detalle.push(`Cupo: ${d.cupo}`);
  return `- ${parts[0]} — ${detalle.join(" · ")}`;
}

/** Una línea de categoría de la ficha */
function categoriaLine(c: FichaCategoria): string {
  const bits: string[] = [];
  if (c.distanceLabel) bits.push(c.distanceLabel);
  bits.push(c.name);
  const attrs: string[] = [genderLabel(c.gender), ageRangeLabel(c.minAge, c.maxAge)];
  if (c.modality?.toUpperCase() === "DUPLA") attrs.push("Dupla");
  if (c.isDiscapacidad) attrs.push("Discapacidad");
  return `- ${bits.join(" · ")} (${attrs.join(", ")})`;
}

/**
 * Compone el bloque de texto de la ficha. Devuelve "" si el evento
 * no tiene NADA que mostrar (sin distancias, sin categorías, sin
 * cronograma y sin ventana de inscripciones) — el PDF queda igual
 * que siempre y no se pinta una sección vacía.
 */
export function buildEventFichaText(ficha: EventFicha): string {
  const secciones: string[] = [];

  // ── Distancias y modalidades ──
  const distLines: string[] = [];
  if (ficha.distances.length > 0) {
    for (const d of ficha.distances) distLines.push(distanciaLine(d));
  } else if (ficha.mainDistance) {
    const bits = ["Carrera"];
    if (ficha.maxParticipants != null && ficha.maxParticipants > 0) {
      bits.push(`Cupo general: ${ficha.maxParticipants}`);
    }
    distLines.push(`- ${ficha.mainDistance} — ${bits.join(" · ")}`);
  }
  if (distLines.length > 0) {
    secciones.push(
      `DISTANCIAS Y MODALIDADES\n${distLines.join("\n")}`
    );
  }

  // ── Categorías por edad ──
  if (ficha.categories.length > 0) {
    const catLines = ficha.categories.slice(0, MAX_CATEGORIAS).map(categoriaLine);
    if (ficha.categories.length > MAX_CATEGORIAS) {
      catLines.push(
        `- (y ${ficha.categories.length - MAX_CATEGORIAS} categorías más — consulta la ficha pública del evento)`
      );
    }
    secciones.push(`CATEGORÍAS POR EDAD\n${catLines.join("\n")}`);
  }

  // ── Cronograma del día (horas de salida y de cierre) ──
  if (ficha.cronograma.length > 0) {
    const cronoLines = ficha.cronograma.map((it) => {
      const head = it.hora ? `${it.hora} — ${it.titulo}` : it.titulo;
      return `- ${head}${it.detalle ? ` · ${it.detalle}` : ""}`;
    });
    secciones.push(`CRONOGRAMA OFICIAL DEL EVENTO\n${cronoLines.join("\n")}`);
  }

  // ── Ventana de inscripciones (tiempos límite configurados) ──
  const winLines: string[] = [];
  const opens = formatCaracasDateTime(ficha.registrationOpensAt);
  const closes = formatCaracasDateTime(ficha.registrationClosesAt);
  if (opens) winLines.push(`- Apertura de inscripciones: ${opens} (${CARACAS_TZ_LABEL})`);
  if (closes) winLines.push(`- Cierre de inscripciones: ${closes} (${CARACAS_TZ_LABEL})`);
  if (winLines.length > 0) {
    secciones.push(`VENTANA DE INSCRIPCIONES\n${winLines.join("\n")}`);
  }

  if (secciones.length === 0) return "";
  return `FICHA TÉCNICA DEL EVENTO\n\n${secciones.join("\n\n")}`;
}
