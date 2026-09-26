#!/usr/bin/env python3
"""
Verificacion real del JSON Viewer con Chromium + CDP (sin Playwright).
Recoge errores de consola, excepciones y peticiones fallidas o externas;
luego comprueba el DOM y pulsa los botones de verdad.
"""
import json
import subprocess
import sys
import tempfile
import time
import urllib.request

import websocket

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8903
URL = "http://127.0.0.1:%d/" % PORT
DEBUG_PORT = 9333
PROFILE = tempfile.mkdtemp(prefix="jvprof")

proc = subprocess.Popen(
    [
        "chromium", "--headless", "--no-sandbox", "--disable-gpu",
        "--disable-dev-shm-usage", "--user-data-dir=" + PROFILE,
        "--remote-debugging-port=%d" % DEBUG_PORT,
        "--remote-allow-origins=*",
        "about:blank",
    ],
    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
)

results = []


def wait_for_devtools(timeout=25):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with urllib.request.urlopen(
                "http://127.0.0.1:%d/json/version" % DEBUG_PORT, timeout=2
            ) as r:
                return json.load(r)["webSocketDebuggerUrl"]
        except Exception:
            time.sleep(0.4)
    raise RuntimeError("Chromium no expuso DevTools")


class CDP:
    def __init__(self, ws_url):
        self.ws = websocket.create_connection(ws_url, timeout=25)
        self.msg_id = 0
        self.events = []

    def send(self, method, params=None, session=None):
        self.msg_id += 1
        msg = {"id": self.msg_id, "method": method, "params": params or {}}
        if session:
            msg["sessionId"] = session
        self.ws.send(json.dumps(msg))
        while True:
            raw = json.loads(self.ws.recv())
            if raw.get("id") == self.msg_id:
                if "error" in raw:
                    raise RuntimeError("%s: %s" % (method, raw["error"]))
                return raw.get("result", {})
            self.events.append(raw)

    def drain(self, seconds=1.0):
        end = time.time() + seconds
        self.ws.settimeout(0.4)
        while time.time() < end:
            try:
                self.events.append(json.loads(self.ws.recv()))
            except Exception:
                pass
        self.ws.settimeout(25)

    def eval(self, expr, session):
        r = self.send(
            "Runtime.evaluate",
            {"expression": expr, "awaitPromise": True, "returnByValue": True},
            session,
        )
        if r.get("exceptionDetails"):
            raise RuntimeError(
                r["exceptionDetails"].get("exception", {}).get("description")
                or r["exceptionDetails"].get("text", "error")
            )
        return r.get("result", {}).get("value")


def check(name, expr, expect=None):
    """expect: un valor literal (comparacion con ==) o una lambda (predicado)."""
    try:
        value = cdp.eval(expr, sess)
    except Exception as e:
        print("  [FALLA] %s -> %s" % (name, e))
        results.append(False)
        return False
    if expect is None:
        good = bool(value)
    elif callable(expect):
        try:
            good = bool(expect(value))
        except Exception as exc:
            print("       (predicado lanzo: %s)" % exc)
            good = False
    else:
        good = value == expect
    print("  [%s] %s -> %s" % ("ok" if good else "FALLA", name, str(value)[:150]))
    results.append(good)
    return good


def click_btn(text):
    cdp.eval(
        """(() => {
          const b = [...document.querySelectorAll('.btn')]
            .find(x => (x.title || '').includes(%s) || x.innerText.includes(%s));
          if (!b) throw new Error('no existe el boton: ' + %s);
          b.click();
          return true;
        })()"""
        % (json.dumps(text), json.dumps(text), json.dumps(text)),
        sess,
    )


def type_text(text):
    cdp.send("Input.dispatchKeyEvent",
             {"type": "keyDown", "key": "a", "code": "KeyA", "modifiers": 2}, sess)
    cdp.send("Input.dispatchKeyEvent",
             {"type": "keyUp", "key": "a", "code": "KeyA", "modifiers": 2}, sess)
    cdp.send("Input.insertText", {"text": text}, sess)
    time.sleep(1.2)
    cdp.drain(0.5)


cdp = None
sess = None
try:
    cdp = CDP(wait_for_devtools())
    tgt = cdp.send("Target.createTarget", {"url": "about:blank"})["targetId"]
    sess = cdp.send("Target.attachToTarget", {"targetId": tgt, "flatten": True})["sessionId"]
    for m in ("Runtime.enable", "Log.enable", "Network.enable", "Page.enable"):
        cdp.send(m, {}, sess)

    cdp.send("Page.navigate", {"url": URL}, sess)
    time.sleep(5.0)
    cdp.drain(1.5)

    problems, failed, external = [], [], []
    for ev in cdp.events:
        m = ev.get("method")
        p = ev.get("params", {})
        if m == "Runtime.exceptionThrown":
            d = p.get("exceptionDetails", {})
            desc = d.get("exception", {}).get("description") or d.get("text", "?")
            problems.append("EXCEPCION: " + str(desc)[:400])
        elif m == "Runtime.consoleAPICalled" and p.get("type") in ("error", "warning"):
            txt = " ".join(str(a.get("value", a.get("description", ""))) for a in p.get("args", []))
            problems.append("CONSOLE %s: %s" % (p["type"], txt[:300]))
        elif m == "Log.entryAdded" and p.get("entry", {}).get("level") == "error":
            e = p["entry"]
            problems.append("LOG: %s %s" % (str(e.get("text", ""))[:200], e.get("url", "")))
        elif m == "Network.loadingFailed":
            failed.append("RED: %s %s" % (p.get("type"), p.get("errorText")))
        elif m == "Network.responseReceived":
            r = p.get("response", {})
            if r.get("status", 200) >= 400:
                failed.append("HTTP %s: %s" % (r["status"], r.get("url")))
        elif m == "Network.requestWillBeSent":
            u = ev["params"]["request"]["url"]
            if not u.startswith("http://127.0.0.1:%d" % PORT) and not u.startswith("data:"):
                external.append(u)

    print("=== ERRORES DE CONSOLA / EXCEPCIONES ===")
    print("\n".join("  - " + x for x in problems[:12]) if problems else "  ninguno")
    print("=== PETICIONES FALLIDAS ===")
    print("\n".join("  - " + x for x in failed[:12]) if failed else "  ninguna")
    print("=== PETICIONES EXTERNAS (esperado 0) ===")
    print("  %d %s" % (len(external), ", ".join(external[:5])))
    results.append(len(failed) == 0)
    results.append(len(external) == 0)

    print("=== ESTADO DEL DOM ===")
    check("titulo correcto", "document.title", "JSON Viewer")
    check("sin error de JS capturado",
          "document.documentElement.dataset.jsError || 'ninguno'",
          lambda v: v == "ninguno")
    check("botones visibles", "document.querySelectorAll('.btn').length",
          lambda v: v >= 10)
    check("editor CodeMirror montado", "!!document.querySelector('.cm-editor')", True)
    check("arbol montado", "!!document.querySelector('.tree-host')", True)
    check("nodos del arbol", "document.querySelectorAll('.tree-host details.node').length",
          lambda v: v >= 1)
    check("ejemplo precargado es valido",
          "document.querySelector('.pane-foot').innerText.includes('válido')", True)
    check("metricas en el pie",
          "document.querySelector('.pane-foot').innerText.match(/nodos/) !== null", True)

    print("=== TEXTO QUE NO ES JSON (debe fallar de verdad) ===")
    cdp.eval("(() => { document.querySelector('.cm-content').focus(); return true; })()", sess)
    # un JSON truncado AHORA se repara (comportamiento nuevo y deseado)
    type_text('{" roto": [1,2,')
    check("json truncado: se repara en vez de fallar",
          "document.querySelector('.pane-foot').innerText.startsWith('\u2713')", True)
    check("json truncado: avisa de la reparacion", "!!document.querySelector('.fix-chip')", True)
    # texto que no es JSON en absoluto: si debe fallar
    type_text('esto es texto plano sin estructura ninguna')
    check("texto plano: falla de verdad",
          "document.querySelector('.pane-foot').innerText.startsWith('\u2715')", True)
    check("texto plano: oculta el arbol", "!document.querySelector('.tree-host')", True)
    check("texto plano: mensaje en español",
          "document.querySelector('.pane-foot').innerText.includes('No parece JSON')", True)

    print("=== JSON VALIDO Y BOTONES ===")
    type_text('{"a":1,"b":[1,2,3],"c":{"d":"texto con  espacios  dentro"}}')
    check("vuelve a ser valido",
          "document.querySelector('.pane-foot').innerText.includes('válido')", True)
    check("arbol vuelve", "!!document.querySelector('.tree-host')", True)
    check("hoja string visible",
          "document.querySelector('.tree-host').innerText.includes('texto con')", True)

    print("  -- Formatear --")
    click_btn("Formatear")
    time.sleep(0.8)
    check("formatea con 2 espacios",
          "document.querySelector('.cm-content').innerText.includes('\\n  \"a\"')", True)

    print("  -- Minificar --")
    click_btn("Minificar")
    time.sleep(0.8)
    check("minificado en una linea",
          "!document.querySelector('.cm-content').innerText.includes('\\n')", True)
    check("sigue valido tras minificar",
          "document.querySelector('.pane-foot').innerText.includes('válido')", True)

    print("  -- Quitar espacios --")
    click_btn("Eliminar espacios en blanco")
    time.sleep(0.8)
    check("conserva espacios dentro del string",
          "document.querySelector('.cm-content').innerText.includes('texto con  espacios  dentro')", True)
    check("quita espacios fuera del string",
          "document.querySelector('.cm-content').innerText.includes('{\"a\":1')", True)

    print("=== RESISTENCIA: TU CASO REAL ===")
    # el caso que reporto el usuario: JSON valido + basura al final
    type_text('{\n  "a": 1\n}\nesto no es json')
    check("acepta json con basura al final",
          "document.querySelector('.pane-foot').innerText.startsWith('\u2713')", True)
    check("muestra chip de correccion", "!!document.querySelector('.fix-chip')", True)
    check("el arbol se dibuja pese a la basura", "!!document.querySelector('.tree-host')", True)
    check("el valor se leyo bien",
          "document.querySelector('.tree-host').innerText.includes('1')", True)
    # abrir el detalle
    cdp.eval("(() => { document.querySelector('.fix-chip').click(); return true; })()", sess)
    time.sleep(0.6)
    check("la lista de reparaciones se abre", "!!document.querySelector('.fix-list')", True)
    check("menciona el contenido extra",
          "document.querySelector('.fix-list').innerText.includes('extra')", True)
    print("       texto: %r" % cdp.eval(
        "document.querySelector('.fix-list').innerText.replace(/\\n/g,' | ')", sess))
    # aplicar la reparacion al editor
    cdp.eval("""(() => {
      const b = [...document.querySelectorAll('.fix-list .btn')].find(x => x.innerText.includes('Aplicar'));
      b.click(); return true; })()""", sess)
    time.sleep(0.9)
    check("editor queda con el json reparado",
          "!document.querySelector('.cm-content').innerText.includes('esto no es json')", True)
    check("ya no hay basura: sin correcciones",
          "!document.querySelector('.fix-chip')", True)

    print("=== RESISTENCIA: OTROS CASOS ===")
    for nombre, texto, debe in [
        ("comentarios", '{\n // c\n "a": 1\n}', True),
        ("coma final", '{"a":1,}', True),
        ("comillas simples", "{'a':'x'}", True),
        ("claves sin comilla", "{a:1}", True),
        ("None/True Python", '{"a":None,"b":True}', True),
        ("sin cerrar", '{"a":[1,2', True),
        ("NaN", '{"a":NaN}', True),
        ("code fence", '```json\n{"a":1}\n```', True),
        ("jsonl", '{"a":1}\n{"a":2}', True),
        ("texto plano", 'esto no es json para nada', False),
    ]:
        type_text(texto)
        ok_actual = cdp.eval(
            "document.querySelector('.pane-foot').innerText.startsWith('\u2713')", sess)
        check("repara: %s" % nombre, "true", lambda v, w=ok_actual, d=debe: w == d)

    print("=== BUG DE PERDIDA DE DATOS (coma borrada) ===")
    type_text('{"a": 1 "b": 2 "c": 3}')
    check("coma borrada: sigue siendo valido",
          "document.querySelector('.pane-foot').innerText.startsWith('\u2713')", True)
    check("coma borrada: NO se pierde la clave b",
          "document.querySelector('.tree-host').innerText.includes('\"b\"')", True)
    check("coma borrada: NO se pierde el valor 2",
          "document.querySelector('.tree-host').innerText.includes('2')", True)
    check("coma borrada: NO se pierde la clave c",
          "document.querySelector('.tree-host').innerText.includes('\"c\"')", True)
    check("coma borrada: avisa de la insercion",
          "!!document.querySelector('.fix-chip')", True)
    print("       pie: %r" % cdp.eval(
        "document.querySelector('.pane-foot').innerText.replace(/\\n/g,' | ')", sess))
    # en array
    type_text('[1 2 3 4 5]')
    check("array sin comas: conserva 5 elementos",
          "document.querySelector('.tree-host').innerText.includes('5')", True)

    print("  -- Limpiar --")
    click_btn("Limpiar")
    time.sleep(0.8)
    check("editor vacio",
          "document.querySelector('.cm-content').innerText.trim() === ''", True)

    print("=== TEMAS ===")
    for theme, var, val in [
        ("papel", "--bg", "#fbfaf7"),
        ("neon", "--accent", "#ff2e97"),
        ("terminal", "--fg", "#c8f7c5"),
        ("alto-con", "--key", "#66d9ff"),
    ]:
        cdp.eval(
            """(() => {
              const s = document.querySelector('.theme-pick');
              s.value = %s;
              s.dispatchEvent(new Event('change', {bubbles:true}));
              return true;
            })()""" % json.dumps(theme),
            sess,
        )
        time.sleep(0.9)
        check("tema %s aplica %s" % (theme, var),
              "getComputedStyle(document.documentElement).getPropertyValue(%s).trim()"
              % json.dumps(var),
              lambda v, val=val: v.lower() == val.lower())
    check("tema persistido", "localStorage.getItem('jsonviewer.theme')", "alto-con")
    check("colorScheme oscuro en alto contraste",
          "document.documentElement.style.colorScheme", "dark")
    check("opciones en el select",
          "document.querySelectorAll('.theme-pick option').length",
          lambda v: v >= 6)

    print("=== DIALOGO ===")
    click_btn("Acerca de")
    time.sleep(0.6)
    check("dialogo abierto", "!!document.querySelector('dialog[open]')", True)
    cdp.eval("(() => { document.querySelector('dialog').close(); return true; })()", sess)

    print("=== PESO DE RECURSOS ===")
    info = cdp.eval(
        """(() => {
          const r = performance.getEntriesByType('resource');
          const total = r.reduce((a,b) => a + (b.encodedBodySize || b.transferSize || 0), 0);
          return JSON.stringify({
            archivos: r.length,
            kb: Math.round(total/1024),
            externos: r.filter(x => !x.name.startsWith(location.origin)).length
          });
        })()""",
        sess,
    )
    print("  " + str(info))
    res = json.loads(info)
    check("menos de 1400 KB transferidos",
          "Math.round(performance.getEntriesByType('resource').reduce((a,b)=>a+(b.encodedBodySize||b.transferSize||0),0)/1024)",
          lambda v: v < 1400)

    print()
    passed = all(results)
    print("RESULTADO: %s (%d/%d comprobaciones)" % (
        "OK" if passed else "FALLA",
        sum(1 for r in results if r), len(results)))
    code = 0 if passed else 1
finally:
    try:
        if cdp:
            cdp.ws.close()
    except Exception:
        pass
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except Exception:
        proc.kill()
    subprocess.run(["rm", "-rf", PROFILE], check=False)

sys.exit(code)