// ============================================================
// Motor JSON: parseo con posición de error real, formateo,
// minificado, métricas y utilidades del árbol.
// Sin dependencias. Todo corre en el navegador.
// ============================================================

/**
 * Parsea texto como JSON.
 * @returns {{ok: true, value: any} | {ok: false, error: {message: string, line: number, column: number}}}
 */
export function parseJson(text) {
  if (!text || !text.trim()) {
    return { ok: false, error: { message: 'Entrada vacía', line: 0, column: 0 } };
  }
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch (err) {
    return { ok: false, error: locateError(text, String(err.message)) };
  }
}

/**
 * Traduce el mensaje de V8 a un error con línea y columna.
 *
 * Prioridad: si el texto tiene contenedores sin cerrar, el error
 * "falta cerrar X" es más útil que el genérico de V8, y ademas
 * V8 no siempre da posicion ("Unexpected end of JSON input").
 * Si el balance esta bien, se usa el mensaje de V8 con su posicion.
 */
function locateError(text, message) {
  const spot = locateUnterminated(text);
  if (spot.unclosed) {
    return {
      message: 'JSON incompleto: falta cerrar ' + spot.what,
      line: spot.line,
      column: spot.column,
    };
  }
  const m = message.match(/line (\d+) column (\d+)/);
  if (m) {
    return { message: clean(message), line: +m[1], column: +m[2] };
  }
  const pos = message.match(/position (\d+)/);
  if (pos) {
    return withPos(text, +pos[1], clean(message));
  }
  return { message: clean(message), line: 0, column: 0 };
}

/** Convierte un offset absoluto en línea/columna (base 1). */
function withPos(text, offset, message) {
  const upto = text.slice(0, offset);
  const line = upto.split('\n').length;
  const column = offset - upto.lastIndexOf('\n');
  return { message, line, column };
}

/**
 * Para JSON truncado: recorre el texto respetando strings y escapes,
 * apila los contenedores abiertos y reporta el último sin cerrar.
 * Si el balance está bien pero algo falta, señala el final del texto.
 */
function locateUnterminated(text) {
  const stack = [];
  let inString = false;
  let escaped = false;
  let lastLine = 1, lastCol = 1, line = 1, col = 1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    // actualiza posicion
    if (ch === '\n') { line++; col = 1; } else { col++; }
    lastLine = line; lastCol = col;

    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{' || ch === '[') { stack.push({ ch, line, col }); continue; }
    if (ch === '}' || ch === ']') { stack.pop(); continue; }
  }

  if (stack.length) {
    const top = stack[stack.length - 1];
    return {
      unclosed: true,
      what: top.ch === '{' ? 'una llave {' : 'un corchete [',
      line: top.line,
      column: top.col,
    };
  }
  // balance correcto pero incompleto (p.ej. '{"a":' o '{"a":1,')
  return { unclosed: false, what: 'el valor', line: lastLine, column: lastCol };
}

function clean(msg) {
  return String(msg)
    .replace(/^JSON\.parse:\s*/, '')
    .replace(/\s*in JSON at position.*$/, '')
    .trim();
}

/** Pretty-print con indentación configurable (default 2). */
export function formatJson(value, indent = 2) {
  return JSON.stringify(value, null, indent);
}

/** Minificado: sin espacios, una sola línea. */
export function minifyJson(value) {
  return JSON.stringify(value);
}

/**
 * Elimina whitespace fuera de las cadenas.
 * Opción "Remove white space" del sitio original, pero respetando
 * el contenido de los strings (incluidos espacios dobles dentro).
 */
export function stripWhitespace(text) {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; out += ch; continue; }
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') continue;
    out += ch;
  }
  return out;
}

/** Cuenta nodos, profundidad y composición del valor. */
export function stats(value) {
  let nodes = 0, arrays = 0, objects = 0, maxDepth = 0;
  let strings = 0, numbers = 0, booleans = 0, nulls = 0;
  // `seen` evita bucles en referencias circulares: si un objeto ya fue
  // contado no se vuelve a recorrer (pero el nodo sí suma en `nodes`).
  const seen = new WeakSet();

  (function walk(v, depth) {
    nodes++;
    if (depth > maxDepth) maxDepth = depth;
    if (v === null) { nulls++; return; }
    if (Array.isArray(v)) {
      arrays++;
      if (seen.has(v)) return;
      seen.add(v);
      for (const item of v) walk(item, depth + 1);
      return;
    }
    if (typeof v === 'object') {
      objects++;
      if (seen.has(v)) return;
      seen.add(v);
      for (const k in v) walk(v[k], depth + 1);
      return;
    }
    if (typeof v === 'string') strings++;
    else if (typeof v === 'number') numbers++;
    else if (typeof v === 'boolean') booleans++;
  })(value, 1);

  return { nodes, arrays, objects, strings, numbers, booleans, nulls, maxDepth };
}

/** Número de claves de un objeto/array, o 0 para primitivos. */
export function sizeOf(v) {
  if (Array.isArray(v)) return v.length;
  if (v && typeof v === 'object') return Object.keys(v).length;
  return 0;
}

/** Texto legible de un valor escalar. */
export function leafText(v) {
  if (v === null) return 'null';
  if (typeof v === 'string') return JSON.stringify(v);
  return String(v);
}
