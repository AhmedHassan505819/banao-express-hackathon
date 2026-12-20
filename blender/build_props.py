"""
Builds every Memory House prop in Blender and exports one GLB per prop.

    npm run props                 # all props
    npm run props -- diary bed    # only some

Conventions (in three.js terms, so the numbers match the website):
  * y is up, units are metres
  * small items are centred on x/z with their base at y = 0
  * furniture has its BACK at z = 0 and faces +z, so it can sit flush on a wall
Materials named "Accent" / "AccentLight" are recoloured per room (furniture) or per
memory (items) on the website, "Ink" is the outline shell, "Glow" renders unlit,
"Photo" receives the user's picture, and empties named *_pivot are hinges the site animates.
"""
import bmesh
import bpy
import math
import os
import random
import sys
from math import radians

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(args[0] if args else "public/models")
ONLY = set(args[1:])
INK = "#3a2a4a"
INK_SCALE = 0.7  # thinner outlines read as more refined next to soft lighting


# ---------------------------------------------------------------- helpers

def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(srgb_to_linear(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))


def mat(name, color):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    rgb = hex_rgb(color)
    m.diffuse_color = (*rgb, 1)
    try:
        m.use_nodes = True
    except Exception:
        pass
    bsdf = m.node_tree.nodes.get("Principled BSDF") if m.node_tree else None
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1)
        bsdf.inputs["Roughness"].default_value = 0.9
    return m


def P(x, y, z):
    """three.js position -> Blender (Blender is Z-up, front is -Y)."""
    return (x, -z, y)


def S(w, h, d):
    """three.js size (width, height, depth) -> Blender scale."""
    return (w, d, h)


def _finish(o, name, m, bevel, segs, ink, scale=None):
    o.name = name
    if scale:
        o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        b = o.modifiers.new("bevel", "BEVEL")
        b.width = bevel
        b.segments = segs
        b.limit_method = "ANGLE"
        b.angle_limit = radians(30)
    o.data.materials.append(m)
    if ink is not None:
        o["ink"] = ink
    return o


def pivot(name, at):
    """An empty at `at` (three.js coords); the website rotates it to open hinged parts."""
    bpy.ops.object.empty_add(type="PLAIN_AXES", radius=0.05, location=P(*at))
    o = bpy.context.active_object
    o.name = name
    bpy.context.view_layer.update()
    return o


def attach(parent, *children):
    bpy.context.view_layer.update()
    for c in children:
        c.parent = parent
        c.matrix_parent_inverse = parent.matrix_world.inverted()


def half_sphere(name, r, at, m, upper):
    """Open hemisphere shell (upper or lower half of a UV sphere)."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=40, ring_count=20, location=P(*at))
    o = bpy.context.active_object
    bm = bmesh.new()
    bm.from_mesh(o.data)
    kill = [v for v in bm.verts if (v.co.z < -1e-4 if upper else v.co.z > 1e-4)]
    bmesh.ops.delete(bm, geom=kill, context="VERTS")
    bm.to_mesh(o.data)
    bm.free()
    return _finish(o, name, m, 0, 0, None)


def plane(name, w, h, at, m, rot=(radians(90), 0, 0), ink=0):
    """A UV-mapped rectangle facing +z (three.js) by default."""
    bpy.ops.mesh.primitive_plane_add(size=1, location=P(*at), rotation=rot)
    return _finish(bpy.context.active_object, name, m, 0, 0, ink, (w, h, 1))


def box(name, size, at, m, bevel=0.015, segs=4, ry=0.0, rot=None, ink=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=P(*at), rotation=rot or (0, 0, ry))
    return _finish(bpy.context.active_object, name, m, bevel, segs, ink, S(*size))


def cyl(name, r, h, at, m, r2=None, verts=32, bevel=0.01, ry=0.0, rot=None, scale=None, ink=None):
    """Upright cylinder (or cone when r2 is given: r at the bottom, r2 at the top), centred on `at`."""
    kw = dict(vertices=verts, depth=h, location=P(*at), rotation=rot or (0, 0, ry))
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, **kw)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, **kw)
    return _finish(bpy.context.active_object, name, m, bevel, 2, ink, scale)


def sphere(name, r, at, m, scale=None, rot=(0, 0, 0), ink=None, loc_b=None):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=28, ring_count=14,
                                         location=loc_b or P(*at), rotation=rot)
    return _finish(bpy.context.active_object, name, m, 0, 0, ink, scale)


def torus(name, R, r, at, m, rot=(0, 0, 0), scale=None, ink=None):
    """Torus lying flat (ring around the vertical axis) unless rotated."""
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=40,
                                     minor_segments=12, location=P(*at), rotation=rot)
    return _finish(bpy.context.active_object, name, m, 0, 0, ink, scale)


def finalize(thickness):
    """Apply modifiers, smooth-by-angle shading, then add an inverted-hull ink outline."""
    ink = mat("Ink", INK)
    ink.use_backface_culling = True
    for o in [o for o in bpy.context.scene.objects if o.type == "MESH"]:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        for mod in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.ops.object.shade_smooth_by_angle(angle=radians(35))
        t = o.get("ink", thickness) * INK_SCALE
        if t <= 0:
            continue
        o.data.materials.append(ink)
        s = o.modifiers.new("ink", "SOLIDIFY")
        s.thickness = t
        s.offset = 1.0
        s.use_even_offset = True
        s.use_flip_normals = True
        s.use_rim = False
        s.material_offset = len(o.data.materials) - 1


def export(name):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{name}.glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_apply=True, export_yup=True)
    return path


def tube(name, pts, r, m, ink=0):
    """A round wire through three.js points (string-light cords, rockers, stems)."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = 3
    sp = cu.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (*P(*p), 1)
    o = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.active_object
    o.name = name
    o.data.materials.append(m)
    o["ink"] = ink
    return o


def prism(name, pts, y0, h, m, bevel=0.01, ink=None):
    """Extrude a flat outline (three.js x/z points) upward from y0 by h."""
    me = bpy.data.meshes.new(name)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bm = bmesh.new()
    vs = [bm.verts.new(P(x, y0, z)) for x, z in pts]
    f = bm.faces.new(vs)
    bmesh.ops.recalc_face_normals(bm, faces=[f])
    if f.normal.z < 0:
        f.normal_flip()
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    top = [e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=top, vec=(0, 0, h))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    return _finish(o, name, m, bevel, 3, ink)


def brass():
    return mat("Brass", "#e0b25a")


def heart_outline(width, n=64):
    pts = []
    for i in range(n):
        t = i * 2 * math.pi / n
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x, -y))
    k = width / 32
    zs = [p[1] for p in pts]
    mid = (max(zs) + min(zs)) / 2
    return [(x * k, (z - mid) * k) for x, z in pts]


# ---------------------------------------------------------------- shared palette

def wood():
    return mat("Wood", "#d79b6c")


def wood_dark():
    return mat("WoodDark", "#a66d48")


# ---------------------------------------------------------------- items

def rot2(ox, oz, ry):
    """Rotate a three.js x/z offset by ry around the vertical axis."""
    return ox * math.cos(ry) + oz * math.sin(ry), -ox * math.sin(ry) + oz * math.cos(ry)


def keepsake_box():
    """Gift-style keepsake box: quilted lid with pearl buttons, satin ribbon cross with a full bow and a tag,
    brass corners, an embossed heart on the front. The lid is hinged at its back bottom edge (lid_pivot)."""
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#fad3dc")
    rib, paper = mat("Ribbon", "#fffaf5"), mat("Paper", "#fffdf7")
    pearl = mat("Pearl", "#fff8f0")
    W, H, T = 0.48, 0.31, 0.026
    box("bottom", (W, T, W), (0, T / 2, 0), acc, bevel=0.01)
    box("wall_front", (W, H, T), (0, H / 2, W / 2 - T / 2), acc, bevel=0.01)
    box("wall_back", (W, H, T), (0, H / 2, -W / 2 + T / 2), acc, bevel=0.01)
    for s in (-1, 1):
        box(f"wall_{s}", (T, H, W - 2 * T + 0.002), (s * (W / 2 - T / 2), H / 2, 0), acc, bevel=0.01)
    box("lining", (W - 2 * T, 0.006, W - 2 * T), (0, T + 0.003, 0), mat("Lining", "#fff3e6"), bevel=0, ink=0)
    # plinth trim and brass corner caps at the foot
    PW = W + 0.016
    box("plinth", (PW, 0.034, PW), (0, 0.017, 0), accl, bevel=0.01)
    for sx in (-1, 1):
        for sz in (-1, 1):
            box(f"foot_corner_{sx}_{sz}", (0.05, 0.042, 0.05), (sx * (PW / 2 - 0.021), 0.021, sz * (PW / 2 - 0.021)),
                brass(), bevel=0.012, ink=0.004)
    # embossed heart on the front with a stitched outline
    hy = 0.165
    emb = prism("front_heart", _soft_heart(0.11, 48), 0, 0.007, accl, bevel=0.003, ink=0.004)
    emb.rotation_euler = (radians(90), 0, 0)
    emb.location = P(0, hy, W / 2)
    sp = _resample(_soft_heart(0.11, 160, 0.016), 0.0115)
    for i, (x, z) in enumerate(sp):
        nx_, nz_ = sp[(i + 1) % len(sp)]
        ang = math.atan2(nx_ - x, nz_ - z)
        b = box(f"stitch_{i}", (0.0025, 0.0062, 0.002), (x, hy - z, W / 2 + 0.0008), mat("Stitch", "#fffaf5"), bevel=0,
                rot=(0, -ang, 0), ink=0)

    # treasures inside, resting on crumpled tissue: a polaroid, a sealed envelope, a marble and a flower
    YT = H - 0.1
    _crumple("tissue", W - 2 * T - 0.004, W - 2 * T - 0.004, YT, mat("Tissue", "#fbe2c8"), amp=0.012, edge_rise=0.05,
             peaks=[(-0.19, -0.19, 0.015, 0.08), (0.19, 0.18, 0.012, 0.07)])
    _polaroid("polaroid", (-0.075, YT + 0.016, 0.04), 0.35, paper, mat("PhotoSky", "#8ecbff"), w=0.13,
              tilt=(radians(-4), radians(3)))
    box("envelope", (0.19, 0.01, 0.125), (0.07, YT + 0.018, -0.07), mat("Envelope", "#ffe7a8"),
        bevel=0.004, rot=(radians(3), radians(-3), -0.3), ink=0.003)
    cyl("wax_seal", 0.018, 0.007, (0.07, YT + 0.026, -0.07), mat("Wax", "#e0475f"), bevel=0.003, ink=0)
    sphere("marble", 0.026, (0.14, YT + 0.03, 0.12), mat("Marble", "#7fd6c8"))
    rose = mat("Rose", "#e86a85")
    for i, (dx, dz, r) in enumerate([(0, 0, 0.016), (0.012, 0.007, 0.012), (-0.011, 0.008, 0.012), (0.002, -0.013, 0.012)]):
        _ball(f"rose_{i}", r, (-0.13 + dx, YT + 0.03, -0.1 + dz), rose, scale=(1, 1, 0.75), ink=0.003, segs=16)
    tube("rose_stem", [(-0.12, YT + 0.024, -0.085), (-0.09, YT + 0.02, -0.05), (-0.07, YT + 0.018, -0.03)], 0.0025,
         mat("Leaf", "#6cc57c"), ink=0)

    # lid: hollow, overhanging, quilted top framed by a soft rim, hinged on the back bottom edge
    LW, SK = W + 0.036, 0.075
    y_bot = H - 0.022
    y_top = y_bot + SK
    hinge = pivot("lid_pivot", (0, y_bot, -LW / 2))
    lid = [box("lid", (LW, 0.02, LW), (0, y_top - 0.01, 0), acc, bevel=0.008)]
    for s in (-1, 1):
        lid.append(box(f"lid_skirt_z{s}", (LW, SK, 0.014), (0, y_bot + SK / 2, s * (LW / 2 - 0.007)), acc, bevel=0.008))
        lid.append(box(f"lid_skirt_x{s}", (0.014, SK, LW - 0.02), (s * (LW / 2 - 0.007), y_bot + SK / 2, 0), acc,
                       bevel=0.008))
    lid.append(box("lid_lining", (LW - 0.03, 0.001, LW - 0.03), (0, y_top - 0.0205, 0), mat("Lining", "#fff3e6"),
                   bevel=0, ink=0))
    lid.append(box("lid_trim", (LW + 0.008, 0.012, LW + 0.008), (0, y_bot + 0.006, 0), accl, bevel=0.005, ink=0.004))
    # raised rim round the top edge
    RIM = 0.03
    for s in (-1, 1):
        lid.append(box(f"rim_z{s}", (LW, 0.018, RIM), (0, y_top + 0.009, s * (LW / 2 - RIM / 2)), acc, bevel=0.008))
        lid.append(box(f"rim_x{s}", (RIM, 0.018, LW - 2 * RIM + 0.004), (s * (LW / 2 - RIM / 2), y_top + 0.009, 0), acc,
                       bevel=0.008))
    # quilted cushion: soft puffs in AccentLight with pearl buttons where they meet
    RB = 0.064  # ribbon width
    inner = LW / 2 - RIM
    q0, q1 = RB / 2, inner
    nq = 2
    cell = (q1 - q0) / nq
    k = 0
    for sx in (-1, 1):
        for sz in (-1, 1):
            for i in range(nq):
                for j in range(nq):
                    cx = sx * (q0 + cell * (i + 0.5))
                    cz = sz * (q0 + cell * (j + 0.5))
                    lid.append(_ball(f"puff_{k}", 1, (cx, y_top + 0.002, cz), accl,
                                     scale=(cell * 0.6, cell * 0.6, 0.019), ink=0.003, segs=28))
                    k += 1
            for i in range(nq + 1):
                for j in range(nq + 1):
                    if i in (0, nq) and j in (0, nq):
                        continue
                    if i == 0 or j == 0:
                        continue
                    bx_ = sx * (q0 + cell * i)
                    bz_ = sz * (q0 + cell * j)
                    if abs(bx_) > inner - 0.01 or abs(bz_) > inner - 0.01:
                        continue
                    lid.append(_ball(f"button_{k}_{i}_{j}", 0.0075, (bx_, y_top + 0.014, bz_), pearl, ink=0.002,
                                     segs=14))
    # brass corner caps on the lid
    for sx in (-1, 1):
        for sz in (-1, 1):
            lid.append(box(f"lid_corner_{sx}_{sz}", (0.052, 0.05, 0.052),
                           (sx * (LW / 2 - 0.02), y_top - 0.012, sz * (LW / 2 - 0.02)), brass(), bevel=0.014, ink=0.004))
    # satin ribbon crossing the lid, tied in a full bow with a tag
    TOPR = y_top + 0.019
    e = LW / 2 + 0.0035
    yb = y_bot + 0.004
    lid.append(_ribbon("band_x", [(-e + 0.006, yb, 0), (-e, yb + 0.002, 0), (-e, TOPR, 0), (e, TOPR, 0),
                                  (e, yb + 0.002, 0), (e - 0.006, yb, 0)], RB, rib, side=(0, 0, 1), thick=0.003))
    lid.append(_ribbon("band_z", [(0, yb, -e + 0.006), (0, yb + 0.002, -e), (0, TOPR + 0.003, -e),
                                  (0, TOPR + 0.003, e), (0, yb + 0.002, e), (0, yb, e - 0.006)], RB, rib,
                       side=(1, 0, 0), thick=0.003))
    lid += _bow("bow", (0, TOPR + 0.005, 0), 0.125, rib, ry=radians(-12), loops=4)
    # kraft tag on a thread from the knot, lying on the quilt
    tag_c = (0.15, y_top + 0.024, 0.15)
    tag_out = [(-0.024, -0.03), (0.024, -0.03), (0.024, 0.02), (0.0, 0.034), (-0.024, 0.02)]
    tag = prism("tag", [rot2(x, z, radians(40)) for x, z in tag_out], 0, 0.003, mat("Kraft", "#e6cfa8"), bevel=0.001,
                ink=0.003)
    tag.location = P(*tag_c)
    tag.rotation_euler = (radians(-6), radians(4), 0)
    lid.append(tag)
    hx, hz = rot2(0, 0.022, radians(40))
    lid.append(tube("tag_string", [(0.015, TOPR + 0.02, 0.01), (0.07, TOPR + 0.014, 0.07),
                                   (tag_c[0] + hx * 0.92, tag_c[1] + 0.006, tag_c[2] + hz * 0.92)], 0.0014,
                    mat("String", "#a66d48"), ink=0))
    th = prism("tag_heart", _soft_heart(0.02, 24), 0, 0.0015, acc, bevel=0, ink=0)
    th.location = P(tag_c[0] - hx * 0.25, tag_c[1] + 0.0035, tag_c[2] - hz * 0.25)
    th.rotation_euler = (radians(-6), radians(4), radians(40))
    lid.append(th)
    attach(hinge, *lid)
    return 0.009


def diary():
    """Hard-cover diary; the top cover swings open on cover_pivot (along the spine)."""
    cover, gold = mat("Accent", "#b48cf0"), mat("Gold", "#f6c453")
    pages = mat("Pages", "#fff7e6")
    box("cover_bottom", (0.34, 0.016, 0.44), (0, 0.008, 0), cover, bevel=0.005)
    box("pages", (0.32, 0.05, 0.42), (0.008, 0.041, 0), pages, bevel=0.004)
    ruled = mat("Ruled", "#cfc6ec")
    for i in range(9):  # ruled lines on the first page
        box(f"rule_{i}", (0.26, 0.001, 0.003), (0.02, 0.0665, -0.15 + i * 0.037), ruled, bevel=0, ink=0)
    box("spine", (0.028, 0.086, 0.44), (-0.166, 0.041, 0), mat("AccentLight", "#8f63d6"), bevel=0.01)
    box("bookmark", (0.022, 0.004, 0.1), (0.06, 0.03, 0.25), mat("Ribbon", "#ff6b8b"), bevel=0, ink=0)

    hinge = pivot("cover_pivot", (-0.165, 0.074, 0))
    top = box("cover_top", (0.34, 0.016, 0.44), (0, 0.074, 0), cover, bevel=0.005)
    clasp = box("clasp", (0.03, 0.03, 0.07), (0.172, 0.074, 0), gold, bevel=0.006)
    hearts = [cyl(f"heart_{s}", 0.026, 0.006, (s * 0.018, 0.085, -0.012), gold, bevel=0.002, ink=0)
              for s in (-1, 1)]
    tip = box("heart_tip", (0.037, 0.006, 0.037), (0, 0.085, 0.006), gold, bevel=0.002, ry=radians(45), ink=0)
    attach(hinge, top, clasp, tip, *hearts)
    return 0.006


def time_capsule():
    """Capsule whose dome lifts on lid_pivot; a padlock (padlock) seals it shut."""
    acc, accl, gold = mat("Accent", "#7fd6c8"), mat("AccentLight", "#bfeee6"), mat("Gold", "#f6c453")
    R, y0, y1 = 0.16, 0.16, 0.5
    half_sphere("bowl", R, (0, y0, 0), acc, upper=False)
    bpy.ops.mesh.primitive_cylinder_add(radius=R, depth=y1 - y0, vertices=40, end_fill_type="NOTHING",
                                        location=P(0, (y0 + y1) / 2, 0))
    _finish(bpy.context.active_object, "wall", acc, 0, 0, None)
    cyl("inner_floor", R - 0.004, 0.008, (0, y1 - 0.09, 0), mat("Lining", "#fff3e6"), bevel=0, ink=0)
    cyl("scroll", 0.035, 0.2, (0, y1 - 0.05, 0), mat("Paper", "#fffdf7"),
        rot=(0, radians(90), 0), bevel=0.006, ink=0.004)
    torus("scroll_tie", 0.037, 0.007, (0, y1 - 0.05, 0), mat("Ribbon", "#ff6b8b"), rot=(0, radians(90), 0))
    sphere("charm", 0.028, (0.08, y1 - 0.055, 0.06), gold)
    torus("band_low", 0.162, 0.014, (0, 0.26, 0), gold)
    torus("rim", R + 0.004, 0.012, (0, y1, 0), gold)
    cyl("window", 0.05, 0.02, (0, 0.34, R - 0.002), mat("Glass", "#e9fbff"), rot=(radians(90), 0, 0), bevel=0.005)
    torus("window_rim", 0.053, 0.011, (0, 0.34, R + 0.006), gold, rot=(radians(90), 0, 0))
    cyl("stand", 0.22, 0.06, (0, 0.03, 0), mat("Stand", "#5b4a6b"), r2=0.19, bevel=0.012)

    hinge = pivot("lid_pivot", (0, y1, -R))
    dome = half_sphere("dome", R + 0.003, (0, y1 + 0.003, 0), accl, upper=True)
    lid_rim = torus("lid_rim", R + 0.006, 0.013, (0, y1 + 0.012, 0), gold)
    cap = cyl("cap", 0.045, 0.045, (0, y1 + R + 0.015, 0), gold, bevel=0.012)
    hasp = box("hasp", (0.05, 0.07, 0.01), (0, y1 + 0.005, R + 0.012), gold, bevel=0.004)
    attach(hinge, dome, lid_rim, cap, hasp)

    lock = pivot("padlock", (0, y1 - 0.06, R + 0.03))
    body = box("lock_body", (0.085, 0.075, 0.034), (0, y1 - 0.075, R + 0.03), gold, bevel=0.012)
    shackle = torus("lock_shackle", 0.026, 0.008, (0, y1 - 0.035, R + 0.03), mat("Steel", "#c9c9d6"),
                    rot=(radians(90), 0, 0))
    keyhole = cyl("keyhole", 0.009, 0.006, (0, y1 - 0.08, R + 0.048), mat("Keyhole", "#3a2a4a"),
                  rot=(radians(90), 0, 0), bevel=0, ink=0)
    attach(lock, body, shackle, keyhole)
    return 0.008


def photo_frame():
    """Standing frame; the "photo" plane (material Photo) shows the user's picture."""
    acc = mat("Accent", "#f4a6b8")
    w, h, d, b = 0.36, 0.44, 0.03, 0.05
    cy = h / 2 + 0.005
    root = pivot("frame_root", (0, 0, 0))
    parts = [
        box("frame_top", (w, b, d), (0, h - b / 2 + 0.005, 0), acc, bevel=0.01),
        box("frame_bottom", (w, b, d), (0, b / 2 + 0.005, 0), acc, bevel=0.01),
        box("frame_left", (b, h - 2 * b, d), (-w / 2 + b / 2, cy, 0), acc, bevel=0.01),
        box("frame_right", (b, h - 2 * b, d), (w / 2 - b / 2, cy, 0), acc, bevel=0.01),
        box("matboard", (w - 2 * b + 0.01, h - 2 * b + 0.01, 0.008), (0, cy, -0.004),
            mat("Matboard", "#fffaf5"), bevel=0, ink=0),
        box("backing", (w - 0.02, h - 0.02, 0.01), (0, cy, -0.016), mat("Backing", "#a66d48"), bevel=0.004),
        plane("photo", w - 2 * b - 0.03, h - 2 * b - 0.03, (0, cy, 0.0015), mat("Photo", "#d9d4e8")),
    ]
    attach(root, *parts)
    root.rotation_euler = (radians(-11), 0, 0)  # lean back
    box("leg", (0.04, 0.3, 0.012), (0, 0.14, -0.1), mat("Backing", "#a66d48"), bevel=0.004,
        rot=(radians(24), 0, 0))
    return 0.008


# ---------------------------------------------------------------- furniture

def side_table():
    acc = mat("Accent", "#f48fb1")
    cyl("top", 0.42, 0.06, (0, 0.77, 0), acc, verts=48, bevel=0.02)
    cyl("trim", 0.425, 0.02, (0, 0.735, 0), mat("AccentLight", "#ffd0e0"), verts=48, bevel=0.005, ink=0)
    cyl("leg", 0.08, 0.7, (0, 0.39, 0), acc, r2=0.05, verts=20, bevel=0.005)
    cyl("foot", 0.26, 0.05, (0, 0.025, 0), acc, r2=0.22, verts=40, bevel=0.012)
    return 0.012


def bed():
    w, wd = wood(), wood_dark()
    box("headboard", (1.6, 1.0, 0.1), (0, 0.5, 0.06), w, bevel=0.03)
    cyl("arch", 0.8, 0.09, (0, 1.0, 0.06), w, verts=48, bevel=0.03,
        rot=(radians(90), 0, 0), scale=(1, 0.375, 1))
    cyl("medallion", 0.12, 0.03, (0, 1.12, 0.12), mat("AccentLight", "#ffd0e0"),
        rot=(radians(90), 0, 0), bevel=0.01)
    box("frame", (1.5, 0.24, 2.0), (0, 0.27, 1.1), w, bevel=0.03)
    for x in (-0.65, 0.65):
        for z in (0.25, 2.0):
            cyl("leg", 0.05, 0.16, (x, 0.08, z), wd, bevel=0.01)
    box("footboard", (1.56, 0.5, 0.08), (0, 0.4, 2.12), w, bevel=0.03)
    box("mattress", (1.42, 0.2, 1.94), (0, 0.49, 1.1), mat("Sheet", "#fffaf5"), bevel=0.06)
    box("blanket", (1.48, 0.08, 1.25), (0, 0.6, 1.43), mat("Accent", "#f48fb1"), bevel=0.035)
    box("fold", (1.49, 0.06, 0.16), (0, 0.63, 0.85), mat("AccentLight", "#ffd0e0"), bevel=0.025)
    stitch = mat("Stitch", "#fffaf5")
    for x in (-0.37, 0, 0.37):  # quilt stitching
        box("stitch", (0.008, 0.004, 1.1), (x, 0.642, 1.48), stitch, bevel=0, ink=0)
    for z in (1.2, 1.6, 1.95):
        box("stitch", (1.4, 0.004, 0.008), (0, 0.642, z), stitch, bevel=0, ink=0)
    for x in (-0.34, 0.34):
        box("pillow", (0.6, 0.15, 0.36), (x, 0.66, 0.38), mat("Pillow", "#ffffff"), bevel=0.07)
    return 0.015


def sofa():
    acc, accl = mat("Accent", "#7fcf8e"), mat("AccentLight", "#bfe8c6")
    box("base", (1.9, 0.32, 0.85), (0, 0.3, 0.5), acc, bevel=0.06)
    box("back", (1.9, 0.62, 0.26), (0, 0.72, 0.2), acc, bevel=0.09)
    for s in (-1, 1):
        box(f"arm_{s}", (0.26, 0.6, 0.9), (s * 1.02, 0.44, 0.48), acc, bevel=0.1)
        box(f"seat_{s}", (0.86, 0.16, 0.64), (s * 0.45, 0.53, 0.6), accl, bevel=0.06)
        box(f"back_cushion_{s}", (0.84, 0.42, 0.14), (s * 0.45, 0.8, 0.38), accl, bevel=0.06)
        for bx in (-0.22, 0.22):  # tufting buttons
            sphere(f"tuft_{s}_{bx}", 0.018, (s * 0.45 + bx, 0.82, 0.455), acc, ink=0)
    box("pillow", (0.34, 0.34, 0.11), (0.55, 0.78, 0.52), mat("Cushion", "#ffd56b"), bevel=0.06,
        rot=(radians(12), 0, radians(-14)))
    for x in (-0.85, 0.85):
        for z in (0.15, 0.85):
            cyl("leg", 0.04, 0.14, (x, 0.07, z), wood_dark(), r2=0.03, bevel=0.008)
    return 0.014


BOOK_COLORS = ["#f48fb1", "#b48cf0", "#7fd6c8", "#ffd56b", "#8ecbff", "#ff9e7a", "#9be08f", "#fffaf5"]


def bookshelf():
    w, H, D = 1.26, 1.8, 0.36
    wd = wood()
    for s in (-1, 1):
        box(f"side_{s}", (0.06, H, D), (s * (w / 2 - 0.03), H / 2, D / 2), wd, bevel=0.012)
    shelf_ys = [0.03, 0.62, 1.2, 1.775]
    for i, y in enumerate(shelf_ys):
        box(f"shelf_{i}", (w - 0.11, 0.05, D), (0, y, D / 2), wd, bevel=0.01)
    box("back", (w - 0.1, H - 0.04, 0.02), (0, H / 2, 0.015), wood_dark(), bevel=0, ink=0)
    books = [mat(f"Book{i}", c) for i, c in enumerate(BOOK_COLORS)]
    for y in shelf_ys[:3]:
        top = y + 0.025
        x = -0.55
        while x < 0.5:
            if random.random() < 0.12:
                x += 0.13
                continue
            bw = random.uniform(0.045, 0.085)
            bh = random.uniform(0.27, 0.43)
            box("book", (bw, bh, 0.26), (x + bw / 2, top + bh / 2, 0.18), random.choice(books),
                bevel=0.008, ink=0.005)
            x += bw + 0.004
    return 0.01


def plant():
    box_pot = mat("Pot", "#e58e65")
    cyl("pot", 0.15, 0.34, (0, 0.17, 0), box_pot, r2=0.2, bevel=0.01)
    cyl("rim", 0.215, 0.06, (0, 0.33, 0), mat("PotRim", "#c9714c"), bevel=0.015)
    cyl("soil", 0.19, 0.02, (0, 0.355, 0), mat("Soil", "#6b4a3a"), bevel=0, ink=0)
    leaves = [mat("Leaf", "#6cc57c"), mat("LeafDark", "#4fa862")]
    n = 9
    base = (0, 0, 0.36)  # Blender coords
    for i in range(n):
        ang = i * 2 * math.pi / n + random.uniform(-0.2, 0.2)
        tilt = random.uniform(0.3, 0.75)
        L = random.uniform(0.38, 0.55)
        d = (math.sin(tilt) * math.sin(ang), -math.sin(tilt) * math.cos(ang), math.cos(tilt))
        loc = tuple(b + v * L * 0.45 for b, v in zip(base, d))
        sphere(f"leaf_{i}", 1, None, leaves[i % 2], scale=(0.075, 0.022, L / 2),
               rot=(tilt, 0, ang), loc_b=loc)
    return 0.008


def floor_lamp():
    metal = mat("Metal", "#5b4a6b")
    cyl("base", 0.2, 0.04, (0, 0.02, 0), metal, verts=40, bevel=0.012)
    cyl("pole", 0.022, 1.45, (0, 0.745, 0), metal, verts=16, bevel=0)
    cyl("shade", 0.3, 0.34, (0, 1.55, 0), mat("Shade", "#fff0c9"), r2=0.17, verts=40, bevel=0.008)
    torus("trim", 0.3, 0.016, (0, 1.38, 0), mat("Accent", "#f48fb1"))
    sphere("bulb", 0.07, (0, 1.42, 0), mat("Glow", "#fff7d6"), ink=0)
    return 0.01


def attic_boxes():
    card, card_l = mat("Cardboard", "#d9a86c"), mat("CardboardLight", "#e8c08e")
    tape = mat("Tape", "#f2dfb5")
    stack = [
        ((0.72, 0.5, 0.56), (-0.3, 0.25, 0.32), 0.05, card),
        ((0.6, 0.44, 0.5), (0.45, 0.22, 0.3), -0.12, card_l),
        ((0.56, 0.4, 0.46), (-0.24, 0.7, 0.33), 0.15, card_l),
    ]
    for i, ((w, h, d), (x, y, z), ry, m) in enumerate(stack):
        box(f"box_{i}", (w, h, d), (x, y, z), m, bevel=0.02, ry=ry)
        box(f"tape_{i}", (0.1, 0.008, d + 0.012), (x, y + h / 2 + 0.002, z), tape, bevel=0, ry=ry, ink=0)
    box("suitcase", (0.56, 0.17, 0.4), (0.45, 0.53, 0.3), mat("Suitcase", "#8e7cc3"), bevel=0.04, ry=-0.3)
    box("strap", (0.06, 0.175, 0.405), (0.45, 0.53, 0.3), mat("Strap", "#5b4a6b"), bevel=0.01, ry=-0.3, ink=0)
    return 0.012


# ---------------------------------------------------------------- box styles (from the HoarderBox designs)

def _v_add(a, b, k=1.0):
    return tuple(x + k * y for x, y in zip(a, b))


def _v_norm(a):
    n = math.sqrt(sum(x * x for x in a)) or 1.0
    return tuple(x / n for x in a)


def _v_cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def _v_dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def _smooth(pts, n=6, closed=False):
    """Catmull-Rom resampling of three.js points (n samples per segment)."""
    pts = [tuple(p) for p in pts]
    m = len(pts)
    out = []
    segs = m if closed else m - 1
    for i in range(segs):
        p0 = pts[(i - 1) % m] if closed or i > 0 else pts[0]
        p1, p2 = pts[i], pts[(i + 1) % m]
        p3 = pts[(i + 2) % m] if closed or i + 2 < m else pts[-1]
        for k in range(n):
            t = k / n
            t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
                             for a, b, c, d in zip(p0, p1, p2, p3)))
    if not closed:
        out.append(pts[-1])
    return out


def _ribbon(name, pts, width, m, side=None, normal=None, thick=0.003, notch=0.0, ink=0.003, closed=False):
    """Flat satin ribbon swept through three.js points.

    The ribbon's width lies along `side` (a vector, or a function of the point index), or, with `normal`,
    perpendicular to it (a ribbon lying on a surface). `width` may be a function of u in [0, 1].
    `notch` cuts a V into the end (ribbon tails)."""
    n = len(pts)
    wf = width if callable(width) else (lambda u: width)
    rings = []
    for i, p in enumerate(pts):
        a = pts[(i - 1) % n] if closed or i > 0 else pts[i]
        b = pts[(i + 1) % n] if closed or i < n - 1 else pts[i]
        t = _v_norm(_v_add(b, a, -1))
        if normal is not None:
            nv = normal(i) if callable(normal) else normal
            sd = _v_norm(_v_cross(nv, t))
        else:
            sv = side(i) if callable(side) else side
            sd = _v_norm(_v_add(sv, t, -_v_dot(sv, t)))
        nr = _v_norm(_v_cross(t, sd))
        w = wf(i / max(n - 1, 1)) / 2
        ring = []
        for k, ws in enumerate((-1, 0, 1)):
            c = _v_add(p, sd, ws * w)
            if notch and not closed and i == n - 1 and ws == 0:
                c = _v_add(c, t, -notch)
            ring.append((_v_add(c, nr, thick / 2), _v_add(c, nr, -thick / 2)))
        rings.append(ring)
    me = bpy.data.meshes.new(name)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bm = bmesh.new()
    V = [[(bm.verts.new(P(*top)), bm.verts.new(P(*bot))) for top, bot in ring] for ring in rings]
    loop = [(0, 0), (1, 0), (2, 0), (2, 1), (1, 1), (0, 1)]  # (across, top/bottom) round the cross-section
    segs = n if closed else n - 1
    for i in range(segs):
        r0, r1 = V[i], V[(i + 1) % n]
        for j in range(6):
            a, b = loop[j], loop[(j + 1) % 6]
            bm.faces.new((r0[a[0]][a[1]], r0[b[0]][b[1]], r1[b[0]][b[1]], r1[a[0]][a[1]]))
    if not closed:
        for r in (V[0], V[-1]):
            bm.faces.new([r[a][b] for a, b in loop])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    return _finish(o, name, m, 0, 0, ink)


def _bow(prefix, at, size, m, ry=0.0, loops=2, tails=((radians(125), 1.0), (radians(55), 0.85)), lift=0.0,
         ink=0.003):
    """A satin bow sitting on a horizontal surface at `at` (three.js), main loops along x (turned by ry).

    `size` is the loop length from the knot (metres). `tails` lists (direction, length factor) of the tails,
    which lie on the surface and end in a V notch; direction 90 degrees points to +z (the front).
    `loops` 4 tucks a smaller pair of loops in behind the main ones. Returns the parts."""
    x0, y0, z0 = at
    W = size * 0.5  # ribbon width
    parts = []

    def place(lx, ly, lz):
        ox, oz = rot2(lx, lz, ry)
        return (x0 + ox, y0 + ly, z0 + oz)

    def loop(tag, s, span, up, ang, y_off, wk=1.0):
        pts, sides = [], []
        N = 32
        for i in range(N + 1):
            a = 2 * math.pi * i / N
            r = span * (1 - math.cos(a)) / 2
            h = span * 0.58 * math.sin(a) * (1 - math.cos(a)) / 2 * (1.25 if a < math.pi else 0.8)
            lx = s * (r * math.cos(up) - h * math.sin(up))
            ly = r * math.sin(up) + h * math.cos(up)
            cx, cz = rot2(lx, 0.0, ang)
            pts.append(place(cx, ly + y_off, cz))
            sx, sz = rot2(0, 1, ang + ry)
            sides.append((sx, 0.0, sz))
        parts.append(_ribbon(f"{prefix}_{tag}", pts, lambda u: W * wk * (0.3 + 0.7 * math.sin(math.pi * u) ** 0.6), m,
                             side=lambda i: sides[i], thick=0.0028, ink=ink))

    yk = size * 0.2 + lift
    if loops >= 4:
        for s in (-1, 1):
            loop(f"loop_b_{s}", s, size * 0.78, radians(8), s * radians(34), yk - size * 0.02, 0.85)
    for s in (-1, 1):
        loop(f"loop_{s}", s, size, radians(20), 0.0, yk)
    for j, (ang, k) in enumerate(tails):
        L = size * 1.3 * k
        pts = []
        for i in range(8):
            u = i / 7
            ox, oz = rot2(L * u, 0.0, -ang)
            wave = 0.07 * size * math.sin(u * math.pi * 1.3)
            wx, wz = rot2(0, wave, -ang)
            pts.append(place(ox + wx, 0.0016 + yk * 0.8 * max(0.0, 1 - u * 1.6) ** 2, oz + wz))
        parts.append(_ribbon(f"{prefix}_tail_{j}", pts, lambda u: W * (0.75 + 0.2 * u), m, normal=(0, 1, 0),
                             thick=0.0028, notch=W * 0.32, ink=ink))
    parts.append(box(f"{prefix}_knot", (W * 0.62, W * 0.7, W * 1.04), place(0, yk, 0), m, bevel=W * 0.26, segs=3,
                     ry=ry, ink=ink))
    return parts


def _scribble(name, p0, d, w, length, m, amp=0.0022, r=0.0011, waves=6):
    """A wiggly pencil line: faint "handwriting" from p0 along unit d, wiggling along unit w."""
    pts = []
    N = waves * 4
    for i in range(N + 1):
        u = i / N
        a = amp * (math.sin(u * waves * 2 * math.pi) * 0.8 + math.sin(u * waves * 5.3) * 0.35) * (0.6 + 0.4 * random.random())
        pts.append(_v_add(_v_add(p0, d, u * length), w, a))
    return tube(name, pts, r, m, ink=0)


def _ring_prism(name, outer, inner, y0, h, m, bevel=0.004, ink=None):
    """Hollow wall between two outlines (same point count, three.js x/z) from y0 up by h."""
    me = bpy.data.meshes.new(name)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bm = bmesh.new()
    ob = [bm.verts.new(P(x, y0, z)) for x, z in outer]
    ot = [bm.verts.new(P(x, y0 + h, z)) for x, z in outer]
    ib = [bm.verts.new(P(x, y0, z)) for x, z in inner]
    it = [bm.verts.new(P(x, y0 + h, z)) for x, z in inner]
    n = len(outer)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((ob[i], ob[j], ot[j], ot[i]))
        bm.faces.new((it[i], it[j], ib[j], ib[i]))
        bm.faces.new((ot[i], ot[j], it[j], it[i]))
        bm.faces.new((ib[i], ib[j], ob[j], ob[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    return _finish(o, name, m, bevel, 2, ink)


def _resample(outline, step=None, n=None):
    """Evenly spaced points along a closed x/z outline (every `step` metres, or `n` of them)."""
    segs = list(zip(outline, outline[1:] + outline[:1]))
    total = sum(math.dist(a, b) for a, b in segs)
    n = n or max(3, int(total / step))
    out, acc, k = [], 0.0, 0
    for a, b in segs:
        L = math.dist(a, b)
        while k < n and k * total / n <= acc + L:
            t = (k * total / n - acc) / L if L else 0
            out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
            k += 1
        acc += L
    return out


def _offset_outline(pts, d):
    """Closed x/z outline pushed outward by d (inward when d < 0), keeping the point count."""
    n = len(pts)

    def area(ps):
        return sum(ps[i][0] * ps[(i + 1) % n][1] - ps[(i + 1) % n][0] * ps[i][1] for i in range(n)) / 2

    out = []
    for i in range(n):
        a, b = pts[i - 1], pts[(i + 1) % n]
        tx, tz = b[0] - a[0], b[1] - a[1]
        L = math.hypot(tx, tz) or 1.0
        out.append((pts[i][0] - tz / L * d, pts[i][1] + tx / L * d))
    if (abs(area(out)) > abs(area(pts))) != (d > 0):
        out = [(2 * p[0] - q[0], 2 * p[1] - q[1]) for p, q in zip(pts, out)]
    return out


def _soft_heart(width, n=96, offset=0.0):
    """A plump, rounded heart outline (three.js x/z, point towards +z), `width` wide, grown outward by
    `offset` metres. Built from two lobes and a rounded tip with a filleted cleft, so offsets stay smooth."""
    lobe, lx, lz, tip, tz, fillet = 0.265, 0.235, -0.115, 0.05, 0.37, 0.09

    def caps(px, pz, ax, az, r1, bx, bz, r2):
        hx, hz = bx - ax, bz - az
        h = math.hypot(hx, hz)
        qx, qz = px - ax, pz - az
        ly = (qx * hx + qz * hz) / h
        lxp = abs(-qx * hz + qz * hx) / h
        b = (r1 - r2) / h
        a = math.sqrt(1 - b * b)
        k = -b * lxp + a * ly
        if k < 0:
            return math.hypot(lxp, ly) - r1
        if k > a * h:
            return math.hypot(lxp, ly - h) - r2
        return lxp * a + ly * b - r1

    def sdf(x, z):
        d1 = caps(x, z, -lx, lz, lobe, 0, tz, tip)
        d2 = caps(x, z, lx, lz, lobe, 0, tz, tip)
        hh = max(fillet - abs(d1 - d2), 0) / fillet
        return min(d1, d2) - hh * hh * fillet * 0.25

    k = width / (2 * (lx + lobe))
    lev, cz = offset / k, 0.05
    raw = []
    for i in range(480):
        t = 2 * math.pi * i / 480
        dx, dz = math.sin(t), -math.cos(t)
        lo, hi = 0.0, 1.5
        for _ in range(32):
            m = (lo + hi) / 2
            if sdf(m * dx, cz + m * dz) < lev:
                lo = m
            else:
                hi = m
        raw.append((lo * dx, cz + lo * dz))
    zmid = (lz - lobe + tz + tip) / 2
    return [(x * k, (z - zmid) * k) for x, z in _resample(raw, n=n)]


def _crumple(name, w, d, y, m, amp=0.012, edge_rise=0.02, peaks=(), nx=22, nz=16):
    """Crumpled tissue sheet (three.js), centred on x/z at height y, edges tucked up against the walls."""
    me = bpy.data.meshes.new(name)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bm = bmesh.new()
    ph = [random.uniform(0, 6.28) for _ in range(6)]
    grid = []
    for i in range(nx + 1):
        row = []
        for j in range(nz + 1):
            u, v = i / nx, j / nz
            x, z = (u - 0.5) * w, (v - 0.5) * d
            e = max(abs(u - 0.5), abs(v - 0.5)) * 2
            hy = y + edge_rise * e ** 3
            hy += amp * (0.55 * math.sin(u * 9 + ph[0]) * math.sin(v * 7 + ph[1]) + 0.3 * math.sin(u * 17 + v * 11 + ph[2])
                         + 0.25 * math.sin(u * 23 - v * 19 + ph[3]))
            for px, pz, ph_, pr in peaks:
                hy += ph_ * max(0.0, 1 - math.hypot(x - px, z - pz) / pr) ** 2
            row.append(bm.verts.new(P(x, hy, z)))
        grid.append(row)
    for i in range(nx):
        for j in range(nz):
            bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    bm.to_mesh(me)
    bm.free()
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    o = _finish(o, name, m, 0, 0, 0)
    sol = o.modifiers.new("thick", "SOLIDIFY")
    sol.thickness = 0.002
    return o


def _polaroid(name, at, ry, paper, photo, w=0.11, tilt=(0.0, 0.0)):
    """A little polaroid lying (almost) flat: white card with a coloured picture, slightly off-centre."""
    x, y, z = at
    rx, rz = tilt
    card = box(name, (w, 0.004, w * 1.18), (x, y, z), paper, bevel=0.0015, rot=(rx, rz, ry), ink=0.003)
    ox, oz = rot2(0, -w * 0.1, ry)
    pic = box(f"{name}_pic", (w * 0.84, 0.0012, w * 0.84), (x + ox, y + 0.003, z + oz), photo,
              bevel=0, rot=(rx, rz, ry), ink=0)
    return [card, pic]


def heart_box():
    """Plump heart box: hollow, with a quilted-pearl lid edge, an embossed stitched heart, a little satin bow
    and a gold lock at the point. The lid lifts on lid_pivot (back of the lid, at the lobes)."""
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#fad3dc")
    lining, paper = mat("Lining", "#fff3e6"), mat("Paper", "#fffdf7")
    pearl, rib = mat("Pearl", "#fff8f0"), mat("Ribbon", "#fffaf5")
    N = 72
    HB = 0.15  # base wall height
    CORE = 0.4  # every outline is this heart grown outward, so the walls stay an even thickness

    def off(d):
        return _soft_heart(CORE, N, d + 0.03)

    out = off(0)
    front = max(z for _, z in out)
    _ring_prism("base", out, off(-0.016), 0, HB, acc, bevel=0.003)
    prism("floor", off(-0.01), 0, 0.016, acc, bevel=0.003)
    prism("lining", off(-0.017), 0.016, 0.004, lining, bevel=0, ink=0)
    _ring_prism("plinth", off(0.007), off(-0.004), 0, 0.022, accl, bevel=0.003)
    # pearls round the foot of the box, just above the plinth
    for i, (x, z) in enumerate(_resample(_soft_heart(CORE, 240, 0.033), 0.021)):
        _ball(f"pearl_{i}", 0.0062, (x, 0.032, z), pearl, ink=0, segs=12)

    # inside: a folded letter with a seal, a tiny photo and a pressed rose
    box("letter", (0.13, 0.006, 0.095), (-0.05, 0.025, 0.0), paper, bevel=0.002, ry=0.32, ink=0.003)
    for k in range(3):
        _scribble(f"letter_line_{k}", (-0.095 + 0.0, 0.0285, -0.028 + k * 0.016 + 0.015 * 0.32 * 0),
                  (math.cos(0.32), 0, -math.sin(0.32)), (0, 0, 1), 0.075 - k * 0.012, mat("Pencil", "#a898b8"),
                  amp=0.0016, r=0.0009)
    cyl("seal", 0.016, 0.006, (-0.03, 0.03, 0.03), mat("Wax", "#c2364f"), bevel=0.002, ink=0)
    _polaroid("photo", (0.07, 0.027, -0.02), -0.35, paper, mat("PhotoSky", "#8ecbff"), w=0.085)
    rose = mat("Rose", "#e86a85")
    for i, (dx, dz, r) in enumerate([(0, 0, 0.014), (0.01, 0.006, 0.011), (-0.009, 0.007, 0.011), (0.002, -0.011, 0.011)]):
        _ball(f"rose_{i}", r, (0.06 + dx, 0.035, 0.075 + dz), rose, scale=(1, 1, 0.75), ink=0.003, segs=16)
    tube("rose_stem", [(0.055, 0.03, 0.09), (0.03, 0.028, 0.12), (0.005, 0.027, 0.135)], 0.0022,
         mat("Leaf", "#6cc57c"), ink=0)
    _ball("rose_leaf", 1, (0.028, 0.029, 0.113), mat("Leaf", "#6cc57c"), scale=(0.012, 0.006, 0.0025),
          rot=(0, 0, radians(-35)), ink=0.002, segs=16)

    # gold lock at the point of the heart (on the base: it stays when the lid opens)
    box("hasp", (0.044, 0.05, 0.01), (0, 0.118, front - 0.006), brass(), bevel=0.004, ink=0.004)
    box("lock", (0.05, 0.044, 0.02), (0, 0.075, front + 0.006), brass(), bevel=0.007, ink=0.004)
    torus("shackle", 0.016, 0.0048, (0, 0.1, front + 0.006), brass(), rot=(radians(90), 0, 0), ink=0)
    lockh = _soft_heart(0.022, 32)
    kh = prism("keyhole", lockh, 0, 0.003, mat("BrassDark", "#a8762e"), bevel=0, ink=0)
    kh.rotation_euler = (radians(90), 0, 0)
    kh.location = P(0, 0.073, front + 0.0155)

    # lid: overhanging heart with a pillowy top, embossed stitched heart and a satin bow
    lid_out = off(0.014)
    back = min(z for _, z in lid_out)
    YL = HB + 0.003
    hinge = pivot("lid_pivot", (0, YL - 0.03, back))
    lid_wall = _ring_prism("lid_skirt", lid_out, off(0.004), YL - 0.03, 0.05, acc, bevel=0.003)
    lid_top = prism("lid", lid_out, YL + 0.006, 0.04, acc, bevel=0.016)
    pillow = prism("lid_pillow", off(-0.022), YL + 0.034, 0.02, accl, bevel=0.012, ink=0.004)
    lid_rim = _ring_prism("lid_rim", off(0.019), off(0.009), YL - 0.034, 0.014, accl, bevel=0.003, ink=0.004)
    emb_y = YL + 0.06
    emb = prism("emboss", [(x, z + 0.025) for x, z in _soft_heart(0.13, 48)], emb_y - 0.004, 0.008, acc, bevel=0.003,
                ink=0.003)
    stitch_m = mat("Stitch", "#fffaf5")
    stitches = []
    sp = _resample([(x, z + 0.025) for x, z in _soft_heart(0.13, 160, 0.02)], 0.012)
    for i, (x, z) in enumerate(sp):
        nx_, nz_ = sp[(i + 1) % len(sp)]
        ang = math.atan2(nx_ - x, nz_ - z)
        stitches.append(box(f"stitch_{i}", (0.0026, 0.002, 0.0065), (x, emb_y + 0.0002, z), stitch_m, bevel=0, ry=ang,
                            ink=0))
    bow = _bow("bow", (-0.1, emb_y + 0.0, -0.07), 0.042, rib, ry=radians(-20))
    attach(hinge, lid_wall, lid_top, pillow, lid_rim, emb, *stitches, *bow)
    return 0.01


def shoebox():
    """Keepsake shoebox in the memory's colour: polka-dot lid with an overhanging rim, a satin ribbon tied
    in a bow, a handwritten label and a paper tag; crumpled tissue with photos and letters inside."""
    acc, accl = mat("Accent", "#ffd56b"), mat("AccentLight", "#ffeab5")
    paper, rib = mat("Paper", "#fffdf7"), mat("Ribbon", "#fffaf5")
    pencil = mat("Pencil", "#a898b8")
    W, D, H, T = 0.5, 0.32, 0.2, 0.012
    box("bottom", (W, T, D), (0, T / 2, 0), acc, bevel=0.004)
    for s_ in (-1, 1):
        box(f"wall_z{s_}", (W, H, T), (0, H / 2, s_ * (D / 2 - T / 2)), acc, bevel=0.004)
        box(f"wall_x{s_}", (T, H, D - 2 * T + 0.001), (s_ * (W / 2 - T / 2), H / 2, 0), acc, bevel=0.004)
    # a soft stripe printed round the foot of the box
    for s_ in (-1, 1):
        box(f"stripe_z{s_}", (W + 0.002, 0.016, 0.002), (0, 0.03, s_ * (D / 2 + 0.0005)), accl, bevel=0, ink=0)
        box(f"stripe_x{s_}", (0.002, 0.016, D + 0.002), (s_ * (W / 2 + 0.0005), 0.03, 0), accl, bevel=0, ink=0)
    # end label on the front of the box
    box("end_label", (0.13, 0.062, 0.003), (-0.12, 0.095, D / 2 + 0.0015), paper, bevel=0.0012, ink=0.003)
    for k in range(3):
        _scribble(f"end_line_{k}", (-0.175, 0.112 - k * 0.016, D / 2 + 0.0035), (1, 0, 0), (0, 1, 0),
                  0.1 - k * 0.025, pencil, amp=0.0018, r=0.001)

    # inside: crumpled tissue, two polaroids, a letter and a ticket
    IW, ID = W - 2 * T, D - 2 * T
    _crumple("tissue", IW - 0.004, ID - 0.004, H - 0.062, mat("Tissue", "#f8cddb"), amp=0.011, edge_rise=0.036,
             peaks=[(-0.2, -0.12, 0.012, 0.07), (0.21, 0.11, 0.012, 0.06), (0.2, -0.12, 0.01, 0.05)])
    _polaroid("photo_0", (-0.11, H - 0.052, 0.01), 0.28, paper, mat("PhotoSky", "#8ecbff"), w=0.1,
              tilt=(radians(-4), radians(3)))
    _polaroid("photo_1", (0.0, H - 0.046, -0.04), -0.2, paper, mat("PhotoRose", "#ffb3c1"), w=0.095,
              tilt=(radians(5), 0))
    box("envelope", (0.15, 0.008, 0.095), (0.12, H - 0.05, 0.03), mat("Envelope", "#ffe7a8"), bevel=0.003,
        rot=(radians(-3), radians(4), -0.15), ink=0.003)
    cyl("wax_seal", 0.012, 0.005, (0.12, H - 0.043, 0.025), mat("Wax", "#e0475f"), bevel=0.002, ink=0)
    box("ticket", (0.09, 0.003, 0.035), (-0.02, H - 0.043, 0.09), mat("Ticket", "#c9e7c3"), bevel=0.001,
        rot=(0, 0, 0.5), ink=0.003)

    # lid: overhanging top plate over a skirt, hinged on its back bottom edge
    LW, LD, SK = W + 0.028, D + 0.028, 0.05
    top_y = H + 0.001
    hinge = pivot("lid_pivot", (0, H - SK + 0.012, -LD / 2))
    lid = [box("lid", (LW + 0.014, 0.016, LD + 0.014), (0, top_y + 0.008, 0), acc, bevel=0.006)]
    for s_ in (-1, 1):
        lid.append(box(f"skirt_z{s_}", (LW, SK, 0.01), (0, top_y + 0.012 - SK / 2, s_ * (LD / 2 - 0.005)), acc,
                       bevel=0.003))
        lid.append(box(f"skirt_x{s_}", (0.01, SK, LD - 0.02), (s_ * (LW / 2 - 0.005), top_y + 0.012 - SK / 2, 0),
                       acc, bevel=0.003))
    lid.append(box("lid_lining", (LW - 0.024, 0.001, LD - 0.024), (0, top_y - 0.0004, 0), mat("Lining", "#fff3e6"),
                   bevel=0, ink=0))
    TOP = top_y + 0.016
    # ribbon: two bands crossing off-centre, tied in a bow where they meet
    BX, BZ, RW = 0.125, -0.01, 0.036
    e = LW / 2 + 0.007
    f = LD / 2 + 0.007
    yb = top_y + 0.012 - SK + 0.003
    band_x = [(-e + 0.0055, yb, BZ), (-e, top_y + 0.001, BZ), (-e, TOP + 0.0015, BZ),
              (e, TOP + 0.0015, BZ), (e, top_y + 0.001, BZ), (e - 0.0055, yb, BZ)]
    band_z = [(BX, yb, -f + 0.0055), (BX, top_y + 0.001, -f), (BX, TOP + 0.0035, -f),
              (BX, TOP + 0.0035, f), (BX, top_y + 0.001, f), (BX, yb, f - 0.0055)]
    lid.append(_ribbon("band_x", band_x, RW, rib, side=(0, 0, 1), thick=0.0025))
    lid.append(_ribbon("band_z", band_z, RW, rib, side=(1, 0, 0), thick=0.0025))
    lid += _bow("bow", (BX, TOP + 0.004, BZ), 0.072, rib, ry=radians(-8))
    # polka dots in AccentLight, kept clear of the ribbon, the label and the bow
    lx0, lz0, lw_, ld_ = -0.12, 0.075, 0.16, 0.085  # label on the lid
    k = 0
    sx, sz = 0.052, 0.05
    for i in range(-6, 7):
        for j in range(-4, 5):
            x = i * sx + (sx / 2 if j % 2 else 0)
            z = j * sz
            if abs(x) > LW / 2 - 0.02 or abs(z) > LD / 2 - 0.02:
                continue
            if abs(x - BX) < RW / 2 + 0.016 or abs(z - BZ) < RW / 2 + 0.016:
                continue
            if abs(x - lx0) < lw_ / 2 + 0.016 and abs(z - lz0) < ld_ / 2 + 0.016:
                continue
            lid.append(cyl(f"dot_{k}", 0.0105, 0.002, (x, TOP + 0.0006, z), accl, verts=20, bevel=0, ink=0))
            k += 1
    for s_ in (-1, 1):  # a row of dots on the long skirts too
        for i in range(-4, 5):
            x = i * 0.056 + 0.028
            if abs(x - BX) < RW / 2 + 0.014 or abs(x) > LW / 2 - 0.02:
                continue
            lid.append(cyl(f"skirt_dot_{s_}_{i}", 0.0085, 0.002, (x, top_y + 0.012 - SK / 2, s_ * (LD / 2 + 0.0006)),
                           accl, verts=20, bevel=0, rot=(radians(90), 0, 0), ink=0))
    # label plate with a printed frame and handwriting
    lid.append(box("label", (lw_, 0.003, ld_), (lx0, TOP + 0.0015, lz0), paper, bevel=0.0012, ink=0.003))
    lid.append(box("label_frame", (lw_ - 0.012, 0.001, ld_ - 0.012), (lx0, TOP + 0.0028, lz0), accl, bevel=0, ink=0))
    lid.append(box("label_inner", (lw_ - 0.018, 0.0012, ld_ - 0.018), (lx0, TOP + 0.0032, lz0), paper, bevel=0, ink=0))
    for k in range(3):
        lid.append(_scribble(f"label_line_{k}", (lx0 - 0.058, TOP + 0.0042, lz0 - 0.022 + k * 0.021), (1, 0, 0),
                             (0, 0, 1), 0.11 - k * 0.03, pencil, amp=0.0022, r=0.0011))
    # paper tag hanging off the front of the ribbon on a thread
    tx, ty, tz = BX + 0.045, top_y - 0.058, f + 0.006
    string = mat("String", "#a66d48")
    lid.append(tube("tag_string", [(BX + 0.006, TOP + 0.003, f - 0.012), (BX + 0.016, top_y + 0.004, f + 0.006),
                                   (tx - 0.004, ty + 0.034, tz + 0.001)], 0.0013, string, ink=0))
    tag_out = [(-0.022, -0.03), (0.022, -0.03), (0.022, 0.022), (0.0, 0.036), (-0.022, 0.022)]
    tag = prism("tag", tag_out, 0, 0.003, mat("Kraft", "#e6cfa8"), bevel=0.001, ink=0.003)
    tag.rotation_euler = (radians(90), radians(-12), 0)
    tag.location = P(tx, ty, tz)
    lid.append(tag)
    eye = cyl("tag_eyelet", 0.0045, 0.002, (tx - 0.006, ty + 0.025, tz + 0.0026), accl, verts=16, bevel=0,
              rot=(radians(90), 0, 0), ink=0)
    lid.append(eye)
    for k in range(2):
        lid.append(_scribble(f"tag_line_{k}", (tx - 0.014 + 0.004 * k, ty + 0.006 - k * 0.012, tz + 0.0032),
                             (math.cos(radians(12)), -math.sin(radians(12)), 0), (0, 1, 0), 0.026 - 0.006 * k, pencil,
                             amp=0.0014, r=0.0009, waves=4))
    heart = prism("tag_heart", _soft_heart(0.012, 24), 0, 0.0015, acc, bevel=0, ink=0)
    heart.rotation_euler = (radians(90), radians(-12), 0)
    heart.location = P(tx + 0.009, ty - 0.018, tz + 0.0032)
    lid.append(heart)
    attach(hinge, *lid)
    return 0.009


def biscuit_tin():
    """Round biscuit tin full of letters: rolled rims, a dotted band with a paper label, and an embossed
    flower on the lid. The lid tips back on lid_pivot (back of the lid's skirt)."""
    acc, accl = mat("Accent", "#5d8fd8"), mat("AccentLight", "#aec7ec")
    tin, paper = mat("Metal", "#c9ced6"), mat("Paper", "#fffdf7")
    cream = mat("Cream", "#fff4e2")
    R, H = 0.235, 0.14
    _lathe("body", [(0, 0.004), (R - 0.01, 0.0), (R - 0.002, 0.004), (R, 0.012), (R, H), (R - 0.006, H),
                    (R - 0.006, 0.014), (0, 0.014)], acc, steps=64)
    torus("foot_roll", R - 0.001, 0.0065, (0, 0.009, 0), accl, ink=0.004)
    _lathe("tin_liner", [(R - 0.0064, 0.0142), (R - 0.0064, H - 0.002), (R - 0.0074, H - 0.002), (R - 0.0074, 0.0142)],
           tin, steps=64)["ink"] = 0
    cyl("tin_floor", R - 0.007, 0.001, (0, 0.0145, 0), tin, verts=64, bevel=0, ink=0)
    torus("neck_roll", R - 0.002, 0.004, (0, H - 0.004, 0), tin, ink=0)
    # printed band with cream dots and a label
    _lathe("band", [(R + 0.0015, 0.035), (R + 0.0025, 0.038), (R + 0.0025, 0.098), (R + 0.0015, 0.101),
                    (R - 0.002, 0.101), (R - 0.002, 0.035)], accl, steps=64)
    n_dots = 30
    for i in range(n_dots):
        a = 2 * math.pi * (i + 0.5) / n_dots
        if abs(math.atan2(math.sin(a), math.cos(a))) < 0.36:  # leave room for the label at the front
            continue
        for row, yy in enumerate((0.052, 0.082)):
            aa = a + (math.pi / n_dots if row else 0)
            x, z = (R + 0.0028) * math.sin(aa), (R + 0.0028) * math.cos(aa)
            _ball(f"band_dot_{i}_{row}", 1, (x, yy, z), cream, scale=(0.0065, 0.0016, 0.0065),
                  rot=(0, 0, aa), ink=0, segs=14)
    box("label", (0.13, 0.054, 0.004), (0, 0.068, R + 0.006), paper, bevel=0.0015, ink=0.003)
    box("label_frame", (0.118, 0.042, 0.001), (0, 0.068, R + 0.0082), accl, bevel=0, ink=0)
    box("label_inner", (0.112, 0.036, 0.0012), (0, 0.068, R + 0.0088), paper, bevel=0, ink=0)
    pencil = mat("Pencil", "#a898b8")
    _scribble("label_line_0", (-0.04, 0.074, R + 0.0098), (1, 0, 0), (0, 1, 0), 0.08, pencil, amp=0.0026, r=0.0012,
              waves=7)
    _scribble("label_line_1", (-0.025, 0.06, R + 0.0098), (1, 0, 0), (0, 1, 0), 0.05, pencil, amp=0.0016, r=0.0009,
              waves=4)

    # inside: a bundle of letters tied with string, plus loose ones and a photo
    env, env2 = mat("Envelope", "#ffe7a8"), mat("EnvelopeBlue", "#dbe9ff")
    for i in range(4):
        box(f"bundle_{i}", (0.17, 0.008, 0.11), (-0.04, 0.02 + i * 0.009, -0.02), [paper, env, env2, paper][i],
            bevel=0.002, ry=0.25 + 0.05 * (i % 2 - 0.5), ink=0.003)
    string = mat("String", "#a66d48")
    bx, bz, bry, ytop = -0.04, -0.02, 0.25, 0.0535
    for k, (ux, uz, half) in enumerate(((1, 0, 0.087), (0, 1, 0.057))):
        pts = []
        for sgn, yy in ((-1, 0.022), (-1, ytop), (1, ytop), (1, 0.022)):
            ox, oz = rot2(ux * sgn * half, uz * sgn * half, bry)
            pts.append((bx + ox, yy, bz + oz))
        tube(f"twine_{k}", pts, 0.0018, string, ink=0)
    for s in (-1, 1):
        torus(f"twine_bow_{s}", 0.01, 0.0018, (-0.04 + s * 0.009, 0.057, -0.02), string,
              rot=(radians(80), 0, radians(25 * s)), ink=0)
    box("letter_loose", (0.15, 0.006, 0.1), (0.1, 0.03, 0.08), paper, bevel=0.002, rot=(radians(-14), 0, -0.6),
        ink=0.003)
    cyl("seal", 0.014, 0.005, (0.1, 0.038, 0.082), mat("Wax", "#c2364f"), bevel=0.002, ink=0)
    _polaroid("photo", (0.08, 0.026, -0.1), 0.5, paper, mat("PhotoSky", "#8ecbff"), w=0.09, tilt=(radians(4), 0))

    # lid: domed top with a rolled edge, an embossed ring and a flower in the middle
    LR = R + 0.012
    y0 = H - 0.032
    hinge = pivot("lid_pivot", (0, y0, -LR))
    lid = _lathe("lid", [(0, H + 0.008), (R + 0.003, H + 0.008), (R + 0.003, y0), (LR, y0), (LR, H + 0.016),
                         (LR - 0.006, H + 0.03), (LR - 0.02, H + 0.036), (R - 0.05, H + 0.04), (R - 0.052, H + 0.046),
                         (R - 0.058, H + 0.048), (R - 0.064, H + 0.046), (R - 0.066, H + 0.042), (0.06, H + 0.044),
                         (0, H + 0.045)], acc, steps=64)
    roll = torus("lid_roll", LR - 0.001, 0.006, (0, y0 + 0.002, 0), accl, ink=0.004)
    stripe = torus("lid_stripe", LR + 0.0003, 0.0022, (0, y0 + 0.026, 0), cream, ink=0)
    under = cyl("lid_under", R + 0.002, 0.001, (0, H + 0.0072, 0), tin, verts=64, bevel=0, ink=0)
    disc = cyl("lid_disc", R - 0.075, 0.006, (0, H + 0.046, 0), accl, verts=56, bevel=0.003, ink=0.003)
    parts = [lid, roll, stripe, under, disc]
    YF = H + 0.05
    for i in range(6):  # embossed flower
        a = i * math.pi / 3
        parts.append(_ball(f"petal_{i}", 1, (0.04 * math.sin(a), YF, 0.04 * math.cos(a)), cream,
                           scale=(0.022, 0.032, 0.006), rot=(0, 0, a), ink=0.003, segs=20))
    parts.append(_ball("flower_heart", 0.019, (0, YF + 0.002, 0), mat("Honey", "#ffc95c"), scale=(1, 1, 0.45),
                       ink=0.003, segs=20))
    for i in range(24):  # beaded ring of little dots round the disc
        a = 2 * math.pi * i / 24
        parts.append(_ball(f"lid_bead_{i}", 0.0042, ((R - 0.09) * math.sin(a), H + 0.049, (R - 0.09) * math.cos(a)),
                           cream, scale=(1, 1, 0.6), ink=0, segs=10))
    for i in range(12):  # tiny leaves between the petals
        a = i * math.pi / 6 + math.pi / 6
        if i % 2:
            continue
        parts.append(_ball(f"leaf_{i}", 1, (0.068 * math.sin(a), H + 0.0495, 0.068 * math.cos(a)),
                           mat("Leaf", "#6cc57c"), scale=(0.008, 0.016, 0.0025), rot=(0, 0, a), ink=0.002, segs=12))
    attach(hinge, *parts)
    return 0.009


def suitcase():
    """Little vintage suitcase lying flat, with leather straps; opens on lid_pivot."""
    acc, leather = mat("Accent", "#2f7f86"), mat("Leather", "#8a5234")
    W, D, H = 0.6, 0.42, 0.12
    box("base", (W, H, D), (0, H / 2, 0), acc, bevel=0.03)
    box("lining", (W - 0.06, 0.004, D - 0.06), (0, H + 0.002, 0), mat("Lining", "#e9dccb"), bevel=0, ink=0)
    box("ticket", (0.16, 0.006, 0.07), (0.1, H + 0.008, 0.05), mat("Ticket", "#f6d27a"), bevel=0.002, ry=-0.3, ink=0.003)
    box("scarf", (0.3, 0.03, 0.16), (-0.1, H + 0.017, -0.04), mat("Scarf", "#f48fb1"), bevel=0.014, ry=0.2, ink=0.004)
    for x in (-0.2, 0.2):
        box(f"latch_{x}", (0.05, 0.035, 0.012), (x, H - 0.015, D / 2 + 0.004), brass(), bevel=0.004, ink=0.003)
    hinge = pivot("lid_pivot", (0, H, -D / 2))
    lid = box("lid", (W, 0.09, D), (0, H + 0.045, 0), acc, bevel=0.03)
    parts = [lid]
    for x in (-0.16, 0.16):
        parts.append(box(f"strap_{x}", (0.05, 0.095, D + 0.012), (x, H + 0.045, 0), leather, bevel=0.006, ink=0.003))
    for sx in (-1, 1):
        for sz in (-1, 1):
            parts.append(box(f"corner_{sx}{sz}", (0.07, 0.095, 0.07), (sx * (W / 2 - 0.03), H + 0.045, sz * (D / 2 - 0.03)),
                             leather, bevel=0.012, ink=0.003))
    parts.append(tube("handle", [(-0.09, H + 0.05, D / 2), (-0.08, H + 0.05, D / 2 + 0.05), (0, H + 0.05, D / 2 + 0.065),
                                 (0.08, H + 0.05, D / 2 + 0.05), (0.09, H + 0.05, D / 2)], 0.014, leather, ink=0.003))
    attach(hinge, *parts)
    return 0.01


# ---------------------------------------------------------------- more furniture

def chair():
    w, acc = wood(), mat("Accent", "#f48fb1")
    for x in (-0.19, 0.19):
        for z in (0.05, 0.41):
            cyl("leg", 0.02, 0.44, (x, 0.22, z), w, verts=16, bevel=0.004)
        box(f"post_{x}", (0.035, 0.52, 0.035), (x, 0.7, 0.03), w, bevel=0.008)
    box("seat", (0.46, 0.045, 0.44), (0, 0.46, 0.23), w, bevel=0.012)
    box("cushion", (0.4, 0.05, 0.38), (0, 0.5, 0.25), acc, bevel=0.02)
    for y in (0.72, 0.9):
        box(f"slat_{y}", (0.38, 0.07, 0.025), (0, y, 0.03), w, bevel=0.008)
    return 0.01


def armchair():
    acc, accl = mat("Accent", "#7fcf8e"), mat("AccentLight", "#bfe8c6")
    W, D = 0.95, 0.9
    box("base", (W, 0.28, D - 0.08), (0, 0.27, 0.46), acc, bevel=0.06)
    box("back", (W, 0.62, 0.22), (0, 0.68, 0.13), acc, bevel=0.08)
    for s_ in (-1, 1):
        box(f"arm_{s_}", (0.18, 0.5, 0.86), (s_ * (W / 2 - 0.09), 0.43, 0.46), acc, bevel=0.07)
    box("seat", (W - 0.36, 0.13, 0.62), (0, 0.47, 0.55), accl, bevel=0.05)
    box("back_cushion", (W - 0.38, 0.36, 0.12), (0, 0.76, 0.3), accl, bevel=0.05)
    box("throw", (0.36, 0.02, 0.5), (0.2, 0.545, 0.55), mat("Throw", "#fff0c9"), bevel=0.01, ry=0.2, ink=0.004)
    for x in (-0.38, 0.38):
        for z in (0.12, 0.8):
            cyl("leg", 0.032, 0.13, (x, 0.065, z), wood_dark(), r2=0.024, bevel=0.006)
    return 0.013


def coffee_table():
    """Free-standing: centred on the origin."""
    w = wood()
    box("top", (1.1, 0.05, 0.6), (0, 0.4, 0), w, bevel=0.02)
    box("shelf", (1.0, 0.03, 0.5), (0, 0.12, 0), wood_dark(), bevel=0.01)
    for x in (-0.48, 0.48):
        for z in (-0.24, 0.24):
            cyl("leg", 0.03, 0.38, (x, 0.19, z), w, verts=16, bevel=0.006)
    books = [mat(f"Book{i}", c) for i, c in enumerate(BOOK_COLORS)]
    for i, (x, h, ry) in enumerate([(-0.2, 0.05, 0.1), (-0.18, 0.04, -0.15)]):
        box(f"shelf_book_{i}", (0.32, h, 0.24), (x, 0.135 + h / 2 + i * 0.05, 0), books[i + 2], bevel=0.008, ry=ry, ink=0.004)
    cyl("vase", 0.05, 0.14, (-0.38, 0.495, -0.12), mat("Accent", "#7fcf8e"), r2=0.035, bevel=0.008)
    for i in range(3):
        a = i * 2.1
        tube(f"stem_{i}", [(-0.38, 0.55, -0.12), (-0.38 + 0.03 * math.cos(a), 0.66, -0.12 + 0.03 * math.sin(a))], 0.004,
             mat("Leaf", "#6cc57c"))
        sphere(f"bloom_{i}", 0.026, (-0.38 + 0.03 * math.cos(a), 0.67, -0.12 + 0.03 * math.sin(a)), mat("Bloom", "#ffd56b"), ink=0.003)
    return 0.01


def wall_frames():
    """Gallery wall of three little paintings; back at z = 0, bottom at y = 0."""
    frames = [((0.62, 0.46), (0, 0.42), "#fffaf5", ("#8ecbff", "#7fcf8e", "#ffd56b")),
              ((0.3, 0.4), (-0.56, 0.52), "#d79b6c", ("#ffe4ec", "#f48fb1", "#fffaf5")),
              ((0.34, 0.3), (0.58, 0.3), "#3a2a4a", ("#fff0c9", "#ff9e7a", "#b48cf0"))]
    for i, ((w_, h_), (x, y), fc, (sky, land, sun)) in enumerate(frames):
        box(f"frame_{i}", (w_, h_, 0.035), (x, y + h_ / 2, 0.0175), mat(f"Frame{i}", fc), bevel=0.008)
        box(f"mat_{i}", (w_ - 0.06, h_ - 0.06, 0.004), (x, y + h_ / 2, 0.037), mat(f"Sky{i}", sky), bevel=0, ink=0)
        box(f"hill_{i}", (w_ - 0.06, (h_ - 0.06) * 0.35, 0.004), (x, y + 0.03 + (h_ - 0.06) * 0.175, 0.039),
            mat(f"Land{i}", land), bevel=0, ink=0)
        cyl(f"sun_{i}", min(w_, h_) * 0.11, 0.004, (x + w_ * 0.18, y + h_ * 0.66, 0.04), mat(f"Sun{i}", sun),
            rot=(radians(90), 0, 0), bevel=0, ink=0)
    return 0.008


def wall_clock():
    """Round clock centred on its origin; back at z = 0."""
    cyl("case", 0.25, 0.05, (0, 0, 0.025), mat("Accent", "#f48fb1"), verts=48, rot=(radians(90), 0, 0), bevel=0.015)
    cyl("face", 0.215, 0.006, (0, 0, 0.052), mat("Paper", "#fffdf7"), verts=48, rot=(radians(90), 0, 0), bevel=0, ink=0)
    ink_m = mat("Hands", "#3a2a4a")
    for i in range(12):
        a = i * math.pi / 6
        L = 0.035 if i % 3 == 0 else 0.018
        box(f"tick_{i}", (0.01, L, 0.004), (0.18 * math.sin(a), 0.18 * math.cos(a), 0.057), ink_m, bevel=0,
            rot=(0, -a, 0) if False else (0, 0, 0), ink=0)
    # hands point at 12 and turn on their pivots (rotation about z); the website sets the real time
    hp, mp, sp = pivot("hour_pivot", (0, 0, 0.06)), pivot("minute_pivot", (0, 0, 0.06)), pivot("second_pivot", (0, 0, 0.06))
    attach(hp, box("hour", (0.016, 0.1, 0.006), (0, 0.04, 0.06), ink_m, bevel=0, ink=0))
    attach(mp, box("minute", (0.011, 0.155, 0.006), (0, 0.065, 0.063), ink_m, bevel=0, ink=0))
    attach(sp, box("second", (0.005, 0.17, 0.004), (0, 0.06, 0.066), mat("Accent", "#f48fb1"), bevel=0, ink=0))
    cyl("pin", 0.014, 0.012, (0, 0, 0.068), brass(), rot=(radians(90), 0, 0), bevel=0, ink=0)
    return 0.008


def wall_shelf():
    """Floating shelf; its top is at y = 0.02, back at z = 0. Right end kept free for a memory."""
    box("board", (1.0, 0.04, 0.24), (0, 0, 0.12), wood(), bevel=0.008)
    for x in (-0.38, 0.38):
        box(f"bracket_{x}", (0.03, 0.12, 0.16), (x, -0.08, 0.08), wood_dark(), bevel=0.006)
    cyl("pot", 0.06, 0.09, (-0.38, 0.065, 0.12), mat("Pot", "#e58e65"), r2=0.07, bevel=0.006)
    leaf = mat("Leaf", "#6cc57c")
    for i in range(6):
        a = i * math.pi / 3
        sphere(f"succ_{i}", 0.04, (-0.38 + 0.03 * math.cos(a), 0.13, 0.12 + 0.03 * math.sin(a)), leaf,
               scale=(0.6, 0.6, 1.2), rot=(math.cos(a) * 0.6, 0, a), ink=0.003)
    books = [mat(f"Book{i}", c) for i, c in enumerate(BOOK_COLORS)]
    x = -0.24
    for i in range(4):
        bw, bh = 0.045 + 0.01 * (i % 2), 0.19 + 0.03 * ((i * 7) % 3)
        box(f"book_{i}", (bw, bh, 0.16), (x + bw / 2, 0.02 + bh / 2, 0.12), books[(i * 3) % len(books)], bevel=0.006, ink=0.004)
        x += bw + 0.004
    box("lean", (0.045, 0.2, 0.16), (x + 0.05, 0.11, 0.12), books[5], bevel=0.006, rot=(0, radians(-20), 0), ink=0.004)
    return 0.008


# ---------------------------------------------------------------- furniture that opens
# Drawers slide out on drawer_<n>_pivot (the website moves it along +z) and wardrobe doors swing on
# door_l_pivot / door_r_pivot (rotation.y: negative opens the left door, positive the right). The
# carcasses are hollow, so there is something to see when they open.

def inner_wood():
    return mat("Inner", "#b98058")


def pebble(name, r, at, m, scale=None, rot=(0, 0, 0), ink=None):
    """A low-poly sphere for small things nobody looks at closely (knobs, socks, marbles)."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=14, ring_count=8, location=P(*at), rotation=rot)
    return _finish(bpy.context.active_object, name, m, 0, 0, ink, scale)


PASTELS = ["#9fc7e8", "#f6d36b", "#c7a3e0", "#7fcf8e", "#f4a6b8", "#ffb38a", "#a8e0d2"]


def _socks(tag, cx, y, cz, w, d):
    out = []
    for i in range(5):
        x = cx - w / 2 + 0.06 + random.random() * (w - 0.12)
        z = cz - d / 2 + 0.06 + random.random() * (d - 0.12)
        c = mat(f"Sock{i % 4}", PASTELS[(i * 2) % len(PASTELS)])
        out.append(pebble(f"sock_{tag}_{i}", 1, (x, y + 0.026, z), c, scale=(0.045, 0.032, 0.03),
                          rot=(0, 0, random.random() * 3), ink=0.003))
    return out


def _letters(tag, cx, y, cz, w, d):
    paper, wax, ribbon = mat("Envelope", "#fff4e2"), mat("Wax", "#c0392b"), mat("Ribbon", "#e86f8c")
    out = []
    for i in range(4):
        ry = random.uniform(-0.35, 0.35)
        x, z = cx + random.uniform(-w / 4, w / 4), cz + random.uniform(-d / 5, d / 5)
        out.append(box(f"envelope_{tag}_{i}", (0.16, 0.008, 0.11), (x, y + 0.005 + i * 0.009, z), paper,
                       bevel=0.002, ry=ry, ink=0.002))
        if i == 3:
            out.append(cyl(f"wax_{tag}", 0.014, 0.004, (x, y + 0.04, z), wax, bevel=0.001, ink=0))
    out.append(box(f"ribbon_{tag}", (0.02, 0.004, 0.13), (cx, y + 0.04, cz), ribbon, bevel=0, ink=0))
    return out


def _photos(tag, cx, y, cz, w, d):
    white = mat("Polaroid", "#fffdf8")
    out = []
    for i in range(4):
        ry = random.uniform(-0.6, 0.6)
        x, z = cx + random.uniform(-w / 3, w / 3), cz + random.uniform(-d / 4, d / 4)
        out.append(box(f"polaroid_{tag}_{i}", (0.09, 0.004, 0.11), (x, y + 0.003 + i * 0.005, z), white,
                       bevel=0.001, ry=ry, ink=0.0015))
        ox, oz = rot2(0, -0.008, ry)
        out.append(box(f"pic_{tag}_{i}", (0.074, 0.002, 0.074), (x + ox, y + 0.006 + i * 0.005, z + oz),
                       mat(f"Pic{i}", PASTELS[(i + 3) % len(PASTELS)]), bevel=0, ry=ry, ink=0))
    return out


def _trinkets(tag, cx, y, cz, w, d):
    out = [
        pebble(f"marble_{tag}_0", 0.018, (cx - w / 4, y + 0.018, cz), mat("Marble", "#7fb8e8"), ink=0.002),
        pebble(f"marble_{tag}_1", 0.016, (cx - w / 4 + 0.05, y + 0.016, cz + 0.04), mat("Marble2", "#f48fb1"), ink=0.002),
        torus(f"ring_{tag}", 0.018, 0.005, (cx + w / 5, y + 0.005, cz - 0.03), brass(), ink=0.0015),
        box(f"notebook_{tag}", (0.14, 0.02, 0.1), (cx + w / 6, y + 0.01, cz + 0.06), mat("Notebook", "#9fc7e8"),
            bevel=0.004, ry=0.3, ink=0.002),
        tube(f"key_{tag}", [(cx - 0.02, y + 0.006, cz - d / 4), (cx + 0.05, y + 0.006, cz - d / 4)], 0.004, brass(),
             ink=0.0015),
        torus(f"key_bow_{tag}", 0.012, 0.004, (cx - 0.032, y + 0.006, cz - d / 4), brass(), ink=0.0015),
    ]
    return out


def _tees(tag, cx, y, cz, w, d):
    out = []
    for i in range(3):
        out.append(box(f"tee_{tag}_{i}", (min(0.26, w * 0.42), 0.03, min(0.22, d * 0.6)),
                       (cx + (i - 1) * w * 0.3, y + 0.016, cz), mat(f"Tee{i}", PASTELS[(i * 3 + 1) % len(PASTELS)]),
                       bevel=0.01, ry=random.uniform(-0.1, 0.1), ink=0.003))
    return out


FILL = [_letters, _socks, _photos, _trinkets, _tees]


def carcass(W, y0, y1, D, m, T=0.025, legs_off=False):
    """An open-fronted box: back, sides, base. The top is left to the caller."""
    H = y1 - y0
    parts = [box("back", (W, H, T), (0, y0 + H / 2, T / 2), inner_wood(), bevel=0.004)]
    for s_ in (-1, 1):
        parts.append(box(f"side_{s_}", (T, H, D), (s_ * (W / 2 - T / 2), y0 + H / 2, D / 2), m, bevel=0.008))
    parts.append(box("base", (W, T, D), (0, y0 + T / 2, D / 2), m, bevel=0.006))
    return parts


def drawer(idx, cx, cy, fw, fh, front, depth, front_m, knobs, fill):
    """A drawer whose front sits at z=`front`: a tray behind it holds a few small things."""
    inner = inner_wood()
    pv = pivot(f"drawer_{idx}_pivot", (cx, cy, front))
    iw, th = fw - 0.03, fh * 0.72
    yb = cy - fh / 2 + 0.018
    zc = front - depth / 2
    parts = [box(f"front_{idx}", (fw, fh, 0.022), (cx, cy, front - 0.006), front_m, bevel=0.01)]
    parts.append(box(f"tray_base_{idx}", (iw, 0.012, depth), (cx, yb, zc), inner, bevel=0, ink=0.002))
    for s_ in (-1, 1):
        parts.append(box(f"tray_side_{idx}_{s_}", (0.012, th, depth), (cx + s_ * (iw / 2 - 0.006), yb + th / 2, zc),
                         inner, bevel=0, ink=0.002))
    parts.append(box(f"tray_back_{idx}", (iw, th, 0.012), (cx, yb + th / 2, front - depth + 0.006), inner, bevel=0, ink=0.002))
    for k, kx in enumerate(knobs):
        parts.append(pebble(f"knob_{idx}_{k}", 0.019, (cx + kx, cy, front + 0.02), brass(), ink=0))
    parts += fill(str(idx), cx, yb + 0.006, zc + 0.01, iw - 0.03, depth - 0.04)
    attach(pv, *parts)
    return pv


def nightstand():
    w, accl = wood(), mat("AccentLight", "#ffd0e0")
    W, D = 0.5, 0.42
    carcass(W, 0.06, 0.525, D, w)
    box("top", (W + 0.04, 0.035, D + 0.03), (0, 0.5425, D / 2 + 0.01), w, bevel=0.012)
    box("rail", (W - 0.05, 0.02, D - 0.03), (0, 0.31, D / 2 + 0.01), inner_wood(), bevel=0.003, ink=0.002)
    fills = random.sample(FILL, 2)
    for i, y in enumerate((0.42, 0.2)):
        drawer(i, 0, y, W - 0.08, 0.17, D + 0.012, D - 0.06, accl, [0], fills[i])
    for x in (-1, 1):
        for z in (0.06, D - 0.06):
            cyl("leg", 0.022, 0.06, (x * (W / 2 - 0.05), 0.03, z), wood_dark(), bevel=0.005)
    return 0.01


def desk():
    w, accl = wood(), mat("AccentLight", "#ffd0e0")
    W, H, D = 1.3, 0.76, 0.62
    box("top", (W, 0.045, D), (0, H - 0.0225, D / 2), w, bevel=0.012)
    px, pw = W / 2 - 0.23, 0.42
    box("ped_back", (pw, H - 0.045, 0.02), (px, (H - 0.045) / 2, 0.03), inner_wood(), bevel=0.003)
    for s_ in (-1, 1):
        box(f"ped_side_{s_}", (0.02, H - 0.045, D - 0.04), (px + s_ * (pw / 2 - 0.01), (H - 0.045) / 2, D / 2), w, bevel=0.006)
    box("ped_base", (pw, 0.03, D - 0.04), (px, 0.015, D / 2), w, bevel=0.004)
    for y in (0.47, 0.25):
        box(f"ped_rail_{y}", (pw - 0.04, 0.02, D - 0.06), (px, y, D / 2), inner_wood(), bevel=0.003, ink=0.002)
    fills = random.sample(FILL, 3)
    for i, y in enumerate((0.58, 0.36, 0.14)):
        drawer(i, px, y, 0.36, 0.18, D, D - 0.1, accl, [0], fills[i])
    for z in (0.06, D - 0.06):
        box(f"leg_{z}", (0.05, H - 0.045, 0.05), (-W / 2 + 0.05, (H - 0.045) / 2, z), w, bevel=0.008)
    box("modesty", (W - 0.5, 0.3, 0.02), (-0.2, 0.55, 0.04), wood_dark(), bevel=0.004)
    return 0.01


def dresser():
    w, accl = wood(), mat("AccentLight", "#ffd0e0")
    W, D = 1.1, 0.5
    carcass(W, 0.08, 0.92, D, w)
    box("top", (W + 0.04, 0.04, D + 0.03), (0, 0.9, D / 2 + 0.01), w, bevel=0.012)
    for y in (0.62, 0.38):
        box(f"rail_{y}", (W - 0.05, 0.02, D - 0.03), (0, y, D / 2 + 0.01), inner_wood(), bevel=0.003, ink=0.002)
    for x in (-0.5, 0.5):
        for z in (0.06, D - 0.06):
            cyl("leg", 0.03, 0.08, (x, 0.04, z), wood_dark(), r2=0.022, bevel=0.005)
    fills = random.sample(FILL, 3)
    for i, y in enumerate((0.74, 0.5, 0.26)):
        drawer(i, 0, y, W - 0.1, 0.2, D + 0.012, D - 0.08, accl, [-0.25, 0.25], fills[i])
    # a little framed photo and a candle on the left; the right side is kept clear for a memory
    box("frame", (0.17, 0.21, 0.025), (-0.38, 1.025, D / 2 - 0.08), mat("Accent", "#f48fb1"), bevel=0.008,
        rot=(radians(-8), 0, radians(12)))
    cyl("candle", 0.035, 0.11, (-0.18, 0.975, D / 2 - 0.02), mat("Wax", "#fff6e8"), bevel=0.006)
    return 0.01


def wardrobe():
    w, accl, acc = wood(), mat("AccentLight", "#ffd0e0"), mat("Accent", "#f48fb1")
    W, D, Y0, Y1 = 1.2, 0.6, 0.1, 1.95
    carcass(W, Y0, Y1, D, w)
    box("roof", (W, 0.025, D), (0, Y1 - 0.0125, D / 2), w, bevel=0.006)
    box("crown", (W + 0.08, 0.06, D + 0.05), (0, 1.98, D / 2 + 0.01), w, bevel=0.015)
    box("plinth", (W - 0.04, 0.1, D - 0.04), (0, 0.05, D / 2), wood_dark(), bevel=0.01)

    # inside: a rail of clothes on hangers, a shelf of folded jumpers, shoes and a hatbox below
    cyl("rail", 0.012, W - 0.05, (0, 1.76, D / 2), brass(), rot=(0, radians(90), 0), bevel=0, ink=0.002)
    clothes = [(-0.42, "#9fc7e8", 0.95, 0.06), (-0.27, "#f6d36b", 0.7, 0.05), (-0.1, "#c7a3e0", 1.05, 0.05),
               (0.06, "#7fcf8e", 0.62, 0.07), (0.21, "#f4a6b8", 0.85, 0.05), (0.38, "#ffb38a", 0.72, 0.06)]
    for i, (x, c, L, t) in enumerate(clothes):
        m_ = mat(f"Cloth{i}", c)
        tube(f"hook_{i}", [(x, 1.735, D / 2), (x, 1.765, D / 2 + 0.012), (x, 1.79, D / 2), (x, 1.77, D / 2 - 0.012)],
             0.003, brass(), ink=0)
        tube(f"hanger_{i}", [(x, 1.7, D / 2 - 0.19), (x, 1.735, D / 2), (x, 1.7, D / 2 + 0.19)], 0.006, wood_dark(), ink=0.002)
        box(f"cloth_{i}", (t, L, 0.4), (x, 1.7 - L / 2, D / 2), m_, bevel=0.025, rot=(0, 0, radians(random.uniform(-3, 3))),
            ink=0.004)
    box("shelf", (W - 0.05, 0.025, D - 0.04), (0, 0.45, D / 2 + 0.01), inner_wood(), bevel=0.003, ink=0.003)
    for i in range(3):
        box(f"jumper_{i}", (0.3, 0.07, 0.3), (-0.33, 0.498 + i * 0.072, D / 2 + 0.02),
            mat(f"Jumper{i}", PASTELS[(i * 2 + 1) % len(PASTELS)]), bevel=0.025, ry=random.uniform(-0.08, 0.08), ink=0.003)
    cyl("hatbox", 0.15, 0.17, (0.3, 0.548, D / 2), mat("Accent", "#f48fb1"), bevel=0.01)
    cyl("hatbox_lid", 0.155, 0.03, (0.3, 0.64, D / 2), mat("AccentLight", "#ffd0e0"), bevel=0.008)
    for i, x in enumerate((-0.28, -0.16)):
        box(f"shoe_{i}", (0.09, 0.07, 0.24), (x, 0.15, D / 2 + 0.06), mat("Shoe", "#8f5a6e"), bevel=0.03, ink=0.003)
    box("shoebox", (0.34, 0.14, 0.24), (0.25, 0.19, D / 2), mat("ShoeBox", "#fff4e2"), bevel=0.01)

    # two doors hinged at the outer edges
    for side, s_ in (("l", -1), ("r", 1)):
        hp = pivot(f"door_{side}_pivot", (s_ * (W / 2 - 0.01), 1.03, D + 0.012))
        x = s_ * (W / 4 + 0.002)
        parts = [box(f"door_{side}", (W / 2 - 0.03, 1.8, 0.022), (x, 1.03, D + 0.012), accl, bevel=0.01)]
        for y in (1.45, 0.62):
            parts.append(box(f"inset_{side}_{y}", (W / 2 - 0.18, 0.62, 0.012), (x, y, D + 0.026), acc, bevel=0.012, ink=0.004))
        parts.append(pebble(f"knob_{side}", 0.024, (s_ * 0.06, 1.05, D + 0.04), brass(), ink=0))
        attach(hp, *parts)
    return 0.012


def string_lights():
    """Fairy-light garland; anchors at y = 0, 3 m wide, back at z = 0."""
    cord = mat("Cord", "#3a2a4a")
    pts = []
    n = 60
    for i in range(n + 1):
        t = i / n
        x = -1.5 + 3 * t
        span = (t * 2) % 1
        pts.append((x, -0.32 * math.sin(math.pi * span), 0.06))
    tube("cord", pts, 0.006, cord)
    bulbs = [mat("Glow", "#fff2c2"), mat("Glow", "#fff2c2")]
    for i in range(1, 20):
        t = i / 20
        x = -1.5 + 3 * t
        y = -0.32 * math.sin(math.pi * ((t * 2) % 1))
        cyl(f"cap_{i}", 0.012, 0.025, (x, y - 0.02, 0.06), mat("Cap", "#5b4a6b"), bevel=0, ink=0)
        sphere(f"bulb_{i}", 0.026, (x, y - 0.05, 0.06), bulbs[0], scale=(1, 1, 1.3), ink=0)
    return 0.0


def trunk():
    acc, leather = mat("Accent", "#8e7cc3"), mat("Leather", "#5b4a6b")
    W, D = 0.9, 0.5
    box("body", (W, 0.36, D), (0, 0.18, D / 2), acc, bevel=0.02)
    box("lid", (W + 0.02, 0.14, D + 0.02), (0, 0.43, D / 2), acc, bevel=0.06)
    for x in (-0.28, 0.28):
        box(f"strap_{x}", (0.06, 0.505, D + 0.025), (x, 0.252, D / 2), leather, bevel=0.01, ink=0.004)
    for sx in (-1, 1):
        for y in (0.04, 0.46):
            box(f"corner_{sx}_{y}", (0.07, 0.08, D + 0.03), (sx * (W / 2 - 0.02), y, D / 2), brass(), bevel=0.01, ink=0.004)
    box("latch", (0.08, 0.08, 0.02), (0, 0.35, D + 0.015), brass(), bevel=0.008, ink=0.004)
    return 0.012


def rocking_chair():
    w = wood()
    for x in (-0.24, 0.24):
        tube(f"rocker_{x}", [(x, 0.04 + 0.6 * (z - 0.4) ** 2, z) for z in [i * 0.05 - 0.1 for i in range(21)]], 0.022, wood_dark(),
             ink=0.008)
        for z in (0.2, 0.62):
            cyl(f"leg_{x}_{z}", 0.022, 0.4, (x, 0.24, z), w, verts=16, bevel=0.004)
        box(f"post_{x}", (0.04, 0.85, 0.04), (x, 0.82, 0.16), w, bevel=0.008)
        box(f"arm_{x}", (0.05, 0.04, 0.48), (x * 1.04, 0.68, 0.38), w, bevel=0.01)
        cyl(f"armpost_{x}", 0.018, 0.22, (x * 1.04, 0.56, 0.58), w, verts=12, bevel=0.003)
    box("seat", (0.52, 0.05, 0.48), (0, 0.44, 0.4), w, bevel=0.012)
    box("cushion", (0.46, 0.06, 0.42), (0, 0.49, 0.41), mat("Accent", "#ffb54d"), bevel=0.025)
    for y in (0.75, 0.95, 1.15):
        box(f"slat_{y}", (0.46, 0.06, 0.025), (0, y, 0.16), w, bevel=0.008)
    return 0.01


def floor_cushions():
    acc, accl = mat("Accent", "#f48fb1"), mat("AccentLight", "#ffd0e0")
    for i, (x, z, m) in enumerate([(-0.25, 0, acc), (0.36, 0.26, accl)]):
        cyl(f"cushion_{i}", 0.32, 0.15, (x, 0.075, z), m, verts=40, bevel=0.06)
        sphere(f"button_{i}", 0.02, (x, 0.152, z), mat("Button", "#fffaf5"), ink=0)
    return 0.012


def plant_tall():
    cyl("pot", 0.2, 0.46, (0, 0.23, 0), mat("PotWhite", "#f3ece4"), r2=0.25, bevel=0.012)
    cyl("band", 0.255, 0.06, (0, 0.41, 0), mat("Accent", "#7fcf8e"), bevel=0.01, ink=0.004)
    cyl("soil", 0.23, 0.02, (0, 0.455, 0), mat("Soil", "#6b4a3a"), bevel=0, ink=0)
    leaves = [mat("Leaf", "#6cc57c"), mat("LeafDark", "#4fa862")]
    stem = mat("Stem", "#4f8a55")
    for i in range(9):
        a = i * 2.39996
        r = 0.12 + 0.2 * random.random()
        top = 0.85 + 0.6 * random.random()
        tip = (r * math.cos(a), top, r * math.sin(a))
        tube(f"stem_{i}", [(0, 0.45, 0), (tip[0] * 0.4, (0.45 + top) / 2, tip[2] * 0.4), tip], 0.008, stem)
        sphere(f"leaf_{i}", 1, None, leaves[i % 2], scale=(0.15, 0.02, 0.21),
               rot=(0.9 + 0.3 * random.random(), 0, a + math.pi / 2), loc_b=P(*tip), ink=0.004)
    return 0.008


def books_stack():
    books = [mat(f"Book{i}", c) for i, c in enumerate(BOOK_COLORS)]
    y = 0
    for i in range(4):
        h = 0.045 + 0.015 * (i % 2)
        box(f"book_{i}", (0.3 - i * 0.03, h, 0.22 - i * 0.015), (0, y + h / 2, 0), books[(i * 5 + 1) % len(books)],
            bevel=0.008, ry=random.uniform(-0.3, 0.3), ink=0.004)
        y += h
    return 0.008


def globe():
    cyl("base", 0.08, 0.025, (0, 0.0125, 0), wood_dark(), bevel=0.006)
    cyl("stem", 0.012, 0.06, (0, 0.05, 0), brass(), bevel=0)
    sphere("earth", 0.12, (0, 0.2, 0), mat("Ocean", "#8ecbff"))
    land = mat("Land", "#9be08f")
    for i, (a, b) in enumerate([(0.4, 0.5), (2.0, -0.2), (3.6, 0.3), (5.0, -0.5), (1.2, -0.6)]):
        x, y, z = math.cos(a) * math.cos(b), math.sin(b), math.sin(a) * math.cos(b)
        sphere(f"land_{i}", 0.05, (x * 0.098, 0.2 + y * 0.098, z * 0.098), land, ink=0)
    torus("meridian", 0.135, 0.006, (0, 0.2, 0), brass(), rot=(radians(90), radians(23), 0), ink=0)
    return 0.006


def desk_lamp():
    metal = mat("Metal", "#5b4a6b")
    cyl("base", 0.08, 0.025, (0, 0.0125, 0), metal, bevel=0.006)
    cyl("pole", 0.011, 0.3, (0, 0.17, 0), metal, verts=12, bevel=0)
    cyl("shade", 0.1, 0.12, (0, 0.36, 0), mat("Accent", "#f48fb1"), r2=0.045, bevel=0.006)
    sphere("bulb", 0.035, (0, 0.32, 0), mat("Glow", "#fff7d6"), ink=0)
    return 0.007


# ---------------------------------------------------------------- Mochi, the house spirit (the pet)

def _ball(name, r, at, m, scale=(1, 1, 1), rot=(0, 0, 0), ink=None, segs=40):
    """Smoother UV sphere than sphere(): `scale` is in the ball's own Blender axes (x, depth, height)."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=segs, ring_count=segs // 2, location=P(*at), rotation=rot)
    return _finish(bpy.context.active_object, name, m, 0, 0, ink, scale)


def mochi():
    """Round cream house spirit, ~0.42 m tall, standing on the origin and facing +z.

    Pivots the site animates: body_pivot (squash/bounce, everything but the feet), eye_l/eye_r_pivot
    (scale y to blink), foot_l/foot_r_pivot (swing x to walk), arm_l/arm_r_pivot (rotate z to wave),
    sprout_pivot (sway), tail_pivot. "_l" is the -x side (viewer's left when Mochi faces the camera).
    """
    fur, feet_m = mat("Fur", "#fff3e6"), mat("Feet", "#ffd9c2")
    eye_m, hi_m = mat("Eye", "#2a1f33"), mat("GlowEye", "#ffffff")
    blush_m, mouth_m = mat("Blush", "#ffb3c1"), mat("Mouth", "#3a2a4a")
    leaf, leaf_d, tail_m = mat("Leaf", "#6cc57c"), mat("LeafDark", "#4fa862"), mat("Tail", "#ffe7a8")

    R, SY, CY = 0.17, 0.9, 0.19  # body radius, vertical squash, centre height
    RY = R * SY

    def surf_z(x, y, out=0.0):
        """z of the body's front surface at (x, y), pushed out by `out`."""
        k = 1 - (x / R) ** 2 - ((y - CY) / RY) ** 2
        return R * math.sqrt(max(k, 0)) + out

    # feet: two soft beans poking out under the front of the body (not on body_pivot)
    feet = {}
    for side, s in (("l", -1), ("r", 1)):
        fx = s * 0.075
        fp = pivot(f"foot_{side}_pivot", (fx, 0.06, 0.02))
        f = _ball(f"foot_{side}", 1, (fx, 0.032, 0.055), feet_m, scale=(0.048, 0.07, 0.032),
                  rot=(0, 0, s * radians(12)), segs=28)
        attach(fp, f)
        feet[side] = fp

    body = _ball("body", R, (0, CY, 0), fur, scale=(1, 1, SY), segs=48)
    tufts = []
    for i, (x, y, z, r, sc) in enumerate([
        (-0.05, CY + RY - 0.012, 0.03, 0.04, (1.1, 1.0, 0.6)),
        (0.055, CY + RY - 0.014, 0.0, 0.038, (1.0, 1.1, 0.6)),
        (0.0, CY + RY - 0.012, -0.055, 0.036, (1.2, 0.9, 0.6)),
        (-R + 0.012, CY + 0.05, -0.02, 0.034, (0.6, 1.0, 1.0)),
        (R - 0.012, CY + 0.045, -0.03, 0.032, (0.6, 1.0, 1.0)),
    ]):
        tufts.append(_ball(f"tuft_{i}", r, (x, y, z), fur, scale=sc, segs=24))

    # face
    EX, EYE_Y = 0.058, CY + 0.03
    eye_pivots = []
    for side, s in (("l", -1), ("r", 1)):
        x = s * EX
        z = surf_z(x, EYE_Y, -0.004)
        yaw = math.atan2(x, z)
        ep = pivot(f"eye_{side}_pivot", (x, EYE_Y, z))
        eye = _ball(f"eye_{side}", 1, (x, EYE_Y, z), eye_m, scale=(0.0225, 0.012, 0.03),
                    rot=(0, 0, yaw), ink=0, segs=28)
        def on_eye(dx, depth):  # point `dx` across and `depth` out of the eye, following its yaw
            return x + depth * math.sin(yaw) + dx * math.cos(yaw), z + depth * math.cos(yaw) - dx * math.sin(yaw)
        hx, hz = on_eye(-0.007, 0.008)
        hi = _ball(f"eye_shine_{side}", 0.0075, (hx, EYE_Y + 0.011, hz), hi_m, ink=0, segs=16)
        hx, hz = on_eye(0.008, 0.008)
        hi2 = _ball(f"eye_shine2_{side}", 0.0035, (hx, EYE_Y - 0.012, hz), hi_m, ink=0, segs=12)
        attach(ep, eye, hi, hi2)
        eye_pivots.append(ep)

    blushes = []
    for s in (-1, 1):
        x, y = s * 0.104, CY - 0.008
        z = surf_z(x, y, -0.003)
        blushes.append(_ball(f"blush_{s}", 1, (x, y, z), blush_m, scale=(0.024, 0.007, 0.013),
                             rot=(0, 0, math.atan2(x, z)), ink=0, segs=20))

    mouth_pts = []
    for i in range(9):
        t = -1 + i / 4
        x, y = 0.016 * t, CY - 0.002 - 0.007 * (1 - t * t)
        mouth_pts.append((x, y, surf_z(x, y, 0.001)))
    mouth = tube("mouth", mouth_pts, 0.0028, mouth_m, ink=0)

    # nub arms, hanging down-and-out from shoulders on the body surface (so they stay outside when raised)
    arm_pivots = []
    for side, s in (("l", -1), ("r", 1)):
        sx, sy, down, reach = s * 0.158, CY - 0.02, radians(40), 0.042
        ap = pivot(f"arm_{side}_pivot", (sx, sy, 0.025))
        arm = _ball(f"arm_{side}", 1, (sx + s * reach * math.cos(down), sy - reach * math.sin(down), 0.025), fur,
                    scale=(0.052, 0.031, 0.028), rot=(0, s * down, 0), segs=24)
        attach(ap, arm)
        arm_pivots.append(ap)

    # leaf sprout on top
    top = CY + RY
    sp = pivot("sprout_pivot", (0, top - 0.008, 0))
    stem = tube("sprout_stem", [(0, top - 0.012, 0), (0.002, top + 0.015, 0), (0.008, top + 0.035, 0)], 0.0045,
                leaf_d, ink=0.004)
    leaves = []
    for s, m in ((-1, leaf), (1, leaf_d)):
        lx, ly = 0.008 + s * 0.028, top + 0.047
        leaves.append(_ball(f"leaf_{s}", 1, (lx, ly, 0), m, scale=(0.032, 0.018, 0.0065),
                            rot=(0, -s * radians(28), s * radians(8)), ink=0.005, segs=24))
    attach(sp, stem, *leaves)

    # glowing tail puff at the back
    ty = CY - 0.09
    tz = -surf_z(0, ty, -0.012)
    tp = pivot("tail_pivot", (0, ty, tz))
    tail = _ball("tail", 0.034, (0, ty, tz - 0.022), tail_m, segs=24)
    tufts_t = [_ball(f"tail_tuft_{i}", 0.018, (dx, ty + dy, tz - 0.038), tail_m, ink=0, segs=16)
               for i, (dx, dy) in enumerate([(-0.016, 0.012), (0.017, 0.008), (0.0, -0.016)])]
    attach(tp, tail, *tufts_t)

    bp = pivot("body_pivot", (0, 0, 0))
    attach(bp, body, *tufts, *eye_pivots, *blushes, mouth, *arm_pivots, sp, tp)
    return 0.007


def dango():
    """Dango, a round little pup, ~0.48 m long, standing on the origin and facing +z.

    Pivots the site animates: body_pivot (bob/lean: body, head, tail), head_pivot (nod/tilt), ear_l/ear_r_pivot
    (flop), eye_l/eye_r_pivot (blink), tongue_pivot (scale y to pant), tail_pivot (wag on y),
    leg_fl/leg_fr/leg_bl/leg_br_pivot (swing x at the hip to walk; not on body_pivot, so paws stay planted).
    """
    coat, cream = mat("Coat", "#f2c08a"), mat("Cream", "#fff2df")
    ear_m, nose_m = mat("CoatDark", "#b97a4e"), mat("Nose", "#3a2a4a")
    eye_m, hi_m = mat("Eye", "#2a1f33"), mat("GlowEye", "#ffffff")
    blush_m, mouth_m = mat("Blush", "#ffb3c1"), mat("Mouth", "#3a2a4a")
    tongue_m, collar_m, tag_m = mat("Tongue", "#ff8fa3"), mat("Collar", "#e0475f"), mat("Tag", "#f3c04f")

    HC, HX, HY, HZ = (0, 0.37, 0.12), 0.125, 0.112, 0.105  # head centre and half sizes

    def head_z(x, y, out=0.0):
        k = 1 - (x / HX) ** 2 - ((y - HC[1]) / HY) ** 2
        return HC[2] + HZ * math.sqrt(max(k, 0)) + out

    MC, MX, MY, MZ = (0, 0.335, 0.2), 0.065, 0.045, 0.05  # muzzle

    def muzzle_z(x, y, out=0.0):
        k = 1 - (x / MX) ** 2 - ((y - MC[1]) / MY) ** 2
        return MC[2] + MZ * math.sqrt(max(k, 0)) + out

    # legs: short and stubby, hinged at the hip
    legs = []
    for name, x, z in (("fl", -0.066, 0.075), ("fr", 0.066, 0.075), ("bl", -0.07, -0.11), ("br", 0.07, -0.11)):
        lp = pivot(f"leg_{name}_pivot", (x, 0.15, z))
        leg = _ball(f"leg_{name}", 1, (x, 0.085, z), coat, scale=(0.036, 0.04, 0.07), segs=24)
        paw = _ball(f"paw_{name}", 1, (x, 0.024, z + 0.01), cream, scale=(0.04, 0.048, 0.025), segs=24)
        attach(lp, leg, paw)
        legs.append(lp)

    body = _ball("body", 1, (0, 0.2, -0.02), coat, scale=(0.115, 0.165, 0.105), segs=36)
    chest = _ball("chest", 1, (0, 0.2, 0.1), cream, scale=(0.085, 0.06, 0.085), segs=32)
    collar = torus("collar", 0.082, 0.012, (0, 0.285, 0.085), collar_m, rot=(radians(25), 0, 0), ink=0.004)
    tag = cyl("tag", 0.017, 0.006, (0, 0.232, 0.17), tag_m, bevel=0.002, rot=(radians(90), 0, 0), ink=0.003)

    # head
    head = _ball("head", 1, HC, coat, scale=(HX, HZ, HY), segs=40)
    tufts = [_ball(f"tuft_{i}", r, (x, y, z), coat, scale=(1, 0.8, 0.7), segs=20)
             for i, (x, y, z, r) in enumerate([(-0.012, 0.472, 0.13, 0.026), (0.016, 0.474, 0.115, 0.022)])]
    muzzle = _ball("muzzle", 1, MC, cream, scale=(MX, MZ, MY), segs=32)
    nose = _ball("nose", 1, (0, 0.353, 0.247), nose_m, scale=(0.021, 0.013, 0.014), ink=0.003, segs=20)
    nose_hi = _ball("nose_shine", 0.0045, (-0.006, 0.36, 0.258), hi_m, ink=0, segs=10)
    mouth_pts = []
    for i in range(13):
        t = -1 + i / 6
        x, y = 0.022 * t, 0.327 - 0.008 * abs(math.sin(math.pi * t))
        mouth_pts.append((x, y, muzzle_z(x, y, 0.001)))
    mouth = tube("mouth", mouth_pts, 0.0026, mouth_m, ink=0)
    tp_ = pivot("tongue_pivot", (0, 0.32, muzzle_z(0, 0.32)))
    tongue = _ball("tongue", 1, (0, 0.305, muzzle_z(0, 0.31, -0.006)), tongue_m, scale=(0.016, 0.01, 0.019),
                   ink=0.003, segs=20)
    attach(tp_, tongue)

    EX, EYE_Y = 0.052, 0.388
    eye_pivots = []
    for side, s in (("l", -1), ("r", 1)):
        x = s * EX
        z = head_z(x, EYE_Y, -0.004)
        yaw = math.atan2(x, z - HC[2])
        ep = pivot(f"eye_{side}_pivot", (x, EYE_Y, z))
        eye = _ball(f"eye_{side}", 1, (x, EYE_Y, z), eye_m, scale=(0.021, 0.012, 0.028), rot=(0, 0, yaw), ink=0,
                    segs=28)

        def on_eye(dx, depth):
            return x + depth * math.sin(yaw) + dx * math.cos(yaw), z + depth * math.cos(yaw) - dx * math.sin(yaw)
        hx, hz = on_eye(-0.007, 0.008)
        hi = _ball(f"eye_shine_{side}", 0.007, (hx, EYE_Y + 0.01, hz), hi_m, ink=0, segs=16)
        hx, hz = on_eye(0.008, 0.008)
        hi2 = _ball(f"eye_shine2_{side}", 0.0033, (hx, EYE_Y - 0.011, hz), hi_m, ink=0, segs=12)
        attach(ep, eye, hi, hi2)
        eye_pivots.append(ep)

    blushes = []
    for s in (-1, 1):
        x, y = s * 0.088, 0.348
        z = head_z(x, y, -0.003)
        blushes.append(_ball(f"blush_{s}", 1, (x, y, z), blush_m, scale=(0.022, 0.007, 0.012),
                             rot=(0, 0, math.atan2(x, z - HC[2])), ink=0, segs=20))

    # floppy ears hinged at the top of the head
    ear_pivots = []
    for side, s in (("l", -1), ("r", 1)):
        hx, hy, hz = s * 0.104, 0.446, 0.105
        a = radians(25)
        ep = pivot(f"ear_{side}_pivot", (hx, hy, hz))
        ear = _ball(f"ear_{side}", 1, (hx + s * math.sin(a) * 0.066, hy - math.cos(a) * 0.066, hz), ear_m,
                    scale=(0.022, 0.05, 0.076), rot=(0, -s * a, 0), segs=28)
        attach(ep, ear)
        ear_pivots.append(ep)

    hp = pivot("head_pivot", (0, 0.29, 0.1))
    attach(hp, head, *tufts, muzzle, nose, nose_hi, mouth, tp_, *eye_pivots, *blushes, *ear_pivots)

    # curly tail
    tl = pivot("tail_pivot", (0, 0.265, -0.145))
    p0, c, p2 = (0.262, -0.13), (0.3, -0.24), (0.38, -0.19)
    pts = [(0, (1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p2[0],
            (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p2[1]) for t in (i / 11 for i in range(12))]
    tail = tube("tail", pts, 0.02, coat, ink=0.006)
    tip = _ball("tail_tip", 0.027, (0, 0.388, -0.186), cream, segs=20)
    attach(tl, tail, tip)

    bp = pivot("body_pivot", (0, 0.12, 0))
    attach(bp, body, chest, collar, tag, hp, tl)
    return 0.007


def miso():
    """Miso, a round little cat, ~0.5 m long with the tail, standing on the origin and facing +z.

    Same rig as dango(): body_pivot, head_pivot, ear_l/ear_r_pivot (twitch), eye pivots, tail_pivot (sway),
    leg_fl/leg_fr/leg_bl/leg_br_pivot at the hips (not on body_pivot, so paws stay planted).
    """
    coat, white = mat("CatCoat", "#a9a2bd"), mat("CatWhite", "#fff6ee")
    dark, pink = mat("CatStripe", "#857c9c"), mat("CatPink", "#ffa9bb")
    eye_m, hi_m = mat("Eye", "#2a1f33"), mat("GlowEye", "#ffffff")
    blush_m, mouth_m = mat("Blush", "#ffb3c1"), mat("Mouth", "#3a2a4a")
    collar_m, bell_m = mat("CatCollar", "#5aa9e6"), mat("Bell", "#f3c04f")

    HC, HX, HY, HZ = (0, 0.375, 0.13), 0.122, 0.104, 0.1

    def head_z(x, y, out=0.0):
        k = 1 - (x / HX) ** 2 - ((y - HC[1]) / HY) ** 2
        return HC[2] + HZ * math.sqrt(max(k, 0)) + out

    legs = []
    for name, x, z in (("fl", -0.056, 0.085), ("fr", 0.056, 0.085), ("bl", -0.06, -0.11), ("br", 0.06, -0.11)):
        lp = pivot(f"leg_{name}_pivot", (x, 0.16, z))
        leg = _ball(f"leg_{name}", 1, (x, 0.088, z), coat, scale=(0.03, 0.034, 0.078), segs=24)
        paw = _ball(f"paw_{name}", 1, (x, 0.022, z + 0.008), white, scale=(0.034, 0.042, 0.022), segs=20)
        attach(lp, leg, paw)
        legs.append(lp)

    body = _ball("body", 1, (0, 0.215, -0.01), coat, scale=(0.098, 0.17, 0.098), segs=36)
    chest = _ball("chest", 1, (0, 0.205, 0.118), white, scale=(0.074, 0.06, 0.082), segs=28)
    collar = torus("collar", 0.07, 0.01, (0, 0.295, 0.1), collar_m, rot=(radians(22), 0, 0), ink=0.004)
    bell = _ball("bell", 0.016, (0, 0.262, 0.17), bell_m, ink=0.003, segs=16)

    head = _ball("head", 1, HC, coat, scale=(HX, HZ, HY), segs=40)
    forehead = [_ball(f"forehead_{i}", 1, (x, 0.452, 0.17), dark, scale=(0.008, 0.012, 0.022), rot=(radians(-30), 0, 0),
                      ink=0, segs=12) for i, x in enumerate((-0.022, 0, 0.022))]
    pads = [_ball(f"pad_{s}", 1, (s * 0.021, 0.338, 0.214), white, scale=(0.028, 0.022, 0.022), segs=20)
            for s in (-1, 1)]
    chin = _ball("chin", 1, (0, 0.318, 0.205), white, scale=(0.022, 0.018, 0.015), segs=16)
    nose = _ball("nose", 1, (0, 0.356, 0.232), pink, scale=(0.012, 0.008, 0.008), ink=0.002, segs=16)
    mouth_pts = []
    for i in range(13):
        t = -1 + i / 6
        x, y = 0.02 * t, 0.336 - 0.006 * abs(math.sin(math.pi * t))
        mouth_pts.append((x, y, 0.214 + 0.022 * math.sqrt(max(0, 1 - ((abs(x) - 0.021) / 0.028) ** 2)) + 0.0012))
    mouth = tube("mouth", mouth_pts, 0.0022, mouth_m, ink=0)
    whiskers = []
    for s in (-1, 1):
        for j, dy in enumerate((0.008, -0.004)):
            x0, y0 = s * 0.04, 0.34 + dy
            whiskers.append(tube(f"whisker_{s}_{j}", [(x0, y0, 0.21), (s * 0.085, y0 + dy * 1.6 + 0.004, 0.2),
                                                       (s * 0.12, y0 + dy * 3, 0.185)], 0.0016, mouth_m, ink=0))

    EX, EYE_Y = 0.05, 0.39
    eye_pivots = []
    for side, s in (("l", -1), ("r", 1)):
        x = s * EX
        z = head_z(x, EYE_Y, -0.004)
        yaw = math.atan2(x, z - HC[2])
        ep = pivot(f"eye_{side}_pivot", (x, EYE_Y, z))
        eye = _ball(f"eye_{side}", 1, (x, EYE_Y, z), eye_m, scale=(0.023, 0.012, 0.031), rot=(0, 0, yaw), ink=0,
                    segs=28)

        def on_eye(dx, depth):
            return x + depth * math.sin(yaw) + dx * math.cos(yaw), z + depth * math.cos(yaw) - dx * math.sin(yaw)
        hx, hz = on_eye(-0.008, 0.008)
        hi = _ball(f"eye_shine_{side}", 0.0078, (hx, EYE_Y + 0.011, hz), hi_m, ink=0, segs=16)
        hx, hz = on_eye(0.008, 0.008)
        hi2 = _ball(f"eye_shine2_{side}", 0.0035, (hx, EYE_Y - 0.013, hz), hi_m, ink=0, segs=12)
        attach(ep, eye, hi, hi2)
        eye_pivots.append(ep)

    blushes = []
    for s in (-1, 1):
        x, y = s * 0.084, 0.352
        z = head_z(x, y, -0.003)
        blushes.append(_ball(f"blush_{s}", 1, (x, y, z), blush_m, scale=(0.02, 0.007, 0.011),
                             rot=(0, 0, math.atan2(x, z - HC[2])), ink=0, segs=20))

    # pointy ears, hinged where they meet the head
    ear_pivots = []
    for side, s in (("l", -1), ("r", 1)):
        a = radians(20)
        hx, hy, hz = s * 0.066, 0.45, 0.12
        ep = pivot(f"ear_{side}_pivot", (hx, hy, hz))
        cx, cy = hx + s * math.sin(a) * 0.035, hy + math.cos(a) * 0.035
        ear = cyl(f"ear_{side}", 0.042, 0.078, (cx, cy, hz), coat, r2=0.004, verts=24, bevel=0.006,
                  rot=(0, s * a, 0), scale=(1, 0.55, 1))
        inner = cyl(f"ear_in_{side}", 0.026, 0.05, (cx + s * 0.002, cy - 0.006, hz + 0.014), pink, r2=0.003, verts=20,
                    bevel=0.004, rot=(0, s * a, 0), scale=(1, 0.3, 1), ink=0)
        attach(ep, ear, inner)
        ear_pivots.append(ep)

    hp = pivot("head_pivot", (0, 0.3, 0.1))
    attach(hp, head, *forehead, *pads, chin, nose, mouth, *whiskers, *eye_pivots, *blushes, *ear_pivots)

    # a long tail that rises and curls at the tip
    tl = pivot("tail_pivot", (0, 0.25, -0.16))
    pts = []
    for i in range(16):
        t = i / 15
        ang = t * radians(115)
        pts.append((0, 0.245 + 0.17 * math.sin(ang) * 1.0 + 0.04 * t, -0.15 - 0.15 * (1 - math.cos(ang)) * 0.9 + 0.06 * t * t))
    tail = tube("tail", pts, 0.017, coat, ink=0.006)
    tip = _ball("tail_tip", 0.019, pts[-1], dark, segs=16)
    attach(tl, tail, tip)

    bp = pivot("body_pivot", (0, 0.13, 0))
    attach(bp, body, chest, collar, bell, hp, tl)
    return 0.007


# ---------------------------------------------------------------- voice memory jar

def _lathe(name, profile, m, steps=48):
    """Surface of revolution around the vertical axis from three.js (radius, y) points."""
    me = bpy.data.meshes.new(name)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    bm = bmesh.new()
    vs = [bm.verts.new((r, 0, y)) for r, y in profile]
    es = [bm.edges.new((a, b)) for a, b in zip(vs, vs[1:])]
    bmesh.ops.spin(bm, geom=vs + es, axis=(0, 0, 1), cent=(0, 0, 0), steps=steps, angle=2 * math.pi,
                   use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    return _finish(o, name, m, 0, 0, None)


def memory_jar():
    """Glass jar for recorded voice memories (the site fills it with fireflies). The cork tips back on lid_pivot."""
    glass, cork = mat("Glass", "#dff3ff"), mat("Cork", "#c9955f")
    acc, paper = mat("Accent", "#f4a6b8"), mat("Paper", "#fffdf7")
    RB, RN, Y_SH, Y_NK, Y_TOP = 0.1, 0.055, 0.165, 0.238, 0.272
    prof = [(0, 0), (0.08, 0), (0.093, 0.004), (0.099, 0.013), (RB, 0.026), (RB, Y_SH)]
    for i in range(1, 9):  # rounded shoulder
        a = i / 8 * math.pi / 2
        prof.append((RN + (RB - RN) * math.cos(a), Y_SH + (Y_NK - Y_SH) * math.sin(a)))
    prof += [(RN, Y_TOP - 0.012), (RN + 0.008, Y_TOP - 0.008), (RN + 0.008, Y_TOP - 0.002), (RN + 0.002, Y_TOP)]
    jar = _lathe("jar", prof, glass)
    sol = jar.modifiers.new("thick", "SOLIDIFY")
    sol.thickness = 0.004
    sol.offset = -1
    jar["ink"] = 0  # an inverted hull would show through the transparent glass as a grey film

    # ribbon round the neck with a bow at the front, and a paper tag on a string
    yr = Y_NK + 0.012
    torus("ribbon", RN + 0.004, 0.006, (0, yr, 0), acc, scale=(1, 1, 1.5), ink=0.004)
    for s in (-1, 1):
        torus(f"bow_{s}", 0.02, 0.006, (s * 0.02, yr + 0.004, RN + 0.012), acc,
              rot=(radians(90), radians(-s * 25), 0), scale=(1.4, 1, 1), ink=0.003)
        # tails drape over the shoulder, kept just outside the glass
        tube(f"bow_tail_{s}", [(s * 0.004, yr, RN + 0.014), (s * 0.014, yr - 0.022, 0.089),
                               (s * 0.017, yr - 0.045, 0.106)], 0.004, acc, ink=0.003)
    sphere("bow_knot", 0.009, (0, yr + 0.002, RN + 0.013), acc, ink=0.003)
    ang = radians(38)
    tag_y = Y_SH - 0.03
    tx, tz = (RB + 0.006) * math.sin(ang), (RB + 0.006) * math.cos(ang)
    ax, az = (RN + 0.01) * math.sin(radians(30)), (RN + 0.01) * math.cos(radians(30))
    tube("tag_string", [(ax, yr - 0.004, az), (tx * 0.92, (yr + tag_y) / 2 + 0.02, tz * 0.92 + 0.012),
                        (tx, tag_y + 0.03, tz)], 0.0016, mat("String", "#a66d48"), ink=0)
    box("tag", (0.042, 0.058, 0.003), (tx, tag_y, tz), paper, bevel=0.001, ry=ang,
        rot=(0, radians(-6), ang), ink=0.003)
    nx, nz = (RB + 0.009) * math.sin(ang), (RB + 0.009) * math.cos(ang)
    cyl("tag_heart", 0.007, 0.002, (nx, tag_y - 0.004, nz), acc, rot=(radians(90), 0, ang), bevel=0, ink=0)
    cyl("tag_hole", 0.003, 0.002, (nx, tag_y + 0.021, nz), mat("String", "#a66d48"), rot=(radians(90), 0, ang),
        bevel=0, ink=0)

    # cork, hinged at the back of the neck
    hinge = pivot("lid_pivot", (0, Y_TOP, -RN))
    plug = cyl("cork", RN - 0.006, 0.045, (0, Y_TOP + 0.005, 0), cork, r2=RN + 0.006, verts=32, bevel=0.006)
    cap = cyl("cork_top", RN + 0.006, 0.006, (0, Y_TOP + 0.03, 0), mat("CorkDark", "#a8784a"), verts=32,
              bevel=0.002, ink=0)
    attach(hinge, plug, cap)
    return 0.006


# ---------------------------------------------------------------- songbird (the window visitor)

def _teardrop(name, at, length, height, thick, m, rot=(0, 0, 0), tip=0.75, ink=None, segs=24):
    """Flattened teardrop (three.js `at`): round at the front (+z), drawn out to a point at the back (-z).
    `rot` is a Blender Euler applied after shaping (x tips the back up/down, z yaws)."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=segs, ring_count=segs // 2, location=(0, 0, 0))
    o = bpy.context.active_object
    for v in o.data.vertices:
        x, y, z = v.co  # Blender: +y is three.js -z, i.e. the back
        if y > 0:
            k = 1 - tip * y ** 1.6
            v.co = (x * k, y * 1.35, z * k)
    o = _finish(o, name, m, 0, 0, ink, (thick / 2, length / 2.35, height / 2))
    o.rotation_euler = rot
    o.location = P(*at)
    return o


def songbird():
    """Round toon robin, ~0.16 m beak-to-tail, standing on the origin (its feet) and facing +z.

    Pivots the site animates (all under body_pivot except the legs):
      body_pivot   (0, 0.022, 0)        hips: rotation.x + leans forward (peck), bob with position.y
      head_pivot   (0, 0.082, 0.016)    neck: rotation.y turns, rotation.z tilts, rotation.x + nods down
      wing_l_pivot (-0.03, 0.08, 0.012) shoulder, -x side: rotation.z NEGATIVE lifts the wing up and out
      wing_r_pivot (0.03, 0.08, 0.012)  shoulder, +x side: rotation.z POSITIVE lifts the wing up and out
      tail_pivot   (0, 0.052, -0.04)    tail root: rotation.x POSITIVE flicks the tail up
    "_l" is the -x side (viewer's left when the bird faces the camera), as for Mochi.
    """
    feather, feather_d = mat("Feather", "#9c6b4e"), mat("FeatherDark", "#7a5240")
    breast, belly = mat("Breast", "#ef7d57"), mat("Belly", "#fff1de")
    eye_m, shine = mat("Eye", "#1e1626"), mat("EyeShine", "#ffffff")
    beak_m, leg_m = mat("Beak", "#f2b04a"), mat("Leg", "#c98d55")

    # legs and feet stay on the root
    legs = []
    for s in (-1, 1):
        x = s * 0.013
        legs.append(tube(f"leg_{s}", [(x, 0.026, -0.002), (x, 0.012, 0.0), (x, 0.003, 0.002)], 0.0026, leg_m,
                         ink=0.002))
        for k, ang in enumerate((-30, 0, 30)):
            a = radians(ang + s * 6)
            legs.append(tube(f"toe_{s}_{k}", [(x, 0.0025, 0.002), (x + 0.013 * math.sin(a), 0.002, 0.002 + 0.013 * math.cos(a))],
                             0.0019, leg_m, ink=0.0015))
        legs.append(tube(f"toe_back_{s}", [(x, 0.0025, 0.002), (x, 0.002, -0.009)], 0.0019, leg_m, ink=0.0015))

    # body: a plump egg, chest up, with an orange breast and cream belly
    body = _ball("body", 1, (0, 0.058, -0.004), feather, scale=(0.041, 0.054, 0.044),
                 rot=(radians(-18), 0, 0), segs=36)
    chest = _ball("breast", 1, (0, 0.064, 0.02), breast, scale=(0.034, 0.032, 0.037),
                  rot=(radians(-18), 0, 0), segs=28)
    tummy = _ball("belly", 1, (0, 0.043, 0.014), belly, scale=(0.03, 0.03, 0.026),
                  rot=(radians(-10), 0, 0), segs=24)
    under = _ball("vent", 1, (0, 0.04, -0.03), belly, scale=(0.022, 0.025, 0.02), segs=28)

    # head
    HC = (0, 0.094, 0.024)
    HR = 0.0305
    head = _ball("head", HR, HC, feather, segs=32)
    face = _ball("face", 1, (0, 0.089, 0.035), breast, scale=(0.0255, 0.022, 0.024), segs=28)
    hp = pivot("head_pivot", (0, 0.082, 0.016))
    head_parts = [head, face]
    for side, s in (("l", -1), ("r", 1)):
        yaw = s * radians(52)
        ex, ey, ez = HC[0] + HR * math.sin(yaw) * 0.93, HC[1] + 0.006, HC[2] + HR * math.cos(yaw) * 0.93
        head_parts.append(_ball(f"eye_{side}", 1, (ex, ey, ez), eye_m, scale=(0.0062, 0.0055, 0.0072),
                                rot=(0, 0, yaw), ink=0, segs=24))
        ox, oz = math.sin(yaw) * 0.005, math.cos(yaw) * 0.005 + 0.0014
        head_parts.append(_ball(f"eye_shine_{side}", 0.0019, (ex + ox, ey + 0.0026, ez + oz), shine, ink=0, segs=12))
    beak = cyl("beak", 0.0075, 0.02, (0, 0.089, 0.06), beak_m, r2=0.0006, verts=20, bevel=0,
               rot=(radians(90), 0, 0), scale=(1, 0.8, 1), ink=0.002)
    head_parts.append(beak)
    head_parts.append(_ball("crest", 1, (0, 0.122, 0.018), feather, scale=(0.006, 0.01, 0.008),
                            rot=(radians(30), 0, 0), segs=16))
    attach(hp, *head_parts)

    # wings: teardrops lying along the body sides, hinged at the shoulders
    wps = []
    for side, s in (("l", -1), ("r", 1)):
        wp = pivot(f"wing_{side}_pivot", (s * 0.03, 0.08, 0.012))
        wing = _teardrop(f"wing_{side}", (s * 0.039, 0.066, -0.01), 0.066, 0.032, 0.011, feather,
                         rot=(radians(-16), 0, radians(s * 6)), tip=0.72)
        tipf = _teardrop(f"wing_tip_{side}", (s * 0.0375, 0.061, -0.026), 0.05, 0.021, 0.008, feather_d,
                         rot=(radians(-18), 0, radians(s * 7)), tip=0.7)
        attach(wp, wing, tipf)
        wps.append(wp)

    # tail: two slim feathers fanned slightly, cocked up
    tp = pivot("tail_pivot", (0, 0.052, -0.04))
    tails = []
    for k, s in enumerate((-1, 1)):
        tails.append(_teardrop(f"tail_{k}", (s * 0.005, 0.058, -0.064), 0.06, 0.008, 0.028, feather_d,
                               rot=(radians(-28), 0, math.pi + radians(s * 6)), tip=0.55))
    tails.append(_teardrop("tail_top", (0, 0.061, -0.058), 0.05, 0.007, 0.022, feather,
                           rot=(radians(-28), 0, math.pi), tip=0.6))
    attach(tp, *tails)

    bp = pivot("body_pivot", (0, 0.022, 0))
    attach(bp, body, chest, tummy, under, hp, *wps, tp)
    return 0.0043


ASSETS = {
    "mochi": mochi,
    "memory_jar": memory_jar,
    "photo_frame": photo_frame,
    "diary": diary,
    "keepsake_box": keepsake_box,
    "time_capsule": time_capsule,
    "side_table": side_table,
    "bed": bed,
    "sofa": sofa,
    "bookshelf": bookshelf,
    "plant": plant,
    "floor_lamp": floor_lamp,
    "attic_boxes": attic_boxes,
    "heart_box": heart_box,
    "shoebox": shoebox,
    "biscuit_tin": biscuit_tin,
    "suitcase": suitcase,
    "nightstand": nightstand,
    "desk": desk,
    "chair": chair,
    "armchair": armchair,
    "coffee_table": coffee_table,
    "wardrobe": wardrobe,
    "dresser": dresser,
    "wall_frames": wall_frames,
    "wall_clock": wall_clock,
    "wall_shelf": wall_shelf,
    "string_lights": string_lights,
    "trunk": trunk,
    "rocking_chair": rocking_chair,
    "floor_cushions": floor_cushions,
    "plant_tall": plant_tall,
    "books_stack": books_stack,
    "globe": globe,
    "desk_lamp": desk_lamp,
    "songbird": songbird,
    "dango": dango,
    "miso": miso,
}

def build_all(assets):
    for name, build in assets.items():
        if ONLY and name not in ONLY:
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        random.seed(name)
        thickness = build()
        finalize(thickness)
        path = export(name)
        print(f"EXPORTED {name} -> {os.path.getsize(path) // 1024} KB")


# other scripts (build_decor.py) import the helpers above without building these
if __name__ == "__main__":
    build_all(ASSETS)
