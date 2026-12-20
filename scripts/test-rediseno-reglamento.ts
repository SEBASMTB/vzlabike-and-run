/**
 * Test unitario del rediseño del PDF de reglamento:
 * - buildFichaCategoriasPdf con datos REALES del gemelo (Divina Pastora /
 *   San Sebastián): chips compactos, fusión SILLA M/F, limpieza «(copia)»,
 *   bloques especiales.
 * - Artículo 12 Monitor Live en el documento generado.
 * - buildEventFichaText (texto compacto) vs buildEventFichaTextPdf (marcador).
 * Ejecutar: npx tsx scripts/test-rediseno-reglamento.ts
 */
import {
  buildFichaCategoriasPdf,
  buildEventFichaText,
  buildEventFichaTextPdf,
  limpiarEtiquetaDocumento,
  type EventFicha,
} from "../src/lib/event-ficha";
import { generateReglamentoDocument } from "../src/lib/reglamento";
import { composeReglamentoEvento } from "../src/lib/reglamento-documento";

let fails = 0;
function check(name: string, cond: boolean, detail: unknown = "") {
  console.log((cond ? "  OK  " : "  FAIL") + `  ${name}` + (cond ? "" : ` — ${JSON.stringify(detail)}`));
  if (!cond) fails++;
}

// ── Gemelo EXACTO de la Divina Pastora (24 categorías reales de producción) ──
const dp: EventFicha = {
  mainDistance: "10K",
  maxParticipants: null,
  distances: [
    { label: "CARRERA 10K", modalidad: "Carrera", km: 10, isRecreativa: false, cupo: 500 },
    { label: "CAMINATA 5K", modalidad: "", km: 5, isRecreativa: true, cupo: 300 },
  ],
  categories: [],
  cronograma: [
    { hora: "07:00 AM", titulo: "Salida 10K", detalle: "" },
    { hora: "09:30 AM", titulo: "Cierre de meta", detalle: "Tiempo limite 2:30" },
  ],
  registrationOpensAt: new Date("2026-01-01T12:00:00Z"),
  registrationClosesAt: new Date("2026-02-01T12:00:00Z"),
};
const d10 = "d10", d5k = "d5k";
const dpCats: Array<[string, string, number, number, boolean, string]> = [
  ["15-18 M ", "M", 15, 18, false, d10],
  ["15-18 F", "F", 15, 18, false, d10],
  ["19-29 M", "M", 19, 29, false, d10],
  ["19-29 F", "F", 19, 29, false, d10],
  ["30-34 M", "M", 30, 34, false, d10],
  ["30-34 F", "F", 30, 34, false, d10],
  ["35-39 M", "M", 35, 39, false, d10],
  ["35-39 F", "F", 35, 39, false, d10],
  ["40-44 M", "M", 40, 44, false, d10],
  ["40-44 F", "F", 40, 44, false, d10],
  ["45-49 M", "M", 45, 49, false, d10],
  ["45-49 F", "F", 45, 49, false, d10],
  ["50-54 M", "M", 50, 54, false, d10],
  ["50-54 F", "F", 50, 54, false, d10],
  ["55-59 M", "M", 55, 59, false, d10],
  ["55-59 F", "F", 55, 59, false, d10],
  ["60-64M", "M", 60, 64, false, d10],
  ["60-64 F", "F", 60, 64, false, d10],
  ["65+ M", "M", 65, 99, false, d10],
  ["65+ F", "F", 65, 99, false, d10],
  ["15 - 99 SILLA", "M", 15, 99, false, d10], // legacy: SIN flag, por nombre
  ["15 - 99 SILLA ", "F", 15, 99, false, d10], // legacy F con espacio final
  ["15 - 99 CAMINATA", "M", 15, 99, false, d10],
  ["15 - 99 CAMINATA (copia)", "F", 15, 99, false, d10], // typo real de producción
];
dp.categories = dpCats.map(([name, gender, minAge, maxAge, isDiscapacidad, distanceId], i) => ({
  distanceLabel: distanceId === d10 ? "CARRERA 10K" : "CAMINATA 5K",
  name,
  gender,
  minAge,
  maxAge,
  modality: "INDIVIDUAL",
  isDiscapacidad,
}));

console.log("1) Limpieza de etiquetas");
check("«X (copia)» eliminado", limpiarEtiquetaDocumento("15 - 99 CAMINATA (copia)") === "15 - 99 CAMINATA", limpiarEtiquetaDocumento("15 - 99 CAMINATA (copia)"));
check("espacio final recortado", limpiarEtiquetaDocumento("15 - 99 SILLA ") === "15 - 99 SILLA", limpiarEtiquetaDocumento("15 - 99 SILLA "));
check("doble espacio colapsado", limpiarEtiquetaDocumento("JUVENIL  (15-18) F") === "JUVENIL (15-18) F", limpiarEtiquetaDocumento("JUVENIL  (15-18) F"));
check("(Copia) con mayúscula también", limpiarEtiquetaDocumento("CARRERA 10K (Copia)") === "CARRERA 10K", limpiarEtiquetaDocumento("CARRERA 10K (Copia)"));

console.log("2) Cuadrículas Divina Pastora");
const doc = buildFichaCategoriasPdf(dp)!;
check("doc no nulo", !!doc);
const card10 = doc!.cards.find((c) => c.titulo === "CARRERA 10K");
check("card CARRERA 10K existe", !!card10, doc!.cards.map((c) => c.titulo));
check("sin card CAMINATA 5K (su categoría es especial)", !doc!.cards.some((c) => c.titulo === "CAMINATA 5K"), doc!.cards.map((c) => c.titulo));
check("masculino 10 chips", card10!.masculino.length === 10, card10!.masculino);
check("femenino 10 chips", card10!.femenino.length === 10, card10!.femenino);
check("chip sin espacio final ni género: «15-18»", card10!.masculino[0] === "15-18", card10!.masculino[0]);
check("«60-64M» sin espacio → «60-64»", card10!.masculino.includes("60-64"), card10!.masculino);
check("«65+ M» → «65+»", card10!.masculino.includes("65+"), card10!.masculino);
check("SILLA y CAMINATA fuera de la tarjeta (especiales)", !card10!.masculino.some((m) => /SILLA|CAMINATA/i.test(m)) && !card10!.femenino.some((m) => /SILLA|CAMINATA/i.test(m)), [card10!.masculino, card10!.femenino]);
check("bloque especiales con 2 filas", doc!.especiales.length === 2, doc!.especiales);
const silla = doc!.especiales.find((e) => /silla/i.test(e.nombre));
check("SILLA M/F fusionada: «Masculino y Femenino»", !!silla && silla.detalle.startsWith("Masculino y Femenino"), silla);
check("SILLA sin «(copia)» ni espacios raros", !!silla && silla.nombre === "15 - 99 SILLA", silla);
const caminata = doc!.especiales.find((e) => /caminata/i.test(e.nombre));
check("CAMINATA M/F + (copia) fusionada", !!caminata && caminata.nombre === "15 - 99 CAMINATA" && caminata.detalle.startsWith("Masculino y Femenino"), caminata);
check("especiales marcan Discapacidad", !!silla && silla.detalle.includes("Discapacidad"), silla);
check("especiales marcan Caminata", !!caminata && caminata.detalle.includes("Caminata"), caminata);

console.log("3) Gemelo San Sebastián (SILLA marcada con flag)");
const ss: EventFicha = {
  ...dp,
  distances: [{ label: "10K", modalidad: "Carrera", km: 10, isRecreativa: false, cupo: 600 }],
  categories: [
    { distanceLabel: "10K", name: "JUVENIL (15-18) M", gender: "M", minAge: 15, maxAge: 18, modality: "INDIVIDUAL", isDiscapacidad: false },
    { distanceLabel: "10K", name: "JUVENIL  (15-18) F", gender: "F", minAge: 15, maxAge: 18, modality: "INDIVIDUAL", isDiscapacidad: false },
    { distanceLabel: "10K", name: "LIBRE (19-39) M", gender: "M", minAge: 19, maxAge: 39, modality: "INDIVIDUAL", isDiscapacidad: false },
    { distanceLabel: "10K", name: "LIBRE (19-39) F", gender: "F", minAge: 19, maxAge: 39, modality: "INDIVIDUAL", isDiscapacidad: false },
    { distanceLabel: "10K", name: "MASTER D (55-99) M", gender: "M", minAge: 55, maxAge: 99, modality: "INDIVIDUAL", isDiscapacidad: false },
    { distanceLabel: "10K", name: "MASTER D (55-99) F", gender: "F", minAge: 55, maxAge: 99, modality: "INDIVIDUAL", isDiscapacidad: false },
    { distanceLabel: "10K", name: "SILLA DE RUEDAS M", gender: "M", minAge: 15, maxAge: 99, modality: "INDIVIDUAL", isDiscapacidad: true },
    { distanceLabel: "10K", name: "SILLA DE RUEDAS F", gender: "F", minAge: 15, maxAge: 99, modality: "INDIVIDUAL", isDiscapacidad: true },
  ],
};
const ssDoc = buildFichaCategoriasPdf(ss)!;
const ssCard = ssDoc.cards.find((c) => c.titulo === "10K")!;
check("SS chips con nombre y rango", ssCard.masculino.join("|") === "JUVENIL (15-18)|LIBRE (19-39)|MASTER D (55-99)", ssCard.masculino);
check("SS doble espacio limpiado", ssCard.femenino[0] === "JUVENIL (15-18)", ssCard.femenino);
check("SS especiales: 1 fila SILLA fusionada", ssDoc.especiales.length === 1 && ssDoc.especiales[0].nombre === "SILLA DE RUEDAS" && ssDoc.especiales[0].detalle.startsWith("Masculino y Femenino"), ssDoc.especiales);

console.log("4) Texto compacto (página/snapshot) vs marcador (PDF)");
const txt = buildEventFichaText(dp);
check("texto compacto con «- Masculino:»", txt.includes("- Masculino: 15-18 · 19-29"), txt.split("\n").slice(0, 8));
check("texto sin «(copia)»", !txt.includes("(copia)"), txt);
check("texto con bloque especiales", txt.includes("CATEGORÍAS ESPECIALES") && txt.includes("Masculino y Femenino"), txt);
const txtPdf = buildEventFichaTextPdf(dp);
check("PDF text usa marcador", txtPdf.includes("@@CATEGORIAS_PDF@@"), txtPdf);
check("PDF text SIN listado de categorías", !txtPdf.includes("- Masculino:"), txtPdf);
check("PDF text conserva distancias y cronograma", txtPdf.includes("DISTANCIAS Y MODALIDADES") && txtPdf.includes("CRONOGRAMA OFICIAL DEL EVENTO"), txtPdf);

console.log("5) Artículo 12 — Monitor Live / Pantalla LED + reclamos");
const full = generateReglamentoDocument({ title: "Evento Prueba", date: "2026-02-15", location: "Barquisimeto", organizer: "Venezuela Bike and Run", sportType: "running" }, "es", txt);
check("heading Art 12 con Monitor Live", full.includes("ARTÍCULO 12 — PREMIACIONES, RESULTADOS, MONITOR LIVE / PANTALLA LED Y FACULTADES DE LA ORGANIZACIÓN"), full.split("\n").filter((l) => l.startsWith("ARTÍCULO 12")));
check("preliminares + 20 minutos", full.includes("son PRELIMINARES") && full.includes("20 (veinte) minutos"), "");
check("reclamos por escrito + atleta afectado", full.includes("POR ESCRITO") && full.includes("únicamente puede presentarlo el atleta afectado"), "");
check("depósito 50 $ reembolsable solo si procede", full.includes("DEPÓSITO DE 50 $") && full.includes("se reembolsa SOLO si el reclamo procede") && full.includes("queda en poder de la Organización"), "");
check("artículos 1-11 intactos (verificación de headings)", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].every((n) => full.includes(`ARTÍCULO ${n} —`)), "");
check("cláusula de franelas intacta en Art 4", full.includes("es REFERENCIAL: NO garantiza la disponibilidad de la talla"), "");

console.log("6) Compositor completo (flujo real de la ruta del PDF)");
async function main() {
const comp = await composeReglamentoEvento({
  id: "no-existe", // ficha fallará → degradación elegante
  title: "Evento Degradado",
  date: "2026-02-15",
  location: "Caracas",
  organizer: "Venezuela Bike and Run",
  sportType: "running",
  rules: "Cláusula propia del organizador.",
});
check("degradación: textoPdf sin marcador si no hay ficha", !comp.textoPdf.includes("@@CATEGORIAS_PDF@@"), comp.textoPdf.slice(0, 200));
check("degradación: categoriasPdf null", comp.categoriasPdf === null, comp.categoriasPdf);
check("degradación: cláusulas propias al final", comp.textoPdf.includes("CLÁUSULAS PROPIAS DEL ORGANIZADOR") && comp.textoPdf.includes("Cláusula propia del organizador."), "");
}
main();

console.log("");
if (fails > 0) {
  console.log(`RESULTADO: ${fails} FALLOS`);
  process.exit(1);
}
console.log("RESULTADO: TODO OK — rediseño del reglamento PDF verificado");
