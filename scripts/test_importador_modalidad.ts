/**
 * Test unitario — IMPORTADOR MASIVO: EMPAREJAMIENTO TOLERANTE DE LA MODALIDAD
 * + MOTIVO EXACTO DE CADA AVISO EN LA VISTA PREVIA.
 *
 * Caso real (evento «2DA EDICION DIVINA PASTORA MANGOCENTER», pestañas
 * «CARRERA 10K» + «CAMINATA 5K», CSV con «10k»/«5k» y 25 filas que comparten
 * el correo venezuelabike@gmail.com): antes todas las filas quedaban
 * «0 listas / 25 con avisos» con Modalidad en «—» porque el emparejador era
 * EXACTO. Ahora:
 * 1. matchDistanceLabel: T1 exacta normalizada · T2 sin espacios ·
 *    T3 contención con frontera de palabra (único candidato) ·
 *    T4 token numérico de distancia (único candidato). Ambiguo → null.
 * 2. parseAndValidateFile con el CSV REAL de 25 filas: modalidad resuelta en
 *    TODAS las filas (24 CARRERA 10K + 1 CAMINATA 5K), distanceLabelRaw
 *    conserva el texto del archivo y cada fila deja escrito su motivo.
 * 3. REGRESIÓN: etiquetas exactas, evento de una sola pestaña, cédulas
 *    normalizadas y fechas dd/mm/yyyy siguen igual.
 */
import { readFileSync } from "node:fs";
import {
  matchDistanceLabel,
  normalizeCedulaImport,
  parseAndValidateFile,
  parseFechaNacimiento,
} from "../src/lib/import-parse";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(
    (cond ? "  OK  " : "  FAIL") + " " + name + (detail && !cond ? ` — ${detail}` : "")
  );
  if (!cond) failures++;
}

// ── 1 · matchDistanceLabel — niveles de tolerancia ──────────────────────────
{
  console.log("\n[1] matchDistanceLabel — tolerancia y determinismo");
  const divina = ["CARRERA 10K", "CAMINATA 5K"];

  // T1 · exacta (tras normalizar mayúsculas/acentos/espacios)
  check("T1 «10K» exacta", matchDistanceLabel("10K", divina) === "CARRERA 10K");
  check("T1 «5K» exacta", matchDistanceLabel("5K", divina) === "CAMINATA 5K");
  check("T1 «caminata 5k» minúsculas", matchDistanceLabel("caminata 5k", divina) === "CAMINATA 5K");
  check("T1 «  Carrera  10K  » espacios múltiples", matchDistanceLabel("  Carrera  10K  ", divina) === "CARRERA 10K");

  // T2 · igualdad sin espacios
  check("T2 «10 k» ≡ 10K", matchDistanceLabel("10 k", divina) === "CARRERA 10K");
  check("T2 «21 K» ≡ 21K", matchDistanceLabel("21 K", ["21K", "10K"]) === "21K");

  // T3 · contención con frontera de palabra, único candidato
  check("T3 «10k» ⊂ CARRERA 10K", matchDistanceLabel("10k", divina) === "CARRERA 10K");
  check("T3 «5k» ⊂ CAMINATA 5K", matchDistanceLabel("5k", divina) === "CAMINATA 5K");
  check("T3 «caminata» ⊂ CAMINATA 5K", matchDistanceLabel("caminata", divina) === "CAMINATA 5K");
  check("T3 «carrera 10k» con pestaña «10K»", matchDistanceLabel("carrera 10k", ["10K", "CAMINATA 5K"]) === "10K");

  // T3 ambiguo → null (no adivina)
  check(
    "T3 ambiguo 10K + 10K RECREATIVA → null",
    matchDistanceLabel("10k", ["CARRERA 10K", "10K RECREATIVA", "CAMINATA 5K"]) === null
  );

  // T3 frontera de palabra: «1k» NO casa dentro de «10k»
  check(
    "T3 «1k» no cae dentro de «10k» (frontera)",
    matchDistanceLabel("1k", ["CARRERA 10K", "CAMINATA 5K"]) === null
  );

  // T4 · token numérico único
  check("T4 «10km» ≡ CARRERA 10K", matchDistanceLabel("10km", divina) === "CARRERA 10K");
  check("T4 «10» sin unidad", matchDistanceLabel("10", divina) === "CARRERA 10K");
  check("T4 «5 KM» ≡ CAMINATA 5K", matchDistanceLabel("5 KM", divina) === "CAMINATA 5K");
  check("T4 «10.5k» decimal", matchDistanceLabel("10.5k", ["CARRERA 10.5K", "CAMINATA 5K"]) === "CARRERA 10.5K");
  check("T4 unidad incompatible m≠k", matchDistanceLabel("500m", ["CARRERA 500K", "CAMINATA 5K"]) === null);
  check("T4 sin unidad compatible «500» ≡ 500K", matchDistanceLabel("500", ["CARRERA 500K", "CAMINATA 5K"]) === "CARRERA 500K");
  check(
    "T4 ambiguo mismo número → null",
    matchDistanceLabel("10k", ["CARRERA 10K", "RECREATIVA 10K", "CAMINATA 5K"]) === null
  );
  check(
    "T4 «10km» con una sola 10K exacta de frontera",
    matchDistanceLabel("10k", ["CARRERA 10K", "RECREATIVA 10KM", "CAMINATA 5K"]) === "CARRERA 10K"
  );
  check("T4 número distinto → null", matchDistanceLabel("15k", divina) === null);

  // Vacíos y seguridad
  check("vacío → null", matchDistanceLabel("", divina) === null);
  check("sin pestañas → null", matchDistanceLabel("10k", []) === null);
  check("etiqueta basura → null", matchDistanceLabel("ultramaratón", divina) === null);
}

// ── 2 · CSV REAL del usuario (data prueva.csv — 25 filas Divina Pastora) ────
async function casoReal() {
  console.log("\n[2] CSV real 25 filas — modalidad resuelta + motivo por fila");
  const buffer = readFileSync("/home/z/my-project/upload/data prueva.csv");
  const outcome = await parseAndValidateFile({
    filename: "data prueva.csv",
    mimeType: "text/csv",
    buffer,
    eventId: "local",
    existingDedupKeys: new Set(),
    takenBibs: new Set(),
    distanceLabels: ["CARRERA 10K", "CAMINATA 5K"],
    existingEmails: new Set(["venezuelabike@gmail.com"]),
  });

  const rs = outcome.results;
  check("25 filas leídas", outcome.totalDataRows === 25, String(outcome.totalDataRows));
  check(
    "modalidad resuelta en TODAS (0 con «—»)",
    rs.every((r) => r.data.distanceLabel !== "")
  );
  const dieces = rs.filter((r) => r.data.distanceLabel === "CARRERA 10K").length;
  const cincos = rs.filter((r) => r.data.distanceLabel === "CAMINATA 5K").length;
  check("24 filas → CARRERA 10K", dieces === 24, String(dieces));
  check("1 fila → CAMINATA 5K", cincos === 1, String(cincos));
  const fila5k = rs.find((r) => r.data.distanceLabel === "CAMINATA 5K");
  check(
    "la fila 5k es la 14 (Anahis Suárez)",
    fila5k?.row === 14 && /anahis/i.test(`${fila5k.data.firstName}`),
    JSON.stringify(fila5k?.data.firstName)
  );

  // El texto ORIGINAL del archivo se conserva para mostrarlo en la tabla
  check("distanceLabelRaw «10k» conservado", rs.filter((r) => r.data.distanceLabelRaw === "10k").length === 24);
  check("distanceLabelRaw «5k» conservado", rs.filter((r) => r.data.distanceLabelRaw === "5k").length === 1);

  // Motivo EXACTO por fila (correo): fila 1 cuenta existente; 2..25 repetido+existente
  check("fila 1: aviso «Correo con cuenta existente»", rs[0].message === "Correo con cuenta existente (se vincula, no se duplica)", rs[0].message);
  const demas = rs.slice(1);
  check(
    "filas 2-25: aviso «repetido en el archivo y con cuenta existente»",
    demas.every((r) => r.message === "Correo repetido en el archivo y con cuenta existente (no se duplica la cuenta)")
  );
  check("NINGÚN aviso de modalidad", rs.every((r) => !r.message.includes("Modalidad")));
  check(
    "todas las filas importan (warning ≠ error)",
    rs.every((r) => r.status === "warning")
  );

  // Edad y fecha: fila 1 Eduardo 1994-03-12 → 32 con calendar_year 2026
  check("fila 1 fecha ISO parseada", rs[0].data.dateOfBirth === "1994-03-12", rs[0].data.dateOfBirth);

  // ── 2b · mismas filas contra evento que SOLO tiene «21K» → aviso explícito
  const mismatch = await parseAndValidateFile({
    filename: "data prueva.csv",
    mimeType: "text/csv",
    buffer,
    eventId: "local",
    existingDedupKeys: new Set(),
    takenBibs: new Set(),
    distanceLabels: ["21K"],
    existingEmails: new Set(["venezuelabike@gmail.com"]),
  });
  check(
    "mismatch: modalidad queda vacía en todas",
    mismatch.results.every((r) => r.data.distanceLabel === "")
  );
  check(
    "mismatch: distanceLabelRaw conserva «10k»",
    mismatch.results.every((r) => r.data.distanceLabelRaw === "10k" || r.data.distanceLabelRaw === "5k")
  );
  check(
    "mismatch: el motivo cita la modalidad del archivo y la válida del evento",
    mismatch.results.every((r) =>
      r.message.includes('no coincide con las modalidades del evento (21K)')
    ),
    mismatch.results[0].message
  );
}

// ── 3 · REGRESIÓN — comportamiento histórico intacto ────────────────────────
async function regresion() {
  console.log("\n[3] Regresión — etiquetas exactas, una pestaña, cédulas y fechas");

  const csvExacto = [
    "Cédula;Nombre;Apellido;Correo;Género;Fecha de nacimiento;Modalidad;Talla;Estado",
    "V-0012.345.678;María;Pérez;maria@correo.com;F;15/03/1990;10K;S;Distrito Capital",
    "12345678;Juan;Gómez;;M;07/11/1985;10K;M;Miranda",
    "9876543;Ana;López;ana@correo.com;F;fecha desconocida;5K;S;Lara",
  ].join("\n");
  const out = await parseAndValidateFile({
    filename: "exacto.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csvExacto, "utf8"),
    eventId: "local",
    existingDedupKeys: new Set(),
    takenBibs: new Set(),
    distanceLabels: ["10K", "5K"],
  });
  check("fila 1 modalidad canónica 10K", out.results[0].data.distanceLabel === "10K");
  check("fila 1 sin avisos (Lista)", out.results[0].status === "ok" && out.results[0].message === "", JSON.stringify(out.results[0].message));
  check("fila 2 cédula duplicada detectada", out.results[1].status === "error" && out.results[1].message.includes("Cédula repetida dentro del archivo"), out.results[1].message);
  check("fila 3 5K canónica", out.results[2].data.distanceLabel === "5K");
  check("fila 3 aviso por falta de fecha", out.results[2].status === "warning" && out.results[2].message.includes("Fecha de nacimiento no reconocida"), out.results[2].message);
  check("cédula V-0012.345.678 == 12345678", normalizeCedulaImport("V-0012.345.678").dedupKey === "12345678");

  // Evento de UNA pestaña + columna Modalidad vacía → asignación automática
  const csvUna = [
    "Cédula,Nombre,Apellido,Correo,Modalidad",
    "11111111,Luis,Díaz,luis@correo.com,",
    "22222222,Rosa,Mesa,rosa@correo.com,10k",
  ].join("\n");
  const out2 = await parseAndValidateFile({
    filename: "una.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csvUna, "utf8"),
    eventId: "local",
    existingDedupKeys: new Set(),
    takenBibs: new Set(),
    distanceLabels: ["CARRERA 10K"],
  });
  check("una pestaña: vacía → asignada sin aviso", out2.results[0].data.distanceLabel === "CARRERA 10K" && out2.results[0].status === "ok");
  check("una pestaña: «10k» → canónica sin aviso", out2.results[1].data.distanceLabel === "CARRERA 10K" && out2.results[1].status === "ok");

  // Fechas históricas
  check("fecha 29/02/1992 (bisiesto)", parseFechaNacimiento("1992-02-29") === "1992-02-29");
  check("fecha 29-02-92 (2 dígitos → 1992)", parseFechaNacimiento("29-02-92") === "1992-02-29");
  check("fecha 05/12/1977", parseFechaNacimiento("05/12/1977") === "1977-12-05");
}

async function main() {
  await casoReal();
  await regresion();
  console.log(
    `\n${failures === 0 ? "TODOS OK" : `FALLARON ${failures}`} — test_importador_modalidad`
  );
  if (failures > 0) process.exit(1);
}
main();
