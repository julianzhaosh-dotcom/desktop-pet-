# Authored mix-and-match ear + face mesh variants for build_pets.py.
# Each style is a real mesh (SDF / decal), not a runtime bone-scale fake.
# Ears attach cleanly at the skull crown — no tumors, saddlebags, or disappearing tips.
import math
import numpy as np

# Re-bound from build_pets after import
V = hexc = rcone = ellipsoid = poly_sdf = decimate = project = colorize = None
decal = ellipse_outline = arc_points = tube = sstep = mix = None
triangle_nose = None

EAR_STYLE_IDS = ('floppy', 'perky', 'long', 'folded', 'tufted')
FACE_STYLE_IDS = ('round', 'sparkle', 'soft', 'sharp', 'tiny')


def bind(ns):
    """Pull helpers from build_pets module namespace."""
    global V, hexc, rcone, ellipsoid, poly_sdf, decimate, project, colorize
    global decal, ellipse_outline, arc_points, tube, sstep, mix, triangle_nose
    V = ns['V']; hexc = ns['hexc']; rcone = ns['rcone']; ellipsoid = ns['ellipsoid']
    poly_sdf = ns['poly_sdf']; decimate = ns['decimate']; project = ns['project']
    colorize = ns['colorize']
    decal = ns['decal']; ellipse_outline = ns['ellipse_outline']
    arc_points = ns['arc_points']; tube = ns['tube']
    sstep = ns['sstep']; mix = ns['mix']
    triangle_nose = ns.get('triangle_nose')


def ear_bone_rest(sx):
    """Unified ear bone chain (three.js coords) for all species — outside skull."""
    root = V(sx * 0.78, 2.10, 0.06)
    mid = V(sx * 0.94, 2.48, 0.02)
    tip = V(sx * 1.04, 2.86, -0.02)
    return root, mid, tip


def ear_prims(style, sx, side):
    """Return (root_prims, tip_prims). Bases sit on the outward bone root so
    walk wiggle rotates around the skull crown, not through it."""
    bn, bn2 = 'ear_' + side, 'ear2_' + side
    root, mid, tip = ear_bone_rest(sx)
    if style == 'floppy':
        # Puppy drop — thin base, hang clearly out & down (inner surface clears cheek)
        a = root + V(sx * 0.14, -0.04, 0.06)
        b = V(sx * 1.22, 1.55, 0.16)
        c = V(sx * 1.34, 1.12, 0.20)
        fl = ((sx * 0.9, 0.22, 0.22), 0.46)
        fl2 = ((sx * 0.95, 0.14, 0.28), 0.40)
        return (
            [rcone(a, b, 0.11, 0.20, bn, 0.0, flat=fl)],
            [rcone(b, c, 0.20, 0.13, bn2, 0.10, flat=fl2)],
        )
    if style == 'perky':
        a = root + V(sx * 0.02, 0.06, -0.02)
        b = V(sx * 0.90, 2.95, -0.06)
        fl = ((0, 0, 1), 0.40)
        return (
            [rcone(a, b, 0.22, 0.032, bn, 0.05, flat=fl)],
            [],
        )
    if style == 'long':
        # Tall bunny towers from crown attach — stay outside the skull
        a = root + V(sx * -0.08, 0.12, -0.04)
        b = V(sx * 0.72, 2.90, -0.08)
        c = V(sx * 0.78, 3.55, -0.12)
        fl = ((0, 0.12, 1), 0.48)
        return (
            [rcone(a, b, 0.14, 0.20, bn, 0.0, flat=fl)],
            [rcone(b, c, 0.20, 0.055, bn2, 0.12, flat=fl)],
        )
    if style == 'folded':
        a = root + V(sx * -0.02, 0.02, 0.0)
        b = V(sx * 0.78, 2.52, -0.02)
        c = V(sx * 0.96, 2.36, 0.18)
        fl = ((0, 0.1, 1), 0.40)
        return (
            [rcone(a, b, 0.16, 0.12, bn, 0.04, flat=fl)],
            [rcone(b, c, 0.12, 0.05, bn2, 0.08, flat=((0.15 * sx, 0.35, 1), 0.42))],
        )
    if style == 'tufted':
        a = root + V(sx * -0.02, 0.0, 0.0)
        b = V(sx * 0.80, 2.48, -0.02)
        c = V(sx * 0.86, 2.68, -0.04)
        fl = ((0, 0.08, 1), 0.42)
        return (
            [rcone(a, b, 0.15, 0.11, bn, 0.05, flat=fl),
             ellipsoid((float(a[0]), 2.10, 0.06), (0.09, 0.06, 0.07), bn, 0.05)],
            [rcone(b, c, 0.09, 0.028, bn2, 0.06, flat=((0, 0.1, 1), 0.38))],
        )
    return (
        [rcone(root, mid, 0.16, 0.11, bn, 0.05, flat=((0, 0, 1), 0.42))],
        [rcone(mid, tip, 0.11, 0.03, bn2, 0.06, flat=((0, 0, 1), 0.4))],
    )


def ear_inner_prims(style, sx, side):
    """Soft inner-ear petal (accent color via vertex paint)."""
    bn, bn2 = 'ear_' + side, 'ear2_' + side
    root, mid, tip = ear_bone_rest(sx)
    if style == 'floppy':
        a = root + V(sx * 0.16, -0.08, 0.10); b = V(sx * 1.18, 1.50, 0.18); c = V(sx * 1.28, 1.22, 0.20)
        fl = ((0, 0.15, 1), 0.24)
        return [rcone(a, b, 0.06, 0.10, bn, 0.0, flat=fl), rcone(b, c, 0.10, 0.04, bn2, 0.05, flat=fl)]
    if style == 'perky':
        a = root + V(sx * 0.0, 0.10, 0.07); b = V(sx * 0.80, 2.72, 0.02)
        return [rcone(a, b, 0.11, 0.02, bn, 0.0, flat=((0, 0.15, 1), 0.24))]
    if style == 'long':
        a = root + V(sx * -0.06, 0.18, 0.04); b = V(sx * 0.70, 2.92, -0.02); c = V(sx * 0.74, 3.35, -0.06)
        fl = ((0, 0.12, 1), 0.26)
        return [rcone(a, b, 0.06, 0.11, bn, 0.0, flat=fl), rcone(b, c, 0.11, 0.02, bn2, 0.06, flat=fl)]
    if style == 'folded':
        a = root + V(sx * 0.02, 0.08, 0.05); b = V(sx * 0.74, 2.44, 0.02)
        return [rcone(a, b, 0.08, 0.05, bn, 0.0, flat=((0, 0.12, 1), 0.26))]
    if style == 'tufted':
        a = root + V(sx * 0.02, 0.04, 0.05); b = V(sx * 0.76, 2.38, 0.02)
        return [rcone(a, b, 0.07, 0.045, bn, 0.0, flat=((0, 0.15, 1), 0.28))]
    return []


def colorize_ear(sp, style, P, nrm, inner=False):
    n = len(P); y = P[:, 1]; x = P[:, 0]
    if inner:
        if sp == 'lumi':
            return mix(np.tile(hexc('#9b86d9'), (n, 1)), hexc('#c7b8f2'), sstep(2.2, 2.8, y) * 0.5)
        if sp == 'bamboo':
            return mix(np.tile(hexc('#b5dc95'), (n, 1)), hexc('#8dbf6b'), sstep(2.3, 3.2, y))
        return mix(np.tile(hexc('#f0c4a8'), (n, 1)), hexc('#e8a888'), sstep(1.3, 2.0, y) * 0.4)
    if sp == 'mochi':
        d = np.linalg.norm(P - np.stack([np.sign(x) * 0.7, np.full(n, 2.0), np.zeros(n)], -1), axis=-1)
        col = mix(np.tile(hexc('#d9ac80'), (n, 1)), hexc('#8b6a55'), sstep(0.4, 1.1, d))
        return mix(col, hexc('#d2a072'), sstep(0.25, 0.0, d) * 0.4)
    if sp == 'lumi':
        base = hexc('#2a2536'); light = hexc('#3e3654')
        col = np.tile(base, (n, 1))
        return mix(col, light, sstep(2.0, 2.8, y) * 0.45)
    col = np.tile(hexc('#ffffff'), (n, 1))
    t = sstep(2.2, 3.4, y)
    return mix(col, hexc('#8dbf6b'), t * 0.55)


def append_ear_parts(sp, S, parts, target=1400):
    """Build every ear style as rigid meshes parented to ear bones.
    Pivot at the bone attach point (not mesh centroid) so walk wiggle
    rotates around the skull, not through it.
    """
    for style in EAR_STYLE_IDS:
        for sx, side in ((1, 'L'), (-1, 'R')):
            root, mid, tip = ear_bone_rest(sx)
            root_p, tip_p = ear_prims(style, sx, side)
            for tag, prims, bone, origin in (
                ('earMesh_%s_%s' % (style, side), root_p, 'ear_' + side, root),
                ('earTip_%s_%s' % (style, side), tip_p, 'ear2_' + side, mid),
            ):
                if not prims:
                    continue
                v, f = poly_sdf(prims, 0.012)
                v, f = decimate(v, f, target if tag.startswith('earMesh') else int(target * 0.65))
                _, nrm = project(prims, v, iters=0)
                col = colorize_ear(sp, style, v, nrm, inner=False)
                parts.append((tag, v, f, col, 'body', bone, origin, None))
            ip = ear_inner_prims(style, sx, side)
            if ip:
                v, f = poly_sdf(ip, 0.012)
                v, f = decimate(v, f, 700)
                _, nrm = project(ip, v, iters=0)
                col = colorize_ear(sp, style, v, nrm, inner=True)
                bones = {p.bone for p in ip}
                bone = 'ear_' + side
                origin = root
                if bones == {'ear2_' + side}:
                    bone = 'ear2_' + side
                    origin = mid
                parts.append(('earInner_%s_%s' % (style, side), v, f, col, 'body', bone, origin, None))
        print(sp, 'ear style', style, 'ok')


# Balanced face sizes — tiny still readable, sparkle clearly bigger, never lost on skull
FACE_PARAMS = {
    'round':   dict(ex=0.16, ey=0.195, eyeX=0.37, eyeY=1.50, blush=(0.145, 0.08), blushX=0.64, blushY=1.34, happy_w=0.12, happy_h=0.08, closed_w=0.12, closed_h=0.06, brow=False),
    'sparkle': dict(ex=0.195, ey=0.23, eyeX=0.38, eyeY=1.51, blush=(0.15, 0.085), blushX=0.65, blushY=1.33, happy_w=0.135, happy_h=0.085, closed_w=0.135, closed_h=0.065, brow=False),
    'soft':    dict(ex=0.17, ey=0.135, eyeX=0.36, eyeY=1.49, blush=(0.16, 0.095), blushX=0.62, blushY=1.31, happy_w=0.125, happy_h=0.07, closed_w=0.125, closed_h=0.055, brow=False),
    'sharp':   dict(ex=0.13, ey=0.21, eyeX=0.40, eyeY=1.52, blush=(0.12, 0.065), blushX=0.67, blushY=1.35, happy_w=0.11, happy_h=0.07, closed_w=0.11, closed_h=0.055, brow=True),
    'tiny':    dict(ex=0.125, ey=0.125, eyeX=0.34, eyeY=1.50, blush=(0.15, 0.085), blushX=0.60, blushY=1.33, happy_w=0.10, happy_h=0.065, closed_w=0.10, closed_h=0.05, brow=False),
}


def almond_outline(a, b, n=40):
    t = np.linspace(0, 2 * math.pi, n, endpoint=False)
    x = a * np.cos(t) * (1.0 + 0.18 * np.cos(t) ** 2)
    y = b * np.sin(t) * (0.85 + 0.15 * np.abs(np.sin(t)))
    return np.stack([x, y], -1)


def append_face_parts(sp, S, parts):
    Hp = S['H']
    Ecol = {'mochi': ('#2a1810', '#7a4a30'), 'lumi': ('#1b1330', '#7a5ad0'), 'bamboo': ('#24160f', '#6e4636')}[sp]
    for style, fp in FACE_PARAMS.items():
        outline = almond_outline if style == 'sharp' else ellipse_outline
        for sx, side in ((1, 'L'), (-1, 'R')):
            c0 = V(sx * fp['eyeX'], fp['eyeY'], 1.0)
            P, Fc, L = decal(Hp, c0, outline(fp['ex'], fp['ey'], 40), lift=0.004, dome=0.03, rings=6)
            tcol = sstep(0.0, -1.0, L[:, 1] / max(fp['ey'], 1e-6))
            col = mix(np.tile(hexc(Ecol[0]), (len(P), 1)), hexc(Ecol[1]), tcol * 0.95)
            rim_ = sstep(0.75, 1.0, L[:, 2]); col = mix(col, hexc(Ecol[0]) * 0.5, rim_ * 0.6)
            center = P[0].copy()
            eye_name = 'eye_%s_%s' % (style, side)
            parts.append((eye_name, P, Fc, col, 'eye', 'head', center, None))
            for nm, (dx, dy, a, b) in (('hl1', (0.38, 0.4, 0.065, 0.075)), ('hl2', (-0.42, -0.45, 0.032, 0.032))):
                q = c0 + V(dx * fp['ex'], dy * fp['ey'], 0)
                P2, F2, L2 = decal(Hp, q, ellipse_outline(a * (fp['ex'] / 0.16), b * (fp['ey'] / 0.195), 20),
                                   lift=0.008, rings=2)
                parts.append(('%s_%s_%s' % (nm, style, side), P2, F2, np.ones((len(P2), 3)), 'white', 'head', P2[0], eye_name))
            A = arc_points(Hp, c0, fp['happy_w'], fp['happy_h'], shape='cap')
            tv, tf = tube(A, 0.024, 8)
            parts.append(('happy_%s_%s' % (style, side), tv, tf, np.tile(hexc(Ecol[0]), (len(tv), 1)), 'dark', 'head', A.mean(0), None))
            A = arc_points(Hp, c0 + V(0, -0.04, 0), fp['closed_w'], fp['closed_h'], shape='cup')
            tv, tf = tube(A, 0.022, 8)
            parts.append(('closed_%s_%s' % (style, side), tv, tf, np.tile(hexc(Ecol[0]), (len(tv), 1)), 'dark', 'head', A.mean(0), None))
            bc = V(sx * fp['blushX'], fp['blushY'], 1.0)
            bw, bh = fp['blush']
            P, Fc, L = decal(Hp, bc, ellipse_outline(bw, bh, 28), lift=0.006, rings=4, up=(0, 1, 0))
            alpha = 1 - sstep(0.35, 1.0, L[:, 2])
            bcol = hexc('#ff9aa8' if sp != 'lumi' else '#ff8fb8')
            parts.append(('blush_%s_%s' % (style, side), P, Fc, np.concatenate([np.tile(bcol, (len(P), 1)), alpha[:, None]], 1), 'blush', 'head', P[0], None))
            if fp.get('brow'):
                A = arc_points(Hp, c0 + V(0, fp['ey'] + 0.06, 0), fp['ex'] * 0.95, 0.035, shape='cap')
                tv, tf = tube(A, 0.016, 6)
                parts.append(('brow_%s_%s' % (style, side), tv, tf, np.tile(hexc(Ecol[0]), (len(tv), 1)), 'dark', 'head', A.mean(0), None))
        print(sp, 'face style', style, 'ok')


def append_shared_face(sp, S, parts):
    Hp = S['H']
    if sp == 'mochi':
        nose_o = triangle_nose(0.07, 0.05); ncol = '#3a2418'; ny = 1.385
    elif sp == 'lumi':
        nose_o = triangle_nose(0.055, 0.038); ncol = '#f59ac6'; ny = 1.39
    else:
        nose_o = triangle_nose(0.055, 0.038); ncol = '#ff8fa6'; ny = 1.39
    P, Fc, L = decal(Hp, V(0, ny, 1.0), nose_o, lift=0.004, dome=0.025, rings=4)
    col = mix(np.tile(hexc(ncol), (len(P), 1)), np.ones(3), sstep(0.3, 0.0, np.hypot(L[:, 0] + 0.02, L[:, 1] - 0.02) / 0.05) * 0.35)
    parts.append(('nose', P, Fc, col, 'eye', 'head', P[0], None))
    mcol = hexc('#4a2a20' if sp != 'lumi' else '#cdbdf0')
    A = arc_points(Hp, V(0, ny - 0.085, 1.0), 0.085, 0.045, n=22, shape='w')
    tv, tf = tube(A, 0.014, 6)
    parts.append(('mouth', tv, tf, np.tile(mcol, (len(tv), 1)), 'dark', 'head', A.mean(0), None))
    mo = np.concatenate([ellipse_outline(0.07, 0.06, 24)])
    mo[:, 1] = np.where(mo[:, 1] > 0, mo[:, 1] * 0.35, mo[:, 1])
    P, Fc, L = decal(Hp, V(0, ny - 0.13, 1.0), mo, lift=0.005, rings=4)
    col = mix(np.tile(hexc('#7a2a35'), (len(P), 1)), hexc('#ff7d93'), sstep(-0.01, -0.05, L[:, 1]))
    parts.append(('mouth_open', P, Fc, col, 'eye', 'head', P[0], None))
