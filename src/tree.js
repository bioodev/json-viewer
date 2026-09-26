// ============================================================
// Vista de árbol del JSON parseado.
// Render recursivo con <details> nativo: sin estado, sin
// librería de virtualización, desplegable por teclado.
// ============================================================

import { sizeOf, leafText } from './json-core.js';
import { h } from './preact.js';

/** Nodo hoja: valor escalar. */
function Leaf({ value }) {
  let cls = 'tok-number';
  if (value === null) cls = 'tok-null';
  else if (typeof value === 'boolean') cls = 'tok-bool';
  else if (typeof value === 'string') cls = 'tok-string';
  return h('span', { class: `prim ${cls}` }, leafText(value));
}

/** Rama: objeto o array plegable. */
function Branch({ name, value, depth, isArray, defaultOpen }) {
  const n = sizeOf(value);
  const open = depth < 2 || defaultOpen;
  const kids = [];

  if (isArray) {
    for (let i = 0; i < n; i++) {
      kids.push(h(ChildNode, { key: i, name: String(i), value: value[i], depth: depth + 1 }));
    }
  } else {
    for (const k of Object.keys(value)) {
      kids.push(h(ChildNode, { key: k, name: k, value: value[k], depth: depth + 1 }));
    }
  }

  const bracket = isArray ? ['[', ']'] : ['{', '}'];
  return h(
    'details',
    { class: 'node', open, ontoggle: (e) => e.target.dataset.user !== '1' && (e.target.dataset.user = '1') },
    h(
      'summary',
      null,
      h('span', { class: 'twisty' }, '▸'),
      name !== null && h('span', null, h('span', { class: 'tok-key' }, JSON.stringify(name)), ': '),
      h('span', { class: 'tok-punc' }, bracket[0]),
      h('span', { class: 'count' }, `${n} ${n === 1 ? 'elemento' : 'elementos'}`),
    ),
    h('div', { class: 'kids' }, kids),
    h('span', { class: 'tok-punc' }, bracket[1]),
  );
}

/** Decide hoja o rama y la key. */
function ChildNode({ name, value, depth }) {
  const isArray = Array.isArray(value);
  if (isArray || (value && typeof value === 'object')) {
    return h(Branch, { name, value, depth, isArray, defaultOpen: false });
  }
  return h(
    'div',
    { class: 'prim' },
    h('span', { class: 'twisty' }, ''),
    h('span', { class: 'tok-key' }, JSON.stringify(name)),
    ': ',
    h(Leaf, { value }),
  );
}

/** Raíz del árbol. */
export function TreeView({ value }) {
  if (value === null || typeof value !== 'object') {
    return h('div', { class: 'tree-host' }, h(Leaf, { value }));
  }
  return h(
    'div',
    { class: 'tree-host' },
    h(Branch, { name: null, value, depth: 0, isArray: Array.isArray(value), defaultOpen: true }),
  );
}
