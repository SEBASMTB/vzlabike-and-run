"use client";

/**
 * ============================================================
 * SECCIÓN «REGLAMENTO» de la ficha pública — REGLAMENTO GENERAL
 * DE COMPETENCIA DINÁMICO POR EVENTO.
 *
 * Cada evento renderiza AUTOMÁTICAMENTE su reglamento (plantilla
 * base Artículos 1–12 por disciplina + variables automáticas del
 * evento: nombre, fecha, lugar, organizador/aliado, ficha técnica
 * con distancias/modalidades/cronograma/ventana + cláusula de
 * franelas + fecha de vigencia). Las cláusulas propias que el
 * organizador cargó en el panel llegan DENTRO del documento como
 * «CLÁUSULAS PROPIAS DEL ORGANIZADOR (complementarias)» — los
 * datos propios de cada evento SIN perder los artículos base.
 *
 * Fuente única: GET /api/events/[slug]/reglamento (texto + versión
 * sha256) — el MISMO documento que el PDF descargable y el que el
 * wizard hace aceptar y la inscripción snapshot-ea para auditoría.
 *
 * Degradación elegante: si la API falla, la sección muestra el
 * texto authored del organizador (event.rules) si existe y los
 * botones de descarga siguen vivos — jamás un marco vacío.
 * ============================================================
 */

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { BookOpen, FileText, ArrowRight, Download, AlertCircle, Hash } from "lucide-react";

interface ReglamentoEventoSectionProps {
  slug: string;
  /** Texto authored del organizador (respaldo si la API falla) */
  customRules: string;
  /** Archivo de reglamento subido por el organizador (ruta pública) */
  rulesFile?: string | null;
  tituloSeccion: string;
  etiquetaPdfOficial: string;
  etiquetaArchivo: string;
  etiquetaLeerTodo: string;
  etiquetaContraer: string;
  etiquetaVersion: string;
  etiquetaError: string;
}

interface ReglamentoDoc {
  texto: string;
  version: string;
  fichaIncluida: boolean;
}

export function ReglamentoEventoSection({
  slug,
  customRules,
  rulesFile,
  tituloSeccion,
  etiquetaPdfOficial,
  etiquetaArchivo,
  etiquetaLeerTodo,
  etiquetaContraer,
  etiquetaVersion,
  etiquetaError,
}: ReglamentoEventoSectionProps) {
  const [doc, setDoc] = useState<ReglamentoDoc | null>(null);
  const [falló, setFalló] = useState(false);
  const [expandido, setExpandido] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch(`/api/events/${encodeURIComponent(slug)}/reglamento`, {
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: ReglamentoDoc) => {
        if (alive && d && typeof d.texto === "string" && d.texto.length > 0) {
          setDoc({ texto: d.texto, version: d.version, fichaIncluida: !!d.fichaIncluida });
        } else if (alive) {
          setFalló(true);
        }
      })
      .catch(() => {
        if (alive) setFalló(true);
      });
    return () => {
      alive = false;
    };
  }, [slug]);

  const custom = (customRules || "").trim();
  // Contenido visible: documento dinámico; si la API falla, el texto authored;
  // si no hay nada de nada, solo los botones de descarga.
  const textoVisible = doc?.texto || (falló ? custom : "");
  const pdfOficialHref = `/api/events/${encodeURIComponent(slug)}/reglamento/pdf`;

  // ¿Hay ALGO que mostrar? (el reglamento dinámico existe para todo evento —
  // la sección solo desaparecería si la API falló Y no hay texto ni PDF)
  if (falló && !custom && !rulesFile) return null;

  return (
    <motion.section
      id="reglamento"
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ delay: 0.35 }}
    >
      <h2 className="text-xl font-bold text-foreground flex items-center gap-2 mb-4">
        <BookOpen className="size-5 text-red-500" />
        {tituloSeccion}
      </h2>

      <div className="bg-gradient-to-br from-white to-gray-50/80 rounded-2xl p-6 border border-gray-200/50">
        {/* Documento dinámico (o respaldo authored si la API falló) */}
        {textoVisible && (
          <>
            {falló && !doc && custom && (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                <p className="text-xs text-amber-900">{etiquetaError}</p>
              </div>
            )}
            <div
              className={`prose prose-sm max-w-none text-muted-foreground whitespace-pre-line leading-relaxed ${
                expandido ? "" : "max-h-96 overflow-y-auto pr-2"
              }`}
            >
              {textoVisible}
            </div>
            {doc && doc.texto.length > 2200 && (
              <button
                type="button"
                onClick={() => setExpandido((v) => !v)}
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-red-600 hover:text-red-700 underline underline-offset-2 transition-colors"
              >
                {expandido ? etiquetaContraer : etiquetaLeerTodo}
                <ArrowRight className={`size-4 transition-transform ${expandido ? "-rotate-90" : "rotate-90"}`} />
              </button>
            )}
            {doc?.version && (
              <p className="mt-3 flex items-center gap-1.5 text-[11px] text-gray-400">
                <Hash className="size-3" />
                {etiquetaVersion}: {doc.version}
              </p>
            )}
          </>
        )}

        {/* Descargas: PDF oficial generado automáticamente para ESTE evento
            (mismo documento que acepta el wizard) + archivo subido por el
            organizador cuando existe. */}
        <div className="mt-5 flex flex-wrap gap-3 pt-4 border-t border-gray-200/50">
          <a
            href={pdfOficialHref}
            download={`reglamento-${slug}.pdf`}
            className="inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white px-5 py-2.5 rounded-lg text-sm font-medium transition-colors"
          >
            <Download className="size-4" />
            {etiquetaPdfOficial}
          </a>
          {rulesFile && (
            <a
              href={rulesFile}
              download={`reglamento-${slug}-completo.pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors"
            >
              <FileText className="size-4" />
              {etiquetaArchivo}
              <ArrowRight className="size-4" />
            </a>
          )}
        </div>
      </div>
    </motion.section>
  );
}
