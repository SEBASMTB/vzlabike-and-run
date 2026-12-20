/**
 * Test unitario de los helpers de moneda (currency-display.ts)
 * ============================================================
 * Verifica la lógica pura que usan las tarjetas y la ficha:
 *  - currencySymbol / currencyLabel respetan la moneda base (EUR→€, USD→$, COP→$ COP)
 *  - bsDisplay: AUTO con tasa del día > MANUAL (referencia) > nada
 *  - formatBs: formato venezolano 1.234,56
 *  - parseBcvLite tolera payloads sucios
 *
 * Uso: npx tsx scripts/test_currency_display.ts
 */
import {
  currencySymbol,
  currencyLabel,
  bsDisplay,
  formatBs,
  parseBcvLite,
  rateFor,
} from "../src/lib/currency-display";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, extra: string = ""): void {
  if (cond) {
    passed++;
    console.log(`  OK   ${name}` + (extra ? ` — ${extra}` : ""));
  } else {
    failed++;
    console.log(`  FAIL ${name}` + (extra ? ` — ${extra}` : ""));
  }
}

const bcv = { USD: 40.5, EUR: 44.2, COP: null, fetchedAt: "2026-12-17T00:00:00Z" };

console.log("─ currencySymbol / currencyLabel ─");
check("EUR → €", currencySymbol("EUR") === "€");
check("EUR → etiqueta EUR", currencyLabel("EUR") === "EUR");
check("USD → $", currencySymbol("USD") === "$");
check("USD → etiqueta USD", currencyLabel("USD") === "USD");
check("COP → $ y etiqueta COP", currencySymbol("COP") === "$" && currencyLabel("COP") === "COP");
check("null/'' → $ USD (compatibilidad)", currencySymbol(null) === "$" && currencyLabel("") === "USD");
check("moneda rara → $ USD", currencySymbol("GBP") === "$" && currencyLabel("GBP") === "USD");

console.log("─ bsDisplay: prioridad AUTO > MANUAL > nada ─");
const auto = bsDisplay(10, "EUR", bcv, 0);
check("EUR 10 con tasa → auto 442.00", auto?.kind === "auto" && Math.abs(auto.bs - 442.0) < 0.001, JSON.stringify(auto));
const autoUsd = bsDisplay(25, "USD", bcv, 0);
check("USD 25 con tasa → auto 1012.50", autoUsd?.kind === "auto" && Math.abs(autoUsd.bs - 1012.5) < 0.001, JSON.stringify(autoUsd));
const manual = bsDisplay(25, "USD", { USD: null, EUR: null }, 500);
check("sin tasa + manual 500 → manual 500", manual?.kind === "manual" && manual.bs === 500, JSON.stringify(manual));
check("sin tasa + manual 0 → null (no pinta Bs roto)", bsDisplay(25, "USD", { USD: null, EUR: null }, 0) === null);
check("con tasa IGNORA manual (auto siempre vigente)", bsDisplay(25, "USD", bcv, 500)?.kind === "auto");
check("precio 0 → null", bsDisplay(0, "EUR", bcv) === null);
check("precio negativo → null", bsDisplay(-5, "EUR", bcv) === null);
check("sin bcv sin manual → null", bsDisplay(10, "EUR", null, null) === null);
const tab = bsDisplay(21.5, "EUR", bcv);
check("pestaña EUR 21.50 → auto 950.30", tab?.kind === "auto" && Math.abs(tab.bs - 950.3) < 0.001, JSON.stringify(tab));

console.log("─ rateFor / parseBcvLite tolerantes ─");
check("rateFor EUR → 44.2", Math.abs((rateFor("EUR", bcv) || 0) - 44.2) < 0.001);
check("rateFor null-code → hereda USD", Math.abs((rateFor(null, bcv) || 0) - 40.5) < 0.001);
check("rateFor sin bcv → null", rateFor("EUR", null) === null);
const sucio = parseBcvLite({ USD: "40.5", EUR: "abc", COP: -3, extra: "x" });
check("payload sucio: USD string → 40.5", Math.abs((sucio?.USD || 0) - 40.5) < 0.001, JSON.stringify(sucio));
check("payload sucio: EUR basura → null", sucio?.EUR === null);
check("payload sucio: COP negativo → null", sucio?.COP === null);
check("no-objeto → null", parseBcvLite("junk") === null && parseBcvLite(null) === null);

console.log("─ formatBs (estilo venezolano) ─");
check("442 → '442,00'", formatBs(442) === "442,00", formatBs(442));
check("1012.5 → '1.012,50'", formatBs(1012.5) === "1.012,50", formatBs(1012.5));
check("950.3 → '950,30'", formatBs(950.3) === "950,30", formatBs(950.3));
check("1234567.891 → 2 decimales redondeados", formatBs(1234567.891) === "1.234.567,89", formatBs(1234567.891));

console.log();
console.log("═".repeat(72));
console.log(`RESULTADO: ${passed} OK / ${failed} FAIL` + (failed === 0 ? " — TODO OK" : " — HAY FALLOS"));
console.log("═".repeat(72));
if (failed > 0) process.exit(1);
