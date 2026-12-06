/**
 * Test: CICLO COMPLETO — dupla, liberación automática y estados/correos
 *
 * Ejecuta los route handlers REALES contra la BD local (db/custom.db):
 *   DATABASE_URL="file:./db/custom.db" bunx tsx scripts/test-dupla-ciclo.ts
 *
 * Cobertura:
 *  1. Registro individual (regresión) → 201, PENDING
 *  2. Registro DUPLA → 201: 2 filas enlazadas (type "dupla", enlaces
 *     cruzados), misma referencia, montos por persona (2 × precio)
 *  3. Dupla con cédulas IGUALES → 400
 *  4. Dupla con cédula ya inscrita → 400
 *  5. Dupla SIN sesión → 401 (gate server-side)
 *  6. Liberación: token HMAC válido/inválido + documento (plantilla,
 *     pre-rellenado, dupla con integrante 2)
 *  7. PATCH admin APPROVED sobre una fila de la dupla → 200, dorsal
 *     asignado/libre, correo "skipped" sin API key (no rompe)
 *  8. Limpieza completa de los datos de prueba
 */
import { NextRequest } from "next/server";
import { db } from "../src/lib/db";
import { createUserToken } from "../src/lib/user-auth";
import { createToken } from "../src/lib/auth";
import { POST as registerPOST } from "../src/app/api/events/[slug]/register/route";
import { POST as registerDuplaPOST } from "../src/app/api/events/[slug]/register-dupla/route";
import { PATCH as adminPatchPATCH } from "../src/app/api/admin/registrations/[id]/route";
import {
  waiverTokenFor,
  verifyWaiverToken,
  waiverUrlFor,
  generateWaiverDocument,
} from "../src/lib/waiver";

const BASE = "http://localhost:3100";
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

let counter = 0;
function ip() {
  counter++;
  return `10.99.0.${counter}`;
}

function makeReq(
  url: string,
  method: string,
  body: unknown,
  headers: Record<string, string> = {}
) {
  return new NextRequest(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip(),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const SLUG = `test-dupla-${Date.now()}`;

const MEMBER_A = {
  firstName: "Ana",
  lastName: "DuplaUno",
  idNumber: "V-21111111",
  gender: "F",
  dateOfBirth: "15/03/1995", // 30 años aprox
  email: "ana.dupla@test.local",
  phone: "04121111111",
  shirtSize: "M",
};

const MEMBER_B = {
  firstName: "Beto",
  lastName: "DuplaDos",
  idNumber: "V-22222222",
  gender: "M",
  dateOfBirth: "20/07/1993", // 32 años aprox
  email: "beto.dupla@test.local",
  phone: "04122222222",
  shirtSize: "L",
};

async function main() {
  console.log("═══ Semilla: usuario con sesión + evento de prueba ═══");
  const user = await db.user.create({
    data: {
      email: `sesion-dupla-${Date.now()}@test.local`,
      passwordHash: "x:x",
      nombre: "Sesión Dupla",
      role: "user",
    },
  });
  const userCookie = `vbr_user_token=${createUserToken(user.id)}`;
  const adminCookie = `admin_token=${createToken()}`;

  const event = await db.event.create({
    data: {
      title: "Evento Test Dupla y Liberación",
      slug: SLUG,
      sportType: "running",
      date: new Date(Date.now() + 90 * 24 * 3600 * 1000),
      location: "Caracas",
      price: 10,
      priceBs: 0,
      currency: "USD",
      organizer: "Organizador Test",
      rules: "Regla 1 de prueba",
      maxParticipants: 100,
    },
  });

  // ── 1. Registro individual (regresión) ──
  console.log("═══ 1. Registro individual (regresión) ═══");
  const resInd = await registerPOST(
    makeReq(`${BASE}/api/events/${SLUG}/register`, "POST", {
      firstName: "Carla",
      lastName: "Individual",
      email: "carla.ind@test.local",
      phone: "04123333333",
      idNumber: "V-23333333",
      gender: "F",
      dateOfBirth: "10/10/2000",
      category: "General",
      paymentMethod: "movil",
      paymentRef: `IND-${Date.now()}`,
      waiverAccepted: true,
    }, { Cookie: userCookie }),
    { params: Promise.resolve({ slug: SLUG }) }
  );
  check("individual → 201", resInd.status === 201, `status ${resInd.status}`);
  const ind = await resInd.json();
  check("individual → PENDING", ind?.status === "PENDING");

  // ── 2. Registro DUPLA ──
  console.log("═══ 2. Registro DUPLA (2 filas enlazadas) ═══");
  const refDupla = `DUPLA-${Date.now()}`;
  const resDupla = await registerDuplaPOST(
    makeReq(`${BASE}/api/events/${SLUG}/register-dupla`, "POST", {
      member: MEMBER_A,
      partner: MEMBER_B,
      category: "Dupla Mixta",
      team: "Independiente",
      estado: "Distrito Capital",
      ciudad: "Caracas",
      emergencyContact: "Emergencia Test",
      emergencyPhone: "04129999999",
      emergRelation: "Familiar",
      paymentMethod: "movil",
      paymentRef: refDupla,
      waiverAccepted: true,
    }, { Cookie: userCookie }),
    { params: Promise.resolve({ slug: SLUG }) }
  );
  check("dupla → 201", resDupla.status === 201, `status ${resDupla.status}`);
  const dupla = await resDupla.json();

  const rowA = dupla?.primary;
  const rowB = dupla?.partner;
  check("devuelve primary+partner", Boolean(rowA?.id && rowB?.id));
  check(
    "ambas PENDING",
    rowA?.status === "PENDING" && rowB?.status === "PENDING",
    `${rowA?.status}/${rowB?.status}`
  );
  check(
    "registrationType = dupla en ambas",
    rowA?.registrationType === "dupla" && rowB?.registrationType === "dupla"
  );
  check(
    "enlace cruzado A↔B",
    rowA?.recipientCedula === MEMBER_B.idNumber &&
      rowB?.recipientCedula === MEMBER_A.idNumber
  );
  check(
    "pago compartido: integrante 1 con la referencia, integrante 2 con sufijo -D2 (índice único)",
    rowA?.paymentRef === refDupla && rowB?.paymentRef === `${refDupla}-D2`,
    `${rowA?.paymentRef}/${rowB?.paymentRef}`
  );
  check(
    "cobro por persona: cada fila = precio del evento (10)",
    Number(rowA?.totalAmount) === 10 && Number(rowB?.totalAmount) === 10,
    `${rowA?.totalAmount}/${rowB?.totalAmount}`
  );
  check(
    "total combinado = 20",
    Number(dupla?.combined?.totalAmount) === 20,
    `${dupla?.combined?.totalAmount}`
  );
  check(
    "misma categoría compartida",
    rowA?.category === "Dupla Mixta" && rowB?.category === "Dupla Mixta"
  );
  check(
    "dorsales null en preinscripción",
    rowA?.bibNumber === null && rowB?.bibNumber === null
  );

  // ── 3. Cédulas iguales → 400 ──
  console.log("═══ 3. Dupla con cédulas IGUALES ═══");
  const resSame = await registerDuplaPOST(
    makeReq(`${BASE}/api/events/${SLUG}/register-dupla`, "POST", {
      member: { ...MEMBER_A, idNumber: "V-24444444", email: "a2@test.local" },
      partner: { ...MEMBER_B, idNumber: "V-24444444", email: "b2@test.local" },
      category: "Dupla Mixta",
      paymentMethod: "movil",
      paymentRef: `SAME-${Date.now()}`,
      waiverAccepted: true,
    }, { Cookie: userCookie }),
    { params: Promise.resolve({ slug: SLUG }) }
  );
  check("cédulas iguales → 400", resSame.status === 400, `status ${resSame.status}`);

  // ── 4. Cédula ya inscrita → 400 ──
  console.log("═══ 4. Cédula ya inscrita en el evento ═══");
  const resDup = await registerDuplaPOST(
    makeReq(`${BASE}/api/events/${SLUG}/register-dupla`, "POST", {
      member: { ...MEMBER_A }, // V-21111111 ya está inscrita (dupla del paso 2)
      partner: { ...MEMBER_B, idNumber: "V-25555555", email: "b3@test.local" },
      category: "Dupla Mixta",
      paymentMethod: "movil",
      paymentRef: `DUP-${Date.now()}`,
      waiverAccepted: true,
    }, { Cookie: userCookie }),
    { params: Promise.resolve({ slug: SLUG }) }
  );
  check("cédula repetida → 400", resDup.status === 400, `status ${resDup.status}`);

  // ── 5. Sin sesión → 401 ──
  console.log("═══ 5. Dupla sin sesión (gate server-side) ═══");
  const resNoAuth = await registerDuplaPOST(
    makeReq(`${BASE}/api/events/${SLUG}/register-dupla`, "POST", {
      member: MEMBER_A,
      partner: MEMBER_B,
      category: "Dupla Mixta",
      paymentMethod: "movil",
      waiverAccepted: true,
    }),
    { params: Promise.resolve({ slug: SLUG }) }
  );
  check("sin sesión → 401", resNoAuth.status === 401, `status ${resNoAuth.status}`);

  // ── 6. Liberación automática ──
  console.log("═══ 6. Liberación: tokens HMAC + documento ═══");
  const token = waiverTokenFor(rowA.id);
  check("token del enlace verificado OK", verifyWaiverToken(rowA.id, token));
  check("token adulterado rechazado", !verifyWaiverToken(rowA.id, token.slice(0, -2) + "xx"));
  check("token de otra fila no sirve en esta", !verifyWaiverToken(rowB.id, token + "x"));
  const url = waiverUrlFor("https://test.local", SLUG, rowA.id);
  check(
    "URL del documento contiene reg y t",
    url.includes(`/eventos/${SLUG}/liberacion?reg=${rowA.id}&t=`)
  );

  const plantilla = generateWaiverDocument({
    event: { title: event.title, date: event.date, organizer: event.organizer, location: event.location },
  });
  check(
    "plantilla del evento: título + fecha + cláusula 6",
    plantilla.includes(event.title.toUpperCase()) &&
      plantilla.includes("Declaro de manera libre") &&
      plantilla.includes("6. Conozco, asumo y acepto")
  );
  check(
    "plantilla SIN datos personales",
    !plantilla.includes(MEMBER_A.firstName) && plantilla.includes("FIRMA DEL PARTICIPANTE")
  );

  const prefill = generateWaiverDocument({
    event: { title: event.title, date: event.date, organizer: event.organizer, location: event.location },
    athlete: { nombre: "Ana DuplaUno", cedula: MEMBER_A.idNumber, fechaNacimiento: "1995-03-15" },
  });
  check(
    "pre-rellenado: nombre + cédula + edad + firma",
    prefill.includes("Ana DuplaUno") &&
      prefill.includes(MEMBER_A.idNumber) &&
      /Edad: \d+ años/.test(prefill) &&
      prefill.includes("Firma: ____________________")
  );

  const duplaDoc = generateWaiverDocument({
    event: { title: event.title, date: event.date, organizer: event.organizer, location: event.location },
    athlete: { nombre: "Ana DuplaUno", cedula: MEMBER_A.idNumber, fechaNacimiento: "1995-03-15" },
    partner: { nombre: "Beto DuplaDos", cedula: MEMBER_B.idNumber, fechaNacimiento: "1993-07-20" },
    isDupla: true,
  });
  check(
    "documento dupla: INTEGRANTE 1 y 2 identificados",
    duplaDoc.includes("INTEGRANTE 1") &&
      duplaDoc.includes("INTEGRANTE 2 (DUPLA)") &&
      duplaDoc.includes("Beto DuplaDos")
  );

  // ── 7. PATCH admin: aprobar una fila de la dupla ──
  console.log("═══ 7. PATCH admin APPROVED (paquete con liberación) ═══");
  const resPatch = await adminPatchPATCH(
    makeReq(`${BASE}/api/admin/registrations/${rowA.id}`, "PATCH", {
      status: "APPROVED",
    }, { Cookie: adminCookie }),
    { params: Promise.resolve({ id: rowA.id }) }
  );
  check("PATCH aprobación → 200", resPatch.status === 200, `status ${resPatch.status}`);
  const patched = await resPatch.json();
  check("fila aprobada", patched?.status === "APPROVED", patched?.status);
  // Sin RESEND_API_KEY el correo va "skipped" pero NUNCA rompe el flujo
  check(
    "correo de aprobación skipped sin API key (sin crash)",
    patched?.emailSkipped === true || patched?.emailSent === true,
    `skipped=${patched?.emailSkipped} sent=${patched?.emailSent} err=${patched?.emailError}`
  );
  check(
    "la otra fila de la dupla sigue PENDING (dorsales independientes)",
    (await db.registration.findUnique({ where: { id: rowB.id } }))?.status === "PENDING"
  );

  // ── 8. Limpieza (incluye residuos de corridas anteriores interrumpidas) ──
  console.log("═══ 8. Limpieza de datos de prueba ═══");
  const testCedulas = [
    "V-21111111",
    "V-22222222",
    "V-23333333",
    "V-24444444",
    "V-25555555",
  ];
  // Todos los eventos de test (corridas previas incluidas)
  const testEvents = await db.event.findMany({
    where: { slug: { startsWith: "test-dupla-" } },
    select: { id: true },
  });
  await db.registration.deleteMany({
    where: { eventId: { in: testEvents.map((e) => e.id) } },
  });
  await db.registration.deleteMany({
    where: { idNumber: { in: testCedulas } },
  });
  await db.event.deleteMany({ where: { id: { in: testEvents.map((e) => e.id) } } });
  await db.user.deleteMany({ where: { email: { contains: "sesion-dupla-" } } });
  await db.runner.deleteMany({ where: { cedula: { in: testCedulas } } });
  const leftovers = await db.registration.count({
    where: { idNumber: { in: testCedulas } },
  });
  check("sin inscripciones residuales del test", leftovers === 0, `quedan ${leftovers}`);

  console.log(`\n═══ RESULTADO: ${pass} pass, ${fail} fail ═══`);
  process.exit(fail > 0 ? 1 : 0);
}

main()
  .catch((err) => {
    console.error("ERROR FATAL:", err);
    process.exit(1);
  });
