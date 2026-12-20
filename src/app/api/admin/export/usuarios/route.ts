/**
 * GET /api/admin/export/usuarios?q=&formato=xlsx|csv
 *
 * Exportación de la BASE DE DATOS DE USUARIOS (récord completo de las cuentas
 * de la comunidad registradas en el portal) a Excel (.xlsx) o CSV.
 *
 * Respeta el mismo filtro de búsqueda del panel (?q= correo/nombre/documento)
 * para poder descargar la base COMPLETA o la FILTRADA como data propia de
 * Venezuela Bike and Run.
 *
 * Columnas:
 *   Nombres | Apellidos | Tipo de Documento | Número de Documento |
 *   Fecha de Nacimiento | Edad | Sexo | Correo de la Cuenta |
 *   Correo de Contacto | Teléfono / WhatsApp | País | Estado/Departamento |
 *   Ciudad | Equipo | Fecha de Registro | Estado de Cuenta | Rol |
 *   Ficha Vinculada | Inscripciones
 *
 * Protegido con requireAuth (cookie admin_token). Nunca incluye passwordHash.
 */

import { db, getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import ExcelJS from "exceljs";

function formatDateDDMMYYYY(value: unknown): string {
  if (!value) return "";
  const d = new Date(String(value));
  if (isNaN(d.getTime())) return "";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  return `${day}/${month}/${d.getFullYear()}`;
}

function formatDateTime(value: unknown): string {
  if (!value) return "";
  const d = new Date(String(value));
  if (isNaN(d.getTime())) return String(value);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${formatDateDDMMYYYY(value)} ${hh}:${mm}`;
}

/** Edad exacta a partir de la fecha de nacimiento (años cumplidos a hoy). */
function edadDesde(fechaIso: unknown): number | "" {
  if (!fechaIso) return "";
  const d = new Date(String(fechaIso));
  if (isNaN(d.getTime())) return "";
  const hoy = new Date();
  let edad = hoy.getFullYear() - d.getFullYear();
  const m = hoy.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && hoy.getDate() < d.getDate())) edad--;
  return edad >= 0 && edad < 130 ? edad : "";
}

const TIPO_DOC_LABELS: Record<string, string> = {
  CEDULA: "Cédula",
  EXTRANJERO: "Extranjería",
  PASAPORTE: "Pasaporte",
  OTRO: "Otro",
};

const GENERO_LABELS: Record<string, string> = {
  M: "Masculino",
  F: "Femenino",
};

export async function GET(request: NextRequest) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    await getDb();

    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim() || "";
    const formato = (searchParams.get("formato") || "xlsx").toLowerCase();

    // ── Mismo filtro que el listado del panel ──────────────
    const where = q
      ? {
          OR: [
            { email: { contains: q } },
            { nombre: { contains: q } },
            {
              runner: {
                OR: [
                  { cedula: { contains: q } },
                  { nombres: { contains: q } },
                  { apellidos: { contains: q } },
                ],
              },
            },
          ],
        }
      : undefined;

    // SIN límite de 500: la exportación es el récord completo de la base
    const users = await db.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        nombre: true,
        role: true,
        createdAt: true,
        emailVerified: true,
        blocked: true,
        blockedReason: true,
        runnerId: true,
        runner: {
          select: {
            cedula: true,
            documentType: true,
            nombres: true,
            apellidos: true,
            fechaNacimiento: true,
            genero: true,
            email: true,
            telefono: true,
            pais: true,
            estado: true,
            ciudad: true,
            team: true,
            _count: { select: { registrations: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const filas = users.map((u) => ({
      nombres: u.runner?.nombres || u.nombre || "",
      apellidos: u.runner?.apellidos || "",
      tipoDocumento: u.runner
        ? TIPO_DOC_LABELS[u.runner.documentType || ""] ||
          u.runner.documentType ||
          ""
        : "",
      numeroDocumento: u.runner?.cedula || "",
      fechaNacimiento: formatDateDDMMYYYY(u.runner?.fechaNacimiento),
      edad: edadDesde(u.runner?.fechaNacimiento),
      sexo: u.runner?.genero
        ? GENERO_LABELS[u.runner.genero] || u.runner.genero
        : "",
      correoCuenta: u.email,
      correoContacto: u.runner?.email || "",
      telefono: u.runner?.telefono || "",
      pais: u.runner?.pais || "",
      estado: u.runner?.estado || "",
      ciudad: u.runner?.ciudad || "",
      equipo: u.runner?.team || "",
      fechaRegistro: formatDateTime(u.createdAt),
      estadoCuenta: u.emailVerified ? "Verificada" : "Pendiente de confirmación",
      estadoRestriccion: u.blocked ? `Bloqueada${u.blockedReason ? `: ${u.blockedReason}` : ""}` : "Activa",
      rol: u.role === "admin" ? "Administrador" : "Usuario",
      fichaVinculada: u.runnerId ? "Sí" : "No",
      inscripciones: u.runner?._count?.registrations ?? 0,
    }));

    // ── CSV con BOM UTF-8 (abre bien en Excel con acentos) ──
    if (formato === "csv") {
      const cabeceras = [
        "Nombres",
        "Apellidos",
        "Tipo de Documento",
        "Número de Documento",
        "Fecha de Nacimiento",
        "Edad",
        "Sexo",
        "Correo de la Cuenta",
        "Correo de Contacto",
        "Teléfono / WhatsApp",
        "País",
        "Estado/Departamento",
        "Ciudad",
        "Equipo",
        "Fecha de Registro",
        "Estado de Cuenta",
        "Estado de Restricción",
        "Rol",
        "Ficha Vinculada",
        "Inscripciones",
      ];
      const escapeCsv = (v: unknown) => {
        const s = String(v ?? "");
        return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const lineas = [
        cabeceras.join(","),
        ...filas.map((f) =>
          [
            f.nombres,
            f.apellidos,
            f.tipoDocumento,
            f.numeroDocumento,
            f.fechaNacimiento,
            f.edad,
            f.sexo,
            f.correoCuenta,
            f.correoContacto,
            f.telefono,
            f.pais,
            f.estado,
            f.ciudad,
            f.equipo,
            f.fechaRegistro,
            f.estadoCuenta,
            f.estadoRestriccion,
            f.rol,
            f.fichaVinculada,
            f.inscripciones,
          ]
            .map(escapeCsv)
            .join(",")
        ),
      ];
      // BOM para que Excel reconozca UTF-8 (acentos y ñ correctos)
      const csv = "﻿" + lineas.join("\r\n");

      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="usuarios-vbr-${new Date()
            .toISOString()
            .slice(0, 10)}.csv"`,
        },
      });
    }

    // ── Excel (.xlsx) ──
    const wb = new ExcelJS.Workbook();
    wb.creator = "Venezuela Bike and Run";
    wb.created = new Date();
    const ws = wb.addWorksheet("Usuarios VBR");

    ws.columns = [
      { header: "Nombres", key: "nombres", width: 22 },
      { header: "Apellidos", key: "apellidos", width: 22 },
      { header: "Tipo de Documento", key: "tipoDocumento", width: 18 },
      { header: "Número de Documento", key: "numeroDocumento", width: 18 },
      { header: "Fecha de Nacimiento", key: "fechaNacimiento", width: 18 },
      { header: "Edad", key: "edad", width: 8 },
      { header: "Sexo", key: "sexo", width: 12 },
      { header: "Correo de la Cuenta", key: "correoCuenta", width: 30 },
      { header: "Correo de Contacto", key: "correoContacto", width: 30 },
      { header: "Teléfono / WhatsApp", key: "telefono", width: 20 },
      { header: "País", key: "pais", width: 16 },
      { header: "Estado/Departamento", key: "estado", width: 20 },
      { header: "Ciudad", key: "ciudad", width: 16 },
      { header: "Equipo", key: "equipo", width: 20 },
      { header: "Fecha de Registro", key: "fechaRegistro", width: 18 },
      { header: "Estado de Cuenta", key: "estadoCuenta", width: 22 },
      { header: "Estado de Restricción", key: "estadoRestriccion", width: 24 },
      { header: "Rol", key: "rol", width: 14 },
      { header: "Ficha Vinculada", key: "fichaVinculada", width: 14 },
      { header: "Inscripciones", key: "inscripciones", width: 13 },
    ];

    // Encabezado con estilo VBR (fondo oscuro, texto blanco, negrita)
    const header = ws.getRow(1);
    header.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    header.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1F2937" },
    };
    header.alignment = { vertical: "middle", horizontal: "center" };
    header.height = 22;

    filas.forEach((f) => {
      ws.addRow(f as unknown as ExcelJS.CellValue[]);
    });

    // Vista congelada + autofiltro para trabajar cómodo sobre la data
    ws.views = [{ state: "frozen", ySplit: 1 }];
    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: 20 },
    };

    const buffer = await wb.xlsx.writeBuffer();

    return new NextResponse(buffer as ArrayBuffer, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="usuarios-vbr-${new Date()
          .toISOString()
          .slice(0, 10)}.xlsx"`,
      },
    });
  } catch (err) {
    console.error("[API admin export usuarios] error:", err);
    return NextResponse.json(
      { error: "Error al exportar los usuarios" },
      { status: 500 }
    );
  }
}
