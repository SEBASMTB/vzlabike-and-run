"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Mail,
  MessageSquare,
  Trash2,
  MailOpen,
  RefreshCw,
  Inbox,
  CalendarDays,
  MapPin,
  Timer,
  User,
  Globe,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { VbrLoader } from "@/components/VbrLoader";
import { asuntoLabelEs } from "@/lib/contacto-asuntos";

/**
 * COTIZACIONES — alerta limpia de solicitudes de presupuesto del panel
 * admin: formulario de contacto + wizard «Cotiza tu Evento» (/cotizar).
 *
 * Una tarjeta por solicitud con estados:
 *  - SIN LEER (badge ámbar + borde destacado) → «¿Nueva solicitud?» es la
 *    alerta que alimenta el contador del sidebar.
 *  - Acciones: marcar leída/no leída, WhatsApp, responder por correo y
 *    eliminar (con confirmación + registro en el audit log server-side).
 *
 * SOLO LEE QuoteRequest — jamás toca eventos, inscripciones ni pagos.
 */

interface SolicitudUI {
  id: string;
  createdAt: string;
  name: string;
  email: string;
  phone: string;
  asunto: string;
  message: string;
  cedula: string;
  rifEmpresa: string;
  fechaEstimada: string;
  ciudad: string;
  disciplina: string;
  cantidadAtletas: string;
  eventoSlug: string;
  eventoNombre: string;
  recorrido: string;
  chips: string;
  extras: string;
  isRead: boolean;
  emailStatus: string;
  emailError: string;
}

/** Fecha/hora de VENEZUELA explícita (America/Caracas). */
function fechaCaracas(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-VE", {
      timeZone: "America/Caracas",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** El wizard guarda el JSON de extras elegidos; se muestra en español. */
const EXTRAS_LABELS: Record<string, string> = {
  "inscripcion-web": "Inscripción web",
  "pantalla-led": "Pantalla LED en vivo",
  "dorsales-personalizados": "Dorsales personalizados",
  "video-meta": "Video de meta",
};

function extrasLegibles(json: string): string[] {
  try {
    const arr = JSON.parse(json);
    if (!Array.isArray(arr)) return [];
    return arr
      .map((k) => EXTRAS_LABELS[String(k)] || String(k))
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** wa.me del SOLICITANTE (el organizador), con saludo corto pre-cargado. */
function waLinkSolicitante(phone: string, name: string): string {
  const digits = phone.replace(/\D/g, "");
  const text = encodeURIComponent(
    `¡Hola ${name}! Somos VzlaBike and Run — recibimos tu solicitud de presupuesto y queremos conversar sobre tu evento.`
  );
  return `https://wa.me/${digits}?text=${text}`;
}

export default function CotizacionesPage() {
  const [solicitudes, setSolicitudes] = useState<SolicitudUI[]>([]);
  const [loading, setLoading] = useState(true);
  const [filtro, setFiltro] = useState<"todas" | "sin-leer">("sin-leer");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expandida, setExpandida] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/cotizaciones", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error al cargar");
      setSolicitudes(data.solicitudes || []);
    } catch (err) {
      console.error("cotizaciones:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visibles = useMemo(
    () =>
      filtro === "sin-leer"
        ? solicitudes.filter((s) => !s.isRead)
        : solicitudes,
    [solicitudes, filtro]
  );

  const sinLeer = solicitudes.filter((s) => !s.isRead).length;

  const accion = async (s: SolicitudUI, action: "read" | "unread" | "delete") => {
    if (action === "delete") {
      if (
        !window.confirm(
          `¿ELIMINAR la solicitud de «${s.name}»?\n\nLa eliminación queda registrada en el audit log y no se puede deshacer.`
        )
      ) {
        return;
      }
    }
    setBusyId(s.id);
    try {
      const res = await fetch("/api/admin/cotizaciones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: s.id, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Error");
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Error al procesar");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Inbox className="size-6 text-red-500" />
            Cotizaciones
            {sinLeer > 0 && (
              <Badge className="bg-amber-100 text-amber-800 border border-amber-300">
                {sinLeer} sin leer
              </Badge>
            )}
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Solicitudes del formulario de contacto y del wizard «Cotiza tu
            Evento» — sin montos automáticos, cada una se cotiza a la medida.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            {loading ? (
              <VbrLoader className="size-3.5 mr-1" />
            ) : (
              <RefreshCw className="size-3.5 mr-1" />
            )}
            Actualizar
          </Button>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setFiltro("sin-leer")}
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
            filtro === "sin-leer"
              ? "bg-gray-900 text-white"
              : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          Sin leer ({sinLeer})
        </button>
        <button
          onClick={() => setFiltro("todas")}
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
            filtro === "todas"
              ? "bg-gray-900 text-white"
              : "bg-gray-100 text-gray-600 hover:bg-gray-200"
          }`}
        >
          Todas ({solicitudes.length})
        </button>
      </div>

      {/* Lista */}
      {loading ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-gray-500 flex items-center justify-center gap-2">
            <VbrLoader className="size-4" /> Cargando solicitudes…
          </CardContent>
        </Card>
      ) : visibles.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-gray-500">
            {filtro === "sin-leer"
              ? "No hay solicitudes sin leer — todo al día ✓"
              : "Aún no hay solicitudes de cotización."}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {visibles.map((s) => {
            const extras = extrasLegibles(s.extras);
            const esWizard = s.asunto === "cotiza-evento";
            const abierta = expandida === s.id;
            return (
              <Card
                key={s.id}
                className={`overflow-hidden ${
                  s.isRead ? "" : "border-l-4 border-l-amber-400"
                }`}
              >
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="text-base flex flex-wrap items-center gap-2">
                        <span className="truncate">{s.name}</span>
                        {!s.isRead && (
                          <Badge className="bg-amber-100 text-amber-800 border border-amber-300">
                            sin leer
                          </Badge>
                        )}
                        {esWizard && (
                          <Badge className="bg-red-50 text-red-700 border border-red-200">
                            <Timer className="size-3 mr-1" />
                            Wizard Cotiza tu Evento
                          </Badge>
                        )}
                      </CardTitle>
                      <p className="text-xs text-gray-500 mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5">
                        <span className="flex items-center gap-1">
                          <CalendarDays className="size-3" />
                          {fechaCaracas(s.createdAt)}
                        </span>
                        <span className="flex items-center gap-1">
                          <Globe className="size-3" />
                          {asuntoLabelEs(s.asunto)}
                        </span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {s.phone && (
                        <a
                          href={waLinkSolicitante(s.phone, s.name)}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="WhatsApp al organizador"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#25D366]/40 bg-[#25D366]/10 px-2.5 py-1.5 text-xs font-semibold text-[#128C4A] hover:bg-[#25D366]/20"
                        >
                          <MessageSquare className="size-3.5" />
                          WhatsApp
                        </a>
                      )}
                      <a
                        href={`mailto:${s.email}?subject=${encodeURIComponent(
                          "VzlaBike and Run — tu solicitud de presupuesto"
                        )}`}
                        title="Responder por correo"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                      >
                        <Mail className="size-3.5" />
                        Correo
                      </a>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8"
                        onClick={() => accion(s, s.isRead ? "unread" : "read")}
                        disabled={busyId === s.id}
                        title={s.isRead ? "Marcar como no leída" : "Marcar como leída"}
                      >
                        {busyId === s.id ? (
                          <VbrLoader className="size-3.5" />
                        ) : (
                          <MailOpen className="size-3.5" />
                        )}
                        {s.isRead ? "No leída" : "Leída"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 border-red-200 text-red-700 hover:bg-red-50"
                        onClick={() => accion(s, "delete")}
                        disabled={busyId === s.id}
                        title="Eliminar (queda en el audit log)"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pt-0 space-y-3">
                  {/* Datos clave (wizard: modalidad/recorrido/volumen/chips) */}
                  {(esWizard || s.disciplina || s.cantidadAtletas) && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 rounded-lg bg-gray-50 border border-gray-200 px-3.5 py-3 text-xs">
                      {s.disciplina && (
                        <div>
                          <p className="text-gray-400 font-medium">Modalidad</p>
                          <p className="text-gray-800 font-semibold mt-0.5">{s.disciplina}</p>
                        </div>
                      )}
                      {s.recorrido && (
                        <div>
                          <p className="text-gray-400 font-medium">Recorrido</p>
                          <p className="text-gray-800 font-semibold mt-0.5">{s.recorrido}</p>
                        </div>
                      )}
                      {s.cantidadAtletas && (
                        <div>
                          <p className="text-gray-400 font-medium">Atletas</p>
                          <p className="text-gray-800 font-semibold mt-0.5">{s.cantidadAtletas}</p>
                        </div>
                      )}
                      {s.chips && (
                        <div>
                          <p className="text-gray-400 font-medium">Chips</p>
                          <p className="text-gray-800 font-semibold mt-0.5">{s.chips}</p>
                        </div>
                      )}
                      {s.fechaEstimada && (
                        <div className="flex items-center gap-1.5">
                          <CalendarDays className="size-3 text-gray-400" />
                          <span className="text-gray-800 font-medium">{s.fechaEstimada}</span>
                        </div>
                      )}
                      {s.ciudad && (
                        <div className="flex items-center gap-1.5">
                          <MapPin className="size-3 text-gray-400" />
                          <span className="text-gray-800 font-medium">{s.ciudad}</span>
                        </div>
                      )}
                      {extras.length > 0 && (
                        <div className="col-span-2 sm:col-span-4">
                          <p className="text-gray-400 font-medium">Extras</p>
                          <div className="flex flex-wrap gap-1.5 mt-1">
                            {extras.map((e) => (
                              <Badge
                                key={e}
                                variant="outline"
                                className="text-[11px] bg-white text-gray-600"
                              >
                                {e}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Datos comerciales del formulario de contacto */}
                  {!esWizard && (s.rifEmpresa || s.cedula || s.eventoNombre) && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-xs text-gray-600">
                      {s.rifEmpresa && (
                        <span>
                          RIF/Empresa: <strong>{s.rifEmpresa}</strong>
                        </span>
                      )}
                      {s.cedula && (
                        <span>
                          Cédula: <strong>{s.cedula}</strong>
                        </span>
                      )}
                      {s.eventoNombre && (
                        <span className="flex items-center gap-1 col-span-2">
                          <Timer className="size-3" />
                          Evento:{" "}
                          <Link
                            href={`/eventos/${s.eventoSlug}`}
                            className="text-red-600 font-medium hover:underline truncate"
                          >
                            {s.eventoNombre}
                          </Link>
                        </span>
                      )}
                    </div>
                  )}

                  {/* Mensaje / resumen del wizard (expandible si es largo) */}
                  <div className="text-sm text-gray-700">
                    <p
                      className={`whitespace-pre-line leading-relaxed ${
                        abierta ? "" : "line-clamp-3"
                      }`}
                    >
                      {s.message}
                    </p>
                    {s.message.length > 160 && (
                      <button
                        onClick={() => setExpandida(abierta ? null : s.id)}
                        className="mt-1 text-xs font-medium text-red-600 hover:underline"
                      >
                        {abierta ? "Ver menos" : "Ver más"}
                      </button>
                    )}
                  </div>

                  {/* Estado del aviso por correo (degradación elegante) */}
                  <p className="text-[11px] text-gray-400 flex items-center gap-1.5">
                    <User className="size-3" />
                    {s.email}
                    {s.emailStatus === "sent" && " · aviso enviado al equipo ✓"}
                    {s.emailStatus === "skipped" && " · aviso omitido (sin RESEND_API_KEY)"}
                    {s.emailStatus === "error" &&
                      ` · aviso con error: ${s.emailError?.slice(0, 80) || "desconocido"}`}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
