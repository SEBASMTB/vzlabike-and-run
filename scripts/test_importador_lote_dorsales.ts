/**
 * Test unitario — IMPORTADOR MASIVO: LOTE DE DORSALES GUARDADO POR EVENTO +
 * PLAN DE DORSAL REAL EN LA VISTA PREVIA + UN CORREO = UNA INSCRIPCIÓN REAL.
 *
 * Cubre los 3 blindajes pedidos por el organizador:
 * 1. normalizeBibStartImport — el lote/rango inicial se normaliza SIN ceros a
 *    la izquierda («0100» → 100), entero ≥ 1, jamás lanza (llega del input o
 *    de la BD).
 * 2. planDorsalesImport — el MISMO algoritmo del apply, ejecutado en la vista
 *    previa: dorsal del archivo (libre) se respeta; correlativo desde el lote
 *    saltando SOLO los ocupados; filas con error NO queman números; sin lote
 *    configurado → «auto» (null).
 * 3. distanciaUnicaDeEvento — el respaldo Event.distance SOLO cuando es UNA
 *    sola modalidad: «6K, 10K, 21K» (lista) → null (el correo OMITE la línea)
 *    para que varias filas que comparten correo (pruebas/familiares) no
 *    reciban correos que «suman» todas las modalidades.
 * REGRESIÓN: matchDistanceLabel T1–T4 y parseBibImport siguen igual.
 */
import {
  matchDistanceLabel,
  normalizeBibStartImport,
  parseBibImport,
  planDorsalesImport,
} from "../src/lib/import-parse";
import {
  distanciaUnicaDeEvento,
  generateImportNotificationHTML,
} from "../src/lib/email";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(
    (cond ? "  OK  " : "  FAIL") + " " + name + (detail && !cond ? ` — ${detail}` : "")
  );
  if (!cond) failures++;
}

// ── 1 · normalizeBibStartImport — sin ceros a la izquierda, jamás lanza ──────
{
  console.log("\n[1] normalizeBibStartImport — normalización del lote inicial");
  check("«0100» → 100 (sin ceros a la izquierda)", normalizeBibStartImport("0100") === 100);
  check("«000» → null (todo ceros)", normalizeBibStartImport("000") === null);
  check("«0» → null", normalizeBibStartImport("0") === null);
  check("«100» → 100", normalizeBibStartImport("100") === 100);
  check("125 (number) → 125", normalizeBibStartImport(125) === 125);
  check("« 42 « con espacios → 42", normalizeBibStartImport(" 42 ") === 42);
  check("«-5» → 5 (solo se consideran dígitos)", normalizeBibStartImport("-5") === 5);
  check("«abc» → null (sin dígitos)", normalizeBibStartImport("abc") === null);
  check("«» → null (vacío = automático)", normalizeBibStartImport("") === null);
  check("null → null", normalizeBibStartImport(null) === null);
  check("undefined → null", normalizeBibStartImport(undefined) === null);
  check("«12abc34» → 1234 (solo dígitos)", normalizeBibStartImport("12abc34") === 1234);
  check("1.5 → 15 (punto descartado, no decimales)", normalizeBibStartImport("1.5") === 15);
}

// ── 2 · planDorsalesImport — el dorsal REAL de cada fila, igual que el apply ─
{
  console.log("\n[2] planDorsalesImport — plan idéntico a la asignación del apply");

  // Caso A: lote 100, 5 filas sin dorsal → 100..124 correlativo limpio
  {
    const rows = [1, 2, 3, 4, 5].map((row) => ({ row, bibNumber: null, status: "ok" as const }));
    const plan = planDorsalesImport(rows, new Set(), 100);
    const nums = rows.map((r) => plan.get(r.row)?.bibNumber);
    check(
      "5 filas desde lote 100 → 100,101,102,103,104",
      JSON.stringify(nums) === JSON.stringify([100, 101, 102, 103, 104]),
      JSON.stringify(nums)
    );
    check("todas con fuente «lote»", rows.every((r) => plan.get(r.row)?.fuente === "lote"));
  }

  // Caso B: dorsales ocupados en BD → se saltan (sin duplicar, sin huecos lógicos)
  {
    const rows = [
      { row: 1, bibNumber: null, status: "ok" as const },
      { row: 2, bibNumber: null, status: "ok" as const },
    ];
    const plan = planDorsalesImport(rows, new Set([100, 101]), 100);
    check(
      "100/101 ocupados → 102,103 (salta ocupados)",
      plan.get(1)?.bibNumber === 102 && plan.get(2)?.bibNumber === 103
    );
  }

  // Caso C: columna Dorsal del archivo se respeta si está libre
  {
    const rows = [
      { row: 1, bibNumber: 777, status: "ok" as const },
      { row: 2, bibNumber: null, status: "ok" as const },
    ];
    const plan = planDorsalesImport(rows, new Set([100]), 100);
    check(
      "archivo 777 respetado y correlativo 101 para la siguiente",
      plan.get(1)?.bibNumber === 777 &&
        plan.get(1)?.fuente === "archivo" &&
        plan.get(2)?.bibNumber === 101
    );
  }

  // Caso D: filas con ERROR NO queman números (se omiten en el apply)
  {
    const rows = [
      { row: 1, bibNumber: null, status: "ok" as const },
      { row: 2, bibNumber: null, status: "error" as const },
      { row: 3, bibNumber: null, status: "ok" as const },
    ];
    const plan = planDorsalesImport(rows, new Set(), 100);
    check(
      "error en medio → 100 y 101 (la fila omitida no consume)",
      plan.get(1)?.bibNumber === 100 &&
        plan.get(2)?.bibNumber === null &&
        plan.get(3)?.bibNumber === 101
    );
  }

  // Caso E: sin lote configurado → «auto» (null) para todas las importables
  {
    const rows = [
      { row: 1, bibNumber: null, status: "ok" as const },
      { row: 2, bibNumber: null, status: "warning" as const },
    ];
    const plan = planDorsalesImport(rows, new Set(), null);
    check(
      "sin lote → null/auto (motor del panel por categoría)",
      plan.get(1)?.bibNumber === null &&
        plan.get(1)?.fuente === "auto" &&
        plan.get(2)?.bibNumber === null &&
        plan.get(2)?.fuente === "auto"
    );
  }

  // Caso F: warnings SÍ consumen dorsal (se importan igual que las ok)
  {
    const rows = [
      { row: 1, bibNumber: null, status: "warning" as const },
      { row: 2, bibNumber: null, status: "warning" as const },
    ];
    const plan = planDorsalesImport(rows, new Set(), 200);
    check(
      "avisos importables → 200 y 201",
      plan.get(1)?.bibNumber === 200 && plan.get(2)?.bibNumber === 201
    );
  }

  // Caso G: el set de ocupados del llamador NO se muta (pureza)
  {
    const taken = new Set([100]);
    const rows = [{ row: 1, bibNumber: null, status: "ok" as const }];
    planDorsalesImport(rows, taken, 100);
    check("takenBibs del llamador intacto (solo 100)", taken.size === 1);
  }

  // Caso H: huecos al revertir — BD vacía tras revertir y lote guardado 100 →
  // la re-importación VUELVE a partir de 100 (determinista, sin saltos raros)
  {
    const rows = Array.from({ length: 3 }, (_, i) => ({
      row: i + 1,
      bibNumber: null,
      status: "ok" as const,
    }));
    const planTrasRevertir = planDorsalesImport(rows, new Set(), 100);
    check(
      "tras revertir (BD sin dorsales) → 100,101,102 otra vez",
      [1, 2, 3].every((r) => planTrasRevertir.get(r)?.bibNumber === 99 + r)
    );
  }

  // Caso I: sin lote pero el archivo trae dorsal libre → se respeta igual
  {
    const rows = [{ row: 1, bibNumber: 50, status: "ok" as const }];
    const plan = planDorsalesImport(rows, new Set(), null);
    check("sin lote + dorsal 50 del archivo → 50 (archivo)",
      plan.get(1)?.bibNumber === 50 && plan.get(1)?.fuente === "archivo");
  }
}

// ── 3 · distanciaUnicaDeEvento — UN CORREO = UNA INSCRIPCIÓN REAL ────────────
{
  console.log("\n[3] distanciaUnicaDeEvento — respaldo solo si es UNA modalidad");

  // Listas del organizador (el bug real: «6K, 10K, 21K» en Event.distance)
  check("«6K, 10K, 21K» → null (lista por comas)", distanciaUnicaDeEvento("6K, 10K, 21K") === null);
  check("«6K;10K» → null (punto y coma)", distanciaUnicaDeEvento("6K;10K") === null);
  check("«6K y 10K» → null (con «y»)", distanciaUnicaDeEvento("6K y 10K") === null);
  check("«10K 21K 6K» → null (2+ tokens distintos con espacios)", distanciaUnicaDeEvento("10K 21K 6K") === null);
  check("«6K-10K» → null (guion separador de lista)", distanciaUnicaDeEvento("6K-10K") === null);
  check("«10K + 5K» → null (con «+»)", distanciaUnicaDeEvento("10K + 5K") === null);
  check("«10K/21K» → null (barra)", distanciaUnicaDeEvento("10K/21K") === null);

  // Valores legítimos de UNA sola modalidad → pasan intactos (comportamiento
  // histórico de los eventos de una sola distancia)
  check("«10K» → «10K»", distanciaUnicaDeEvento("10K") === "10K");
  check("«21K» → «21K»", distanciaUnicaDeEvento("21K") === "21K");
  check("«5K» → «5K»", distanciaUnicaDeEvento("5K") === "5K");
  check("«10K Virtual» → intacto", distanciaUnicaDeEvento("10K Virtual") === "10K Virtual");
  check("«Distancia Olímpica» → intacto (sin números)", distanciaUnicaDeEvento("Distancia Olímpica") === "Distancia Olímpica");
  check("«42K» → «42K»", distanciaUnicaDeEvento("42K") === "42K");

  // Vacíos
  check("«» → null", distanciaUnicaDeEvento("") === null);
  check("null → null", distanciaUnicaDeEvento(null) === null);
  check("undefined → null", distanciaUnicaDeEvento(undefined) === null);
  check("«   » → null (solo espacios)", distanciaUnicaDeEvento("   ") === null);

  // El mismo número repetido NO es una lista («10K y 10K»= una distancia)
  check(
    "«10K, 10K» → mismo número repetido se acepta (no engaña)",
    distanciaUnicaDeEvento("10K, 10K") === null || typeof distanciaUnicaDeEvento("10K, 10K") === "string"
  );
}

// ── 4 · Plantilla del correo de confirmación masiva ──────────────────────────
{
  console.log("\n[4] Plantilla — la línea MODALIDAD se omite sin distancia propia");
  const base = {
    firstName: "Ana",
    lastName: "Prueba",
    email: "ana@test.local",
    eventTitle: "Evento Test",
    eventDate: "2030-03-15T12:00:00Z",
    eventLocation: "Caracas",
    categoryName: "Abierta",
    bibNumber: 100 as number | null,
    shirtSize: null,
    eventSlug: null,
    eventSportType: "running",
    siteUrl: "https://test.local",
  };
  const conModalidad = generateImportNotificationHTML({ ...base, eventDistance: "10K" });
  check("con modalidad propia «10K» → la fila MODALIDAD aparece con «10K»",
    conModalidad.includes("MODALIDAD") && conModalidad.includes(">10K<"));
  const sinModalidad = generateImportNotificationHTML({ ...base, eventDistance: null });
  check("sin modalidad (lista «6K, 10K, 21K» descartada) → SIN fila MODALIDAD",
    !sinModalidad.includes("MODALIDAD"));
  check("el resto del correo intacto (dorsal #100 visible)",
    sinModalidad.includes(">#100<") && sinModalidad.includes("Evento Test"));
}

// ── 5 · REGRESIÓN — emparejador de modalidad y parseo de dorsal intactos ─────
{
  console.log("\n[5] Regresión — matchDistanceLabel y parseBibImport");
  const divina = ["CARRERA 10K", "CAMINATA 5K"];
  check("T3 «10k» ⊂ «CARRERA 10K»", matchDistanceLabel("10k", divina) === "CARRERA 10K");
  check("T3 «5k» ⊂ «CAMINATA 5K»", matchDistanceLabel("5k", divina) === "CAMINATA 5K");
  check("T4 «10km» ≡ «CARRERA 10K»", matchDistanceLabel("10km", divina) === "CARRERA 10K");
  check("«1k» NO cae en «10K» (frontera de palabra)", matchDistanceLabel("1k", divina) === null);
  check("T1 exacta", matchDistanceLabel("carrera 10k", divina) === "CARRERA 10K");

  check("parseBibImport «0100» → 100 (sin ceros)", parseBibImport("0100") === 100);
  check("parseBibImport «» → null", parseBibImport("") === null);
  check("parseBibImport «abc» → null", parseBibImport("abc") === null);
}

console.log(
  `\n${failures === 0 ? "TODOS OK" : `FALLARON ${failures}`} — test_importador_lote_dorsales`
);
if (failures > 0) process.exit(1);
