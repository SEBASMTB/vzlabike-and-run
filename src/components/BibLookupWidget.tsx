"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { KeyRound, Search, CheckCircle, Clock, XCircle } from "lucide-react";
import { VbrLoader } from "@/components/VbrLoader";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/lib/i18n";

/**
 * Widget público "Busca tu dorsal" — MUCHO MÁS VISIBLE: tarjeta de alto
 * contraste (fondo oscuro corporativo, título directo, subtítulo explicativo
 * y botón rojo de llamada a la acción) para que ningún participante pase por
 * alto la consulta. El corredor escribe su número de documento y ve el estado
 * de su inscripción con el dorsal y la caja de retiro asignados. Puede
 * escribir SOLO el número (sin la letra V/E): la API maneja automáticamente
 * el prefijo/tipo de documento (V, E, pasaporte) buscando entre todas las
 * formas bajo las que la inscripción pudo quedar guardada. Solo datos
 * mínimos (sin PII sensible).
 *
 * TODOS los textos de la interfaz pasan por i18n (ES/EN): la consulta a la API
 * y los datos que devuelve (nombre, estado, DORSAL y caja) no cambian — el
 * dorsal se muestra tal cual lo asigna el organizador. La LÓGICA de consulta
 * es idéntica a la anterior: solo cambió la presentación.
 */

interface LookupResult {
  found: boolean;
  message?: string;
  firstName?: string;
  lastName?: string;
  category?: string;
  status?: string;
  bibNumber?: number | null;
  bibBoxLabel?: string | null;
  shirtSize?: string | null;
  rejectReason?: string | null;
}

export function BibLookupWidget({ slug }: { slug: string }) {
  const { t } = useLanguage();
  const [cedula, setCedula] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<LookupResult | null>(null);
  const [error, setError] = useState("");

  const handleLookup = async () => {
    const value = cedula.trim();
    if (value.length < 5) {
      setError(t("detalle.consultaCedulaCorta"));
      return;
    }
    setError("");
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch(
        `/api/events/${encodeURIComponent(slug)}/mi-inscripcion?cedula=${encodeURIComponent(value)}`
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        // Mensajes de la API (429/400/500) vienen en español: se muestra el
        // equivalente del idioma activo; el texto del servidor solo como
        // respaldo si el navegador no lo pudo interpretar.
        setError(data?.error || t("detalle.consultaError"));
      } else {
        setResult(data);
      }
    } catch {
      setError(t("detalle.consultaError"));
    } finally {
      setLoading(false);
    }
  };

  const statusUI =
    result?.status === "APPROVED"
      ? { label: t("detalle.consultaConfirmado"), cls: "bg-emerald-100 text-emerald-700 border-emerald-200", icon: CheckCircle }
      : result?.status === "REJECTED"
      ? { label: t("detalle.consultaRechazado"), cls: "bg-red-100 text-red-700 border-red-200", icon: XCircle }
      : { label: t("detalle.consultaPendiente"), cls: "bg-amber-100 text-amber-700 border-amber-200", icon: Clock };

  return (
    <div
      id="busca-tu-dorsal"
      className="overflow-hidden rounded-xl bg-gradient-to-br from-[#0f3460] via-[#16213e] to-[#1a1a2e] p-5 shadow-lg ring-1 ring-white/10"
    >
      <p className="flex items-center gap-2 text-base font-extrabold uppercase tracking-wide text-white">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-amber-400">
          <KeyRound className="size-4 text-[#1a1a2e]" />
        </span>
        {t("detalle.consultaTituloGrande")}
      </p>
      <p className="mt-1.5 text-xs leading-relaxed text-white/75">
        {t("detalle.consultaSubtitulo")}
      </p>

      <div className="mt-3 flex gap-2">
        <Input
          value={cedula}
          onChange={(e) => {
            setCedula(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleLookup();
          }}
          placeholder={t("detalle.consultaPlaceholder")}
          className="h-10 border-0 bg-white text-gray-900 shadow-inner placeholder:text-gray-500 focus-visible:ring-2 focus-visible:ring-amber-400"
          aria-label={t("detalle.consultaAria")}
        />
        <Button
          size="sm"
          onClick={handleLookup}
          disabled={loading}
          className="h-10 shrink-0 border-0 bg-red-600 px-4 text-sm font-bold text-white shadow hover:bg-red-700 focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          {loading ? (
            <VbrLoader className="size-4" />
          ) : (
            <Search className="size-4" />
          )}
          {t("detalle.consultaCta")}
        </Button>
      </div>
      {error && (
        <p className="mt-2 text-xs font-medium text-amber-300">{error}</p>
      )}

      {result && !error && (
        <div className="mt-3 rounded-lg border border-white/15 bg-white px-3 py-2.5 text-sm text-gray-900">
          {result.found ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-gray-900">
                  {result.firstName} {result.lastName}
                </span>
                <Badge variant="outline" className={cn("text-xs", statusUI.cls)}>
                  <statusUI.icon className="mr-1 size-3" />
                  {statusUI.label}
                </Badge>
              </div>
              {result.category && (
                <p className="text-xs text-muted-foreground">
                  {t("detalle.consultaCategoria")} <span className="font-medium text-gray-700">{result.category}</span>
                </p>
              )}
              {result.bibNumber != null ? (
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-bold text-red-600 font-mono text-base">
                    {t("detalle.consultaDorsal").replace("{n}", String(result.bibNumber))}
                  </span>
                  {result.bibBoxLabel && (
                    <Badge variant="outline" className="text-xs border-blue-200 bg-blue-50 text-blue-700">
                      {result.bibBoxLabel}
                    </Badge>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {t("detalle.consultaRetiro")}
                  </span>
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t("detalle.consultaSinDorsal")}
                </p>
              )}
              {result.status === "REJECTED" && result.rejectReason && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2">
                  <p className="text-xs font-semibold text-red-800">
                    {t("detalle.consultaMotivo")} {result.rejectReason}
                  </p>
                  <p className="mt-1 text-xs text-red-700">
                    {t("detalle.consultaCorrige")}
                  </p>
                  <a
                    href="https://wa.me/584120162685"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-block rounded-md bg-[#25d366] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
                  >
                    {t("detalle.consultaWhatsapp")}
                  </a>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              {t("detalle.consultaNoEncontrado")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
