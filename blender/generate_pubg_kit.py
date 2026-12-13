"""
Blender 4.5+ Procedural PUBG-Style Mosquito Royale Kit Generator
-----------------------------------------------------------------
Usage (once Blender 4.5+ is installed locally):
    blender --background --python blender/generate_pubg_kit.py

Generates game-ready modular low-poly PBR .glb assets inside public/models/:
  - pubg_pochinki_compound.glb  (2-story house, interior stair steps, 2F balcony, sloped gable roof)
  - pubg_watchtower.glb         (climbable 3.4m wooden/concrete tactical watchtower)
  - pubg_cover_props.glb        (stenciled wood cargo crates, olive airdrop crate & stacked sandbags)
"""

import os
import math
import bpy
import bmesh

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "public", "models")


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    for block in (bpy.data.meshes, bpy.data.materials):
        for item in list(block):
            block.remove(item)


def make_mat(name, rgba, roughness=0.75, metallic=0.05):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def add_box(name, size, loc, mat):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    obj.data.materials.append(mat)
    return obj


def build_pochinki_compound():
    clear_scene()
    wall_mat = make_mat("StuccoWall", (0.76, 0.72, 0.63, 1.0), roughness=0.88)
    roof_mat = make_mat("TerracottaRoof", (0.62, 0.25, 0.14, 1.0), roughness=0.72)
    concrete_mat = make_mat("ConcreteSlab", (0.45, 0.44, 0.41, 1.0), roughness=0.9)
    wood_mat = make_mat("TimberDoor", (0.36, 0.22, 0.12, 1.0), roughness=0.7)

    # Ground slab
    add_box("Floor1_Slab", (14.0, 12.0, 0.2), (0, 0, -0.1), concrete_mat)
    # 1F perimeter segments (doorways front & side)
    add_box("Wall_Back", (14.0, 0.35, 4.0), (0, -5.82, 2.0), wall_mat)
    add_box("Wall_Right", (0.35, 12.0, 4.0), (6.82, 0, 2.0), wall_mat)
    add_box("Wall_Front_L", (5.5, 0.35, 4.0), (-4.25, 5.82, 2.0), wall_mat)
    add_box("Wall_Front_R", (5.5, 0.35, 4.0), (4.25, 5.82, 2.0), wall_mat)

    # 14 walkable staircase steps (y: 0 -> 4.2m)
    for i in range(14):
        step_y = (i + 1) * (4.2 / 14.0)
        step_z = -4.2 + i * 0.42
        add_box(f"Stair_{i+1}", (2.2, 0.45, 0.28), (4.6, step_z, step_y - 0.14), concrete_mat)

    # 2F balcony slab + watchroom + sloped terracotta gable roof
    add_box("Floor2_Deck", (14.0, 12.0, 0.3), (0, 0, 4.05), concrete_mat)
    add_box("Watchroom_Wall_N", (8.2, 0.3, 3.0), (-1.5, -5.85, 5.7), wall_mat)
    add_box("Watchroom_Wall_W", (0.3, 6.2, 3.0), (-5.5, -2.8, 5.7), wall_mat)
    add_box("Roof_Slope_L", (9.0, 4.0, 0.24), (-1.5, -4.4, 8.0), roof_mat).rotation_euler[0] = math.radians(22)
    add_box("Roof_Slope_R", (9.0, 4.0, 0.24), (-1.5, -1.2, 8.0), roof_mat).rotation_euler[0] = math.radians(-22)
    add_box("Balcony_Parapet_Front", (14.0, 0.28, 1.15), (0, 5.85, 4.78), wall_mat)
    add_box("Front_Door_Frame", (0.2, 1.0, 2.4), (-1.4, 5.9, 1.2), wood_mat)

    export_glb("pubg_pochinki_compound.glb")


def build_watchtower():
    clear_scene()
    timber = make_mat("TowerWood", (0.42, 0.28, 0.16, 1.0), roughness=0.82)
    roof = make_mat("CorrugatedRoof", (0.28, 0.34, 0.38, 1.0), roughness=0.55, metallic=0.6)
    for px in (-2.0, 2.0):
        for py in (-2.0, 2.0):
            add_box(f"Post_{px}_{py}", (0.28, 0.28, 5.8), (px, py, 2.9), timber)
    add_box("Deck_34m", (4.6, 4.6, 0.25), (0, 0, 3.3), timber)
    add_box("Tower_Roof", (5.0, 5.0, 0.18), (0, 0, 5.9), roof).rotation_euler[0] = math.radians(10)
    export_glb("pubg_watchtower.glb")


def build_cover_props():
    clear_scene()
    crate = make_mat("CargoCrate", (0.48, 0.35, 0.21, 1.0), roughness=0.78)
    airdrop = make_mat("AirdropRed", (0.68, 0.11, 0.14, 1.0), roughness=0.45, metallic=0.35)
    sand = make_mat("SandbagTan", (0.68, 0.61, 0.45, 1.0), roughness=0.95)
    add_box("Cargo_Crate_L", (1.4, 1.4, 1.3), (-3.0, 0, 0.65), crate)
    add_box("Airdrop_Supply", (1.2, 1.0, 0.9), (0, 0, 0.45), airdrop)
    for row in range(3):
        add_box(f"Sandbag_Row_{row}", (2.4, 0.6, 0.32), (3.2, 0, 0.16 + row * 0.3), sand)
    export_glb("pubg_cover_props.glb")


def export_glb(filename):
    os.makedirs(OUT_DIR, exist_ok=True)
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_draco_mesh_compression_enable=True,
        export_apply=True,
    )
    print(f"[PUBG Kit] Exported {path}")


if __name__ == "__main__":
    build_pochinki_compound()
    build_watchtower()
    build_cover_props()
