/**
 * Test unitario — CATEGORÍAS ALTERNATIVAS MTB/CICLISMO
 * (La Ruta de la Campaña Admirable · vzlabikeandrun.com)
 *
 * Reglas oficiales implementadas:
 *   MASCULINO (Caballeros): base por edad + alternativas
 *     · Recreativo: desde 25 años en adelante.
 *     · 100 kg: criterio de peso auto-declarado (solo varones).
 *     · E-bike: SOLO masculino.
 *     · Organismos de seguridad: personal de seguridad.
 *   FEMENINO (Damas): base por edad Sport 15-29 / Máster A 30-39 /
 *     Máster 40+ + alternativa Organismos de seguridad. SIN E-bike,
 *     SIN Recreativo, SIN 100 kg.
 *
 * Cubre: detección por NOMBRE de la fila (data-driven, acentos y variantes),
 * regla de negocio compartida cliente/servidor, filtro de alternativas del
 * pool de la pestaña y el emparejador legacy getMTBCategoryOptions
 * (E-bike ya no sale en femenino).
 */
import {
  filtrarAlternativasMTB,
  getMTBCategoryOptions,
  getCategoriesForSport,
  notaAlternativaMTB,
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

console.log("═══ 1. Detección por nombre (data-driven, tolerante) ═══");

// Recreativo — variantes
eq("«Recreativo Masculino (25+)» → recreativo", tipoCategoriaEspecialMTB("Recreativo Masculino (25+)"), "recreativo");
eq("«Recreativa» → recreativo", tipoCategoriaEspecialMTB("Recreativa"), "recreativo");
eq("«RECREATIVO» → recreativo", tipoCategoriaEspecialMTB("RECREATIVO"), "recreativo");
eq("«Recreativo 25+ años» → recreativo", tipoCategoriaEspecialMTB("Recreativo 25+ años"), "recreativo");

// 100 kg — variantes
eq("«100 kg» → cien_kg", tipoCategoriaEspecialMTB("100 kg"), "cien_kg");
eq("«100 Kilos Masculino (Libre)» → cien_kg", tipoCategoriaEspecialMTB("100 Kilos Masculino (Libre)"), "cien_kg");
eq("«100KG» → cien_kg", tipoCategoriaEspecialMTB("100KG"), "cien_kg");
eq("«100 KG Varones» → cien_kg", tipoCategoriaEspecialMTB("100 KG Varones"), "cien_kg");

// E-bike — variantes
eq("«E-Bike (Libre)» → ebike", tipoCategoriaEspecialMTB("E-Bike (Libre)"), "ebike");
eq("«E-bike» → ebike", tipoCategoriaEspecialMTB("E-bike"), "ebike");
eq("«EBIKE» → ebike", tipoCategoriaEspecialMTB("EBIKE"), "ebike");
eq("«E bike» → ebike", tipoCategoriaEspecialMTB("E bike"), "ebike");
eq("«Bicicleta Eléctrica» → ebike", tipoCategoriaEspecialMTB("Bicicleta Eléctrica"), "ebike");

// Organismos de seguridad — variantes
eq("«Organismos de Seguridad del Estado (Libre)» → seguridad", tipoCategoriaEspecialMTB("Organismos de Seguridad del Estado (Libre)"), "seguridad");
eq("«Organismo de Seguridad» → seguridad", tipoCategoriaEspecialMTB("Organismo de Seguridad"), "seguridad");
eq("«Policía» → seguridad", tipoCategoriaEspecialMTB("Policía"), "seguridad");
eq("«Guardia Nacional Bolivariana» → seguridad", tipoCategoriaEspecialMTB("Guardia Nacional Bolivariana"), "seguridad");
eq("«Bomberos» → seguridad", tipoCategoriaEspecialMTB("Bomberos"), "seguridad");

// NO especiales (categorías por edad y duplas)
eq("«Máster A Masculino (30-39)» → null", tipoCategoriaEspecialMTB("Máster A Masculino (30-39)"), null);
eq("«Sport Femenino (15-29)» → null", tipoCategoriaEspecialMTB("Sport Femenino (15-29)"), null);
eq("«Caballeros 30-39» → null", tipoCategoriaEspecialMTB("Caballeros 30-39"), null);
eq("«Damas Máster (40+)» → null", tipoCategoriaEspecialMTB("Damas Máster (40+)"), null);
eq("«Dupla Mixta (Libre)» → null", tipoCategoriaEspecialMTB("Dupla Mixta (Libre)"), null);
eq("«Élite Masculino (Libre)» → null", tipoCategoriaEspecialMTB("Élite Masculino (Libre)"), null);
eq("'' → null", tipoCategoriaEspecialMTB(""), null);

console.log("═══ 2. Regla de negocio compartida cliente/servidor ═══");

// Recreativo: M ≥ 25
eq("Recreativo M 30 → ok", validarReglaAlternativaMTB("recreativo", 30, "M"), { ok: true });
check("Recreativo M 24 → rechaza con motivo", !validarReglaAlternativaMTB("recreativo", 24, "M").ok && (validarReglaAlternativaMTB("recreativo", 24, "M").error || "").includes("25"));
check("Recreativo F 30 → rechaza (solo masculino)", !validarReglaAlternativaMTB("recreativo", 30, "F").ok && (validarReglaAlternativaMTB("recreativo", 30, "F").error || "").includes("masculino"));
check("Recreativo M 25 (justo el límite) → ok", validarReglaAlternativaMTB("recreativo", 25, "M").ok);

// 100 kg: solo M
eq("100 kg M 30 → ok", validarReglaAlternativaMTB("cien_kg", 30, "M"), { ok: true });
check("100 kg F 30 → rechaza", !validarReglaAlternativaMTB("cien_kg", 30, "F").ok);

// E-bike: SOLO masculino (regla clave del evento)
eq("E-bike M 30 → ok", validarReglaAlternativaMTB("ebike", 30, "M"), { ok: true });
eq("E-bike M 16 → ok (sin tope de edad)", validarReglaAlternativaMTB("ebike", 16, "M"), { ok: true });
check("E-bike F 30 → rechaza «solo está disponible en masculino»", !validarReglaAlternativaMTB("ebike", 30, "F").ok && (validarReglaAlternativaMTB("ebike", 30, "F").error || "").includes("masculino"));

// Seguridad: M y F, cualquier edad
eq("Seguridad M 30 → ok", validarReglaAlternativaMTB("seguridad", 30, "M"), { ok: true });
eq("Seguridad F 45 → ok", validarReglaAlternativaMTB("seguridad", 45, "F"), { ok: true });
eq("Seguridad F 18 → ok", validarReglaAlternativaMTB("seguridad", 18, "F"), { ok: true });

// Compatibilidad con el género de la FILA
check("Fila M + corredor F (seguridad) → rechaza género", !validarReglaAlternativaMTB("seguridad", 30, "F", "M").ok);
check("Fila F + corredor M (seguridad) → rechaza género", !validarReglaAlternativaMTB("seguridad", 30, "M", "F").ok);
eq("Fila mixta ('') + corredor M → ok", validarReglaAlternativaMTB("seguridad", 30, "M", ""), { ok: true });
// Género escrito completo («Masculino») se normaliza
eq("«Masculino» 30 Recreativo → ok", validarReglaAlternativaMTB("recreativo", 30, "Masculino"), { ok: true });

console.log("═══ 3. Pool real del evento — filtrarAlternativasMTB ═══");

// Replica la estructura real de La Ruta de la Campaña Admirable:
// Caballeros por edad + Damas Sport/Máster A/Máster + especiales.
const pool: FilaCategoriaBasica[] = [
  { id: "c-juv", name: "Juvenil Varones (15-18)", gender: "M", minAge: 15, maxAge: 18 },
  { id: "c-sen", name: "Senior Varones (19-29)", gender: "M", minAge: 19, maxAge: 29 },
  { id: "c-maa", name: "Máster A Varones (30-39)", gender: "M", minAge: 30, maxAge: 39 },
  { id: "c-mab", name: "Máster B Varones (40-49)", gender: "M", minAge: 40, maxAge: 49 },
  { id: "c-mac", name: "Máster C Varones (50-59)", gender: "M", minAge: 50, maxAge: 59 },
  { id: "c-mad", name: "Máster D Varones (60+)", gender: "M", minAge: 60, maxAge: 999 },
  { id: "d-spo", name: "Sport Damas (15-29)", gender: "F", minAge: 15, maxAge: 29 },
  { id: "d-maa", name: "Máster A Damas (30-39)", gender: "F", minAge: 30, maxAge: 39 },
  { id: "d-mas", name: "Máster Damas (40+)", gender: "F", minAge: 40, maxAge: 999 },
  { id: "x-rec", name: "Recreativo (25+)", gender: "M", minAge: 25, maxAge: 999 },
  { id: "x-100", name: "100 Kilos (Libre)", gender: "M", minAge: 15, maxAge: 999 },
  { id: "x-ebk", name: "E-Bike (Libre)", gender: "M", minAge: 15, maxAge: 999 },
  { id: "x-seg", name: "Organismos de Seguridad del Estado (Libre)", gender: "", minAge: 18, maxAge: 999 },
  { id: "x-dup", name: "Dupla Mixta (Libre)", gender: "", minAge: 15, maxAge: 999, modality: "DUPLA" },
  { id: "x-dis", name: "Discapacidad", gender: "", minAge: 0, maxAge: 999, isDiscapacidad: true },
];

const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

// Varón 30: sugerida Máster A — alternativas Recreativo + 100 kg + E-bike + Seguridad
eq("Varón 30 → alternativas [rec, 100, ebk, seg]", ids(filtrarAlternativasMTB(pool, 30, "M")), ["x-rec", "x-100", "x-ebk", "x-seg"]);
// Varón 24: SIN Recreativo (25+)
eq("Varón 24 → sin Recreativo", ids(filtrarAlternativasMTB(pool, 24, "M")), ["x-100", "x-ebk", "x-seg"]);
// Varón 70: todo aplica
eq("Varón 70 → alternativas completas", ids(filtrarAlternativasMTB(pool, 70, "M")), ["x-rec", "x-100", "x-ebk", "x-seg"]);
// DAMA 28 (Sport): SOLO Seguridad — sin E-bike, sin Recreativo, sin 100 kg
eq("Dama 28 → solo Seguridad", ids(filtrarAlternativasMTB(pool, 28, "F")), ["x-seg"]);
// DAMA 35 (Máster A): SOLO Seguridad
eq("Dama 35 → solo Seguridad", ids(filtrarAlternativasMTB(pool, 35, "F")), ["x-seg"]);
// DAMA 45 (Máster): SOLO Seguridad
eq("Dama 45 → solo Seguridad", ids(filtrarAlternativasMTB(pool, 45, "F")), ["x-seg"]);
// Dupla y Discapacidad jamás salen como alternativas
check("Dupla excluida (varón 30)", !filtrarAlternativasMTB(pool, 30, "M").some((r) => r.id === "x-dup"));
check("Discapacidad excluida (dama 28)", !filtrarAlternativasMTB(pool, 28, "F").some((r) => r.id === "x-dis"));
// Sin género o sin edad no hay alternativas
eq("Sin género → []", filtrarAlternativasMTB(pool, 30, ""), []);
eq("Edad NaN → []", filtrarAlternativasMTB(pool, NaN, "M"), []);
// Pool con fila seguridad de género específico: cada género ve la SUYA
const poolSegMF: FilaCategoriaBasica[] = [
  { id: "seg-m", name: "Organismos de Seguridad (Varones)", gender: "M", minAge: 18, maxAge: 999 },
  { id: "seg-f", name: "Organismos de Seguridad (Damas)", gender: "F", minAge: 18, maxAge: 999 },
];
eq("Fila M/F — varón ve la de varones", ids(filtrarAlternativasMTB(poolSegMF, 30, "M")), ["seg-m"]);
eq("Fila M/F — dama ve la de damas", ids(filtrarAlternativasMTB(poolSegMF, 30, "F")), ["seg-f"]);

console.log("═══ 4. Notas visibles por tipo ═══");
check("nota recreativo menciona 25", notaAlternativaMTB("recreativo").includes("25"));
check("nota cien_kg menciona 100", notaAlternativaMTB("cien_kg").includes("100"));
check("nota ebike menciona masculino", notaAlternativaMTB("ebike").includes("masculino"));
check("nota seguridad menciona seguridad", notaAlternativaMTB("seguridad").includes("seguridad"));

console.log("═══ 5. Emparejador legacy getMTBCategoryOptions — E-bike SOLO masculino ═══");
const std = getCategoriesForSport("mtb");

const m30 = getMTBCategoryOptions(30, std, "M");
check("M 30 sugerida = Máster A Masculino", m30.suggested.value === "MTB-MAA-M", `got=${m30.suggested.value}`);
check("M 30 eligible trae Recreativo", m30.eligible.some((c) => c.value === "MTB-REC-M"));
check("M 30 eligible trae 100 Kilos", m30.eligible.some((c) => c.value === "MTB-100-M"));
check("M 30 eligible trae E-Bike", m30.eligible.some((c) => c.value === "MTB-EBK"));
check("M 30 eligible trae Seguridad", m30.eligible.some((c) => c.value === "MTB-SEG"));

const m24 = getMTBCategoryOptions(24, std, "M");
check("M 24 SIN Recreativo (25+)", !m24.eligible.some((c) => c.value === "MTB-REC-M"));
check("M 24 SÍ trae E-Bike", m24.eligible.some((c) => c.value === "MTB-EBK"));

const f28 = getMTBCategoryOptions(28, std, "F");
check("F 28 sugerida = Femenino Sport", f28.suggested.value === "MTB-SPO-F", `got=${f28.suggested.value}`);
check("F 28 SIN E-Bike (regla nueva)", !f28.eligible.some((c) => c.value === "MTB-EBK"));
check("F 28 SIN Recreativo", !f28.eligible.some((c) => c.value === "MTB-REC-M"));
check("F 28 SIN 100 Kilos", !f28.eligible.some((c) => c.value === "MTB-100-M"));
check("F 28 SÍ trae Seguridad", f28.eligible.some((c) => c.value === "MTB-SEG"));

const f45 = getMTBCategoryOptions(45, std, "F");
check("F 45 sugerida = Máster B Femenino (40+)", f45.suggested.value === "MTB-MAB-F", `got=${f45.suggested.value}`);
check("F 45 SIN E-Bike", !f45.eligible.some((c) => c.value === "MTB-EBK"));
check("F 45 SÍ trae Seguridad", f45.eligible.some((c) => c.value === "MTB-SEG"));

console.log("");
if (failures > 0) {
  console.log(`✗ ${failures} fallos`);
  process.exit(1);
} else {
  console.log("✓ TODO OK — categorías alternativas MTB/Ciclismo verificadas");
}
