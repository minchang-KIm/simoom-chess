import { Chess } from 'chess.js';
import { randomBytes, randomInt } from 'node:crypto';

/** Authoritative game rooms: legality, clocks, draws, reconnects. Transport-agnostic, so it can be unit-tested. */
export const TCS = { '1+0': [60, 0], '3+2': [180, 2], '5+3': [300, 3], '10+5': [600, 5], '15+10': [900, 10] };
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', other = (c) => (c === 'w' ? 'b' : 'w');
const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16) || '이름 없는 여행자';

const ACTIONS = { queue: 'onQueue', cancel: 'onCancel', create: 'onCreate', join: 'onJoin', resume: 'onResume', move: 'onMove', resign: 'onResign', draw: 'onDraw', nodraw: 'onNoDraw', rematch: 'onRematch', leave: 'leave' };

export class Hub {
  constructor({ now = Date.now, grace = 45000 } = {}) { this.now = now; this.grace = grace; this.queue = new Map(); this.rooms = new Map(); this.tokens = new Map(); }
  code() { let c; do c = Array.from({ length: 6 }, () => ALPH[randomInt(ALPH.length)]).join(''); while (this.rooms.has(c)); return c; }
  /** p = { send(obj) } */
  handle(p, m) {
    if (!m || typeof m.t !== 'string') return; const f = Object.hasOwn(ACTIONS, m.t) && ACTIONS[m.t];
    if (m.t === 'ping') return p.send({ t: 'pong', at: m.at }); if (f) this[f](p, m);
  }
  busy(p) { return p.room && !p.room.over && p.room.seats.w && p.room.seats.b; }
  onQueue(p, m) { if (this.busy(p)) return; if (!Object.hasOwn(TCS, m.tc)) return p.send({ t: 'error', msg: '지원하지 않는 시간 설정입니다.' }); this.onCancel(p); p.name = clean(m.name); const q = this.queue.get(m.tc); if (q && q !== p) { this.queue.delete(m.tc); const r = this.make(m.tc); const flip = randomInt(2); this.seat(r, flip ? 'w' : 'b', q); this.seat(r, flip ? 'b' : 'w', p); this.begin(r); } else { this.queue.set(m.tc, p); p.send({ t: 'wait', tc: m.tc }); } }
  onCancel(p) { for (const [k, v] of this.queue) if (v === p) this.queue.delete(k); if (p.room && !p.room.game && !p.room.over) { this.rooms.delete(p.room.code); p.room = null; } }
  make(tc) { const r = { code: this.code(), tc, seats: { w: null, b: null }, game: null, over: null, made: this.now() }; this.rooms.set(r.code, r); return r; }
  seat(r, c, p) { p.token = randomBytes(18).toString('base64url'); p.room = r; p.color = c; r.seats[c] = { p, name: p.name, token: p.token, gone: 0 }; this.tokens.set(p.token, [r, c]); }
  onCreate(p, m) { if (this.busy(p)) return; if (!Object.hasOwn(TCS, m.tc)) return; this.onCancel(p); p.name = clean(m.name); const r = this.make(m.tc); this.seat(r, m.color === 'w' || m.color === 'b' ? m.color : randomInt(2) ? 'w' : 'b', p); p.send({ t: 'room', code: r.code }); }
  onJoin(p, m) { if (this.busy(p)) return; const r = this.rooms.get(String(m.code ?? '').toUpperCase().trim()); if (!r || r.game || r.over || p.room === r) return p.send({ t: 'error', msg: '방을 찾을 수 없습니다. 코드를 확인해 주십시오.' }); this.onCancel(p); p.name = clean(m.name); this.seat(r, r.seats.w ? 'b' : 'w', p); this.begin(r); }
  begin(r) { r.game = new Chess(); r.over = null; r.moves = []; r.offer = null; r.again = {}; const s = TCS[r.tc][0] * 1000; r.clock = { w: s, b: s }; r.at = this.now(); for (const c of 'wb') this.hello(r, c); }
  live(r) { const k = { ...r.clock }; if (r.game && !r.over && r.moves.length > 1) k[r.game.turn()] = Math.max(0, k[r.game.turn()] - (this.now() - r.at)); return k; }
  hello(r, c) { const s = r.seats[c]; s.p?.send({ t: 'start', color: c, tc: r.tc, code: r.code, token: s.token, moves: r.moves, clock: this.live(r), white: r.seats.w.name, black: r.seats.b.name, over: r.over }); }
  both(r, m) { for (const c of 'wb') r.seats[c]?.p?.send(m); }
  onResume(p, m) { const e = this.tokens.get(String(m.token)); if (!e) return p.send({ t: 'gone' }); const [r, c] = e, s = r.seats[c]; if (s.p && s.p !== p) { s.p.room = null; } s.p = p; s.gone = 0; p.room = r; p.color = c; p.token = s.token; p.name = s.name; this.hello(r, c); r.seats[other(c)]?.p?.send({ t: 'peer', on: true }); }
  onMove(p, m) {
    const r = p.room; if (!r?.game || r.over || r.game.turn() !== p.color || typeof m.uci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m.uci)) return p.room?.game && !r.over && this.hello(r, p.color); this.tick(r); if (r.over) return;
    try { r.game.move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] }); } catch { return this.hello(r, p.color); }
    const t = this.now(); if (r.moves.length > 1) r.clock[p.color] = Math.max(0, r.clock[p.color] - (t - r.at)) + TCS[r.tc][1] * 1000; r.at = t; r.moves.push(m.uci); if (r.offer && r.offer !== p.color) r.offer = null; this.both(r, { t: 'move', uci: m.uci, n: r.moves.length, clock: r.clock });
    const g = r.game; if (g.isCheckmate()) this.end(r, p.color, '체크메이트'); else if (g.isStalemate()) this.end(r, 'd', '스테일메이트'); else if (g.isInsufficientMaterial()) this.end(r, 'd', '기물 부족'); else if (g.isThreefoldRepetition()) this.end(r, 'd', '3회 동형 반복'); else if (g.isDrawByFiftyMoves()) this.end(r, 'd', '50수 규칙');
  }
  onResign(p) { const r = p.room; if (r?.game && !r.over) this.end(r, other(p.color), '기권'); }
  onDraw(p) { const r = p.room; if (!r?.game || r.over) return; if (r.offer === other(p.color)) return this.end(r, 'd', '합의'); if (r.offer === p.color) return; r.offer = p.color; r.seats[other(p.color)].p?.send({ t: 'draw' }); }
  onNoDraw(p) { const r = p.room; if (r && r.offer === other(p.color)) { r.offer = null; r.seats[other(p.color)].p?.send({ t: 'nodraw' }); } }
  onRematch(p) { const r = p.room; if (!r?.over) return; r.again[p.color] = true; if (r.again.w && r.again.b) { const { w, b } = r.seats; r.seats = { w: b, b: w }; for (const c of 'wb') { const s = r.seats[c]; this.tokens.set(s.token, [r, c]); if (s.p) s.p.color = c; } this.begin(r); } else r.seats[other(p.color)].p?.send({ t: 'rematch' }); }
  end(r, res, why) { r.over = { res, why }; r.clock = { ...r.clock }; r.ended = this.now(); this.both(r, { t: 'end', res, why, clock: r.clock }); }
  /** flag falls and abandoned seats */
  tick(r) { if (!r.game || r.over) return; const t = this.now(), c = r.game.turn(); if (r.moves.length > 1 && t - r.at >= r.clock[c]) { r.clock[c] = 0; const o = other(c), left = r.game.board().flat().filter((x) => x && x.color === o); return this.end(r, left.length === 1 ? 'd' : o, left.length === 1 ? '시간 초과, 기물 부족' : '시간 초과'); } for (const s of 'wb') if (r.seats[s].gone && t - r.seats[s].gone > this.grace) return this.end(r, other(s), '연결 끊김'); }
  leave(p) { this.onCancel(p); const r = p.room; if (r?.game && !r.over) this.end(r, other(p.color), '퇴장'); if (r) { const s = r.seats[p.color]; if (s) s.p = null; r.seats[other(p.color)]?.p?.send({ t: 'peer', on: false }); } p.room = null; }
  drop(p) { this.onCancel(p); const r = p.room; if (!r) return; const s = r.seats[p.color]; if (s?.p === p) { s.p = null; s.gone = this.now(); r.seats[other(p.color)]?.p?.send({ t: 'peer', on: false }); } }
  sweep() { const t = this.now(); for (const r of [...this.rooms.values()]) { this.tick(r); const dead = !r.seats.w?.p && !r.seats.b?.p; if ((r.over && (dead || t - r.ended > 900000)) || (!r.game && t - r.made > 1800000)) { this.rooms.delete(r.code); for (const c of 'wb') if (r.seats[c]) { this.tokens.delete(r.seats[c].token); if (r.seats[c].p) r.seats[c].p.room = null; } } } }
}
