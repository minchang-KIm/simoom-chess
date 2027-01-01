import * as THREE from 'three';

/** GPU particle ring buffers: soft dust, hot sparks. Motion is evaluated in the vertex shader. */
class Pool {
  mesh: THREE.Mesh;
  private i = 0;
  private a: THREE.InstancedBufferAttribute;
  private b: THREE.InstancedBufferAttribute;
  private c: THREE.InstancedBufferAttribute;
  private d: THREE.InstancedBufferAttribute;
  constructor(
    private n: number,
    private time: { value: number },
    additive: boolean,
  ) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = (k: string, s: number) => {
      const x = new THREE.InstancedBufferAttribute(new Float32Array(n * s), s);
      x.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(k, x);
      return x;
    };
    this.a = mk('aPos', 4);
    this.b = mk('aVel', 4);
    this.c = mk('aCol', 4);
    this.d = mk('aEx', 4);
    g.instanceCount = n;
    for (let i = 0; i < n; i++) this.a.setW(i, -99);
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uTime: time },
      vertexShader: /* glsl */ `
      attribute vec4 aPos,aVel,aCol,aEx; uniform float uTime; varying vec2 v; varying vec4 vC; varying float vS;
      void main(){ float t=uTime-aPos.w, k=t/aVel.w; v=position.xy; vS=aEx.w; if(k<0.||k>1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
        float dr=aEx.y; vec3 p=aPos.xyz+aVel.xyz*(1.-exp(-dr*t))/dr+vec3(0.,-aEx.z*t*t*.5,0.); ${additive ? 'p.y=max(p.y,.012);' : ''}
        vec4 w=viewMatrix*vec4(p,1.); ${
          additive
            ? 'vec3 vel=aVel.xyz*exp(-dr*t)+vec3(0.,-aEx.z*t,0.); vec2 d=normalize((viewMatrix*vec4(vel,0.)).xy+1e-4); float ln=1.+min(length(vel)*1.6,7.); w.xy+=(d*position.x*ln+vec2(-d.y,d.x)*position.y)*aEx.x*(1.-k*.6); vC=vec4(aCol.rgb,aCol.a*(1.-k*k));'
            : 'float s=aEx.x*(.35+1.5*sqrt(k)), an=aEx.w*6.28+t*(aEx.w-.5); mat2 R=mat2(cos(an),sin(an),-sin(an),cos(an)); w.xy+=R*position.xy*s; vC=vec4(aCol.rgb,aCol.a*smoothstep(0.,.08,k)*(1.-k)*(1.-k*.4)*smoothstep(.3,1.4,-w.z));'
        }
        gl_Position=projectionMatrix*w; }`,
      fragmentShader: additive
        ? 'varying vec2 v; varying vec4 vC; void main(){ float a=smoothstep(1.,.0,length(v)); gl_FragColor=vec4(vC.rgb*vC.a*a*a,1.); }'
        : /* glsl */ `varying vec2 v; varying vec4 vC; varying float vS; float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
        void main(){ float r=length(v); if(r>1.) discard; float q=n(v*2.2+vS*40.)*.6+n(v*5.+vS*17.)*.4; float a=smoothstep(1.,.15,r+q*.45-.12); gl_FragColor=vec4(vC.rgb*(.78+.4*q+.12*v.y),vC.a*a); }`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 6 : 5;
  }
  emit(p: THREE.Vector3, v: THREE.Vector3, life: number, col: THREE.Color, alpha: number, size: number, drag: number, grav: number) {
    const i = this.i;
    this.i = (i + 1) % this.n;
    this.a.setXYZW(i, p.x, p.y, p.z, this.time.value);
    this.b.setXYZW(i, v.x, v.y, v.z, life);
    this.c.setXYZW(i, col.r, col.g, col.b, alpha);
    this.d.setXYZW(i, size, drag, grav, Math.random());
    for (const q of [this.a, this.b, this.c, this.d]) q.needsUpdate = true;
  }
}

const V = new THREE.Vector3(),
  W = new THREE.Vector3(),
  R = (a = 1) => (Math.random() * 2 - 1) * a;
export class Fx {
  dustP: Pool;
  sparkP: Pool;
  group = new THREE.Group();
  sand = new THREE.Color('#d6a070');
  private rings: { m: THREE.Mesh; t: number; d: number; s: number }[] = [];
  private light = new THREE.PointLight('#ffb060', 0, 5, 1.6);
  density = 1;
  constructor(private time: { value: number }) {
    this.dustP = new Pool(1600, time, false);
    this.sparkP = new Pool(1400, time, true);
    this.group.add(this.dustP.mesh, this.sparkP.mesh, this.light);
  }
  dust(p: THREE.Vector3, n: number, spread = 0.3, up = 0.5, size = 0.22, col = this.sand, alpha = 0.42, life = 1.4) {
    n = Math.ceil(n * this.density);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283,
        r = Math.sqrt(Math.random()) * spread;
      V.set(p.x + Math.cos(a) * r, p.y + Math.random() * 0.08, p.z + Math.sin(a) * r);
      W.set(Math.cos(a) * spread * 2.6 + R(0.2), up * (0.3 + Math.random()), Math.sin(a) * spread * 2.6 + R(0.2));
      this.dustP.emit(V, W, life * (0.6 + Math.random() * 0.8), col, alpha, size * (0.6 + Math.random() * 0.9), 2.4, -0.05);
    }
  }
  sparks(p: THREE.Vector3, dir: THREE.Vector3, n: number, col: THREE.ColorRepresentation, power = 3, size = 0.011) {
    const c = new THREE.Color(col).multiplyScalar(5);
    n = Math.ceil(n * this.density);
    for (let i = 0; i < n; i++) {
      W.set(R(), Math.random() * 1.1, R())
        .multiplyScalar(power * (0.3 + Math.random() * 0.7))
        .addScaledVector(dir, power * 0.5 * Math.random());
      this.sparkP.emit(p, W, 0.25 + Math.random() * 0.7, c, 1, size * (0.6 + Math.random()), 1.3, 6);
    }
    this.flash(p, col, 9);
  }
  /** energy bolt: a moving cluster handled by a tween in the caller */
  trail(p: THREE.Vector3, col: THREE.ColorRepresentation, n = 3, size = 0.03) {
    const c = new THREE.Color(col).multiplyScalar(3);
    for (let i = 0; i < n; i++) {
      V.set(p.x + R(0.02), p.y + R(0.02), p.z + R(0.02));
      W.set(R(0.3), R(0.3), R(0.3));
      this.sparkP.emit(V, W, 0.18 + Math.random() * 0.2, c, 1, size, 3, 0);
    }
  }
  flash(p: THREE.Vector3, col: THREE.ColorRepresentation, i: number) {
    this.light.position.copy(p);
    this.light.position.y += 0.25;
    this.light.color.set(col);
    this.light.intensity = Math.max(this.light.intensity, i);
  }
  shock(p: THREE.Vector3, size: number, col: THREE.ColorRepresentation = '#ffcf94', d = 0.6) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { k: { value: 0 }, c: { value: new THREE.Color(col).multiplyScalar(1.6) } },
        vertexShader: 'varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader:
          'varying vec2 v; uniform float k; uniform vec3 c; void main(){ float r=length(v); gl_FragColor=vec4(c,smoothstep(.16,.0,abs(r-k*.85))*(1.-k)*.8); }',
      }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(p.x, 0.03, p.z);
    m.scale.setScalar(size);
    this.group.add(m);
    this.rings.push({ m, t: 0, d, s: size });
  }
  update(dt: number) {
    this.light.intensity *= Math.exp(-dt * 9);
    this.rings = this.rings.filter((r) => {
      r.t += dt / r.d;
      (r.m.material as THREE.ShaderMaterial).uniforms.k.value = Math.min(1, 1 - Math.pow(1 - Math.min(r.t, 1), 2));
      if (r.t >= 1) {
        this.group.remove(r.m);
        r.m.geometry.dispose();
        (r.m.material as THREE.Material).dispose();
        return false;
      }
      return true;
    });
  }
}
