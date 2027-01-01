// Builds public/data/openings.json from a checkout of https://github.com/lichess-org/chess-openings (CC0).
// usage: node scripts/build-openings.mjs /path/to/chess-openings
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Chess } from 'chess.js';

const dir = process.argv[2];
if (!dir) {
  console.error('usage: node scripts/build-openings.mjs <chess-openings checkout>');
  process.exit(1);
}
const out = {};
let n = 0,
  bad = 0;
for (const f of 'abcde') {
  for (const row of readFileSync(`${dir}/${f}.tsv`, 'utf8').split('\n').slice(1)) {
    const [eco, name, pgn] = row.split('\t');
    if (!pgn) continue;
    const c = new Chess();
    try {
      c.loadPgn(pgn);
    } catch {
      bad++;
      continue;
    }
    out[c.fen().split(' ').slice(0, 3).join(' ')] = `${eco} ${name}`;
    n++;
  }
}
mkdirSync('public/data', { recursive: true });
writeFileSync('public/data/openings.json', JSON.stringify(out));
console.log(`${n} openings, ${Object.keys(out).length} positions, ${bad} skipped`);
