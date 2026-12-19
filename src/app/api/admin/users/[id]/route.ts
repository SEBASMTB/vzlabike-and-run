import { db, getDb } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { hashPassword } from "@/lib/user-auth";
import { generateTemporaryPassword } from "@/lib/password-reset";
import {
  cedulaVariants,
  finalizeDocument,
  inferDocumentType,
} from "@/lib/cedula";

/**
 * API: /api/admin/users/[id]  (solo admin)
 *
 * GET   → ficha completa de la cuenta + Runner vinculado (modal "Editar").
 * PUT   → edición del perfil del usuario/atleta: nombres, apellidos, cédula,
 *         correos, teléfono, fecha de nacimiento, género, talla, equipo,
 *         ciudad y contacto de emergencia.
 * PATCH → asignar/restablecer la contraseña de una cuenta de la comunidad
 *         (flujo "¿Olvidaste tu contraseña?" cuando RESEND_API_KEY aún no
 *         está configurada, o cuando el organizador prefiere hacerlo a mano).
 *
 * Body: { newPassword?: string }
 * - Si newPassword viene vacío/ausente → se genera una clave temporal
 *   legible (8 caracteres, sin 0/O/1/I) y se devuelve en la respuesta para
 *   que el admin pueda compartirla. Se muestra UNA sola vez.
 * - La clave se guarda cifrada (scrypt, mismo esquema del registro).
 * - Se invalidan los tokens de recuperación pendientes del usuario.
 *
 * Reglas de la edición (PUT):
 * - Normalización: cédula → normalizeCedula ("v- 12.345.678" → "V12345678"),
 *   correos → trim + minúsculas (misma convención del registro público).
 * - Validación: campos obligatorios de la ficha, formato de correo y fecha.
 * - Unicidad: la cédula no puede pertenecer a OTRO Runner y el correo de la
 *   cuenta no puede pertenecer a OTRA cuenta (409 con mensaje claro).
 * - Cuenta SIN Runner vinculado: si el admin guarda una cédula válida, la
 *   ficha se crea y queda vinculada (mismo patrón de /api/auth/me para
 *   atletas nuevos); sin cédula solo se actualiza la cuenta.
 * - Sincronización segura al cambiar la cédula: las inscripciones de ESTE
 *   Runner (vinculadas por runnerId, o filas legacy sin runnerId) que
 *   guardaron la cédula anterior en recipientCedula/idNumber se actualizan
 *   al valor nuevo — "Mis inscripciones" y las consultas por cédula siguen
 *   funcionando. NUNCA se tocan filas de OTROS runners ni montos, estados
 *   ni dorsales de ninguna inscripción.
 * - Al cambiar el correo de la cuenta se invalidan los enlaces de
 *   recuperación pendientes (misma higiene que el cambio de clave). La
 *   sesión no se rompe: la cookie guarda el id del usuario, no el correo.
 * - Nunca envía correos ni toca pagos, bancos, tasas, dorsales ni
 *   reversibilidad de inscripciones.
 */

// Campos de la ficha Runner que expone la edición (los del perfil del
// atleta — sin datos médicos, que se gestionan desde Mi Perfil del propio
// usuario).
const RUNNER_FICHA_SELECT = {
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
  team: true,
  tallaFranela: true,
  contactoEmergenciaNombre: true,
  contactoEmergenciaTelefono: true,
  contactoEmergenciaParentesco: true,
} as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const isUniqueViolation = (err: unknown) =>
  String(err).includes("P2002") || String(err).includes("Unique constraint");

/**
 * GET — ficha completa de la cuenta + Runner vinculado para el modal
 * de edición del panel "Usuarios". Nunca incluye passwordHash.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    await getDb();

    const { id } = await params;
    const user = await db.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        nombre: true,
        role: true,
        createdAt: true,
        runnerId: true,
        runner: { select: RUNNER_FICHA_SELECT },
      },
    });
    if (!user) {
      return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, user });
  } catch (err) {
    console.error("[API admin users] GET ficha error:", err);
    return NextResponse.json(
      { error: "Error al cargar la ficha" },
      { status: 500 }
    );
  }
}

/**
 * PUT — guarda la edición del perfil del usuario/atleta.
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    await getDb();

    const { id } = await params;
    const body = await request.json().catch(() => ({}));

    const user = await db.user.findUnique({
      where: { id },
      include: { runner: { select: { id: true, cedula: true } } },
    });
    if (!user) {
      return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
    }
    const existingRunner = user.runner;

    // Limpieza base: undefined = no enviar el campo (no tocar), "" = vaciar
    const clean = (v: unknown, max = 160) =>
      typeof v === "string" ? v.trim().slice(0, max) : undefined;

    // ── Cuenta: correo de acceso ──
    const accountEmailRaw = clean(body.accountEmail, 200);
    if (!accountEmailRaw) {
      return NextResponse.json(
        { error: "El correo de la cuenta es obligatorio" },
        { status: 400 }
      );
    }
    const accountEmail = accountEmailRaw.toLowerCase();
    if (!EMAIL_RE.test(accountEmail)) {
      return NextResponse.json(
        { error: "El correo de la cuenta no tiene un formato válido" },
        { status: 400 }
      );
    }
    if (accountEmail !== user.email) {
      const taken = await db.user.findFirst({
        where: { email: accountEmail, NOT: { id } },
      });
      if (taken) {
        return NextResponse.json(
          {
            error: `El correo ${accountEmail} ya pertenece a otra cuenta registrada. No se puede asignar dos veces.`,
          },
          { status: 409 }
        );
      }
    }

    // ── Ficha del atleta: tipo de documento y cédula ──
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
    // Documento canónico: normaliza y aplica la letra del tipo elegido si el
    // admin escribió solo dígitos ("12345678" + V → "V12345678")
    const cedula =
      typeof body.cedula === "string"
        ? finalizeDocument(
            docTypeValido || inferDocumentType(body.cedula),
            body.cedula
          )
        : "";
    const willHaveRunner = Boolean(existingRunner) || Boolean(cedula);

    if (existingRunner && !cedula) {
      return NextResponse.json(
        { error: "La cédula es obligatoria en la ficha del atleta" },
        { status: 400 }
      );
    }
    if (cedula && cedula.length < 5) {
      return NextResponse.json(
        { error: "La cédula debe tener al menos 5 caracteres (ej. V12345678)" },
        { status: 400 }
      );
    }
    const cedulaChanged =
      Boolean(existingRunner) && existingRunner!.cedula !== cedula;
    if (cedula && (!existingRunner || cedulaChanged)) {
      // Aviso si la cédula ya pertenece a OTRO atleta — comparación tolerante
      // por variantes de formato ("12345678" ≈ "V12345678" ≈ "V-12.345.678").
      const variants = cedulaVariants(cedula);
      const taken = variants.length
        ? await db.runner.findFirst({
            where: {
              OR: variants.map((v) => ({ cedula: v })),
              ...(existingRunner ? { NOT: { id: existingRunner.id } } : {}),
            },
          })
        : null;
      if (taken) {
        return NextResponse.json(
          {
            error: `La cédula ${cedula} ya pertenece a otro atleta: ${taken.nombres} ${taken.apellidos}.`,
          },
          { status: 409 }
        );
      }
    }

    // ── Ficha del atleta: campos obligatorios ──
    const nombres = clean(body.nombres, 80);
    const apellidos = clean(body.apellidos, 80);
    if (willHaveRunner) {
      if (!nombres) {
        return NextResponse.json(
          { error: "El nombre del atleta es obligatorio" },
          { status: 400 }
        );
      }
      if (!apellidos) {
        return NextResponse.json(
          { error: "El apellido del atleta es obligatorio" },
          { status: 400 }
        );
      }
    }

    const fechaRaw = clean(body.fechaNacimiento, 10);
    let fechaNac: Date | null = null;
    if (fechaRaw) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaRaw)) {
        return NextResponse.json(
          { error: "La fecha de nacimiento debe tener formato AAAA-MM-DD" },
          { status: 400 }
        );
      }
      const d = new Date(`${fechaRaw}T12:00:00.000Z`);
      if (
        isNaN(d.getTime()) ||
        d.getFullYear() < 1900 ||
        d.getTime() > Date.now()
      ) {
        return NextResponse.json(
          { error: "La fecha de nacimiento no es válida" },
          { status: 400 }
        );
      }
      fechaNac = d;
    }
    if (willHaveRunner && !fechaNac) {
      return NextResponse.json(
        { error: "La fecha de nacimiento es obligatoria en la ficha del atleta" },
        { status: 400 }
      );
    }

    const genero = clean(body.genero, 1);
    if (genero && genero !== "M" && genero !== "F") {
      return NextResponse.json(
        { error: "El género debe ser M o F" },
        { status: 400 }
      );
    }

    // ── Contacto y datos deportivos (opcionales) ──
    const emailContacto = clean(body.emailContacto, 200);
    if (emailContacto && !EMAIL_RE.test(emailContacto.toLowerCase())) {
      return NextResponse.json(
        { error: "El correo de contacto no tiene un formato válido" },
        { status: 400 }
      );
    }
    const telefono = clean(body.telefono, 40);
    const tallaFranela = clean(body.tallaFranela, 8);
    const team = clean(body.team, 120);
    const ciudad = clean(body.ciudad, 80);
    const emerNombre = clean(body.contactoEmergenciaNombre, 120);
    const emerTelefono = clean(body.contactoEmergenciaTelefono, 40);
    const emerParentesco = clean(body.contactoEmergenciaParentesco, 60);
    const paisReq = clean(body.pais, 60);

    // ── Persistencia ──
    let runnerId = existingRunner?.id ?? null;
    let runnerCreated = false;

    if (!runnerId && cedula) {
      // Atleta NUEVO: ficha creada y vinculada (mismo patrón de /api/auth/me)
      const nombreParts = (user.nombre || "").trim().split(/\s+/);
      const createData: {
        cedula: string;
        documentType: string;
        pais?: string;
        nombres: string;
        apellidos: string;
        fechaNacimiento: Date;
        genero: string;
        email?: string | null;
        telefono?: string | null;
        tallaFranela?: string | null;
        team?: string | null;
        ciudad?: string | null;
        contactoEmergenciaNombre?: string | null;
        contactoEmergenciaTelefono?: string | null;
        contactoEmergenciaParentesco?: string | null;
      } = {
        cedula,
        documentType: docTypeValido || "CEDULA",
        pais: paisReq || "Venezuela",
        nombres: nombres || nombreParts[0] || "Atleta",
        apellidos: apellidos || nombreParts.slice(1).join(" "),
        fechaNacimiento: fechaNac!,
        genero: genero ?? "",
        email: emailContacto ? emailContacto : accountEmail,
      };
      if (telefono !== undefined) createData.telefono = telefono || null;
      if (tallaFranela !== undefined) createData.tallaFranela = tallaFranela || null;
      if (team !== undefined) createData.team = team || null;
      if (ciudad !== undefined) createData.ciudad = ciudad || null;
      if (emerNombre !== undefined) createData.contactoEmergenciaNombre = emerNombre || null;
      if (emerTelefono !== undefined) createData.contactoEmergenciaTelefono = emerTelefono || null;
      if (emerParentesco !== undefined) createData.contactoEmergenciaParentesco = emerParentesco || null;

      try {
        const created = await db.runner.create({ data: createData });
        runnerId = created.id;
        runnerCreated = true;
      } catch (err) {
        // P2002: otro proceso creó la ficha con esa cédula en paralelo →
        // se rebusca por variantes y se vincula (nunca duplica atletas)
        if (!isUniqueViolation(err)) throw err;
        const variants = cedulaVariants(cedula);
        const again = variants.length
          ? await db.runner.findFirst({
              where: { OR: variants.map((v) => ({ cedula: v })) },
            })
          : null;
        if (!again) {
          return NextResponse.json(
            { error: "No pudimos registrar la cédula en este momento. Intenta de nuevo." },
            { status: 500 }
          );
        }
        const linked = await db.user.findFirst({
          where: { runnerId: again.id, NOT: { id } },
        });
        if (linked) {
          return NextResponse.json(
            { error: "Esta cédula ya pertenece a otro usuario registrado." },
            { status: 409 }
          );
        }
        runnerId = again.id;
      }
    } else if (runnerId) {
      // Ficha existente: se actualizan solo los campos enviados
      const runnerData: {
        cedula?: string;
        documentType?: string;
        pais?: string;
        nombres?: string;
        apellidos?: string;
        fechaNacimiento?: Date;
        genero?: string;
        email?: string | null;
        telefono?: string | null;
        tallaFranela?: string | null;
        team?: string | null;
        ciudad?: string | null;
        contactoEmergenciaNombre?: string | null;
        contactoEmergenciaTelefono?: string | null;
        contactoEmergenciaParentesco?: string | null;
      } = {};
      if (cedula) runnerData.cedula = cedula;
      if (docTypeValido) runnerData.documentType = docTypeValido;
      if (paisReq !== undefined) runnerData.pais = paisReq || "Venezuela";
      if (nombres !== undefined) runnerData.nombres = nombres;
      if (apellidos !== undefined) runnerData.apellidos = apellidos;
      if (fechaNac) runnerData.fechaNacimiento = fechaNac;
      if (genero !== undefined) runnerData.genero = genero;
      if (emailContacto !== undefined) runnerData.email = emailContacto || null;
      if (telefono !== undefined) runnerData.telefono = telefono || null;
      if (tallaFranela !== undefined) runnerData.tallaFranela = tallaFranela || null;
      if (team !== undefined) runnerData.team = team || null;
      if (ciudad !== undefined) runnerData.ciudad = ciudad || null;
      if (emerNombre !== undefined) runnerData.contactoEmergenciaNombre = emerNombre || null;
      if (emerTelefono !== undefined) runnerData.contactoEmergenciaTelefono = emerTelefono || null;
      if (emerParentesco !== undefined) runnerData.contactoEmergenciaParentesco = emerParentesco || null;

      if (Object.keys(runnerData).length > 0) {
        await db.runner.update({ where: { id: runnerId }, data: runnerData });
      }
    }

    // ── Sincronización segura de la cédula en inscripciones ──
    // Solo filas de ESTE Runner (por runnerId) o filas legacy sin Runner que
    // guardaron la cédula anterior como texto: recipientCedula ("Para otra
    // persona") e idNumber (legacy). Nunca filas de otros runners, nunca
    // montos, estados ni dorsales.
    if (existingRunner && cedula && existingRunner.cedula !== cedula) {
      const old = existingRunner.cedula;
      const scope = [{ runnerId: existingRunner.id }, { runnerId: null }];
      await db.registration.updateMany({
        where: { recipientCedula: old, OR: scope },
        data: { recipientCedula: cedula },
      });
      await db.registration.updateMany({
        where: { idNumber: old, OR: scope },
        data: { idNumber: cedula },
      });
    }

    // ── Cuenta: correo nuevo, vinculación de ficha y nombre visible ──
    const userData: { email?: string; runnerId?: string; nombre?: string } = {};
    if (accountEmail !== user.email) userData.email = accountEmail;
    if (runnerId && runnerId !== user.runnerId) userData.runnerId = runnerId;
    // El nombre visible de la fila del panel (columna "Usuario" = User.nombre)
    // sigue a la ficha del atleta que se acaba de guardar: así la edición se
    // refleja inmediatamente al guardar o recargar (antes la columna quedaba
    // con el nombre del alta aunque la ficha hubiera cambiado).
    if (willHaveRunner && nombres && apellidos) {
      const nombreFicha = `${nombres} ${apellidos}`.trim();
      if (nombreFicha && nombreFicha !== user.nombre) {
        userData.nombre = nombreFicha;
      }
    }
    if (Object.keys(userData).length > 0) {
      try {
        await db.user.update({ where: { id }, data: userData });
      } catch (err) {
        if (isUniqueViolation(err)) {
          return NextResponse.json(
            { error: "Ese correo ya pertenece a otra cuenta registrada." },
            { status: 409 }
          );
        }
        throw err;
      }
      if (userData.email) {
        // Higiene: los enlaces de recuperación pendientes quedan invalidados
        await db.passwordResetToken.updateMany({
          where: { userId: id, usedAt: null },
          data: { usedAt: new Date() },
        });
      }
    }

    console.log(
      `[API admin users] ficha editada por admin — user ${id} (runner ${runnerId ?? "sin ficha"}, fichaNueva=${runnerCreated}, cedulaCambio=${cedulaChanged}, emailCambio=${accountEmail !== user.email})`
    );

    const [freshUser, freshRunner] = await Promise.all([
      db.user.findUnique({
        where: { id },
        select: { id: true, email: true, nombre: true, role: true, runnerId: true },
      }),
      runnerId
        ? db.runner.findUnique({ where: { id: runnerId }, select: RUNNER_FICHA_SELECT })
        : Promise.resolve(null),
    ]);

    return NextResponse.json({
      ok: true,
      user: freshUser,
      runner: freshRunner,
      runnerCreated,
      cedulaChanged,
      emailChanged: accountEmail !== user.email,
    });
  } catch (err) {
    console.error("[API admin users] PUT error:", err);
    return NextResponse.json(
      { error: "Error al guardar los cambios de la ficha" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    await getDb();

    const { id } = await params;
    const body = await request.json().catch(() => ({}));

    const user = await db.user.findUnique({ where: { id }, select: { id: true, email: true } });
    if (!user) {
      return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
    }

    const provided = String(body?.newPassword || "");
    let temporaryPassword: string | null = null;

    if (provided) {
      // Misma regla mínima que el registro
      if (provided.length < 6) {
        return NextResponse.json(
          { error: "La contraseña debe tener al menos 6 caracteres" },
          { status: 400 }
        );
      }
    } else {
      temporaryPassword = generateTemporaryPassword();
    }

    const finalPassword = provided || temporaryPassword!;

    await db.user.update({
      where: { id },
      data: { passwordHash: hashPassword(finalPassword), updatedAt: new Date() },
    });

    // Higiene: invalida cualquier token de recuperación pendiente del usuario
    await db.passwordResetToken.updateMany({
      where: { userId: id, usedAt: null },
      data: { usedAt: new Date() },
    });

    console.log(`[API admin users] contraseña asignada por admin a ${user.email}`);

    return NextResponse.json({
      ok: true,
      // Solo se devuelve cuando el admin NO la escribió (clave generada):
      // la ve una sola vez aquí, nunca vuelve a estar disponible.
      temporaryPassword,
    });
  } catch (err) {
    console.error("[API admin users] PATCH error:", err);
    return NextResponse.json(
      { error: "Error al actualizar la contraseña" },
      { status: 500 }
    );
  }
}

/**
 * DELETE — Eliminación COMPLETA de una cuenta (borrado definitivo en la base
 * de datos — Turso en producción). Solo admin, con confirmación de texto.
 *
 * Qué se elimina SIEMPRE:
 *  - La fila User (acceso, correo, nombre visible, vinculación con Runner).
 *  - Sus tokens de BD: PasswordResetToken y EmailVerificationToken
 *    (limpieza explícita, sin depender del cascade).
 *  - Su ficha deportiva (Runner) cuando la tuviera.
 *
 * Sesiones: NO hay tabla de sesiones — la cookie vbr_user_token es un token
 * firmado que se valida contra la BD en cada petición (getSessionUser).
 * Al desaparecer el usuario, el token deja de resolver y la sesión muere
 * sola: la persona queda fuera del sistema de inmediato.
 *
 * Inscripciones históricas — el admin DECIDE con eliminarInscripciones:
 *  - true (por defecto en el panel): se BORRAN sus inscripciones (por
 *    runnerId) y se limpian sus documentos guardados como texto dentro de
 *    inscripciones de terceros ("Para otra persona": recipientCedula /
 *    idNumber). Los Pagos sin Ficha que apuntaban a esas inscripciones
 *    quedan sin vínculo (matchedRegistrationId = null) conservando el
 *    registro bancario de la organización.
 *  - false: se CONSERVAN las inscripciones (datos de organización) y solo se
 *    desvinculan del Runner borrado (runnerId = null) — las filas siguen
 *    legibles con sus snapshots.
 *
 * Protegido: no se puede eliminar una cuenta con role="admin" desde aquí.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAuth(request);
    if (authError) return authError;

    await getDb();

    const { id } = await params;
    const body = await request.json().catch(() => ({}));

    // Confirmación de texto: sin "ELIMINAR" exacto no se borra nada
    const confirmar = String(body?.confirmar || "").trim().toUpperCase();
    if (confirmar !== "ELIMINAR") {
      return NextResponse.json(
        {
          error:
            "Confirmación requerida: escribe ELIMINAR para borrar la cuenta.",
        },
        { status: 400 }
      );
    }
    // ¿Se borran también las inscripciones históricas? (default: sí)
    const eliminarInscripciones = body?.eliminarInscripciones !== false;

    const user = await db.user.findUnique({
      where: { id },
      include: {
        runner: {
          select: { id: true, cedula: true, nombres: true, apellidos: true },
        },
      },
    });
    if (!user) {
      return NextResponse.json(
        { error: "El usuario no existe (quizá ya fue eliminado)." },
        { status: 404 }
      );
    }
    if (user.role === "admin") {
      return NextResponse.json(
        {
          error:
            "No se puede eliminar una cuenta de administrador desde este panel.",
        },
        { status: 403 }
      );
    }

    let inscripcionesBorradas = 0;
    let fichaEliminada = false;

    // 1) Tokens de BD del usuario (recuperación de contraseña y verificación
    //    de correo) — limpieza explícita en los dos modelos
    await db.passwordResetToken.deleteMany({ where: { userId: id } });
    await db.emailVerificationToken.deleteMany({ where: { userId: id } });

    // 2) Ficha deportiva e inscripciones según la decisión del admin
    if (user.runner) {
      if (eliminarInscripciones) {
        // a) Pago sin Ficha: corta el vínculo con las inscripciones que se
        //    van a borrar (el registro bancario se conserva sin referencia)
        const regs = await db.registration.findMany({
          where: { runnerId: user.runner.id },
          select: { id: true },
        });
        inscripcionesBorradas = regs.length;
        if (regs.length > 0) {
          await db.paymentRecord.updateMany({
            where: {
              matchedRegistrationId: { in: regs.map((r) => r.id) },
            },
            data: { matchedRegistrationId: null },
          });
        }
        // b) Las inscripciones del atleta
        await db.registration.deleteMany({
          where: { runnerId: user.runner.id },
        });
        // c) Documentos guardados como texto dentro de inscripciones de
        //    TERCEROS ("Inscripción para otra persona") — la persona queda
        //    sin rastro personal, la inscripción del pagador sigue válida
        const variants = user.runner.cedula
          ? cedulaVariants(user.runner.cedula)
          : [];
        if (variants.length > 0) {
          await db.registration.updateMany({
            where: { recipientCedula: { in: variants } },
            data: { recipientCedula: "" },
          });
          await db.registration.updateMany({
            where: { idNumber: { in: variants } },
            data: { idNumber: "" },
          });
        }
      } else {
        // Conservar inscripciones: solo se desvinculan del Runner borrado
        await db.registration.updateMany({
          where: { runnerId: user.runner.id },
          data: { runnerId: null },
        });
      }
      // d) La ficha deportiva
      await db.runner.delete({ where: { id: user.runner.id } });
      fichaEliminada = true;
    }

    // 3) La cuenta. Sesiones: cookie firmada sin tabla — al no existir el
    //    usuario, getSessionUser devuelve null y la sesión queda muerta.
    await db.user.delete({ where: { id } });

    console.log(
      `[API admin users] ELIMINACIÓN COMPLETA por admin — user ${id} (${user.email}), ficha=${fichaEliminada}, inscripcionesBorradas=${inscripcionesBorradas}`
    );

    return NextResponse.json({
      ok: true,
      message: `Cuenta ${user.email} eliminada por completo del sistema.`,
      detalles: {
        cuentaEliminada: true,
        fichaDeportivaEliminada: fichaEliminada,
        inscripcionesBorradas,
        inscripcionesConservadas: user.runner ? !eliminarInscripciones : false,
        tokensEliminados: true,
        sesionesInvalidadas: true,
      },
    });
  } catch (err) {
    console.error("[API admin users] DELETE error:", err);
    return NextResponse.json(
      { error: "Error al eliminar el usuario. Intenta de nuevo." },
      { status: 500 }
    );
  }
}
