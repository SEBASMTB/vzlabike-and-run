/**
 * AUDITORÍA POR CATEGORÍA — flujo 2 PASOS de lotes/cargas masivas
 * (vzlabikeandrun.com)
 * =====================================================================
 *
 * Lógica PURA (sin BD) compartida por:
 *  - GET /api/admin/importaciones/auditoria   (resumen por categoría)
 *  - scripts/test_bib_auditoria.ts            (unitarios)
 *
 * Qué audita, por cada categoría configurada del evento (y por lote
 * importado si el organizador filtra por uno):
 *  - Rango preestablecido de la categoría (Category.bibStart–bibEnd).
 *  - Total de inscritos y conteo de dorsales (asignados / sin dorsal).
 *  - Estados del flujo 2 pasos: BORRADOR (en revisión) / BIB_APROBADO
 *    (aprobado, numeración congelada) / '' (flujo normal sin cambio).
 *  - Estados del correo: PENDIENTE / ENVIADO / ERROR / SIN_CORREO.
 *  - Alertas automáticas:
 *      · Dorsal DUPLICADO (mismo número en 2+ filas del evento — se marca
 *        en todas las categorías involucradas).
 *      · Dorsal FUERA DE RANGO (cae fuera del tramo Desde–Hasta de SU
 *        categoría).
 *      · EDAD inconsistente por año calendario (la edad de competencia del
 *        atleta — Año Calendario o día del evento, según el evento — cae
 *        fuera del rango min/max de su categoría; Discapacidad nunca
 *        bloquea, sus filas son 0–99 por diseño).
 *      · Correo INVÁLIDO (vacío o sin @).
 *
 * REGLAS DE BLINDAJE: esta librería SOLO LEE y calcula — jamás muta
 * inscripciones, no toca el conteo real de cupos (quotaWhere), no envía
 * correos y no cambia estados. Es el mismo criterio con el que el motor de
 * dorsales (bib-assignment) respeta los tramos preestablecidos.
 */
import { calcularEdad } from "@/lib/import-categorias";

/** Fila mínima de inscripción que la auditoría necesita (sin datos sensibles) */
export interface FilaAuditoria {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  dateOfBirth: string;
  gender: string;
  bibNumber: number | null;
  categoryId: string | null;
  /** Snapshot textual de la categoría (legacy) */
  category: string;
  status: string;
  /** '' (flujo normal) | 'BORRADOR' | 'BIB_APROBADO' */
  bibStatus: string;
  /** 'PENDIENTE' | 'ENVIADO' | 'ERROR' | 'SIN_CORREO' */
  notificationStatus: string;
  importBatchId: string | null;
}

/** Categoría (con su tramo preestablecido) tal como vive en el panel */
export interface CategoriaAuditLite {
  id: string;
  name: string;
  minAge: number;
  maxAge: number;
  gender: string;
  distanceId: string | null;
  bibStart: number | null;
  bibEnd: number | null;
  isDiscapacidad?: boolean;
}

/** Referencia a una fila con problema (sin datos sensibles) */
export interface AlertaFila {
  id: string;
  nombre: string;
  dorsal: number | null;
  detalle: string;
}

export interface CategoriaAuditoria {
  categoryId: string;
  nombre: string;
  distanceId: string | null;
  /** Tramo preestablecido de la categoría (null = sin tramo fijo) */
  rango: { desde: number | null; hasta: number | null };
  total: number;
  conDorsal: number;
  sinDorsal: number;
  /** Flujo 2 pasos: dorsales EN REVISIÓN (sin correos hasta aprobar) */
  borradores: number;
  /** Flujo 2 pasos: dorsales APROBADOS (numeración congelada) */
  aprobados: number;
  /** Filas del flujo normal (bibStatus '' — comportamiento histórico) */
  flujoNormal: number;
  correo: {
    pendiente: number;
    enviado: number;
    error: number;
    sinCorreo: number;
  };
  alertas: {
    duplicados: AlertaFila[];
    fueraRango: AlertaFila[];
    edadInconsistente: AlertaFila[];
    correoInvalido: AlertaFila[];
  };
}

export interface AuditoriaResultado {
  categorias: CategoriaAuditoria[];
  /** Filas sin categoría asignada (pseudo-bucket para que nada sea invisible) */
  sinCategoria: CategoriaAuditoria | null;
  totalGeneral: number;
  rechazadas: number;
}

/** Normaliza el estado del correo a los 4 valores del panel */
function estadoCorreo(s: string): "pendiente" | "enviado" | "error" | "sinCorreo" {
  const n = String(s || "").toUpperCase();
  if (n === "ENVIADO") return "enviado";
  if (n === "ERROR") return "error";
  if (n === "SIN_CORREO") return "sinCorreo";
  return "pendiente";
}

/** ¿El correo sirve para enviar? (vacío o sin @ = inválido) */
export function correoValido(email: string): boolean {
  const e = String(email || "").trim();
  const at = e.indexOf("@");
  return at > 0 && at < e.length - 1;
}

/** Extrae la fecha YYYY-MM-DD de los formatos que guarda la app */
function fechaISO(dateOfBirth: string): string | null {
  const s = String(dateOfBirth || "").trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

/**
 * Comprime una lista de números en rangos compactos para el audit log:
 * [101,102,103,107,110,111] → "101-103,107,110-111". Ordena y dedupifica.
 */
export function comprimirNumeros(nums: number[], maxLen = 300): string {
  const uniq = Array.from(new Set(nums.filter((n) => Number.isFinite(n)))).sort(
    (a, b) => a - b
  );
  const partes: string[] = [];
  let i = 0;
  while (i < uniq.length) {
    let j = i;
    while (j + 1 < uniq.length && uniq[j + 1] === uniq[j] + 1) j++;
    partes.push(i === j ? `${uniq[i]}` : `${uniq[i]}-${uniq[j]}`);
    i = j + 1;
  }
  let out = partes.join(",");
  // El detail del audit log acota cada valor a ~300 chars: se recorta con
  // cola explícita para que el organizador sepa que hay más números.
  if (out.length > maxLen) {
    out = out.slice(0, maxLen - 1).replace(/[,\d]*$/, "") + "…";
  }
  return out;
}

/** Nombre corto de la fila para las alertas */
function nombreFila(f: FilaAuditoria): string {
  return `${f.firstName || ""} ${f.lastName || ""}`.trim() || "(sin nombre)";
}

/**
 * AUDITORÍA COMPLETA: filas × categorías del evento. Las filas REJECTED se
 * excluyen de los resúmenes (no ocupan cupo ni dorsal efectivo) y se cuentan
 * aparte en `rechazadas`.
 */
export function auditarCategorias(
  filas: FilaAuditoria[],
  categorias: CategoriaAuditLite[],
  ctx: { eventDate: Date | string; ageCalcMode?: string | null }
): AuditoriaResultado {
  const activas = filas.filter(
    (f) => String(f.status || "").toUpperCase() !== "REJECTED"
  );
  const rechazadas = filas.length - activas.length;

  // ── Duplicados EVENTO-COMPLETO (una alerta por categoría involucrada) ──
  const porDorsal = new Map<number, FilaAuditoria[]>();
  for (const f of activas) {
    if (typeof f.bibNumber === "number") {
      const arr = porDorsal.get(f.bibNumber) || [];
      arr.push(f);
      porDorsal.set(f.bibNumber, arr);
    }
  }
  const duplicadosPorFila = new Map<string, string>();
  for (const [bib, arr] of porDorsal) {
    if (arr.length > 1) {
      for (const f of arr) {
        duplicadosPorFila.set(
          f.id,
          `Dorsal ${bib} duplicado (${arr.length} filas lo llevan)`
        );
      }
    }
  }

  const catById = new Map(categorias.map((c) => [c.id, c]));

  const nuevaCategoria = (
    categoryId: string,
    nombre: string,
    cat: CategoriaAuditLite | null
  ): CategoriaAuditoria => ({
    categoryId,
    nombre,
    distanceId: cat?.distanceId ?? null,
    rango: { desde: cat?.bibStart ?? null, hasta: cat?.bibEnd ?? null },
    total: 0,
    conDorsal: 0,
    sinDorsal: 0,
    borradores: 0,
    aprobados: 0,
    flujoNormal: 0,
    correo: { pendiente: 0, enviado: 0, error: 0, sinCorreo: 0 },
    alertas: {
      duplicados: [],
      fueraRango: [],
      edadInconsistente: [],
      correoInvalido: [],
    },
  });

  const buckets = new Map<string, CategoriaAuditoria>();
  for (const c of categorias) {
    buckets.set(c.id, nuevaCategoria(c.id, c.name, c));
  }
  const sinCategoria = nuevaCategoria("__SIN_CAT__", "Sin categoría asignada", null);

  for (const f of activas) {
    const cat = f.categoryId ? catById.get(f.categoryId) : undefined;
    const bucket = cat ? buckets.get(cat.id)! : sinCategoria;
    bucket.total++;

    // ── Dorsal ──
    if (typeof f.bibNumber === "number") {
      bucket.conDorsal++;
    } else {
      bucket.sinDorsal++;
    }
    const bs = String(f.bibStatus || "").toUpperCase();
    if (bs === "BORRADOR") bucket.borradores++;
    else if (bs === "BIB_APROBADO") bucket.aprobados++;
    else bucket.flujoNormal++;

    // ── Correo ──
    bucket.correo[estadoCorreo(f.notificationStatus)]++;
    if (!correoValido(f.email)) {
      bucket.alertas.correoInvalido.push({
        id: f.id,
        nombre: nombreFila(f),
        dorsal: f.bibNumber,
        detalle: `Correo inválido o vacío («${String(f.email || "").trim().slice(0, 40)}»), no recibirá confirmación`,
      });
    }

    // ── Alerta: duplicado ──
    const dup = duplicadosPorFila.get(f.id);
    if (dup) {
      bucket.alertas.duplicados.push({
        id: f.id,
        nombre: nombreFila(f),
        dorsal: f.bibNumber,
        detalle: dup,
      });
    }

    // ── Alerta: fuera de rango del tramo de SU categoría ──
    if (
      cat &&
      typeof f.bibNumber === "number" &&
      typeof cat.bibStart === "number" &&
      typeof cat.bibEnd === "number"
    ) {
      if (f.bibNumber < cat.bibStart || f.bibNumber > cat.bibEnd) {
        bucket.alertas.fueraRango.push({
          id: f.id,
          nombre: nombreFila(f),
          dorsal: f.bibNumber,
          detalle: `Dorsal ${f.bibNumber} fuera del tramo preestablecido ${cat.bibStart}–${cat.bibEnd} de «${cat.name}»`,
        });
      }
    }

    // ── Alerta: edad inconsistente (año calendario o día del evento) ──
    if (cat && !cat.isDiscapacidad) {
      const iso = fechaISO(f.dateOfBirth);
      if (!iso) {
        if (String(f.dateOfBirth || "").trim()) {
          bucket.alertas.edadInconsistente.push({
            id: f.id,
            nombre: nombreFila(f),
            dorsal: f.bibNumber,
            detalle: `Fecha de nacimiento no legible («${String(f.dateOfBirth).slice(0, 24)}») — no se puede validar contra el rango ${cat.minAge}–${cat.maxAge}`,
          });
        }
        // Sin fecha: nada que validar (el importador ya exige nacimiento)
      } else {
        const edad = calcularEdad(iso, {
          eventDate: ctx.eventDate,
          ageCalcMode: ctx.ageCalcMode,
        });
        if (edad != null && (edad < cat.minAge || edad > cat.maxAge)) {
          bucket.alertas.edadInconsistente.push({
            id: f.id,
            nombre: nombreFila(f),
            dorsal: f.bibNumber,
            detalle: `Edad de competencia ${edad} fuera del rango ${cat.minAge}–${cat.maxAge} de «${cat.name}»`,
          });
        }
      }
    }
  }

  const lista = Array.from(buckets.values());
  const sinCat = sinCategoria.total > 0 ? sinCategoria : null;
  return {
    categorias: lista,
    sinCategoria: sinCat,
    totalGeneral: activas.length,
    rechazadas,
  };
}
