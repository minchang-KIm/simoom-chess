import test from 'node:test';
import assert from 'node:assert/strict';
import { Tree, boardOf } from '../src/chess/tree.ts';
import { toPgn, parsePgn, PgnError } from '../src/chess/pgn.ts';

test('tree: main line, variations, dedupe, cut and promote', () => {
  const t = new Tree();
  const e4 = t.add(t.root, 'e4'),
    e5 = t.add(e4, 'e7e5'),
    nf3 = t.add(e5, { from: 'g1', to: 'f3' });
  assert.equal(t.add(t.root, 'e2e4'), e4);
  assert.equal(t.add(t.root, 'e5'), null);
  const d4 = t.add(t.root, 'd4');
  t.add(d4, 'd5');
  assert.deepEqual(
    t.mainline().map((n) => n.mv.san),
    ['e4', 'e5', 'Nf3'],
  );
  assert.equal(t.isMain(nf3), true);
  assert.equal(t.isMain(d4), false);
  t.promote(d4);
  assert.deepEqual(
    t.mainline().map((n) => n.mv.san),
    ['d4', 'd5'],
  );
  const size = t.size;
  t.cut(e4);
  assert.equal(t.size, size - 3);
  assert.equal(t.root.children.length, 1);
  assert.deepEqual(boardOf(t.root.fen).get('e1'), ['w', 'k']);
  assert.equal(nf3.ply, 3);
});
test('pgn: round trip with variations, comments, NAGs, clocks and evals', () => {
  const t = new Tree();
  t.headers = { White: 'A "quoted"', Black: 'B', Result: '1-0' };
  const e4 = t.add(t.root, 'e4');
  e4.clk = 299000;
  e4.ev = { cp: 31, mate: null, depth: 12 };
  const e5 = t.add(e4, 'e5');
  e5.comment = 'solid';
  e5.nags = [1];
  const c5 = t.add(e4, 'c5');
  t.add(c5, 'Nf3');
  const qh5 = t.add(e5, 'Qh5');
  qh5.nags = [4];
  qh5.ev = { cp: -100000, mate: -3, depth: 9 };
  const text = toPgn(t);
  assert.match(text, /\[White "A \\"quoted\\""\]/);
  assert.ok(
    text
      .replace(/\s+/g, ' ')
      .includes('1. e4 {[%eval 0.31] [%clk 0:04:59]} 1... e5 $1 {solid} (1... c5 2. Nf3) 2. Qh5 $4 {[%eval #-3]} 1-0'),
  );
  const u = parsePgn(text);
  assert.equal(toPgn(u), text);
  assert.equal(u.headers.White, 'A "quoted"');
  assert.equal(u.root.children[0].clk, 299000);
});
test('pgn: chess.com and lichess exports, bare moves, FEN, errors', () => {
  const cc = `[Event "Live Chess"]\n[White "a"]\n[Black "b"]\n[Result "0-1"]\n[TimeControl "600"]\n\n1. e4 {[%clk 0:09:58.9]} 1... e5 {[%clk 0:09:57.5]} 2. Bc4 {[%clk 0:09:50]} 2... Nc6?! 3. Qh5?? Nf6 0-1\n\n[Event "second"]\n\n1. d4 *`;
  const t = parsePgn(cc);
  const ml = t.mainline();
  assert.equal(ml.length, 6);
  assert.equal(ml[0].clk, 598900);
  assert.deepEqual(ml[3].nags, [6]);
  assert.deepEqual(ml[4].nags, [4]);
  assert.equal(t.headers.Result, '0-1');
  const li = parsePgn('1. e4 { [%eval 0.17] [%clk 0:05:00] } 1... c5 { B20 Sicilian } (1... e5 2. Nf3 (2. f4 exf4) 2... Nc6) 2. Nf3 *');
  assert.equal(parsePgn('1. e4 e5 2. Nf3 Nf6 3. Bc4 Bc5 4. 0-0 0-0').mainline()[7].mv.san, 'O-O');
  assert.equal(li.mainline().length, 3);
  assert.equal(li.root.children[0].ev.cp, 17);
  assert.equal(li.root.children[0].children.length, 2);
  assert.equal(li.root.children[0].children[0].comment, 'B20 Sicilian');
  assert.equal(parsePgn('e4 e5 Nf3 Nc6 Bb5').mainline().length, 5);
  assert.equal(parsePgn('8/8/8/8/8/5k2/8/4K2R w K - 0 1').root.fen, '8/8/8/8/8/5k2/8/4K2R w K - 0 1');
  assert.equal(parsePgn('[FEN "4k3/8/8/8/8/8/8/4K2R w K - 0 1"]\n[SetUp "1"]\n\n1. O-O Kd7 *').mainline()[0].mv.san, 'O-O');
  assert.throws(
    () => parsePgn('1. e4 e5 2. Ke3'),
    (e) => e instanceof PgnError && e.code === 'illegal' && e.san === 'Ke3' && e.moveNo === 2,
  );
  assert.throws(
    () => parsePgn('   '),
    (e) => e.code === 'empty',
  );
  assert.equal(parsePgn('1. e4 (1. Zz9 bad) e5').mainline().length, 2);
});
