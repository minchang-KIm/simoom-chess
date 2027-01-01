import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { Chess } from 'chess.js';
import { BOTS, choose, uci } from '../src/chess/bots.ts';
const bin = createRequire(import.meta.url).resolve('stockfish/bin/stockfish-19-lite-single.js');
test('Stockfish 19 finds a mate in one', async () => {
  const p = spawn('node', [bin]);
  const out = await new Promise((ok) => {
    let s = '';
    p.stdout.on('data', (d) => {
      s += d;
      if (/bestmove/.test(s)) ok(s);
    });
    p.stdin.write('uci\nposition fen 6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1\ngo depth 8\n');
  });
  p.kill();
  assert.match(out, /bestmove d1d8/);
});
test('bot styles always return a legal move within their margin', () => {
  for (const fen of [new Chess().fen(), 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3']) {
    const l = new Chess(fen).moves({ verbose: true });
    const r = {
      best: uci(l[0]),
      depth: 1,
      lines: l.slice(0, 5).map((m, i) => ({ move: uci(m), cp: -40 * i, mate: null, pv: [], depth: 1 })),
    };
    for (const b of BOTS)
      for (let i = 0; i < 40; i++) {
        const m = choose(fen, r, b);
        assert.ok(l.some((x) => uci(x) === m));
        if (!b.blunder) {
          const q = r.lines.find((x) => x.move === m);
          assert.ok(q && -q.cp <= b.margin);
        }
      }
  }
});
test('choose never returns an illegal move even when the engine reply is stale or empty', () => {
  const fen = new Chess().fen();
  for (const b of BOTS) {
    assert.match(choose(fen, { best: 'e7e5', lines: [], depth: 0 }, b), /^[a-h][1-8][a-h][1-8]$/);
  }
  assert.equal(choose('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', { best: '', lines: [], depth: 0 }, BOTS[7]), '');
});
