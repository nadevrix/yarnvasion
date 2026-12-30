"""Models every toy of the game and writes public/art/toys.bin. Run with: npm run art

The toys are original: a chunky little person with real arms, legs and clothes.
Shapes are described as distance functions, meshed, thinned out, and shaded with the exact slope of the shape,
so a body with few triangles still looks moulded. Add names after -- (hair_bowl own_tape …) to model only those and keep the rest of the file. Axes are the game's: x side, y up, z front.
"""
import bpy, bmesh, json, math, os, sys
import numpy as np
import openvdb

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'public', 'art')

# ---- Distance functions. Each takes an (n, 3) array and returns n distances.
def frame(a, b):
    """Local axes of a limb that goes from a to b: across, along, and front."""
    a, b = np.array(a, float), np.array(b, float)
    along = (b - a) / np.linalg.norm(b - a)
    front = np.array((0, 0, 1.0)); front -= along * front.dot(along)
    if np.linalg.norm(front) < 1e-3: front = np.array((0, 1.0, 0))
    front /= np.linalg.norm(front)
    return a, np.stack((np.cross(front, along), along, front)), np.linalg.norm(b - a)


def box(at, half, r=0.03, rot=(0, 0, 0)):
    at, half, R = np.array(at, float), np.array(half, float), spin(rot)
    def f(p):
        q = np.abs((p - at) @ R) - (half - r)
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(1), 0) - r
    return f


def spin(rot):
    cx, sx, cy, sy, cz, sz = (f(k) for k in rot for f in (math.cos, math.sin))
    return np.array(((1, 0, 0), (0, cx, -sx), (0, sx, cx))) @ np.array(((cy, 0, sy), (0, 1, 0), (-sy, 0, cy))) @ np.array(((cz, -sz, 0), (sz, cz, 0), (0, 0, 1)))


def limb(a, b, ha, hb, r=0.03):
    """A square-section limb whose half thickness goes from ha to hb (x, z)."""
    o, axes, length = frame(a, b)
    def f(p):
        q = (p - o) @ axes.T
        t = np.clip(q[:, 1] / length, 0, 1)[:, None]
        h = np.array(ha, float) * (1 - t) + np.array(hb, float) * t
        d = np.stack((np.abs(q[:, 0]) - h[:, 0] + r, np.abs(q[:, 1] - length / 2) - length / 2 + r, np.abs(q[:, 2]) - h[:, 1] + r), 1)
        return np.linalg.norm(np.maximum(d, 0), axis=1) + np.minimum(d.max(1), 0) - r
    return f


def ball(at, half):
    at, half = np.array(at, float), np.array(half, float)
    def f(p):
        k = np.linalg.norm((p - at) / half, axis=1)
        return (k - 1) * half.min()
    return f


def ring(at, big, thin, flat=1.0):
    """A tyre lying down. big = (x, z) radius, thin = radius of the tube."""
    at = np.array(at, float)
    def f(p):
        q = p - at; a = np.hypot(q[:, 0] / big[0], q[:, 2] / big[1]); return np.hypot((a - 1) * min(big), q[:, 1] / flat) - thin
    return f


def cone(at, r0, r1, height, r=0.012):
    """A round cone or tube standing on at."""
    at = np.array(at, float)
    def f(p):
        q = p - at; t = np.clip(q[:, 1] / height, 0, 1); d = np.stack((np.hypot(q[:, 0], q[:, 2]) - (r0 + (r1 - r0) * t) + r, np.abs(q[:, 1] - height / 2) - height / 2 + r), 1)
        return np.linalg.norm(np.maximum(d, 0), axis=1) + np.minimum(d.max(1), 0) - r
    return f


def join(*fs, k=0.0):
    def f(p):
        d = fs[0](p)
        for g in fs[1:]:
            e = g(p)
            if k: h = np.maximum(k - np.abs(d - e), 0) / k; d = np.minimum(d, e) - h * h * k / 4
            else: d = np.minimum(d, e)
        return d
    return f


def cut(f, g, r=0.012):
    """f without g, with a small rounded lip."""
    def h(p):
        a, b = f(p), -g(p); m = np.maximum(r - np.abs(a - b), 0) / r
        return np.maximum(a, b) + m * m * r / 4
    return h


def tube(points, r, r1=None, bend=8):
    """A rope through the points, from thickness r to r1."""
    P = np.array(points, float); n = len(P); t = np.linspace(0, n - 1, (n - 1) * bend + 1); i = np.clip(t.astype(int), 0, n - 2); u = (t - i)[:, None]
    q = lambda k: P[np.clip(k, 0, n - 1)]; a, b, c, d = q(i - 1), q(i), q(i + 1), q(i + 2)
    C = 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3); rad = np.linspace(r, r if r1 is None else r1, len(C)); at, wide = (C.min(0) + C.max(0)) / 2, np.linalg.norm(C.max(0) - C.min(0)) / 2 + r
    def f(p):
        out = np.linalg.norm(p - at, axis=1) - wide; near = out < 0.05
        if near.any():
            x = p[near]; best = np.full(len(x), 9.0)
            for j in range(len(C) - 1):
                e = C[j + 1] - C[j]; k = np.clip((x - C[j]) @ e / max(e @ e, 1e-12), 0, 1); best = np.minimum(best, np.linalg.norm(x - C[j] - k[:, None] * e, axis=1) - (rad[j] * (1 - k) + rad[j + 1] * k))
            out[near] = best
        return out
    return f


def both(f): return lambda p: f(np.column_stack((np.abs(p[:, 0]), p[:, 1:])))   # mirrored on x


# ---- From a distance function to a light mesh.
DETAIL = 1.0   # how many of the triangles asked for a body really gets
def mesh(f, lo, hi, tris, h=0.010, loops=()):
    lo, hi = np.array(lo, float) - 3 * h, np.array(hi, float) + 3 * h
    n = np.ceil((hi - lo) / h).astype(int) + 1
    g = np.stack(np.meshgrid(*[np.arange(k) for k in n], indexing='ij'), -1).reshape(-1, 3) * h + lo
    d = np.concatenate([f(c) for c in np.array_split(g, max(1, len(g) // 400000))]).reshape(n)
    grid = openvdb.FloatGrid(4 * h); grid.copyFromArray(np.clip(d, -4 * h, 4 * h).astype(np.float32))
    pts, tri, quad = grid.convertToPolygons(0.0, 0.0)
    pts = pts * h + lo
    m = bpy.data.meshes.new('m'); m.from_pydata(pts.tolist(), [], [list(q) for q in tri] + [list(q) for q in quad]); m.update()
    o = bpy.data.objects.new('m', m); bpy.context.scene.collection.objects.link(o)
    count = sum(len(p.vertices) - 2 for p in m.polygons)
    mod = o.modifiers.new('d', 'DECIMATE'); mod.ratio = min(1, tris * DETAIL / count); mod.use_collapse_triangulate = True
    bm = bmesh.new(); bm.from_object(o, bpy.context.evaluated_depsgraph_get()); bpy.data.objects.remove(o)
    # Extra loops where a limb folds, so it bends instead of creasing.
    for at, normal in loops:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=at, plane_no=normal, dist=1e-5)
    bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.verts.index_update()
    v = np.array([x.co[:] for x in bm.verts]); t = np.array([[x.index for x in q.verts] for q in bm.faces]); bm.free()
    def slope(p, e=0.004):
        s = np.stack([f(p + e * a) - f(p - e * a) for a in np.eye(3)], 1); return s / np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-9)
    for _ in range(3): v = v - slope(v) * np.clip(f(v), -h, h)[:, None]
    nrm = slope(v)
    # Same winding everywhere: outwards.
    face = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]); flip = (face * nrm[t].sum(1)).sum(1) < 0; t[flip] = t[flip][:, ::-1]
    return v, nrm, t


# ---- The skeleton. Order matters: src/crowd.js uses the same names.
S = 1  # right side is +x; the left one is its mirror
JOINTS = {
    'hips': (0, 0.62, 0), 'chest': (0, 0.70, 0), 'head': (0, 1.04, 0),
    'armR': (0.225, 0.945, 0), 'foreR': (0.424, 0.852, 0), 'armL': (-0.225, 0.945, 0), 'foreL': (-0.424, 0.852, 0),
    'legR': (0.118, 0.60, 0), 'shinR': (0.122, 0.375, 0), 'footR': (0.124, 0.13, -0.01), 'legL': (-0.118, 0.60, 0), 'shinL': (-0.122, 0.375, 0), 'footL': (-0.124, 0.13, -0.01),
}
BONES = list(JOINTS)
SKIN, SHIRT, PANTS, SHOES, WHITE, RUBBER = range(6)
A, E_ = np.array(JOINTS['armR']), np.array(JOINTS['foreR'])
D = (E_ - A) / np.linalg.norm(E_ - A)
at_arm = lambda s: tuple(A + D * s)
UP = np.linalg.norm(E_ - A)
smooth = lambda a, b, x: (lambda k: k * k * (3 - 2 * k))(np.clip((x - a) / (b - a), 0, 1))


def head_shape(p):
    q = p.copy(); y = (q[:, 1] - 1.275) / 0.225
    q[:, 0] /= 1 - 0.055 * y; q[:, 2] = (q[:, 2] - 0.005) / (1 - 0.03 * y)
    return box((0, 1.275, 0), (0.262, 0.232, 0.232), 0.140)(q)


def torso(p):
    q = p.copy(); t = np.clip((q[:, 1] - 0.60) / 0.42, 0, 1)
    q[:, 0] /= 1.0 - 0.20 * t; q[:, 2] = (q[:, 2] - 0.014 * (1 - t)) / (1.0 - 0.18 * t)
    return box((0, 0.812, 0), (0.262, 0.212, 0.184), 0.105)(q)


def adder(out):
    """Collects (vertices, normals, triangles, region, weights); mirror=True adds the other side too."""
    def add(region, f, lo, hi, tris, weigh, mirror=False, **k):
        v, n, t = mesh(f, lo, hi, tris, **k)
        for s, tag in ((1, 'R'), (-1, 'L')) if mirror else ((1, ''),):
            w = {(b + tag if b in ('arm', 'fore', 'leg', 'shin', 'foot') else b): x for b, x in weigh(v).items()}
            m = np.array((s, 1, 1)); out.append((v * m, n * m, t if s > 0 else t[:, ::-1], region, w))
    return add


def folds(f, deep, at, span, lines=60.0, slope=9.0):
    """Cloth creases: soft waves pressed into f around the height at."""
    def g(p):
        x, y, z = p.T; near = np.exp(-((y - at) / span) ** 2)
        return f(p) + deep * near * np.sin(lines * y + slope * np.abs(x) + 5 * np.sin(7 * x + 3 * z) + 2.2 * np.sin(11 * z)) * (0.55 + 0.45 * np.sin(9 * x + 13 * z))
    return g


def band(f, lo, hi, out):
    """A strip of f between two heights, standing out a little: hems, ribs, stripes."""
    return lambda p: np.maximum(np.maximum(f(p) - out, lo - p[:, 1]), p[:, 1] - hi)


def slab(f, y, lo, hi, out):
    """The outline of f at height y, cut out as a flat slab: soles."""
    def g(p): q = p.copy(); q[:, 1] = y; return np.maximum(np.maximum(f(q) - out, lo - p[:, 1]), p[:, 1] - hi)
    return g


def body():
    out = []; add = adder(out)

    # Head and neck
    ears = both(box((0.272, 1.262, -0.012), (0.036, 0.058, 0.044), 0.026))
    add(SKIN, join(head_shape, ears, k=0.02), (-0.33, 1.03, -0.25), (0.33, 1.52, 0.25), 460, lambda v: {'head': np.ones(len(v))})
    add(SKIN, box((0, 1.03, 0), (0.098, 0.060, 0.090), 0.03), (-0.1, 0.96, -0.1), (0.1, 1.1, 0.1), 60, lambda v: {'chest': 1 - smooth(1.0, 1.06, v[:, 1]), 'head': smooth(1.0, 1.06, v[:, 1])})

    # T-shirt: loose cloth with creases, a ribbed collar and flat hems on the waist and sleeves
    tee = lambda p: np.maximum(torso(p) - 0.006, 0.585 - p[:, 1])
    sleeve = join(limb(at_arm(-0.06), at_arm(0.150), (0.092, 0.096), (0.100, 0.102), 0.080), limb(at_arm(0.122), at_arm(0.150), (0.105, 0.107), (0.106, 0.108), 0.085))
    collar = ring((0, 1.018, 0.004), (0.116, 0.108), 0.020, 0.9)
    shirt = join(join(folds(tee, 0.0085, 0.74, 0.14), both(sleeve), k=0.040), band(torso, 0.578, 0.612, 0.013), collar, k=0.007)
    def shirt_w(v):
        # Whatever is nearer to the sleeve than to the torso follows the arm. The side of the shirt stays put, so a raised arm shows an armpit and not a wing.
        arm = smooth(-0.012, 0.046, torso(v) - both(sleeve)(v)) * smooth(0.17, 0.23, np.abs(v[:, 0]))
        hip = 1 - smooth(0.60, 0.76, v[:, 1])
        return {'armR': arm * (v[:, 0] > 0), 'armL': arm * (v[:, 0] < 0), 'hips': (1 - arm) * hip, 'chest': (1 - arm) * (1 - hip)}
    loops = [((0, y, 0), (0, 1, 0)) for y in (0.66, 0.72, 0.80)] + [((s * at_arm(k)[0], at_arm(k)[1], 0), (s * D[0], D[1], 0)) for s in (1, -1) for k in (0.0, 0.04, 0.08)] + [((0, y, 0), (0, 1, 0)) for y in (0.84, 0.88)]
    add(SHIRT, shirt, (-0.46, 0.555, -0.22), (0.46, 1.08, 0.22), 1500, shirt_w, loops=loops)

    # Two stripes, and cuffs, in the colour of the shorts: whatever is picked goes together
    cloth = join(folds(tee, 0.0085, 0.74, 0.14), both(sleeve), k=0.040)
    stripe = lambda y0, y1: (lambda p: np.maximum(np.maximum(cloth(p) - 0.0045, y0 - p[:, 1]), p[:, 1] - y1))
    cuffs = both(limb(at_arm(0.118), at_arm(0.158), (0.110, 0.112), (0.108, 0.110), 0.085))
    add(PANTS, join(stripe(0.700, 0.742), stripe(0.784, 0.826), cuffs), (-0.46, 0.66, -0.22), (0.46, 1.00, 0.22), 1100, shirt_w, h=0.008)

    # Arms and mittens
    wrist, tip = at_arm(UP + 0.155), at_arm(UP + 0.30)
    arm = join(limb(at_arm(0.09), wrist, (0.070, 0.074), (0.062, 0.064), 0.062),
               join(limb(at_arm(UP + 0.125), tip, (0.070, 0.086), (0.064, 0.084), 0.062), limb(np.add(at_arm(UP + 0.15), (0, 0.005, 0.05)), np.add(at_arm(UP + 0.235), (0, 0.03, 0.115)), (0.034, 0.034), (0.030, 0.030), 0.026), k=0.022), k=0.022)
    def arm_w(v): k = smooth(-0.055, 0.055, (v - E_) @ D); return {'arm': 1 - k, 'fore': k}
    add(SKIN, arm, (0.26, 0.60, -0.12), (0.76, 1.02, 0.18), 330, arm_w, mirror=True, loops=[(at_arm(UP + k), tuple(D)) for k in (-0.05, 0.0, 0.05)])

    # Shorts: two real legs, turned-up hems, side stripes and a drawstring
    leg = limb((0.116, 0.62, 0), (0.130, 0.405, 0), (0.104, 0.134), (0.101, 0.134), 0.078)
    hems = both(band(leg, 0.408, 0.440, 0.007))
    pants = join(folds(join(box((0, 0.605, 0.006), (0.222, 0.060, 0.150), 0.05), both(lambda p: np.maximum(leg(p), 0.404 - p[:, 1])), k=0.016), 0.006, 0.52, 0.06, 70, 16), hems, k=0.004)
    def pants_w(v): k = 1 - smooth(0.47, 0.61, v[:, 1]); r = smooth(-0.03, 0.03, v[:, 0]); return {'hips': 1 - k, 'legR': k * r, 'legL': k * (1 - r)}
    add(WHITE, lambda p: np.maximum(both(leg)(p) - 0.006, np.maximum(np.abs(p[:, 2]) - 0.020, np.maximum(0.442 - p[:, 1], 0.150 - np.abs(p[:, 0])))), (-0.26, 0.43, -0.04), (0.26, 0.60, 0.04), 90, pants_w, h=0.007)
    add(PANTS, pants, (-0.26, 0.385, -0.17), (0.26, 0.68, 0.17), 760, pants_w, h=0.008, loops=[((0, y, 0), (0, 1, 0)) for y in (0.50, 0.55, 0.60)])

    # Legs, socks, sneakers
    shin = lambda v: smooth(0.375 + 0.055, 0.375 - 0.055, v[:, 1])
    add(SKIN, limb((0.121, 0.50, 0), (0.124, 0.17, -0.008), (0.078, 0.082), (0.068, 0.070), 0.066), (0.03, 0.16, -0.1), (0.21, 0.51, 0.1), 130, lambda v: {'leg': 1 - shin(v), 'shin': shin(v)}, mirror=True, loops=[((0, y, 0), (0, 1, 0)) for y in (0.325, 0.375, 0.425)])
    ankle = lambda v: smooth(0.19, 0.11, v[:, 1])
    # Tube socks: a rolled cuff and two stripes in the colour of the shoes
    sock = limb((0.124, 0.285, -0.006), (0.124, 0.10, -0.01), (0.078, 0.081), (0.076, 0.079), 0.070); socks = lambda v: {'shin': 1 - ankle(v), 'foot': ankle(v)}
    add(WHITE, join(folds(lambda p: np.maximum(sock(p), p[:, 1] - 0.268), 0.004, 0.165, 0.03, 120, 0), band(sock, 0.240, 0.270, 0.007), k=0.004), (0.03, 0.09, -0.11), (0.22, 0.29, 0.10), 230, socks, mirror=True, h=0.0075, loops=[((0, 0.15, 0), (0, 1, 0))])
    add(SHOES, join(band(sock, 0.222, 0.232, 0.0045), band(sock, 0.203, 0.213, 0.0045)), (0.03, 0.19, -0.11), (0.22, 0.245, 0.10), 150, socks, mirror=True, h=0.0055)
    # Canvas sneakers: a sole that follows the shoe, a rubber toe cap and three laces
    foot = lambda v: {'foot': np.ones(len(v))}
    shoe = join(limb((0.125, 0.072, -0.070), (0.128, 0.060, 0.170), (0.084, 0.066), (0.092, 0.052), 0.050), limb((0.124, 0.172, -0.020), (0.125, 0.07, -0.020), (0.090, 0.100), (0.088, 0.096), 0.060), limb((0.125, 0.150, 0.030), (0.127, 0.085, 0.120), (0.050, 0.030), (0.064, 0.030), 0.028), k=0.030)
    add(SHOES, lambda p: np.maximum(shoe(p), 0.03 - p[:, 1]), (0.01, 0.02, -0.16), (0.25, 0.20, 0.25), 330, foot, mirror=True, h=0.0085)
    cap = lambda p: np.maximum(np.maximum(shoe(p) - 0.007, 0.158 - p[:, 2]), p[:, 1] - 0.078)
    laces = [lambda p, z=z: np.maximum(np.maximum(shoe(p) - 0.011, np.abs(p[:, 2] - z) - 0.0085), np.maximum(np.abs(p[:, 0] - 0.126) - 0.046, 0.075 - p[:, 1])) for z in (0.066, 0.098, 0.130)]
    add(RUBBER, join(slab(shoe, 0.055, 0.0, 0.034, 0.005), cap, *laces), (0.01, -0.005, -0.17), (0.26, 0.20, 0.27), 430, foot, mirror=True, h=0.0068)

    return pack(out)


def pack(out):
    """Joins the pieces of a body. Every vertex keeps its two strongest bones."""
    V, N, T, R, B = [], [], [], [], []; base = 0
    for v, n, t, region, w in out:
        W = np.zeros((len(v), len(BONES)))
        for name, k in w.items(): W[:, BONES.index(name)] += k
        top = np.argsort(-W, 1)[:, :2]; pair = np.take_along_axis(W, top, 1); pair /= pair.sum(1, keepdims=True)
        V.append(v); N.append(n); T.append(t + base); R.append(np.full(len(v), region)); B.append(np.column_stack((top, pair[:, 0]))); base += len(v)
    return dict(v=np.concatenate(V), n=np.concatenate(N), t=np.concatenate(T), extra=np.column_stack((np.concatenate(R), np.concatenate(B))))


# ---- The scientists: the same body as everybody else, in a lab coat, dark suit and boots. Their skin does the rest.
def scientist():
    out = []; add = adder(out); at = at_arm; L = UP
    head = lambda v: {'head': np.ones(len(v))}; chest = lambda v: {'chest': np.ones(len(v))}
    add(SKIN, join(head_shape, both(box((0.272, 1.262, -0.012), (0.036, 0.058, 0.044), 0.026)), k=0.02), (-0.33, 1.03, -0.25), (0.33, 1.52, 0.25), 460, head)
    # Suit: collar, body and long trousers in one dark piece
    suit = join(limb((0, 0.60, 0.006), (0, 1.00, 0), (0.215, 0.150), (0.180, 0.135), 0.080), cone((0, 0.99, 0), 0.128, 0.120, 0.085, 0.016), both(limb((0.112, 0.62, 0), (0.124, 0.17, -0.006), (0.106, 0.128), (0.088, 0.094), 0.070)), k=0.02)
    def suit_w(v):
        y = v[:, 1]; r = smooth(-0.03, 0.03, v[:, 0]); leg = 1 - smooth(0.47, 0.61, y); low = smooth(0.43, 0.32, y); up = smooth(0.62, 0.78, y)
        return {'chest': up, 'hips': (1 - up) * (1 - leg), 'legR': leg * (1 - low) * r, 'legL': leg * (1 - low) * (1 - r), 'shinR': leg * low * r, 'shinL': leg * low * (1 - r)}
    add(PANTS, suit, (-0.26, 0.15, -0.18), (0.26, 1.10, 0.18), 620, suit_w, loops=[((0, y, 0), (0, 1, 0)) for y in (0.32, 0.375, 0.43, 0.50, 0.55, 0.60)])
    # Lab coat: open at the front, flared, with lapels, pockets and long sleeves
    shell = lambda g: join(lambda p: torso(p) - 0.018 - g, limb((0, 0.80, 0.006), (0, 0.345, 0.006), (0.268 + g, 0.196 + g), (0.310 + g, 0.250 + g), 0.090), k=0.03)
    opening = limb((0, 1.09, 0.17), (0, 0.30, 0.27), (0.085, 0.16), (0.050, 0.16), 0.010)
    coat = cut(cut(shell(0.0), join(shell(-0.026), box((0, 0.28, 0), (0.4, 0.085, 0.4), 0.01), box((0, 1.10, 0), (0.135, 0.10, 0.130), 0.03)), 0.008), opening, 0.010)
    lapel = both(limb((0.108, 1.010, 0.140), (0.068, 0.760, 0.200), (0.040, 0.012), (0.016, 0.012), 0.010))
    pocket = both(box((0.190, 0.545, 0.206), (0.062, 0.060, 0.014), 0.012, (-0.08, 0.32, 0)))
    sleeve = both(join(limb(at(-0.07), at(L), (0.100, 0.104), (0.084, 0.086), 0.080), limb(at(L), at(L + 0.135), (0.084, 0.086), (0.082, 0.082), 0.076), limb(at(L + 0.095), at(L + 0.14), (0.092, 0.092), (0.092, 0.092), 0.018), k=0.012))
    def coat_w(v):
        x = np.abs(v[:, 0]); r = v[:, 0] > 0; along = (np.column_stack((x, v[:, 1:])) - A) @ D
        arm = smooth(-0.012, 0.046, shell(0.0)(v) - sleeve(v)) * smooth(0.17, 0.23, x); fore = smooth(L - 0.055, L + 0.055, along) * arm; arm = arm - fore
        rest = 1 - arm - fore; hip = 1 - smooth(0.60, 0.76, v[:, 1]); leg = (1 - smooth(0.36, 0.60, v[:, 1])) * 0.55; side = smooth(-0.05, 0.05, v[:, 0])
        return {'armR': arm * r, 'armL': arm * ~r, 'foreR': fore * r, 'foreL': fore * ~r, 'chest': rest * (1 - hip), 'hips': rest * hip * (1 - leg), 'legR': rest * hip * leg * side, 'legL': rest * hip * leg * (1 - side)}
    add(SHIRT, join(join(coat, lapel, pocket, k=0.004), sleeve, k=0.030), (-0.62, 0.33, -0.28), (0.62, 1.10, 0.30), 1700, coat_w, loops=[((0, y, 0), (0, 1, 0)) for y in (0.45, 0.53, 0.60, 0.68, 0.76, 0.84, 0.88)] + [((s * at(k)[0], at(k)[1], 0), (s * D[0], D[1], 0)) for s in (1, -1) for k in (0.0, 0.04, 0.08, L - 0.05, L, L + 0.05)])
    # Sewn by hand: blanket stitches in the colour of the suit run along the hem and up both edges of the opening
    skin_of = lambda out: (lambda p: np.abs(join(coat, lapel, k=0.004)(p)) - out)
    def ticks(p):
        turn = np.arctan2(p[:, 0], p[:, 2]) * 0.30; hem = np.maximum(np.maximum(np.abs((turn / 0.046) % 1 - 0.5) * 0.046 - 0.0070, 0.374 - p[:, 1]), p[:, 1] - 0.416)
        o = opening(p); edge = np.maximum(np.maximum(np.abs((p[:, 1] / 0.046) % 1 - 0.5) * 0.046 - 0.0070, np.maximum(0.006 - o, o - 0.046)), np.maximum(0.43 - p[:, 1], np.maximum(p[:, 1] - 0.735, 0.02 - p[:, 2])))
        return np.maximum(np.minimum(hem, edge), skin_of(0.0065)(p))
    add(RUBBER, ticks, (-0.36, 0.36, -0.30), (0.36, 0.75, 0.32), 1300, coat_w, h=0.0055)
    # A breast pocket with a crochet hook in it, where an ordinary doctor keeps a pen
    slot = box((-0.150, 0.872, 0.176), (0.046, 0.044, 0.012), 0.010, (0.14, -0.25, 0)); add(SHIRT, slot, (-0.21, 0.81, 0.14), (-0.09, 0.93, 0.21), 60, chest, h=0.006)
    hook = join(limb((-0.158, 0.90, 0.180), (-0.166, 0.985, 0.170), (0.0085, 0.0085), (0.0085, 0.0085), 0.008), limb((-0.166, 0.980, 0.170), (-0.150, 1.000, 0.172), (0.0085, 0.0085), (0.0060, 0.0060), 0.006))
    def sewn_on(y, z, r=0.029):   # a flat button with a rim and four holes
        def f(p):
            d = np.hypot(p[:, 0], p[:, 1] - y); disc = np.maximum(d - r, np.abs(p[:, 2] - z) - 0.009); rim = np.hypot(d - r * 0.84, p[:, 2] - z - 0.008) - 0.0058
            hole = np.min([np.hypot(p[:, 0] - i * 0.0092, p[:, 1] - y - k * 0.0092) for i in (1, -1) for k in (1, -1)], 0) - 0.0048; return np.maximum(np.minimum(disc, rim), -hole)
        return f
    # Hands, a badge, buttons and boots
    hand = join(limb(at(L + 0.10), at(L + 0.30), (0.060, 0.076), (0.062, 0.084), 0.056), limb(np.add(at(L + 0.15), (0, 0.005, 0.05)), np.add(at(L + 0.235), (0, 0.03, 0.115)), (0.034, 0.034), (0.030, 0.030), 0.026), k=0.022)
    add(SKIN, hand, (0.45, 0.60, -0.12), (0.76, 0.86, 0.18), 200, lambda v: {'fore': np.ones(len(v))}, mirror=True)
    add(WHITE, join(box((0.150, 0.885, 0.178), (0.040, 0.026, 0.009), 0.007, (0.14, 0.25, 0)), *[sewn_on(y, z) for y, z in ((0.955, 0.140), (0.875, 0.145), (0.795, 0.151))], hook), (-0.21, 0.76, 0.10), (0.20, 1.01, 0.23), 620, chest, h=0.0050)
    boot = join(box((0.126, 0.082, 0.050), (0.098, 0.064, 0.158), 0.060), limb((0.124, 0.23, -0.008), (0.124, 0.08, -0.012), (0.096, 0.100), (0.092, 0.098), 0.040), box((0.126, 0.024, 0.044), (0.104, 0.024, 0.172), 0.020), k=0.02)
    ankle = lambda v: smooth(0.19, 0.11, v[:, 1])
    add(SHOES, boot, (0.01, 0.0, -0.15), (0.25, 0.25, 0.24), 300, lambda v: {'shin': 1 - ankle(v), 'foot': ankle(v)}, mirror=True)
    return pack(out)


# ---- Things carried by one bone. They are modelled where they sit on the body.
PARTS = {}
ONLY = set(sys.argv[sys.argv.index('--') + 1:]) if '--' in sys.argv else set()
def part(name, bone, f, lo, hi, tris, h=0.010):
    if ONLY and name not in ONLY: return
    v, n, t = mesh(f, lo, hi, tris, h=h); PARTS[name] = dict(bone=bone, v=v - np.array(JOINTS.get(bone, (0, 0, 0))), n=n, t=t)


def stamp(shape, out=0.008):
    """A flat drawing printed on the front of the head."""
    return lambda p: np.maximum(np.maximum(shape(p), np.abs(head_shape(p)) - out), -p[:, 2])


def bar(x, y, w, h, roll=0.0, r=None): return box((x, y, 0.2), (w, h, 0.2), min(w, h) * 0.98 if r is None else r, (0, 0, roll))


def dome(x, y, z, half, roll):
    """A soft bump on the face, one at each side: closed eyelids."""
    half = np.array(half, float)
    def f(p):
        q = p.copy(); q[:, 0] = np.abs(q[:, 0]); return (np.linalg.norm(((q - (x, y, z)) @ spin((0, 0, -roll))) / half, axis=1) - 1) * half.min()
    return f


def arc(x, y, radius, a0, a1, thick):
    def f(p):
        a = np.clip(np.arctan2(p[:, 1] - y, p[:, 0] - x), a0, a1); return np.hypot(p[:, 0] - x - radius * np.cos(a), p[:, 1] - y - radius * np.sin(a)) - thick
    return f


def pompom(at, r):
    """A ball made of the ends of many threads."""
    at = np.array(at, float); i = np.arange(64) + 0.5; h = 1 - 2 * i / 64; a = i * math.pi * (3 - math.sqrt(5)); dirs = np.column_stack((np.sqrt(1 - h * h) * np.cos(a), h, np.sqrt(1 - h * h) * np.sin(a)))
    def f(p):
        q = p - at; d = np.linalg.norm(q, axis=1); near = (q / np.maximum(d, 1e-9)[:, None] @ dirs.T).max(1); return d - r + 0.013 * smooth(0.990, 0.955, near)
    return f


def faces():
    lo, hi = (-0.24, 1.08, 0.12), (0.24, 1.47, 0.24)
    # Nobody here came on purpose: round white eyes, tiny pupils, brows pulled up in the middle.
    wave = lambda x0, x1, y, high, n, thick: (lambda p: np.maximum(np.abs(p[:, 1] - y - high * np.sin((p[:, 0] - x0) / (x1 - x0) * n * math.tau)) * 0.75 - thick, np.abs(p[:, 0] - (x0 + x1) / 2) - (x1 - x0) / 2))
    brows = lambda y, k: [bar(s * 0.102, y, 0.046, 0.0125, -s * k, 0.009) for s in (1, -1)]
    dot = lambda x, y, r: (lambda p: np.hypot(p[:, 0] - x, p[:, 1] - y) - r)
    # Buttons instead of eyes: a disc with a raised rim and four holes, and the thread that crosses it. The mouth and the brows are embroidered.
    turned = lambda x, y, u, v, roll: (x + u * math.cos(roll) - v * math.sin(roll), y + u * math.sin(roll) + v * math.cos(roll))
    def button(shape, x, y, step, hole, out, roll=0.0):
        holes = join(*[dot(*turned(x, y, a * step, b * step, roll), hole) for a in (1, -1) for b in (1, -1)])
        return cut(join(stamp(shape(0), out), cut(stamp(shape(0), out + 0.010), stamp(shape(0.011), 1.0), 0.004)), stamp(holes, 1.0), 0.002)
    def thread(x, y, step, out, roll=0.0): return stamp(join(*[bar(x, y, step * 1.75, 0.0085, roll + k, 0.005) for k in (math.pi / 4, -math.pi / 4)]), out + 0.0085)
    stitched = lambda f, pitch, gap: (lambda p: np.maximum(f(p), gap - np.abs((p[:, 0] / pitch) % 1 - 0.5) * pitch))
    oval = lambda x, y, w, h: (lambda p: (np.hypot((p[:, 0] - x) / w, (p[:, 1] - y) / h) - 1) * min(w, h))
    # Odd buttons, from two different jars: the left one is larger. Nobody draws their brows; one loose stitch over the big eye does the worrying.
    EYE = ((-0.104, 1.292, 0.071, 0.0195, 0.0098, 0.30), (0.106, 1.300, 0.057, 0.0160, 0.0084, 0.95))   # x, y, radius, how far apart the holes are, how big, turn
    stitch = lambda x, y, w, roll, t=0.0120: bar(x, y, w, t, roll, 0.009)
    part('lids', 'head', dome(0.105, 1.296, 0.216, (0.082, 0.086, 0.050), 0.0), lo, hi, 300, 0.0060)
    part('face', 'head', stamp(join(stitch(-0.110, 1.400, 0.034, 0.30), *[stitch(-0.056 + i * 0.036, 1.158 + (0.0, 0.010, 0.006, -0.008)[i], 0.0128, (0.42, 0.10, -0.30, -0.62)[i]) for i in range(4)]), 0.013), lo, hi, 420, 0.0042)
    part('faceScream', 'head', stamp(join(stitch(-0.110, 1.412, 0.034, 0.42), stitch(0.112, 1.392, 0.026, -0.42), cut(oval(0.004, 1.142, 0.050, 0.058), oval(0.004, 1.142, 0.030, 0.038), 0.004), oval(0.004, 1.142, 0.031, 0.039)), 0.013), lo, hi, 420, 0.0042)
    part('faceJoy', 'head', stamp(cut(oval(0, 1.186, 0.078, 0.070), bar(0, 1.236, 0.2, 0.050, r=0.002), 0.004)), lo, hi, 330, 0.0048)
    part('faceDizzy', 'head', stamp(join(*[bar(s * 0.105, 1.300, 0.054, 0.0125, k, 0.004) for s in (1, -1) for k in (0.78, -0.78)], bar(0, 1.160, 0.052, 0.034, r=0.018))), lo, hi, 300, 0.0048)
    for tag, (x, y, r, step, hole, roll) in zip(('', 'Odd'), EYE):
        part('button' + tag, 'head', button(lambda g, x=x, y=y, r=r: dot(x, y, r - g), x, y, step, hole, 0.020, roll), lo, hi, 700, 0.0036)
        part('thread' + tag, 'head', thread(x, y, step, 0.020, roll), lo, hi, 180, 0.0036)
    # Scientists: two big slanted buttons sewn with green thread, antennas, and what they carry.
    # These are too large to follow the curve of the head: each one is a stiff oval that rests on it, turned a little outwards.
    ex, ey, a, b, tilt, yaw = 0.110, 1.300, 0.066, 0.092, 0.42, 0.20
    z = np.linspace(0.10, 0.32, 400); ez = z[np.argmin(np.abs(head_shape(np.column_stack((np.full(400, ex), np.full(400, ey), z)))))] + 0.006
    def flat(p):   # → across, along and out of the button
        x, y, w = np.abs(p[:, 0]) - ex, p[:, 1] - ey, p[:, 2] - ez; u = x * math.cos(yaw) - w * math.sin(yaw); out = x * math.sin(yaw) + w * math.cos(yaw)
        return u * math.cos(tilt) - y * math.sin(tilt), u * math.sin(tilt) + y * math.cos(tilt), out
    ring = lambda u, v, k: (np.hypot(u / (a * k), v / (b * k)) - 1) * a * k
    def disc(p):
        u, v, w = flat(p); body = np.hypot(np.maximum(ring(u, v, 0.94), 0), np.maximum(np.abs(w + 0.012) - 0.018, 0)) - 0.004; body = np.where(ring(u, v, 0.94) < 0, np.maximum(ring(u, v, 0.94), np.abs(w + 0.012) - 0.022), body)
        edge = np.hypot(ring(u, v, 0.87), w - 0.009) - 0.0095; holes = np.min([np.hypot(u - i * 0.0215, v - k * 0.0215) for i in (1, -1) for k in (1, -1)], 0) - 0.0095
        return np.maximum(np.minimum(body, edge), -holes)
    def sewn(p):
        u, v, w = flat(p); out = []
        for k in (1, -1):
            t = np.clip((u + k * v) / 2, -0.0215, 0.0215); lift = 0.0145 + 0.006 * (1 - (t / 0.0215) ** 2); out.append(np.sqrt((u - t) ** 2 + (v - k * t) ** 2 + (w - lift) ** 2) - 0.0078)
        return np.min(out, 0)
    wide = ((-0.24, 1.17, 0.14), (0.24, 1.43, 0.32))
    part('eyes', 'head', disc, *wide, 2600, 0.0036)
    part('eyeThreads', 'head', sewn, *wide, 500, 0.0034)
    part('mouth', 'head', stamp(stitched(bar(0, 1.140, 0.050, 0.0100, 0, 0.007), 0.0250, 0.0030), 0.012), lo, hi, 160, 0.0042)
    part('lights', 'head', stamp(join(*[f for s in (1, -1) for f in (bar(s * 0.112 - 0.020, 1.340, 0.016, 0.018, 0, 0.005), bar(s * 0.112 + 0.022, 1.268, 0.008, 0.009, 0, 0.003))]), 0.024), lo, hi, 120, 0.0052)
    lid = dome(0.112, 1.300, 0.214, (0.086, 0.116, 0.074), 0.42)
    part('eyelids', 'head', lid, lo, hi, 460, 0.0062)
    # the closed eye is sewn shut: a hanging seam and three stitches across it
    seam = both(join(arc(0.112, 1.366, 0.084, -2.50, -0.64, 0.0150), *[limb((0.112 + 0.080 * math.cos(a), 1.366 + 0.080 * math.sin(a), 0.2), (0.112 + 0.118 * math.cos(a), 1.366 + 0.118 * math.sin(a), 0.2), (0.0125, 0.3), (0.0105, 0.3), 0.009) for a in (-2.15, -1.571, -0.99)]))
    part('seams', 'head', lambda p: np.maximum(np.maximum(seam(p), np.abs(lid(p)) - 0.009), 0.18 - p[:, 2]), lo, hi, 700, 0.0044)
    part('antennas', 'head', join(*[limb((s * 0.11, 1.47, 0), (s * 0.18, 1.70, 0), (0.017, 0.017), (0.014, 0.014), 0.013) for s in (1, -1)], *[pompom((s * 0.192, 1.748, 0), 0.060) for s in (1, -1)]), (-0.27, 1.44, -0.08), (0.27, 1.83, 0.08), 1100, 0.0062)
    # The notebook faces its owner, top edge away from the body. The pen sits in the right hand (their right is -x);
    # its points were worked out from the writing pose in crowd.js, so the tip lands on the page.
    tilt = (1.10, math.pi, 0.05); book = lambda half, off=(0, 0, 0), r=0.006: box(np.array((-0.03, 0.865, 0.395)) + spin(tilt) @ np.array(off, float), half, r, tilt)
    lo, hi = (-0.26, 0.66, 0.17), (0.20, 1.08, 0.62)
    part('noteCover', 'chest', join(book((0.165, 0.200, 0.010), (0, 0, -0.012)), *[book((0.007, 0.020, 0.020), (-0.13 + i * 0.043, 0.195, 0.0), 0.006) for i in range(7)]), lo, hi, 260, 0.007)
    part('notePaper', 'chest', book((0.150, 0.180, 0.010), (0, -0.006, 0.004)), lo, hi, 60, 0.007)
    part('noteInk', 'chest', join(*[book((w, 0.0065, 0.004), (w - 0.125, 0.125 - i * 0.045, 0.0145), 0.003) for i, w in enumerate((0.115, 0.095, 0.120, 0.080, 0.110, 0.050))]), lo, hi, 160, 0.0042)
    # The strap it hangs from: leather from under the coat, over the rings and down the cover, closed with a brass stud.
    part('note_strap', 'hips', join(limb((-0.262, 0.775, 0.020), (-0.300, 0.822, 0.020), (0.010, 0.030), (0.010, 0.030), 0.008), limb((-0.300, 0.822, 0.020), (-0.352, 0.812, 0.020), (0.010, 0.030), (0.010, 0.030), 0.008), limb((-0.352, 0.812, 0.020), (-0.372, 0.680, 0.020), (0.008, 0.030), (0.008, 0.028), 0.008), k=0.012), (-0.41, 0.63, -0.04), (-0.22, 0.87, 0.08), 360, 0.006)
    part('note_stud', 'hips', limb((-0.372, 0.712, 0.020), (-0.386, 0.710, 0.020), (0.016, 0.016), (0.013, 0.013), 0.010), (-0.41, 0.67, -0.02), (-0.35, 0.75, 0.06), 90, 0.004)
    tip, neck, end = (-0.5785, 0.6775, -0.0359), (-0.5968, 0.7100, -0.0213), (-0.7108, 0.9130, 0.0698)
    part('notePen', 'foreL', join(limb(neck, end, (0.014, 0.014), (0.014, 0.014), 0.012), limb(tip, neck, (0.004, 0.004), (0.012, 0.012), 0.004), k=0.004), (-0.76, 0.63, -0.08), (-0.53, 0.96, 0.12), 120, 0.006)


def hairs():
    skull = lambda g: (lambda p: head_shape((p - np.array((0, 1.275, 0))) / g + np.array((0, 1.275, 0))) * g)
    # Everything behind a slanted hairline, so the face and ears stay clear.
    def shell(g=1.09, line=1.425, back=1.13):
        s = skull(g); face = box((0, line - 0.40, 0.23), (0.40, 0.40, 0.215), 0.02); ear = both(box((0.30, 1.235, -0.005), (0.09, 0.085, 0.065), 0.03)); low = box((0, back - 0.5, 0), (0.6, 0.5, 0.6), 0.01)
        return cut(cut(cut(s, face), ear), low)
    lo, hi = (-0.40, 1.00, -0.40), (0.40, 1.84, 0.42)
    # Hair is thick yarn sewn along a parting. tube: one strand through the points; laid: a head covered with strands that run away from the parting.
    def on(x, y, z, g=0.018):
        """The point of the skull in that direction, a little outside."""
        d = np.array((x, y - 1.275, z), float); d /= np.linalg.norm(d); k = np.linspace(0.15, 0.55, 500); at = np.array((0, 1.275, 0)) + d * k[:, None]; return at[np.argmin(np.abs(head_shape(at) - g))]
    base = lambda g=1.045, line=1.44, back=1.12: shell(g, line, back)
    def fall(x, end, spread=1.0, part_x=0.0, r=0.036):
        """A strand from the parting down over the side or the back of the head."""
        return tube([on(part_x, 1.62, x), *[on(*q) for q in end]], r, r * 0.92)
    # quiff: strands combed to one side, and three loops that would not lie down
    z = (0.165, 0.080, -0.005, -0.090, -0.170)
    comb = [tube([on(0.17, 1.50, k * 1.05, 0.012), on(0.10, 1.62, k, 0.022), on(-0.08, 1.62, k, 0.030), on(-0.24, 1.50, k * 1.08, 0.022), on(-0.30, 1.39 - 0.03 * (i % 2), k * 0.95 - 0.03, 0.014)], 0.047, 0.040) for i, k in enumerate(z)]
    side = [tube([on(0.17, 1.52, k, 0.012), on(0.27, 1.44, k, 0.014), on(0.30, 1.36, k - 0.02, 0.012)], 0.044, 0.038) for k in (0.075, -0.010, -0.095, -0.175)]
    behind = [tube([on(x, 1.56, -0.20, 0.014), on(x * 1.05, 1.38, -0.30, 0.018), on(x * 1.05, 1.17 - 0.02 * (i % 2), -0.27, 0.012)], 0.047, 0.040) for i, x in enumerate((-0.19, -0.095, 0.0, 0.095, 0.19))]
    fringe = [tube([on(0.13, 1.56, 0.17, 0.016), on(0.02, 1.52, 0.24, 0.036), on(-0.13, 1.455, 0.25, 0.026), on(-0.22, 1.425, 0.20, 0.012)], 0.041, 0.033)]
    def loop(x, z, r, lean, turn=0.0, y=1.525):
        """A round loop of yarn standing on the head."""
        c = np.array((x + lean, y + r * 0.95, z)); u = np.array((math.cos(turn), 0, math.sin(turn))); return tube([c + r * (math.sin(k) * u * 0.80 + np.array((0, math.cos(k), 0))) - np.array((lean, 0, 0)) * (1 - math.cos(k)) * 0.5 for k in np.linspace(-2.75, 2.75, 9)], 0.026, None, 4)
    part('hair_quiff', 'head', join(base(1.035), *comb, *side, *behind, *fringe, loop(0.03, 0.06, 0.088, -0.02, 0.25), loop(-0.07, 0.00, 0.072, -0.05, -0.35), loop(0.10, -0.05, 0.068, 0.04, 0.9), k=0.003), lo, hi, 3400, 0.0078)
    # flat: a head full of little loops, as in a rug
    rug = []; golden = math.pi * (3 - math.sqrt(5))
    for i in range(74):
        y = 1 - 1.30 * (i + 0.5) / 74; a = i * golden; r = math.sqrt(max(0, 1 - y * y)); q = on(r * math.cos(a), 1.275 + y, r * math.sin(a), 0.020)
        if q[1] > (1.445 if q[2] > 0.05 else 1.40 if q[2] > -0.09 else 1.13): rug.append(ball(q, (0.047, 0.047, 0.047)))
    part('hair_flat', 'head', join(base(1.05), *rug, k=0.004), lo, hi, 3000, 0.0080)
    # bob: long strands on both sides of a parting, cut straight, and a short fringe
    drop = [tube([on(0.0, 1.62, k, 0.018), on(0.16, 1.58, k * 1.05, 0.026), on(0.30, 1.42, k * 1.05, 0.026), (0.322, 1.24, k * 1.06), (0.306, 1.065 + 0.012 * (i % 2), k * 1.02)], 0.038, 0.035) for i, k in enumerate((0.115, 0.045, -0.025, -0.095, -0.165))]
    back = [tube([on(x, 1.58, -0.18, 0.016), on(x * 1.1, 1.40, -0.30, 0.022), (x * 1.12, 1.22, -0.272), (x * 1.08, 1.07 + 0.012 * (i % 2), -0.258)], 0.038, 0.035) for i, x in enumerate((-0.21, -0.126, -0.042, 0.042, 0.126, 0.21))]
    bangs = [tube([on(x * 0.55, 1.62, 0.10, 0.018), on(x, 1.52, 0.25, 0.022), on(x * 1.08, 1.435 + 0.008 * (i % 2), 0.25, 0.018)], 0.036, 0.033) for i, x in enumerate((-0.185, -0.111, -0.037, 0.037, 0.111, 0.185))]
    part('hair_bob', 'head', join(base(), *[both(d) for d in drop], *back, *bangs, k=0.006), lo, hi, 3400, 0.0080)
    # spikes: tufts of cut yarn standing up, no two the same way
    tuft = []
    for i in range(60):
        y = 1 - 1.44 * (i + 0.5) / 60; a = i * golden + 0.4; r = math.sqrt(max(0, 1 - y * y)); q = on(r * math.cos(a), 1.275 + y, r * math.sin(a), -0.005)
        if q[1] > (1.445 if q[2] > 0.05 else 1.40 if q[2] > -0.09 else 1.15):
            n = q - np.array((0, 1.30, 0)); n /= np.linalg.norm(n); w = np.array((math.sin(i * 2.4), 0.55, math.cos(i * 1.7))) * 0.30; tuft.append(tube([q, q + (n + w * 0.4) * 0.060, q + (n + w) * (0.110 + 0.035 * (i % 3))], 0.032, 0.026, 3))
    part('hair_spikes', 'head', join(base(1.05), *tuft, k=0.004), lo, hi, 3200, 0.0080)
    # tail: combed back into a knot, and a braid that hangs from it
    pull = [tube([on(math.sin(a) * 0.24, 1.44 + 0.10 * math.cos(a), 0.235 - 0.05 * abs(math.sin(a)), 0.014), on(math.sin(a) * 0.27, 1.45 + 0.20 * math.cos(a), 0.02, 0.022), on(math.sin(a) * 0.20, 1.45 + 0.13 * math.cos(a), -0.20, 0.022), (math.sin(a) * 0.05, 1.47 + 0.03 * math.cos(a), -0.280)], 0.040, 0.030) for a in np.linspace(-1.75, 1.75, 11)]
    swept = [tube([on(x0, y0, z0, 0.012), on(0.21, 0.5 * (y0 + 1.46), -0.20, 0.026), (0.045, 1.455 + 0.10 * (y0 - 1.34), -0.290)], 0.038, 0.028) for x0, y0, z0 in ((0.27, 1.43, 0.05), (0.28, 1.375, -0.06), (0.28, 1.310, -0.10), (0.27, 1.245, -0.12), (0.26, 1.180, -0.14))]
    nape = [tube([on(x, 1.155, -0.25, 0.012), on(x * 0.72, 1.32, -0.29, 0.026), (x * 0.25, 1.44, -0.295)], 0.038, 0.028) for x in (-0.19, -0.115, -0.04, 0.04, 0.115, 0.19)]
    braid = [ball((0.036 * (-1) ** i, 1.435 - i * 0.052, -0.350 - 0.014 * math.sin(i * 0.5)), (0.070 - i * 0.0030, 0.046, 0.058 - i * 0.0022)) for i in range(8)]
    part('hair_tail', 'head', join(base(1.045, 1.45, 1.13), *pull, *[both(w) for w in swept], *nape, *braid, ball((0.0, 1.010, -0.345), (0.036, 0.055, 0.036)), k=0.006), (-0.40, 0.93, -0.50), hi, 3400, 0.0080)
    # The old professor among the scientists: a full head of grey hair combed back, that gave up halfway and turns outwards at the ends.
    # Every strand starts at the parting or the hairline and lies on the head before it lifts, so it never looks like something stuck on.
    mane = [tube([on(x, 1.465, 0.235, 0.010), on(x * 1.08, 1.545, 0.17, 0.030), on(x * 1.12, 1.62, 0.02, 0.032), on(x * 1.12, 1.55, -0.16, 0.026)], 0.043, 0.040) for x in (0.036, 0.112, 0.188)]
    for i, th in enumerate(np.linspace(0.42, -1.50, 9)):   # upper layer, from the temple to the back
        u = np.array((math.cos(th), 0, math.sin(th))); q = lambda k, y, g: on(k * u[0], y, k * u[2] * 0.92 - 0.01, g); edge = q(0.30, 1.400 - 0.012 * (i % 2), 0.040)
        mane.append(tube([q(0.10, 1.62, 0.020), q(0.22, 1.545, 0.034), q(0.29, 1.460, 0.042), edge, edge + u * 0.070 + (0, -0.012, 0), edge + u * (0.125 + 0.018 * (i % 2)) + (0, 0.030 + 0.014 * (i % 3), 0)], 0.045, 0.024))
    for i, th in enumerate(np.linspace(-0.46, -1.50, 6)):   # lower layer, behind the ears
        u = np.array((math.cos(th), 0, math.sin(th))); q = lambda k, y, g: on(k * u[0], y, k * u[2] * 0.92 - 0.01, g); edge = q(0.30, 1.245 - 0.014 * (i % 2), 0.034)
        mane.append(tube([q(0.29, 1.420, 0.024), q(0.30, 1.330, 0.032), edge, edge + u * 0.055 + (0, -0.030, 0), edge + u * (0.105 + 0.016 * (i % 2)) + (0, -0.010 + 0.012 * (i % 3), 0)], 0.044, 0.024))
    part('own_tufts', 'head', join(base(1.040, 1.465, 1.14), *[both(w) for w in mane], k=0.006), (-0.52, 1.04, -0.52), (0.52, 1.70, 0.36), 4200, 0.0080)
    # The one with the tape: a quiff of loops between the antennas
    curl = [loop(x, z, r, lean, turn, 1.500) for x, z, r, lean, turn in ((0.0, 0.085, 0.074, 0.010, 0.2), (-0.045, 0.030, 0.062, -0.030, -0.5), (0.048, 0.020, 0.064, 0.030, 0.7), (0.0, -0.035, 0.056, -0.010, 1.2), (-0.030, -0.095, 0.046, -0.015, 0.1), (0.034, -0.100, 0.044, 0.020, -0.6))]
    part('own_curl', 'head', join(*curl, k=0.004), (-0.17, 1.46, -0.18), (0.17, 1.70, 0.16), 1500, 0.0068)
    # The one with the thimble: a parting and two long braids in front of the shoulders
    comb = [tube([on(0.004, 1.62, z, 0.012), on(0.16, 1.57, z * 0.95 - 0.01, 0.022), on(0.27, 1.45, z * 0.80 - 0.03, 0.024), (0.285, 1.335, -0.045 + z * 0.15)], 0.038, 0.030) for z in (0.150, 0.080, 0.010, -0.060, -0.130)] + [tube([on(0.012, y, -0.28, 0.012), on(0.16, y - 0.01, -0.23, 0.022), (0.275, 1.300, -0.085)], 0.038, 0.028) for y in (1.52, 1.45, 1.38, 1.31, 1.24, 1.17)]
    plait = [ball((0.300 + 0.024 * (-1) ** i, 1.310 - i * 0.046, -0.040 + 0.016 * i), (0.050 - i * 0.0018, 0.041, 0.048 - i * 0.0018)) for i in range(9)] + [ball((0.302, 0.872, 0.102), (0.030, 0.050, 0.030))]
    part('own_braids', 'head', join(cut(shell(1.030, 1.47, 1.15), box((0, 1.30, 0.20), (0.5, 0.17, 0.20), 0.01)), *[both(x) for x in comb + plait], k=0.005), (-0.42, 0.80, -0.40), (0.42, 1.70, 0.36), 3800, 0.0080)
    # long: a parting, and two thick locks that come down over the shoulders
    fall_back = [tube([on(x, 1.58, -0.18, 0.016), on(x * 1.1, 1.40, -0.30, 0.024), (x * 1.14, 1.22, -0.276), (x * 1.12, 1.045 + 0.014 * (i % 2), -0.262)], 0.039, 0.034) for i, x in enumerate((-0.21, -0.126, -0.042, 0.042, 0.126, 0.21))]
    fall_side = [tube([on(0.0, 1.62, k, 0.018), on(0.17, 1.57, k * 1.05, 0.026), on(0.30, 1.42, k * 1.05, 0.028), (0.318, 1.22, k * 1.04), (0.300, 1.050 + 0.012 * (i % 2), k)], 0.039, 0.035) for i, k in enumerate((-0.005, -0.080, -0.155))]
    fall_front = [tube([on(0.01, 1.60, z0, 0.020), on(0.15, 1.52, z0 + 0.05, 0.030), on(0.27, 1.42, z1, 0.030), (x2, 1.24, z2), (x2 - 0.035, 1.05, z2 + 0.030), (x2 - 0.060, low, z2 + 0.022)], 0.040, 0.026) for z0, z1, x2, z2, low in ((0.17, 0.165, 0.268, 0.175, 0.865), (0.13, 0.110, 0.300, 0.125, 0.885), (0.09, 0.055, 0.312, 0.068, 0.915))]
    part('hair_long', 'head', join(base(1.045, 1.46), *[both(x) for x in fall_side + fall_front], *fall_back, k=0.006), (-0.42, 0.82, -0.40), hi, 3600, 0.0080)
    # afro: a cloud of little loops
    cloud, wide = [], np.array((0.345, 0.300, 0.320)); mid = np.array((0, 1.385, -0.035))
    for i in range(190):
        y = 1 - 2 * (i + 0.5) / 190; a = i * golden; r = math.sqrt(1 - y * y); cloud.append(mid + wide * (r * math.cos(a), y, r * math.sin(a)))
    cloud = np.array(cloud)
    def puff(p):
        out = ball(mid, wide)(p); near = out < 0.10
        if near.any(): out[near] = np.minimum(out[near], np.min([np.linalg.norm(p[near] - c, axis=1) for c in cloud], 0) - 0.043)
        return out
    part('hair_afro', 'head', cut(cut(puff, box((0, 1.040, 0.262), (0.42, 0.415, 0.235), 0.05), 0.03), box((0, 0.60, 0), (0.6, 0.52, 0.6), 0.01), 0.02), (-0.42, 1.08, -0.42), (0.42, 1.75, 0.40), 3600, 0.0085)
    # pigtails: parted down the middle, tied over the ears, two bunches that swing outwards
    knot = np.array((0.285, 1.365, -0.085))
    comb = [tube([on(0.006, 1.62, z, 0.016), on(0.15, 1.58, z * 0.9 - 0.01, 0.026), knot + (-0.02, 0.02, 0.01 * i - 0.03)], 0.040, 0.026) for i, z in enumerate((0.20, 0.125, 0.045, -0.035, -0.115))] + [tube([on(0.10, 1.475, 0.25, 0.012), on(0.22, 1.455, 0.13, 0.022), knot + (-0.02, 0.0, 0.03)], 0.036, 0.024)] + [tube([on(0.010, y, -0.28, 0.014), on(0.15, y + 0.03, -0.24, 0.024), knot + (-0.015, -0.03, -0.02)], 0.040, 0.026) for y in (1.50, 1.42, 1.34, 1.26, 1.18)]
    bunch = [tube([knot, knot + (0.075, 0.020 + dy, dz), (0.415 + dx, 1.245, -0.085 + dz * 1.6), (0.400 + dx, 1.090 + 0.02 * dy, -0.080 + dz * 1.3)], 0.034, 0.024) for dx, dy, dz in ((0.0, 0.010, 0.034), (0.020, 0.0, 0.0), (0.0, 0.010, -0.034), (-0.040, -0.030, 0.018), (-0.040, -0.030, -0.018))]
    part('hair_pigtails', 'head', join(base(1.040, 1.46), *[both(x) for x in comb + bunch], both(ball(knot + (0.028, 0, 0), (0.036, 0.052, 0.052))), k=0.005), (-0.50, 1.02, -0.40), (0.50, 1.62, 0.36), 3800, 0.0080)
    # buns: everything combed up into two balls of yarn
    top = np.array((0.158, 1.612, -0.020)); turns = np.linspace(0, 1, 34); lat = math.pi * (turns - 0.5) * 0.92; lon = turns * math.tau * 4.5
    wound = tube((top + 0.092 * np.column_stack((np.cos(lat) * np.cos(lon), np.sin(lat), np.cos(lat) * np.sin(lon)))).tolist(), 0.027, None, 2)
    rise = [tube([on(x, y, z, 0.012), on(x * 0.95 + 0.01, (y + 1.56) / 2 + 0.02, z * 0.72, 0.026), top + (0.01, -0.085, 0)], 0.039, 0.030) for x, y, z in ((0.035, 1.47, 0.25), (0.115, 1.47, 0.24), (0.200, 1.455, 0.19), (0.27, 1.445, 0.09), (0.28, 1.420, 0.00), (0.28, 1.350, -0.085), (0.27, 1.260, -0.125), (0.25, 1.180, -0.17), (0.18, 1.160, -0.25), (0.105, 1.155, -0.26), (0.035, 1.155, -0.26))]
    part('hair_buns', 'head', join(base(1.040, 1.46), *[both(x) for x in rise], both(ball(top, (0.098, 0.098, 0.098))), both(ring(top + (0, -0.082, 0), (0.062, 0.062), 0.022)), both(wound), k=0.005), lo, (0.40, 1.78, 0.40), 3800, 0.0080)
    # mohawk: shaved sides and a crest of standing strands
    crest = []
    for i, a in enumerate(np.linspace(-0.75, 2.05, 13)):
        d = np.array((0, math.cos(a), -math.sin(a))); size = 0.175 * math.sin(math.pi * (0.16 + 0.76 * i / 12)) + 0.030
        for j, x in enumerate((-0.036, 0.0, 0.036)):
            q = on(x, 1.275 + d[1], d[2], -0.004); q[0] = x; crest.append(tube([q, q + d * size * 0.55 + (x * 0.18, 0, 0), q + d * (size + 0.016 * ((i + j) % 2)) + (x * 0.55, 0, -0.012 * (i % 2))], 0.031, 0.022, 4))
    part('hair_mohawk', 'head', join(shell(1.018, 1.45, 1.15), *crest, k=0.004), lo, (0.40, 1.80, 0.42), 2800, 0.0080)
    # bowl: strands from the crown of the head down to one straight line all around
    bowl = []
    for i in range(30):
        a = (i + 0.5) / 30 * math.tau; c, d = math.sin(a), math.cos(a); low = 1.408 if d > 0.35 else 1.375 if d > -0.25 else 1.300   # front, over the ears, back
        bowl.append(tube([on(0.02 * c, 1.62, -0.03 + 0.02 * d, 0.024), on(0.17 * c, 1.60, -0.02 + 0.17 * d, 0.036), on(0.27 * c, 1.50, 0.25 * d, 0.044), on(0.30 * c, low + 0.028, 0.27 * d, 0.040), on(0.30 * c, low, 0.27 * d, 0.026)], 0.036, 0.034))
    part('hair_bowl', 'head', join(shell(1.040, 1.46, 1.16), *bowl, k=0.005), lo, (0.40, 1.72, 0.40), 3600, 0.0080)
    # ringlets: a parting, and corkscrews of yarn hanging all around
    curls = []
    for i, (x, z, low) in enumerate(((0.255, 0.120, 1.06), (0.300, 0.040, 1.02), (0.312, -0.050, 1.05), (0.295, -0.140, 1.01), (0.225, -0.225, 1.04), (0.120, -0.265, 1.01), (0.030, -0.275, 1.05))):
        t = np.linspace(0, 1, 18); w = t * math.tau * 3.2 + i; start = 1.42; r = 0.027 * np.minimum(1, t * 5)
        curls.append(tube(np.column_stack((x + r * np.cos(w), start + (low - start) * t, z + r * np.sin(w))).tolist(), 0.027, 0.020, 2))
        curls.append(tube([on(0.0, 1.62, min(0.17, z * 0.75), 0.018), on(x * 0.62, 1.58, z * 0.85, 0.026), (x, 1.425, z)], 0.042, 0.032))
    curls.append(tube([on(0.0, 1.60, 0.19, 0.022), on(0.13, 1.51, 0.24, 0.030), on(0.24, 1.44, 0.17, 0.024), (0.262, 1.39, 0.125)], 0.040, 0.030))
    part('hair_ringlets', 'head', join(base(1.045, 1.46), *[both(c) for c in curls], k=0.004), (-0.42, 0.96, -0.40), hi, 4200, 0.0080)


def hats():
    lo, hi = (-0.46, 1.28, -0.46), (0.46, 2.05, 0.60)
    dome = lambda y, half: cut(ball((0, y, -0.005), half), box((0, y - 0.5, 0), (0.6, 0.5, 0.6), 0.005), 0.012)
    def panels(f, n=6, deep=0.007):   # sewn from n pieces: a groove runs along every seam
        def g(p): a = np.arctan2(p[:, 2], p[:, 0]); d = np.abs(((a / math.tau * n) % 1) - 0.5) * 2; r = np.hypot(p[:, 0], p[:, 2]); return f(p) + deep * np.exp(-(((1 - d) * r * math.pi / n) / 0.012) ** 2) * smooth(0.03, 0.09, r)
        return g
    def ribs(f, n=44, deep=0.006):
        def g(p): return f(p) + deep * np.cos(np.arctan2(p[:, 2], p[:, 0]) * n)
        return g
    crown_of = lambda y, half: panels(dome(y, half))
    part('hat_cap', 'head', join(crown_of(1.425, (0.300, 0.262, 0.272)), band(dome(1.425, (0.300, 0.262, 0.272)), 1.425, 1.452, 0.006), cut(cut(ball((0, 1.400, 0.250), (0.225, 0.075, 0.270)), box((0, 1.24, 0.3), (0.5, 0.175, 0.6), 0.004), 0.008), box((0, 1.66, 0.3), (0.5, 0.21, 0.6), 0.004), 0.008), ball((0, 1.688, -0.005), (0.030, 0.016, 0.030)), k=0.004), lo, hi, 900, h=0.009)
    # A knitted beanie: it follows the head, with a thick folded cuff in the colour of the pompom
    part('hat_beanie', 'head', join(lambda p: np.maximum(head_shape(p) - 0.024, 1.455 - p[:, 1]), ribs(cut(ball((0, 1.475, -0.004), (0.262, 0.235, 0.232)), box((0, 0.955, 0), (0.6, 0.5, 0.6), 0.005), 0.01), 26, 0.005), k=0.035), lo, hi, 900, h=0.0085)
    part('hat_cuff', 'head', ribs(slab(head_shape, 1.40, 1.432, 1.512, 0.030), 40, 0.006), lo, hi, 760, h=0.0085)
    part('hat_pom', 'head', lambda p: ball((0, 1.765, 0), (0.088, 0.088, 0.088))(p) + 0.012 * np.sin(60 * p[:, 0] + 3) * np.sin(57 * p[:, 1]) * np.sin(63 * p[:, 2] + 1), lo, hi, 300, h=0.010)
    # A traffic cone: rubber, square foot and two reflective sleeves
    cone_ = cone((0, 1.51, 0), 0.205, 0.042, 0.47)
    part('hat_cone', 'head', join(box((0, 1.505, 0), (0.285, 0.024, 0.285), 0.020), cone_), lo, hi, 320)
    part('hat_stripe', 'head', join(band(cone_, 1.610, 1.690, 0.005), band(cone_, 1.775, 1.835, 0.005)), lo, hi, 260, h=0.009)
    crown = cut(cone((0, 1.455, 0), 0.268, 0.300, 0.245, 0.008), cone((0, 1.40, 0), 0.240, 0.275, 0.40, 0.004), 0.006)
    def points(p): a = np.arctan2(p[:, 2], p[:, 0]); return (p[:, 1] - (1.585 + 0.105 * (np.abs(((a / math.tau * 7) % 1) * 2 - 1) - 0.35))) * 0.62
    part('hat_crown', 'head', join(lambda p: np.maximum(crown(p), points(p)), ring((0, 1.468, 0), (0.274, 0.274), 0.013)), lo, hi, 760, h=0.0085)
    part('hat_gems', 'head', join(*[ball((0.284 * math.cos(a), 1.530, 0.284 * math.sin(a)), (0.030, 0.034, 0.030)) for a in [i * math.tau / 7 + 0.22 for i in range(7)]]), lo, hi, 330, h=0.0085)
    part('hat_spinner', 'head', join(crown_of(1.425, (0.298, 0.240, 0.268)), band(dome(1.425, (0.298, 0.240, 0.268)), 1.425, 1.455, 0.007)), lo, hi, 800, h=0.009)
    part('hat_blades', 'head', join(cone((0, 1.64, 0), 0.013, 0.013, 0.075, 0.006), *[ball((s * 0.115, 1.715, s * 0.012), (0.115, 0.016, 0.042)) for s in (1, -1)], ball((0, 1.722, 0), (0.026, 0.024, 0.026))), lo, hi, 260, h=0.009)
    # A knitted bow, tied on one side of the head: two loops, a knot and two tails
    at, turn = np.array((0.158, 1.560, 0.150)), spin((-0.45, 0.42, -0.42))
    def bow(p):
        q = (p - at) @ turn; x = np.abs(q[:, 0]); y, z = q[:, 1], q[:, 2]; wide = 0.022 + 0.062 * smooth(0.0, 0.115, x)
        loops = np.maximum(np.maximum(np.abs(y) - wide, x - 0.150), np.abs(np.abs(z - 0.010) - 0.026 * np.sin(np.clip(x / 0.150, 0, 1) * math.pi) ** 0.7) - 0.011) * 0.75
        tails = np.maximum(np.maximum(np.abs(x - 0.020 - 0.55 * (-y)) - 0.026, np.abs(z) - 0.010), np.maximum(y, -0.120 - y)) * 0.8
        return np.minimum(np.minimum(loops, tails), box((0, 0, 0.012), (0.030, 0.034, 0.030), 0.018)(q))
    part('hat_bow', 'head', bow, (-0.02, 1.38, -0.02), (0.36, 1.74, 0.34), 1300, h=0.0062)
    brim = cone((0, 1.395, 0), 0.400, 0.290, 0.085, 0.012); top = cone((0, 1.455, 0), 0.288, 0.225, 0.270, 0.035)
    def stitched(p): r = np.hypot(p[:, 0], p[:, 2]); return brim(p) + 0.0045 * np.cos((r - 0.30) * 210) * smooth(0.27, 0.30, r)
    part('hat_bucket', 'head', cut(join(panels(top, 4), stitched, k=0.008), cone((0, 1.33, 0), 0.262, 0.245, 0.16, 0.02)), lo, hi, 1100, h=0.0085)
    part('hat_box', 'head', cut(join(box((0, 1.640, 0), (0.290, 0.170, 0.262), 0.010), box((0.345, 1.795, 0), (0.075, 0.009, 0.250), 0.006, (0, 0, -0.45)), box((-0.345, 1.795, 0), (0.075, 0.009, 0.250), 0.006, (0, 0, 0.45))), box((0, 1.80, 0), (0.270, 0.13, 0.242), 0.006), 0.004), lo, hi, 320)
    part('hat_tape', 'head', join(box((0, 1.638, 0.2620), (0.050, 0.166, 0.0070), 0.002), box((0, 1.638, -0.2620), (0.050, 0.166, 0.0070), 0.002)), lo, hi, 60, h=0.0045)


def trades():
    """One thing for each scientist, so they can be told apart by their outline."""
    # A tailor's tape around the neck, worn as a doctor wears the stethoscope
    cloth = lambda p: np.maximum(torso(p) - 0.018, -9)
    def strip(out, thick, wide, lo, hi): return lambda p: np.maximum(np.maximum(np.abs(cloth(p) - out) - thick, np.abs(np.abs(p[:, 0]) - (0.128 + 0.05 * smooth(0.98, 0.80, p[:, 1]) * 0)) - wide), np.maximum(np.maximum(lo - p[:, 1], p[:, 1] - hi), 0.01 - p[:, 2]))
    left = lambda p: np.maximum(strip(0.022, 0.0065, 0.027, 0.690, 1.02)(p), -p[:, 0]); right = lambda p: np.maximum(strip(0.022, 0.0065, 0.027, 0.610, 1.02)(p), p[:, 0])
    neck = lambda p: np.maximum(np.maximum(np.abs(np.hypot(p[:, 0] / 1.06, p[:, 2] + 0.012) - 0.146) - 0.0075, np.abs(p[:, 1] - 1.030 + 0.10 * np.maximum(p[:, 2], 0)) - 0.030), p[:, 2] - 0.095)
    lo, hi = (-0.22, 0.59, -0.20), (0.22, 1.09, 0.26)
    part('own_tape', 'chest', join(left, right, neck, k=0.010), lo, hi, 900, 0.0058)
    def marks(p):
        k = np.round(p[:, 1] / 0.030); long = np.where(k % 2 == 0, 0.020, 0.011); x = np.abs(p[:, 0]) - 0.128 + 0.027 - long   # they start at the inner edge
        return np.maximum(np.maximum(np.abs(p[:, 1] - k * 0.030) - 0.0042, np.abs(x) - long), np.maximum(np.maximum(np.abs(cloth(p) - 0.0275) - 0.0045, np.where(p[:, 0] > 0, 0.700, 0.620) - p[:, 1]), np.maximum(p[:, 1] - 0.985, 0.01 - p[:, 2])))
    part('own_marks', 'chest', marks, lo, hi, 700, 0.0044)
    # A steel thimble for a hat, dimples included
    wall = cone((0, 1.492, 0.0), 0.098, 0.076, 0.165, 0.022); i = np.arange(5)
    def thimble(p):
        a = np.arctan2(p[:, 2], p[:, 0]); d = 9.0
        for r in range(4):
            y = 1.548 + r * 0.026; n = 14; u = ((a / math.tau * n + 0.5 * (r % 2)) % 1 - 0.5) * math.tau / n * 0.088; d = np.minimum(d, np.hypot(u, p[:, 1] - y))
        top = np.min([np.hypot(p[:, 0] - x, p[:, 2] - z) for x, z in ((0, 0), (0.030, 0.010), (-0.030, 0.010), (0.014, -0.028), (-0.014, -0.028), (0, 0.036))], 0)
        return join(lambda q: wall(q) + 0.0065 * smooth(0.0105, 0.004, np.where(q[:, 1] > 1.645, top, d)), ring((0, 1.500, 0), (0.101, 0.101), 0.0125))(p)
    part('own_thimble', 'head', thimble, (-0.13, 1.47, -0.13), (0.13, 1.68, 0.13), 1500, 0.0052)


def gear():
    # Everybody taken here wears a printed label on the back. Its barcode is drawn by the game: see src/label.js.
    back = lambda p: np.maximum(np.abs(folds(lambda q: np.maximum(torso(q) - 0.006, 0.585 - q[:, 1]), 0.0085, 0.74, 0.14)(p) - 0.003) - 0.005, p[:, 2])
    part('tag', 'chest', lambda p: np.maximum(back(p), np.maximum(np.abs(p[:, 0]) - 0.105, np.abs(p[:, 1] - 0.835) - 0.072)), (-0.14, 0.74, -0.24), (0.14, 0.93, -0.05), 160, h=0.006)
    part('wear_pack', 'chest', join(box((0, 0.850, -0.270), (0.175, 0.180, 0.100), 0.085), box((0, 0.775, -0.375), (0.120, 0.075, 0.045), 0.040), box((0, 1.035, -0.255), (0.045, 0.030, 0.014), 0.012), both(box((0.128, 0.900, 0.0), (0.026, 0.150, 0.180), 0.022)), k=0.008), (-0.25, 0.62, -0.45), (0.25, 1.10, 0.22), 460)
    part('wear_scarf', 'chest', join(ring((0, 1.040, 0.0), (0.140, 0.128), 0.052, 0.95), limb((0.085, 1.02, 0.165), (0.110, 0.79, 0.200), (0.050, 0.020), (0.055, 0.020), 0.018), k=0.012), (-0.22, 0.75, -0.2), (0.22, 1.12, 0.26), 420)
    part('wear_cape', 'chest', join(limb((0, 1.03, -0.150), (0, 0.50, -0.275), (0.185, 0.018), (0.290, 0.020), 0.016), ring((0, 1.032, 0.0), (0.135, 0.125), 0.030)), (-0.32, 0.46, -0.32), (0.32, 1.08, 0.2), 360)
    # A short knitted skirt: it comes out from under the shirt and opens in pleats, wide enough for running legs
    def skirt(p):
        t = np.clip((0.612 - p[:, 1]) / 0.200, 0, 1); an = np.arctan2(p[:, 2] / 0.80, p[:, 0]); rx, rz = 0.238 + 0.130 * t ** 0.85, 0.165 + 0.155 * t ** 0.85; k = np.hypot(p[:, 0] / rx, (p[:, 2] - 0.004) / rz)
        d = (k - 1) * np.minimum(rx, rz) + 0.014 * t * np.cos(an * 18); return np.maximum(np.abs(d) - 0.010, np.maximum(0.412 - p[:, 1], p[:, 1] - 0.612)) * 0.85
    part('wear_skirt', 'hips', join(skirt, lambda p: np.maximum(np.abs(skirt(p)) - 0.006, np.maximum(0.412 - p[:, 1], p[:, 1] - 0.436)), k=0.004), (-0.42, 0.39, -0.38), (0.42, 0.63, 0.38), 1500, h=0.0080)
    part('wear_float', 'hips', ring((0, 0.665, 0.01), (0.335, 0.265), 0.098), (-0.46, 0.55, -0.40), (0.46, 0.78, 0.42), 560)


def weapon():
    """The portal pistol, muzzle towards +z and the palm at the grip: the shell of some beetle, brass claws, and a ball of yarn where the ammunition goes."""
    side = lambda f: lambda p: f(p[:, [0, 2, 1]])   # something that stood up now points forward
    belly = ball((0, 0.052, -0.012), (0.049, 0.046, 0.098))
    def plates(p): z = (p[:, 2] + 0.115) / 0.034; u = z % 1; return belly(p) - 0.0065 * smooth(0.0, 0.85, u) * smooth(1.0, 0.86, u) * smooth(0.075, 0.03, p[:, 2])   # overlapping rings, like an abdomen
    grip = tube([(0, 0.030, -0.028), (0, -0.030, -0.044), (0, -0.088, -0.072), (0, -0.118, -0.080)], 0.031, 0.025); held = lambda p: grip(p) + 0.0035 * np.sin((p[:, 1] - 0.45 * p[:, 2]) * 210) * smooth(0.012, -0.012, p[:, 1])
    tail = tube([(0, 0.056, -0.085), (0, 0.078, -0.142), (0, 0.132, -0.172), (0, 0.186, -0.150), (0, 0.200, -0.108), (0, 0.176, -0.092)], 0.027, 0.0065); rings = lambda p: tail(p) + 0.0022 * np.cos(np.arctan2(p[:, 1] - 0.13, p[:, 2] + 0.105) * 17)
    neck = tube([(0, 0.052, 0.050), (0, 0.050, 0.100), (0, 0.047, 0.150)], 0.036, 0.021)
    shell = cut(join(plates, held, rings, neck, both(tube([(0.036, 0.040, 0.070), (0.052, 0.058, 0.020), (0.046, 0.072, -0.050)], 0.0095, 0.004)), k=0.016), ball((0, 0.122, 0.012), (0.046, 0.046, 0.046)), 0.006)
    part('gun_shell', 'hand', shell, (-0.075, -0.155, -0.21), (0.075, 0.215, 0.18), 2400, h=0.0034)
    claws = []
    for k in range(3):
        a = math.pi / 2 + k * math.tau / 3; at = lambda r, z: (math.cos(a) * r, 0.047 + math.sin(a) * r, z); claws.append(tube([at(0.018, 0.138), at(0.041, 0.158), at(0.050, 0.192), at(0.036, 0.226), at(0.014, 0.246)], 0.0105, 0.0032))
    dome = lambda turn: tube([(math.sin(g) * 0.053 * math.cos(turn), 0.112 + math.cos(g) * 0.056, 0.012 + math.sin(g) * 0.053 * math.sin(turn)) for g in np.linspace(-1.75, 1.75, 9)], 0.0042)
    guard = tube([(0, 0.014, 0.052), (0, -0.026, 0.052), (0, -0.050, 0.018), (0, -0.046, -0.030)], 0.0062); trigger = tube([(0, 0.012, 0.020), (0, -0.014, 0.024), (0, -0.030, 0.012)], 0.0075, 0.0045)
    pipes = both(tube([(0.036, 0.098, 0.040), (0.047, 0.082, 0.076), (0.038, 0.060, 0.112), (0.018, 0.050, 0.136)], 0.0062))
    metal = join(*claws, side(ring((0, 0.140, 0.047), (0.024, 0.024), 0.0085)), side(ring((0, 0.106, 0.050), (0.033, 0.033), 0.0050)), ring((0, 0.098, 0.012), (0.046, 0.046), 0.0085), dome(0.6), dome(0.6 + math.pi / 2), guard, trigger, pipes, ball((0, 0.172, 0.012), (0.011, 0.011, 0.011)), ball((0, -0.124, -0.082), (0.031, 0.012, 0.031)), k=0.004)
    part('gun_metal', 'hand', metal, (-0.075, -0.15, -0.13), (0.075, 0.195, 0.26), 3000, h=0.0030)
    def wound(p):
        q = p - np.array((0, 0.120, 0.012)); a = q @ spin((0.5, 0.2, 0.3)); b = q @ spin((1.7, 0.6, -0.4)); near = np.sin(q[:, 0] * 60 + 1) > 0
        return np.linalg.norm(q, axis=1) - 0.036 - 0.0032 * np.abs(np.where(near, np.sin(a[:, 1] * 330), np.sin(b[:, 1] * 330)))
    part('gun_yarn', 'hand', wound, (-0.045, 0.075, -0.033), (0.045, 0.165, 0.057), 900, h=0.0032)
    # The holster: thick leather around the nose of the pistol, a rolled edge, a strap that goes under the coat, and big stitches.
    pouch = join(cut(side(cone((0, 0.074, 0.050), 0.074, 0.060, 0.215, 0.034)), side(cone((0, 0.030, 0.050), 0.062, 0.049, 0.232, 0.03)), 0.004), side(ring((0, 0.078, 0.050), (0.069, 0.069), 0.0095)), box((-0.070, 0.050, 0.055), (0.009, 0.034, 0.105), 0.008), k=0.012)
    part('gun_pouch', 'hand', pouch, (-0.095, -0.04, -0.06), (0.095, 0.14, 0.30), 900, h=0.0045)
    ticks = []
    for k in range(11):
        a = k * math.tau / 11 + 0.2; q = lambda r, z, d=0.0: (math.cos(a + d) * r, 0.050 + math.sin(a + d) * r, z); ticks.append(tube([q(0.0735, 0.104), q(0.0765, 0.112, 0.05), q(0.0725, 0.126, 0.13)], 0.0042, bend=2))
    part('gun_stitch', 'hand', join(*ticks), (-0.09, -0.04, 0.09), (0.09, 0.14, 0.14), 700, h=0.0030)
    part('gun_bead', 'hand', ball((0, 0.047, 0.205), (0.017, 0.017, 0.020)), (-0.02, 0.025, 0.18), (0.02, 0.07, 0.23), 160, h=0.0045)


def kept():
    """What toys.bin already has, for when only a few parts are modelled again."""
    raw = open(os.path.join(OUT, 'toys.bin'), 'rb').read(); n = int.from_bytes(raw[:4], 'little'); index = json.loads(raw[4:4 + n]); old = {}
    for name, e in index['parts'].items():
        get = lambda key, kind, wide: np.frombuffer(raw, kind, e['at'][key][1], 4 + n + e['at'][key][0]).reshape(-1, wide)
        old[name] = dict(bone=e['bone'], v=get('v', '<f4', 3), n=get('n', '<f4', 3), t=get('t', '<u2', 3)) | ({'extra': get('extra', '<f4', 4)} if 'extra' in e['at'] else {})
    return old


def save(bodies):
    """toys.bin: a JSON index, then plain arrays the page can use as they are."""
    index, blob = {'bones': BONES, 'joints': [JOINTS[k] for k in BONES], 'parts': {}}, b''
    for name, m in list(bodies.items()) + list(PARTS.items()):
        e = {'bone': m.get('bone'), 'verts': len(m['v']), 'at': {}}
        for key, arr in (('v', m['v'].astype('<f4')), ('n', m['n'].astype('<f4')), ('extra', m['extra'].astype('<f4') if 'extra' in m else None), ('t', m['t'].astype('<u2'))):
            if arr is None: continue
            raw = arr.tobytes(); raw += b'\0' * (-len(raw) % 4); e['at'][key] = [len(blob), arr.size]; blob += raw
        index['parts'][name] = e; print(f"PART {name:14} {len(m['t']):5} triangles")
    head = json.dumps(index, separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4)
    with open(os.path.join(OUT, 'toys.bin'), 'wb') as f: f.write(len(head).to_bytes(4, 'little') + head + blob)
    print('TOTAL', len(blob) // 1024, 'KB')


bpy.ops.wm.read_factory_settings(use_empty=True)
bodies = {}
if not ONLY:
    bodies = {'body': body(), 'scientist': scientist()}
    # The same two with a third of the triangles: outside the menu nobody is ever closer than a thumb's width.
    DETAIL = 0.22; bodies |= {'body_far': body(), 'scientist_far': scientist()}; DETAIL = 1.0
faces(); hats(); gear(); trades(); weapon()
DETAIL = 0.27; hairs(); PARTS |= {k + '_far': PARTS.pop(k) for k in [k for k in PARTS if k.startswith('hair_')]}; DETAIL = 1.0; hairs()
if ONLY: PARTS = kept() | PARTS
save(bodies)
