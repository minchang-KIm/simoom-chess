import { Chess } from 'chess.js';
import { randomBytes, randomInt } from 'node:crypto';

/**
 * Authoritative game rooms: legality, clocks, draws, reconnects.
 * Transport-free (a player is anything with `send(obj)`), so the rules can be unit-tested.
 * Results and errors travel as codes; the client translates them.
 */
export const TCS = {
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
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const other = (c) => (c === 'w' ? 'b' : 'w');
const clean = (s) =>
  String(s ?? '')
    .replace(/[\u0000-\u001f\u007f<>&"'`]/g, '')
    .trim()
    .slice(0, 16) || 'Player';
const ACTIONS = {
  queue: 'onQueue',
  cancel: 'onCancel',
  create: 'onCreate',
  join: 'onJoin',
  resume: 'onResume',
  move: 'onMove',
  resign: 'onResign',
  draw: 'onDraw',
  nodraw: 'onNoDraw',
  rematch: 'onRematch',
  leave: 'leave',
};

export class Hub {
  constructor({ now = Date.now, grace = 90000, maxRooms = 5000 } = {}) {
    this.now = now;
    this.grace = grace;
    this.maxRooms = maxRooms;
    this.queue = new Map();
    this.rooms = new Map();
    this.tokens = new Map();
  }

  handle(p, m) {
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
    if (m.t === 'ping') return p.send({ t: 'pong', at: typeof m.at === 'number' ? m.at : 0 });
    if (Object.hasOwn(ACTIONS, m.t)) this[ACTIONS[m.t]](p, m);
  }

  // ---- lobby
  code() {
    let c;
    do c = Array.from({ length: 6 }, () => ALPH[randomInt(ALPH.length)]).join('');
    while (this.rooms.has(c));
    return c;
  }
  busy(p) {
    return p.room && !p.room.over && p.room.seats.w && p.room.seats.b;
  }
  make(tc) {
    const r = { code: this.code(), tc, seats: { w: null, b: null }, game: null, over: null, made: this.now() };
    this.rooms.set(r.code, r);
    return r;
  }
  seat(r, c, p) {
    p.token = randomBytes(18).toString('base64url');
    p.room = r;
    p.color = c;
    r.seats[c] = { p, name: p.name, token: p.token, gone: 0 };
    this.tokens.set(p.token, [r, c]);
  }
  onQueue(p, m) {
    if (this.busy(p)) return;
    if (!Object.hasOwn(TCS, m.tc)) return p.send({ t: 'error', code: 'bad-tc' });
    this.onCancel(p);
    p.name = clean(m.name);
    const waiting = this.queue.get(m.tc);
    if (!waiting || waiting === p) {
      this.queue.set(m.tc, p);
      return p.send({ t: 'wait', tc: m.tc });
    }
    if (this.rooms.size >= this.maxRooms) return p.send({ t: 'error', code: 'full' });
    this.queue.delete(m.tc);
    const r = this.make(m.tc),
      flip = randomInt(2);
    this.seat(r, flip ? 'w' : 'b', waiting);
    this.seat(r, flip ? 'b' : 'w', p);
    this.begin(r);
  }
  onCancel(p) {
    for (const [k, v] of this.queue) if (v === p) this.queue.delete(k);
    const r = p.room;
    if (r && !r.game && !r.over) {
      this.forget(r);
      p.room = null;
    }
  }
  onCreate(p, m) {
    if (this.busy(p)) return;
    if (!Object.hasOwn(TCS, m.tc)) return p.send({ t: 'error', code: 'bad-tc' });
    if (this.rooms.size >= this.maxRooms) return p.send({ t: 'error', code: 'full' });
    this.onCancel(p);
    p.name = clean(m.name);
    const r = this.make(m.tc);
    this.seat(r, m.color === 'w' || m.color === 'b' ? m.color : randomInt(2) ? 'w' : 'b', p);
    p.send({ t: 'room', code: r.code });
  }
  onJoin(p, m) {
    if (this.busy(p)) return;
    const r = this.rooms.get(
      String(m.code ?? '')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, ''),
    );
    if (!r || r.game || r.over || p.room === r) return p.send({ t: 'error', code: 'no-room' });
    this.onCancel(p);
    p.name = clean(m.name);
    this.seat(r, r.seats.w ? 'b' : 'w', p);
    this.begin(r);
  }

  // ---- game
  begin(r) {
    const base = TCS[r.tc][0] * 1000;
    r.game = new Chess();
    r.over = null;
    r.moves = [];
    r.offer = null;
    r.again = {};
    r.clock = { w: base, b: base };
    r.at = this.now();
    for (const c of 'wb') this.hello(r, c, false);
  }
  live(r) {
    const k = { ...r.clock };
    if (r.game && !r.over && r.moves.length > 1) k[r.game.turn()] = Math.max(0, k[r.game.turn()] - (this.now() - r.at));
    return k;
  }
  hello(r, c, resumed) {
    const s = r.seats[c];
    s.p?.send({
      t: 'start',
      color: c,
      tc: r.tc,
      code: r.code,
      token: s.token,
      moves: r.moves,
      clock: this.live(r),
      white: r.seats.w.name,
      black: r.seats.b.name,
      over: r.over,
      resumed,
    });
  }
  both(r, m) {
    for (const c of 'wb') r.seats[c]?.p?.send(m);
  }
  onResume(p, m) {
    const entry = this.tokens.get(String(m.token));
    if (!entry) return p.send({ t: 'gone' });
    const [r, c] = entry,
      s = r.seats[c];
    if (s.p && s.p !== p) s.p.room = null;
    s.p = p;
    s.gone = 0;
    p.room = r;
    p.color = c;
    p.token = s.token;
    p.name = s.name;
    this.hello(r, c, true);
    r.seats[other(c)]?.p?.send({ t: 'peer', on: true });
  }
  onMove(p, m) {
    const r = p.room;
    if (!r?.game || r.over) return;
    if (r.game.turn() !== p.color || typeof m.uci !== 'string' || !UCI.test(m.uci)) return this.hello(r, p.color, true);
    this.tick(r);
    if (r.over) return;
    try {
      r.game.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] });
    } catch {
      return this.hello(r, p.color, true);
    }
    const t = this.now();
    if (r.moves.length > 1) r.clock[p.color] = Math.max(0, r.clock[p.color] - (t - r.at)) + TCS[r.tc][1] * 1000;
    r.at = t;
    r.moves.push(m.uci);
    if (r.offer && r.offer !== p.color) r.offer = null;
    this.both(r, { t: 'move', uci: m.uci, n: r.moves.length, clock: r.clock });
    const g = r.game;
    if (g.isCheckmate()) this.end(r, p.color, 'checkmate');
    else if (g.isStalemate()) this.end(r, 'd', 'stalemate');
    else if (g.isInsufficientMaterial()) this.end(r, 'd', 'material');
    else if (g.isThreefoldRepetition()) this.end(r, 'd', 'repetition');
    else if (g.isDrawByFiftyMoves()) this.end(r, 'd', 'fifty');
  }
  onResign(p) {
    const r = p.room;
    if (r?.game && !r.over) this.end(r, other(p.color), 'resign');
  }
  onDraw(p) {
    const r = p.room;
    if (!r?.game || r.over) return;
    if (r.offer === other(p.color)) return this.end(r, 'd', 'agreement');
    if (r.offer === p.color) return;
    r.offer = p.color;
    r.seats[other(p.color)].p?.send({ t: 'draw' });
  }
  onNoDraw(p) {
    const r = p.room;
    if (r && r.offer === other(p.color)) {
      r.offer = null;
      r.seats[other(p.color)].p?.send({ t: 'nodraw' });
    }
  }
  onRematch(p) {
    const r = p.room;
    if (!r?.over) return;
    r.again[p.color] = true;
    if (!(r.again.w && r.again.b)) return r.seats[other(p.color)].p?.send({ t: 'rematch' });
    const { w, b } = r.seats;
    r.seats = { w: b, b: w };
    for (const c of 'wb') {
      const s = r.seats[c];
      this.tokens.set(s.token, [r, c]);
      if (s.p) s.p.color = c;
    }
    this.begin(r);
  }
  end(r, res, why) {
    r.clock = this.live(r);
    r.over = { res, why };
    r.ended = this.now();
    this.both(r, { t: 'end', res, why, clock: r.clock });
  }
  /** Flag falls and abandoned seats. */
  tick(r) {
    if (!r.game || r.over) return;
    const t = this.now(),
      c = r.game.turn();
    if (r.moves.length > 1 && t - r.at >= r.clock[c]) {
      const o = other(c),
        bare =
          r.game
            .board()
            .flat()
            .filter((x) => x && x.color === o).length === 1;
      r.clock[c] = 0;
      r.at = t;
      return this.end(r, bare ? 'd' : o, bare ? 'time-material' : 'time');
    }
    for (const s of 'wb') if (r.seats[s].gone && t - r.seats[s].gone > this.grace) return this.end(r, other(s), 'abandon');
  }
  leave(p) {
    this.onCancel(p);
    const r = p.room;
    if (r?.game && !r.over) this.end(r, other(p.color), 'left');
    if (r) {
      const s = r.seats[p.color];
      if (s) s.p = null;
      r.seats[other(p.color)]?.p?.send({ t: 'peer', on: false });
    }
    p.room = null;
  }
  /** The connection dropped without saying goodbye: keep the seat for `grace` ms. */
  drop(p) {
    this.onCancel(p);
    const r = p.room;
    if (!r) return;
    const s = r.seats[p.color];
    if (s?.p === p) {
      s.p = null;
      s.gone = this.now();
      r.seats[other(p.color)]?.p?.send({ t: 'peer', on: false });
    }
  }
  forget(r) {
    this.rooms.delete(r.code);
    for (const c of 'wb')
      if (r.seats[c]) {
        this.tokens.delete(r.seats[c].token);
        if (r.seats[c].p) r.seats[c].p.room = null;
      }
  }
  sweep() {
    const t = this.now();
    for (const r of [...this.rooms.values()]) {
      this.tick(r);
      const empty = !r.seats.w?.p && !r.seats.b?.p;
      if ((r.over && (empty || t - r.ended > 900000)) || (!r.game && t - r.made > 1800000)) this.forget(r);
    }
  }
}
