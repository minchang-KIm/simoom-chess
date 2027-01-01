"""The twelve statues of SIMOOM. Two original peoples:

  w  HALITE  - salt-desert nomads: carved salt stone, sail cloth, copper sun-dials
  b  NOCTRA  - a hive people from the caverns below: basalt chitin, coral antlers, cold glow

Every piece faces +Z, stands on y=0, one board square = 1 unit.
Each part: name -> (parent, pivot, shape). Parts are rigid; the game animates the pivots.
"""
from sdf import *
from math import sin, cos, pi

STONE, CLOTH, METAL = 0., .5, 1.

# ---------------------------------------------------------------- plinths
def plinth_w(r=.34):
    b = lathe([(r, 0), (r, .035), (r-.02, .045), (r-.02, .085), (r-.05, .1), (r-.05, .125), (r-.07, .135)])
    notch = spin(box((r, .065, 0), (.03, .014, .012), .003), 24)
    return U(cut(b, notch), ring((0, .1, 0), r-.03, .011, METAL))

def plinth_b(r=.34):
    # basalt columns of uneven height
    cols = []
    for i in range(7):
        for j in range(7):
            x = (i-3)*.112 + (j % 2)*.056; z = (j-3)*.097
            q = np.hypot(x, z)
            if q < r - .035:
                hh = .045 + .012*((i*5+j*3) % 4) + (.03 if q < .2 else 0)
                cols.append(cyl((x, hh, z), .054, hh, .008, n=6))
    return U(U(*cols), cyl((0, .03, 0), r-.085, .034, .01, glow=.8))

# ---------------------------------------------------------------- shared anatomy
def arm(sh, el, ha, r=.036, mat=STONE, cuff=METAL):
    e, h = np.array(el), np.array(ha); m = e + (h-e)*.62
    return U(tube([sh, el, ha], [r*1.15, r*.88, r*.7], mat, k=.02), ball(ha, r*.95, mat),
             cone(tuple(e + (h-e)*.3), tuple(m), r*1.08, r*1.0, cuff), k=.008)

def cape(y0, y1, w0, w1, z, th=.012, n=7, sweep=.1, mat=CLOTH):
    """hanging cloth behind the figure"""
    def f(P):
        t = np.clip((y1 - P[:, 1])/(y1-y0), 0, 1); w = w1 + (w0-w1)*t
        zz = z - sweep*t**1.6 + .02*t*np.sin(P[:, 0]*n*2*pi) + .35*P[:, 0]**2
        hem = y0 + .02*np.abs(np.sin(P[:, 0]*18))
        d = np.maximum(np.maximum(np.abs(P[:, 0])-w, np.abs(P[:, 2]-zz)-th), np.maximum(hem-P[:, 1], P[:, 1]-y1))
        return d*.62
    return _w(f, mat)
from sdf import _wrap as _w

def veil_head(y, r=.062, z=0.):
    """wrapped turban over a blank visor with one vertical amber slit"""
    skull = ell((0, y, z), (r, r*1.22, r*1.08))
    wraps = U(*[T(ring((0, 0, 0), r*(1.02-.10*i), r*.27, CLOTH), (0, y+r*(.42+.34*i), z-.004), (14-9*i, 0, (-1)**i*9)) for i in range(4)], ell((0, y+r*1.12, z), (r*.8, r*.62, r*.8), CLOTH), k=.008)
    visor = cut(ell((0, y-r*.12, z+r*.42), (r*.72, r*.98, r*.78), METAL), box((0, y-r*.05, z+r*1.25), (r*.07, r*.55, r*.4), .002), k=.003, mat=1, glow=1)
    scarf = U(ring((0, y-r*1.15, z), r*.95, r*.36, CLOTH), ring((0, y-r*1.5, z), r*1.2, r*.34, CLOTH), k=.012)
    return U(skull, wraps, visor, scarf, k=.004)

def hive_head(y, z=0., s=1., eyes=3):
    """long swept wedge skull, split jaw, a cluster of lamps"""
    h = [tube([(0, 0, .05), (0, .05, -.03), (0, .1, -.13)], [.05, .062, .022], k=.03, n=3),
         mir(tube([(.02, -.01, .06), (.052, -.035, .1), (.018, -.075, .115)], [.02, .014, .004], METAL, n=3)),
         mir(tube([(.03, .06, -.02), (.05, .11, -.07), (.045, .14, -.15)], [.014, .011, .003], METAL, n=3))]
    lamps = [mir(ell((.026+.012*i, .022+.022*i, .083-.026*i), (.013-.002*i, .011-.002*i, .012), METAL, 1)) for i in range(eyes)]
    return T(U(U(*h, k=.012), *lamps), (0, y, z), sc=s)

def sun(c, R, rays=12, th=.012, hole=.45):
    """copper sun-dial disc facing +z"""
    d = U(T(cut(cyl((0, 0, 0), R*.74, th, .004, METAL), cyl((0, 0, 0), R*hole, 1)), r=(90, 0, 0)),
          T(ring((0, 0, 0), R*.76, th*1.5, METAL), r=(90, 0, 0)),
          T(spin(cone((R*.74, 0, 0), (R, 0, 0), R*.07, R*.012, METAL), rays), r=(90, 0, 0)))
    return T(d, c)

# ---------------------------------------------------------------- HALITE
def w_pawn():
    robe = lathe([(.2, .13), (.17, .2), (.125, .33), (.095, .42), (.1, .5), (.06, .58)], CLOTH, folds=9, amp=.014, y0=.13, y1=.45, sq=.85)
    torso = U(ell((0, .5, 0), (.108, .125, .078)), ell((0, .5, .03), (.082, .095, .06), METAL), k=.004)
    sash = T(ring((0, 0, 0), .098, .017, METAL, flat=1.6), (0, .405, 0), (6, 0, 0))
    pads = mir(U(ell((.118, .575, 0), (.052, .04, .056), METAL), ell((.128, .55, 0), (.055, .03, .058)), k=.004))
    body = U(plinth_w(.3), robe, torso, sash, pads, cape(.15, .58, .17, .085, -.07), k=.006)
    shield = U(T(cut(ell((0, 0, 0), (.135, .135, .035)), ell((0, 0, -.03), (.125, .125, .03))), (0, 0, 0)),
               T(ring((0, 0, 0), .13, .011, METAL), r=(90, 0, 0)), ball((0, 0, .03), .028, METAL),
               T(spin(cone((.045, 0, 0), (.112, 0, 0), .008, .004, METAL), 9), (0, 0, .027), (90, 0, 0)), k=.004)
    spear = U(cone((0, -.4, 0), (0, .36, 0), .0125, .0115, CLOTH), ring((0, .34, 0), .014, .008, METAL),
              T(plate([(0, .5-.02), (.034, .37), (.012, .33), (-.012, .33), (-.034, .37)], .011, METAL, edge=.02), (0, .02, 0)))
    return dict(body=('', (0, 0, 0), body), head=('body', (0, .62, 0), veil_head(.69)),
                armL=('body', (.12, .57, 0), U(arm((.12, .57, 0), (.165, .47, .05), (.11, .45, .13)), T(shield, (.1, .44, .165), (0, 12, 0)))),
                armR=('body', (-.12, .57, 0), U(arm((-.12, .57, 0), (-.18, .47, .02), (-.19, .5, .12)), T(spear, (-.19, .54, .125)))))

def w_rook():
    """a walking salt citadel"""
    def wall(P0, r, y, h, n=8): return cyl((0, y, 0), r, h, .012, n=n)
    keep = U(cyl((0, .55, 0), .235, .2, .012, n=8, r2=.185), cyl((0, .775, 0), .225, .035, .008, n=8), cyl((0, .37, 0), .27, .04, .012, n=8), k=.012)
    keep = cut(keep, cyl((0, .87, 0), .165, .1, .005, n=8), k=.004)
    merl = spin(box((.2, .845, 0), (.024, .045, .036), .007), 8, pi/8)
    win = T(spin(U(box((.24, .56, 0), (.06, .045, .013), .004), T(cyl((0, 0, 0), .013, .06), (.24, .605, 0), (0, 0, 90))), 4), r=(0, 45, 0))
    gate = U(box((0, .5, .24), (.045, .07, .06), .004), T(cyl((0, 0, 0), .045, .06), (0, .57, .24), (90, 0, 0)))
    keep = cut(keep, win, gate, k=.004, glow=.9)
    ribs = spin(cone((.262, .4, 0), (.205, .75, 0), .016, .013, METAL), 8, pi/8)
    dome = U(lathe([(.115, .78), (.13, .84), (.105, .92), (.05, .97), (.018, 1.02)], CLOTH, folds=10, amp=.006, y0=.78, y1=1.02), cone((0, 1., 0), (0, 1.12, 0), .01, .006, METAL), sun((0, 1.13, 0), .05, 8, .006))
    bridge = U(*[box((0, .39+.022*i, .262), (.055, .008, .012), .003, METAL) for i in range(3)])
    body = U(keep, merl, ribs, dome, bridge, spin(ball((.21, .33, 0), .062, METAL), 4, pi/4), k=.004)
    parts = dict(body=('', (0, .33, 0), body))
    for nme, sx, sz in (('legFL', 1, 1), ('legFR', -1, 1), ('legBL', 1, -1), ('legBR', -1, -1)):
        x, z = sx*.15, sz*.15
        leg = U(tube([(x, .33, z), (x*1.65, .4, z*1.65), (x*1.8, .3, z*1.8)], [.05, .058, .036], k=.02),
                ell((x*1.72, .38, z*1.72), (.05, .036, .05), METAL),
                cone((x*1.8, .3, z*1.8), (x*1.75, .06, z*1.75), .04, .05), ring((x*1.77, .17, z*1.77), .045, .011, METAL),
                T(cyl((0, .03, 0), .082, .03, .008, n=6), (x*1.75, 0, z*1.75)), k=.01)
        parts[nme] = ('body', (x, .33, z), leg)
    ram = U(cone((0, .43, .2), (0, .43, .4), .03, .034, CLOTH), cone((0, .43, .39), (0, .43, .47), .058, .03, METAL),
            T(ring((0, 0, 0), .04, .012, METAL), (0, .43, .3), (90, 0, 0)), k=.006)
    parts['ram'] = ('body', (0, .43, .2), ram)
    return parts

def w_knight():
    """nomad lancer on a long-horned salt antelope"""
    trunk = U(ell((0, .5, -.12), (.105, .115, .13)), ell((0, .52, .08), (.1, .125, .125)), ell((0, .5, -.02), (.09, .1, .16)), ell((0, .62, .13), (.065, .1, .07)), k=.06)
    cloth = lathe([(.17, .33), (.155, .45), (.12, .59), (.07, .63)], CLOTH, folds=11, amp=.012, y0=.33, y1=.6, sq=1.25)
    cloth = T(both(cloth, box((0, .5, 0), (.3, .2, .12), .01)), (0, 0, -.03))
    girth = T(ring((0, 0, 0), .128, .013, METAL), (0, .52, .115), (78, 0, 0))
    tail = tube([(0, .56, -.23), (0, .52, -.3), (0, .38, -.31)], [.022, .016, .03], CLOTH, n=3)
    rider = U(ell((0, .74, -.05), (.07, .1, .055)), ell((0, .75, -.035), (.058, .078, .052), METAL), mir(ell((.078, .8, -.05), (.036, .03, .04), METAL)),
              mir(tube([(.05, .65, -.04), (.125, .58, .03), (.125, .44, .0)], [.04, .036, .024], CLOTH, n=2)), T(cape(.42, .82, .13, .06, 0, sweep=.16), (0, 0, -.1)), T(veil_head(0, .046), (0, .885, -.045)), k=.01)
    body = U(U(trunk, cloth, girth, tail, k=.006), rider)
    neck = U(tube([(0, .6, .13), (0, .74, .2), (0, .86, .235)], [.078, .058, .046], k=.03, n=3),
             tube([(0, .875, .225), (0, .855, .3), (0, .8, .385)], [.05, .04, .024], k=.03, n=2), ell((0, .79, .385), (.022, .018, .02), METAL),
             mir(plate_ear()), k=.012)
    horns = mir(tube([(.02, .9, .215), (.05, 1.02, .16), (.075, 1.15, .06), (.08, 1.24, -.07)], [.02, .016, .011, .003], METAL, n=5))
    rings = mir(U(*[ball((.022+.0065*i, .915+.025*i, .21-.011*i), .021-.0009*i, METAL) for i in range(6)]))
    bridle = U(T(ring((0, 0, 0), .04, .007, METAL), (0, .84, .315), (60, 0, 0)), tube([(0, .8, .255), (0, .72, .27), (0, .64, .22)], [.02, .026, .012], CLOTH, n=2), mir(ball((.042, .875, .25), .0095, METAL, 1)))
    mane = U(*[T(plate([(-.02, 0), (.03, 0), (.0, .055)], .011, CLOTH), (0, .64+.045*i, .085+.026*i), (0, 90, 25)) for i in range(6)])
    head = U(neck, horns, rings, bridle, mane, k=.004)
    parts = dict(body=('', (0, .5, -.12), U(body)), head=('body', (0, .62, .13), head))
    for nme, sx, z, bk in (('legFL', 1, .13, 0), ('legFR', -1, .13, 0), ('legBL', 1, -.17, 1), ('legBR', -1, -.17, 1)):
        x = sx*.065; kz = -.05 if bk else .025
        parts[nme] = ('body', (x, .48, z), U(tube([(x, .48, z), (x*1.05, .27, z+kz*(-.4 if bk else 1)), (x*1.05, .17, z+kz), (x*1.05, .045, z+kz*.2)], [.062, .03, .023, .019], k=.02),
                      cone((x*1.05, .045, z+kz*.2), (x*1.05, .012, z+kz*.2+.014), .026, .032, METAL), ring((x*1.05, .19, z+kz*.9), .025, .008, METAL), k=.006))
    lance = U(cone((-.15, .68, -.32), (-.15, .74, .42), .013, .012, CLOTH), T(plate([(0, .13), (.03, .02), (0, -.02), (-.03, .02)], .012, METAL, edge=.02), (-.15, .742, .43), (85, 0, 0)),
              arm((-.085, .8, -.05), (-.15, .72, -.06), (-.15, .72, .05), .026), T(plate([(0, 0), (0, .1), (-.16, .07), (-.12, .045), (-.17, .01)], .006, CLOTH), (-.15, .75, .3), (0, -90, 0)))
    parts['armR'] = ('body', (-.085, .8, -.05), lance)
    return parts
def plate_ear(): return T(ell((0, 0, 0), (.016, .05, .012)), (.062, .905, .2), (-20, 0, -62))

def seed_blade(R):
    """one maple-seed rotor blade along +x"""
    pts = [(.03, .012), (.12*R/.5, .02), (.3*R/.5, .06), (.45*R/.5, .065), (R, .02), (R*.96, -.015), (.3*R/.5, -.022), (.03, -.014)]
    pl = plate(pts, .0075, CLOTH, edge=.03)
    veins = U(*[cone((.05, 0, 0), (R*(.55+.1*i), .05-.012*i, 0), .008, .003, METAL) for i in range(4)])
    return T(U(pl, veins, ell((.045, 0, 0), (.045, .021, .02), METAL), k=.004), r=(82, 0, 0))

def w_bishop():
    """a crewed 'samara' - seed-pod flyer with the bishop's slit as its canopy"""
    pod = lathe([(.03, .33), (.1, .4), (.145, .52), (.14, .64), (.095, .76), (.04, .85), (.02, .9)], STONE, sq=1.12)
    slit = T(box((0, 0, 0), (.022, .17, .14), .004), (.05, .72, .16), (0, 0, -38))
    ribs = U(*[T(ring((0, 0, 0), r, .008, METAL), (0, y, 0), (0, 0, 0)) for y, r in ((.44, .122), (.54, .15), (.65, .14))])
    seams = spin(tube([(.03, .33, 0), (.108, .4, 0), (.152, .52, 0), (.146, .64, 0), (.1, .76, 0), (.045, .85, 0)], [.006]*6, METAL, n=3), 6)
    pod = cut(U(pod, ribs, seams, k=.003), slit, k=.004, glow=1)
    keel = T(plate([(0, .12), (-.2, .2), (-.27, .1), (-.2, .07), (-.1, -.02), (0, -.06)], .01, CLOTH, edge=.03), (0, .5, -.1), (0, 90, 0))
    keel = T(plate([(.05, .1), (.23, .2), (.3, .12), (.2, .06), (.1, -.04), (.04, -.08)], .012, CLOTH, edge=.03), (0, .5, -.07), (0, 90, 0))
    skids = mir(tube([(.09, .42, .03), (.19, .3, .05), (.2, .17, .09), (.15, .1, .16)], [.02, .016, .013, .006], METAL, n=4))
    skid2 = tube([(0, .4, -.08), (0, .24, -.14), (0, .11, -.2)], [.018, .014, .006], METAL, n=3)
    mast = U(cone((0, .85, 0), (0, 1.12, 0), .016, .012, METAL), ball((0, 1.14, 0), .024, METAL, .4))
    fins = mir(T(plate([(0, .03), (.13, .055), (.16, .02), (.1, -.02), (0, -.03)], .008, CLOTH, edge=.02), (.13, .56, -.02), (70, 0, 0)))
    body = U(pod, keel, skids, skid2, mast, fins, k=.008)
    gun = U(mir(cone((.04, .4, .12), (.035, .37, .3), .015, .009, METAL)), ball((0, .4, .1), .05, METAL), mir(ball((.035, .37, .3), .012, METAL, 1)), k=.01)
    ra = T(spin(seed_blade(.5), 3), (0, .98, 0)); rb = T(flip(spin(seed_blade(.42), 3)), (0, 1.09, 0))
    return dict(body=('', (0, .6, 0), body), gun=('body', (0, .4, .1), gun),
                rotorA=('body', (0, .98, 0), U(ra, cyl((0, .98, 0), .034, .02, .006, METAL))), rotorB=('body', (0, 1.09, 0), U(rb, cyl((0, 1.09, 0), .028, .017, .006, METAL))))

def sabre(L0=.42, flipz=1):
    out, inn = [], []
    for i in range(11):
        t = i/10; x = .13*sin(t*1.9)*flipz; y = L0*t; w = .021*(1 - t**3) + .008*sin(t*pi)
        out.append((x+w, y)); inn.append((x-w, y))
    return U(plate(out + inn[::-1], .009, METAL, edge=.016), T(ring((0, 0, 0), .026, .009, METAL), (0, -.005, 0)), cone((0, -.09, 0), (0, 0, 0), .012, .013, CLOTH))

def w_queen():
    """the wind-caller: twin sabres and a sail fan"""
    robe = lathe([(.27, .13), (.225, .19), (.16, .36), (.105, .56), (.072, .72), (.085, .8), (.05, .92)], CLOTH, folds=11, amp=.022, y0=.13, y1=.72, tw=2.2, sq=.95)
    over = lathe([(.215, .36), (.16, .5), (.095, .7), (.083, .76)], STONE, folds=6, amp=.02, y0=.36, y1=.74, phase=.6)
    over = cut(over, lathe([(.2, .34), (.145, .49), (.08, .7), (.06, .8)], folds=6, amp=.02, y0=.36, y1=.74, phase=.6), box((0, .4, .2), (.05, .4, .2)), k=.005)
    torso = U(ell((0, .84, 0), (.083, .115, .062)), ell((0, .87, .025), (.07, .068, .052), METAL), k=.006)
    belt = U(T(ring((0, 0, 0), .078, .015, METAL, flat=1.5), (0, .735, 0)), T(ball((0, 0, 0), .022, METAL, .8), (0, .735, .08)))
    pads = mir(U(T(ell((0, 0, 0), (.06, .02, .05), METAL), (.115, .925, 0), (0, 0, -20)), T(ell((0, 0, 0), (.05, .02, .044)), (.105, .955, 0), (0, 0, -24)), k=.004))
    ribs = []
    for i in range(9):
        a = (i-4)*.33; R = .5 - .012*abs(i-4)**1.6
        ribs.append(cone((.03*sin(a), .83+.03*cos(a), -.085), (R*sin(a), .83+R*cos(a), -.15), .012, .006, METAL)); ribs.append(ball((R*sin(a), .83+R*cos(a), -.15), .014, METAL))
    def web(P):
        x, y = P[:, 0], P[:, 1]-.83; r = np.hypot(x, y); a = np.arctan2(x, y)
        R = .455 - .045*np.abs(np.sin(a/.33*pi)) ; z = -.085 - .13*r + .012*np.cos(a/.33*2*pi)*np.minimum(r*4, 1)
        return np.maximum(np.maximum(r-R, .12-r), np.maximum(np.abs(P[:, 2]-z)-.007, (np.abs(a)-1.33)*r))*.75
    fan = U(_w(web, CLOTH), *ribs)
    body = U(plinth_w(.345), robe, over, torso, belt, pads, fan, k=.006)
    crest = U(veil_head(1.05, .058), T(sun((0, 0, 0), .115, 14, .008, .55), (0, 1.13, -.035)), mir(tube([(.045, 1.1, .02), (.1, 1.2, .0), (.085, 1.31, -.02)], [.014, .011, .003], METAL, n=4)), ball((0, 1.135, .055), .014, METAL, 1), k=.003)
    aL = U(arm((.11, .92, 0), (.2, .8, .02), (.235, .8, .15), .03), T(sabre(.44, 1), (.235, .8, .16), (22, 0, -18)))
    aR = U(arm((-.11, .92, 0), (-.2, .8, .02), (-.235, .8, .15), .03), T(sabre(.44, -1), (-.235, .8, .16), (22, 0, 18)))
    return dict(body=('', (0, 0, 0), body), head=('body', (0, .98, 0), crest), armL=('body', (.11, .92, 0), aL), armR=('body', (-.11, .92, 0), aR))

def w_king():
    """the dial-bearer: a robed elder under a great sun-dial"""
    robe = lathe([(.29, .13), (.27, .2), (.215, .42), (.17, .64), (.15, .8), (.16, .92), (.08, 1.04)], CLOTH, folds=12, amp=.02, y0=.13, y1=.85, sq=.85)
    coat = lathe([(.27, .3), (.21, .5), (.175, .72), (.175, .92), (.1, 1.05)], STONE, folds=7, amp=.014, y0=.3, y1=.9, phase=.4, sq=.88)
    coat = cut(coat, plate([(-.035, 1.0), (.035, 1.0), (.11, .2), (-.11, .2)], .5), k=.01)
    trim = mir(tube([(.04, .99, .105), (.062, .75, .155), (.11, .31, .235)], [.013, .013, .015], METAL, n=4))
    pend = U(*[ball((0, .9-.05*i, .125+.012*i), .018 if i % 2 else .013, METAL) for i in range(5)], T(cyl((0, 0, 0), .04, .012, .004, METAL, n=8), (0, .63, .19), (75, 0, 0)))
    mantle = U(lathe([(.225, .93), (.23, .96), (.17, 1.04), (.07, 1.1)], STONE, folds=10, amp=.01, y0=.92, y1=1.08, sq=.8), T(ring((0, 0, 0), .2, .013, METAL), (0, .965, 0)))
    dial = U(sun((0, 1.2, -.13), .4, 24, .014, .6), T(ring((0, 0, 0), .2, .008, METAL), (0, 1.2, -.13), (90, 0, 0)),
             *[cone((.17*cos(a), 1.2+.17*sin(a), -.13), (.23*cos(a), 1.2+.23*sin(a), -.13), .009, .009, METAL, .9) for a in np.arange(8)*pi/4],
             cone((0, .95, -.12), (0, 1.02, -.13), .03, .02, METAL))
    body = U(plinth_w(.36), robe, coat, trim, pend, mantle, dial, cape(.14, .98, .27, .17, -.12, sweep=.14), k=.006)
    crown = U(veil_head(1.19, .068), T(ring((0, 0, 0), .078, .015, METAL, flat=1.4), (0, 1.245, 0)), T(spin(cone((.078, 0, 0), (.098, .075, 0), .012, .003, METAL), 8), (0, 1.255, 0)),
              T(plate([(-.045, 0), (.05, 0), (-.035, .19)], .009, METAL, edge=.02), (0, 1.3, 0), (0, 90, 0)), ball((0, 1.26, .083), .015, METAL, 1),
              lathe([(.05, 1.02), (.045, 1.08), (.03, 1.14)], CLOTH, folds=9, amp=.006, y0=1.0, y1=1.1), k=.003)
    maul = U(cone((0, -.62, 0), (0, .32, 0), .0165, .0155, CLOTH), *[ring((0, -.3+.2*i, 0), .017, .008, METAL) for i in range(4)],
             T(cyl((0, 0, 0), .055, .1, .012, STONE, n=6), (0, .37, 0), (90, 0, 0)), T(ring((0, 0, 0), .058, .012, METAL), (0, .37, .07), (90, 0, 0)), T(ring((0, 0, 0), .058, .012, METAL), (0, .37, -.07), (90, 0, 0)),
             cyl((0, .46, 0), .03, .06, .004, METAL, .85, n=6, r2=.004))
    return dict(body=('', (0, 0, 0), body), head=('body', (0, 1.1, 0), crown),
                armR=('body', (-.17, 1.0, 0), U(arm((-.17, 1., 0), (-.29, .84, .03), (-.34, .8, .16), .045, CLOTH), T(maul, (-.345, .83, .17), (0, 0, 5)))),
                armL=('body', (.17, 1.0, 0), U(arm((.17, 1., 0), (.27, .84, .04), (.19, .87, .2), .045, CLOTH), T(cyl((0, 0, 0), .05, .014, .004, METAL, n=12), (.18, .925, .22)), ball((.18, .97, .22), .032, METAL, 1))))

# ---------------------------------------------------------------- NOCTRA
def plates(y0, y1, r0, r1, n, flare=.022, sq=.9, mat=STONE):
    """overlapping carapace skirts"""
    out = []
    for i in range(n):
        t = i/(n-1); y = y0 + (y1-y0)*t; r = r0 + (r1-r0)*t**.8; h = (y1-y0)/n
        out.append(lathe([(r+flare, y), (r+flare*.8, y+h*.25), (r, y+h*.9), (max(r-flare*1.6, .01), y+h*1.5)], mat if i % 2 == 0 else mat, folds=8, amp=.012, y0=y-.1, y1=y+h*2, phase=i*pi, sq=sq))
    return U(*out)

def seams(y0, y1, r0, r1, n, sq=.9):
    return lathe([(r0, y0), (r1, y1)], METAL, .55, sq=sq)

def scythe(L0=.4):
    out, inn = [], []
    for i in range(13):
        t = i/12; a = t*2.0; x = L0*.62*sin(a); y = L0*.62*(1-cos(a))*1.0; w = .032*(1-t)**.7 + .002
        nx, ny = -sin(a), cos(a); out.append((x+nx*w, y+ny*w)); inn.append((x-nx*w*.5, y-ny*w*.5))
    return plate(out + inn[::-1], .012, METAL, edge=.022)

def coral(p, a, L0, r, depth, seed, spread=.5, glow_tip=True):
    """branching antler"""
    rng = np.random.RandomState(seed); out = []
    def go(p, d, L1, r, k):
        q = p + d*L1; out.append(cone(tuple(p), tuple(q), r, r*.72, METAL))
        if k == 0:
            out.append(ball(tuple(q), r*1.15, METAL, 1 if glow_tip else 0)); return
        for s in (-1, 1):
            e = d + s*spread*np.array([rng.uniform(.4, 1), rng.uniform(-.1, .35), rng.uniform(-.5, .5)]); go(q, e/np.linalg.norm(e), L1*rng.uniform(.65, .85), r*.72, k-1)
    go(np.array(p, float), np.array(a, float)/np.linalg.norm(a), L0, r, depth)
    return U(*out, k=.008)

def b_pawn():
    skirt = U(plates(.13, .36, .165, .075, 4), seams(.13, .42, .14, .06, 4))
    torso = U(ell((0, .47, -.005), (.092, .12, .075)), *[T(ell((0, 0, 0), (.075-.012*i, .02, .035), METAL), (0, .53-.045*i, .052), (20, 0, 0)) for i in range(3)], k=.008)
    hump = U(*[T(ell((0, 0, 0), (.1-.015*i, .035, .065)), (0, .565-.055*i, -.05-.01*i), (-38, 0, 0)) for i in range(3)], k=.006)
    pads = mir(tube([(.085, .555, 0), (.15, .59, -.01), (.175, .66, -.04)], [.045, .036, .005], STONE, n=3))
    body = U(plinth_b(.31), skirt, torso, hump, pads, k=.006)
    pav = U(plate([(0, .17), (.075, .12), (.09, 0), (.05, -.14), (0, -.2), (-.05, -.14), (-.09, 0), (-.075, .12)], .017, edge=.05), plate([(0, .12), (.012, 0), (0, -.14), (-.012, 0)], .03, METAL, .9, edge=.01),
            mir(tube([(.075, .12, 0), (.1, .19, .01), (.085, .25, .04)], [.014, .01, .002], METAL, n=3)))
    hook = U(tube([(0, -.36, 0), (.01, 0, .01), (0, .27, 0)], [.011, .015, .012], CLOTH, n=3), T(scythe(.24), (0, .26, 0), (0, -90, 0)), ball((0, .27, 0), .022, METAL, .8))
    return dict(body=('', (0, 0, 0), body), head=('body', (0, .6, 0), hive_head(.66, .015, .95)),
                armL=('body', (.12, .56, 0), U(arm((.12, .56, 0), (.18, .46, .04), (.115, .44, .13), .03), T(pav, (.1, .44, .165), (0, 12, 0)))),
                armR=('body', (-.12, .56, 0), U(arm((-.12, .56, 0), (-.19, .47, .02), (-.185, .5, .12), .03), T(hook, (-.185, .52, .125)))))

def crab_leg(x, y, z, a, R=.36, s=1.):
    c, n = cos(a), sin(a)
    return U(tube([(x, y, z), (c*R*.72, y+.13*s, n*R*.72), (c*R, y-.02, n*R), (c*R*1.12, .0, n*R*1.12)], [.034*s, .04*s, .024*s, .006], STONE, k=.012, n=3), ball((c*R*.72, y+.13*s, n*R*.72), .034*s, METAL), k=.012)

def b_rook():
    """a scuttling hive-spire"""
    def twist(P):
        a = 1.6*P[:, 1]; c, n = np.cos(a), np.sin(a); return np.stack([P[:, 0]*c-P[:, 2]*n, P[:, 1], P[:, 0]*n+P[:, 2]*c], 1).astype(F)
    sp = cyl((0, .6, 0), .235, .3, .02, n=6, r2=.15)
    core = lambda P: (lambda q: (q[0]*.85, q[1], q[2]))(sp(twist(P)))
    cells = []
    for i in range(5):
        y = .43+.095*i; r = .225-.018*i
        cells.append(spin(T(cyl((0, 0, 0), .03-.002*i, .07, .004, n=6), (r, y, 0), (0, 0, 90)), 9, i*pi/9+.35))
    spire = cut(core, *cells, k=.005, glow=.85)
    shell = U(ell((0, .31, 0), (.25, .085, .25)), spin(T(ell((0, 0, 0), (.09, .028, .1), STONE), (.2, .35, 0), (0, 0, -22)), 6), k=.01)
    crown = spin(tube([(.14, .88, 0), (.185, .97, 0), (.15, 1.09, .0)], [.036, .028, .004], METAL, n=3), 6)
    ridge = U(*[tube([(( .235-.09*t)*cos(1.6*(.3+.6*t)*-1+k*pi/3+pi/6)*1.1, .3+.6*t, -(.235-.09*t)*sin(1.6*(.3+.6*t)*1-k*pi/3-pi/6)*1.1) for t in np.linspace(0, 1, 7)], [.013]*7, METAL) for k in range(6)])
    body = U(spire, shell, crown, ell((0, .9, 0), (.1, .06, .1), METAL, .7), k=.008)
    legsA = U(*[crab_leg(cos(a)*.18, .3, sin(a)*.18, a, .4) for a in (.35, pi-.0, -.95+0)]); legsB = U(*[crab_leg(cos(a)*.18, .3, sin(a)*.18, a, .4) for a in (0+.0, pi-.35-.0+.7, pi+.95)])
    legsA = U(*[crab_leg(cos(a)*.18, .3, sin(a)*.18, a, .4) for a in (.38, pi, -.75)]); legsB = U(*[crab_leg(cos(a)*.18, .3, sin(a)*.18, a, .4) for a in (pi-.38, 0-.18, pi+.75)])
    def claw(s):
        c = U(tube([(s*.16, .3, .16), (s*.25, .32, .28), (s*.17, .3, .36)], [.04, .038, .03], STONE, n=3, k=.012),
              tube([(s*.17, .3, .36), (s*.2, .32, .43), (s*.11, .3, .51)], [.045, .034, .004], METAL, n=3), tube([(s*.16, .3, .36), (s*.09, .29, .41), (s*.08, .29, .48)], [.03, .022, .003], METAL, n=3), k=.012)
        return c
    return dict(body=('', (0, .3, 0), body), legsA=('body', (0, .3, 0), legsA), legsB=('body', (0, .3, 0), legsB), armL=('body', (.16, .3, .16), claw(1)), armR=('body', (-.16, .3, .16), claw(-1)))

def b_knight():
    """a burrowing stinger-beast"""
    segs = [T(ell((0, 0, 0), (.15-.012*abs(i-1.2), .075, .085)), (0, .27-.006*i, .13-.105*i), (-16, 0, 0)) for i in range(5)]
    rim = [T(ring((0, 0, 0), .115-.01*abs(i-1.2), .01, METAL), (0, .275-.006*i, .085-.105*i), (74, 0, 0)) for i in range(4)]
    spines = [cone((0, .33, .1-.105*i), (0, .4-.006*i, .06-.105*i), .02, .003, METAL) for i in range(4)]
    glowline = mir(U(*[ell((.115-.01*abs(i-1.2), .285, .125-.105*i), (.014, .01, .022), METAL, 1) for i in range(5)]))
    head = U(T(ell((0, 0, 0), (.12, .06, .09)), (0, .285, .24), (12, 0, 0)), mir(tube([(.05, .27, .3), (.085, .25, .37), (.03, .23, .41)], [.022, .016, .003], METAL, n=3)), mir(ell((.045, .325, .29), (.02, .013, .016), METAL, 1)), mir(ell((.085, .31, .265), (.012, .009, .012), METAL, 1)),
             mir(tube([(.07, .33, .22), (.11, .42, .2), (.09, .5, .12)], [.02, .014, .003], METAL, n=3)), k=.008)
    body = U(U(*segs, k=.012), *rim, *spines, glowline)
    pts = [(0, .27, -.32), (0, .37, -.45), (0, .54, -.52), (0, .73, -.5), (0, .89, -.4), (0, .98, -.25), (0, .97, -.1)]; rr = [.075, .07, .064, .058, .052, .048, .05]
    def seg(i, j, extra=()):
        o = []
        for q in range(i, j):
            a, b = np.array(pts[q]), np.array(pts[q+1]); m = (a+b)/2; o += [cone(tuple(a), tuple(a+(b-a)*.72), rr[q]*.72, rr[q+1]*1.08), ball(tuple(b), rr[q+1]*.6, METAL, .5)]
        return U(*o, *extra, k=.006)
    sting = (ell((0, .96, -.07), (.056, .05, .068)), tube([(0, .95, -.03), (0, .91, .05), (0, .8, .085)], [.032, .02, .002], METAL, n=4), ball((0, .985, -.06), .034, METAL, 1))
    parts = dict(body=('', (0, .27, 0), body), head=('body', (0, .28, .18), head), tail1=('body', pts[0], seg(0, 2)), tail2=('tail1', pts[2], seg(2, 4)), tail3=('tail2', pts[4], seg(4, 6, sting)))
    for nme, s in (('armL', 1), ('armR', -1)):
        parts[nme] = ('body', (s*.1, .27, .2), U(tube([(s*.1, .27, .2), (s*.25, .33, .22), (s*.27, .3, .36)], [.034, .038, .032], n=3, k=.012), ell((s*.265, .3, .39), (.055, .042, .07)),
              tube([(s*.29, .3, .42), (s*.305, .31, .5), (s*.235, .3, .57)], [.034, .026, .003], METAL, n=3), tube([(s*.24, .3, .43), (s*.2, .3, .48), (s*.205, .3, .54)], [.024, .018, .003], METAL, n=3), k=.012))
    def leg(s, z, dz): return U(tube([(s*.11, .25, z), (s*.25, .37, z+dz*.5), (s*.34, .2, z+dz), (s*.39, 0, z+dz*1.3)], [.026, .03, .02, .005], n=3, k=.01), ball((s*.25, .37, z+dz*.5), .025, METAL), k=.008)
    parts['legsA'] = ('body', (0, .27, 0), U(leg(1, .1, .05), leg(-1, -.02, 0), leg(1, -.14, -.05), leg(-1, -.26, -.12)))
    parts['legsB'] = ('body', (0, .27, 0), U(leg(-1, .1, .05), leg(1, -.02, 0), leg(-1, -.14, -.05), leg(1, -.26, -.12)))
    return parts

def b_bishop():
    """a drifting lantern-bell; the bishop's slit is its mouth"""
    bell = lathe([(.17, .55), (.185, .6), (.17, .72), (.125, .84), (.06, .94), (.03, 1.0), (.035, 1.03), (.01, 1.07)], STONE, folds=8, amp=.012, y0=.55, y1=.95)
    bell = cut(bell, lathe([(.14, .5), (.15, .6), (.13, .72), (.07, .82)]), T(box((0, 0, 0), (.02, .16, .15), .004), (.055, .82, .15), (0, 0, -40)), k=.005, glow=.9)
    ribs = spin(tube([(.18, .55, 0), (.196, .62, 0), (.178, .73, 0), (.13, .85, 0), (.06, .95, 0)], [.014, .013, .012, .01, .007], METAL, n=3), 8)
    core = U(ell((0, .62, 0), (.075, .1, .075), METAL, 1), T(ring((0, 0, 0), .165, .016, METAL), (0, .56, 0)))
    horn = mir(tube([(.05, .95, 0), (.12, 1.04, .0), (.1, 1.16, .03)], [.018, .013, .003], METAL, n=4))
    body = U(bell, ribs, core, horn, k=.005)
    halo = U(T(ring((0, 0, 0), .3, .011, METAL)), spin(T(plate([(0, .022), (.13, .012), (.17, -.045), (.1, -.018), (0, -.022)], .008, METAL, edge=.014), (.29, 0, 0), (90, 0, 0)), 6), spin(cone((.3, 0, 0), (.3, .05, 0), .012, .004, METAL, .8), 6, pi/6))
    halo2 = U(T(ring((0, 0, 0), .235, .008, METAL)), spin(ball((.235, 0, 0), .02, METAL, 1), 5))
    def tent(n, off, L0, r):
        o = []
        for i in range(n):
            a = off + i*2*pi/n; c, q = cos(a), sin(a)
            o.append(tube([(c*r, .56, q*r), (c*(r+.03), .42, q*(r+.03)), (c*r*.7, .3, q*r*.7), (c*(r*.9), .56-L0, q*(r*.9))], [.019, .016, .012, .003], STONE, n=4))
        return U(*o)
    return dict(body=('', (0, .6, 0), body), rotorA=('body', (0, .66, 0), T(halo, (0, .66, 0))), rotorB=('body', (0, .86, 0), T(halo2, (0, .86, 0), (10, 0, 6))),
                tentA=('body', (0, .56, 0), tent(4, .4, .44, .11)), tentB=('body', (0, .56, 0), tent(4, .4+pi/4, .36, .07)))

def b_queen():
    """the matron: petal carapace, twin scythe arms, a rack of spines"""
    sk = U(plates(.13, .62, .245, .075, 6, .03, 1.), seams(.13, .7, .215, .055, 5, 1.))
    torso = U(ell((0, .8, 0), (.075, .13, .06)), T(ell((0, 0, 0), (.09, .06, .06), STONE), (0, .9, .0)), *[T(ell((0, 0, 0), (.055-.008*i, .016, .03), METAL), (0, .87-.045*i, .045), (18, 0, 0)) for i in range(4)], k=.012)
    sp = []
    for i, (a, L0) in enumerate(((.35, .52), (.8, .5), (1.25, .42))):
        s, c = sin(a), cos(a); sp.append(mir(tube([(.03, .86, -.05), (.03+s*L0*.5+.03, .86+c*L0*.5, -.17), (.03+s*L0*.95, .86+c*L0*1.05, -.1)], [.022, .017, .003], METAL, n=4)))
        sp.append(mir(ball((.03+s*L0*.5+.03, .86+c*L0*.5, -.17), .02, METAL, .9)))
    pads = mir(tube([(.07, .93, 0), (.13, .97, -.01), (.17, 1.06, -.04)], [.04, .034, .004], n=3))
    body = U(plinth_b(.35), sk, torso, *sp, pads, k=.006)
    hd = U(hive_head(1.06, .01, 1.0, 3), T(plate([(-.06, 0), (.0, .22), (.02, .12), (.075, .19), (.06, .07), (.11, .09), (.06, -.02)], .009, METAL, edge=.02), (0, 1.1, -.03), (0, 90, 0)), T(lathe([(.05, .94), (.035, 1.0), (.04, 1.05)], STONE)), k=.008)
    def aa(s):
        a = U(arm((s*.1, .93, 0), (s*.23, .85, .02), (s*.24, .88, .16), .028), T(scythe(.5), (s*.24, .86, .15), (0, -90, 0) if s < 0 else (0, -90, 0)), ball((s*.24, .88, .16), .032, METAL, .5), k=.006)
        return a
    return dict(body=('', (0, 0, 0), body), head=('body', (0, .97, 0), hd), armL=('body', (.1, .93, 0), aa(1)), armR=('body', (-.1, .93, 0), aa(-1)))

def b_king():
    """the deep sovereign: four arms, coral antlers"""
    sk = U(plates(.13, .74, .27, .13, 6, .03, .88), seams(.13, .85, .24, .1, 5, .88))
    torso = U(ell((0, .92, -.01), (.15, .15, .1)), *[T(ell((0, 0, 0), (.11-.014*i, .026, .04), METAL), (0, .99-.06*i, .075), (18, 0, 0)) for i in range(4)], mir(ell((.055, .93, .095), (.013, .03, .013), METAL, 1)), k=.012)
    mant = U(*[T(lathe([(.23-.035*i, 0), (.2-.035*i, .035), (.12-.03*i, .07)], STONE, folds=7, amp=.014, y0=-.02, y1=.07, phase=i*pi, sq=.8), (0, .99+.045*i, -.03)) for i in range(3)])
    pads = mir(U(tube([(.15, 1.02, -.01), (.25, 1.07, -.02), (.31, 1.18, -.06)], [.06, .046, .004], n=3), tube([(.13, 1.05, -.05), (.2, 1.14, -.08), (.22, 1.26, -.12)], [.04, .03, .003], METAL, n=3)))
    low = mir(U(tube([(.13, .87, .03), (.22, .74, .08), (.05, .72, .2)], [.036, .034, .022], n=3), ball((.045, .72, .2), .028, METAL)))
    sword = U(T(plate([(-.034, .5), (-.045, .1), (0, 0), (.045, .1), (.034, .5)], .013, METAL, edge=.03), (0, .14, .2)), T(cone((-.1, 0, 0), (.1, 0, 0), .016, .016, METAL), (0, .645, .2)), cone((0, .65, .2), (0, .8, .2), .014, .014, CLOTH), ball((0, .82, .2), .024, METAL, 1), T(plate([(-.007, .44), (0, .08), (.007, .44)], .018, METAL, 1), (0, .14, .2)))
    body = U(plinth_b(.365), sk, torso, mant, pads, low, sword, cape(.14, 1.02, .27, .16, -.1, sweep=.15, n=5, mat=STONE), k=.006)
    ant = mir(coral((.03, 1.24, -.02), (.55, .8, -.1), .12, .02, 3, 7, .55))
    hd = U(hive_head(1.18, .02, 1.12, 4), ant, T(ring((0, 0, 0), .06, .014, METAL), (0, 1.25, -.03), (-25, 0, 0)), lathe([(.07, 1.06), (.05, 1.12), (.05, 1.17)]), k=.008)
    orb = U(T(ring((0, 0, 0), .058, .009, METAL), r=(90, 0, 0)), T(ring((0, 0, 0), .058, .009, METAL)), ball((0, 0, 0), .038, METAL, 1))
    maul = U(tube([(0, -.55, 0), (.012, -.1, .01), (0, .3, 0)], [.014, .02, .017], CLOTH, n=3), ell((0, .36, 0), (.062, .07, .062), STONE), T(spin(cone((.05, 0, 0), (.125, .02, 0), .022, .003, METAL), 6), (0, .36, 0)), cone((0, .4, 0), (0, .53, 0), .024, .003, METAL), ring((0, .36, 0), .058, .012, METAL, 1))
    return dict(body=('', (0, 0, 0), body), head=('body', (0, 1.1, 0), hd), armR=('body', (-.17, 1.02, 0), U(arm((-.17, 1.02, 0), (-.3, .88, .03), (-.3, .86, .2), .042), T(maul, (-.3, .88, .21)))),
                armL=('body', (.17, 1.02, 0), U(arm((.17, 1.02, 0), (.3, .9, .04), (.29, .96, .2), .042), T(orb, (.29, 1.06, .22)))))

PIECES = {k: globals()[k] for k in ('w_pawn w_rook w_knight w_bishop w_queen w_king b_pawn b_rook b_knight b_bishop b_queen b_king').split()}

# ---------------------------------------------------------------- scenery
def ray():
    """Harun, the dune ray: a whale-sized glider of the deep sand (unit length ~2)"""
    def wing(P):
        x = np.abs(P[:, 0]); z = P[:, 2]; t = np.clip(x/1.05, 0, 1)
        lead = .55 - .62*t**1.5; trail = -.42 - .1*np.sin(t*pi) + .02*np.sin(x*34); mid = (lead+trail)/2; half = np.maximum((lead-trail)/2, .01)
        th = .15*(1-t)**1.5 + .012; yy = P[:, 1] - .16*t**2
        e = np.sqrt(((z-mid)/half)**2 + (yy/th)**2 + 1e-6); return np.maximum((e-1)*np.minimum(half, th)*.8, x-1.05)*.8
    ridge = U(*[T(ell((0, 0, 0), (.06, .05, .075)), (0, .15-.012*i, .28-.13*i), (-20, 0, 0)) for i in range(6)])
    gill = mir(U(*[tube([(.18+.02*i, .13, .22-.09*i), (.36, .11, .16-.09*i)], [.014, .004], METAL, .9) for i in range(4)]))
    lobes = mir(tube([(.12, .0, .5), (.17, -.02, .68), (.08, -.05, .76)], [.06, .045, .01], n=3))
    b = U(_w(wing), ridge, lobes, mir(ell((.17, .07, .45), (.026, .02, .03), METAL, 1)), k=.03)
    tail = U(tube([(0, .03, -.4), (0, .05, -.75), (0, .0, -1.15), (0, .06, -1.5)], [.075, .045, .024, .006], n=4), T(plate([(0, 0), (.12, .16), (.17, .15), (.1, -.02)], .012, edge=.03), (0, .05, -.75), (0, 90, 0)), k=.02)
    return dict(body=('', (0, 0, 0), U(b, gill, tail, k=.02)))

def obelisk():
    s = cyl((0, .8, 0), .2, .8, .02, n=4, r2=.13); s = T(s, r=(0, 45, 0))
    s = cut(s, *[T(box((0, 0, 0), (.4, .008, .4), .002), (0, .25+.22*i, 0), (0, 0, 0)) for i in range(6)], T(box((0, 0, 0), (.3, .2, .3)), (.12, 1.72, 0), (20, 0, 32)), k=.01)
    return dict(body=('', (0, 0, 0), U(s, cyl((0, .05, 0), .27, .05, .015, n=8), T(sun((0, 0, 0), .11, 12, .01), (0, 1.12, .15)))))

def rib():
    """a wind-scoured arch of some vast animal"""
    return dict(body=('', (0, 0, 0), tube([(0, -.05, 0), (.13, .6, 0), (.05, 1.2, .05), (-.3, 1.65, .1), (-.68, 1.8, .16)], [.13, .11, .09, .06, .012], n=5)))
SCENERY = dict(ray=ray, obelisk=obelisk, rib=rib)
