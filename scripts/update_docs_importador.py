#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Actualiza PROYECTO-ESTADO.md con la entrada del fix del importador masivo
(modalidad tolerante + motivo del aviso por fila + correos compartidos):
la línea «Última actualización» actual pasa a «Anterior:» y se inserta la nueva."""

PATH = "/home/z/my-project/PROYECTO-ESTADO.md"

NUEVA = (
    "> Última actualización: **2026-12-22 — IMPORTADOR MASIVO: MODALIDAD TOLERANTE "
    "(«10k»≡«CARRERA 10K») + MOTIVO EXACTO DEL AVISO POR FILA + CORREOS COMPARTIDOS "
    "ENTRE CÉDULAS CONFIRMADOS**: el caso real «2DA EDICION DIVINA PASTORA "
    "MANGOCENTER + data prueva.csv (25 filas)» daba «0 listas / 25 con avisos» con "
    "Modalidad en «—» porque las pestañas reales del evento son CARRERA 10K / "
    "CAMINATA 5K y el emparejador era EXACTO tras lowercase/acentos/trim. "
    "(1) NUEVO matchDistanceLabel() en src/lib/import-parse.ts con 4 niveles "
    "deterministas de más exacto a más flexible: T1 igualdad exacta tras normalizar "
    "(acentos/minúsculas/espacios múltiples), T2 igualdad IGNORANDO todos los "
    "espacios («10 k»≡«10K»), T3 contención con FRONTERA DE PALABRA en un ÚNICO "
    "candidato («10k»⊂«CARRERA 10K», «caminata»⊂«CAMINATA 5K»; «1k» NO cae dentro de "
    "«10k»), T4 token numérico de distancia en un ÚNICO candidato con unidad "
    "compatible («10km»≡«CARRERA 10K», «5 KM»≡«CAMINATA 5K», «10» sin unidad, "
    "decimales; m≠k incompatible); AMBIGUO (2+ candidatos) → null y la fila AVISA "
    "(no adivina). parseAndValidateFile lo usa y NUEVO ParsedRow.distanceLabelRaw "
    "conserva el texto ORIGINAL de la columna para pintarlo en la tabla cuando no "
    "casa; el motivo de modalidad no reconocida CITA las modalidades válidas del "
    "evento (hasta 3 + «+N más»). (2) apply/route.ts usa el MISMO emparejador en la "
    "re-validación server-side (lo que se valida es EXACTAMENTE lo que se guarda) y "
    "Registration.distanceLabel guarda la etiqueta CANÓNICA del evento; evento de 1 "
    "pestaña con columna vacía asigna id + etiqueta. (3) VISTA PREVIA DEL PANEL "
    "(importaciones/page.tsx): columna Estado muestra «Aviso»/«Error (se omite)» + el "
    "MOTIVO EXACTO debajo por fila (texto pequeño ámbar/rojo + tooltip completo — "
    "antes solo un «Aviso» con tooltip hover invisible en móvil); Modalidad muestra "
    "el texto original del archivo en ámbar cuando no casa (antes «—»); tooltips de "
    "Cuenta ampliados (Ya tiene = correo con cuenta existente, ej. pruebas o "
    "familiares: se vincula y NO se duplica); caja ámbar «Los avisos NO bloquean la "
    "importación»; avisos de correo reescritos por caso exacto (fila 1 «Correo con "
    "cuenta existente (se vincula, no se duplica)», siguientes «Correo repetido en el "
    "archivo y con cuenta existente (no se duplica la cuenta)»). (4) CORREOS "
    "COMPARTIDOS CONFIRMADOS E2E: cédulas distintas con el mismo correo importan SIN "
    "bloqueo (la clave anti-duplicado es la CÉDULA; 25/25 insertadas, SOLO 1 cuenta "
    "vinculada por diseño de User.runnerId único); el lote de correos envía UN "
    "correo POR INSCRIPCIÓN (no por dirección) → 25 filas con 1 buzón reciben 25 "
    "correos individuales (cada uno con nombre/dorsal/categoría de SU corredor); "
    "estado por fila independiente (PENDIENTE→ENVIADO/ERROR), un fallo NO detiene la "
    "cola, una fila ERROR se REINTENTA y el anti-reenvío solo aplica sobre ENVIADO "
    "(409 alreadySent). VERIFICADO: unitarios NUEVOS scripts/test_importador_"
    "modalidad.ts 53/53 TODO OK (T1–T4, «1k» vs «10k», ambiguo→null, «10.5k», m≠k, "
    "CSV REAL del usuario con 24×CARRERA 10K + 1×CAMINATA 5K (fila 14) y motivo "
    "EXACTO por fila, distanceLabelRaw, mismatch cita modalidades válidas, regresión "
    "etiquetas exactas/cédula V-0012.345.678==12345678/fecha bisiesta/1 pestaña); "
    "E2E NUEVO scripts/e2e_importador_divina.py 46/46 TODO OK contra next start real "
    "con seed scripts/seed-importador-divina.ts (evento réplica del real + 8 "
    "categorías con los nombres del CSV + venezuelabike@gmail.com preexistente; "
    "SUBE EL CSV REAL del organizador: preview 25 filas / 0 errores / 25 avisos con "
    "motivo y 0 «—», cuentas 25 «Ya tiene», Silla de Ruedas → categoría especial; "
    "apply 25/25 insertadas + 0 omitidas + 0 cuentas creadas + 1 vinculada + "
    "distanceLabel canónico + distanceId real + APPROVED + dorsales 100–124 + "
    "PENDIENTE ×25; notificar-bulk 5 ids sin RESEND → 5 resultados independientes "
    "ERROR con motivo en BD y las otras 20 PENDIENTE intactas; reintento permitido; "
    "revert borra las 25 y libera dorsales); REGRESIÓN TODO VERDE: "
    "e2e_importador_masivo 83/83, e2e_notificar_bulk 24/24; tsc 14 preexistentes 0 "
    "nuevos; next build OK; VERIFICACIÓN VISUAL en navegador real (Chrome + sesión "
    "admin): tabla con CARRERA 10K en todas las filas, «Aviso» + motivo legible "
    "debajo de cada fila, caja «Los avisos NO bloquean», botón «Confirmar e importar "
    "25 inscripciones»; BD local restaurada al estado commiteado (0 residuales). NO "
    "SE TOCARON: flujo de pago y los 6 métodos/Cashea, wizard público, "
    "reglamento/liberación, dorsales/categorías/lotización (resolverCategoria "
    "intacto), correos de aprobación/notificación y su plantilla, auth/rate-limit, "
    "check-cedula, aprobación individual/masiva, tallas por evento (la talla del "
    "importador sigue aceptando la columna del archivo tal cual — decisión de la "
    "tarea anterior). Pendiente: re-importar data prueva.csv en producción tras el "
    "deploy de Vercel; si se desea UN solo correo por buzón compartido (familiares) "
    "sería una mejora nueva (hoy: 1 correo por inscripción por diseño)."
)


def main():
    with open(PATH, "r", encoding="utf-8") as f:
        lines = f.read().split("\n")

    idx = None
    for i, ln in enumerate(lines[:10]):
        if ln.startswith("> Última actualización:"):
            idx = i
            break
    if idx is None:
        raise SystemExit("No encontré la línea 'Última actualización'")

    anterior = lines[idx]
    if not anterior.startswith("> Anterior:"):
        anterior = "> Anterior: " + anterior[len("> "):]
    lines[idx] = NUEVA
    lines.insert(idx + 1, anterior)

    with open(PATH, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    print(f"OK — nueva entrada insertada en la línea {idx + 1}")


main()
