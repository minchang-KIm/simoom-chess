import * as THREE from 'three';

/** Vertex colour channels baked by assets-src: r = ambient occlusion, g = edge wear, b = material, a = glow. */
export interface Skin {
  stone: string;
  stoneDark: string;
  cloth: string;
  metal: string;
  glow: string;
  glowPower: number;
  metalness: number;
  vein: string;
  dye: string;
}

export const SKINS: Record<'w' | 'b', Skin> = {
  w: {
    stone: '#e9dcc3',
    stoneDark: '#a88860',
    cloth: '#ead2a6',
    metal: '#d29a52',
    glow: '#ff9a2e',
    glowPower: 2.2,
    metalness: 0.9,
    vein: '#d7a878',
    dye: '#9c3f22',
  },
  b: {
    stone: '#474e5c',
    stoneDark: '#1c2029',
    cloth: '#33254a',
    metal: '#5f8a88',
    glow: '#14e0b4',
    glowPower: 1.7,
    metalness: 0.75,
    vein: '#66788a',
    dye: '#6a2f86',
  },
};

export const NOISE = /* glsl */ `
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vnoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return vnoise(p)*.5+vnoise(p*2.03+7.1)*.27+vnoise(p*4.1+3.7)*.15+vnoise(p*8.3+1.3)*.08;}
`;

/** Surface relief from a height function of object space, using screen derivatives. */
const BUMP = /* glsl */ `
vec3 relief(vec3 vp, vec3 n, float h, float k){
 vec3 sx=dFdx(vp), sy=dFdy(vp); float hx=dFdx(h), hy=dFdy(h);
 vec3 r1=cross(sy,n), r2=cross(n,sx); float det=dot(sx,r1);
 vec3 g=sign(det)*(hx*r1+hy*r2);
 vec3 v=abs(det)*n-k*g; float q=dot(v,v); return q>1e-24 ? v/sqrt(q) : n;
}`;

export interface StatueUniforms {
  uFlash: { value: number };
  uHeat: { value: THREE.Color };
  uDissolve: { value: number };
  uTime: { value: number };
}

export function statueMaterial(side: 'w' | 'b', time: { value: number }, shard = false) {
  const s = SKINS[side];
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0, vertexColors: false });
  const u: Record<string, { value: any }> = {
    uStone: { value: new THREE.Color(s.stone) },
    uStoneD: { value: new THREE.Color(s.stoneDark) },
    uCloth: { value: new THREE.Color(s.cloth) },
    uMetal: { value: new THREE.Color(s.metal) },
    uGlow: { value: new THREE.Color(s.glow).multiplyScalar(s.glowPower) },
    uVein: { value: new THREE.Color(s.vein) },
    uDye: { value: new THREE.Color(s.dye) },
    uMetalness: { value: s.metalness },
    uTime: time,
    uFlash: { value: 0 },
    uHeat: { value: new THREE.Color(0, 0, 0) },
    uDead: { value: 0 },
    uBurst: { value: 0 },
    uDir: { value: new THREE.Vector3(0, 0, 1) },
    uPower: { value: 1 },
    uSink: { value: 0 },
  };
  m.userData.u = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
      attribute vec4 color; attribute vec4 _glow; varying vec4 vC; varying float vG; varying float vW; varying vec3 vO;
      ${shard ? SHARD_VERT : ''}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        shard ? 'mat3 SR; vec3 sOff; shardMotion(_center, SR, sOff); vec3 objectNormal = SR * normal;' : '#include <beginnormal_vertex>',
      )
      .replace(
        '#include <begin_vertex>',
        `vC = color; vG = _glow.r; vO = position*2.2;
      ${shard ? 'vec3 transformed = (SR*(position*2.2-_center.xyz)+_center.xyz+sOff)/2.2;' : 'vec3 transformed = position;'}
      vW = (modelMatrix*vec4(transformed,1.)).y;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
      varying vec4 vC; varying float vG; varying float vW; varying vec3 vO;
      uniform vec3 uStone,uStoneD,uCloth,uMetal,uGlow,uVein,uHeat,uDye; uniform float uMetalness,uTime,uFlash,uDead;
      ${NOISE}${BUMP}
      float gMetal, gCloth, gAO, gH, gRough;`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
      gAO = vC.r; float wear = vC.g; gMetal = smoothstep(.4,.6,vC.a); gCloth = smoothstep(.4,.6,vC.b)*(1.-gMetal);
      float n1 = fbm(vO*9.), n2 = fbm(vO*31.+5.), strata = vnoise(vec3(n1*2.,vO.y*34.+n1*5.,1.));
      float grain = vnoise(vO*150.);
      vec3 st = mix(uStoneD, uStone, smoothstep(.18,.62,n1*.55+n2*.45));
      st = mix(st, uVein, smoothstep(.72,.9,strata)*.35);
      float crack = 1.-smoothstep(.0,.035,abs(fbm(vO*6.+11.)-.5)); st *= 1.-.35*crack*step(.5,n2);
      st *= .9+.2*grain;
      float bandY = fract(vO.y*2.9+.2); float dye = max(smoothstep(.012,.0,abs(bandY-.5)-.075), smoothstep(.01,.0,abs(bandY-.64)-.014)); dye = max(dye, smoothstep(.45,.6,sin(vO.x*64.)*.5+.5)*smoothstep(.012,.0,abs(bandY-.42)-.012));
      vec3 cl = mix(uCloth, uDye, dye*(.8+.2*n2))*(.74+.45*n2);
      float weave = sin(vO.x*420.)*sin(vO.y*420.)*.5+.5; cl *= .85+.25*weave;
      float pat = smoothstep(.42,.68,n2*.6+(1.-gAO)*.55);
      vec3 me = mix(uMetal, uMetal*vec3(.28,.42,.4), pat*.8);
      vec3 base = mix(mix(st,cl,gCloth),me,gMetal);
      base = mix(base, base*1.45+.04, smoothstep(.6,.95,wear)*.75);
      base *= mix(1., .55, smoothstep(.42,.12,wear));
      float dust = smoothstep(.2,.0,vW)*(.35+.4*n1); base = mix(base, vec3(.55,.36,.2), dust*.5);
      base *= mix(vec3(.34,.24,.2), vec3(1.), gAO);
      diffuseColor.rgb = base;
      gH = mix(n2*.5+grain*.2-crack*.35, n1*.35+weave*.06, gCloth)*(1.-gMetal*.72);
      gRough = mix(mix(.66+.25*n2,.92,gCloth),.26+.42*pat+.12*n2,gMetal);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gRough+dust*.3,.08,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal*uMetalness*(1.-pat*.5)*(1.-dust);')
      .replace('#include <normal_fragment_maps>', 'normal = relief(-vViewPosition, normal, gH, .011);')
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
      float pulse = .82+.18*sin(uTime*1.7+vO.y*7.);
      totalEmissiveRadiance += uGlow*smoothstep(.3,.8,vG)*pulse*(1.-uDead) + uHeat*pow(1.-abs(dot(normalize(vViewPosition),normal)),2.2) + vec3(1.,.75,.45)*uFlash*wear*2.;`,
      )
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
      reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO*gAO; reflectedLight.directSpecular *= smoothstep(.1,.6,gAO);`,
      );
  };
  safe(m);
  m.customProgramCacheKey = () => 'statue' + (shard ? 'S' : 'P');
  return m;
}

/** Each fragment follows a closed-form ballistic path with one bounce, so shattering costs one draw call. */
export const SHARD_VERT = /* glsl */ `
attribute vec4 _center; uniform float uBurst,uPower,uSink; uniform vec3 uDir;
float r1(float n){return fract(sin(n*127.1)*43758.5453);}
mat3 rotAx(vec3 a,float t){float c=cos(t),s=sin(t),k=1.-c;return mat3(k*a.x*a.x+c,k*a.x*a.y+s*a.z,k*a.x*a.z-s*a.y,k*a.x*a.y-s*a.z,k*a.y*a.y+c,k*a.y*a.z+s*a.x,k*a.x*a.z+s*a.y,k*a.y*a.z-s*a.x,k*a.z*a.z+c);}
void shardMotion(vec4 c, out mat3 R, out vec3 o){
 float id=c.w*91.7, t=max(uBurst-c.y*.05*(1.-c.w),0.);
 vec3 rnd=vec3(r1(id),r1(id+3.1),r1(id+7.7))*2.-1.;
 vec3 v=normalize(vec3(c.x,.12,c.z)+rnd*.35)*(.55+r1(id+1.7)*.8)*uPower + uDir*(1.1+r1(id+5.)*1.3)*uPower; v.y=(.7+1.7*r1(id+9.))*uPower*.8+c.y*.5;
 float g=6.2, fl=.045-c.y;
 float th=(v.y+sqrt(max(v.y*v.y-2.*g*fl,0.)))/g;
 float a=min(t,th); o=v*a; o.y-=.5*g*a*a; float spin=a*(3.+7.*r1(id+2.));
 if(t>th){ float vy=(g*th-v.y)*.27, t2=2.*vy/g, b=min(t-th,t2); o+=vec3(v.x,0,v.z)*.38*b; o.y=fl+vy*b-.5*g*b*b; spin+=b*3.;
   float s=max(t-th-t2,0.); o+=vec3(v.x,0,v.z)*.16*(1.-exp(-s*5.))/5.; spin+=.5*(1.-exp(-s*5.)); }
 o.y-=uSink; R=rotAx(normalize(rnd+vec3(.01,.02,.03)),spin);
}`;

/** Depth material so flying fragments cast matching shadows. */
export function shardDepth(src: THREE.Material) {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, src.userData.u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${SHARD_VERT}`)
      .replace(
        '#include <begin_vertex>',
        'mat3 SR; vec3 sOff; shardMotion(_center,SR,sOff); vec3 transformed=(SR*(position*2.2-_center.xyz)+_center.xyz+sOff)/2.2;',
      );
  };
  return d;
}

/** Clamp stray HDR pixels so bloom cannot turn one bad sample into a visible flare. */
export function safe(m: THREE.Material) {
  const f = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    f.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      'if(!(dot(outgoingLight,vec3(1.))<1e4)) outgoingLight=diffuseColor.rgb*.2; outgoingLight=clamp(outgoingLight,0.,7.);\n#include <opaque_fragment>',
    );
  };
}
