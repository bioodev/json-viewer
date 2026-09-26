// ============================================================
// Diálogo "Acerca de": qué hace, qué NO hace (privacidad),
// y los atajos de teclado.
// ============================================================

import { h, useEffect, useRef } from './preact.js';

export function AboutDialog({ onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    dlg.showModal();
    const onCancel = (e) => { e.preventDefault(); onClose(); };
    dlg.addEventListener('cancel', onCancel);
    return () => dlg.removeEventListener('cancel', onCancel);
  }, []);

  const close = () => { ref.current?.close(); onClose(); };

  return h(
    'dialog',
    { ref },
    h('div', { class: 'dlg-head' }, 'JSON Viewer'),
    h(
      'div',
      { class: 'dlg-body' },
      h('p', null, 'Visor, formateador y validador de JSON. Todo el procesamiento ocurre en tu navegador.'),

      h('div', { class: 'dlg-head', style: 'padding:10px 0 2px;font-size:13px' }, 'Tolerante con JSON roto'),
      h('p', null, 'Si el JSON no es válido del todo, no se rinde: intenta repararlo y te dice exactamente qué corrigió. Tolera comentarios, comas finales, comillas simples, claves sin comillar, None/True de Python, NaN, sin cerrar llaves, JSONL, bloques \`\`\`json\`\`\` y texto pegado al final.'),
      h('p', null, 'El aviso \u26a0 n correcciones automáticas indica que el texto original estaba roto: el árbol y las métricas muestran el valor ya reparado, no lo que escribiste. Con "Aplicar reparación al editor" se reemplaza el texto por la versión corregida.'),

      h('div', { class: 'dlg-head', style: 'padding:10px 0 2px;font-size:13px' }, 'Privacidad'),
      h('p', null, 'No hay servidor, ni base de datos, ni analítica, ni envío de datos. El texto se guarda solo en el localStorage de tu navegador. Cerrar la pestaña no borra nada; el botón Limpiar tampoco.'),

      h('div', { class: 'dlg-head', style: 'padding:10px 0 2px;font-size:13px' }, 'Atajos'),
      h('div', { class: 'dl' }, h('span', null, 'Formatear'), h('b', null, 'Ctrl+S / Cmd+S')),
      h('div', { class: 'dl' }, h('span', null, 'Limpiar'), h('b', null, 'Ctrl+L / Cmd+L')),
      h('div', { class: 'dl' }, h('span', null, 'Buscar'), h('b', null, 'Ctrl+F / Cmd+F')),
      h('div', { class: 'dl' }, h('span', null, 'Plegar sección'), h('b', null, 'Ctrl+Shift+[')),

      h('div', { class: 'dlg-head', style: 'padding:10px 0 2px;font-size:13px' }, 'Stack'),
      h('p', null, 'Preact + CodeMirror 6, sin bundler ni build. Módulos servidos localmente: la app no contacta ningún CDN ni servidor externo.'),
    ),
    h(
      'div',
      { class: 'dlg-foot' },
      h('button', { class: 'btn primary', onClick: close, type: 'button' }, 'Cerrar'),
    ),
  );
}
