/**
 * Tests del reparador tolerante.
 *   node --test tools/json-repair.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLenient, tokenize, rebuild } from '../src/json-repair.js';

const ok = (r) => {
  assert.equal(r.ok, true, 'esperaba ok, error: ' + JSON.stringify(r.error));
  return r.value;
};
const fails = (r) => assert.equal(r.ok, false, 'esperaba fallo');

test('JSON valido no se toca: fixes vacio', () => {
  const r = parseLenient('{"a":1,"b":[1,2],"c":null}');
  assert.deepEqual(r.fixes, []);
  assert.deepEqual(r.value, { a: 1, b: [1, 2], c: null });
});

test('CASO DEL USUARIO: json valido seguido de basura', () => {
  const r = parseLenient('{\n  "a": 1\n}\nesto no es json');
  assert.equal(r.ok, true);
  assert.equal(r.value.a, 1);
  assert.ok(r.fixes.some((f) => /extra ignorado/.test(f)), r.fixes.join(' | '));
});

test('basura al principio: se descarta y se parsea', () => {
  const r = parseLenient('basura al inicio\n{"a":1}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1 });
});

test('JSONL: varias lineas se unen en un array', () => {
  const r = parseLenient('{"a":1}\n{"a":2}\n{"a":3}');
  assert.equal(r.ok, true);
  assert.ok(Array.isArray(r.value));
  assert.equal(r.value.length, 3);
  assert.ok(r.fixes.some((f) => /JSONL/.test(f)));
});

test('envoltura de code fence', () => {
  const r = parseLenient('```json\n{"a":1,"b":"x"}\n```');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1, b: 'x' });
});

test('cabeceras HTTP: se toma desde la primera llave', () => {
  const r = parseLenient('HTTP/1.1 200 OK\nContent-Type: application/json\n\n{"ok":true,"n":5}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { ok: true, n: 5 });
});

test('comentarios de linea y bloque se eliminan', () => {
  const r = parseLenient('{\n // el id\n "a": 1,\n /* bloque */\n "b": 2\n}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1, b: 2 });
});

test('coma final eliminada', () => {
  const r = parseLenient('{"a":1,}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1 });
  assert.ok(r.fixes.some((f) => /coma final/.test(f)));
});

test('coma final en array', () => {
  const r = parseLenient('[1,2,3,]');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, [1, 2, 3]);
});

test('comillas simples convertidas a dobles', () => {
  const r = parseLenient("{'a': 'hola', 'b': 2}");
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 'hola', b: 2 });
  assert.ok(r.fixes.some((f) => /comillas simples/.test(f)));
});

test('claves sin comilla se corrigen', () => {
  const r = parseLenient('{a: 1, b_c: 2, "d": 3}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1, b_c: 2, d: 3 });
  assert.ok(r.fixes.some((f) => /sin comillas/.test(f)));
});

test('literales estilo Python se convierten', () => {
  const r = parseLenient('{"a": None, "b": True, "c": False}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: null, b: true, c: false });
});

test('NaN e Infinity pasan a null', () => {
  const r = parseLenient('{"a": NaN, "b": Infinity}');
  assert.equal(r.ok, true);
  assert.equal(r.value.a, null);
  assert.ok(r.fixes.some((f) => /NaN/.test(f)));
});

test('contenedores sin cerrar se cierran', () => {
  const a = parseLenient('{"a":[1,2');
  assert.equal(a.ok, true);
  assert.deepEqual(a.value, { a: [1, 2] });

  const b = parseLenient('{"a":{"b":1');
  assert.equal(b.ok, true);
  assert.deepEqual(b.value, { a: { b: 1 } });
});

test('falta el dos puntos tras la clave', () => {
  const r = parseLenient('{"a" 1, "b" 2}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1, b: 2 });
  assert.ok(r.fixes.some((f) => /faltaba/.test(f)));
});

test('salto de linea dentro de un string se corrige', () => {
  const r = parseLenient('{"a": "linea1\nlinea2"}');
  assert.equal(r.ok, true);
  assert.equal(typeof r.value.a, 'string');
  assert.ok(r.fixes.some((f) => /línea|linea/.test(f)));
});

test('string sin comilla de cierre se cierra', () => {
  const r = parseLenient('{"a": "sin cerrar');
  assert.equal(r.ok, true);
  assert.equal(r.value.a, 'sin cerrar');
  assert.ok(r.fixes.some((f) => /cerrada/.test(f)));
});

test('escapes unicode y especiales se interpretan', () => {
  const r = parseLenient('{"a": "caf\\u00e9", "b": "l\\u00ednea\\n2", "c": "tab\\there"}');
  assert.equal(r.ok, true);
  assert.equal(r.value.a, 'café');
  assert.equal(r.value.b, 'línea\n2');
  assert.equal(r.value.c, 'tab\there');
});

test('BOM inicial se ignora', () => {
  const r = parseLenient('\uFEFF{"a":1}');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 1 });
});

test('entrada vacia falla limpiamente', () => {
  const r = parseLenient('   ');
  assert.equal(r.ok, false);
  assert.match(r.error.message, /vacía/);
});

test('texto que no es json en absoluto falla', () => {
  fails(parseLenient('esto es texto plano sin estructura'));
});

test('el resultado reparado siempre es JSON serializable', () => {
  const r = parseLenient("{'a': None, 'b': NaN, 'c': 'x', }");
  assert.equal(r.ok, true);
  // no debe lanzar al serializar
  const s = JSON.stringify(r.value);
  assert.deepEqual(JSON.parse(s), r.value);
});

test('el tokenizador ignora llaves dentro de strings', () => {
  const { tokens } = tokenize('{"a": "{[}]"}');
  // hay 2 strings: la clave "a" y el valor "{[}]" (que debe quedar intacto)
  const strings = tokens.filter((t) => t.type === 'string').map((t) => t.value);
  assert.deepEqual(strings, ['a', '{[}]']);
  // lo importante: el valor con llaves NO se tokeniza como estructura
  const puncts = tokens.filter((t) => t.type === 'punct').map((t) => t.value);
  assert.deepEqual(puncts, ['{', ':', '}']);
});

test('el tokenizador reporta basura', () => {
  const { junk } = tokenize('{"a":1} %%%%');
  assert.ok(junk.length > 0);
});

test('no se cuelga con entrada enorme o patologica', () => {
  const grande = '{"a":[' + '1,'.repeat(5000) + '1]}';
  const r = parseLenient(grande);
  assert.equal(r.ok, true);
  assert.equal(r.value.a.length, 5001);
});

test('anidamiento profundo se corta, no explota', () => {
  const profundo = '['.repeat(600) + ']'.repeat(600);
  const r = parseLenient(profundo);
  // o falla limpiamente o devuelve algo serializable
  if (r.ok) JSON.stringify(r.value);
  else assert.ok(r.error);
});

test('el arreglo de su caso con objetos anidados y basura al final', () => {
  const texto = `{
  "usuario": { "id": 1, "nombre": "Ana" },
  "tags": ["a", "b"],
  "meta": { "ok": true, "n": null }
}
fin del archivo`;
  const r = parseLenient(texto);
  assert.equal(r.ok, true);
  assert.equal(r.value.usuario.nombre, 'Ana');
  assert.deepEqual(r.value.tags, ['a', 'b']);
  assert.equal(r.value.meta.n, null);
  assert.ok(r.fixes.length > 0);
});
