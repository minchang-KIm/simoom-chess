/** All sound is synthesised at runtime; there are no audio files. */
export class Sound {
  private c?: AudioContext;
  private out!: GainNode;
  private nb!: AudioBuffer;
  private rev!: ConvolverNode;
  private wind?: GainNode;
  private sfx!: GainNode;
  levels = { master: 0.7, sfx: 1, ambient: 0.6, muted: false };
  private get silent() {
    return this.levels.muted || this.levels.master === 0 || this.levels.sfx === 0;
  }
  unlock() {
    if (this.c) {
      if (this.c.state === 'suspended') void this.c.resume();
      return;
    }
    try {
      this.c = new AudioContext();
    } catch {
      return;
    }
    const c = this.c;
    this.out = c.createGain();
    this.out.gain.value = this.levels.muted ? 0 : this.levels.master;
    const lim = c.createDynamicsCompressor();
    this.out.connect(lim).connect(c.destination);
    this.sfx = c.createGain();
    this.sfx.gain.value = this.levels.sfx;
    this.sfx.connect(this.out);
    this.nb = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const d = this.nb.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 1.8, c.sampleRate);
    for (let k = 0; k < 2; k++) {
      const q = ir.getChannelData(k);
      for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.2);
    }
    this.rev = c.createConvolver();
    this.rev.buffer = ir;
    const rg = c.createGain();
    rg.gain.value = 0.22;
    this.rev.connect(rg).connect(this.sfx);
    const w = c.createBufferSource();
    w.buffer = this.nb;
    w.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 340;
    f.Q.value = 0.8;
    this.wind = c.createGain();
    this.wind.gain.value = this.levels.ambient * 0.075;
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.09;
    const lg = c.createGain();
    lg.gain.value = 170;
    lfo.connect(lg).connect(f.frequency);
    lfo.start();
    w.connect(f).connect(this.wind).connect(this.out);
    w.start();
  }
  set(l: Partial<Sound['levels']>) {
    Object.assign(this.levels, l);
    if (!this.c) return;
    this.out.gain.value = this.levels.muted ? 0 : this.levels.master;
    this.sfx.gain.value = this.levels.sfx;
    this.wind!.gain.value = this.levels.ambient * 0.075;
  }
  /** Stop the audio clock while the page is hidden. */
  pause(hidden: boolean) {
    if (!this.c) return;
    if (hidden) void this.c.suspend();
    else void this.c.resume();
  }
  private noise(dur: number, type: BiquadFilterType, f0: number, f1: number, g: number, Q = 1, at = 0, wet = 0.5) {
    const c = this.c;
    if (!c || this.silent) return;
    const t = c.currentTime + at,
      s = c.createBufferSource();
    s.buffer = this.nb;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.Q.value = Q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
    const a = c.createGain();
    a.gain.setValueAtTime(g, t);
    a.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f).connect(a).connect(this.sfx);
    const wg = c.createGain();
    wg.gain.value = wet;
    a.connect(wg).connect(this.rev);
    s.start(t, Math.random() * 2);
    s.stop(t + dur);
  }
  private tone(f0: number, f1: number, dur: number, g: number, type: OscillatorType = 'sine', at = 0) {
    const c = this.c;
    if (!c || this.silent) return;
    const t = c.currentTime + at,
      o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(f1, 10), t + dur);
    const a = c.createGain();
    a.gain.setValueAtTime(g, t);
    a.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(a);
    a.connect(this.sfx);
    a.connect(this.rev);
    o.start(t);
    o.stop(t + dur);
  }
  grind(d: number) {
    const c = this.c;
    if (!c || this.silent) return;
    const t = c.currentTime,
      s = c.createBufferSource();
    s.buffer = this.nb;
    s.loop = true;
    s.playbackRate.value = 0.35;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 210;
    f.Q.value = 1.4;
    const a = c.createGain();
    a.gain.setValueAtTime(0, t);
    a.gain.linearRampToValueAtTime(0.85, t + 0.12);
    a.gain.setValueAtTime(0.85, t + Math.max(d - 0.15, 0.13));
    a.gain.linearRampToValueAtTime(0, t + d);
    const l = c.createOscillator();
    l.type = 'sawtooth';
    l.frequency.value = 23;
    const lg = c.createGain();
    lg.gain.value = 0.4;
    l.connect(lg).connect(a.gain);
    l.start(t);
    l.stop(t + d);
    s.connect(f).connect(a);
    a.connect(this.sfx);
    a.connect(this.rev);
    s.start(t, Math.random());
    s.stop(t + d + 0.05);
  }
  thud(g = 1) {
    this.tone(95, 34, 0.32, 0.75 * g);
    this.noise(0.16, 'lowpass', 900, 120, 0.5 * g);
  }
  clang(g = 1) {
    for (const f of [823, 1290, 1967, 2711, 3650])
      this.tone(f * (0.97 + Math.random() * 0.06), f * 0.985, 0.5 + Math.random() * 0.4, (0.075 * g * 900) / f + 0.02, 'triangle');
    this.noise(0.06, 'highpass', 4000, 2500, 0.35 * g);
  }
  smash(g = 1) {
    this.tone(130, 26, 0.7, 0.95 * g);
    this.noise(0.5, 'lowpass', 3800, 180, 0.95 * g);
    for (let i = 0; i < 9; i++)
      this.noise(0.05 + Math.random() * 0.09, 'bandpass', 900 + Math.random() * 2600, 500, 0.32 * g, 3, 0.12 + Math.random() * 0.85);
  }
  whoosh(g = 1) {
    this.noise(0.32, 'bandpass', 380, 1900, 0.32 * g, 1.3);
  }
  bolt() {
    this.tone(1500, 210, 0.2, 0.18, 'sawtooth');
    this.noise(0.12, 'highpass', 2600, 900, 0.18);
  }
  zap() {
    this.tone(180, 720, 0.3, 0.16, 'square');
    this.noise(0.3, 'bandpass', 2800, 700, 0.3, 4);
  }
  sandy(d = 0.6) {
    this.noise(d, 'bandpass', 1500, 380, 0.42, 0.6);
  }
  rotor(d: number) {
    for (let i = 0; i < d * 15; i++) this.noise(0.055, 'lowpass', 520, 130, 0.34, 1, i / 15, 0.15);
  }
  gong() {
    for (const [f, g] of [
      [98, 0.4],
      [147, 0.22],
      [233, 0.13],
      [311, 0.07],
    ] as const)
      this.tone(f, f * 0.985, 3.2, g);
  }
  horn() {
    this.tone(73, 70, 1.7, 0.3, 'sawtooth');
    this.tone(110, 108, 1.7, 0.16, 'sawtooth', 0.06);
  }
  beast() {
    this.tone(62, 31, 2.8, 0.6, 'triangle');
    this.tone(170, 58, 2.3, 0.12, 'sawtooth', 0.2);
    this.noise(3, 'lowpass', 700, 90, 0.8);
  }
  tick() {
    this.tone(1100, 900, 0.05, 0.12, 'square');
  }
  ui() {
    this.tone(520, 640, 0.07, 0.07, 'sine');
  }
}
