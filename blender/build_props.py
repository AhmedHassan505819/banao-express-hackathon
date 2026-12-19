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
    """Hollow box with a few treasures inside and a lid hinged at the back (lid_pivot)."""
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffc9d6")
    rib, paper = mat("Ribbon", "#fffaf5"), mat("Paper", "#fffdf7")
    W, H, T = 0.5, 0.34, 0.028
    box("bottom", (W, T, W), (0, T / 2, 0), acc, bevel=0.012)
    box("wall_front", (W, H, T), (0, H / 2, W / 2 - T / 2), acc, bevel=0.012)
    box("wall_back", (W, H, T), (0, H / 2, -W / 2 + T / 2), acc, bevel=0.012)
    for s in (-1, 1):
        box(f"wall_{s}", (T, H, W - 2 * T + 0.002), (s * (W / 2 - T / 2), H / 2, 0), acc, bevel=0.012)
    box("lining", (W - 2 * T, 0.006, W - 2 * T), (0, T + 0.003, 0), mat("Lining", "#fff3e6"), bevel=0, ink=0)
    # ribbon running down the outside of each wall
    box("band_front", (0.07, H, 0.006), (0, H / 2, W / 2 + 0.003), rib, bevel=0, ink=0)
    box("band_back", (0.07, H, 0.006), (0, H / 2, -W / 2 - 0.003), rib, bevel=0, ink=0)
    for s in (-1, 1):
        box(f"band_side_{s}", (0.006, H, 0.07), (s * (W / 2 + 0.003), H / 2, 0), rib, bevel=0, ink=0)

    # treasures inside: a polaroid, a sealed envelope and a marble
    ry = 0.35
    box("polaroid", (0.15, 0.006, 0.18), (-0.08, T + 0.012, 0.03), paper, bevel=0.002, ry=ry, ink=0.003)
    ox, oz = rot2(0, -0.015, ry)
    box("polaroid_photo", (0.125, 0.002, 0.125), (-0.08 + ox, T + 0.016, 0.03 + oz),
        mat("PhotoSky", "#8ecbff"), bevel=0, ry=ry, ink=0)
    box("envelope", (0.22, 0.012, 0.14), (0.06, T + 0.03, -0.07), mat("Envelope", "#ffe7a8"),
        bevel=0.004, ry=-0.3, ink=0.003)
    cyl("wax_seal", 0.022, 0.008, (0.06, T + 0.04, -0.07), mat("Wax", "#e0475f"), bevel=0.003, ink=0)
    sphere("marble", 0.03, (0.13, T + 0.03, 0.12), mat("Marble", "#7fd6c8"))

    # lid, hinged along the back top edge
    hinge = pivot("lid_pivot", (0, H, -W / 2))
    lid = box("lid", (W + 0.05, 0.085, W + 0.05), (0, H + 0.0425, 0), accl, bevel=0.03)
    lb1 = box("lid_band_x", (0.07, 0.088, W + 0.056), (0, H + 0.0425, 0), rib, bevel=0.004, ink=0)
    lb2 = box("lid_band_z", (W + 0.056, 0.088, 0.07), (0, H + 0.0425, 0), rib, bevel=0.004, ink=0)
    loops = [torus(f"loop_{s}", 0.055, 0.018, (s * 0.07, H + 0.14, 0), rib,
                   rot=(radians(90), radians(-s * 25), 0), scale=(1.45, 1, 1)) for s in (-1, 1)]
    knot = sphere("knot", 0.032, (0, H + 0.12, 0), rib)
    attach(hinge, lid, lb1, lb2, knot, *loops)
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

def heart_box():
    """Pink heart box with a little gold lock; the lid lifts on lid_pivot."""
    acc, accl = mat("Accent", "#f4a6b8"), mat("AccentLight", "#ffc9d6")
    out = heart_outline(0.46)
    depth = max(z for _, z in out) - min(z for _, z in out)
    prism("base", out, 0, 0.16, acc, bevel=0.012)
    prism("lining", heart_outline(0.4), 0.16, 0.004, mat("Lining", "#fff3e6"), bevel=0, ink=0)
    box("letter", (0.14, 0.008, 0.1), (-0.04, 0.168, 0.0), mat("Paper", "#fffdf7"), bevel=0.002, ry=0.3, ink=0.003)
    cyl("seal", 0.018, 0.006, (-0.03, 0.175, 0.01), mat("Wax", "#c2364f"), bevel=0.002, ink=0)
    front = max(z for _, z in out)
    box("hasp", (0.05, 0.06, 0.012), (0, 0.12, front - 0.01), brass(), bevel=0.004, ink=0.004)
    box("lock", (0.05, 0.045, 0.02), (0, 0.07, front + 0.004), brass(), bevel=0.006, ink=0.004)
    torus("shackle", 0.016, 0.005, (0, 0.1, front + 0.004), brass(), rot=(radians(90), 0, 0), ink=0)
    hinge = pivot("lid_pivot", (0, 0.16, -depth / 2 + 0.03))
    lid = prism("lid", heart_outline(0.48), 0.16, 0.07, acc, bevel=0.02)
    rim = prism("lid_rim", heart_outline(0.485), 0.16, 0.012, accl, bevel=0.004, ink=0)
    attach(hinge, lid, rim)
    return 0.01


def shoebox():
    """Kraft shoebox with a band of tape over the lid."""
    kraft, tape = mat("Kraft", "#c9a27a"), mat("Tape", "#efe3c8")
    W, D, H, T = 0.52, 0.34, 0.2, 0.014
    box("bottom", (W, T, D), (0, T / 2, 0), kraft, bevel=0.004)
    for s_ in (-1, 1):
        box(f"wall_z{s_}", (W, H, T), (0, H / 2, s_ * (D / 2 - T / 2)), kraft, bevel=0.004)
        box(f"wall_x{s_}", (T, H, D - 2 * T), (s_ * (W / 2 - T / 2), H / 2, 0), kraft, bevel=0.004)
    box("tissue", (W - 0.05, 0.04, D - 0.05), (0, H - 0.05, 0), mat("Tissue", "#fff6fa"), bevel=0.02, ink=0)
    for i, (x, ry) in enumerate([(-0.1, 0.25), (0.08, -0.18)]):
        box(f"photo_{i}", (0.12, 0.006, 0.14), (x, H - 0.026, 0.01), mat("Paper", "#fffdf7"), bevel=0.002, ry=ry, ink=0.003)
        box(f"pic_{i}", (0.1, 0.002, 0.1), (x, H - 0.022, 0.0), mat("Accent", "#f4a6b8"), bevel=0, ry=ry, ink=0)
    hinge = pivot("lid_pivot", (0, H, -D / 2))
    lid = box("lid", (W + 0.022, 0.05, D + 0.022), (0, H + 0.015, 0), kraft, bevel=0.006)
    band = box("tape", (W + 0.026, 0.052, 0.07), (0, H + 0.015, 0.05), tape, bevel=0.002, ink=0)
    attach(hinge, lid, band)
    return 0.009


def biscuit_tin():
    """Round blue biscuit tin full of letters; the lid tips back on lid_pivot."""
    acc, accl = mat("Accent", "#5d8fd8"), mat("AccentLight", "#9ec0ee")
    tin = mat("TinInside", "#c9ced6")
    R, H = 0.24, 0.15
    cyl("body", R, H, (0, H / 2, 0), acc, verts=56, bevel=0.01)
    cyl("inside", R - 0.014, 0.004, (0, H + 0.001, 0), tin, verts=56, bevel=0, ink=0)
    torus("rim", R - 0.004, 0.006, (0, H, 0), tin, ink=0)
    paper = mat("Paper", "#fffdf7")
    for i in range(3):
        box(f"letter_{i}", (0.2, 0.008, 0.13), (0.02 * i - 0.02, H + 0.006 + i * 0.009, 0.01 * i), paper,
            bevel=0.002, ry=0.4 - i * 0.35, ink=0.003)
    cyl("seal", 0.018, 0.006, (0.04, H + 0.03, 0.03), mat("Wax", "#c2364f"), bevel=0.002, ink=0)
    hinge = pivot("lid_pivot", (0, H, -R))
    lid = cyl("lid", R + 0.01, 0.05, (0, H + 0.02, 0), acc, verts=56, bevel=0.012)
    ring = torus("lid_ring", R - 0.06, 0.008, (0, H + 0.047, 0), accl, ink=0)
    disc = cyl("lid_disc", R - 0.1, 0.004, (0, H + 0.046, 0), accl, verts=48, bevel=0, ink=0)
    attach(hinge, lid, ring, disc)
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

def nightstand():
    w, accl = wood(), mat("AccentLight", "#ffd0e0")
    W, D = 0.5, 0.42
    box("body", (W, 0.465, D), (0, 0.2925, D / 2), w, bevel=0.012)
    box("top", (W + 0.04, 0.035, D + 0.03), (0, 0.5425, D / 2 + 0.01), w, bevel=0.012)
    for y in (0.42, 0.2):
        box(f"drawer_{y}", (W - 0.08, 0.17, 0.02), (0, y, D + 0.005), accl, bevel=0.01)
        sphere(f"knob_{y}", 0.02, (0, y, D + 0.03), brass(), ink=0)
    for x in (-1, 1):
        for z in (0.06, D - 0.06):
            cyl("leg", 0.022, 0.06, (x * (W / 2 - 0.05), 0.03, z), wood_dark(), bevel=0.005)
    return 0.01


def desk():
    w, accl = wood(), mat("AccentLight", "#ffd0e0")
    W, H, D = 1.3, 0.76, 0.62
    box("top", (W, 0.045, D), (0, H - 0.0225, D / 2), w, bevel=0.012)
    box("pedestal", (0.42, H - 0.045, D - 0.04), (W / 2 - 0.23, (H - 0.045) / 2, D / 2), w, bevel=0.01)
    for y in (0.58, 0.36, 0.14):
        box(f"drawer_{y}", (0.36, 0.18, 0.02), (W / 2 - 0.23, y, D - 0.01), accl, bevel=0.008)
        sphere(f"knob_{y}", 0.018, (W / 2 - 0.23, y, D + 0.012), brass(), ink=0)
    for z in (0.06, D - 0.06):
        box(f"leg_{z}", (0.05, H - 0.045, 0.05), (-W / 2 + 0.05, (H - 0.045) / 2, z), w, bevel=0.008)
    box("modesty", (W - 0.5, 0.3, 0.02), (-0.2, 0.55, 0.04), wood_dark(), bevel=0.004)
    return 0.01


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


def wardrobe():
    w, accl, acc = wood(), mat("AccentLight", "#ffd0e0"), mat("Accent", "#f48fb1")
    W, D = 1.2, 0.6
    box("body", (W, 1.85, D), (0, 1.025, D / 2), w, bevel=0.015)
    box("crown", (W + 0.08, 0.06, D + 0.05), (0, 1.98, D / 2 + 0.01), w, bevel=0.015)
    box("plinth", (W - 0.04, 0.1, D - 0.04), (0, 0.05, D / 2), wood_dark(), bevel=0.01)
    for s_ in (-1, 1):
        x = s_ * W / 4
        box(f"door_{s_}", (W / 2 - 0.04, 1.72, 0.02), (x, 1.03, D + 0.01), accl, bevel=0.01)
        for y in (1.45, 0.62):
            box(f"inset_{s_}_{y}", (W / 2 - 0.18, 0.62, 0.012), (x, y, D + 0.024), acc, bevel=0.012, ink=0.004)
        sphere(f"knob_{s_}", 0.024, (s_ * 0.06, 1.05, D + 0.04), brass(), ink=0)
    return 0.012


def dresser():
    w, accl = wood(), mat("AccentLight", "#ffd0e0")
    W, D = 1.1, 0.5
    box("body", (W, 0.84, D), (0, 0.5, D / 2), w, bevel=0.012)
    box("top", (W + 0.04, 0.04, D + 0.03), (0, 0.9, D / 2 + 0.01), w, bevel=0.012)
    for x in (-0.5, 0.5):
        for z in (0.06, D - 0.06):
            cyl("leg", 0.03, 0.08, (x, 0.04, z), wood_dark(), r2=0.022, bevel=0.005)
    for y in (0.74, 0.5, 0.26):
        box(f"drawer_{y}", (W - 0.1, 0.2, 0.02), (0, y, D + 0.005), accl, bevel=0.01)
        for x in (-0.25, 0.25):
            sphere(f"knob_{y}_{x}", 0.02, (x, y, D + 0.03), brass(), ink=0)
    # a little framed photo and a candle on the left; the right side is kept clear for a memory
    box("frame", (0.17, 0.21, 0.025), (-0.38, 1.025, D / 2 - 0.08), mat("Accent", "#f48fb1"), bevel=0.008,
        rot=(radians(-8), 0, radians(12)))
    cyl("candle", 0.035, 0.11, (-0.18, 0.975, D / 2 - 0.02), mat("Wax", "#fff6e8"), bevel=0.006)
    sphere("flame", 0.014, (-0.18, 1.045, D / 2 - 0.02), mat("Glow", "#ffcf7a"), scale=(1, 1, 1.6), ink=0)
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
}

for name, build in ASSETS.items():
    if ONLY and name not in ONLY:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(name)
    thickness = build()
    finalize(thickness)
    path = export(name)
    print(f"EXPORTED {name} -> {os.path.getsize(path) // 1024} KB")
