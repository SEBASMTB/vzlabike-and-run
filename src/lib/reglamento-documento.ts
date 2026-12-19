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
import { buildEventFichaText, loadEventFicha } from "@/lib/event-ficha";

export interface ReglamentoDocumento {
  /** Documento íntegro en español (automático + ficha + cláusulas propias) */
  texto: string;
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
  try {
    fichaText = buildEventFichaText(await loadEventFicha(event.id));
  } catch {
    // Sin ficha (BD lenta/campo corrupto): el reglamento base sigue íntegro.
  }

  const autoText = generateReglamentoDocument(
    {
      title: event.title,
      date: event.date,
      location: event.location,
      organizer: event.organizer,
      sportType: event.sportType,
    },
    "es", // el documento oficial SIEMPRE en español (igual que el PDF)
    fichaText || undefined
  );

  const customRules = (event.rules || "").trim();
  const texto = customRules
    ? `${autoText}\n\n${"CLÁUSULAS PROPIAS DEL ORGANIZADOR (complementarias)"}\n${customRules}`
    : autoText;

  const version = createHash("sha256").update(texto).digest("hex").slice(0, 16);

  return { texto, version, fichaIncluida: Boolean(fichaText) };
}
