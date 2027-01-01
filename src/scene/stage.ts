import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { World, duneHeight } from './world';
import { Fx } from './fx';
import { Sound } from './sound';
import { E, Tweens } from './tween';
import { Statue, HEIGHT, loadModels, scenery, type Kind, type Side } from './statues';
import { statueMaterial } from './materials';
import { Overlay, type Arrow } from './overlay';

export interface MoveFx {
  from: string;
  to: string;
  side: Side;
  kind: Kind;
  captured?: Kind;
  capSq?: string;
  promo?: Kind;
  rook?: [string, string];
  check?: boolean;
  mate?: boolean;
}
export type View = 'white' | 'black' | 'top' | 'side' | 'low' | 'piece' | 'orbit' | 'free';
export type Quality = 'high' | 'mid' | 'low';
export type GlyphMode = 'off' | 'top' | 'on';
export type { Arrow };
export const sqPos = (s: string) => new THREE.Vector3(s.charCodeAt(0) - 97 - 3.5, 0, 3.5 - (+s[1] - 1));
const sqOf = (p: THREE.Vector3) => {
  const f = Math.floor(p.x + 4),
    r = Math.floor(4 - p.z);
  return f >= 0 && f < 8 && r >= 0 && r < 8 ? 'abcdefgh'[f] + (r + 1) : null;
};

export class Stage {
  r: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(38, 1, 0.05, 900);
  ctl: OrbitControls;
  world: World;
  fx: Fx;
  overlay = new Overlay();
  snd = new Sound();
  tw = new Tweens();
  on = new Map<string, Statue>();
  private comp?: EffectComposer;
  private bloom?: UnrealBloomPass;
  private shakeA = 0;
  private last = 0;
  private chain: Promise<void> = Promise.resolve();
  pending = 0;
  pace = 1;
  cinematic = true;
  private cine = false;
  private saved?: { p: THREE.Vector3; t: THREE.Vector3; fov: number };
  view: View = 'white';
  private orbiting = false;
  private follow?: Statue;
  private ray?: THREE.Object3D;
  private rayT = 18;
  private rayBusy = false;
  private gen = 0;
  private fps: number[] = [];
  onSlow?: () => void;
  quality: Quality = 'high';
  private picks = new THREE.Raycaster();
  private camRun = 0;
  onView?: (v: View) => void;
  /** Fired when the graphics context is lost (driver reset, too many tabs). */
  onLost?: () => void;
  glyphs: GlyphMode = 'top';
  allowShake = true;
  private glow: { sel: string | null; hover: string | null; check: string | null } = { sel: null, hover: null, check: null };
  private ins = { l: 0, r: 0, t: 0, b: 0 };
  /** How much further back the fixed views stand so the board fits the area the panels leave free. */
  private zoom = 1;
  /** The free area is taller than wide (a phone held upright): the playing views look down more steeply. */
  private tall = false;
  private running = false;
  private tick = 0;
  mute = false;

  constructor(private el: HTMLElement) {
    this.r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFShadowMap;
    this.r.toneMapping = THREE.ACESFilmicToneMapping;
    el.append(this.r.domElement);
    this.world = new World(this.scene, this.r);
    this.fx = new Fx(this.world.time);
    this.scene.add(this.fx.group, this.overlay.group);
    const cv = this.r.domElement;
    cv.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.onLost?.();
    });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    const c = (this.ctl = new OrbitControls(this.cam, this.r.domElement));
    c.enableDamping = true;
    c.dampingFactor = 0.07;
    c.minDistance = 1.1;
    c.maxDistance = 44;
    c.maxPolarAngle = 1.62;
    c.panSpeed = 0.7;
    c.rotateSpeed = 0.7;
    c.zoomToCursor = true;
    this.cam.position.set(0, 6.4, 9.2);
    c.target.set(0, 0.2, 0.3);
    c.addEventListener('start', () => {
      this.camRun++;
      this.orbiting = false;
      this.follow = undefined;
      if (this.cine) {
        this.cine = false;
        this.saved = undefined;
      }
      c.enabled = true;
      this.view = 'free';
      this.onView?.('free');
    });
    addEventListener('resize', () => this.resize());
    new ResizeObserver(() => this.resize()).observe(el);
  }
  async load(p: (k: number) => void) {
    await loadModels(p);
    this.world.dress(scenery.obelisk, scenery.rib);
    const ray = scenery.ray,
      m = statueMaterial('w', this.world.time);
    m.userData.u.uStone.value.set('#c99a6a');
    m.userData.u.uStoneD.value.set('#7a4c30');
    ray.traverse((o: any) => {
      if (o.isMesh) {
        o.material = m;
        o.castShadow = true;
      }
    });
    ray.visible = false;
    this.ray = ray;
    this.scene.add(ray);
  }
  start() {
    this.running = true;
    this.r.setAnimationLoop((t) => this.frame(t / 1000));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.tw.flush();
      this.snd.pause(document.hidden);
    });
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.r.setPixelRatio(
      q === 'high' ? Math.min(devicePixelRatio, 2) : q === 'mid' ? Math.min(devicePixelRatio, 1.25) : Math.min(devicePixelRatio, 1) * 0.8,
    );
    const s = q === 'high' ? 4096 : q === 'mid' ? 2048 : 1024;
    this.world.sun.shadow.mapSize.set(s, s);
    this.world.sun.shadow.map?.dispose();
    (this.world.sun.shadow as any).map = null;
    this.fx.density = q === 'high' ? 1 : q === 'mid' ? 0.7 : 0.4;
    this.world.braziers.forEach((b) => (b.visible = q !== 'low'));
    this.comp?.dispose();
    this.comp = undefined;
    if (q !== 'low') {
      const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q === 'high' ? 4 : 2 });
      const c = (this.comp = new EffectComposer(this.r, rt));
      c.addPass(new RenderPass(this.scene, this.cam));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.34, 0.55, 1.0);
      c.addPass(this.bloom);
      c.addPass(new OutputPass());
      c.addPass(
        new ShaderPass({
          uniforms: { tDiffuse: { value: null }, uT: this.world.time },
          vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
          fragmentShader:
            'varying vec2 v; uniform sampler2D tDiffuse; uniform float uT; void main(){ vec4 c=texture2D(tDiffuse,v); vec2 q=v-.5; c.rgb*=1.-dot(q,q)*.72; float l=dot(c.rgb,vec3(.3,.6,.1)); c.rgb=mix(c.rgb,c.rgb*mix(vec3(.93,.98,1.07),vec3(1.05,1.,.94),smoothstep(.1,.7,l)),.8); c.rgb+=(fract(sin(dot(v*(1.+fract(uT)),vec2(12.98,78.23)))*43758.5)-.5)*.022; gl_FragColor=c; }',
        }),
      );
    }
    this.resize();
  }
  resize() {
    const w = this.el.clientWidth || 1,
      h = this.el.clientHeight || 1;
    this.r.setSize(w, h);
    this.cam.aspect = w / h;
    // Fit the board into the free area: first by widening the view a little, then by standing further back.
    const { l, r, t, b } = this.ins,
      fw = Math.max(160, w - l - r),
      fh = Math.max(160, h - t - b),
      need = Math.max(1, h / fh, (1.7 * h) / fw),
      wide = Math.min(need, fw < fh ? 1.544 : 1.16),
      before = this.zoom,
      wasTall = this.tall;
    this.cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(19)) * wide));
    this.zoom = need / wide;
    this.tall = fw < fh;
    const x = (r - l) / 2,
      y = (b - t) / 2;
    if (x || y) this.cam.setViewOffset(w, h, x, y, w, h);
    else this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix();
    this.comp?.setPixelRatio(this.r.getPixelRatio());
    this.comp?.setSize(w, h);
    if (this.running && (Math.abs(this.zoom - before) > 0.02 || wasTall !== this.tall)) this.rezoom(this.zoom / before);
  }
  /** The free area changed: keep the current fixed view, at its new distance. */
  private rezoom(ratio: number) {
    if (this.cine || this.follow || this.view === 'free' || this.view === 'piece') return;
    if (this.view === 'orbit') {
      const t = this.ctl.target;
      this.camRun++;
      this.cam.position.sub(t).multiplyScalar(ratio).add(t);
    } else this.setView(this.view);
  }

  /** Pixels covered by panels on each edge; the picture is shifted so the board stays centred in what is left. */
  inset(left: number, right: number, top = 0, bottom = 0) {
    const n = { l: Math.round(left), r: Math.round(right), t: Math.round(top), b: Math.round(bottom) },
      o = this.ins;
    if (n.l === o.l && n.r === o.r && n.t === o.t && n.b === o.b) return;
    this.ins = n;
    this.resize();
  }
  setBrightness(v: number) {
    this.world.setBrightness(v);
  }
  /** Average frames per second over the recent past (0 until measured). */
  get fpsNow() {
    return this.fps.length > 10 ? this.fps.length / this.fps.reduce((a, b) => a + b) : 0;
  }
  frame(t: number) {
    const raw = this.last ? t - this.last : 0.016,
      dt = Math.min(raw, 0.05);
    this.last = t;
    const tm = this.world.time;
    this.tw.speed = this.pace * (this.pending > 1 ? 3.5 : 1);
    this.tw.update(Math.min(raw, 0.12));
    this.world.update(dt);
    this.fx.update(dt);
    for (const s of this.live) s.update(tm.value, dt);
    this.live = this.live.filter((s) => s.root.parent);
    if (this.orbiting) {
      const o = this.cam.position.clone().sub(this.ctl.target);
      o.applyAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.09);
      this.cam.position.copy(this.ctl.target).add(o);
    }
    if (this.follow) this.ride(this.follow, dt);
    else if (!this.cine) this.ctl.update();
    const floor =
      Math.max(
        duneHeight(this.cam.position.x, this.cam.position.z),
        Math.max(Math.abs(this.cam.position.x), Math.abs(this.cam.position.z)) < 5.9 ? 0 : -9,
      ) + 0.16;
    if (this.cam.position.y < floor) this.cam.position.y = floor;
    const s = this.allowShake ? this.shakeA : 0;
    this.shakeA *= Math.exp(-dt * 7);
    const steep = this.cam.position.y - this.ctl.target.y > 0.86 * this.cam.position.distanceTo(this.ctl.target);
    const badges = this.glyphs === 'on' || (this.glyphs === 'top' && steep && !this.cine && !this.follow);
    for (const st of this.on.values()) if (st.badge) st.badge.visible = badges && st.alive && st.lift > -0.5;
    const sv = this.cam.position.clone();
    if (s > 0.001)
      this.cam.position.add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s));
    if (this.quality === 'low') {
      this.r.shadowMap.autoUpdate = false;
      this.r.shadowMap.needsUpdate = this.tick++ % 3 === 0;
    } else this.r.shadowMap.autoUpdate = true;
    if (this.mute) {
      /* headless stepping */
    } else if (this.comp) this.comp.render(dt);
    else this.r.render(this.scene, this.cam);
    this.cam.position.copy(sv);
    this.rayT -= dt;
    if (this.rayT < 0 && !this.rayBusy) {
      this.rayT = 35 + Math.random() * 35;
      void this.breach(false);
    }
    if (!document.hidden && raw < 1) {
      this.fps.push(raw);
      if (this.fps.length > 150) {
        const m = this.fps.reduce((a, b) => a + b) / this.fps.length;
        this.fps = [];
        if (m > 0.042) this.onSlow?.();
      }
    }
  }
  private live: Statue[] = [];
  shake = (a: number) => {
    this.shakeA = Math.max(this.shakeA, a);
  };
  private mk(side: Side, kind: Kind, sq: string) {
    const s = new Statue(side, kind, { tw: this.tw, fx: this.fx, snd: this.snd, time: this.world.time, shake: this.shake });
    s.pos.copy(sqPos(sq));
    s.sq = sq;
    s.setBadge(this.overlay.badge(side, kind));
    this.scene.add(s.root);
    this.live.push(s);
    return s;
  }

  /** hard sync with a board position; keeps statues that already stand right */
  async setBoard(b: Map<string, [Side, Kind]>, rise = false) {
    this.gen++;
    await this.tw.flush();
    await this.chain.catch(() => {});
    const spare: Statue[] = [];
    for (const [q, s] of [...this.on]) {
      const w = b.get(q);
      if (!w || w[0] !== s.side || w[1] !== s.kind || !s.alive) {
        this.on.delete(q);
        if (s.alive) spare.push(s);
      }
    }
    for (const [q, [c, k]] of b)
      if (!this.on.has(q)) {
        const i = spare.findIndex((s) => s.side === c && s.kind === k);
        let s: Statue;
        if (i >= 0) {
          s = spare.splice(i, 1)[0];
          s.pos.copy(sqPos(q));
          s.sq = q;
        } else {
          s = this.mk(c, k, q);
          if (rise) {
            s.lift = -2;
            const p = sqPos(q);
            void this.tw.wait(0.25 * Math.random() + Math.abs(p.x) * 0.07).then(() => s.emerge(0.8));
          }
        }
        this.on.set(q, s);
      }
    spare.forEach((s) => s.dispose());
    for (const s of this.on.values()) {
      s.face(s.home());
      s.lift = s.lift < -1 && rise ? s.lift : 0;
    }
    this.glow.check = null;
    this.applyGlow();
  }
  /** Rim light on statues: the king in check, the selected piece, the piece under the pointer. */
  private applyGlow() {
    for (const [sq, s] of this.on) {
      if (sq === this.glow.check) s.heat('#ff2208', 1.1);
      else if (sq === this.glow.sel) s.heat(s.glow, 0.55);
      else if (sq === this.glow.hover) s.heat(s.glow, 0.22);
      else s.heat(null);
    }
  }
  focus(sel: string | null, hover: string | null = this.glow.hover) {
    if (sel === this.glow.sel && hover === this.glow.hover) return;
    this.glow.sel = sel;
    this.glow.hover = hover;
    this.applyGlow();
  }
  setCheck(sq: string | null) {
    this.glow.check = sq;
    this.applyGlow();
  }
  arrows(list: Arrow[]) {
    this.overlay.setArrows(list);
  }
  /** Resolves when every queued move animation has finished. */
  idle(): Promise<void> {
    return this.chain.catch(() => {});
  }
  play(m: MoveFx): Promise<void> {
    this.pending++;
    const g = this.gen;
    const p = this.chain
      .then(() => (g === this.gen ? this.act(m) : undefined))
      .catch((e) => console.error(e))
      .finally(() => {
        this.pending--;
      });
    this.chain = p as Promise<void>;
    return this.chain;
  }

  private async act(m: MoveFx) {
    const s = this.on.get(m.from);
    if (!s) return;
    const to = sqPos(m.to),
      tw = this.tw;
    this.on.delete(m.from);
    this.glow.check = null;
    this.glow.sel = null;
    this.applyGlow();
    s.heat(null);
    if (this.pace > 20) this.tw.skipping = true;
    try {
      if (m.captured && m.capSq) {
        const v = this.on.get(m.capSq)!;
        this.on.delete(m.capSq);
        await this.duel(s, v, to, m);
      } else if (m.rook) {
        const r = this.on.get(m.rook[0])!;
        this.on.delete(m.rook[0]);
        this.on.set(m.rook[1], r);
        r.sq = m.rook[1];
        const rp = sqPos(m.rook[1]),
          side = rp.clone();
        side.z += m.side === 'w' ? 0.95 : -0.95;
        const kd = to.x - s.pos.x;
        const a = sqPos(m.rook[0]);
        await s.turnTo(to);
        await Promise.all([
          s.travel(to),
          (async () => {
            const o1 = a.clone().setZ(side.z),
              o2 = rp.clone().setZ(side.z);
            await r.turnTo(o1);
            await r.travel(o1, 0.6);
            await r.turnTo(o2);
            await r.travel(o2, 0.6);
            await r.turnTo(rp);
            await r.travel(rp, 0.6);
            await r.turn(r.home());
          })(),
        ]);
        void kd;
      } else {
        await s.turnTo(to, 0.28);
        await s.travel(to);
      }
      s.pos.copy(to);
      s.sq = m.to;
      let cur = s;
      if (m.promo) cur = await this.promote(s, m.promo, m.to);
      this.on.set(m.to, cur);
      void cur.turn(cur.home(), 0.32);
      if (!tw.skipping) await tw.wait(0.12);
      if (m.check || m.mate) {
        const k = [...this.on.values()].find((x) => x.kind === 'k' && x.side !== m.side);
        if (k) {
          this.glow.check = k.sq;
          this.applyGlow();
          this.snd.horn();
          if (m.mate) await this.fall(k);
        }
      }
    } finally {
      this.tw.skipping = false;
    }
  }

  private async duel(a: Statue, v: Statue, to: THREE.Vector3, m: MoveFx) {
    const dir = v.pos.clone().sub(a.pos).setY(0),
      dist = dir.length();
    dir.normalize();
    const reach =
      a.side + a.kind === 'wb'
        ? 1.5
        : a.kind === 'b'
          ? 1.15
          : a.kind === 'r'
            ? 0.86
            : a.kind === 'n'
              ? 0.82
              : a.side + a.kind === 'wp'
                ? 0.95
                : 0.8;
    const stop = v.pos.clone().addScaledVector(dir, -Math.min(reach, dist));
    const heavy = v.kind !== 'p' || Math.random() < 0.55;
    const cine = this.cinematic && this.pending < 2 && this.pace <= 1.5;
    if (cine) void this.duelCam(a, v, stop);
    await Promise.all([a.turnTo(v.pos, 0.3), v.turnTo(a.pos, 0.4)]);
    if (dist > reach + 0.05) await a.travel(stop, 0.9);
    await a.turnTo(v.pos, 0.12);
    const blows = this.pace > 1.5 ? 0 : heavy ? 1 : 0;
    for (let i = 0; i < blows; i++) {
      await v.brace();
      let p: Promise<void> = Promise.resolve();
      await a.strike(v, false, () => {
        p = v.parry(a.pos);
      });
      await p;
      void v.relax(0.2);
    }
    await a.strike(v, true, () => {
      v.shatter(dir, a.kind === 'k' ? 1.35 : a.kind === 'p' ? 0.85 : 1.05);
    });
    await this.tw.wait(0.16);
    await a.turnTo(to, 0.15);
    await a.travel(to, 0.85);
    if (cine) void this.release();
    void m;
  }
  private async promote(s: Statue, k: Kind, sq: string) {
    const p = s.pos.clone(),
      n = this.mk(s.side, k, sq);
    n.lift = -2;
    this.snd.gong();
    const col = s.glow;
    await this.tw.run(0.8, (t) => {
      s.lift = -1.1 * t;
      for (let i = 0; i < 3; i++) {
        const a = t * 14 + i * 2.1;
        this.fx.trail(p.clone().add(new THREE.Vector3(Math.cos(a) * 0.42, t * 1.6, Math.sin(a) * 0.42)), col, 2, 0.035);
      }
      this.fx.dust(p, 1, 0.4, 0.9, 0.22);
    });
    s.dispose();
    this.fx.shock(p, 2.2, col);
    await n.emerge(0.9);
    return n;
  }
  /** checkmate: Harun the dune ray crosses the arena and the king breaks under its wake */
  private async fall(k: Statue) {
    if (this.tw.skipping) {
      k.shatter(new THREE.Vector3(0, 0, 1));
      return;
    }
    const f = new THREE.Vector3(k.side === 'w' ? 0.3 : -0.3, 0, k.side === 'w' ? 1 : -1).normalize();
    if (this.cinematic) void this.mateCam(k);
    const b = this.breach(true, k.pos.clone());
    await this.tw.wait(2.05);
    await k.tilt(-0.16, 0.05, 0.35);
    this.on.delete(k.sq);
    k.shatter(f, 1.3);
    this.fx.shock(k.pos, 5, '#ffdca0', 1.4);
    this.shake(0.3);
    await b;
    if (this.cinematic) void this.release();
  }

  private async breach(over: boolean, at?: THREE.Vector3) {
    const o = this.ray;
    if (!o || this.rayBusy) return;
    this.rayBusy = true;
    o.visible = true;
    const an = Math.random() * 6.28,
      R = 34 + Math.random() * 14;
    const c = over ? at!.clone() : new THREE.Vector3(Math.cos(an) * R, 0, Math.sin(an) * R);
    const d = over ? new THREE.Vector3(0.94, 0, 0.34) : new THREE.Vector3(-Math.sin(an), 0, Math.cos(an));
    const L = over ? 21 : 13,
      H = over ? 6.2 : 7,
      s = over ? 3.1 : 4.6;
    o.scale.setScalar(s);
    const g = (k: number) => {
      const p = c.clone().addScaledVector(d, (k - 0.5) * 2 * L);
      const e = duneHeight(p.x, p.z);
      p.y = Math.min(e, 3) - 2.6 + Math.sin(k * Math.PI) * (H + 2.4);
      return p;
    };
    const burst = (w: THREE.Vector3) => {
      const p = w.clone().setY(duneHeight(w.x, w.z));
      for (let i = 0; i < 5; i++) this.fx.dust(p, 22, 2.2, 3 + i, 1.7, undefined, 0.5, 3);
      if (over) this.snd.sandy(1.4);
    };
    let up = false,
      dn = false;
    if (over || Math.hypot(this.cam.position.x - c.x, this.cam.position.z - c.z) < 60) this.snd.beast();
    const q = new THREE.Matrix4();
    await this.tw.run(
      over ? 4.2 : 6,
      (k) => {
        const p = g(k),
          n = g(Math.min(k + 0.012, 1.012));
        o.position.copy(p);
        q.lookAt(n, p, new THREE.Vector3(0, 1, 0));
        o.quaternion.setFromRotationMatrix(q);
        o.rotateZ(Math.sin(k * 9) * 0.13);
        o.rotateX(0);
        const e = duneHeight(p.x, p.z);
        if (!up && p.y > e - 0.5) {
          up = true;
          burst(p);
        }
        if (!dn && k > 0.6 && p.y < e + 0.6) {
          dn = true;
          burst(p);
        }
        if (k > 0.1 && k < 0.92)
          for (const w of [-1, 1])
            this.fx.dust(p.clone().add(new THREE.Vector3(w * d.z * s, 0.1, -w * d.x * s)), 1, 0.4, -0.5, 0.5, undefined, 0.3, 1.6);
        if (over && Math.abs(k - 0.5) < 0.12) this.shake(0.05);
      },
      E.lin,
      over,
    );
    o.visible = false;
    this.rayBusy = false;
  }

  // ---------- camera
  private async glide(p: THREE.Vector3, t: THREE.Vector3, d: number, keep: () => boolean, e = E.io) {
    const id = ++this.camRun,
      a = this.cam.position.clone(),
      b = this.ctl.target.clone();
    await this.tw.run(
      d,
      (k) => {
        if (this.camRun !== id || !keep()) return;
        this.cam.position.lerpVectors(a, p, k);
        const r0 = a.distanceTo(b),
          r1 = p.distanceTo(t);
        this.ctl.target.lerpVectors(b, t, k);
        const o = this.cam.position.clone().sub(this.ctl.target),
          w = r0 + (r1 - r0) * k;
        if (o.length() > 0.01) this.cam.position.copy(this.ctl.target).add(o.setLength(o.length() + (w - o.length()) * 0.6));
        this.cam.lookAt(this.ctl.target);
      },
      e,
      false,
    );
  }
  private save() {
    if (!this.saved) this.saved = { p: this.cam.position.clone(), t: this.ctl.target.clone(), fov: this.cam.fov };
    this.cine = true;
  }
  private async duelCam(a: Statue, v: Statue, stop: THREE.Vector3) {
    if (this.follow) return;
    this.save();
    const mid = stop.clone().add(v.pos).multiplyScalar(0.5),
      ax = v.pos.clone().sub(stop).setY(0).normalize();
    if (ax.lengthSq() < 0.1) ax.set(0, 0, 1);
    const sd = new THREE.Vector3(-ax.z, 0, ax.x);
    if (sd.dot(this.cam.position.clone().sub(mid)) < 0) sd.negate();
    const por = this.cam.aspect < 1 ? 1.45 : 1;
    const p = mid
      .clone()
      .addScaledVector(sd, 2.7 * por)
      .addScaledVector(ax, -1.05 * por)
      .setY(1.55 * por);
    const h = (HEIGHT[a.kind] + HEIGHT[v.kind]) * 0.26;
    await this.glide(p, mid.setY(h), 0.75, () => this.cine);
    const id = this.camRun,
      o = p.clone();
    await this.tw.run(
      4,
      (k) => {
        if (this.camRun === id && this.cine) {
          this.cam.position.copy(o).addScaledVector(ax, 0.75 * k);
          this.cam.lookAt(this.ctl.target);
        }
      },
      E.lin,
      false,
    );
  }
  private async mateCam(k: Statue) {
    this.save();
    const s = k.side === 'w' ? 1 : -1;
    await this.glide(k.pos.clone().add(new THREE.Vector3(2.9, 1.9, -s * 4.2)), k.pos.clone().setY(1.05), 1.3, () => this.cine);
  }
  private async release() {
    const s = this.saved;
    if (!s || !this.cine) return;
    this.saved = undefined;
    await this.glide(s.p, s.t, 0.85, () => this.cine && !this.saved);
    if (!this.saved) this.cine = false;
  }
  setView(v: View, focus?: string) {
    this.orbiting = false;
    this.follow = undefined;
    this.cine = false;
    this.saved = undefined;
    this.view = v;
    this.onView?.(v);
    const k = this.zoom;
    const P = (x: number, y: number, z: number, t = new THREE.Vector3(0, 0.1, 0)) =>
      void this.glide(new THREE.Vector3(x * k, y * k, z * k), t, 1.1, () => true);
    // Upright screens get a steeper look at the board: the ranks stay tall enough to tap, and the piece markers show.
    if (v === 'white') this.tall ? P(0, 9.5, 5.3, new THREE.Vector3(0, 0, 0.2)) : P(0, 7.1, 8.3, new THREE.Vector3(0, 0, 0.45));
    else if (v === 'black') this.tall ? P(0, 9.5, -5.3, new THREE.Vector3(0, 0, -0.2)) : P(0, 7.1, -8.3, new THREE.Vector3(0, 0, -0.45));
    else if (v === 'top') P(0, 12.6, 0.02);
    else if (v === 'side') P(10.4, 5.2, 0);
    else if (v === 'low') P(-6.4, 1.7, 7.2, new THREE.Vector3(0, 0.6, 0));
    else if (v === 'orbit') {
      P(7.6, 4.4, 7.6, new THREE.Vector3(0, 0.3, 0));
      setTimeout(() => {
        if (this.view === 'orbit') this.orbiting = true;
      }, 1150);
    } else if (v === 'piece') {
      const s = (focus && this.on.get(focus)) || [...this.on.values()].find((x) => x.kind === 'k' && x.side === 'w');
      if (s) {
        this.camRun++;
        this.follow = s;
      }
    }
  }
  private ride(s: Statue, dt: number) {
    if (!s.alive || !s.root.parent) {
      this.follow = undefined;
      this.setView(s.side === 'w' ? 'white' : 'black');
      return;
    }
    const h = HEIGHT[s.kind],
      p = s.at(h + 0.42 + s.lift, -1.25),
      t = s.at(h * 0.62 + s.lift, 1.6),
      k = 1 - Math.exp(-dt * 5);
    this.cam.position.lerp(p, k);
    this.ctl.target.lerp(t, k);
    this.cam.lookAt(this.ctl.target);
  }
  spotlight(sq: string) {
    const s = this.on.get(sq);
    if (!s) return;
    this.view = 'free';
    this.orbiting = this.cine = false;
    this.follow = undefined;
    const f = s.fwd(),
      h = HEIGHT[s.kind],
      sd = new THREE.Vector3(f.z, 0, -f.x);
    void this.glide(
      s.pos
        .clone()
        .addScaledVector(f, 2.3)
        .addScaledVector(sd, 1.1)
        .setY(h + 0.25),
      s.pos.clone().setY(h * 0.52),
      1.1,
      () => true,
    );
  }

  pick(cx: number, cy: number): string | null {
    const b = this.r.domElement.getBoundingClientRect();
    this.picks.setFromCamera(new THREE.Vector2(((cx - b.left) / b.width) * 2 - 1, -((cy - b.top) / b.height) * 2 + 1), this.cam);
    const ry = this.picks.ray;
    let best = Infinity,
      q: string | null = null;
    const c = new THREE.Box3(),
      h = new THREE.Vector3();
    for (const [k, s] of this.on) {
      const w = 0.25;
      c.min.set(s.pos.x - w, 0, s.pos.z - w);
      c.max.set(s.pos.x + w, HEIGHT[s.kind] * 0.92, s.pos.z + w);
      if (ry.intersectBox(c, h)) {
        const d = h.distanceTo(ry.origin);
        if (d < best) {
          best = d;
          q = k;
        }
      }
    }
    if (q) return q;
    return ry.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), h) ? sqOf(h) : null;
  }
  /** the square under the pointer, ignoring statues */
  pickFloor(cx: number, cy: number) {
    const b = this.r.domElement.getBoundingClientRect();
    this.picks.setFromCamera(new THREE.Vector2(((cx - b.left) / b.width) * 2 - 1, -((cy - b.top) / b.height) * 2 + 1), this.cam);
    const h = new THREE.Vector3();
    return this.picks.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), h) ? sqOf(h) : null;
  }
  marks(l: { sq: string; k: string; c?: string }[]) {
    this.world.setMarks(
      l.map((m) => {
        const p = sqPos(m.sq);
        return { x: p.x, z: p.z, k: m.k, c: m.c };
      }),
    );
  }

  /** Render a small picture of each statue (used for avatars and the promotion choice). Call before the first frame. */
  portraits(px = 176): Record<string, string> {
    const out: Record<string, string> = {};
    const r = this.r,
      ratio = r.getPixelRatio();
    const sc = new THREE.Scene();
    sc.background = new THREE.Color('#1b202a');
    sc.environment = this.scene.environment;
    sc.environmentIntensity = 0.9;
    const key = new THREE.DirectionalLight('#ffe2bd', 3.6);
    key.position.set(2.2, 3.4, 3);
    const rim = new THREE.DirectionalLight('#6fd8ff', 1.2);
    rim.position.set(-3, 2, -2.5);
    sc.add(key, rim, new THREE.HemisphereLight('#8aa0c8', '#3a2a20', 0.7));
    const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 30);
    const cv = document.createElement('canvas');
    cv.width = cv.height = px;
    const g = cv.getContext('2d');
    if (!g) return out;
    r.setPixelRatio(1);
    r.setSize(px, px, false);
    const exposure = r.toneMappingExposure;
    r.toneMappingExposure = 1;
    for (const side of ['w', 'b'] as Side[])
      for (const kind of ['k', 'q', 'r', 'b', 'n', 'p'] as Kind[]) {
        const s = new Statue(side, kind, { tw: this.tw, fx: this.fx, snd: this.snd, time: this.world.time, shake: () => {} });
        s.face(0);
        s.update(0, 0);
        sc.add(s.root);
        const h = HEIGHT[kind],
          a = 0.5;
        cam.position.set(Math.sin(a) * h * 2.5, h * 0.72, Math.cos(a) * h * 2.5);
        cam.lookAt(0, h * 0.5, 0);
        r.render(sc, cam);
        g.clearRect(0, 0, px, px);
        g.drawImage(r.domElement, 0, 0, px, px);
        out[side + kind] = cv.toDataURL('image/webp', 0.86);
        s.dispose();
      }
    r.toneMappingExposure = exposure;
    r.setPixelRatio(ratio);
    this.resize();
    return out;
  }
}
