// ============================================================
// App: layout, botones, árbol y estado.
// ============================================================

import { h, render, useState, useEffect, useRef, useCallback, useMemo } from './preact.js';
import { parseJson, formatJson, minifyJson, stripWhitespace, stats } from './json-core.js';
import { parseLenient } from './json-repair.js';
import { createEditor } from './editor.js';
import { TreeView } from './tree.js';
import { PALETTES, applyPalette, paletteById } from './palettes.js';
import { renderToMarkdown, download, readFileAsText } from './io.js';
import { AboutDialog } from './about.js';

const LS_THEME = 'jsonviewer.theme';
const LS_TEXT = 'jsonviewer.text';

export function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem(LS_THEME) || 'noche');
  const [parsed, setParsed] = useState(null);      // {ok, value} | {ok:false,error}
  const [text, setText] = useState('');
  const [s, setS] = useState({ nodes: 0, maxDepth: 0, bytes: 0, ms: 0, valid: false, repaired: false });
  const [about, setAbout] = useState(false);
  const [toast, setToast] = useState(null);
  const [showFixes, setShowFixes] = useState(false);
  const editorRef = useRef(null);
  const treeRef = useRef(null);
  const fileRef = useRef(null);
  const toastTimer = useRef(null);

  // --- tema ---
  useEffect(() => {
    applyPalette(paletteById(theme));
    localStorage.setItem(LS_THEME, theme);
    // repinta el editor con los nuevos colores
    setTimeout(() => editorRef.current?.retheme(), 0);
  }, [theme]);

  // --- editor CodeMirror ---
  useEffect(() => {
    const ed = createEditor(document.getElementById('editor-host'), {
      onChange: (t) => {
        setText(t);
        revalidate(t);
        persist(t);
      },
    });
    editorRef.current = ed;
    // restaura el texto guardado
    const saved = localStorage.getItem(LS_TEXT);
    if (saved) { ed.setText(saved); revalidate(saved); }
    else {
      const demo = JSON.stringify({
        firstName: 'John', lastName: 'Smith', gender: 'man', age: 32,
        address: { streetAddress: '21 2nd Street', city: 'New York', state: 'NY', postalCode: '10021' },
        phoneNumbers: [{ type: 'home', number: '212 555-1234' }, { type: 'fax', number: '646 555-4567' }],
      }, null, 2);
      ed.setText(demo);
      revalidate(demo);
    }
    return () => ed.destroy();
  }, []);

  const persist = useCallback((t) => {
    clearTimeout(persist._t);
    persist._t = setTimeout(() => {
      try { localStorage.setItem(LS_TEXT, t); } catch { /* cuota llena */ }
    }, 400);
  }, []);

  const revalidate = useCallback((t) => {
    const t0 = performance.now();
    // parseLenient: primero intenta JSON.parse; si falla, REPARA el
    // texto (basura al final, comentarios, comas, comillas simples...)
    // en vez de rendirse. Ver src/json-repair.js.
    const r = parseLenient(t);
    const ms = performance.now() - t0;
    const bytes = new Blob([t]).size;

    if (r.ok) {
      const st = stats(r.value);
      setS({ ...st, bytes, ms, valid: true, error: null, repaired: r.fixes.length > 0 });
      setParsed({ ok: true, value: r.value, fixes: r.fixes });
    } else {
      setS({ nodes: 0, maxDepth: 0, bytes, ms, valid: false, error: r.error, repaired: false });
      setParsed(null);
    }
  }, []);

  const flash = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 1800);
  }, []);

  // --- acciones ---
  const doFormat = useCallback(() => {
    const cur = editorRef.current.getText();
    const r = parseLenient(cur);
    if (!r.ok) { flash('No se puede formatear: ' + (r.error?.message || 'JSON inválido')); return; }
    editorRef.current.setText(formatJson(r.value, 2));
    flash(r.fixes.length ? `Formateado (${r.fixes.length} corrección automática)` : 'Formateado');
  }, [flash]);

  const doMinify = useCallback(() => {
    const cur = editorRef.current.getText();
    const r = parseLenient(cur);
    if (!r.ok) { flash('No se puede minificar: ' + (r.error?.message || 'JSON inválido')); return; }
    editorRef.current.setText(minifyJson(r.value));
    flash(r.fixes.length ? `Minificado (${r.fixes.length} corrección automática)` : 'Minificado');
  }, [flash]);

  const doStrip = useCallback(() => {
    const cur = editorRef.current.getText();
    editorRef.current.setText(stripWhitespace(cur));
    flash('Espacios en blanco eliminados');
  }, [flash]);

  const doClear = useCallback(() => {
    editorRef.current.setText('');
    editorRef.current.focus();
    flash('Limpio');
  }, [flash]);

  const doCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(editorRef.current.getText());
      flash('Copiado al portapapeles');
    } catch { flash('No se pudo copiar (permiso denegado)'); }
  }, [flash]);

  const doPaste = useCallback(async () => {
    try {
      const t = await navigator.clipboard.readText();
      editorRef.current.setText(t);
      flash('Pegado desde el portapapeles');
    } catch {
      // fallback: insertar en el cursor
      flash('Usa Ctrl+V / Cmd+V — el navegador bloqueó el portapapeles');
      editorRef.current.focus();
    }
  }, [flash]);

  const doLoad = useCallback(() => fileRef.current?.click(), []);

  const onFile = useCallback(async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const t = await readFileAsText(f);
    editorRef.current.setText(t);
    flash(`Cargado: ${f.name}`);
    e.target.value = '';
  }, [flash]);

  /** Escribe en el editor el JSON ya reparado y formateado. */
  const doFixApply = useCallback(() => {
    if (!parsed?.ok) return;
    editorRef.current.setText(formatJson(parsed.value, 2));
    setShowFixes(false);
    flash('Editor reemplazado por la versión reparada');
  }, [parsed, flash]);

  const doDownload = useCallback((kind) => {
    if (!parsed?.ok) { flash('Nada válido que descargar'); return; }
    // si el texto estaba reparado, se descarga la versión ya reparada
    const content = kind === 'md'
      ? renderToMarkdown(parsed.value)
      : formatJson(parsed.value, 2);
    download(content, kind === 'json' ? 'datos.json' : 'datos.md', kind);
    flash(`Descargando ${kind.toUpperCase()}`);
  }, [parsed, flash]);

  // --- atajos de teclado ---
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); doFormat(); }
      else if (k === 'l') { e.preventDefault(); doClear(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doFormat, doClear]);

  const bytes = s.bytes;
  const kb = (bytes / 1024).toFixed(bytes < 1024 ? 0 : 1);

  return h(
    'div',
    { class: 'app' },
    // ---------- barra superior ----------
    h(
      'div',
      { class: 'topbar' },
      h('div', { class: 'brand' }, h('span', { class: 'logo' }, '{ }'), 'JSON Viewer'),
      h('span', { class: 'divider' }),
      h(Button, { ico: '📋', label: 'Pegar', onClick: doPaste, title: 'Pegar del portapapeles (Ctrl+V)' }),
      h(Button, { ico: '📄', label: 'Copiar', onClick: doCopy, title: 'Copiar todo (Ctrl+C en el editor)' }),
      h(Button, { ico: '✨', label: 'Formatear', onClick: doFormat, title: 'Ctrl+S' }),
      h(Button, { ico: '⤓', label: 'Minificar', onClick: doMinify, title: 'Quitar toda la sangría' }),
      h(Button, { ico: '⇥', label: 'Quitar espacios', onClick: doStrip, long: true, title: 'Eliminar espacios en blanco fuera de los strings' }),
      h(Button, { ico: '✕', label: 'Limpiar', onClick: doClear, title: 'Ctrl+L' }),
      h(Button, { ico: '📁', label: 'Cargar archivo', onClick: doLoad, long: true, title: 'Abrir un .json local' }),
      h('span', { class: 'divider' }),
      h(Button, { ico: '⬇', label: 'JSON', onClick: () => doDownload('json'), long: true, title: 'Descargar .json' }),
      h(Button, { ico: '⬇', label: 'MD', onClick: () => doDownload('md'), long: true, title: 'Descargar .md' }),
      h(
        'select',
        {
          class: 'theme-pick',
          value: theme,
          onChange: (e) => setTheme(e.target.value),
          title: 'Plantilla de color',
        },
        ...PALETTES.map((p) => h('option', { value: p.id, key: p.id }, `${p.name} (${p.group})`)),
      ),
      h(Button, { ico: 'i', label: 'Acerca de', onClick: () => setAbout(true), long: true }),
      h('span', { class: 'spacer' }),
      h('span', { class: 'pill' }, '100% local · sin servidor · sin cuentas'),
      h('input', { type: 'file', accept: '.json,.txt,application/json', ref: fileRef, onChange: onFile, class: 'hidden' }),
    ),

    // ---------- paneles ----------
    h(
      'div',
      { class: 'panes' },
      h(
        'div',
        { class: 'pane' },
        h('div', { class: 'pane-head' }, 'Texto JSON', h('span', { class: 'badge' }, `${kb} KB`)),
        h('div', { class: 'editor-host', id: 'editor-host' }),
        h(
          'div',
          { class: 'pane-foot' },
          s.valid
            ? h('span', { class: 'status ok' }, '✓ JSON válido')
            : h('span', { class: 'status err' }, '✕ ' + (s.error?.message || 'JSON inválido')),
          s.error && s.error.line
            ? h('span', { class: 'err-msg' }, `(línea ${s.error.line}, col ${s.error.column})`)
            : null,
          s.valid && s.repaired
            ? h(
                'button',
                {
                  class: 'fix-chip',
                  type: 'button',
                  onClick: () => setShowFixes(!showFixes),
                  title: 'Ver qué se corrigió automáticamente',
                },
                `⚠ ${parsed.fixes.length} corrección(es) automática(s)`,
              )
            : null,
          h('span', { class: 'spacer' }),
          h('span', null, `${s.nodes} nodos · prof ${s.maxDepth} · ${s.ms.toFixed(1)} ms`),
        ),
        s.valid && s.repaired && showFixes
          ? h(
              'div',
              { class: 'fix-list' },
              h('div', { class: 'fix-head' },
                'El JSON no era válido. Se reparó así:',
                h('button', {
                  class: 'btn ghost', type: 'button', onClick: doFixApply,
                  title: 'Reemplazar el texto del editor por la versión reparada y formateada',
                }, 'Aplicar reparación al editor'),
              ),
              h('ul', null, ...parsed.fixes.map((f, i) => h('li', { key: i }, f))),
            )
          : null,
      ),
      h(
        'div',
        { class: 'pane' },
        h('div', { class: 'pane-head' }, 'Árbol', h('span', { class: 'badge' }, s.valid ? 'expandir/contraer' : '')),
        parsed?.ok
          ? h(TreeView, { value: parsed.value, ref: treeRef })
          : h(
              'div',
              { class: 'empty' },
              h('div', { class: 'big' }, 'Sin JSON válido'),
              h('div', { class: 'hint' }, 'Pega o escribe un JSON a la izquierda. El error exacto aparece abajo.'),
            ),
      ),
    ),

    toast ? h('div', { class: 'toast' }, toast) : null,
    about ? h(AboutDialog, { onClose: () => setAbout(false) }) : null,
  );
}

function Button({ ico, label, onClick, title, primary, long }) {
  return h(
    'button',
    { class: `btn${primary ? ' primary' : ''}`, onClick, title: title || label, type: 'button' },
    h('span', { class: 'ico', 'aria-hidden': 'true' }, ico),
    h('span', { class: long ? 'lbl-largo' : null }, label),
  );
}
