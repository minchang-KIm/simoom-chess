import type { Cls } from '../chess/tree.ts';

/** Colours shared by the 3D board marks and the interface. Keep in step with the custom properties in style.css. */
export const CLS_COLOR: Record<Cls, string> = {
  brilliant: '#2fd6c8',
  great: '#5fa2e6',
  best: '#86c95a',
  excellent: '#a6cf6e',
  good: '#b5b98f',
  book: '#c9a678',
  inaccuracy: '#f2c64f',
  mistake: '#f28d3c',
  blunder: '#ef4d3d',
};
export const CLS_MARK: Record<Cls, string> = {
  brilliant: '!!',
  great: '!',
  best: '★',
  excellent: '✓',
  good: '·',
  book: '≡',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
};
export const NOTE_COLORS = { plain: '#ff9a3c', shift: '#86c95a', ctrl: '#ef4d3d', alt: '#5fa2e6' };
export const ARROW = { hint: '#35e6ff', engine: '#2fdcb8', better: '#86c95a' };
