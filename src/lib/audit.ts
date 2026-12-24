/**
 * AUDITORÍA SIMPLE DE CAMBIOS DE ADMIN (blindaje antes del corte de DNS)
 * ======================================================================
 *
 * Cada acción delicada del panel deja UNA fila en la tabla AuditLog:
 *   - edición/asignación manual de dorsales
 *   - cambios de estado de inscripciones (aprobar/rechazar/devolver)
 *   - edición de datos del corredor (incluye categoría)
 *   - eliminación de inscripciones
 *   - creación/edición/eliminación/reordenación de categorías (y lotes)
 *   - importación, reversión y eliminación de lotes masivos
 *
 * Reglas de diseño:
 *   - SOLO INSERT: el historial es inmutable (ninguna ruta edita o borra
 *     una entrada; el API de consulta es de solo lectura).
 *   - JAMÁS lanza ni bloquea: si el INSERT falla, la acción del admin
 *     continúa igual y el fallo queda en el log del servidor. La auditoría
 *     nunca puede romper el flujo que está registrando.
 *   - `detail` es un JSON plano resumido (antes/ después acotado) — sin
 *     datos que no aporten al rastro (jamás contraseñas ni comprobantes).
 */
import { db } from "@/lib/db";
import crypto from "crypto";

export interface AccionAuditoria {
  /** Clave corta de la acción: "dorsal_manual", "estado_inscripcion",
   *  "edicion_inscripcion", "eliminacion_inscripcion", "categorias",
   *  "lote_importado", "lote_revertido", "lote_eliminado"… */
  action: string;
  /** Entidad tocada: "Registration", "Category", "ImportBatch", "Event"… */
  entity: string;
  entityId?: string | null;
  eventId?: string | null;
  /** JSON plano (objeto serializable) con el detalle resumido */
  detail?: Record<string, unknown> | null;
}

/** Acota los valores de detail para que la fila no crezca sin control.
 *  POST-procesado (NO replacer de JSON.stringify: el replacer recibe
 *  (key, value) y al cortar el root el detalle se serializaba vacío). */
function acotarDetalle(
  d: Record<string, unknown>,
  max = 300
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) {
    if (v == null) {
      out[k] = v;
      continue;
    }
    const s = typeof v === "string" ? v : JSON.stringify(v);
    out[k] = s.length <= max ? v : `${s.slice(0, max)}…`;
  }
  return out;
}

export async function registrarAccion(a: AccionAuditoria): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        id: `aud-${crypto.randomBytes(8).toString("hex")}`,
        actor: "admin",
        action: a.action,
        entity: a.entity || "",
        entityId: a.entityId || "",
        eventId: a.eventId || null,
        detail: a.detail ? JSON.stringify(acotarDetalle(a.detail)) : "",
      },
    });
  } catch (err) {
    // La auditoría JAMÁS bloquea la acción que está registrando
    console.error("[audit] no se pudo registrar la acción:", String(err).slice(0, 160));
  }
}

/** Texto corto de la inscripción para los detalles del log */
export function nombreRegistro(r: {
  firstName?: string | null;
  lastName?: string | null;
  bibNumber?: number | null;
} | null): string {
  if (!r) return "";
  const nombre = [r.firstName, r.lastName].filter(Boolean).join(" ").trim();
  return r.bibNumber != null ? `${nombre} (#${r.bibNumber})` : nombre;
}
