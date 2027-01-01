import * as THREE from 'three';
import type { Kind, Side } from './statues';

export interface Arrow {
  from: string;
  to: string;
  color: string;
  alpha?: number;
  width?: number;
}

const at = (s: string) => new THREE.Vector2(s.charCodeAt(0) - 97 - 3.5, 3.5 - (+s[1] - 1));
const GLYPH: Record<Kind, string> = { k: '\u265A', q: '\u265B', r: '\u265C', b: '\u265D', n: '\u265E', p: '\u265F' };

/** Flat things drawn over the board: move arrows and the standard-symbol badges above each statue. */
export class Overlay {
  group = new THREE.Group();
  private pool: THREE.Mesh[] = [];
  private tex = new Map<string, THREE.CanvasTexture>();

  /** Build an arrow as a ribbon through `pts` on the board plane; knights get an L-shaped path. */
  private static ribbon(pts: THREE.Vector2[], w: number): THREE.BufferGeometry {
    const pos: number[] = [],
      y = 0.028,
      headLen = Math.max(0.3, w * 2.3),
      headW = w * 2.7;
    const quad = (a: THREE.Vector2, b: THREE.Vector2, c: THREE.Vector2, d: THREE.Vector2) => {
      for (const p of [a, b, c, a, c, d]) pos.push(p.x, y, p.y);
    };
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i].clone(),
        b = pts[i + 1].clone(),
        dir = b.clone().sub(a).normalize(),
        n = new THREE.Vector2(-dir.y, dir.x).multiplyScalar(w / 2);
      if (i === 0) a.addScaledVector(dir, 0.32);
      if (i > 0) a.addScaledVector(dir, -w / 2);
      const last = i === pts.length - 2;
      if (last) b.addScaledVector(dir, -headLen);
      quad(a.clone().add(n), b.clone().add(n), b.clone().sub(n), a.clone().sub(n));
      if (last) {
        const hn = n.clone().setLength(headW / 2),
          tip = pts[i + 1];
        pos.push(b.x + hn.x, y, b.y + hn.y, tip.x, y, tip.y, b.x - hn.x, y, b.y - hn.y);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }

  setArrows(list: Arrow[]) {
    while (this.pool.length < list.length) {
      const m = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide }),
      );
      m.renderOrder = 3;
      m.frustumCulled = false;
      this.pool.push(m);
      this.group.add(m);
    }
    this.pool.forEach((m, i) => {
      const a = list[i];
      m.visible = !!a;
      if (!a || a.from === a.to) {
        m.visible = false;
        return;
      }
      const p = at(a.from),
        q = at(a.to),
        dx = Math.abs(q.x - p.x),
        dz = Math.abs(q.y - p.y);
      const knight = (dx === 1 && dz === 2) || (dx === 2 && dz === 1);
      const pts = knight ? [p, dz === 2 ? new THREE.Vector2(p.x, q.y) : new THREE.Vector2(q.x, p.y), q] : [p, q];
      m.geometry.dispose();
      m.geometry = Overlay.ribbon(pts, a.width ?? 0.16);
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.set(a.color);
      mat.opacity = a.alpha ?? 0.78;
      m.position.y = i * 0.0004;
    });
  }

  /** A small disc with the standard chess symbol, for players used to flat boards. Call after the glyph font has loaded. */
  badge(side: Side, kind: Kind): THREE.Sprite {
    const key = side + kind;
    let t = this.tex.get(key);
    if (!t) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      const light = side === 'w';
      g.beginPath();
      g.arc(64, 64, 56, 0, Math.PI * 2);
      g.fillStyle = light ? '#f4ecdd' : '#12151c';
      g.fill();
      g.lineWidth = 6;
      g.strokeStyle = light ? '#12151c' : '#2fdcb8';
      g.stroke();
      g.font = '84px "Simoom Chess", "Noto Sans Symbols 2", "Segoe UI Symbol", "DejaVu Sans", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = light ? '#12151c' : '#f4ecdd';
      g.fillText(GLYPH[kind] + '\uFE0E', 64, 68);
      t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      this.tex.set(key, t);
    }
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }),
    );
    s.scale.set(0.4, 0.4, 1);
    s.renderOrder = 10;
    s.visible = false;
    return s;
  }
}
