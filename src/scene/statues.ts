import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { statueMaterial, shardDepth, SKINS } from './materials';
import { E, Tweens } from './tween';
import type { Fx } from './fx';
import type { Sound } from './sound';

export type Side = 'w' | 'b';
export type Kind = 'p' | 'r' | 'n' | 'b' | 'q' | 'k';
const NAME: Record<Kind, string> = { p: 'pawn', r: 'rook', n: 'knight', b: 'bishop', q: 'queen', k: 'king' };
export const HEIGHT: Record<Kind, number> = { p: 1.0, r: 1.15, n: 1.15, b: 1.15, q: 1.35, k: 1.6 };
const lib = new Map<string, THREE.Group>();
export const scenery: Record<string, THREE.Group> = {};
const base = () => (import.meta as any).env.BASE_URL as string;

export async function loadModels(progress: (k: number) => void) {
  const L = new GLTFLoader(),
    names = [...(['w', 'b'] as Side[]).flatMap((s) => Object.values(NAME).map((n) => `${s}_${n}`)), 'ray', 'obelisk', 'rib'];
  let n = 0;
  await Promise.all(
    names.map(async (k) => {
      const g = (await L.loadAsync(`${base()}models/${k}.glb`)).scene;
      if (k.includes('_')) lib.set(k, g);
      else scenery[k] = g;
      progress(++n / names.length);
    }),
  );
}

interface Joint {
  n: THREE.Object3D;
  home: THREE.Vector3;
  r: THREE.Vector3;
  o: THREE.Vector3;
}
export interface Ctx {
  tw: Tweens;
  fx: Fx;
  snd: Sound;
  time: { value: number };
  shake: (a: number) => void;
}
const HP = Math.PI / 2,
  V = new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);

export class Statue {
  root = new THREE.Group();
  inner = new THREE.Group();
  j: Record<string, Joint> = {};
  mat: THREE.MeshStandardMaterial;
  private shards?: THREE.Mesh;
  private sm?: THREE.Material;
  private depth?: THREE.Material;
  yaw = 0;
  lift = 0;
  seed = Math.random() * 10;
  alive = true;
  spinUp = 1;
  sq = '';
  badge?: THREE.Sprite;
  private stride = 0;
  private strideAmp = 0;
  guard = 0;
  constructor(
    public side: Side,
    public kind: Kind,
    private x: Ctx,
  ) {
    const g = lib.get(`${side}_${NAME[kind]}`)!.clone(true);
    this.mat = statueMaterial(side, x.time);
    this.root.add(this.inner);
    this.inner.add(g);
    g.traverse((o: any) => {
      if (o.name === 'shards') return;
      if (o.isMesh) {
        o.material = this.mat;
        o.castShadow = o.receiveShadow = true;
      } else if (o.name && o.parent) this.j[o.name] = { n: o, home: o.position.clone(), r: new THREE.Vector3(), o: new THREE.Vector3() };
    });
    const s = g.getObjectByName('shards') as THREE.Mesh;
    s.visible = false;
    this.shards = s;
    this.root.userData.statue = this;
    this.face(side === 'w' ? Math.PI : 0);
  }
  get pos() {
    return this.root.position;
  }
  get glow() {
    return SKINS[this.side].glow;
  }
  face(y: number) {
    this.yaw = y;
    this.root.rotation.y = y;
  }
  home() {
    return this.side === 'w' ? Math.PI : 0;
  }
  fwd() {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }
  at(y: number, f = 0) {
    return this.pos
      .clone()
      .addScaledVector(this.fwd(), f)
      .setY(this.pos.y + y);
  }
  dispose() {
    this.mat.dispose();
    this.sm?.dispose();
    this.depth?.dispose();
    this.root.removeFromParent();
  }
  /** Attach the flat symbol badge that floats above the statue. */
  setBadge(b: THREE.Sprite) {
    this.badge = b;
    b.position.y = HEIGHT[this.kind] + 0.2;
    this.root.add(b);
  }
  heat(c: string | null, k = 1) {
    const h = this.mat.userData.u.uHeat.value as THREE.Color;
    if (c) h.set(c).multiplyScalar(k);
    else h.setRGB(0, 0, 0);
  }

  /** idle life + joint application, every frame */
  update(t: number, dt: number) {
    const s = this.seed,
      a = this.strideAmp,
      ph = this.stride,
      sin = Math.sin;
    const add: Record<string, [number, number, number]> = {};
    if (this.kind === 'b') {
      this.inner.position.y = this.lift + 0.05 + sin(t * 1.5 + s) * 0.035;
      const v = this.side === 'w' ? 13 : 1.3;
      for (const [k, d] of [
        ['rotorA', 1],
        ['rotorB', -1.25],
      ] as const) {
        const q = this.j[k];
        if (q) q.r.y += dt * v * d * this.spinUp;
      }
      add.tentA = [sin(t * 1.3 + s) * 0.09, 0, sin(t * 1.1 + s) * 0.09];
      add.tentB = [sin(t * 1.6 + s + 2) * 0.12, 0, sin(t * 1.4 + s) * 0.1];
      add.gun = [sin(t * 0.6 + s) * 0.08, sin(t * 0.43 + s) * 0.25, 0];
    } else this.inner.position.y = this.lift;
    if (this.side === 'b' && this.kind === 'n') {
      add.tail1 = [sin(t * 0.8 + s) * 0.05, sin(t * 0.5 + s) * 0.09, 0];
      add.tail2 = [sin(t * 0.8 + s + 1) * 0.08, 0, sin(t * 0.6 + s) * 0.06];
      add.tail3 = [sin(t * 0.8 + s + 2) * 0.12, 0, 0];
      add.armL = [0, sin(t * 0.9 + s) * 0.07, 0];
      add.armR = [0, -sin(t * 0.8 + s) * 0.07, 0];
    } else if (this.kind !== 'b' && this.kind !== 'r') {
      add.head = [sin(t * 0.5 + s) * 0.025, sin(t * 0.31 + s * 3) * 0.14, 0];
      add.armR = [sin(t * 0.7 + s) * 0.018, 0, 0];
      add.armL = [sin(t * 0.63 + s) * 0.018, 0, 0];
    }
    if (a > 0) {
      const p = sin(ph) * a,
        q = -p;
      if (this.j.legsA) {
        const c = Math.cos(ph) * a;
        add.legsA = [0, p * 0.32, 0];
        add.legsB = [0, q * 0.32, 0];
        this.j.legsA.o.y = Math.max(c, 0) * 0.09;
        this.j.legsB.o.y = Math.max(-c, 0) * 0.09;
      } else {
        add.legFL = [p, 0, 0];
        add.legBR = [p, 0, 0];
        add.legFR = [q, 0, 0];
        add.legBL = [q, 0, 0];
      }
      if (this.kind === 'r') this.inner.position.y += Math.abs(sin(ph)) * 0.035 * a;
    }
    for (const k in this.j) {
      const q = this.j[k],
        e = add[k];
      q.n.rotation.set(q.r.x + (e?.[0] ?? 0), q.r.y + (e?.[1] ?? 0), q.r.z + (e?.[2] ?? 0));
      q.n.position.copy(q.home).add(q.o);
    }
  }
  /** tween a joint to rotation (and optional offset) */
  pose(k: string, r: [number, number, number], d: number, e = E.io, o?: [number, number, number]) {
    const q = this.j[k];
    if (!q) return Promise.resolve();
    const a = q.r.clone(),
      b = new THREE.Vector3(...r),
      oa = q.o.clone(),
      ob = new THREE.Vector3(...(o ?? [0, 0, 0]));
    return this.x.tw.run(
      d,
      (t) => {
        q.r.lerpVectors(a, b, t);
        q.o.lerpVectors(oa, ob, t);
      },
      e,
    );
  }
  tilt(x: number, z: number, d: number, e = E.io) {
    const a = this.inner.rotation.x,
      b = this.inner.rotation.z;
    return this.x.tw.run(
      d,
      (t) => {
        this.inner.rotation.x = a + (x - a) * t;
        this.inner.rotation.z = b + (z - b) * t;
      },
      e,
    );
  }
  relax(d = 0.4) {
    const l: Promise<void>[] = [this.tilt(0, 0, d)];
    for (const k in this.j) if (!k.startsWith('rotor')) l.push(this.pose(k, [0, 0, 0], d));
    return Promise.all(l);
  }
  turn(y: number, d = 0.35) {
    let k = y - this.yaw;
    k = Math.atan2(Math.sin(k), Math.cos(k));
    if (Math.abs(k) < 0.02) return Promise.resolve();
    const a = this.yaw,
      heavy = 'pqk'.includes(this.kind);
    if (heavy) this.x.snd.grind(d);
    return this.x.tw.run(d * (0.5 + Math.abs(k) / 3), (t) => {
      this.face(a + k * t);
      if (heavy && Math.random() < 0.3) this.x.fx.dust(this.pos, 1, 0.3, 0.15, 0.12);
    });
  }
  turnTo(p: THREE.Vector3, d?: number) {
    return this.turn(Math.atan2(p.x - this.pos.x, p.z - this.pos.z), d);
  }

  /** travel in this unit's own manner */
  async travel(to: THREE.Vector3, slow = 1) {
    const { tw, fx, snd } = this.x,
      from = this.pos.clone(),
      dist = from.distanceTo(to);
    if (dist < 0.02) return;
    const P = this.pos,
      move = (k: number) => {
        P.x = from.x + (to.x - from.x) * k;
        P.z = from.z + (to.z - from.z) * k;
      };
    if (this.kind === 'r') {
      const d = (0.45 + dist * 0.3) * slow,
        steps = Math.max(2, Math.round(dist * 2));
      let last = 0;
      await tw.run(
        d,
        (k) => {
          move(k);
          this.strideAmp = Math.min(1, k * 8, (1 - k) * 8) * 0.55;
          this.stride = k * steps * Math.PI;
          const n = Math.floor(k * steps);
          if (n > last) {
            last = n;
            snd.thud(0.5);
            fx.dust(P, 5, 0.4, 0.25, 0.16);
            this.x.shake(0.012);
          }
        },
        E.io,
      );
      this.strideAmp = 0;
      if (this.j.legsA) this.j.legsA.o.y = this.j.legsB.o.y = 0;
    } else if (this.kind === 'b') {
      const d = (0.6 + dist * 0.16) * slow,
        h = 0.45 + Math.min(dist, 5) * 0.09;
      if (this.side === 'w') snd.rotor(d);
      else snd.zap();
      this.spinUp = 1.8;
      await tw.run(
        d,
        (k) => {
          move(k);
          const b = Math.sin(k * Math.PI);
          this.lift = b * h;
          this.inner.rotation.x = Math.sin(k * Math.PI * 2) * 0.32;
          this.inner.rotation.z = Math.sin(k * Math.PI) * 0.12;
          if (Math.random() < 0.6) {
            if (this.side === 'w') fx.dust(P, 1, 0.45, 0.2, 0.16, undefined, 0.2);
            else fx.trail(this.at(0.55 + this.lift), this.glow, 2, 0.02);
          }
        },
        E.heavy,
      );
      this.lift = 0;
      this.spinUp = 1;
      this.inner.rotation.set(0, 0, 0);
    } else if (this.kind === 'n' && this.side === 'w') {
      const d = (0.55 + dist * 0.13) * slow;
      await Promise.all([this.tilt(-0.32, 0, 0.18, E.out), this.pose('legFL', [-0.9, 0, 0], 0.18), this.pose('legFR', [-0.7, 0, 0], 0.18)]);
      snd.whoosh();
      fx.dust(P, 12, 0.3, 0.6, 0.2);
      await tw.run(
        d,
        (k) => {
          move(k);
          this.lift = 4 * k * (1 - k) * (0.95 + dist * 0.12);
          this.inner.rotation.x = -0.32 + 0.6 * k;
          const g = Math.sin(k * Math.PI);
          this.j.legFL.r.x = -0.9 * g - 0.2;
          this.j.legFR.r.x = -0.7 * g - 0.2;
          this.j.legBL.r.x = 0.95 * g;
          this.j.legBR.r.x = 0.8 * g;
        },
        E.lin,
      );
      this.lift = 0;
      snd.thud();
      this.x.shake(0.035);
      fx.dust(P, 20, 0.35, 0.5, 0.24);
      fx.shock(P, 0.8);
      await this.relax(0.22);
    } else if (this.kind === 'n') {
      snd.sandy(0.5);
      fx.dust(P, 26, 0.4, 0.8, 0.26);
      await tw.run(
        0.36 * slow,
        (k) => {
          this.lift = -1.25 * k;
          this.inner.rotation.x = 0.5 * k;
          this.inner.position.y = this.lift;
        },
        E.in2,
      );
      const d = (0.32 + dist * 0.12) * slow;
      await tw.run(d, (k) => {
        move(k);
        fx.dust(P, 2, 0.16, 0.7, 0.2);
        this.x.shake(0.006);
      });
      snd.smash(0.5);
      fx.dust(P, 34, 0.42, 1.5, 0.28);
      fx.shock(P, 1.1);
      this.x.shake(0.05);
      await tw.run(
        0.34 * slow,
        (k) => {
          this.lift = -1.25 * (1 - k);
          this.inner.rotation.x = -0.35 * (1 - k);
        },
        E.back,
      );
      this.lift = 0;
      this.inner.rotation.x = 0;
    } else {
      const w = this.kind === 'k' ? 1.25 : this.kind === 'q' ? 0.75 : 1,
        d = (0.5 + dist * 0.26) * w * slow;
      snd.grind(d);
      void this.tilt(-0.05, 0, 0.12);
      let acc = 0;
      await tw.run(
        d,
        (k) => {
          move(k);
          this.inner.rotation.x = 0.055 * Math.cos(k * Math.PI);
          this.inner.position.x = Math.sin(k * d * 70) * 0.003;
          acc += 1;
          if (acc % 2 === 0) {
            V.copy(P).addScaledVector(this.fwd(), -0.25);
            fx.dust(V, 1, 0.2, 0.22, 0.16);
          }
        },
        E.heavy,
      );
      this.inner.position.x = 0;
      snd.thud(0.55);
      fx.dust(P, 7, 0.36, 0.2, 0.16);
      this.x.shake(0.012);
      void this.tilt(0, 0, 0.18);
    }
  }

  /** raise a defence against a blow from p */
  async brace() {
    const d = 0.24;
    this.guard = 1;
    const l = [this.tilt(-0.06, 0, d)];
    if (this.kind === 'b') {
      l.push(
        this.x.tw.run(d, (k) => {
          this.lift = 0.12 * k;
        }),
        this.pose('gun', [-0.3, 0, 0], d),
      );
    } else if (this.kind === 'r')
      l.push(
        this.pose('ram', [0, 0, 0], d, E.out, [0, 0, -0.12]),
        this.pose('armL', [-0.4, -0.5, 0], d),
        this.pose('armR', [-0.4, 0.5, 0], d),
      );
    else if (this.kind === 'n' && this.side === 'b') l.push(this.pose('armL', [-0.7, -0.6, 0], d), this.pose('armR', [-0.7, 0.6, 0], d));
    else if (this.kind === 'n') l.push(this.pose('head', [0.55, 0, 0], d), this.pose('armR', [0, 0.35, 0], d));
    else l.push(this.pose('armL', [-0.5, -0.65, 0], d, E.out, [0, 0.06, 0.05]), this.pose('armR', [-0.35, 0.75, 0], d, E.out));
    await Promise.all(l);
  }
  /** the blow lands but is turned aside */
  async parry(from: THREE.Vector3) {
    const { fx, snd, tw } = this.x,
      d = this.pos.clone().sub(from).setY(0).normalize(),
      p = this.pos.clone();
    fx.sparks(this.at(HEIGHT[this.kind] * 0.5, 0.24), d.clone().negate(), 34, '#ffc070');
    snd.clang();
    this.x.shake(0.045);
    this.mat.userData.u.uFlash.value = 1;
    await tw.run(
      0.3,
      (k) => {
        const b = Math.sin(k * Math.PI) * (1 - k * 0.5);
        this.pos.set(p.x + d.x * 0.13 * b, 0, p.z + d.z * 0.13 * b);
        this.inner.rotation.x = -0.2 * b;
        this.mat.userData.u.uFlash.value = 1 - k;
      },
      E.out,
    );
    this.pos.copy(p);
  }

  /** play an attack; `hit` fires at the moment of contact */
  async strike(target: Statue, final: boolean, hit: () => void) {
    const { tw, fx, snd } = this.x,
      A = Promise.all.bind(Promise),
      T = target,
      to = T.pos.clone().sub(this.pos).setY(0).normalize(),
      p0 = this.pos.clone();
    const lunge = (d: number, k: number, e = E.in) => {
      const a = this.pos.clone();
      return tw.run(d, (t) => this.pos.set(a.x + to.x * k * t, 0, a.z + to.z * k * t), e);
    };
    const back = (d = 0.25) => {
      const a = this.pos.clone();
      return tw.run(d, (t) => this.pos.lerpVectors(a, p0, t), E.out);
    };
    const s = this.side + this.kind;
    let once = false;
    const H = () => {
      if (!once) {
        once = true;
        hit();
      }
    };
    if (s === 'wp') {
      await A([
        this.pose('armR', [1.25, 0, 0], 0.26, E.out, [0, -0.02, -0.26]),
        this.tilt(-0.1, 0, 0.26),
        this.pose('armL', [-0.2, 0.5, 0], 0.2),
      ]);
      snd.whoosh();
      await A([this.pose('armR', [1.42, 0.12, 0], 0.11, E.in, [0, 0, 0.3]), this.tilt(0.14, 0, 0.11), lunge(0.11, 0.16)]);
      H();
      await tw.wait(0.09);
      await A([back(), this.relax(0.25)]);
    } else if (s === 'bp') {
      await A([this.pose('armR', [-1.5, 0, -0.3], 0.3, E.out), this.tilt(-0.16, 0, 0.3)]);
      snd.whoosh();
      await A([this.pose('armR', [1.25, 0.2, 0.1], 0.13, E.in), this.tilt(0.2, 0, 0.13), lunge(0.13, 0.14)]);
      H();
      await tw.wait(0.1);
      await A([back(), this.relax(0.28)]);
    } else if (s === 'wq') {
      await A([
        this.pose('armR', [-0.6, -1.1, 0], 0.22, E.out),
        this.pose('armL', [-0.6, 1.1, 0], 0.22, E.out),
        tw.run(
          0.22,
          (k) => {
            this.lift = 0.2 * k;
          },
          E.out,
        ),
      ]);
      snd.whoosh(1.4);
      const y = this.yaw;
      await A([
        tw.run(
          0.36,
          (k) => {
            this.face(y + k * Math.PI * 2);
            if (k > 0.72) H();
            fx.trail(this.at(0.85, 0.42), '#ffb668', 2, 0.02);
            fx.dust(this.pos, 1, 0.4, 0.5, 0.18);
          },
          E.in2,
        ),
        this.pose('armR', [0.5, 0.5, 0], 0.36),
        this.pose('armL', [0.5, -0.5, 0], 0.36),
        lunge(0.36, 0.2),
      ]);
      this.face(y);
      H();
      await A([
        back(),
        tw.run(
          0.22,
          (k) => {
            this.lift = 0.2 * (1 - k);
          },
          E.in,
        ),
        this.relax(0.28),
      ]);
      this.lift = 0;
      snd.thud(0.5);
    } else if (s === 'bq') {
      await A([
        this.pose('armR', [-1.1, -0.9, 0.2], 0.3, E.out),
        this.pose('armL', [-1.1, 0.9, -0.2], 0.3, E.out),
        this.tilt(-0.2, 0, 0.3),
      ]);
      snd.whoosh(1.2);
      await A([
        this.pose('armR', [0.75, 0.75, 0], 0.13, E.in),
        this.pose('armL', [0.75, -0.75, 0], 0.13, E.in),
        this.tilt(0.24, 0, 0.13),
        lunge(0.13, 0.24),
      ]);
      H();
      fx.sparks(T.at(0.6), to, 12, this.glow, 2);
      await tw.wait(0.12);
      await A([back(), this.relax(0.32)]);
    } else if (this.kind === 'k') {
      snd.grind(0.4);
      await A([this.pose('armR', [-1.9, 0, 0.25], 0.46, E.out), this.tilt(-0.17, 0, 0.46), this.pose('armL', [-0.4, 0, 0], 0.4)]);
      fx.trail(this.at(1.7), this.glow, 14, 0.035);
      await tw.wait(0.09);
      snd.whoosh(1.5);
      await A([this.pose('armR', [1.15, 0.25, 0], 0.15, E.in), this.tilt(0.2, 0, 0.15), lunge(0.15, 0.13)]);
      H();
      fx.shock(T.pos, 1.7, this.glow);
      this.x.shake(0.1);
      await tw.wait(0.2);
      await A([back(0.35), this.relax(0.45)]);
    } else if (s === 'wr') {
      await A([this.pose('ram', [0, 0, 0], 0.32, E.out, [0, 0, -0.2]), this.tilt(-0.13, 0, 0.32)]);
      snd.whoosh();
      await A([this.pose('ram', [0, 0, 0], 0.08, E.in, [0, 0.03, 0.2]), this.tilt(0.12, 0, 0.09), lunge(0.09, 0.12)]);
      H();
      snd.thud(1.2);
      fx.shock(this.pos, 1, '#ffcf94');
      await tw.wait(0.1);
      await A([back(), this.relax(0.32)]);
    } else if (s === 'br') {
      await A([this.pose('armL', [-0.95, 0.5, 0], 0.3, E.out), this.pose('armR', [-0.95, -0.5, 0], 0.3, E.out), this.tilt(-0.24, 0, 0.3)]);
      snd.whoosh();
      await A([
        this.pose('armL', [0.35, -0.55, 0], 0.13, E.in),
        this.pose('armR', [0.35, 0.55, 0], 0.13, E.in),
        this.tilt(0.2, 0, 0.13),
        lunge(0.13, 0.17),
      ]);
      H();
      snd.thud();
      await tw.wait(0.12);
      await A([back(), this.relax(0.32)]);
    } else if (s === 'wn') {
      await A([
        this.tilt(-0.62, 0, 0.3, E.out),
        this.pose('legFL', [-1.1, 0, 0], 0.26),
        this.pose('legFR', [-0.6, 0, 0], 0.26),
        this.pose('head', [0.25, 0, 0], 0.3),
        tw.run(0.3, (k) => {
          this.lift = 0.13 * k;
        }),
      ]);
      snd.whoosh();
      await A([
        this.tilt(0.2, 0, 0.14, E.in),
        this.pose('legFL', [-0.2, 0, 0], 0.14, E.in),
        this.pose('legFR', [-0.1, 0, 0], 0.14, E.in),
        this.pose('head', [0.75, 0, 0], 0.14, E.in),
        this.pose('armR', [0.12, 0, 0], 0.14, E.in, [0, 0, 0.18]),
        lunge(0.14, 0.22),
        tw.run(0.14, (k) => {
          this.lift = 0.13 * (1 - k);
        }),
      ]);
      this.lift = 0;
      H();
      snd.thud();
      fx.dust(this.pos, 12, 0.3, 0.4);
      await tw.wait(0.08);
      await A([back(), this.relax(0.3)]);
    } else if (s === 'bn') {
      await A([
        this.pose('tail1', [-0.35, 0, 0], 0.3, E.out),
        this.pose('tail2', [-0.3, 0, 0], 0.3, E.out),
        this.pose('tail3', [-0.4, 0, 0], 0.3, E.out),
        this.pose('armL', [-0.4, 0.4, 0], 0.25),
        this.pose('armR', [-0.4, -0.4, 0], 0.25),
      ]);
      snd.whoosh(1.2);
      await A([
        this.pose('tail1', [0.5, 0, 0], 0.12, E.in),
        this.pose('tail2', [0.62, 0, 0], 0.12, E.in),
        this.pose('tail3', [-0.35, 0, 0], 0.12, E.in),
        this.tilt(0.1, 0, 0.12),
        lunge(0.12, 0.2),
      ]);
      H();
      fx.sparks(T.at(0.7), to, 20, this.glow, 2.4);
      snd.zap();
      await tw.wait(0.12);
      await A([back(), this.relax(0.36)]);
    } else if (s === 'wb') {
      await A([
        tw.run(0.3, (k) => {
          this.lift = 0.38 * k;
        }),
        this.tilt(0.3, 0, 0.3),
        this.pose('gun', [0.25, 0, 0], 0.2),
      ]);
      const n = final ? 5 : 3;
      for (let i = 0; i < n; i++) {
        snd.bolt();
        const a = this.at(0.42 + this.lift, 0.34),
          b = T.at(0.25 + Math.random() * 0.45);
        const p = new THREE.Vector3();
        fx.flash(a, '#ffb050', 5);
        const kick = tw.run(
          0.09,
          (k) => {
            p.lerpVectors(a, b, k);
            fx.trail(p, '#ffae48', 5, 0.03);
            this.inner.rotation.x = 0.3 - 0.09 * (1 - k);
          },
          E.lin,
        );
        await kick;
        if (i === n - 1) H();
        else fx.sparks(b, to, 9, '#ffb050', 2);
      }
      await A([
        tw.run(0.3, (k) => {
          this.lift = 0.38 * (1 - k);
        }),
        this.relax(0.3),
      ]);
      this.lift = 0;
    } else {
      snd.zap();
      await A([
        tw.run(
          0.32,
          (k) => {
            this.lift = 0.42 * k;
          },
          E.out,
        ),
        this.tilt(-0.25, 0, 0.3),
        this.pose('tentA', [0.7, 0, 0], 0.3),
        this.pose('tentB', [0.9, 0, 0], 0.3),
      ]);
      this.spinUp = 7;
      await tw.run(0.2, () => {
        fx.trail(this.at(0.62 + this.lift, 0.1), this.glow, 6, 0.028);
      });
      const a = this.at(0.62 + this.lift, 0.12),
        b = T.at(0.55),
        p = new THREE.Vector3();
      await A([
        tw.run(
          0.16,
          (k) => {
            for (let i = 0; i < 9; i++) {
              const u = Math.min(1, k * 1.05) * (i / 8);
              p.lerpVectors(a, b, u);
              p.x += (Math.random() - 0.5) * 0.16 * Math.sin(u * 3.14);
              p.y += (Math.random() - 0.5) * 0.16 * Math.sin(u * 3.14);
              fx.trail(p, this.glow, 1, 0.034);
            }
            fx.flash(b, this.glow, 8);
          },
          E.lin,
        ),
        this.tilt(0.34, 0, 0.14),
      ]);
      H();
      snd.zap();
      await tw.wait(0.12);
      this.spinUp = 1;
      await A([
        tw.run(0.34, (k) => {
          this.lift = 0.42 * (1 - k);
        }),
        this.relax(0.34),
      ]);
      this.lift = 0;
    }
  }

  /** break into pre-cut solid fragments; resolves once they have come to rest, then they sink away on their own */
  shatter(dir: THREE.Vector3, power = 1) {
    if (!this.alive) return;
    this.alive = false;
    if (this.badge) this.badge.visible = false;
    const { fx, snd, tw } = this.x;
    this.sm = statueMaterial(this.side, this.x.time, true);
    this.depth = shardDepth(this.sm);
    const u = this.sm.userData.u;
    u.uDir.value.copy(dir.clone().applyAxisAngle(UP, -this.yaw));
    u.uPower.value = power;
    u.uHeat.value.set(this.glow).multiplyScalar(0.5);
    const s = this.shards!;
    s.material = this.sm;
    s.customDepthMaterial = this.depth;
    s.castShadow = s.receiveShadow = true;
    s.frustumCulled = false;
    for (const k in this.j) if (this.j[k].n.parent === s.parent) this.j[k].n.visible = false;
    s.visible = true;
    this.inner.rotation.set(0, 0, 0);
    this.inner.position.set(0, this.kind === 'b' ? this.inner.position.y : 0, 0);
    const col = this.side === 'w' ? new THREE.Color('#dcc6a2') : new THREE.Color('#5a5558');
    const h = HEIGHT[this.kind];
    for (const y of [0.15, 0.45, 0.8]) fx.dust(this.at(y * h), 15, 0.3, 0.8, 0.32, col, 0.5, 1.8);
    fx.sparks(this.at(h * 0.55), dir, 46, this.glow, 3.6);
    snd.smash(this.kind === 'p' ? 0.8 : 1);
    this.x.shake(this.kind === 'p' ? 0.07 : 0.12);
    void tw
      .run(
        2.4,
        (_k, dt) => {
          u.uBurst.value += dt;
          u.uHeat.value.multiplyScalar(Math.exp(-dt * 2.2));
          u.uDead.value = Math.min(1, u.uBurst.value * 0.7);
        },
        E.lin,
        false,
      )
      .then(() =>
        tw.run(
          2.2,
          (k) => {
            u.uBurst.value += 0.01;
            u.uSink.value = k * 0.5;
          },
          E.in2,
          false,
        ),
      )
      .then(() => this.dispose());
  }
  /** rise out of the floor (promotion, new game) */
  async emerge(d = 0.7) {
    const h = HEIGHT[this.kind] + 0.1;
    this.x.snd.grind(d);
    await this.x.tw.run(
      d,
      (k) => {
        this.lift = -h * (1 - k);
        if (Math.random() < 0.6) this.x.fx.dust(this.pos, 1, 0.38, 0.4, 0.2);
      },
      E.out2,
    );
    this.lift = 0;
  }
}
export const quarter = HP;
