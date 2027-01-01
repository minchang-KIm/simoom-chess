import test from 'node:test';
import assert from 'node:assert/strict';
import { PeerGame, Matcher, genCode, normCode, cleanName, ABANDON_MS } from '../src/net/peergame.ts';

/** Two peers wired back to back with a shared fake clock and optional one-way latency. */
function table({ tc = '5+3', color = 'w', lag = 0 } = {}) {
  let t = 1e9;
  const q = [];
  const ev = { h: [], g: [] };
  const x = { up: true, dropped: 0 };
  const log = (k) => new Proxy({}, { get: (_o, name) => (a) => ev[k].push([name, a]) });
  const h = new PeerGame({
    host: true,
    name: 'Host',
    tc,
    color,
    now: () => t,
    rnd: () => 0.1,
    on: log('h'),
    send: (m) => (x.up ? q.push({ at: t + lag, to: 'g', m: structuredClone(m) }) : x.dropped++),
  });
  const g = new PeerGame({
    host: false,
    name: '<i>Guest',
    tc,
    now: () => t,
    on: log('g'),
    send: (m) => (x.up ? q.push({ at: t + lag, to: 'h', m: structuredClone(m) }) : x.dropped++),
  });
  const pump = () => {
    for (let n = 0; n < 50 && q.some((e) => e.at <= t); n++) {
      const i = q.findIndex((e) => e.at <= t);
      const e = q.splice(i, 1)[0];
      (e.to === 'h' ? h : g).receive(e.m);
    }
  };
  const adv = (ms) => {
    t += ms;
    pump();
    h.tick();
    g.tick();
    pump();
  };
  const last = (k, name) => ev[k].filter((e) => e[0] === name).at(-1)?.[1];
  h.connected();
  g.connected();
  pump();
  for (let i = 0; i < 3 && lag; i++) {
    t += lag;
    pump();
  }
  return { h, g, adv, pump, last, ev, x, q, inject: (to, m) => (to === 'h' ? h : g).receive(m), now: () => t };
}
const play = (T, list) =>
  list.forEach((u, i) => {
    assert.equal((i % 2 ? T.g : T.h).move(u), true, u);
    T.adv(0);
  });

test('handshake assigns colours, cleans names and starts both sides', () => {
  const T = table();
  assert.equal(T.h.me, 'w');
  assert.equal(T.g.me, 'b');
  assert.equal(T.last('g', 'start').color, 'b');
  assert.deepEqual(T.last('h', 'start').names, { w: 'Host', b: 'iGuest' });
  assert.equal(cleanName('  <b>x</b>  '), 'bx/b');
  assert.equal(cleanName(''), 'Player');
  assert.match(genCode(), /^[A-Z0-9]{6}$/);
  assert.equal(normCode(' ab-c1 '), 'ABC1');
});
test('moves are mirrored, illegal and out-of-turn moves are refused', () => {
  const T = table();
  assert.equal(T.g.move('e7e5'), false);
  assert.equal(T.h.move('e2e5'), false);
  play(T, ['e2e4', 'e7e5']);
  T.inject('h', { t: 'move', g: 1, n: 3, uci: 'e5e4', used: 0 });
  T.inject('h', { t: 'move', g: 1, n: 9, uci: 'a7a6', used: 0 });
  T.inject('h', { t: 'move', g: 1, n: 3, uci: {}, used: 0 });
  T.inject('h', null);
  T.inject('h', { t: 'move', g: 7, n: 3, uci: 'a7a6' });
  assert.deepEqual(T.h.moves, ['e2e4', 'e7e5']);
  assert.deepEqual(T.g.moves, T.h.moves);
  assert.equal(T.last('g', 'move').uci, 'e2e4');
});
test('checkmate ends the game on both sides without a message', () => {
  const T = table();
  play(T, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  assert.deepEqual(
    [T.h.over, T.g.over],
    [
      { res: 'b', why: 'checkmate' },
      { res: 'b', why: 'checkmate' },
    ],
  );
});
test('clocks: free first moves, increment, agreement through the ack', () => {
  const T = table({ lag: 80 });
  play(T, ['e2e4']);
  T.adv(80);
  T.g.move('e7e5');
  T.adv(80);
  T.adv(10000);
  T.h.move('g1f3');
  T.adv(80);
  T.adv(80);
  assert.equal(T.h.clock.w, 293000);
  assert.equal(T.g.clock.w, 293000);
  assert.equal(T.h.clock.b, 300000);
});
test('a peer that under-reports its thinking time is charged what was measured', () => {
  const T = table();
  play(T, ['e2e4', 'e7e5']);
  T.adv(30000);
  T.inject('g', { t: 'move', g: 1, n: 3, uci: 'g1f3', used: 100 });
  assert.equal(T.g.clock.w, 300000 - 28000 + 3000);
});
test('flag fall: the loser concedes, and a stalled opponent can be flagged', () => {
  let T = table({ tc: '1+0' });
  play(T, ['e2e4', 'e7e5']);
  T.adv(60001);
  assert.equal(T.h.over.why, 'time');
  assert.equal(T.h.over.res, 'b');
  assert.deepEqual(T.g.over, T.h.over);
  T = table({ tc: '1+0' });
  play(T, ['e2e4', 'e7e5']);
  T.x.up = false;
  T.adv(61000);
  assert.equal(T.g.over, null, 'waits out the grace period');
  T.adv(2000);
  assert.equal(T.g.over.res, 'b');
  T = table({ tc: '1+0' });
  play(T, ['e2e4', 'e7e5']);
  T.adv(5000);
  T.inject('h', { t: 'flag', g: 1, side: 'w' });
  assert.equal(T.h.over, null, 'a false flag claim is ignored');
});
test('resign, draw by agreement, declined draw, rematch with swapped colours', () => {
  let T = table();
  play(T, ['e2e4']);
  T.g.resign();
  T.adv(0);
  assert.deepEqual(T.h.over, { res: 'w', why: 'resign' });
  T = table();
  T.h.draw();
  T.adv(0);
  assert.ok(T.ev.g.some((e) => e[0] === 'draw'));
  T.g.declineDraw();
  T.adv(0);
  assert.ok(T.ev.h.some((e) => e[0] === 'nodraw'));
  T.h.draw();
  T.adv(0);
  T.g.draw();
  T.adv(0);
  assert.deepEqual(T.h.over, { res: 'd', why: 'agreement' });
  assert.deepEqual(T.g.over, T.h.over);
  T.g.rematch();
  T.adv(0);
  assert.equal(T.h.g, 1);
  T.h.rematch();
  T.adv(0);
  assert.equal(T.h.g, 2);
  assert.equal(T.h.me, 'b');
  assert.equal(T.g.me, 'w');
  assert.equal(T.g.over, null);
  assert.equal(T.g.move('e2e4'), true);
});
test('reconnect: state is restored, and a move made while offline is delivered', () => {
  const T = table();
  play(T, ['e2e4', 'e7e5']);
  T.x.up = false;
  T.h.disconnected();
  T.g.disconnected();
  assert.equal(T.h.move('g1f3'), true);
  T.x.up = true;
  T.h.connected();
  T.g.connected();
  T.pump();
  assert.deepEqual(T.g.moves, ['e2e4', 'e7e5', 'g1f3']);
  assert.equal(T.last('g', 'start').resumed, true);
  T.x.up = false;
  T.h.disconnected();
  T.g.disconnected();
  assert.equal(T.g.move('b8c6'), true);
  T.x.up = true;
  T.h.connected();
  T.g.connected();
  T.pump();
  T.pump();
  assert.deepEqual(T.h.moves, ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
  assert.deepEqual(T.g.moves, T.h.moves);
});
test('reload: a restored snapshot rejoins the same game', () => {
  const T = table();
  play(T, ['e2e4', 'e7e5']);
  const saved = JSON.parse(JSON.stringify(T.g.snapshot()));
  const sent = [];
  const g2 = new PeerGame({ host: false, name: 'x', tc: '5+3', now: T.now, on: {}, send: (m) => sent.push(m) });
  g2.restore(saved);
  assert.deepEqual(g2.moves, ['e2e4', 'e7e5']);
  assert.equal(g2.me, 'b');
  g2.connected();
  T.h.receive(sent[0]);
  const start = T.q.filter((e) => e.m.t === 'start').at(-1).m;
  g2.receive(start);
  assert.equal(g2.g, 1);
  assert.deepEqual(g2.moves, T.h.moves);
});
test('abandonment and leaving', () => {
  let T = table();
  play(T, ['e2e4', 'e7e5']);
  T.g.disconnected();
  T.adv(ABANDON_MS - 100);
  assert.equal(T.g.over, null);
  T.adv(1000);
  assert.deepEqual(T.g.over, { res: 'b', why: 'abandon' });
  T = table();
  play(T, ['e2e4']);
  T.h.leave();
  T.adv(0);
  assert.deepEqual(T.g.over, { res: 'b', why: 'left' });
});
test('a hostile start message is rejected', () => {
  const T = table();
  const before = T.g.snapshot();
  for (const bad of [
    { moves: ['e2e5'] },
    { moves: 'x' },
    { tc: '__proto__' },
    { you: 'x' },
    { clock: { w: 9e12, b: 1 } },
    { g: 0 },
    { moves: Array(2000).fill('e2e4') },
  ])
    T.inject('g', { t: 'start', g: 1, tc: '5+3', you: 'b', name: 'n', moves: [], clock: { w: 1, b: 1 }, over: null, ...bad });
  assert.deepEqual(T.g.snapshot().moves, before.moves);
  assert.equal(T.g.tc, '5+3');
  for (let i = 0; i < 100; i++) T.inject('g', { t: 'draw', g: 1 });
  assert.ok(T.ev.g.filter((e) => e[0] === 'draw').length <= 40);
});
test('matcher pairs peers and survives a three-way race', () => {
  let t = 0;
  const box = {};
  const out = {};
  const mk = (id) => {
    out[id] = null;
    box[id] = new Matcher(
      id,
      (p, m) => queue.push([id, p, m]),
      (m) => (out[id] = m),
      () => t,
      () => 'CODE' + id.toUpperCase() + 'XX',
    );
  };
  const queue = [];
  const flush = () => {
    while (queue.length) {
      const [from, to, m] = queue.shift();
      box[to]?.receive(from, m);
    }
  };
  ['a', 'b', 'c'].forEach(mk);
  for (const x of 'abc') for (const y of 'abc') if (x !== y) box[x].join(y);
  flush();
  const done = Object.entries(out).filter(([, v]) => v);
  assert.equal(done.length, 2);
  const [p, q] = done;
  assert.equal(p[1].code, q[1].code);
  assert.notEqual(p[1].host, q[1].host);
  assert.equal(p[1].peer, q[0]);
  const lone = Object.keys(out).find((k) => !out[k]);
  mk('d');
  box[lone].join('d');
  box.d.join(lone);
  for (const k of Object.keys(out))
    if (out[k] && k !== 'd') {
      box[lone].leave(k);
    }
  t += 7000;
  box[lone].tick();
  box.d.tick();
  flush();
  assert.ok(out[lone] && out.d, 'a late take is still honoured');
  assert.equal(out[lone].code, out.d.code);
  assert.equal(out[lone].host, true);
  box.a.receive('z', { t: 'offer', code: 'bad code!' });
  box.a.receive('z', 5);
});
