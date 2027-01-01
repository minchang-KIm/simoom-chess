import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('public/engine', { recursive: true });
for (const f of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm'])
  copyFileSync(`node_modules/stockfish/bin/${f}`, `public/engine/${f}`);
copyFileSync('node_modules/stockfish/Copying.txt', 'public/engine/COPYING.txt');
