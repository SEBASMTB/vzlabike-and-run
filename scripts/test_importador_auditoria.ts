/**
 * Test unitario — IMPORTADOR MASIVO: AUDITORÍA PREVIA A CARGA REAL
 * (caso real «Media Maratón Internacional de San Sebastián», lote
 * data-prueba-carga-limpio-v2.csv contra la tabla oficial 1–1400).
 *
 * Bugs confirmados por el organizador y corregidos aquí:
 *
 * 1. GÉNERO IGNORADO / CATEGORÍA CRUZADA (Ángel Esteban Villamizar Rivera,
 *    #276, CI 35208218, nac. 12/12/2013): el CSV trae Masculino y 6.5k, pero
 *    el importador lo guardó como «JUVENIL (15-18) F» y lo metió en el lote
 *    de 10K — el texto de la columna Categoría del archivo manda aunque sea
 *    del GÉNERO CONTRARIO o de un RANGO DE EDAD incompatible con la fecha de
 *    nacimiento. Ahora resolverCategoria() DESCARTA el texto del archivo
 *    cuando choca con el género real o la edad real de la fila (bandas de
 *    edad reales; las filas amplias «ÉLITE»/«15 - 99 SILLA»/«15 - 99
 *    CAMINATA» quedan exentas para no romper Divina Pastora) y manda el
 *    cálculo por edad + género + pestaña de su modalidad. El snapshot de la
 *    inscripción ya no guarda el texto cruzado (specialRechazadaMotivo).
 *
 * 2. AUDITORÍA PREVIA POR FILA: verificarRangoDorsal() verifica que el
 *    dorsal previsto (archivo o correlativo del lote inicial) caiga dentro
 *    del tramo Desde–Hasta de la categoría asignada (rango_match) — el
 *    organizador ve el lote completo ANTES de confirmar.
 *
 * 3. CORREOS DE IMPORTACIÓN MASIVA COMPLETOS: la confirmación masiva ahora
 *    lleva la MISMA guía de chip (running: empeine/trenzas; ciclismo:
 *    manubrio), la nota de retiro de kit con su caja, la LIBERACIÓN DE
 *    RESPONSABILIDAD YA RELLENADA (PDF) y el REGLAMENTO (PDF) — igual que el
 *    flujo web/app, manteniendo UNA sola modalidad por inscripción.
 *
 * 4. HORA DE VENEZUELA en la etiqueta REVERTIDO (formato America/Caracas
 *    explícito — el server en UTC imprimía la hora con 4 h de desfase).
 */
import { generateImportNotificationHTML, distanciaUnicaDeEvento } from "../src/lib/email";
import {
  calcularEdad,
  resolverCategoria,
  verificarRangoDorsal,
  type CategoryLite,
} from "../src/lib/import-categorias";
import { parseAndValidateFile } from "../src/lib/import-parse";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(
    (cond ? "  OK  " : "  FAIL") + " " + name + (detail && !cond ? ` — ${detail}` : "")
  );
  if (!cond) failures++;
}

const SITE = "https://vzlabike-and-run.vercel.app";

// ── Categorías réplica del evento San Sebastián (pestañas 21K / 10K / 6.5K) ──
const D21 = "dist-21k";
const D10 = "dist-10k";
const D65 = "dist-65k";

const SANSEBASTIAN: CategoryLite[] = [
  { id: "cat-elite-21", name: "ÉLITE M", minAge: 12, maxAge: 99, gender: "M", distanceId: D21 },
  { id: "cat-libre-21", name: "LIBRE (19-29) M", minAge: 19, maxAge: 29, gender: "M", distanceId: D21 },
  { id: "cat-libre-21-f", name: "LIBRE (19-29) F", minAge: 19, maxAge: 29, gender: "F", distanceId: D21 },
  { id: "cat-juv-10-m", name: "JUVENIL (15-18) M", minAge: 15, maxAge: 18, gender: "M", distanceId: D10 },
  { id: "cat-juv-10-f", name: "JUVENIL (15-18) F", minAge: 15, maxAge: 18, gender: "F", distanceId: D10 },
  { id: "cat-gen-65", name: "GENERAL 6.5K", minAge: 0, maxAge: 99, gender: "MIXTO", distanceId: D65 },
];

// Solo bandas de edad (sin categorías amplias) — para casos «sin encaje»
const SOLO_BANDAS: CategoryLite[] = [
  { id: "cat-juv-m", name: "JUVENIL (15-18) M", minAge: 15, maxAge: 18, gender: "M", distanceId: null },
  { id: "cat-juv-f", name: "JUVENIL (15-18) F", minAge: 15, maxAge: 18, gender: "F", distanceId: null },
  { id: "cat-libre-m", name: "LIBRE (19-29) M", minAge: 19, maxAge: 29, gender: "M", distanceId: null },
];

// ────────────────────────────────────────────────────────────────
// 1 · GÉNERO REAL SIEMPRE — caso Villamizar (#276): 13 años, Masculino,
//     modalidad 6.5k, columna Categoría del archivo «JUVENIL (15-18) F»
// ────────────────────────────────────────────────────────────────
{
  console.log("\n[1] resolverCategoria — el texto del archivo JAMÁS cruza género ni edad");
  const edad13 = calcularEdad("2013-12-12", { eventDate: "2026-02-08", ageCalcMode: "calendar_year" });
  check("edad Villamizar (nac. 12/12/2013, evento 2026) = 13", edad13 === 13, `→ ${edad13}`);

  // a) Con SU modalidad (6.5K → pestaña dist-65k): el texto cruzado se descarta
  const a = resolverCategoria({
    categories: SANSEBASTIAN,
    age: 13,
    gender: "M",
    distanceId: D65,
    specialText: "JUVENIL (15-18) F",
  });
  check("a) NO cae en JUVENIL (15-18) F", a.categoryId !== "cat-juv-10-f", a.categoryName);
  check("a) categoryName NO es el texto cruzado del archivo", a.categoryName !== "JUVENIL (15-18) F", a.categoryName);
  check("a) cae en la categoría de SU pestaña 6.5K (GENERAL 6.5K)", a.categoryId === "cat-gen-65", a.categoryName);
  check("a) modo por edad", a.mode === "edad", a.mode);
  check("a) motivo de descarte cita el texto y el género", (a.specialRechazadaMotivo || "").includes("JUVENIL (15-18) F") && (a.specialRechazadaMotivo || "").includes("género"), a.specialRechazadaMotivo || "");
  check("a) detalle explica el descarte", a.detalle.includes("no corresponde al género real"), a.detalle);

  // b) Sin modalidad en el archivo (filas #275, #491–#493): igual de protegido
  const b = resolverCategoria({
    categories: SANSEBASTIAN,
    age: 13,
    gender: "M",
    distanceId: null,
    specialText: "JUVENIL (15-18) F",
  });
  check("b) sin modalidad: tampoco cae en JUVENIL F ni en 10K", b.categoryId !== "cat-juv-10-f", b.categoryName);

  // c) El texto es válido cuando el género SÍ corresponde (F, 16 años)
  const c = resolverCategoria({
    categories: SANSEBASTIAN,
    age: 16,
    gender: "F",
    distanceId: D10,
    specialText: "JUVENIL (15-18) F",
  });
  check("c) texto compatible (F 16) se respeta como especial", c.categoryId === "cat-juv-10-f" && c.mode === "especial", `${c.categoryName} / ${c.mode}`);

  // d) Rango incompatible con la edad: «LIBRE (19-29) M» para 13 años
  const d = resolverCategoria({
    categories: SOLO_BANDAS,
    age: 13,
    gender: "M",
    distanceId: null,
    specialText: "LIBRE (19-29) M",
  });
  check("d) descartada por EDAD incompatible", (d.specialRechazadaMotivo || "").includes("19–29") && (d.specialRechazadaMotivo || "").includes("edad"), d.specialRechazadaMotivo || "");
  check("d) sin encaje de edad → sin categoría (no cruza a otra banda)", d.categoryId === null && d.categoryName === "", `${d.categoryId} / ${d.categoryName}`);

  const d2 = resolverCategoria({
    categories: SOLO_BANDAS,
    age: 20,
    gender: "M",
    distanceId: null,
    specialText: "LIBRE (19-29) M",
  });
  check("d2) «LIBRE (19-29) M» compatible (20 M) se respeta", d2.categoryId === "cat-libre-m" && d2.mode === "especial", d2.categoryName);

  // e) ÉLITE con banda amplia (12-99): sigue igual aunque la edad no sea típica
  const e = resolverCategoria({
    categories: SANSEBASTIAN,
    age: 45,
    gender: "M",
    distanceId: D21,
    specialText: "ÉLITE M",
  });
  check("e) ÉLITE M (rango amplio) se respeta como especial", e.categoryId === "cat-elite-21" && e.mode === "especial", `${e.categoryName} / ${e.mode}`);

  // f) Regresión Divina Pastora: «15 - 99 SILLA» (amplia) con edad fuera de bandas
  const f = resolverCategoria({
    categories: [
      { id: "cat-silla", name: "15 - 99 SILLA", minAge: 15, maxAge: 99, gender: "MIXTO", distanceId: null },
    ],
    age: 10,
    gender: "F",
    distanceId: null,
    specialText: "15 - 99 SILLA",
  });
  check("f) «15 - 99 SILLA» (amplia) sigue aceptándose con edad 10", f.categoryId === "cat-silla" && f.mode === "especial", `${f.categoryName} / ${f.mode}`);

  // g) Atleta SIN género en el archivo: el texto compatible sigue mandando
  const g = resolverCategoria({
    categories: SOLO_BANDAS,
    age: 16,
    gender: "",
    distanceId: null,
    specialText: "JUVENIL (15-18) F",
  });
  check("g) sin género en la fila: texto compatible se respeta (comportamiento histórico)", g.categoryId === "cat-juv-f", g.categoryName);

  // h) Por edad y género SIN texto del archivo: 20 M → LIBRE M (jamás LIBRE F)
  const h = resolverCategoria({ categories: SOLO_BANDAS, age: 20, gender: "M", distanceId: null });
  check("h) edad+género puro: 20 M → LIBRE (19-29) M", h.categoryId === "cat-libre-m", h.categoryName);
}

// ────────────────────────────────────────────────────────────────
// 2 · AUDITORÍA PREVIA — verificarRangoDorsal (rango_match por fila)
// ────────────────────────────────────────────────────────────────
{
  console.log("\n[2] verificarRangoDorsal — el dorsal previsto cae en el tramo de SU categoría");
  const bloque65 = { bibStart: 1179, bibEnd: 1400 };

  const enRango = verificarRangoDorsal(bloque65, 1250);
  check("2a) dorsal 1250 dentro de 1179–1400 → true", enRango.match === true && enRango.nota === null);

  const fuera = verificarRangoDorsal(bloque65, 276);
  check(
    "2b) dorsal 276 fuera de 1179–1400 → false + motivo",
    fuera.match === false &&
      (fuera.nota || "").includes("276") &&
      (fuera.nota || "").includes("1179–1400"),
    fuera.nota || ""
  );

  check("2c) categoría sin tramo (bibStart null) → sin veredicto", verificarRangoDorsal({ bibStart: null, bibEnd: null }, 5).match === null);
  check("2d) categoría null → sin veredicto", verificarRangoDorsal(null, 5).match === null);
  check("2e) dorsal null («auto») → sin veredicto", verificarRangoDorsal(bloque65, null).match === null);
  check("2f) tramo inválido (end < start) → sin veredicto", verificarRangoDorsal({ bibStart: 500, bibEnd: 100 }, 200).match === null);
}

// ────────────────────────────────────────────────────────────────
// 3 · PARSEO — sexo_csv y modalidad_csv conservan el TEXTO ORIGINAL
// ────────────────────────────────────────────────────────────────
{
  console.log("\n[3] parseAndValidateFile — fila estilo Gravity Forms (sexo/modalidad/categoría)");
  const csv = [
    "Cédula;Nombre;Apellido;Correo;Género;Fecha de nacimiento;Modalidad;Categoría",
    "35208218;Ángel Esteban;Villamizar Rivera;familia@test.com;Masculino;12/12/2013;6.5k;JUVENIL (15-18) F",
    "35208219;María;Pérez;;Femenino;05/03/1990;10K;",
  ].join("\n");

  const out = await parseAndValidateFile({
    filename: "san-sebastian.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv, "utf8"),
    eventId: "local",
    existingDedupKeys: new Set(),
    takenBibs: new Set(),
    distanceLabels: ["21K", "10K", "6.5K"],
  });

  const r1 = out.results[0];
  check("3a) fila 1 ok (6.5k casa con la pestaña 6.5K)", r1.status === "ok" && r1.data.distanceLabel === "6.5K", `${r1.status} / ${r1.data.distanceLabel}`);
  check("3b) sexo normalizado M", r1.data.gender === "M", r1.data.gender);
  check("3c) sexo_csv conserva «Masculino» del archivo", r1.data.genderRaw === "Masculino", r1.data.genderRaw);
  check("3d) modalidad_csv conserva «6.5k» del archivo", r1.data.distanceLabelRaw === "6.5k", r1.data.distanceLabelRaw);
  check("3e) nacimiento normalizada 2013-12-12", r1.data.dateOfBirth === "2013-12-12", r1.data.dateOfBirth);

  const r2 = out.results[1];
  check("3f) fila sin correo → sin bloqueo (correo vacío permitido)", r2.status === "ok", r2.message);
  check("3g) «10K» del archivo casa con la pestaña 10K", r2.data.distanceLabel === "10K" && r2.data.distanceLabelRaw === "10K", `${r2.data.distanceLabel}/${r2.data.distanceLabelRaw}`);
}

// ────────────────────────────────────────────────────────────────
// 4 · CORREO DE IMPORTACIÓN MASIVA COMPLETO (igual que el flujo web/app)
// ────────────────────────────────────────────────────────────────
{
  console.log("\n[4] plantilla de confirmación masiva COMPLETA");

  const base = {
    firstName: "Ángel Esteban",
    lastName: "Villamizar Rivera",
    email: "familia@test.com",
    eventTitle: "MEDIA MARATÓN INTERNACIONAL DE SAN SEBASTIÁN",
    eventDate: "2026-02-08",
    eventLocation: "San Sebastián de los Reyes",
    eventDistance: "6.5K",
    categoryName: "GENERAL 6.5K",
    bibNumber: 1179,
    shirtSize: "M",
    eventSlug: "media maraton de-san sebastian",
    bibBoxLabel: "Caja 12: 1100–1199",
    waiverUrl: `${SITE}/api/events/media%20maraton%20de-san%20sebastian/liberacion/pdf?reg=reg123&t=tok`,
    reglamentoUrl: `${SITE}/api/events/media%20maraton%20de-san%20sebastian/reglamento/pdf`,
    siteUrl: SITE,
  };

  const running = generateImportNotificationHTML({ ...base, eventSportType: "running" });
  check("4a) running: guía del chip (empeine/trenzas) presente", running.includes("vertical sobre el empeine del zapato") && running.includes(`${SITE}/chip-guia.jpg`));
  check("4b) running: SIN sección ciclística (sin manubrio ni $50)", !running.includes("chip-guia-mtb.jpg") && !running.includes("$50.00 USD"));
  check("4c) nota «El dia del evento» con la caja de retiro", running.includes("El dia del evento:") && running.includes("Caja de retiro del kit: Caja 12: 1100–1199"));
  check("4d) LIBERACIÓN DE RESPONSABILIDAD (PDF) con el enlace pre-rellenado", running.includes("Descargar Liberación de Responsabilidad (PDF)") && running.includes("/liberacion/pdf?reg=reg123"));
  check("4e) REGLAMENTO (PDF) con el enlace del evento", running.includes("Descargar Reglamento (PDF)") && running.includes("/reglamento/pdf"));
  check("4f) UNA sola modalidad en el correo (6.5K, no la lista del evento)", running.includes(">6.5K<") && !running.includes("6K, 10K, 21K"));
  check("4g) dorsal destacado #1179", running.includes("#1179"));

  const ciclismo = generateImportNotificationHTML({ ...base, eventSportType: "cycling" });
  check("4h) ciclismo: guía MTB intacta (manubrio + $50)", ciclismo.includes("chip-guia-mtb.jpg") && ciclismo.includes("$50.00 USD"));
  check("4i) ciclismo: TAMBIÉN lleva documentos + caja", ciclismo.includes("Descargar Reglamento (PDF)") && ciclismo.includes("Caja de retiro del kit"));

  const sinDocs = generateImportNotificationHTML({ ...base, eventSportType: "running", waiverUrl: null, reglamentoUrl: null, bibBoxLabel: null });
  check("4j) sin documentos/caja: plantilla no se rompe y omite los bloques", !sinDocs.includes("Descargar Reglamento (PDF)") && !sinDocs.includes("Caja de retiro del kit:"));

  // Regresión — UN CORREO = UNA INSCRIPCIÓN (el respaldo del evento solo si es única)
  check("4k) «6K, 10K, 21K» como Event.distance → null (no suma modalidades)", distanciaUnicaDeEvento("6K, 10K, 21K") === null);
  check("4l) «10K» como Event.distance única → se usa", distanciaUnicaDeEvento("10K") === "10K");
}

// ────────────────────────────────────────────────────────────────
// 5 · HORA DE VENEZUELA — etiqueta REVERTIDO en America/Caracas (UTC-4)
// ────────────────────────────────────────────────────────────────
{
  console.log("\n[5] desfase horario REVERTIDO — formato America/Caracas explícito");
  // 01:30 UTC = 21:30 del día anterior en Venezuela (UTC-4). Antes el server
  // imprimía «01:30» (UTC) como si fuera hora local → desfase de 4 h.
  const utc = new Date("2026-12-24T01:30:00Z");
  const ve = utc.toLocaleString("es-VE", { timeZone: "America/Caracas" });
  check("5a) 01:30 UTC → 21:30 del 23/12 en Venezuela", ve.includes("9:30") && ve.includes("23/12/2026"), ve);
  check("5b) es PM (21:30 = 9:30 p. m.)", /p\.?\s?m/i.test(ve), ve);
  const utc2 = new Date("2026-12-24T14:00:00Z");
  const ve2 = utc2.toLocaleString("es-VE", { timeZone: "America/Caracas" });
  check("5c) 14:00 UTC → 10:00 a. m. del mismo día", ve2.includes("10:00") && ve2.includes("24/12/2026") && /a\.?\s?m/i.test(ve2), ve2);
}

async function main() {
  console.log("\n=== IMPORTADOR — AUDITORÍA PREVIA / GÉNERO REAL / CORREOS COMPLETOS ===");
  // Los bloques async (parseAndValidateFile) se ejecutan al importar el módulo;
  // main solo imprime el resumen.
  if (failures > 0) {
    console.log(`\nFALLARON ${failures} — test_importador_auditoria`);
    process.exit(1);
  } else {
    console.log("\nTODOS OK — test_importador_auditoria");
  }
}

main();
