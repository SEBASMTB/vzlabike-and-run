/**
 * Test unitario — EDADES Y CATEGORÍAS 100% DINÁMICAS (enlazadas al panel)
 * (vzlabikeandrun.com)
 *
 * El formulario y el servidor ya NO dependen de valores quemados: el piso y
 * techo de edad salen de las CATEGORÍAS que el organizador configura en el
 * panel administrativo (minAge/maxAge/género por fila), y las alternativas
 * especiales (Recreativo / 100 kg / E-bike / Organismos de Seguridad) se
 * cruzan con la edad y el sexo del participante según SU fila del panel.
 *
 * Cubre:
 *   1. edadTexto — singular correcto («1 año», nunca «1 años»).
 *   2. rangoEdadDesdeCategorias — piso/techo dinámico desde filas reales
 *      (carrera infantil 4+, carrera 15+, sin categorías → sin rango).
 *   3. validarReglaAlternativaMTB GOBERNADA POR LA FILA del panel:
 *      rango de edad y género de la fila manda; fallback histórico solo si
 *      la fila no trae rango/género (compatibilidad con lo existente).
 *   4. notaAlternativaMTB dinámica («Desde N años · Varones/Damas»).
 *   5. filtrarAlternativasMTB con el pool de un evento configurable.
 */
import {
  edadTexto,
  filtrarAlternativasMTB,
  notaAlternativaMTB,
  rangoEdadDesdeCategorias,
  tipoCategoriaEspecialMTB,
  validarReglaAlternativaMTB,
  type FilaCategoriaBasica,
} from "../src/lib/categories";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(
    (cond ? "  OK  " : "  FAIL") + " " + name + (detail && !cond ? ` — ${detail}` : "")
  );
  if (!cond) failures++;
}
function eq(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  check(name, ok, `got=${JSON.stringify(got)} want=${JSON.stringify(want)}`);
}

console.log("═══ 1. edadTexto — singular «1 año», nunca «1 años» ═══");
eq("edadTexto(1) = «1 año»", edadTexto(1), "1 año");
eq("edadTexto(0) = «0 años»", edadTexto(0), "0 años");
eq("edadTexto(4) = «4 años»", edadTexto(4), "4 años");
eq("edadTexto(25) = «25 años»", edadTexto(25), "25 años");
eq("edadTexto(100) = «100 años»", edadTexto(100), "100 años");
eq("edadTexto(null) = «—»", edadTexto(null), "—");
eq("edadTexto(undefined) = «—»", edadTexto(undefined), "—");
eq("edadTexto(NaN) = «—»", edadTexto(NaN), "—");

console.log("═══ 2. rangoEdadDesdeCategorias — piso/techo dinámico del panel ═══");
// Carrera infantil 4-12 (el organizador la crea HOY desde el panel)
const infantil = [
  { minAge: 4, maxAge: 12 },
];
eq("infantil 4-12 → piso 4, techo 12", rangoEdadDesdeCategorias(infantil), { minAge: 4, maxAge: 12, hasCats: true });
// Carrera 15+ (categoría más joven empieza en 15)
const quince = [
  { minAge: 15, maxAge: 29 },
  { minAge: 30, maxAge: 39 },
  { minAge: 40, maxAge: 999 },
];
eq("15+ → piso 15, techo abierto", rangoEdadDesdeCategorias(quince), { minAge: 15, maxAge: 999, hasCats: true });
// Piso 1: carrera que acepta desde 1 año
eq("piso 1 (bebés 1-3)", rangoEdadDesdeCategorias([{ minAge: 1, maxAge: 3 }]), { minAge: 1, maxAge: 3, hasCats: true });
// maxAge 0 / ≥100 = abierta
eq("maxAge 0 → abierta", rangoEdadDesdeCategorias([{ minAge: 18, maxAge: 0 }]), { minAge: 18, maxAge: 999, hasCats: true });
eq("maxAge 100 → abierta", rangoEdadDesdeCategorias([{ minAge: 18, maxAge: 100 }]), { minAge: 18, maxAge: 999, hasCats: true });
// Sin categorías → sin rango (el llamador decide el fallback legado)
eq("sin filas → hasCats false", rangoEdadDesdeCategorias([]), { minAge: 0, maxAge: 999, hasCats: false });
eq("filas inválidas → hasCats false", rangoEdadDesdeCategorias([{ minAge: NaN, maxAge: 10 } as never]), { minAge: 0, maxAge: 999, hasCats: false });
// La Ruta real (mixta con especiales): piso 15, techo abierto
const ruta = [
  { minAge: 15, maxAge: 18 },
  { minAge: 19, maxAge: 29 },
  { minAge: 30, maxAge: 39 },
  { minAge: 40, maxAge: 49 },
  { minAge: 50, maxAge: 59 },
  { minAge: 60, maxAge: 999 },
  { minAge: 15, maxAge: 29 },
  { minAge: 30, maxAge: 39 },
  { minAge: 40, maxAge: 999 },
  { minAge: 25, maxAge: 999 },
  { minAge: 15, maxAge: 999 },
  { minAge: 15, maxAge: 999 },
  { minAge: 18, maxAge: 999 },
];
eq("La Ruta → piso 15, techo abierto", rangoEdadDesdeCategorias(ruta), { minAge: 15, maxAge: 999, hasCats: true });

console.log("═══ 3. validarReglaAlternativaMTB — la FILA del panel manda ═══");

// ── GÉNERO: la fila manda cuando trae M/F ──
// El organizador crea «E-Bike Femenino» (gender F): ahora SÍ sale para damas
eq("fila E-Bike F + dama 20 → ok (fila manda)", validarReglaAlternativaMTB("ebike", 20, "F", "F", 15, 999), { ok: true });
check(
  "fila E-Bike F + varón 20 → rechaza «solo para femenino»",
  !validarReglaAlternativaMTB("ebike", 20, "M", "F", 15, 999).ok &&
    (validarReglaAlternativaMTB("ebike", 20, "M", "F", 15, 999).error || "").includes("femenino")
);
// Fila histórica E-Bike M (La Ruta): dama rechazada y el motivo menciona «masculino»
check(
  "fila E-Bike M + dama 28 → rechaza «masculino»",
  !validarReglaAlternativaMTB("ebike", 28, "F", "M", 15, 999).ok &&
    (validarReglaAlternativaMTB("ebike", 28, "F", "M", 15, 999).error || "").includes("masculino")
);
// Fila mixta («»/MIXTO) → fallback histórico: E-bike/100 kg/Recreativo solo M
// Fila abierta del panel («»/MIXTO = el organizador la creó abierta): cualquier género
check("fila mixta E-Bike + dama → ok (fila abierta del panel)", validarReglaAlternativaMTB("ebike", 28, "F", "", 15, 999).ok);
check("fila «MIXTO» E-Bike + dama → ok (fila abierta del panel)", validarReglaAlternativaMTB("ebike", 28, "F", "MIXTO", 15, 999).ok);
// La variante histórica SIN fila (undefined) conserva el fallback: E-bike solo M
check("sin fila: E-Bike + dama → rechaza (fallback histórico)", !validarReglaAlternativaMTB("ebike", 28, "F", undefined, 15, 999).ok);
eq("fila mixta Seguridad + dama → ok", validarReglaAlternativaMTB("seguridad", 28, "F", "", 18, 999), { ok: true });
eq("fila mixta Seguridad + varón → ok", validarReglaAlternativaMTB("seguridad", 30, "M", "", 18, 999), { ok: true });

// ── EDAD: el RANGO de la fila manda cuando trae uno explícito ──
// Organismos de Seguridad del Estado (Libre) — minAge 18 en el panel:
check("fila Seguridad 18+ + edad 17 → rechaza «desde 18 años»", !validarReglaAlternativaMTB("seguridad", 17, "M", "", 18, 999).ok && (validarReglaAlternativaMTB("seguridad", 17, "M", "", 18, 999).error || "").includes("18 años"));
eq("fila Seguridad 18+ + edad 18 → ok", validarReglaAlternativaMTB("seguridad", 18, "M", "", 18, 999), { ok: true });
// 100 Kilos M 15+ (fila real): un 13 años ya no entra, un 15 sí
check("fila 100 kg 15+ + edad 13 → rechaza", !validarReglaAlternativaMTB("cien_kg", 13, "M", "M", 15, 999).ok);
eq("fila 100 kg 15+ + edad 15 → ok", validarReglaAlternativaMTB("cien_kg", 15, "M", "M", 15, 999), { ok: true });
// E-Bike M 15+ (fila real)
eq("fila E-Bike 15+ + edad 15 → ok", validarReglaAlternativaMTB("ebike", 15, "M", "M", 15, 999), { ok: true });
check("fila E-Bike 15+ + edad 12 → rechaza", !validarReglaAlternativaMTB("ebike", 12, "M", "M", 15, 999).ok);
// Techo de la fila también manda (carrera con tope configurado)
check("fila Recreativa hasta 59 + edad 60 → rechaza", !validarReglaAlternativaMTB("recreativo", 60, "M", "M", 25, 59).ok);
eq("fila Recreativa hasta 59 + edad 59 → ok", validarReglaAlternativaMTB("recreativo", 59, "M", "M", 25, 59), { ok: true });

// ── FALLBACK histórico cuando la fila NO trae rango (compatibilidad) ──
// Recreativo sin rango explícito: la regla histórica del evento (25+) aplica
check("fila Recreativa sin rango + edad 24 → rechaza (fallback 25)", !validarReglaAlternativaMTB("recreativo", 24, "M", "M", 0, 999).ok && (validarReglaAlternativaMTB("recreativo", 24, "M", "M", 0, 999).error || "").includes("25"));
eq("fila Recreativa sin rango + edad 25 → ok (fallback 25)", validarReglaAlternativaMTB("recreativo", 25, "M", "M", 0, 999), { ok: true });
// Sin fila (llamadas legacy de las versiones anteriores): idéntico a antes
eq("legacy sin fila: Recreativo M 30 → ok", validarReglaAlternativaMTB("recreativo", 30, "M"), { ok: true });
check("legacy sin fila: Recreativo M 24 → rechaza con «25»", !validarReglaAlternativaMTB("recreativo", 24, "M").ok && (validarReglaAlternativaMTB("recreativo", 24, "M").error || "").includes("25"));
check("legacy sin fila: Recreativo F 30 → rechaza «masculino»", !validarReglaAlternativaMTB("recreativo", 30, "F").ok && (validarReglaAlternativaMTB("recreativo", 30, "F").error || "").includes("masculino"));
eq("legacy sin fila: E-bike M 16 → ok", validarReglaAlternativaMTB("ebike", 16, "M"), { ok: true });
check("legacy sin fila: E-bike F 30 → rechaza «masculino»", !validarReglaAlternativaMTB("ebike", 30, "F").ok && (validarReglaAlternativaMTB("ebike", 30, "F").error || "").includes("masculino"));
eq("legacy sin fila: Seguridad M 30 → ok", validarReglaAlternativaMTB("seguridad", 30, "M"), { ok: true });
eq("legacy sin fila: Seguridad F 45 → ok", validarReglaAlternativaMTB("seguridad", 45, "F"), { ok: true });
// Mensaje del piso dinámico con SINGULAR: fila con minAge 1
check(
  "fila con piso 1 → mensaje «desde 1 año» (singular)",
  (validarReglaAlternativaMTB("recreativo", 0, "M", "M", 1, 999).error || "").includes("1 año") &&
    !(validarReglaAlternativaMTB("recreativo", 0, "M", "M", 1, 999).error || "").includes("1 años")
);

console.log("═══ 4. notaAlternativaMTB — notas dinámicas desde la fila ═══");
check("nota Recreativa fila M 25 → «Desde 25 años · Varones»", notaAlternativaMTB("recreativo", 25, 999, "M").includes("Desde 25 años") && notaAlternativaMTB("recreativo", 25, 999, "M").includes("Varones"));
check("nota E-Bike fila M 15 → «Desde 15 años · Varones»", notaAlternativaMTB("ebike", 15, 999, "M").includes("Desde 15 años"));
check("nota Seguridad fila mixta 18 → «Desde 18 años» + personal", notaAlternativaMTB("seguridad", 18, 999, "").includes("Desde 18 años") && notaAlternativaMTB("seguridad", 18, 999, "").includes("seguridad"));
check("nota fila F → «Damas»", notaAlternativaMTB("seguridad", 18, 999, "F").includes("Damas"));
check("nota SIN fila (fallback histórico) menciona 25", notaAlternativaMTB("recreativo").includes("25"));
check("nota SIN fila E-bike menciona masculino", notaAlternativaMTB("ebike").includes("masculino"));
check(
  "nota con piso 1 → «Desde 1 año» (singular)",
  notaAlternativaMTB("recreativo", 1, 999, "M").includes("Desde 1 año") &&
    !notaAlternativaMTB("recreativo", 1, 999, "M").includes("1 años")
);

console.log("═══ 5. filtrarAlternativasMTB — pool configurable del panel ═══");
// Pool de una carrera con alternativas con rangos del organizador:
const pool: FilaCategoriaBasica[] = [
  { id: "a-juv", name: "Juvenil (15-18)", gender: "", minAge: 15, maxAge: 18 },
  { id: "a-lib", name: "Libre (19-59)", gender: "", minAge: 19, maxAge: 59 },
  { id: "a-mas", name: "Máster (60+)", gender: "", minAge: 60, maxAge: 999 },
  { id: "x-rec", name: "Recreativa (25-59)", gender: "", minAge: 25, maxAge: 59 },
  { id: "x-ebk", name: "E-Bike (Libre)", gender: "M", minAge: 15, maxAge: 999 },
  { id: "x-seg", name: "Organismos de Seguridad (18+)", gender: "", minAge: 18, maxAge: 999 },
  { id: "x-dup", name: "Dupla Familiar", gender: "", minAge: 8, maxAge: 999, modality: "DUPLA" },
];
// Varón 30: Recreativa (25-59) + E-Bike (M) + Seguridad (18+); sin Máster (no especial)
eq("varón 30 → [rec, ebk, seg]", filtrarAlternativasMTB(pool, 30, "M").map((r) => r.id), ["x-rec", "x-ebk", "x-seg"]);
// Varón 24: sin Recreativa (25+); Seguridad sí (18+)
eq("varón 24 → [ebk, seg]", filtrarAlternativasMTB(pool, 24, "M").map((r) => r.id), ["x-ebk", "x-seg"]);
// Dama 28: Recreativa (mixta) + Seguridad; SIN E-Bike (fila M)
eq("dama 28 → [rec, seg]", filtrarAlternativasMTB(pool, 28, "F").map((r) => r.id), ["x-rec", "x-seg"]);
// Varón 61: fuera de Recreativa (tope 59 de la fila); E-Bike y Seguridad sí
eq("varón 61 → [ebk, seg]", filtrarAlternativasMTB(pool, 61, "M").map((r) => r.id), ["x-ebk", "x-seg"]);
// Niño 12: nada disponible (todas las especiales piden 15+/18+/25+)
eq("niño 12 → [] (nada, como configura el panel)", filtrarAlternativasMTB(pool, 12, "M"), []);
// Dupla jamás sale como alternativa
check("dupla excluida siempre", !filtrarAlternativasMTB(pool, 30, "M").some((r) => r.id === "x-dup"));

// La detección por nombre sigue intacta (data-driven)
eq("«Organismos de Seguridad (18+)» → seguridad", tipoCategoriaEspecialMTB("Organismos de Seguridad (18+)"), "seguridad");
eq("«Recreativa (25-59)» → recreativo", tipoCategoriaEspecialMTB("Recreativa (25-59)"), "recreativo");

console.log("");
if (failures > 0) {
  console.log(`✗ ${failures} fallos`);
  process.exit(1);
} else {
  console.log("✓ TODO OK — edades y categorías 100% dinámicas verificadas");
}
