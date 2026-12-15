/**
 * CLIENTES Y ALIADOS — configuración de logos de la home.
 *
 * CÓMO AGREGAR O ACTUALIZAR UN LOGO (2 pasos):
 *  1. Guarda el archivo en `public/aliados/` (PNG/SVG/WebP con fondo
 *     transparente, resolución ~2x del tamaño final para que se vea nítido).
 *  2. Añade una entrada en la lista `partners` de abajo:
 *       { name: "Marca", logo: "/aliados/marca.png" }
 *
 * La galería se dibuja sola en una CUADRÍCULA simétrica y responsive
 * (2 columnas en móvil, 3 en tablet, 5 en escritorio — se reacomoda sola
 * al añadir más logos): TODOS los logos se muestran con la MISMA altura
 * (h-14 / md:h-16) centrados en su celda, sin importar el tamaño del
 * archivo. `width`/`height` solo dan el tamaño intrínseco a next/image
 * (evita saltos de layout); el tamaño de RENDER es uniforme por CSS.
 *
 * imgClass (opcional): clases extra para la imagen. Los logos BLANCOS
 * (pensados para fondos oscuros) se pueden siluetear con "brightness-0".
 */

export interface Partner {
  name: string;
  /** Ruta pública del logo, ej. "/aliados/marca.png" o "/aliados/marca.svg" */
  logo: string;
  /** Ancho intrínseco del archivo en px (pista para next/image, default 140) */
  width?: number;
  /** Alto intrínseco del archivo en px (pista para next/image, default 60) */
  height?: number;
  /** Clases extra para la <img> (ej. "brightness-0" para logos blancos) */
  imgClass?: string;
}

export const partners: Partner[] = [
  {
    // SVG vectorial integrado en el proyecto (trazado desde la marca oficial):
    // nítido a cualquier tamaño y con relleno oscuro horneado, sin depender
    // de archivos subidos ni de filtros CSS.
    name: "World Triathlon",
    logo: "/aliados/logo-world-triathlon.svg",
    width: 499,
    height: 179,
  },
  { name: "UCI", logo: "/aliados/logo-uci.png", width: 80, height: 80 },
  {
    name: "World Athletics",
    logo: "/aliados/logo-world-athletics-2.png",
    width: 140,
    height: 60,
  },
  { name: "FEVETRI", logo: "/aliados/logo-fevetri.png", width: 120, height: 120 },
  {
    name: "Federación Venezolana de Atletismo",
    logo: "/aliados/logo-fva.png",
    width: 120,
    height: 120,
  },
];
