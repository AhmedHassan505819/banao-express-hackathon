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


ASSETS = {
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
