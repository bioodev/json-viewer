#!/usr/bin/env python3
"""Capturas de pantalla del JSON Viewer en varios temas (Chromium + CDP)."""
from pathlib import Path
import base64
import json
import os
import subprocess
import tempfile
import time
import urllib.request

import websocket

PORT = int(os.environ.get("JV_PORT", "8903"))
OUT = str(Path(__file__).resolve().parent.parent / "docs")
DEBUG = 9444

SAMPLE = json.dumps(
    {
        "usuario": {
            "id": 84213,
            "nombre": "María Fernández",
            "email": "maria@ejemplo.cl",
            "activo": True,
            "roles": ["admin", "editor"],
            "ultimoAcceso": "2026-09-25T14:32:11Z",
            "meta": None,
        },
        "pedidos": [
            {
                "id": 1001, "total": 45990, "moneda": "CLP", "estado": "enviado",
                "items": [{"sku": "AB-12", "cant": 2, "precio": 22995}],
            },
            {"id": 1002, "total": 1290, "moneda": "CLP", "estado": "pendiente", "items": []},
        ],
        "config": {
            "debug": False, "reintentos": 3,
            "timeouts": {"conexion": 30, "lectura": 10, "escritura": 30},
        },
        "notas": "Acentos: ñ, á, é — símbolos < > & \"citados\".",
    },
    indent=2, ensure_ascii=False,
)

JS_FILL = """(() => {
  const el = document.querySelector('.cm-content');
  el.focus();
  return true;
})()"""

JS_OPEN_ALL = """(() => {
  document.querySelectorAll('details.node').forEach((d) => { d.open = true; d.dataset.user = '1'; });
  return true;
})()"""


def js_set_theme(theme):
    return (
        "(() => { const s = document.querySelector('.theme-pick');"
        " s.value = %s; s.dispatchEvent(new Event('change', {bubbles: true}));"
        " return true; })()" % json.dumps(theme)
    )


def main():
    os.makedirs(OUT, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="jvshot")
    proc = subprocess.Popen(
        [
            "chromium", "--headless", "--no-sandbox", "--disable-gpu",
            "--disable-dev-shm-usage", "--user-data-dir=" + profile,
            "--remote-debugging-port=%d" % DEBUG,
            "--remote-allow-origins=*",
            "--window-size=1440,900",
            "--force-device-scale-factor=2",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        ws_url = None
        t0 = time.time()
        while time.time() - t0 < 25:
            try:
                with urllib.request.urlopen(
                    "http://127.0.0.1:%d/json/version" % DEBUG, timeout=2
                ) as r:
                    ws_url = json.load(r)["webSocketDebuggerUrl"]
                break
            except Exception:
                time.sleep(0.4)
        if not ws_url:
            raise RuntimeError("Chromium no expuso DevTools")

        ws = websocket.create_connection(ws_url, timeout=30)
        mid = [0]

        def send(method, params=None, session=None):
            mid[0] += 1
            msg = {"id": mid[0], "method": method, "params": params or {}}
            if session:
                msg["sessionId"] = session
            ws.send(json.dumps(msg))
            while True:
                raw = json.loads(ws.recv())
                if raw.get("id") == mid[0]:
                    if "error" in raw:
                        raise RuntimeError(str(raw["error"]))
                    return raw.get("result", {})

        tgt = send("Target.createTarget",
                   {"url": "http://127.0.0.1:%d/" % PORT})["targetId"]
        sess = send("Target.attachToTarget",
                    {"targetId": tgt, "flatten": True})["sessionId"]
        send("Page.enable", {}, sess)
        send("Runtime.enable", {}, sess)
        time.sleep(5.0)

        send("Runtime.evaluate", {"expression": JS_FILL}, sess)
        send("Input.dispatchKeyEvent",
             {"type": "keyDown", "key": "a", "code": "KeyA", "modifiers": 2}, sess)
        send("Input.dispatchKeyEvent",
             {"type": "keyUp", "key": "a", "code": "KeyA", "modifiers": 2}, sess)
        send("Input.insertText", {"text": SAMPLE}, sess)
        time.sleep(2.5)
        send("Runtime.evaluate", {"expression": JS_OPEN_ALL}, sess)
        time.sleep(0.8)

        for theme, name in [
            ("noche", "01-tema-noche"),
            ("papel", "02-tema-papel"),
            ("neon", "03-tema-neon"),
        ]:
            send("Runtime.evaluate", {"expression": js_set_theme(theme)}, sess)
            time.sleep(1.5)
            shot = send("Page.captureScreenshot",
                        {"format": "png", "captureBeyondViewport": False}, sess)
            path = os.path.join(OUT, name + ".png")
            with open(path, "wb") as f:
                f.write(base64.b64decode(shot["data"]))
            print("captura %-16s %6d KB" % (name, os.path.getsize(path) // 1024))

        # vista movil
        send("Emulation.setDeviceMetricsOverride",
             {"width": 414, "height": 896, "deviceScaleFactor": 2, "mobile": True}, sess)
        time.sleep(1.2)
        shot = send("Page.captureScreenshot", {"format": "png"}, sess)
        path = os.path.join(OUT, "04-movil.png")
        with open(path, "wb") as f:
            f.write(base64.b64decode(shot["data"]))
        print("captura %-16s %6d KB" % ("04-movil", os.path.getsize(path) // 1024))

        ws.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
        subprocess.run(["rm", "-rf", profile], check=False)


main()
