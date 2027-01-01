import { store } from './store.ts';
import type { Side } from '../chess/tree.ts';

export interface Saved {
  id: string;
  at: number;
  mode: string;
  white: string;
  black: string;
  res: Side | 'd' | '*';
  why: string;
  plies: number;
  tc: string | null;
  me: Side | null;
  opening?: string;
  acc?: { w: number; b: number };
  pgn: string;
  rev?: unknown;
}
const MAX = 60;

export const archive = {
  list(): Saved[] {
    const l = store.get<Saved[]>('archive');
    if (!Array.isArray(l)) return [];
    // Stored data is treated as untrusted: keep only well-formed records and coerce every field to its type.
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0),
      str = (v: unknown, max = 80) => (typeof v === 'string' ? v.slice(0, max) : '');
    return l
      .filter((g) => g && typeof g === 'object' && typeof g.id === 'string' && typeof g.pgn === 'string' && g.pgn.length < 400_000)
      .slice(0, MAX)
      .map((g) => ({
        id: str(g.id, 40),
        at: num(g.at),
        mode: str(g.mode, 12),
        white: str(g.white),
        black: str(g.black),
        res: (['w', 'b', 'd'].includes(g.res) ? g.res : '*') as Saved['res'],
        why: str(g.why, 24),
        plies: num(g.plies),
        tc: typeof g.tc === 'string' ? str(g.tc, 8) : null,
        me: g.me === 'w' || g.me === 'b' ? g.me : null,
        opening: str(g.opening, 120) || undefined,
        acc: g.acc && typeof g.acc === 'object' ? { w: num(g.acc.w), b: num(g.acc.b) } : undefined,
        pgn: g.pgn,
        rev: g.rev,
      }));
  },
  /** Insert or replace by id, newest first; the oldest games fall off past the cap. */
  put(g: Saved) {
    const l = this.list().filter((x) => x.id !== g.id);
    l.unshift(g);
    while (l.length > MAX || (!store.set('archive', l) && l.length > 1)) l.pop();
  },
  get(id: string) {
    return this.list().find((g) => g.id === id) ?? null;
  },
  remove(id: string) {
    store.set(
      'archive',
      this.list().filter((g) => g.id !== id),
    );
  },
  clear() {
    store.del('archive');
  },
};
