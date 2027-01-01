import test from 'node:test';
import assert from 'node:assert/strict';
import { Hub } from '../server/rooms.mjs';
const mk = () => {
  let t = 1e6;
  const hub = new Hub({ now: () => t, grace: 1000 });
  const P = () => {
    const p = {
      log: [],
      send(m) {
        p.log.push(structuredClone(m));
      },
      last: (k) => p.log.filter((m) => m.t === k).at(-1),
    };
    return p;
  };
  return { hub, P, adv: (d) => (t += d) };
};
const pair = (tc = '5+3') => {
  const x = mk(),
    a = x.P(),
    b = x.P();
  x.hub.handle(a, { t: 'queue', tc, name: 'A' });
  x.hub.handle(b, { t: 'queue', tc, name: '<b>B' });
  const w = a.color === 'w' ? a : b,
    k = w === a ? b : a;
  return { ...x, w, k, a, b, r: a.room };
};
const play = (h, w, k, l) => l.forEach((u, i) => h.handle(i % 2 ? k : w, { t: 'move', uci: u }));

test('queue pairs two players with opposite colours and cleans names', () => {
  const { w, k, b } = pair();
  assert.equal(w.last('start').color, 'w');
  assert.equal(k.last('start').color, 'b');
  assert.equal(b.name, 'bB');
  assert.equal(w.last('start').resumed, false);
});
test('illegal and out-of-turn moves are rejected', () => {
  const { hub, w, k, r } = pair();
  hub.handle(k, { t: 'move', uci: 'e7e5' });
  hub.handle(w, { t: 'move', uci: 'e2e5' });
  hub.handle(w, { t: 'move', uci: {} });
  assert.equal(r.moves.length, 0);
  hub.handle(w, { t: 'move', uci: 'e2e4' });
  assert.deepEqual(r.moves, ['e2e4']);
});
test('checkmate ends the game', () => {
  const { hub, w, k, r } = pair();
  play(hub, w, k, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  assert.deepEqual(r.over, { res: 'b', why: 'checkmate' });
});
test('clock runs from move two, adds increment, and flags', () => {
  const { hub, w, k, r, adv } = pair();
  play(hub, w, k, ['e2e4', 'e7e5']);
  adv(10000);
  hub.handle(w, { t: 'move', uci: 'g1f3' });
  assert.equal(r.clock.w, 293000);
  adv(300001);
  hub.sweep();
  assert.equal(r.over.res, 'w');
  assert.equal(r.over.why, 'time');
});
test('disconnect: resume restores the seat, absence forfeits', () => {
  const { hub, w, k, r, adv, P } = pair();
  play(hub, w, k, ['e2e4']);
  const tok = w.token;
  hub.drop(w);
  assert.equal(k.last('peer').on, false);
  const n = P();
  hub.handle(n, { t: 'resume', token: tok });
  assert.deepEqual(n.last('start').moves, ['e2e4']);
  assert.equal(n.last('start').resumed, true);
  assert.equal(n.color, 'w');
  hub.drop(n);
  adv(1500);
  hub.sweep();
  assert.equal(r.over.res, 'b');
  assert.equal(r.over.why, 'abandon');
});
test('draw by agreement, then rematch swaps colours', () => {
  const { hub, w, k, r } = pair();
  hub.handle(w, { t: 'draw' });
  assert.ok(k.last('draw'));
  hub.handle(w, { t: 'draw' });
  assert.equal(r.over, null);
  hub.handle(k, { t: 'draw' });
  assert.equal(r.over.res, 'd');
  hub.handle(w, { t: 'rematch' });
  hub.handle(k, { t: 'rematch' });
  assert.equal(w.color, 'b');
  assert.equal(r.moves.length, 0);
  hub.handle(k, { t: 'move', uci: 'd2d4' });
  assert.equal(r.moves.length, 1);
});
test('private room by code; bad code is refused', () => {
  const { hub, P } = mk();
  const a = P(),
    b = P();
  hub.handle(a, { t: 'create', tc: '3+2', color: 'b' });
  hub.handle(b, { t: 'join', code: 'NOPE' });
  assert.equal(b.last('error').code, 'no-room');
  hub.handle(b, { t: 'join', code: a.last('room').code.toLowerCase() });
  assert.equal(b.color, 'w');
});
test('prototype keys are not time controls', () => {
  const { hub, P } = mk();
  const a = P();
  hub.handle(a, { t: 'queue', tc: '__proto__' });
  hub.handle(a, { t: 'constructor' });
  hub.handle(a, 7);
  hub.handle(a, { t: 'create', tc: 'x' });
  assert.equal(a.last('error').code, 'bad-tc');
});
test('server and client agree on time controls', async () => {
  const { TCS: client } = await import('../src/net/peergame.ts');
  const { TCS: server } = await import('../server/rooms.mjs');
  assert.deepEqual(server, client);
});
test('room cap and end-of-game clock snapshot', () => {
  const { hub, P, adv } = mk();
  hub.maxRooms = 1;
  const a = P(),
    b = P(),
    c = P();
  hub.handle(a, { t: 'create', tc: '3+0' });
  hub.handle(c, { t: 'create', tc: '3+0' });
  assert.equal(c.last('error').code, 'full');
  hub.handle(b, { t: 'join', code: a.last('room').code });
  const w = a.color === 'w' ? a : b,
    k = w === a ? b : a;
  hub.handle(w, { t: 'move', uci: 'e2e4' });
  hub.handle(k, { t: 'move', uci: 'e7e5' });
  adv(5000);
  hub.handle(w, { t: 'resign' });
  assert.equal(k.last('end').why, 'resign');
  assert.equal(k.last('end').clock.w, 175000);
});
