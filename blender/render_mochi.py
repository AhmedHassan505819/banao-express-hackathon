"""
Renders posed 2D images of Mochi (the pet) for the UI from public/models/mochi.glb.

    Blender -b --factory-startup --python blender/render_mochi.py -- public/models/mochi.glb <out_dir> [pose ...]

Writes <out_dir>/mochi[-pose].png (transparent, 2x size, extra width); then
    python3 blender/mochi_webp.py <out_dir> public/mascot   # centre, crop, 320x320 webp
Poses only rotate/scale the *_pivot empties, exactly as the website animates them.
Blender axes: three.js x = Blender X, three.js y (up) = Blender Z, three.js z (front) = Blender -Y.
"""
import bpy
import math
import os
import sys
from math import radians

args = sys.argv[sys.argv.index("--") + 1:]
GLB, OUT = os.path.abspath(args[0]), os.path.abspath(args[1])
POSES = args[2:] or ["idle", "wave", "sleep", "peek", "cheer", "heart"]
RES = 320
WIDE = 800  # render width per 640 px of height
INK = (0.0423, 0.0232, 0.0685)  # #3a2a4a in linear


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GLB)
    sc = bpy.context.scene
    try:
        sc.render.engine = "BLENDER_EEVEE"
    except TypeError:
        sc.render.engine = "BLENDER_EEVEE_NEXT"
    ee = sc.eevee
    ee.taa_render_samples = 64
    for attr, val in (("use_shadows", True), ("shadow_ray_count", 2), ("shadow_step_count", 8),
                      ("use_raytracing", False)):
        if hasattr(ee, attr):
            setattr(ee, attr, val)
    sc.render.film_transparent = True
    # 2x supersampled and wider than square: mochi_webp.py centres each pose and crops it to RES x RES
    sc.render.resolution_x, sc.render.resolution_y = RES * 2 * WIDE // 640, RES * 2
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0

    world = bpy.data.worlds.new("w")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (*srgb("#fbf2ff"), 1)
    bg.inputs["Strength"].default_value = 0.38

    for m in bpy.data.materials:
        nt = m.node_tree
        if not nt:
            continue
        if m.name.startswith("Ink") or m.name.startswith("Glow"):
            col = INK if m.name.startswith("Ink") else (1, 1, 1)
            for n in list(nt.nodes):
                nt.nodes.remove(n)
            out = nt.nodes.new("ShaderNodeOutputMaterial")
            em = nt.nodes.new("ShaderNodeEmission")
            em.inputs["Color"].default_value = (*col, 1)
            em.inputs["Strength"].default_value = 1.0
            nt.links.new(em.outputs[0], out.inputs[0])
            if m.name.startswith("Ink"):
                m.use_backface_culling = True
                if hasattr(m, "use_backface_culling_shadow"):
                    m.use_backface_culling_shadow = True
                # the outline shell must not shadow the body it wraps
                lp = nt.nodes.new("ShaderNodeLightPath")
                tr = nt.nodes.new("ShaderNodeBsdfTransparent")
                mix = nt.nodes.new("ShaderNodeMixShader")
                nt.links.new(lp.outputs["Is Shadow Ray"], mix.inputs[0])
                nt.links.new(em.outputs[0], mix.inputs[1])
                nt.links.new(tr.outputs[0], mix.inputs[2])
                nt.links.new(mix.outputs[0], out.inputs[0])
            continue
        b = nt.nodes.get("Principled BSDF")
        if b:
            b.inputs["Roughness"].default_value = 0.55 if m.name in ("Eye",) else 0.85
            if m.name == "Eye":
                b.inputs["Roughness"].default_value = 0.25
            if m.name == "Tail":  # the site makes it glow softly
                b.inputs["Emission Color"].default_value = (*srgb("#ffe7a8"), 1)
                b.inputs["Emission Strength"].default_value = 0.35
            b.inputs["Specular IOR Level"].default_value = 0.6 if m.name == "Eye" else 0.2

    def light(name, kind, loc, energy, color, size, target=(0, 0, 0.2)):
        d = bpy.data.lights.new(name, kind)
        d.energy = energy
        d.color = srgb(color)
        if kind == "AREA":
            d.size = size
        o = bpy.data.objects.new(name, d)
        sc.collection.objects.link(o)
        o.location = loc
        dx, dy, dz = (target[i] - loc[i] for i in range(3))
        o.rotation_euler = (math.atan2(math.hypot(dx, dy), -dz), 0, math.atan2(dy, dx) - math.pi / 2)
        return o

    light("key", "AREA", (-0.9, -1.2, 1.3), 72, "#fff3e4", 1.6)
    light("fill", "AREA", (1.3, -0.9, 0.5), 28, "#eee8ff", 1.8)
    light("rim", "AREA", (0.4, 1.2, 1.0), 70, "#ffe9f2", 1.0)

    cam_d = bpy.data.cameras.new("cam")
    cam_d.type = "ORTHO"
    cam_d.ortho_scale = 0.54 * WIDE / 640  # 0.54 m tall view
    cam = bpy.data.objects.new("cam", cam_d)
    sc.collection.objects.link(cam)
    sc.camera = cam
    az, el, dist, look = radians(22), radians(9), 3.0, (0, 0, 0.212)
    cam.location = (look[0] + dist * math.sin(az) * math.cos(el), look[1] - dist * math.cos(az) * math.cos(el),
                    look[2] + dist * math.sin(el))
    cam.rotation_euler = (math.pi / 2 - el, 0, az)
    return sc


def obj(name):
    o = bpy.data.objects[name]
    o.rotation_mode = "XYZ"
    return o


REST = {}


def reset():
    for name, (loc, rot, scl) in REST.items():
        o = bpy.data.objects[name]
        o.location, o.rotation_euler, o.scale = loc, rot, scl


def rz3(o, deg):
    """Rotate about three.js z (front axis) -> Blender -Y."""
    o.rotation_euler[1] -= radians(deg)


R, SY, CY = 0.17, 0.9, 0.19  # Mochi's body (matches build_props.mochi)


def surf_z(x, y, out=0.0):
    k = 1 - (x / R) ** 2 - ((y - CY) / (R * SY)) ** 2
    return R * math.sqrt(max(k, 0)) + out


def curve(name, pts3, r, m, parent):
    """Render-only tube through three.js points, parented (keeping its place) to `parent`."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = r
    cu.bevel_resolution = 4
    cu.use_fill_caps = True
    sp = cu.splines.new("NURBS")
    sp.points.add(len(pts3) - 1)
    for i, (x, y, z) in enumerate(pts3):
        sp.points[i].co = (x, -z, y, 1)
    sp.use_endpoint_u = True
    sp.order_u = 3
    o = bpy.data.objects.new(name, cu)
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(m)
    o.parent = parent
    o.matrix_parent_inverse = parent.matrix_world.inverted()
    return o


def closed_eye_arcs(kind):
    """Closed eyes drawn as little arcs: 'happy' bows up (^ ^), 'sleep' sags down."""
    body = bpy.data.objects["body_pivot"]
    eye_m = bpy.data.materials["Eye"]
    arcs = []
    for side in ("l", "r"):
        ep = bpy.data.objects[f"eye_{side}_pivot"]
        ex, ey = REST[ep.name][0][0], REST[ep.name][0][2]
        pts = []
        for i in range(7):
            t = -1 + i / 3
            bow = (1 - t * t)
            y = ey - 0.004 + 0.011 * bow if kind == "happy" else ey + 0.002 - 0.009 * bow
            x = ex + 0.021 * t
            pts.append((x, y, surf_z(x, y, 0.0015)))
        arcs.append(curve(f"arc_{kind}_{side}", pts, 0.0034, eye_m, body))
    return arcs


def heart_mesh():
    """A puffy little pink heart with an ink outline, floating by Mochi's head (render-only)."""
    import bmesh
    n, pts = 48, []
    for i in range(n):
        t = i * 2 * math.pi / n
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x / 32 * 0.065, y / 32 * 0.065))
    me = bpy.data.meshes.new("heart")
    bm = bmesh.new()
    vs = [bm.verts.new((x, 0, y)) for x, y in pts]
    f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, verts=[e for e in ext["geom"] if isinstance(e, bmesh.types.BMVert)], vec=(0, 0.014, 0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("heart", me)
    bpy.context.scene.collection.objects.link(o)
    pink = bpy.data.materials.new("HeartPink")
    pink.use_nodes = True
    b = pink.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (1.0, 0.18, 0.32, 1)
    b.inputs["Roughness"].default_value = 0.5
    b.inputs["Emission Color"].default_value = (1.0, 0.45, 0.6, 1)
    b.inputs["Emission Strength"].default_value = 0.25
    me.materials.append(pink)
    me.materials.append(bpy.data.materials["Ink"])
    bev = o.modifiers.new("bev", "BEVEL")
    bev.width, bev.segments, bev.limit_method = 0.005, 3, "ANGLE"
    sol = o.modifiers.new("ink", "SOLIDIFY")
    sol.thickness, sol.offset, sol.use_flip_normals, sol.use_rim = 0.0035, 1.0, True, False
    sol.use_even_offset, sol.material_offset = True, 1
    for poly in me.polygons:
        poly.use_smooth = False
    o.location = (0.165, -0.06, 0.39)
    o.rotation_euler = (0, radians(-16), radians(22))
    return o


EXTRAS = {}


def pose(name):
    reset()
    for objs in EXTRAS.values():
        for o in objs:
            o.hide_render = True
    for o in bpy.data.objects:
        if o.name.startswith("eye_shine") or o.name in ("eye_l", "eye_r"):
            o.hide_render = False
    body, sprout, tail = obj("body_pivot"), obj("sprout_pivot"), obj("tail_pivot")
    al, ar = obj("arm_l_pivot"), obj("arm_r_pivot")
    el, er = obj("eye_l_pivot"), obj("eye_r_pivot")
    fl, fr = obj("foot_l_pivot"), obj("foot_r_pivot")
    show = []
    look_dz = 0.0
    if name == "idle":
        rz3(body, -3)
        rz3(sprout, 8)
        rz3(ar, 8)
    elif name == "wave":
        rz3(al, -100)  # -x arm raised: negative three.js rotation.z (the +x arm would use positive)
        al.rotation_euler[2] += radians(15)  # and swung a little toward the viewer
        rz3(ar, 6)
        rz3(body, 6)
        rz3(sprout, -14)
        body.scale = (1.0, 1.0, 1.02)
    elif name == "sleep":
        for e in (el, er):
            e.scale[2] = 0.1
        body.scale = (1.06, 1.06, 0.9)
        rz3(body, 7)
        rz3(sprout, 28)
        rz3(al, 12)
        rz3(ar, -12)
        show = EXTRAS["sleep"]
    elif name == "peek":
        rz3(body, 13)
        body.rotation_euler[0] += radians(-12)  # look up: tip the top back (three.js rotation.x < 0)
        rz3(sprout, -18)
        rz3(al, -30)
        rz3(ar, 25)
    elif name == "cheer":
        body.location[2] += 0.04
        body.scale = (0.97, 0.97, 1.05)
        rz3(al, -82)
        rz3(ar, 82)
        al.rotation_euler[2] += radians(20)
        ar.rotation_euler[2] -= radians(20)
        for f in (fl, fr):
            f.location[2] += 0.028
            f.rotation_euler[0] += radians(-18)
        rz3(sprout, 10)
        look_dz = 0.02
    elif name == "heart":
        for e in (el, er):
            e.scale[2] = 0.15
        rz3(body, -9)
        body.scale = (1.03, 1.03, 0.96)
        rz3(al, -28)
        rz3(ar, 28)
        rz3(sprout, -20)
        show = EXTRAS["happy"] + EXTRAS["heart"]
    if show:  # closed eyes: hide the squashed eyes' sparkles and draw arcs instead
        for o in bpy.data.objects:
            if o.name.startswith("eye_shine") or o.name in ("eye_l", "eye_r"):
                o.hide_render = True
        for o in show:
            o.hide_render = False
    cam = bpy.context.scene.camera
    cam.location[2] = CAM_Z + look_dz
    bpy.context.view_layer.update()


sc = setup_scene()
for o in bpy.data.objects:
    if o.type == "EMPTY" and o.name.endswith("_pivot"):
        o.rotation_mode = "XYZ"
        REST[o.name] = (o.location.copy(), o.rotation_euler.copy(), o.scale.copy())
CAM_Z = sc.camera.location[2]
EXTRAS["sleep"] = closed_eye_arcs("sleep")
EXTRAS["happy"] = closed_eye_arcs("happy")
EXTRAS["heart"] = [heart_mesh()]

os.makedirs(OUT, exist_ok=True)
for p in POSES:
    pose(p)
    sc.render.filepath = os.path.join(OUT, "mochi.png" if p == "idle" else f"mochi-{p}.png")
    bpy.ops.render.render(write_still=True)
    print("RENDERED", sc.render.filepath)
