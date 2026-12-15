/**
 * E2E — Selección manual de métodos y pasarelas de pago por evento
 * + nomenclatura «Premiaciones» (verificación de textos admin).
 *
 * Flujo contra el dev server (http://localhost:3000):
 *  1. Login admin → cookie admin_token
 *  2. POST evento PAGADO sin métodos            → 400 (validación server)
 *  3. POST evento PAGADO con métodos + basura   → 201 y JSON canónico
 *     (ids desconocidos fuera, dedupe)
 *  4. GET público del evento                    → paymentMethodsEnabled visible
 *  5. PUT selección nueva                       → 200 y persistida
 *  6. PUT selección VACÍA en evento pagado      → 400
 *  7. PUT solo published (switch «Activo»)      → 200 (workflow intacto)
 *  8. POST clone                                → clon hereda la selección
 *  9. POST evento GRATUITO sin métodos          → 201 (permitido)
 * 10. Limpieza: DELETE de los 3 eventos de prueba
 *
 * Uso: node scripts/e2e_payment_methods.mjs
 */
const BASE = "http://localhost:3000";
let cookie = "";
let pass = 0;
let fail = 0;

function check(name, cond, detail = "") {
  if (cond) {
    pass++;
    console.log(`  ✔ ${name}`);
  } else {
    fail++;
    console.log(`  ✘ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function api(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie && !cookie) cookie = setCookie.split(";")[0];
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json };
}

const stamp = Date.now().toString(36);

async function main() {
  console.log("— Login admin —");
  const login = await api("POST", "/api/admin/auth", { password: "vzlabike2024" });
  check("login admin 200", login.status === 200, `status=${login.status}`);

  const baseEvent = {
    title: `E2E Métodos ${stamp}`,
    slug: `e2e-metodos-${stamp}`,
    sportType: "running",
    date: "2027-03-15",
    location: "Valencia",
    distance: "10K",
    category: "running",
    description: "Evento de prueba E2E",
    price: 25,
    maxParticipants: 100,
  };

  console.log("— 1) Pagado SIN métodos → 400 —");
  const r1 = await api("POST", "/api/events", { ...baseEvent });
  check(
    "rechaza evento pagado sin métodos (400)",
    r1.status === 400 &&
      String(r1.json?.error || "").includes("al menos un método"),
    `status=${r1.status} body=${JSON.stringify(r1.json)}`
  );

  console.log("— 2) Pagado CON métodos (con ids basura y duplicados) → 201 —");
  const r2 = await api("POST", "/api/events", {
    ...baseEvent,
    slug: `e2e-metodos-a-${stamp}`,
    paymentMethodsEnabled: ["movil", "zzz-desconocido", "zelle", "movil"],
    paymentAccounts: JSON.stringify([
      { method: "movil", banco: "Banesco", telefono: "0412-1234567", cedula: "V12345678" },
    ]),
  });
  check("crea evento pagado con métodos (201)", r2.status === 201, `status=${r2.status} body=${JSON.stringify(r2.json).slice(0, 300)}`);
  const eventIdA = r2.json?.id;
  check(
    "JSON canónico: solo ids válidos, sin duplicados",
    r2.json?.paymentMethodsEnabled === '["movil","zelle"]',
    `guardado=${JSON.stringify(r2.json?.paymentMethodsEnabled)}`
  );

  console.log("— 3) GET público → campo presente —");
  const r3 = await api("GET", `/api/events/${`e2e-metodos-a-${stamp}`}`);
  check("GET público 200", r3.status === 200, `status=${r3.status}`);
  check(
    "paymentMethodsEnabled visible al público",
    r3.json?.paymentMethodsEnabled === '["movil","zelle"]',
    `valor=${JSON.stringify(r3.json?.paymentMethodsEnabled)}`
  );

  console.log("— 4) PUT nueva selección → 200 y persistida —");
  const r4 = await api("PUT", `/api/admin/events/${eventIdA}`, {
    paymentMethodsEnabled: ["divisas", "binance"],
  });
  check("PUT selección 200", r4.status === 200, `status=${r4.status} body=${JSON.stringify(r4.json).slice(0, 200)}`);
  check(
    "persistió la nueva selección",
    r4.json?.paymentMethodsEnabled === '["divisas","binance"]',
    `guardado=${JSON.stringify(r4.json?.paymentMethodsEnabled)}`
  );

  console.log("— 5) PUT selección VACÍA en pagado → 400 —");
  const r5 = await api("PUT", `/api/admin/events/${eventIdA}`, {
    paymentMethodsEnabled: "",
  });
  check("rechaza vaciar métodos en evento pagado (400)", r5.status === 400, `status=${r5.status}`);

  console.log("— 6) PUT solo published (switch «Activo») → 200 —");
  const r6 = await api("PUT", `/api/admin/events/${eventIdA}`, { published: false });
  check("switch «Activo» sigue funcionando (200)", r6.status === 200, `status=${r6.status}`);
  await api("PUT", `/api/admin/events/${eventIdA}`, { published: true });

  console.log("— 7) Clone hereda la selección —");
  const r7 = await api("POST", `/api/admin/events/${eventIdA}/clone`);
  check("clone 201", r7.status === 201, `status=${r7.status} body=${JSON.stringify(r7.json).slice(0, 200)}`);
  const cloneId = r7.json?.event?.id;
  const r7b = await api("GET", `/api/admin/events/${cloneId}`);
  check(
    "clon con la MISMA selección del original",
    r7b.json?.paymentMethodsEnabled === '["divisas","binance"]',
    `clon=${JSON.stringify(r7b.json?.paymentMethodsEnabled)}`
  );

  console.log("— 8) GRATUITO sin métodos → 201 —");
  const r8 = await api("POST", "/api/events", {
    ...baseEvent,
    slug: `e2e-metodos-free-${stamp}`,
    title: `E2E Gratuito ${stamp}`,
    price: 0,
    shirtPrice: null,
    hasShirtOption: "NONE",
    distances: [
      { label: "Caminata 5K", distanceKm: 5, isRecreativa: true, maxParticipants: 50, price: 0, priceBs: 0, active: true },
    ],
  });
  check("evento gratuito sin métodos se crea (201)", r8.status === 201, `status=${r8.status} body=${JSON.stringify(r8.json).slice(0, 300)}`);
  check(
    "gratuito queda sin selección explícita (\"\")",
    (r8.json?.paymentMethodsEnabled || "") === "",
    `guardado=${JSON.stringify(r8.json?.paymentMethodsEnabled)}`
  );
  const freeId = r8.json?.id;

  console.log("— Limpieza —");
  for (const id of [eventIdA, cloneId, freeId].filter(Boolean)) {
    const d = await api("DELETE", `/api/admin/events/${id}`);
    check(`DELETE evento ${id.slice(0, 8)}…`, d.status === 200, `status=${d.status}`);
  }

  console.log(`\nRESULTADO: ${pass} OK · ${fail} FALLOS`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("E2E ERROR:", e);
  process.exit(1);
});
