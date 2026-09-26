// ============================================================
// Punto de entrada.
// ============================================================

import { h, render } from './src/preact.js';
import { App } from './src/app-view.js';

const root = document.getElementById('root');
if (!root) throw new Error('Falta #root en index.html');

render(h(App, null), root);
