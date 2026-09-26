# JSON Viewer

Visor, formateador y **reparador** de JSON. Todo en el navegador: sin servidor,
sin cuentas, sin build, sin una sola petición a un tercero.

Abre `index.html` y ya. No hay paso de instalación.

```
python3 -m http.server 8903      # o cualquier servidor estático
```

(Se necesita un servidor porque la app usa módulos ES. Con `file://` no carga.)

## Qué hace

- **Validar** con línea y columna reales, en español
- **Formatear** / minificar / quitar espacios en blanco
- **Reparar** JSON roto en vez de rendirse
- **Árbol** expandible con contadores por rama
- **Plantillas de color** (6 paletas, contraste WCAG medido)
- **Exportar** a `.json` y `.md`

## El reparador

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

```
tools/json-invariants.test.mjs   # borra cada coma del JSON y comprueba
                                 # que ninguna hoja desaparece
```

Única excepción documentada: borrar la coma entre dos números dentro de un
array los fusiona (`[2,3]` → `[23]`). Ningún reparador puede detectarlo.

## Privacidad

- 0 peticiones a terceros (verificado en cada test de navegador)
- El texto se guarda en el `localStorage` de tu navegador, nunca sale
- Las librerías están vendorizadas en `vendor/`, no vienen de un CDN
- Sin analítica, sin cuentas, sin base de datos

## Tests

```bash
node --test tools/json-core.test.mjs        # 20  motor
node --test tools/json-repair.test.mjs      # 27  reparaciones
node --test tools/json-invariants.test.mjs  # 17  no pérdida de datos
python3 tools/contrast.py                   # contraste WCAG de las paletas

# navegador real (Chromium + CDP), pulsa botones de verdad
python3 tools/verify.py 8903                # 57
python3 tools/screenshots.py                # capturas en docs/
```

## Stack

Preact 10 + CodeMirror 6, sin bundler. Módulos ES servidos como archivos
propios vía import map. 323 KB gzip en total, 43 KB de código propio.

Monaco se descartó: el paquete pesa 97 MB y carga ~7 MB de workers.
CodeMirror 6 pesa 1,16 MB sin comprimir.

## Roadmap

Ver [`ROADMAP.md`](ROADMAP.md). Lo pendiente: sistema de reglas extensible
(las reglas están hardcodeadas ahora), Phosphor Icons, toast por corrección,
deshacer/historial, y property-based testing.
