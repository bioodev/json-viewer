// ============================================================
// Reparador de JSON tolerante.
//
// Objetivo: que la app NO se rinda ante JSON "casi válido".
// Un tokenizador propio + reconstrucción tolerante cubre los
// casos que JSON.parse rechaza:
//
//   - basura despues del JSON      {"a":1}\nesto es basura
//   - JSONL / NDJSON               una linea por documento
//   - envolturas                   ```json ... ``` o cabeceras HTTP
//   - comentarios                  // y /* */ (JSON con comentarios)
//   - comas finales                {"a":1,}
//   - comillas simples             {'a': 'x'}
//   - claves sin comilla           {a: 1}
//   - literales estilo Python      None / True / False
//   - NaN / Infinity               no existen en JSON
//   - saltos de linea en strings   "a\nb" pegado a mano
//   - contenedores sin cerrar      {"a":[1
//
// Devuelve SIEMPRE la lista de reparaciones aplicadas, para poder
// mostrarla al usuario en vez de tragarsela en silencio.
// ============================================================

const PUNCT = '{}[]:,';
const WS = ' \t\r\n';

/**
 * Tokeniza de forma tolerante. Descarta basura entre tokens, pero
 * la registra como `junk` para poder informar.
 * @returns {{tokens: Array, junk: Array}}
 */
export function tokenize(text) {
  const tokens = [];
  const junk = [];
  let i = 0;
  const n = text.length;
  text0 = text;

  while (i < n) {
    const ch = text[i];

    // espacio
    if (WS.includes(ch)) { i++; continue; }

    // comentario de linea  // ...
    if (ch === '/' && text[i + 1] === '/') {
      while (i < n && text[i] !== '\n') i++;
      continue;
    }
    // comentario de bloque  /* ... */
    if (ch === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < n && !(text[i] === '*' && text[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    // comilla doble: string normal
    if (ch === '"') {
      const t = readString(text, i, '"');
      if (t) {
        tokens.push({
          type: 'string', value: t.value, raw: t.raw,
          hasControl: t.hasControl, unterminated: !!t.unterminated,
        });
        i = t.end; continue;
      }
    }

    // comilla simple: string no estandar -> se acepta
    if (ch === "'") {
      const t = readString(text, i, "'");
      if (t) { tokens.push({ type: 'string', value: t.value, raw: t.raw, single: true }); i = t.end; continue; }
    }

    // numero
    if (isNumStart(ch)) {
      const start = i;
      while (i < n && /[0-9eE+\-.]/.test(text[i])) i++;
      const raw = text.slice(start, i);
      const num = Number(raw);
      if (Number.isFinite(num)) {
        tokens.push({ type: 'number', value: num, raw });
      } else {
        // 1.2.3 o similar: se come solo la parte valida
        const m = raw.match(/^-?\d+(\.\d+)?([eE][+-]?\d+)?/);
        tokens.push({ type: 'number', value: m ? Number(m[0]) : 0, raw: m ? m[0] : '0' });
      }
      continue;
    }

    // identificadores / palabras: true false null None True False NaN Infinity
    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < n && /[A-Za-z0-9_]/.test(text[i])) i++;
      const word = text.slice(start, i);
      const lit = literalValue(word);
      if (lit !== undefined) {
        tokens.push({ type: 'literal', value: lit, raw: word, coerced: word !== String(lit) });
      } else {
        // no es un literal -> probablemente basura o una clave sin comilla
        tokens.push({ type: 'word', value: word, raw: word });
      }
      continue;
    }

    if (PUNCT.includes(ch)) {
      tokens.push({ type: 'punct', value: ch, raw: ch });
      i++;
      continue;
    }

    // basura: caracter no reconocido
    const start = i;
    while (i < n && !WS.includes(text[i]) && !PUNCT.includes(text[i])
           && !/["'A-Za-z0-9_]/.test(text[i])) i++;
    if (i === start) i++; // evita bucle infinito
    junk.push(text.slice(start, i));
  }

  return { tokens, junk };
}

/** Lee un string respetando escapes. Devuelve null si no cierra. */
function readString(text, start, quote) {
  let i = start + 1;
  let value = '';
  let hasControl = false;
  const n = text.length;

  while (i < n) {
    const ch = text[i];
    if (ch === '\\') {
      const nx = text[i + 1];
      switch (nx) {
        case 'n': value += '\n'; i += 2; break;
        case 't': value += '\t'; i += 2; break;
        case 'r': value += '\r'; i += 2; break;
        case 'b': value += '\b'; i += 2; break;
        case 'f': value += '\f'; i += 2; break;
        case '"': value += '"'; i += 2; break;
        case "'": value += "'"; i += 2; break;
        case '\\': value += '\\'; i += 2; break;
        case '/': value += '/'; i += 2; break;
        case 'u': {
          const hex = text.slice(i + 2, i + 6);
          if (/^[0-9a-fA-F]{4}$/.test(hex)) { value += String.fromCharCode(parseInt(hex, 16)); i += 6; }
          else { value += '\\u'; i += 2; }
          break;
        }
        default:
          // escape desconocido (ej: \d) -> se conserva literal
          value += '\\' + (nx ?? '');
          i += 2;
      }
      continue;
    }
    if (ch === quote) {
      return { value, end: i + 1, raw: text.slice(start, i + 1), hasControl };
    }
    if (ch === '\n' || ch === '\r' || ch === '\t') {
      // control char sin escapar dentro del string: se normaliza
      hasControl = true;
      value += ch === '\t' ? '\t' : ' ';
      i++;
      continue;
    }
    value += ch;
    i++;
  }
  // sin cierre: se cierra igual y se marca
  return { value, end: n, raw: text.slice(start, n), hasControl, unterminated: true };
}

/** Convierte una palabra en literal JSON, o undefined si no lo es. */
function literalValue(word) {
  const lower = word.toLowerCase();
  if (lower === 'true') return true;
  if (lower === 'false') return false;
  if (lower === 'null' || lower === 'none') return null;
  if (lower === 'nan') return NaN;
  if (lower === 'infinity' || lower === 'inf') return Infinity;
  if (lower === '-infinity' || lower === '-inf') return -Infinity;
  if (lower === 'undefined') return null;
  return undefined;
}

function isNumStart(ch) {
  return /[0-9]/.test(ch) || (ch === '-' && /[0-9]/.test(text0));
}

// pequena trampa: isNumStart necesita ver el siguiente char
let text0 = '';

/**
 * Reconstruye JSON valido a partir de tokens, aplicando las
 * reparaciones necesarias. Devuelve {json, fixes, error}.
 */
export function rebuild(tokens) {
  const fixes = [];
  let pos = 0;
  // Reintentos por separador, NO global: una entrada puede tener
  // muchas comas borradas (caso legitimo) y eso no debe agotar el
  // tope. El tope existe solo para evitar bucles con basura infinita.
  // Se reinicia cada vez que se encuentra una coma/cierre real.
  const s = { retryOnMissingComma: 0 };
  const MAX_RETRY = 64;   // holgado: 64 comas borradas seguidas es un caso real, no un bug
  let lastKey = null;

  function parseValue(depth) {
    if (depth > 500) throw new RepError('demasiado anidado');
    skipTrash();
    if (pos >= tokens.length) throw new RepError('falta un valor');

    const tk = tokens[pos];

    if (tk.type === 'punct' && (tk.value === '{' || tk.value === '[')) {
      pos++;
      return tk.value === '{' ? parseObject(depth) : parseArray(depth);
    }
    if (tk.type === 'literal') {
      pos++;
      if (Number.isNaN(tk.value)) {
        fixes.push('NaN/Infinity -> null (no existen en JSON)');
        return null;
      }
      if (tk.coerced) {
        fixes.push(`\`${tk.raw}\` -> \`${JSON.stringify(fkSafe(tk.value))}\``);
      }
      return tk.value;
    }
    if (tk.type === 'number' || tk.type === 'string') {
      pos++;
      if (tk.single) fixes.push('comillas simples -> dobles');
      if (tk.hasControl) fixes.push('salto de línea dentro de un string corregido');
      if (tk.unterminated) fixes.push('string sin comilla de cierre, cerrada automáticamente');
      return tk.value;
    }
    if (tk.type === 'word') {
      // palabra suelta: si es "null"-like se trata como null, si no, string
      pos++;
      fixes.push(`\`${tk.raw}\` sin comillas -> string`);
      return tk.raw;
    }
    throw new RepError(`valor inesperado \`${tk.raw}\``);
  }

  /**
   * Intenta leer una clave en la posicion actual. Solo devuelve una
   * clave si el token va seguido (opcionalmente tras basura) de ':'.
   * Asi `{"a" 1}` se acepta pero `{a 1, b 2}` no confunde numeros.
   * @returns {{key: string, next: number, fix?: string} | null}
   */
  function tryReadKey() {
    const t = tokens[pos];
    let key = null;
    let fix = null;
    let next = pos;

    if (t.type === 'string') {
      key = t.value;
      if (t.single) fix = 'comillas simples -> dobles';
      next = pos + 1;
    } else if (t.type === 'word') {
      key = t.value;
      fix = `clave \`${key}\` sin comillas -> corregida`;
      next = pos + 1;
    } else if (t.type === 'number') {
      // solo si viene con ':' -> clave numérica
      if (isColon(next + 1)) {
        key = String(t.value);
        fix = 'clave numérica -> string';
        next = pos + 1;
      }
    } else if (t.type === 'literal') {
      if (isColon(next + 1)) {
        key = String(t.value);
        next = pos + 1;
      }
    } else {
      return null;
    }

    if (key === null) return null;
    // Una clave string/word puede ir sin ':' (JSON tolerante: {"a" 1}).
    // Un number/literal SOLO cuenta como clave si viene con ':', para
    // no confundir un valor suelto con una clave.
    if (t.type === 'number' || t.type === 'literal') {
      if (!isColon(next)) return null;
    }
    return { key, next, fix };
  }

  /** ¿el token en el indice i es ':'? (tolera basura intermedia) */
  function isColon(i) {
    let k = i;
    let guard = 0;
    while (k < tokens.length && guard++ < 16) {
      const tk = tokens[k];
      if (tk.type === 'punct' && tk.value === ':') return true;
      if (tk.type === 'punct' || tk.type === 'string' || tk.type === 'number'
          || tk.type === 'literal') return false;
      k++; // words: basura tolerable
    }
    return false;
  }

  /**
   * Salta comas sobrantes y basura (words noJSON) ANTES de leer un
   * valor. OJO: no puede comerse los 'word' que sirven de clave
   * sin comillas; para eso `tryReadKey` los mira antes.
   */
  function skipTrash() {
    while (pos < tokens.length) {
      const t = tokens[pos];
      if (t.type === 'punct' && t.value === ',') { pos++; continue; }
      break;
    }
  }

  /**
   * Salta basura DESPUÉS de un valor (o de una clave ya leída), donde
   * un 'word' suelto sí es basura legítima.
   */
  function skipJunkAfterValue() {
    while (pos < tokens.length) {
      const t = tokens[pos];
      if (t.type === 'word') { pos++; continue; }
      break;
    }
  }

  function parseObject(depth) {
    const obj = {};
    for (;;) {
      skipTrash();
      if (pos >= tokens.length) {
        fixes.push('faltaba cerrar } al final');
        return obj;
      }
      const t = tokens[pos];
      if (t.type === 'punct' && t.value === '}') { pos++; return obj; }

      // --- leer la clave ---
      // Solo se acepta como clave lo que va seguido de ':'. Asi un
      // numero o literal suelto no se confunde con una clave.
      const keyInfo = tryReadKey();
      if (!keyInfo) {
        // no hay clave legible: se descarta el token y se sigue
        pos++;
        fixes.push('elemento sin clave reconocible, ignorado');
        continue;
      }
      const key = keyInfo.key;
      lastKey = key;
      pos = keyInfo.next;

      // --- separador ---
      skipTrash();
      if (pos < tokens.length && tokens[pos].type === 'punct' && tokens[pos].value === ':') {
        pos++;
        if (keyInfo.fix) fixes.push(keyInfo.fix);
      } else {
        if (keyInfo.fix) fixes.push(keyInfo.fix);
        fixes.push(`faltaba \`:\` tras la clave \`${key}\``);
      }

      try {
        obj[key] = parseValue(depth + 1);
      } catch (e) {
        obj[key] = null;
        fixes.push(`valor inválido para \`${key}\` -> null`);
        if (!(e instanceof RepError)) throw e;
        // se avanza al siguiente separador
        while (pos < tokens.length && !(tokens[pos].type === 'punct'
               && (tokens[pos].value === ',' || tokens[pos].value === '}'))) pos++;
      }

      // coma o cierre (puede haber basura entre el valor y el separador)
      skipJunkAfterValue();
      if (pos < tokens.length && tokens[pos].type === 'punct' && tokens[pos].value === ',') {
        s.retryOnMissingComma = 0;  // coma encontrada: caso normal
        pos++;
        // coma final antes de }: se elimina
        let k = pos;
        while (k < tokens.length && tokens[k].type === 'word') k++;
        if (k < tokens.length && tokens[k].type === 'punct' && tokens[k].value === '}') {
          fixes.push('coma final eliminada');
        }
        continue;
      }
      if (pos < tokens.length && tokens[pos].type === 'punct' && tokens[pos].value === '}') {
        pos++;
        return obj;
      }
      if (pos >= tokens.length) {
        fixes.push('faltaba cerrar } al final');
        return obj;
      }
      // Token inesperado donde debería haber ',' o '}'. Ya se leyó el
      // valor de `key`; lo que sigue es basura o la SIGUIENTE clave.
      // NUNCA se descarta en silencio: se reintenta como si la coma
      // faltara, que es el caso real (coma borrada a mano).
      if (s.retryOnMissingComma < MAX_RETRY) {
        s.retryOnMissingComma++;
        fixes.push(`coma ausente tras \`${lastKey}\`: insertada (dato conservado)`);
        continue;
      }
      fixes.push(`elemento ilegible tras ${MAX_RETRY} intentos: null (revisar el original)`);
      obj[lastKey] = null;
      pos++;
    }
  }

  function parseArray(depth) {
    const arr = [];
    for (;;) {
      skipTrash();
      if (pos >= tokens.length) {
        fixes.push('faltaba cerrar ] al final');
        return arr;
      }
      const t = tokens[pos];
      if (t.type === 'punct' && t.value === ']') { pos++; return arr; }
      if (t.type === 'punct' && t.value === ',') {
        // elemento vacio
        arr.push(null);
        fixes.push('elemento vacío en el array -> null');
        pos++;
        continue;
      }

      const before = pos;
      try {
        arr.push(parseValue(depth + 1));
      } catch (e) {
        arr.push(null);
        fixes.push('elemento inválido -> null');
        if (pos === before) pos++;
        while (pos < tokens.length && !(tokens[pos].type === 'punct'
               && (tokens[pos].value === ',' || tokens[pos].value === ']'))) pos++;
      }

      skipJunkAfterValue();
      if (pos < tokens.length && tokens[pos].type === 'punct' && tokens[pos].value === ',') {
        s.retryOnMissingComma = 0;  // coma encontrada: caso normal
        pos++;
        let k = pos;
        while (k < tokens.length && tokens[k].type === 'word') k++;
        if (k < tokens.length && tokens[k].type === 'punct' && tokens[k].value === ']') {
          fixes.push('coma final eliminada');
        }
        continue;
      }
      if (pos < tokens.length && tokens[pos].type === 'punct' && tokens[pos].value === ']') {
        pos++;
        return arr;
      }
      if (pos >= tokens.length) {
        fixes.push('faltaba cerrar ] al final');
        return arr;
      }
      // Aqui deberia haber ',' o ']' pero hay otro valor: es una coma
      // borrada a mano ([1 2 3]). Se reintenta sin descartar el token.
      if (s.retryOnMissingComma < MAX_RETRY) {
        s.retryOnMissingComma++;
        fixes.push('coma ausente entre elementos del array: insertada');
        continue;
      }
      // Tope alcanzado: el token no es recuperable. Se marca de forma
      // visible para que el usuario sepa que hay info que no se pudo leer.
      arr.push(null);
      fixes.push('elemento ilegible tras 3 intentos: null (revisar el original)');
      pos++;
    }
  }

  // Descartar basura inicial: palabras sueltas ANTES de cualquier
  // estructura no son el valor (p.ej. "basura al inicio\n{...}").
  while (pos < tokens.length) {
    const t = tokens[pos];
    const esWordSuelto = t.type === 'word' || t.type === 'string' || t.type === 'number'
      || t.type === 'literal';
    if (esWordSuelto) {
      // solo se descarta si despues (ignorando basura) hay estructura
      let k = pos + 1;
      while (k < tokens.length && tokens[k].type === 'word') k++;
      if (k < tokens.length && tokens[k].type === 'punct' && '{}[]'.includes(tokens[k].value)) {
        fixes.push(`basura inicial ignorada: \`${t.raw}\``);
        pos = k;
        continue;
      }
    }
    break;
  }

  skipTrash();
  if (pos >= tokens.length) throw new RepError('no queda ningún valor JSON');
  const value = parseValue(0);

  // ¿sobro algo? eso es la basura del usuario: se ignora y se informa
  const rest = tokens.slice(pos);
  const restText = rest.map((t) => t.raw).join('').trim();
  if (restText) {
    fixes.push(`contenido extra ignorado: \`${restText.slice(0, 40)}${restText.length > 40 ? '…' : ''}\``);
  }

  return { value, fixes };
}

function fkSafe(v) {
  try { return JSON.stringify(v); } catch { return String(v); }
}

class RepError extends Error {}

/**
 * Punto de entrada: intenta parsear, y si falla, repara.
 * @returns {{ok: true, value: any, fixes: string[]}
 *          | {ok: false, error: {message, line, column}, fixes: string[]}}
 */
export function parseLenient(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, '').trim();
  if (!clean) {
    return { ok: false, error: { message: 'Entrada vacía', line: 0, column: 0 }, fixes: [] };
  }

  // 1) intento directo: si es JSON de verdad, no se toca nada
  try {
    return { ok: true, value: JSON.parse(clean), fixes: [] };
  } catch { /* sigue */ }

  // 2) quitar envolturas comunes
  let body = clean;
  const fence = body.match(/^```(?:json|json5|jsonc)?\s*\n?([\s\S]*?)\n?```$/i);
  if (fence) body = fence[1].trim();

  // cabeceras HTTP: tomar desde la primera llave o corchete
  if (/^(HTTP\/|Content-Type:|Date:|Server:)/im.test(body)) {
    const start = body.search(/[[{]/);
    if (start >= 0) body = body.slice(start);
  }

  // 3) JSONL / NDJSON: varias lineas, cada una un documento
  const lines = body.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//'));
  if (lines.length > 1) {
    const docs = [];
    let allOk = true;
    for (const line of lines) {
      try { docs.push(JSON.parse(line)); } catch { allOk = false; break; }
    }
    if (allOk && docs.length > 0) {
      return {
        ok: true,
        value: docs.length === 1 ? docs[0] : docs,
        fixes: [`JSONL detectado: ${docs.length} documentos unidos en un array`],
      };
    }
  }

  // 4) reparacion por tokenizacion
  const { tokens, junk } = tokenize(body);

  // Sin ningun token estructural no hay JSON que reparar: es texto plano.
  // (si no, "hola mundo" se convertiria en el string "holamundo")
  const estructural = tokens.some(
    (t) => t.type === 'punct' && '{}[]'.includes(t.value),
  );
  if (!estructural) {
    return {
      ok: false,
      error: { message: 'No parece JSON: no hay ningún objeto ni array', line: 1, column: 1 },
      fixes: [],
    };
  }
  try {
    const { value, fixes } = rebuild(tokens);
    if (junk.length) {
      fixes.unshift(`caracteres no válidos eliminados: ${junk.join(' ').slice(0, 40)}`);
    }
    // verificar que el valor resultante es JSON de verdad
    const reser = JSON.parse(JSON.stringify(value));
    return { ok: true, value: reser, fixes };
  } catch (e) {
    // 5) ultimo recurso: extraer el primer objeto/array balanceado
    const extracted = extractFirstJson(body);
    if (extracted) {
      try {
        const value = JSON.parse(extracted.text);
        return {
          ok: true,
          value,
          fixes: [`extraído el primer JSON válido del texto (ignorados ${extracted.skipped} caracteres al final)`],
        };
      } catch { /* seguir */ }
    }
    return { ok: false, error: { message: e.message, line: 0, column: 0 }, fixes: [] };
  }
}

/** Extrae el primer objeto/array balanceado, ignorando strings. */
function extractFirstJson(text) {
  const start = text.search(/[[{]/);
  if (start < 0) return null;
  const open = text[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) {
        return { text: text.slice(start, i + 1), skipped: text.length - i - 1 };
      }
    }
  }
  return null;
}
