/**
 * POST /api/admin/users/importar  (solo admin)
 *
 * Importación de usuarios desde Excel (.xlsx) o CSV para cargar data
 * histórica de eventos anteriores a la base de datos propia de Venezuela
 * Bike and Run. ANTI DUPLICADOS: cada fila se valida contra el NÚMERO DE
 * DOCUMENTO (con variantes de formato: "12345678" ≈ "V12345678" ≈
 * "V-12.345.678") y contra el correo de la cuenta — una persona que ya
 * existe NUNCA se duplica; queda reportada como omitida con su motivo.
 *
 * Entrada: multipart/form-data con el campo "archivo" (.xlsx o .csv).
 * Cabeceras reconocidas (flexibles, con o sin acentos):
 *   Nombres | Apellidos | Tipo de Documento | Número de Documento (o Cédula)
 *   Fecha de Nacimiento | Sexo/Género | Correo (de la cuenta) | Correo de
 *   Contacto | Teléfono / WhatsApp | País | Estado/Departamento | Ciudad |
 *   Equipo/Club | Talla de Franela | Contraseña (opcional)
 *
 * Comportamiento por fila:
 *  - Obligatorios: documento + nombres + apellidos (sin ellos → omitida).
 *  - Documento ya existente en fichas de atletas → omitida.
 *  - Correo ya registrado en otra cuenta → omitida.
 *  - Fecha de nacimiento ausente → placeholder 01/01/1990 (misma convención
 *    del flujo público; se corrige después desde el panel o Mi Perfil).
 *  - Contraseña ausente → se GENERA una temporal legible (se devuelve UNA
 *    sola vez en la respuesta para compartirla).
 *  - Cuentas creadas desde el panel entran VERIFICADAS (emailVerified=true,
 *    mismo criterio de las cuentas administrativas existentes).
 *
 * Respuesta: reporte con creados/omitidos y las claves generadas.
 */

import { db, getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import ExcelJS from "exceljs";
import { hashPassword, normalizeCedula } from "@/lib/user-auth";
import {
  cedulaVariants,
  finalizeDocument,
  inferDocumentType,
} from "@/lib/cedula";
import { generateTemporaryPassword } from "@/lib/password-reset";

const MAX_FILAS = 2000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Minúsculas, sin acentos y sin caracteres no alfanuméricos ("Fecha de
 *  Nacimiento" → "fechadenacimiento") para reconocer cabeceras flexibles. */
const norm = (s: string) =>
  (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-z0-9]/g, "");

const MAP_CAMPOS: Record<string, string> = {
  nombre: "nombres",
  nombres: "nombres",
  primer_nombre: "nombres",
  apellido: "apellidos",
  apellidos: "apellidos",
  primer_apellido: "apellidos",
  tipodedocumento: "documentType",
  tipodocumento: "documentType",
  tipodeidentificacion: "documentType",
  numerodedocumento: "cedula",
  numerodocumento: "cedula",
  nrodocumento: "cedula",
  documento: "cedula",
  cedula: "cedula",
  numdoc: "cedula",
  fechanacimiento: "fechaNacimiento",
  fechanac: "fechaNacimiento",
  nacimiento: "fechaNacimiento",
  fechanacim: "fechaNacimiento",
  sexo: "genero",
  genero: "genero",
  correo: "email",
  email: "email",
  correoelectronico: "email",
  correodelacuenta: "email",
  correocuenta: "email",
  correocontacto: "emailContacto",
  correodecontacto: "emailContacto",
  emailcontacto: "emailContacto",
  telefono: "telefono",
  telefonowhatsapp: "telefono",
  whatsapp: "telefono",
  celular: "telefono",
  pais: "pais",
  estadodepartamento: "estado",
  estadodepartamentoprovincia: "estado",
  estado: "estado",
  provincia: "estado",
  departamento: "estado",
  ciudad: "ciudad",
  equipo: "team",
  team: "team",
  club: "team",
  clubequipo: "team",
  tallafranela: "tallaFranela",
  talla: "tallaFranela",
  talladefranela: "tallaFranela",
  contrasena: "password",
  clave: "password",
  password: "password",
};

/** Parser CSV tolerante a comillas y con detección de delimitador , o ; */
function parseCsv(texto: string): string[][] {
  const limpio = texto.replace(/^\uFEFF/, "");
  const primeraLinea = limpio.split(/\r?\n/)[0] || "";
  const delimitador =
    (primeraLinea.match(/;/g) || []).length >
    (primeraLinea.match(/,/g) || []).length
      ? ";"
      : ",";
  const filas: string[][] = [];
  let campo = "";
  let fila: string[] = [];
  let enComillas = false;
  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i];
    if (enComillas) {
      if (c === '"') {
        if (limpio[i + 1] === '"') {
          campo += '"';
          i++;
        } else {
          enComillas = false;
        }
      } else {
        campo += c;
      }
    } else if (c === '"') {
      enComillas = true;
    } else if (c === delimitador) {
      fila.push(campo);
      campo = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && limpio[i + 1] === "\n") i++;
      fila.push(campo);
      campo = "";
      if (fila.some((v) => v.trim() !== "")) filas.push(fila);
      fila = [];
    } else {
      campo += c;
    }
  }
  fila.push(campo);
  if (fila.some((v) => v.trim() !== "")) filas.push(fila);
  return filas;
}

/** Fecha flexible: DD/MM/YYYY, DD-MM-YYYY o YYYY-MM-DD → Date mediodía UTC */
function parseFecha(raw: string): Date | null {
  const s = (raw || "").trim();
  if (!s) return null;
  let d: Date | null = null;
  const m1 = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (m1) {
    d = new Date(
      Date.UTC(Number(m1[3]), Number(m1[2]) - 1, Number(m1[1]), 12, 0, 0)
    );
  }
  const m2 = !d ? s.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/) : null;
  if (m2) {
    d = new Date(
      Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]), 12, 0, 0)
    );
  }
  if (!d || isNaN(d.getTime())) return null;
  if (d.getFullYear() < 1900 || d.getTime() > Date.now()) return null;
  return d;
}

function parseGenero(raw: string): string {
  const s = norm(raw);
  if (["m", "masculino", "hombre", "male"].includes(s)) return "M";
  if (["f", "femenino", "mujer", "female"].includes(s)) return "F";
  return "";
}

function parseDocType(raw: string, cedula: string): string {
  const s = norm(raw);
  if (["v", "cedula", "cedulavenezolana", "ci"].includes(s)) return "CEDULA";
  if (["e", "extranjero", "extranjeria", "cedulaextranjeria"].includes(s))
    return "EXTRANJERO";
  if (["p", "pasaporte", "passport"].includes(s)) return "PASAPORTE";
  if (["otro", "other"].includes(s)) return "OTRO";
  return inferDocumentType(cedula);
}

export async function POST(request: NextRequest) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    await getDb();

    const form = await request.formData().catch(() => null);
    const archivo = form?.get("archivo");
    if (!archivo || typeof archivo === "string") {
      return NextResponse.json(
        { error: "Adjunta un archivo .xlsx o .csv con los usuarios." },
        { status: 400 }
      );
    }

    const nombre = (archivo as File).name || "";
    const buffer = Buffer.from(await (archivo as File).arrayBuffer());

    // ── Lectura de filas: Excel o CSV ──
    let matriz: string[][] = [];
    if (nombre.toLowerCase().endsWith(".csv") || nombre.toLowerCase().endsWith(".txt")) {
      matriz = parseCsv(buffer.toString("utf-8"));
    } else {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer as unknown as ArrayBuffer);
      const ws = wb.worksheets[0];
      if (!ws) {
        return NextResponse.json(
          { error: "El archivo no tiene hojas de cálculo." },
          { status: 400 }
        );
      }
      ws.eachRow((row, rowNumber) => {
        const valores: string[] = [];
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
          const v = cell.value;
          let texto = "";
          if (v === null || v === undefined) texto = "";
          else if (typeof v === "object" && "text" in (v as object)) {
            texto = String((v as { text?: string }).text || "");
          } else if (v instanceof Date) {
            texto = v.toISOString().slice(0, 10);
          } else {
            texto = String(v);
          }
          valores[colNumber - 1] = texto;
        });
        matriz[rowNumber - 1] = valores;
      });
    }

    if (matriz.length < 2) {
      return NextResponse.json(
        {
          error:
            "El archivo está vacío o no tiene filas de datos debajo de la cabecera.",
        },
        { status: 400 }
      );
    }

    // ── Mapeo de cabeceras ──
    const cabeceras = matriz[0].map(norm);
    const colDe: Record<string, number> = {};
    cabeceras.forEach((h, idx) => {
      const campo = MAP_CAMPOS[h];
      if (campo && colDe[campo] === undefined) colDe[campo] = idx;
    });
    if (colDe.cedula === undefined && colDe.nombres === undefined) {
      return NextResponse.json(
        {
          error:
            "No se reconoció la cabecera del documento ni de los nombres. Usa las columnas del formato: Nombres, Apellidos, Tipo de Documento, Número de Documento, Fecha de Nacimiento, Sexo, Correo, Teléfono, País, Estado, Ciudad…",
        },
        { status: 400 }
      );
    }

    const celda = (fila: string[], campo: string): string => {
      const idx = colDe[campo];
      return idx === undefined ? "" : String(fila[idx] ?? "").trim();
    };

    const creados: {
      fila: number;
      nombre: string;
      correo: string;
      claveGenerada: string | null;
    }[] = [];
    const omitidos: { fila: number; dato: string; motivo: string }[] = [];

    // Anti-duplicados dentro del mismo archivo
    const correosVistos = new Set<string>();
    const documentosVistos = new Set<string>();

    const filasDatos = matriz.slice(1);
    for (let i = 0; i < filasDatos.length && creados.length < MAX_FILAS; i++) {
      const fila = filasDatos[i];
      const nroFila = i + 2; // +1 cabecera, +1 base 1
      if (!fila || fila.every((v) => !String(v ?? "").trim())) continue;

      const cedulaRaw = celda(fila, "cedula");
      const nombres = celda(fila, "nombres");
      const apellidos = celda(fila, "apellidos");
      const emailRaw = celda(fila, "email").toLowerCase();
      const dato = `${nombres || "—"} ${apellidos || "—"}${
        cedulaRaw ? ` (${cedulaRaw})` : ""
      }`.trim();

      // ── Validaciones de la fila ──
      if (!cedulaRaw) {
        omitidos.push({ fila: nroFila, dato, motivo: "Sin número de documento" });
        continue;
      }
      const cedula = finalizeDocument(
        parseDocType(celda(fila, "documentType"), cedulaRaw),
        cedulaRaw
      );
      const cedulaCanon = normalizeCedula(cedulaRaw) || cedula;
      if (cedulaCanon.length < 5) {
        omitidos.push({
          fila: nroFila,
          dato,
          motivo: "Documento inválido (muy corto)",
        });
        continue;
      }
      if (!nombres || !apellidos) {
        omitidos.push({
          fila: nroFila,
          dato,
          motivo: "Faltan nombres o apellidos",
        });
        continue;
      }
      if (emailRaw && !EMAIL_RE.test(emailRaw)) {
        omitidos.push({ fila: nroFila, dato, motivo: "Correo inválido" });
        continue;
      }
      if (emailRaw && correosVistos.has(emailRaw)) {
        omitidos.push({
          fila: nroFila,
          dato,
          motivo: "Correo repetido dentro del archivo",
        });
        continue;
      }
      const claveDoc = cedulaCanon;
      if (documentosVistos.has(claveDoc)) {
        omitidos.push({
          fila: nroFila,
          dato,
          motivo: "Documento repetido dentro del archivo",
        });
        continue;
      }

      // ── Anti-duplicados contra la base de datos ──
      if (emailRaw) {
        const correoTomado = await db.user.findFirst({
          where: { email: emailRaw },
          select: { id: true },
        });
        if (correoTomado) {
          correosVistos.add(emailRaw);
          omitidos.push({
            fila: nroFila,
            dato,
            motivo: `El correo ${emailRaw} ya pertenece a otra cuenta registrada`,
          });
          continue;
        }
      }
      const variants = cedulaVariants(cedula);
      const docTomado = variants.length
        ? await db.runner.findFirst({
            where: { OR: variants.map((v) => ({ cedula: v })) },
            select: { id: true, cedula: true },
          })
        : null;
      if (docTomado) {
        documentosVistos.add(claveDoc);
        omitidos.push({
          fila: nroFila,
          dato,
          motivo: `El documento ${docTomado.cedula} ya existe en la base de atletas`,
        });
        continue;
      }

      // ── Alta de la ficha del atleta ──
      const fecha =
        parseFecha(celda(fila, "fechaNacimiento")) ||
        new Date("1990-01-01T12:00:00.000Z");
      let runner;
      try {
        runner = await db.runner.create({
          data: {
            cedula,
            documentType: parseDocType(celda(fila, "documentType"), cedulaRaw),
            nombres,
            apellidos,
            fechaNacimiento: fecha,
            genero: parseGenero(celda(fila, "genero")),
            email: celda(fila, "emailContacto") || emailRaw || null,
            telefono: celda(fila, "telefono") || null,
            pais: celda(fila, "pais") || "Venezuela",
            estado: celda(fila, "estado") || null,
            ciudad: celda(fila, "ciudad") || null,
            team: celda(fila, "team") || null,
            tallaFranela: celda(fila, "tallaFranela") || null,
          },
        });
      } catch (err) {
        if (
          !String(err).includes("P2002") &&
          !String(err).includes("Unique constraint")
        ) {
          throw err;
        }
        // Otro proceso creó la ficha con ese documento en paralelo
        omitidos.push({
          fila: nroFila,
          dato,
          motivo: "El documento ya existe en la base de atletas",
        });
        continue;
      }

      // ── Alta de la cuenta de acceso ──
      if (!emailRaw) {
        // Ficha creada sin cuenta: sin correo no hay acceso — se reporta
        omitidos.push({
          fila: nroFila,
          dato,
          motivo:
            "Ficha deportiva creada, pero sin correo no se pudo crear la cuenta de acceso",
        });
        continue;
      }
      const passwordManual = celda(fila, "password");
      const claveGenerada = passwordManual ? null : generateTemporaryPassword();
      const claveFinal = passwordManual || claveGenerada!;
      if (passwordManual && passwordManual.length < 6) {
        await db.runner.delete({ where: { id: runner.id } });
        omitidos.push({
          fila: nroFila,
          dato,
          motivo: "La contraseña indicada tiene menos de 6 caracteres",
        });
        continue;
      }
      try {
        await db.user.create({
          data: {
            email: emailRaw,
            passwordHash: hashPassword(claveFinal),
            nombre: `${nombres} ${apellidos}`.trim(),
            emailVerified: true,
            runnerId: runner.id,
          },
        });
      } catch (err) {
        // Correo duplicado en carrera: la ficha recién creada se deshace
        if (
          String(err).includes("P2002") ||
          String(err).includes("Unique constraint")
        ) {
          await db.runner.delete({ where: { id: runner.id } }).catch(() => {});
          omitidos.push({
            fila: nroFila,
            dato,
            motivo: `El correo ${emailRaw} ya pertenece a otra cuenta registrada`,
          });
          continue;
        }
        throw err;
      }

      correosVistos.add(emailRaw);
      documentosVistos.add(claveDoc);
      creados.push({
        fila: nroFila,
        nombre: `${nombres} ${apellidos}`.trim(),
        correo: emailRaw,
        claveGenerada,
      });
    }

    console.log(
      `[API admin users] IMPORTACIÓN por admin — creados=${creados.length}, omitidos=${omitidos.length}, archivo=${nombre}`
    );

    return NextResponse.json({
      ok: true,
      archivo: nombre,
      totalFilas: filasDatos.length,
      creados: creados.length,
      omitidos: omitidos.length,
      detalle: { creados, omitidos },
    });
  } catch (err) {
    console.error("[API admin users] IMPORT error:", err);
    return NextResponse.json(
      { error: "Error al importar el archivo. Verifica el formato e intenta de nuevo." },
      { status: 500 }
    );
  }
}
