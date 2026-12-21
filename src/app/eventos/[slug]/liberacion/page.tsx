import { db } from "@/lib/db";
import { Metadata } from "next";
import { Printer, FileDown } from "lucide-react";
import {
  generateWaiverCompactDocument,
  type WaiverAthlete,
} from "@/lib/waiver";
import { disciplinaLabel, loadWaiverContext } from "@/lib/waiver-doc";

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ reg?: string; t?: string }>;
}

export const metadata: Metadata = {
  title: "Liberación de Responsabilidad",
  // Documento con datos personales (enlace firmado): nunca indexable
  robots: { index: false, follow: false },
};

/**
 * /eventos/[slug]/liberacion
 *
 * Liberación de Responsabilidad generada AUTOMÁTICAMENTE con los datos y
 * la fecha del evento — cada evento tiene su plantilla sin carga manual.
 *
 * - Sin parámetros: plantilla del evento (lista para imprimir).
 * - ?reg=<id>&t=<firma HMAC>: documento PRE-RELLENADO con los datos del
 *   atleta (y de su compañero/a de dupla) + modalidad/distancia, categoría
 *   y dorsal + línea de firmas, listo para descargar/imprimir. La firma es
 *   irrefabricable; sin firma válida se muestra la plantilla del evento
 *   (nunca datos personales).
 *
 * Los botones ofrecen DESCARGA DIRECTA del PDF (endpoint firmado) además
 * de la impresión del documento en pantalla.
 */
export default async function LiberacionPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const { reg, t } = await searchParams;

  // Los slugs históricos pueden contener ESPACIO («…de-san sebastian»): el
  // param de las PÁGINAS de Next viaja SIN decodificar (%20) y el findUnique
  // exacto falla («Evento no encontrado») aunque el mismo slug sí resuelve en
  // los API handlers (que sí lo reciben decodificado). Segundo intento con el
  // slug decodificado — sin cambiar nada cuando el primer lookup ya funciona.
  let event = await db.event.findUnique({ where: { slug }, select: { slug: true } });
  if (!event) {
    try {
      const decoded = decodeURIComponent(slug);
      if (decoded && decoded !== slug) {
        event = await db.event.findUnique({ where: { slug: decoded }, select: { slug: true } });
      }
    } catch {}
  }
  if (!event) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <p className="text-center text-sm text-gray-600">
          Evento no encontrado.
        </p>
      </main>
    );
  }

  const ctx = await loadWaiverContext(slug, reg, t);
  const ev = ctx.event;
  const athlete = ctx.athlete;
  const isDupla = ctx.isDupla;

  const documentText = ev
    ? generateWaiverCompactDocument({
        event: {
          title: ev.title,
          date: ev.date,
          organizer: ev.organizer || "VzlaBike and Run®",
          location: ev.location,
          disciplina: disciplinaLabel(ev.sportType),
        },
        athlete,
        partner: ctx.partner,
        isDupla,
      })
    : "";

  const pdfHref = `/api/events/${slug}/liberacion/pdf${
    athlete ? `?reg=${encodeURIComponent(String(reg))}&t=${encodeURIComponent(String(t))}` : ""
  }`;

  return (
    <main className="min-h-screen bg-gray-100 py-6 print:bg-white print:py-0">
      {/* Barra de acciones (no se imprime) */}
      <div className="mx-auto mb-4 flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-gray-900">
            Declaración de Liberación de Responsabilidad
          </p>
          <p className="truncate text-xs text-gray-500">
            {ev?.title}
            {athlete
              ? ` — pre-rellenada para ${athlete.nombre}${
                  isDupla ? " (dupla)" : ""
                }`
              : " — plantilla del evento"}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <a
            href={pdfHref}
            download
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 shadow-sm hover:bg-gray-50"
          >
            <FileDown className="size-4" /> Descargar PDF
          </a>
          <button
            type="button"
            data-print-button
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-700"
          >
            <Printer className="size-4" /> Imprimir
          </button>
        </div>
      </div>

      {/* Documento */}
      <div className="mx-auto max-w-3xl px-4 print:max-w-none print:px-0">
        <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm sm:p-10 print:rounded-none print:border-0 print:p-0 print:shadow-none">
          <pre
            className="whitespace-pre-wrap text-[12.5px] leading-relaxed text-gray-900"
            style={{
              // Fuente de máquina de escribir EN PANTALLA igual que el PDF
              // (font-mono de Tailwind apunta a --font-geist-mono, que no
              // está definida en este layout → caería a Figtree)
              fontFamily: "ui-monospace, 'Courier New', Courier, monospace",
            }}
          >
            {documentText}
          </pre>
        </div>
      </div>

      {/* Script mínimo: imprime al pulsar el botón (RSC-safe, sin cliente) */}
      <script
        dangerouslySetInnerHTML={{
          __html:
            "document.querySelector('[data-print-button]').addEventListener('click',function(){window.print();});",
        }}
      />
    </main>
  );
}
