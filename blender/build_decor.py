import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_props import *  # helpers; importing does not build anything
from build_props import _ball, _lathe, _finish
from mathutils import Vector

"""
Cosy decor props for Memory House (fireplace, bench, record player, easel, ...).

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_decor.py -- public/models [names...]

Same conventions as build_props.py: three.js axes (y up, metres), small items centred with their base
at y = 0, wall pieces with their back at z = 0 facing +z.
"""


# ---------------------------------------------------------------- lighter primitives
# Same signatures as build_props, with leaner default resolutions so these busier props stay small on the wire.
import build_props as BP


def box(name, size, at, m, bevel=0.015, segs=2, ry=0.0, rot=None, ink=None):
    return BP.box(name, size, at, m, bevel=bevel, segs=segs, ry=ry, rot=rot, ink=ink)


def cyl(name, r, h, at, m, r2=None, verts=20, bevel=0.01, ry=0.0, rot=None, scale=None, ink=None):
    return BP.cyl(name, r, h, at, m, r2=r2, verts=verts, bevel=bevel, ry=ry, rot=rot, scale=scale, ink=ink)


def sphere(name, r, at, m, scale=None, rot=(0, 0, 0), ink=None, loc_b=None, segs=14):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=segs, ring_count=max(4, segs // 2),
                                         location=loc_b or P(*at), rotation=rot)
    return _finish(bpy.context.active_object, name, m, 0, 0, ink, scale)


def _ball(name, r, at, m, scale=(1, 1, 1), rot=(0, 0, 0), ink=None, segs=20):
    return BP._ball(name, r, at, m, scale=scale, rot=rot, ink=ink, segs=segs)


def torus(name, R, r, at, m, rot=(0, 0, 0), scale=None, ink=None, maj=32, mnr=8):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=maj,
                                     minor_segments=mnr, location=P(*at), rotation=rot)
    return _finish(bpy.context.active_object, name, m, 0, 0, ink, scale)


def tube(name, pts, r, m, ink=0, res=2):
    """build_props.tube with a choosable cross-section resolution (res 2 = 8 sides)."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = res
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.use_smooth = True
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (*P(*p), 1)
    o = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(o)
    _select(o)
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.active_object
    o.name = name
    for a in ("sharp_edge", "sharp_face"):  # let finalize decide the shading, not the curve conversion
        if a in o.data.attributes:
            o.data.attributes.remove(o.data.attributes[a])
    o.data.materials.append(m)
    o["ink"] = ink
    return o


SMOOTH = radians(48)  # low-poly parts shade smooth instead of splitting into flat facets (and extra vertices)


def finalize(thickness):
    """build_props.finalize, with a wider smoothing angle."""
    ink = mat("Ink", INK)
    ink.use_backface_culling = True
    for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
        _select(o)
        for mod in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.ops.object.shade_smooth_by_angle(angle=SMOOTH)
        t = o.get("ink", thickness) * BP.INK_SCALE
        if t <= 0:
            continue
        o.data.materials.append(ink)
        s = o.modifiers.new("ink", "SOLIDIFY")
        s.thickness = t
        s.offset = 1.0
        s.use_even_offset = False  # even offset throws spikes off folded fabric and concave outlines
        s.use_quality_normals = True
        s.use_flip_normals = True
        s.use_rim = False
        s.material_offset = len(o.data.materials) - 1


def compact():
    """Bake the ink shells, drop unused UVs and merge the parts under each parent into one mesh,
    so a prop with a hundred little pieces ships as a handful of draw calls and a small file."""
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in meshes:
        _select(o)
        for mod in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
    groups = {}
    for o in meshes:
        groups.setdefault(o.parent.name if o.parent else "", []).append(o)
    for objs in groups.values():
        if len(objs) < 2:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()


def build_all(assets):
    for name, build in assets.items():
        if BP.ONLY and name not in BP.ONLY:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        random.seed(name)
        thickness = build()
        finalize(thickness)
        compact()
        path = export(name)
        print(f"EXPORTED {name} -> {os.path.getsize(path) // 1024} KB")


# ---------------------------------------------------------------- extra helpers

def smooth(pts, n=6):
    """Catmull-Rom resample of a list of 3D points, so tubes bend smoothly."""
    ext = [pts[0]] + list(pts) + [pts[-1]]
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        for k in range(n):
            t = k / n
            out.append(tuple(0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t
                                    + (-a + 3 * b - 3 * c + d) * t ** 3) for a, b, c, d in zip(p0, p1, p2, p3)))
    out.append(tuple(pts[-1]))
    return out


def _select(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def front_prism(name, pts, z0, d, m, bevel=0.01, ink=None, segs=3):
    """Extrude a flat outline drawn in the three.js x/y plane (a wall-facing shape) from z0 forward by d."""
    me = bpy.data.meshes.new(name)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bm = bmesh.new()
    vs = [bm.verts.new(P(x, y, z0)) for x, y in pts]
    f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    top = [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=top, vec=(0, -d, 0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    _select(o)
    return _finish(o, name, m, bevel, segs, ink)


def oval(cx, cy, rx, ry, n=40, a0=0.0):
    return [(cx + rx * math.cos(a0 + 2 * math.pi * i / n), cy + ry * math.sin(a0 + 2 * math.pi * i / n)) for i in range(n)]


def flame(name, at, h, r, m, lean=0.0, tilt=0.0, ink=0):
    """Teardrop flame standing on `at` (its round bottom), tip pointing up; lean tips it sideways (about z)."""
    prof = [(0, 0)]
    for i in range(1, 12):
        t = i / 12
        prof.append((r * math.sin(math.pi * t ** 0.55), h * t))
    prof.append((0, h))
    o = _lathe(name, prof, m, steps=11)
    o.location = P(*at)
    o.rotation_euler = (tilt, lean, 0)
    o["ink"] = ink
    return o


def surface(name, f, nu, nv, m, ink=None):
    """Closed blob from f(u, v) -> three.js point; u goes round in [0, 1), v from 0 (bottom pole) to 1 (top pole)."""
    verts = [P(*f(0, 0))]
    for j in range(1, nv):
        for i in range(nu):
            verts.append(P(*f(i / nu, j / nv)))
    verts.append(P(*f(0, 1)))
    top = len(verts) - 1

    def idx(i, j):
        return 1 + (j - 1) * nu + (i % nu)

    faces = [(0, idx(i + 1, 1), idx(i, 1)) for i in range(nu)]
    for j in range(1, nv - 1):
        for i in range(nu):
            faces.append((idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1)))
    faces += [(idx(i, nv - 1), idx(i + 1, nv - 1), top) for i in range(nu)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    _select(o)
    return _finish(o, name, m, 0, 0, ink)


def beam(name, a, b, size, m, bevel=0.008, ink=None):
    """Box of cross-section size=(w, d) running from point a to point b (three.js), in the y/z or x/y plane."""
    ax, ay, az = a
    bx, by, bz = b
    L = math.dist(a, b)
    c = ((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2)
    dx, dy, dz = bx - ax, by - ay, bz - az
    # tilt of the long (y) axis: toward +x about z, and toward +z about x
    rx = math.atan2(dz, dy) if abs(dx) < 1e-9 else 0.0
    rz = math.atan2(dx, dy) if abs(dz) < 1e-9 else 0.0
    return box(name, (size[0], L, size[1]), c, m, bevel=bevel, rot=(rx, rz, 0), ink=ink)


def group(name, at, parts, rot=(0, 0, 0)):
    """Parent parts to an empty at `at` and rotate it (Blender euler)."""
    g = pivot(name, at)
    attach(g, *parts)
    g.rotation_euler = rot
    bpy.context.view_layer.update()
    return g


def objs_since(before):
    return [o for o in bpy.context.scene.objects if o.name not in before and o.parent is None]


def snapshot():
    return {o.name for o in bpy.context.scene.objects}


def sweep(name, pts, wdir, width, thick, m, nx=1, wave=None, taper=None, ink=None):
    """A soft fabric strip: a thick ribbon following `pts` (three.js), `width` across `wdir`.

    wave(t, s) pushes the strip along its normal (t along the path 0..1, s across -0.5..0.5) to fake folds;
    taper(t) scales the width.
    """
    n = len(pts)
    W = Vector(wdir).normalized()
    bm = bmesh.new()
    top, bot = [], []
    for i, p in enumerate(pts):
        T = (Vector(pts[min(i + 1, n - 1)]) - Vector(pts[max(i - 1, 0)])).normalized()
        N = T.cross(W).normalized()
        t = i / (n - 1)
        wi = width * (taper(t) if taper else 1.0)
        rt, rb = [], []
        for j in range(nx + 1):
            s = -0.5 + j / nx
            c = Vector(p) + W * (s * wi) + N * (wave(t, s) if wave else 0.0)
            rt.append(bm.verts.new(P(*(c + N * thick / 2))))
            rb.append(bm.verts.new(P(*(c - N * thick / 2))))
        top.append(rt)
        bot.append(rb)
    for i in range(n - 1):
        for j in range(nx):
            bm.faces.new((top[i][j], top[i][j + 1], top[i + 1][j + 1], top[i + 1][j]))
            bm.faces.new((bot[i][j], bot[i + 1][j], bot[i + 1][j + 1], bot[i][j + 1]))
        for j in (0, nx):
            bm.faces.new((top[i][j], top[i + 1][j], bot[i + 1][j], bot[i][j]))
    for i in (0, n - 1):
        bm.faces.new(top[i] + list(reversed(bot[i])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    _select(o)
    return _finish(o, name, m, 0, 0, ink)


def line_rope(tag, p0, p1, side, normal, rs, r, twists, mats, ink=0, n=40):
    """Two strands twisting along a straight line (a cable stitch); side/normal span the twist plane."""
    p0, p1, side, normal = Vector(p0), Vector(p1), Vector(side), Vector(normal)
    for k, m in enumerate(mats):
        pts = []
        for i in range(n + 1):
            t = i / n
            tw = twists * 2 * math.pi * t + k * math.pi
            c = p0.lerp(p1, t) + side * (rs * math.cos(tw)) + normal * (rs * 0.6 * math.sin(tw))
            pts.append(tuple(c))
        tube(f"{tag}_{k}", pts, r, m, ink=ink)


# ---------------------------------------------------------------- 1. fireplace

def fireplace():
    stone, stone_l, stone_d = mat("Stone", "#ead5ba"), mat("StoneLight", "#f8ecdc"), mat("StoneDark", "#d6bc9c")
    soot, metal = mat("Soot", "#3b2c3a"), mat("Metal", "#5b4a6b")
    w = wood()
    HW, D = 0.74, 0.34            # surround half width and depth
    OX, OY, AY = 0.4, 0.56, 0.8   # opening half width, arch spring height, arch crown
    H0, H1 = 0.08, 1.12           # hearth top, surround top

    box("hearth", (1.7, H0, 0.6), (0, H0 / 2, 0.3), stone_d, bevel=0.018)

    def arch(ox, oy, ay, n=18):
        return [(ox * math.cos(math.pi - math.pi * i / n), oy + (ay - oy) * math.sin(math.pi - math.pi * i / n))
                for i in range(n + 1)]

    pts = [(-HW, H0), (-OX, H0)] + arch(OX, OY, AY) + [(OX, H0), (HW, H0), (HW, H1), (-HW, H1)]
    front_prism("surround", pts, 0, D, stone, bevel=0.02)
    for s in (-1, 1):  # plinth blocks at the foot of each pillar
        box(f"plinth_{s}", (HW - OX + 0.03, 0.1, D + 0.03), (s * (OX + HW) / 2, H0 + 0.05, D / 2 + 0.006), stone_d,
            bevel=0.014)

    # firebox: sooty liner round the arch, back wall, ash bed
    e, t = 0.003, 0.022
    liner = ([(-OX + e, H0)] + arch(OX - e, OY, AY - e) + [(OX - e, H0), (OX - e - t, H0)]
             + list(reversed(arch(OX - e - t, OY, AY - e - t))) + [(-OX + e + t, H0)])
    front_prism("liner", liner, 0.04, D - 0.07, soot, bevel=0, ink=0)
    box("fire_back", (2 * OX, AY - H0 + 0.02, 0.04), (0, (H0 + AY) / 2, 0.04), soot, bevel=0, ink=0)
    box("ash", (2 * OX - 0.06, 0.012, D - 0.08), (0, H0 + 0.006, 0.04 + (D - 0.08) / 2), mat("Ash", "#5a4652"),
        bevel=0.004, ink=0)

    # arch stones and a keystone, plus a few proud bricks for texture
    for i, a in enumerate([radians(v) for v in (12, 36, 60, 120, 144, 168)]):
        ex, ey = OX * math.cos(a), OY + (AY - OY) * math.sin(a)
        nx, ny = math.cos(a) / OX, math.sin(a) / (AY - OY)
        k = math.hypot(nx, ny)
        nx, ny = nx / k, ny / k
        phi = math.atan2(nx, ny)
        box(f"voussoir_{i}", (0.095, 0.11, 0.022), (ex + nx * 0.05, ey + ny * 0.05, D + 0.006), stone_l,
            bevel=0.008, segs=1, rot=(0, phi, 0), ink=0.006)
    box("keystone", (0.12, 0.16, 0.03), (0, AY + 0.065, D + 0.01), stone_l, bevel=0.012, ink=0.006)
    bricks = [(-0.6, 0.3, 0.17), (-0.5, 0.47, 0.13), (-0.63, 0.66, 0.13), (-0.52, 0.86, 0.16),
              (0.59, 0.36, 0.15), (0.5, 0.6, 0.13), (0.62, 0.79, 0.14), (0.53, 0.98, 0.12),
              (-0.3, 0.99, 0.17), (0.28, 0.96, 0.15), (-0.62, 1.03, 0.12)]
    for i, (x, y, bw) in enumerate(bricks):
        box(f"brick_{i}", (bw, 0.075, 0.016), (x, y, D + 0.004), stone_l if i % 3 else stone_d, bevel=0.007,
            segs=1, ink=0.005)

    # mantel
    box("cornice", (2 * HW + 0.06, 0.05, D + 0.05), (0, H1 + 0.025, (D + 0.05) / 2), w, bevel=0.012)
    box("mantel", (1.6, 0.08, 0.45), (0, 1.21, 0.225), w, bevel=0.016)
    for s in (-1, 1):
        box(f"corbel_{s}", (0.08, 0.13, 0.06), (s * 0.64, H1 - 0.065, D + 0.03), w, bevel=0.012)

    # grate
    for i, x in enumerate((-0.2, -0.1, 0.0, 0.1, 0.2)):
        tube(f"grate_bar_{i}", smooth([(x, 0.115, 0.08), (x, 0.115, 0.26), (x, 0.17, 0.3)], 2), 0.008, metal,
             ink=0.004)
    tube("grate_rail", [(-0.25, 0.17, 0.3), (0.25, 0.17, 0.3)], 0.011, metal, ink=0.004)
    tube("grate_back", [(-0.22, 0.115, 0.08), (0.22, 0.115, 0.08)], 0.009, metal, ink=0.004)
    for s in (-1, 1):
        cyl(f"grate_leg_{s}", 0.012, 0.1, (s * 0.25, H0 + 0.05, 0.3), metal, bevel=0, ink=0.004)
        sphere(f"grate_knob_{s}", 0.022, (s * 0.25, 0.19, 0.3), brass(), ink=0.004)

    # logs with pale cut ends
    bark, end = wood_dark(), mat("WoodEnd", "#ecc596")
    logs = [((-0.05, 0.165, 0.17), 0.46, 0.043, radians(14)), ((0.06, 0.163, 0.2), 0.44, 0.041, radians(-12)),
            ((0.0, 0.235, 0.18), 0.4, 0.037, radians(-32))]
    for i, ((x, y, z), L, r, rz) in enumerate(logs):
        cyl(f"log_{i}", r, L, (x, y, z), bark, rot=(0, radians(90), rz), verts=12, bevel=0.01)
        dx, dz = math.cos(rz), -math.sin(rz)
        for s in (-1, 1):
            cyl(f"log_end_{i}_{s}", r - 0.008, 0.006, (x + s * dx * L / 2, y, z + s * dz * L / 2), end,
                rot=(0, radians(90), rz), verts=16, bevel=0, ink=0)

    # flames: an orange outer layer and a pale core, each a teardrop
    outer, mid, core = mat("Glow", "#ff7a2e"), mat("GlowFlame", "#ffa53d"), mat("GlowCore", "#ffe9a0")
    for i, (x, z, h, r, lean) in enumerate([(-0.12, 0.17, 0.3, 0.07, 0.2), (0.05, 0.16, 0.38, 0.085, -0.05),
                                             (0.19, 0.17, 0.24, 0.06, -0.3), (-0.24, 0.18, 0.19, 0.05, 0.35)]):
        flame(f"flame_{i}", (x, 0.19, z), h, r, outer, lean=lean)
    for i, (x, z, h, r, lean) in enumerate([(-0.1, 0.21, 0.22, 0.05, 0.15), (0.05, 0.2, 0.28, 0.06, -0.05),
                                             (0.18, 0.21, 0.16, 0.04, -0.25)]):
        flame(f"flame_mid_{i}", (x, 0.2, z), h, r, mid, lean=lean)
    for i, (x, z, h, r, lean) in enumerate([(-0.09, 0.25, 0.13, 0.03, 0.1), (0.05, 0.245, 0.17, 0.035, -0.05)]):
        flame(f"flame_core_{i}", (x, 0.21, z), h, r, core, lean=lean)
    ember = mat("GlowEmber", "#ff5a36")
    for i, (x, z) in enumerate([(-0.28, 0.22), (-0.15, 0.27), (0.12, 0.28), (0.27, 0.2), (0.0, 0.29), (0.3, 0.12)]):
        sphere(f"ember_{i}", 0.016, (x, H0 + 0.014, z), ember, scale=(1, 1, 0.6), ink=0, segs=8)

    # mantel decor: candles on the left, a little vase of flowers on the right; centre kept clear
    TOP = 1.25
    wax, cglow, wick = mat("Wax", "#fff6e8"), mat("GlowCandle", "#ffc44d"), mat("Wick", "#3a2a4a")
    for i, (x, z, h, r) in enumerate([(-0.69, 0.2, 0.18, 0.032), (-0.585, 0.27, 0.115, 0.03)]):
        cyl(f"holder_{i}", r + 0.024, 0.016, (x, TOP + 0.008, z), brass(), r2=r + 0.012, verts=16, bevel=0.005,
            ink=0.004)
        cyl(f"candle_{i}", r, h, (x, TOP + 0.016 + h / 2, z), wax, verts=16, bevel=0.008)
        top = TOP + 0.016 + h
        sphere(f"drip_{i}", 0.01, (x + r * 0.85, top - 0.018, z + 0.006), wax, scale=(0.8, 0.8, 2.0), ink=0)
        cyl(f"wick_{i}", 0.003, 0.016, (x, top + 0.008, z), wick, bevel=0, ink=0)
        flame(f"candle_flame_{i}", (x, top + 0.008, z), 0.058, 0.016, cglow)
    vx, vz = 0.64, 0.22
    prof = [(0, 0), (0.04, 0), (0.05, 0.008), (0.062, 0.045), (0.06, 0.09), (0.042, 0.13), (0.027, 0.155),
            (0.03, 0.172), (0.035, 0.18), (0.024, 0.182), (0, 0.176)]
    v = _lathe("vase", prof, mat("PotVase", "#9fd0f0"), steps=22)
    v.location = P(vx, TOP, vz)
    torus("vase_band", 0.061, 0.006, (vx, TOP + 0.065, vz), mat("PotBand", "#fffaf5"), ink=0)
    stem, leaf = mat("Stem", "#4f8a55"), mat("Leaf", "#6cc57c")
    petals = [mat("BloomWhite", "#fffaf5"), mat("BloomPink", "#ff9ebb"), mat("BloomWhite", "#fffaf5")]
    for i, (dx, dz, hh) in enumerate([(-0.06, 0.01, 0.17), (0.01, -0.03, 0.23), (0.06, 0.03, 0.15)]):
        tip = (vx + dx, TOP + 0.17 + hh, vz + dz)
        tube(f"stem_{i}", smooth([(vx, TOP + 0.15, vz), (vx + dx * 0.4, TOP + 0.17 + hh * 0.6, vz + dz * 0.4), tip], 4),
             0.004, stem)
        tilt = math.atan2(dx, 0.2)
        for k in range(6):  # daisy petals round a gold eye, facing up and a little outward
            a = 2 * math.pi * k / 6
            px, pz = 0.026 * math.cos(a), 0.026 * math.sin(a)
            _ball(f"petal_{i}_{k}", 1, (tip[0] + px, tip[1] + 0.004 + px * math.sin(tilt) * 0.5, tip[2] + pz),
                  petals[i], scale=(0.019, 0.011, 0.006), rot=(0, 0, -a), segs=8, ink=0)
        _ball(f"bloom_eye_{i}", 0.012, (tip[0], tip[1] + 0.009, tip[2]), mat("BloomEye", "#ffb347"),
              scale=(1, 1, 0.7), segs=10, ink=0.002)
    for i, (dx, dz, hh) in enumerate([(-0.09, -0.01, 0.12), (0.085, -0.01, 0.1)]):  # leafy sprigs
        p0, p1 = (vx, TOP + 0.16, vz), (vx + dx, TOP + 0.17 + hh, vz + dz)
        tube(f"sprig_{i}", [p0, p1], 0.0035, stem)
        for k in range(4):
            t = 0.35 + 0.2 * k
            c = tuple(a + (b - a) * t for a, b in zip(p0, p1))
            s_ = 1 if k % 2 else -1
            _ball(f"sprig_leaf_{i}_{k}", 1, (c[0] + s_ * 0.012, c[1], c[2] + 0.004), leaf, scale=(0.02, 0.009, 0.011),
                  rot=(0, s_ * 0.5, 0), segs=10, ink=0)

    # a little garland of leaves and warm lights swagging along the mantel's front edge
    gl, gl2, bulb = mat("Leaf", "#6cc57c"), mat("LeafDark", "#4fa862"), mat("GlowBulb", "#ffd27a")
    gpts = []
    for i in range(25):
        t = i / 24
        x = -0.76 + 1.52 * t
        sag = 0.07 * abs(math.sin(2 * math.pi * t))
        gpts.append((x, 1.165 - sag, 0.462))
    tube("garland_cord", gpts, 0.005, mat("Stem", "#4f8a55"), ink=0)
    for i in range(1, 24):
        x, y, z = gpts[i]
        a = i * 2.4
        _ball(f"garland_leaf_{i}", 1, (x + 0.01 * math.cos(a), y + 0.012 * math.sin(a), z + 0.008), gl if i % 2 else gl2,
              scale=(0.024, 0.012, 0.013), rot=(0, 0.6 * math.sin(a), a), segs=8, ink=0.003)
        if i % 3 == 1:
            _ball(f"garland_bulb_{i}", 0.011, (x, y - 0.018, z + 0.012), bulb, scale=(1, 1, 1.3), segs=8, ink=0)

    # fire tools on the hearth, right of the surround
    tx, tz = 0.8, 0.47
    cyl("tools_base", 0.05, 0.018, (tx, H0 + 0.009, tz), metal, bevel=0.005, ink=0.004)
    cyl("tools_pole", 0.008, 0.46, (tx, H0 + 0.24, tz), metal, verts=12, bevel=0, ink=0.003)
    torus("tools_ring", 0.022, 0.006, (tx, H0 + 0.5, tz), brass(), rot=(radians(90), 0, 0), ink=0.003, maj=18)
    tube("poker", [(tx - 0.025, H0 + 0.44, tz + 0.012), (tx - 0.035, H0 + 0.05, tz + 0.02),
                   (tx - 0.06, H0 + 0.075, tz + 0.02)], 0.006, metal, ink=0.003)
    sphere("poker_knob", 0.014, (tx - 0.025, H0 + 0.45, tz + 0.012), brass(), ink=0.003)
    tube("brush_handle", [(tx + 0.025, H0 + 0.44, tz + 0.012), (tx + 0.03, H0 + 0.12, tz + 0.02)], 0.006, metal,
         ink=0.003)
    sphere("brush_knob", 0.014, (tx + 0.025, H0 + 0.45, tz + 0.012), brass(), ink=0.003)
    cyl("brush", 0.026, 0.1, (tx + 0.03, H0 + 0.07, tz + 0.02), mat("Bristle", "#6b4a3a"), r2=0.018, bevel=0.006,
        ink=0.004)
    return 0.01


# ---------------------------------------------------------------- 2. bench

def bench():
    w, wd = wood(), wood_dark()
    acc, accl, cush = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffd0e0"), mat("Cushion", "#ffd56b")
    W, D, SEAT = 1.3, 0.45, 0.46
    for s in (-1, 1):
        x = s * (W / 2 - 0.035)
        box(f"leg_front_{s}", (0.05, 0.62, 0.05), (x, 0.31, D - 0.035), w, bevel=0.01)
        box(f"leg_back_{s}", (0.05, 0.8, 0.05), (x, 0.4, 0.035), w, bevel=0.01)
        box(f"arm_{s}", (0.07, 0.04, D + 0.02), (x, 0.64, D / 2 + 0.01), w, bevel=0.014)
        box(f"side_rail_{s}", (0.03, 0.05, D - 0.07), (x, 0.13, D / 2), wd, bevel=0.006)
    for s in (-1, 1):  # side spindles under the arms
        x = s * (W / 2 - 0.035)
        for i, z in enumerate((0.13, 0.23, 0.33)):
            cyl(f"side_spindle_{s}_{i}", 0.011, 0.24, (x, 0.51, z), w, verts=12, bevel=0.003, ink=0.006)
    box("seat_frame", (W - 0.06, 0.06, D - 0.02), (0, 0.36, D / 2), w, bevel=0.012)
    box("apron", (W - 0.1, 0.04, 0.02), (0, 0.315, D - 0.02), w, bevel=0.008)
    box("cushion", (W - 0.1, 0.07, D - 0.08), (0, SEAT - 0.035, D / 2 + 0.02), acc, bevel=0.03)
    tube("piping", [(-W / 2 + 0.065, SEAT - 0.035, D - 0.018), (W / 2 - 0.065, SEAT - 0.035, D - 0.018)], 0.008, accl,
         ink=0.004)
    # spindle backrest (top rail 0.32 above the seat)
    box("top_rail", (W - 0.02, 0.06, 0.05), (0, SEAT + 0.3, 0.035), w, bevel=0.015)
    box("back_rail", (W - 0.1, 0.035, 0.035), (0, SEAT + 0.02, 0.035), w, bevel=0.008)
    n = 11
    for i in range(n):
        x = -W / 2 + 0.12 + i * (W - 0.24) / (n - 1)
        cyl(f"spindle_{i}", 0.011, 0.26, (x, SEAT + 0.16, 0.035), w, verts=12, bevel=0.003, ink=0.006)
    # lower shelf with a wicker basket
    for i, z in enumerate((0.1, 0.2, 0.3)):
        box(f"shelf_slat_{i}", (W - 0.08, 0.022, 0.08), (0, 0.12, z + 0.02), wd, bevel=0.006)
    wick, wick_l = mat("Basket", "#b98456"), mat("Wicker", "#e3bf86")
    bx, bz, bw, bh, bd = -0.32, 0.22, 0.4, 0.12, 0.28
    box("basket", (bw, bh, bd), (bx, 0.131 + bh / 2, bz), wick, bevel=0.022)
    for i in range(3):
        y = 0.16 + i * 0.032
        hx, hz = bw / 2 + 0.004, bd / 2 + 0.004
        tube(f"basket_weave_{i}", [(bx - hx, y, bz - hz), (bx + hx, y, bz - hz), (bx + hx, y, bz + hz), (bx - hx, y, bz + hz),
                                   (bx - hx, y, bz - hz)], 0.008, wick_l, ink=0)
    for s_ in (-1, 1):
        tube(f"basket_handle_{s_}", smooth([(bx + s_ * (bw / 2), 0.22, bz - 0.05), (bx + s_ * (bw / 2 + 0.025), 0.235, bz),
                                            (bx + s_ * (bw / 2), 0.22, bz + 0.05)], 4), 0.009, wick_l, ink=0.003)
    sweep("basket_throw", smooth([(bx - 0.17, 0.252, bz), (bx - 0.06, 0.268, bz), (bx + 0.08, 0.26, bz),
                                  (bx + 0.19, 0.264, bz), (bx + 0.222, 0.2, bz)], 4), (0, 0, 1), 0.24, 0.026, accl,
          nx=6, wave=lambda t, s: 0.006 * math.sin(s * 9 + t * 7), ink=0.005)

    # throw pillows at the left end (right half of the seat stays clear)
    p1 = box("pillow_big", (0.38, 0.36, 0.13), (-0.43, SEAT + 0.17, 0.13), accl, bevel=0.06,
             rot=(radians(-14), radians(-6), radians(10)))
    sphere("pillow_big_button", 0.018, (-0.43, SEAT + 0.175, 0.205), acc, ink=0)
    box("pillow_small", (0.3, 0.29, 0.11), (-0.18, SEAT + 0.135, 0.17), cush, bevel=0.05,
        rot=(radians(-18), radians(8), radians(-12)))
    return 0.01


# ---------------------------------------------------------------- 3. record player

SLEEVE_COLORS = ["#f48fb1", "#b48cf0", "#7fd6c8", "#ffd56b", "#8ecbff", "#ff9e7a", "#9be08f", "#fffaf5", "#ffc9d6"]


def record_player():
    w, wd, accl = wood(), wood_dark(), mat("AccentLight", "#ffd0e0")
    W, H, D = 0.8, 0.62, 0.42
    for sx in (-1, 1):
        for sz in (0.07, D - 0.07):
            cyl(f"leg_{sx}_{sz}", 0.024, 0.12, (sx * (W / 2 - 0.07), 0.06, sz), wd, r2=0.016, bevel=0.004)
    box("bottom", (W, 0.03, D), (0, 0.135, D / 2), w, bevel=0.01)
    for s in (-1, 1):
        box(f"side_{s}", (0.03, 0.47, D), (s * (W / 2 - 0.015), 0.355, D / 2), w, bevel=0.01)
    box("top", (W + 0.02, 0.03, D + 0.02), (0, H - 0.015, D / 2 + 0.005), w, bevel=0.01)
    box("back", (W - 0.05, 0.45, 0.015), (0, 0.37, 0.0075), wd, bevel=0, ink=0)
    box("shelf", (W - 0.05, 0.022, D - 0.02), (0, 0.4, D / 2), w, bevel=0.006)
    for s in (-1, 1):
        x = s * 0.18
        box(f"drawer_{s}", (0.35, 0.155, 0.02), (x, 0.5, D + 0.005), accl, bevel=0.01)
        box(f"pull_{s}", (0.08, 0.016, 0.018), (x, 0.535, D + 0.024), brass(), bevel=0.006, ink=0.004)
    # vinyl sleeves standing on the lower shelf, a few leaning at the right
    sleeves = [mat(f"Sleeve{i}", c) for i, c in enumerate(SLEEVE_COLORS)]
    x = -W / 2 + 0.045
    i = 0
    while x < 0.17:
        t = 0.008 + 0.004 * (i % 3 == 0)
        h = 0.225 + 0.008 * random.random()
        box(f"sleeve_{i}", (t, h, 0.225), (x + t / 2, 0.15 + h / 2, 0.255), sleeves[(i * 4 + (i // 3)) % len(sleeves)],
            bevel=0, ink=0.003)
        x += t + 0.0025
        i += 1
    for j, a in enumerate((16, 24, 31)):
        a = radians(a)
        x0 = x + 0.004 + j * 0.022
        box(f"lean_{j}", (0.009, 0.225, 0.225),
            (x0 + 0.1125 * math.sin(a), 0.15 + 0.1125 * math.cos(a) + 0.0045 * math.sin(a), 0.255),
            sleeves[(j * 5 + 2) % len(sleeves)], bevel=0.002, rot=(0, a, 0), ink=0.003)
    # turntable on the left half of the top
    TOP = H
    tx, tz = -0.16, 0.21
    for sx in (-1, 1):
        for sz in (-1, 1):
            cyl(f"tt_foot_{sx}{sz}", 0.018, 0.012, (tx + sx * 0.18, TOP + 0.006, tz + sz * 0.13), mat("Rubber", "#3a2a4a"),
                bevel=0.003, ink=0)
    box("tt_plinth", (0.44, 0.06, 0.34), (tx, TOP + 0.042, tz), wd, bevel=0.012)
    box("tt_plate", (0.42, 0.006, 0.32), (tx, TOP + 0.073, tz), mat("TurntablePlate", "#fff3e6"), bevel=0.003, ink=0)
    px, pz = tx - 0.04, tz + 0.005
    cyl("platter", 0.15, 0.014, (px, TOP + 0.083, pz), mat("Metal", "#c9c9d6"), verts=48, bevel=0.004)
    cyl("record", 0.142, 0.006, (px, TOP + 0.093, pz), mat("Vinyl", "#2e2638"), verts=48, bevel=0.002, ink=0.003)
    groove = mat("VinylGroove", "#4d4160")
    for k, R in enumerate((0.07, 0.1, 0.125)):
        torus(f"groove_{k}", R, 0.0016, (px, TOP + 0.0965, pz), groove, ink=0)
    cyl("label", 0.048, 0.003, (px, TOP + 0.0975, pz), mat("Accent", "#f4a6b8"), verts=32, bevel=0, ink=0)
    cyl("label_dot", 0.02, 0.0034, (px, TOP + 0.0977, pz), mat("LabelCream", "#fffaf5"), verts=24, bevel=0, ink=0)
    cyl("spindle", 0.005, 0.02, (px, TOP + 0.1, pz), mat("Metal", "#c9c9d6"), verts=12, bevel=0, ink=0)
    ax, az = tx + 0.16, tz - 0.11
    cyl("arm_base", 0.028, 0.03, (ax, TOP + 0.09, az), brass(), bevel=0.006, ink=0.004)
    cyl("arm_post", 0.01, 0.03, (ax, TOP + 0.115, az), brass(), verts=12, bevel=0, ink=0.003)
    tube("tonearm", smooth([(ax, TOP + 0.128, az - 0.04), (ax, TOP + 0.128, az + 0.02), (ax - 0.01, TOP + 0.122, az + 0.15),
                            (ax - 0.05, TOP + 0.112, az + 0.24)], 5), 0.0055, brass(), ink=0.003)
    cyl("counterweight", 0.016, 0.03, (ax, TOP + 0.128, az - 0.05), mat("Metal", "#c9c9d6"), rot=(radians(90), 0, 0),
        bevel=0.004, ink=0.003)
    box("headshell", (0.028, 0.012, 0.045), (ax - 0.055, TOP + 0.108, az + 0.255), mat("Metal", "#c9c9d6"),
        bevel=0.003, ry=radians(20), ink=0.003)
    cyl("arm_rest", 0.006, 0.03, (ax + 0.035, TOP + 0.087, az + 0.13), brass(), verts=10, bevel=0, ink=0.003)
    for k, x in enumerate((tx - 0.17, tx - 0.12)):
        cyl(f"knob_{k}", 0.014, 0.014, (x, TOP + 0.035, tz + 0.172), brass(), rot=(radians(90), 0, 0), bevel=0.003,
            ink=0.003)
    sphere("power_light", 0.006, (tx + 0.17, TOP + 0.04, tz + 0.171), mat("GlowLed", "#ff6b8b"), ink=0)
    return 0.009


# ---------------------------------------------------------------- 4. easel

def easel():
    w, wd = wood(), wood_dark()
    ZF, ZR, TILT = 0.24, -0.27, radians(11)
    before = snapshot()
    # front A-frame, built upright in the plane z = ZF, then tipped back about its feet
    for s in (-1, 1):
        beam(f"leg_{s}", (s * 0.28, 0.0, ZF), (s * 0.05, 1.5, ZF), (0.042, 0.034), w, bevel=0.008)
    beam("mast", (0, 0.3, ZF), (0, 1.6, ZF), (0.04, 0.034), w, bevel=0.008)
    sphere("mast_knob", 0.026, (0, 1.61, ZF), w)
    box("crossbar", (0.52, 0.04, 0.03), (0, 0.32, ZF), w, bevel=0.008)
    LEDGE = 0.7
    box("ledge", (0.74, 0.025, 0.1), (0, LEDGE, ZF + 0.05), w, bevel=0.008)
    box("ledge_lip", (0.74, 0.035, 0.016), (0, LEDGE + 0.02, ZF + 0.1), w, bevel=0.006)
    for s in (-1, 1):
        box(f"ledge_bracket_{s}", (0.03, 0.06, 0.08), (s * 0.23, LEDGE - 0.035, ZF + 0.04), wd, bevel=0.006)
    cw, ch, ct = 0.6, 0.5, 0.026
    cz = ZF + 0.017 + ct / 2 + 0.004
    cy0 = LEDGE + 0.0125
    box("canvas", (cw, ch, ct), (0, cy0 + ch / 2, cz), mat("Canvas", "#fffaf0"), bevel=0.004)
    box("clamp", (0.1, 0.04, 0.07), (0, cy0 + ch + 0.018, ZF + 0.03), wd, bevel=0.008)
    cyl("clamp_knob", 0.018, 0.03, (0, cy0 + ch + 0.018, ZF - 0.025), brass(), rot=(radians(90), 0, 0), bevel=0.004,
        ink=0.004)
    # the painting: sky, sun, clouds, two hills and a scatter of flowers (flat layers on the canvas face)
    zf = cz + ct / 2
    mx, my = 0.025, 0.025
    x0, x1, y0, y1 = -cw / 2 + mx, cw / 2 - mx, cy0 + my, cy0 + ch - my
    L = [0.0005]

    def layer(name, pts, color):
        front_prism(name, pts, zf + L[0], 0.0015, mat(name, color), bevel=0, ink=0)
        L[0] += 0.0012

    layer("PaintSky", [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], "#bfe3ff")
    layer("PaintSun", oval(0.14, y1 - 0.11, 0.055, 0.055, 28), "#ffd56b")
    for dx, dy, r in [(-0.17, 0.0, 0.035), (-0.13, 0.015, 0.045), (-0.085, 0.0, 0.035)]:
        layer("PaintCloud", oval(dx, y1 - 0.09 + dy, r, r * 0.8, 20), "#fffaf5")
    far = [(x0, y0)] + [(x0 + (x1 - x0) * i / 24, y0 + 0.2 + 0.05 * math.sin(i / 24 * math.pi * 1.6 + 0.4))
                        for i in range(25)] + [(x1, y0)]
    layer("PaintHillFar", far, "#a8dba0")
    near = [(x0, y0)] + [(x0 + (x1 - x0) * i / 24, y0 + 0.11 + 0.05 * math.sin(i / 24 * math.pi * 1.3 + 2.2))
                         for i in range(25)] + [(x1, y0)]
    layer("PaintHill", near, "#6cc57c")
    path = [(0.05, y0), (0.11, y0), (0.04, y0 + 0.1), (0.0, y0 + 0.15), (0.015, y0 + 0.1)]
    layer("PaintPath", path, "#ffe6b8")
    for i, (fx, fy) in enumerate([(-0.22, 0.05), (-0.16, 0.08), (-0.1, 0.04), (0.17, 0.06), (0.22, 0.03), (-0.04, 0.025),
                                  (0.2, 0.1)]):
        layer("PaintFlower" if i % 2 else "PaintFlowerWhite", oval(fx, y0 + fy, 0.011, 0.011, 12),
              "#ff9ebb" if i % 2 else "#fffaf5")
    # a jar of brushes at the right end of the ledge
    jx, jz = 0.325, ZF + 0.05
    _lathe("jar", [(0, 0), (0.03, 0), (0.034, 0.008), (0.034, 0.075), (0.037, 0.08), (0.03, 0.08), (0, 0.07)],
           mat("PotJar", "#8ecbff"), steps=24).location = P(jx, LEDGE + 0.0125, jz)
    for i, (dx, dz, a, c) in enumerate([(-0.01, 0.0, -0.18, "#ff9ebb"), (0.008, 0.006, 0.12, "#ffd56b"),
                                        (0.0, -0.01, 0.02, "#b48cf0")]):
        h = 0.2 - 0.02 * i
        x0, y0 = jx + dx, LEDGE + 0.03
        cyl(f"brush_{i}", 0.0055, h, (x0 + math.sin(a) * h / 2, y0 + math.cos(a) * h / 2, jz + dz), w,
            rot=(0, a, 0), verts=10, bevel=0, ink=0.003)
        tx, ty = x0 + math.sin(a) * (h + 0.012), y0 + math.cos(a) * (h + 0.012)
        cyl(f"brush_ferrule_{i}", 0.007, 0.016, (x0 + math.sin(a) * (h - 0.004), y0 + math.cos(a) * (h - 0.004), jz + dz),
            mat("Metal", "#c9c9d6"), rot=(0, a, 0), verts=10, bevel=0, ink=0.003)
        cyl(f"brush_tip_{i}", 0.008, 0.026, (tx + math.sin(a) * 0.006, ty + math.cos(a) * 0.006, jz + dz),
            mat(f"PaintTip{i}", c), r2=0.002, rot=(0, a, 0), verts=10, bevel=0, ink=0.003)
    # a paint rag in the room colour slung over the left end of the ledge
    rag = smooth([(0, LEDGE + 0.014, ZF + 0.02), (0, LEDGE + 0.03, ZF + 0.075), (0, LEDGE + 0.045, ZF + 0.108),
                  (0, LEDGE + 0.0, ZF + 0.122), (0, LEDGE - 0.1, ZF + 0.12)], 4)
    sweep("rag", [(x - 0.29, y, z) for x, y, z in rag], (1, 0, 0), 0.11, 0.01, mat("Accent", "#f4a6b8"), nx=6,
          wave=lambda t, s: 0.006 * math.sin(s * 18 + t * 4) * t, ink=0.004)
    # palette hanging from a peg on the left leg
    py = 0.43
    lx = -0.28 + 0.23 * py / 1.5
    cyl("peg", 0.008, 0.06, (lx, py + 0.11, ZF + 0.035), wd, rot=(radians(90), 0, 0), verts=10, bevel=0, ink=0.003)
    pal = [(x, y) for x, y in oval(lx, py, 0.13, 0.095, 36)]
    front_prism("palette", pal, ZF + 0.03, 0.012, mat("WoodLight", "#e8b98a"), bevel=0.004, ink=0.005)
    cyl("palette_hole", 0.017, 0.014, (lx + 0.0, py + 0.05, ZF + 0.037), mat("PaletteHole", "#5a4652"),
        rot=(radians(90), 0, 0), bevel=0, ink=0)
    for i, (dx, dy, c) in enumerate([(-0.07, 0.02, "#ff9ebb"), (-0.075, -0.035, "#ffd56b"), (-0.02, -0.06, "#8ecbff"),
                                     (0.045, -0.05, "#9be08f"), (0.08, 0.0, "#b48cf0"), (0.06, 0.045, "#fffaf5")]):
        sphere(f"dab_{i}", 0.017, (lx + dx, py + dy, ZF + 0.043), mat(f"PaintDab{i}", c), scale=(1, 0.35, 0.85), ink=0.003)
    front = objs_since(before)
    group("front_frame", (0, 0, ZF), front, rot=(-TILT, 0, 0))

    # rear leg from the top of the mast down to the floor behind
    ty = 1.45 * math.cos(TILT)
    tzz = ZF - 1.45 * math.sin(TILT) - 0.035
    beam("rear_leg", (0, 0.0, ZR), (0, ty, tzz), (0.04, 0.032), w, bevel=0.008)
    cyl("hinge", 0.014, 0.05, (0, ty, tzz + 0.02), brass(), rot=(0, radians(90), 0), verts=12, bevel=0, ink=0.004)
    sy = 0.42
    zf_at = ZF - sy * math.tan(TILT)
    zr_at = ZR + (tzz - ZR) * sy / ty
    box("strut", (0.024, 0.024, zf_at - zr_at - 0.03), (0, sy, (zf_at + zr_at) / 2 - 0.01), wd, bevel=0.005)
    return 0.009


# ---------------------------------------------------------------- 5. coat rack

def coat_rack():
    w, wd = wood(), wood_dark()
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffd0e0")
    base = [(0, 0), (0.2, 0), (0.22, 0.012), (0.218, 0.03), (0.19, 0.045), (0.12, 0.062), (0.07, 0.08), (0.045, 0.11),
            (0.038, 0.14), (0, 0.14)]
    _lathe("base", base, w, steps=28)
    cyl("pole", 0.026, 1.56, (0, 0.13 + 0.78, 0), w, verts=20, bevel=0)
    for i, y in enumerate((0.16, 1.43, 1.6)):
        cyl(f"collar_{i}", 0.036, 0.03, (0, y, 0), wd, verts=14, bevel=0.008)
    cyl("finial_neck", 0.02, 0.05, (0, 1.69, 0), wd, r2=0.03, verts=16, bevel=0.004)
    sphere("finial", 0.042, (0, 1.735, 0), w)

    def hook_pts(a, y0, reach, rise, n=10):
        pts = []
        for i in range(n + 1):
            t = i / n
            r = 0.02 + reach * math.sin(t * math.pi / 2) ** 0.8
            y = y0 - 0.025 * math.sin(t * math.pi) + rise * t ** 2.2
            pts.append((r * math.sin(a), y, r * math.cos(a)))
        return pts

    A_TOTE, A_SCARF, A_COAT, A_FREE = radians(42), radians(-48), radians(196), radians(118)
    hooks = {}
    for i, a in enumerate((A_TOTE, A_SCARF, A_COAT, A_FREE)):
        p = hook_pts(a, 1.47, 0.15, 0.1)
        tube(f"hook_{i}", p, 0.011, brass(), ink=0.005)
        sphere(f"hook_tip_{i}", 0.019, p[-1], brass(), ink=0.005, segs=10)
        hooks[a] = p
    for i, a in enumerate(radians(a) for a in (0, 90, 180, 270)):
        p = hook_pts(a, 1.615, 0.075, 0.035, 6)
        tube(f"peg_{i}", p, 0.009, wd, ink=0.004)
        sphere(f"peg_tip_{i}", 0.016, p[-1], wd, ink=0.004, segs=10)

    # straw sun hat perched jauntily on the top of the pole
    before = snapshot()
    straw, straw_d = mat("Straw", "#f0d9a0"), mat("StrawDark", "#dcbc7c")
    cyl("hat_brim", 0.19, 0.012, (0, 0.0, 0), straw, verts=36, bevel=0.005)
    torus("hat_brim_edge", 0.188, 0.008, (0, 0.0, 0), straw_d, ink=0)
    torus("hat_weave", 0.14, 0.003, (0, 0.007, 0), straw_d, ink=0, mnr=6)
    cyl("hat_crown", 0.09, 0.1, (0, 0.052, 0), straw, r2=0.08, verts=28, bevel=0.032)
    cyl("hat_band", 0.0905, 0.028, (0, 0.022, 0), acc, r2=0.088, verts=28, bevel=0.004, ink=0.004)
    for s_ in (-1, 1):
        _ball(f"hat_bow_{s_}", 1, (0.025 * s_, 0.026, 0.088), acc, scale=(0.026, 0.01, 0.016),
              rot=(0, -s_ * 0.3, 0), segs=16, ink=0.003)
    sphere("hat_bow_knot", 0.011, (0, 0.026, 0.094), acc, ink=0.003)
    tube("hat_ribbon_tail", [(0.004, 0.02, 0.095), (0.02, -0.02, 0.12), (0.03, -0.06, 0.15)], 0.006, acc, ink=0.003)
    hat = group("hat", (0, 0, 0), objs_since(before))
    hat.location = P(0, 1.705, 0)
    hat.rotation_euler = (radians(12), radians(-8), radians(-25))

    # chunky striped knit scarf draped over the front-left hook, fringe at both ends
    before = snapshot()
    SZ = 2.7
    zc = 0.115
    path = smooth([(-0.08, 0.86, zc), (-0.072, 1.1, zc), (-0.062, 1.34, zc), (-0.04, 1.44, zc), (-0.01, 1.475, zc),
                   (0.02, 1.468, zc), (0.045, 1.42, zc), (0.062, 1.28, zc), (0.07, 1.12, zc), (0.078, 1.0, zc)], 5)
    seg = 5
    k = 0
    for i in range(0, len(path) - 1, seg):
        part = [(x, y, z / SZ) for x, y, z in path[i:i + seg + 1]]
        o = tube(f"scarf_{k}", part, 0.026, accl if k % 2 else acc, ink=0.0035)
        o.scale = (1, SZ, 1)
        _select(o)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        k += 1
    for end, (x, y) in enumerate([(-0.08, 0.86), (0.078, 1.0)]):
        for j in range(5):
            dz = -0.052 + j * 0.026
            tube(f"fringe_{end}_{j}", [(x, y + 0.01, zc + dz), (x + 0.003 * (j - 2.5), y - 0.065, zc + dz)], 0.006,
                 acc, ink=0.002)
    group("scarf_turn", (0, 0, 0), objs_since(before), rot=(0, 0, A_SCARF))

    # canvas tote with a little heart and a baguette, hung by its handles on the front-right hook
    before = snapshot()
    canvas = mat("Canvas", "#f3e6cc")
    bz, btop = 0.14, 1.2
    box("tote", (0.32, 0.34, 0.07), (0, btop - 0.17, bz), canvas, bevel=0.02)
    box("tote_hem", (0.324, 0.032, 0.074), (0, btop - 0.022, bz), mat("CanvasHem", "#e6d4b2"), bevel=0.008, ink=0)
    heart = [(x, -z + btop - 0.18) for x, z in heart_outline(0.11)]
    front_prism("tote_heart", heart, bz + 0.034, 0.004, acc, bevel=0, ink=0)
    strap = mat("Leather", "#a8784a")
    for s_, zz in ((1, bz + 0.03), (-1, bz - 0.03)):
        tube(f"tote_handle_{s_}", smooth([(-0.09, btop - 0.03, zz), (-0.07, 1.33, zz), (-0.012, 1.455, 0.145 + 0.01 * s_),
                                          (0.012, 1.455, 0.145 + 0.01 * s_), (0.07, 1.33, zz), (0.09, btop - 0.03, zz)], 5),
             0.009, strap, ink=0.003)
    bread = mat("Bread", "#e8b06a")
    cyl("baguette", 0.027, 0.28, (0.07, btop + 0.04, bz - 0.005), bread, rot=(0, radians(16), 0), verts=16, bevel=0.012,
        ink=0.004)
    for j in range(3):
        box(f"baguette_cut_{j}", (0.032, 0.004, 0.006), (0.052 + j * 0.017, btop - 0.02 + j * 0.06, bz + 0.019),
            mat("BreadCut", "#f6dcae"), bevel=0, rot=(radians(90), radians(-62), 0), ink=0)
    for j, (dx, dz) in enumerate([(-0.08, 0.0), (-0.05, -0.012)]):
        tube(f"tote_leaf_stem_{j}", [(dx, btop - 0.05, bz + dz), (dx - 0.01, btop + 0.08 + 0.03 * j, bz + dz)], 0.004,
             mat("Stem", "#4f8a55"))
        sphere(f"tote_leaf_{j}", 1, None, mat("Leaf", "#6cc57c"), scale=(0.03, 0.01, 0.055), rot=(0, -0.3 + 0.5 * j, 0),
               loc_b=P(dx - 0.012, btop + 0.1 + 0.03 * j, bz + dz), ink=0.003, segs=10)
    group("tote_turn", (0, 0, 0), objs_since(before), rot=(0, 0, A_TOTE))

    # mustard raincoat hanging at the back, so the rack reads full from every side
    before = snapshot()
    coat, coat_d = mat("Coat", "#f2c14e"), mat("CoatDark", "#d9a536")
    cz0, cd = 0.085, 0.1
    outline = ([(-0.2, 0.76), (-0.215, 1.28), (-0.17, 1.39), (-0.075, 1.43)]
               + [(0.075 * math.cos(t), 1.43 + 0.13 * math.sin(t)) for t in [math.pi - math.pi * i / 10 for i in range(11)]]
               + [(0.075, 1.43), (0.17, 1.39), (0.215, 1.28), (0.2, 0.76), (0.0, 0.74)])
    front_prism("coat", outline, cz0, cd, coat, bevel=0.035, segs=2)
    for s_ in (-1, 1):
        beam(f"sleeve_{s_}", (s_ * 0.225, 0.98, cz0 + cd / 2), (s_ * 0.205, 1.34, cz0 + cd / 2), (0.08, 0.1), coat,
             bevel=0.03)
        box(f"cuff_{s_}", (0.085, 0.04, 0.105), (s_ * 0.226, 0.995, cz0 + cd / 2), coat_d, bevel=0.015,
            rot=(0, s_ * math.atan2(0.02, 0.36), 0))
        box(f"pocket_{s_}", (0.1, 0.022, 0.02), (s_ * 0.1, 0.96, cz0 + cd + 0.004), coat_d, bevel=0.008, ink=0.004)
    for j in range(4):
        cyl(f"coat_button_{j}", 0.013, 0.012, (0.0, 1.27 - j * 0.13, cz0 + cd + 0.006), wd, rot=(radians(90), 0, 0),
            verts=10, bevel=0, ink=0)
    box("coat_loop", (0.02, 0.06, 0.012), (0, 1.47, cz0 + 0.01), coat_d, bevel=0.004, ink=0.003)
    group("coat_turn", (0, 0, 0), objs_since(before), rot=(0, 0, A_COAT))

    # a closed umbrella leaning on the base
    before = snapshot()
    um, um_d = mat("Umbrella", "#8ecbff"), mat("UmbrellaDark", "#6fb0ea")
    _lathe("umbrella_canopy", [(0, 0.06), (0.012, 0.066), (0.04, 0.15), (0.047, 0.21), (0.036, 0.36), (0.013, 0.48),
                               (0, 0.486)], um, steps=8)
    cyl("umbrella_tie", 0.046, 0.024, (0, 0.26, 0), um_d, verts=8, bevel=0.004, ink=0.003)
    cyl("umbrella_tip", 0.006, 0.08, (0, 0.04, 0), mat("Metal", "#c9c9d6"), verts=8, bevel=0, ink=0.003)
    cyl("umbrella_shaft", 0.007, 0.16, (0, 0.55, 0), mat("Metal", "#c9c9d6"), verts=8, bevel=0, ink=0.003)
    tube("umbrella_handle", smooth([(0, 0.62, 0), (0, 0.67, 0), (0.0, 0.7, 0.025), (0, 0.68, 0.05), (0, 0.655, 0.05)], 4),
         0.013, wd, ink=0.004)
    ug = group("umbrella", (0, 0, 0), objs_since(before))
    ua = radians(128)
    ug.location = P(0.26 * math.sin(ua), 0.0, 0.26 * math.cos(ua))
    ug.rotation_euler = (-math.atan2(0.2, 0.66), 0, ua)  # top leans in toward the pole
    return 0.009


# ---------------------------------------------------------------- 6. blanket ladder

def blanket_ladder():
    w = wood()
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffd0e0")
    knit, knit_rib = mat("Knit", "#f6ecd9"), mat("KnitRib", "#e6d5b5")
    H, ZB, ZT, HW = 1.6, 0.29, 0.02, 0.2

    def zat(y):
        return ZB + (ZT - ZB) * y / H

    for s_ in (-1, 1):
        beam(f"rail_{s_}", (s_ * HW, 0.0, ZB), (s_ * HW, H, ZT), (0.046, 0.036), w, bevel=0.012)
        sphere(f"rail_cap_{s_}", 0.026, (s_ * HW, H + 0.005, ZT), w, scale=(1, 0.9, 0.9))
        cyl(f"foot_{s_}", 0.022, 0.012, (s_ * HW, 0.006, ZB), mat("Rubber", "#5b4a6b"), bevel=0.003, ink=0)
    rungs = [0.3, 0.65, 1.0, 1.35]
    for i, y in enumerate(rungs):
        cyl(f"rung_{i}", 0.017, 2 * HW, (0, y, zat(y)), w, rot=(0, radians(90), 0), verts=16, bevel=0.004)

    T = 0.024
    R = 0.017 + T / 2 + 0.002

    def drape_path(y, front, back):
        z = zat(y)
        pts = [(y - front, z + R + 0.012), (y - front * 0.5, z + R + 0.004), (y - 0.03, z + R)]
        pts += [(y + R * math.sin(f), z + R * math.cos(f)) for f in [math.pi * k / 8 for k in range(9)]]
        pts += [(y - 0.03, z - R), (y - back * 0.5, z - R - 0.004), (y - back, z - R - 0.004)]
        return smooth([(0.0, yy, zz) for yy, zz in pts], 2), z

    def drape(tag, y, front, back, m, width, amp, x0=0.0, segs=None, dt=0.0):
        """Blanket folded over a rung; folds (amp) grow toward the hanging ends."""
        path, z = drape_path(y, front, back)
        n = len(path)
        top = min(range(n), key=lambda i: -path[i][1])
        ts = [abs(i - top) / max(top, n - 1 - top) for i in range(n)]
        lo, hi = segs or (0, n)
        sub = [(x0, yy, zz) for _, yy, zz in path[lo:hi]]
        k = len(sub) - 1

        def wave(t, s):
            g = ts[lo + round(t * k)]
            x = x0 + s * width
            return amp * g ** 1.3 * math.sin(x * 38 + 0.7)

        sweep(tag, sub, (1, 0, 0), width, T + dt, m, nx=max(2, int(width / 0.03)), wave=wave)
        return path, z

    # Accent plaid throw over the top rung, tasselled at both ends
    W1 = 0.34
    path, z = drape("throw", 1.35, 0.26, 0.5, acc, W1, 0.009)
    for i, x in enumerate((-0.085, 0.085)):
        drape(f"plaid_v_{i}", 1.35, 0.26, 0.5, accl, 0.032, 0.009, x0=x, dt=0.003)
    n = len(path)
    for i, (lo, hi) in enumerate([(3, 6), (n - 6, n - 3)]):
        drape(f"plaid_h_{i}", 1.35, 0.26, 0.5, accl, W1 + 0.002, 0.009, segs=(lo, hi), dt=0.002)
    for side, (yy, zz) in enumerate([(1.35 - 0.26, z + R + 0.012), (1.35 - 0.5, z - R - 0.004)]):
        for i in range(8):
            x = -0.15 + i * 0.3 / 7
            dz = 0.009 * math.sin(x * 38 + 0.7)
            cyl(f"tassel_{side}_{i}", 0.006, 0.045, (x, yy - 0.025, zz + dz), acc, verts=8, bevel=0, ink=0.002)
            sphere(f"tassel_knot_{side}_{i}", 0.01, (x, yy - 0.004, zz + dz), acc, ink=0, segs=8)

    # chunky cream knit blanket over the second rung, with cable stitches down the front
    W2 = 0.335
    path, z = drape("knit", 0.65, 0.32, 0.52, knit, W2, 0.004)
    zf = z + R + T / 2 + 0.004
    for i, x in enumerate((-0.1, 0.0, 0.1)):
        line_rope(f"cable_{i}", (x, 0.65 - 0.02, zf + 0.002), (x, 0.65 - 0.3, zf + 0.008), (1, 0, 0), (0, 0, 1), 0.009,
                  0.0085, 3.5, [knit, knit_rib])
    for i in range(3):  # ribbed hem on both ends
        y = 0.65 - 0.3 + 0.012 + i * 0.016
        tube(f"rib_f_{i}", [(-W2 / 2 + 0.008, y, zf + 0.007), (W2 / 2 - 0.008, y, zf + 0.007)], 0.005, knit_rib, ink=0)
        yb = 0.65 - 0.52 + 0.014 + i * 0.016
        tube(f"rib_b_{i}", [(-W2 / 2 + 0.008, yb, z - R - T / 2 - 0.012), (W2 / 2 - 0.008, yb, z - R - T / 2 - 0.012)],
             0.005, knit_rib, ink=0)
    return 0.009


# ---------------------------------------------------------------- 7. bean bag

def _bean_shape(u, v):
    th = 2 * math.pi * u
    ph = math.pi * v
    sy = -math.cos(ph)
    sr = math.sin(ph)
    dx, dz = math.cos(th), math.sin(th)
    R = 0.415
    # bottom is wide and flat, the top rounds over
    if sy < 0:
        rr = R * (sr ** 0.45) * (1 + 0.04 * sy)
        y = 0.24 + 0.24 * sy * (1 - 0.35 * sy * sy) / 0.65
        y = max(y, 0.0)
    else:
        rr = R * sr ** 0.8
        y = 0.24 + 0.2 * sy
    x, z = rr * dx, rr * dz
    back = max(0.0, -dz) ** 1.4
    up = max(0.0, sy)
    y += 0.17 * back * up ** 0.7
    z -= 0.05 * back * up
    dent = math.exp(-((x * 1.0) ** 2 + (z - 0.07) ** 2) / 0.05)
    y -= 0.13 * dent * up ** 1.2
    # a soft front lip where the seat slumps forward
    front = max(0.0, dz) ** 2
    z += 0.03 * front * max(0.0, 1 - abs(sy - 0.2) * 2.5)
    return (x, max(y, 0.0), z)


def bean_bag():
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffd0e0")
    surface("bean", _bean_shape, 56, 30, acc)
    centre = (0, 0.26, 0)

    def on_surface(u, v, out=0.006):
        x, y, z = _bean_shape(u, v)
        dx, dy, dz = x - centre[0], y - centre[1], z - centre[2]
        L = math.sqrt(dx * dx + dy * dy + dz * dz) or 1
        return (x + dx / L * out, y + dy / L * out, z + dz / L * out)

    for k in range(6):
        u = (k + 0.5) / 6
        pts = [on_surface(u, v / 50, 0.003) for v in range(9, 44)]
        tube(f"seam_{k}", pts, 0.0045, accl, ink=0)
    ring = [on_surface(i / 56, 0.87, 0.003) for i in range(57)]
    tube("seam_top", ring, 0.0045, accl, ink=0)
    bx, by, bz = on_surface(0.75, 0.7, 0.0)
    tube("handle", smooth([(bx - 0.06, by, bz + 0.01), (bx - 0.03, by + 0.02, bz - 0.04), (bx + 0.03, by + 0.02, bz - 0.04),
                           (bx + 0.06, by, bz + 0.01)], 5), 0.011, accl, ink=0.004)
    u = 0.25 + 0.5 / 6
    tx, ty, tz = on_surface(u, 0.3, 0.004)
    box("tag", (0.05, 0.035, 0.008), (tx, ty, tz), mat("Tag", "#fffaf5"), bevel=0.003, ry=-2 * math.pi * u + math.pi / 2,
        ink=0.003)
    return 0.012


# ---------------------------------------------------------------- 8. pouf

def pouf():
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffd0e0")
    cyl("core", 0.25, 0.3, (0, 0.17, 0), acc, verts=32, bevel=0.03, ink=0)
    rows = 3
    for i in range(rows):  # chunky knit rows: two yarns twisting round each other
        y = 0.057 + i * 0.105
        R = 0.236 + 0.012 * math.sin(math.pi * (0.25 + 0.5 * i / (rows - 1)))
        for k, m in enumerate((acc, accl)):
            pts = []
            n = 88
            for j in range(n + 1):
                a = 2 * math.pi * j / n
                tw = 11 * a + k * math.pi
                rr = R + 0.026 * math.cos(tw)
                pts.append((rr * math.cos(a), y + 0.026 * math.sin(tw), rr * math.sin(a)))
            tube(f"row_{i}_{k}", pts, 0.03, m, ink=0.0032, res=3)
    # knitted top: a soft dome with a spiral of yarn and a button
    DY, DH, DR = 0.298, 0.052, 0.262
    _ball("top", DR, (0, DY, 0), accl, scale=(1, 1, DH / DR), segs=28, ink=0.004)
    pts = []
    for i in range(57):
        t = i / 56
        r = 0.04 + 0.17 * t
        a = 3 * 2 * math.pi * t
        pts.append((r * math.cos(a), DY + DH * math.sqrt(max(0, 1 - (r / DR) ** 2)) + 0.004, r * math.sin(a)))
    tube("top_spiral", pts, 0.01, acc, ink=0.003)
    _ball("top_button", 0.034, (0, DY + DH, 0), acc, scale=(1, 1, 0.36), segs=16, ink=0.003)
    return 0.009


# ---------------------------------------------------------------- 9. mochi bed

def mochi_bed():
    wick, wick_d = mat("Wicker", "#d9b27c"), mat("WickerDark", "#c49460")
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffd0e0")
    prof = [(0, 0), (0.26, 0), (0.285, 0.008), (0.305, 0.04), (0.318, 0.09), (0.322, 0.15), (0.3, 0.155),
            (0.288, 0.1), (0.27, 0.06), (0.24, 0.045), (0, 0.045)]
    _lathe("basket", prof, wick, steps=48)
    for i, (y, R) in enumerate([(0.035, 0.3), (0.075, 0.314), (0.115, 0.321)]):
        torus(f"weave_{i}", R, 0.007, (0, y, 0), wick_d, ink=0)
    # braided rim: two strands twisting round the top edge
    RR, YR, rs = 0.315, 0.16, 0.022
    for k in range(2):
        pts = []
        n = 136
        for i in range(n + 1):
            a = 2 * math.pi * i / n
            tw = 21 * a + k * math.pi
            r = RR + rs * math.cos(tw)
            pts.append((r * math.cos(a), YR + rs * math.sin(tw), r * math.sin(a)))
        tube(f"rim_{k}", pts, 0.024, wick if k == 0 else wick_d, ink=0.003, res=3)
    # plush cushion: a bolster ring and a soft pad
    torus("bolster", 0.205, 0.062, (0, 0.1, 0), acc, scale=(1, 1, 0.8), ink=None)
    _ball("pad", 0.215, (0, 0.06, 0), accl, scale=(1, 1, 0.2), segs=28)
    # a tiny blanket corner folded over the rim at the back right
    bl, dot = mat("Blanket", "#fff3e6"), mat("BlanketDot", "#ffd56b")
    a0 = radians(-55)
    ca, sa = math.cos(a0), math.sin(a0)
    prof = smooth([(0.1, 0.112), (0.17, 0.152), (0.23, 0.165), (0.285, 0.2), (0.318, 0.214), (0.352, 0.2), (0.37, 0.15),
                   (0.372, 0.105)], 4)
    path = [(u * ca, y, u * sa) for u, y in prof]
    sweep("blanket", path, (-sa, 0, ca), 0.24, 0.012, bl, nx=8, taper=lambda t: 1 - 0.7 * t ** 2,
          wave=lambda t, s: 0.006 * math.sin(s * 14) * t, ink=0.004)
    for i, (u, y, off) in enumerate([(0.13, 0.13, -0.05), (0.15, 0.14, 0.05), (0.2, 0.16, 0.0), (0.24, 0.172, -0.06),
                                     (0.245, 0.174, 0.06)]):
        x, z = u * ca - sa * off, u * sa + ca * off
        _ball(f"blanket_dot_{i}", 0.013, (x, y + 0.006, z), dot, scale=(1, 1, 0.25), segs=12, ink=0)
    # little heart tag hanging at the front
    ty, tz = 0.095, 0.338
    heart = [(x, -z + ty) for x, z in heart_outline(0.06, 28)]
    front_prism("tag_heart", heart, tz, 0.008, brass(), bevel=0.003, ink=0.004)
    torus("tag_ring", 0.012, 0.0035, (0, ty + 0.04, tz + 0.006), brass(), rot=(radians(90), 0, 0), ink=0)
    return 0.009


# ---------------------------------------------------------------- 10. guitar

def guitar_outline(n=36):
    c1, r1, c2, r2 = 0.165, 0.18, 0.37, 0.135
    L = c2 + r2
    pts = []
    for i in range(n + 1):
        y = L * (1 - math.cos(math.pi * i / n)) / 2
        w1 = math.sqrt(max(r1 * r1 - (y - c1) ** 2, 0))
        w2 = math.sqrt(max(r2 * r2 - (y - c2) ** 2, 0))
        wv = (w1 ** 4 + w2 ** 4) ** 0.25
        pts.append((wv, y))
    right = [(x, y) for x, y in pts]
    left = [(-x, y) for x, y in reversed(pts[1:-1])]
    return right + left, L


def guitar():
    light, dark = mat("WoodLight", "#e8b98a"), wood_dark()
    fret_m, strings = mat("Fretboard", "#5a3e36"), mat("String", "#f3ead6")
    TILT = radians(12)
    before = snapshot()
    out, L = guitar_outline()
    out = [(x, y + 0.004) for x, y in out]
    front_prism("body_sides", out, 0.0, 0.085, dark, bevel=0.012)
    top = [(x * 0.985, 0.004 + (y - 0.004) * 0.99 + 0.002) for x, y in out]
    front_prism("body_top", top, 0.08, 0.013, light, bevel=0.005)
    ZT = 0.093
    hy = 0.305
    cyl("sound_hole", 0.048, 0.004, (0, hy, ZT), mat("SoundHole", "#3a2a33"), rot=(radians(90), 0, 0), bevel=0, ink=0)
    torus("rosette", 0.056, 0.005, (0, hy, ZT), mat("Rosette", "#fff3e6"), rot=(radians(90), 0, 0), ink=0)
    torus("rosette2", 0.064, 0.003, (0, hy, ZT), dark, rot=(radians(90), 0, 0), ink=0)
    ga = radians(-30)
    gp = [(0.03 * math.cos(t), 0.05 * math.sin(t) * (1 + 0.25 * math.sin(t))) for t in
          [2 * math.pi * i / 28 for i in range(28)]]
    gp = [(0.088 + x * math.cos(ga) - y * math.sin(ga), hy - 0.07 + x * math.sin(ga) + y * math.cos(ga)) for x, y in gp]
    front_prism("pickguard", gp, ZT, 0.002, mat("Pickguard", "#a8784a"), bevel=0, ink=0)
    BY = 0.12
    box("bridge", (0.15, 0.032, 0.01), (0, BY, ZT + 0.005), dark, bevel=0.004, ink=0.003)
    box("saddle", (0.08, 0.005, 0.006), (0, BY + 0.006, ZT + 0.012), mat("Bone", "#fffaf0"), bevel=0, ink=0)
    for i in range(6):
        sphere(f"bridge_pin_{i}", 0.004, (-0.025 + i * 0.01, BY - 0.008, ZT + 0.011), mat("Bone", "#fffaf0"), ink=0)
    # neck, fretboard, headstock
    NY0, NY1 = L - 0.02, L + 0.37
    box("neck", (0.048, NY1 - NY0, 0.05), (0, (NY0 + NY1) / 2, 0.06), dark, bevel=0.012)
    box("heel", (0.05, 0.05, 0.06), (0, NY0 + 0.01, 0.055), dark, bevel=0.015)
    FB0 = L - 0.07
    box("fretboard", (0.052, NY1 - FB0, 0.01), (0, (FB0 + NY1) / 2, ZT + 0.004), fret_m, bevel=0.002, ink=0.003)
    frets = mat("MetalFret", "#d8d8e2")
    y = NY1
    gap = 0.036
    while y - gap > FB0 + 0.01:
        y -= gap
        box(f"fret_{y:.3f}", (0.052, 0.0025, 0.003), (0, y, ZT + 0.0095), frets, bevel=0, ink=0)
        gap *= 0.944
    for dy in (0.09, 0.165, 0.23):
        cyl(f"fret_dot_{dy}", 0.004, 0.002, (0, NY1 - dy, ZT + 0.0095), mat("Bone", "#fffaf0"), rot=(radians(90), 0, 0),
            bevel=0, ink=0)
    box("nut", (0.052, 0.006, 0.008), (0, NY1, ZT + 0.009), mat("Bone", "#fffaf0"), bevel=0, ink=0)
    hs = [(-0.032, NY1), (0.032, NY1), (0.044, NY1 + 0.1), (0.04, NY1 + 0.165), (0.0, NY1 + 0.175),
          (-0.04, NY1 + 0.165), (-0.044, NY1 + 0.1)]
    head = front_prism("headstock", hs, 0.06, 0.022, dark, bevel=0.006)
    pegs = []
    for s in (-1, 1):
        for k in range(3):
            yy = NY1 + 0.035 + k * 0.045
            pegs.append(cyl(f"peg_{s}_{k}", 0.006, 0.04, (s * 0.058, yy, 0.068), brass(), rot=(0, radians(90), 0),
                            verts=10, bevel=0, ink=0.002))
            pegs.append(box(f"peg_key_{s}_{k}", (0.016, 0.024, 0.008), (s * 0.08, yy, 0.068), brass(), bevel=0.003,
                            ink=0.003))
            pegs.append(cyl(f"peg_post_{s}_{k}", 0.004, 0.014, (s * 0.022, yy, 0.088), mat("Metal", "#c9c9d6"),
                            rot=(radians(90), 0, 0), verts=8, bevel=0, ink=0))
    for i in range(6):
        xb = -0.025 + i * 0.01
        xn = -0.021 + i * 0.0084
        tube(f"string_{i}", [(xb, BY + 0.006, ZT + 0.016), (xn, NY1, ZT + 0.014),
                             ((-0.022 if i < 3 else 0.022), NY1 + 0.035 + (i % 3) * 0.045, 0.092)],
             0.0012 + 0.0003 * (5 - i), strings, ink=0)
    # strap in the room colour, hanging from the heel
    acc = mat("Accent", "#f4a6b8")
    strap = smooth([(0.02, NY0 + 0.012, 0.045), (0.09, NY0 - 0.03, 0.045), (0.2, 0.36, 0.045), (0.225, 0.2, 0.045),
                    (0.19, 0.07, 0.045), (0.11, 0.02, 0.045), (0.03, 0.012, 0.045)], 5)
    sweep("strap", strap, (0, 0, 1), 0.042, 0.007, acc, nx=1, ink=0.003)
    front = objs_since(before)
    group("guitar_lean", (0, 0, 0), front, rot=(-TILT, 0, 0))
    g = bpy.data.objects["guitar_lean"]
    # push it back until the top touches the wall (z = 0)
    bpy.context.view_layer.update()
    zmin = 1e9
    for o in g.children_recursive:
        if o.type != "MESH":
            continue
        for v in o.data.vertices:
            wv = o.matrix_world @ v.co
            zmin = min(zmin, -wv.y)
    g.location = P(0, 0, -zmin + 0.002)
    return 0.008


# ---------------------------------------------------------------- 11/12. rugs

def rug_round():
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffd0e0")
    cream, gold = mat("Rug", "#fff3e6"), mat("RugGold", "#ffd56b")
    cyl("band", 1.1, 0.008, (0, 0.004, 0), acc, verts=96, bevel=0.003, ink=0.004)
    cyl("ring_cream", 0.98, 0.009, (0, 0.0045, 0), cream, verts=96, bevel=0, ink=0)
    cyl("ring_light", 0.8, 0.010, (0, 0.005, 0), accl, verts=80, bevel=0, ink=0)
    cyl("centre", 0.64, 0.011, (0, 0.0055, 0), cream, verts=80, bevel=0, ink=0)
    for i in range(28):  # dotted ring in the cream band
        a = 2 * math.pi * i / 28
        cyl(f"dot_{i}", 0.026, 0.0095, (0.89 * math.cos(a), 0.00475, 0.89 * math.sin(a)), gold, verts=12, bevel=0, ink=0)
    for i in range(12):  # little triangles round the light ring
        a = 2 * math.pi * (i + 0.5) / 12
        c, s_ = math.cos(a), math.sin(a)
        tri = [(0.66 * c - 0.05 * s_, 0.66 * s_ + 0.05 * c), (0.78 * c, 0.78 * s_), (0.66 * c + 0.05 * s_, 0.66 * s_ - 0.05 * c)]
        prism(f"tri_{i}", [(x, z) for x, z in tri], 0.0005, 0.0103, cream, bevel=0, ink=0)
    # flower motif in the centre
    for i in range(6):
        a = 2 * math.pi * i / 6
        pet = oval(0, 0, 0.11, 0.06, 24)
        pts = [(0.2 * math.cos(a) + x * math.cos(a) - y * math.sin(a), 0.2 * math.sin(a) + x * math.sin(a) + y * math.cos(a))
               for x, y in pet]
        prism(f"petal_{i}", pts, 0.0005, 0.0115, accl, bevel=0, ink=0)
    cyl("flower_mid", 0.085, 0.012, (0, 0.006, 0), gold, verts=32, bevel=0, ink=0)
    for i in range(6):
        a = 2 * math.pi * (i + 0.5) / 6
        cyl(f"seed_{i}", 0.022, 0.0115, (0.42 * math.cos(a), 0.00575, 0.42 * math.sin(a)), acc, verts=12, bevel=0, ink=0)
    fringe = mat("RugFringe", "#fff3e6")
    for i in range(64):
        a = 2 * math.pi * i / 64
        box(f"fringe_{i}", (0.012, 0.004, 0.06), (1.125 * math.cos(a), 0.002, 1.125 * math.sin(a)), fringe, bevel=0,
            ry=math.pi / 2 - a, ink=0)
    return 0.004


def rug_rect():
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffd0e0")
    cream, gold = mat("Rug", "#fff3e6"), mat("RugGold", "#ffd56b")
    W, D = 2.6, 1.8
    box("border", (W, 0.008, D), (0, 0.004, 0), acc, bevel=0.003, ink=0.004)
    box("stripe", (W - 0.16, 0.009, D - 0.16), (0, 0.0045, 0), cream, bevel=0, ink=0)
    box("stripe_in", (W - 0.22, 0.0095, D - 0.22), (0, 0.00475, 0), accl, bevel=0, ink=0)
    box("field", (W - 0.28, 0.010, D - 0.28), (0, 0.005, 0), cream, bevel=0, ink=0)

    def diamond(name, cx, cz, rx, rz, y, m):
        prism(name, [(cx - rx, cz), (cx, cz - rz), (cx + rx, cz), (cx, cz + rz)], 0.0005, y, m, bevel=0, ink=0)

    diamond("big", 0, 0, 0.62, 0.5, 0.0105, accl)
    diamond("big_gold", 0, 0, 0.44, 0.355, 0.011, gold)
    diamond("big_cream", 0, 0, 0.28, 0.225, 0.0115, cream)
    diamond("big_core", 0, 0, 0.12, 0.096, 0.012, acc)
    for s in (-1, 1):
        diamond(f"side_{s}", s * 0.86, 0, 0.17, 0.2, 0.0105, gold)
        diamond(f"side_in_{s}", s * 0.86, 0, 0.07, 0.085, 0.011, acc)
        for k, zz in enumerate((-0.52, 0.52)):
            diamond(f"corner_{s}_{k}", s * 0.86, zz, 0.08, 0.08, 0.0105, accl)
    # zigzag teeth along the long edges of the field
    n = 22
    for s in (-1, 1):
        z0 = s * (D / 2 - 0.14)
        for i in range(n):
            x = -W / 2 + 0.2 + i * (W - 0.4) / (n - 1)
            prism(f"tooth_{s}_{i}", [(x - 0.045, z0), (x, z0 - s * 0.07), (x + 0.045, z0)], 0.0005, 0.0105,
                  gold if i % 2 else accl, bevel=0, ink=0)
    fringe = mat("RugFringe", "#fff3e6")
    for s in (-1, 1):
        for i in range(30):
            z = -D / 2 + 0.06 + i * (D - 0.12) / 29
            box(f"fringe_{s}_{i}", (0.09, 0.004, 0.014), (s * (W / 2 + 0.04), 0.002, z), fringe, bevel=0, ink=0)
    return 0.004


ASSETS = {
    "fireplace": fireplace,
    "bench": bench,
    "record_player": record_player,
    "easel": easel,
    "coat_rack": coat_rack,
    "blanket_ladder": blanket_ladder,
    "bean_bag": bean_bag,
    "pouf": pouf,
    "mochi_bed": mochi_bed,
    "guitar": guitar,
    "rug_round": rug_round,
    "rug_rect": rug_rect,
}

build_all(ASSETS)
