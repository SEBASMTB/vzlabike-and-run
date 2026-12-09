"use client";

import { Fragment, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useLanguage } from "@/lib/i18n";
import { getLegalDoc, type LegalKind } from "@/lib/legal-content";

type LegalModalProps = {
  kind: LegalKind | null;
  onClose: () => void;
};

export function LegalModal({ kind, onClose }: LegalModalProps) {
  const { t } = useLanguage();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  // Escape para cerrar + bloqueo del scroll de fondo mientras el modal está abierto
  useEffect(() => {
    if (!kind) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [kind, onClose]);

  if (!mounted || !kind) return null;

  const doc = getLegalDoc(kind);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
    >
      {/* Fondo oscuro: clic para cerrar */}
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Panel del modal */}
      <div className="relative w-full max-w-2xl max-h-[88vh] flex flex-col bg-background rounded-2xl shadow-2xl overflow-hidden">
        {/* Encabezado fijo con título y botón de cerrar */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-7 py-4 border-b bg-gradient-to-r from-red-600 to-red-500 text-white shrink-0">
          <div className="min-w-0">
            <h2
              id="legal-modal-title"
              className="text-lg sm:text-xl font-bold leading-tight"
            >
              {doc.title}
            </h2>
            <p className="text-white/80 text-xs mt-1">{doc.subtitle}</p>
          </div>
          <button
            onClick={onClose}
            aria-label={t("legal.cerrar")}
            title={t("legal.cerrar")}
            className="shrink-0 w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-colors"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* Cuerpo con scroll de lectura */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-7 py-6 space-y-3 text-sm leading-relaxed text-muted-foreground [&_h3]:text-base [&_h3]:font-bold [&_h3]:text-foreground [&_h3]:mt-6 [&_h3]:mb-2 [&_strong]:font-semibold [&_strong]:text-foreground [&_a]:text-red-600 [&_a:hover]:underline">
          <p>{doc.intro}</p>
          {doc.sections.map((section, i) => (
            <Fragment key={i}>
              {section.heading ? <h3>{section.heading}</h3> : null}
              <p>{section.body}</p>
            </Fragment>
          ))}
        </div>

        {/* Pie con botón de cerrar */}
        <div className="shrink-0 border-t px-5 sm:px-7 py-3 flex items-center justify-between gap-3 bg-background">
          <span className="text-xs text-muted-foreground truncate">
            Venezuela Bike and Run® · Caracas, Venezuela
          </span>
          <button
            onClick={onClose}
            className="shrink-0 px-4 py-2 gradient-primary rounded-lg text-white text-sm font-medium hover:opacity-90 transition-opacity"
          >
            {t("legal.cerrar")}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
