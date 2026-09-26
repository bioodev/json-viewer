// ============================================================
// E/S: portapapeles, archivos, descargas, exportar a texto/MD.
// Todo local: el File API y Blob, nada sube nada.
// ============================================================

import { parseJson } from './json-core.js';

/** Abre el diálogo nativo para elegir un archivo. */
export function pickFile() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.json,.txt,application/json';
  inp.onchange = () => { if (inp.files[0]) readFileAsText(inp.files[0]); };
  inp.click();
}

/** Lee un File como texto. */
export function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsText(file);
  });
}

/** Descarga un string como archivo (Blob + enlace temporal). */
export function download(content, filename, kind = 'json') {
  const types = { json: 'application/json', md: 'text/markdown', txt: 'text/plain' };
  const blob = new Blob([content], { type: `${types[kind] || 'text/plain'};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Exporta el JSON a texto indentado plano. */
export function renderToText(value) {
  return JSON.stringify(value, null, 2);
}

/**
 * Exporta el JSON a Markdown: tablas para arrays de objetos
 * planos, listas jerárquicas para el resto. Útil para documentar
 * un payload o pegarlo en la wiki.
 */
export function renderToMarkdown(value) {
  const out = [];
  walkMd(value, out, 0);
  return out.join('\n');

  function walkMd(v, acc, depth) {
    const pad = '  '.repeat(depth);
    if (Array.isArray(v) && v.length && v.every(isFlatObject)) {
      acc.push(`${pad}| columna | tipo |`);
      acc.push(`${pad}|---|---|`);
      const keys = [...new Set(v.flatMap((o) => Object.keys(o)))];
      v.forEach((o, i) => {
        const cells = keys.map((k) => String(o[k] ?? '').replace(/\|/g, '\\|'));
        acc.push(`${pad}| ${i + 1} | ${cells.join(' | ')} |`);
      });
      return;
    }
    if (Array.isArray(v)) {
      acc.push(`${pad}- *(array, ${v.length} elementos)*`);
      v.forEach((item) => walkMd(item, acc, depth + 1));
      return;
    }
    if (v && typeof v === 'object') {
      acc.push(`${pad}- **object**`);
      for (const k of Object.keys(v)) {
        const val = v[k];
        if (val && typeof val === 'object') {
          acc.push(`${pad}  - \`${k}\``);
          walkMd(val, acc, depth + 2);
        } else {
          acc.push(`${pad}  - \`${k}\`: ${mdInline(val)}`);
        }
      }
      return;
    }
    acc.push(`${pad}- ${mdInline(v)}`);
  }

  function isFlatObject(o) {
    return o && typeof o === 'object' && !Array.isArray(o) &&
      Object.values(o).every((x) => x === null || typeof x !== 'object');
  }

  function mdInline(v) {
    if (v === null) return '`null`';
    if (typeof v === 'string') return `\`${v.replace(/`/g, "'")}\``;
    if (typeof v === 'boolean') return `\`${v}\``;
    if (typeof v === 'number') return `\`${v}\``;
    return '';
  }
}

/** Valida texto antes de exportar; devuelve error legible o null. */
export function validate(text) {
  const r = parseJson(text);
  return r.ok ? null : r.error;
}
