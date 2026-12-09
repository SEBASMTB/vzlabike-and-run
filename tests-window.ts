/* Pruebas de la lógica de ventana de inscripción (America/Caracas) */
import {
  caracasWallClockToUtc,
  utcToCaracasDatetimeLocal,
  formatCaracasDateTime,
  evaluateRegistrationWindow,
  normalizeNotificationEmails,
} from "./src/lib/registration-window.ts";

let pass = 0, fail = 0;
function check(name: string, cond: boolean, extra?: string) {
  if (cond) { pass++; console.log("  PASS:", name); }
  else { fail++; console.log("  FAIL:", name, extra ?? ""); }
}

console.log("== Conversión Caracas → UTC ==");
// Caracas = UTC-4 fijo: 2026-12-20 08:00 Caracas === 12:00 UTC
const utc = caracasWallClockToUtc("2026-12-20T08:00");
check("2026-12-20T08:00 Caracas → 12:00Z", utc?.toISOString() === "2026-12-20T12:00:00.000Z", utc?.toISOString());
const utc2 = caracasWallClockToUtc("2026-01-15T00:30");
check("2026-01-15T00:30 Caracas → 04:30Z", utc2?.toISOString() === "2026-01-15T04:30:00.000Z", utc2?.toISOString());
check("inválido → null", caracasWallClockToUtc("no-es-fecha") === null);

console.log("== UTC → datetime-local Caracas (ida y vuelta) ==");
const back = utcToCaracasDatetimeLocal(utc!.toISOString());
check("vuelta 12:00Z → 08:00", back === "2026-12-20T08:00", back);
check("null → ''", utcToCaracasDatetimeLocal(null) === "");

console.log("== Formato legible en Caracas ==");
const label = formatCaracasDateTime("2026-12-20T12:00:00.000Z");
check("incluye 'dic 2026' y hora 8", /dic.*2026/i.test(label) && /8/.test(label), label);

console.log("== Evaluación de ventana ==");
const NOW = new Date("2026-12-15T16:00:00.000Z"); // 12:00 Caracas

// Sin ventana → abierta
const noWin = evaluateRegistrationWindow({}, NOW);
check("sin ventana → abierta", noWin.isOpen && noWin.state === "open" && !noWin.hasWindow);

// Aún no abre
const before = evaluateRegistrationWindow(
  { registrationOpensAt: "2026-12-20T12:00:00.000Z", registrationClosesAt: null }, NOW);
check("antes de abrir → cerrada", !before.isOpen && before.state === "before");
check("mensaje menciona 20 dic y hora Venezuela", /20 dic/.test(before.message) && /Venezuela/.test(before.message), before.message);

// Abierta dentro de la ventana
const during = evaluateRegistrationWindow(
  { registrationOpensAt: "2026-12-01T12:00:00.000Z", registrationClosesAt: "2026-12-31T23:00:00.000Z" }, NOW);
check("dentro de ventana → abierta", during.isOpen && during.state === "open");
check("mensaje de cierre incluye fecha", /31 dic/.test(during.message), during.message);

// Ya cerró
const after = evaluateRegistrationWindow(
  { registrationOpensAt: "2026-12-01T12:00:00.000Z", registrationClosesAt: "2026-12-10T23:00:00.000Z" }, NOW);
check("después del cierre → cerrada", !after.isOpen && after.state === "after");

// Force open anula ventana
const forced = evaluateRegistrationWindow(
  { registrationOpensAt: "2026-12-20T12:00:00.000Z", registrationForceOpen: true }, NOW);
check("forzado → abierta", forced.isOpen && forced.forced);

// Solo cierre configurado, aún vigente → abierta
const onlyCloses = evaluateRegistrationWindow({ registrationClosesAt: "2026-12-31T23:00:00.000Z" }, NOW);
check("solo cierre futuro → abierta", onlyCloses.isOpen);

console.log("== Normalización de correos ==");
const emails = normalizeNotificationEmails(" Cliente@Mail.com , ; mal@ , cliente@mail.com ;otro@dominio.org ");
check("dedup + valida + minúsculas", emails === "cliente@mail.com,otro@dominio.org", emails);
check("vacío → ''", normalizeNotificationEmails("") === "");

console.log(`\nRESULTADO: ${pass} pass / ${fail} fail`);
process.exit(fail > 0 ? 1 : 0);
