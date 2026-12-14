"""
Machchhar Mohalla asset kit: original low-poly models for the 3D games.

Run headless (Blender 4.5 LTS):
    "C:/Program Files/Blender Foundation/Blender 4.5/blender.exe" --background --factory-startup \
        --python blender/generate_mohalla_kit.py -- public/models/mohalla-kit.glb

Writes ONE .glb with these top-level objects (the game clones them by name):
    mosq_body    mosquito thorax + striped abdomen + head + proboscis + legs
    mosq_eyes    two glowing red compound eyes (emissive)
    mosq_wing    one translucent wing, hinge at the origin (game mirrors it)
    auto_rickshaw  yellow-and-green three-wheeler (front faces -Z in three.js)
    charpai      woven rope cot
    desert_cooler  boxy air cooler with straw grilles
    water_tank   black rooftop water tank on a stand
    tulsi_planter  courtyard tulsi pot on a pedestal
    chai_tapri   small tea stall with a kettle and glowing bulb

Axes: Blender is Z-up; the glTF exporter converts to three.js Y-up, so Blender -Y becomes three.js +Z.
All sizes are in metres to match the Hunt world (player eye height ~1.6 m).
"""

import math
import os
import sys

import bpy

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT_PATH = os.path.abspath(argv[0]) if argv else os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "models", "mohalla-kit.glb"
)


# ---------------------------------------------------------------- helpers
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


MATS = {}


def mat(name, rgb, rough=0.7, metal=0.0, emit=None, emit_strength=0.0, alpha=1.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name=name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1.0)
        b.inputs["Emission Strength"].default_value = emit_strength
    if alpha < 1.0:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    MATS[name] = m
    return m


def hexrgb(h):
    """sRGB hex -> linear RGB tuple (Blender colour sockets are linear)."""
    def lin(c):
        c = c / 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin((h >> 16) & 255), lin((h >> 8) & 255), lin(h & 255))


def _finish(obj, material, smooth=False):
    obj.data.materials.append(material)
    if smooth:
        bpy.ops.object.shade_smooth()
    return obj


def box(size, loc, material, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = size
    bpy.ops.object.transform_apply(scale=True, rotation=True)
    return _finish(o, material)


def cyl(r, depth, loc, material, rot=(0, 0, 0), verts=12, smooth=False):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, vertices=verts, location=loc, rotation=rot)
    o = bpy.context.active_object
    bpy.ops.object.transform_apply(rotation=True)
    return _finish(o, material, smooth)


def cone(r1, r2, depth, loc, material, rot=(0, 0, 0), verts=12, smooth=False):
    bpy.ops.mesh.primitive_cone_add(radius1=r1, radius2=r2, depth=depth, vertices=verts, location=loc, rotation=rot)
    o = bpy.context.active_object
    bpy.ops.object.transform_apply(rotation=True)
    return _finish(o, material, smooth)


def sphere(r, loc, material, scale=(1, 1, 1), segs=12, rings=8, smooth=True):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, segments=segs, ring_count=rings, location=loc)
    o = bpy.context.active_object
    o.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    return _finish(o, material, smooth)


def limb(p1, p2, r, material, verts=6):
    """Cylinder from point p1 to point p2 (so joints actually meet)."""
    from mathutils import Vector
    a, b = Vector(p1), Vector(p2)
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d.length, vertices=verts, location=(a + b) / 2)
    o = bpy.context.active_object
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    bpy.ops.object.transform_apply(rotation=True)
    return _finish(o, material)


def join(name, parts, origin=(0, 0, 0)):
    """Join parts into one object named `name` with its origin at `origin`."""
    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    o.data.name = name
    bpy.context.scene.cursor.location = origin
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    o.location = (0, 0, 0)  # every asset sits at the world origin; the game positions clones
    return o


# ------------------------------------------------------------- palette
clear_scene()  # must run before materials are created: a factory reset deletes them
BODY = mat("mosq_body", hexrgb(0x2b2f3a), rough=0.45)
STRIPE = mat("mosq_stripe", hexrgb(0xe8e3d6), rough=0.6)
LEG = mat("mosq_leg", hexrgb(0x1b1e26), rough=0.5)
EYE = mat("mosq_eye", hexrgb(0xff2a55), rough=0.3, emit=hexrgb(0xff2a55), emit_strength=6.0)
WING = mat("mosq_wing", hexrgb(0xcfe8ff), rough=0.15, alpha=0.38)

AUTO_YELLOW = mat("auto_yellow", hexrgb(0xf2c230), rough=0.5)
AUTO_GREEN = mat("auto_green", hexrgb(0x1f8a4c), rough=0.5)
AUTO_BLACK = mat("auto_canvas", hexrgb(0x1d1f24), rough=0.9)
TYRE = mat("tyre", hexrgb(0x16171a), rough=0.95)
CHROME = mat("chrome", hexrgb(0xc9ced6), rough=0.25, metal=0.9)
HEADLAMP = mat("headlamp", hexrgb(0xfff2b0), rough=0.2, emit=hexrgb(0xfff2b0), emit_strength=4.0)
GLASS = mat("glass", hexrgb(0x9cc7e0), rough=0.1, alpha=0.45)
TAIL = mat("tail_lamp", hexrgb(0xff3b30), rough=0.3, emit=hexrgb(0xff3b30), emit_strength=3.0)

WOOD = mat("wood_sheesham", hexrgb(0x7a4a26), rough=0.8)
ROPE = mat("rope_jute", hexrgb(0xd9c38f), rough=0.95)
COOLER_BODY = mat("cooler_body", hexrgb(0x8fb6c9), rough=0.6)
STRAW = mat("cooler_straw", hexrgb(0xb98a4a), rough=1.0)
TANK = mat("tank_black", hexrgb(0x15171b), rough=0.6)
IRON = mat("stand_iron", hexrgb(0x4a4f57), rough=0.6, metal=0.6)
TERRACOTTA_POT = mat("pot_clay", hexrgb(0xa8552e), rough=0.85)
WHITEWASH = mat("whitewash", hexrgb(0xe9e4d8), rough=0.9)
LEAF = mat("tulsi_leaf", hexrgb(0x3f8f3a), rough=0.8)
TIN = mat("tin_sheet", hexrgb(0x7d8a8f), rough=0.5, metal=0.5)
BULB = mat("bulb_warm", hexrgb(0xffd27a), rough=0.3, emit=hexrgb(0xffb347), emit_strength=8.0)
STEEL = mat("kettle_steel", hexrgb(0xb8bec6), rough=0.3, metal=0.85)
COW_HIDE = mat("cow_hide", hexrgb(0xe8e1d3), rough=0.85)
COW_DARK = mat("cow_dark", hexrgb(0x3a3430), rough=0.8)
HORN = mat("cow_horn", hexrgb(0xb08a5a), rough=0.6)
BARRICADE_Y = mat("barricade_yellow", hexrgb(0xf2c230), rough=0.55)
BARRICADE_K = mat("barricade_black", hexrgb(0x1a1a1a), rough=0.6)
REFLECTOR = mat("reflector_red", hexrgb(0xff3b30), rough=0.3, emit=hexrgb(0xff3b30), emit_strength=2.5)
CONCRETE = mat("concrete", hexrgb(0x8a8c90), rough=0.95)
HOLE = mat("manhole_dark", hexrgb(0x050506), rough=1.0)


# ---------------------------------------------------------------- assets
def build_mosquito():
    # Body points toward Blender -Y (three.js +Z). ~0.9 m long so it reads at range.
    parts = [
        sphere(0.17, (0, -0.05, 0.02), BODY, scale=(1.0, 1.15, 0.95)),             # thorax
        sphere(0.13, (0, -0.30, 0.04), BODY, scale=(1, 1, 1)),                      # head
    ]
    # Striped abdomen: alternating dark and cream segments trailing behind (+Y), tilted up.
    for i in range(5):
        t = i / 4
        r = 0.12 - t * 0.05
        parts.append(sphere(r, (0, 0.16 + i * 0.1, 0.05 + t * 0.06), STRIPE if i % 2 else BODY, scale=(1, 0.9, 0.9)))
    # Proboscis: long thin needle forward and slightly down.
    parts.append(cone(0.025, 0.004, 0.42, (0, -0.58, -0.04), LEG, rot=(math.radians(-80), 0, 0), verts=6))
    # Antennae
    for sx in (-1, 1):
        parts.append(cyl(0.008, 0.22, (sx * 0.06, -0.38, 0.16), LEG, rot=(math.radians(-50), sx * math.radians(20), 0), verts=5))
    # Six long jointed legs: hip on the thorax, knee raised and out, foot far below (classic mosquito stance).
    for sx in (-1, 1):
        for oy, spread in ((-0.12, -0.32), (0.0, 0.0), (0.12, 0.36)):
            hip = (sx * 0.1, oy, -0.06)
            knee = (sx * 0.36, oy + spread * 0.6, 0.12)
            foot = (sx * 0.58, oy + spread, -0.42)
            parts += [limb(hip, knee, 0.012, LEG), limb(knee, foot, 0.009, LEG),
                      sphere(0.016, knee, LEG, segs=6, rings=4)]
    join("mosq_body", parts)

    eyes = [sphere(0.055, (sx * 0.08, -0.37, 0.08), EYE, segs=10, rings=6) for sx in (-1, 1)]
    join("mosq_eyes", eyes)

    # One wing: a thin flattened ellipse hinged at the origin, extending to +X.
    w = sphere(0.5, (0.26, 0.04, 0.0), WING, scale=(0.55, 0.18, 0.01), segs=16, rings=6)
    join("mosq_wing", [w])


def build_auto_rickshaw():
    # Front faces Blender +Y (three.js -Z). ~2.6 m long, 1.3 m wide, 1.8 m tall.
    p = []
    p.append(box((1.24, 1.6, 0.42), (0, -0.35, 0.55), AUTO_GREEN))            # rear tub / chassis
    p.append(box((1.2, 1.5, 0.5), (0, -0.4, 0.98), AUTO_GREEN))               # passenger bench body
    p.append(box((0.9, 0.7, 0.55), (0, 0.85, 0.65), AUTO_YELLOW))              # front cowl
    p.append(box((0.5, 0.15, 0.9), (0, 1.18, 0.95), AUTO_YELLOW))              # nose / headlamp mast
    # Rounded canvas canopy: a half-cylinder running front to back.
    p.append(sphere(1.0, (0, 0.0, 1.78), AUTO_BLACK, scale=(0.68, 1.12, 0.2), segs=16, rings=8, smooth=True))
    p.append(box((1.3, 2.1, 0.06), (0, 0.0, 1.76), AUTO_BLACK))                 # canopy rim
    p.append(box((1.24, 0.06, 0.5), (0, -1.08, 1.5), AUTO_BLACK))              # rear canvas flap (upper only)
    p.append(box((0.5, 0.02, 0.18), (0, -1.115, 1.55), GLASS))                 # rear window
    p.append(box((1.2, 0.06, 0.34), (0, -1.12, 1.05), AUTO_YELLOW))            # yellow rear panel
    for sx in (-1, 1):
        p.append(box((0.12, 0.03, 0.08), (sx * 0.48, -1.16, 0.7), TAIL))       # tail lamps
    for sx in (-1, 1):
        p.append(box((0.06, 0.06, 1.0), (sx * 0.6, 0.9, 1.3), CHROME))         # front roof posts
        p.append(box((0.06, 0.06, 0.9), (sx * 0.6, -1.05, 1.35), CHROME))
        p.append(box((0.04, 1.5, 0.28), (sx * 0.64, -0.35, 1.38), AUTO_YELLOW))  # yellow roof trim
    p.append(box((0.9, 0.06, 0.55), (0, 0.98, 1.3), GLASS))                     # windscreen
    p.append(cyl(0.035, 0.8, (0, 0.85, 1.15), CHROME, rot=(0, math.radians(90), 0), verts=8))  # handlebar
    p.append(cyl(0.11, 0.06, (0, 1.27, 1.25), HEADLAMP, rot=(math.radians(90), 0, 0), verts=12))  # headlamp
    for loc in ((0, 1.0, 0.3), (-0.58, -0.75, 0.3), (0.58, -0.75, 0.3)):       # three wheels
        p.append(cyl(0.3, 0.16, loc, TYRE, rot=(0, math.radians(90), 0), verts=16))
        p.append(cyl(0.14, 0.18, loc, CHROME, rot=(0, math.radians(90), 0), verts=10))
    join("auto_rickshaw", p)


def build_charpai():
    p = []
    for sx in (-1, 1):
        p.append(box((0.07, 1.9, 0.07), (sx * 0.45, 0, 0.42), WOOD))          # long rails
    for sy in (-1, 1):
        p.append(box((0.9, 0.07, 0.07), (0, sy * 0.92, 0.42), WOOD))          # short rails
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.append(cyl(0.05, 0.45, (sx * 0.45, sy * 0.92, 0.22), WOOD, verts=8))  # turned legs
    # Woven jute: a lattice of thin strips.
    for i in range(9):
        p.append(box((0.84, 0.03, 0.015), (0, -0.84 + i * 0.21, 0.44), ROPE))
    for i in range(5):
        p.append(box((0.03, 1.8, 0.015), (-0.36 + i * 0.18, 0, 0.445), ROPE))
    join("charpai", p)


def build_desert_cooler():
    p = [
        box((0.62, 0.5, 1.0), (0, 0, 0.6), COOLER_BODY),
        box((0.66, 0.54, 0.08), (0, 0, 1.12), COOLER_BODY),                   # lid
        box((0.5, 0.02, 0.42), (0, -0.26, 0.72), STRAW),                       # front grille
        cyl(0.17, 0.03, (0, -0.265, 0.72), IRON, rot=(math.radians(90), 0, 0), verts=16),  # fan
    ]
    for sx in (-1, 1):
        p.append(box((0.02, 0.4, 0.75), (sx * 0.32, 0, 0.62), STRAW))           # side grilles
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.append(cyl(0.04, 0.1, (sx * 0.24, sy * 0.18, 0.05), TYRE, verts=8))  # castors
    join("desert_cooler", p)


def build_water_tank():
    p = [cyl(0.6, 1.1, (0, 0, 1.25), TANK, verts=20, smooth=True),
         cone(0.6, 0.18, 0.22, (0, 0, 1.91), TANK, verts=20, smooth=True),
         cyl(0.2, 0.08, (0, 0, 2.06), TANK, verts=12)]
    for i in range(4):                                                         # ribbing
        p.append(cyl(0.615, 0.05, (0, 0, 0.85 + i * 0.27), TANK, verts=20))
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.append(box((0.06, 0.06, 0.7), (sx * 0.45, sy * 0.45, 0.35), IRON))
    p.append(box((1.0, 1.0, 0.06), (0, 0, 0.7), IRON))
    join("water_tank", p)


def build_tulsi_planter():
    p = [box((0.6, 0.6, 0.55), (0, 0, 0.275), WHITEWASH),
         box((0.7, 0.7, 0.06), (0, 0, 0.58), WHITEWASH),
         cone(0.22, 0.17, 0.3, (0, 0, 0.76), TERRACOTTA_POT, verts=14)]
    # Small bushy tulsi: clustered leaf blobs.
    for i in range(7):
        a = i / 7 * math.tau
        p.append(sphere(0.12, (math.cos(a) * 0.1, math.sin(a) * 0.1, 1.02 + (i % 3) * 0.05), LEAF, segs=8, rings=5))
    p.append(sphere(0.12, (0, 0, 1.15), LEAF, segs=8, rings=5))
    join("tulsi_planter", p)


def build_chai_tapri():
    p = [box((1.6, 0.8, 0.9), (0, 0, 0.45), WOOD),                           # counter
         box((1.8, 1.1, 0.05), (0, -0.1, 2.15), TIN, rot=(math.radians(-6), 0, 0))]  # tin roof
    for sx in (-1, 1):
        p.append(box((0.06, 0.06, 1.3), (sx * 0.8, 0.35, 1.5), WOOD))
        p.append(box((0.06, 0.06, 1.2), (sx * 0.8, -0.55, 1.5), WOOD))
    p.append(cyl(0.16, 0.22, (0.35, 0, 1.02), STEEL, verts=12, smooth=True))  # kettle
    p.append(cone(0.05, 0.02, 0.14, (0.53, 0, 1.06), STEEL, rot=(0, math.radians(60), 0), verts=6))
    for i in range(4):                                                         # glasses
        p.append(cyl(0.035, 0.09, (-0.5 + i * 0.1, -0.15, 0.95), GLASS, verts=8))
    p.append(sphere(0.07, (0, -0.1, 1.95), BULB, segs=8, rings=6))           # hanging bulb
    p.append(cyl(0.005, 0.15, (0, -0.1, 2.05), LEG, verts=4))
    join("chai_tapri", p)


def build_cow():
    # A white zebu standing along the road (head toward Blender +Y = three.js -Z). ~2 m long, 1.4 m tall.
    p = [sphere(0.5, (0, 0, 1.08), COW_HIDE, scale=(0.62, 1.8, 0.78)),        # barrel body
         sphere(0.26, (0, 0.55, 1.42), COW_HIDE, scale=(1.0, 1.1, 0.9)),       # hump
         sphere(0.2, (0, 0.98, 1.25), COW_HIDE, scale=(0.9, 1.2, 0.9)),        # neck
         sphere(0.2, (0, 1.25, 1.24), COW_HIDE, scale=(0.75, 1.7, 0.85)),     # long face
         sphere(0.1, (0, 1.5, 1.12), COW_DARK, scale=(1.1, 0.8, 0.8)),         # muzzle
         sphere(0.13, (0, 0.95, 0.82), COW_HIDE, scale=(0.9, 1.3, 1.3))]       # dewlap
    for sx in (-1, 1):
        p.append(cone(0.045, 0.012, 0.3, (sx * 0.15, 1.12, 1.48), HORN, rot=(math.radians(-25), sx * math.radians(30), 0), verts=6))
        p.append(sphere(0.07, (sx * 0.2, 1.2, 1.3), COW_HIDE, scale=(1.6, 0.6, 0.5), segs=8, rings=5))  # ears
        p.append(sphere(0.03, (sx * 0.12, 1.36, 1.3), COW_DARK, segs=6, rings=4))                     # eyes
        for sy in (-0.55, 0.55):
            p.append(limb((sx * 0.18, sy, 0.85), (sx * 0.18, sy, 0.08), 0.06, COW_HIDE))
            p.append(cyl(0.065, 0.1, (sx * 0.18, sy, 0.05), COW_DARK, verts=8))                       # hooves
    p.append(limb((0, -0.85, 1.15), (0, -1.0, 0.55), 0.03, COW_HIDE))                                  # tail
    p.append(sphere(0.06, (0, -1.0, 0.5), COW_DARK, segs=6, rings=4))
    join("cow", p)


def build_barricade():
    # Police barricade across one lane: striped bar on two A-frame legs. ~1.2 m wide, 0.9 m tall.
    p = []
    for i in range(6):
        p.append(box((0.2, 0.08, 0.2), (-0.5 + i * 0.2, 0, 0.78), BARRICADE_Y if i % 2 == 0 else BARRICADE_K))
    p.append(box((1.2, 0.06, 0.08), (0, 0, 0.42), BARRICADE_Y))
    for sx in (-1, 1):
        p.append(limb((sx * 0.55, 0, 0.88), (sx * 0.55, 0.3, 0.0), 0.03, BARRICADE_K))
        p.append(limb((sx * 0.55, 0, 0.88), (sx * 0.55, -0.3, 0.0), 0.03, BARRICADE_K))
        p.append(sphere(0.045, (sx * 0.45, -0.05, 0.8), REFLECTOR, segs=8, rings=5))
    join("barricade", p)


def build_open_manhole():
    # An open drain in the road: concrete ring, dark hole, lifted lid leaning beside it.
    p = [cyl(0.55, 0.06, (0, 0, 0.03), CONCRETE, verts=20),
         cyl(0.42, 0.065, (0, 0, 0.035), HOLE, verts=20),
         cyl(0.44, 0.04, (0.62, 0.0, 0.3), IRON, rot=(0, math.radians(70), 0), verts=18)]
    join("open_manhole", p)


def main():
    build_mosquito()
    build_auto_rickshaw()
    build_charpai()
    build_desert_cooler()
    build_water_tank()
    build_tulsi_planter()
    build_chai_tapri()
    build_cow()
    build_barricade()
    build_open_manhole()
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
    )
    names = sorted(o.name for o in bpy.data.objects)
    print("MOHALLA_KIT_OK", OUT_PATH, ",".join(names))


main()
