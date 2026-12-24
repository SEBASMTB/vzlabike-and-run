/**
 * GET /api/admin/export/backup — RESPALDO DESCARGABLE (blindaje antes del
 * corte de DNS / apertura de inscripciones masivas)
 *
 * Parámetros:
 *   scope=event|global     (default global)
 *   eventId=…              (obligatorio si scope=event)
 *   format=json|csv        (default json)
 *   dataset=inscripciones|pagos|usuarios|dorsales   (obligatorio si csv)
 *
 * JSON  = UN archivo de respaldo COMPLETO con todos los datasets:
 *   eventos, categorias (con lotes Desde–Hasta), modalidades (pestañas),
 *   inscripciones (con TODOS los campos de pago y dorsal),
 *   pagos (PaymentRecord), usuarios (User — SIN hashes de contraseña),
 *   corredores (Runner, ficha completa con contacto de emergencia) y
 *   lotesImportacion (tumbas del historial).
 * CSV   = UN dataset plano (elegido con `dataset`) — igual contenido que la
 *   sección equivalente del JSON.
 *
 * SEGURIDAD: requireAuth SIEMPRE (datos personales + financieros). El JSON
 * de usuarios JAMÁS incluye passwordHash (una fuga del archivo no puede
 * convertirse en fuga de contraseñas — las cuentas se recuperan por correo).
 * El comprobante de pago NO viaja aquí (son URLs de Vercel Blob en
 * paymentProofUrl: la imagen persiste en el storage y este respaldo la
 * referencia para poder rastrearla).
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

type Dataset = "inscripciones" | "pagos" | "usuarios" | "dorsales";

function csvCelda(valor: unknown): string {
  const s = String(valor ?? "").replace(/\r?\n/g, " ").trim();
  return `"${s.replace(/"/g, '""')}"`;
}

function toCsv(headers: string[], filas: Record<string, unknown>[]): string {
  const lines = [headers.map(csvCelda).join(";")];
  for (const f of filas) lines.push(headers.map((h) => csvCelda(f[h])).join(";"));
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}

/** Respuesta descargable con Content-Disposition seguro */
function fileResponse(body: string, mime: string, filename: string) {
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": mime,
      "Content-Disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: NextRequest) {
  const authError = requireAuth(request);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get("scope") === "event" ? "event" : "global";
    const eventId = searchParams.get("eventId") || "";
    const format = searchParams.get("format") === "csv" ? "csv" : "json";
    const dataset = (searchParams.get("dataset") || "") as Dataset;

    if (scope === "event" && !eventId) {
      return NextResponse.json(
        { error: "eventId es obligatorio cuando scope=event" },
        { status: 400 }
      );
    }

    const hoy = new Date().toISOString().slice(0, 10);
    const eventsWhere = scope === "event" ? { id: eventId } : {};
    const regWhere = scope === "event" ? { eventId } : {};
    const payWhere = scope === "event" ? { eventId } : {};
    const catWhere = scope === "event" ? { eventId } : {};
    const distWhere = scope === "event" ? { eventId } : {};
    const batchWhere = scope === "event" ? { eventId } : {};

    // ── Recolectar datasets (consultas paralelas, selects acotados) ──
    const [
      eventos,
      categorias,
      distancias,
      inscripciones,
      pagos,
      usuarios,
      corredores,
      lotes,
    ] = await Promise.all([
      db.event.findMany({
        where: eventsWhere,
        orderBy: { createdAt: "desc" },
        select: {
          id: true, title: true, slug: true, date: true, location: true,
          distance: true, sportType: true, price: true, priceBs: true,
          status: true, maxParticipants: true, bibBoxSize: true,
          bibBoxCuts: true, importBibStart: true, paymentMethodsEnabled: true,
          shirtSizesEnabled: true, createdAt: true,
        },
      }),
      db.category.findMany({ where: catWhere, orderBy: [{ distanceId: "asc" }, { bibStart: "asc" }] }),
      db.eventDistance.findMany({
        where: distWhere,
        orderBy: { sortOrder: "asc" },
        select: {
          id: true, eventId: true, label: true, modalidad: true, distanceKm: true,
          maxParticipants: true, price: true, priceBs: true, bibBlockSize: true,
          sortOrder: true, active: true, discapacidadEnabled: true,
        },
      }),
      db.registration.findMany({
        where: regWhere,
        orderBy: { createdAt: "desc" },
        select: {
          id: true, createdAt: true, eventId: true, firstName: true, lastName: true,
          email: true, phone: true, idNumber: true, gender: true, dateOfBirth: true,
          shirtSize: true, jerseySize: true, category: true, categoryId: true,
          distanceId: true, distanceLabel: true, team: true, club: true,
          ciudad: true, estado: true, discapacidad: true,
          emergencyContact: true, emergencyPhone: true,
          emergName: true, emergPhone: true, emergRelation: true,
          paymentMethod: true, paymentRef: true, paymentBank: true,
          totalAmount: true, totalAmountBs: true,
          status: true, rejectReason: true, bibNumber: true, bibBoxLabel: true,
          paymentProofUrl: true, proofArchived: true, waiverAccepted: true,
          hasShirt: true, notificationStatus: true,
          notificationSentAt: true, notificationError: true, importBatchId: true,
          runnerId: true,
        },
      }),
      db.paymentRecord.findMany({ where: payWhere, orderBy: { createdAt: "desc" } }),
      db.user.findMany({
        orderBy: { createdAt: "desc" },
        select: {
          id: true, createdAt: true, email: true, nombre: true, role: true,
          emailVerified: true, blocked: true, blockedReason: true,
          runnerId: true,
        },
      }),
      db.runner.findMany({
        orderBy: { createdAt: "desc" },
        select: {
          id: true, createdAt: true, cedula: true, documentType: true,
          nombres: true, apellidos: true, fechaNacimiento: true, genero: true,
          email: true, telefono: true, pais: true, estado: true, ciudad: true,
          team: true, tallaFranela: true, grupoSanguineo: true,
          contactoEmergenciaNombre: true, contactoEmergenciaTelefono: true,
          contactoEmergenciaParentesco: true,
        },
      }),
      db.importBatch.findMany({ where: batchWhere, orderBy: { createdAt: "desc" } }),
    ]);

    const stamp = new Date().toISOString();

    // ── Modo CSV: un dataset plano ──
    if (format === "csv") {
      if (dataset === "inscripciones" || dataset === "dorsales") {
        const esDorsales = dataset === "dorsales";
        const filas = inscripciones
          // dorsales = solo filas con dorsal asignado (lo que entrega el kit)
          .filter((r) => (esDorsales ? r.bibNumber != null : true))
          .map((r) => ({
            dorsal: r.bibNumber ?? "",
            caja: r.bibBoxLabel || "",
            nombre: `${r.firstName} ${r.lastName}`.trim(),
            cedula: r.idNumber || "",
            genero: r.gender || "",
            nacimiento: r.dateOfBirth || "",
            categoria: r.category || "",
            modalidad: r.distanceLabel || "",
            estado: r.status || "",
            correo: r.email || "",
            telefono: r.phone || "",
            ciudad: r.ciudad || "",
            equipo: r.team || r.club || "",
            talla: r.shirtSize || "",
            metodoPago: r.paymentMethod || "",
            referencia: r.paymentRef || "",
            monto: r.totalAmount ?? "",
            evento: eventos.find((e) => e.id === r.eventId)?.title || r.eventId,
          }));
        const headers = [
          "dorsal", "caja", "nombre", "cedula", "genero", "nacimiento",
          "categoria", "modalidad", "estado", "correo", "telefono", "ciudad",
          "equipo", "talla", "metodoPago", "referencia", "monto", "evento",
        ];
        const nombre = esDorsales
          ? `respaldo-dorsales-${scope === "event" ? "evento" : "global"}-${hoy}.csv`
          : `respaldo-inscripciones-${scope === "event" ? "evento" : "global"}-${hoy}.csv`;
        return fileResponse(toCsv(headers, filas), "text/csv; charset=utf-8", nombre);
      }
      if (dataset === "pagos") {
        const filas = pagos.map((p) => ({
          fecha: p.createdAt?.toISOString?.() || "",
          metodo: p.method || "",
          referencia: p.reference || "",
          monto: p.amount ?? 0,
          moneda: p.currency || "Bs",
          titular: p.payerName || "",
          telefonoTitular: p.payerPhone || "",
          banco: p.bankName || "",
          estado: p.status || "",
          vinculadaA: p.matchedRegistrationId || "",
          notas: p.notes || "",
          evento: eventos.find((e) => e.id === p.eventId)?.title || p.eventId || "",
        }));
        const headers = [
          "fecha", "metodo", "referencia", "monto", "moneda", "titular",
          "telefonoTitular", "banco", "estado", "vinculadaA", "notas", "evento",
        ];
        return fileResponse(
          toCsv(headers, filas),
          "text/csv; charset=utf-8",
          `respaldo-pagos-${scope === "event" ? "evento" : "global"}-${hoy}.csv`
        );
      }
      if (dataset === "usuarios") {
        const filas = usuarios.map((u) => ({
          fecha: u.createdAt?.toISOString?.() || "",
          correo: u.email || "",
          nombre: u.nombre || "",
          rol: u.role || "user",
          verificado: u.emailVerified ? "SI" : "NO",
          bloqueado: u.blocked ? "SI" : "NO",
          motivoBloqueo: u.blockedReason || "",
        }));
        const headers = [
          "fecha", "correo", "nombre", "rol", "verificado", "bloqueado",
          "motivoBloqueo",
        ];
        return fileResponse(
          toCsv(headers, filas),
          "text/csv; charset=utf-8",
          `respaldo-usuarios-${scope === "event" ? "evento" : "global"}-${hoy}.csv`
        );
      }
      return NextResponse.json(
        { error: "dataset inválido — use inscripciones|pagos|usuarios|dorsales" },
        { status: 400 }
      );
    }

    // ── Modo JSON: respaldo COMPLETO ──
    const backup = {
      _respaldo: {
        generadoEn: stamp,
        alcance: scope === "event" ? `evento ${eventId}` : "GLOBAL (todos los eventos)",
        nota: "Respaldo de datos de la plataforma VzlaBike and Run. Los comprobantes de pago (imágenes/PDF) viven en Vercel Blob — carpeta comprobantes/{eventId}/ — y este archivo referencia sus URLs (paymentProofUrl). Los usuarios NO incluyen hashes de contraseña.",
        conteo: {
          eventos: eventos.length,
          categorias: categorias.length,
          modalidades: distancias.length,
          inscripciones: inscripciones.length,
          pagos: pagos.length,
          usuarios: usuarios.length,
          corredores: corredores.length,
          lotesImportacion: lotes.length,
        },
      },
      eventos,
      categorias,
      modalidades: distancias,
      inscripciones,
      pagos,
      usuarios,
      corredores,
      lotesImportacion: lotes,
    };

    return fileResponse(
      JSON.stringify(backup, null, 2),
      "application/json; charset=utf-8",
      `respaldo-${scope === "event" ? `evento-${hoy}` : `global-${hoy}`}.json`
    );
  } catch (err) {
    console.error("[API admin export backup] Error:", err);
    return NextResponse.json(
      { error: "Error al generar el respaldo", detail: String(err).substring(0, 200) },
      { status: 500 }
    );
  }
}
