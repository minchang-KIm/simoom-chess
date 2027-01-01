import { Chess } from 'chess.js';

/**
 * Two-player game protocol for a direct peer connection.
 * There is no referee: each side checks the other's moves and timings, and refuses anything illegal.
 * The module is transport-free so it can be tested by wiring two instances back to back.
 */
export type Side = 'w' | 'b';
export type Clock = { w: number; b: number };
export type Outcome = { res: Side | 'd'; why: string };
export const PROTO = 1;
export const TCS: Record<string, [number, number]> = {
  '1+0': [60, 0],
  '3+0': [180, 0],
  '3+2': [180, 2],
  '5+0': [300, 0],
  '5+3': [300, 3],
  '10+0': [600, 0],
  '10+5': [600, 5],
  '15+10': [900, 10],
  '30+0': [1800, 0],
};

/** Unverifiable lag we tolerate before charging the mover our own measurement. */
const LAG_ALLOWANCE = 2000;
const FLAG_GRACE = 2500;
const FLAG_ACCEPT = 5000;
export const ABANDON_MS = 90000;
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');
export const cleanName = (s: unknown, fallback = 'Player') =>
  String(s ?? '')
    .replace(/[\u0000-\u001f\u007f<>&"'`]/g, '')
    .trim()
    .slice(0, 16) || fallback;

export interface StartInfo {
  color: Side;
  tc: string;
  moves: string[];
  clock: Clock;
  names: Record<Side, string>;
  over: Outcome | null;
  resumed: boolean;
}
export interface PeerEvents {
  start(i: StartInfo): void;
  move(m: { uci: string; n: number; clock: Clock }): void;
  clock(c: Clock): void;
  end(e: Outcome & { clock: Clock }): void;
  draw(): void;
  nodraw(): void;
  rematch(): void;
  peer(on: boolean): void;
}
export interface Saved {
  host: boolean;
  name: string;
  opp: string;
  g: number;
  me: Side;
  tc: string;
  moves: string[];
  clock: Clock;
  turnAt: number;
  over: Outcome | null;
  color: Side | 'r';
}
interface Opts {
  host: boolean;
  name: string;
  tc: string;
  color?: Side | 'r';
  send: (m: Record<string, unknown>) => void;
  on: Partial<PeerEvents>;
  now?: () => number;
  rnd?: () => number;
}

export class PeerGame {
  host: boolean;
  name: string;
  opp = '';
  tc: string;
  color: Side | 'r';
  g = 0;
  me: Side = 'w';
  moves: string[] = [];
  clock: Clock = { w: 0, b: 0 };
  over: Outcome | null = null;
  peerOn = false;
  private chess = new Chess();
  private turnAt = 0;
  private offer: Side | null = null;
  private again = { me: false, opp: false };
  private unacked: { n: number; uci: string; used: number } | null = null;
  private lostAt = 0;
  private flagged = false;
  private send: Opts['send'];
  private on: Partial<PeerEvents>;
  private now: () => number;
  private rnd: () => number;
  private burst = 0;
  private burstAt = 0;

  constructor(o: Opts) {
    this.host = o.host;
    this.name = cleanName(o.name);
    this.tc = o.tc in TCS ? o.tc : '5+3';
    this.color = o.color ?? 'r';
    this.send = o.send;
    this.on = o.on;
    this.now = o.now ?? Date.now;
    this.rnd = o.rnd ?? Math.random;
  }

  // ---- state
  get turn(): Side {
    return this.chess.turn() as Side;
  }
  get started() {
    return this.g > 0;
  }
  private get inc() {
    return TCS[this.tc][1] * 1000;
  }
  private get running() {
    return this.started && !this.over && this.moves.length >= 2;
  }
  /** Clocks as of now, with the side to move counted down. */
  clockNow(): Clock {
    const c = { ...this.clock };
    if (this.running) c[this.turn] = Math.max(0, c[this.turn] - (this.now() - this.turnAt));
    return c;
  }
  private names(): Record<Side, string> {
    return this.me === 'w' ? { w: this.name, b: this.opp } : { w: this.opp, b: this.name };
  }
  private info(resumed: boolean): StartInfo {
    return { color: this.me, tc: this.tc, moves: [...this.moves], clock: this.clockNow(), names: this.names(), over: this.over, resumed };
  }
  snapshot(): Saved {
    return {
      host: this.host,
      name: this.name,
      opp: this.opp,
      g: this.g,
      me: this.me,
      tc: this.tc,
      moves: [...this.moves],
      clock: { ...this.clock },
      turnAt: this.turnAt,
      over: this.over,
      color: this.color,
    };
  }
  restore(s: Saved) {
    this.opp = cleanName(s.opp, 'Opponent');
    this.g = s.g;
    this.me = s.me;
    this.tc = s.tc in TCS ? s.tc : this.tc;
    this.clock = { ...s.clock };
    this.turnAt = s.turnAt;
    this.over = s.over;
    this.load(s.moves);
  }
  private load(moves: string[]): boolean {
    const c = new Chess();
    try {
      for (const u of moves) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    } catch {
      return false;
    }
    this.chess = c;
    this.moves = [...moves];
    return true;
  }

  // ---- transport hooks
  connected() {
    this.peerOn = true;
    this.lostAt = 0;
    this.send({ t: 'hello', v: PROTO, name: this.name, host: this.host, g: this.g, n: this.moves.length });
    this.on.peer?.(true);
  }
  disconnected() {
    if (!this.peerOn) return;
    this.peerOn = false;
    this.lostAt = this.now();
    this.on.peer?.(false);
  }

  /** Call a few times a second: flag falls and abandoned games. */
  tick() {
    if (!this.started || this.over) return;
    if (!this.peerOn && this.lostAt && this.now() - this.lostAt > ABANDON_MS) return this.finish({ res: this.me, why: 'abandon' });
    if (!this.running) return;
    const side = this.turn,
      left = this.clock[side] - (this.now() - this.turnAt);
    if (left > 0) return;
    if (side === this.me) {
      this.send({ t: 'flag', g: this.g, side });
      this.fall(side);
    } else if (left <= -FLAG_GRACE && !this.flagged) {
      this.flagged = true;
      this.send({ t: 'flag', g: this.g, side });
      this.fall(side);
    }
  }
  private fall(side: Side) {
    this.clock[side] = 0;
    const winner = other(side),
      bare =
        this.chess
          .board()
          .flat()
          .filter((p) => p && p.color === winner).length === 1;
    this.finish(bare ? { res: 'd', why: 'time-material' } : { res: winner, why: 'time' });
  }
  private finish(o: Outcome) {
    if (this.over) return;
    if (this.running) this.clock = this.clockNow();
    this.over = o;
    this.unacked = null;
    this.offer = null;
    this.on.end?.({ ...o, clock: { ...this.clock } });
  }
  private rules() {
    const c = this.chess;
    if (c.isCheckmate()) this.finish({ res: other(this.turn), why: 'checkmate' });
    else if (c.isStalemate()) this.finish({ res: 'd', why: 'stalemate' });
    else if (c.isInsufficientMaterial()) this.finish({ res: 'd', why: 'material' });
    else if (c.isThreefoldRepetition()) this.finish({ res: 'd', why: 'repetition' });
    else if (c.isDrawByFiftyMoves()) this.finish({ res: 'd', why: 'fifty' });
  }

  private begin(me: Side) {
    const base = TCS[this.tc][0] * 1000;
    this.g++;
    this.me = me;
    this.chess = new Chess();
    this.moves = [];
    this.clock = { w: base, b: base };
    this.over = null;
    this.offer = null;
    this.again = { me: false, opp: false };
    this.unacked = null;
    this.flagged = false;
    this.turnAt = this.now();
  }
  private sendStart() {
    this.send({
      t: 'start',
      g: this.g,
      tc: this.tc,
      you: other(this.me),
      name: this.name,
      moves: this.moves,
      clock: this.clockNow(),
      over: this.over,
    });
  }

  // ---- local actions
  move(uci: string): boolean {
    if (!this.started || this.over || this.turn !== this.me || !UCI.test(uci)) return false;
    try {
      this.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      return false;
    }
    const t = this.now(),
      used = Math.max(0, t - this.turnAt),
      n = this.moves.length + 1;
    if (n > 2) this.clock[this.me] = Math.max(0, this.clock[this.me] - used) + this.inc;
    this.moves.push(uci);
    this.turnAt = t;
    this.offer = this.offer === this.me ? this.offer : null;
    this.unacked = { n, uci, used };
    this.send({ t: 'move', g: this.g, n, uci, used });
    this.rules();
    return true;
  }
  resign() {
    if (this.started && !this.over) {
      this.send({ t: 'resign', g: this.g });
      this.finish({ res: other(this.me), why: 'resign' });
    }
  }
  draw() {
    if (!this.started || this.over) return;
    if (this.offer === other(this.me)) {
      this.send({ t: 'draw', g: this.g });
      return this.finish({ res: 'd', why: 'agreement' });
    }
    if (this.offer === this.me) return;
    this.offer = this.me;
    this.send({ t: 'draw', g: this.g });
  }
  declineDraw() {
    if (this.offer === other(this.me)) {
      this.offer = null;
      this.send({ t: 'nodraw', g: this.g });
    }
  }
  rematch() {
    if (!this.over) return;
    this.again.me = true;
    this.send({ t: 'rematch', g: this.g });
    this.maybeRematch();
  }
  private maybeRematch() {
    if (!this.host || !this.again.me || !this.again.opp) return;
    this.begin(other(this.me));
    this.sendStart();
    this.on.start?.(this.info(false));
  }
  leave() {
    this.send({ t: 'bye' });
  }

  // ---- incoming
  receive(raw: unknown) {
    const t = this.now();
    if (t - this.burstAt > 1000) {
      this.burstAt = t;
      this.burst = 0;
    }
    if (++this.burst > 40) return;
    if (!raw || typeof raw !== 'object') return;
    const m = raw as Record<string, unknown>;
    switch (m.t) {
      case 'hello':
        return this.onHello(m);
      case 'start':
        return this.onStart(m);
      case 'bye':
        this.disconnected();
        if (this.started && !this.over) this.finish({ res: this.me, why: 'left' });
        return;
    }
    if (!this.started || m.g !== this.g) return;
    switch (m.t) {
      case 'move':
        return this.onMove(m);
      case 'ack':
        return this.onAck(m);
      case 'resign':
        if (!this.over) this.finish({ res: this.me, why: 'resign' });
        return;
      case 'draw':
        if (this.over) return;
        if (this.offer === this.me) return this.finish({ res: 'd', why: 'agreement' });
        this.offer = other(this.me);
        this.on.draw?.();
        return;
      case 'nodraw':
        if (this.offer === this.me) {
          this.offer = null;
          this.on.nodraw?.();
        }
        return;
      case 'flag':
        return this.onFlag(m);
      case 'rematch':
        if (this.over) {
          this.again.opp = true;
          this.on.rematch?.();
          this.maybeRematch();
        }
        return;
    }
  }
  private onHello(m: Record<string, unknown>) {
    if (m.v !== PROTO) return;
    this.opp = cleanName(m.name, 'Opponent');
    if (!this.host) return;
    if (!this.started) {
      const mine: Side = this.color === 'r' ? (this.rnd() < 0.5 ? 'w' : 'b') : this.color;
      this.begin(mine);
      this.sendStart();
      this.on.start?.(this.info(false));
    } else this.sendStart();
  }
  private onStart(m: Record<string, unknown>) {
    if (this.host) return;
    const moves = m.moves,
      clock = m.clock as Clock | undefined,
      g = m.g,
      tc = m.tc;
    if (typeof g !== 'number' || !Number.isInteger(g) || g < 1 || g < this.g) return;
    if (typeof tc !== 'string' || !(tc in TCS) || (m.you !== 'w' && m.you !== 'b')) return;
    if (!Array.isArray(moves) || moves.length > 1200 || !moves.every((u) => typeof u === 'string' && UCI.test(u))) return;
    const cap = TCS[tc][0] * 1000 + TCS[tc][1] * 1000 * (moves.length + 2);
    if (!clock || ![clock.w, clock.b].every((v) => typeof v === 'number' && v >= 0 && v <= cap)) return;
    const over = m.over as Outcome | null;
    const same = g === this.g && this.started;
    // A move we made while the link was down is not in the host's list yet: keep it and send it again.
    const pending =
      same && this.unacked && this.moves.length === moves.length + 1 && moves.every((u, i) => u === this.moves[i]) ? this.unacked : null;
    const keep = [...this.moves];
    if (!this.load(moves as string[])) {
      this.load(keep);
      return;
    }
    this.g = g;
    this.tc = tc;
    this.me = m.you;
    this.opp = cleanName(m.name, this.opp || 'Opponent');
    this.clock = { w: clock.w, b: clock.b };
    this.turnAt = this.now();
    this.flagged = false;
    this.over =
      over && ['w', 'b', 'd'].includes(over.res) && typeof over.why === 'string' ? { res: over.res, why: over.why.slice(0, 24) } : null;
    if (!same) {
      this.offer = null;
      this.again = { me: false, opp: false };
      this.unacked = null;
    }
    this.on.start?.(this.info(same));
    if (pending && !this.over) {
      this.unacked = null;
      this.turnAt = this.now() - pending.used;
      this.move(pending.uci);
      this.on.move?.({ uci: pending.uci, n: this.moves.length, clock: this.clockNow() });
    }
  }
  private onMove(m: Record<string, unknown>) {
    const { n, uci, used } = m as { n: unknown; uci: unknown; used: unknown };
    if (this.over || typeof uci !== 'string' || !UCI.test(uci) || typeof n !== 'number') return;
    if (n <= this.moves.length) {
      if (this.moves[n - 1] === uci) this.send({ t: 'ack', g: this.g, n, clock: this.clock });
      return;
    }
    if (n !== this.moves.length + 1 || this.turn === this.me) {
      if (this.host) this.sendStart();
      return;
    }
    try {
      this.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      if (this.host) this.sendStart();
      return;
    }
    const t = this.now(),
      opp = other(this.me),
      measured = Math.max(0, t - this.turnAt);
    const claimed = typeof used === 'number' && used >= 0 ? used : measured;
    const charged = Math.max(claimed, measured - LAG_ALLOWANCE);
    if (n > 2) this.clock[opp] = Math.max(0, this.clock[opp] - Math.min(charged, measured)) + this.inc;
    this.moves.push(uci);
    this.turnAt = t;
    if (this.offer === this.me) this.offer = null;
    this.send({ t: 'ack', g: this.g, n, clock: this.clock });
    this.on.move?.({ uci, n, clock: { ...this.clock } });
    this.rules();
  }
  private onAck(m: Record<string, unknown>) {
    const c = m.clock as Clock | undefined;
    if (!this.unacked || m.n !== this.unacked.n || !c || typeof c.w !== 'number' || typeof c.b !== 'number') return;
    this.unacked = null;
    if (this.over) return;
    const mine = this.clock[this.me];
    // The other side may charge us for lag it could not verify, but never more than the allowance plus a margin.
    if (c[this.me] <= mine + 50 && c[this.me] >= mine - LAG_ALLOWANCE - 3000) {
      this.clock[this.me] = Math.max(0, c[this.me]);
      this.on.clock?.(this.clockNow());
    }
  }
  private onFlag(m: Record<string, unknown>) {
    if (this.over || !this.running || (m.side !== 'w' && m.side !== 'b') || m.side !== this.turn) return;
    const side = m.side as Side,
      left = this.clock[side] - (this.now() - this.turnAt);
    if (side !== this.me || left <= FLAG_ACCEPT) this.fall(side);
  }
}

// ---- matchmaking inside a public lobby room
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const genCode = (rnd: () => number = Math.random, len = 6) =>
  Array.from({ length: len }, () => ALPH[Math.floor(rnd() * ALPH.length)]).join('');
export const normCode = (s: string) =>
  s
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);

/** Pairs waiting players: the peer with the smaller id proposes, the other takes or passes. */
export class Matcher {
  private peers = new Set<string>();
  private passed = new Map<string, number>();
  private stale = new Map<string, { code: string; until: number }>();
  private done = false;
  private lock: { peer: string; code: string; until: number; role: 'offer' | 'take' } | null = null;
  private self: string;
  private send: (peer: string, m: Record<string, unknown>) => void;
  private matched: (m: { code: string; host: boolean; peer: string }) => void;
  private now: () => number;
  private code: () => string;
  constructor(
    self: string,
    send: (peer: string, m: Record<string, unknown>) => void,
    matched: (m: { code: string; host: boolean; peer: string }) => void,
    now: () => number = Date.now,
    code: () => string = () => genCode(Math.random, 10),
  ) {
    this.self = self;
    this.send = send;
    this.matched = matched;
    this.now = now;
    this.code = code;
  }
  join(peer: string) {
    this.peers.add(peer);
    this.scan();
  }
  leave(peer: string) {
    this.peers.delete(peer);
    if (this.lock?.peer === peer && this.lock.role === 'offer') {
      this.lock = null;
      this.scan();
    }
  }
  tick() {
    if (this.done) return;
    if (this.lock && this.now() > this.lock.until) {
      if (this.lock.role === 'offer') {
        this.passed.set(this.lock.peer, this.now() + 2500);
        this.stale.set(this.lock.peer, { code: this.lock.code, until: this.now() + 20000 });
      }
      this.lock = null;
    }
    this.scan();
  }
  private scan() {
    if (this.done || this.lock) return;
    const t = this.now();
    const p = [...this.peers].sort().find((id) => this.self < id && (this.passed.get(id) ?? 0) <= t);
    if (!p) return;
    this.lock = { peer: p, code: this.code(), until: t + 6000, role: 'offer' };
    this.send(p, { t: 'offer', code: this.lock.code });
  }
  receive(peer: string, raw: unknown) {
    if (this.done || !raw || typeof raw !== 'object') return;
    const m = raw as Record<string, unknown>;
    if (m.t === 'offer' && typeof m.code === 'string' && /^[A-Z0-9]{6,12}$/.test(m.code)) {
      if (this.lock) return this.send(peer, { t: 'pass' });
      this.done = true;
      this.send(peer, { t: 'take', code: m.code });
      this.matched({ code: m.code, host: false, peer });
    } else if (m.t === 'take' && this.lock?.role === 'offer' && this.lock.peer === peer && m.code === this.lock.code) {
      this.done = true;
      this.matched({ code: this.lock.code, host: true, peer });
    } else if (m.t === 'take' && !this.lock && this.stale.get(peer)?.code === m.code && this.stale.get(peer)!.until > this.now()) {
      // The answer to an offer we had already given up on: the other side is waiting in that room, so honour it.
      this.done = true;
      this.matched({ code: m.code as string, host: true, peer });
    } else if (m.t === 'pass' && this.lock?.peer === peer) {
      this.lock = null;
      this.passed.set(peer, this.now() + 2500);
      this.scan();
    }
  }
}
