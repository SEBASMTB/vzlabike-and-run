"use client";

import { useState, useEffect, useCallback } from "react";
import { formatEventDateShort } from "@/lib/date-utils";
import {
  CalendarDays,
  Users,
  UserCheck,
  DollarSign,
  ArrowUpRight,
  ArrowDownRight,
  Clock,
  ClipboardList,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface Stats {
  totalEvents: number;
  totalRegistrations: number;
  confirmedRegistrations: number;
  estimatedRevenue: number;
  recentRegistrations: RecentRegistration[];
  eventsWithCount: EventWithCount[];
}

interface RecentRegistration {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  status: string;
  bibNumber: number | null;
  createdAt: string;
  eventTitle?: string;
  event?: { title: string };
}

interface EventWithCount {
  id: string;
  title: string;
  date: string;
  location: string;
  category: string;
  status: string;
  price: number;
  totalRegistrations: number;
  confirmedRegistrations: number;
}

interface AuditEntry {
  id: string;
  createdAt: string;
  actor: string;
  action: string;
  entity: string;
  entityId: string;
  eventId: string | null;
  eventTitle: string | null;
  detail: Record<string, unknown> | null;
}

/** Etiquetas legibles de las acciones de auditoría del panel */
const auditActionLabels: Record<string, string> = {
  dorsal_manual: "Dorsal manual",
  estado_inscripcion: "Cambio de estado",
  edicion_inscripcion: "Edición de inscripción",
  eliminacion_inscripcion: "Inscripción eliminada",
  categoria_creada: "Categoría creada",
  categoria_editada: "Categoría editada",
  categoria_eliminada: "Categoría eliminada",
  lote_importado: "Lote importado",
  lote_revertido: "Lote revertido",
  lote_eliminado: "Lote eliminado del historial",
};

/** Resumen corto del detalle JSON de cada entrada */
function auditResumen(entry: AuditEntry): string {
  const d = entry.detail || {};
  switch (entry.action) {
    case "dorsal_manual":
      return `${d.corredor || ""} — #${d.dorsalAntes ?? "—"} → #${d.dorsalNuevo ?? "—"}${d.caja ? ` (${d.caja})` : ""}`;
    case "estado_inscripcion":
      return `${d.corredor || ""} — ${d.estadoAntes || ""} → ${d.estadoNuevo || ""}`;
    case "edicion_inscripcion":
      return `${d.corredor || ""} — campos: ${Array.isArray(d.campos) ? (d.campos as string[]).join(", ") : ""}`;
    case "eliminacion_inscripcion":
      return `${d.corredor || ""}${d.dorsalLiberado != null ? ` — dorsal #${d.dorsalLiberado} liberado` : ""}`;
    case "categoria_creada":
    case "categoria_eliminada":
      return String(d.nombre || "");
    case "categoria_editada":
      return `${d.nombre || ""}${d.loteAntes || d.loteDespues ? ` — lote ${JSON.stringify(d.loteAntes)} → ${JSON.stringify(d.loteDespues)}` : ""}`;
    case "lote_importado":
      return `${d.archivo || ""} — ${d.insertadas ?? 0} insertadas · ${d.omitidas ?? 0} omitidas`;
    case "lote_revertido":
      return `${d.archivo || ""} — ${d.inscripcionesEliminadas ?? 0} inscripciones eliminadas`;
    case "lote_eliminado":
      return String(d.archivo || "");
    default:
      return Object.entries(d)
        .slice(0, 3)
        .map(([k, v]) => `${k}: ${String(v).slice(0, 40)}`)
        .join(" · ");
  }
}

/** Fecha/hora en hora VENEZUELA (fija, no la del navegador) */
function fechaVE(iso: string): string {
  try {
    return new Date(iso).toLocaleString("es-VE", {
      timeZone: "America/Caracas",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

const statusColors: Record<string, string> = {
  pending: "bg-amber-100 text-amber-700 border-amber-200",
  confirmed: "bg-emerald-100 text-emerald-700 border-emerald-200",
  rejected: "bg-red-100 text-red-700 border-red-200",
};

const statusLabels: Record<string, string> = {
  pending: "Pendiente",
  confirmed: "Confirmado",
  rejected: "Rechazado",
};

const eventStatusColors: Record<string, string> = {
  upcoming: "bg-blue-100 text-blue-700 border-blue-200",
  active: "bg-emerald-100 text-emerald-700 border-emerald-200",
  completed: "bg-gray-100 text-gray-700 border-gray-200",
  cancelled: "bg-red-100 text-red-700 border-red-200",
};

const eventStatusLabels: Record<string, string> = {
  upcoming: "Próximo",
  active: "Activo",
  completed: "Completado",
  cancelled: "Cancelado",
};

function formatDate(dateStr: string): string {
  return formatEventDateShort(dateStr);
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
  }).format(amount);
}

const statsCards = [
  {
    key: "totalEvents" as const,
    label: "Total Eventos",
    icon: CalendarDays,
    bgColor: "bg-blue-50",
    iconColor: "text-blue-600",
  },
  {
    key: "totalRegistrations" as const,
    label: "Total Inscritos",
    icon: Users,
    bgColor: "bg-violet-50",
    iconColor: "text-violet-600",
  },
  {
    key: "confirmedRegistrations" as const,
    label: "Inscritos Confirmados",
    icon: UserCheck,
    bgColor: "bg-emerald-50",
    iconColor: "text-emerald-600",
  },
  {
    key: "estimatedRevenue" as const,
    label: "Ingresos Estimados",
    icon: DollarSign,
    bgColor: "bg-amber-50",
    iconColor: "text-amber-600",
    isCurrency: true,
  },
];

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  // Rastro de acciones de admin (auditoría): últimos cambios delicados
  const [audit, setAudit] = useState<AuditEntry[]>([]);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/stats");
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch {
      // Silently handle
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAudit = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/audit?limit=30");
      if (res.ok) {
        const data = await res.json();
        setAudit(Array.isArray(data.entries) ? data.entries : []);
      }
    } catch {
      // La auditoría es informativa: jamás bloquea el panel
    }
  }, []);

  useEffect(() => {
    fetchStats();
    fetchAudit();
  }, [fetchStats, fetchAudit]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
          Panel de Administración
        </h1>
        <p className="text-muted-foreground mt-1">
          Resumen general de la plataforma VzlaBike and Run
        </p>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statsCards.map((card) => (
          <Card key={card.key} className="border-0 shadow-sm hover:shadow-md transition-shadow">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground font-medium">
                    {card.label}
                  </p>
                  {loading ? (
                    <Skeleton className="h-8 w-24 mt-1" />
                  ) : (
                    <p className="text-2xl font-bold text-foreground mt-1">
                      {card.isCurrency && stats
                        ? formatCurrency(stats[card.key])
                        : stats?.[card.key]?.toLocaleString() || "0"}
                    </p>
                  )}
                </div>
                <div
                  className={cn(
                    "size-11 rounded-xl flex items-center justify-center",
                    card.bgColor
                  )}
                >
                  <card.icon className={cn("size-5", card.iconColor)} />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Recent Registrations */}
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Clock className="size-5 text-red-500" />
              <CardTitle className="text-lg">Inscripciones Recientes</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-xs">Nombre</TableHead>
                      <TableHead className="text-xs">Evento</TableHead>
                      <TableHead className="text-xs">Estado</TableHead>
                      <TableHead className="text-xs">Fecha</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {stats?.recentRegistrations.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={4}
                          className="text-center py-8 text-muted-foreground text-sm"
                        >
                          No hay inscripciones recientes
                        </TableCell>
                      </TableRow>
                    ) : (
                      stats?.recentRegistrations.map((reg) => (
                        <TableRow key={reg.id}>
                          <TableCell className="font-medium text-sm">
                            {reg.firstName} {reg.lastName}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground max-w-[120px] truncate">
                            {reg.event?.title || reg.eventTitle || "—"}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-xs",
                                statusColors[reg.status] || ""
                              )}
                            >
                              {statusLabels[reg.status] || reg.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {formatDate(reg.createdAt)}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Events Overview */}
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <CalendarDays className="size-5 text-red-500" />
              <CardTitle className="text-lg">Eventos y Registros</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-14 w-full" />
                ))}
              </div>
            ) : (
              <div className="divide-y">
                {stats?.eventsWithCount.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground text-sm">
                    No hay eventos registrados
                  </div>
                ) : (
                  stats?.eventsWithCount.map((event) => (
                    <div
                      key={event.id}
                      className="flex items-center gap-4 p-4 hover:bg-gray-50/50 transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate">
                          {event.title}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {formatDate(event.date)} · {event.location}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="flex items-center gap-1 text-sm font-semibold text-foreground">
                          <Users className="size-3.5 text-muted-foreground" />
                          {event.confirmedRegistrations}
                          <span className="text-muted-foreground font-normal">
                            /{event.totalRegistrations}
                          </span>
                        </div>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-xs mt-1",
                            eventStatusColors[event.status] || ""
                          )}
                        >
                          {eventStatusLabels[event.status] || event.status}
                        </Badge>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Auditoría de cambios de admin (últimas 30 acciones delicadas):
          dorsales manuales, cambios de estado, categorías/lotización y
          lotes importados/revertidos/eliminados. Solo lectura. */}
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <ClipboardList className="size-5 text-red-500" />
            <CardTitle className="text-lg">Auditoría de cambios de admin</CardTitle>
            <Badge variant="outline" className="text-xs text-muted-foreground">
              últimas {audit.length}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Fecha (VE)</TableHead>
                  <TableHead className="text-xs">Acción</TableHead>
                  <TableHead className="text-xs">Evento</TableHead>
                  <TableHead className="text-xs">Detalle</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {audit.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={4}
                      className="text-center py-8 text-muted-foreground text-sm"
                    >
                      Sin acciones registradas todavía — cada edición de
                      dorsales, categorías o lotes dejará su rastro aquí
                    </TableCell>
                  </TableRow>
                ) : (
                  audit.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                        {fechaVE(entry.createdAt)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className="text-xs whitespace-nowrap"
                        >
                          {auditActionLabels[entry.action] || entry.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground max-w-[140px] truncate">
                        {entry.eventTitle || "—"}
                      </TableCell>
                      <TableCell className="text-xs text-foreground max-w-[380px] truncate">
                        {auditResumen(entry) || "—"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
