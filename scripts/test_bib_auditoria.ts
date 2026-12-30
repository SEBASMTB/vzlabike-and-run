/**
 * TEST UNITARIOS — AUDITORÍA POR CATEGORÍA del flujo 2 pasos (lotes)
 * (vzlabikeandrun.com)
 *
 * Cubre la lógica PURA de src/lib/bib-auditoria.ts:
 *  - comprimirNumeros: rangos compactos para el audit log (y recorte seguro)
 *  - correoValido: vacío / sin @ / con @
 *  - auditarCategorias:
 *      · resumen por categoría con rangos preestablecidos (bibStart/bibEnd)
 *      · estados de dorsal (BORRADOR / BIB_APROBADO / flujo normal '')
 *      · estados de correo (PENDIENTE/ENVIADO/ERROR/SIN_CORREO)
 *      · alertas: dorsal duplicado (evento-completo, ambas categorías),
 *        fuera de rango, edad inconsistente (calendar_year y event_date),
 *        correo inválido, fecha ilegible
 *      · REJECTED excluidas y contadas aparte
 *      · bucket «Sin categoría asignada»
 *
 * Uso:  npx tsx scripts/test_bib_auditoria.ts
 */
import {
  auditarCategorias,
  comprimirNumeros,
  correoValido,
  type CategoriaAuditLite,
  type FilaAuditoria,
} from "../src/lib/bib-auditoria";

let ok = 0;
let fail = 0;
function check(nombre: string, cond: boolean, extra = "") {
  if (cond) {
    ok++;
    console.log(`  OK   ${nombre}`);
  } else {
    fail++;
    console.log(`  FAIL ${nombre}${extra ? ` — ${extra}` : ""}`);
  }
}

function fila(p: Partial<FilaAuditoria> & { id: string }): FilaAuditoria {
  return {
    firstName: "Ana",
    lastName: "Pérez",
    email: "ana@correo.com",
    dateOfBirth: "1990-05-10",
    gender: "F",
    bibNumber: null,
    categoryId: null,
    category: "",
    status: "APPROVED",
    bibStatus: "",
    notificationStatus: "PENDIENTE",
    importBatchId: null,
    ...p,
  };
}

const CATS: CategoriaAuditLite[] = [
  {
    id: "cat-juv",
    name: "Juvenil (15-17)",
    minAge: 15,
    maxAge: 17,
    gender: "",
    distanceId: null,
    bibStart: 100,
    bibEnd: 110,
  },
  {
    id: "cat-adu",
    name: "Adultos (18-59)",
    minAge: 18,
    maxAge: 59,
    gender: "",
    distanceId: null,
    bibStart: 200,
    bibEnd: 210,
  },
];

const CTX_CAL = { eventDate: "2027-03-15T08:00:00.000Z", ageCalcMode: "calendar_year" };

function catDe(res: ReturnType<typeof auditarCategorias>, id: string) {
  return res.categorias.find((c) => c.categoryId === id)!;
}

function main() {
  console.log("═══ comprimirNumeros ═══");
  check(
    "rangos consecutivos comprimidos",
    comprimirNumeros([101, 102, 103, 107, 110, 111]) === "101-103,107,110-111",
    comprimirNumeros([101, 102, 103, 107, 110, 111])
  );
  check("ordena y dedupifica", comprimirNumeros([5, 3, 5, 4]) === "3-5");
  check("vacío → cadena vacía", comprimirNumeros([]) === "");
  const largo = comprimirNumeros(
    // Números NO consecutivos (2,4,6…1200): 600 tramos «2,4,…» superan 300
    // chars → la compresión debe recortar con cola explícita.
    Array.from({ length: 600 }, (_, i) => (i + 1) * 2),
    300
  );
  check(
    "lista larga recortada ≤300 con cola explícita",
    largo.length <= 300 && largo.endsWith("…"),
    `len=${largo.length}`
  );

  console.log("═══ correoValido ═══");
  check("vacío inválido", !correoValido(""));
  check("sin @ inválido", !correoValido("pepe.correo.com"));
  check("@ solo inválido", !correoValido("@"));
  check("@ al inicio inválido", !correoValido("@dominio.com"));
  check("correo normal válido", correoValido("ana@correo.com"));

  console.log("═══ auditarCategorias: resumen base ═══");
  const base = auditarCategorias(
    [
      fila({ id: "f1", categoryId: "cat-juv", bibNumber: 100, bibStatus: "BORRADOR" }),
      fila({ id: "f2", categoryId: "cat-juv", bibNumber: 101, bibStatus: "BORRADOR" }),
      fila({
        id: "f3",
        categoryId: "cat-adu",
        bibNumber: 200,
        bibStatus: "BIB_APROBADO",
        notificationStatus: "ENVIADO",
      }),
      fila({ id: "f4", categoryId: "cat-adu", bibNumber: null, bibStatus: "BORRADOR" }),
      fila({ id: "f5", bibNumber: 300, notificationStatus: "SIN_CORREO" }),
    ],
    CATS,
    CTX_CAL
  );
  check("total general 5", base.totalGeneral === 5, `got ${base.totalGeneral}`);
  const juv = catDe(base, "cat-juv");
  const adu = catDe(base, "cat-adu");
  check("Juvenil: total 2", juv.total === 2, `got ${juv.total}`);
  check("Juvenil: 2 en revisión (BORRADOR)", juv.borradores === 2 && juv.aprobados === 0);
  check("Juvenil: rango preestablecido 100–110", juv.rango.desde === 100 && juv.rango.hasta === 110);
  check("Adultos: 1 aprobado + 1 borrador", adu.aprobados === 1 && adu.borradores === 1);
  check("Adultos: 1 sin dorsal", adu.sinDorsal === 1, `got ${adu.sinDorsal}`);
  check(
    " Adultos: correo ENVIADO contado",
    adu.correo.enviado === 1 && adu.correo.pendiente === 1
  );
  check(
    "sin categoría → bucket propio con flujo normal",
    base.sinCategoria !== null &&
      base.sinCategoria.total === 1 &&
      base.sinCategoria.flujoNormal === 1
  );
  check("sin alertas en el escenario base", juv.alertas.duplicados.length === 0 && adu.alertas.fueraRango.length === 0);

  console.log("═══ alertas: duplicados / fuera de rango / edad / correo ═══");
  const conAlertas = auditarCategorias(
    [
      // Duplicado evento-completo: 100 en DOS categorías distintas
      fila({ id: "d1", categoryId: "cat-juv", bibNumber: 100 }),
      fila({ id: "d2", categoryId: "cat-adu", bibNumber: 100 }),
      // Fuera de rango: 300 fuera del tramo 200–210 de Adultos
      fila({ id: "r1", categoryId: "cat-adu", bibNumber: 300 }),
      // Edad inconsistente: nacimiento 2011 → edad de competencia 16 < 18
      fila({ id: "e1", categoryId: "cat-adu", dateOfBirth: "2011-06-15", bibNumber: 201 }),
      // Fecha ilegible
      fila({ id: "e2", categoryId: "cat-adu", dateOfBirth: "no-es-fecha", bibNumber: 202 }),
      // Correo inválido
      fila({ id: "c1", categoryId: "cat-juv", email: "sin-arroba", bibNumber: 102 }),
      // REJECTED: excluida del resumen, contada aparte
      fila({ id: "x1", categoryId: "cat-juv", bibNumber: 103, status: "REJECTED" }),
    ],
    CATS,
    CTX_CAL
  );
  const jv = catDe(conAlertas, "cat-juv");
  const ad = catDe(conAlertas, "cat-adu");
  check("duplicado marca AMBAS filas (Juvenil y Adultos)", jv.alertas.duplicados.length === 1 && ad.alertas.duplicados.length === 1, `jv=${jv.alertas.duplicados.length} ad=${ad.alertas.duplicados.length}`);
  // El duplicado d2 (bib 100 en Adultos, tramo 200–210) es TAMBIÉN fuera de
  // rango, igual que r1 (bib 300): Adultos acumula 2 alertas de rango; el bib
  // del duplicado en Juvenil (100) SÍ cae en su tramo 100–110.
  check("fuera de rango: bib 100 (duplicado) y bib 300 en Adultos", ad.alertas.fueraRango.length === 2, `got ${ad.alertas.fueraRango.length}`);
  check("Juvenil: el bib 100 del duplicado SÍ está en su tramo", jv.alertas.fueraRango.length === 0);
  check("edad inconsistente detectada (16 < 18)", ad.alertas.edadInconsistente.length === 2, `got ${ad.alertas.edadInconsistente.length} (espera edad + fecha ilegible)`);
  check("correo inválido detectado", jv.alertas.correoInvalido.length === 1);
  check("REJECTED excluida del total y contada aparte", conAlertas.totalGeneral === 6 && conAlertas.rechazadas === 1, `total=${conAlertas.totalGeneral} rej=${conAlertas.rechazadas}`);
  check(
    "detalle del duplicado menciona el dorsal",
    jv.alertas.duplicados[0].detalle.includes("100")
  );

  console.log("═══ edad con ageCalcMode event_date ═══");
  // Evento 2027-03-15; nacimiento 2010-03-20 → al día del evento TODAVÍA 16
  // (cumple 17 el 20 de marzo, después del evento) pero calendar_year = 17.
  const evDate = auditarCategorias(
    [fila({ id: "ev1", categoryId: "cat-juv", dateOfBirth: "2010-03-20", bibNumber: 104 })],
    CATS,
    { eventDate: "2027-03-15T08:00:00.000Z", ageCalcMode: "event_date" }
  );
  check(
    "event_date: 16 años → alerta en Juvenil (15-17 NO: 16 entra)... correcto sin alerta",
    catDe(evDate, "cat-juv").alertas.edadInconsistente.length === 0
  );
  const evDate2 = auditarCategorias(
    [fila({ id: "ev2", categoryId: "cat-adu", dateOfBirth: "2010-03-20", bibNumber: 205 })],
    CATS,
    { eventDate: "2027-03-15T08:00:00.000Z", ageCalcMode: "event_date" }
  );
  check(
    "event_date: 16 años en Adultos (18-59) → alerta",
    catDe(evDate2, "cat-adu").alertas.edadInconsistente.length === 1
  );

  console.log("═══ Discapacidad nunca alerta edad (0-99 por diseño) ═══");
  const disc = auditarCategorias(
    [fila({ id: "disc1", categoryId: "cat-disc", dateOfBirth: "1950-01-01", bibNumber: 1 })],
    [
      ...CATS,
      {
        id: "cat-disc",
        name: "Discapacidad",
        minAge: 0,
        maxAge: 99,
        gender: "",
        distanceId: null,
        bibStart: null,
        bibEnd: null,
        isDiscapacidad: true,
      },
    ],
    CTX_CAL
  );
  check(
    "categoría Discapacidad: sin alertas de edad",
    catDe(disc, "cat-disc").alertas.edadInconsistente.length === 0
  );

  console.log("═══ PENDING (no aprobada del flujo web) sigue contando ═══");
  const pend = auditarCategorias(
    [fila({ id: "p1", categoryId: "cat-juv", bibNumber: 105, status: "PENDING" })],
    CATS,
    CTX_CAL
  );
  check(
    "PENDING suma al total de su categoría (reserva de dorsal)",
    catDe(pend, "cat-juv").total === 1 && pend.totalGeneral === 1
  );

  console.log("");
  if (fail > 0) {
    console.log(`✗ ${fail} fallos · ${ok} OK`);
    process.exit(1);
  }
  console.log(`✓ TODO OK — ${ok} verificaciones unitarias de auditoría por categoría`);
}

main();
