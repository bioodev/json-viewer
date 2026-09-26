// ============================================================
// Paletas de color.
// Cada plantilla define las variables CSS de interfaz Y del
// resaltado de sintaxis. Cambiar de tema = asignar el mapa
// completo a :root. Sin recompilar, sin recargar.
// ============================================================

/** Plantillas bases (tokens JSON: clave, string, número, bool, null). */
export const PALETTES = [
  {
    id: 'noche',
    name: 'Noche',
    group: 'oscuros',
    dark: true,
    ui: {
      '--bg': '#0e1117', '--bg-2': '#161b22', '--bg-3': '#1c2333',
      '--fg': '#d7dde8', '--fg-dim': '#8b95a7', '--border': '#262d3a',
      '--accent': '#58a6ff', '--accent-fg': '#0b0e14',
    },
    tok: {
      '--key': '#79c0ff', '--string': '#a5d6ff', '--number': '#f0a868',
      '--bool': '#d2a8ff', '--null': '#ff9492',
    },
  },
  {
    id: 'carburo',
    name: 'Carburo',
    group: 'oscuros',
    dark: true,
    ui: {
      '--bg': '#100f0d', '--bg-2': '#1a1917', '--bg-3': '#242220',
      '--fg': '#e6e1d8', '--fg-dim': '#9a9285', '--border': '#2f2c27',
      '--accent': '#d4a03c', '--accent-fg': '#100f0d',
    },
    tok: {
      '--key': '#c9a227', '--string': '#a8bfa0', '--number': '#e08a4b',
      '--bool': '#c98a6b', '--null': '#b26a5a',
    },
  },
  {
    id: 'terminal',
    name: 'Terminal',
    group: 'oscuros',
    dark: true,
    ui: {
      '--bg': '#0b0f0b', '--bg-2': '#101810', '--bg-3': '#16211a',
      '--fg': '#c8f7c5', '--fg-dim': '#6f9e6b', '--border': '#1e3323',
      '--accent': '#33ff66', '--accent-fg': '#0b0f0b',
    },
    tok: {
      '--key': '#7bffb0', '--string': '#c8f7c5', '--number': '#ffd479',
      '--bool': '#5ee0d0', '--null': '#ff7a6b',
    },
  },
  {
    id: 'papel',
    name: 'Papel',
    group: 'claros',
    dark: false,
    ui: {
      '--bg': '#fbfaf7', '--bg-2': '#f2f0ea', '--bg-3': '#e8e5dc',
      '--fg': '#26241f', '--fg-dim': '#77736a', '--border': '#dcd8cd',
      '--accent': '#9a5b2c', '--accent-fg': '#fbfaf7',
    },
    tok: {
      '--key': '#8a4b1f', '--string': '#4a6741', '--number': '#9c4221',
      '--bool': '#5b4b8a', '--null': '#a12d2d',
    },
  },
  {
    id: 'neon',
    name: 'Neón',
    group: 'oscuros',
    dark: true,
    ui: {
      '--bg': '#120a1e', '--bg-2': '#1b0f2b', '--bg-3': '#251539',
      '--fg': '#f0e6ff', '--fg-dim': '#a08cc0', '--border': '#37215a',
      '--accent': '#ff2e97', '--accent-fg': '#120a1e',
    },
    tok: {
      '--key': '#00e5ff', '--string': '#b388ff', '--number': '#ffea00',
      '--bool': '#ff2e97', '--null': '#ff5252',
    },
  },
  {
    id: 'alto-con',
    name: 'Alto contraste',
    group: 'accesibles',
    dark: true,
    ui: {
      '--bg': '#000000', '--bg-2': '#0a0a0a', '--bg-3': '#141414',
      '--fg': '#ffffff', '--fg-dim': '#b0b0b0', '--border': '#3a3a3a',
      '--accent': '#ffdd00', '--accent-fg': '#000000',
    },
    tok: {
      '--key': '#66d9ff', '--string': '#ffffff', '--number': '#ffdd00',
      '--bool': '#ff8ae2', '--null': '#ff6b6b',
    },
  },
];

/** Aplica una paleta al documento. */
export function applyPalette(palette) {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(palette.ui)) root.style.setProperty(k, v);
  for (const [k, v] of Object.entries(palette.tok)) root.style.setProperty(k, v);
  root.style.setProperty('--sel', `color-mix(in srgb, ${palette.ui['--accent']} 26%, transparent)`);
  root.style.setProperty('--key-bg', `color-mix(in srgb, ${palette.tok['--key']} 10%, transparent)`);
  root.dataset.theme = palette.id;
  root.style.colorScheme = palette.dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]') || (() => {
    const m = document.createElement('meta');
    m.name = 'theme-color';
    document.head.appendChild(m);
    return m;
  })();
  meta.content = palette.ui['--bg'];
}

export function paletteById(id) {
  return PALETTES.find((p) => p.id === id) || PALETTES[0];
}
