#!/usr/bin/env python3
"""
Banco de pruebas del SQL de limpieza v4 (Bloque 1) — replica en SQLite local
el estado exacto de producción descrito por el usuario y verifica que:

  Test A (secciones obligatorias 1+3): corrige nombre/rol, borra cuentas de
          prueba con TODO su historial, conserva Nathalie, los runners
          vinculados a cuentas vivas, inscripciones reales y config del sistema.
  Test B (A + Sección 4 opcional descomentada): cero de inscripciones con
          eventos/categorías/BcvRate intactos.
  Test C (A + UPDATE opcional del runner cruzado): corrige nombres/apellidos
          del runner vinculado solo si coincide el nombre cruzado exacto.

PRAGMA foreign_keys=ON en todo momento (como Turso/libSQL).
"""
import sqlite3, re, sys, pathlib

REPO = pathlib.Path("/home/z/my-project/vzlabike-and-run")
SQL_FILE = REPO / "scripts" / "limpieza-produccion.sql"
DDL_FILE = REPO / "src" / "lib" / "db.ts"

MAIN_ID = "cmwy7k6j90001l607kqjux9dk"
NATH_ID = "cmwy9ezdz0001js08pz9j88ql"

def extract_ddl() -> str:
    """Extrae el bloque DDL (const CREATE_TABLES_SQL = `...`) de src/lib/db.ts."""
    src = DDL_FILE.read_text(encoding="utf-8")
    m = re.search(r"=\s*`([^`]*)`", src[src.index("── DDL"):])
    if not m:
        raise SystemExit("No encontré el bloque DDL en db.ts")
    return m.group(1)

def statements(sql_text: str):
    """Divide el .sql en sentencias ejecutables (los strings nunca contienen ';')."""
    limpio = "\n".join(l for l in sql_text.splitlines() if not l.strip().startswith("--"))
    for st in limpio.split(";"):
        st = st.strip()
        if st:
            yield st

def build_db(path: str, ddl: str):
    p = pathlib.Path(path)
    if p.exists():
        p.unlink()
    con = sqlite3.connect(path)
    con.execute("PRAGMA foreign_keys=ON")
    con.executescript(ddl)  # DDL se ejecuta igual (las FK solo aplican a DML)
    con.execute("PRAGMA foreign_keys=ON")
    cur = con.cursor()
    # ── Réplica del estado de producción descrito por el usuario ──
    cur.execute("""INSERT INTO "Event" ("id","title","slug","date","location","distance","updatedAt")
        VALUES ('evt-test','EVENTO PRUEBA FK','evento-prueba-fk','2027-01-30T06:00:00.000Z',
        'Caracas','21K',CURRENT_TIMESTAMP)""")
    cur.execute("""INSERT INTO "EventDistance" ("id","eventId","label","distanceKm","price")
        VALUES ('dist-1','evt-test','21K',21,100)""")
    cur.execute("""INSERT INTO "Category" ("id","eventId","name","minAge","maxAge","gender",
        "distanceKm","price") VALUES ('cat-1','evt-test','21K General',18,99,'MIXTO',21,100)""")
    cur.execute("""INSERT INTO "BcvRate" ("id","currency","rate") VALUES ('bcv-usd','USD',36.5)""")
    cur.execute("""INSERT INTO "Product" ("id","eventId","name","updatedAt")
        VALUES ('prod-1','evt-test','Jersey Test',CURRENT_TIMESTAMP)""")
    cur.execute("""INSERT INTO "ProductOrder" ("id","productId","firstName","lastName","email",
        "phone") VALUES ('ord-1','prod-1','Prueba','Tienda','vbrprueba.tienda@mail.tm','0414')""")
    cur.execute("""INSERT INTO "CategoryTemplate" ("id","name")
        VALUES ('ct-1','Plantilla Test')""")
    # Runners
    for rid, ced, nom, ape, em in [
        ('run-main','V10000001','NATHALIE','MORENO','venezuelabike@gmail.com'),
        ('run-nath','V20000002','Nathalie','Moreno','nathaliemoreno@gmail.com'),
        ('run-t1','VTEST00001','Prueba','Correos','vbrprueba.1754@mail.tm'),
        ('run-t3','VTEST00003','Guerrilla','Test','abc123@guerrillamailblock.com'),
        ('run-orphan','VORPHAN01','Importado','CSV',None)]:
        cur.execute("""INSERT INTO "Runner" ("id","cedula","nombres","apellidos",
            "fechaNacimiento","genero","email","updatedAt")
            VALUES (?,?,?,?,?, 'M', ?, CURRENT_TIMESTAMP)""",
            (rid, ced, nom, ape, '1990-05-10T00:00:00.000Z', em))
    # Users (réplica literal del SELECT que envió Vicente)
    cur.execute("""INSERT INTO "User" ("id","email","passwordHash","nombre","role","runnerId","updatedAt")
        VALUES (?,'venezuelabike@gmail.com','salt:hash','NATHALIE MORENO','user','run-main',CURRENT_TIMESTAMP)""", (MAIN_ID,))
    cur.execute("""INSERT INTO "User" ("id","email","passwordHash","nombre","role","runnerId","updatedAt")
        VALUES (?,'nathaliemoreno@gmail.com','salt:hash','Nathalie Moreno','user','run-nath',CURRENT_TIMESTAMP)""", (NATH_ID,))
    cur.execute("""INSERT INTO "User" ("id","email","passwordHash","nombre","role","runnerId","updatedAt")
        VALUES ('usr-test-1','vbrprueba.1754@mail.tm','salt:hash','Prueba Correos VBR','user','run-t1',CURRENT_TIMESTAMP)""")
    cur.execute("""INSERT INTO "User" ("id","email","passwordHash","nombre","role","runnerId","updatedAt")
        VALUES ('usr-test-2','vbrprueba.9999@mail.tm','salt:hash','Prueba Dos','user',NULL,CURRENT_TIMESTAMP)""")
    cur.execute("""INSERT INTO "User" ("id","email","passwordHash","nombre","role","runnerId","updatedAt")
        VALUES ('usr-test-3','abc123@guerrillamailblock.com','salt:hash','Guerrilla Test','user',NULL,CURRENT_TIMESTAMP)""")
    # Tokens de recuperación
    cur.execute("""INSERT INTO "PasswordResetToken" ("id","userId","tokenHash","expiresAt")
        VALUES ('tok-t1','usr-test-1','h1','2026-12-07T00:00:00.000Z')""")
    cur.execute("""INSERT INTO "PasswordResetToken" ("id","userId","tokenHash","expiresAt")
        VALUES ('tok-main',?,'h2','2026-12-07T00:00:00.000Z')""", (MAIN_ID,))
    # Inscripciones (reg-main a nombre del cruce histórico, como en producción)
    for rid, em, fn, ln in [
        ('reg-t1','vbrprueba.1754@mail.tm','Prueba','Correos'),
        ('reg-t2','vbrprueba.9999@mail.tm','Prueba','Dos'),
        ('reg-t3','abc123@guerrillamailblock.com','Guerrilla','Test'),
        ('reg-main','venezuelabike@gmail.com','Nathalie','Moreno'),
        ('reg-nath','nathaliemoreno@gmail.com','Nathalie','Moreno')]:
        cur.execute("""INSERT INTO "Registration" ("id","eventId","firstName","lastName","email",
            "phone","gender","dateOfBirth")
            VALUES (?,'evt-test',?,?,?,'0414','M','1990-01-01T00:00:00.000Z')""",
            (rid, fn, ln, em))
    # Pagos
    cur.execute("""INSERT INTO "PaymentRecord" ("id","updatedAt","eventId","reference","amount",
        "status","matchedRegistrationId") VALUES ('pr1',CURRENT_TIMESTAMP,'evt-test','REF1',100,'MATCHED','reg-t1')""")
    cur.execute("""INSERT INTO "PaymentRecord" ("id","updatedAt","eventId","reference","amount",
        "status","matchedRegistrationId") VALUES ('pr2',CURRENT_TIMESTAMP,'evt-test','REF2',100,'MATCHED','reg-main')""")
    cur.execute("""INSERT INTO "PaymentRecord" ("id","updatedAt","eventId","reference","amount",
        "status","matchedRegistrationId") VALUES ('pr3',CURRENT_TIMESTAMP,'evt-test','REF3',100,'UNMATCHED',NULL)""")
    con.commit()
    return con

def run_sql(con, sql_text):
    cur = con.cursor()
    log = []
    for st in statements(sql_text):
        cur.execute(st)
        if cur.description:
            log.append((st.splitlines()[0][:60], cur.fetchall()))
        elif cur.rowcount > 0:
            log.append((st.splitlines()[0][:60], f"{cur.rowcount} fila(s) afectada(s)"))
    con.commit()
    return log

def counts(con):
    tablas = ["User","Runner","Registration","PaymentRecord","PasswordResetToken","Product",
              "ProductOrder","CategoryTemplate","Event","EventDistance","Category","BcvRate"]
    return {t: con.execute(f'SELECT COUNT(*) FROM "{t}"').fetchone()[0] for t in tablas}

OKS = [True]
def check(label, ok, detail=""):
    OKS[0] &= bool(ok)
    print(f"  [{'OK ' if ok else 'FAIL'}] {label} {detail}")

def test_a(ddl):
    print("\n═══ TEST A · Secciones obligatorias (1+3) ═══")
    con = build_db("/tmp/vbr-test-a.db", ddl)
    log = run_sql(con, SQL_FILE.read_text(encoding="utf-8"))
    print("  — Ejecución real del script (filas afectadas) —")
    for head, res in log:
        if isinstance(res, str):
            print(f"    {head} → {res}")
    c = counts(con)
    print("  — Verificaciones —")
    check("Quedan exactamente 2 cuentas (tú + Nathalie)", c["User"] == 2, f"→ {c['User']}")
    u = con.execute('SELECT nombre, role, runnerId, email FROM "User" WHERE id=?', (MAIN_ID,)).fetchone()
    check("Tu cuenta: nombre corregido", u[0] == "Vicente Sebastián Hernández Díaz", f"→ '{u[0]}'")
    check("Tu cuenta: role = admin", u[1] == "admin", f"→ '{u[1]}'")
    check("Tu cuenta: runnerId conservado", u[2] == "run-main", f"→ '{u[2]}'")
    check("Tu cuenta: email intacto", u[3] == "venezuelabike@gmail.com")
    n = con.execute('SELECT nombre, role, runnerId, email FROM "User" WHERE id=?', (NATH_ID,)).fetchone()
    check("Nathalie intacta (nombre/rol/runner/email)",
          n == ('Nathalie Moreno','user','run-nath','nathaliemoreno@gmail.com'), f"→ {n}")
    check("Runners de prueba borrados (run-t1, run-t3)",
          con.execute("SELECT COUNT(*) FROM Runner WHERE id IN ('run-t1','run-t3')").fetchone()[0] == 0)
    check("Runner vinculado a ti sobrevive", con.execute("SELECT COUNT(*) FROM Runner WHERE id='run-main'").fetchone()[0] == 1)
    check("Runner de Nathalie sobrevive", con.execute("SELECT COUNT(*) FROM Runner WHERE id='run-nath'").fetchone()[0] == 1)
    check("Runner huérfano (CSV) sobrevive en modo obligatorio",
          con.execute("SELECT COUNT(*) FROM Runner WHERE id='run-orphan'").fetchone()[0] == 1)
    check("Tokens de prueba borrados, el tuyo conservado",
          con.execute("SELECT COUNT(*) FROM PasswordResetToken").fetchone()[0] == 1)
    check("Inscripciones de prueba borradas (3), reales conservadas (2)",
          con.execute("SELECT COUNT(*) FROM Registration").fetchone()[0] == 2 and
          con.execute("SELECT COUNT(*) FROM Registration WHERE email IN ('venezuelabike@gmail.com','nathaliemoreno@gmail.com')").fetchone()[0] == 2)
    check("Pago colgante (apuntaba a inscripción borrada) eliminado",
          con.execute("SELECT COUNT(*) FROM PaymentRecord WHERE id='pr1'").fetchone()[0] == 0)
    check("Pagos vivos conservados (pr2, pr3)", con.execute("SELECT COUNT(*) FROM PaymentRecord").fetchone()[0] == 2)
    check("Eventos/distancias/categorías intactos", (c["Event"],c["EventDistance"],c["Category"]) == (1,1,1))
    check("BcvRate/Product/Plantilla intactos en modo obligatorio",
          (c["BcvRate"],c["Product"],c["ProductOrder"],c["CategoryTemplate"]) == (1,1,1,1))
    fk = con.execute("PRAGMA foreign_key_check").fetchall()
    check("PRAGMA foreign_key_check: 0 violaciones", fk == [], f"→ {fk}")
    con.close()

def test_b(ddl):
    print("\n═══ TEST B · Obligatorio + Sección 4 OPCIONAL (cero de inscripciones) ═══")
    src = SQL_FILE.read_text(encoding="utf-8")
    lines = src.splitlines()
    opcional, grab = [], False
    for l in lines:
        if "SECCIÓN 5" in l:
            grab = False
        if grab and l.startswith("-- "):
            opcional.append(l[3:])
        if "descomenta las 6 líneas" in l:
            grab = True
    con = build_db("/tmp/vbr-test-b.db", ddl)
    run_sql(con, src)
    con.executescript("\n".join(opcional)); con.commit()
    c = counts(con)
    check("Cero inscripciones", c["Registration"] == 0, f"→ {c['Registration']}")
    check("Cero pagos", c["PaymentRecord"] == 0)
    check("Cero plantillas/productos/pedidos",
          (c["CategoryTemplate"], c["Product"], c["ProductOrder"]) == (0,0,0))
    check("Cero runners sin cuenta viva (queda solo el tuyo y el de Nathalie)",
          con.execute("SELECT COUNT(*) FROM Runner").fetchone()[0] == 2)
    check("Eventos/distancias/categorías intactos", (c["Event"],c["EventDistance"],c["Category"]) == (1,1,1))
    check("BcvRate intacto", c["BcvRate"] == 1)
    check("Tus 2 cuentas intactas tras el cero", c["User"] == 2)
    fk = con.execute("PRAGMA foreign_key_check").fetchall()
    check("PRAGMA foreign_key_check: 0 violaciones", fk == [], f"→ {fk}")
    con.close()

def test_c(ddl):
    print("\n═══ TEST C · UPDATE opcional del runner con nombre cruzado ═══")
    src = SQL_FILE.read_text(encoding="utf-8")
    lines = src.splitlines()
    upd, grab = [], False
    for l in lines:
        if "OPCIONAL (solo si el pre-chequeo" in l:
            grab = True; continue
        if grab and l.strip().startswith("-- ---"):
            break
        if grab and re.match(r"^-- (UPDATE|WHERE|AND)", l):
            upd.append(l[3:])
    con = build_db("/tmp/vbr-test-c.db", ddl)
    run_sql(con, src)
    con.executescript("\n".join(upd)); con.commit()
    r = con.execute("SELECT nombres, apellidos FROM Runner WHERE id='run-main'").fetchone()
    check("Runner vinculado corregido a Vicente Sebastián Hernández Díaz",
          r == ('Vicente Sebastián','Hernández Díaz'), f"→ {r}")
    r2 = con.execute("SELECT nombres, apellidos FROM Runner WHERE id='run-nath'").fetchone()
    check("Runner de Nathalie NO tocado (comparación sensible a mayúsculas)",
          r2 == ('Nathalie','Moreno'), f"→ {r2}")
    con.close()

def main():
    ddl = extract_ddl()
    test_a(ddl)
    test_b(ddl)
    test_c(ddl)
    print("\n" + ("✔ TODOS LOS TESTS PASARON — SQL v4 seguro para producción" if OKS[0]
                   else "✘ HAY FALLOS — NO ejecutar en producción"))
    sys.exit(0 if OKS[0] else 1)

if __name__ == "__main__":
    main()
