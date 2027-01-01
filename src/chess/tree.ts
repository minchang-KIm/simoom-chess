import { Chess } from 'chess.js';

export type Side = 'w' | 'b';
export type Kind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type Clock = { w: number; b: number };

export interface Mv {
  from: string;
  to: string;
  piece: Kind;
  color: Side;
  captured?: Kind;
  promotion?: Kind;
  flags: string;
  san: string;
  uci: string;
}
/** Engine evaluation from White's point of view. `best`/`pv` are UCI, `alt` is the second line's score. */
export interface Ev {
  cp: number;
  mate: number | null;
  depth: number;
  best?: string;
  pv?: string[];
  alt?: number;
}
export type Cls = 'book' | 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export interface Node {
  id: number;
  parent: Node | null;
  children: Node[];
  ply: number;
  fen: string;
  mv?: Mv;
  comment?: string;
  nags?: number[];
  clk?: number;
  ev?: Ev;
  cls?: Cls;
  acc?: number;
}

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

/** A game as a tree of positions: the first child of every node is the main line, the rest are variations. */
export class Tree {
  root: Node;
  headers: Record<string, string> = {};
  private seq = 0;
  private ids = new Map<number, Node>();

  constructor(fen: string = START) {
    const c = new Chess(fen); // throws on an invalid FEN
    const f = c.fen().split(' ');
    this.root = this.make(null, c.fen(), (+f[5] - 1) * 2 + (f[1] === 'b' ? 1 : 0));
  }

  private make(parent: Node | null, fen: string, ply: number): Node {
    const n: Node = { id: this.seq++, parent, children: [], ply, fen };
    this.ids.set(n.id, n);
    return n;
  }
  get(id: number) {
    return this.ids.get(id);
  }
  get size() {
    return this.ids.size;
  }

  /** Play a move (SAN, UCI, or {from,to,promotion}) from `parent`. Returns the existing child when it is already there. */
  add(parent: Node, input: string | { from: string; to: string; promotion?: string }): Node | null {
    const c = new Chess(parent.fen);
    let m;
    try {
      if (typeof input === 'string' && UCI.test(input)) m = c.move({ from: input.slice(0, 2), to: input.slice(2, 4), promotion: input[4] });
      else m = c.move(input as string, { strict: false });
    } catch {
      return null;
    }
    if (!m) return null;
    const uci = m.from + m.to + (m.promotion ?? '');
    const hit = parent.children.find((k) => k.mv!.uci === uci);
    if (hit) return hit;
    const n = this.make(parent, c.fen(), parent.ply + 1);
    n.mv = {
      from: m.from,
      to: m.to,
      piece: m.piece as Kind,
      color: m.color as Side,
      captured: m.captured as Kind | undefined,
      promotion: m.promotion as Kind | undefined,
      flags: m.flags,
      san: m.san,
      uci,
    };
    parent.children.push(n);
    return n;
  }

  /** Nodes along the main line starting after `from`. */
  mainline(from: Node = this.root): Node[] {
    const out: Node[] = [];
    for (let n = from.children[0]; n; n = n.children[0]) out.push(n);
    return out;
  }
  /** Last node of the main line continuing from `from`. */
  end(from: Node = this.root): Node {
    let n = from;
    while (n.children[0]) n = n.children[0];
    return n;
  }
  /** Moves from the root to `node`, root excluded. */
  path(node: Node): Node[] {
    const out: Node[] = [];
    for (let n: Node | null = node; n && n.parent; n = n.parent) out.unshift(n);
    return out;
  }
  isMain(node: Node): boolean {
    for (let n = node; n.parent; n = n.parent) if (n.parent.children[0] !== n) return false;
    return true;
  }

  /** Remove `node` and everything after it. Returns its parent. */
  cut(node: Node): Node {
    const p = node.parent;
    if (!p) return node;
    p.children = p.children.filter((k) => k !== node);
    const drop = (n: Node) => {
      this.ids.delete(n.id);
      n.children.forEach(drop);
    };
    drop(node);
    return p;
  }
  /** Make the variation containing `node` the main line at its branch point. */
  promote(node: Node) {
    for (let n = node; n.parent; n = n.parent) {
      const sibs = n.parent.children;
      if (sibs[0] !== n) {
        sibs.splice(sibs.indexOf(n), 1);
        sibs.unshift(n);
        return;
      }
    }
  }
}

export const turnOf = (fen: string): Side => (fen.split(' ')[1] === 'b' ? 'b' : 'w');
export const moveNo = (n: Node) => Math.floor((n.ply + 1) / 2);
export const boardOf = (fen: string) => {
  const m = new Map<string, [Side, Kind]>();
  const rows = fen.split(' ')[0].split('/');
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') {
        f += +ch;
        continue;
      }
      m.set('abcdefgh'[f] + (8 - r), [ch === ch.toLowerCase() ? 'b' : 'w', ch.toLowerCase() as Kind]);
      f++;
    }
  }
  return m;
};
