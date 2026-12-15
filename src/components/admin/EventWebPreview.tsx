"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Monitor, Smartphone } from "lucide-react";

/**
 * EventWebPreview — previsualización REAL de cómo se verán las imágenes del
 * evento en la web pública (computadora y celular), SIN guardar nada:
 *
 *  · Computadora: tarjeta de la cartelera (recorte 3:1 del afiche) + hero
 *    del detalle del evento con su altura real (420px) y degradados.
 *  · Celular: hero del detalle con el banner VERTICAL en su marco real de
 *    280px (object-cover, object-top — exactamente como lo pinta la web) y
 *    la sección de la franela tal como se ve en el kit.
 *
 * Botón autocontenido: se coloca en la sección "Banners / Media" y junto a
 * la foto de la franela; siempre refleja los valores ACTUALES del
 * formulario (aunque no se hayan guardado todavía).
 */

interface EventWebPreviewProps {
  title: string;
  location: string;
  imageUrl?: string;
  bannerImage?: string;
  bannerVerticalUrl?: string;
  shirtImage?: string;
  price?: number | string;
  distance?: string;
  /** Texto del botón disparador */
  label?: string;
}

function fmtDate(d: string): string {
  try {
    const date = new Date(d);
    if (isNaN(date.getTime())) return "";
    return date.toLocaleDateString("es-VE", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function EventWebPreview(props: EventWebPreviewProps) {
  const {
    title,
    location,
    imageUrl,
    bannerImage,
    bannerVerticalUrl,
    shirtImage,
    price,
    distance,
    label = "Ver cómo se verá en la web",
  } = props;

  const [open, setOpen] = useState(false);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");

  const mainSrc = bannerImage || imageUrl || bannerVerticalUrl || "";
  const mobileSrc = bannerVerticalUrl || mainSrc;
  const priceLabel =
    typeof price === "number" && price > 0
      ? `$${price}`
      : typeof price === "string" && price
        ? price
        : "";

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Monitor className="size-3.5 mr-1.5" />
        {label}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Previsualización en la web pública</DialogTitle>
            <DialogDescription>
              Así se ve tu evento AHORA con las imágenes cargadas — revisa el
              encuadre antes de guardar. En móvil se usa el banner vertical
              (si subiste uno) con recorte object-cover desde arriba.
            </DialogDescription>
          </DialogHeader>

          {/* Selector de dispositivo */}
          <div className="flex items-center justify-center gap-2">
            <Button
              variant={device === "desktop" ? "default" : "outline"}
              size="sm"
              onClick={() => setDevice("desktop")}
              className={device === "desktop" ? "gradient-primary text-white border-0" : ""}
            >
              <Monitor className="size-4 mr-1.5" /> Computadora
            </Button>
            <Button
              variant={device === "mobile" ? "default" : "outline"}
              size="sm"
              onClick={() => setDevice("mobile")}
              className={device === "mobile" ? "gradient-primary text-white border-0" : ""}
            >
              <Smartphone className="size-4 mr-1.5" /> Celular
            </Button>
          </div>

          {device === "desktop" ? (
            <div className="space-y-4">
              {/* Tarjeta de la cartelera (/eventos) */}
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                  Tarjeta en la cartelera de eventos
                </p>
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden w-full max-w-sm">
                  <div className="relative aspect-[3/1] bg-gray-100 overflow-hidden">
                    {mainSrc ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={mainSrc}
                        alt={title}
                        className="absolute inset-0 w-full h-full object-cover object-top"
                      />
                    ) : (
                      <div className="absolute inset-0 gradient-primary flex items-center justify-center text-white font-black text-2xl">
                        {title ? title.slice(0, 3).toUpperCase() : "VBR"}
                      </div>
                    )}
                  </div>
                  <div className="p-4">
                    <div className="flex items-center gap-2 mb-1.5">
                      <Badge className="bg-red-100 text-red-700 border-red-200 hover:bg-red-100">
                        Carrera
                      </Badge>
                      {priceLabel && (
                        <span className="text-sm font-extrabold text-red-600">
                          {priceLabel}
                        </span>
                      )}
                    </div>
                    <h3 className="font-bold text-lg text-gray-900 leading-tight">
                      {title || "(título del evento)"}
                    </h3>
                    <p className="text-xs text-gray-500 mt-1">
                      {fmtDate("")} · {location || "(lugar)"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Hero del detalle (computadora) */}
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">
                  Portada del detalle del evento (escritorio · altura real 420&nbsp;px)
                </p>
                <div className="rounded-xl overflow-hidden border">
                  <div className="relative h-[220px] bg-gray-100 overflow-hidden">
                    {mainSrc ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={mainSrc}
                        alt={title}
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    ) : (
                      <div className="absolute inset-0 gradient-primary" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                    <div className="absolute bottom-0 left-0 right-0 p-4">
                      <h3 className="text-2xl font-bold text-white leading-tight">
                        {title || "(título del evento)"}
                      </h3>
                      <p className="text-white/90 text-sm mt-1">
                        {location || "(lugar del evento)"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4 flex flex-col items-center">
              {/* Hero del detalle (celular) */}
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 text-center">
                  Portada en el celular (altura real 280&nbsp;px · usa el banner
                  vertical)
                </p>
                <div className="rounded-[2rem] border-[6px] border-gray-800 bg-white shadow-xl overflow-hidden w-[300px] mx-auto">
                  <div className="h-5 bg-gray-800 flex justify-center items-end pb-0.5">
                    <div className="w-16 h-2.5 bg-black rounded-full" />
                  </div>
                  <div className="relative h-[280px] bg-gray-100 overflow-hidden">
                    {mobileSrc ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={mobileSrc}
                        alt={title}
                        className="absolute inset-0 w-full h-full object-cover object-top"
                      />
                    ) : (
                      <div className="absolute inset-0 gradient-primary" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                    <div className="absolute bottom-0 left-0 right-0 p-3">
                      <h3 className="text-xl font-bold text-white leading-tight">
                        {title || "(título del evento)"}
                      </h3>
                      <p className="text-white/90 text-xs mt-1">
                        {location || "(lugar del evento)"}
                      </p>
                    </div>
                  </div>
                  <div className="p-3">
                    <p className="text-[10px] text-gray-400 text-center mb-2">
                      ← así de encuadrada llega tu imagen al celular
                    </p>
                    {/* Franela tal como se ve en la sección del kit */}
                    {shirtImage ? (
                      <div className="rounded-lg border bg-gray-50 p-2">
                        <p className="text-[10px] font-semibold text-gray-500 uppercase mb-1.5">
                          Franela oficial del kit
                        </p>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={shirtImage}
                          alt="Franela"
                          className="w-full h-36 object-contain"
                        />
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed bg-gray-50 p-3 text-center">
                        <p className="text-[11px] text-gray-400">
                          {distance ? `Distancia: ${distance}` : ""}
                          <br />
                          Sin foto de franela cargada — así la sección no se
                          muestra
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
