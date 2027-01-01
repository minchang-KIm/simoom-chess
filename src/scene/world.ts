import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { NOISE, safe } from './materials';

export interface Mood {
  name: string;
  sun: [number, number, number];
  sunCol: string;
  sunI: number;
  top: string;
  hor: string;
  low: string;
  fog: string;
  fogD: number;
  sand: string;
  sandD: string;
  env: number;
  exp: number;
  stars: number;
}
export const MOODS: Record<string, Mood> = {
  dusk: {
    name: '황혼',
    sun: [-0.72, 0.36, -0.42],
    sunCol: '#ffbe85',
    sunI: 5.4,
    top: '#3d5f80',
    hor: '#f2b483',
    low: '#c08258',
    fog: '#dfab80',
    fogD: 0.0105,
    sand: '#cf9a68',
    sandD: '#94603f',
    env: 1.15,
    exp: 0.98,
    stars: 0.12,
  },
  noon: {
    name: '백야',
    sun: [0.5, 0.9, 0.35],
    sunCol: '#fff1d6',
    sunI: 5,
    top: '#4f86a8',
    hor: '#eadbbd',
    low: '#cbb48a',
    fog: '#e2cda4',
    fogD: 0.0085,
    sand: '#dfb878',
    sandD: '#a87544',
    env: 0.75,
    exp: 0.8,
    stars: 0,
  },
  eclipse: {
    name: '월식',
    sun: [0.55, 0.5, -0.6],
    sunCol: '#c3d2f5',
    sunI: 3.2,
    top: '#0d1120',
    hor: '#48516a',
    low: '#23283a',
    fog: '#2a3042',
    fogD: 0.012,
    sand: '#8d8580',
    sandD: '#4a4550',
    env: 1.1,
    exp: 1.15,
    stars: 1,
  },
};

const fr = (n: number) => n - Math.floor(n);
const h2 = (x: number, y: number) => fr(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function vn(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let f = x - i,
    g = y - j;
  f = f * f * (3 - 2 * f);
  g = g * g * (3 - 2 * g);
  return (h2(i, j) * (1 - f) + h2(i + 1, j) * f) * (1 - g) + (h2(i, j + 1) * (1 - f) + h2(i + 1, j + 1) * f) * g;
}
/** Dune field: long asymmetric ridges, flattened round the arena. */
export function duneHeight(x: number, z: number) {
  const r = Math.hypot(x, z),
    k = THREE.MathUtils.smoothstep(r, 9, 46);
  const w = vn(x * 0.02, z * 0.02) * 9,
    u = (x * 0.8 + z * 0.35) * 0.052 + w * 0.42;
  const s = fr(u),
    ridge = s < 0.72 ? Math.pow(s / 0.72, 1.6) : Math.pow((1 - s) / 0.28, 1.15);
  const big = ridge * (3.5 + 9 * vn(x * 0.011 + 5, z * 0.011)) * (0.5 + 0.8 * k) * k;
  return -0.62 + big + (vn(x * 0.16, z * 0.16) - 0.5) * 0.5 * (0.35 + k) + THREE.MathUtils.smoothstep(r, 5, 9) * 0.12;
}

export class World {
  group = new THREE.Group();
  sun = new THREE.DirectionalLight();
  hemi = new THREE.HemisphereLight();
  time = { value: 0 };
  sky: THREE.Mesh;
  mood = 'dusk';
  tiles!: THREE.InstancedMesh;
  private skyU: any;
  private sandU: any;
  private tileU: any;
  private airU: any;
  private pm: THREE.PMREMGenerator;
  private envRT?: THREE.WebGLRenderTarget;
  marks = new THREE.Group();
  private markPool: THREE.Mesh[] = [];
  braziers: THREE.PointLight[] = [];
  coords = new THREE.Group();
  brightness = 1;
  private exposure = 1;

  constructor(
    private scene: THREE.Scene,
    private renderer: THREE.WebGLRenderer,
  ) {
    this.pm = new THREE.PMREMGenerator(renderer);
    this.skyU = {
      uTop: { value: new THREE.Color() },
      uHor: { value: new THREE.Color() },
      uLow: { value: new THREE.Color() },
      uSun: { value: new THREE.Vector3() },
      uSunC: { value: new THREE.Color() },
      uStars: { value: 0 },
      uTime: this.time,
    };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(420, 48, 32),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: this.skyU,
        vertexShader:
          'varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: /* glsl */ `varying vec3 d; uniform vec3 uTop,uHor,uLow,uSun,uSunC; uniform float uStars,uTime; ${NOISE}
      void main(){ vec3 n=normalize(d); float y=n.y; vec3 c=mix(uHor,uTop,pow(smoothstep(-.02,.75,y),.62)); c=mix(c,uLow,smoothstep(.0,-.2,y));
       float s=max(dot(n,uSun),0.); c+=uSunC*(pow(s,8.)*.16+pow(s,64.)*.35); c+=uSunC*smoothstep(.9988,.9993,s)*9.;
       float cl=fbm(vec3(n.xz/(abs(y)+.16)*1.3+uTime*.004,2.)); c=mix(c,mix(uHor,uSunC,.35)*1.08,smoothstep(.5,.78,cl)*.42*smoothstep(.0,.16,y)*smoothstep(.75,.2,y));
       vec3 a=normalize(vec3(.42,.72,.55)); float pl=dot(n,a), an=atan(dot(n,normalize(cross(a,vec3(0,1,0)))),dot(n,cross(a,normalize(cross(a,vec3(0,1,0))))));
       float band=smoothstep(.085,.075,abs(pl-.1))*(.35+.65*vnoise(vec3(pl*190.,3.,1.))); float gap=smoothstep(.3,.5,fbm(vec3(an*2.6,pl*8.,4.))); float chips=step(.985,h31(floor(vec3(an*240.,pl*420.,1.))));
       c+=mix(uSunC,vec3(1.),.4)*(band*gap*.2+chips*smoothstep(.16,.05,abs(pl-.1))*.5*(1.-gap))*smoothstep(.02,.25,y)*(.55+uStars);
       vec3 g=floor(n*230.); float st=step(.9975,h31(g)); c+=st*uStars*smoothstep(.02,.3,y)*vec3(.8,.9,1.)*(.5+.5*sin(uTime*2.+h31(g+3.)*40.));
       gl_FragColor=vec4(c,1.); }`,
      }),
    );
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.group.add(this.sky);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -7.6;
    sc.right = sc.top = 7.6;
    sc.near = 1;
    sc.far = 60;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.018;
    this.sun.shadow.radius = 3;
    this.group.add(this.sun, this.sun.target, this.hemi, this.marks);
    this.makeSand();
    this.makeArena();
    this.makeAir();
    scene.add(this.group);
    this.setMood('dusk');
  }

  setMood(k: string) {
    const m = MOODS[k] ?? MOODS.dusk;
    this.mood = k;
    const d = new THREE.Vector3(...m.sun).normalize();
    this.skyU.uTop.value.set(m.top);
    this.skyU.uHor.value.set(m.hor);
    this.skyU.uLow.value.set(m.low);
    this.skyU.uSun.value.copy(d);
    this.skyU.uSunC.value.set(m.sunCol);
    this.skyU.uStars.value = m.stars;
    this.sun.position.copy(d).multiplyScalar(26);
    this.sun.color.set(m.sunCol);
    this.sun.intensity = m.sunI;
    this.hemi.color.set(m.top);
    this.hemi.groundColor.set(m.sandD);
    this.hemi.intensity = 0.55;
    this.scene.fog = new THREE.FogExp2(m.fog, m.fogD);
    this.sandU.uA.value.set(m.sand);
    this.sandU.uB.value.set(m.sandD);
    this.sandU.uSunD.value.copy(d);
    this.airU.uC.value.set(m.hor);
    this.exposure = m.exp;
    this.renderer.toneMappingExposure = m.exp * this.brightness;
    const es = new THREE.Scene(),
      dome = new THREE.Mesh(this.sky.geometry, this.sky.material);
    es.add(dome);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(300, 32),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(m.sand).multiplyScalar(0.5) }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -6;
    es.add(ground);
    this.envRT?.dispose();
    this.envRT = this.pm.fromScene(es, 0.02, 0.1, 900);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = m.env;
    ground.geometry.dispose();
    this.braziers.forEach((b) => (b.intensity = k === 'noon' ? 1.5 : k === 'dusk' ? 4 : 7));
  }

  private makeSand() {
    const R = 170,
      A = 288,
      pos: number[] = [],
      idx: number[] = [];
    for (let i = 0; i <= R; i++) {
      const r = 4.6 * Math.pow(400 / 4.6, i / R);
      for (let j = 0; j < A; j++) {
        const a = (j / A) * Math.PI * 2,
          x = Math.cos(a) * r,
          z = Math.sin(a) * r;
        pos.push(x, duneHeight(x, z), z);
      }
    }
    for (let i = 0; i < R; i++)
      for (let j = 0; j < A; j++) {
        const a = i * A + j,
          b = i * A + ((j + 1) % A),
          c = a + A,
          d = b + A;
        idx.push(a, b, c, b, d, c);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.sandU = {
      uA: { value: new THREE.Color() },
      uB: { value: new THREE.Color() },
      uSunD: { value: new THREE.Vector3() },
      uTime: this.time,
    };
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.sandU);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vNw;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position; vNw=normal;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vP; varying vec3 vNw; uniform vec3 uA,uB,uSunD; uniform float uTime; ${NOISE}`,
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `float dist=length(vViewPosition); float n1=fbm(vP*.35), n2=fbm(vP*3.); float slope=1.-normalize(vNw).y;
         diffuseColor.rgb=mix(uA,uB,clamp(n1*.55+slope*1.1-.12,0.,1.)); diffuseColor.rgb*=.86+.28*n2; diffuseColor.rgb*=1.-.13*vnoise(vP*60.)*smoothstep(26.,4.,dist);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `{ float w=vnoise(vP*.55)*5.+vnoise(vP*1.7)*1.6; float ph=(vP.x*.86+vP.z*.5)*6.5+w; float fade=smoothstep(60.,8.,dist); vec3 dir=normalize(vec3(.86,0.,.5));
          vec3 wn=normalize(vNw); wn-=dir*(cos(ph)*.24+cos(ph*2.3+w)*.07)*fade; wn+= (vec3(vnoise(vP*45.),0.,vnoise(vP*45.+9.))-.5)*.3*smoothstep(18.,3.,dist); normal=normalize((viewMatrix*vec4(normalize(wn),0.)).xyz); }`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `{ vec3 gp=floor(vP*55.); float gl=step(.9965,h31(gp)); vec3 rn=normalize(vec3(h31(gp+1.),h31(gp+2.),h31(gp+4.))-.35); vec3 vd=normalize(cameraPosition-vP); totalEmissiveRadiance+=uA*gl*pow(max(dot(rn,normalize(vd+uSunD)),0.),24.)*5.*smoothstep(22.,3.,dist); }`,
        );
    };
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private stone(col: string, col2: string, inlay = false) {
    const u = { uA: { value: new THREE.Color(col) }, uB: { value: new THREE.Color(col2) } };
    const m = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u, { uTime: this.time });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vQ; varying float vK;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\n vQ=position; vK=0.;
        #ifdef USE_INSTANCING\n vP=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz; vK=1.;\n #else\n vP=(modelMatrix*vec4(position,1.)).xyz;\n #endif`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vP; varying vec3 vQ; varying float vK; uniform vec3 uA,uB; float gR,gM,gB; ${NOISE}`,
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
         ${inlay ? 'float dk=step(.5,mod(floor(vP.x+8.)+floor(vP.z+8.),2.)); dk=1.-dk;' : 'float dk=0.;'}
         vec3 q=vP+floor(vP.x+8.)*3.1+floor(vP.z+8.)*7.3*vK; float a=fbm(q*2.6), b=fbm(q*11.); float vein=1.-smoothstep(.0,.045,abs(fbm(q*3.1+4.)-.48));
         vec3 lightS=mix(uA,uA*vec3(.8,.68,.54),smoothstep(.35,.7,a))*(1.-vein*.22); vec3 darkS=mix(vec3(.052,.058,.07),vec3(.12,.105,.1),smoothstep(.35,.75,a))+vein*vec3(.09,.06,.035);
         ${inlay ? 'vec3 bs=mix(lightS,darkS,dk);' : 'vec3 bs=mix(uA,uB,smoothstep(.3,.7,a))*(1.-vein*.3);'}
         bs*=.8+.4*b; gM=0.; gR=mix(.42,.3,dk)+.35*b; gB=b*.5-vein*.2;
         ${inlay ? `float e=max(abs(vQ.x),abs(vQ.z)); float ln=smoothstep(.011,.006,abs(e-.425))*step(.05,vQ.y); float cr=smoothstep(.62,.66,max(abs(vQ.x),abs(vQ.z))/.7+min(abs(vQ.x),abs(vQ.z))/.7*.0)*0.; ln=max(ln,cr); bs=mix(bs,vec3(.62,.36,.16),ln); gM=ln; gR=mix(gR,.35,ln); gB-=ln*.4;` : ''}
         float sandy=smoothstep(.56,.74,fbm(vP*1.3+20.)+.1*b)*step(.0,vP.y+1.); bs=mix(bs,vec3(.6,.38,.21)*(.8+.3*b),sandy*${inlay ? '.38' : '.7'}); gR=mix(gR,.95,sandy); gM*=1.-sandy; diffuseColor.rgb=bs;`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(gR,.1,1.);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=gM;')
        .replace(
          '#include <normal_fragment_maps>',
          `{ vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition); float hx=dFdx(gB),hy=dFdy(gB); vec3 r1=cross(sy,normal),r2=cross(normal,sx); float det=dot(sx,r1); vec3 nv=abs(det)*normal-.012*sign(det)*(hx*r1+hy*r2); float nq=dot(nv,nv); if(nq>1e-24) normal=nv/sqrt(nq); }`,
        );
    };
    safe(m);
    m.customProgramCacheKey = () => 'st' + inlay;
    return m;
  }

  private makeArena() {
    const tg = new RoundedBoxGeometry(0.976, 0.24, 0.976, 3, 0.022);
    const t = new THREE.InstancedMesh(tg, this.stone('#e4d3b4', '#a07c58', true), 64),
      m = new THREE.Matrix4();
    for (let i = 0; i < 64; i++) {
      m.makeRotationY(0).setPosition((i % 8) - 3.5, -0.12, (i >> 3) - 3.5);
      t.setMatrixAt(i, m);
    }
    t.receiveShadow = true;
    this.tiles = t;
    this.group.add(t);
    const fm = this.stone('#8a6a4c', '#54402f'),
      add = (g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, mat: THREE.Material = fm) => {
        const o = new THREE.Mesh(g, mat);
        o.position.set(x, y, z);
        o.rotation.y = ry;
        o.castShadow = o.receiveShadow = true;
        this.group.add(o);
        return o;
      };
    add(new THREE.BoxGeometry(8.05, 0.3, 8.05), 0, -0.29, 0);
    for (let s = 0; s < 4; s++) {
      const a = (s * Math.PI) / 2,
        g = new RoundedBoxGeometry(8.9, 0.36, 0.44, 3, 0.03);
      add(g, Math.sin(a) * 4.23, -0.13, Math.cos(a) * 4.23, a);
    }
    add(new RoundedBoxGeometry(10.3, 0.3, 10.3, 2, 0.05), 0, -0.46, 0);
    add(new RoundedBoxGeometry(11.8, 0.4, 11.8, 2, 0.07), 0, -0.74, 0);
    // copper fillet round the field
    const cu = new THREE.MeshStandardMaterial({ color: '#a8642e', metalness: 1, roughness: 0.38 });
    for (let s = 0; s < 4; s++) {
      const a = (s * Math.PI) / 2;
      add(new THREE.BoxGeometry(8.12, 0.03, 0.035), Math.sin(a) * 4.032, 0.03, Math.cos(a) * 4.032, a, cu);
    }
    // corner lamps
    for (const [x, z] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      const cold = z < 0;
      add(new THREE.CylinderGeometry(0.2, 0.27, 0.5, 8), x * 4.55, 0.1, z * 4.55);
      add(new THREE.CylinderGeometry(0.24, 0.12, 0.13, 8), x * 4.55, 0.4, z * 4.55, 0, cu);
      const c = new THREE.Color(cold ? '#1fe0b8' : '#ff8a2a');
      const f = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.13, 0),
        new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.5) }),
      );
      f.position.set(x * 4.55, 0.62, z * 4.55);
      f.userData.spin = 1;
      f.name = 'flame';
      this.group.add(f);
      const p = new THREE.PointLight(c, 4, 6, 1.8);
      p.position.set(x * 4.4, 0.85, z * 4.4);
      this.braziers.push(p);
      this.group.add(p);
    }
    // files and ranks
    for (let i = 0; i < 8; i++)
      for (const s of [1, -1]) {
        const L = (tx: string, x: number, z: number, r: number) => {
          const c = document.createElement('canvas');
          c.width = c.height = 128;
          const g = c.getContext('2d')!;
          g.font = '700 84px Georgia, serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillStyle = '#ffe9c4';
          g.fillText(tx, 64, 68);
          const x2 = new THREE.CanvasTexture(c);
          x2.colorSpace = THREE.SRGBColorSpace;
          x2.anisotropy = 4;
          const q = new THREE.Mesh(
            new THREE.PlaneGeometry(0.34, 0.34),
            new THREE.MeshStandardMaterial({
              map: x2,
              transparent: true,
              metalness: 0.5,
              roughness: 0.45,
              polygonOffset: true,
              polygonOffsetFactor: -2,
            }),
          );
          q.rotation.set(-Math.PI / 2, 0, r);
          q.position.set(x, 0.053, z);
          q.receiveShadow = true;
          this.coords.add(q);
        };
        L('abcdefgh'[i], i - 3.5, s * 4.25, s > 0 ? 0 : Math.PI);
        L(String(8 - i), s * 4.25, i - 3.5, s > 0 ? Math.PI / 2 : -Math.PI / 2);
      }
    this.group.add(this.coords);
  }
  setBrightness(v: number) {
    this.brightness = v;
    this.renderer.toneMappingExposure = this.exposure * v;
  }

  /** scattered monuments; models are supplied by the loader */
  dress(ob: THREE.Object3D, rib: THREE.Object3D) {
    const m = this.stone('#a5815c', '#6b4b34'),
      bone = this.stone('#cdb492', '#94775a');
    const put = (o: THREE.Object3D, mt: THREE.Material, x: number, z: number, s: number, ry: number, rx = 0, rz = 0, dy = 0) => {
      const c = o.clone(true);
      c.traverse((q: any) => {
        if (q.isMesh) {
          q.material = mt;
          q.castShadow = q.receiveShadow = true;
        }
      });
      c.position.set(x, duneHeight(x, z) - 0.25 * s + dy, z);
      c.scale.setScalar(s);
      c.rotation.set(rx, ry, rz);
      this.group.add(c);
    };
    put(ob, m, -8.6, -7.8, 2.6, 0.7);
    put(ob, m, 9.2, -8.8, 2.2, -0.5, 0.09, 0.14);
    put(ob, m, 10.4, 7.6, 1.9, -2.2, -0.12, 0.2);
    put(ob, m, -10.5, 8.4, 2.4, 2.2, 0.05, -0.1);
    put(ob, m, -13, 1, 1.8, 1.4, 0, 1.25, 0.6);
    for (let i = 0; i < 7; i++)
      for (const s of [1, -1]) {
        const k = 1 - Math.abs(i - 2.6) / 6.2;
        put(
          rib,
          bone,
          15 + i * 2.6,
          -17 - i * 1.5 + s * 3.1 * k,
          3.6 * k + 0.8,
          s > 0 ? -2.1 + Math.PI / 2 : 1.05 + Math.PI / 2 - 0.0,
          (h2(i, s) - 0.5) * 0.2,
        );
      }
  }

  private makeAir() {
    const n = 1400,
      p = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) p[i] = Math.random();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.airU = { uTime: this.time, uC: { value: new THREE.Color() }, uH: { value: 900 }, uGust: { value: 1 } };
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.airU,
      vertexShader: `uniform float uTime,uH; varying float a; void main(){ vec3 p=position; float s=.35+fract(p.y*7.)*.65; p.x=fract(p.x+uTime*.045*s); p.y=fract(p.y+sin(uTime*.5+p.x*20.)*.015); p.z=fract(p.z+uTime*.012*s); vec3 w=(p-vec3(.5,.0,.5))*vec3(30.,5.,30.); w.y=w.y*w.y*.22-.3; vec4 v=viewMatrix*vec4(w,1.); gl_Position=projectionMatrix*v; float e=min(min(p.x,1.-p.x),min(p.z,1.-p.z)); a=smoothstep(0.,.12,e)*(.25+.5*s)*smoothstep(.4,2.,-v.z); gl_PointSize=min(uH*.012*s/-v.z,6.); }`,
      fragmentShader:
        'uniform vec3 uC; varying float a; void main(){ float d=length(gl_PointCoord-.5); gl_FragColor=vec4(uC*1.15,a*smoothstep(.5,.1,d)*.55); }',
    });
    const o = new THREE.Points(g, m);
    o.frustumCulled = false;
    this.group.add(o);
  }

  /** square overlays: dot | ring | sel | last | check | hint | pre | note | tag; `c` overrides the colour */
  setMarks(list: { x: number; z: number; k: string; c?: string }[]) {
    const kinds: Record<string, [number, string]> = {
      dot: [0, '#ffd28a'],
      ring: [1, '#ff5a30'],
      sel: [2, '#ffc163'],
      last: [3, '#d98b3a'],
      check: [4, '#ff2a12'],
      hint: [2, '#35e6ff'],
      pre: [3, '#5aa0ff'],
      note: [5, '#ff9a3c'],
      tag: [3, '#ffffff'],
      cursor: [2, '#ffffff'],
    };
    while (this.markPool.length < list.length) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.96, 0.96),
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          uniforms: { uC: { value: new THREE.Color() }, uK: { value: 0 }, uTime: this.time },
          vertexShader: 'varying vec2 v; void main(){ v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
          fragmentShader: `varying vec2 v; uniform vec3 uC; uniform float uK,uTime; void main(){ float r=length(v), e=max(abs(v.x),abs(v.y)), p=.75+.25*sin(uTime*2.6), an=atan(v.y,v.x), a=0.; if(uK<.5){ a=smoothstep(.24,.2,r)*.95+smoothstep(.05,.0,abs(r-.32))*.6*p; } else if(uK<1.5){ float t=an+uTime*.8; a=smoothstep(.07,.02,abs(r-.78))*step(.25,fract(t*8./6.2832))*1.1+smoothstep(.95,.2,r)*.22; } else if(uK<2.5){ a=smoothstep(.08,.02,abs(e-.88))*p+smoothstep(1.,.0,e)*.12+(1.-smoothstep(0.,.9,1.-e))*.35; } else if(uK<3.5){ a=.1+smoothstep(.1,.0,abs(e-.93))*.5; } else if(uK<4.5){ a=smoothstep(1.,.1,r)*.95*p; } else { a=.5*(1.-smoothstep(.9,.98,e)); } gl_FragColor=vec4(uC*1.7,a); }`,
        }),
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.006;
      m.renderOrder = 2;
      this.markPool.push(m);
      this.marks.add(m);
    }
    this.markPool.forEach((m, i) => {
      const q = list[i];
      m.visible = !!q;
      if (q) {
        m.position.set(q.x, 0.006 + i * 0.0002, q.z);
        const u = (m.material as THREE.ShaderMaterial).uniforms;
        u.uC.value.set(q.c ?? kinds[q.k][1]);
        u.uK.value = kinds[q.k][0];
      }
    });
  }
  update(dt: number) {
    this.time.value += dt;
    for (const o of this.group.children)
      if (o.userData.spin) {
        o.rotation.y += dt * 1.2;
        o.position.y = 0.62 + Math.sin(this.time.value * 1.6 + o.position.x) * 0.03;
      }
  }
}
