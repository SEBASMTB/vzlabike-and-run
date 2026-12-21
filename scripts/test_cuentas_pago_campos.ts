/**
 * Test unitario — SEPARACIÓN DE CAMPOS PAGO: teléfono SOLO en Pago Móvil
 * y línea "Banco:" sin el número de cuenta pegado.
 *
 * Verifica (bug de producción: tarjetas de Transferencia Nacional
 * Banesco/Provincial mostrando "Teléfono: 0414…":
 * 1. accountLines: "Teléfono:" aparece ÚNICAMENTE en cuentas movil — jamás
 *    en transferencia/zelle/binance/divisas/cashea/otro aunque el JSON lo
 *    traiga (dato heredado).
 * 2. parsePaymentAccounts: sanea el teléfono de cuentas no-móvil (el
 *    público nunca lo recibe) y conserva el del Pago Móvil.
 * 3. Línea "Banco:" LIMPIA: si el campo banco viaja con el número de
 *    cuenta pegado (legacy), se recorta; si tras recortar queda puro
 *    número/vacío, la línea no se pinta (justo abajo está "Cuenta:").
 * 4. REGRESIÓN: cuentas móviles legítimas siguen mostrando todas sus
 *    líneas (banco, teléfono, cédula, notas) y Cashea/Zelle/Binance
 *    intactos.
 */
import { accountLines, parsePaymentAccounts } from "../src/lib/payment-accounts";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(
    (cond ? "  OK  " : "  FAIL") + " " + name + (detail && !cond ? ` — ${detail}` : "")
  );
  if (!cond) failures++;
}

// ── 1 · accountLines: teléfono EXCLUSIVO del Pago Móvil ────────────────
{
  console.log("\n[1] accountLines — Teléfono solo en Pago Móvil");
  const tel = "04145487191";
  const methods = ["transferencia", "zelle", "binance", "divisas", "cashea", "otro"];
  for (const m of methods) {
    const lines = accountLines({ method: m, telefono: tel, cuenta: "01340123456789012345", banco: "Banesco" });
    const telLines = lines.filter((l) => l.toLowerCase().includes("teléfono") || l.includes(tel));
    check(`método ${m} sin línea de teléfono`, telLines.length === 0, JSON.stringify(lines));
  }
  const movil = accountLines({ method: "movil", telefono: tel, banco: "Banesco", cedula: "V-12345678" });
  check(
    "móvil SÍ muestra Teléfono",
    movil.some((l) => l === `Teléfono: ${tel}`),
    JSON.stringify(movil)
  );
}

// ── 2 · parsePaymentAccounts: saneamiento del teléfono heredado ────────
{
  console.log("\n[2] parsePaymentAccounts — teléfono heredado descartado");
  const raw = JSON.stringify([
    { method: "transferencia", label: "Transferencia Banesco", banco: "Banesco", telefono: "04145487191", cuenta: "0134-0123-45-6789012345", cedula: "V-12.345.678" },
    { method: "transferencia", label: "Transferencia Provincial", banco: "Provincial", telefono: "04145487191", cuenta: "0108-0987-65-4321098765" },
    { method: "movil", label: "Pago Móvil Banesco", banco: "Banesco", telefono: "0424-776.61.48", cedula: "V-12.345.678" },
  ]);
  const accs = parsePaymentAccounts(raw);
  check("3 cuentas parseadas", accs.length === 3, String(accs.length));
  check(
    "transferencia Banesco SIN teléfono en el objeto",
    accs[0].telefono === undefined,
    JSON.stringify(accs[0])
  );
  check(
    "transferencia Provincial SIN teléfono en el objeto",
    accs[1].telefono === undefined,
    JSON.stringify(accs[1])
  );
  check(
    "móvil conserva su teléfono",
    accs[2].telefono === "0424-776.61.48",
    JSON.stringify(accs[2])
  );
  check(
    "líneas públicas de transferencia nunca contienen el teléfono",
    accs[0].telefono === undefined &&
      !accountLines(accs[0]).some((l) => l.includes("04145487191")),
    JSON.stringify(accountLines(accs[0]))
  );
  // string crudo corrupto no explota
  check("JSON corrupto → []", parsePaymentAccounts("{invalido").length === 0);
}

// ── 3 · línea "Banco:" sin el número de cuenta pegado ──────────────────
{
  console.log("\n[3] accountLines — línea Banco limpia");
  const cuenta = "0134-0123456789012345";
  // caso reportado: banco con la cuenta pegada al nombre
  const l1 = accountLines({ method: "transferencia", banco: `Banesco ${cuenta}`, cuenta });
  check("banco+cuenta pegadas → solo el nombre", l1.some((l) => l === "Banco: Banesco"), JSON.stringify(l1));
  check("la cuenta aparece UNA sola vez (línea Cuenta)", l1.filter((l) => l.startsWith("Cuenta:")).length === 1, JSON.stringify(l1));
  check("sin duplicado del número en Banco:", !l1.some((l) => l.includes("Banco: 0134")), JSON.stringify(l1));

  // banco con la MISMA cuenta en otro formato (pegada sin guiones, cuenta con guiones)
  const cuenta2 = "010809876543210987";
  const l2 = accountLines({ method: "transferencia", banco: `Provincial ${cuenta2}`, cuenta: "0108-0987-65-4321-0987" });
  check("banco con número en otro formato → nombre limpio", l2.some((l) => l === "Banco: Provincial"), JSON.stringify(l2));

  const cuenta3 = "010809876543210987";
  const l3 = accountLines({ method: "transferencia", banco: `Provincial ${cuenta3}`, cuenta: "0108-0987-6543-21098-7" });
  check(
    "recorte también por solo-dígitos de la cuenta formateada",
    l3.some((l) => l === "Banco: Provincial"),
    JSON.stringify(l3)
  );

  // banco que ES solo el número de cuenta → línea Banco omitida
  const l4 = accountLines({ method: "transferencia", banco: cuenta3, cuenta: cuenta3 });
  check("banco=puro número → línea Banco omitida", !l4.some((l) => l.startsWith("Banco:")), JSON.stringify(l4));
  check("Cuenta: sigue presente", l4.some((l) => l === `Cuenta: ${cuenta3}`), JSON.stringify(l4));

  // banco limpio pasa intacto
  const l5 = accountLines({ method: "transferencia", banco: "Banco de Venezuela", cuenta: "0102-0000-00-0000000000" });
  check("banco limpio intacto", l5.some((l) => l === "Banco: Banco de Venezuela"), JSON.stringify(l5));

  // móvil con banco+cuenta pegadas también se limpia (mismo motor)
  const l6 = accountLines({ method: "movil", banco: "Banesco 01340123456789012345", cuenta: "01340123456789012345", telefono: "0414-0000000" });
  check("móvil también recorta la cuenta pegada en Banco:", l6.some((l) => l === "Banco: Banesco"), JSON.stringify(l6));

  // banco con número PERO sin campo cuenta abajo: NO se recorta (sería el
  // único lugar con el dato — solo se limpia cuando DUPLICA la Cuenta:)
  const l7 = accountLines({ method: "transferencia", banco: "Banesco 0134-9999" });
  check("sin campo Cuenta: → línea Banco se conserva tal cual", l7.some((l) => l === "Banco: Banesco 0134-9999"), JSON.stringify(l7));
}

// ── 4 · REGRESIÓN: cuentas legítimas intactas ──────────────────────────
{
  console.log("\n[4] Regresión — cuentas legítimas sin cambios");
  const mov = accountLines({
    method: "movil",
    label: "Pago Móvil Banco de Venezuela",
    banco: "VENEZUELA",
    telefono: "0424-776.61.48",
    cedula: "25.980.524",
    notas: "Solo pagos móviles nacionales",
  });
  check(
    "móvil: 4 líneas (Banco, Teléfono, Cédula/RIF, notas)",
    mov.length === 4 &&
      mov[0] === "Banco: VENEZUELA" &&
      mov[1] === "Teléfono: 0424-776.61.48" &&
      mov[2] === "Cédula/RIF: 25.980.524",
    JSON.stringify(mov)
  );

  const zelle = accountLines({ method: "zelle", correo: "pagos@vbr.com", cedula: "Titular VBR" });
  check(
    "zelle: cédula + correo (orden accountLines: cédula antes que correo)",
    zelle.length === 2 && zelle[0] === "Cédula/RIF: Titular VBR" && zelle[1] === "Correo: pagos@vbr.com",
    JSON.stringify(zelle)
  );

  const binance = accountLines({ method: "binance", wallet: "ID: 123456789" });
  check("binance: wallet", binance.length === 1 && binance[0] === "Wallet/ID: ID: 123456789", JSON.stringify(binance));

  const cashea = accountLines({ method: "cashea", comercio: "VBR C.A.", enlacePago: "RIF J-12345678-9" });
  check("cashea: comercio + enlace", cashea.length === 2, JSON.stringify(cashea));

  const transf = accountLines({
    method: "transferencia",
    label: "Transferencia Banesco",
    banco: "Banesco",
    cuenta: "0134-0123-45-6789012345",
    cedula: "V-12.345.678",
  });
  check(
    "transferencia: Banco + Cuenta + Cédula/RIF (3 líneas, sin teléfono)",
    transf.length === 3 && transf[0] === "Banco: Banesco" && transf[1] === "Cuenta: 0134-0123-45-6789012345",
    JSON.stringify(transf)
  );
}

console.log("\n" + (failures === 0 ? "TODO OK" : `FALLOS: ${failures}`));
process.exit(failures === 0 ? 0 : 1);
