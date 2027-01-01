import { Chess } from 'chess.js';
import { Tree, boardOf, turnOf, type Clock, type Ev, type Kind, type Node, type Side } from '../chess/tree.ts';
import { toPgn } from '../chess/pgn.ts';
import { choose, type Bot, type Line } from '../chess/bots.ts';
import { Engine } from '../chess/engine.ts';
import { review as runReview, grade, terminalEv, type Summary } from '../chess/review.ts';
import { loadOpenings, opening, isBook } from '../chess/openings.ts';
import { cfg, setSetting } from '../core/settings.ts';
import { store } from '../core/store.ts';
import { archive } from '../core/archive.ts';
import { TCS } from '../net/peergame.ts';
import type { Link, LinkError, LinkEvents, LinkStatus, StartInfo } from '../net/link.ts';
import type { Arrow, MoveFx, Stage } from '../scene/stage';
import { ARROW, CLS_COLOR } from './theme.ts';

export type Mode = 'bot' | 'raid' | 'local' | 'online' | 'watch' | 'analysis';
export interface Result {
  res: Side | 'd';
  why: string;
}
export interface PvLine {
  ev: Ev;
  san: string[];
  uci: string[];
}
export type GameEvent = 'start' | 'move' | 'nav' | 'clock' | 'lab' | 'review' | 'over' | 'state' | 'book';
export interface StartOpts {
  mode: Mode;
  me: Side | null;
  names: Record<Side, string>;
  tags?: Record<Side, string>;
  bots?: Partial<Record<Side, Bot>>;
  tc?: string | null;
  fen?: string;
  moves?: string[];
  clock?: Clock;
  tree?: Tree;
  at?: 'start' | 'end';
  link?: Link | null;
  code?: string;
  origin?: Mode | null;
  id?: string;
  over?: Result | null;
}
/** What the game needs from the interface. */
export interface GameUi {
  promote(side: Side): Promise<Kind | null>;
  toast(key: string, vars?: Record<string, string | number>): void;
  ended(): void;
  drawOffer(): void;
  linkStatus(s: LinkStatus): void;
  linkError(code: LinkError): void;
}
export interface Resume {
  mode: Mode;
  me: Side | null;
  w?: string;
  b?: string;
  names: Record<Side, string>;
  tags: Record<Side, string>;
  tc: string | null;
  clock: Clock | null;
  start: string;
  moves: string[];
  id: string;
  at: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DEPTH = { fast: 10, normal: 14, deep: 18 };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export class Game {
  mode: Mode | null = null;
  /** The kind of game an analysis came from (for "play again"); null for an imported or blank board. */
  origin: Mode | null = null;
  tree = new Tree();
  cur: Node = this.tree.root;
  me: Side | null = null;
  bots: Partial<Record<Side, Bot>> = {};
  names: Record<Side, string> = { w: '', b: '' };
  tags: Record<Side, string> = { w: '', b: '' };
  tc: string | null = null;
  clock: Clock | null = null;
  over: Result | null = null;
  sel: string | null = null;
  pre: [string, string] | null = null;
  hint: string[] = [];
  notes = { arrows: [] as Arrow[], squares: new Map<string, string>() };
  opening: string | null = null;
  link: Link | null = null;
  code = '';
  peerUp = true;
  /** The opponent has a draw offer on the table. */
  offered = false;
  review: { state: 'idle' | 'running' | 'done'; done: number; total: number; sum: Summary | null } = {
    state: 'idle',
    done: 0,
    total: 0,
    sum: null,
  };
  lab = { on: true, lines: [] as PvLine[], depth: 0, busy: false };
  id = '';
  startedAt = 0;
  ui!: GameUi;
  readonly botEngine = new Engine();
  readonly labEngine = new Engine();

  private stage: Stage;
  private chess = new Chess();
  private shown: Node | null = null;
  private inc = 0;
  private epoch = 0;
  private thinkId = 0;
  private reviewId = 0;
  private showId = 0;
  private lastTick = 0;
  private lastLab = 0;
  private pv = new Map<number, PvLine[]>();
  private subs = new Set<(e: GameEvent) => void>();

  constructor(stage: Stage) {
    this.stage = stage;
  }

  on(f: (e: GameEvent) => void) {
    this.subs.add(f);
  }
  private emit(e: GameEvent) {
    this.subs.forEach((f) => f(e));
  }

  // ---- queries
  get end(): Node {
    return this.tree.end();
  }
  get atEnd() {
    return this.cur === this.end;
  }
  get turn(): Side {
    return turnOf(this.cur.fen);
  }
  get live() {
    return this.mode !== null && this.mode !== 'analysis';
  }
  get plies() {
    return this.end.ply - this.tree.root.ply;
  }
  /** Whether the person at the screen may move a piece in the shown position. */
  canMove(): boolean {
    if (!this.mode) return false;
    if (this.mode === 'analysis') return this.review.state !== 'running';
    if (this.over || !this.atEnd || this.mode === 'watch' || this.bots[this.turn]) return false;
    return this.mode !== 'online' || this.turn === this.me;
  }
  legal(from: string) {
    try {
      return new Chess(this.cur.fen).moves({ square: from as never, verbose: true });
    } catch {
      return [];
    }
  }
  pieceAt(sq: string) {
    return boardOf(this.cur.fen).get(sq) ?? null;
  }
  /** SAN of a UCI move in a position, or null when it is not legal there. */
  san(fen: string, uci: string): string | null {
    try {
      return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
    } catch {
      return null;
    }
  }

  // ---- lifecycle
  async start(o: StartOpts) {
    const my = ++this.epoch;
    this.thinkId++;
    this.reviewId++;
    this.botEngine.cancel();
    this.labEngine.cancel();
    this.mode = o.mode;
    this.origin = o.origin !== undefined ? o.origin : o.mode === 'analysis' ? null : o.mode;
    this.tree = o.tree ?? new Tree(o.fen || undefined);
    this.chess = new Chess(this.tree.root.fen);
    for (const n of this.tree.mainline()) this.chess.move(n.mv!.san);
    for (const u of o.moves ?? []) {
      const n = this.tree.add(this.tree.end(), u);
      if (!n) break;
      this.chess.move(n.mv!.san);
    }
    this.cur = o.at === 'start' ? this.tree.root : this.tree.end();
    this.me = o.me;
    this.bots = o.bots ?? {};
    this.names = { ...o.names };
    this.tags = o.tags ? { ...o.tags } : { w: '', b: '' };
    this.tc = o.tc && TCS[o.tc] ? o.tc : null;
    this.inc = this.tc ? TCS[this.tc][1] * 1000 : 0;
    this.clock =
      o.mode === 'analysis' ? null : o.clock ? { ...o.clock } : this.tc ? { w: TCS[this.tc][0] * 1000, b: TCS[this.tc][0] * 1000 } : null;
    this.over = o.over ?? null;
    this.sel = null;
    this.pre = null;
    this.hint = [];
    this.notes = { arrows: [], squares: new Map() };
    this.link = o.link ?? null;
    this.code = o.code ?? '';
    this.peerUp = true;
    this.offered = false;
    this.review = { state: 'idle', done: 0, total: 0, sum: null };
    this.lab.lines = [];
    this.lab.depth = 0;
    this.lab.busy = false;
    this.pv.clear();
    this.id = o.id ?? newId();
    this.startedAt = Date.now();
    this.opening = null;
    this.lastTick = performance.now();
    void loadOpenings().then(() => {
      if (my === this.epoch) {
        this.findOpening();
        this.emit('book');
      }
    });
    this.shown = this.cur;
    const fresh = this.cur === this.tree.root && o.mode !== 'analysis';
    this.stage.setView(o.me === 'b' ? 'black' : o.mode === 'watch' ? 'orbit' : 'white');
    await this.stage.setBoard(boardOf(this.cur.fen), fresh);
    if (my !== this.epoch) return;
    this.syncCheck();
    this.stage.snd.gong();
    this.decorate();
    this.emit('start');
    if (this.live && !this.over) {
      const r = this.ruleResult();
      if (r) return this.finish(r);
      this.persist();
      void this.think();
    }
    this.refreshLab();
  }
  /** Leave the game and release the board. */
  stop() {
    this.epoch++;
    this.thinkId++;
    this.reviewId++;
    this.botEngine.cancel();
    this.labEngine.cancel();
    this.mode = null;
    this.over = null;
    this.link = null;
    this.sel = null;
    this.pre = null;
    this.hint = [];
    this.stage.marks([]);
    this.stage.arrows([]);
    this.stage.focus(null, null);
    this.stage.setCheck(null);
  }

  // ---- moves
  /** A person tries a move on the board; asks which piece to promote to when needed. */
  async tryMove(from: string, to: string): Promise<boolean> {
    const opts = this.legal(from).filter((m) => m.to === to);
    if (!opts.length || !this.canMove()) return false;
    let promo = '';
    if (opts[0].promotion) {
      if (cfg.autoQueen) promo = 'q';
      else {
        const k = await this.ui.promote(opts[0].color as Side);
        if (!k) {
          this.sel = null;
          this.decorate();
          return false;
        }
        promo = k;
      }
    }
    return this.play(from + to + promo);
  }
  play(uci: string, remote = false): boolean {
    if (!this.mode) return false;
    if (this.mode === 'analysis') {
      if (this.review.state === 'running') return false;
      const n = this.tree.add(this.cur, uci);
      if (!n) return false;
      this.notes = { arrows: [], squares: new Map() };
      this.goto(n);
      return true;
    }
    if (this.over) return false;
    const end = this.end;
    if (this.cur !== end) this.goto(end);
    const mover = this.chess.turn() as Side;
    try {
      this.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      return false;
    }
    const n = this.tree.add(end, uci)!;
    if (this.clock && this.mode !== 'online') {
      if (this.plies > 2) this.clock[mover] += this.inc;
      this.lastTick = performance.now();
    }
    if (this.clock) n.clk = this.clock[mover];
    this.sel = null;
    this.hint = [];
    this.notes = { arrows: [], squares: new Map() };
    this.cur = n;
    this.show(n, true);
    this.findOpening();
    this.persist();
    this.emit('move');
    // Sent after the animation is queued: a move that ends the game reports back at once, and the result dialog waits for the board.
    if (this.mode === 'online' && !remote) this.link?.move(uci);
    if (this.mode !== 'online') {
      const r = this.ruleResult();
      if (r) {
        this.finish(r);
        return true;
      }
    }
    void this.think();
    this.refreshLab();
    if (this.pre && this.canMove()) {
      const [a, b] = this.pre;
      this.pre = null;
      if (this.legal(a).some((m) => m.to === b)) setTimeout(() => void this.tryMove(a, b), 60);
      else this.decorate();
    }
    return true;
  }
  private fx(n: Node): MoveFx {
    const m = n.mv!,
      c = new Chess(n.fen),
      rank = m.from[1];
    const f: MoveFx = { from: m.from, to: m.to, side: m.color, kind: m.piece, check: c.isCheck(), mate: c.isCheckmate() };
    if (m.captured) {
      f.captured = m.captured;
      f.capSq = m.flags.includes('e') ? m.to[0] + m.from[1] : m.to;
    }
    if (m.promotion) f.promo = m.promotion;
    if (m.flags.includes('k')) f.rook = ['h' + rank, 'f' + rank];
    if (m.flags.includes('q')) f.rook = ['a' + rank, 'd' + rank];
    return f;
  }
  private show(n: Node, animate: boolean) {
    const id = ++this.showId;
    if (animate && n.mv && n.parent === this.shown) void this.stage.play(this.fx(n));
    else
      void this.stage.setBoard(boardOf(n.fen)).then(() => {
        if (id === this.showId) this.syncCheck();
      });
    this.shown = n;
    this.decorate();
  }
  private syncCheck() {
    const c = new Chess(this.cur.fen);
    this.stage.setCheck(c.isCheck() ? c.findPiece({ type: 'k', color: c.turn() })[0] : null);
  }
  private ruleResult(): Result | null {
    const c = this.chess;
    if (c.isCheckmate()) return { res: c.turn() === 'w' ? 'b' : 'w', why: 'checkmate' };
    if (c.isStalemate()) return { res: 'd', why: 'stalemate' };
    if (c.isInsufficientMaterial()) return { res: 'd', why: 'material' };
    if (c.isThreefoldRepetition()) return { res: 'd', why: 'repetition' };
    if (c.isDrawByFiftyMoves()) return { res: 'd', why: 'fifty' };
    return null;
  }

  // ---- navigation
  goto(n: Node, animate = true) {
    if (n === this.cur) return;
    this.cur = n;
    this.sel = null;
    this.hint = [];
    this.show(n, animate);
    this.refreshLab();
    this.emit('nav');
  }
  step(d: 'first' | 'prev' | 'next' | 'last') {
    const c = this.cur;
    if (d === 'first') this.goto(this.tree.root);
    else if (d === 'prev') {
      if (c.parent) this.goto(c.parent);
    } else if (d === 'next') {
      if (c.children[0]) this.goto(c.children[0]);
    } else this.goto(this.tree.end(c));
  }
  /** Take back the last move (two when a bot has already replied). */
  undo() {
    if (!this.live || this.mode === 'online' || this.mode === 'watch' || !this.plies) return;
    this.thinkId++;
    this.botEngine.cancel();
    const vsBot = this.me && this.bots[this.me === 'w' ? 'b' : 'w'];
    let k = vsBot && this.chess.turn() === this.me && this.plies >= 2 ? 2 : 1;
    if (vsBot && this.over && this.chess.turn() !== this.me) k = 1;
    for (let i = 0; i < k && this.plies; i++) {
      this.tree.cut(this.end);
      this.chess.undo();
    }
    this.over = null;
    this.cur = this.end;
    this.sel = null;
    this.hint = [];
    this.pre = null;
    if (this.clock) this.lastTick = performance.now();
    this.show(this.cur, false);
    this.findOpening();
    this.persist();
    this.emit('move');
    void this.think();
    this.refreshLab();
  }
  deleteLine(n: Node) {
    if (this.mode !== 'analysis' || !n.parent) return;
    const inside = this.tree.path(this.cur).includes(n);
    const p = this.tree.cut(n);
    if (inside) {
      this.cur = p;
      this.show(p, false);
    }
    this.emit('nav');
  }
  promoteLine(n: Node) {
    if (this.mode === 'analysis') {
      this.tree.promote(n);
      this.emit('nav');
    }
  }

  // ---- end of game
  finish(r: Result) {
    if (this.over || !this.live) return;
    this.over = r;
    this.thinkId++;
    this.pre = null;
    this.sel = null;
    this.hint = [];
    this.offered = false;
    this.botEngine.cancel();
    store.del('game');
    if (this.mode === 'raid' && this.me && r.res === this.me) {
      const i = this.bots[this.me === 'w' ? 'b' : 'w'];
      if (i) setSetting('raid', Math.max(cfg.raid, Math.min(8, this.raidIndex(i) + 1)));
    }
    this.saveArchive();
    this.decorate();
    this.emit('over');
    const my = this.epoch;
    void this.stage.idle().then(() =>
      setTimeout(() => {
        if (my === this.epoch && this.over) this.ui.ended();
      }, 650),
    );
  }
  raidIndex(b: Bot) {
    return ['tik', 'noma', 'kasim', 'ordan', 'reya', 'bes', 'iska', 'oru'].indexOf(b.id);
  }
  resign() {
    if (!this.live || this.over) return;
    if (this.mode === 'online') this.link?.resign();
    else {
      const loser = this.me ?? (this.chess.turn() as Side);
      this.finish({ res: loser === 'w' ? 'b' : 'w', why: 'resign' });
    }
  }
  /** Turn the current game into a free analysis board. */
  toAnalysis() {
    if (!this.mode || this.mode === 'analysis') return;
    this.thinkId++;
    this.botEngine.cancel();
    this.origin = this.mode;
    this.mode = 'analysis';
    this.pre = null;
    this.hint = [];
    this.clock = null;
    this.lab.on = true;
    store.del('game');
    this.decorate();
    this.emit('start');
    this.refreshLab();
  }

  // ---- bots
  private async think() {
    const my = ++this.thinkId;
    if (!this.live || this.over) return;
    const bot = this.bots[this.chess.turn() as Side];
    if (!bot) return;
    const fen = this.chess.fen(),
      t0 = performance.now();
    try {
      const r = await this.botEngine.go(fen, bot.o);
      if (my !== this.thinkId || r.cancelled) return;
      const mv = choose(fen, r, bot);
      const rest = (this.mode === 'watch' ? 500 : 650) - (performance.now() - t0);
      if (rest > 0) await sleep(rest);
      while (my === this.thinkId && this.stage.pending > 0) await sleep(60);
      if (my === this.thinkId && mv) this.play(mv);
    } catch {
      if (my !== this.thinkId) return;
      if (this.botEngine.failed) this.ui.toast('err.engine');
      else {
        const l = this.chess.moves({ verbose: true });
        if (l.length) {
          const m = l[Math.floor(Math.random() * l.length)];
          this.play(m.from + m.to + (m.promotion ?? ''));
        }
      }
    }
  }

  // ---- clocks
  tick() {
    if (!this.clock || this.over || !this.live) return;
    const now = performance.now(),
      d = now - this.lastTick;
    this.lastTick = now;
    if (this.plies < 2) return;
    const c = this.chess.turn() as Side;
    this.clock[c] = Math.max(0, this.clock[c] - d);
    this.emit('clock');
    if (this.clock[c] > 0 || this.mode === 'online') return;
    const o: Side = c === 'w' ? 'b' : 'w',
      bare = [...boardOf(this.chess.fen()).values()].filter((x) => x[0] === o).length === 1;
    this.finish(bare ? { res: 'd', why: 'time-material' } : { res: o, why: 'time' });
  }
  private setClock(c: Clock) {
    if (this.clock) {
      this.clock = { ...c };
      this.lastTick = performance.now();
      this.emit('clock');
    }
  }

  // ---- online
  events(): LinkEvents {
    return {
      status: (s) => this.ui.linkStatus(s),
      start: (i) => void this.onlineStart(i),
      move: (m) => {
        if (this.mode === 'online' && m.n > this.plies) this.play(m.uci, true);
        this.setClock(m.clock);
      },
      clock: (c) => this.setClock(c),
      end: (e) => {
        this.setClock(e.clock);
        this.finish({ res: e.res, why: e.why });
      },
      peer: (on) => {
        if (this.peerUp === on) return;
        this.peerUp = on;
        this.emit('state');
        if (!on && this.mode === 'online' && !this.over) this.ui.toast('online.peerLost');
      },
      draw: () => {
        this.offered = true;
        this.emit('state');
        this.ui.drawOffer();
      },
      nodraw: () => this.ui.toast('online.drawDeclined'),
      rematch: () => this.ui.toast('online.rematchAsked'),
      error: (c) => this.ui.linkError(c),
    };
  }
  private async onlineStart(i: StartInfo & { code: string }) {
    const mine = this.tree.mainline().map((n) => n.mv!.uci);
    const same =
      i.resumed &&
      this.mode === 'online' &&
      this.code === i.code &&
      this.me === i.color &&
      !this.over &&
      mine.every((u, k) => i.moves[k] === u);
    if (same) {
      for (const u of i.moves.slice(mine.length)) this.play(u, true);
      this.setClock(i.clock);
      this.peerUp = true;
      this.emit('state');
    } else
      await this.start({
        mode: 'online',
        me: i.color,
        names: i.names,
        tc: i.tc,
        moves: i.moves,
        clock: i.clock,
        link: this.link,
        code: i.code,
      });
    if (i.over) this.finish(i.over);
  }
  offerDraw() {
    if (this.mode === 'online' && !this.over) {
      this.link?.draw();
      if (this.offered) this.offered = false;
      else this.ui.toast('online.drawSent');
      this.emit('state');
    }
  }
  declineDraw() {
    this.offered = false;
    this.link?.nodraw();
    this.emit('state');
  }

  // ---- analysis engine
  private labWanted(): { depth: number; multi: number } | null {
    if (!this.mode || this.review.state === 'running') return null;
    if (this.mode === 'analysis') return this.lab.on ? { depth: 22, multi: cfg.lines } : cfg.evalbar ? { depth: 16, multi: 1 } : null;
    if (this.mode === 'online') return null;
    return cfg.evalbar ? { depth: 14, multi: 1 } : null;
  }
  private view(node: Node, l: Line): PvLine {
    const sign = turnOf(node.fen) === 'w' ? 1 : -1,
      c = new Chess(node.fen),
      san: string[] = [],
      uci: string[] = [];
    for (const u of l.pv.slice(0, 14)) {
      try {
        san.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san);
        uci.push(u);
      } catch {
        break;
      }
    }
    return { ev: { cp: sign * l.cp, mate: l.mate === null ? null : sign * l.mate, depth: l.depth, best: l.move }, san, uci };
  }
  refreshLab() {
    if (this.review.state === 'running') return;
    this.labEngine.cancel();
    this.lab.busy = false;
    const want = this.labWanted(),
      node = this.cur;
    const done = (lines: PvLine[]) => {
      this.lab.lines = lines;
      this.lab.depth = node.ev?.depth ?? 0;
      this.decorate();
      this.emit('lab');
    };
    if (!want) return done([]);
    const end = terminalEv(node.fen);
    if (end) {
      node.ev = end;
      return done([]);
    }
    const cached = this.pv.get(node.id);
    if (cached && cached.length >= want.multi && (node.ev?.depth ?? 0) >= want.depth) return done(cached.slice(0, want.multi));
    this.lab.busy = true;
    this.lab.lines = cached?.slice(0, want.multi) ?? [];
    this.emit('lab');
    const apply = (lines: Line[], depth: number) => {
      if (this.cur !== node || !lines.length) return;
      const v = lines.map((l) => this.view(node, l));
      if (depth >= (node.ev?.depth ?? 0) || node.ev?.best === undefined)
        node.ev = { ...v[0].ev, depth, pv: lines[0].pv, alt: v[1]?.ev.cp ?? node.ev?.alt };
      this.pv.set(node.id, v);
      this.lab.lines = v;
      this.lab.depth = depth;
    };
    void this.labEngine
      .go(node.fen, {
        depth: want.depth,
        multi: want.multi,
        onInfo: (lines, depth) => {
          apply(lines, depth);
          const t = performance.now();
          if (t - this.lastLab > 160 && this.cur === node) {
            this.lastLab = t;
            this.decorate();
            this.emit('lab');
          }
        },
      })
      .then((r) => {
        if (r.cancelled || this.cur !== node) return;
        apply(r.lines, r.depth);
        this.lab.busy = false;
        this.decorate();
        this.emit('lab');
      })
      .catch(() => {
        this.lab.busy = false;
        this.emit('lab');
      });
  }
  setLab(on: boolean) {
    this.lab.on = on;
    this.refreshLab();
  }
  async askHint() {
    if (!this.canMove() || this.mode === 'online' || this.mode === 'analysis') return;
    const node = this.cur;
    this.labEngine.cancel();
    try {
      const r = await this.labEngine.go(node.fen, { movetime: 700 });
      if (r.cancelled || this.cur !== node || !r.best) return;
      this.hint = [r.best.slice(0, 2), r.best.slice(2, 4)];
      this.decorate();
      this.emit('state');
    } catch {
      this.ui.toast('err.engine');
    }
    this.refreshLab();
  }

  // ---- game review
  async startReview() {
    if (!this.mode || this.review.state === 'running' || (this.live && !this.over)) return;
    if (this.mode !== 'analysis') this.toAnalysis();
    const ml = this.tree.mainline();
    if (!ml.length) return;
    const my = ++this.reviewId,
      depth = DEPTH[cfg.depth];
    this.labEngine.cancel();
    this.lab.busy = false;
    this.review = { state: 'running', done: 0, total: ml.length + 1, sum: null };
    this.emit('review');
    await loadOpenings();
    let sum: Summary | null = null;
    try {
      sum = await runReview(
        this.tree,
        async (fen, d) => {
          const r = await this.labEngine.go(fen, { depth: d, multi: 2 });
          return { lines: r.lines, depth: r.cancelled ? 0 : r.depth || d };
        },
        depth,
        isBook,
        (done, total) => {
          if (my === this.reviewId) {
            this.review.done = done;
            this.review.total = total;
            this.emit('review');
          }
        },
        () => my !== this.reviewId,
      );
    } catch {
      if (my === this.reviewId) this.ui.toast('err.engine');
    }
    if (my !== this.reviewId) return;
    this.review = sum ? { state: 'done', done: ml.length + 1, total: ml.length + 1, sum } : { state: 'idle', done: 0, total: 0, sum: null };
    if (sum) this.saveArchive();
    this.decorate();
    this.emit('review');
    this.refreshLab();
  }
  cancelReview() {
    if (this.review.state !== 'running') return;
    this.reviewId++;
    this.labEngine.cancel();
    this.review = { state: 'idle', done: 0, total: 0, sum: null };
    this.emit('review');
    this.refreshLab();
  }
  /** Next (or previous) main-line move graded as a mistake, blunder or inaccuracy. */
  nextError(dir: 1 | -1) {
    const ml = this.tree.mainline(),
      bad = ['inaccuracy', 'mistake', 'blunder'];
    const i = ml.indexOf(
      this.tree
        .path(this.cur)
        .filter((n) => ml.includes(n))
        .pop()!,
    );
    const list = dir > 0 ? ml.slice(i + 1) : ml.slice(0, Math.max(i, 0)).reverse();
    const n = list.find((x) => x.cls && bad.includes(x.cls));
    if (n) this.goto(n, false);
  }

  // ---- storage
  private findOpening() {
    let name: string | null = null;
    for (const n of this.tree.mainline()) {
      if (n.ply > 40) break;
      const o = opening(n.fen);
      if (o) name = o;
    }
    this.opening = name;
  }
  /** The game on the board as a plain record, when it is one that can be picked up again later. */
  snapshot(): Resume | null {
    if (!this.live || this.over || this.mode === 'online' || this.mode === 'watch') return null;
    return {
      mode: this.mode!,
      me: this.me,
      w: this.bots.w?.id,
      b: this.bots.b?.id,
      names: { ...this.names },
      tags: { ...this.tags },
      tc: this.tc,
      clock: this.clock ? { ...this.clock } : null,
      start: this.tree.root.fen,
      moves: this.tree.mainline().map((n) => n.mv!.uci),
      id: this.id,
      at: Date.now(),
    };
  }
  private persist() {
    const s = this.snapshot();
    if (s) store.set('game', s);
  }
  /** Check a stored or handed-over record field by field; anything malformed is treated as no saved game. */
  static readResume(raw: unknown): Resume | null {
    const r = raw as Partial<Resume> | null;
    const side = (v: unknown) => v === 'w' || v === 'b';
    const pair = (v: unknown): v is Record<Side, string> =>
      !!v &&
      typeof v === 'object' &&
      typeof (v as Record<Side, unknown>).w === 'string' &&
      typeof (v as Record<Side, unknown>).b === 'string';
    if (!r || typeof r !== 'object' || !['bot', 'raid', 'local'].includes(r.mode as string)) return null;
    if (
      !Array.isArray(r.moves) ||
      !r.moves.length ||
      r.moves.length > 1200 ||
      !r.moves.every((m) => typeof m === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m))
    )
      return null;
    if (typeof r.start !== 'string' || r.start.length > 100 || !pair(r.names) || !pair(r.tags)) return null;
    try {
      new Chess(r.start);
    } catch {
      return null;
    }
    const clock =
      r.clock && typeof r.clock === 'object' && Number.isFinite(r.clock.w) && Number.isFinite(r.clock.b)
        ? { w: +r.clock.w, b: +r.clock.b }
        : null;
    return {
      mode: r.mode as Mode,
      me: side(r.me) ? (r.me as Side) : null,
      w: typeof r.w === 'string' ? r.w : undefined,
      b: typeof r.b === 'string' ? r.b : undefined,
      names: { w: r.names.w.slice(0, 40), b: r.names.b.slice(0, 40) },
      tags: { w: r.tags.w.slice(0, 40), b: r.tags.b.slice(0, 40) },
      tc: typeof r.tc === 'string' && TCS[r.tc] ? r.tc : null,
      clock,
      start: r.start,
      moves: r.moves as string[],
      id: typeof r.id === 'string' ? r.id.slice(0, 40) : newId(),
      at: typeof r.at === 'number' ? r.at : 0,
    };
  }
  resumable(): Resume | null {
    return Game.readResume(store.get<unknown>('game'));
  }
  pgn(): string {
    const h = this.tree.headers,
      d = new Date(this.startedAt || Date.now());
    h.Event ??= 'SIMOOM';
    h.Site ??= 'https://github.com/minchang-KIm/simoom-chess';
    h.Date ??= `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
    if (this.names.w) h.White = this.names.w;
    if (this.names.b) h.Black = this.names.b;
    if (this.over) {
      h.Result = this.over.res === 'd' ? '1/2-1/2' : this.over.res === 'w' ? '1-0' : '0-1';
      h.Termination = this.over.why;
    }
    if (this.tc) h.TimeControl = `${TCS[this.tc][0]}+${TCS[this.tc][1]}`;
    if (this.opening) {
      h.ECO = this.opening.slice(0, 3);
      h.Opening = this.opening.slice(4);
    }
    return toPgn(this.tree);
  }
  private saveArchive() {
    const ml = this.tree.mainline();
    if (ml.length < 2 || (!this.origin && this.review.state !== 'done')) return;
    const rev = this.review.sum
      ? {
          depth: this.review.sum.depth,
          ev: [this.tree.root, ...ml].map((n) => (n.ev ? [n.ev.cp, n.ev.mate, n.ev.best ?? '', n.ev.alt ?? null] : null)),
        }
      : undefined;
    archive.put({
      id: this.id,
      at: this.startedAt,
      mode: this.origin ?? 'analysis',
      white: this.names.w,
      black: this.names.b,
      res: this.over?.res ?? '*',
      why: this.over?.why ?? '',
      plies: ml.length,
      tc: this.tc,
      me: this.me,
      opening: this.opening ?? undefined,
      acc: this.review.sum?.acc,
      pgn: this.pgn(),
      ...(rev ? { rev } : {}),
    });
  }
  /** Put stored engine evaluations back on the main line and grade it, so a reviewed game opens instantly. */
  restoreReview(rev: unknown) {
    const r = rev as { depth: number; ev: ([number, number | null, string, number | null] | null)[] } | undefined;
    const nodes = [this.tree.root, ...this.tree.mainline()];
    if (!r || !Array.isArray(r.ev) || r.ev.length !== nodes.length) return;
    r.ev.forEach((e, i) => {
      if (Array.isArray(e) && typeof e[0] === 'number')
        nodes[i].ev = { cp: e[0], mate: e[1], depth: r.depth, best: e[2] || undefined, alt: e[3] ?? undefined };
    });
    void loadOpenings().then(() => {
      this.review = { state: 'done', done: nodes.length, total: nodes.length, sum: grade(this.tree, isBook, r.depth) };
      this.decorate();
      this.emit('review');
    });
  }

  // ---- board decoration
  note(kind: 'square' | 'arrow' | 'clear', a = '', b = '', color = '') {
    if (kind === 'clear') {
      if (!this.notes.arrows.length && !this.notes.squares.size) return;
      this.notes = { arrows: [], squares: new Map() };
    } else if (kind === 'square') {
      if (this.notes.squares.get(a) === color) this.notes.squares.delete(a);
      else this.notes.squares.set(a, color);
    } else {
      const i = this.notes.arrows.findIndex((x) => x.from === a && x.to === b);
      if (i >= 0) this.notes.arrows.splice(i, 1);
      else this.notes.arrows.push({ from: a, to: b, color, alpha: 0.82 });
    }
    this.decorate();
  }
  decorate() {
    if (!this.mode) return;
    const n = this.cur,
      marks: { sq: string; k: string; c?: string }[] = [],
      arrows: Arrow[] = [...this.notes.arrows];
    if (n.mv) marks.push({ sq: n.mv.from, k: 'last' }, { sq: n.mv.to, k: 'last' });
    if (n.mv && n.cls && this.mode === 'analysis') marks.push({ sq: n.mv.to, k: 'tag', c: CLS_COLOR[n.cls] });
    const c = new Chess(n.fen);
    if (c.isCheck()) marks.push({ sq: c.findPiece({ type: 'k', color: c.turn() })[0], k: 'check' });
    if (this.sel) {
      marks.push({ sq: this.sel, k: 'sel' });
      if (cfg.legal && this.canMove())
        for (const m of this.legal(this.sel))
          if (!m.promotion || m.promotion === 'q') marks.push({ sq: m.to, k: m.captured ? 'ring' : 'dot' });
    }
    if (this.hint.length) {
      for (const h of this.hint) marks.push({ sq: h, k: 'hint' });
      arrows.push({ from: this.hint[0], to: this.hint[1], color: ARROW.hint });
    }
    if (this.pre) marks.push({ sq: this.pre[0], k: 'pre' }, { sq: this.pre[1], k: 'pre' });
    for (const [sq, col] of this.notes.squares) marks.push({ sq, k: 'note', c: col });
    if (cfg.arrows && this.mode === 'analysis' && this.review.state !== 'running') {
      const p = n.parent,
        best = p?.ev?.best;
      if (n.mv && best && best !== n.mv.uci && n.cls && ['inaccuracy', 'mistake', 'blunder'].includes(n.cls))
        arrows.push({ from: best.slice(0, 2), to: best.slice(2, 4), color: ARROW.better, alpha: 0.72 });
      const top = this.lab.on ? this.lab.lines[0]?.uci[0] : undefined;
      if (top) arrows.push({ from: top.slice(0, 2), to: top.slice(2, 4), color: ARROW.engine, alpha: 0.7, width: 0.13 });
    }
    this.stage.marks(marks);
    this.stage.arrows(arrows);
    this.stage.focus(this.sel);
  }
}
