/**
 * BANDERAS INLINE (SVG) — Venezuela y Colombia.
 *
 * Por qué SVG integrado y NO emoji (🇻🇪 / 🇨🇴): los emojis de bandera NO se
 * renderizan en Windows (Chrome/Edge/Firefox muestran las letras "VE"/"CO"),
 * varían entre sistemas y pueden verse rotos o pixelados. Con SVG vectorial
 * inline la bandera se ve IDÉNTICA y NÍTIDA en cualquier sistema, navegador
 * y tamaño (no depende de fuentes, ni de archivos externos, ni de next/image).
 *
 * Colores oficiales compartidos por ambas banderas:
 *   Amarillo #FCD116 · Azul #003893 · Rojo #CE1126
 * Proporción oficial 2:3 (renderizada en viewBox 300×200).
 * La bandera de Venezuela lleva sus 8 estrellas blancas en ARCO sobre la
 * franja azul (±11.25°, ±33.75°, ±56.25°, ±78.75° sobre centro (150,110)).
 *
 * Uso: <BanderaVenezuela className="h-3 w-[18px] rounded-[2px] ring-1 ring-black/10" />
 * (el anillo/rounded lo da el caller según el fondo: claro u oscuro).
 */

const ESTRELLA =
  "M0.00 -6.00 L1.35 -1.85 L5.71 -1.85 L2.18 0.71 L3.53 4.85 L0.00 2.29 L-3.53 4.85 L-2.18 0.71 L-5.71 -1.85 L-1.35 -1.85 Z";

/** Posiciones (x, y) de las 8 estrellas del arco, dentro de la franja azul */
const ESTRELLAS_ARCO: [number, number][] = [
  [144.54, 82.54],
  [155.46, 82.54],
  [134.44, 86.72],
  [165.56, 86.72],
  [126.72, 94.44],
  [173.28, 94.44],
  [122.54, 104.54],
  [177.46, 104.54],
];

interface BanderaProps {
  /** Clases de tamaño y borde, ej. "h-3 w-[18px] rounded-[2px] ring-1 ring-black/10" */
  className?: string;
}

export function BanderaVenezuela({ className = "h-3 w-[18px]" }: BanderaProps) {
  return (
    <svg
      viewBox="0 0 300 200"
      className={className}
      role="img"
      aria-label="Bandera de Venezuela"
      focusable="false"
    >
      <rect width="300" height="66.67" fill="#FCD116" />
      <rect y="66.67" width="300" height="66.67" fill="#003893" />
      <rect y="133.33" width="300" height="66.67" fill="#CE1126" />
      {ESTRELLAS_ARCO.map(([x, y]) => (
        <path
          key={`${x}-${y}`}
          d={ESTRELLA}
          transform={`translate(${x} ${y})`}
          fill="#fff"
        />
      ))}
    </svg>
  );
}

export function BanderaColombia({ className = "h-3 w-[18px]" }: BanderaProps) {
  return (
    <svg
      viewBox="0 0 300 200"
      className={className}
      role="img"
      aria-label="Bandera de Colombia"
      focusable="false"
    >
      <rect width="300" height="100" fill="#FCD116" />
      <rect y="100" width="300" height="50" fill="#003893" />
      <rect y="150" width="300" height="50" fill="#CE1126" />
    </svg>
  );
}
