/**
 * GET  /api/auth/me  — Datos de la sesión + ficha del Runner vinculado.
 * PATCH /api/auth/me — Actualiza la ficha (personal, médica, emergencia)
 *                      y vincula un Runner por cédula si aún no hay ninguno.
 *
 * PRIVACIDAD: devuelve EXCLUSIVAMENTE los datos del usuario autenticado.
 * Si no hay sesión responde 401. Nunca expone datos de otros corredores.
 */
import { NextRequest, NextResponse } from "next/server";
import { db, getDb } from "@/lib/db";
import { getSessionUser, normalizeCedula } from "@/lib/user-auth";
import { cedulaVariants, finalizeDocument, inferDocumentType } from "@/lib/cedula";

// Campos seleccionables de la ficha Runner (son los del propio usuario,
// mostrados en Mi Perfil y reutilizados para auto-completar inscripciones)
const RUNNER_SELECT = {
  id: true,
  cedula: true,
  documentType: true,
  nombres: true,
  apellidos: true,
  fechaNacimiento: true,
  genero: true,
  email: true,
  telefono: true,
  pais: true,
  estado: true,
  ciudad: true,
  direccion: true,
  team: true,
  tallaFranela: true,
  licenciaFederativa: true,
  grupoSanguineo: true,
  alergiasCondiciones: true,
  contactoEmergenciaNombre: true,
  contactoEmergenciaTelefono: true,
  contactoEmergenciaParentesco: true,
} as const;

export async function GET(request: NextRequest) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ user: null, runner: null }, { status: 401 });
  }

  const runner = session.runnerId
    ? await db.runner.findUnique({
        where: { id: session.runnerId },
        select: RUNNER_SELECT,
      })
    : null;

  return NextResponse.json({
    user: {
      id: session.id,
      email: session.email,
      nombre: session.nombre,
      role: session.role,
    },
    runner,
    linked: Boolean(runner),
  });
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await getSessionUser(request);
    if (!session) {
      return NextResponse.json(
        { error: "Debes iniciar sesión" },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
    }

    // ── Vinculación de Runner por cédula (si la cuenta aún no tiene) ──
    let runnerCreated = false;
    // Tipo de documento elegido (V/E/P/Otro) para el documento que se guarda
    const docTypeReq =
      typeof body.documentType === "string"
        ? body.documentType.trim().toUpperCase()
        : "";
    const docTypeValido = [
      "CEDULA",
      "EXTRANJERO",
      "PASAPORTE",
      "OTRO",
    ].includes(docTypeReq)
      ? docTypeReq
      : "";
    if (
      typeof body.cedula === "string" &&
      body.cedula.trim() &&
      !session.runnerId
    ) {
      const cedula = normalizeCedula(body.cedula);
      if (cedula.length >= 5) {
        // Búsqueda TOLERANTE por variantes de formato: el histórico guarda la
        // cédula tal como se escribió al inscribirse ("V12345678",
        // "12345678", "V-12345678", "12.345.678"…) — el número es el mismo,
        // solo cambia cómo quedó guardado. Comparar solo la convención
        // canónica dejaba fichas históricas sin vincular (caso George
        // Cardenas / Mi Perfil: "Vincula tu cédula para desplegar tu
        // historial"). Acepta tanto 12345678 como V-12345678 o E-12345678.
        const variants = cedulaVariants(body.cedula);
        let runner =
          variants.length > 0
            ? await db.runner.findFirst({
                where: { OR: variants.map((cedula) => ({ cedula })) },
              })
            : null;
        if (!runner) {
          // Atleta NUEVO (sin histórico VBR): la cédula se guarda IGUAL en su
          // perfil de atleta — queda vinculada a su cuenta para que complete
          // su ficha e inscriba sin quedarse bloqueado con "no encontramos
          // esa cédula". Datos semilla: nombre de la cuenta + su correo; la
          // fecha placeholder es el mismo patrón de la inscripción rápida y
          // se corrige en la ficha (Información Personal).
          try {
            const nombreParts = (session.nombre || "").trim().split(/\s+/);
            // Tipo de documento efectivo: el enviado (V/E/P/Otro) o el
            // INFERIDO del valor escrito — un pasaporte "AB123456" o una
            // extranjería "E12345678" ya no se clasifican como cédula V
            // (los dígitos pelados siguen el default histórico CEDULA → V).
            const docTypeEfectivo =
              docTypeValido || inferDocumentType(body.cedula);
            runner = await db.runner.create({
              data: {
                // Documento canónico con la letra del tipo elegido si el
                // usuario escribió solo dígitos ("12345678" → "V12345678")
                cedula: finalizeDocument(docTypeEfectivo, body.cedula),
                documentType: docTypeEfectivo,
                nombres: nombreParts[0] || "Atleta",
                apellidos: nombreParts.slice(1).join(" "),
                fechaNacimiento: new Date("1990-01-01T12:00:00.000Z"),
                genero: "",
                email: session.email,
              },
            });
            runnerCreated = true;
          } catch (err) {
            // P2002: otro proceso creó el Runner con esa cédula en paralelo
            // (índice único) → se rebusca por variantes y continúa el vínculo
            // normal; si tampoco aparece, error honesto al cliente.
            if (
              !String(err).includes("P2002") &&
              !String(err).includes("Unique constraint")
            ) {
              throw err;
            }
            runner = await db.runner.findFirst({
              where: { OR: variants.map((cedula) => ({ cedula })) },
            });
            if (!runner) {
              return NextResponse.json(
                {
                  error:
                    "No pudimos registrar la cédula en este momento. Intenta de nuevo.",
                },
                { status: 500 }
              );
            }
          }
        }
        const taken = await db.user.findFirst({
          where: { runnerId: runner.id, NOT: { id: session.id } },
        });
        if (taken) {
          return NextResponse.json(
            {
              error:
                "Esta cédula ya pertenece a otro usuario registrado. Si es tuya, inicia sesión con esa cuenta o escríbenos por WhatsApp para revisar el caso.",
            },
            { status: 409 }
          );
        }
        // Normalizar AL GUARDAR: si el Runner histórico quedó con otro formato
        // ("V-12345678", "12.345.678"…), su cédula se reescribe a la
        // convención canónica SIEMPRE que ningún otro Runner tenga ya la
        // forma canónica (gemelo del histórico con formatos mezclados). Las
        // inscripciones apuntan por id, así que el cambio no rompe vínculos,
        // y las búsquedas exactas futuras (auto-completado del wizard, upsert
        // por cédula) pasan a encontrarlo sin depender de variantes.
        if (runner.cedula !== cedula) {
          try {
            const canonTaken = await db.runner.findUnique({
              where: { cedula },
            });
            if (!canonTaken || canonTaken.id === runner.id) {
              await db.runner.update({
                where: { id: runner.id },
                data: { cedula },
              });
            }
          } catch {
            // La normalización es una mejora: nunca bloquea la vinculación
          }
        }
        await db.user.update({
          where: { id: session.id },
          data: { runnerId: runner.id },
        });
        session.runnerId = runner.id;
      }
    }

    // ── Correo de la cuenta (acceso) — editable con unicidad ──
    // La sesión NO se rompe (la cookie guarda el id del usuario, no el
    // correo) y se invalidan los enlaces de recuperación pendientes.
    if (typeof body.email === "string" && body.email.trim()) {
      const emailReq = body.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailReq)) {
        return NextResponse.json(
          { error: "El correo no tiene un formato válido" },
          { status: 400 }
        );
      }
      if (emailReq !== session.email) {
        const taken = await db.user.findFirst({
          where: { email: emailReq, NOT: { id: session.id } },
        });
        if (taken) {
          return NextResponse.json(
            { error: "Ese correo ya pertenece a otra cuenta registrada." },
            { status: 409 }
          );
        }
        await db.user.update({
          where: { id: session.id },
          data: { email: emailReq },
        });
        await db.passwordResetToken.updateMany({
          where: { userId: session.id, usedAt: null },
          data: { usedAt: new Date() },
        });
        session.email = emailReq; // respuesta fresca sin releer
      }
    }

    // ── Edición del documento del atleta ya vinculado ──
    // Unicidad tolerante por variantes + sincronización de inscripciones
    // (mismo criterio que la ficha editable del panel admin): si el atleta
    // cambia su cédula, sus inscripciones que la guardaron como texto
    // (recipientCedula/idNumber) se actualizan para que "Mis inscripciones"
    // y las búsquedas por cédula sigan funcionando.
    if (
      session.runnerId &&
      typeof body.cedula === "string" &&
      body.cedula.trim()
    ) {
      const runnerActual = await db.runner.findUnique({
        where: { id: session.runnerId },
        select: { id: true, cedula: true },
      });
      if (runnerActual) {
        const cedulaFinal = finalizeDocument(
          docTypeValido || inferDocumentType(body.cedula),
          body.cedula
        );
        // Si lo escrito es la MISMA cédula en otro formato (variante), no es
        // un cambio: no se toca nada (evita bloquear por gemelos históricos
        // guardados con puntuación o sin letra)
        const mismaVariante = cedulaVariants(body.cedula).includes(
          runnerActual.cedula
        );
        if (cedulaFinal && !mismaVariante) {
          if (cedulaFinal.length < 5) {
            return NextResponse.json(
              { error: "El documento debe tener al menos 5 caracteres" },
              { status: 400 }
            );
          }
          const variants = cedulaVariants(cedulaFinal);
          const taken = variants.length
            ? await db.runner.findFirst({
                where: {
                  OR: variants.map((v) => ({ cedula: v })),
                  NOT: { id: runnerActual.id },
                },
              })
            : null;
          if (taken) {
            return NextResponse.json(
              {
                error: `El documento ${cedulaFinal} ya pertenece a otro atleta registrado (${taken.nombres} ${taken.apellidos}).`,
              },
              { status: 409 }
            );
          }
          await db.runner.update({
            where: { id: runnerActual.id },
            data: { cedula: cedulaFinal },
          });
          const scope = [
            { runnerId: runnerActual.id },
            { runnerId: null },
          ];
          await db.registration.updateMany({
            where: { recipientCedula: runnerActual.cedula, OR: scope },
            data: { recipientCedula: cedulaFinal },
          });
          await db.registration.updateMany({
            where: { idNumber: runnerActual.cedula, OR: scope },
            data: { idNumber: cedulaFinal },
          });
        }
      }
    }

    // ── Nombre a mostrar de la cuenta ──
    if (typeof body.nombre === "string" && body.nombre.trim()) {
      await db.user.update({
        where: { id: session.id },
        data: { nombre: body.nombre.trim().slice(0, 120) },
      });
    }

    // ── Actualización de la ficha Runner ──
    const clean = (v: unknown, max = 160) =>
      typeof v === "string" ? v.trim().slice(0, max) : undefined;

    const runnerData: Record<string, string> = {};
    const nombres = clean(body.nombres, 80);
    const apellidos = clean(body.apellidos, 80);
    const telefono = clean(body.telefono, 40);
    const estado = clean(body.estado, 60);
    const ciudad = clean(body.ciudad, 80);
    const direccion = clean(body.direccion, 240);
    const team = clean(body.team, 120);
    const tallaFranela = clean(body.tallaFranela, 8);
    const grupoSanguineo = clean(body.grupoSanguineo, 8);
    const alergiasCondiciones = clean(body.alergiasCondiciones, 400);
    const contactoEmergenciaNombre = clean(body.contactoEmergenciaNombre, 120);
    const contactoEmergenciaTelefono = clean(body.contactoEmergenciaTelefono, 40);
    const contactoEmergenciaParentesco = clean(body.contactoEmergenciaParentesco, 60);
    const genero = clean(body.genero, 1);
    const fechaNacimiento = clean(body.fechaNacimiento, 10);
    const paisReq = clean(body.pais, 60);

    if (nombres) runnerData.nombres = nombres;
    if (apellidos) runnerData.apellidos = apellidos;
    if (telefono !== undefined) runnerData.telefono = telefono;
    if (estado !== undefined) runnerData.estado = estado;
    if (ciudad !== undefined) runnerData.ciudad = ciudad;
    if (direccion !== undefined) runnerData.direccion = direccion;
    if (team !== undefined) runnerData.team = team;
    if (tallaFranela !== undefined) runnerData.tallaFranela = tallaFranela;
    if (grupoSanguineo !== undefined) runnerData.grupoSanguineo = grupoSanguineo;
    if (alergiasCondiciones !== undefined)
      runnerData.alergiasCondiciones = alergiasCondiciones;
    if (contactoEmergenciaNombre !== undefined)
      runnerData.contactoEmergenciaNombre = contactoEmergenciaNombre;
    if (contactoEmergenciaTelefono !== undefined)
      runnerData.contactoEmergenciaTelefono = contactoEmergenciaTelefono;
    if (contactoEmergenciaParentesco !== undefined)
      runnerData.contactoEmergenciaParentesco = contactoEmergenciaParentesco;
    if (genero === "M" || genero === "F") runnerData.genero = genero;
    // Tipo de documento y país: se actualizan si el front los envió
    if (docTypeValido) runnerData.documentType = docTypeValido;
    if (paisReq) runnerData.pais = paisReq;
    if (fechaNacimiento && /^\d{4}-\d{2}-\d{2}$/.test(fechaNacimiento)) {
      // Prisma espera un Date real para el campo DateTime; mediodía UTC para
      // evitar corrimientos de zona horaria al guardar.
      (runnerData as Record<string, unknown>).fechaNacimiento = new Date(
        `${fechaNacimiento}T12:00:00.000Z`
      );
    }

    let runner = null;
    if (session.runnerId && Object.keys(runnerData).length > 0) {
      runner = await db.runner.update({
        where: { id: session.runnerId },
        data: runnerData,
        select: RUNNER_SELECT,
      });
    } else if (session.runnerId) {
      runner = await db.runner.findUnique({
        where: { id: session.runnerId },
        select: RUNNER_SELECT,
      });
    }

    const user = await db.user.findUnique({
      where: { id: session.id },
      select: { id: true, email: true, nombre: true, role: true, runnerId: true },
    });

    return NextResponse.json({
      ok: true,
      user,
      runner,
      linked: Boolean(runner),
      // true = el atleta NO tenía histórico y su ficha se CREÓ ahora con la
      // cédula guardada: la UI puede avisarle que complete su ficha.
      runnerCreated,
    });
  } catch (err) {
    console.error("[auth/me PATCH]", err);
    return NextResponse.json(
      { error: "No pudimos guardar los cambios" },
      { status: 500 }
    );
  }
}
