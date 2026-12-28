# 🧩 JSON Viewer

![Preact](https://img.shields.io/badge/Preact-10-blue?logo=preact) ![CodeMirror](https://img.shields.io/badge/CodeMirror-6-blue) ![JavaScript](https://img.shields.io/badge/JavaScript-sin%20build-blue?logo=javascript) ![Licencia](https://img.shields.io/badge/licencia-MIT-green)

> Visor, formateador y **reparador** de JSON. Todo en el navegador: sin servidor propio, sin cuentas, sin build y sin peticiones a terceros.

**Demo:** https://json-viewer-bioodev.netlify.app

![JSON Viewer reparando un texto que no era JSON válido](docs/05-reparacion.png)

## ✨ Qué incluye

- **Validación** con línea y columna reales, en español.
- **Formato:** formatear, minificar y quitar espacios.
- **Reparación** de JSON roto, explicando cada corrección.
- **Árbol** expandible con contadores por rama.
- **6 paletas** de color con contraste WCAG medido.
- **Exportación** a `.json` y `.md`.

## 🔄 Cómo funciona

![Arquitectura: el texto entra al editor; si es JSON válido lo lee JSON.parse y, si está roto, lo corrige el reparador; ambos caminos llegan al árbol y la exportación](docs/arquitectura.png)

Si el JSON es válido pasa directo; si está roto, el reparador lo corrige y avisa. El diagrama se genera con [Trama](https://github.com/bioodev/trama) desde [docs/arquitectura.trama](docs/arquitectura.trama).

---

## ⚙️ Requisitos

| | Qué | Para qué |
|---|---|---|
| 🌐 | Un navegador moderno | Usar la app |
| 🐍 | Python 3 u otro servidor estático | Servir los módulos (con `file://` no carga) |
| 🟩 | Node.js | Correr las pruebas |

## 🚀 Uso

No hay paso de instalación. Desde la carpeta del repositorio:

```bash
python3 -m http.server 8903
```

Abre <http://localhost:8903>.

## 🔧 El reparador

Es la parte que la distingue. Si el JSON no es válido del todo, no dice
"error" y se acaba: intenta repararlo y **explica qué corrigió**.

| Entrada | Resultado |
|---|---|
| `{"a":1}` + `basura` pegada | contenido extra ignorado |
| `{"a": 1 "b": 2}` (coma borrada) | coma insertada, **dato conservado** |
| `[1 2 3]` | comas insertadas |
| `{'a':'x'}` | comillas dobles |
| `{a: 1}` | claves corregidas |
| `{"a": None, "b": True}` | estilo Python → JSON |
| `{"a": NaN}` | → `null` |
| `{"a": [1, 2` | contenedor cerrado |
| `{"a":1}` + `{"a":2}` | JSONL detectado |
| ` ```json ... ``` ` | envoltura quitada |
| `HTTP/1.1 200 OK` + cuerpo | cabeceras ignoradas |
| `//` y `/* */` | comentarios eliminados |

Cada corrección aparece con un `⚠` en el pie, y hay un botón para aplicarlas
al editor.

### Invariante: nunca se pierde información

La regla de oro del reparador es que **no descarta valores en silencio**. Si no
entiende un token, lo conserva como `null` visible y lo reporta, o falla
explícitamente. Está verificado por tests:

```text
tools/json-invariants.test.mjs   # borra cada coma del JSON y comprueba
                                 # que ninguna hoja desaparece
```

Única excepción documentada: borrar la coma entre dos números dentro de un
array los fusiona (`[2,3]` → `[23]`). Ningún reparador puede detectarlo.

## 🔐 Privacidad

- Sin peticiones a terceros.
- El texto se guarda en el `localStorage` de tu navegador; no se envía.
- Las librerías están incluidas en `vendor/`, no vienen de un CDN.
- Sin analítica, sin cuentas y sin base de datos.

## 🧪 Pruebas

```bash
node --test tools/json-core.test.mjs        # 20  motor
node --test tools/json-repair.test.mjs      # 27  reparaciones
node --test tools/json-invariants.test.mjs  # 17  no pérdida de datos
python3 tools/contrast.py                   # contraste WCAG de las paletas
```

Con el servidor levantado, las pruebas en navegador piden `chromium` en el PATH y el paquete `websocket-client`:

```bash
python3 tools/verify.py 8903                # 57 comprobaciones
python3 tools/screenshots.py                # capturas en docs/
```

## ⚠️ Limitaciones

- Si se borra la coma entre dos números de un array, se fusionan (`[2,3]` → `[23]`) y ningún reparador puede detectarlo.
- Las reglas de reparación están fijas en el código.
- Las comprobaciones en navegador usan Chrome; no se ha probado en otros navegadores.
- El texto queda guardado en el navegador: en un equipo compartido, borra los datos del sitio al terminar.

## 🗂️ Estructura

```text
index.html, app.js, app.css  ← la app
src/                         ← motor, reparador y vistas
tools/                       ← pruebas y capturas
vendor/                      ← librerías de terceros
docs/                        ← capturas
```

Usa Preact 10 y CodeMirror 6, sin bundler: módulos ES con import map. Lo pendiente está en el [ROADMAP](ROADMAP.md).

---

## ⚖️ Licencia

Código propio con licencia [MIT](LICENSE). Las librerías de `vendor/` conservan las suyas: ver [LICENCIAS-TERCEROS.md](LICENCIAS-TERCEROS.md).

## 👤 Autoría

Proyecto de Enrique Fernández Mora (@bioodev). Lo escribió su agente de IA (Hermes), bajo su dirección.
