import { Chess } from 'chess.js';
import type { Move } from 'chess.js';

export interface Line { move: string; cp: number; mate: number | null; pv: string[] }
export interface Result { best: string; lines: Line[]; depth: number }
interface Opts { movetime?: number; depth?: number; multi?: number; elo?: number; skill?: number }

/** Stockfish 19 (lite, single-threaded WASM) in a worker. Requests are serialised. */
export class Engine {
  private w?: Worker; private q: Promise<unknown> = Promise.resolve(); private cb?: (l: string) => void; private ready?: Promise<void>; failed = false; private url: string;
  constructor() { this.url = new URL(`${(import.meta as any).env.BASE_URL}engine/stockfish-19-lite-single.js`, document.baseURI).href; }
  private boot() { return (this.ready ??= new Promise<void>((ok, no) => { try { const w = (this.w = new Worker(this.url)); const to = setTimeout(() => { this.failed = true; no(new Error('engine timeout')); }, 25000); w.onerror = (e) => { clearTimeout(to); this.failed = true; no(new Error(e.message || 'engine failed')); }; w.onmessage = (e) => { const l = String(e.data); if (l.startsWith('uciok')) { clearTimeout(to); ok(); } this.cb?.(l); }; w.postMessage('uci'); } catch (e) { this.failed = true; no(e); } })); }
  private send(s: string) { this.w!.postMessage(s); }
  go(fen: string, o: Opts): Promise<Result> {
    const job = this.q.catch(() => {}).then(async () => {
      await this.boot(); this.send(`setoption name MultiPV value ${o.multi ?? 1}`); this.send(`setoption name Skill Level value ${o.skill ?? 20}`); this.send(`setoption name UCI_LimitStrength value ${o.elo ? 'true' : 'false'}`); if (o.elo) this.send(`setoption name UCI_Elo value ${o.elo}`);
      const lines: Line[] = []; let depth = 0;
      return new Promise<Result>((res, rej) => { const to = setTimeout(() => { this.cb = undefined; rej(new Error('search timeout')); }, 30000); this.cb = (l) => { if (l.startsWith('info') && l.includes(' pv ')) { const t = l.split(' '), g = (k: string) => t[t.indexOf(k) + 1]; const i = l.includes('multipv') ? +g('multipv') - 1 : 0; const mate = l.includes('score mate') ? +g('mate') : null; const pv = t.slice(t.indexOf('pv') + 1); depth = +g('depth'); lines[i] = { move: pv[0], mate, cp: mate !== null ? (mate > 0 ? 100000 - mate * 100 : -100000 - mate * 100) : +g('cp'), pv }; } else if (l.startsWith('bestmove')) { clearTimeout(to); this.cb = undefined; res({ best: l.split(' ')[1], lines: lines.filter(Boolean), depth }); } }; this.send(`position fen ${fen}`); this.send(o.depth ? `go depth ${o.depth}` : `go movetime ${o.movetime ?? 500}`); });
    });
    this.q = job; return job;
  }
  stop() { this.w?.postMessage('stop'); }
}

export type Style = 'even' | 'raider' | 'warden' | 'wild';
export interface Bot { id: string; name: string; title: string; side: 'w' | 'b'; piece: string; label: string; style: Style; line: string; o: Opts; blunder?: number; margin: number }
export const BOTS: Bot[] = [
  { id: 'tik', name: '틱', title: '모래쥐 길잡이', side: 'w', piece: 'p', label: '입문', style: 'wild', line: '길은 알아도 싸움은 모른다.', o: { depth: 1, multi: 6, skill: 0 }, blunder: 0.45, margin: 260 },
  { id: 'noma', name: '노마', title: '우물지기', side: 'w', piece: 'p', label: '초급', style: 'warden', line: '한 모금씩, 한 칸씩.', o: { depth: 3, multi: 5, skill: 2 }, blunder: 0.14, margin: 120 },
  { id: 'kasim', name: '카심', title: '뿔영양 약탈자', side: 'w', piece: 'n', label: 'UCI 1400', style: 'raider', line: '먼저 치는 쪽이 물을 마신다.', o: { movetime: 350, multi: 5, elo: 1400 }, margin: 90 },
  { id: 'ordan', name: '오르단', title: '걷는 성채의 주인', side: 'w', piece: 'r', label: 'UCI 1650', style: 'warden', line: '벽은 서두르지 않는다.', o: { movetime: 450, multi: 5, elo: 1650 }, margin: 55 },
  { id: 'reya', name: '레야', title: '바람술사', side: 'w', piece: 'q', label: 'UCI 1900', style: 'raider', line: '폭풍은 협상하지 않아.', o: { movetime: 550, multi: 5, elo: 1900 }, margin: 60 },
  { id: 'bes', name: '베스', title: '심등의 사제', side: 'b', piece: 'b', label: 'UCI 2200', style: 'even', line: '빛을 따라오면 끝이 보인다.', o: { movetime: 650, multi: 3, elo: 2200 }, margin: 25 },
  { id: 'iska', name: '이스카', title: '낫팔의 모체', side: 'b', piece: 'q', label: 'UCI 2600', style: 'raider', line: '무리는 굶주려 있다.', o: { movetime: 800, multi: 4, elo: 2600 }, margin: 28 },
  { id: 'oru', name: '오르', title: '심연군주', side: 'b', piece: 'k', label: '제한 없음', style: 'even', line: '너의 수는 이미 이 모래 아래 묻혀 있다.', o: { movetime: 1400 }, margin: 0 },
];
export const STYLE_KO: Record<Style, string> = { even: '균형형', raider: '맹공형', warden: '수비형', wild: '변칙형' };

/** Bend Stockfish's candidate list toward a temperament, never by more than `margin` centipawns. */
export function choose(fen: string, r: Result, b: Bot, rnd = Math.random): string {
  const c = new Chess(fen), legal = c.moves({ verbose: true }); if (b.blunder && rnd() < b.blunder) return uci(legal[Math.floor(rnd() * legal.length)]);
  if (b.style === 'even' || !b.margin || r.lines.length < 2 || rnd() < 0.3) return r.best; const top = r.lines[0].cp; if (Math.abs(top) > 90000) return r.lines[0].move; const me = c.turn(), ek = c.findPiece({ type: 'k', color: me === 'w' ? 'b' : 'w' })[0];
  let best = r.best, bs = -Infinity; for (const l of r.lines) { if (top - l.cp > b.margin) continue; const m = legal.find((x) => uci(x) === l.move); if (!m) continue; const d = (s: string) => Math.max(Math.abs(s.charCodeAt(0) - ek.charCodeAt(0)), Math.abs(+s[1] - +ek[1])); const agg = (m.captured ? 45 : 0) + (m.san.includes('+') ? 40 : 0) + (d(m.from) - d(m.to)) * 11 + (me === 'w' ? +m.to[1] - +m.from[1] : +m.from[1] - +m.to[1]) * 6; const s = l.cp - top + (b.style === 'raider' ? agg : b.style === 'warden' ? -agg * 0.6 + (m.san.startsWith('O-O') ? 60 : 0) : rnd() * 120); if (s > bs) { bs = s; best = l.move; } } return best;
}
export const uci = (m: Move) => m.from + m.to + (m.promotion ?? '');
