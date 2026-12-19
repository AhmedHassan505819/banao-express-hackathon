"""
Preview render of one prop GLB, to check a model by eye.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/render_prop.py -- \
        public/models/<name>.glb <out.png> [azimuth_deg=30] [elevation_deg=22]

Three-quarter view from the front (+z in three.js), soft studio light, ink outlines drawn as in the site.
"""
import bpy
import math
import os
import sys
from math import radians
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
GLB, OUT = os.path.abspath(args[0]), os.path.abspath(args[1])
AZ = radians(float(args[2])) if len(args) > 2 else radians(30)
EL = radians(float(args[3])) if len(args) > 3 else radians(22)
INK = (0.0423, 0.0232, 0.0685)


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
sc = bpy.context.scene
try:
    sc.render.engine = "BLENDER_EEVEE"
except TypeError:
    sc.render.engine = "BLENDER_EEVEE_NEXT"
sc.eevee.taa_render_samples = 32
sc.render.resolution_x = sc.render.resolution_y = 900
sc.render.image_settings.file_format = "PNG"
sc.view_settings.view_transform = "Standard"
world = bpy.data.worlds.new("w")
sc.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (*srgb("#f6efe6"), 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6

for m in bpy.data.materials:
    nt = m.node_tree
    if not nt:
        continue
    if m.name.startswith("Ink") or m.name.startswith("Glow"):
        for n in list(nt.nodes):
            nt.nodes.remove(n)
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        em = nt.nodes.new("ShaderNodeEmission")
        if m.name.startswith("Ink"):
            em.inputs["Color"].default_value = (*INK, 1)
            m.use_backface_culling = True
        else:
            em.inputs["Color"].default_value = (*m.diffuse_color[:3], 1)
            em.inputs["Strength"].default_value = 3.0
        nt.links.new(em.outputs[0], out.inputs[0])

meshes = [o for o in sc.objects if o.type == "MESH"]
lo = Vector((1e9, 1e9, 1e9))
hi = Vector((-1e9, -1e9, -1e9))
for o in meshes:
    for c in o.bound_box:
        w = o.matrix_world @ Vector(c)
        lo = Vector(map(min, lo, w))
        hi = Vector(map(max, hi, w))
centre = (lo + hi) / 2
size = max(hi - lo)

# a floor to catch shadows (at the model's lowest point)
bpy.ops.mesh.primitive_plane_add(size=size * 8, location=(centre.x, centre.y, lo.z))
fl = bpy.context.active_object
fm = bpy.data.materials.new("floor")
fm.diffuse_color = (*srgb("#efe4d6"), 1)
fl.data.materials.append(fm)


def light(loc, energy, color, sz):
    d = bpy.data.lights.new("l", "AREA")
    d.energy, d.color, d.size = energy * size * size, srgb(color), sz * size
    o = bpy.data.objects.new("l", d)
    sc.collection.objects.link(o)
    o.location = loc
    dvec = centre - Vector(loc)
    o.rotation_euler = dvec.to_track_quat("-Z", "Y").to_euler()


light(centre + Vector((-1.2, -1.6, 1.8)) * size, 300, "#fff3e4", 1.5)
light(centre + Vector((1.6, -1.0, 0.6)) * size, 120, "#eee8ff", 1.8)
light(centre + Vector((0.4, 1.5, 1.4)) * size, 160, "#ffe9f2", 1.0)

cam_d = bpy.data.cameras.new("cam")
cam_d.type = "ORTHO"
cam_d.ortho_scale = size * 1.45
cam = bpy.data.objects.new("cam", cam_d)
sc.collection.objects.link(cam)
sc.camera = cam
d = size * 4
cam.location = (centre.x + d * math.sin(AZ) * math.cos(EL), centre.y - d * math.cos(AZ) * math.cos(EL), centre.z + d * math.sin(EL))
cam.rotation_euler = (math.pi / 2 - EL, 0, AZ)
sc.render.filepath = OUT
bpy.ops.render.render(write_still=True)
print("RENDERED", OUT)
