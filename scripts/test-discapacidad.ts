/**
 * Test: categoría DISCAPACIDAD por distancia (Task B)
 *
 * Ejecuta los route handlers reales contra la BD local (db/custom.db).
 * IMPORTANTE: correr con el runtime de Bun (el de tsx no carga exceljs, que usa
 * la ruta de export Excel que este test ejercita):
 *   bun scripts/test-discapacidad.ts
 *
 * Cobertura:
 *  B0. Helpers puros (lib/discapacidad): split, pick por género, canRegister,
 *      fila por defecto, poolForRunner, mensaje de rechazo.
 *  B1. withGuaranteedDiscapacidadRows (formulario admin): fila garantizada por
 *      pestaña, idempotente, no toca otras pestañas.
 *  B2. validateDistancesPayload: flag discapacidadEnabled normalizado.
 *  B3. API pública /categories: distances[].discapacidad + isDiscapacidad.
 *  B4. Registro público (handler real): discapacidad → categoría Discapacidad
 *      de SU pestaña, flag true, fecha de nacimiento REAL intacta; sin
 *      discapacidad → categoría por edad y flag false; distancia sin la
 *      categoría → 400; sin distancia → 400; variante F →Discapacidad F;
 *      fila eliminada → inscripción marcada sin bloquearse.
 *  B5. Registro grupal: participante en "Discapacidad" → flag true.
 *  B6. Inscripción rápida del admin: categoría Discapacidad → flag true.
 *  B7. Admin: POST /distances persiste discapacidadEnabled y lo conserva si
 *      un cliente viejo no envía el campo; bulk de categorías persiste
 *      isDiscapacidad y lo conserva si el campo no viene.
 *  B8. Lista admin (/api/admin/registrations) expone discapacidad; export
 *      Excel incluye la columna "Discapacidad".
 */
import { NextRequest } from "next/server";
import ExcelJS from "exceljs";

import {
  splitByDiscapacidad,
  pickDiscapacidadCategory,
  canRegisterDiscapacidad,
  defaultDiscapacidadRow,
  poolForRunner,
  discapacidadRejectionMessage,
  DISCAPACIDAD_CATEGORY_NAME,
} from "../src/lib/discapacidad";
import { validateDistancesPayload } from "../src/lib/distances";
import { withGuaranteedDiscapacidadRows } from "../src/app/admin/(protected)/eventos/nuevo/EventFormPage";
import { getDb } from "../src/lib/db";
import { createToken } from "../src/lib/auth";
import { createUserToken, USER_COOKIE } from "../src/lib/user-auth";
import { GET as categoriesGET } from "../src/app/api/events/[slug]/categories/route";
import { POST as registerPOST } from "../src/app/api/events/[slug]/register/route";
import { POST as groupPOST } from "../src/app/api/events/[slug]/register-group/route";
import { POST as distancesPOST } from "../src/app/api/admin/events/[id]/distances/route";
import { POST as bulkCategoriesPOST } from "../src/app/api/admin/events/[id]/categories/bulk/route";
import { POST as quickPOST } from "../src/app/api/admin/registrations/quick/route";
import { GET as registrationsGET } from "../src/app/api/admin/registrations/route";
import { GET as exportGET } from "../src/app/api/admin/export/inscripciones/route";

let pass = 0;
let fail = 0;

function check(desc: string, cond: boolean, extra?: unknown) {
  if (cond) {
    pass++;
    console.log(`  ✅ ${desc}`);
  } else {
    fail++;
    console.log(`  ❌ ${desc}${extra !== undefined ? " — " + JSON.stringify(extra).slice(0, 300) : ""}`);
  }
}

// IP distinta por petición: el límite anti-spam es 5 registros/min por IP
// (no se prueba el rate limit aquí, sino la lógica de Discapacidad)
let ipSeq = 0;
function nextIp() {
  ipSeq += 1;
  return `10.7.${Math.floor(ipSeq / 250) % 250}.${(ipSeq % 250) + 1}`;
}

function postReq(url: string, body: unknown, cookie?: string) {
  return new NextRequest(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": nextIp(),
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

function getReq(url: string, cookie?: string) {
  return new NextRequest(url, {
    method: "GET",
    headers: cookie ? { cookie } : {},
  });
}

const pad = (n: number) => String(n).padStart(2, "0");

function dob(ageYears: number): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() - ageYears);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

async function main() {
  console.log("═══ B0: helpers puros (lib/discapacidad) ═══");

  type Row = { id: string; name: string; gender: string; minAge: number; maxAge: number; isDiscapacidad?: boolean };
  const mix: Row = { id: "mix", name: "Discapacidad", gender: "MIXTO", minAge: 0, maxAge: 99, isDiscapacidad: true };
  const fem: Row = { id: "f", name: "Discapacidad Femenina", gender: "F", minAge: 0, maxAge: 99, isDiscapacidad: true };
  const masc: Row = { id: "m", name: "Discapacidad Masculina", gender: "M", minAge: 0, maxAge: 99, isDiscapacidad: true };
  const libre: Row = { id: "l", name: "Libre Masculino", gender: "M", minAge: 18, maxAge: 99 };
  const pool = [libre, mix, fem];

  const split = splitByDiscapacidad(pool);
  check("split: 2 Discapacidad / 1 normal", split.discapacidad.length === 2 && split.normales.length === 1);
  check("split: tolera isDiscapacidad ausente", splitByDiscapacidad([libre]).discapacidad.length === 0);

  check("pick F → variante Femenina (género exacto)", pickDiscapacidadCategory(pool, "F")?.id === "f");
  check("pick M sin variante M → Mixto", pickDiscapacidadCategory(pool, "M")?.id === "mix");
  check("pick con M y F → exacto M", pickDiscapacidadCategory([...pool, masc], "M")?.id === "m");
  check("pick sin Discapacidad → null", pickDiscapacidadCategory([libre], "F") === null);
  check("pick género vacío → Mixto (abierta)", pickDiscapacidadCategory(pool, "")?.id === "mix");

  check("canRegister: true solo con distancia habilitada y discapacidad=true", canRegisterDiscapacidad({ discapacidadEnabled: true }, true) === true);
  check("canRegister: distancia sin la categoría → false", canRegisterDiscapacidad({ discapacidadEnabled: false }, true) === false);
  check("canRegister: sin distancia → false", canRegisterDiscapacidad(null, true) === false);
  check("canRegister: sin declarar → false (no es error)", canRegisterDiscapacidad(null, false) === false);

  const row = defaultDiscapacidadRow("12.5");
  check("fila por defecto: Discapacidad / MIXTO / 0–99 / precio / flag", row.name === DISCAPACIDAD_CATEGORY_NAME && row.gender === "MIXTO" && row.minAge === 0 && row.maxAge === 99 && row.price === "12.5" && row.isDiscapacidad === true);

  check("poolForRunner sin discapacidad excluye Discapacidad", poolForRunner(pool, false).every((c) => c.id === "l"));
  check("poolForRunner con discapacidad = solo Discapacidad", poolForRunner(pool, true).length === 2 && poolForRunner(pool, true).every((c) => c.isDiscapacidad));

  check("rechazo: sin distancia", !!discapacidadRejectionMessage(null, true));
  check("rechazo: distancia sin la categoría", /no tiene la categoría Discapacidad/.test(discapacidadRejectionMessage({ label: "10K", discapacidadEnabled: false }, true) || ""));
  check("sin rechazo cuando está habilitada", discapacidadRejectionMessage({ label: "5K", discapacidadEnabled: true }, true) === null);
  check("sin rechazo cuando no declara", discapacidadRejectionMessage(null, false) === null);

  console.log("═══ B1: withGuaranteedDiscapacidadRows (formulario admin) ═══");
  const baseRows = [{ name: "Libre", minAge: 0, maxAge: 99, gender: "M", distanceKm: "", price: "10", bibStart: "", bibEnd: "", distanceKey: "d1" }];
  const g1 = withGuaranteedDiscapacidadRows(baseRows, [
    { key: "d1", discapacidad: true, price: "10" },
    { key: "d2", discapacidad: false, price: "10" },
  ]);
  check("agrega UNA fila Discapacidad en la pestaña habilitada", g1.length === 2 && g1.filter((r) => r.isDiscapacidad).length === 1);
  const added = g1.find((r) => r.isDiscapacidad)!;
  check("fila agregada pertenece a esa pestaña, sin lote, precio de la pestaña", added.distanceKey === "d1" && added.bibStart === "" && added.price === "10");
  check("idempotente: misma referencia si nada falta", withGuaranteedDiscapacidadRows(g1, [{ key: "d1", discapacidad: true, price: "10" }]) === g1);
  check("no agrega en pestañas sin la categoría", withGuaranteedDiscapacidadRows(baseRows, [{ key: "d1", discapacidad: false, price: "10" }]) === baseRows);
  const g2 = withGuaranteedDiscapacidadRows(baseRows, [
    { key: "d1", discapacidad: true, price: "10" },
    { key: "d2", discapacidad: true, price: "20" },
  ]);
  check("dos pestañas habilitadas → una fila por pestaña", g2.filter((r) => r.isDiscapacidad).length === 2 && g2.some((r) => r.distanceKey === "d2" && r.price === "20"));

  console.log("═══ B2: validateDistancesPayload — discapacidadEnabled ═══");
  const v = validateDistancesPayload([
    { label: "5K", discapacidadEnabled: true },
    { label: "10K" },
    { label: "21K", discapacidadEnabled: 1 },
    { label: "42K", discapacidadEnabled: "yes" },
  ]);
  check("ok y normalizado (true/false/1→true/'yes'→false)", v.ok && v.rows?.map((r) => r.discapacidadEnabled).join(",") === "true,false,true,false", v.rows?.map((r) => r.discapacidadEnabled));

  console.log("═══ B3-B8: BD + handlers reales ═══");
  const prisma = await getDb();
  const ts = Date.now();
  const slug = `test-discapacidad-${ts}`;
  const suffix = String(ts).slice(-7);

  // Evento de prueba con 2 distancias: 5K (Discapacidad activada) y 10K (sin)
  const event = await prisma.event.create({
    data: {
      title: "Test Discapacidad",
      slug,
      sportType: "running",
      date: new Date(Date.now() + 30 * 24 * 3600 * 1000),
      location: "Caracas",
      distance: "5K, 10K",
      price: 10,
      maxParticipants: 500,
      status: "upcoming",
    },
  });
  const d5 = await prisma.eventDistance.create({
    data: { eventId: event.id, label: "5K", distanceKm: 5, price: 10, sortOrder: 0, active: true, discapacidadEnabled: true },
  });
  const d10 = await prisma.eventDistance.create({
    data: { eventId: event.id, label: "10K", distanceKm: 10, price: 15, sortOrder: 1, active: true, discapacidadEnabled: false },
  });
  const cLibreM = await prisma.category.create({
    data: { eventId: event.id, name: "Libre Masculino", gender: "M", minAge: 18, maxAge: 99, price: 10, distanceId: d5.id, sortOrder: 0 },
  });
  const cLibreF = await prisma.category.create({
    data: { eventId: event.id, name: "Libre Femenino", gender: "F", minAge: 18, maxAge: 99, price: 10, distanceId: d5.id, sortOrder: 1 },
  });
  const cDiscMix = await prisma.category.create({
    data: { eventId: event.id, name: "Discapacidad", gender: "MIXTO", minAge: 0, maxAge: 99, price: 5, distanceId: d5.id, sortOrder: 2, isDiscapacidad: true },
  });
  const c10 = await prisma.category.create({
    data: { eventId: event.id, name: "Libre 10K", gender: "MIXTO", minAge: 18, maxAge: 99, price: 15, distanceId: d10.id, sortOrder: 0 },
  });

  // Usuario de comunidad con sesión (el registro público la exige)
  const user = await prisma.user.create({
    data: { email: `test-disc-${ts}@vbr-test.local`, passwordHash: "x:y", nombre: "Test Discapacidad" },
  });
  const userCookie = `${USER_COOKIE}=${createUserToken(user.id)}`;
  const adminCookie = `admin_token=${createToken()}`;

  const baseBody = {
    firstName: "Ana",
    lastName: "Perez",
    email: `ana-${ts}@vbr-test.local`,
    phone: "04141234567",
    idNumber: `V-28${suffix}`,
    gender: "F",
    dateOfBirth: dob(34),
    shirtSize: "",
    category: "Discapacidad",
    team: "",
    emergencyContact: "Luis Perez",
    emergencyPhone: "04147654321",
    emergRelation: "Esposo",
    estado: "Miranda",
    ciudad: "Los Teques",
    paymentMethod: "efectivo",
    paymentRef: `REF-DISC-${ts}-1`,
    waiverAccepted: true,
    distanceId: d5.id,
    discapacidad: true,
  };

  try {
    // ── B3: API pública de categorías ──
    const catRes = await categoriesGET(getReq(`http://localhost:3100/api/events/${slug}/categories`), { params: Promise.resolve({ slug }) });
    const catJson = await catRes.json();
    check("/categories: 200", catRes.status === 200);
    const pub5 = (catJson.distances || []).find((d: { id: string }) => d.id === d5.id);
    const pub10 = (catJson.distances || []).find((d: { id: string }) => d.id === d10.id);
    check("/categories: 5K expone discapacidad=true", pub5?.discapacidad === true, pub5);
    check("/categories: 10K expone discapacidad=false", pub10?.discapacidad === false, pub10);
    const pubDisc = (catJson.categories || []).find((c: { id: string }) => c.id === cDiscMix.id);
    const pubLibre = (catJson.categories || []).find((c: { id: string }) => c.id === cLibreM.id);
    check("/categories: categoría Discapacidad con isDiscapacidad=true", pubDisc?.isDiscapacidad === true, pubDisc);
    check("/categories: categoría normal con isDiscapacidad=false", pubLibre?.isDiscapacidad === false, pubLibre);

    // ── B4: registro público ──
    const regParams = { params: Promise.resolve({ slug }) };
    const r1 = await registerPOST(postReq(`http://localhost:3100/api/events/${slug}/register`, baseBody, userCookie), regParams);
    const j1 = await r1.json();
    check("registro con discapacidad → 201", r1.status === 201, j1);
    check("…queda en la categoría Discapacidad de SU pestaña", j1.categoryId === cDiscMix.id && j1.category === "Discapacidad" && j1.distanceId === d5.id, { cat: j1.category, cid: j1.categoryId });
    check("…flag discapacidad=true", j1.discapacidad === true);
    check("…fecha de nacimiento REAL intacta (34 años)", j1.dateOfBirth === baseBody.dateOfBirth && j1.gender === "F", j1.dateOfBirth);
    check("…precio de la categoría Discapacidad (5), no el de la pestaña (10)", j1.totalAmount === 5, j1.totalAmount);

    // Sin declarar discapacidad → categoría por edad/género, flag false
    const body2 = { ...baseBody, idNumber: `V-28${Number(suffix) + 1}`, email: `bea-${ts}@vbr-test.local`, firstName: "Bea", paymentRef: `REF-DISC-${ts}-2`, discapacidad: false, category: "Libre Femenino" };
    const r2 = await registerPOST(postReq(`http://localhost:3100/api/events/${slug}/register`, body2, userCookie), regParams);
    const j2 = await r2.json();
    check("sin discapacidad → 201 en Libre Femenino", r2.status === 201 && j2.categoryId === cLibreF.id, j2);
    check("…flag discapacidad=false", j2.discapacidad === false);

    // Discapacidad en una distancia que NO la tiene → 400
    const body3 = { ...baseBody, idNumber: `V-28${Number(suffix) + 2}`, email: `car-${ts}@vbr-test.local`, firstName: "Carla", distanceId: d10.id, category: "Libre 10K" };
    const r3 = await registerPOST(postReq(`http://localhost:3100/api/events/${slug}/register`, body3, userCookie), regParams);
    const j3 = await r3.json();
    check("discapacidad en distancia sin la categoría → 400", r3.status === 400 && /no tiene la categoría Discapacidad/.test(j3.error || ""), j3);
    check("…no se creó la inscripción rechazada", (await prisma.registration.count({ where: { eventId: event.id, idNumber: body3.idNumber } })) === 0);

    // Sin distancia + discapacidad → 400
    const body4 = { ...baseBody, idNumber: `V-28${Number(suffix) + 3}`, email: `dan-${ts}@vbr-test.local`, firstName: "Dana", distanceId: undefined, category: "" };
    const r4 = await registerPOST(postReq(`http://localhost:3100/api/events/${slug}/register`, body4, userCookie), regParams);
    check("discapacidad sin distancia → 400", r4.status === 400, await r4.json());

    // Variante femenina: al crear "Discapacidad Femenina" la mujer va ahí
    const cDiscF = await prisma.category.create({
      data: { eventId: event.id, name: "Discapacidad Femenina", gender: "F", minAge: 0, maxAge: 99, price: 5, distanceId: d5.id, sortOrder: 3, isDiscapacidad: true },
    });
    const body5 = { ...baseBody, idNumber: `V-28${Number(suffix) + 4}`, email: `ela-${ts}@vbr-test.local`, firstName: "Ela", paymentRef: `REF-DISC-${ts}-5`, category: "" };
    const r5 = await registerPOST(postReq(`http://localhost:3100/api/events/${slug}/register`, body5, userCookie), regParams);
    const j5 = await r5.json();
    check("con variante F, una mujer cae en Discapacidad Femenina (sin nombre del cliente)", r5.status === 201 && j5.categoryId === cDiscF.id && j5.category === "Discapacidad Femenina", j5);
    check("…flag true y fecha real intacta", j5.discapacidad === true && j5.dateOfBirth === baseBody.dateOfBirth);

    // Hombre → variante M si existe, si no Mixto
    const body6 = { ...baseBody, idNumber: `V-28${Number(suffix) + 5}`, email: `ivo-${ts}@vbr-test.local`, firstName: "Ivo", gender: "M", paymentRef: `REF-DISC-${ts}-6` };
    const r6 = await registerPOST(postReq(`http://localhost:3100/api/events/${slug}/register`, body6, userCookie), regParams);
    const j6 = await r6.json();
    check("hombre sin variante M → Discapacidad (Mixto), no la Femenina", r6.status === 201 && j6.categoryId === cDiscMix.id, j6);

    // Sin sesión → 401 (no se cambia la regla de acceso)
    const r6b = await registerPOST(postReq(`http://localhost:3100/api/events/${slug}/register`, { ...baseBody, idNumber: `V-28${Number(suffix) + 9}` }), regParams);
    check("sin sesión sigue siendo 401", r6b.status === 401);

    // Fila Discapacidad eliminada por el organizador: la inscripción NO se bloquea
    await prisma.category.delete({ where: { id: cDiscF.id } });
    const body7 = { ...baseBody, idNumber: `V-28${Number(suffix) + 6}`, email: `gia-${ts}@vbr-test.local`, firstName: "Gia", paymentRef: `REF-DISC-${ts}-7`, category: "Discapacidad Femenina" };
    const r7 = await registerPOST(postReq(`http://localhost:3100/api/events/${slug}/register`, body7, userCookie), regParams);
    const j7 = await r7.json();
    check("fila borrada: aún hay Mixto → cae en Discapacidad (Mixto)", r7.status === 201 && j7.categoryId === cDiscMix.id, j7);
    const cDiscMix2Id = cDiscMix.id;
    await prisma.category.update({ where: { id: cDiscMix2Id }, data: { isDiscapacidad: false, name: "Otra" } });
    const body8 = { ...baseBody, idNumber: `V-28${Number(suffix) + 7}`, email: `hel-${ts}@vbr-test.local`, firstName: "Helena", paymentRef: `REF-DISC-${ts}-8`, category: "" };
    const r8 = await registerPOST(postReq(`http://localhost:3100/api/events/${slug}/register`, body8, userCookie), regParams);
    const j8 = await r8.json();
    check("sin ninguna fila Discapacidad: 201, marcada, categoryId null, nombre 'Discapacidad'", r8.status === 201 && j8.discapacidad === true && j8.categoryId === null && j8.category === DISCAPACIDAD_CATEGORY_NAME, j8);
    check("…precio = precio de la pestaña (10)", j8.totalAmount === 10, j8.totalAmount);

    // ── Categoría Discapacidad nueva en 5K (la original fue renombrada en B4):
    // la usan el registro grupal (B5) y la inscripción rápida (B6) ──
    const cDiscQuick = await prisma.category.create({
      data: { eventId: event.id, name: "Discapacidad Rápida", gender: "MIXTO", minAge: 0, maxAge: 99, price: 5, distanceId: d5.id, sortOrder: 9, isDiscapacidad: true },
    });

    // ── B5: registro grupal ──
    const gRes = await groupPOST(
      postReq(
        `http://localhost:3100/api/events/${slug}/register-group`,
        {
          participants: [
            { firstName: "Grupo", lastName: "Uno", idNumber: `V-29${suffix}1`, gender: "F", dateOfBirth: dob(30), shirtSize: "", category: cDiscQuick.name },
            { firstName: "Grupo", lastName: "Dos", idNumber: `V-29${suffix}2`, gender: "M", dateOfBirth: dob(40), shirtSize: "", category: "Libre Masculino" },
          ],
          email: `grupo-${ts}@vbr-test.local`,
          phone: "04141234567",
          emergencyContact: "X",
          emergencyPhone: "04141234568",
          paymentMethod: "efectivo",
          paymentRef: `REF-GRP-${ts}`,
          waiverAccepted: true,
          distanceId: d5.id,
        },
        userCookie
      ),
      regParams
    );
    const gj = await gRes.json();
    const grpRegs = await prisma.registration.findMany({ where: { eventId: event.id, idNumber: { startsWith: `V-29${suffix}` } } });
    check("grupal: 201 y 2 inscritos", gRes.status === 201 && grpRegs.length === 2, gRes.status === 201 ? undefined : gj);
    const gDisc = grpRegs.find((r) => r.idNumber === `V-29${suffix}1`);
    const gNorm = grpRegs.find((r) => r.idNumber === `V-29${suffix}2`);
    check("grupal: participante en una categoría Discapacidad → flag true", gDisc?.discapacidad === true && gDisc?.category === cDiscQuick.name && gDisc?.categoryId === cDiscQuick.id, gDisc && { d: gDisc.discapacidad, c: gDisc.category });
    check("grupal: participante normal → flag false", gNorm?.discapacidad === false);

    // ── B6: inscripción rápida del admin ──
    const qRes = await quickPOST(
      postReq(
        `http://localhost:3100/api/admin/registrations/quick`,
        { eventId: event.id, firstName: "Rapido", lastName: "Disc", idNumber: `V-30${suffix}`, gender: "M", dateOfBirth: dob(25), categoryId: cDiscQuick.id, paymentMethod: "efectivo" },
        adminCookie
      )
    );
    const qj = await qRes.json();
    check("rápida: 201 y flag discapacidad=true", qRes.status === 201 && qj.discapacidad === true, qRes.status === 201 ? qj.discapacidad : qj);

    // ── B7: admin distancias + bulk de categorías ──
    const distRes = await distancesPOST(
      postReq(
        `http://localhost:3100/api/admin/events/${event.id}/distances`,
        {
          distances: [
            { id: d5.id, label: "5K", distanceKm: 5, maxParticipants: 0, price: 10, active: true, currency: "", discapacidadEnabled: false },
            { id: d10.id, label: "10K", distanceKm: 10, maxParticipants: 0, price: 15, active: true, currency: "", discapacidadEnabled: true },
          ],
          deleteIds: [],
        },
        adminCookie
      ),
      { params: Promise.resolve({ id: event.id }) }
    );
    const dj = await distRes.json();
    check("distancias: 201 y flags persistidos (5K off, 10K on)", distRes.status === 201 && dj.distances?.find((d: { id: string }) => d.id === d5.id)?.discapacidad === false && dj.distances?.find((d: { id: string }) => d.id === d10.id)?.discapacidad === true, dj);
    // Cliente viejo sin el campo → se conserva
    const distRes2 = await distancesPOST(
      postReq(`http://localhost:3100/api/admin/events/${event.id}/distances`, { distances: [{ id: d10.id, label: "10K", distanceKm: 10, maxParticipants: 0, price: 15, active: true, currency: "" }] }, adminCookie),
      { params: Promise.resolve({ id: event.id }) }
    );
    const after10 = await prisma.eventDistance.findUnique({ where: { id: d10.id } });
    check("distancias: cliente viejo sin el campo conserva el valor", distRes2.status === 201 && after10?.discapacidadEnabled === true);

    const bulkRes = await bulkCategoriesPOST(
      postReq(`http://localhost:3100/api/admin/events/${event.id}/categories/bulk`, {
        categories: [
          { name: "Libre Masculino", minAge: 18, maxAge: 99, gender: "M", distanceId: d5.id, price: 10, orden: 0 },
          { name: "Otra", minAge: 0, maxAge: 99, gender: "MIXTO", distanceId: d5.id, price: 5, orden: 1, isDiscapacidad: true },
          { name: "Libre 10K", minAge: 18, maxAge: 99, gender: "MIXTO", distanceId: d10.id, price: 15, orden: 2 },
        ],
      }, adminCookie),
      { params: Promise.resolve({ id: event.id }) }
    );
    const bulkFlag = await prisma.category.findUnique({ where: { id: cDiscMix.id } });
    check("bulk: 201 y isDiscapacidad persistido (ID conservado)", bulkRes.status === 201 && bulkFlag?.isDiscapacidad === true && bulkFlag?.name === "Otra", bulkFlag);
    // Cliente viejo sin el campo → conserva true
    const bulkRes2 = await bulkCategoriesPOST(
      postReq(`http://localhost:3100/api/admin/events/${event.id}/categories/bulk`, {
        categories: [
          { name: "Libre Masculino", minAge: 18, maxAge: 99, gender: "M", distanceId: d5.id, price: 10, orden: 0 },
          { name: "Otra", minAge: 0, maxAge: 99, gender: "MIXTO", distanceId: d5.id, price: 5, orden: 1 },
        ],
      }, adminCookie),
      { params: Promise.resolve({ id: event.id }) }
    );
    const bulkFlag2 = await prisma.category.findUnique({ where: { id: cDiscMix.id } });
    check("bulk: cliente viejo sin el campo conserva isDiscapacidad=true", bulkRes2.status === 201 && bulkFlag2?.isDiscapacidad === true);

    // ── B8: lista admin + export ──
    const listRes = await registrationsGET(getReq(`http://localhost:3100/api/admin/registrations?eventId=${event.id}&limit=50`, adminCookie));
    const listJson = await listRes.json();
    const listed = (listJson.registrations || []).find((r: { idNumber: string }) => r.idNumber === baseBody.idNumber);
    check("lista admin: expone discapacidad=true en la inscripción", listRes.status === 200 && listed?.discapacidad === true, listed && listed.discapacidad);
    const listedNormal = (listJson.registrations || []).find((r: { idNumber: string }) => r.idNumber === body2.idNumber);
    check("lista admin: inscripción normal con discapacidad=false", listedNormal?.discapacidad === false);

    const expRes = await exportGET(getReq(`http://localhost:3100/api/admin/export/inscripciones?eventId=${event.id}`, adminCookie));
    check("export Excel: 200", expRes.status === 200);
    const buf = Buffer.from(await expRes.arrayBuffer());
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as never); // tipado de exceljs espera el Buffer global
    const sheet = wb.worksheets[0];
    const headerCells: string[] = [];
    sheet.getRow(1).eachCell((c) => headerCells.push(String(c.value)));
    const discCol = headerCells.indexOf("Discapacidad") + 1;
    check("export Excel: columna 'Discapacidad' después de 'Categoría'", discCol === headerCells.indexOf("Categoría") + 2, headerCells);
    let sawSi = false;
    let sawNo = false;
    sheet.eachRow((row, n) => {
      if (n === 1) return;
      const v = String(row.getCell(discCol).value);
      if (v === "Sí") sawSi = true;
      if (v === "No") sawNo = true;
    });
    check("export Excel: filas con 'Sí' (discapacidad) y 'No' (normal)", sawSi && sawNo);
  } finally {
    // Limpieza del evento de prueba (todo lo creado aquí es efímero)
    await prisma.registration.deleteMany({ where: { eventId: event.id } }).catch(() => {});
    await prisma.runner.deleteMany({ where: { cedula: { contains: suffix } } }).catch(() => {});
    await prisma.category.deleteMany({ where: { eventId: event.id } }).catch(() => {});
    await prisma.eventDistance.deleteMany({ where: { eventId: event.id } }).catch(() => {});
    await prisma.event.delete({ where: { id: event.id } }).catch(() => {});
    await prisma.user.delete({ where: { id: user.id } }).catch(() => {});
  }

  console.log(`\n═══ RESULTADO: ${pass} pass, ${fail} fail ═══`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("FALLO INESPERADO:", e);
  process.exit(1);
});
