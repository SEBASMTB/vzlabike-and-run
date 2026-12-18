/**
 * VbrLoader — Logo de Venezuela Bike and Run como indicador de espera.
 *
 * Reemplaza el «circulito genérico» (Loader2 de lucide + spin de borde) por
 * una animación LIGERA del logo VBR:
 *  - Solo anima transform y opacity (GPU, sin layout thrashing).
 *  - Un solo elemento SVG inline (sin imágenes que descargar; hereda el color
 *    del texto con fill="currentColor" para funcionar sobre claro y oscuro).
 *  - Respeta prefers-reduced-motion: con movimiento reducido el logo queda
 *    ESTÁTICO (la animación completa se desactiva en globals.css).
 *
 * Uso (drop-in de <Loader2 className="size-4 animate-spin" />):
 *   <VbrLoader className="size-4" />
 */
export function VbrLoader({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 256 256"
      fill="currentColor"
      aria-hidden="true"
      className={`vbr-loader ${className}`}
      focusable="false"
    >
      {/* Marca VBR — vector oficial (upload/vbr.svg, exportado de AI) */}
      <path d="M124.61,81.68h-11.09h-6.25l-37.45,72.01L60.3,95.95c-0.05-0.28-0.1-0.56-0.15-0.82l-0.44-2.65
	c-0.7-4.3-2.21-7.25-4.54-8.86c-2.33-1.59-5.18-2.29-8.56-2.1c-3.74,0.22-6.65,1.21-8.74,2.97c-2.09,1.77-3.36,4.66-3.85,8.68
	l-0.43,4.01l6.27-0.36c1.25-0.07,2.13,0.12,2.65,0.58c0.52,0.46,0.9,1.22,1.14,2.27l0.18,0.99l11.2,68.19
	c0.96,5.66,4.36,8.43,10.9,8.43c5.94,0,10.18-2.53,13.21-8.43l37.23-71.41h23.04c5.58,0,8.24,2.77,7.15,9.16l-0.85,4.21
	c-1.09,6.38-4.61,9.27-10.06,9.27h-23.4l-8.23,15.77h28.84c5.45,0.12,7.88,3.26,6.67,9.75l-0.85,4.95
	c-1.22,6.62-4.73,9.26-10.31,9.26H91.54l-8.22,15.78h47.62c11.76,0,20.98-5.78,23.16-17.83l2.91-16.62
	c1.08-6.49-2.07-9.76-4.73-12.15c3.63-2.41,7.88-5.42,9.08-12.16l2.92-16.62c2.18-12.04-4.97-18.54-16.73-18.54H124.61z" />
      <path d="M168.86,98.21h29.75c5.58,0,8.25,2.77,7.15,9.15l-1.57,8.55c-1.09,6.38-4.73,9.15-10.3,9.15H172.3
	c-8.99,0-12.62,9.22-8.11,14.81l28,36.49h20.36l-27.4-35.4h8.13c18.3,0,24.24-6.99,26.54-20.6l3.52-19.38
	c2.18-12.05-4.85-18.55-16.61-18.55H162.1c0.87,0.65,1.66,1.37,2.38,2.17c2.85,3.12,4.41,7.24,4.41,12.27
	C168.9,97.3,168.89,97.75,168.86,98.21" />
    </svg>
  );
}
