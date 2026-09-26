# Roadmap — JSON Viewer

Estado: `hecho` · `pendiente` · `idea`

---

## Hecho

- Editor CodeMirror 6 con resaltado de sintaxis JSON y error en vivo
- Botones: pegar, copiar, formatear, minificar, quitar espacios, limpiar, cargar archivo
- Validación con línea y columna reales (traducida al español)
- 6 plantillas de color (noche, carburo, terminal, papel, neón, alto contraste)
  con contraste WCAG medido (`tools/contrast.py`)
- Árbol expandible con contadores por rama
- Exportar a `.json` y `.md`; el MD genera tablas para arrays planos
- 100% local: 0 peticiones a terceros, 323 KB gzip
- **Reparador de JSON tolerante** (`src/json-repair.js`): comentarios, comas
  finales, comillas simples, claves sin comillar, `None`/`True`/`NaN`,
  contenedores sin cerrar, JSONL, bloques ``` ```json ``` ```, cabeceras HTTP,
  y texto pegado al final
- **Invariante de no pérdida de datos**: la reparación nunca descarta un valor
  en silencio (ver `tools/json-invariants.test.mjs`)
- Aviso visible de cada corrección aplicada, con opción de aplicarlas al editor

### Tests
| Suite | Casos | Qué cubre |
|---|---|---|
| `json-core.test.mjs` | 20 | parseo, formateo, métricas, error y posición |
| `json-repair.test.mjs` | 27 | cada tipo de reparación |
| `json-invariants.test.mjs` | 17 | no pérdida de datos, determinismo, no bucles |
| `tools/verify.py` | 57 | navegador real (Chromium + CDP) pulsando botones |

---

## Pendiente

### 1. Sistema de reglas extensible (la más importante)
> Hoy las reglas están **hardcodeadas** dentro de `rebuild()` como una función
> gigante. Eso no escala: cada caso nuevo es un `if` más.

**Diseño propuesto:** un registro de reglas sobre una base común.

```js
// src/rules/registry.js
export const rules = [];              // registro extensible
export function defineRule(rule) { rules.push(rule); return rule; }

// cada regla declara: qué detecta, cómo repara, cómo se explica
defineRule({
  id: 'missing-comma',
  detect: (ctx) => ctx.expect('punct', ',') && ctx.peek().isValue(),
  repair: (ctx) => ctx.insert(','),
  explain: () => 'coma ausente: insertada (dato conservado)',
  risk: 'low',                        // low = no puede perder datos
});

// aplicar: correr en orden, pasar el tokenizer a cada una
export function applyRules(tokens, text) { ... }
```

Requisitos:
- Cada regla **declara su riesgo**: `low` (nunca pierde datos), `medium`, `high`
- Las reglas `high` exigen confirmación explícita del usuario
- Cada regla es testeable por separado (los tests actuales pasan a iterar sobre el registro)
- Bucle de plugins: un JSON externo puede añadir reglas sin tocar el core

### 2. Phosphor Icons en vez de emoji
> Hoy los botones usan emoji (`✨`, `📁`, `⤓`), que cambian de aspecto
> según el SO y se ven distintos en iPhone.

- Vendorizar `@phosphor-icons/web` (o `phosphor-icons` con SVG inline)
- Botones con icono + `aria-label` + `title`
- Verificar peso: la web completa son ~130 KB; los iconos usados son mucho menos
- Mantener el glifo como fallback si falla la carga

### 3. Toast por cada corrección aplicada
> Hoy las correcciones se muestran en una lista bajo el pie. Si son muchas,
> el usuario no nota el resumen.

- Un toast por corrección aplicada, con contador
- "Deshacer" en el toast (ver punto 4)
- Agrupar correcciones equivalentes: "3 comas insertadas" en vez de 3 toasts

### 4. Deshacer / historial
> Ahora, si aplicas una reparación, no hay vuelta atrás: el editor se
> sobrescribe. Es el riesgo real de la autocorrección.

DISEÑO:
```
src/history.js  — pila de estados {texto, cursor, timestamp, razón}
                 con tope configurable (p.ej. 50 entradas)
                 Ctrl+Z / Ctrl+Shift+Z para navegar
```

- **Deshacer simple**: revertir la última transformación (reparación, formatear, minificar)
- **Historial completo (opcional)**: panel lateral con los estados, para
  volver a cualquier punto
- Almacenamiento: en memoria por defecto; `localStorage` si se marca "recordar"
- El historial se limpia al "Limpiar" y al cargar archivo nuevo

### 5. Más tests
- Property-based testing (generar JSON aleatorio, romperlo, comprobar no pérdida)
- Tests de rendimiento con archivos grandes (1 MB, 10 MB, 100 MB)
- Tests de accesibilidad (teclado, contraste ya cubierto)
- Tests de la UI de reparaciones con más casos de reparación encadenada

---

## Decisiones técnicas (por si hay que revisitarlas)

| Decisión | Motivo | Costo |
|---|---|---|
| Preact sobre VanJS | ecosistema maduro, 872M de descargas/año | 20 KB más |
| CodeMirror 6 sobre Monaco | Monaco: 97 MB el paquete, 7.6 MB de workers | sin autocomplete sophisticated |
| Vendor local, sin CDN | 0 peticiones a terceros, funciona offline | hay que re-vendorizar al actualizar |
| Sin bundler | cero build, se edita y recarga | sin minificación ni tree-shaking |
| Reparar en memoria, no en el editor | el usuario ve el original y decide | un paso extra |
