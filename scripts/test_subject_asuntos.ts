/**
 * Verificación del SUBJECT del correo de contacto: para cada uno de los 19
 * asuntos del catálogo, buildQuoteEmailSubject debe producir
 * "Contacto web VBR: <etiqueta ES> — <nombre>". Ejecutar:
 *   npx tsx scripts/test_subject_asuntos.mts
 */
import { buildQuoteEmailSubject } from "../src/lib/email";
import { ASUNTOS_CONTACTO } from "../src/lib/contacto-asuntos";

let fails = 0;
for (const a of ASUNTOS_CONTACTO) {
  const s = buildQuoteEmailSubject({ asunto: a.value, name: "E2E" });
  const ok =
    s.startsWith("Contacto web VBR: ") && s.includes(a.es) && s.endsWith("— E2E");
  if (!ok) {
    console.log("FALLO subject", a.value, "->", s);
    fails++;
  } else {
    console.log("OK  ", s);
  }
}
const fb = buildQuoteEmailSubject({ asunto: "valor-extrano", name: "X" });
if (!fb.includes("valor-extrano")) {
  console.log("FALLO fallback ->", fb);
  fails++;
} else {
  console.log("OK   fallback:", fb);
}
console.log(fails === 0 ? "SUBJECT_OK" : "SUBJECT_FALLOS=" + fails);
process.exit(fails === 0 ? 0 : 1);
