# Blender (headless) build script for cute chibi / Sanrio-style gear.
# Run: blender -b --python art/build_gear.py -- <out.glb>
# All modelling coordinates are three.js (Y up, pet faces +Z, origin = attachment slot).
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else '/tmp/gear.glb'
os.makedirs(os.path.dirname(os.path.abspath(OUT)) or '.', exist_ok=True)

# ---------------------------------------------------------------- helpers
def to_b(p):
    p = np.asarray(p, float)
    if p.ndim == 1:
        return (float(p[0]), float(-p[2]), float(p[1]))
    return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)

def V(*a):
    return np.array(a, dtype=float)

def norm(v):
    v = np.asarray(v, float)
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)

def sstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0 + 1e-12), 0, 1)
    return t * t * (3 - 2 * t)

# ----- materials (name is the tint role consumed by petModel.mjs)
_MATS = {}
MAT_COLORS = {
    'primary': (0.85, 0.85, 0.88, 1),
    'gold':    (1.0, 0.82, 0.22, 1),
    'wood':    (0.45, 0.28, 0.12, 1),
    'cream':   (1.0, 0.95, 0.86, 1),
    'white':   (1, 1, 1, 1),
    'black':   (0.08, 0.08, 0.1, 1),
    'gem':     (0.2, 0.75, 1.0, 1),
    'gem2':    (1.0, 0.25, 0.45, 1),
    'silver':  (0.75, 0.8, 0.85, 1),
    'leather': (0.42, 0.22, 0.12, 1),
    'accent':  (0.91, 0.27, 0.24, 1),
    'glow':    (0.62, 0.85, 1.0, 1),
    'bow':     (0.91, 0.27, 0.24, 1),
    'leaf':    (0.42, 0.76, 0.29, 1),
}

def mat(name):
    if name in _MATS:
        return _MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    col = MAT_COLORS.get(name, (0.8, 0.8, 0.8, 1))
    bsdf.inputs['Base Color'].default_value = col
    if name in ('glow', 'gold', 'gem', 'gem2'):
        bsdf.inputs['Emission Color'].default_value = col
        bsdf.inputs['Emission Strength'].default_value = 0.4
    _MATS[name] = m
    return m

def new_obj(name, verts, faces, matname='primary'):
    me = bpy.data.meshes.new(name)
    vt = [to_b(v) for v in np.asarray(verts, float)]
    fc = [list(map(int, f)) for f in faces]
    me.from_pydata(vt, [], fc)
    me.update()
    me.shade_smooth()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if matname:
        me.materials.append(mat(matname))
    return ob

def set_mat(ob, name):
    if not ob.data.materials:
        ob.data.materials.append(mat(name))
    else:
        ob.data.materials[0] = mat(name)

def join(objects, name, matname=None):
    objects = [o for o in objects if o is not None]
    if not objects:
        return None
    if len(objects) == 1:
        objects[0].name = name
        if matname:
            set_mat(objects[0], matname)
        return objects[0]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    objects[0].name = name
    if matname:
        set_mat(objects[0], matname)
    return objects[0]

def apply_mods(ob):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    for m in list(ob.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=m.name)
        except Exception as e:
            print('mod apply fail', ob.name, m.name, e)

def cleanup(ob, dist=2e-4):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=dist)
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')

def subsurf(ob, levels=1):
    md = ob.modifiers.new('sub', 'SUBSURF')
    md.levels = levels
    md.render_levels = levels
    md.quality = 3
    apply_mods(ob)
    ob.data.shade_smooth()

def bevel(ob, width=0.02, segs=3, limit='ANGLE', angle=0.7):
    md = ob.modifiers.new('bev', 'BEVEL')
    md.width = width
    md.segments = segs
    md.limit_method = limit
    if limit == 'ANGLE':
        md.angle_limit = angle
    apply_mods(ob)

def boolean_diff(ob, cutters, solver='EXACT'):
    if not isinstance(cutters, (list, tuple)):
        cutters = [cutters]
    for i, c in enumerate(cutters):
        md = ob.modifiers.new('bool%d' % i, 'BOOLEAN')
        md.operation = 'DIFFERENCE'
        md.solver = solver
        md.object = c
    apply_mods(ob)
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)
    cleanup(ob)

def parent(child, parent_ob):
    mw = child.matrix_world.copy()
    child.parent = parent_ob
    bpy.context.view_layer.update()
    child.matrix_world = mw

def empty(name):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.2
    bpy.context.scene.collection.objects.link(o)
    return o

# ----- primitive meshes in three-space
def uv_sphere(r=1.0, seg=32, rings=16, center=(0, 0, 0), scale=(1, 1, 1),
              th0=0.0, th1=math.pi, ph0=0.0, ph1=2 * math.pi, closed=True):
    cx, cy, cz = center
    sx, sy, sz = scale
    full_ph = abs((ph1 - ph0) - 2 * math.pi) < 1e-6
    nj = seg if full_ph else seg + 1
    ni = rings + 1
    verts, faces = [], []
    for i in range(ni):
        v = i / rings
        th = th0 + v * (th1 - th0)
        st, ct = math.sin(th), math.cos(th)
        for j in range(nj):
            u = j / seg
            ph = ph0 + u * (ph1 - ph0)
            sp, cp = math.sin(ph), math.cos(ph)
            verts.append((cx + sx * r * st * cp, cy + sy * r * ct, cz + sz * r * st * sp))
    def vid(i, j):
        return i * nj + (j % nj if full_ph else j)
    for i in range(rings):
        for j in range(seg if full_ph else seg):
            if not full_ph and j >= nj - 1:
                continue
            a, b, c, d = vid(i, j), vid(i, j + 1), vid(i + 1, j + 1), vid(i + 1, j)
            faces.append([a, b, c, d])
    if closed and not full_ph:
        # no automatic caps
        pass
    return verts, faces

def ellipsoid_obj(name, center, radius, matname='primary', seg=28, rings=18):
    if np.isscalar(radius):
        radius = (radius, radius, radius)
    v, f = uv_sphere(1.0, seg, rings, center=center, scale=tuple(radius))
    return new_obj(name, v, f, matname)

def capsule_verts(a, b, ra, rb=None, seg=16, rings=8):
    a, b = V(*a), V(*b)
    if rb is None:
        rb = ra
    axis = b - a
    L = np.linalg.norm(axis)
    n = axis / (L + 1e-12)
    # build an orthonormal frame
    helper = V(0, 1, 0) if abs(n[1]) < 0.9 else V(1, 0, 0)
    x = np.cross(helper, n); x /= (np.linalg.norm(x) + 1e-12)
    y = np.cross(n, x)
    verts, faces = [], []
    # rings along the shaft + hemispheres
    # parameter t: -ra at start cap, L+rb at end cap
    ts = []
    for i in range(rings):
        t = (i / rings) * math.pi / 2  # start hemi
        ts.append((-math.cos(t) * ra, ra * math.sin(t)))
    for i in range(rings + 1):
        t = i / rings
        ts.append((t * L, ra + (rb - ra) * t))
    for i in range(1, rings + 1):
        t = (i / rings) * math.pi / 2
        ts.append((L + math.sin(t) * rb, rb * math.cos(t)))
    N = len(ts)
    for i, (along, rad) in enumerate(ts):
        c = a + n * along
        for k in range(seg):
            th = 2 * math.pi * k / seg
            verts.append(tuple(c + rad * (math.cos(th) * x + math.sin(th) * y)))
    for i in range(N - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            faces.append([i * seg + k, i * seg + k2, (i + 1) * seg + k2, (i + 1) * seg + k])
    # caps
    verts.append(tuple(a - n * ra))
    verts.append(tuple(b + n * rb))
    ia, ib = len(verts) - 2, len(verts) - 1
    for k in range(seg):
        k2 = (k + 1) % seg
        faces.append([ia, k2, k])
        faces.append([ib, (N - 1) * seg + k, (N - 1) * seg + k2])
    return verts, faces

def capsule_obj(name, a, b, ra, rb=None, matname='primary', seg=16):
    v, f = capsule_verts(a, b, ra, rb, seg=seg)
    return new_obj(name, v, f, matname)

def torus_verts(R, r, c=(0, 0, 0), normal=(0, 1, 0), seg=40, cs=12, arc=2 * math.pi):
    c, n = V(*c), norm(V(*normal))
    helper = V(1, 0, 0) if abs(n[0]) < 0.9 else V(0, 0, 1)
    x = np.cross(helper, n); x /= (np.linalg.norm(x) + 1e-12)
    y = np.cross(n, x)
    full = abs(arc - 2 * math.pi) < 1e-6
    nu = seg if full else seg + 1
    verts, faces = [], []
    for i in range(nu):
        u = i / seg * arc
        ring = c + R * (math.cos(u) * x + math.sin(u) * y)
        ru = -math.sin(u) * x + math.cos(u) * y  # tangent
        # actually radial in the torus plane:
        radial = math.cos(u) * x + math.sin(u) * y
        for j in range(cs):
            v = j / cs * 2 * math.pi
            verts.append(tuple(ring + r * (math.cos(v) * radial + math.sin(v) * n)))
    def vid(i, j):
        return (i % nu if full else i) * cs + (j % cs)
    iu = seg if full else seg
    for i in range(iu):
        if not full and i >= nu - 1:
            continue
        for j in range(cs):
            faces.append([vid(i, j), vid(i + 1, j), vid(i + 1, j + 1), vid(i, j + 1)])
    return verts, faces

def torus_obj(name, R, r, c=(0, 0, 0), normal=(0, 1, 0), matname='gold', seg=40, cs=10, arc=2 * math.pi):
    v, f = torus_verts(R, r, c, normal, seg, cs, arc)
    return new_obj(name, v, f, matname)

def chaikin(pts, rounds=3, closed=True):
    pts = np.asarray(pts, float)
    for _ in range(rounds):
        if closed:
            nxt = np.roll(pts, -1, 0)
            q = 0.75 * pts + 0.25 * nxt
            r = 0.25 * pts + 0.75 * nxt
            pts = np.stack([q, r], 1).reshape(-1, pts.shape[1])
        else:
            nxt = pts[1:]
            q = 0.75 * pts[:-1] + 0.25 * nxt
            r = 0.25 * pts[:-1] + 0.75 * nxt
            pts = np.concatenate([pts[:1], np.stack([q, r], 1).reshape(-1, pts.shape[1]), pts[-1:]])
    return pts

def star_outline(R=1.0, ri=0.5, n=5):
    pts = []
    for i in range(n * 2):
        a0 = math.pi / 2 + i * math.pi / n
        r0 = R if i % 2 == 0 else ri
        pts.append((r0 * math.cos(a0), r0 * math.sin(a0)))
    return chaikin(np.array(pts), 3, True)

def leaf_outline(L=1.0, W=0.42, n=24):
    t = np.linspace(0, 1, n)
    w = W * np.sin(np.pi * t) ** 0.85 * (1 - 0.25 * t)
    right = np.stack([w, t * L], -1)
    left = np.stack([-w[::-1], t[::-1] * L], -1)
    return np.concatenate([right[:-1], left[:-1]])

def ellipse_outline(a, b, n=32):
    t = np.linspace(0, 2 * math.pi, n, endpoint=False)
    return np.stack([a * np.cos(t), b * np.sin(t)], -1)

def heart_outline(s=1.0, n=40):
    t = np.linspace(0, 2 * math.pi, n, endpoint=False)
    x = s * 16 * np.sin(t) ** 3 / 18
    y = s * (13 * np.cos(t) - 5 * np.cos(2 * t) - 2 * np.cos(3 * t) - np.cos(4 * t)) / 18
    return np.stack([x, y], -1)

def ccw(outline):
    o = np.asarray(outline, float)
    a = 0.5 * np.sum(o[:, 0] * np.roll(o[:, 1], -1) - np.roll(o[:, 0], -1) * o[:, 1])
    return o if a >= 0 else o[::-1].copy()

def puffy(outline, h, rings=5, back=True, power=2.0):
    outline = ccw(outline)
    c = outline.mean(0)
    M = len(outline)
    verts, faces = [], []
    sides = [1, -1] if back else [1]
    rim = list(range(M))
    verts += [(x, y, 0.0) for x, y in outline]
    for sd in sides:
        prev = rim
        for k in range(1, rings + 1):
            s = 1 - k / (rings + 1)
            z = sd * h * (1 - s ** power) ** 0.5
            ids = list(range(len(verts), len(verts) + M))
            verts += [(c[0] + (x - c[0]) * s, c[1] + (y - c[1]) * s, z) for x, y in outline]
            for i in range(M):
                j = (i + 1) % M
                f = [prev[i], prev[j], ids[j], ids[i]]
                faces.append(f if sd > 0 else f[::-1])
            prev = ids
        cid = len(verts)
        verts.append((c[0], c[1], sd * h))
        for i in range(M):
            j = (i + 1) % M
            f = [prev[i], prev[j], cid]
            faces.append(f if sd > 0 else f[::-1])
    if not back:
        cid = len(verts)
        verts.append((c[0], c[1], -h * 0.15))
        for i in range(M):
            faces.append([rim[(i + 1) % M], rim[i], cid])
    return np.array(verts), faces

def xform(verts, origin=(0, 0, 0), axes=None, scale=1.0):
    """axes = (x, y, n) unit vectors mapping local (u,v,w) -> world."""
    L = np.asarray(verts, float) * scale
    o = V(*origin)
    if axes is None:
        return L + o
    x, y, n = axes
    return o + L[:, :1] * x + L[:, 1:2] * y + L[:, 2:3] * n

def frame(normal, up=(0, 1, 0)):
    n = norm(V(*normal))
    x = np.cross(V(*up), n)
    if np.linalg.norm(x) < 1e-8:
        x = np.cross(V(1, 0, 0), n)
    x = norm(x)
    y = np.cross(n, x)
    return x, y, n

def puffy_obj(name, outline, h, origin, normal=(0, 0, 1), up=(0, 1, 0),
              scale=1.0, matname='primary', rings=5, back=True):
    v, f = puffy(np.asarray(outline, float), h, rings, back)
    axes = frame(normal, up)
    P = xform(v, origin, axes, scale)
    return new_obj(name, P, f, matname)

def tube(points, r, n=8, caps=True):
    pts = np.asarray(points, float)
    M = len(pts)
    T = np.gradient(pts, axis=0)
    T = norm(T)
    verts, faces = [], []
    rr = np.full(M, r) if np.isscalar(r) else np.asarray(r, float)
    for i in range(M):
        ref = V(0, 0, 1) if abs(T[i] @ V(0, 0, 1)) < 0.9 else V(1, 0, 0)
        a = norm(np.cross(T[i], ref))
        b = np.cross(T[i], a)
        for k in range(n):
            th = 2 * math.pi * k / n
            verts.append(tuple(pts[i] + rr[i] * (math.cos(th) * a + math.sin(th) * b)))
    for i in range(M - 1):
        for k in range(n):
            k2 = (k + 1) % n
            faces.append([i * n + k, i * n + k2, (i + 1) * n + k2, (i + 1) * n + k])
    if caps:
        for end, sgn in ((0, -1), (M - 1, 1)):
            cid = len(verts)
            verts.append(tuple(pts[end] + sgn * T[end] * rr[end] * 0.8))
            for k in range(n):
                k2 = (k + 1) % n
                f = [end * n + k, end * n + k2, cid]
                faces.append(f if sgn > 0 else f[::-1])
    return np.array(verts), faces

def tube_obj(name, points, r, matname='primary', n=8, caps=True):
    v, f = tube(points, r, n, caps)
    return new_obj(name, v, f, matname)

# Ear hole positions in head-slot space (origin = head centre).
# Roots are slightly rearward so holes sit behind the face opening.
EARS = {
    'mochi': {
        # floppy ears hang down and out from the upper sides
        'holes': [
            {'a': (0.62, 0.38, 0.02), 'b': (1.15, -0.05, 0.12), 'r': 0.30},
            {'a': (-0.62, 0.38, 0.02), 'b': (-1.15, -0.05, 0.12), 'r': 0.30},
        ],
        'brim': [],  # floppy ears hang below the brim: no notches (they left thin floating slivers)
    },
    'lumi': {
        'holes': [
            {'a': (0.48, 0.42, -0.06), 'b': (0.95, 1.35, -0.14), 'r': 0.22},
            {'a': (-0.48, 0.42, -0.06), 'b': (-0.95, 1.35, -0.14), 'r': 0.22},
        ],
        'brim': [
            {'a': (0.55, 0.52, -0.25), 'b': (0.70, 0.72, 0.15), 'r': 0.22},
            {'a': (-0.55, 0.52, -0.25), 'b': (-0.70, 0.72, 0.15), 'r': 0.22},
        ],
    },
    'bamboo': {
        'holes': [
            {'a': (0.26, 0.48, -0.08), 'b': (0.48, 1.55, -0.18), 'r': 0.20},
            {'a': (-0.26, 0.48, -0.08), 'b': (-0.48, 1.55, -0.18), 'r': 0.20},
        ],
        'brim': [
            {'a': (0.30, 0.55, -0.22), 'b': (0.36, 0.78, 0.12), 'r': 0.20},
            {'a': (-0.30, 0.55, -0.22), 'b': (-0.36, 0.78, 0.12), 'r': 0.20},
        ],
    },
}

def ear_cutters(kind, species):
    key = 'holes' if kind == 'helmet' else 'brim'
    out = []
    if not EARS[species][key]:
        return out
    for i, h in enumerate(EARS[species][key]):
        out.append(capsule_obj('cut_%s_%d' % (species, i), h['a'], h['b'], h['r'], seg=20))
    return out

# ---------------------------------------------------------------- kept pieces
def make_cap(species):
    # Soft little leaf beanie that sits on the crown / forehead, leaving ears free.
    # Slightly smaller + more forward on tall-eared species.
    if species == 'bamboo':
        c, rad, tilt = (0, 0.72, 0.22), (0.46, 0.22, 0.42), -0.18
    elif species == 'lumi':
        c, rad, tilt = (0, 0.70, 0.18), (0.50, 0.24, 0.44), -0.16
    else:
        c, rad, tilt = (0, 0.74, 0.10), (0.58, 0.26, 0.52), -0.12
    # Flattened dome (upper hemisphere, squashed)
    v, f = uv_sphere(1.0, 28, 12, center=c, scale=rad, th0=0, th1=math.pi / 2 + 0.15)
    dome = new_obj('cap_dome', v, f, 'primary')
    # Hollow the underside so it sits on the skull
    under = ellipsoid_obj('cap_under', (c[0], c[1] - rad[1] * 0.55, c[2]), (rad[0] * 0.88, rad[1] * 0.9, rad[2] * 0.88), 'primary', 24, 12)
    boolean_diff(dome, [under])
    bevel(dome, 0.016, 2)
    subsurf(dome, 1)
    set_mat(dome, 'primary')
    # A little leaf sprig on top
    top = (c[0], c[1] + rad[1] * 0.85, c[2])
    stem = capsule_obj('cap_stem', top, (top[0] + 0.02, top[1] + 0.16, top[2] + 0.02), 0.025, 0.02, 'wood', 8)
    leaves = []
    for i, sx in enumerate((1, -1)):
        ol = leaf_outline(0.28, 0.13)
        ang = sx * 0.95
        ca, sa = math.cos(ang), math.sin(ang)
        # local outline in a plane, then place
        axes_x = V(ca, 0, sa * 0.2)
        axes_x = norm(axes_x)
        axes_y = V(sx * 0.15, 0.95, 0.2)
        axes_y = norm(axes_y)
        axes_n = norm(np.cross(axes_x, axes_y))
        axes_x = norm(np.cross(axes_y, axes_n))
        pv, pf = puffy(ol, 0.03, 4)
        P = xform(pv, (top[0] + sx * 0.02, top[1] + 0.14, top[2]), (axes_x, axes_y, axes_n))
        leaves.append(new_obj('cap_leaf%d' % i, P, pf, 'leaf'))
    root = empty('g_cap_%s' % species)
    for o in [dome, stem] + leaves:
        parent(o, root)
    return root

def make_hammer():
    # Candy mallet: cream stick, rounded candy head with white stripes and a bow.
    handle = capsule_obj('hm_handle', (0, -0.05, 0), (0, 0.85, 0), 0.045, 0.04, 'cream', 12)
    # Candy head: fat capsule on its side
    head = capsule_obj('hm_head', (-0.28, 0.88, 0), (0.28, 0.88, 0), 0.20, 0.20, 'primary', 20)
    # White stripes: thin toruses around the candy
    stripes = []
    for sx in (-0.12, 0.12):
        stripes.append(torus_obj('hm_stripe%d' % len(stripes), 0.20, 0.03, c=(sx, 0.88, 0),
                                 normal=(1, 0, 0), matname='white', seg=24, cs=8))
    # A little wrapper frill at each end
    for sx in (-1, 1):
        tip = ellipsoid_obj('hm_tip%d' % (sx + 1), (sx * 0.32, 0.88, 0), (0.06, 0.14, 0.14), 'white', 12, 8)
        stripes.append(tip)
    root = empty('g_hammer')
    for o in [handle, head] + stripes:
        parent(o, root)
    return root

def make_staff():
    rod = capsule_obj('st_rod', (0, -0.15, 0), (0, 1.05, 0), 0.038, 0.03, 'wood', 10)
    # Soft bend near the top: a short hook
    hook = capsule_obj('st_hook', (0, 1.05, 0), (0.08, 1.18, 0.02), 0.03, 0.028, 'wood', 8)
    orb = ellipsoid_obj('st_orb', (0.02, 1.28, 0.02), (0.16, 0.16, 0.16), 'glow', 20, 14)
    # Crescent moon wrapping the orb
    moon = torus_obj('st_moon', 0.20, 0.035, c=(0.02, 1.28, 0.02), normal=(0.3, 0.2, 1),
                     matname='gold', seg=28, cs=8, arc=math.pi * 1.35)
    star = puffy_obj('st_star', star_outline(0.09, 0.04), 0.025, (0.16, 1.42, 0.08), matname='gold', rings=3)
    root = empty('g_staff')
    for o in (rod, hook, orb, moon, star):
        parent(o, root)
    return root

def make_bell():
    # Red ribbon collar draping over the chest, a small bow, and a proper flared gold bell.
    col = []
    for i in range(24):
        u = (-1.0 + 2.0 * i / 23)
        col.append((math.sin(u) * 0.44, 0.82 - 0.16 * (1 - math.cos(u)), 0.28 + 0.36 * math.cos(u * 0.85)))
    collar = tube_obj('bell_collar', col, 0.035, 'bow', n=8, caps=True)
    c = V(0, 0.52, 0.70)
    prof = [(0.0, 0.14), (0.05, 0.135), (0.08, 0.115), (0.095, 0.08), (0.10, 0.03), (0.11, -0.02), (0.13, -0.055),
            (0.14, -0.075), (0.125, -0.085), (0.06, -0.08), (0.0, -0.08)]
    bell = lathe_obj('bell_body', [(r * 1.15, y * 1.15) for r, y in prof], seg=32, matname='gold', tilt=-0.25, center=tuple(c))
    lip = torus_obj('bell_lip', 0.15, 0.016, c=tuple(c + V(0, -0.075, -0.02)), normal=(0, 1, -0.25), matname='gold', seg=28, cs=6)
    ring = torus_obj('bell_ring', 0.035, 0.014, c=tuple(c + V(0, 0.18, -0.04)), normal=(1, 0, 0), matname='gold', seg=14, cs=5)
    slit = ellipsoid_obj('bell_slit', tuple(c + V(0, -0.045, 0.125)), (0.055, 0.016, 0.012), 'wood', 10, 6)
    dot = ellipsoid_obj('bell_dot', tuple(c + V(0, -0.005, 0.13)), (0.022, 0.022, 0.012), 'wood', 8, 6)
    shine = ellipsoid_obj('bell_shine', tuple(c + V(-0.05, 0.06, 0.10)), (0.022, 0.03, 0.01), 'white', 8, 6)
    bow = []
    bc = c + V(0, 0.22, -0.02)
    for sx in (-1, 1):
        ol = ellipse_outline(0.10, 0.065, 20)
        v, f = puffy(ol, 0.035, 4)
        P = np.stack([v[:, 0] + sx * 0.10, v[:, 1] + sx * v[:, 0] * 0.25, v[:, 2]], -1) + bc
        bow.append(new_obj('bow_%d' % (sx + 1), P, f, 'bow'))
    knot = ellipsoid_obj('bow_knot', tuple(bc + V(0, 0, 0.02)), (0.045, 0.045, 0.04), 'bow', 12, 8)
    return group('g_bell', [collar, bell, lip, ring, slit, dot, shine, knot] + bow)

# ================================================================ v4 pieces
MAT_COLORS.update({
    'steel':  (0.86, 0.9, 0.95, 1),
    'steel2': (0.62, 0.7, 0.8, 1),
    'lining': (0.75, 0.68, 1.0, 1),
    'trim':   (1.0, 0.82, 0.22, 1),
    'pearl':  (1.0, 0.97, 0.94, 1),
    'gem3':   (0.3, 0.9, 0.45, 1),
    'gem4':   (0.7, 0.4, 1.0, 1),
    'wing':   (0.6, 0.85, 1.0, 1),
    'wingedge': (1, 1, 1, 1),
    'flame':  (1.0, 0.85, 0.3, 1),
    'frame':  (1.0, 0.45, 0.7, 1),
    'knob':   (0.25, 0.25, 0.3, 1),
})

def puffy_side(outline, h, sd=1, rings=5, power=2.0):
    """One dome side of a puffy shape (z>=0 if sd=1), rim at z=0."""
    outline = ccw(outline)
    c = outline.mean(0); M = len(outline)
    verts = [(x, y, 0.0) for x, y in outline]; faces = []
    prev = list(range(M))
    for k in range(1, rings + 1):
        s = 1 - k / (rings + 1)
        z = sd * h * (1 - s ** power) ** 0.5
        ids = list(range(len(verts), len(verts) + M))
        verts += [(c[0] + (x - c[0]) * s, c[1] + (y - c[1]) * s, z) for x, y in outline]
        for i in range(M):
            j = (i + 1) % M
            f = [prev[i], prev[j], ids[j], ids[i]]
            faces.append(f if sd > 0 else f[::-1])
        prev = ids
    cid = len(verts); verts.append((c[0], c[1], sd * h))
    for i in range(M):
        j = (i + 1) % M
        f = [prev[i], prev[j], cid]
        faces.append(f if sd > 0 else f[::-1])
    return np.array(verts), faces

def loop_tube_obj(name, pts3, r, matname, n=8):
    pts3 = np.asarray(pts3, float)
    P = np.concatenate([pts3, pts3[:1]])
    v, f = tube(P, r, n, caps=False)
    ob = new_obj(name, v, f, matname)
    cleanup(ob, 1e-5)
    return ob

def lathe_obj(name, profile, seg=48, matname='primary', tilt=0.0, center=(0, 0, 0)):
    """Revolve a closed (r, y) profile around Y. tilt = rotation around X (radians)."""
    prof = np.asarray(profile, float); M = len(prof)
    verts, faces = [], []
    ct, st = math.cos(tilt), math.sin(tilt)
    for i in range(seg):
        a = 2 * math.pi * i / seg
        ca, sa = math.cos(a), math.sin(a)
        for r, y in prof:
            x, yy, z = r * ca, y, r * sa
            y2 = yy * ct - z * st; z2 = yy * st + z * ct
            verts.append((x + center[0], y2 + center[1], z2 + center[2]))
    for i in range(seg):
        i2 = (i + 1) % seg
        for j in range(M):
            j2 = (j + 1) % M
            faces.append([i * M + j, i * M + j2, i2 * M + j2, i2 * M + j])
    ob = new_obj(name, verts, faces, matname)
    cleanup(ob, 1e-5)
    return ob

def gem_obj(name, c, r, matname, normal=(0, 0, 1), up=(0, 1, 0), facets=8, depth=0.55):
    """Cute cabochon gem: puffy round/oval dome facing `normal`, with a gold bezel ring."""
    ol = ellipse_outline(r, r, 20)
    v, f = puffy(ol, r * depth, rings=4, back=True, power=1.6)
    v = v.copy(); v[:, 2] = np.where(v[:, 2] < 0, v[:, 2] * 0.35, v[:, 2])
    P = xform(v, c, frame(normal, up))
    g = new_obj(name, P, f, matname)
    x, y, n = frame(normal, up)
    ring = []
    for k in range(28):
        a = 2 * math.pi * k / 28
        ring.append(V(*c) + (r * 1.08) * (math.cos(a) * x + math.sin(a) * y))
    bz = loop_tube_obj(name + '_bz', ring, r * 0.2, 'gold', n=6)
    return [g, bz]

def heart_gem(name, c, s, matname, normal=(0, 0, 1), up=(0, 1, 0), bezel=True, h=None):
    ol = heart_outline(s, 48)
    v, f = puffy(ol, h if h else s * 0.32, rings=5, back=True, power=1.7)
    v = v.copy(); v[:, 2] = np.where(v[:, 2] < 0, v[:, 2] * 0.4, v[:, 2])
    ax = frame(normal, up)
    out = [new_obj(name, xform(v, c, ax), f, matname)]
    if bezel:
        ring = [V(*c) + p[0] * 1.06 * ax[0] + p[1] * 1.06 * ax[1] for p in heart_outline(s, 48)]
        out.append(loop_tube_obj(name + '_bz', ring, s * 0.07, 'gold', n=6))
    return out

def finish(ob, mname, bev=0.0, sub=1):
    if bev:
        bevel(ob, bev, 2)
    if sub:
        subsurf(ob, sub)
    set_mat(ob, mname)
    return ob

def group(name, objs):
    root = empty(name)
    for o in objs:
        if o is None:
            continue
        if isinstance(o, (list, tuple)):
            for oo in o:
                parent(oo, root)
        else:
            parent(o, root)
    return root

# ---------------------------------------------------------------- headgear
def make_helmet(species):
    # Slim chibi knight dome: sits on the crown of the head like a cap (no hood down the back),
    # open face, per-species ear holes, gold band with rivets, rounded plume.
    outer = ellipsoid_obj('helm_outer', (0, 0.22, -0.05), (1.06, 0.90, 0.98), 'primary', seg=40, rings=26)
    inner = ellipsoid_obj('helm_inner', (0, 0.19, -0.03), (0.98, 0.83, 0.91), 'primary', seg=36, rings=22)
    face = ellipsoid_obj('helm_face', (0, -0.06, 0.86), (0.84, 0.52, 0.62), 'primary', seg=32, rings=20)
    # bottom cut: tilted so the back stops at ear level instead of hanging like a hood
    bottom = ellipsoid_obj('helm_bot', (0, -0.60, 0.10), (2.3, 0.76, 2.0), 'primary', seg=32, rings=16)
    cutters = [inner, face, bottom] + ear_cutters('helmet', species)
    boolean_diff(outer, cutters)
    bevel(outer, 0.016, 3, 'ANGLE', 0.85)
    subsurf(outer, 1)
    set_mat(outer, 'primary')
    # gold band hugging the dome surface (elliptical, follows the shell), slightly higher at the front
    def hsurf(a, y, off=0.0):
        f = math.sqrt(max(0.0, 1 - ((y - 0.22) / 0.90) ** 2))
        p = V(1.06 * f * math.sin(a), y, -0.05 + 0.98 * f * math.cos(a))
        nrm = norm(V(p[0] / 1.06 ** 2, (y - 0.22) / 0.90 ** 2, (p[2] + 0.05) / 0.98 ** 2))
        return p + nrm * off
    bpts = [hsurf(a, 0.30 + 0.15 * math.cos(a), 0.004) for a in np.linspace(0, 2 * math.pi, 97)[:-1]]
    band = loop_tube_obj('helm_band', bpts, 0.036, 'gold', n=8)
    rivets = []
    for i, a in enumerate((-2.2, -1.5, -0.75, 0.75, 1.5, 2.2)):
        p = hsurf(a, 0.30 + 0.15 * math.cos(a) + 0.09, 0.02)
        rivets.append(ellipsoid_obj('rv%d' % i, tuple(p), (0.035, 0.035, 0.035), 'gold', 12, 8))
    # centre ridge from brow to plume
    rpts = [hsurf(0.0, y, 0.0) for y in np.linspace(0.46, 1.08, 14)]
    rpts = [hsurf(0.0, 0.46, 0.0) * (1 - t) + hsurf(0.0, 0.46, 0.0) * t for t in [0]]
    ridge_pts = []
    for t in np.linspace(0.0, 1.0, 16):
        ang = 0.52 * (1 - t)  # from front-ish (polar) to the top
        y = 0.22 + 0.90 * math.cos(ang * 2.4 + 0.0) if False else None
        th = (1 - t) * 1.05 + t * 0.0   # polar angle from +Y
        p = V(0, 0.22 + 0.90 * math.cos(th), -0.05 + 0.98 * math.sin(th))
        ridge_pts.append(p + norm(V(0, math.cos(th), math.sin(th))) * 0.01)
    ridge = tube_obj('helm_ridge', ridge_pts, 0.03, 'silver', n=8, caps=True)
    # front emblem: little gem on the brow
    emb = gem_obj('helm_gem', tuple(hsurf(0.0, 0.47, 0.035)), 0.075, 'gem', normal=(0, 0.3, 1))
    # rounded plume: three soft puffs on a gold socket, sweeping back
    sock = ellipsoid_obj('plume_sock', (0, 1.06, -0.22), (0.08, 0.06, 0.08), 'gold', 14, 8)
    puffs = []
    for i, (p, r) in enumerate((((0, 1.16, -0.20), 0.11), ((0, 1.20, -0.38), 0.12), ((0, 1.14, -0.56), 0.10))):
        puffs.append(ellipsoid_obj('plume%d' % i, p, (r * 0.75, r, r * 1.1), 'accent', 16, 10))
    plume = join(puffs, 'plume', 'accent')
    return group('g_helmet_%s' % species, [outer, band, ridge, rivets, emb, sock, plume])

def brim_profile(ri, ro, th, droop):
    pts = []
    n = 12
    # top surface inner->outer, then rounded outer lip, bottom outer->inner
    for i in range(n + 1):
        t = i / n; r = ri + (ro - ri) * t
        pts.append((r, th * 0.5 - droop * t * t))
    for i in range(1, 6):
        a = math.pi / 2 - math.pi * i / 6
        pts.append((ro + th * 0.5 * math.cos(a) * 0.9, -droop + th * 0.5 * math.sin(a)))
    for i in range(n, -1, -1):
        t = i / n; r = ri + (ro - ri) * t
        pts.append((r, -th * 0.5 - droop * t * t))
    pts.append((ri - th * 0.3, 0.0))
    return pts

def make_wizard(species):
    # Witch hat with a slim, soft disc brim (not a ring), bent cone, gold band, star + moon.
    if species == 'bamboo':
        brim_y, cone_y, ro = 0.68, 0.74, 0.86
    elif species == 'lumi':
        brim_y, cone_y, ro = 0.64, 0.70, 0.92
    else:
        brim_y, cone_y, ro = 0.72, 0.78, 0.94
    brim = lathe_obj('wiz_brim', brim_profile(0.42, ro, 0.055, 0.09), seg=64, matname='primary', tilt=-0.17, center=(0, brim_y, 0.02))
    h, r0 = 1.10, 0.48
    nring, nseg = 18, 32
    verts, faces = [], []
    for i in range(nring + 1):
        t = i / nring
        yy = cone_y + t * h * (1 - 0.18 * t * t)
        rad = r0 * (1 - t) ** 0.9 + 0.035
        bend = -0.30 * t ** 2.2 - 0.05 * t
        for k in range(nseg):
            th = 2 * math.pi * k / nseg
            verts.append((math.cos(th) * rad, yy, math.sin(th) * rad + bend))
    for i in range(nring):
        for k in range(nseg):
            k2 = (k + 1) % nseg
            faces.append([i * nseg + k, i * nseg + k2, (i + 1) * nseg + k2, (i + 1) * nseg + k])
    top = verts[nring * nseg]
    verts.append((0.0, top[1] + 0.03, -0.35 - 0.05)); ti = len(verts) - 1
    for k in range(nseg):
        faces.append([nring * nseg + k, nring * nseg + (k + 1) % nseg, ti])
    verts.append((0, cone_y, 0.0)); bi = len(verts) - 1
    for k in range(nseg):
        faces.append([bi, (k + 1) % nseg, k])
    cone = new_obj('wiz_cone', verts, faces, 'primary')
    under = ellipsoid_obj('wiz_under', (0, brim_y - 0.10, 0.05), (0.52, 0.24, 0.50), 'primary', 20, 10)
    _bc = ear_cutters('brim', species)
    if _bc:
        boolean_diff(brim, _bc)
    else:
        cleanup(brim)
    boolean_diff(cone, [under])
    subsurf(brim, 1); set_mat(brim, 'primary')
    subsurf(cone, 1); set_mat(cone, 'primary')
    # gold hat band around the cone base + buckle gem
    band = torus_obj('wiz_band', 0.47, 0.045, c=(0, cone_y + 0.07, -0.005), normal=(0, 1, -0.08), matname='gold', seg=40, cs=10)
    st = puffy_obj('wiz_star', star_outline(0.17, 0.085), 0.05, (0.0, cone_y + 0.36, 0.36), normal=(0, 0.25, 1), matname='gold', rings=4)
    # small crescent moon + tiny star on the side
    moon = torus_obj('wiz_moon', 0.08, 0.026, c=(-0.27, cone_y + 0.55, 0.12), normal=(-0.7, 0.2, 0.7), matname='gold', seg=20, cs=6, arc=math.pi * 1.3)
    st2 = puffy_obj('wiz_star2', star_outline(0.07, 0.035), 0.025, (0.24, cone_y + 0.70, 0.04), normal=(0.6, 0.3, 0.8), matname='gold', rings=3)
    tipstar = puffy_obj('wiz_tip', star_outline(0.09, 0.045), 0.03, (0.0, verts[ti][1] - 0.02, verts[ti][2] - 0.06), normal=(0, -0.2, 1), matname='gold', rings=3)
    bpy.data.objects.remove(tipstar, do_unlink=True)
    return group('g_wizard_%s' % species, [brim, cone, band, st, moon, st2])

def head_surface(u, y0, off):
    x = math.sin(u) * 0.88
    y = y0 + 0.04 * (1 - math.cos(u * 0.6))
    inside = 1 - (x / 1.04) ** 2 - (y / 0.90) ** 2
    z = 0.90 * math.sqrt(max(0.08, inside))
    nrm = norm(V(x / 1.04 ** 2, y / 0.90 ** 2, z / 0.90 ** 2))
    return V(x, y, z) + nrm * off, nrm

def make_crown(species):
    # Rounded chibi tiara: a curved gold plate with soft scalloped arches, pearls on every arch,
    # a big heart jewel in the middle and round gems on the side arches.
    if species == 'bamboo':
        span, y0, off, hs = 0.50, 0.50, 0.05, 0.92
    elif species == 'lumi':
        span, y0, off, hs = 0.64, 0.50, 0.05, 1.0
    else:
        span, y0, off, hs = 0.86, 0.56, 0.045, 1.08
    # outline in (angle u, height v)
    arches = [(-0.80, 0.13), (-0.40, 0.19), (0.0, 0.29), (0.40, 0.19), (0.80, 0.13)]
    n = 90
    us = np.linspace(-span, span, n)
    top = []
    for u in us:
        t = u / span
        v = 0.055
        for c, hh in arches:
            w = 0.24 if c != 0 else 0.30
            x = (t - c) / w
            if abs(x) < 1:
                v = max(v, 0.04 + hh * hs * math.sqrt(1 - x * x))
        v *= (1 - 0.35 * t * t)
        top.append(v)
    top = np.convolve(np.pad(top, 3, mode='edge'), np.ones(7) / 7, mode='valid')
    # build plate: grid over (u, v in [0, top(u)]) and thickness w
    rows = 10; th = 0.04
    verts, faces = [], []
    lift = norm(V(0, 1, -0.22))
    def place(u, v, w):
        p, nrm = head_surface(u, y0, off)
        up = norm(lift - nrm * (lift @ nrm))
        return p + up * v + nrm * w
    front, back = [], []
    for side, w in ((front, th * 0.5), (back, -th * 0.5)):
        for i, u in enumerate(us):
            for j in range(rows + 1):
                vv = top[i] * j / rows
                side.append(len(verts)); verts.append(tuple(place(u, vv - 0.02, w)))
    R1 = rows + 1
    for i in range(n - 1):
        for j in range(rows):
            a, b, c, d = i * R1 + j, (i + 1) * R1 + j, (i + 1) * R1 + j + 1, i * R1 + j + 1
            faces.append([front[a], front[b], front[c], front[d]])
            faces.append([back[d], back[c], back[b], back[a]])
    for i in range(n - 1):  # top and bottom rims
        for j in (0, rows):
            a, b = i * R1 + j, (i + 1) * R1 + j
            f = [front[a], back[a], back[b], front[b]]
            faces.append(f if j == 0 else f[::-1])
    for i in (0, n - 1):
        for j in range(rows):
            a, d = i * R1 + j, i * R1 + j + 1
            f = [front[a], front[d], back[d], back[a]]
            faces.append(f if i == 0 else f[::-1])
    plate = new_obj('crown_plate', verts, faces, 'gold')
    cleanup(plate, 1e-6)
    bevel(plate, 0.01, 2, 'ANGLE', 0.6)
    subsurf(plate, 1); set_mat(plate, 'gold')
    # base band
    bpts = [place(u, -0.015, th * 0.5 + 0.012) for u in np.linspace(-span * 1.02, span * 1.02, 40)]
    band = tube_obj('crown_band', bpts, 0.03, 'gold', n=10, caps=True)
    bits = [plate, band]
    # pearls on arch tops, gems on arch faces
    gem_mats = ['gem', 'gem4', None, 'gem4', 'gem']
    for k, (c, hh) in enumerate(arches):
        u = c * span
        i = int(np.argmin(np.abs(us - u)))
        tv = top[i]
        p, nrm = head_surface(u, y0, off)
        bits.append(ellipsoid_obj('pearl%d' % k, tuple(place(u, tv + 0.025, 0.0)), (0.05, 0.05, 0.05), 'pearl', 14, 10))
        if k == 2:
            bits += heart_gem('crown_heart', tuple(place(u, tv * 0.42, th * 0.5 + 0.02)), 0.12, 'gem2', normal=tuple(nrm), up=(0, 1, 0))
        else:
            bits += gem_obj('cgem%d' % k, tuple(place(u, tv * 0.45, th * 0.5 + 0.012)), 0.045 if abs(k - 2) == 2 else 0.055, gem_mats[k], normal=tuple(nrm))
    # tiny pearls in the valleys along the band
    for k, t in enumerate((-0.6, -0.2, 0.2, 0.6)):
        bits.append(ellipsoid_obj('vp%d' % k, tuple(place(t * span, 0.03, th * 0.5 + 0.02)), (0.022, 0.022, 0.022), 'pearl', 10, 8))
    return group('g_crown_%s' % species, bits)

# ---------------------------------------------------------------- weapons
def blade_outline(L, W, tip=0.18, base_w=None, n=14):
    base_w = base_w or W
    right = []
    for t in np.linspace(0, 1, n):
        y = 0.10 + t * (L - tip)
        w = base_w + (W - base_w) * t
        right.append((w, y))
    for t in np.linspace(0, 1, 6)[1:]:
        a = t * math.pi / 2
        right.append((W * math.cos(a), L - tip + 0.10 + tip * math.sin(a) ** 0.8))
    right = np.array(right)
    left = np.stack([-right[::-1, 0], right[::-1, 1]], -1)[1:-1]
    return np.concatenate([right, left])

def steel_blade(L, W, name='blade', mname='steel', fuller=True, base_w=None, th=0.032):
    ol = chaikin(blade_outline(L, W, base_w=base_w), 2, True)
    v, f = puffy(ol, th, rings=4, back=True, power=1.5)
    b = new_obj(name, v, f, mname)
    out = [b]
    if fuller:
        for sd in (1, -1):
            fl = capsule_obj(name + '_ful%d' % sd, (0, 0.20, sd * th * 0.82), (0, L - 0.22, sd * th * 0.82), W * 0.22, W * 0.12, 'steel2', 10)
            fl.scale = (1, 1, 1)
            out.append(fl)
    return out

def make_sword_twig():
    # Common: short silver blade, wooden guard with a sprouting leaf, twig-wrapped grip, gold cap, tiny green gem.
    parts = steel_blade(0.88, 0.085, fuller=True)
    guard = capsule_obj('tw_guard', (-0.18, 0.10, 0), (0.18, 0.10, 0), 0.045, 0.045, 'wood', 12)
    ends = [ellipsoid_obj('tw_end%d' % i, (sx * 0.20, 0.10, 0), (0.055, 0.055, 0.055), 'gold', 12, 8) for i, sx in enumerate((-1, 1))]
    gem = gem_obj('tw_gem', (0, 0.10, 0.05), 0.04, 'gem3')
    grip = capsule_obj('tw_grip', (0, 0.08, 0), (0, -0.20, 0), 0.036, 0.04, 'wood', 10)
    wraps = [torus_obj('tw_wrap%d' % i, 0.042, 0.012, c=(0, -0.02 - 0.07 * i, 0), normal=(0, 1, 0.25), matname='leather', seg=16, cs=6) for i in range(3)]
    pom = ellipsoid_obj('tw_pom', (0, -0.25, 0), (0.06, 0.06, 0.06), 'gold', 14, 10)
    ol = leaf_outline(0.17, 0.08)
    lv, lf = puffy(ol, 0.015, 3)
    leaf = new_obj('tw_leaf', xform(lv, (0.17, 0.12, 0.0), frame((0.2, 0.0, 1), up=(0.7, 0.7, 0))), lf, 'leaf')
    return group('g_sword_twig', parts + [guard, gem, grip, pom, leaf] + ends + wraps)

def make_sword_steel():
    # Rare: longer silver blade with fuller, gold heart crossguard, blue gem, leather grip, gem pommel.
    parts = steel_blade(1.12, 0.095, fuller=True)
    guard = capsule_obj('st_guard', (-0.24, 0.10, 0), (0.24, 0.10, 0), 0.045, 0.045, 'gold', 12)
    curls = []
    for sx in (-1, 1):
        curls.append(torus_obj('st_curl%d' % (sx + 1), 0.05, 0.022, c=(sx * 0.27, 0.15, 0), normal=(0, 0, 1), matname='gold', seg=18, cs=6, arc=math.pi * 1.4))
    heart = heart_gem('st_heart', (0, 0.10, 0.05), 0.11, 'gold', bezel=False, h=0.035)
    gem = gem_obj('st_gem', (0, 0.105, 0.085), 0.04, 'gem')
    grip = capsule_obj('st_grip', (0, 0.08, 0), (0, -0.22, 0), 0.036, 0.04, 'leather', 10)
    pom = ellipsoid_obj('st_pom', (0, -0.27, 0), (0.065, 0.065, 0.065), 'gold', 14, 10)
    pg = ellipsoid_obj('st_pomgem', (0, -0.27, 0.05), (0.03, 0.03, 0.025), 'gem', 10, 8)
    return group('g_sword_steel', parts + curls + heart + gem + [guard, grip, pom, pg])

def make_sword_dragon():
    # Legendary: wavy flame blade (tinted), golden core flame, winged gold guard, big ruby, gem pommel.
    L = 1.22
    right = []
    for t in np.linspace(0, 1, 24):
        y = 0.10 + t * L
        w = 0.12 * (1 - t ** 1.6) + 0.015 + 0.03 * math.sin(t * math.pi * 3.2) * (1 - t)
        right.append((w, y))
    right = np.array(right)
    left = np.stack([-right[::-1, 0] * 0.85, right[::-1, 1] - 0.03], -1)[1:-1]
    ol = chaikin(np.concatenate([right, left]), 2, True)
    v, f = puffy(ol, 0.036, rings=4, back=True, power=1.5)
    blade = new_obj('dr_blade', v, f, 'primary')
    # inner flame core
    core_pts = np.stack([ol[:, 0] * 0.45, 0.16 + (ol[:, 1] - 0.10) * 0.78], -1)
    cores = []
    for sd in (1, -1):
        cv, cf = puffy_side(core_pts, 0.012, sd, 3)
        cv = cv.copy(); cv[:, 2] += sd * 0.03
        cores.append(new_obj('dr_core%d' % sd, cv, cf, 'flame'))
    wings = []
    for sx in (-1, 1):
        wol = np.array([(0, 0), (0.12, 0.02), (0.26, 0.10), (0.30, 0.18), (0.22, 0.13), (0.20, 0.17), (0.12, 0.10), (0.04, 0.06)])
        wol = chaikin(wol, 2, True)
        wol[:, 0] *= sx
        wv, wf = puffy(wol, 0.03, 3)
        wings.append(new_obj('dr_wing%d' % (sx + 1), wv + V(sx * 0.04, 0.06, 0), wf, 'gold'))
    guard = ellipsoid_obj('dr_guard', (0, 0.10, 0), (0.12, 0.07, 0.06), 'gold', 16, 10)
    gem = gem_obj('dr_gem', (0, 0.10, 0.055), 0.055, 'gem2')
    grip = capsule_obj('dr_grip', (0, 0.06, 0), (0, -0.22, 0), 0.036, 0.04, 'leather', 10)
    wraps = [torus_obj('dr_wrap%d' % i, 0.042, 0.011, c=(0, -0.02 - 0.07 * i, 0), normal=(0, 1, 0), matname='gold', seg=16, cs=6) for i in range(3)]
    pom = ellipsoid_obj('dr_pom', (0, -0.27, 0), (0.07, 0.07, 0.07), 'gold', 14, 10)
    pg = ellipsoid_obj('dr_pomgem', (0, -0.27, 0.055), (0.035, 0.035, 0.025), 'gem2', 10, 8)
    return group('g_sword_dragon', [blade, guard, grip, pom, pg] + cores + wings + gem + wraps)

# ---------------------------------------------------------------- shields
def face_x(v):
    # local (x, y, z-thickness) -> shield facing +X
    return np.stack([v[:, 2], v[:, 1], -v[:, 0]], -1)

def make_round_potlid():
    # Common: domed kitchen pot lid with a ridge ring and a cute knob handle.
    prof = []
    for i in range(16):
        t = i / 15
        prof.append((0.44 * t, 0.10 * (1 - t ** 2)))
    prof += [(0.46, 0.0), (0.47, -0.02), (0.44, -0.025)]
    prof += [(0.44 * (1 - i / 6), -0.025 + 0.06 * (i / 6) ** 2 * 0) for i in range(1, 7)]
    lid = lathe_obj('pl_lid', prof, seg=48, matname='primary')
    rid = torus_obj('pl_ridge', 0.30, 0.016, c=(0, 0.055, 0), normal=(0, 1, 0), matname='silver', seg=40, cs=6)
    rim = torus_obj('pl_rim', 0.455, 0.026, c=(0, -0.005, 0), normal=(0, 1, 0), matname='silver', seg=48, cs=8)
    stem = capsule_obj('pl_stem', (0, 0.09, 0), (0, 0.16, 0), 0.04, 0.04, 'knob', 10)
    knob = ellipsoid_obj('pl_knob', (0, 0.19, 0), (0.09, 0.055, 0.09), 'knob', 16, 10)
    from mathutils import Matrix
    for o in (lid, rid, rim, stem, knob):   # lid normal (three +Y = blender +Z) -> three/blender +X
        o.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y'))
        o.data.update()
    return group('g_round_potlid', [lid, rid, rim, stem, knob])

def make_round_oak():
    # Rare: wooden planks, iron rim, gold boss, rivets.
    ol = ellipse_outline(0.47, 0.47, 40)
    v, f = puffy(ol, 0.08, rings=6, back=True, power=1.8)
    disc = new_obj('ok_disc', face_x(v), f, 'primary')
    bevel(disc, 0.01, 2); set_mat(disc, 'primary')
    planks = []
    for i, zz in enumerate((-0.16, 0.0, 0.16)):
        h = math.sqrt(max(0.0, 0.44 ** 2 - (zz) ** 2))
        planks.append(capsule_obj('ok_gap%d' % i, (0.078, -h * 0.92, zz + 0.08), (0.078, h * 0.92, zz + 0.08), 0.010, 0.010, 'wood', 6))
    rim = torus_obj('ok_rim', 0.465, 0.04, c=(0.015, 0, 0), normal=(1, 0, 0), matname='silver', seg=40, cs=8)
    band = capsule_obj('ok_band', (0.085, 0, -0.44), (0.085, 0, 0.44), 0.025, 0.025, 'silver', 8)
    boss = ellipsoid_obj('ok_boss', (0.10, 0, 0), (0.08, 0.13, 0.13), 'gold', 16, 10)
    rv = []
    for k in range(8):
        a = 2 * math.pi * k / 8 + math.pi / 8
        rv.append(ellipsoid_obj('ok_rv%d' % k, (0.07, math.sin(a) * 0.38, math.cos(a) * 0.38), (0.025, 0.03, 0.03), 'silver', 10, 6))
    return group('g_round_oak', [disc, rim, band, boss] + planks + rv)

def heater_outline(w=0.40, top=0.48, bot=-0.46):
    s = []
    for t in np.linspace(0, 1, 18):
        ww = w * math.sin(t * math.pi * 0.5 + 0.0) ** 0.6 if t < 1 else w
        ww = w * (math.sin(t * math.pi / 2)) ** 0.55
        y = bot + t * (top - bot)
        s.append((ww, y))
    s.append((w * 0.9, top + 0.03)); s.append((w * 0.45, top + 0.05)); s.append((0, top + 0.02))
    right = np.array(s)
    left = np.stack([-right[::-1, 0], right[::-1, 1]], -1)[1:-1]
    return chaikin(np.concatenate([right, left]), 2, True)

def make_heater_knight():
    # Epic: blue heater with gold rim, silver chevron cross and a centre gem.
    ol = heater_outline()
    v, f = puffy(ol, 0.08, rings=5, back=True, power=1.7)
    sh = new_obj('kn_body', face_x(v), f, 'primary')
    bevel(sh, 0.012, 2); set_mat(sh, 'primary')
    rim = loop_tube_obj('kn_rim', [(0.035, p[1], -p[0]) for p in ol * 0.985], 0.03, 'gold', n=8)
    crossv = capsule_obj('kn_cv', (0.085, -0.30, 0), (0.085, 0.38, 0), 0.04, 0.04, 'silver', 10)
    crossh = capsule_obj('kn_ch', (0.085, 0.14, -0.27), (0.085, 0.14, 0.27), 0.04, 0.04, 'silver', 10)
    gem = gem_obj('kn_gem', (0.12, 0.14, 0), 0.07, 'gem', normal=(1, 0, 0))
    return group('g_heater_knight', [sh, rim, crossv, crossh] + gem)

def make_heater_aegis():
    # Legendary: golden aegis with feathered wings on both sides, big star, sapphire gems.
    ol = heater_outline(0.42, 0.50, -0.50)
    v, f = puffy(ol, 0.09, rings=5, back=True, power=1.7)
    sh = new_obj('ae_body', face_x(v), f, 'primary')
    bevel(sh, 0.012, 2); set_mat(sh, 'primary')
    rim = loop_tube_obj('ae_rim', [(0.04, p[1], -p[0]) for p in ol * 0.985], 0.034, 'white', n=8)
    star = puffy_obj('ae_star', star_outline(0.20, 0.10), 0.05, (0.10, 0.06, 0), normal=(1, 0, 0), up=(0, 1, 0), matname='white', rings=4)
    gem = gem_obj('ae_gem', (0.155, 0.06, 0), 0.06, 'gem', normal=(1, 0, 0))
    gems2 = []
    for k, (yy, zz) in enumerate(((0.36, -0.24), (0.36, 0.24), (-0.30, 0.0))):
        gems2 += gem_obj('ae_g%d' % k, (0.09, yy, zz), 0.035, 'gem4', normal=(1, 0, 0))
    wings = []
    for sz in (-1, 1):
        for j in range(3):
            L = 0.30 - j * 0.06
            fol = leaf_outline(L, 0.07)
            fv, ff = puffy(fol, 0.025, 3)
            ang = 0.55 + j * 0.42
            d = V(0, math.sin(ang), sz * math.cos(ang))
            x_ax = norm(np.cross(V(1, 0, 0), d))
            P = V(0.0, 0.18, sz * 0.36) + fv[:, :1] * x_ax + fv[:, 1:2] * d + fv[:, 2:3] * V(1, 0, 0)
            wings.append(new_obj('ae_w%d%d' % (sz + 1, j), P, ff, 'white'))
    return group('g_heater_aegis', [sh, rim, star] + gem + gems2 + wings)

# ---------------------------------------------------------------- back
def cape_outline(scallop=False):
    pts = []
    for t in np.linspace(0, 1, 16):
        w = 0.36 + 0.50 * t ** 1.1
        pts.append((w, -t * 1.30))
    right = np.array(pts)
    bottom = []
    W = 0.86
    if scallop:
        # feather lobes along the bottom
        nl = 5
        for i in range(nl * 8 + 1):
            t = i / (nl * 8)
            x = W - 2 * W * t
            lobe = abs(math.sin(t * nl * math.pi))
            bottom.append((x, -1.30 - 0.10 * math.sin(t * math.pi) - 0.16 * lobe))
        bottom = bottom[1:-1]
    else:
        for t in np.linspace(0, 1, 9)[1:-1]:
            a = t * math.pi
            bottom.append((W * math.cos(a), -1.30 - 0.14 * math.sin(a)))
    left = np.stack([-right[::-1, 0], right[::-1, 1]], -1)
    return chaikin(np.concatenate([right, bottom, left]), 2, True)

def curl_cape(v):
    v = v.copy()
    v[:, 2] -= 0.18 * (np.abs(v[:, 0]) / 0.8) ** 1.4 * np.clip(-v[:, 1] / 1.15, 0, 1)
    v[:, 1] += 0.02
    return v

def make_cape_v(variant):
    scallop = variant == 'phoenix'
    ol = cape_outline(scallop)
    th = 0.045
    bv, bf = puffy_side(ol, th, -1, 4, 2.2)      # back face (outer): item colour
    fv, ff = puffy_side(ol, th * 0.6, 1, 4, 2.2)  # inner face: lining
    back = new_obj('cape_out', curl_cape(bv), bf, 'primary')
    lining = new_obj('cape_lin', curl_cape(fv), ff, 'lining' if variant != 'hero' else 'primary')
    bits = [back, lining]
    # trim along the edge
    if variant in ('night', 'phoenix'):
        rim3 = curl_cape(np.concatenate([ol * 0.995, np.zeros((len(ol), 1))], 1))
        bits.append(loop_tube_obj('cape_trim', rim3, 0.026, 'trim', n=8))
    collar = torus_obj('cape_collar', 0.30, 0.05, c=(0, 0.02, 0.04), normal=(0, 0.3, 1), matname='lining' if variant != 'hero' else 'primary', seg=28, cs=10, arc=math.pi * 1.4)
    collar.rotation_euler = (0, 0, 0)
    bits.append(collar)
    if variant == 'hero':
        bits += [ellipsoid_obj('clasp%d' % i, (sx * 0.20, 0.02, 0.22), (0.06, 0.06, 0.04), 'gold', 14, 8) for i, sx in enumerate((-1, 1))]
    elif variant == 'night':
        bits += gem_obj('cl_moon', (0, 0.0, 0.30), 0.06, 'gem4', normal=(0, 0.3, 1))
        for k, (x, y, s) in enumerate(((0.30, -0.55, 0.08), (-0.38, -0.85, 0.07), (0.05, -1.05, 0.09), (-0.12, -0.40, 0.05), (0.45, -1.10, 0.06))):
            p = curl_cape(np.array([[x, y, -th - 0.005]]))[0]
            bits.append(puffy_obj('cs%d' % k, star_outline(s, s * 0.48), 0.012, tuple(p), normal=(0, 0, -1), matname='trim', rings=2))
    else:
        bits += heart_gem('cl_flame', (0, 0.0, 0.30), 0.07, 'gem2', normal=(0, 0.3, 1))
        for k, x in enumerate((-0.5, 0.0, 0.5)):
            for j in range(2):
                p = curl_cape(np.array([[x * (1 + 0.15 * j), -0.75 - 0.3 * j, -th - 0.004]]))[0]
                fo = leaf_outline(0.22, 0.07)
                fvv, ffv = puffy_side(fo, 0.012, 1, 2)
                P = xform(fvv, tuple(p + V(0, 0.11, 0)), frame((0, 0, -1), up=(0, -1, 0)))
                bits.append(new_obj('cf%d%d' % (k, j), P, ffv, 'lining'))
    return group('g_cape_%s' % variant, bits)

def wing_outline_upper():
    # teardrop petal: rounded tip out & up
    t = np.linspace(0, 2 * math.pi, 48, endpoint=False)
    r = 0.62 * (0.55 + 0.45 * np.cos(t)) ** 0.6 * (1 - 0.12 * np.sin(t))
    x = r * np.cos(t); y = 0.55 * r * np.sin(t)
    return np.stack([x + 0.0, y], -1)

def make_wings():
    # Fairy wings: big upper petal + rounder lower petal per side, white piped edges, gold root gem.
    root = empty('g_wings')
    for sx, side in ((1, 'L'), (-1, 'R')):
        grp = empty('wing_%s' % side)
        grp.parent = root
        for part, (ol, ang, off, sc, th) in {
            'up': (wing_outline_upper(), 0.78, (0.06, 0.12, 0.0), (1.55, 1.25), 0.03),
            'lo': (wing_outline_upper(), -0.42, (0.04, -0.02, 0.02), (0.95, 0.95), 0.026),
        }.items():
            o2 = ol * V(*sc)
            ca, sa = math.cos(ang), math.sin(ang)
            o2 = np.stack([o2[:, 0] * ca - o2[:, 1] * sa, o2[:, 0] * sa + o2[:, 1] * ca], -1)
            # shift so the petal root is at origin
            o2 = o2 - o2[np.argmin(o2[:, 0])] + V(*off[:2])
            o2[:, 0] *= sx
            v, f = puffy(o2, th, rings=4, back=True, power=2.0)
            # sweep back a little: z = -k*|x|
            v = v.copy(); v[:, 2] += -0.32 * np.abs(v[:, 0]) + off[2]
            w = new_obj('wing_%s_%s' % (side, part), v, f, 'wing')
            parent(w, grp)
            rim = np.concatenate([o2 * 0.985, np.zeros((len(o2), 1))], 1)
            rim[:, 2] = -0.32 * np.abs(rim[:, 0]) + off[2]
            e = loop_tube_obj('wing_%s_%s_edge' % (side, part), rim, 0.018, 'wingedge', n=6)
            parent(e, grp)
            # inner vein accent: smaller petal outline
            inner = np.concatenate([(o2 - o2.mean(0)) * 0.55 + o2.mean(0), np.zeros((len(o2), 1))], 1)
            inner[:, 2] = -0.32 * np.abs(inner[:, 0]) + off[2] + th * 0.9
            e2 = loop_tube_obj('wing_%s_%s_vein' % (side, part), inner, 0.010, 'wingedge', n=5)
            parent(e2, grp)
        grp.location = to_b((sx * 0.10, 0.08, -0.04))
    gem = ellipsoid_obj('wing_gem', (0, 0.06, 0.02), (0.07, 0.09, 0.05), 'gem2', 14, 10)
    parent(gem, root)
    return root

# ---------------------------------------------------------------- charms
def make_amulet_heart():
    # Small, well-proportioned heart pendant on a fine chain that drapes over the chest.
    chain_pts = []
    for i in range(24):
        u = (-0.95 + 1.9 * i / 23)
        chain_pts.append((math.sin(u) * 0.40, 0.80 - 0.20 * (1 - math.cos(u)), 0.30 + 0.34 * math.cos(u * 0.85)))
    chain = tube_obj('am_chain', chain_pts, 0.016, 'gold', n=6, caps=True)
    bail = torus_obj('am_bail', 0.03, 0.011, c=(0, 0.615, 0.655), normal=(1, 0, 0), matname='gold', seg=14, cs=5)
    heart = heart_gem('am_heart', (0, 0.52, 0.68), 0.30, 'primary', normal=(0, 0.12, 1), h=0.05)
    shine = ellipsoid_obj('am_shine', (-0.05, 0.56, 0.73), (0.02, 0.013, 0.007), 'white', 8, 6)
    return group('g_amulet_heart', [chain, bail, shine] + heart)

def make_amulet_clover():
    chain_pts = []
    for i in range(24):
        u = (-0.95 + 1.9 * i / 23)
        chain_pts.append((math.sin(u) * 0.40, 0.80 - 0.20 * (1 - math.cos(u)), 0.30 + 0.34 * math.cos(u * 0.85)))
    chain = tube_obj('cl_chain', chain_pts, 0.016, 'gold', n=6, caps=True)
    c0 = V(0, 0.48, 0.68)
    disc = gem_obj('cl_disc', tuple(c0 - V(0, 0, 0.02)), 0.16, 'gold', normal=(0, 0.12, 1), depth=0.25)
    leaves = []
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        d = V(math.cos(a), math.sin(a), 0)
        ol = heart_outline(0.19, 32)
        v, f = puffy(ol, 0.045, 4)
        # heart points to centre
        up = d
        x_ax = norm(np.cross(up, V(0, 0, 1)))
        P = c0 + d * 0.045 + v[:, :1] * x_ax + v[:, 1:2] * up + v[:, 2:3] * V(0, 0, 1) + V(0, 0, 0.03)
        leaves.append(new_obj('cl_leaf%d' % i, P, f, 'primary'))
    gem = ellipsoid_obj('cl_gem', tuple(c0 + V(0, 0, 0.07)), (0.028, 0.028, 0.02), 'pearl', 10, 8)
    bail = torus_obj('cl_bail', 0.035, 0.012, c=(0, 0.655, 0.655), normal=(1, 0, 0), matname='gold', seg=14, cs=5)
    return group('g_amulet_clover', [chain, bail, gem] + disc + leaves)

def make_shades():
    # Rounded sunglasses that hug the face (lenses wrap with the head curve, temples run back
    # along the cheeks into the head) with a bright frame so they read on dark pets too.
    root = empty('g_shades')
    LZ = 0.945
    for sx in (-1, 1):
        ol = ellipse_outline(0.18, 0.14, 28)
        v, f = puffy(ol, 0.026, rings=4, back=True, power=1.8)
        ang = sx * 0.30
        ca, sa = math.cos(ang), math.sin(ang)
        Rm = np.array([[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]])
        c = V(sx * 0.35, 0.0, LZ - 0.035)
        parent(new_obj('lens_%d' % (sx + 1), v @ Rm.T + c, f, 'primary'), root)
        ring = [(np.array([x * 1.06, y * 1.06, 0.01]) @ Rm.T) + c for x, y in ellipse_outline(0.18, 0.14, 32)]
        parent(loop_tube_obj('rim_%d' % (sx + 1), ring, 0.026, 'frame', n=8), root)
        hv, hf = puffy(ellipse_outline(0.05, 0.03, 12), 0.008, 2)
        parent(new_obj('shine_%d' % (sx + 1), hv @ Rm.T + c + Rm @ V(-0.05, 0.05, 0.03), hf, 'white'), root)
        hv2, hf2 = puffy(ellipse_outline(0.022, 0.022, 10), 0.006, 2)
        parent(new_obj('shine2_%d' % (sx + 1), hv2 @ Rm.T + c + Rm @ V(0.06, -0.04, 0.03), hf2, 'white'), root)
        # temple: from the outer rim back along the head surface
        tp = []
        for t in np.linspace(0, 1, 8):
            x = sx * (0.53 + 0.22 * t)
            z = (0.87 - 0.06 * t) * (1 - 0.45 * t) + 0.0
            tp.append((x, 0.03 + 0.02 * t, z))
        parent(tube_obj('arm_%d' % (sx + 1), tp, 0.02, 'frame', n=8, caps=True), root)
    bridge = tube_obj('bridge', [(math.sin(u) * 0.17, 0.035 + 0.02 * math.cos(u * 1.6), LZ + 0.01 + 0.025 * math.cos(u)) for u in np.linspace(-1.2, 1.2, 12)], 0.022, 'frame', n=8)
    parent(bridge, root)
    return root

# ---------------------------------------------------------------- build
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _MATS.clear()

ONLY = os.environ.get('GEAR_ONLY', '')

def build_all():
    reset()
    roots = []
    for sp in ('mochi', 'lumi', 'bamboo'):
        for fn in (make_helmet, make_cap, make_wizard, make_crown):
            if ONLY and fn.__name__[5:] not in ONLY:
                continue
            print('  ', fn.__name__, sp); roots.append(fn(sp))
    singles = [make_sword_twig, make_sword_steel, make_sword_dragon, make_hammer, make_staff,
               make_round_potlid, make_round_oak, make_heater_knight, make_heater_aegis,
               lambda: make_cape_v('hero'), lambda: make_cape_v('night'), lambda: make_cape_v('phoenix'),
               make_wings, make_bell, make_amulet_heart, make_amulet_clover, make_shades]
    for fn in singles:
        if ONLY and fn.__name__ != '<lambda>' and not any(k in fn.__name__ for k in ONLY.split(',')):
            continue
        roots.append(fn())
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format='GLB', export_yup=True,
        export_skins=False, export_animations=False, export_apply=True,
        export_texcoords=False, export_normals=True, export_materials='EXPORT',
        export_cameras=False, export_lights=False,
        use_selection=False, export_extras=False,
    )
    print('EXPORTED', OUT, os.path.getsize(OUT))
    for r in roots:
        print(' ', r.name, 'children', len(r.children))

build_all()
