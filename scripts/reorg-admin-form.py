#!/usr/bin/env python3
"""
Reorganiza EventFormPage.tsx en 9 acordeones en el orden exacto pedido.
SOLO presentación/orden: campos, handlers y lógica de guardado intactos.
Cada reemplazo exige que su anclave aparezca EXACTAMENTE una vez (fail-fast).
"""
import pathlib, sys

F = pathlib.Path("/home/z/my-project/vzlabike-and-run/src/app/admin/(protected)/eventos/nuevo/EventFormPage.tsx")
src = F.read_text(encoding="utf-8")
orig_len = len(src)

def rep(text, old, new, label):
    n = text.count(old)
    if n != 1:
        raise SystemExit(f"[FAIL] anclave {label}: esperado 1, encontrado {n}")
    return text.replace(old, new)

# ── 0) imports ────────────────────────────────────────────────
src = rep(src,
    'import { useState, useEffect, useMemo, useRef } from "react";',
    'import { useState, useEffect, useMemo, useRef, type ReactNode } from "react";',
    "import react")
src = rep(src,
    '  Accessibility,\n} from "lucide-react";',
    '  Accessibility,\n  ChevronDown,\n} from "lucide-react";',
    "import lucide")

# ── 1) partir en bloques por marcadores únicos ────────────────
MARK = {
    "B1": "─── General Info",
    "B2": "─── Distancias del Evento",
    "B3": "─── Banner / Media",
    "B4": "─── Kit / Shirt Config",
    "B5": "─── Organizational Info",
    "B6": "─── Datos de Pago del Evento",
    "B7": "─── Smart Category Generator",
    "M8": "─── Save Button",
}
lines = src.splitlines(keepends=True)
idx = {}
for k, m in MARK.items():
    hits = [i for i, l in enumerate(lines) if "{/*" in l and m in l]
    if len(hits) != 1:
        raise SystemExit(f"[FAIL] marcador {k}: {len(hits)} coincidencias")
    idx[k] = hits[0]
order = ["B1","B2","B3","B4","B5","B6","B7","M8"]
if [idx[k] for k in order] != sorted(idx[k] for k in order):
    raise SystemExit("[FAIL] marcadores fuera de orden")
tail = "".join(lines[idx["M8"]:])
B = {k: "".join(lines[idx[k]: idx[order[order.index(k)+1]]]) for k in order[:-1]}

# ── 2) extraer piezas de B7: panel Dorsales y Cajas ───────────
d0 = "          {/* ── Dorsales y Cajas de entrega — PANEL UNIFICADO ──"
d1 = "          {/* Special Category Form */}"
rep(B["B7"], d0, d0, "dorsales ini")
rep(B["B7"], d1, d1, "dorsales fin")
i0, i1 = B["B7"].index(d0), B["B7"].index(d1)
DORSALES = B["B7"][i0:i1].rstrip() + "\n"
B["B7"] = B["B7"][:i0] + B["B7"][i1:]

# ── 3) extraer piezas de B5: premios / reglas / patrocinantes ─
A_PRE = "            {/* === MÓDULO DE PREMIOS === */}"
A_REG = "            {/* === MÓDULO DE REGLAS / REGLAMENTO === */}"
A_KIT = "            {/* === INFO DEL KIT (legacy) === */}"
A_PAT = "            {/* === MÓDULO DE PATROCINADORES === */}"
for a in (A_PRE, A_REG, A_KIT, A_PAT):
    rep(B["B5"], a, a, "anclave B5")
PREMIOS = B["B5"][B["B5"].index(A_PRE):B["B5"].index(A_REG)].rstrip() + "\n"
REGLAS  = B["B5"][B["B5"].index(A_REG):B["B5"].index(A_KIT)].rstrip() + "\n"
PATROS  = B["B5"][B["B5"].index(A_PAT):B["B5"].index("          </div>\n        </Card>")].rstrip() + "\n"

# ── helpers comunes ───────────────────────────────────────────
FOOTER = "        </Card>\n      </motion.div>"

def wrap(block, sid, title, icon, delay, extra_open="", label=""):
    block = rep(block, FOOTER, "        </FormSection>\n      </motion.div>", f"footer {label}")
    motion_open = (
        f"      <motion.div {{...fadeUp}} transition={{{{ delay: {delay} }}}}>\n"
        if delay
        else "      <motion.div {...fadeUp}>\n"
    )
    open_tag = (
        motion_open
        + f"        <FormSection\n"
        + f"          id=\"{sid}\"\n"
        + f"          title=\"{title}\"\n"
        + f"          icon={{<{icon} className=\"size-5 text-red-500\" />}}\n"
        + extra_open
        + f"        >\n"
    )
    # quitar el encabezado original (motion.div + Card + h2)
    h_end = block.index("\n", block.index("          </h2>")) + 1
    h_start = block.index("      <motion.div")
    block = open_tag + block[h_end:]
    return block

# ── S1 · Editar evento (B1: quita Descripción, que va a sección 7) ──
B["B1"] = rep(B["B1"],
"""          {/* Description */}
          <div className="space-y-2 mt-4">
            <Label htmlFor="description">Descripción</Label>
            <Textarea
              id="description"
              value={formData.description}
              onChange={(e) => updateField("description", e.target.value)}
              placeholder="Describe el evento..."
              rows={3}
            />
          </div>

          {/* Checkboxes */}
""",
"""          {/* Checkboxes */}
""", "quita descripcion de B1")
S1 = wrap(B["B1"], "editar", "1 · Editar evento", "Info", 0,
          '          defaultOpen\n', "S1")

# ── S2 · Distancias del evento (B2 + textos 500 m) ────────────
B["B2"] = rep(B["B2"],
"""          <p className="text-xs text-muted-foreground mb-4">
            <strong>Distancias libres</strong> — escribe cualquier nombre
            ("1 Milla", "2K", "3K", "6K", "10K", "21K", el que quieras).
            Cada pestaña tiene <strong>cupo y precio propios</strong>, sus{" "}
            <strong>categorías independientes</strong> y sus{" "}
            <strong>dorsales</strong>. Los kilómetros son opcionales (útiles
            para ordenar/mostrar). Sin pestañas el evento usa el modo
            clásico (categorías generales) — todo sigue funcionando igual.
          </p>
""",
"""          <p className="text-xs text-muted-foreground mb-4">
            <strong>Distancias libres</strong> — sin listas ni rangos cerrados:
            crea o selecciona cualquier distancia escribiendo su nombre
            ("500 m", "1 km", "2 km", "5 km", "10K", "21K", "1 Milla", la que
            quieras). Cada pestaña tiene <strong>cupo y precio propios</strong>,
            sus <strong>categorías independientes</strong> y sus{" "}
            <strong>dorsales</strong>. Los kilómetros son opcionales (útiles
            para ordenar/mostrar; ej. 500 m = 0.5). Sin pestañas el evento usa
            el modo clásico (categorías generales) — todo sigue funcionando
            igual.
          </p>
""", "intro distancias")
B["B2"] = rep(B["B2"],
              "placeholder='Ej: \"21K\", \"1 Milla\", \"2K\", \"Caminata 3K\"'",
              "placeholder='Ej: \"500 m\", \"1 km\", \"5K\", \"21K\", \"1 Milla\"'",
              "placeholder dist")
B["B2"] = rep(B["B2"],
"""                      Opcional: cualquier valor positivo (ej. 21.5, 50, 1.61).
                      El nombre de la pestaña es lo que ve el público.
""",
"""                      Opcional: cualquier valor positivo (ej. 0.5 = 500 m,
                      1, 2, 5, 21.5). El nombre de la pestaña es lo que ve el
                      público.
""", "hint km")
B["B2"] = rep(B["B2"],
"""                    {catCount} categoría(s) en esta pestaña · los dorsales y
                    lotes se configuran en el módulo de categorías con esta
                    pestaña activa
""",
"""                    {catCount} categoría(s) en esta pestaña · los dorsales y
                    cajas se reparten en «3 · Datos de pago y cajas de
                    entrega» con esta pestaña activa
""", "pointer dorsales")
S2 = wrap(B["B2"], "distancias", "2 · Distancias del evento", "RouteIcon", 0.02, label="S2")

# ── S3 · Datos de pago y cajas de entrega (B6 + dorsales) ─────
B["B6"] = rep(B["B6"],
"""            {/* Cuentas de destino de pago (visibles solo en el Paso 3 del wizard).
                NOTA: el tamaño de caja de entrega vive en el panel unificado
                "Dorsales y Cajas" del Módulo y Generador de Categorías, que es
                donde define también los bloques de dorsales por categoría. */}
""",
"""            {/* Cuentas de destino de pago (visibles solo en el Paso 3 del wizard).
                El panel "Dorsales y Cajas de entrega" vive en esta misma sección:
                el tamaño de caja define también los bloques de dorsales por
                categoría (reparte en la pestaña de distancia seleccionada). */}
""", "nota pago")
B["B6"] = rep(B["B6"],
"""              <PaymentAccountsEditor
                value={formData.paymentAccounts}
                onChange={(json) => updateField("paymentAccounts", json)}
              />
            </div>
          </div>
        </Card>
      </motion.div>
""",
"""              <PaymentAccountsEditor
                value={formData.paymentAccounts}
                onChange={(json) => updateField("paymentAccounts", json)}
              />
            </div>

            {/* Selector de pestaña para las cajas (mismo estado que el
                módulo de categorías: activeCatKey) */}
            {distances.length > 0 && (
              <div className="rounded-lg border border-gray-200 bg-gray-50/60 p-3">
                <p className="text-xs font-semibold text-gray-700 mb-2 flex items-center gap-1.5">
                  <RouteIcon className="size-3.5 text-red-500" />
                  Cajas y dorsales de la pestaña de distancia:
                </p>
                <div className="flex flex-wrap gap-2">
                  {distances.map((d) => {
                    const isActive = activeCatKey === d.key;
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => setActiveCatKey(d.key)}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                          isActive
                            ? "border-red-500 bg-red-50 text-red-700 ring-2 ring-red-100"
                            : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                        )}
                      >
                        {d.label || "(sin nombre)"}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setActiveCatKey("")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                      activeCatKey === ""
                        ? "border-red-500 bg-red-50 text-red-700 ring-2 ring-red-100"
                        : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
                    )}
                  >
                    General (sin distancia)
                  </button>
                </div>
                <p className="text-[11px] text-muted-foreground mt-2">
                  Los bloques se reparten entre las categorías de la pestaña
                  seleccionada, siguiendo el orden de la tabla del módulo de
                  categorías (sección 4).
                </p>
              </div>
            )}

""" + DORSALES + """          </div>
        </FormSection>
      </motion.div>
""", "S3 inserta dorsales")
# encabezado S3 a mano (el footer ya fue cambiado arriba)
B["B6"] = rep(B["B6"],
"""      <motion.div {...fadeUp} transition={{ delay: 0.15 }}>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
            <Landmark className="size-5 text-red-500" />
            Datos de Pago y Cajas de Entrega
          </h2>
""",
"""      <motion.div {...fadeUp} transition={{ delay: 0.04 }}>
        <FormSection
          id="pago-cajas"
          title="3 · Datos de pago y cajas de entrega"
          icon={<Landmark className="size-5 text-red-500" />}
        >
""", "header S3")
S3 = B["B6"]

# ── S4 · Módulo generador de categorías (B7 sin dorsales) ─────
S4 = wrap(B["B7"], "categorias", "4 · Módulo generador de categorías", "Sparkles", 0.06, label="S4")

# ── S5 · Banners / Media (B3) ─────────────────────────────────
S5 = wrap(B["B3"], "banners", "5 · Banners / Media", "ImageIcon", 0.08, label="S5")

# ── S6 · Configuración del kit (B4 + kitInfo legacy) ──────────
B["B4"] = rep(B["B4"],
"""          </div>
        </Card>
      </motion.div>
""",
"""            {/* Info del Kit (resumen) — campo legacy conservado */}
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="kitInfo" className="flex items-center gap-1">
                <Package className="size-3" /> Info del Kit (resumen)
              </Label>
              <Textarea
                id="kitInfo"
                value={formData.kitInfo}
                onChange={(e) => updateField("kitInfo", e.target.value)}
                placeholder="Resumen breve del kit"
                rows={2}
              />
            </div>
          </div>
        </Card>
      </motion.div>
""", "S6 inserta kitInfo")
S6 = wrap(B["B4"], "kit", "6 · Configuración del kit", "Shirt", 0.1, label="S6")

# ── S7 · Información del evento (organizador + descripción + premios) ──
S7 = (
"""      {/* ─── 7 · Información del evento (acordeón) ──────────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.12 }}>
        <FormSection
          id="info-evento"
          title="7 · Información del evento"
          icon={<Trophy className="size-5 text-red-500" />}
        >
          <div className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="organizer">Organizador</Label>
              <Input
                id="organizer"
                value={formData.organizer}
                onChange={(e) => updateField("organizer", e.target.value)}
                placeholder="Nombre del organizador"
              />
            </div>

            {/* Description */}
            <div className="space-y-2">
              <Label htmlFor="description">Descripción</Label>
              <Textarea
                id="description"
                value={formData.description}
                onChange={(e) => updateField("description", e.target.value)}
                placeholder="Describe el evento..."
                rows={3}
              />
            </div>

""" + PREMIOS + """          </div>
        </FormSection>
      </motion.div>

"""
)

# ── S8 · Reglamento ───────────────────────────────────────────
S8 = (
"""      {/* ─── 8 · Reglamento (acordeón) ──────────────────────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.14 }}>
        <FormSection
          id="reglamento"
          title="8 · Reglamento"
          icon={<FileText className="size-5 text-red-500" />}
        >
""" + REGLAS + """        </FormSection>
      </motion.div>

"""
)

# ── S9 · Patrocinantes ────────────────────────────────────────
S9 = (
"""      {/* ─── 9 · Patrocinantes (acordeón) ──────────────────── */}
      <motion.div {...fadeUp} transition={{ delay: 0.16 }}>
        <FormSection
          id="patrocinantes"
          title="9 · Patrocinantes"
          icon={<Users className="size-5 text-red-500" />}
        >
""" + PATROS + """        </FormSection>
      </motion.div>

"""
)

# ── FormSection: componente acordeón (contenido SIEMPRE montado,
#    solo se oculta con hidden → no se pierde estado interno) ────
FORMSECTION = """// ============================================================
// FormSection — acordeón desplegable del editor de eventos.
// Solo presentación: al colapsar el contenido queda MONTADO (atributo
// hidden), así no se pierde ningún estado interno (borradores de
// archivos, pestañas, formularios) y la lógica de guardado es la misma.
// ============================================================
function FormSection({
  id,
  title,
  icon,
  defaultOpen = false,
  children,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Card className="overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={`form-section-${id}`}
        className="w-full flex items-center justify-between gap-3 px-6 py-4 text-left hover:bg-muted/50 transition-colors"
      >
        <span className="text-lg font-semibold text-foreground flex items-center gap-2">
          {icon}
          {title}
        </span>
        <ChevronDown
          className={cn(
            "size-5 text-muted-foreground shrink-0 transition-transform",
            open && "rotate-180"
          )}
        />
      </button>
      <div
        id={`form-section-${id}`}
        hidden={!open}
        className="px-6 pb-6 border-t"
      >
        {children}
      </div>
    </Card>
  );
}

"""

anchor = "// ============================================================\n// MultiImageUpload"
rep(tail, anchor, anchor, "anclave FormSection")
tail = tail.replace(anchor, FORMSECTION + anchor, 1)

# ── ensamblar en el ORDEN EXACTO pedido ───────────────────────
def clean(b):
    return b.rstrip() + "\n\n"

HEAD = "".join(lines[:idx["B1"]])   # imports, tipos, estado, handlers y apertura del return
new_src = (HEAD + clean(S1) + clean(S2) + clean(S3) + clean(S4) + clean(S5)
           + clean(S6) + clean(S7) + clean(S8) + clean(S9) + tail)

F.write_text(new_src, encoding="utf-8")
print(f"[OK] {F.name}: {orig_len} → {len(new_src)} caracteres")
print("[OK] orden final:", " → ".join(["editar","distancias","pago-cajas","categorias","banners","kit","info-evento","reglamento","patrocinantes"]))
