/**
 * ============================================================
 * COMPOSICIÓN + VERSIÓN del Reglamento General de Competencia
 * de un evento (fuente única para la ficha pública, el PDF
 * descargable y el SNAPSHOT de auditoría por inscripción).
 *
 * - Texto: reglamento automático por disciplina (Artículos 1–12,
 *   src/lib/reglamento.ts) + FICHA TÉCNICA del evento real
 *   (distancias, categorías, cronograma, ventana — event-ficha.ts)
 *   + las cláusulas propias del organizador (event.rules) al final,
 *   que COMPLEMENTAN pero jamás reemplazan la base normativa.
 * - version: huella sha256 (16 caracteres hex) del texto final —
 *   identifica la versión EXACTA del reglamento que el participante
 *   aceptó al inscribirse (auditoría: Registration.reglamentoVersion
 *   + Registration.reglamentoSnapshot guardan la versión y el texto).
 *
 * NUNCA lanza: si la ficha falla, el documento se genera igual
 * (degradación elegante — jamás rompe una inscripción ni un PDF).
 * ============================================================
 */

import { createHash } from "crypto";
import { generateReglamentoDocument } from "@/lib/reglamento";
import {
  buildEventFichaText,
  buildEventFichaTextPdf,
  buildFichaCategoriasPdf,
  loadEventFicha,
} from "@/lib/event-ficha";
import type { PdfCategoriasDocumento } from "@/lib/pdf";

export interface ReglamentoDocumento {
  /** Documento íntegro en español (automático + ficha + cláusulas propias) */
  texto: string;
  /** Variante para el PDF: idéntica al texto pero la sección de categorías
   *  va como marcador único que el generador reemplaza por las cuadrículas
   *  compactas (tarjetas Masculino/Femenino + categorías especiales). */
  textoPdf: string;
  /** Bloque estructurado de categorías para el PDF (null = sin categorías) */
  categoriasPdf: PdfCategoriasDocumento | null;
  /** Huella sha256 (16 hex) del texto final — versión aceptada */
  version: string;
  /** true si la ficha técnica (distancias/categorías/cronograma) pudo cargarse */
  fichaIncluida: boolean;
}

interface EventoReglamentoInput {
  id: string;
  title: string;
  date: Date | string;
  location?: string | null;
  organizer?: string | null;
  sportType?: string | null;
  rules?: string | null;
}

/**
 * Compone el reglamento completo del evento y calcula su versión.
 * Idempotente y sin efectos: leer el reglamento jamás muta la BD.
 */
export async function composeReglamentoEvento(
  event: EventoReglamentoInput
): Promise<ReglamentoDocumento> {
  let fichaText = "";
  let fichaTextPdf = "";
  let categoriasPdf: PdfCategoriasDocumento | null = null;
  try {
    const ficha = await loadEventFicha(event.id);
    fichaText = buildEventFichaText(ficha);
    fichaTextPdf = buildEventFichaTextPdf(ficha);
    categoriasPdf = buildFichaCategoriasPdf(ficha);
  } catch {
    // Sin ficha (BD lenta/campo corrupto): el reglamento base sigue íntegro.
  }

  const baseInput = {
    title: event.title,
    date: event.date,
    location: event.location,
    organizer: event.organizer,
    sportType: event.sportType,
  };
  const autoText = generateReglamentoDocument(
    baseInput,
    "es", // el documento oficial SIEMPRE en español (igual que el PDF)
    fichaText || undefined
  );
  // Variante para el PDF: mismo documento pero con el marcador de
  // categorías que el generador convierte en cuadrículas compactas.
  const autoTextPdf = generateReglamentoDocument(
    baseInput,
    "es",
    fichaTextPdf || undefined
  );

  const customRules = (event.rules || "").trim();
  const texto = customRules
    ? `${autoText}\n\n${"CLÁUSULAS PROPIAS DEL ORGANIZADOR (complementarias)"}\n${customRules}`
    : autoText;
  const textoPdf = customRules
    ? `${autoTextPdf}\n\n${"CLÁUSULAS PROPIAS DEL ORGANIZADOR (complementarias)"}\n${customRules}`
    : autoTextPdf;

  const version = createHash("sha256").update(texto).digest("hex").slice(0, 16);

  return { texto, textoPdf, categoriasPdf, version, fichaIncluida: Boolean(fichaText) };
}
