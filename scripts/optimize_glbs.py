"""
Otimizador em lote de modelos .glb do Tripo 3D para o Oficina do Noel (Three.js).

Uso:
  flatpak run org.blender.Blender --background --python scripts/optimize_glbs.py
  flatpak run org.blender.Blender --background --python scripts/optimize_glbs.py -- --force
  flatpak run org.blender.Blender --background --python scripts/optimize_glbs.py -- --only elf.glb pine_tree.glb

Fluxo automático:
  1. Se você baixar um novo .glb pesado (> 5 MB) direto em assets/models/, o script
     move o original automaticamente para assets/models_raw/ (backup).
  2. Para cada arquivo em assets/models_raw/, gera a versão otimizada em assets/models/:
     - Decimate (reduz de ~5M triângulos para 8k–20k triângulos mantendo UVs e rig)
     - Redimensiona texturas (1024px para estações/personagens, 512px para brinquedos)
     - Exporta em .glb com texturas WebP (compatível com Three.js GLTFLoader)
  3. Pula arquivos já otimizados (use --force para reprocessar tudo).
"""

import os
import sys
import shutil
import time
import bpy
import bmesh

# Parse args after '--'
argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
FORCE = "--force" in argv
ONLY = set()
if "--only" in argv:
    idx = argv.index("--only")
    for a in argv[idx + 1 :]:
        if a.startswith("--"):
            break
        ONLY.add(a)

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(SCRIPT_DIR)
MODELS_DIR = os.path.join(PROJECT_DIR, "assets", "models")
RAW_DIR = os.path.join(PROJECT_DIR, "assets", "models_raw")

RAW_SIZE_THRESHOLD_BYTES = 2 * 1024 * 1024  # 2 MB

TOY_NAMES = {
    "car", "bear", "horse", "train", "robot",
    "doll", "drum", "music_box", "nutcracker", "jack_in_box",
}

def get_budget(stem: str):
    """Returns (target_tris, max_tex_size) for a model stem."""
    if stem == "pine_tree":
        return 10_000, 1024
    if stem in TOY_NAMES:
        return 8_000, 512
    if stem in {"delivery_house", "sleigh"}:
        return 22_000, 1024
    return 18_000, 1024


def ingest_new_raws():
    """Move any newly dropped heavy .glb files from assets/models/ into assets/models_raw/."""
    os.makedirs(MODELS_DIR, exist_ok=True)
    os.makedirs(RAW_DIR, exist_ok=True)

    for fname in sorted(os.listdir(MODELS_DIR)):
        if not fname.endswith(".glb"):
            continue
        # Auto-fix accidental double extension like pine_tree.glb.glb
        src = os.path.join(MODELS_DIR, fname)
        clean_name = fname[:-4] if fname.endswith(".glb.glb") else fname
        if clean_name != fname:
            fixed = os.path.join(MODELS_DIR, clean_name)
            shutil.move(src, fixed)
            src = fixed
            fname = clean_name
            print(f"[fix] Renomeado para {fname}")

        size = os.path.getsize(src)
        if size > RAW_SIZE_THRESHOLD_BYTES:
            dst = os.path.join(RAW_DIR, fname)
            print(f"[backup] Movendo original pesado ({size / 1e6:.1f} MB) -> assets/models_raw/{fname}")
            shutil.move(src, dst)


def optimize_one(raw_path: str, out_path: str):
    fname = os.path.basename(raw_path)
    stem = os.path.splitext(fname)[0]
    target_tris, max_tex = get_budget(stem)
    t0 = time.time()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=raw_path)

    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    total_before = sum(len(o.data.polygons) for o in meshes)

    if total_before > 0:
        for obj in meshes:
            poly_count = len(obj.data.polygons)
            if poly_count == 0:
                continue
            # Proportional share of target_tris if multiple meshes exist
            mesh_target = max(500, int(target_tris * (poly_count / total_before)))
            if poly_count > mesh_target:
                ratio = mesh_target / poly_count
                bpy.context.view_layer.objects.active = obj
                mod = obj.modifiers.new(name="AutoDecimate", type="DECIMATE")
                mod.decimate_type = "COLLAPSE"
                mod.ratio = ratio
                mod.use_collapse_triangulate = True
                bpy.ops.object.modifier_apply(modifier=mod.name)

                # If unmerged/split vertices prevented decimate from reaching target,
                # weld coincident vertices and decimate a second time.
                remaining = len(obj.data.polygons)
                if remaining > mesh_target * 1.5:
                    bm = bmesh.new()
                    bm.from_mesh(obj.data)
                    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
                    bm.to_mesh(obj.data)
                    bm.free()
                    obj.data.update()

                    remaining = len(obj.data.polygons)
                    if remaining > mesh_target:
                        mod2 = obj.modifiers.new(name="AutoDecimate2", type="DECIMATE")
                        mod2.decimate_type = "COLLAPSE"
                        mod2.ratio = mesh_target / remaining
                        mod2.use_collapse_triangulate = True
                        bpy.ops.object.modifier_apply(modifier=mod2.name)

    total_after = sum(len(o.data.polygons) for o in meshes)

    # Downscale oversized packed textures
    resized_imgs = 0
    for img in bpy.data.images:
        w, h = img.size[0], img.size[1]
        if w == 0 or h == 0:
            continue
        longest = max(w, h)
        if longest > max_tex:
            scale = max_tex / longest
            new_w = max(64, int(round(w * scale)))
            new_h = max(64, int(round(h * scale)))
            img.scale(new_w, new_h)
            img.pack()
            resized_imgs += 1

    # Export optimized GLB (WebP textures, no Draco so standard GLTFLoader works out of the box)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=82,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_animations=True,
        export_yup=True,
    )

    before_mb = os.path.getsize(raw_path) / 1e6
    after_mb = os.path.getsize(out_path) / 1e6
    dt = time.time() - t0
    print(
        f"[ok] {fname}: {before_mb:.1f} MB -> {after_mb:.2f} MB | "
        f"faces: {total_before:,} -> {total_after:,} | "
        f"imgs resized: {resized_imgs} (max {max_tex}px) | {dt:.1f}s"
    )


def main():
    ingest_new_raws()

    raw_files = sorted(f for f in os.listdir(RAW_DIR) if f.endswith(".glb"))
    if ONLY:
        raw_files = [f for f in raw_files if f in ONLY or os.path.splitext(f)[0] in ONLY]

    if not raw_files:
        print("Nenhum arquivo .glb encontrado em assets/models_raw/.")
        return

    print(f"=== Otimizando {len(raw_files)} modelo(s) ===")
    for fname in raw_files:
        raw_path = os.path.join(RAW_DIR, fname)
        out_path = os.path.join(MODELS_DIR, fname)

        if (
            not FORCE
            and os.path.exists(out_path)
            and os.path.getsize(out_path) <= RAW_SIZE_THRESHOLD_BYTES
            and os.path.getmtime(out_path) >= os.path.getmtime(raw_path)
        ):
            print(f"[skip] {fname} já otimizado ({os.path.getsize(out_path) / 1e6:.2f} MB)")
            continue

        optimize_one(raw_path, out_path)

    print("=== Concluído! ===")


if __name__ == "__main__":
    main()
