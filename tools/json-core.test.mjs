/**
 * Tests unitarios del motor JSON. Sin dependencias:
 *   node --test tools/json-core.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseJson, formatJson, minifyJson, stripWhitespace, stats, sizeOf, leafText,
} from '../src/json-core.js';

test('parseJson acepta un objeto válido', () => {
  const r = parseJson('{"a":1}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1 });
});

test('parseJson acepta array, número, string, bool y null', () => {
  assert.deepEqual(parseJson('[1,2]').value, [1, 2]);
  assert.equal(parseJson('42').value, 42);
  assert.equal(parseJson('"hola"').value, 'hola');
  assert.equal(parseJson('true').value, true);
  assert.equal(parseJson('null').value, null);
});

test('parseJson rechaza entrada vacía', () => {
  assert.equal(parseJson('').ok, false);
  assert.equal(parseJson('   ').ok, false);
});

test('parseJson da línea y columna en error de sintaxis', () => {
  const r = parseJson('{"a":1,}');
  assert.equal(r.ok, false);
  assert.equal(r.error.line, 1);
  assert.ok(r.error.column > 1);
});

test('parseJson localiza el error en la línea correcta', () => {
  const r = parseJson('{\n  "a": 1,\n  "b" 2\n}');
  assert.equal(r.ok, false);
  assert.equal(r.error.line, 3);
});

test('parseJson detecta JSON truncado y dice qué falta', () => {
  const r = parseJson('{" roto": [1,2,');
  assert.equal(r.ok, false);
  assert.match(r.error.message, /corchete/);
  assert.equal(r.error.line, 1);
});

test('parseJson detecta llave sin cerrar', () => {
  const r = parseJson('{"a": {"b": 1');
  assert.equal(r.ok, false);
  assert.match(r.error.message, /llave/);
});

test('el escaneo de truncation ignora llaves dentro de strings', () => {
  // las llaves dentro del string NO son contenedores: el error es el corchete
  const r = parseJson('{"a": "un [ dentro", "b": [1');
  assert.equal(r.ok, false);
  assert.match(r.error.message, /corchete/);
});

test('el escaneo respeta escapes dentro de strings', () => {
  const r = parseJson('{"a": "escaped \\" brace {", "b": [1');
  assert.equal(r.ok, false);
  assert.match(r.error.message, /corchete/);
});

test('formatJson usa 2 espacios por defecto', () => {
  assert.equal(formatJson({ a: 1 }), '{\n  "a": 1\n}');
});

test('formatJson acepta indentación configurable', () => {
  assert.equal(formatJson({ a: 1 }, 4), '{\n    "a": 1\n}');
  assert.equal(formatJson({ a: 1 }, 0), '{"a":1}');
});

test('minifyJson quita toda la sangría', () => {
  assert.equal(minifyJson({ a: [1, 2], b: { c: 3 } }), '{"a":[1,2],"b":{"c":3}}');
});

test('stripWhitespace quita espacios fuera de strings', () => {
  assert.equal(stripWhitespace('{ "a" : 1 }'), '{"a":1}');
});

test('stripWhitespace conserva espacios DENTRO de strings', () => {
  const input = '{\n  "texto": "con  espacios  reales",\n  "b": 2\n}';
  const out = stripWhitespace(input);
  assert.equal(out, '{"texto":"con  espacios  reales","b":2}');
});

test('stripWhitespace respeta escapes y comillas escapadas', () => {
  const input = '{ "a" : "dice \\" hola \\"", "b" : [ 1 , 2 ] }';
  assert.equal(stripWhitespace(input), '{"a":"dice \\" hola \\"","b":[1,2]}');
});

test('stats cuenta nodos, profundidad y tipos', () => {
  const s = stats({ a: 1, b: [true, null], c: { d: 'x' } });
  assert.equal(s.objects, 2);
  assert.equal(s.arrays, 1);
  assert.equal(s.numbers, 1);
  assert.equal(s.booleans, 1);
  assert.equal(s.nulls, 1);
  assert.equal(s.strings, 1);
  assert.equal(s.maxDepth, 3);
  assert.equal(s.nodes, 7);
});

test('stats no se cuelga con referencias circulares', () => {
  const a = { name: 'a' };
  a.self = a;
  const s = stats(a);
  // la raiz se cuenta 1 vez; la autorreferencia se cuenta como nodo pero
  // no se vuelve a recorrer (por eso objects=2 y no mas)
  assert.equal(s.objects, 2);
  assert.equal(s.nodes, 3);
  assert.equal(s.maxDepth, 2);
});

test('sizeOf cuenta claves y elementos', () => {
  assert.equal(sizeOf({ a: 1, b: 2 }), 2);
  assert.equal(sizeOf([1, 2, 3]), 3);
  assert.equal(sizeOf('texto'), 0);
  assert.equal(sizeOf(42), 0);
});

test('leafText escapa strings y preserva null', () => {
  assert.equal(leafText('hola'), '"hola"');
  assert.equal(leafText('con "comillas"'), '"con \\"comillas\\""');
  assert.equal(leafText(null), 'null');
  assert.equal(leafText(false), 'false');
  assert.equal(leafText(0), '0');
});

test('round-trip: parsear y formatear es estable', () => {
  const original = '{"z":1,"a":[1,2,{"b":null}],"m":"texto"}';
  const parsed = parseJson(original);
  const formatted = formatJson(parsed.value, 2);
  assert.deepEqual(parseJson(formatted).value, parsed.value);
  assert.equal(formatJson(parseJson(formatted).value, 2), formatted);
});
