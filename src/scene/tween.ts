export type Ease = (t: number) => number;
export const E = {
  lin: (t: number) => t,
  io: (t: number) => t * t * (3 - 2 * t),
  in: (t: number) => t * t * t,
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  in2: (t: number) => t * t,
  out2: (t: number) => 1 - (1 - t) * (1 - t),
  back: (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2),
  heavy: (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2),
};
interface Tw {
  t: number;
  d: number;
  f: (k: number, dt: number) => void;
  e: Ease;
  r: () => void;
  scaled: boolean;
}
/** One clock for all choreography, so it can be sped up or skipped as a whole. */
export class Tweens {
  private l: Tw[] = [];
  speed = 1;
  skipping = false;
  run(d: number, f: (k: number, dt: number) => void, e: Ease = E.io, scaled = true): Promise<void> {
    if (this.skipping && scaled) {
      f(1, 0);
      return Promise.resolve();
    }
    return new Promise((r) => this.l.push({ t: 0, d: Math.max(d, 1e-4), f, e, r, scaled }));
  }
  wait(d: number) {
    return this.run(d, () => {});
  }
  update(dt: number) {
    const cur = this.l;
    this.l = [];
    for (const w of cur) {
      const q = w.scaled ? dt * this.speed : dt;
      w.t += q;
      const k = Math.min(w.t / w.d, 1);
      w.f(w.e(k), q);
      if (k < 1) this.l.push(w);
      else w.r();
    }
  }
  /** finish everything now */
  async flush() {
    this.skipping = true;
    for (let i = 0; i < 60; i++) {
      const c = this.l.filter((w) => w.scaled);
      this.l = this.l.filter((w) => !w.scaled);
      for (const w of c) {
        w.f(1, 0);
        w.r();
      }
      await Promise.resolve();
      await Promise.resolve();
    }
    this.skipping = false;
  }
}
