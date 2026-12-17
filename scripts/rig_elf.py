"""
Auto-Rig e Animações (Idle + Walk) para o assets/models/elf.glb no Blender 5.3.

Uso:
  flatpak run org.blender.Blender --background --python scripts/rig_elf.py
"""

import math
import os
import shutil
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(SCRIPT_DIR)
ELF_OUT = os.path.join(PROJECT_DIR, "assets", "models", "elf.glb")
ELF_UNRIGGED_BACKUP = os.path.join(PROJECT_DIR, "assets", "models_raw", "elf_unrigged_opt.glb")


def ensure_source():
    os.makedirs(os.path.dirname(ELF_UNRIGGED_BACKUP), exist_ok=True)
    if not os.path.exists(ELF_UNRIGGED_BACKUP):
        shutil.copy2(ELF_OUT, ELF_UNRIGGED_BACKUP)
        print(f"[backup] Cópia sem rig salva em {ELF_UNRIGGED_BACKUP}")
    return ELF_UNRIGGED_BACKUP


def set_bone_world_euler(pbone, rx_deg=0.0, ry_deg=0.0, rz_deg=0.0):
    """Apply a world-space XYZ Euler rotation to a pose bone (independent of bone roll)."""
    pbone.rotation_mode = "QUATERNION"
    r_world = Euler(
        (math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)), "XYZ"
    ).to_matrix()
    m = pbone.bone.matrix_local.to_3x3()
    q_local = (m.inverted() @ r_world @ m).to_quaternion()
    pbone.rotation_quaternion = q_local


def set_bone_world_offset(pbone, dx=0.0, dy=0.0, dz=0.0):
    """Apply a world-space translation offset to a pose bone."""
    m = pbone.bone.matrix_local.to_3x3()
    pbone.location = m.inverted() @ Vector((dx, dy, dz))


def key_pose_bones(arm_obj, frame, names):
    for name in names:
        pb = arm_obj.pose.bones[name]
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
        if name == "Hips":
            pb.keyframe_insert(data_path="location", frame=frame)


def build_armature():
    arm_data = bpy.data.armatures.new("ElfArmature")
    arm_obj = bpy.data.objects.new("ElfRig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    arm_obj.select_set(True)

    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_bone(name, head, tail, parent=None, connected=False):
        b = eb.new(name)
        b.head = Vector(head)
        b.tail = Vector(tail)
        if parent is not None:
            b.parent = eb[parent]
            b.use_connect = connected
        return b

    # Measured from elf.glb (height 0..1, facing -Y, Left = +X, Right = -X)
    add_bone("Hips", (0.0, -0.01, 0.27), (0.0, -0.01, 0.38))
    add_bone("Spine", (0.0, -0.01, 0.38), (0.0, -0.01, 0.60), "Hips", True)
    add_bone("Head", (0.0, -0.01, 0.60), (0.0, -0.01, 0.92), "Spine", True)

    # Arms (T-pose spans X = ±0.11..±0.41 at Z = 0.545)
    add_bone("Arm_L", (0.11, -0.01, 0.555), (0.25, -0.01, 0.545), "Spine", False)
    add_bone("Forearm_L", (0.25, -0.01, 0.545), (0.40, -0.01, 0.535), "Arm_L", True)

    add_bone("Arm_R", (-0.11, -0.01, 0.555), (-0.25, -0.01, 0.545), "Spine", False)
    add_bone("Forearm_R", (-0.25, -0.01, 0.545), (-0.40, -0.01, 0.535), "Arm_R", True)

    # Legs (boots & legs at X = ±0.055, Z = 0..0.25)
    add_bone("Leg_L", (0.055, -0.015, 0.25), (0.055, -0.015, 0.11), "Hips", False)
    add_bone("Foot_L", (0.055, -0.015, 0.11), (0.055, -0.09, 0.03), "Leg_L", True)

    add_bone("Leg_R", (-0.055, -0.015, 0.25), (-0.055, -0.015, 0.11), "Hips", False)
    add_bone("Foot_R", (-0.055, -0.015, 0.11), (-0.055, -0.09, 0.03), "Leg_R", True)

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def assign_fallback_weights(mesh_obj, arm_obj):
    """Distance-based smooth fallback weights if Bone Heat fails on a non-manifold mesh."""
    bones = arm_obj.data.bones
    vgroups = {b.name: mesh_obj.vertex_groups.get(b.name) or mesh_obj.vertex_groups.new(name=b.name) for b in bones}

    def seg_dist(p, a, b):
        ab = b - a
        ab_len2 = ab.length_squared
        if ab_len2 < 1e-8:
            return (p - a).length
        t = max(0.0, min(1.0, (p - a).dot(ab) / ab_len2))
        return (p - (a + ab * t)).length

    for v in mesh_obj.data.vertices:
        p = v.co
        dists = []
        for b in bones:
            d = seg_dist(p, b.head_local, b.tail_local)
            # Keep left/right limbs from bleeding across X=0
            if b.name.endswith("_L") and p.x < -0.02:
                d += 1.0
            elif b.name.endswith("_R") and p.x > 0.02:
                d += 1.0
            dists.append((d, b.name))
        dists.sort(key=lambda item: item[0])
        top = dists[:3]
        inv = [(1.0 / ((d + 0.015) ** 3), name) for d, name in top]
        total = sum(w for w, _ in inv)
        for w, name in inv:
            vgroups[name].add([v.index], w / total, "REPLACE")


def bind_mesh_to_armature(mesh_obj, arm_obj):
    # Weld tiny coincident vertices so Bone Heat works cleanly
    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bm.to_mesh(mesh_obj.data)
    bm.free()
    mesh_obj.data.validate(verbose=False)
    mesh_obj.data.update()

    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj

    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    # Verify vertices actually got weights; fill any unweighted loose islands via nearest bone
    unweighted = [v for v in mesh_obj.data.vertices if len(v.groups) == 0]
    total = len(mesh_obj.data.vertices)
    print(f"[skin] ARMATURE_AUTO weighted {total - len(unweighted)}/{total} vertices")
    if len(unweighted) > total * 0.1:
        print("[skin] Falling back to smooth distance weights...")
        assign_fallback_weights(mesh_obj, arm_obj)
    elif unweighted:
        bones = arm_obj.data.bones
        vgroups = {
            b.name: mesh_obj.vertex_groups.get(b.name) or mesh_obj.vertex_groups.new(name=b.name)
            for b in bones
        }
        for v in unweighted:
            p = v.co
            best_b = min(
                bones,
                key=lambda b: (p - (b.head_local + b.tail_local) * 0.5).length
                + (1.0 if (b.name.endswith("_L") and p.x < -0.02) or (b.name.endswith("_R") and p.x > 0.02) else 0.0),
            )
            vgroups[best_b.name].add([v.index], 1.0, "REPLACE")
        print(f"[skin] Assigned nearest bone to {len(unweighted)} loose vertices -> 100% bound")

    # Lock 100% of head, ears, hat, and dangling rear white pom-pom exclusively to Head bone
    # (In Blender space: -Y is front, +Y is back; arms lie at Y ~= -0.01, while the dangling
    # hat tail & pom-pom hang behind at Y >= 0.065 down to Z ~= 0.50!)
    head_vg = mesh_obj.vertex_groups.get("Head") or mesh_obj.vertex_groups.new(name="Head")
    other_vgs = [vg for vg in mesh_obj.vertex_groups if vg.name != "Head"]
    head_verts = [
        v.index
        for v in mesh_obj.data.vertices
        if v.co.z >= 0.605 or (v.co.z >= 0.46 and v.co.y >= 0.065)
    ]
    for vg in other_vgs:
        vg.remove(head_verts)
    head_vg.add(head_verts, 1.0, "REPLACE")
    print(f"[skin] Locked {len(head_verts)} head/hat/pom-pom vertices exclusively to Head")


def create_animations(arm_obj):
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")

    all_bones = [
        "Hips", "Spine", "Head",
        "Arm_L", "Forearm_L", "Arm_R", "Forearm_R",
        "Leg_L", "Foot_L", "Leg_R", "Foot_R",
    ]
    pb = arm_obj.pose.bones

    def reset_pose():
        for name in all_bones:
            pb[name].rotation_mode = "QUATERNION"
            pb[name].rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
            pb[name].location = (0.0, 0.0, 0.0)

    def push_action_to_nla(action):
        arm_obj.animation_data_create()
        track = arm_obj.animation_data.nla_tracks.new()
        track.name = action.name
        start = int(action.frame_range[0])
        strip = track.strips.new(action.name, start, action)
        strip.name = action.name
        arm_obj.animation_data.action = None

    # ---- 1. IDLE (48 frames @ 24fps = 2.0s) ----
    # Arms lowered nicely out of T-pose and angled forward to cradle the basket
    idle_act = bpy.data.actions.new("Idle")
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = idle_act

    idle_frames = [
        (0,  0.000,  0.0,  0.0,  0.0),
        (12, 0.009,  1.8,  2.5,  2.0),
        (24, 0.000,  0.0,  0.0,  0.0),
        (36, 0.009,  1.8, -2.5, -2.0),
        (48, 0.000,  0.0,  0.0,  0.0),
    ]
    for frame, hip_z, spine_rx, head_ry, arm_extra in idle_frames:
        reset_pose()
        set_bone_world_offset(pb["Hips"], 0.0, 0.0, hip_z)
        set_bone_world_euler(pb["Spine"], rx_deg=spine_rx)
        set_bone_world_euler(pb["Head"], rx_deg=-spine_rx * 0.5, ry_deg=head_ry)

        # Lower arms (+Y for Arm_L, -Y for Arm_R) & angle forward toward -Y (-Z for L, +Z for R)
        set_bone_world_euler(pb["Arm_L"], ry_deg=54.0 + arm_extra, rz_deg=-26.0)
        set_bone_world_euler(pb["Forearm_L"], ry_deg=8.0, rz_deg=-22.0)
        set_bone_world_euler(pb["Arm_R"], ry_deg=-54.0 - arm_extra, rz_deg=26.0)
        set_bone_world_euler(pb["Forearm_R"], ry_deg=-8.0, rz_deg=22.0)

        key_pose_bones(arm_obj, frame, all_bones)

    push_action_to_nla(idle_act)

    # ---- 2. WALK (24 frames @ 24fps = 1.0s brisk chibi walk) ----
    walk_act = bpy.data.actions.new("Walk")
    arm_obj.animation_data.action = walk_act

    steps = 12
    total_frames = 24
    for i in range(steps + 1):
        frame = int(round(i * (total_frames / steps)))
        phase = (i / steps) * math.tau  # 0 .. 2*pi
        s = math.sin(phase)
        c = math.cos(phase)

        reset_pose()

        # Cheerful bounce twice per cycle + cute chibi waddle
        hip_z = abs(s) * 0.024
        waddle_ry = s * 5.5
        twist_rz = s * 6.5
        set_bone_world_offset(pb["Hips"], 0.0, 0.0, hip_z)
        set_bone_world_euler(pb["Hips"], ry_deg=waddle_ry, rz_deg=-twist_rz * 0.5)
        set_bone_world_euler(pb["Spine"], rx_deg=5.0 + abs(c) * 2.5, ry_deg=-waddle_ry * 0.4, rz_deg=twist_rz)
        set_bone_world_euler(pb["Head"], rx_deg=-3.0 + abs(s) * 3.0, ry_deg=-waddle_ry * 0.7, rz_deg=-twist_rz * 0.5)

        # Arms lowered & cradling forward with lively alternating swing
        set_bone_world_euler(pb["Arm_L"], ry_deg=52.0, rz_deg=-26.0 - s * 12.0)
        set_bone_world_euler(pb["Forearm_L"], ry_deg=6.0, rz_deg=-22.0)
        set_bone_world_euler(pb["Arm_R"], ry_deg=-52.0, rz_deg=26.0 - s * 12.0)
        set_bone_world_euler(pb["Forearm_R"], ry_deg=-6.0, rz_deg=22.0)

        # Alternating chibi legs (-rx swings forward toward -Y, +rx swings backward)
        leg_l_rx = -s * 34.0
        leg_r_rx = s * 34.0
        set_bone_world_euler(pb["Leg_L"], rx_deg=leg_l_rx)
        set_bone_world_euler(pb["Foot_L"], rx_deg=max(0.0, s) * 18.0)
        set_bone_world_euler(pb["Leg_R"], rx_deg=leg_r_rx)
        set_bone_world_euler(pb["Foot_R"], rx_deg=max(0.0, -s) * 18.0)

        key_pose_bones(arm_obj, frame, all_bones)

    push_action_to_nla(walk_act)

    # Set default rest/preview pose to Idle frame 0
    bpy.ops.object.mode_set(mode="OBJECT")


def main():
    src = ensure_source()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError("Nenhuma malha encontrada em elf.glb")
    mesh_obj = meshes[0]

    # Clear parent & apply transforms cleanly so mesh is in world space
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    if mesh_obj.parent:
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    arm_obj = build_armature()
    bind_mesh_to_armature(mesh_obj, arm_obj)
    create_animations(arm_obj)

    bpy.ops.export_scene.gltf(
        filepath=ELF_OUT,
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=82,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=True,
        export_animation_mode="NLA_TRACKS",
        export_yup=True,
    )
    print(f"[ok] Exportado {ELF_OUT} ({os.path.getsize(ELF_OUT) / 1e6:.2f} MB)")


if __name__ == "__main__":
    main()
