import { Chess } from 'chess.js';
import type { Move } from 'chess.js';

export interface Line {
  move: string;
  cp: number;
  mate: number | null;
  pv: string[];
  depth: number;
}
export interface Result {
  best: string;
  lines: Line[];
  depth: number;
  cancelled?: boolean;
}
export interface GoOpts {
  movetime?: number;
  depth?: number;
  multi?: number;
  elo?: number;
  skill?: number;
  onInfo?: (lines: Line[], depth: number) => void;
}

export type Style = 'even' | 'raider' | 'warden' | 'wild';
/** `label` is an i18n key when it starts with "lvl."; otherwise it is the UCI_Elo setting shown as is. */
export interface Bot {
  id: string;
  side: 'w' | 'b';
  piece: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  label: string;
  style: Style;
  o: GoOpts;
  blunder?: number;
  margin: number;
}

export const BOTS: Bot[] = [
  { id: 'tik', side: 'w', piece: 'p', label: 'lvl.novice', style: 'wild', o: { depth: 1, multi: 6, skill: 0 }, blunder: 0.45, margin: 260 },
  {
    id: 'noma',
    side: 'w',
    piece: 'p',
    label: 'lvl.beginner',
    style: 'warden',
    o: { depth: 3, multi: 5, skill: 2 },
    blunder: 0.14,
    margin: 120,
  },
  { id: 'kasim', side: 'w', piece: 'n', label: 'UCI 1400', style: 'raider', o: { movetime: 350, multi: 5, elo: 1400 }, margin: 90 },
  { id: 'ordan', side: 'w', piece: 'r', label: 'UCI 1650', style: 'warden', o: { movetime: 450, multi: 5, elo: 1650 }, margin: 55 },
  { id: 'reya', side: 'w', piece: 'q', label: 'UCI 1900', style: 'raider', o: { movetime: 550, multi: 5, elo: 1900 }, margin: 60 },
  { id: 'bes', side: 'b', piece: 'b', label: 'UCI 2200', style: 'even', o: { movetime: 650, multi: 3, elo: 2200 }, margin: 25 },
  { id: 'iska', side: 'b', piece: 'q', label: 'UCI 2600', style: 'raider', o: { movetime: 800, multi: 4, elo: 2600 }, margin: 28 },
  { id: 'oru', side: 'b', piece: 'k', label: 'lvl.max', style: 'even', o: { movetime: 1400 }, margin: 0 },
];

export const uci = (m: Pick<Move, 'from' | 'to' | 'promotion'>) => m.from + m.to + (m.promotion ?? '');

/** Bend the engine's candidate list toward a temperament, never by more than `margin` centipawns. */
export function choose(fen: string, r: Result, b: Bot, rnd: () => number = Math.random): string {
  const c = new Chess(fen),
    legal = c.moves({ verbose: true });
  if (!legal.length) return '';
  if (b.blunder && rnd() < b.blunder) return uci(legal[Math.floor(rnd() * legal.length)]);
  const ok = (u: string) => legal.some((x) => uci(x) === u);
  const fallback = ok(r.best) ? r.best : uci(legal[0]);
  if (b.style === 'even' || !b.margin || r.lines.length < 2 || rnd() < 0.3) return fallback;
  const top = r.lines[0].cp;
  if (Math.abs(top) > 90000) return ok(r.lines[0].move) ? r.lines[0].move : fallback;
  const me = c.turn(),
    ek = c.findPiece({ type: 'k', color: me === 'w' ? 'b' : 'w' })[0];
  const dist = (s: string) => Math.max(Math.abs(s.charCodeAt(0) - ek.charCodeAt(0)), Math.abs(+s[1] - +ek[1]));
  let best = fallback,
    score = -Infinity;
  for (const l of r.lines) {
    if (top - l.cp > b.margin) continue;
    const m = legal.find((x) => uci(x) === l.move);
    if (!m) continue;
    const forward = me === 'w' ? +m.to[1] - +m.from[1] : +m.from[1] - +m.to[1];
    const agg = (m.captured ? 45 : 0) + (m.san.includes('+') ? 40 : 0) + (dist(m.from) - dist(m.to)) * 11 + forward * 6;
    const s =
      l.cp - top + (b.style === 'raider' ? agg : b.style === 'warden' ? -agg * 0.6 + (m.san.startsWith('O-O') ? 60 : 0) : rnd() * 120);
    if (s > score) {
      score = s;
      best = l.move;
    }
  }
  return best;
}
