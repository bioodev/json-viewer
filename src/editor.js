// ============================================================
// Editor CodeMirror 6 + tema derivado de variables CSS.
// El tema lee los tokens del <html>, así que cambiar de paleta
// repinta el editor sin recrearlo.
// ============================================================

import { EditorView, keymap, lineNumbers, highlightActiveLine, drawSelection, highlightActiveLineGutter, rectangularSelection } from '@codemirror/view';
import { EditorState, Compartment } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { linter, lintGutter } from '@codemirror/lint';
import { foldGutter, foldKeymap, indentOnInput, bracketMatching, foldNodeProp, codeFolding } from '@codemirror/language';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';

const themeCompartment = new Compartment();

/** Lee una variable CSS del tema activo. */
function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/**
 * Resalta los 5 tipos de token JSON con los colores del tema.
 * null y true/false se distinguen por su tag real del parser
 * (null -> t.null, boolean -> t.bool).
 */
function buildHighlightStyle() {
  return HighlightStyle.define([
    { tag: t.propertyName, color: cssVar('--key') },
    { tag: t.string, color: cssVar('--string') },
    { tag: [t.number, t.integer, t.float], color: cssVar('--number') },
    { tag: t.bool, color: cssVar('--bool') },
    { tag: t.null, color: cssVar('--null') },
    { tag: t.comment, color: cssVar('--fg-dim'), fontStyle: 'italic' },
    { tag: t.invalid, color: cssVar('--err') },
  ]);
}

/** Estilo base: hereda fondo, fuente y gutter del CSS. */
function baseTheme() {
  return EditorView.theme({
    '&': { color: cssVar('--fg'), backgroundColor: 'transparent', height: '100%' },
    '.cm-content': { fontFamily: cssVar('--mono') },
    '.cm-gutters': {
      backgroundColor: cssVar('--bg-2'),
      color: cssVar('--fg-dim'),
      border: 'none',
    },
  });
}

/**
 * Crea el editor.
 * @param {HTMLElement} parent
 * @param {{onChange?: (text: string) => void}} handlers
 */
export function createEditor(parent, handlers = {}) {
  const jsonLinter = linter(jsonParseLinter(), { delay: 250 });

  const state = EditorState.create({
    doc: '',
    extensions: [
      lineNumbers(),
      foldGutter({ openText: '▾', closedText: '▸' }),
      history(),
      drawSelection(),
      rectangularSelection(),
      indentOnInput(),
      bracketMatching(),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      highlightSelectionMatches(),
      codeFolding(foldNodeProp),
      json(),
      jsonLinter,
      lintGutter(),
      EditorView.lineWrapping,
      keymap.of([
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap,
        ...foldKeymap,
        indentWithTab,
      ]),
      syntaxHighlighting(buildHighlightStyle()),
      themeCompartment.of(baseTheme()),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) handlers.onChange?.(u.state.doc.toString());
      }),
    ],
  });

  const view = new EditorView({ state, parent });

  return {
    view,
    getText: () => view.state.doc.toString(),
    setText: (text) => {
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text },
      });
      view.focus();
    },
    /** Reaplica el tema tras cambiar de paleta, sin recrear el editor. */
    retheme: () => {
      view.dispatch({
        effects: themeCompartment.reconfigure([baseTheme(), syntaxHighlighting(buildHighlightStyle())]),
      });
    },
    focus: () => view.focus(),
    destroy: () => view.destroy(),
  };
}
