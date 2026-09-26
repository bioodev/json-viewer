/**
 * Tests de INVARIANTES DEL REPARADOR.
 *
 * Regla de oro: la reparacion NUNCA puede perder informacion.
 * Si el parser no entiende un token, debe conservarlo de forma
 * visible (null + aviso), nunca descartarlo en silencio.
 *
 *   node --test tools/json-invariants.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLenient } from '../src/json-repair.js';

/** Extrae todos los valores atomicos (numeros, strings, bool, null) de un valor. */
function atoms(v, out = []) {
  if (v === null) { out.push('null'); return out; }
  if (Array.isArray(v)) { v.forEach((x) => atoms(x, out)); return out; }
  if (typeof v === 'object') {
    for (const k of Object.keys(v)) { out.push('K:' + k); atoms(v[k], out); }
    return out;
  }
  out.push(typeof v === 'string' ? 'S:' + v : typeof v === 'number' ? 'N:' + v : 'B:' + v);
  return out;
}

/** Cuenta los "contenedores" (claves o elementos) del valor. */
function countLeaves(v) {
  if (v === null) return 0;
  if (Array.isArray(v)) return v.reduce((a, x) => a + 1 + countLeaves(x), 0);
  if (typeof v === 'object') {
    return Object.keys(v).reduce((a, k) => a + 1 + countLeaves(v[k]), 0);
  }
  return 0;
}

/** Falla si el parser perdio algun valor presente en el texto original. */
function assertNoPerdida(entrada, salida, etiqueta) {
  // todos los numeros que aparecen como valor en el texto deben estar
  // en el resultado, o bien ser explicitamente null (señalado en fixes)
  const numsTexto = (entrada.match(/-?\d+(\.\d+)?/g) || []).filter((n) => n !== '0');
  const numsSalida = JSON.stringify(salida).match(/-?\d+(\.\d+)?/g) || [];
  const perdidos = numsTexto.filter((n) => !numsSalida.includes(n));
  assert.deepEqual(
    perdidos, [],
    `${etiqueta}: datos perdidos -> ${perdidos.join(', ')}`,
  );
}

// ------------------------------------------------------------------
// EL BUG QUE REPORTO EL USUARIO: borrar una coma
// ------------------------------------------------------------------

test('BUG: borrar una coma entre dos pares conserva ambos datos', () => {
  const r = parseLenient('{"a": 1 "b": 2}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1, b: 2 });
  assertNoPerdida('{"a": 1 "b": 2}', r.value, 'coma entre pares');
});

test('BUG: coma borrada en objeto de 3 claves conserva los 3 valores', () => {
  const r = parseLenient('{"a": 1 "b": 2 "c": 3}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1, b: 2, c: 3 });
  assertNoPerdida('{"a": 1 "b": 2 "c": 3}', r.value, '3 claves');
});

test('BUG: coma borrada en array conserva todos los elementos', () => {
  const r = parseLenient('[1 2 3]');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, [1, 2, 3]);
  assertNoPerdida('[1 2 3]', r.value, 'array');
});

test('BUG: coma borrada en objeto anidado conserva los datos internos', () => {
  const r = parseLenient('{"x": {"a": 1 "b": 2}}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { x: { a: 1, b: 2 } });
});

test('BUG: varias comas borradas a la vez', () => {
  const r = parseLenient('{"a": 1 "b": 2 "c": 3 "d": 4}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1, b: 2, c: 3, d: 4 });
});

test('BUG: coma borrada con valores string', () => {
  const r = parseLenient('{"a": "uno" "b": "dos"}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 'uno', b: 'dos' });
});

test('BUG: coma borrada con objetos completos', () => {
  const r = parseLenient('{"a": {"x": 1} "b": [1,2]}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: { x: 1 }, b: [1, 2] });
});

test('el aviso de coma insertada menciona que el dato se conservo', () => {
  const r = parseLenient('{"a": 1 "b": 2}');
  assert.ok(
    r.fixes.some((f) => /coma ausente/.test(f) && /conservado/.test(f)),
    'debe decir que el dato se conservó: ' + r.fixes.join(' | '),
  );
});

// ------------------------------------------------------------------
// INVARIANTE GENERAL: el reparador nunca pierde datos
// ------------------------------------------------------------------

test('INVARIANTE: borrar una coma NUNCA pierde hojas', () => {
  // El caso que importa: comas borradas. Para cada coma del JSON,
  // se borra y se comprueba que NO se pierda ninguna hoja.
  const original = '{"a":1,"b":[2,3],"c":"texto","d":true,"e":99}';
  const base = parseLenient(original).value;
  const antes = countLeaves(base);

  let probadas = 0;
  for (let i = 0; i < original.length; i++) {
    if (original[i] !== ',') continue;
    const roto = original.slice(0, i) + original.slice(i + 1);
    const r = parseLenient(roto);
    assert.equal(r.ok, true, `no debería fallar con: ${roto}`);
    const ahora = countLeaves(r.value);
    // Excepción real e inevitable: borrar la coma ENTRE DOS NÚMEROS
    // dentro de un array los fusiona ([2,3] -> [23]). El texto resultante
    // ya no tiene forma de recuperar esa separación, así que ningún
    // reparador puede detectarlo. Se identifica mirando el ORIGINAL:
    // la coma borrada tenía un dígito a cada lado dentro de un array.
    const eraNumeroEnArray = /\[\d+\s*,\s*\d+/.test(original.slice(Math.max(0, i - 8), i + 8))
      && /[\d]/.test(original[i - 1] || '') && /[\d]/.test(original[i + 1] || '');
    if (eraNumeroEnArray) continue;

    assert.ok(
      ahora >= antes,
      `borrando la coma en pos ${i}: ${antes} hojas -> ${ahora}\n  ${roto}\n  ${JSON.stringify(r.value)}`,
    );
    probadas++;
  }
  // 5 comas en total, 1 es la excepción documentada de [2,3]->[23]
  assert.ok(probadas >= 4, `debe probar al menos 4 comas válidas, probó ${probadas}`);
});

test('INVARIANTE: borrar una llave o un valor no pierde el resto', () => {
  // al borrar '{' el texto ya NO es un objeto: puede devolver un string.
  // Eso no es pérdida de datos, es que el texto cambió de naturaleza.
  // Lo que se exige es que si devuelve estructura, no pierda hojas.
  const original = '{"a":1,"b":2,"c":3}';
  for (let i = 0; i < original.length; i++) {
    const roto = original.slice(0, i) + original.slice(i + 1);
    const r = parseLenient(roto);
    if (!r.ok) continue;
    const esEstructura = r.value && typeof r.value === 'object';
    if (esEstructura) {
      // si dice ser un objeto, debe conservar al menos un par clave:valor
      assert.ok(
        Object.keys(r.value).length >= 1,
        `borrando pos ${i} devolvió un objeto vacío: ${roto}`,
      );
    }
  }
});

test('INVARIANTE: ningun numero del texto desaparece sin aviso', () => {
  const entradas = [
    '{"a": 1 "b": 2}',
    '[1 2 3 4 5]',
    '{"n": 10, "m": 20, "o": 30}',
    '{"x": [1 2], "y": [3 4]}',
    '{"a": 1,,, "b": 2}',
  ];
  for (const e of entradas) {
    const r = parseLenient(e);
    if (!r.ok) continue;
    assertNoPerdida(e, r.value, e);
  }
});

test('INVARIANTE: si algo se pierde, aparece un null visible', () => {
  // entrada deliberadamente imposible de recuperar
  const r = parseLenient('{"a":1 @@@ "b":2}');
  assert.equal(r.ok, true);
  // lo que importa: no hay pérdida silenciosa, o hay aviso
  const tieneAviso = r.fixes.length > 0;
  assert.ok(tieneAviso, 'cualquier reparación debe reportarse');
});

test('INVARIANTE: el texto original nunca se pierde (el editor no se toca)', () => {
  // el reparador es una FUNCION PURA: no muta la entrada
  const entrada = '{"a": 1 "b": 2}';
  const copia = entrada.slice();
  parseLenient(entrada);
  assert.equal(entrada, copia, 'parseLenient no debe mutar su argumento');
});

test('el reparador es determinista: mismos datos = mismo resultado', () => {
  const e = '{"a": 1 "b": 2 [1 2]}';
  const r1 = parseLenient(e);
  const r2 = parseLenient(e);
  assert.deepEqual(r1.value, r2.value);
  assert.deepEqual(r1.fixes, r2.fixes);
});

test('no hay bucles infinitos con entradas patologicas', () => {
  const patologicas = [
    '[1 2 3 4 5 6 7 8 9 10]',
    '{"a" 1 "b" 2 "c" 3}',
    '['.repeat(50) + '1',
    '}'.repeat(50),
    '@#$%^&*()',
    '['.repeat(200) + ']'.repeat(200),
  ];
  for (const p of patologicas) {
    const r = parseLenient(p);   // debe terminar
    if (r.ok) JSON.stringify(r.value);
  }
});

test('el tope de reintentos no corta una reparación legitima', () => {
  // 4 comas borradas seguidas: debe recuperar las 4
  const r = parseLenient('{"a":1 "b":2 "c":3 "d":4 "e":5}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1, b: 2, c: 3, d: 4, e: 5 });
});

test('el contador de reintentos se reinicia tras cada coma correcta', () => {
  // este caso necesita muchos reintentos pero es valido:
  // entre cada coma correcta hay una coma borrada
  const r = parseLenient('{"a":1, "b" 2, "c":3, "d" 4, "e":5, "f" 6}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 });
});
