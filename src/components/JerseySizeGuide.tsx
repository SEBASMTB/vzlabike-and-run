"use client";

import { Shirt } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Guía ilustrada de tallas del Jersey / Maillot (Ajuste FIT).
 *
 * Se muestra:
 *  - En la página pública del evento cuando el organizador activa
 *    "¿El evento incluye Maillot / Jersey?" en /admin/eventos.
 *  - En el paso 2 del wizard de inscripción (selector de talla del jersey).
 *
 * Contiene las tablas de medidas para Hombre y Mujer (Pecho y Largo de talle,
 * XS a 3XL) y los pasos de medición.
 */

export interface JerseyRow {
  size: string;
  chest: string;
  length: string;
}

export const JERSEY_TABLE_HOMBRE: JerseyRow[] = [
  { size: "XS", chest: "86 – 91", length: "66" },
  { size: "S", chest: "92 – 97", length: "68" },
  { size: "M", chest: "98 – 103", length: "70" },
  { size: "L", chest: "104 – 109", length: "72" },
  { size: "XL", chest: "110 – 115", length: "74" },
  { size: "2XL", chest: "116 – 121", length: "76" },
  { size: "3XL", chest: "122 – 127", length: "78" },
];

export const JERSEY_TABLE_MUJER: JerseyRow[] = [
  { size: "XS", chest: "78 – 83", length: "60" },
  { size: "S", chest: "84 – 89", length: "62" },
  { size: "M", chest: "90 – 95", length: "64" },
  { size: "L", chest: "96 – 101", length: "66" },
  { size: "XL", chest: "102 – 107", length: "68" },
  { size: "2XL", chest: "108 – 113", length: "70" },
  { size: "3XL", chest: "114 – 119", length: "72" },
];

/** Ilustración SVG del jersey con las líneas de medición (pecho / largo) */
function JerseyIllustration() {
  return (
    <svg
      viewBox="0 0 200 220"
      className="w-full max-w-[200px] mx-auto"
      role="img"
      aria-label="Ilustración del jersey con las líneas de medición del pecho y del largo de talle"
    >
      {/* Cuerpo del jersey */}
      <path
        d="M70 25 L60 30 L35 45 L20 75 L40 88 L48 75 L48 195 Q48 200 53 200 L147 200 Q152 200 152 195 L152 75 L160 88 L180 75 L165 45 L140 30 L130 25 Q120 45 100 45 Q80 45 70 25 Z"
        fill="#fee2e2"
        stroke="#dc2626"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Cuello */}
      <path
        d="M70 25 Q100 50 130 25"
        fill="none"
        stroke="#dc2626"
        strokeWidth="3"
      />
      {/* Mangas - línea de costura */}
      <path d="M48 75 L48 60 M152 75 L152 60" stroke="#f87171" strokeWidth="2" strokeDasharray="4 3" />
      {/* Línea de medición del PECHO */}
      <line x1="48" y1="90" x2="152" y2="90" stroke="#1d4ed8" strokeWidth="2" strokeDasharray="6 3" />
      <line x1="48" y1="80" x2="48" y2="100" stroke="#1d4ed8" strokeWidth="2" />
      <line x1="152" y1="80" x2="152" y2="100" stroke="#1d4ed8" strokeWidth="2" />
      <text x="100" y="86" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#1d4ed8">
        1 · Pecho
      </text>
      {/* Línea de medición del LARGO */}
      <line x1="170" y1="35" x2="170" y2="200" stroke="#166534" strokeWidth="2" strokeDasharray="6 3" />
      <line x1="160" y1="35" x2="180" y2="35" stroke="#166534" strokeWidth="2" />
      <line x1="160" y1="200" x2="180" y2="200" stroke="#166534" strokeWidth="2" />
      <text x="164" y="120" textAnchor="end" fontSize="10" fontWeight="bold" fill="#166534" transform="rotate(90 164 120)">
        2 · Largo
      </text>
      {/* Cremallera */}
      <line x1="100" y1="50" x2="100" y2="200" stroke="#f87171" strokeWidth="2" />
    </svg>
  );
}

function SizeTable({ title, rows, tone }: { title: string; rows: JerseyRow[]; tone: "hombre" | "mujer" }) {
  return (
    <div className="rounded-xl border overflow-hidden bg-white">
      <div
        className={cn(
          "px-4 py-2 text-sm font-bold text-white",
          tone === "hombre" ? "bg-blue-600" : "bg-pink-600"
        )}
      >
        {title}
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-muted/60 text-muted-foreground">
            <th className="text-left px-4 py-2 font-semibold">Talla</th>
            <th className="text-center px-4 py-2 font-semibold">Pecho (cm)</th>
            <th className="text-center px-4 py-2 font-semibold">Largo de talle (cm)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.size} className="border-t">
              <td className="px-4 py-2 font-bold">{r.size}</td>
              <td className="px-4 py-2 text-center font-mono">{r.chest}</td>
              <td className="px-4 py-2 text-center font-mono">{r.length}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function JerseySizeGuide({
  compact = false,
  className,
}: {
  /** compact: para el modal del wizard (menos espacio vertical) */
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("space-y-6", className)}>
      <div className={cn(
        "rounded-xl border bg-gradient-to-br from-red-50 to-indigo-50 p-4 sm:p-5 flex flex-col sm:flex-row items-center gap-4 sm:gap-6"
      )}>
        <div className="shrink-0 w-32 sm:w-40">
          <JerseyIllustration />
        </div>
        <div className="text-sm space-y-2">
          <p className="font-bold text-base flex items-center gap-2 text-foreground">
            <Shirt className="size-4 text-red-600" />
            Guía de Tallas — Jersey / Maillot (Ajuste FIT)
          </p>
          <p className="text-muted-foreground">
            El corte <strong>FIT</strong> es deportivo y ceñido al cuerpo, diseñado
            para pedalear o correr sin roces. Toma las medidas sobre el cuerpo, con
            una cinta métrica flexible, y compáralas con la tabla.
          </p>
          <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
            <li>
              <strong className="text-blue-700">Pecho:</strong> mide la parte más
              ancha del pecho, con la cinta bien horizontal y los brazos relajados
              a los lados. Respira normal.
            </li>
            <li>
              <strong className="text-green-700">Largo de talle:</strong> mide desde
              el punto más alto del hombro (junto a la base del cuello) hasta el
              bajo del jersey, pasando por el pecho.
            </li>
            {!compact && (
              <li>
                <strong>¿Entre dos tallas?</strong> Si buscas un ajuste más cómodo
                elige la talla mayor; para un ajuste de competición ceñido, la menor.
              </li>
            )}
          </ol>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SizeTable title="HOMBRE" rows={JERSEY_TABLE_HOMBRE} tone="hombre" />
        <SizeTable title="MUJER" rows={JERSEY_TABLE_MUJER} tone="mujer" />
      </div>

      {!compact && (
        <p className="text-xs text-muted-foreground">
          Medidas en centímetros. Las tallas XS a 3XL corresponden al corte Ajuste
          FIT del jersey oficial del evento; el número y chip no dependen de la
          talla elegida.
        </p>
      )}
    </div>
  );
}
