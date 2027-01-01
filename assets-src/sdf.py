"""Small signed-distance-field modelling kit.

A shape is a function  P(N,3) -> (d, mat, glow).
  mat : 0 = carved stone, 0.5 = cloth / secondary, 1 = metal / chitin trim
  glow: 0..1 emissive mask
Everything is evaluated with numpy, meshed by marching cubes, then decimated.
"""
import numpy as np
from skimage.measure import marching_cubes
import fast_simplification

F = np.float32

def _wrap(fn, mat=0., glow=0.):
    def s(P):
        d = fn(P).astype(F)
        return d, np.full(len(d), mat, F), np.full(len(d), glow, F)
    return s

def paint(s, mat=None, glow=None):
    def q(P):
        d, m, g = s(P)
        if mat is not None: m = np.full_like(m, mat)
        if glow is not None: g = np.full_like(g, glow)
        return d, m, g
    return q

L = lambda v: np.sqrt((v * v).sum(1))
A = lambda *v: np.array(v, F)

# ---------- primitives
def ball(c, r, mat=0., glow=0.):
    c = A(*c); return _wrap(lambda P: L(P - c) - r, mat, glow)

def ell(c, r, mat=0., glow=0.):
    c, r = A(*c), A(*r)
    def f(P):
        q = P - c
        k0 = L(q / r); k1 = L(q / (r * r))
        return k0 * (k0 - 1) / np.maximum(k1, 1e-6)
    return _wrap(f, mat, glow)

def cone(a, b, ra, rb, mat=0., glow=0.):
    """tapered capsule"""
    a, b = A(*a), A(*b); ba = b - a; l2 = float((ba * ba).sum())
    def f(P):
        t = np.clip(((P - a) @ ba) / l2, 0, 1)
        return L(P - a - t[:, None] * ba) - (ra + (rb - ra) * t)
    return _wrap(f, mat, glow)

def tube(pts, radii, mat=0., glow=0., k=.01, n=0):
    """smooth tapered sweep through points (Catmull-Rom subdivided n times)"""
    pts = np.array(pts, float); radii = np.array(radii, float)
    if n:
        p = np.vstack([2*pts[0]-pts[1], pts, 2*pts[-1]-pts[-2]]); out = []; ro = []
        for i in range(1, len(p) - 2):
            for t in np.arange(0, 1, 1 / n):
                out.append(.5*((2*p[i])+(-p[i-1]+p[i+1])*t+(2*p[i-1]-5*p[i]+4*p[i+1]-p[i+2])*t*t+(-p[i-1]+3*p[i]-3*p[i+1]+p[i+2])*t**3))
                ro.append(radii[i-1] + (radii[i]-radii[i-1])*t)
        pts = np.vstack(out + [pts[-1]]); radii = np.array(ro + [radii[-1]])
    return U(*[cone(pts[i], pts[i+1], radii[i], radii[i+1], mat, glow) for i in range(len(pts)-1)], k=k)

def box(c, h, r=.01, mat=0., glow=0.):
    c, h = A(*c), A(*h)
    def f(P):
        q = np.abs(P - c) - h + r
        return L(np.maximum(q, 0)) + np.minimum(q.max(1), 0) - r
    return _wrap(f, mat, glow)

def cyl(c, r, h, rd=.005, mat=0., glow=0., n=0, r2=None):
    """vertical (y) cylinder / n-gon prism / frustum, half-height h"""
    c = A(*c)
    def f(P):
        q = P - c
        if n:
            a = np.arctan2(q[:, 2], q[:, 0]); s = 2*np.pi/n
            a = (a + s/2) % s - s/2
            rad = np.hypot(q[:, 0], q[:, 2]) * np.cos(a)
        else: rad = np.hypot(q[:, 0], q[:, 2])
        R = r if r2 is None else r + (r2 - r) * np.clip(q[:, 1]/(2*h)+.5, 0, 1)
        dx = rad - R + rd; dy = np.abs(q[:, 1]) - h + rd
        return np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - rd
    return _wrap(f, mat, glow)

def ring(c, R, r, mat=0., glow=0., flat=1.):
    """torus round y; flat<1 squashes it vertically"""
    c = A(*c)
    def f(P):
        q = P - c
        return np.hypot(np.hypot(q[:, 0], q[:, 2]) - R, q[:, 1] / flat) * min(1, flat) - r * min(1, flat)
    return _wrap(f, mat, glow)

def _poly2(x, y, V):
    d = np.full(len(x), 1e9, F); s = np.ones(len(x), F); n = len(V); j = n - 1
    for i in range(n):
        ex, ey = V[j] - V[i]; wx = x - V[i][0]; wy = y - V[i][1]
        t = np.clip((wx*ex + wy*ey) / max(ex*ex + ey*ey, 1e-12), 0, 1)
        d = np.minimum(d, (wx-ex*t)**2 + (wy-ey*t)**2)
        c1 = y >= V[i][1]; c2 = y < V[j][1]; c3 = ex*wy > ey*wx
        s = np.where((c1 & c2 & c3) | (~c1 & ~c2 & ~c3), -s, s); j = i
    return s * np.sqrt(d)

def lathe(prof, mat=0., glow=0., folds=0, amp=0., y0=0., y1=1., phase=0., tw=0., sq=1.):
    """revolve an (r,y) outline. folds adds drapery that deepens toward y0. sq squashes z"""
    V = np.array([(0, prof[0][1])] + list(prof) + [(0, prof[-1][1])], F)
    def f(P):
        r = np.hypot(P[:, 0], P[:, 2] / sq); y = P[:, 1]
        if folds:
            a = np.arctan2(P[:, 2] / sq, P[:, 0])
            w = np.clip((y1 - y) / (y1 - y0), 0, 1) ** 1.3
            v = np.sin(a*folds + phase + tw*y) + .35*np.sin(a*(folds*2+1) + 1.7 + tw*y*2)
            r = r - amp * w * v
        return _poly2(r, y, V) * (.8 if folds else .95) * min(1, sq + .1)
    return _wrap(f, mat, glow)

def plate(poly, th, mat=0., glow=0., edge=0., rd=.004):
    """extrude an xy polygon along z; edge>0 thins the plate to a blade near its outline"""
    V = np.array(poly, F)
    def f(P):
        e = _poly2(P[:, 0], P[:, 1], V)
        t = th if not edge else np.minimum(th, .003 + th * np.clip(-e / edge, 0, 1))
        dz = np.abs(P[:, 2]) - t
        a, b = e + rd, dz + rd
        return (np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - rd) * (.8 if edge else 1)
    return _wrap(f, mat, glow)

# ---------- operators
def U(*ss, k=0.):
    def f(P):
        d, m, g = ss[0](P)
        for s in ss[1:]:
            e, n, h = s(P); c = e < d
            m = np.where(c, n, m); g = np.where(c, h, g)
            if k > 0:
                q = np.maximum(k - np.abs(d - e), 0) / k
                d = np.minimum(d, e) - q*q*k*.25
            else: d = np.minimum(d, e)
        return d, m, g
    return f

def cut(a, *bs, k=.006, mat=None, glow=None):
    """a minus bs; the carved skin can take its own mat / glow"""
    def f(P):
        d, m, g = a(P)
        for b in bs:
            e = -b(P)[0]; c = e > d
            if mat is not None: m = np.where(c, F(mat), m)
            if glow is not None: g = np.where(c, F(glow), g)
            q = np.maximum(k - np.abs(d - e), 0) / k
            d = np.maximum(d, e) + q*q*k*.25
        return d, m, g
    return f

def both(a, b):
    def f(P):
        d, m, g = a(P); return np.maximum(d, b(P)[0]), m, g
    return f

def T(s, t=(0, 0, 0), r=(0, 0, 0), sc=1.):
    """scale, rotate (xyz degrees, applied z then x then y), translate"""
    x, y, z = np.radians(r); c, n = np.cos, np.sin
    Rx = np.array([[1,0,0],[0,c(x),-n(x)],[0,n(x),c(x)]]); Ry = np.array([[c(y),0,n(y)],[0,1,0],[-n(y),0,c(y)]])
    Rz = np.array([[c(z),-n(z),0],[n(z),c(z),0],[0,0,1]])
    M = (Ry @ Rx @ Rz).astype(F); t = A(*t)
    def f(P):
        d, m, g = s(((P - t) @ M) / F(sc)); return d * F(sc), m, g
    return f

def mir(s):
    def f(P):
        Q = P.copy(); Q[:, 0] = np.abs(Q[:, 0]); return s(Q)
    return f

def flip(s):
    def f(P):
        Q = P.copy(); Q[:, 0] = -Q[:, 0]; return s(Q)
    return f

def spin(s, n, off=0.):
    """n copies around y; s is modelled along +x"""
    def f(P):
        a = np.arctan2(P[:, 2], P[:, 0]) - off; st = 2*np.pi/n
        a = (a + st/2) % st - st/2; r = np.hypot(P[:, 0], P[:, 2])
        return s(np.stack([r*np.cos(a), P[:, 1], r*np.sin(a)], 1).astype(F))
    return f

def _hash(i):
    i = i.astype(np.int64); h = (i[:, 0]*374761393 + i[:, 1]*668265263 + i[:, 2]*2147483647) & 0xffffffff
    h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
    return ((h ^ (h >> 16)) & 0xffff).astype(F) / 32768 - 1

def noise(P):
    i = np.floor(P); f = P - i; f = f*f*(3-2*f); r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1-f[:, 0])*(f[:, 1] if dy else 1-f[:, 1])*(f[:, 2] if dz else 1-f[:, 2])
                r = r + w*_hash(i + A(dx, dy, dz))
    return r

def rough(s, amp=.004, freq=14):
    def f(P):
        d, m, g = s(P)
        near = np.abs(d) < .05
        if near.any():
            Q = P[near]; n = noise(Q*freq) + .5*noise(Q*freq*2.3)
            d = d.copy(); d[near] += F(amp) * n * (1 - .75*m[near])
        return d, m, g
    return f

# ---------- meshing
def field(s, lo, hi, h, B=8):
    lo = np.array(lo, F); n = np.ceil((np.array(hi) - lo) / h / B).astype(int)
    N = n * B + 1; vol = np.full(N, 1., F)
    ax = [np.arange(k) for k in n]
    C = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    dc = s((lo + (C + .5) * B * h).astype(F))[0]
    keep = np.abs(dc) < B * h * 1.25
    for c, d in zip(C[~keep], dc[~keep]):
        vol[c[0]*B:c[0]*B+B+1, c[1]*B:c[1]*B+B+1, c[2]*B:c[2]*B+B+1] = np.sign(d)*h*2
    o = np.stack(np.meshgrid(*[np.arange(B+1)]*3, indexing='ij'), -1).reshape(-1, 3)
    K = C[keep]
    for i in range(0, len(K), 400):
        k = K[i:i+400]; P = (lo + (k[:, None]*B + o[None]).reshape(-1, 3) * h).astype(F)
        v = s(P)[0].reshape(-1, B+1, B+1, B+1)
        for c, q in zip(k, v):
            vol[c[0]*B:c[0]*B+B+1, c[1]*B:c[1]*B+B+1, c[2]*B:c[2]*B+B+1] = q
    return vol

def bounds(s, lo=(-.75, -.1, -.75), hi=(.75, 2.1, .75), h=.03):
    g = np.stack(np.meshgrid(*[np.arange(a, b, h) for a, b in zip(lo, hi)], indexing='ij'), -1).reshape(-1, 3).astype(F)
    q = g[s(g)[0] < h]
    return q.min(0) - h, q.max(0) + h

def grad(s, P, e=.004):
    g = np.stack([s(P + A(*(e*np.eye(3)[i])))[0] - s(P - A(*(e*np.eye(3)[i])))[0] for i in range(3)], 1)
    return g / np.maximum(L(g), 1e-6)[:, None]

def skin(ao, wear, m, g):
    """8 channels: ao, wear, cloth, metal | glow, 0, 0, 1"""
    z = np.zeros_like(g); return np.stack([ao, wear, (np.abs(m-.5) < .2)*1., (m > .75)*1., g, z, z, z+1], 1)

def mesh(s, whole, h, tris, floor=True):
    """-> verts, faces, normals, rgba(ao, wear, mat, glow)"""
    lo, hi = bounds(s)
    vol = field(s, lo, hi, h)
    v, f, _, _ = marching_cubes(vol, 0, spacing=(h,)*3, gradient_direction='ascent')
    v = (v + lo).astype(F); f = f.astype(np.int32)
    if len(f) > tris:
        v, f = fast_simplification.simplify(v, f, target_reduction=1 - tris/len(f), agg=4)
    v = v.astype(F); n = grad(s, v)
    # keep winding consistent with the field gradient
    fn = np.cross(v[f[:, 1]]-v[f[:, 0]], v[f[:, 2]]-v[f[:, 0]])
    if (fn * n[f[:, 0]]).sum(1).mean() < 0: f = f[:, ::-1]
    _, mt, gl = s(v)
    occ = 0
    for i, t in enumerate((.015, .035, .07, .13, .22)):
        q = v + n*t; d = whole(q)[0]
        if floor: d = np.minimum(d, q[:, 1] + .01)
        occ = occ + np.clip((t - d)/t, 0, 1) * (.3, .25, .2, .15, .1)[i]
    ao = np.clip(1 - 1.05*occ, .05, 1)
    e = .012; lap = sum(s(v + A(*(sg*e*np.eye(3)[i])))[0] for i in range(3) for sg in (1, -1)) / e
    wear = np.clip(.5 + lap*.35, 0, 1)
    return v, f, n, skin(ao, wear, mt, gl)
