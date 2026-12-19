"""
Builds every Memory House prop in Blender and exports one GLB per prop.

    npm run props                 # all props
    npm run props -- diary bed    # only some

Conventions (in three.js terms, so the numbers match the website):
  * y is up, units are metres
  * small items are centred on x/z with their base at y = 0
  * furniture has its BACK at z = 0 and faces +z, so it can sit flush on a wall
Materials named "Accent" / "AccentLight" are recoloured per room on the website,
"Ink" is the outline shell and "Glow" renders unlit.
"""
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


def box(name, size, at, m, bevel=0.015, segs=3, ry=0.0, rot=None, ink=None):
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
        t = o.get("ink", thickness)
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

def diary():
    cover = mat("Cover", "#b48cf0")
    gold = mat("Gold", "#f6c453")
    box("cover_bottom", (0.34, 0.016, 0.44), (0, 0.008, 0), cover, bevel=0.005)
    box("pages", (0.32, 0.05, 0.42), (0.008, 0.041, 0), mat("Pages", "#fff7e6"), bevel=0.004)
    box("cover_top", (0.34, 0.016, 0.44), (0, 0.074, 0), cover, bevel=0.005)
    box("spine", (0.026, 0.084, 0.44), (-0.165, 0.041, 0), mat("Spine", "#8f63d6"), bevel=0.01)
    box("clasp", (0.03, 0.088, 0.07), (0.174, 0.041, 0), gold, bevel=0.006)
    # a little heart on the cover
    for s in (-1, 1):
        cyl(f"heart_{s}", 0.026, 0.006, (s * 0.018, 0.085, -0.012), gold, bevel=0.002, ink=0)
    box("heart_tip", (0.037, 0.006, 0.037), (0, 0.085, 0.006), gold, bevel=0.002, ry=radians(45), ink=0)
    box("bookmark", (0.022, 0.004, 0.1), (0.06, 0.03, 0.25), mat("Ribbon", "#ff6b8b"), bevel=0, ink=0)
    return 0.005


def keepsake_box():
    rib = mat("Ribbon", "#ffffff")
    box("base", (0.5, 0.34, 0.5), (0, 0.17, 0), mat("Box", "#f4a6b8"), bevel=0.035)
    box("lid", (0.55, 0.1, 0.55), (0, 0.39, 0), mat("Lid", "#ffc9d6"), bevel=0.03)
    box("band_x", (0.08, 0.35, 0.506), (0, 0.175, 0), rib, bevel=0.004, ink=0)
    box("band_z", (0.506, 0.35, 0.08), (0, 0.175, 0), rib, bevel=0.004, ink=0)
    box("lid_band_x", (0.08, 0.104, 0.556), (0, 0.39, 0), rib, bevel=0.004, ink=0)
    box("lid_band_z", (0.556, 0.104, 0.08), (0, 0.39, 0), rib, bevel=0.004, ink=0)
    for s in (-1, 1):  # bow loops: stretched rings standing up, tilted outward
        torus(f"loop_{s}", 0.06, 0.02, (s * 0.075, 0.49, 0), rib,
              rot=(radians(90), radians(-s * 25), 0), scale=(1.45, 1, 1))
    sphere("knot", 0.036, (0, 0.47, 0), rib)
    return 0.008


def time_capsule():
    gold = mat("Gold", "#f6c453")
    # a UV sphere pulled apart at the equator becomes a capsule
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.16, segments=32, ring_count=16, location=P(0, 0.34, 0))
    body = bpy.context.active_object
    for v in body.data.vertices:
        v.co.z += 0.18 if v.co.z >= -1e-6 else -0.18
    _finish(body, "shell", mat("Shell", "#7fd6c8"), 0, 0, None)
    torus("band", 0.163, 0.026, (0, 0.34, 0), gold)
    torus("band_low", 0.162, 0.016, (0, 0.22, 0), gold)
    cyl("window", 0.06, 0.03, (0, 0.42, 0.155), mat("Window", "#e9fbff"), rot=(radians(90), 0, 0), bevel=0.006)
    torus("window_rim", 0.062, 0.013, (0, 0.42, 0.168), gold, rot=(radians(90), 0, 0))
    cyl("cap", 0.05, 0.05, (0, 0.69, 0), gold, bevel=0.012)
    cyl("stand", 0.22, 0.06, (0, 0.03, 0), mat("Stand", "#5aa99d"), r2=0.19, bevel=0.012)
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
