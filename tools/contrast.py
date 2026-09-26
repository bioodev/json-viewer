#!/usr/bin/env python3
"""
Mide el contraste WCAG de cada paleta: texto de UI y tokens de
sintaxis contra su fondo. Reporta los que no llegan a AA.

  python3 tools/contrast.py
"""
import re
import sys

PALETTES = [
    ("noche", "#0e1117", {"fg": "#d7dde8", "fg-dim": "#8b95a7", "accent": "#58a6ff",
                          "key": "#79c0ff", "string": "#a5d6ff", "number": "#f0a868",
                          "bool": "#d2a8ff", "null": "#ff9492"}, 1.0),
    ("carburo", "#100f0d", {"fg": "#e6e1d8", "fg-dim": "#9a9285", "accent": "#d4a03c",
                            "key": "#c9a227", "string": "#a8bfa0", "number": "#e08a4b",
                            "bool": "#c98a6b", "null": "#b26a5a"}, 1.0),
    ("terminal", "#0b0f0b", {"fg": "#c8f7c5", "fg-dim": "#6f9e6b", "accent": "#33ff66",
                             "key": "#7bffb0", "string": "#c8f7c5", "number": "#ffd479",
                             "bool": "#5ee0d0", "null": "#ff7a6b"}, 1.0),
    ("papel", "#fbfaf7", {"fg": "#26241f", "fg-dim": "#77736a", "accent": "#9a5b2c",
                          "key": "#8a4b1f", "string": "#4a6741", "number": "#9c4221",
                          "bool": "#5b4b8a", "null": "#a12d2d"}, 1.0),
    ("neon", "#120a1e", {"fg": "#f0e6ff", "fg-dim": "#a08cc0", "accent": "#ff2e97",
                         "key": "#00e5ff", "string": "#b388ff", "number": "#ffea00",
                         "bool": "#ff2e97", "null": "#ff5252"}, 1.0),
    ("alto-con", "#000000", {"fg": "#ffffff", "fg-dim": "#b0b0b0", "accent": "#ffdd00",
                             "key": "#66d9ff", "string": "#ffffff", "number": "#ffdd00",
                             "bool": "#ff8ae2", "null": "#ff6b6b"}, 1.0),
]

# contraste de UI: 4.5 AA texto normal / 3.0 AA texto grande
UI_MIN = 4.5
# sintaxis: 3.0 es el umbral que aplican los editores (colores semanticos, no texto de cuerpo)
TOKEN_MIN = 3.0


def srgb(hexc):
    h = hexc.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def luminance(hexc):
    def lin(c):
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = srgb(hexc)
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)


def contrast(a, b):
    la, lb = luminance(a), luminance(b)
    hi, lo = max(la, lb), min(la, lb)
    return (hi + 0.05) / (lo + 0.05)


def main():
    fails = []
    print("%-10s %-9s %6s  %s" % ("tema", "token", "ratio", "minimo"))
    print("-" * 46)
    for name, bg, colors, _ in PALETTES:
        for token, color in colors.items():
            minimum = UI_MIN if token in ("fg", "fg-dim", "accent") else TOKEN_MIN
            ratio = contrast(color, bg)
            ok = ratio >= minimum
            if not ok:
                fails.append((name, token, color, ratio, minimum))
            print("%-10s %-9s %6.2f  %.1f %s" % (
                name, token, ratio, minimum, "" if ok else " <-- FALLA"))

    print()
    if fails:
        print("FALLAN %d combinaciones (corregir en src/palettes.js):" % len(fails))
        for name, token, color, ratio, minimum in fails:
            print("  %-10s %-9s %s -> %.2f (min %.1f)" % (name, token, color, ratio, minimum))
        return 1
    print("Todas las paletas cumplen el minimo (UI 4.5:1, sintaxis 3.0:1).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
