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
 *
 * CATEGORÍAS: el listado vertical histórico se convirtió en BLOQUES
 * COMPACTOS (tarjetas por distancia con columnas Masculino/Femenino y
 * rangos compactos + bloque de Categorías Especiales). El texto de la
 * ficha (página/snapshot) los muestra en formato compacto legible y el
 * PDF los dibuja como cuadrículas reales — mismo contenido, un solo
 * constructor (buildFichaCategoriasPdf). Etiquetas internas del panel
 * («(copia)», espacios dobles, espacios finales) se limpian ANTES de
 * renderizar (limpiarEtiquetaDocumento).
 * ============================================================
 */

import { db } from "@/lib/db";
import {
  formatCaracasDateTime,
  CARACAS_TZ_LABEL,
} from "@/lib/registration-window";
import { isDiscapacidadCategory } from "@/lib/discapacidad";
import {
  CATEGORIAS_PDF_MARKER,
  type PdfCategoriasDocumento,
  type PdfCategoriaCard,
  type PdfCategoriaEspecial,
} from "@/lib/pdf";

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
const MAX_CATEGORIAS = 120;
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

// ── LIMPIEZA DE ETIQUETAS INTERNAS (artefactos del panel) ─────────
// «15 - 99 CAMINATA (copia)» (duplicador de filas), «JUVENIL  (15-18) F»
// (doble espacio), «15 - 99 SILLA » (espacio final), «60-64M» (falta de
// espacio): nada de esto sale en el documento oficial — se limpia ANTES
// de renderizar, tanto en el texto como en el PDF.
export function limpiarEtiquetaDocumento(raw: string): string {
  return String(raw || "")
    .replace(/\s*\((copia|copy)\)\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Normalizado para agrupar: minúsculas y sin acentos */
function normEtiqueta(raw: string): string {
  return limpiarEtiquetaDocumento(raw)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Rango compacto para la cuadrícula: «15-18» · «65+» · «Todas» */
function rangoCompacto(min: number, max: number): string {
  const lo = Number.isFinite(min) ? Math.max(0, Math.round(min)) : 0;
  const hi = Number.isFinite(max) ? Math.round(max) : 99;
  if (lo <= 0 && hi >= 99) return "Todas";
  if (lo === hi) return `${lo}`;
  if (hi >= 99) return `${lo}+`;
  return `${lo}-${hi}`;
}

/** Quita del nombre los tokens de género que la columna ya indica
 *  («15-18 M» → «15-18», «Master F 40-49» → «Master 40-49»,
 *  «60-64M» (letra pegada) → «60-64», «Dupla Mixta» mixto → «Dupla»);
 *  conserva al menos un token. */
function sinTokensGenero(nombre: string, gender: string): string {
  const g = String(gender || "").trim().toUpperCase();
  // Letra de género PEGADA al rango («60-64M», «65+F») — solo la del género
  // propio y solo tras un dígito («CAMINATA» no se toca, «21KM» tampoco)
  const pegada =
    g === "M"
      ? /(\d)\s*m\b/gi
      : g === "F"
        ? /(\d)\s*f\b/gi
        : null;
  const sinPegada = pegada ? nombre.replace(pegada, "$1") : nombre;
  const re =
    g === "M"
      ? /^(m|masculino)$/i
      : g === "F"
        ? /^(f|femenino)$/i
        : /^(mixt[oa]s?)$/i;
  const tokens = sinPegada.split(/\s+/).filter(Boolean);
  const kept = tokens.filter((t) => !re.test(t));
  return (kept.length > 0 ? kept : tokens).join(" ");
}

/** ¿El nombre ya contiene su rango de edad? (evita «15-18 (15-18)») */
function nombreTieneRango(nombre: string, min: number, max: number): boolean {
  const n = normEtiqueta(nombre);
  if (!n) return false;
  const lo = Math.max(0, Math.round(min || 0));
  if (!n.includes(String(lo))) return false;
  const hi = Math.round(max || 99);
  if (hi >= 99) return n.includes("+") || n.includes(String(hi));
  return n.includes(String(hi));
}

/** Chip compacto de una categoría para la columna de su género */
function chipCategoria(
  name: string,
  gender: string,
  minAge: number,
  maxAge: number
): string {
  const base = sinTokensGenero(limpiarEtiquetaDocumento(name), gender);
  if (!base) return rangoCompacto(minAge, maxAge);
  if (nombreTieneRango(base, minAge, maxAge)) return base;
  return `${base} (${rangoCompacto(minAge, maxAge)})`;
}

/** ¿Es categoría ESPECIAL? (Silla/Discapacidad o Caminata — bloque aparte) */
function esCategoriaEspecial(
  name: string,
  isDiscapacidad: boolean
): boolean {
  return (
    isDiscapacidad || /silla|discapacidad|caminata/.test(normEtiqueta(name))
  );
}

/**
 * Bloque ESTRUCTURADO de categorías para el PDF oficial: tarjetas por
 * distancia (columna Masculino / columna Femenino con rangos compactos
 * y línea Mixto cuando aplica) + bloque de CATEGORÍAS ESPECIALES
 * (Silla/Discapacidad y Caminata) con pares M/F fusionados y etiquetas
 * limpias (sin «(copia)», espacios dobles ni espacios finales).
 * Devuelve null si el evento no tiene categorías.
 */
export function buildFichaCategoriasPdf(
  ficha: EventFicha
): PdfCategoriasDocumento | null {
  if (ficha.categories.length === 0) return null;

  const cardMap = new Map<
    string,
    { masculino: string[]; femenino: string[]; mixto: string[]; order: number }
  >();
  interface EspAcum {
    nombre: string;
    tab: string;
    genders: Set<string>;
    minAge: number;
    maxAge: number;
    discapacidad: boolean;
    caminata: boolean;
  }
  const espMap = new Map<string, EspAcum>();
  let order = 0;

  for (const c of ficha.categories) {
    const tab = limpiarEtiquetaDocumento(c.distanceLabel || "");
    const nombre = limpiarEtiquetaDocumento(c.name);
    if (!nombre) continue;
    const genero = String(c.gender || "").trim().toUpperCase();

    if (!esCategoriaEspecial(c.name, c.isDiscapacidad)) {
      // ── Regular → tarjeta de su distancia, columna de su género ──
      const titulo = tab || "CATEGORÍAS DEL EVENTO";
      let card = cardMap.get(titulo);
      if (!card) {
        card = { masculino: [], femenino: [], mixto: [], order: order++ };
        cardMap.set(titulo, card);
      }
      const chip = chipCategoria(nombre, c.gender, c.minAge, c.maxAge);
      const col =
        genero === "M" ? "masculino" : genero === "F" ? "femenino" : "mixto";
      if (chip && !card[col].includes(chip)) card[col].push(chip);
    } else {
      // ── Especial → bloque aparte, fusionando pares M/F ──
      const base = sinTokensGenero(nombre, c.gender) || nombre;
      const key = `${tab}||${normEtiqueta(base)}`;
      let row = espMap.get(key);
      if (!row) {
        row = {
          nombre: base,
          tab,
          genders: new Set(),
          minAge: c.minAge,
          maxAge: c.maxAge,
          discapacidad: false,
          caminata: false,
        };
        espMap.set(key, row);
      }
      row.genders.add(genero || "MIXTO");
      row.minAge = Math.min(row.minAge, c.minAge);
      row.maxAge = Math.max(row.maxAge, c.maxAge);
      // Discapacidad por flag O por nombre («SILLA» legacy sin marcar)
      if (c.isDiscapacidad || /silla|discapacidad/.test(normEtiqueta(base))) {
        row.discapacidad = true;
      }
      if (/caminata/.test(normEtiqueta(base))) row.caminata = true;
    }
  }

  const cards: PdfCategoriaCard[] = [...cardMap.entries()]
    .sort((a, b) => a[1].order - b[1].order)
    .map(([titulo, c]) => ({ titulo, ...c }));

  const especiales: PdfCategoriaEspecial[] = [...espMap.values()].map(
    (row) => {
      const tieneM = row.genders.has("M");
      const tieneF = row.genders.has("F");
      const generos =
        tieneM && tieneF
          ? "Masculino y Femenino"
          : tieneM
            ? "Masculino"
            : tieneF
              ? "Femenino"
              : "Mixto";
      const tipo = row.discapacidad
        ? "Discapacidad"
        : row.caminata
          ? "Caminata"
          : "Especial";
      const detalle = [
        generos,
        ageRangeLabel(row.minAge, row.maxAge),
        tipo,
        row.tab,
      ]
        .filter(Boolean)
        .join(" · ");
      return { nombre: row.nombre, detalle };
    }
  );

  if (cards.length === 0 && especiales.length === 0) return null;
  return { cards, especiales };
}

/** Sección de categorías en TEXTO compacto (ficha pública y snapshot) */
function categoriasSeccionTexto(doc: PdfCategoriasDocumento): string {
  const partes: string[] = ["CATEGORÍAS POR EDAD"];
  for (const card of doc.cards) {
    partes.push(limpiarEtiquetaDocumento(card.titulo));
    if (card.masculino.length)
      partes.push(`- Masculino: ${card.masculino.join(" · ")}`);
    if (card.femenino.length)
      partes.push(`- Femenino: ${card.femenino.join(" · ")}`);
    if (card.mixto.length) partes.push(`- Mixto: ${card.mixto.join(" · ")}`);
  }
  if (doc.especiales.length > 0) {
    partes.push("CATEGORÍAS ESPECIALES");
    for (const e of doc.especiales) {
      partes.push(`- ${e.nombre} — ${e.detalle}`);
    }
  }
  return partes.join("\n");
}

/** Modalidad legible: Dupla / Individual */
function modalityLabel(modality: string): string {
  return String(modality || "").trim().toUpperCase() === "DUPLA"
    ? "Dupla"
    : "Individual";
}

/** Una línea de distancia de la ficha (etiqueta limpia de artefactos) */
function distanciaLine(d: FichaDistancia): string {
  const parts: string[] = [limpiarEtiquetaDocumento(d.label)];
  const detalle: string[] = [];
  if (d.modalidad) detalle.push(limpiarEtiquetaDocumento(d.modalidad));
  else if (!d.isRecreativa) detalle.push("Carrera");
  if (d.isRecreativa) detalle.push("Recreativa / caminata");
  if (d.km != null && d.km > 0) detalle.push(`${d.km} km`);
  if (d.cupo != null) detalle.push(`Cupo: ${d.cupo}`);
  return `- ${parts[0]} — ${detalle.join(" · ")}`;
}

/**
 * Compone el bloque de texto de la ficha. Devuelve "" si el evento
 * no tiene NADA que mostrar (sin distancias, sin categorías, sin
 * cronograma y sin ventana de inscripciones) — el PDF queda igual
 * que siempre y no se pinta una sección vacía.
 *
 * CATEGORÍAS: bloques compactos por distancia (Masculino/Femenino con
 * rangos compactos) + bloque de categorías especiales — el mismo
 * contenido que el PDF dibuja como cuadrículas (¡un solo documento!).
 */
export function buildEventFichaText(ficha: EventFicha): string {
  return fichaSecciones(ficha, "texto");
}

/**
 * Variante para el PDF: idéntica a buildEventFichaText pero la sección
 * de categorías va como MARCADOR único que el generador de PDF
 * reemplaza por las tarjetas/cuadrículas reales (ver pdf.ts).
 */
export function buildEventFichaTextPdf(ficha: EventFicha): string {
  return fichaSecciones(ficha, "pdf");
}

/** Secciones de la ficha (compartidas por texto público y texto del PDF) */
function fichaSecciones(ficha: EventFicha, modo: "texto" | "pdf"): string {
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
    distLines.push(`- ${limpiarEtiquetaDocumento(ficha.mainDistance)} — ${bits.join(" · ")}`);
  }
  if (distLines.length > 0) {
    secciones.push(
      `DISTANCIAS Y MODALIDADES\n${distLines.join("\n")}`
    );
  }

  // ── Categorías (texto compacto o marcador del PDF) ──
  const catsDoc = buildFichaCategoriasPdf(ficha);
  if (catsDoc) {
    secciones.push(
      modo === "pdf" ? CATEGORIAS_PDF_MARKER : categoriasSeccionTexto(catsDoc)
    );
  }

  // ── Cronograma del día (horas de salida y de cierre) ──
  if (ficha.cronograma.length > 0) {
    const cronoLines = ficha.cronograma.map((it) => {
      const head = it.hora
        ? `${it.hora} — ${limpiarEtiquetaDocumento(it.titulo)}`
        : limpiarEtiquetaDocumento(it.titulo);
      return `- ${head}${it.detalle ? ` · ${limpiarEtiquetaDocumento(it.detalle)}` : ""}`;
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
