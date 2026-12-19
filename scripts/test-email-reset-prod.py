#!/usr/bin/env python3
"""Prueba E2E en PRODUCCION del flujo de recuperacion de contrasena.

Verifica que RESEND_API_KEY (configurada en Vercel) realmente ENVIA el correo:
crea un buzon temporal (mail.tm o guerrillamail), registra un usuario de prueba
en produccion, solicita la recuperacion, espera el correo, usa el enlace para
cambiar la contrasena, inicia sesion con la nueva y comprueba que el token
usado ya no sirve.

⚠️ DESDE TURNSTILE: el registro en produccion exige un captchaToken real de
Cloudflare (verificacion humana obligatoria). Sin token el POST /registrarse
devuelve 400 «Falta la verificación humana…» — comportamiento esperado del
guard anti-bot. Este script ya no puede completar el registro por API sola;
para el flujo positivo usar un navegador (el widget genera el token).

Uso:
  python3 scripts/test-email-reset-prod.py [mail.tm|guerrilla] [--wait SEG]

Deja un usuario de prueba en produccion (correo temporal) que el admin puede
ignorar desde /admin/usuarios. Guarda el buzon en /tmp/vbr-mailbox.json para
volver a revisarlo con --recheck sin crear otro usuario.
"""
import json
import random
import re
import string
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

BASE = "https://vzlabike-and-run.vercel.app"
STATE = "/tmp/vbr-mailbox.json"


def rand(n=10):
    return "".join(random.choice(string.ascii_lowercase + string.digits) for _ in range(n))


def http(method, url, data=None, headers=None, timeout=60):
    body = json.dumps(data).encode() if data is not None else None
    r = urllib.request.Request(url, data=body, method=method)
    r.add_header("Accept", "application/json")
    r.add_header("User-Agent", "Mozilla/5.0")
    if data is not None:
        r.add_header("Content-Type", "application/json")
    for k, v in (headers or {}).items():
        r.add_header(k, v)
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            raw = resp.read().decode(errors="replace")
            try:
                return resp.status, json.loads(raw)
            except Exception:
                return resp.status, raw
    except urllib.error.HTTPError as e:
        txt = e.read().decode(errors="replace")
        try:
            return e.code, json.loads(txt)
        except Exception:
            return e.code, txt


def step(results, name, ok, detail=""):
    print(f"[{'OK ' if ok else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""), flush=True)
    results.append(ok)
    return ok


# ---------------- mail.tm ----------------
class MailTm:
    name = "mail.tm"

    def __init__(self):
        self.token = None
        self.addr = None
        self.last_from = ""

    def create(self):
        st, domains = http("GET", "https://api.mail.tm/domains?page=1")
        members = domains if isinstance(domains, list) else (domains or {}).get("hydra:member", [])
        if not members:
            raise RuntimeError(f"sin dominios: {domains}")
        self.addr = f"vbrprueba{rand(8)}@{members[0]['domain']}"
        pw = rand(14) + "Aa1!"
        st, acc = http("POST", "https://api.mail.tm/accounts", {"address": self.addr, "password": pw})
        if st not in (200, 201):
            raise RuntimeError(f"account {st}: {acc}")
        st, tok = http("POST", "https://api.mail.tm/token", {"address": self.addr, "password": pw})
        self.token = (tok or {}).get("token") if isinstance(tok, dict) else None
        if not self.token:
            raise RuntimeError(f"token {st}: {tok}")
        return {"provider": "mail.tm", "addr": self.addr, "pw": pw}

    def restore(self, state):
        self.addr = state["addr"]
        st, tok = http("POST", "https://api.mail.tm/token", {"address": self.addr, "password": state["pw"]})
        self.token = (tok or {}).get("token") if isinstance(tok, dict) else None
        return bool(self.token)

    def inbox(self):
        st, lst = http("GET", "https://api.mail.tm/messages?page=1", headers={"Authorization": f"Bearer {self.token}"})
        items = lst if isinstance(lst, list) else (lst or {}).get("hydra:member", [])
        out = []
        for m in items:
            frm = (m.get("from") or {}) if isinstance(m.get("from"), dict) else {}
            self.last_from = frm.get("address") or self.last_from
            st2, full = http("GET", f"https://api.mail.tm/messages/{m.get('id')}", headers={"Authorization": f"Bearer {self.token}"})
            if isinstance(full, dict):
                out.append((m.get("subject", ""), str(full.get("text") or "") + " " + str(full.get("html") or "")))
        return out


# ---------------- guerrillamail ----------------
class Guerrilla:
    name = "guerrilla"

    def __init__(self):
        self.sid = None
        self.addr = None
        self.last_from = ""

    def _call(self, f, extra=None):
        q = {"f": f, "sid_token": self.sid or "", "ip": "127.0.0.1", "agent": "Mozilla"}
        q.update(extra or {})
        return http("GET", "https://api.guerrillamail.com/ajax.php?" + urllib.parse.urlencode(q))

    def create(self):
        st, acc = self._call("get_email_address")
        if st != 200 or not isinstance(acc, dict):
            raise RuntimeError(f"get_email_address {st}: {acc}")
        self.addr = acc["email_addr"]
        self.sid = acc["sid_token"]
        return {"provider": "guerrilla", "addr": self.addr, "sid": self.sid}

    def restore(self, state):
        self.addr = state["addr"]
        self.sid = state["sid"]
        return True

    def inbox(self):
        st, lst = self._call("get_email_list", {"offset": 0})
        items = (lst or {}).get("list", []) if isinstance(lst, dict) else []
        out = []
        for m in items:
            self.last_from = m.get("mail_from") or self.last_from
            st2, full = self._call("fetch_email", {"email_id": m.get("mail_id")})
            if isinstance(full, dict):
                out.append((m.get("mail_subject", ""), str(full.get("mail_body") or "")))
        return out


PROVIDERS = {"mail.tm": MailTm, "guerrilla": Guerrilla}


def find_reset_link(texts):
    for _subj, blob in texts:
        m = re.search(r"https?://[^\s\"'<>]+/restablecer-contrasena\?token=[A-Za-z0-9_\-=&;%]+", blob)
        if m:
            return m.group(0).replace("&amp;", "&")
    return None


def main():
    args = sys.argv[1:]
    recheck = "--recheck" in args
    wait_s = 180
    if "--wait" in args:
        wait_s = int(args[args.index("--wait") + 1])
    pname = next((a for a in args if a in PROVIDERS), "mail.tm")

    results = []
    box = PROVIDERS[pname]()

    if recheck:
        state = json.load(open(STATE))
        if state["provider"] != pname:
            print(f"El buzon guardado es de {state['provider']}, no de {pname}")
            return 2
        ok = box.restore(state)
        if not step(results, f"Re-acceso al buzon {box.addr}", ok):
            return 2
    else:
        try:
            state = box.create()
        except Exception as e:
            print("FAIL creando buzon:", e)
            return 2
        json.dump(state, open(STATE, "w"))

        cedula = f"V-{random.randint(29000001, 29999999)}"
        pwd1 = f"Prueba{rand(6)}a1!"
        st, reg = http("POST", f"{BASE}/api/auth/registrarse", {
            "nombre": "Prueba", "apellido": "Correos VBR",
            "email": box.addr, "password": pwd1, "cedula": cedula,
        })
        if not step(results, "Registro de usuario de prueba en produccion", st == 200, f"HTTP {st} {cedula} {box.addr}"):
            print(reg)
            return 2

        st, fp = http("POST", f"{BASE}/api/auth/recuperar-contrasena", {"email": box.addr})
        msg = (fp or {}).get("message", "") if isinstance(fp, dict) else str(fp)
        step(results, "Solicitud de recuperacion", st == 200, f"HTTP {st} :: {msg[:70]}")

    # Esperar el correo
    reset_url = None
    subject = ""
    seen = 0
    deadline = time.time() + wait_s
    while time.time() < deadline and not reset_url:
        try:
            texts = box.inbox()
        except Exception as e:
            texts = []
            print(f"  (error leyendo buzon: {e})", flush=True)
        seen = len(texts)
        reset_url = find_reset_link(texts)
        if texts and not reset_url:
            print(f"  buzon tiene {len(texts)} correo(s) sin enlace: {[s[:50] for s, _ in texts]}", flush=True)
        if not reset_url:
            time.sleep(10)

    step(results, "Correo de recuperacion RECIBIDO (Resend entrega)", bool(reset_url),
         f"asunto: {subject or 'ver buzon'}; correos en buzon: {seen}" if not reset_url else f"{wait_s}s max; remitente: {getattr(box, 'last_from', '')}")
    if not reset_url:
        print("No llego el enlace. Causa mas probable: el dominio del remitente (FROM_EMAIL) no esta verificado en Resend.")
        return 1

    token = re.search(r"token=([^&]+)", reset_url).group(1)
    pwd2 = f"Nueva{rand(6)}b2!"
    st, rs = http("POST", f"{BASE}/api/auth/restablecer-contrasena", {"token": token, "password": pwd2})
    step(results, "Restablecer contrasena con el token del correo", st == 200, f"HTTP {st} :: {(rs or {}).get('message', rs) if isinstance(rs, dict) else rs}")

    st, lg = http("POST", f"{BASE}/api/auth/iniciar-sesion", {"email": box.addr, "password": pwd2})
    step(results, "Login con la nueva contrasena", st == 200, f"HTTP {st}")

    st, rs2 = http("POST", f"{BASE}/api/auth/restablecer-contrasena", {"token": token, "password": pwd1 if not recheck else pwd2})
    step(results, "Token usado YA NO sirve (un solo uso)", st == 400, f"HTTP {st}")

    print("\nRESULTADO:", "TODO OK" if all(results) else "HAY FALLOS")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
