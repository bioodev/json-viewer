// ============================================================
// Puente Preact: reexporta lo necesario desde el vendor local.
// Un solo lugar donde la app toca la librería.
// Nota: useContext y useRef viven en preact/hooks, no en preact
// (exportados por el build de producción). Verificado en el vendor.
// ============================================================

import {
  h, render, createContext,
} from '../vendor/preact/dist/preact.module.js';
import {
  useState, useEffect, useRef, useCallback, useContext,
  useMemo, useLayoutEffect,
} from '../vendor/preact/hooks/dist/hooks.module.js';

export {
  h, render, createContext,
  useState, useEffect, useRef, useCallback, useContext,
  useMemo, useLayoutEffect,
};
