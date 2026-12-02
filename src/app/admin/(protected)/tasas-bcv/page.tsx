"use client";

import { useCallback, useEffect, useState } from "react";
import { TrendingUp, RefreshCw, Loader2, CheckCircle2, AlertTriangle, Info } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Panel: Tasas BCV (Dólar y Euro → Bolívares)
 *
 * - Muestra la tasa guardada de cada divisa (fuente + fecha).
 * - "Actualizar ahora": consulta las fuentes oficiales en el momento
 *   (pisa incluso un respaldo manual previo).
 * - "Guardar": respaldo MANUAL por divisa — útil si la API externa falla
 *   o el organizador quiere congelar una tasa especial. La tasa manual
 *   queda protegida de sobreescrituras automáticas durante 48 h.
 *
 * La actualización DIARIA es automática (cron de Vercel 09:30 Caracas +
 * refresh perezoso al leer las tasas) — este panel es control y respaldo.
 */

interface RateInfo {
  currency: string;
  rate: number;
  source: string;
  fetchedAt: string;
}

export default function TasasBcvPage() {
  const [rates, setRates] = useState<{ USD: RateInfo | null; EUR: RateInfo | null }>({
    USD: null,
    EUR: null,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [manual, setManual] = useState<{ USD: string; EUR: string }>({ USD: "", EUR: "" });
  const [saving, setSaving] = useState<string>("");
  const [message, setMessage] = useState<string>("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/bcv-rates", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setRates({ USD: data?.rates?.USD || null, EUR: data?.rates?.EUR || null });
      }
    } catch {
      setMessage("No se pudieron cargar las tasas");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refreshNow = async () => {
    setRefreshing(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/bcv-rates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refresh", force: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Error");
      setMessage(
        `Actualizado: ${((data.updated || []) as string[]).join(", ") || "sin cambios"}${
          (data.errors || []).length > 0 ? ` — ${(data.errors as string[]).join("; ")}` : ""
        }`
      );
      await load();
    } catch (err) {
      setMessage(`No se pudo actualizar: ${String(err).slice(0, 150)}`);
    } finally {
      setRefreshing(false);
    }
  };

  const saveManual = async (currency: "USD" | "EUR") => {
    const value = parseFloat(manual[currency]);
    if (!Number.isFinite(value) || value <= 0) {
      setMessage("Escribe una tasa válida (número mayor que 0)");
      return;
    }
    setSaving(currency);
    setMessage("");
    try {
      const res = await fetch("/api/admin/bcv-rates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currency, rate: value }),
      });
      if (!res.ok) throw new Error();
      setMessage(`Tasa ${currency} fijada a mano: Bs. ${value}`);
      setManual((m) => ({ ...m, [currency]: "" }));
      await load();
    } catch {
      setMessage("No se pudo guardar la tasa manual");
    } finally {
      setSaving("");
    }
  };

  const fmt = (n: number) =>
    n.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const fecha = (iso: string) => new Date(iso).toLocaleString("es-VE");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <TrendingUp className="size-6 text-amber-600" />
          Tasas BCV
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Tasas oficiales del Banco Central de Venezuela usadas para calcular el
          monto exacto en Bolívares de cada inscripción.
        </p>
      </div>

      <Card className="border-amber-200">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center justify-between">
            <span>Tasa actual por divisa</span>
            <Button
              size="sm"
              variant="outline"
              onClick={refreshNow}
              disabled={refreshing}
              className="border-amber-300 text-amber-700 hover:bg-amber-50"
            >
              {refreshing ? (
                <Loader2 className="size-3.5 mr-1 animate-spin" />
              ) : (
                <RefreshCw className="size-3.5 mr-1" />
              )}
              Actualizar ahora
            </Button>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <p className="text-sm text-muted-foreground flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" /> Cargando tasas…
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(["USD", "EUR"] as const).map((cur) => {
                const r = rates[cur];
                return (
                  <div key={cur} className="rounded-lg border p-4 space-y-3">
                    <div className="flex items-baseline justify-between">
                      <p className="font-semibold text-foreground">
                        {cur === "USD" ? "Dólar (USD $)" : "Euro (EUR €)"}
                      </p>
                      <p className="text-2xl font-extrabold text-emerald-700">
                        {r ? `Bs. ${fmt(r.rate)}` : "—"}
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                      {r ? (
                        <>
                          {r.source === "manual" ? (
                            <CheckCircle2 className="size-3.5 text-blue-600" />
                          ) : (
                            <CheckCircle2 className="size-3.5 text-emerald-600" />
                          )}
                          {r.source === "manual"
                            ? "Respaldo manual (48 h de protección)"
                            : r.source}{" "}
                          · {fecha(r.fetchedAt)}
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="size-3.5 text-amber-600" />
                          Sin tasa guardada — actualiza o fija una a mano
                        </>
                      )}
                    </p>
                    <div className="flex items-end gap-2 pt-1">
                      <div className="flex-1 space-y-1">
                        <Label htmlFor={`manual-${cur}`} className="text-xs">
                          Respaldo manual (Bs por {cur})
                        </Label>
                        <Input
                          id={`manual-${cur}`}
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Ej: 932.08"
                          value={manual[cur]}
                          onChange={(e) =>
                            setManual((m) => ({ ...m, [cur]: e.target.value }))
                          }
                        />
                      </div>
                      <Button
                        size="sm"
                        onClick={() => saveManual(cur)}
                        disabled={saving === cur}
                        className="mb-[1px]"
                      >
                        {saving === cur ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          "Guardar"
                        )}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {message && (
            <p className="text-xs rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-800">
              {message}
            </p>
          )}

          <div className="rounded-md border border-blue-200 bg-blue-50/60 px-3 py-2.5 text-xs text-blue-900 space-y-1">
            <p className="flex items-start gap-1.5">
              <Info className="mt-0.5 size-3.5 shrink-0" />
              Actualización diaria automática: cron de Vercel a las 09:30 (hora
              Venezuela) + refresco al leer si la tasa tiene más de 20 h. No
              requiere acción manual.
            </p>
            <p className="flex items-start gap-1.5">
              <Info className="mt-0.5 size-3.5 shrink-0" />
              Cada inscripción guarda el monto en la divisa del evento/distancia,
              la tasa BCV aplicada y el monto exacto en Bolívares de ese momento.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
