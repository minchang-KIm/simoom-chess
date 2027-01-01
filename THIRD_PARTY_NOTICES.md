# Third-party notices

SIMOOM itself is licensed under GPL-3.0-or-later (see `LICENSE`). It is distributed together with the following works.

## Shipped with the game

| Component                                                                                                                             | Use                                                    | License      |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ------------ |
| [Stockfish](https://stockfishchess.org/) 19, WebAssembly build from the [`stockfish`](https://github.com/nmrugg/stockfish.js) package | chess engine (`public/engine/`, with `COPYING.txt`)    | GPL-3.0      |
| [three.js](https://threejs.org/)                                                                                                      | 3D rendering                                           | MIT          |
| [chess.js](https://github.com/jhlywa/chess.js)                                                                                        | move generation and validation                         | BSD-2-Clause |
| [Trystero](https://github.com/dmotz/trystero) (`@trystero-p2p/core`, `@trystero-p2p/nostr`)                                           | peer-to-peer connections                               | MIT          |
| [@noble/secp256k1](https://github.com/paulmillr/noble-secp256k1)                                                                      | signatures for relay messages (dependency of Trystero) | MIT          |
| [Pretendard](https://github.com/orioncactus/pretendard)                                                                               | interface typeface                                     | SIL OFL 1.1  |
| [Hahmlet](https://github.com/hyper-type/hahmlet)                                                                                      | display typeface                                       | SIL OFL 1.1  |
| [Noto Sans Symbols 2](https://github.com/notofonts/symbols) (chess symbols U+2654 to U+265F only, subset as "Simoom Chess")           | piece symbols                                          | SIL OFL 1.1  |
| [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings)                                                           | opening names (`public/data/openings.json`)            | CC0 1.0      |

## Shipped with the desktop and mobile apps

| Component                                                  | Use             | License |
| ---------------------------------------------------------- | --------------- | ------- |
| [Electron](https://www.electronjs.org/)                    | desktop shell   | MIT     |
| [electron-updater](https://www.electron.build/auto-update) | desktop updates | MIT     |
| [Capacitor](https://capacitorjs.com/)                      | Android shell   | MIT     |

## Used by the dedicated server

| Component                              | Use              | License |
| -------------------------------------- | ---------------- | ------- |
| [ws](https://github.com/websockets/ws) | WebSocket server | MIT     |

The 3D models, textures, sounds, names and world of the game were made for this project and are covered by the project license. The accuracy and win-probability formulas in `src/chess/review.ts` follow the ones published by Lichess.

Full license texts are included in each package under `node_modules/` after `npm ci`, and in the desktop installers through their bundled license files.
