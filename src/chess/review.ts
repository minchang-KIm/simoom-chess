import { Chess } from 'chess.js';
import { Tree, turnOf, type Cls, type Ev, type Node, type Side } from './tree.ts';

/** Win probability (0-100) for White from a centipawn score; the curve Lichess fits to real games. */
export function winPct(ev: Pick<Ev, 'cp' | 'mate'>): number {
  if (ev.mate !== null) return ev.mate > 0 || (ev.mate === 0 && ev.cp > 0) ? 100 : 0;
  const cp = Math.max(-1500, Math.min(1500, ev.cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}
/** Move accuracy (0-100) from the mover's win probability before and after the move. */
export function accuracy(before: number, after: number): number {
  if (after >= before) return 100;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * (before - after)) - 3.166924740191411;
  return Math.max(0, Math.min(100, raw + 1));
}

const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** True when the move leaves a piece where it can be won for less than it is worth. */
export function isSacrifice(fenBefore: string, uci: string): boolean {
  const c = new Chess(fenBefore);
  let m;
  try {
    m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return false;
  }
  const piece = m.promotion ?? m.piece,
    v = VAL[piece];
  if (v < 3) return false;
  const me = m.color,
    opp = me === 'w' ? 'b' : 'w';
  const att = c.attackers(m.to as never, opp as never),
    def = c.attackers(m.to as never, me as never);
  if (!att.length) return false;
  const cheapest = Math.min(
    ...att.map((s) => {
      const p = c.get(s as never);
      return p?.type === 'k' ? (def.length ? 99 : 0) : VAL[p!.type];
    }),
  );
  if (cheapest === 99) return false;
  const loss = def.length ? Math.max(0, v - cheapest) : v;
  const gain = m.captured ? VAL[m.captured] : 0;
  return gain - loss <= -2;
}

export interface MoveFacts {
  before: number;
  after: number;
  isBest: boolean;
  book: boolean;
  sacrifice: boolean;
  onlyMove: boolean;
  recapture: boolean;
}

/** Grade one move. `before`/`after` are the mover's win probabilities in percent. */
export function classify(f: MoveFacts): Cls {
  if (f.book) return 'book';
  const drop = (f.before - f.after) / 100;
  if (f.isBest || drop <= 0) {
    if (f.sacrifice && f.after >= 45 && f.before <= 97) return 'brilliant';
    if (f.isBest && f.onlyMove && !f.recapture && f.before > 8 && f.before < 95) return 'great';
    return 'best';
  }
  if (drop <= 0.02) return 'excellent';
  if (drop <= 0.05) return 'good';
  if (drop <= 0.1) return 'inaccuracy';
  if (drop <= 0.2) return 'mistake';
  return 'blunder';
}

export const CLS_ORDER: Cls[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'blunder'];
export const CLS_NAG: Partial<Record<Cls, number>> = { brilliant: 3, great: 1, inaccuracy: 6, mistake: 2, blunder: 4 };

export interface Summary {
  acc: Record<Side, number>;
  counts: Record<Side, Record<Cls, number>>;
  moves: number;
  depth: number;
}

/** Evaluation of a finished position without asking the engine, or null when the game goes on. */
export function terminalEv(fen: string): Ev | null {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { cp: c.turn() === 'w' ? -100000 : 100000, mate: 0, depth: 99 };
  if (c.isStalemate() || c.isInsufficientMaterial()) return { cp: 0, mate: null, depth: 99 };
  return null;
}

/** Grade every main-line move from the evaluations already stored on the nodes. */
export function grade(tree: Tree, isBook: (fen: string) => boolean, depth = 0): Summary {
  const blank = (): Record<Cls, number> => ({
    book: 0,
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  });
  const sum: Summary = { acc: { w: 0, b: 0 }, counts: { w: blank(), b: blank() }, moves: 0, depth };
  const n = { w: 0, b: 0 };
  let inBook = true;
  for (const node of tree.mainline()) {
    const p = node.parent!,
      mv = node.mv!;
    if (!p.ev || !node.ev) continue;
    const sign = mv.color === 'w' ? 1 : -1;
    const pov = (e: Pick<Ev, 'cp' | 'mate'>) => {
      const w = winPct(e);
      return sign > 0 ? w : 100 - w;
    };
    const before = pov(p.ev),
      after = pov(node.ev);
    inBook = inBook && node.ply <= 36 && isBook(node.fen);
    const alt = p.ev.alt === undefined ? undefined : pov({ cp: p.ev.alt, mate: null });
    const prev = p.mv;
    const cls = classify({
      before,
      after,
      isBest: p.ev.best === mv.uci,
      book: inBook,
      sacrifice: isSacrifice(p.fen, mv.uci),
      onlyMove: alt !== undefined && before - alt >= 12,
      recapture: !!(mv.captured && prev?.captured && prev.to === mv.to),
    });
    node.cls = cls;
    node.acc = cls === 'book' ? 100 : accuracy(before, after);
    sum.counts[mv.color][cls]++;
    sum.acc[mv.color] += node.acc;
    n[mv.color]++;
    sum.moves++;
  }
  sum.acc.w = n.w ? sum.acc.w / n.w : 0;
  sum.acc.b = n.b ? sum.acc.b / n.b : 0;
  return sum;
}

export type Analyse = (
  fen: string,
  depth: number,
) => Promise<{ lines: { move: string; cp: number; mate: number | null; pv: string[] }[]; depth: number }>;

/** Evaluate every main-line position (skipping ones already searched deep enough), then grade the game. */
export async function review(
  tree: Tree,
  analyse: Analyse,
  depth: number,
  isBook: (fen: string) => boolean,
  onProgress: (done: number, total: number) => void,
  cancelled: () => boolean,
): Promise<Summary | null> {
  const nodes = [tree.root, ...tree.mainline()];
  for (let i = 0; i < nodes.length; i++) {
    if (cancelled()) return null;
    const node = nodes[i];
    if (!node.ev || node.ev.depth < depth || (node.ev.best === undefined && node.children.length > 0)) {
      const end = terminalEv(node.fen);
      if (end) node.ev = end;
      else {
        const r = await analyse(node.fen, depth);
        if (cancelled()) return null;
        const sign = turnOf(node.fen) === 'w' ? 1 : -1,
          top = r.lines[0];
        if (top)
          node.ev = {
            cp: sign * top.cp,
            mate: top.mate === null ? null : sign * top.mate,
            depth: r.depth,
            best: top.move,
            pv: top.pv,
            alt: r.lines[1] ? sign * r.lines[1].cp : undefined,
          };
      }
    }
    onProgress(i + 1, nodes.length);
  }
  return grade(tree, isBook, depth);
}

export const fmtEv = (e: Pick<Ev, 'cp' | 'mate'>): string =>
  e.mate !== null
    ? e.mate === 0
      ? '#'
      : `${e.mate > 0 ? '' : '-'}M${Math.abs(e.mate)}`
    : `${e.cp >= 0 ? '+' : '-'}${(Math.abs(e.cp) / 100).toFixed(Math.abs(e.cp) >= 1000 ? 0 : 1)}`;
