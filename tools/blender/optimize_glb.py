"""
Optimiza un GLB del equipo para el navegador: reduce texturas grandes y las guarda en WebP.

  blender -b --factory-startup --python tools/blender/optimize_glb.py -- <entrada.glb> <salida.glb> [lado_max=512]

Conserva mallas, materiales, armadura y animaciones. Solo cambia el tamaño y el formato de las imágenes.
"""
import sys
import bpy

argv = sys.argv[sys.argv.index("--") + 1:]
src, dst = argv[0], argv[1]
max_side = int(argv[2]) if len(argv) > 2 else 512

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

for img in bpy.data.images:
    w, h = img.size
    if max(w, h) > max_side:
        k = max_side / max(w, h)
        img.scale(max(1, int(w * k)), max(1, int(h * k)))
        print(f"[optimize] {img.name}: {w}x{h} -> {img.size[0]}x{img.size[1]}")
    img.pack()

bpy.ops.export_scene.gltf(
    filepath=dst,
    export_format="GLB",
    export_image_format="WEBP",
    export_animations=True,
    export_apply=False,
)
print("[optimize] listo:", dst)
