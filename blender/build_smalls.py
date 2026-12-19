import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_props import *  # helpers; importing does not build anything
from build_props import _finish

"""
Small decor props for Memory House (ceiling lamps/plants, wall pieces, table-top items).

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_smalls.py \
        -- public/models [names...]

Same conventions as build_props.py: three.js coords (y up, metres); standalone items centred on x/z with
their base at y = 0; wall pieces have their back at z = 0 and face +z; ceiling pieces hang down from y = 0.
"""
import bmesh
import bpy
import math
import random
from math import radians, sin, cos, pi
from mathutils import Matrix, Vector


# ---------------------------------------------------------------- extra helpers

import build_props as _bp


def box(*a, segs=3, **k):
    """build_props.box with a 3-segment bevel: still smooth, but ~40% fewer vertices than 4."""
    return _bp.box(*a, segs=segs, **k)


def cyl(*a, verts=16, **k):
    """build_props.cyl with 16 sides by default (these props are small); pass verts for big ones."""
    return _bp.cyl(*a, verts=verts, **k)


def _ball(*a, **k):
    """build_props._ball, flagged "soft": shaded fully smooth (no angle split), which for small squashed
    ellipsoids (leaves, petals, beads) looks softer and exports far fewer vertices."""
    o = _bp._ball(*a, **k)
    o["soft"] = 1
    return o


def _finalize(thickness):
    _bp_finalize(thickness)
    for o in bpy.context.scene.objects:
        if o.type == "MESH" and o.get("soft"):
            attr = o.data.attributes.get("sharp_edge")
            if attr:
                o.data.attributes.remove(attr)
            for p in o.data.polygons:
                p.use_smooth = True
    if _JOIN[0]:
        _join_siblings()


def _join_siblings():
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in meshes:
        _activate(o)
        for mod in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
    groups = {}
    for o in meshes:
        groups.setdefault(o.parent.name if o.parent else "", []).append(o)
    for key, objs in groups.items():
        if len(objs) < 2:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()


_bp_finalize = _bp.finalize
_bp.finalize = _finalize  # build_all() looks finalize up in build_props


def _activate(o):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o


def _obj(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    _activate(o)
    return o


def lerp(a, b, t):
    return a + (b - a) * t


def vadd(a, b, k=1.0):
    return tuple(x + y * k for x, y in zip(a, b))


def vnorm(a):
    l = math.sqrt(sum(x * x for x in a)) or 1.0
    return tuple(x / l for x in a)


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def rz2(dx, dy, a):
    """Rotate an x/y offset by a (counter-clockwise seen from the front)."""
    return dx * cos(a) - dy * sin(a), dx * sin(a) + dy * cos(a)


def cylp(r, a, y, c=(0, 0, 0)):
    """Cylindrical (radius, angle, height) -> three.js point; angle 0 = +x, 90 deg = +z (front)."""
    return (c[0] + r * cos(a), c[1] + y, c[2] + r * sin(a))


def smooth(pts, n=6):
    """Catmull-Rom through three.js points."""
    pts = [Vector(p) for p in pts]
    out = []
    for i in range(len(pts) - 1):
        p0, p1, p2 = pts[max(i - 1, 0)], pts[i], pts[i + 1]
        p3 = pts[min(i + 2, len(pts) - 1)]
        for k in range(n):
            t = k / n
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(pts[-1])
    return [tuple(p) for p in out]


def resample(pts, step):
    """Points (and unit tangents) every `step` metres along a polyline."""
    pts = [Vector(p) for p in pts]
    segs = [(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
    out, carry = [], 0.0
    for a, b in segs:
        L = (b - a).length
        if L < 1e-9:
            continue
        d = (b - a) / L
        s = carry
        while s <= L:
            out.append((tuple(a + d * s), tuple(d)))
            s += step
        carry = s - L
    return out


def ttube(name, pts, radii, m, ink=0, res=4, caps=True):
    """Tube through three.js points with a radius per point (tapered stems, spouts, handles)."""
    if not isinstance(radii, (list, tuple)):
        radii = [radii] * len(pts)
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = 1.0
    cu.bevel_resolution = res
    cu.use_fill_caps = caps
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (*P(*p), 1)
        sp.points[i].radius = radii[i]
    o = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(o)
    _activate(o)
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(m)
    o["ink"] = ink
    o["soft"] = 1
    return o


def lathe(name, prof, m, at=(0, 0, 0), steps=40, ribs=0, rib=0.0, m2=None, inner=None, ink=None,
          sx=1.0, sz=1.0):
    """Closed surface of revolution from (radius, y) points (start and end on the axis).
    ribs/rib pinch the radius into vertical ribs; m2 goes on faces where inner(r, n_radial, n_up) is true."""
    bm = bmesh.new()
    cx, cy, cz = at
    axis = {}
    rings = []
    for j in range(steps):
        th = 2 * pi * j / steps
        k = 1 - rib * (0.5 - 0.5 * cos(ribs * th)) if ribs else 1.0
        ring = []
        for i, (r, y) in enumerate(prof):
            if r < 1e-6:
                if i not in axis:
                    axis[i] = bm.verts.new(P(cx, cy + y, cz))
                ring.append(axis[i])
            else:
                ring.append(bm.verts.new(P(cx + r * k * cos(th) * sx, cy + y, cz + r * k * sin(th) * sz)))
        rings.append(ring)
    for j in range(steps):
        a_, b_ = rings[j], rings[(j + 1) % steps]
        for i in range(len(prof) - 1):
            q = [a_[i], b_[i], b_[i + 1], a_[i + 1]]
            f = []
            for v in q:
                if v not in f:
                    f.append(v)
            if len(f) >= 3:
                try:
                    bm.faces.new(f)
                except ValueError:
                    pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if m2 is not None:
        cb = Vector(P(cx, cy, cz))
        for f in bm.faces:
            c = f.calc_center_median()
            rad = Vector((c.x - cb.x, c.y - cb.y, 0))
            r = rad.length
            nr = f.normal.dot(rad.normalized()) if r > 1e-6 else 0.0
            if inner(r, nr, f.normal.z):
                f.material_index = 1
    o = _obj(name, bm)
    o.data.materials.append(m)
    if m2 is not None:
        o.data.materials.append(m2)
    if ink is not None:
        o["ink"] = ink
    return o


def leaf(name, at, along, normal, radii, m, ink=None, segs=10):
    """Ellipsoid centred at `at` whose long axis follows `along` and whose flat side faces `normal`.
    radii = (half width, half thickness, half length)."""
    z = Vector(P(*along)).normalized()
    n = Vector(P(*normal))
    y = n - z * n.dot(z)
    if y.length < 1e-6:
        y = z.orthogonal()
    y.normalize()
    x = y.cross(z)
    w, t, L = radii
    if t < 0.5 * min(w, L):
        # flat (leaf, petal): put the sphere's poles through the thickness so the outline seen face-on is
        # the smooth equator, and a few rings are enough
        rot = Matrix((x, z, -y)).transposed().to_euler()
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=max(segs, 12) + 4, ring_count=4 if segs < 14 else 6,
                                             location=P(*at), rotation=rot)
        o = _finish(bpy.context.active_object, name, m, 0, 0, ink, (w, L, t))
        o["soft"] = 1
        return o
    rot = Matrix((x, y, z)).transposed().to_euler()
    return _ball(name, 1, at, m, scale=radii, rot=rot, ink=ink, segs=segs)


def extrude(name, pts, vec, m, bevel=0.0, ink=None, segs=2):
    """Flat polygon through three.js points, extruded along the three.js vector `vec`."""
    bm = bmesh.new()
    vs = [bm.verts.new(P(*p)) for p in pts]
    f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    top = [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=top, vec=P(*vec))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    o = _obj(name, bm)
    return _finish(o, name, m, bevel, segs, ink)


def slab(name, pts, z0, d, m, bevel=0.0, ink=None, segs=2):
    """Polygon in the x/y plane at depth z0, extruded toward +z by d (flags, paper, streaks)."""
    return extrude(name, [(x, y, z0) for x, y in pts], (0, 0, d), m, bevel, ink, segs)


def xslab(name, pts, x0, w, m, bevel=0.0, ink=None, segs=2):
    """Side profile of (z, y) points at x0, extruded toward +x by w."""
    return extrude(name, [(x0, y, z) for z, y in pts], (w, 0, 0), m, bevel, ink, segs)


def group(name, objs, at, ry=0.0, rx=0.0, rz=0.0):
    """Parent objects to an empty at `at` and turn the whole group (three.js euler angles)."""
    g = pivot(name, at)
    attach(g, *objs)
    g.rotation_euler = (rx, -rz, ry)
    return g


def ring(name, R_, r, at, m, rot=(0, 0, 0), scale=None, ink=None, segs=(24, 12)):
    """Lower-poly torus (same orientation rules as torus())."""
    bpy.ops.mesh.primitive_torus_add(major_radius=R_, minor_radius=r, major_segments=segs[0],
                                     minor_segments=segs[1], location=P(*at), rotation=rot)
    return _finish(bpy.context.active_object, name, m, 0, 0, ink, scale)


_JOIN = [False]


def _lean(build, join=False):
    """Wrap a builder: drop UV maps (flat-colour materials don't need them) to keep the GLBs small, and
    optionally merge sibling meshes after the ink pass (worth it for props made of hundreds of tiny parts,
    where per-node glTF overhead outweighs the geometry)."""
    def run():
        _JOIN[0] = join
        t = build()
        for o in bpy.context.scene.objects:
            if o.type == "MESH":
                while o.data.uv_layers:
                    o.data.uv_layers.remove(o.data.uv_layers[0])
        return t
    run.__name__ = build.__name__
    return run


def made_since(n0):
    return [o for o in bpy.context.scene.objects if o.type == "MESH"][n0:]


def nmesh():
    return len([o for o in bpy.context.scene.objects if o.type == "MESH"])


def cut_ball(name, at, radii, m, m_cap, cuts, segs=32):
    """Ellipsoid (radii in three.js x, y, z) sliced by planes and closed flat; the faces closing the
    first cut get m_cap. cuts: [(offset, normal)] in three.js terms relative to `at`, keeping the side
    the normal points to."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=segs, ring_count=segs // 2, location=P(*at))
    o = bpy.context.active_object
    o.name = name
    o.scale = S(*radii)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    caps = []
    for co, no in cuts:
        res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-6,
                                     plane_co=P(*co), plane_no=P(*no), clear_inner=True)
        cut_edges = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
        filled = bmesh.ops.edgeloop_fill(bm, edges=cut_edges)
        caps.append(filled["faces"])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in caps[0]:
        f.material_index = 1
    bm.to_mesh(o.data)
    bm.free()
    o.data.materials.append(m)
    o.data.materials.append(m_cap)
    return o


# ---------------------------------------------------------------- ceiling

def pendant_lamp():
    """Bell pendant: canopy at the ceiling (y = 0), 0.85 m cord, shade and a glowing bulb below."""
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffd0e0")
    inside = mat("ShadeInside", "#fff3dc")
    lathe("canopy", [(0, 0.0), (0.075, 0.0), (0.077, -0.008), (0.07, -0.024), (0.05, -0.035), (0.016, -0.04),
                     (0, -0.04)], acc, ink=0.006)
    cyl("cord_grip", 0.012, 0.03, (0, -0.052, 0), brass(), bevel=0.003, ink=0.003)
    tube("cord", [(0, -0.066, 0), (0, -0.85, 0)], 0.0055, mat("Cord", "#4a3d5a"), ink=0.003)
    cyl("socket", 0.026, 0.05, (0, -0.86, 0), brass(), bevel=0.008, ink=0.004)
    ring("socket_ring", 0.026, 0.005, (0, -0.85, 0), brass(), ink=0)
    outer = [(0, -0.858), (0.035, -0.86), (0.06, -0.869), (0.08, -0.886), (0.095, -0.91), (0.108, -0.944),
             (0.124, -0.982), (0.15, -1.02), (0.185, -1.05), (0.22, -1.069), (0.238, -1.077)]
    inner = [(0.228, -1.083), (0.2, -1.073), (0.165, -1.051), (0.138, -1.022), (0.115, -0.987), (0.098, -0.95),
             (0.085, -0.915), (0.07, -0.891), (0.05, -0.877), (0.025, -0.872), (0, -0.871)]
    lathe("shade", outer + inner, acc, steps=40, m2=inside,
          inner=lambda r, nr, nu: nr < -0.2 or (nu < -0.5 and r < 0.2), ink=0.007)
    ring("shade_rim", 0.235, 0.0085, (0, -1.08, 0), accl, ink=0.004, segs=(48, 12))
    ring("shade_band", 0.101, 0.006, (0, -0.93, 0), accl, ink=0)
    for k in range(22):  # bobble fringe round the rim
        a = 2 * pi * (k + 0.5) / 22
        _ball(f"bobble_{k}", 0.0115, cylp(0.235, a, -1.098), accl, ink=0.003, segs=14)
    cyl("socket_low", 0.022, 0.12, (0, -0.93, 0), brass(), bevel=0.004, ink=0)
    cyl("bulb_neck", 0.017, 0.05, (0, -1.02, 0), mat("BulbBase", "#c9c2d6"), bevel=0.004, ink=0)
    _ball("bulb", 1, (0, -1.098, 0), mat("Glow", "#fff4cf"), scale=(0.05, 0.05, 0.054), ink=0, segs=24)
    return 0.007


def hanging_plant():
    """Macrame hanger: hook + ring at the ceiling, three cords knotted into a net round a pot (centre
    y = -1.0), trailing pothos and string-of-pearls vines down to about y = -1.5."""
    mac = mat("Macrame", "#f3e6d0")
    pot, potd = mat("Pot", "#e58e65"), mat("PotRim", "#c9714c")
    leafm, leafd = mat("Leaf", "#6cc57c"), mat("LeafDark", "#4fa862")
    stem, pearl = mat("Stem", "#4f8a55"), mat("LeafPearl", "#8fd18a")

    # ceiling mount, hook and wooden ring
    cyl("mount", 0.03, 0.012, (0, -0.006, 0), brass(), bevel=0.003, ink=0.004)
    ttube("hook", [(0, -0.012, 0), (0, -0.062, 0), (0, -0.074, 0.006), (0, -0.074, 0.018), (0, -0.064, 0.022)],
          0.0042, brass(), ink=0.003)
    ring("ring", 0.03, 0.0065, (0, -0.1, 0), wood(), rot=(radians(90), 0, 0), ink=0.004, segs=(24, 12))
    cyl("wrap_top", 0.017, 0.07, (0, -0.165, 0), mac, bevel=0.006, ink=0.004)
    for y in (-0.137, -0.193):
        ring(f"wrap_band_{y}", 0.0175, 0.004, (0, y, 0), mac, ink=0, segs=(16, 12))

    # the pot
    prof = [(0, -1.15), (0.06, -1.15), (0.095, -1.138), (0.128, -1.11), (0.152, -1.07), (0.163, -1.02),
            (0.162, -0.98), (0.153, -0.935), (0.14, -0.9), (0.149, -0.893), (0.153, -0.878), (0.147, -0.866),
            (0.133, -0.869), (0.128, -0.9), (0.12, -0.92), (0, -0.92)]
    lathe("pot", prof, pot, steps=36, ink=0.007)
    ring("pot_band", 0.161, 0.006, (0, -0.99, 0), potd, ink=0, segs=(40, 12))
    cyl("soil", 0.13, 0.02, (0, -0.895, 0), mat("Soil", "#6b4a3a"), bevel=0, ink=0)
    outer = sorted(prof[1:11], key=lambda p: p[1])

    def pot_r(y):
        if y <= outer[0][1]:
            return outer[0][0]
        for (r0, y0), (r1, y1) in zip(outer, outer[1:]):
            if y0 <= y <= y1:
                return lerp(r0, r1, (y - y0) / (y1 - y0))
        return outer[-1][0]

    # macrame net: 3 cords -> knots -> split -> meet neighbours at the pot's belly -> gather underneath
    R_OUT = 0.015
    for i in range(3):
        a = radians(30 + 120 * i)
        top, k1, split = cylp(0.012, a, -0.2), cylp(0.087, a, -0.5), cylp(0.172, a, -0.84)
        ttube(f"cord_{i}", [top, k1, split], 0.0055, mac, ink=0.003, res=1)
        _ball(f"knot_a_{i}", 1, k1, mac, scale=(0.012, 0.012, 0.018), ink=0.003, segs=12)
        _ball(f"knot_b_{i}", 1, split, mac, scale=(0.014, 0.014, 0.019), ink=0.003, segs=12)
        for s in (-1, 1):
            pts = []
            for k in range(9):
                t = k / 8
                y = lerp(-0.84, -0.99, t)
                r = max(lerp(0.172, 0.163 + R_OUT, t), pot_r(y) + R_OUT)
                pts.append(cylp(r, a + s * radians(60) * t, y))
            ttube(f"strand_{i}_{s}", pts, 0.0048, mac, ink=0.003, res=1)
        b = a + radians(60)
        eq = cylp(0.163 + R_OUT + 0.002, b, -0.99)
        _ball(f"knot_c_{i}", 1, eq, mac, scale=(0.016, 0.016, 0.02), ink=0.003, segs=12)
        pts = [cylp(pot_r(y) + R_OUT, b, y) for y in [lerp(-0.99, -1.14, t / 8) for t in range(9)]]
        pts += [cylp(0.06, b, -1.163), cylp(0.016, b, -1.172)]
        ttube(f"under_{i}", pts, 0.0052, mac, ink=0.003, res=1)
    cyl("wrap_bottom", 0.02, 0.05, (0, -1.19, 0), mac, bevel=0.007, ink=0.004)
    ring("wrap_bottom_band", 0.0205, 0.004, (0, -1.205, 0), mac, ink=0, segs=(16, 12))
    for k in range(10):
        a = 2 * pi * k / 10 + random.uniform(-0.15, 0.15)
        L = random.uniform(0.12, 0.16)
        ttube(f"tassel_{k}", [cylp(0.012, a, -1.21), cylp(0.022, a, -1.25), cylp(0.03, a + 0.1, -1.21 - L)],
              0.0035, mac, ink=0.002, res=1)

    # foliage: a crown of pothos leaves over the rim
    for k in range(13):
        a = 2 * pi * k / 13 + random.uniform(-0.2, 0.2)
        upright = k % 3 == 0
        L = random.uniform(0.05, 0.08) if upright else random.uniform(0.11, 0.16)
        h = random.uniform(0.1, 0.14) if upright else random.uniform(0.04, 0.09)
        p0, p1, p2 = cylp(0.03, a, -0.89), cylp(0.05, a, -0.89 + h * 0.8), cylp(L, a, -0.87 + h * 0.75)
        ttube(f"crown_stem_{k}", smooth([p0, p1, p2], 3), 0.003, stem, ink=0, res=1)
        out = (cos(a), 0, sin(a))
        along = vnorm(vadd(out, (0, 0.6, 0) if upright else (0, -0.35, 0)))
        c = vadd(p2, along, 0.035)
        leaf(f"crown_leaf_{k}", c, along, vadd((0, 1, 0), out, 0.5), (0.03, 0.006, 0.042),
             leafm if k % 2 else leafd, ink=0.004, segs=12)

    # trailing vines
    vines = [(10, -1.42, "pothos"), (62, -1.3, "pearl"), (112, -1.5, "pothos"), (168, -1.36, "pothos"),
             (218, -1.46, "pearl"), (272, -1.28, "pothos"), (322, -1.4, "pothos")]
    for vi, (deg, yend, kind) in enumerate(vines):
        a = radians(deg + random.uniform(-6, 6))
        drift = random.uniform(-0.25, 0.25)
        ctrl = [cylp(0.1, a, -0.89), cylp(0.158, a, -0.86), cylp(0.198, a + drift * 0.2, -0.9),
                cylp(0.212, a + drift * 0.4, -0.99)]
        n = 4
        for k in range(1, n + 1):
            t = k / n
            ctrl.append(cylp(0.215 + 0.03 * t + 0.012 * sin(t * 5 + vi), a + drift * (0.4 + 0.6 * t), lerp(-0.99, yend, t)))
        path = smooth(ctrl, 3)
        ttube(f"vine_{vi}", path, 0.0028, stem, ink=0, res=1)
        if kind == "pearl":
            for k, (p, tng) in enumerate(resample(path[3:], 0.03)):
                side = vnorm(cross(tng, (0, 1, 0))) if abs(tng[1]) < 0.99 else (1, 0, 0)
                q = vadd(p, side, 0.006 * (1 if k % 2 else -1))
                _ball(f"pearl_{vi}_{k}", 0.0108, q, pearl, ink=0.0025, segs=10)
            continue
        samples = resample(path[4:], 0.056)
        for k, (p, tng) in enumerate(samples):
            out = vnorm((p[0], 0, p[2]))
            side = vnorm(cross(tng, out))
            s = 1 if k % 2 else -1
            size = lerp(1.0, 0.65, k / max(len(samples) - 1, 1))
            along = vnorm(vadd(vadd(tuple(x * s * 0.9 for x in side), (0, -0.7, 0)), out, 0.35))
            c = vadd(vadd(p, along, 0.03 * size), out, 0.006)
            leaf(f"vleaf_{vi}_{k}", c, along, out, (0.025 * size, 0.005, 0.035 * size),
                 leafm if (k + vi) % 2 else leafd, ink=0.0035, segs=12)
        p, tng = path[-1], (0, -1, 0)
        leaf(f"vtip_{vi}", vadd(p, (0, -0.022, 0)), (0.0, -1, 0.0), vnorm((p[0], 0, p[2])),
             (0.016, 0.004, 0.024), leafm, ink=0.0035, segs=12)
    return 0.007


# ---------------------------------------------------------------- wall

def corkboard():
    """Cork pin board 0.9 x 0.62 (bottom at y = 0, back at z = 0) covered in little keepsakes."""
    W, H, F = 0.9, 0.62, 0.035
    w = wood()
    box("frame_top", (W, F, F), (0, H - F / 2, F / 2), w, bevel=0.008)
    box("frame_bottom", (W, F, F), (0, F / 2, F / 2), w, bevel=0.008)
    for s in (-1, 1):
        box(f"frame_side_{s}", (F, H - 2 * F + 0.002, F), (s * (W / 2 - F / 2), H / 2, F / 2), w, bevel=0.008)
    Z = 0.022  # cork surface
    box("cork", (W - 2 * F + 0.01, H - 2 * F + 0.01, 0.02), (0, H / 2, Z - 0.01), mat("Cork", "#c9955f"),
        bevel=0.002, ink=0)
    speck = mat("CorkDark", "#ad7a49")
    for i in range(45):
        x, y = random.uniform(-0.4, 0.4), random.uniform(0.05, 0.57)
        cyl(f"speck_{i}", random.uniform(0.0025, 0.006), 0.001, (x, y, Z + 0.0003), speck,
            rot=(radians(90), 0, 0), verts=6, bevel=0, ink=0)

    paper = mat("Paper", "#fffdf7")
    pins = [mat("PinRed", "#ff6b8b"), mat("PinYellow", "#ffd56b"), mat("PinBlue", "#8ecbff"),
            mat("PinGreen", "#7fcf8e"), mat("PinLilac", "#b48cf0")]
    pin_at = {}

    def pin(key, x, y, m):
        cyl(f"pin_collar_{key}", 0.0055, 0.008, (x, y, Z + 0.006), m, rot=(radians(90), 0, 0), verts=12, bevel=0, ink=0)
        _ball(f"pin_{key}", 1, (x, y, Z + 0.014), m, scale=(0.0115, 0.0085, 0.0115), ink=0.003, segs=12)
        pin_at[key] = (x, y, Z + 0.016)

    def flat(name, w_, h_, x, y, ox, oy, a, z, m, ink=0):
        dx, dy = rz2(ox, oy, a)
        return box(name, (w_, h_, 0.0012), (x + dx, y + dy, z), m, bevel=0, rot=(0, -a, 0), ink=ink)

    pics = [("#8ecbff", "#9be08f", "#ffd56b"), ("#ffd0e0", "#f48fb1", "#fffaf5"), ("#cdb8ff", "#8e7cc3", "#fff3c4"),
            ("#ffc2a1", "#7fc4e8", "#fff1a8"), ("#bfeee6", "#ffd56b", "#ff9e7a")]
    polas = [(-0.305, 0.405, radians(7)), (-0.13, 0.43, radians(-5)), (0.3, 0.41, radians(6)),
             (-0.28, 0.165, radians(-8)), (0.14, 0.18, radians(5))]
    for i, ((x, y, a), (sky, land, sun)) in enumerate(zip(polas, pics)):
        box(f"polaroid_{i}", (0.12, 0.145, 0.003), (x, y, Z + 0.0025), paper, bevel=0.001, rot=(0, -a, 0), ink=0.003)
        flat(f"pic_sky_{i}", 0.1, 0.1, x, y, 0, 0.0125, a, Z + 0.0045, mat(f"PicSky{i}", sky))
        flat(f"pic_land_{i}", 0.1, 0.038, x, y, 0, -0.0185, a, Z + 0.0052, mat(f"PicLand{i}", land))
        dx, dy = rz2(0.024 * (1 if i % 2 else -1), 0.035, a)
        cyl(f"pic_sun_{i}", 0.012, 0.0012, (x + dx, y + dy, Z + 0.0055), mat(f"PicSun{i}", sun),
            rot=(radians(90), 0, 0), verts=20, bevel=0, ink=0)
        px, py = rz2(0, 0.058, a)
        pin(f"p{i}", x + px, y + py, pins[i % len(pins)])

    # sticky note with scribbles, held by a strip of tape
    sx, sy, sa = 0.075, 0.44, radians(3)
    box("sticky", (0.1, 0.1, 0.002), (sx, sy, Z + 0.002), mat("Sticky", "#ffe680"), bevel=0.0008,
        rot=(0, -sa, 0), ink=0.003)
    scrib = mat("Scribble", "#8a7fa0")
    for k, (L, oy) in enumerate([(0.07, 0.02), (0.055, 0.0), (0.064, -0.02)]):
        flat(f"scribble_{k}", L, 0.004, sx, sy, -0.035 + L / 2 - 0.0, oy, sa, Z + 0.0035, scrib)
    flat("sticky_heart", 0.012, 0.012, sx, sy, 0.03, -0.03, sa, Z + 0.0035, pins[0])
    flat("tape", 0.05, 0.02, sx, sy, 0, 0.05, sa - radians(4), Z + 0.0038, mat("Tape", "#f2dfb5"))

    # ticket stub with notched ends and perforation
    tx, ty, ta = -0.045, 0.125, radians(-9)
    hw, hh, nr = 0.085, 0.035, 0.011
    outline = [(-hw, -hh), (hw, -hh)]
    outline += [(hw - nr * sin(t), nr * -cos(t)) for t in [k * pi / 8 for k in range(9)]]  # right notch
    outline += [(hw, hh), (-hw, hh)]
    outline += [(-hw + nr * sin(t), nr * cos(t)) for t in [k * pi / 8 for k in range(9)]]  # left notch
    pts = []
    for ox, oy in outline:
        dx, dy = rz2(ox, oy, ta)
        pts.append((tx + dx, ty + dy))
    slab("ticket", pts, Z + 0.001, 0.0025, mat("Ticket", "#f6d27a"), ink=0.003)
    flat("ticket_stripe", 0.03, 0.07, tx, ty, -0.052, 0, ta, Z + 0.0042, mat("TicketStripe", "#ff9e7a"))
    for k in range(6):
        flat(f"perf_{k}", 0.0025, 0.006, tx, ty, -0.03, -0.028 + k * 0.0112, ta, Z + 0.0042, scrib)
    for k, (L, oy) in enumerate([(0.08, 0.012), (0.05, -0.006)]):
        flat(f"ticket_text_{k}", L, 0.006, tx, ty, -0.015 + L / 2, oy, ta, Z + 0.0042, scrib)
    px, py = rz2(0.06, 0.0, ta)
    pin("ticket", tx + px, ty + py, pins[2])

    # paper heart, bottom right
    hx, hy = 0.335, 0.14
    heart = [(hx + x, hy - z) for x, z in heart_outline(0.1)]
    slab("heart", heart, Z + 0.001, 0.0025, mat("PaperPink", "#ffb3c8"), ink=0.003)
    pin("heart", hx, hy + 0.018, pins[4])

    # red string linking two memories
    a_, b_ = pin_at["p1"], pin_at["p4"]
    mid = vadd(tuple((p + q) / 2 for p, q in zip(a_, b_)), (0, -0.012, 0.002))
    tube("string", smooth([a_, mid, b_], 6), 0.0018, mat("String", "#e0475f"), ink=0)
    return 0.007


def mirror():
    """Round wall mirror centred on the origin (back at z = 0), scalloped rattan frame, radius 0.32."""
    rattan, rattan_d = mat("Rattan", "#e7bb83"), mat("RattanDark", "#c99660")
    cyl("back", 0.29, 0.02, (0, 0, 0.01), wood_dark(), verts=56, rot=(radians(90), 0, 0), bevel=0.004, ink=0.004)
    n = 22
    for k in range(n):
        a = 2 * pi * k / n
        c = (0.288 * cos(a), 0.288 * sin(a), 0.026)
        leaf(f"scallop_{k}", c, (cos(a), sin(a), 0), (0, 0, 1), (0.03, 0.013, 0.032),
             rattan if k % 2 == 0 else rattan_d, ink=0.004, segs=16)
    ring("rim", 0.262, 0.022, (0, 0, 0.034), rattan, rot=(radians(90), 0, 0), ink=0.005, segs=(56, 10))
    ring("rim_inner", 0.243, 0.007, (0, 0, 0.047), rattan_d, rot=(radians(90), 0, 0), ink=0, segs=(56, 12))
    for k in range(40):  # little weave nicks on the rim
        a = 2 * pi * (k + 0.5) / 40
        box(f"weave_{k}", (0.006, 0.03, 0.006), (0.262 * cos(a), 0.262 * sin(a), 0.055), rattan_d, bevel=0,
            rot=(0, -(a - pi / 2), 0), ink=0)
    # a little dried-flower sprig tucked behind the rim, top left
    stem_m, sprig_leaf = mat("Stem", "#7f9c6a"), mat("LeafSage", "#a9c79a")
    a0 = radians(128)
    base = (0.2 * cos(a0 - 0.12), 0.2 * sin(a0 - 0.12), 0.062)
    tipp = (0.4 * cos(a0 + 0.2), 0.4 * sin(a0 + 0.2), 0.066)
    ttube("sprig", [base, tuple((b + t) / 2 + (0, 0.01, 0.004)[i] for i, (b, t) in enumerate(zip(base, tipp))), tipp],
          0.0035, stem_m, ink=0.002, res=1)
    for j in range(6):
        t = 0.22 + 0.12 * j
        p = tuple(lerp(b, q, t) for b, q in zip(base, tipp))
        s_ = 1 if j % 2 else -1
        d = vnorm((tipp[0] - base[0], tipp[1] - base[1], 0))
        side = (-d[1] * s_, d[0] * s_, 0)
        leaf(f"sprig_leaf_{j}", vadd(vadd(p, side, 0.02), (0, 0, 0.003)), vnorm(vadd(d, side, 1.1)), (0, 0, 1),
             (0.012, 0.003, 0.024), sprig_leaf, ink=0.003, segs=12)
    pinkf = mat("PetalPink", "#ffb3c8")
    for j, (t, off) in enumerate([(1.0, 0.0), (0.8, 0.026), (0.62, -0.02)]):
        p = tuple(lerp(b, q, t) for b, q in zip(base, tipp))
        c = vadd(p, (0, off, 0.004))
        for k in range(5):
            a = 2 * pi * k / 5 + j
            leaf(f"sprig_petal_{j}_{k}", vadd(c, (cos(a), sin(a), 0), 0.01), (cos(a), sin(a), 0), (0, 0, 1),
                 (0.008, 0.0025, 0.011), pinkf, ink=0.0025, segs=10)
        _ball(f"sprig_eye_{j}", 0.0055, vadd(c, (0, 0, 0.002)), mat("FlowerEye", "#ffd56b"), ink=0, segs=10)

    R = 0.242
    cyl("glass", R, 0.01, (0, 0, 0.036), mat("Mirror", "#dfeaf2"), verts=64, rot=(radians(90), 0, 0), bevel=0, ink=0)
    shine = mat("MirrorShine", "#ffffff")

    def streak(name, u0, u1, frac):
        pts, Rk = [], R * 0.97
        us = [lerp(u0, u1, k / 8) for k in range(9)]
        top = [(u, frac * math.sqrt(max(Rk * Rk - u * u, 0))) for u in us]
        bot = [(u, -v) for u, v in reversed(top)]
        for u, v in top + bot:  # (u across the streak, v along it) -> rotate so the streak runs "/"
            pts.append(((v - u) / math.sqrt(2), (u + v) / math.sqrt(2)))
        slab(name, pts, 0.0412, 0.001, shine, ink=0)

    streak("shine_wide", 0.05, 0.095, 0.78)
    streak("shine_thin", 0.118, 0.134, 0.66)
    # leather hanging strap over a brass nail
    leather = mat("Leather", "#8a5234")
    for s in (-1, 1):
        ttube(f"strap_{s}", [(s * 0.07, 0.25, 0.03), (s * 0.04, 0.36, 0.022), (s * 0.008, 0.425, 0.016)], 0.009,
              leather, ink=0.003)
    cyl("nail", 0.014, 0.03, (0, 0.43, 0.015), brass(), rot=(radians(90), 0, 0), bevel=0.004, ink=0.003)
    return 0.006


def bunting():
    """Pennant garland: anchors at y = 0, x = -1.2 .. 1.2, sagging to y = -0.3 in the middle, z = 0.06."""
    twine = mat("Twine", "#b98a62")
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffd0e0")
    cream, gold = mat("Flag", "#fff3e6"), mat("FlagGold", "#ffd56b")
    Z = 0.06

    def cy(x):
        return -0.3 * sin(pi * (x + 1.2) / 2.4)

    def slope(x):
        return -0.3 * pi / 2.4 * cos(pi * (x + 1.2) / 2.4)

    ttube("cord", [(-1.2 + 2.4 * k / 48, cy(-1.2 + 2.4 * k / 48), Z) for k in range(49)], 0.0045, twine, ink=0.003,
          res=1)
    mats = [acc, accl, cream, gold]
    n = 13
    for i in range(n):
        x = lerp(-1.2, 1.2, 0.065 + i * 0.87 / (n - 1))
        y, th = cy(x), math.atan(slope(x))
        ux, uy = cos(th), sin(th)
        w, h = 0.15, random.uniform(0.2, 0.215)
        tl = (x - w / 2 * ux, y - w / 2 * uy - 0.006)
        tr = (x + w / 2 * ux, y + w / 2 * uy - 0.006)
        tip = (x + random.uniform(-0.01, 0.01), y - h)
        m = mats[i % 4]
        slab(f"flag_{i}", [tl, tr, tip], Z - 0.0025, 0.005, m, ink=0.006)
        box(f"fold_{i}", (w, 0.02, 0.011), (x, y - 0.004, Z), m, bevel=0.004, rot=(0, -th, 0), ink=0.003)
        if m in (cream, gold):  # polka dots
            dot = acc if m is cream else cream
            for k, (fx, fy) in enumerate([(-0.03, -0.05), (0.028, -0.06), (0.0, -0.11)]):
                cyl(f"dot_{i}_{k}", 0.011 if k < 2 else 0.009, 0.0015, (x + fx, y + fy, Z + 0.0032), dot,
                    rot=(radians(90), 0, 0), verts=16, bevel=0, ink=0)
        elif m is accl:  # little stitched heart
            hx, hy = x, y - 0.075
            heart = [(hx + px, hy - pz) for px, pz in heart_outline(0.04, 32)]
            slab(f"heart_{i}", heart, Z + 0.0025, 0.0012, cream, ink=0)
    for s in (-1, 1):
        cyl(f"peg_{s}", 0.011, 0.07, (s * 1.2, 0, 0.035), brass(), rot=(radians(90), 0, 0), bevel=0.003, ink=0.003)
        cyl(f"peg_head_{s}", 0.017, 0.008, (s * 1.2, 0, 0.072), brass(), rot=(radians(90), 0, 0), bevel=0.003,
            ink=0.003)
        for t in (-1, 1):  # bow on each anchor
            ring(f"bow_{s}_{t}", 0.024, 0.007, (s * 1.2 + t * 0.03, 0.006, Z + 0.016), accl, segs=(16, 12),
                  rot=(radians(90), radians(t * 20), 0), scale=(1.4, 1, 1), ink=0.003)
            ttube(f"bow_tail_{s}_{t}", [(s * 1.2, -0.004, Z + 0.016), (s * 1.2 + t * 0.016, -0.04, Z + 0.016),
                                        (s * 1.2 + t * 0.026, -0.075, Z + 0.014)], [0.007, 0.006, 0.005], accl,
                  ink=0.003)
        _ball(f"bow_knot_{s}", 0.012, (s * 1.2, 0.004, Z + 0.02), accl, ink=0.003, segs=16)
    return 0.006


# ---------------------------------------------------------------- table-top / floor items

def tea_set():
    """Wooden tray with a polka-dot teapot, two cups on saucers and a sugar bowl."""
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffd0e0")
    china = mat("Porcelain", "#fffaf2")
    w = wood()
    TY = 0.02  # tray top
    box("tray", (0.42, 0.016, 0.28), (0, 0.008 + 0.004, 0), w, bevel=0.006)
    for s in (-1, 1):
        box(f"tray_lip_z{s}", (0.42, 0.03, 0.012), (0, 0.022, s * 0.134), w, bevel=0.005)
        box(f"tray_lip_x{s}", (0.012, 0.042, 0.256), (s * 0.204, 0.027, 0), w, bevel=0.005)
        box(f"tray_grip_{s}", (0.008, 0.012, 0.07), (s * 0.204, 0.035, 0), wood_dark(), bevel=0.003, ink=0)

    # teapot
    tx, tz = -0.075, -0.025
    body = [(0, TY), (0.042, TY), (0.06, TY + 0.008), (0.073, TY + 0.03), (0.078, TY + 0.055), (0.074, TY + 0.082),
            (0.062, TY + 0.103), (0.046, TY + 0.114), (0.04, TY + 0.115), (0, TY + 0.115)]
    lathe("teapot", body, acc, at=(tx, 0, tz), steps=40, ink=0.006)
    lid = [(0, TY + 0.11), (0.047, TY + 0.11), (0.046, TY + 0.118), (0.036, TY + 0.13), (0.016, TY + 0.137),
           (0, TY + 0.138)]
    lathe("teapot_lid", lid, accl, at=(tx, 0, tz), steps=40, ink=0.005)
    cyl("knob_stem", 0.007, 0.012, (tx, TY + 0.142, tz), accl, bevel=0.002, ink=0)
    _ball("knob", 0.014, (tx, TY + 0.155, tz), accl, scale=(1, 1, 0.85), ink=0.004, segs=20)
    ttube("spout", smooth([(tx + 0.06, TY + 0.035, tz), (tx + 0.088, TY + 0.06, tz), (tx + 0.1, TY + 0.092, tz),
                           (tx + 0.118, TY + 0.112, tz)], 4), [lerp(0.019, 0.0095, k / 12) for k in range(13)],
          acc, ink=0.004)
    ttube("handle", smooth([(tx - 0.06, TY + 0.098, tz), (tx - 0.098, TY + 0.098, tz), (tx - 0.112, TY + 0.068, tz),
                            (tx - 0.095, TY + 0.035, tz), (tx - 0.066, TY + 0.03, tz)], 4), 0.0085, acc, ink=0.004)
    dots = mat("Dots", "#fffaf5")
    prof = body[1:8]

    def body_r(y):
        for (r0, y0), (r1, y1) in zip(prof, prof[1:]):
            if y0 <= y <= y1:
                return lerp(r0, r1, (y - y0) / (y1 - y0))
        return 0.05
    for k, (deg, y) in enumerate([(20, 0.04), (65, 0.075), (110, 0.045), (150, 0.08), (200, 0.05), (245, 0.08),
                                  (290, 0.045), (330, 0.08), (95, 0.1), (250, 0.1), (5, 0.095)]):
        a = radians(deg)
        r = body_r(TY + y) + 0.0005
        c = cylp(r, a, TY + y, (tx, 0, tz))
        leaf(f"dot_{k}", c, (0, 1, 0), (cos(a), 0, sin(a)), (0.0075, 0.0018, 0.0075), dots, ink=0, segs=10)

    # cups on saucers
    cup = [(0, 0.0), (0.02, 0.0), (0.03, 0.006), (0.036, 0.022), (0.039, 0.042), (0.035, 0.043), (0.032, 0.024),
           (0.022, 0.011), (0, 0.01)]
    saucer = [(0, 0), (0.028, 0), (0.033, 0.003), (0.05, 0.009), (0.054, 0.013), (0.049, 0.013), (0.032, 0.007),
              (0, 0.007)]
    tea = mat("Tea", "#c8814a")
    for i, (cx, cz, ry) in enumerate([(0.115, 0.064, 0.4), (0.12, -0.066, -0.9)]):
        lathe(f"saucer_{i}", saucer, china, at=(cx, TY, cz), steps=32, ink=0.004)
        ring(f"saucer_band_{i}", 0.044, 0.0025, (cx, TY + 0.0115, cz), accl, ink=0)
        lathe(f"cup_{i}", cup, china, at=(cx, TY + 0.007, cz), steps=32, ink=0.004)
        ring(f"cup_band_{i}", 0.0378, 0.0045, (cx, TY + 0.007 + 0.031, cz), accl, scale=(1, 1, 1.3), ink=0)
        cyl(f"tea_{i}", 0.031, 0.002, (cx, TY + 0.007 + 0.035, cz), tea, bevel=0, ink=0)
        hx, hz = rot2(0.043, 0, ry)
        ring(f"cup_handle_{i}", 0.011, 0.0035, (cx + hx, TY + 0.007 + 0.024, cz + hz), china,
              rot=(radians(90), 0, ry), ink=0.003)
    # teaspoon on the second saucer
    sx, sz = 0.12, -0.066
    ttube("spoon_handle", [(sx - 0.005, TY + 0.016, sz + 0.035), (sx + 0.03, TY + 0.016, sz + 0.03)], 0.0025,
          brass(), ink=0)
    leaf("spoon_bowl", (sx - 0.011, TY + 0.016, sz + 0.036), (-1, 0, 0.15), (0, 1, 0), (0.007, 0.003, 0.011),
         brass(), ink=0.002, segs=14)

    # sugar bowl and a couple of cubes
    bx, bz = -0.01, 0.09
    lathe("sugar_bowl", [(0, 0), (0.022, 0), (0.03, 0.006), (0.036, 0.02), (0.035, 0.036), (0, 0.036)], china,
          at=(bx, TY, bz), steps=32, ink=0.004)
    ring("sugar_band", 0.0362, 0.004, (bx, TY + 0.02, bz), accl, ink=0)
    lathe("sugar_lid", [(0, 0.034), (0.038, 0.034), (0.036, 0.04), (0.024, 0.048), (0, 0.05)], accl,
          at=(bx, TY, bz), steps=32, ink=0.004)
    _ball("sugar_knob", 0.009, (bx, TY + 0.057, bz), accl, ink=0.003, segs=16)
    sugar = mat("Sugar", "#ffffff")
    box("cube_0", (0.016, 0.016, 0.016), (0.045, TY + 0.008, 0.11), sugar, bevel=0.003, segs=1, ry=0.3, ink=0.003)
    box("cube_1", (0.016, 0.016, 0.016), (0.062, TY + 0.008, 0.1), sugar, bevel=0.003, segs=1, ry=-0.4, ink=0.003)
    return 0.006


def vase_flowers():
    """Glazed vase (r 0.07, h 0.2) holding tulips and daisies; about 0.45 m tall."""
    vase = mat("PotGlaze", "#9ec0ee")
    prof = [(0, 0), (0.046, 0), (0.06, 0.01), (0.069, 0.045), (0.068, 0.085), (0.056, 0.128), (0.04, 0.158),
            (0.033, 0.178), (0.036, 0.192), (0.042, 0.2), (0.036, 0.202), (0.029, 0.19), (0, 0.17)]
    lathe("vase", prof, vase, steps=40, ink=0.006)
    ring("vase_band", 0.0695, 0.004, (0, 0.065, 0), mat("Glaze", "#fffaf2"), ink=0)
    dots = mat("Glaze", "#fffaf2")
    for k in range(8):
        a = 2 * pi * k / 8 + 0.2
        leaf(f"vase_dot_{k}", cylp(0.0685, a, 0.088), (0, 1, 0), (cos(a), 0, sin(a)), (0.007, 0.002, 0.007), dots,
             ink=0, segs=10)

    stem = mat("Stem", "#6aa86f")
    leafm, leafd = mat("Leaf", "#6cc57c"), mat("LeafDark", "#4fa862")
    pink, yellow = mat("PetalPink", "#ff9eb8"), mat("PetalYellow", "#ffd56b")
    white, eye = mat("PetalWhite", "#fffdf7"), mat("DaisyEye", "#ffc23d")

    def stem_to(name, base, head, bend=(0, 0, 0)):
        mid = vadd(tuple(lerp(b, h, 0.5) for b, h in zip(base, head)), bend)
        path = smooth([base, (base[0] * 1.2, base[1] + 0.05, base[2] * 1.2), mid, head], 5)
        ttube(name, path, 0.0038, stem, ink=0.002, res=1)
        return vnorm(tuple(a - b for a, b in zip(path[-1], path[-3])))

    def tulip(i, base, head, m):
        d = stem_to(f"tulip_stem_{i}", base, head)
        c = vadd(head, d, 0.022)
        ref = (1, 0, 0) if abs(d[0]) < 0.9 else (0, 0, 1)
        u = vnorm(cross(d, ref))
        v = cross(d, u)
        for k in range(5):
            a = 2 * pi * k / 5
            out = vadd(tuple(x * cos(a) for x in u), tuple(x * sin(a) for x in v))
            along = vnorm(vadd(d, out, 0.18))
            leaf(f"tulip_{i}_{k}", vadd(c, out, 0.011), along, out, (0.0155, 0.0055, 0.028), m, ink=0.003, segs=12)
        _ball(f"tulip_heart_{i}", 0.013, c, m, ink=0, segs=16)

    def daisy(i, base, head, face):
        stem_to(f"daisy_stem_{i}", base, head)
        f = vnorm(face)
        u = vnorm(cross(f, (0, 0, 1) if abs(f[2]) < 0.9 else (1, 0, 0)))
        v = cross(f, u)
        for k in range(13):
            a = 2 * pi * k / 13
            out = vadd(tuple(x * cos(a) for x in u), tuple(x * sin(a) for x in v))
            leaf(f"daisy_{i}_{k}", vadd(vadd(head, out, 0.019), f, -0.002), out, f, (0.0062, 0.0022, 0.0145), white,
                 ink=0.0022, segs=10)
        leaf(f"daisy_eye_{i}", vadd(head, f, 0.002), f, (0, 1, 0), (0.0105, 0.0105, 0.006), eye, ink=0.003,
             segs=16)

    tulip(0, (0.004, 0.17, -0.004), (0.01, 0.405, -0.01), pink)
    tulip(1, (-0.008, 0.17, 0.0), (-0.075, 0.36, -0.02), yellow)
    tulip(2, (0.008, 0.17, 0.004), (0.085, 0.345, -0.03), pink)
    tulip(3, (0.0, 0.17, -0.008), (-0.02, 0.33, -0.085), yellow)
    daisy(0, (0.004, 0.17, 0.006), (0.045, 0.37, 0.045), (0.3, 0.6, 0.75))
    daisy(1, (-0.006, 0.17, 0.006), (-0.05, 0.315, 0.06), (-0.45, 0.45, 0.75))
    daisy(2, (0.006, 0.17, 0.0), (0.1, 0.29, 0.035), (0.75, 0.45, 0.45))
    daisy(3, (-0.006, 0.17, -0.004), (-0.1, 0.3, 0.025), (-0.55, 0.5, 0.65))
    # long leaves arching out of the neck
    for k, (a, L) in enumerate([(30, 0.12), (150, 0.13), (260, 0.11), (330, 0.1), (95, 0.09)]):
        a = radians(a)
        out = (cos(a), 0, sin(a))
        along = vnorm(vadd(out, (0, 1.4, 0)))
        leaf(f"blade_{k}", vadd(vadd((0, 0.19, 0), out, 0.03), along, L * 0.45), along, out, (0.017, 0.004, L / 2),
             leafm if k % 2 else leafd, ink=0.003, segs=12)
    # buds of baby's breath
    for k in range(5):
        a = 2 * pi * k / 5 + 0.3
        p = cylp(random.uniform(0.05, 0.09), a, random.uniform(0.26, 0.31))
        ttube(f"bud_stem_{k}", [cylp(0.01, a, 0.18), p], 0.0016, stem, ink=0, res=1)
        for j in range(3):
            q = vadd(p, (0.006 * cos(j * 2.1 + k), 0.004 * j, 0.006 * sin(j * 2.1 + k)))
            _ball(f"bud_{k}_{j}", 0.0048, q, white, ink=0.0015, segs=10)
    return 0.006


def candles():
    """Brass dish with three pillar candles of different heights, each with a glowing flame."""
    wax = mat("Wax", "#fff3e0")
    lathe("dish", [(0, 0), (0.09, 0), (0.104, 0.008), (0.11, 0.018), (0.106, 0.021), (0.097, 0.014),
                   (0.08, 0.01), (0, 0.01)], brass(), steps=48, ink=0.004)
    wick, flame = mat("Wick", "#3a2a4a"), mat("Glow", "#ffcf7a")
    for i, (x, z, r, h) in enumerate([(-0.03, -0.022, 0.033, 0.15), (0.037, -0.027, 0.03, 0.105),
                                      (0.006, 0.04, 0.028, 0.068)]):
        y0 = 0.01
        prof = [(0, y0), (r, y0), (r, y0 + h - 0.007), (r - 0.003, y0 + h), (r - 0.008, y0 + h - 0.002),
                (r - 0.014, y0 + h - 0.006), (0, y0 + h - 0.007)]
        lathe(f"candle_{i}", prof, wax, at=(x, 0, z), steps=32, ink=0.0035)
        for k in range(2):  # wax drips
            a = radians(60 + 140 * k + 40 * i)
            L = 0.012 + 0.008 * ((i + k) % 2)
            leaf(f"drip_{i}_{k}", cylp(r - 0.0005, a, y0 + h - 0.004 - L, (x, 0, z)), (0, 1, 0), (cos(a), 0, sin(a)),
                 (0.0055, 0.003, L), wax, ink=0.002, segs=10)
        top = y0 + h - 0.006
        ttube(f"wick_{i}", [(x, top, z), (x, top + 0.008, z), (x + 0.0025, top + 0.014, z)], 0.0016, wick, ink=0)
        s = 1.0 if i == 0 else 0.9
        fl = [(0, 0), (0.006, 0.004), (0.0095, 0.012), (0.009, 0.02), (0.0065, 0.028), (0.003, 0.035), (0, 0.04)]
        lathe(f"flame_{i}", [(rr * s, yy * s) for rr, yy in fl], flame, at=(x + 0.002, top + 0.01, z), steps=20, ink=0)
    return 0.006


def typewriter():
    """Retro typewriter, about 0.34 x 0.15 x 0.3, with a sheet of paper in the roller."""
    acc, accl = mat("Accent", "#7fd6c8"), mat("AccentLight", "#bfeee6")
    dark = mat("Platen", "#4a3d5a")
    cap, rim = mat("KeyCap", "#fff6e6"), mat("KeyRim", "#5b4a6b")
    W = 0.32
    # body: a wedge with a sloped keyboard deck (side profile in z, y)
    prof = [(-0.13, 0.008), (0.15, 0.008), (0.15, 0.032), (0.058, 0.078), (-0.02, 0.098), (-0.13, 0.098)]
    xslab("body", prof, -W / 2, W, acc, bevel=0.012, segs=3)
    for x in (-0.14, 0.14):
        for z in (-0.11, 0.13):
            cyl(f"foot_{x}_{z}", 0.014, 0.012, (x, 0.006, z), rim, bevel=0.004, ink=0.003)
    # keys in four stepped rows on the deck
    slope = lambda z: 0.032 + (0.15 - z) * (0.046 / 0.092)
    for row, (z, n) in enumerate([(0.128, 10), (0.104, 10), (0.08, 9), (0.056, 8)]):
        sy = slope(z)
        ytop = sy + 0.02 + row * 0.006
        for k in range(n):
            x = (k - (n - 1) / 2) * 0.027 + (0.006 if row % 2 else 0)
            cyl(f"key_stem_{row}_{k}", 0.0028, ytop - sy + 0.01, (x, (sy + ytop) / 2 - 0.005, z), rim, verts=6,
                bevel=0, ink=0)
            cyl(f"key_rim_{row}_{k}", 0.0112, 0.006, (x, ytop, z), rim, verts=12, bevel=0, ink=0.0025)
            cyl(f"key_cap_{row}_{k}", 0.0094, 0.004, (x, ytop + 0.0035, z), cap, verts=12, bevel=0, ink=0)
    box("spacebar", (0.17, 0.01, 0.014), (0, 0.05, 0.152), cap, bevel=0.004, ink=0.003)
    for x in (-0.06, 0.06):
        cyl(f"space_stem_{x}", 0.003, 0.02, (x, 0.04, 0.148), rim, verts=8, bevel=0, ink=0)
    # deck details: type basket slot, ribbon spools, badge
    xslab("basket", [(0.0, 0.0985), (-0.045, 0.0985), (-0.045, 0.1), (0.0, 0.1)], -0.08, 0.16, dark, ink=0)
    for x in (-0.1, 0.1):
        cyl(f"spool_{x}", 0.03, 0.012, (x, 0.104, -0.035), accl, bevel=0.004, ink=0.004)
        cyl(f"spool_hub_{x}", 0.01, 0.006, (x, 0.112, -0.035), dark, bevel=0.002, ink=0)
    box("badge", (0.06, 0.016, 0.004), (0, 0.083, 0.054), brass(), bevel=0.002,
        rot=(radians(-27), 0, 0), ink=0.002)
    # carriage: rail, platen roller with knobs, paper rest and return lever
    box("carriage", (0.3, 0.028, 0.07), (0, 0.112, -0.085), accl, bevel=0.01, ink=0.005)
    cyl("platen", 0.03, 0.3, (0, 0.14, -0.085), dark, rot=(0, radians(90), 0), bevel=0.004, ink=0.005)
    for s in (-1, 1):
        cyl(f"platen_knob_{s}", 0.024, 0.024, (s * 0.165, 0.14, -0.085), cap, rot=(0, radians(90), 0), bevel=0.006,
            ink=0.004)
        cyl(f"platen_cap_{s}", 0.012, 0.006, (s * 0.18, 0.14, -0.085), dark, rot=(0, radians(90), 0), bevel=0.002,
            ink=0)
    box("paper_rest", (0.26, 0.06, 0.006), (0, 0.168, -0.137), accl, bevel=0.003, rot=(radians(-18), 0, 0), ink=0.004)  # behind the sheet
    ttube("return_lever", [(-0.15, 0.15, -0.07), (-0.172, 0.168, -0.05), (-0.18, 0.172, -0.012)], 0.0045, brass(),
          ink=0.003)
    _ball("lever_tip", 0.009, (-0.18, 0.172, -0.01), brass(), ink=0.003, segs=16)
    # the sheet of paper, tilted back, with a few typed lines
    tilt = radians(-12)
    py0, ph = 0.13, 0.15
    cy_, cz_ = py0 + ph / 2 * cos(tilt), -0.1 + ph / 2 * sin(tilt)
    box("paper", (0.2, ph, 0.002), (0, cy_, cz_), mat("Paper", "#fffdf7"), bevel=0, rot=(tilt, 0, 0), ink=0.003)
    inkl = mat("TypedInk", "#9a90b0")
    for k, L in enumerate([0.12, 0.15, 0.13, 0.08, 0.14]):
        yy = 0.12 - k * 0.018
        y_, z_ = py0 + yy * cos(tilt), -0.1 + yy * sin(tilt) + 0.0012
        box(f"typed_{k}", (L, 0.005, 0.0008), (-0.07 + L / 2, y_, z_), inkl, bevel=0, rot=(tilt, 0, 0), ink=0)
    return 0.006


def radio():
    """Retro tabletop radio, about 0.34 x 0.22 x 0.15: grille, dial window, brass knobs and a carry handle."""
    acc = mat("Accent", "#ff9e7a")
    cream = mat("Grille", "#fff3e0")
    dark = mat("GrilleBack", "#5b4a6b")
    W, H, D = 0.34, 0.2, 0.15
    y0 = 0.012
    box("body", (W, H, D), (0, y0 + H / 2, 0), acc, bevel=0.03, segs=5)
    FZ = D / 2
    for x in (-0.13, 0.13):
        for z in (-0.05, 0.05):
            _ball(f"foot_{x}_{z}", 0.014, (x, 0.012, z), dark, scale=(1, 1, 0.8), ink=0.003, segs=16)
    # speaker grille (left): dark recess with cream slats in a cream surround
    gx, gy, gw, gh = -0.055, y0 + 0.1, 0.13, 0.11
    box("grille_frame", (gw + 0.02, gh + 0.02, 0.012), (gx, gy, FZ - 0.001), cream, bevel=0.008, ink=0.004)
    box("grille_back", (gw - 0.012, gh - 0.012, 0.004), (gx, gy, FZ + 0.004), dark, bevel=0, ink=0)
    for k in range(7):
        y = gy - gh / 2 + 0.017 + k * (gh - 0.034) / 6
        cyl(f"slat_{k}", 0.0055, gw - 0.016, (gx, y, FZ + 0.0065), cream, rot=(0, radians(90), 0), verts=12,
            bevel=0.001, ink=0.0025)
    # dial window (right top) with ticks and a needle
    dx, dy = 0.095, y0 + 0.132
    box("dial_bezel", (0.08, 0.045, 0.01), (dx, dy, FZ), brass(), bevel=0.006, ink=0.004)
    box("dial_face", (0.066, 0.03, 0.004), (dx, dy, FZ + 0.004), mat("Dial", "#fff7d6"), bevel=0.002, ink=0)
    tick = mat("DialTick", "#8a7fa0")
    for k in range(9):
        box(f"tick_{k}", (0.0018, 0.008 if k % 2 == 0 else 0.005, 0.001), (dx - 0.028 + k * 0.007, dy + 0.006, FZ + 0.0065),
            tick, bevel=0, ink=0)
    box("needle", (0.0025, 0.026, 0.001), (dx + 0.008, dy, FZ + 0.0072), mat("Needle", "#e0475f"), bevel=0, ink=0)
    # brass knobs with grip ridges
    for i, kx in enumerate((dx - 0.025, dx + 0.025)):
        ky = y0 + 0.07
        cyl(f"knob_base_{i}", 0.021, 0.008, (kx, ky, FZ + 0.002), mat("BrassDark", "#c4934a"), rot=(radians(90), 0, 0),
            bevel=0.002, ink=0.003)
        cyl(f"knob_{i}", 0.017, 0.022, (kx, ky, FZ + 0.012), brass(), rot=(radians(90), 0, 0), verts=24,
            bevel=0.005, ink=0.004)
        box(f"knob_mark_{i}", (0.003, 0.011, 0.002), (kx, ky + 0.007, FZ + 0.023), dark, bevel=0, ink=0)
    # carry handle (leather strap on brass lugs) and a telescopic antenna
    leather = mat("Leather", "#8a5234")
    top = y0 + H
    for s in (-1, 1):
        cyl(f"lug_{s}", 0.012, 0.02, (s * 0.115, top + 0.004, 0), brass(), bevel=0.004, ink=0.003)
    ttube("handle", smooth([(-0.115, top + 0.012, 0), (-0.09, top + 0.055, 0), (0, top + 0.07, 0),
                            (0.09, top + 0.055, 0), (0.115, top + 0.012, 0)], 5), 0.0085, leather, ink=0.004)
    ttube("antenna", [(0.15, top - 0.005, -0.05), (0.2, top + 0.09, -0.07)], [0.004, 0.0025], mat("Metal", "#c9c2d6"),
          ink=0.002)
    _ball("antenna_tip", 0.006, (0.2, top + 0.09, -0.07), mat("Metal", "#c9c2d6"), ink=0.002, segs=10)
    return 0.007


def cactus():
    """Tiny potted barrel cactus (about 0.22 tall) with two arms and a pink flower."""
    pot, rimm = mat("Pot", "#e58e65"), mat("PotRim", "#c9714c")
    green = mat("Cactus", "#7cc98a")
    lathe("pot", [(0, 0), (0.046, 0), (0.05, 0.004), (0.058, 0.06), (0, 0.06)], pot, steps=40, ink=0.004)
    lathe("pot_rim", [(0, 0.056), (0.064, 0.056), (0.067, 0.06), (0.067, 0.083), (0.063, 0.087), (0.056, 0.087),
                      (0.054, 0.076), (0, 0.076)], rimm, steps=40, ink=0.004)
    cyl("soil", 0.055, 0.006, (0, 0.077, 0), mat("Soil", "#6b4a3a"), bevel=0, ink=0)
    peb = mat("Pebble", "#f3ece4")
    for k, (a, r) in enumerate([(0.6, 0.044), (2.4, 0.046), (4.1, 0.043)]):
        _ball(f"pebble_{k}", 0.007, cylp(r, a, 0.081), peb, scale=(1, 1, 0.6), ink=0.002, segs=10)
    RB, YC, HB = 0.05, 0.128, 0.058
    prof = [(0, YC - HB)] + [(RB * cos(t), YC + HB * sin(t)) for t in [radians(-80 + 160 * k / 12) for k in range(13)]]
    prof += [(0, YC + HB)]
    lathe("barrel", prof, green, steps=60, ribs=12, rib=0.16, ink=0.004)

    def arm(name, x, yc, r, h, tilt_side):
        p = [(0, yc - h)] + [(r * cos(t), yc + h * sin(t)) for t in [radians(-80 + 160 * k / 10) for k in range(11)]]
        p += [(0, yc + h)]
        lathe(name, p, green, at=(x, 0, 0.0), steps=32, ribs=8, rib=0.18, ink=0.0035)
        leaf(f"{name}_elbow", (x - tilt_side * 0.016, yc - h * 0.55, 0), (tilt_side, -0.3, 0), (0, 1, 0),
             (r * 0.85, r * 0.85, 0.022), green, ink=0.0035, segs=20)

    arm("arm_r", 0.066, 0.15, 0.019, 0.032, 1)
    arm("arm_l", -0.062, 0.125, 0.015, 0.024, -1)
    spine = mat("Spine", "#fffaf0")
    for k in range(12):
        a = 2 * pi * k / 12
        for j, t in enumerate((radians(-12), radians(36)) if k % 2 else (radians(12), radians(55))):
            r = RB * cos(t) + 0.002
            _ball(f"spine_{k}_{j}", 0.003, (r * cos(a), YC + HB * sin(t), r * sin(a)), spine, ink=0, segs=10)
    pink = mat("PetalPink", "#ff8fb1")
    top = YC + HB
    for k in range(7):
        a = 2 * pi * k / 7
        out = (cos(a), 0, sin(a))
        along = vnorm(vadd(out, (0, 0.9, 0)))
        leaf(f"petal_{k}", vadd(vadd((0, top - 0.002, 0), out, 0.009), along, 0.011), along, out,
             (0.0085, 0.003, 0.015), pink, ink=0.0025, segs=14)
    _ball("flower_eye", 0.007, (0, top + 0.006, 0), mat("FlowerEye", "#ffd56b"), ink=0.002, segs=14)
    for k in range(5):  # bud on the arm
        a = 2 * pi * k / 5
        out = (cos(a), 0, sin(a))
        leaf(f"bud_{k}", vadd((0.066, 0.183, 0), out, 0.004), vnorm(vadd(out, (0, 1.4, 0))), out,
             (0.005, 0.002, 0.008), pink, ink=0.002, segs=10)
    return 0.004


def teddy():
    """Sitting teddy bear, about 0.32 tall, facing +z, with a ribbon bow."""
    fur, light = mat("Fur", "#c98a5a"), mat("FurLight", "#f1cfa5")
    dark, shine = mat("Bead", "#2a1f33"), mat("GlowEye", "#ffffff")
    acc = mat("Accent", "#f4a6b8")
    _ball("body", 1, (0, 0.1, 0), fur, scale=(0.085, 0.077, 0.098), segs=28)
    leaf("belly", (0, 0.092, 0.05), (0, 1, 0), (0, 0, 1), (0.055, 0.033, 0.064), light, ink=0.004, segs=20)
    for s in (-1, 1):
        leaf(f"leg_{s}", (s * 0.056, 0.038, 0.06), (s * 0.3, 0.05, 1), (0, 1, 0), (0.037, 0.034, 0.062), fur, segs=20)
        leaf(f"pad_{s}", (s * 0.073, 0.042, 0.118), (0, 1, 0), (s * 0.3, 0, 1), (0.025, 0.008, 0.028), light, ink=0.003,
             segs=16)
        leaf(f"arm_{s}", (s * 0.083, 0.11, 0.035), (s * 0.35, -1, 0.55), (s, 0, 0), (0.029, 0.027, 0.056), fur,
             segs=20)
    HY, HZ, HR = 0.232, 0.008, 0.09
    n0 = nmesh()
    _ball("head", HR, (0, HY, HZ), fur, scale=(1.04, 0.95, 0.93), segs=32)

    def on_head(x, y, out=0.0):
        rx, ry, rz = HR * 1.04, HR * 0.93, HR * 0.95
        k = 1 - (x / rx) ** 2 - ((y - HY) / ry) ** 2
        return HZ + rz * math.sqrt(max(k, 0)) + out

    for s in (-1, 1):
        ex, ey = s * 0.062, HY + 0.068
        leaf(f"ear_{s}", (ex, ey, HZ - 0.004), (s * 0.4, 1, 0), (0, 0, 1), (0.034, 0.02, 0.032), fur, segs=16)
        leaf(f"ear_in_{s}", (ex * 0.98, ey - 0.002, HZ + 0.013), (s * 0.4, 1, 0), (0, 0, 1), (0.021, 0.006, 0.02),
             light, ink=0, segs=20)
        x, y = s * 0.034, HY + 0.018
        z = on_head(x, y, -0.002)
        leaf(f"eye_{s}", (x, y, z), (0, 1, 0), (x * 1.2, 0, 1), (0.0105, 0.006, 0.012), dark, ink=0, segs=18)
        _ball(f"eye_shine_{s}", 0.0035, (x - 0.003, y + 0.004, z + 0.005), shine, ink=0, segs=10)
        x, y = s * 0.058, HY - 0.018
        leaf(f"cheek_{s}", (x, y, on_head(x, y, -0.003)), (1, 0, 0), (x * 1.6, 0, 1), (0.009, 0.004, 0.014),
             mat("Blush", "#ffa9a0"), ink=0, segs=16)
    leaf("muzzle", (0, HY - 0.024, HZ + 0.072), (1, 0, 0), (0, 0.1, 1), (0.03, 0.034, 0.042), light, segs=28)
    leaf("nose", (0, HY - 0.012, HZ + 0.104), (1, 0, 0), (0, 0.5, 1), (0.01, 0.009, 0.015), dark, ink=0, segs=18)
    _ball("nose_shine", 0.003, (-0.005, HY - 0.006, HZ + 0.112), shine, ink=0, segs=10)

    def on_muzzle(x, y):
        k = 1 - (x / 0.042) ** 2 - ((y - (HY - 0.024)) / 0.03) ** 2
        return HZ + 0.072 + 0.034 * math.sqrt(max(k, 0)) + 0.0008
    mpts = [(0, HY - 0.02), (0, HY - 0.032), (-0.008, HY - 0.038), (-0.015, HY - 0.035)]
    ttube("mouth", [(x, y, on_muzzle(x, y)) for x, y in mpts], 0.0018, dark, ink=0)
    ttube("mouth_r", [(-x, y, on_muzzle(-x, y)) for x, y in mpts[1:]], 0.0018, dark, ink=0)
    group("head_root", made_since(n0), (0, 0.17, 0), rz=radians(-7))
    # ribbon bow at the neck
    by, bz = 0.158, 0.068
    ring("collar", 0.062, 0.006, (0, by, -0.002), acc, scale=(1, 1.05, 1), ink=0.003)
    for s in (-1, 1):
        ring(f"bow_{s}", 0.02, 0.007, (s * 0.022, by + 0.004, bz + 0.004), acc,
              rot=(radians(90), radians(-s * 20), 0), scale=(1.45, 1, 1), ink=0.003)
        ttube(f"bow_tail_{s}", [(s * 0.004, by - 0.004, bz + 0.006), (s * 0.016, by - 0.025, bz + 0.012),
                                (s * 0.022, by - 0.045, bz + 0.01)], [0.0065, 0.006, 0.005], acc, ink=0.003)
    _ball("bow_knot", 0.01, (0, by + 0.002, bz + 0.008), acc, ink=0.003, segs=16)
    # little stitched patch on the tummy
    leaf("patch", (0.025, 0.07, 0.086), (0, 1, 0.2), (0.3, 0, 1), (0.014, 0.003, 0.014), mat("Patch", "#9ec0ee"),
         ink=0.002, segs=16)
    stitch = mat("Stitch", "#fffaf5")
    for j, a in enumerate((radians(45), radians(-45))):
        leaf(f"stitch_{j}", (0.025, 0.07, 0.0895), (cos(a), sin(a), 0), (0.3, 0, 1), (0.0012, 0.0008, 0.008),
             stitch, ink=0, segs=8)
    return 0.006


def slippers():
    """A pair of fluffy slide slippers side by side, toes slightly apart (footprint about 0.32 x 0.3)."""
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffd0e0")
    lining, fluff = mat("Lining", "#fff3e6"), mat("Pompom", "#fffaf5")

    def foot_outline(sgn, n=40):
        pts = []
        for k in range(n):
            t = 2 * pi * k / n
            z = 0.128 * cos(t)
            w = 0.05 if z > 0 else 0.042
            w += 0.004 * sin(t) * sgn * (1 if z > 0 else 0)  # slight big-toe bulge
            pts.append((w * sin(t), z))
        return pts

    def slipper(tag, sgn):
        n0 = nmesh()
        prism(f"sole_{tag}", foot_outline(sgn), 0, 0.024, acc, bevel=0.009, ink=0.005)
        prism(f"insole_{tag}", [(x * 0.84, z * 0.9) for x, z in foot_outline(sgn)], 0.024, 0.005, lining, bevel=0.002,
              ink=0)
        HC, HL, HW, HH, CUT = 0.042, 0.086, 0.053, 0.043, -0.042  # hood centre z, half length/width/height, cut
        cut_ball(f"hood_{tag}", (0, 0.024, HC), (HW, HH, HL), accl, mat("SlipperInside", "#d9b8b0"),
                 [((0, 0, CUT), (0, 0, 1)), ((0, -0.003, 0), (0, 1, 0))])
        k = math.sqrt(1 - (CUT / HL) ** 2)
        ttube(f"cuff_{tag}", [(HW * k * cos(t), 0.024 + HH * k * sin(t), HC + CUT)
                              for t in [radians(2 + 176 * j / 22) for j in range(23)]], 0.0115, fluff, ink=0.004, res=3)
        _ball(f"pom_{tag}", 0.025, (0, 0.024 + HH * 0.95, HC + 0.028), fluff, scale=(1, 1, 0.92), ink=0.004,
              segs=24)
        return made_since(n0)

    g = group("slipper_l_root", slipper("l", -1), (0, 0, 0), ry=radians(9))
    g.location = P(-0.078, 0, 0.0)
    g = group("slipper_r_root", slipper("r", 1), (0, 0, 0), ry=radians(-7))
    g.location = P(0.08, 0, 0.022)
    return 0.006


def lantern():
    """Floor lantern, about 0.45 tall: metal frame with open arched sides, a candle inside, ring handle."""
    metal = mat("Metal", "#5b4a6b")
    S = 0.2
    for x in (-1, 1):
        for z in (-1, 1):
            _ball(f"foot_{x}_{z}", 0.014, (x * 0.082, 0.01, z * 0.082), metal, scale=(1, 1, 0.75), ink=0.004, segs=16)
    box("base", (S, 0.026, S), (0, 0.025, 0), metal, bevel=0.008)
    box("base_top", (S - 0.03, 0.008, S - 0.03), (0, 0.042, 0), mat("MetalLight", "#7a6a8c"), bevel=0.003, ink=0)
    y0, y1 = 0.038, 0.29
    for x in (-1, 1):
        for z in (-1, 1):
            box(f"post_{x}_{z}", (0.018, y1 - y0, 0.018), (x * (S / 2 - 0.012), (y0 + y1) / 2, z * (S / 2 - 0.012)), metal,
                bevel=0.004)
    box("top_plate", (S + 0.01, 0.018, S + 0.01), (0, y1 + 0.006, 0), metal, bevel=0.006)
    # arches on each side
    for side in range(4):
        a = side * pi / 2
        pts = []
        for k in range(15):
            t = pi * k / 14
            u = -0.077 * cos(t)
            v = y1 - 0.045 + 0.035 * sin(t) - 0.035
            pts.append((u, v))
        nx_, nz_ = sin(a), cos(a)
        world = [(u * cos(a) + (S / 2 - 0.012) * nx_, v, -u * sin(a) + (S / 2 - 0.012) * nz_) for u, v in pts]
        tube(f"arch_{side}", world, 0.0045, metal, ink=0.003)
        lo = [(u * cos(a) + (S / 2 - 0.012) * nx_, 0.085, -u * sin(a) + (S / 2 - 0.012) * nz_) for u in (-0.08, 0.08)]
        tube(f"rail_{side}", lo, 0.004, metal, ink=0.003)
    roof = cyl("roof", 0.152, 0.065, (0, y1 + 0.047, 0), metal, r2=0.03, verts=4, ry=radians(45), bevel=0.006)
    cyl("roof_cap", 0.03, 0.014, (0, y1 + 0.086, 0), metal, bevel=0.004)
    _ball("finial", 0.017, (0, y1 + 0.103, 0), brass(), ink=0.004, segs=18)
    ring("handle", 0.038, 0.0065, (0, y1 + 0.152, 0), metal, rot=(radians(90), 0, 0), ink=0.004)
    # candle
    wax = mat("Wax", "#fff3e0")
    cyl("candle_dish", 0.042, 0.008, (0, 0.05, 0), brass(), bevel=0.003, ink=0.003)
    lathe("candle", [(0, 0.054), (0.03, 0.054), (0.03, 0.142), (0.027, 0.148), (0.02, 0.145), (0, 0.143)], wax,
          steps=32, ink=0.004)
    leaf("drip", cylp(0.0295, 1.2, 0.13), (0, 1, 0), (cos(1.2), 0, sin(1.2)), (0.006, 0.003, 0.014), wax, ink=0.002,
         segs=10)
    ttube("wick", [(0, 0.143, 0), (0, 0.152, 0), (0.002, 0.157, 0)], 0.0016, mat("Wick", "#3a2a4a"), ink=0)
    fl = [(0, 0), (0.008, 0.005), (0.012, 0.015), (0.011, 0.026), (0.008, 0.036), (0.0035, 0.045), (0, 0.05)]
    lathe("flame", fl, mat("Glow", "#ffcf7a"), at=(0.002, 0.15, 0), steps=20, ink=0)
    return 0.007


def stack_crates():
    """Two slatted wooden crates: the lower one lies open to the front holding records and books,
    the upper one stands open-topped, a little twisted, with a rolled blanket leaning out."""
    w, wl, wd = wood(), mat("WoodLight", "#e6b48a"), wood_dark()
    accl, acc = mat("AccentLight", "#ffd0e0"), mat("Accent", "#f48fb1")
    W, H, D = 0.5, 0.35, 0.35
    T = 0.018
    # ---- lower crate, open to the front (+z)
    for k in range(3):  # top and bottom boards (run along x)
        z = -D / 2 + 0.05 + k * 0.125
        box(f"lo_bottom_{k}", (W, T, 0.1), (0, T / 2, z), w if k % 2 else wl, bevel=0.004)
        box(f"lo_top_{k}", (W, T, 0.1), (0, H - T / 2, z), wl if k % 2 else w, bevel=0.004)
    for s in (-1, 1):
        x = s * (W / 2 - T / 2)
        for k in range(3):
            y = T + 0.05 + k * 0.105
            box(f"lo_side_{s}_{k}", (T, 0.08, D), (x, y, 0), w if k % 2 else wl, bevel=0.004)
        for z in (-D / 2 + 0.02, D / 2 - 0.02):
            box(f"lo_post_{s}_{z}", (T + 0.004, H - 2 * T, 0.04), (x, H / 2, z), wd, bevel=0.004)
        box(f"lo_grip_{s}", (0.004, 0.022, 0.1), (s * (W / 2 + 0.0), T + 0.05 + 2 * 0.105, 0), mat("Hole", "#5a3a2e"),
            bevel=0.002, ink=0)
    for k in range(3):
        y = T + 0.05 + k * 0.105
        box(f"lo_back_{k}", (W - 2 * T, 0.08, T), (0, y, -D / 2 + T / 2), wd, bevel=0.004)
    # records: sleeves leaning in the left half, one disc peeking out
    books = [mat(f"Book{i}", c) for i, c in enumerate(BOOK_COLORS)]
    for k in range(7):
        x = -0.2 + k * 0.022
        lean = radians(-12 + k * 2)
        box(f"record_{k}", (0.008, 0.28, 0.28), (x, T + 0.142, 0.0), books[(k * 3 + 1) % len(books)], bevel=0.002,
            rot=(0, lean, 0), ink=0.003)
    cyl("vinyl", 0.13, 0.004, (-0.2 + 3 * 0.022 + 0.011, T + 0.18, 0.04), mat("Vinyl", "#3a2a4a"), rot=(0, radians(90), 0),
        verts=40, bevel=0.001, ink=0.003)
    cyl("vinyl_label", 0.04, 0.0055, (-0.2 + 3 * 0.022 + 0.011, T + 0.18, 0.04), mat("VinylLabel", "#ffd56b"),
        rot=(0, radians(90), 0), verts=24, bevel=0, ink=0)
    # books standing in the right half, spines facing out
    x = 0.0
    for k in range(5):
        bw = random.uniform(0.03, 0.042)
        bh = random.uniform(0.2, 0.27)
        box(f"book_{k}", (bw, bh, 0.22), (x + bw / 2 + 0.01, T + bh / 2, 0.02), books[(k * 5 + 2) % len(books)],
            bevel=0.004, ink=0.004)
        box(f"book_band_{k}", (bw + 0.001, 0.012, 0.221), (x + bw / 2 + 0.01, T + bh * 0.78, 0.02), mat("Gold", "#f6c453"),
            bevel=0, ink=0)
        x += bw + 0.003
    # ---- upper crate, open top, twisted a little and shifted
    n0 = nmesh()
    Y = H
    for k in range(3):
        z = -D / 2 + 0.05 + k * 0.125
        box(f"up_bottom_{k}", (W, T, 0.1), (0, Y + T / 2, z), w if k % 2 else wl, bevel=0.004)
    for k in range(3):
        y = Y + T + 0.05 + k * 0.105
        for s in (-1, 1):
            box(f"up_front_{s}_{k}", (W, 0.08, T), (0, y, s * (D / 2 - T / 2)), wl if k % 2 else w, bevel=0.004)
            box(f"up_side_{s}_{k}", (T, 0.08, D - 2 * T), (s * (W / 2 - T / 2), y, 0), w if k % 2 else wl, bevel=0.004)
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(f"up_post_{sx}_{sz}", (0.04, H - T, 0.04), (sx * (W / 2 - 0.02), Y + T + (H - T) / 2 - 0.004, sz * (D / 2 - 0.02)),
                wd, bevel=0.005)
    box("up_grip_f", (0.1, 0.022, 0.004), (0, Y + T + 0.05 + 2 * 0.105, D / 2 + 0.0), mat("Hole", "#5a3a2e"), bevel=0.002,
        ink=0)
    # rolled blanket leaning in a corner, tied with a strap, and a poster roll
    tilt = radians(32)
    base = (-0.1, Y + T + 0.05, -0.02)
    d = (sin(tilt), cos(tilt), 0)
    L, R = 0.4, 0.085
    c = vadd(base, d, L / 2)
    cyl("blanket", R, L, c, accl, rot=(0, tilt, 0), verts=40, bevel=0.03, ink=0.007)
    endc = vadd(base, d, L)
    for k, (rr, m) in enumerate([(0.07, acc), (0.05, accl), (0.032, acc), (0.016, accl)]):
        ring(f"swirl_{k}", rr, 0.0055, vadd(endc, d, 0.0005), m, rot=(0, tilt, 0), ink=0)
    for k, t in enumerate((0.3, 0.72)):
        ring(f"tie_{k}", R + 0.004, 0.008, vadd(base, d, L * t), mat("Leather", "#8a5234"), rot=(0, tilt, 0),
              scale=(1, 1, 1.8), ink=0.003)
    cyl("poster", 0.03, 0.42, (0.16, Y + T + 0.2, 0.05), mat("Paper", "#fffdf7"), rot=(radians(-14), 0, radians(-6)),
        verts=24, bevel=0.006, ink=0.005)
    ring("poster_band", 0.031, 0.005, (0.161, Y + T + 0.26, 0.065), mat("String", "#e0475f"),
          rot=(radians(-14), 0, radians(-6)), ink=0)
    group("crate_top_root", made_since(n0), (0, Y, 0), ry=radians(-7)).location = P(0.035, Y, -0.015)
    return 0.009


ASSETS = {
    "pendant_lamp": pendant_lamp,
    "hanging_plant": hanging_plant,
    "corkboard": corkboard,
    "mirror": mirror,
    "bunting": bunting,
    "tea_set": tea_set,
    "vase_flowers": vase_flowers,
    "candles": candles,
    "typewriter": typewriter,
    "radio": radio,
    "cactus": cactus,
    "teddy": teddy,
    "slippers": slippers,
    "lantern": lantern,
    "stack_crates": stack_crates,
}

build_all({k: _lean(v, join=k in ("hanging_plant", "corkboard", "lantern", "candles")) for k, v in ASSETS.items()})
