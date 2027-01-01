import type { GoOpts, Line, Result } from './bots.ts';

const CANCELLED: Result = { best: '', lines: [], depth: 0, cancelled: true };

/** Stockfish 19 (lite, single-threaded WASM) in a worker. Searches run one at a time; `cancel` drops the queue. */
export class Engine {
  failed = false;
  private w?: Worker;
  private ready?: Promise<void>;
  private tail: Promise<unknown> = Promise.resolve();
  private listen?: (line: string) => void;
  private epoch = 0;
  private searching = false;
  private opts: Record<string, string> = {};

  private boot(): Promise<void> {
    return (this.ready ??= new Promise<void>((ok, no) => {
      const fail = (e: unknown) => {
        this.failed = true;
        no(e instanceof Error ? e : new Error(String(e)));
      };
      try {
        const url = new URL(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`, document.baseURI).href;
        const w = (this.w = new Worker(url));
        const timer = setTimeout(() => fail(new Error('engine timeout')), 30000);
        w.onerror = (e) => {
          clearTimeout(timer);
          fail(new Error(e.message || 'engine failed to load'));
        };
        w.onmessage = (e) => {
          const line = String(e.data);
          if (line.startsWith('uciok')) {
            clearTimeout(timer);
            w.postMessage('setoption name Hash value 32');
            ok();
          }
          this.listen?.(line);
        };
        w.postMessage('uci');
      } catch (e) {
        fail(e);
      }
    }));
  }
  private set(name: string, value: string | number | boolean) {
    const v = String(value);
    if (this.opts[name] === v) return;
    this.opts[name] = v;
    this.w!.postMessage(`setoption name ${name} value ${v}`);
  }

  go(fen: string, o: GoOpts = {}): Promise<Result> {
    const epoch = this.epoch;
    const job = this.tail
      .catch(() => {})
      .then(async (): Promise<Result> => {
        if (epoch !== this.epoch) return CANCELLED;
        await this.boot();
        this.set('MultiPV', o.multi ?? 1);
        this.set('Skill Level', o.skill ?? 20);
        this.set('UCI_LimitStrength', !!o.elo);
        if (o.elo) this.set('UCI_Elo', o.elo);
        const lines: Line[] = [];
        let depth = 0;
        return new Promise<Result>((res, rej) => {
          const timer = o.movetime
            ? setTimeout(() => {
                this.listen = undefined;
                this.searching = false;
                rej(new Error('search timeout'));
              }, o.movetime + 20000)
            : 0;
          this.searching = true;
          this.listen = (l) => {
            if (l.startsWith('info') && l.includes(' pv ')) {
              const t = l.split(' '),
                at = (k: string) => t[t.indexOf(k) + 1];
              const i = t.includes('multipv') ? +at('multipv') - 1 : 0;
              const mate = t[t.indexOf('score') + 1] === 'mate' ? +at('mate') : null;
              const d = +at('depth');
              if (t.includes('upperbound') || t.includes('lowerbound')) return;
              lines[i] = {
                move: t[t.indexOf('pv') + 1],
                mate,
                cp: mate !== null ? (mate > 0 ? 100000 - mate * 100 : -100000 - mate * 100) : +at('cp'),
                pv: t.slice(t.indexOf('pv') + 1),
                depth: d,
              };
              if (i === 0) depth = d;
              if (o.onInfo && epoch === this.epoch && lines.filter(Boolean).length >= Math.min(o.multi ?? 1, lines.length))
                o.onInfo(lines.filter(Boolean), depth);
            } else if (l.startsWith('bestmove')) {
              clearTimeout(timer);
              this.listen = undefined;
              this.searching = false;
              const best = l.split(' ')[1];
              res(epoch !== this.epoch ? CANCELLED : { best: best === '(none)' ? '' : best, lines: lines.filter(Boolean), depth });
            }
          };
          this.w!.postMessage(`position fen ${fen}`);
          this.w!.postMessage(o.depth ? `go depth ${o.depth}` : `go movetime ${o.movetime ?? 500}`);
        });
      });
    this.tail = job;
    return job;
  }
  /** Stop the running search and drop every queued one; their promises resolve as cancelled. */
  cancel() {
    this.epoch++;
    if (this.searching) this.w?.postMessage('stop');
  }
  dispose() {
    this.cancel();
    this.w?.terminate();
    this.w = undefined;
    this.ready = undefined;
  }
}
