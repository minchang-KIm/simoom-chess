"""python3 assets-src/build.py [name ...]   ->  public/models/*.glb"""
import sys, os, json, struct, time
from multiprocessing import Pool
import numpy as np
from sdf import *
from pieces import PIECES, SCENERY

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'models')
S = 2.2   # quantisation half-extent

class GLB:
    def __init__(s): s.b = bytearray(); s.v = []; s.a = []; s.m = []; s.n = []
    def acc(s, arr, ct, ty, norm=False, target=34962, mm=False):
        raw = arr.tobytes(); s.b += b'\0'*(-len(s.b) % 4)
        bv = dict(buffer=0, byteOffset=len(s.b), byteLength=len(raw), target=target)
        if target == 34962: bv['byteStride'] = arr.shape[1]*arr.itemsize
        s.v.append(bv); s.b += raw
        a = dict(bufferView=len(s.v)-1, componentType=ct, count=len(arr) if arr.ndim > 1 else arr.size, type=ty)
        if norm: a['normalized'] = True
        if mm: a['min'] = arr.min(0)[:3].tolist(); a['max'] = arr.max(0)[:3].tolist()
        s.a.append(a); return len(s.a)-1
    def prim(s, v, f, n, c, extra=None):
        z = lambda a: np.concatenate([a, np.zeros((len(a), 1), a.dtype)], 1)
        at = dict(POSITION=s.acc(z(np.round(np.clip(v/S, -1, 1)*32767).astype(np.int16)), 5122, 'VEC3', True, mm=True),
                  NORMAL=s.acc(z(np.round(n*127).astype(np.int8)), 5120, 'VEC3', True), COLOR_0=s.acc(np.round(c[:, :4]*255).astype(np.uint8), 5121, 'VEC4', True),
                  _GLOW=s.acc(np.round(c[:, 4:]*255).astype(np.uint8), 5121, 'VEC4', True))
        if extra is not None: at['_CENTER'] = s.acc(extra.astype(np.float32), 5126, 'VEC4')
        idx = f.astype(np.uint16 if len(v) < 65535 else np.uint32).reshape(-1)
        s.m.append(dict(primitives=[dict(attributes=at, indices=s.acc(idx, 5123 if idx.itemsize == 2 else 5125, 'SCALAR', target=34963))])); return len(s.m)-1
    def save(s, path, roots):
        s.b += b'\0'*(-len(s.b) % 4)
        j = json.dumps(dict(asset=dict(version='2.0', generator='simoom sdf kit'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=roots)], nodes=s.n, meshes=s.m, accessors=s.a, bufferViews=s.v, buffers=[dict(byteLength=len(s.b))]), separators=(',', ':')).encode()
        j += b' '*(-len(j) % 4)
        open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28+len(j)+len(s.b)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(s.b), 0x004E4942) + bytes(s.b))

def shards(whole, count, seed, h=.013, tris=260):
    """solid Voronoi fragments of the full statue"""
    rng = np.random.RandomState(seed); lo, hi = bounds(whole)
    P = rng.uniform(lo, hi, (60000, 3)).astype(F); P = P[whole(P)[0] < -.004]
    C = [P[0]]
    for _ in range(count-1): C.append(P[np.argmax(np.min([L(P-c) for c in C], 0) * rng.uniform(.5, 1, len(P)))])
    C = np.array(C, F); vs, fs, ns, cs, xs = [], [], [], [], []; off = 0
    for i, c in enumerate(C):
        def cell(Q, i=i, c=c):
            d = np.full(len(Q), -1., F); w = noise(Q*9)*.018
            for j, e in enumerate(C):
                if j != i:
                    n = e - c; l = np.linalg.norm(n); d = np.maximum(d, ((Q-(c+e)/2) @ (n/l)) + w*(1 if i < j else -1) + .0015)
            return d
        def sh(Q):
            d, m, g = whole(Q); k = cell(Q); ins = k > d
            return np.maximum(d, k), np.where(ins, 0, m).astype(F), np.where(ins, 0, g).astype(F)
        try:
            near = P[cell(P) < .01]
            if len(near) < 4: continue
            l2, h2 = near.min(0)-.05, near.max(0)+.05
            vol = field(sh, l2, h2, h); v, f, _, _ = marching_cubes(vol, 0, spacing=(h,)*3); v = (v+l2).astype(F); f = f.astype(np.int32)
        except (ValueError, RuntimeError): continue
        if len(f) > tris: v, f = fast_simplification.simplify(v, f, target_reduction=1-tris/len(f), agg=5)
        v = v.astype(F); n = grad(sh, v, .008); fn = np.cross(v[f[:, 1]]-v[f[:, 0]], v[f[:, 2]]-v[f[:, 0]])
        if (fn*n[f[:, 0]]).sum(1).mean() < 0: f = f[:, ::-1]
        _, m, g = sh(v); ins = cell(v) > whole(v)[0]
        vs.append(v); fs.append(f+off); ns.append(n); off += len(v)
        cs.append(skin(np.where(ins, .75, .85), np.where(ins, .85, .5), m, g)); xs.append(np.tile([*v.mean(0), (i+.5)/count], (len(v), 1)))
    return [np.concatenate(q) for q in (vs, fs, ns, cs, xs)]

BUDGET = dict(pawn=11000, rook=26000, knight=24000, bishop=22000, queen=26000, king=28000)

def make(name):
    t0 = time.time(); piece = name in PIECES; parts = (PIECES if piece else SCENERY)[name]()
    rs = {k: rough(p[2], .0035 if piece else .02, 16 if piece else 6) for k, p in parts.items()}
    whole = U(*rs.values()) if len(rs) > 1 else next(iter(rs.values()))
    g = GLB(); ids = {}; tot = 0
    if not piece:
        import sdf; sdf.bounds.__defaults__ = ((-1.2, -.3, -1.7), (1.2, 2.1, 1.), .04)
    vol = {}
    for k, s in rs.items():
        lo, hi = bounds(s); e = hi-lo; vol[k] = (e[0]*e[1]+e[1]*e[2]+e[0]*e[2])**.8
    B = BUDGET[name[2:]] if piece else 9000; sv = sum(vol.values())
    for k, (par, piv, _) in parts.items():
        v, f, n, c = mesh(rs[k], whole, .0068 if piece else .014, max(700, int(B*vol[k]/sv)), piece); tot += len(f)
        mi = g.prim(v-np.array(piv, F), f, n, c); g.n.append(dict(mesh=mi, scale=[S]*3)); mn = len(g.n)-1
        pp = parts[par][1] if par else (0, 0, 0)
        g.n.append(dict(name=k, translation=[float(a-b) for a, b in zip(piv, pp)], children=[mn])); ids[k] = len(g.n)-1
        if par: g.n[ids[par]]['children'].append(ids[k])
    roots = [ids[k] for k, p in parts.items() if not p[0]]
    if piece:
        v, f, n, c, x = shards(whole, dict(pawn=16, king=30, queen=28).get(name[2:], 24), len(name)*7+ord(name[2]))
        mi = g.prim(v, f, n, c, x); g.n.append(dict(name='shards', mesh=mi, scale=[S]*3)); roots.append(len(g.n)-1); tot += len(f)
    p = os.path.join(OUT, name+'.glb'); g.save(p, roots); return f'{name:10s} {tot:6d} tris {os.path.getsize(p)//1024:5d} KB {time.time()-t0:5.1f}s'

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); names = sys.argv[1:] or [*PIECES, *SCENERY]
    with Pool(2) as p:
        for r in p.imap_unordered(make, names): print(r, flush=True)
