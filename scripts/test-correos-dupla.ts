/**
 * Test UNITARIO de los correos de DUPLA (sin BD ni red):
 *   bunx tsx scripts/test-correos-dupla.ts
 *
 * Cobertura:
 *  1. Recibo individual integrante 1 (con kit): monto propio $17 + tasa BCV +
 *     Bs, fila OPCIÓN DE KIT y caja «Este recibo corresponde a tu inscripción
 *     individual dentro de la dupla… Total pagado por la dupla: $27.00 USD»
 *  2. Recibo individual integrante 2 (sin kit): monto distinto $10 + «Sin franela»
 *  3. Recibo clásico SIN duplaContext: sin caja dupla y sin fila de kit
 *  4. Copia organizador en dupla: columnas Kit/Talla + Monto con el monto de
 *     CADA integrante en su fila, tipo «Inscripción en DUPLA», Total
 *     declarado = suma real ($27, no $20 ni $34), tasa BCV y Cashea etiquetado
 *  5. enviarConReintentosResend: reintenta 429/red con espera y NO reintenta
 *     errores permanentes; devuelve el error final agotados los intentos
 */
import {
  generatePreRegistrationHTML,
  generateOrganizerHTML,
  enviarConReintentosResend,
} from "../src/lib/email";

let pass = 0;
let fail = 0;

function check(desc: string, cond: boolean, extra?: string) {
  if (cond) {
    pass++;
    console.log(`  ✅ ${desc}`);
  } else {
    fail++;
    console.log(`  ❌ ${desc}${extra ? " — " + extra : ""}`);
  }
}

const DUPLA_TOTAL = { totalDupla: 27, totalDuplaBs: 3253.5, currency: "USD" };

const baseIntegrante = {
  eventTitle: "Evento Test Dupla y Liberación",
  eventDate: "2027-03-21T12:00:00.000Z",
  eventLocation: "Caracas",
  eventDistance: "10K",
  category: "Dupla Mixta",
  paymentMethod: "movil",
  paymentBank: "Banco de Venezuela",
};

// ── 1. Recibo integrante 1 (CON kit) ──
console.log("═══ 1. Recibo individual integrante 1 (con kit) ═══");
const html1 = generatePreRegistrationHTML({
  ...baseIntegrante,
  firstName: "Ana",
  lastName: "DuplaUno",
  email: "ana.dupla@test.local",
  totalAmount: 17,
  currency: "USD",
  bcvRate: 120.5,
  totalAmountBs: 2048.5,
  kitNote: "Con franela (talla M, +$7.00 incluidos en tu monto)",
  duplaContext: DUPLA_TOTAL,
});
check("monto INDIVIDUAL del integrante 1 ($17.00 USD)", html1.includes("$17.00 USD"));
check("conversión a Bs de SU monto (Bs. 2.048,50)", /Bs\. 2\.048,50/.test(html1) || /Bs\. 2,048\.50/.test(html1), "formato es-VE");
check("tasa BCV aplicada visible (120,50)", html1.includes("Tasa BCV aplicada"));
check("fila OPCIÓN DE KIT con su elección", html1.includes("OPCIÓN DE KIT") && html1.includes("Con franela (talla M, +$7.00 incluidos en tu monto)"));
check(
  "caja dupla: «Este recibo corresponde a tu inscripción individual dentro de la dupla»",
  html1.includes("Este recibo corresponde a tu inscripción individual dentro de la dupla")
);
check(
  "caja dupla: «Total pagado por la dupla: $27.00 USD»",
  html1.includes("Total pagado por la dupla: <strong>$27.00 USD</strong>")
);
check(
  "caja dupla: total en Bs (3.253,50)",
  /Total pagado por la dupla: <strong>\$27\.00 USD<\/strong> \(Bs\. 3\.253,50\)\./.test(html1) ||
    /\(Bs\. 3,253\.50\)\./.test(html1)
);
check("banco emisor visible", html1.includes("Banco de Venezuela"));

// ── 2. Recibo integrante 2 (SIN kit) ──
console.log("═══ 2. Recibo individual integrante 2 (sin kit) ═══");
const html2 = generatePreRegistrationHTML({
  ...baseIntegrante,
  firstName: "Beto",
  lastName: "DuplaDos",
  email: "beto.dupla@test.local",
  totalAmount: 10,
  currency: "USD",
  bcvRate: 120.5,
  totalAmountBs: 1205,
  kitNote: "Sin franela",
  duplaContext: DUPLA_TOTAL,
});
check("monto INDIVIDUAL del integrante 2 ($10.00 USD)", html2.includes("$10.00 USD"));
check("elección «Sin franela» visible", html2.includes("Sin franela"));
check("misma caja dupla con el total compartido", html2.includes("Total pagado por la dupla: <strong>$27.00 USD</strong>"));

// ── 3. Recibo clásico SIN contexto dupla ──
console.log("═══ 3. Recibo clásico (registro individual) ═══");
const htmlInd = generatePreRegistrationHTML({
  ...baseIntegrante,
  firstName: "Carla",
  lastName: "Individual",
  email: "carla.ind@test.local",
  totalAmount: 10,
  currency: "USD",
  bcvRate: 120.5,
  totalAmountBs: 1205,
});
check("sin caja dupla", !htmlInd.includes("inscripción individual dentro de la dupla"));
check("sin fila de kit", !htmlInd.includes("OPCIÓN DE KIT"));
check("monto normal visible", htmlInd.includes("$10.00 USD"));

// ── 4. Copia al organizador (dupla) ──
console.log("═══ 4. Copia organizador: tabla dupla con montos por fila ═══");
const htmlOrg = generateOrganizerHTML({
  eventTitle: "Evento Test Dupla y Liberación",
  eventDate: "2027-03-21T12:00:00.000Z",
  eventLocation: "Caracas",
  eventDistance: "10K",
  notificationEmails: "organizador-test@test.local",
  isDupla: true,
  participants: [
    {
      firstName: "Ana",
      lastName: "DuplaUno",
      idNumber: "V-21111111",
      email: "ana.dupla@test.local",
      phone: "04121111111",
      shirtSize: "M",
      kitLabel: "Con franela (talla M, +$7.00 incluidos en tu monto)",
      category: "Dupla Mixta",
      paymentMethod: "cashea",
      paymentRef: "REF-DUPLA-1",
      totalAmount: 17,
      totalAmountBs: 2048.5,
      currency: "USD",
      bcvRate: 120.5,
    },
    {
      firstName: "Beto",
      lastName: "DuplaDos",
      idNumber: "V-22222222",
      email: "beto.dupla@test.local",
      phone: "04122222222",
      kitLabel: "Sin franela",
      category: "Dupla Mixta",
      paymentMethod: "cashea",
      paymentRef: "REF-DUPLA-1-D2",
      totalAmount: 10,
      totalAmountBs: 1205,
      currency: "USD",
      bcvRate: 120.5,
    },
  ],
});
check("columna Kit / Talla presente", htmlOrg.includes("Kit / Talla"));
check("columna Monto presente", htmlOrg.includes(">Monto</th>"));
check("fila 1: kit + monto INDIVIDUAL $17", htmlOrg.includes("Con franela (talla M, +$7.00 incluidos en tu monto)") && htmlOrg.includes("$17.00 USD"));
check("fila 2: «Sin franela» + monto INDIVIDUAL $10", htmlOrg.includes("Sin franela") && htmlOrg.includes("$10.00 USD"));
check("Bs por fila (2.048,50)", /Bs\. 2\.048,50/.test(htmlOrg) || /Bs\. 2,048\.50/.test(htmlOrg));
check("tipo «Inscripción en DUPLA»", htmlOrg.includes("Inscripción en DUPLA"));
check("Total declarado = suma REAL ($27.00 USD, no 2×)", htmlOrg.includes("<strong>Total declarado:</strong> $27.00 USD"));
check("total en Bs (3.253,50)", /Bs\. 3\.253,50/.test(htmlOrg) || /Bs\. 3,253\.50/.test(htmlOrg));
check("aclaración de suma real (no el doble)", htmlOrg.includes("suma real de los montos individuales"));
check("tasa BCV compartida en la nota", htmlOrg.includes("Tasa BCV aplicada: USD Bs. 120.50"));
check("Cashea etiquetado (antes salía crudo)", htmlOrg.includes("Cashea (cuotas)"));

// ── 5. Reintentos tolerantes ──
console.log("═══ 5. enviarConReintentosResend ═══");
async function testReintentos() {
// a) 429 dos veces y luego éxito → 3 intentos, sin error final
{
  let llamadas = 0;
  const err = await enviarConReintentosResend("test-429", async () => {
    llamadas++;
    if (llamadas < 3) {
      return { error: { name: "rate_limit_exceeded", message: "Rate limit exceeded", statusCode: 429 } };
    }
    return { error: null };
  });
  check("429 transitorio → reintenta hasta el éxito", err === null && llamadas === 3, `llamadas=${llamadas} err=${JSON.stringify(err)}`);
}
// b) error PERMANENTE → 1 solo intento
{
  let llamadas = 0;
  const err = await enviarConReintentosResend("test-perm", async () => {
    llamadas++;
    return { error: { name: "validation_error", message: "Invalid 'to' address" } };
  });
  check("validación permanente → NO reintenta", err?.name === "validation_error" && llamadas === 1, `llamadas=${llamadas}`);
}
// c) excepción de red transitoria → reintenta y luego éxito
{
  let llamadas = 0;
  const err = await enviarConReintentosResend("test-red", async () => {
    llamadas++;
    if (llamadas === 1) throw new Error("fetch failed");
    return { error: null };
  });
  check("fallo de red → reintenta y éxito", err === null && llamadas === 2, `llamadas=${llamadas}`);
}
// d) 429 siempre → agota intentos y devuelve el error
{
  let llamadas = 0;
  const err = await enviarConReintentosResend(
    "test-agota",
    async () => {
      llamadas++;
      return { error: { name: "rate_limit_exceeded", message: "Rate limit exceeded", statusCode: 429 } };
    },
    2
  );
  check("429 persistente → agota intentos (2) y devuelve error", err?.name === "rate_limit_exceeded" && llamadas === 2, `llamadas=${llamadas}`);
}
// e) 5xx transitorio → reintenta
{
  let llamadas = 0;
  const err = await enviarConReintentosResend("test-5xx", async () => {
    llamadas++;
    if (llamadas === 1) return { error: { name: "internal_server_error", message: "Internal server error", statusCode: 500 } };
    return { error: null };
  });
  check("500 transitorio → reintenta y éxito", err === null && llamadas === 2, `llamadas=${llamadas}`);
}
}

async function main() {
  await testReintentos();
  console.log(`\n═══ RESULTADO: ${pass} pass, ${fail} fail ═══`);
  process.exit(fail > 0 ? 1 : 0);
}
main();
