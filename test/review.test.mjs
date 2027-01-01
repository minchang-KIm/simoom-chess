import test from 'node:test';
import assert from 'node:assert/strict';
import { winPct, accuracy, classify, isSacrifice, review, fmtEv, terminalEv } from '../src/chess/review.ts';
import { parsePgn } from '../src/chess/pgn.ts';

test('win probability and accuracy curves', () => {
  assert.equal(winPct({ cp: 0, mate: null }), 50);
  assert.ok(Math.abs(winPct({ cp: 100, mate: null }) - 59.1) < 0.2);
  assert.equal(winPct({ cp: 0, mate: 3 }), 100);
  assert.equal(winPct({ cp: 0, mate: -2 }), 0);
  assert.equal(accuracy(60, 60), 100);
  assert.ok(accuracy(60, 50) < 70 && accuracy(60, 50) > 60);
  assert.ok(accuracy(90, 10) < 5);
  assert.equal(fmtEv({ cp: 35, mate: null }), '+0.3');
  assert.equal(fmtEv({ cp: -1240, mate: null }), '-12');
  assert.equal(fmtEv({ cp: -100000, mate: -4 }), '-M4');
});
test('classification thresholds', () => {
  const f = { before: 60, after: 60, isBest: false, book: false, sacrifice: false, onlyMove: false, recapture: false };
  assert.equal(classify({ ...f, isBest: true }), 'best');
  assert.equal(classify({ ...f, book: true }), 'book');
  assert.equal(classify({ ...f, after: 58.5 }), 'excellent');
  assert.equal(classify({ ...f, after: 56 }), 'good');
  assert.equal(classify({ ...f, after: 52 }), 'inaccuracy');
  assert.equal(classify({ ...f, after: 45 }), 'mistake');
  assert.equal(classify({ ...f, after: 20 }), 'blunder');
  assert.equal(classify({ ...f, isBest: true, sacrifice: true }), 'brilliant');
  assert.equal(classify({ ...f, isBest: true, onlyMove: true }), 'great');
  assert.equal(classify({ ...f, isBest: true, onlyMove: true, recapture: true }), 'best');
});
test('sacrifice detection', () => {
  assert.equal(
    isSacrifice('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 'h5f7'),
    false,
    'mate is not a sacrifice: the king cannot recapture a defended queen',
  );
  assert.equal(
    isSacrifice('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', 'd8h4'),
    true,
    'queen dropped onto an attacked square',
  );
  assert.equal(isSacrifice('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', 'b8c6'), false);
});
test('review grades a whole game with a stub engine and respects cancel', async () => {
  const t = parsePgn('1. f3 e5 2. g4 Qh4#');
  const scores = [20, -60, -60, -900, null];
  let i = 0;
  const seen = [];
  const analyse = async (fen, depth) => {
    const cp = scores[i++];
    seen.push(fen);
    const stm = fen.split(' ')[1] === 'w' ? 1 : -1;
    return {
      depth,
      lines: [
        { move: i === 4 ? 'd8h4' : 'a2a3', cp: stm * cp, mate: null, pv: [] },
        { move: 'h2h3', cp: stm * cp - 300, mate: null, pv: [] },
      ],
    };
  };
  const prog = [];
  const sum = await review(
    t,
    analyse,
    10,
    () => false,
    (d, n) => prog.push([d, n]),
    () => false,
  );
  const ml = t.mainline();
  assert.equal(seen.length, 4, 'mate position is not sent to the engine');
  assert.deepEqual(prog.at(-1), [5, 5]);
  assert.equal(ml[0].cls, 'inaccuracy');
  assert.equal(ml[2].cls, 'blunder');
  assert.ok(['best', 'great', 'brilliant'].includes(ml[3].cls));
  assert.equal(ml[3].ev.mate, 0);
  assert.ok(sum.acc.b > sum.acc.w);
  assert.equal(sum.counts.w.blunder, 1);
  assert.equal(terminalEv(ml[3].fen).cp, -100000);
  assert.equal(
    await review(
      parsePgn('1. e4 e5'),
      analyse,
      10,
      () => false,
      () => {},
      () => true,
    ),
    null,
  );
});
