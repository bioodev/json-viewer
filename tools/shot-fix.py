#!/usr/bin/env python3
"""Captura del caso de reparación: JSON válido + basura al final."""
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
DEBUG = 9455
CASO = '{\n  "usuario": {\n    "id": 42,\n    "nombre": "Ana"\n  },\n  "ok": true\n}\nesto no es json'


def main():
    os.makedirs(OUT, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="jvfix")
    proc = subprocess.Popen(
        [
            "chromium", "--headless", "--no-sandbox", "--disable-gpu",
            "--disable-dev-shm-usage", "--user-data-dir=" + profile,
            "--remote-debugging-port=%d" % DEBUG,
            "--remote-allow-origins=*", "--window-size=1440,900",
            "--force-device-scale-factor=2", "about:blank",
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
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
            raise RuntimeError("no devtools")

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

        tgt = send("Target.createTarget", {"url": "http://127.0.0.1:%d/" % PORT})["targetId"]
        sess = send("Target.attachToTarget", {"targetId": tgt, "flatten": True})["sessionId"]
        send("Page.enable", {}, sess)
        send("Runtime.enable", {}, sess)
        time.sleep(5.0)

        send("Runtime.evaluate",
             {"expression": "(()=>{document.querySelector('.cm-content').focus();return true;})()"}, sess)
        send("Input.dispatchKeyEvent",
             {"type": "keyDown", "key": "a", "code": "KeyA", "modifiers": 2}, sess)
        send("Input.dispatchKeyEvent",
             {"type": "keyUp", "key": "a", "code": "KeyA", "modifiers": 2}, sess)
        send("Input.insertText", {"text": CASO}, sess)
        time.sleep(2.5)

        # abrir el detalle de reparaciones
        send("Runtime.evaluate",
             {"expression": "(()=>{const c=document.querySelector('.fix-chip');if(c)c.click();return true;})()"}, sess)
        time.sleep(1.0)

        shot = send("Page.captureScreenshot", {"format": "png"}, sess)
        path = os.path.join(OUT, "05-reparacion.png")
        with open(path, "wb") as f:
            f.write(base64.b64decode(shot["data"]))
        print("captura %-22s %6d KB" % ("05-reparacion", os.path.getsize(path) // 1024))
        ws.close()
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
        subprocess.run(["rm", "-rf", profile], check=False)


main()
