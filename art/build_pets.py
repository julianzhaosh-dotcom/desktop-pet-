# Blender (headless) build script for the chibi pets.
# Run: blender -b --python art/build_pets.py -- <outdir> [species...]
# Bodies are sculpted as smooth-blended signed-distance fields (ellipsoids / round cones joined
# with a polynomial smooth-min), polygonised with marching cubes, decimated symmetrically,
# vertex-painted with soft gradients, skinned to an armature and exported as GLB.
# All modelling coordinates are three.js coordinates (Y up, pet faces +Z, ground at y=0).
import bpy, bmesh, sys, os, math
import numpy as np
from skimage.measure import marching_cubes

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else '/tmp/pets'
ONLY = argv[1:] or ['mochi', 'lumi', 'bamboo']
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- helpers
def hexc(h):
    h = h.lstrip('#'); c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)  # linear

def V(*a): return np.array(a, dtype=float)
def norm(v): return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)
def sstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t):
    t = np.asarray(t)[..., None] if np.ndim(t) else t
    return a * (1 - t) + b * t

def to_b(p):  # three -> blender coords
    p = np.asarray(p, float); return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)

def smin(a, b, k):
    if k <= 0: return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)

class Prim:
    def __init__(self, fn, bone, k=0.0, lo=None, hi=None):
        self.fn, self.bone, self.k, self.lo, self.hi = fn, bone, k, lo, hi

def ellipsoid(c, r, bone, k=0.0, rot=None):
    c = V(*c); r = V(*r)
    R = np.eye(3) if rot is None else rot
    def fn(P):
        q = (P - c) @ R  # into local
        k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1)
        return k0 * (k0 - 1) / (k1 + 1e-9)
    m = r.max(); return Prim(fn, bone, k, c - m, c + m)

def rcone(a, b, ra, rb, bone, k=0.0, flat=None):
    """Round cone (capsule with varying radius). flat=(axis, s) squashes it along axis by s."""
    a = V(*a); b = V(*b); ba = b - a; L2 = ba @ ba
    def fn(P):
        pa = P - a
        s = 1.0
        if flat is not None:
            n = norm(V(*flat[0])); s = flat[1]
            pa = pa + (1 / s - 1) * (pa @ n)[:, None] * n[None]
        h = np.clip((pa @ ba) / L2, 0, 1)
        d = np.linalg.norm(pa - h[:, None] * ba[None], axis=-1) - (ra + (rb - ra) * h)
        return d * s
    m = max(ra, rb); return Prim(fn, bone, k, np.minimum(a, b) - m, np.maximum(a, b) + m)

def catmull(ctrl, per=8):
    P = [ctrl[0]] + list(ctrl) + [ctrl[-1]]; out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for t in np.linspace(0, 1, per, endpoint=False):
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(ctrl[-1]); return np.array(out)

def field(prims, P):
    d = prims[0].fn(P)
    for p in prims[1:]: d = smin(d, p.fn(P), p.k)
    return d

def poly_sdf(prims, h=0.014, pad=0.08):
    lo = np.min([p.lo for p in prims], 0) - pad; hi = np.max([p.hi for p in prims], 0) + pad
    lo[0] = -max(abs(lo[0]), abs(hi[0])); hi[0] = -lo[0]  # symmetric in x
    n = np.ceil((hi - lo) / h).astype(int) + 1
    xs = [lo[i] + np.arange(n[i]) * h for i in range(3)]
    G = np.stack(np.meshgrid(*xs, indexing='ij'), -1).reshape(-1, 3)
    vol = np.empty(len(G), np.float32)
    for i in range(0, len(G), 2_000_000): vol[i:i + 2_000_000] = field(prims, G[i:i + 2_000_000])
    vol = vol.reshape(n)
    verts, faces, _, _ = marching_cubes(vol, 0.0, spacing=(h, h, h))
    verts = verts + lo
    return verts, faces[:, ::-1]

def decimate(verts, faces, target, sym=True):
    me = bpy.data.meshes.new('tmp'); me.from_pydata(to_b(verts).tolist(), [], faces.tolist())
    ob = bpy.data.objects.new('tmp', me); bpy.context.scene.collection.objects.link(ob)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    ratio = min(1.0, target / max(1, len(me.polygons)))
    if ratio < 1:
        md = ob.modifiers.new('d', 'DECIMATE'); md.ratio = ratio
        if sym: md.use_symmetry = True; md.symmetry_axis = 'X'
    sm = ob.modifiers.new('s', 'SMOOTH'); sm.factor = 0.5; sm.iterations = 4
    dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg); m2 = ev.to_mesh()
    bv = np.array([v.co[:] for v in m2.vertices]); fs = [list(p.vertices) for p in m2.polygons]
    ev.to_mesh_clear(); bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    tv = np.stack([bv[:, 0], bv[:, 2], -bv[:, 1]], -1)  # back to three coords
    return tv, fs

def project(prims, P, iters=6):
    """Project points onto the SDF surface; returns points and unit normals."""
    P = np.array(P, float).reshape(-1, 3); e = 1e-3
    for _ in range(iters):
        d = field(prims, P)
        g = np.stack([(field(prims, P + V(*o) * e) - d) / e for o in np.eye(3)], -1)
        P = P - d[:, None] * norm(g)
    d = field(prims, P)
    g = norm(np.stack([(field(prims, P + V(*o) * e) - d) / e for o in np.eye(3)], -1))
    return P, g

def weights_for(prims, P, soft=0.05):
    D = np.stack([p.fn(P) for p in prims], -1)
    W = np.exp(-(D - D.min(1, keepdims=True)) / soft)
    bones = sorted(set(p.bone for p in prims))
    out = {b: np.zeros(len(P)) for b in bones}
    for i, p in enumerate(prims): out[p.bone] += W[:, i]
    tot = sum(out.values())
    for b in out: out[b] /= tot
    return out

# ---------- 2D outlines and puffy shapes ----------
def star_outline(R=1.0, ri=0.5, n=5, per=10, round_=0.18):
    pts = []
    for i in range(n * 2):
        a0 = math.pi / 2 + i * math.pi / n
        r0 = R if i % 2 == 0 else ri
        pts.append((r0 * math.cos(a0), r0 * math.sin(a0)))
    pts = np.array(pts)
    # Chaikin smoothing -> puffy rounded star
    for _ in range(3):
        nxt = np.roll(pts, -1, 0); q = 0.75 * pts + 0.25 * nxt; r = 0.25 * pts + 0.75 * nxt
        pts = np.stack([q, r], 1).reshape(-1, 2)
    return pts

def leaf_outline(L=1.0, W=0.42, n=24):
    t = np.linspace(0, 1, n)
    w = W * np.sin(np.pi * t) ** 0.85 * (1 - 0.25 * t)
    right = np.stack([w, t * L], -1); left = np.stack([-w[::-1], t[::-1] * L], -1)
    return np.concatenate([right[:-1], left[:-1]])

def ellipse_outline(a, b, n=32):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False); return np.stack([a * np.cos(t), b * np.sin(t)], -1)

def puffy(outline, h, rings=5, back=True, power=2.0):
    """Closed pillow mesh from a 2D outline. Returns local verts (u, v, w) and faces."""
    c = outline.mean(0); M = len(outline)
    verts = []; faces = []
    sides = [1, -1] if back else [1]
    ring_ids = {}
    # shared rim ring
    rim = [len(verts) + i for i in range(M)]
    verts += [(x, y, 0.0) for x, y in outline]
    for sd in sides:
        prev = rim
        for k in range(1, rings + 1):
            s = 1 - k / (rings + 1)  # scale toward the centre
            z = sd * h * (1 - s ** power) ** 0.5
            ids = [len(verts) + i for i in range(M)]
            verts += [(c[0] + (x - c[0]) * s, c[1] + (y - c[1]) * s, z) for x, y in outline]
            for i in range(M):
                j = (i + 1) % M
                f = [prev[i], prev[j], ids[j], ids[i]]
                faces.append(f if sd > 0 else f[::-1])
            prev = ids
        cid = len(verts); verts.append((c[0], c[1], sd * h))
        for i in range(M):
            j = (i + 1) % M; f = [prev[i], prev[j], cid]
            faces.append(f if sd > 0 else f[::-1])
    if not back:
        cid = len(verts); verts.append((c[0], c[1], -h * 0.15))
        for i in range(M): faces.append([rim[(i + 1) % M], rim[i], cid])
    return np.array(verts), faces

def frame(origin, normal, up=(0, 1, 0)):
    n = norm(V(*normal)); u = V(*up)
    x = norm(np.cross(u, n)); y = np.cross(n, x)
    return V(*origin), x, y, n

def place(local, fr, scale=1.0):
    o, x, y, n = fr
    L = np.asarray(local) * scale
    return o + L[:, :1] * x + L[:, 1:2] * y + L[:, 2:3] * n

def decal(prims, center, outline, lift=0.006, dome=0.0, rings=4, up=(0, 1, 0)):
    """Shape painted onto an SDF surface: outline in the tangent plane at center, conformed to the surface."""
    (c,), (n,) = project(prims, [center])
    o, x, y, nn = frame(c, n, up)
    ol = np.asarray(outline)
    if 0.5 * np.sum(ol[:, 0] * np.roll(ol[:, 1], -1) - np.roll(ol[:, 0], -1) * ol[:, 1]) < 0: outline = ol[::-1]
    verts2 = [(0.0, 0.0, 0.0)]; faces = []
    M = len(outline)
    prev = None
    for k in range(1, rings + 1):
        s = k / rings
        ids = [len(verts2) + i for i in range(M)]
        verts2 += [(px * s, py * s, s) for px, py in outline]
        for i in range(M):
            j = (i + 1) % M
            if prev is None: faces.append([0, ids[i], ids[j]])
            else: faces.append([prev[i], ids[i], ids[j], prev[j]])
        prev = ids
    L = np.array(verts2)
    P = o + L[:, :1] * x + L[:, 1:2] * y
    P, N = project(prims, P)
    rad = L[:, 2]
    P = P + N * (lift + dome * (1 - rad ** 2))[:, None]
    return P, faces, L

def tube(points, r, n=8, caps=True):
    pts = np.asarray(points, float); M = len(pts)
    T = np.gradient(pts, axis=0); T = norm(T)
    ref = V(0, 0, 1)
    verts = []; faces = []
    rr = np.full(M, r) if np.isscalar(r) else np.asarray(r)
    for i in range(M):
        a = norm(np.cross(T[i], ref) if abs(T[i] @ ref) < 0.95 else np.cross(T[i], V(1, 0, 0)))
        b = np.cross(T[i], a)
        for k in range(n):
            th = 2 * math.pi * k / n
            verts.append(pts[i] + rr[i] * (math.cos(th) * a + math.sin(th) * b))
    for i in range(M - 1):
        for k in range(n):
            k2 = (k + 1) % n
            faces.append([i * n + k, i * n + k2, (i + 1) * n + k2, (i + 1) * n + k])
    if caps:
        for end, sgn in ((0, -1), (M - 1, 1)):
            cid = len(verts); verts.append(pts[end] + sgn * T[end] * rr[end] * 0.8)
            for k in range(n):
                k2 = (k + 1) % n
                f = [end * n + k, end * n + k2, cid]
                faces.append(f if sgn > 0 else f[::-1])
    return np.array(verts), faces

def arc_points(prims, center, w, h, n=14, up=(0, 1, 0), lift=0.008, shape='cap'):
    (c,), (nrm,) = project(prims, [center])
    o, x, y, nn = frame(c, nrm, up)
    t = np.linspace(-1, 1, n)
    if shape == 'cap':   # ^ happy eye
        uv = np.stack([t * w, h * (1 - t ** 2)], -1)
    elif shape == 'cup':  # closed eye (smile line)
        uv = np.stack([t * w, -h * (1 - t ** 2)], -1)
    elif shape == 'w':   # cat/pup mouth: two little arcs
        uv = np.stack([t * w, -h * np.abs(np.sin(np.pi * t))], -1)
    P = o + uv[:, :1] * x + uv[:, 1:2] * y
    P, N = project(prims, P)
    return P + N * lift

# ---------------------------------------------------------------- species definitions
def species_def(sp):
    S = {}
    B = []  # body family prims
    H = []  # head family prims
    if sp == 'mochi':
        HC = V(0, 1.58, 0.06); HR = (1.02, 0.80, 0.92)
        H += [ellipsoid(HC, HR, 'head'),
              ellipsoid((0.46, 1.42, 0.28), (0.44, 0.32, 0.40), 'head', 0.28),
              ellipsoid((-0.46, 1.42, 0.28), (0.44, 0.32, 0.40), 'head', 0.28),
              ellipsoid((0, 1.44, 0.58), (0.22, 0.16, 0.16), 'head', 0.18)]
        for sx in (1, -1):  # tiny cheek fluff, not hanging jowls
            H += [rcone((sx * 0.86, 1.36, 0.28), (sx * 0.96, 1.26, 0.28), 0.08, 0.025, 'head', 0.06)]
        torso = ((0, 0.58, -0.06), (0.60, 0.54, 0.62))
        fl = dict(top=(0.27, 0.55, 0.22), bot=(0.29, 0.14, 0.3), r=(0.17, 0.165), paw=((0.29, 0.11, 0.36), (0.19, 0.11, 0.21)))
        bl = dict(haunch=((0.38, 0.42, -0.3), (0.27, 0.3, 0.32)), foot=((0.36, 0.1, -0.14), (0.19, 0.11, 0.24)))
        S.update(outline='#5b3f2f', shadow='#e9cdbf', rim='#fff4e6')
    elif sp == 'lumi':
        HC = V(0, 1.58, 0.05); HR = (1.00, 0.80, 0.90)
        H += [ellipsoid(HC, HR, 'head'),
              ellipsoid((0.46, 1.42, 0.26), (0.44, 0.30, 0.38), 'head', 0.26),
              ellipsoid((-0.46, 1.42, 0.26), (0.44, 0.30, 0.38), 'head', 0.26),
              ellipsoid((0, 1.44, 0.56), (0.18, 0.14, 0.14), 'head', 0.16)]
        for sx in (1, -1):
            H += [rcone((sx * 0.86, 1.34, 0.22), (sx * 1.00, 1.24, 0.20), 0.08, 0.025, 'head', 0.05)]
            # ears are authored as swappable rigid parts (see part_variants), not baked into the head SDF
        torso = ((0, 0.56, -0.06), (0.56, 0.54, 0.62))
        fl = dict(top=(0.25, 0.55, 0.22), bot=(0.26, 0.14, 0.28), r=(0.15, 0.14), paw=((0.26, 0.1, 0.34), (0.17, 0.1, 0.19)))
        bl = dict(haunch=((0.35, 0.42, -0.3), (0.25, 0.3, 0.3)), foot=((0.33, 0.1, -0.14), (0.17, 0.1, 0.22)))
        S.update(outline='#120e1a', shadow='#b8a8e0', rim='#b7a3ff')
    else:
        HC = V(0, 1.58, 0.06); HR = (1.00, 0.80, 0.92)
        H += [ellipsoid(HC, HR, 'head'),
              ellipsoid((0.44, 1.42, 0.28), (0.42, 0.30, 0.38), 'head', 0.26),
              ellipsoid((-0.44, 1.42, 0.28), (0.42, 0.30, 0.38), 'head', 0.26),
              ellipsoid((0, 1.44, 0.57), (0.20, 0.15, 0.15), 'head', 0.16)]
        torso = ((0, 0.58, -0.06), (0.58, 0.54, 0.62))
        fl = dict(top=(0.26, 0.55, 0.22), bot=(0.28, 0.14, 0.3), r=(0.16, 0.155), paw=((0.28, 0.11, 0.36), (0.18, 0.11, 0.2)))
        bl = dict(haunch=((0.37, 0.42, -0.3), (0.28, 0.31, 0.33)), foot=((0.35, 0.1, -0.12), (0.19, 0.11, 0.26)))
        S.update(outline='#5a4636', shadow='#c9d6c4', rim='#f4fff0')
    B += [ellipsoid(*torso, 'body')]
    # one smooth chest, no cone tufts (those read as lumpy "breasts" from the front)
    B += [ellipsoid((0, 0.78, 0.30), (0.40, 0.34, 0.32), 'body', 0.22)]
    for sx, side in ((1, 'L'), (-1, 'R')):
        t = V(*fl['top']) * V(sx, 1, 1); b = V(*fl['bot']) * V(sx, 1, 1)
        B += [rcone(t, b, fl['r'][0], fl['r'][1], 'leg_F' + side, 0.1),
              ellipsoid(V(*fl['paw'][0]) * V(sx, 1, 1), fl['paw'][1], 'leg_F' + side, 0.07)]
        B += [ellipsoid(V(*bl['haunch'][0]) * V(sx, 1, 1), bl['haunch'][1], 'leg_B' + side, 0.12),
              ellipsoid(V(*bl['foot'][0]) * V(sx, 1, 1), bl['foot'][1], 'leg_B' + side, 0.08)]
    S['legs'] = dict(fl=fl, bl=bl)
    S.update(HC=HC, HR=HR, H=H, B=B)
    # extra families
    F = {}
    # Ears are separate rigid variants (part_variants.append_ear_parts) — not skinned into Body.
    if sp == 'mochi':
        F['tail'] = [ellipsoid((0, 0.82, -0.72), (0.2, 0.24, 0.2), 'tail0'),
                     ellipsoid((0.06, 1.0, -0.8), (0.17, 0.2, 0.17), 'tail0', 0.1),
                     ellipsoid((-0.05, 0.94, -0.86), (0.15, 0.17, 0.15), 'tail0', 0.1),
                     rcone((0.0, 1.06, -0.84), (0.04, 1.24, -0.9), 0.13, 0.03, 'tail0', 0.08)]
    elif sp == 'lumi':
        # long curled tail (question-mark curl) made of chained round cones
        ctrl = [V(0, 0.62, -0.56), V(0.2, 0.64, -0.9), V(0.6, 0.72, -1.0), V(0.98, 0.92, -0.8), V(1.14, 1.2, -0.55), V(1.22, 1.45, -0.38), V(1.2, 1.62, -0.3)]
        tp = catmull(ctrl, 8)
        tr = np.linspace(0.13, 0.075, len(tp))
        nb = 5; seg_b = np.minimum((np.arange(len(tp) - 1) * nb) // (len(tp) - 1), nb - 1)
        for i in range(len(tp) - 1):
            B.append(rcone(tp[i], tp[i + 1], tr[i], tr[i + 1], 'tail%d' % seg_b[i], 0.02))
        idx = [int(round(j * (len(tp) - 1) / nb)) for j in range(nb + 1)]
        S['tail_pts'] = [tp[j] for j in idx]
    else:
        F['tail'] = [ellipsoid((0, 0.5, -0.7), (0.22, 0.22, 0.2), 'tail0'),
                     ellipsoid((0.08, 0.6, -0.74), (0.14, 0.14, 0.13), 'tail0', 0.08),
                     ellipsoid((-0.08, 0.42, -0.76), (0.14, 0.14, 0.13), 'tail0', 0.08)]
    S['F'] = F
    return S

# ---------------------------------------------------------------- per species colours
def colorize(sp, fam, P, S, extra=None):  # extra = normals
    n = len(P); y = P[:, 1]; z = P[:, 2]; x = P[:, 0]
    if sp == 'mochi':
        base = hexc('#fffaf1'); warm = hexc('#f4e4cf'); cream = hexc('#fff6e8')
        col = np.tile(base, (n, 1))
        if fam in ('head',):
            # soft cream crown, whiter muzzle/cheeks
            t = sstep(1.7, 2.5, y) * 0.55; col = mix(col, cream, t)
        if fam == 'body':
            col = mix(col, warm, sstep(0.35, 0.02, y) * 0.8)  # paws warmer at the bottom
            col = mix(col, cream, sstep(0.0, -0.6, z) * 0.6)
        if fam == 'ears':
            # caramel ears, darker brown tips (distance from the root)
            root = V(np.sign(1), 2.1, 0)
            d = np.linalg.norm(P - np.stack([np.sign(x) * 0.7, np.full(n, 2.1), np.zeros(n)], -1), axis=-1)
            col = mix(np.tile(hexc('#d9ac80'), (n, 1)), hexc('#8b6a55'), sstep(0.45, 0.95, d))
            col = mix(col, hexc('#d2a072'), sstep(0.25, 0.0, d) * 0.4)
        if fam == 'tail':
            col = mix(np.tile(base, (n, 1)), hexc('#f1dcc3'), sstep(1.0, 1.25, y))
    elif sp == 'lumi':
        base = hexc('#2a2536'); light = hexc('#3e3654'); col = np.tile(base, (n, 1))
        if fam == 'head':
            col = mix(col, light, sstep(1.5, 1.2, y) * sstep(0.2, 0.7, z) * 0.9)  # lighter muzzle/cheeks
            col = mix(col, hexc('#221e2d'), sstep(2.2, 2.7, y) * 0.5)
        if fam == 'body':
            col = mix(col, light, sstep(0.2, 0.5, z) * sstep(1.0, 0.5, y) * 0.8)  # belly
            col = mix(col, hexc('#4a4064'), sstep(0.2, 0.0, y) * 0.7)  # little paws
            col = mix(col, hexc('#2f2840'), sstep(-0.6, -1.2, z))
        if fam == 'inner':
            col = mix(np.tile(hexc('#9b86d9'), (n, 1)), hexc('#c7b8f2'), sstep(2.3, 2.7, y) * 0.5)
    else:
        base = hexc('#ffffff'); col = np.tile(base, (n, 1))
        if fam == 'body':
            col = mix(col, hexc('#f2f4ea'), sstep(0.35, 0.02, y) * 0.8)
        if fam == 'ears':
            sx = np.sign(x); base = np.stack([sx * 0.3, np.full(n, 2.2), np.full(n, -0.04)], -1)
            tipv = np.stack([sx * 0.44, np.full(n, 3.36), np.full(n, -0.12)], -1)
            ax = tipv - base; L = np.linalg.norm(ax[0]); ax = ax / L
            rel = P - base; t = (rel * ax).sum(1) / L
            lat = np.abs(rel[:, 0] - (rel * ax).sum(1) * ax[:, 0])
            halfw = np.interp(t, [0, 0.5, 0.85, 1.0], [0.16, 0.23, 0.15, 0.02])
            front = sstep(0.15, 0.6, extra[:, 2])
            inner = front * sstep(0.62, 0.42, lat / halfw) * sstep(0.08, 0.2, t)
            col = mix(col, hexc('#b7dc98'), inner)
            vein = front * sstep(0.12, 0.04, lat / halfw) * sstep(0.15, 0.3, t) * sstep(0.95, 0.8, t)
            col = mix(col, hexc('#7fb05d'), vein * 0.7)
            col = mix(col, hexc('#8dbf6b'), sstep(0.78, 0.97, t))
        if fam == 'inner':
            col = mix(np.tile(hexc('#b5dc95'), (n, 1)), hexc('#8dbf6b'), sstep(2.5, 3.1, y))
        if fam == 'tail':
            col = mix(col, hexc('#f4f6ee'), 0.3)
    return col

# ---------------------------------------------------------------- build
def build(sp):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    S = species_def(sp)
    families = [('head', S['H'], 0.013, 9000), ('body', S['B'], 0.013, 6500)]
    for name, prims in S['F'].items():
        families.append((name, prims, 0.011, {'tail': 1200}.get(name, 1200)))
    allV = []; allF = []; allC = []; allW = []; allN = []; off = 0
    bones_used = set()
    for fam, prims, h, target in families:
        v, f = poly_sdf(prims, h)
        v, f = decimate(v, f, target)
        _, nrm = project(prims, v, iters=0)
        col = colorize(sp, fam, v, S, nrm)
        allN.append(nrm)
        if fam == 'body':  # soft contact shadow under the chin
            dh = field(S['H'], v)
            col = col * (0.8 + 0.2 * sstep(0.0, 0.28, dh))[:, None]
        if fam in ('ears', 'tail') and sp != 'lumi':
            dh = field(S['H'] if fam == 'ears' else S['B'], v)
            col = col * (0.88 + 0.12 * sstep(0.0, 0.15, dh))[:, None]
        w = weights_for(prims, v, soft=0.05 if fam != 'body' else 0.045)
        bones_used |= set(w)
        allV.append(v); allF += [[i + off for i in poly] for poly in f]; allC.append(col); allW.append((off, len(v), w))
        off += len(v)
        print(sp, fam, len(v), 'verts', len(f), 'faces')
    V_ = np.concatenate(allV); C_ = np.concatenate(allC)

    # armature (three coords) -------------------------------------------------
    HC = S['HC']; legs = S['legs']
    bones = {'root': (V(0, 0, 0), V(0, 0.3, 0), None),
             'body': (V(0, 0.45, -0.08), V(0, 0.95, -0.08), 'root'),
             'head': (V(0, 1.0, 0.0), V(0, 2.0, 0.0), 'body')}
    for sx, side in ((1, 'L'), (-1, 'R')):
        m = V(sx, 1, 1)
        bones['leg_F' + side] = (V(*legs['fl']['top']) * m, V(*legs['fl']['bot']) * m - V(0, 0.05, 0), 'body')
        hh = V(*legs['bl']['haunch'][0]) * m
        bones['leg_B' + side] = (hh + V(0, 0.08, 0), V(*legs['bl']['foot'][0]) * m - V(0, 0.05, 0), 'body')
    # Unified ear bone chain so every authored ear style can parent to the same rig.
    for sx, side in ((1, 'L'), (-1, 'R')):
        # Attach just outside the skull crown so walk wiggle cannot plunge into the head
        bones['ear_' + side] = (V(sx * 0.78, 2.10, 0.06), V(sx * 0.94, 2.48, 0.02), 'head')
        bones['ear2_' + side] = (V(sx * 0.94, 2.48, 0.02), V(sx * 1.04, 2.86, -0.02), 'ear_' + side)
    if sp == 'mochi':
        bones['tail0'] = (V(0, 0.72, -0.62), V(0, 1.15, -0.88), 'body')
    elif sp == 'lumi':
        tp = S['tail_pts']
        for i in range(5):
            bones['tail%d' % i] = (tp[i], tp[i + 1], 'body' if i == 0 else 'tail%d' % (i - 1))
    else:
        bones['tail0'] = (V(0, 0.5, -0.6), V(0, 0.6, -0.9), 'body')

    arm = bpy.data.armatures.new('Rig'); rig = bpy.data.objects.new('Rig', arm)
    bpy.context.scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for name, (hd, tl, par) in bones.items():
        b = arm.edit_bones.new(name); b.head = to_b(hd).tolist(); b.tail = to_b(tl).tolist(); b.roll = 0
        b.use_deform = name != 'root'; eb[name] = b
    for name, (hd, tl, par) in bones.items():
        if par: eb[name].parent = eb[par]; eb[name].use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')

    # body mesh ----------------------------------------------------------------
    me = bpy.data.meshes.new('Body'); me.from_pydata(to_b(V_).tolist(), [], allF); me.update()
    me.shade_smooth()
    me.normals_split_custom_set_from_vertices(to_b(np.concatenate(allN)).tolist())
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', np.concatenate([C_, np.ones((len(C_), 1))], 1).ravel())
    ob = bpy.data.objects.new('Body', me); bpy.context.scene.collection.objects.link(ob)
    vg = {}
    for o0, cnt, w in allW:
        for bname, ww in w.items():
            if bname not in vg: vg[bname] = ob.vertex_groups.new(name=bname)
            for i in np.nonzero(ww > 0.01)[0]:
                vg[bname].add([int(o0 + i)], float(ww[i]), 'REPLACE')
    ob.parent = rig; mod = ob.modifiers.new('Armature', 'ARMATURE'); mod.object = rig
    ob.data.materials.append(mat('body'))

    # rigid parts ------------------------------------------------------------
    parts = []  # (name, verts three, faces, colors, material, bone, origin, parent_name)
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import part_variants as PV
    PV.bind(globals())
    PV.triangle_nose = triangle_nose
    PV.append_ear_parts(sp, S, parts)
    PV.append_face_parts(sp, S, parts)
    PV.append_shared_face(sp, S, parts)
    Hp = S['H']
    if sp == 'lumi':
        # whiskers: thin, light lavender, three per side
        for sx, side in ((1, 'L'), (-1, 'R')):
            for k, dy in enumerate((0.05, -0.02, -0.09)):
                p0 = V(sx * 0.62, 1.36 + dy, 0.5); p1 = V(sx * 1.12, 1.4 + dy * 1.8, 0.45)
                pts = np.linspace(p0, p1, 6)
                tv, tf = tube(pts, np.linspace(0.011, 0.006, 6), 5)
                parts.append(('whisker_%s%d' % (side, k), tv, tf, np.tile(hexc('#c9b8ef'), (len(tv), 1)), 'eye', 'head', p0, None))

    # accessories ---------------------------------------------------------------
    if sp == 'mochi':
        top, tn = project(Hp, [V(0, 2.6, 0.06)]); top = top[0]
        stem = np.array([top + V(0, -0.04, 0), top + V(0.0, 0.08, 0.0), top + V(0.02, 0.18, 0.0), top + V(0.0, 0.26, 0.0)])
        tv, tf = tube(stem, np.array([0.035, 0.032, 0.03, 0.028]), 8)
        allv = [tv]; allf = [tf]; allc = [np.tile(hexc('#5f9e3e'), (len(tv), 1))]
        for sx in (1, -1):
            lv, lf = puffy(leaf_outline(0.36, 0.17), 0.035, rings=4)
            lv[:, 1] -= 0.0
            ang = -sx * 1.05
            R = np.array([[math.cos(ang), -math.sin(ang), 0], [math.sin(ang), math.cos(ang), 0], [0, 0, 1]])
            lv = lv @ R.T
            # tilt leaf slightly forward / cup it
            lv[:, 2] += 0.12 * (lv[:, 0] ** 2) * 3
            lv = lv + top + V(0, 0.24, 0.0)
            col = mix(np.tile(hexc('#7cc95a'), (len(lv), 1)), hexc('#a8e07e'), sstep(0.0, 0.3, np.abs(lv[:, 0] - top[0])))
            # vein
            allf.append([[i + sum(len(a) for a in allv) for i in f] for f in lf]); allv.append(lv); allc.append(col)
        allf[0] = tf
        P = np.concatenate(allv); Fc = []
        o = 0
        for vv, ff in zip(allv, allf):
            Fc += [[i + o for i in f] for f in ff] if ff is tf else ff
            o += len(vv)
        parts.append(('sprout', P, Fc, np.concatenate(allc), 'acc', 'head', top, None))
        # (no ball toy on the model; the blue accent lives in the UI/gear)
    if sp == 'lumi':
        c, nrm = project(Hp, [V(0, 2.2, 0.75)]); c = c[0]; nrm = nrm[0]
        sv, sf = puffy(star_outline(0.17, 0.085), 0.04, rings=4)
        fr = frame(c + nrm * 0.02, nrm)
        P = place(sv, fr)
        col = mix(np.tile(hexc('#f7d96b'), (len(P), 1)), hexc('#fff3b8'), sstep(0.0, 0.04, sv[:, 2]) * 0.6)
        parts.append(('star', P, sf, col, 'acc', 'head', c, None))
        # star speckles on the body (body bone) and a few on the head
        Bp = S['B']
        specks = [((0.34, 0.8, 0.25), 0.065), ((-0.42, 0.6, 0.12), 0.06), ((0.47, 0.45, -0.2), 0.05), ((-0.25, 0.92, -0.35), 0.065), ((0.18, 1.0, -0.45), 0.05), ((-0.46, 0.4, -0.3), 0.05), ((0.2, 0.35, 0.42), 0.045)]
        for k, (pp, r) in enumerate(specks):
            c, nrm = project(Bp, [V(*pp)]); c = c[0]; nrm = nrm[0]
            sv, sf = puffy(star_outline(r, r * 0.48), r * 0.25, rings=2)
            P = place(sv, frame(c + nrm * 0.005, nrm))
            parts.append(('speck%d' % k, P, sf, np.tile(hexc('#f7d96b'), (len(P), 1)), 'glow', 'body', c, None))
        for k, (pp, r) in enumerate([((0.62, 2.0, 0.55), 0.035), ((-0.7, 1.9, 0.5), 0.03), ((-0.35, 2.3, 0.5), 0.028)]):
            c, nrm = project(Hp, [V(*pp)]); c = c[0]; nrm = nrm[0]
            sv, sf = puffy(star_outline(r, r * 0.48), r * 0.25, rings=2)
            P = place(sv, frame(c + nrm * 0.005, nrm))
            parts.append(('hspeck%d' % k, P, sf, np.tile(hexc('#f7d96b'), (len(P), 1)), 'glow', 'head', c, None))
        # tail tip star
        tp = S['tail_pts']; tip = tp[-1]; d = norm(tp[-1] - tp[-2])
        sv, sf = puffy(star_outline(0.25, 0.12), 0.07, rings=4)
        P = place(sv, frame(tip + d * 0.18, V(0.25, 0.1, 1)))
        col = mix(np.tile(hexc('#f7d96b'), (len(P), 1)), hexc('#fff3b8'), sstep(0.0, 0.06, sv[:, 2]) * 0.6)
        parts.append(('tailstar', P, sf, col, 'acc', 'tail4', tip, None))
    if sp == 'bamboo':
        # leaf collar: ring of leaves around the neck + a peach flower
        allv = []; allf = []; allc = []; o = 0
        nL = 8
        for i in range(nL):
            a = (i / nL) * 2 * math.pi + 0.2
            lv, lf = puffy(leaf_outline(0.30, 0.14), 0.028, rings=3)
            lv = lv * V(1, -1, 1)  # point downwards
            # orient: hang from the ring, facing outward, tilted out
            tilt = -0.7
            Rx = np.array([[1, 0, 0], [0, math.cos(tilt), -math.sin(tilt)], [0, math.sin(tilt), math.cos(tilt)]])
            Ry = np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])
            lv = (lv @ Rx.T) @ Ry.T
            ctr = V(math.sin(a) * 0.48, 0.90, math.cos(a) * 0.54 - 0.02)
            lv = lv + ctr
            g = (i % 2)
            col = mix(np.tile(hexc('#8dbf6b' if g else '#7db35c'), (len(lv), 1)), hexc('#4e7a3a'), sstep(0.012, 0.0, np.abs(((lv - ctr) @ np.array([math.cos(a), 0, -math.sin(a)])))) * 0.55)
            allf += [[j + o for j in f] for f in lf]; allv.append(lv); allc.append(col); o += len(lv)
        ring = np.array([[math.sin(a) * 0.46, 0.91, math.cos(a) * 0.52 - 0.02] for a in np.linspace(0, 2 * np.pi, 40)])
        tv, tf = tube(ring, 0.032, 8, caps=False)
        allf += [[j + o for j in f] for f in tf]; allv.append(tv); allc.append(np.tile(hexc('#6aa24a'), (len(tv), 1))); o += len(tv)
        parts.append(('collar', np.concatenate(allv), allf, np.concatenate(allc), 'acc', 'body', V(0, 0.90, 0), None))
        # flower
        fc = V(0.22, 0.86, 0.64)
        allv = []; allf = []; allc = []; o = 0
        for k in range(5):
            a = k / 5 * 2 * math.pi + 0.3
            pv, pf = puffy(ellipse_outline(0.065, 0.09, 18) + V(0, 0.085), 0.028, rings=3)
            R = np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
            pv = pv @ R.T
            allf += [[j + o for j in f] for f in pf]; allv.append(pv)
            allc.append(mix(np.tile(hexc('#f4a27a'), (len(pv), 1)), hexc('#ffd6c2'), sstep(0.0, 0.025, pv[:, 2]) * 0.6)); o += len(pv)
        cv, cf = puffy(ellipse_outline(0.04, 0.04, 16), 0.035, rings=3)
        cv[:, 2] += 0.015
        allf += [[j + o for j in f] for f in cf]; allv.append(cv); allc.append(np.tile(hexc('#f7d96b'), (len(cv), 1))); o += len(cv)
        Pl = np.concatenate(allv)
        P = place(Pl, frame(fc, V(0.35, 0.2, 1.0)))
        parts.append(('flower', P, allf, np.concatenate(allc), 'acc', 'body', fc, None))
    objs = {}
    for name, P, Fc, col, mname, bone, origin, parent in parts:
        org = V(*origin)
        m = bpy.data.meshes.new(name); m.from_pydata(to_b(P - org).tolist(), [], [list(map(int, f)) for f in Fc]); m.update()
        m.shade_smooth()
        c4 = col if col.shape[1] == 4 else np.concatenate([col, np.ones((len(col), 1))], 1)
        a = m.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', c4.ravel())
        m.materials.append(mat(mname))
        o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o)
        o.location = to_b(org).tolist()
        objs[name] = (o, bone, parent)
    bpy.context.view_layer.update()
    for name, (o, bone, parent) in objs.items():
        mw = o.matrix_world.copy()
        if parent:
            o.parent = objs[parent][0]
        else:
            o.parent = rig; o.parent_type = 'BONE'; o.parent_bone = bone
        bpy.context.view_layer.update()
        o.matrix_world = mw
    bpy.context.view_layer.update()
    path = os.path.join(OUT, sp + '.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_skins=True,
                              export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
                              export_normals=True, export_texcoords=False, export_materials='EXPORT',
                              export_influence_nb=4, export_def_bones=False)
    print('EXPORTED', path, os.path.getsize(path))

def triangle_nose(w, h):
    # rounded inverted triangle
    pts = np.array([(-w, h * 0.5), (w, h * 0.5), (0, -h)])
    for _ in range(3):
        nxt = np.roll(pts, -1, 0); q = 0.75 * pts + 0.25 * nxt; r = 0.25 * pts + 0.75 * nxt
        pts = np.stack([q, r], 1).reshape(-1, 2)
    return pts

_mats = {}
def mat(name):
    if name in _mats: return _mats[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; bsdf = nt.nodes.get('Principled BSDF')
    ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'Col'
    nt.links.new(ca.outputs['Color'], bsdf.inputs['Base Color'])
    _mats[name] = m; return m

for sp in ONLY:
    _mats.clear()
    build(sp)
