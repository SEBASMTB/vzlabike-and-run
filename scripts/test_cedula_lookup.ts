/**
 * Test unitario de cedulaLookupVariants (nueva, aditiva) + regresión de
 * cedulaVariants/normalizeCedula/finalizeDocument/inferDocumentType
 * (NO deben cambiar de comportamiento).
 * Se compila con tsc a /tmp y se ejecuta con node (sin dependencias).
 */
import {
  cedulaLookupVariants,
  cedulaVariants,
  normalizeCedula,
  finalizeDocument,
  inferDocumentType,
} from "../src/lib/cedula";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log((cond ? "  OK  " : "  FAIL") + " " + name + (detail && !cond ? ` — ${detail}` : ""));
  if (!cond) failures++;
}

// ── cedulaLookupVariants: SOLO EL NÚMERO encuentra las formas con prefijo ──
const bare = cedulaLookupVariants("12345678");
check("pelado 12345678 → incluye V12345678", bare.includes("V12345678"), JSON.stringify(bare));
check("pelado 12345678 → incluye V-12345678", bare.includes("V-12345678"));
check("pelado 12345678 → incluye E12345678", bare.includes("E12345678"));
check("pelado 12345678 → incluye E-12345678", bare.includes("E-12345678"));
check("pelado 12345678 → incluye P12345678", bare.includes("P12345678"));
check("pelado 12345678 → incluye P-12345678", bare.includes("P-12345678"));
check("pelado 12345678 → incluye 12345678 (sin prefijo)", bare.includes("12345678"));

// Con letra escrita: no genera formas dobles raras, incluye la exacta
const withV = cedulaLookupVariants("V-12345678");
check("V-12345678 → incluye V12345678 (canon)", withV.includes("V12345678"), JSON.stringify(withV));
check("V-12345678 → incluye V-12345678 (raw)", withV.includes("V-12345678"));
check("V-12345678 → incluye 12345678 (digits)", withV.includes("12345678"));
const withE = cedulaLookupVariants("e 12.345.678");
check("'e 12.345.678' → incluye E12345678 (canon)", withE.includes("E12345678"), JSON.stringify(withE));

// Pasaporte con letras: canon/raw lo cubren
const pass = cedulaLookupVariants("AB123456");
check("AB123456 → incluye AB123456", pass.includes("AB123456"), JSON.stringify(pass));

// Minúsculas/espacios/puntos
check("v- 12.345.678 → incluye V12345678", cedulaLookupVariants("v- 12.345.678").includes("V12345678"));

// Sin duplicados
check("sin duplicados en pelado", new Set(bare).size === bare.length);
check("sin duplicados en V-…", new Set(withV).size === withV.length);

// Cortos: no explota, sin prefijos para <5 dígitos
const short = cedulaLookupVariants("123");
check("123 → sin V123 (guardia 5+ dígitos)", !short.includes("V123"), JSON.stringify(short));

// Vacío
check("vacío → []", cedulaLookupVariants("").length === 0);
check("null → []", cedulaLookupVariants(null).length === 0);

// ── REGRESIÓN: las funciones existentes NO cambian ──
check("normalizeCedula('v- 12.345.678') = V12345678", normalizeCedula("v- 12.345.678") === "V12345678");
const cv = cedulaVariants("12345678");
check("cedulaVariants('12345678') NO añade prefijos (comportamiento intacto)",
  !cv.includes("V12345678") && !cv.includes("E12345678"), JSON.stringify(cv));
check("cedulaVariants('V12345678') incluye V-12345678", cedulaVariants("V12345678").includes("V-12345678"));
check("finalizeDocument('CEDULA','12345678') = V12345678", finalizeDocument("CEDULA", "12345678") === "V12345678");
check("finalizeDocument('EXTRANJERO','12345678') = E12345678", finalizeDocument("EXTRANJERO", "12345678") === "E12345678");
check("finalizeDocument('PASAPORTE','AB123456') = AB123456", finalizeDocument("PASAPORTE", "AB123456") === "AB123456");
check("inferDocumentType('E12345678') = EXTRANJERO", inferDocumentType("E12345678") === "EXTRANJERO");
check("inferDocumentType('12345678') = CEDULA", inferDocumentType("12345678") === "CEDULA");

console.log(failures === 0 ? "\nTODOS LOS CHECKS OK" : `\n${failures} FALLOS`);
process.exit(failures === 0 ? 0 : 1);
