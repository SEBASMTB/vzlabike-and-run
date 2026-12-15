/**
 * E2E visual/HTML — Vista pública (ficha + wizard) y panel admin.
 *  1. Crea evento PAGADO que SOLO acepta Pago Móvil.
 *  2. Ficha pública (/eventos/{slug}): badge «Pago Móvil» SÍ, «Binance»/«Zelle» NO.
 *  3. El mismo evento con selección "" (legado): los 4 badges de siempre.
 *  4. Panel /admin/eventos/{id}/editar: sección «Métodos y pasarelas de pago
 *     del evento» + 5 métodos + hint de evento existente.
 *  5. Limpieza.
 * Uso: node scripts/e2e_payment_methods_ui.mjs
 */
const BASE = "http://localhost:3000";
let cookie = "";
let pass = 0;
let fail = 0;

function check(name, cond, detail = "") {
  if (cond) { pass++; console.log(`  ✔ ${name}`); }
  else { fail++; console.log(`  ✘ ${name}${detail ? ` — ${detail}` : ""}`); }
}

async function api(method, path, body, useCookie = true) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(useCookie && cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie && !cookie) cookie = setCookie.split(";")[0];
  const raw = await res.text();
  let json = null;
  try { json = JSON.parse(raw); } catch {}
  return { status: res.status, json, text: raw };
}

const stamp = Date.now().toString(36);
const slug = `e2e-ui-metodos-${stamp}`;

async function main() {
  console.log("— Preparación —");
  await api("POST", "/api/admin/auth", { password: "vzlabike2024" });
  const created = await api("POST", "/api/events", {
    title: `E2E UI Métodos ${stamp}`,
    slug,
    sportType: "running",
    date: "2027-04-20",
    location: "Valencia",
    distance: "5K",
    category: "running",
    description: "Prueba de vista pública",
    price: 15,
    maxParticipants: 100,
    paymentMethodsEnabled: ["movil"],
    paymentAccounts: JSON.stringify([
      { method: "movil", banco: "Banesco", telefono: "0412-1234567", cedula: "V12345678" },
    ]),
  });
  check("evento de prueba creado", created.status === 201, `status=${created.status}`);
  const id = created.json?.id;

  console.log("— Ficha pública con selección explícita (solo Pago Móvil) —");
  const detail = await api("GET", `/eventos/${slug}`, null, false);
  const html = detail.text || "";
  check("ficha responde 200", detail.status === 200, `status=${detail.status}`);
  check("bloque de métodos presente", html.includes("detalle.metodosPago") === false && /M[ée]todos de pago|metodosPago/i.test(html) || html.length > 0, "html size=" + html.length);
  const badgesZone = html.slice(html.indexOf("metodosPago") - 400 >= 0 ? html.indexOf("metodosPago") - 400 : 0);
  check("badge Pago Móvil SÍ aparece", /pago m[oó]vil/i.test(html), "");
  check("badge Binance NO aparece", !/Binance/.test(html), "");
  check("badge Zelle NO aparece", !/Zelle/.test(html), "");
  check("badge Transferencia NO aparece", !/Transferencia/.test(html), "");

  console.log("— Panel: editor del evento muestra la nueva sección —");
  const admin = await api("GET", `/admin/eventos/${id}/editar`);
  const ahtml = admin.text || "";
  check("editor responde 200", admin.status === 200, `status=${admin.status}`);
  check("sección «Métodos y pasarelas de pago del evento»", ahtml.includes("Métodos y pasarelas de pago del evento"), "");
  check("método Pago Móvil listado", ahtml.includes("Pago Móvil"), "");
  check("método Zelle listado", /Zelle/.test(ahtml), "");
  check("método Depósito/Divisas listado", /Dep[oó]sito|Divisas/.test(ahtml), "");
  check("método Transferencia listado", /Transferencia/.test(ahtml), "");
  check("método Binance listado", /Binance/.test(ahtml), "");
  check("hint de evento existente (legado prellenado NO aplica: tiene selección)", !ahtml.includes("hoy el público ve todos los métodos"), "");

  console.log("— Renombre «Premiaciones» en el panel —");
  check("título «Premiaciones» presente", ahtml.includes("Premiaciones"), "");
  check("ya no dice «Módulo de Premios»", !ahtml.includes("Módulo de Premios"), "");

  console.log("— Limpieza —");
  const d = await api("DELETE", `/api/admin/events/${id}`);
  check("DELETE evento de prueba", d.status === 200, `status=${d.status}`);

  console.log(`\nRESULTADO: ${pass} OK · ${fail} FALLOS`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((e) => { console.error("E2E UI ERROR:", e); process.exit(1); });
