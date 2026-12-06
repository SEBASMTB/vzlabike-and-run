import { db } from "@/lib/db";
import { Metadata } from "next";
import { Printer } from "lucide-react";
import {
  generateWaiverDocument,
  verifyWaiverToken,
  type WaiverAthlete,
} from "@/lib/waiver";

interface PageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ reg?: string; t?: string }>;
}

export const metadata: Metadata = {
  title: "Liberación de Responsabilidad",
  // Documento con datos personales (enlace firmado): nunca indexable
  robots: { index: false, follow: false },
};

/** Fecha de nacimiento DD/MM/YYYY o ISO → edad en años cumplidos */
function ageFromDob(raw: string | null | undefined): number | null {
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

/**
 * /eventos/[slug]/liberacion
 *
 * Liberación de Responsabilidad generada AUTOMÁTICAMENTE con los datos y
 * la fecha del evento — cada evento tiene su plantilla sin carga manual.
 *
 * - Sin parámetros: plantilla del evento (lista para imprimir).
 * - ?reg=<id>&t=<firma HMAC>: documento PRE-RELLENADO con los datos del
 *   atleta (y de su compañero/a de dupla) + línea de firmas, listo para
 *   descargar/imprimir. La firma es irrefabricable; sin firma válida se
 *   muestra la plantilla del evento (nunca datos personales).
 */
export default async function LiberacionPage({ params, searchParams }: PageProps) {
  const { slug } = await params;
  const { reg, t } = await searchParams;

  const event = await db.event.findUnique({ where: { slug } });
  if (!event) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4">
        <p className="text-center text-sm text-gray-600">
          Evento no encontrado.
        </p>
      </main>
    );
  }

  // ── Documento pre-rellenado (solo con firma HMAC válida) ──
  let athlete: WaiverAthlete | null = null;
  let partner: WaiverAthlete | null = null;
  let isDupla = false;

  if (reg && t && verifyWaiverToken(reg, t)) {
    try {
      const row = await db.registration.findUnique({ where: { id: reg } });
      // La inscripción debe pertenecer a ESTE evento (el slug manda)
      if (row && row.eventId === event.id) {
        athlete = {
          nombre: `${row.firstName} ${row.lastName}`.trim(),
          cedula: row.idNumber || "",
          fechaNacimiento: row.dateOfBirth || null,
          edad: ageFromDob(row.dateOfBirth),
        };
        if (row.registrationType === "dupla" && row.recipientCedula) {
          // El par enlazado: su fila hermana guarda la fecha de nacimiento real
          const pairRow = await db.registration.findFirst({
            where: {
              eventId: event.id,
              idNumber: row.recipientCedula.toUpperCase(),
            },
          });
          partner = {
            nombre:
              (pairRow
                ? `${pairRow.firstName} ${pairRow.lastName}`.trim()
                : "") ||
              row.recipientName ||
              "",
            cedula: row.recipientCedula,
            fechaNacimiento: pairRow?.dateOfBirth || null,
            edad: ageFromDob(pairRow?.dateOfBirth),
          };
          isDupla = true;
        }
      }
    } catch {
      athlete = null; // fallback seguro: plantilla del evento
    }
  }

  const documentText = generateWaiverDocument({
    event: {
      title: event.title,
      date: event.date,
      organizer: event.organizer || "VzlaBike and Run®",
      location: event.location,
    },
    athlete,
    partner,
    isDupla,
  });

  return (
    <main className="min-h-screen bg-gray-100 py-6 print:bg-white print:py-0">
      {/* Barra de acciones (no se imprime) */}
      <div className="mx-auto mb-4 flex max-w-3xl items-center justify-between gap-3 px-4 print:hidden">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-gray-900">
            Declaración de Liberación de Responsabilidad
          </p>
          <p className="truncate text-xs text-gray-500">
            {event.title}
            {athlete
              ? ` — pre-rellenada para ${athlete.nombre}${
                  isDupla ? " (dupla)" : ""
                }`
              : " — plantilla del evento"}
          </p>
        </div>
        <button
          type="button"
          data-print-button
          className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-red-700"
        >
          <Printer className="size-4" /> Imprimir / Guardar PDF
        </button>
      </div>

      {/* Documento */}
      <div className="mx-auto max-w-3xl px-4 print:max-w-none print:px-0">
        <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm sm:p-10 print:rounded-none print:border-0 print:p-0 print:shadow-none">
          <pre
            className="whitespace-pre-wrap font-serif text-[13px] leading-relaxed text-gray-900"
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
