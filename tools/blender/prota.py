"""
Prota (el gatito azul del equipo): FBX del equipo -> public/models/characters/prota.glb

    blender -b --factory-startup --python tools/blender/prota.py -- "<PROTA.fbx>" public/models/characters

Qué hace:
  - Quita el casco de vidrio (Roundcube.014, material VITRIO).
  - Junta el cuerpo con la colita (Roundcube.004 + Roundcube.010) en una pieza "body".
  - Deja la cabeza ("head") aparte, con su origen en el cuello: en el juego se atrasa un poquito
    en cada salto (squash & stretch), así el salto se siente elástico sin necesitar esqueleto.
  - Escala a metros: 1.45 m de alto, parado en el origen y mirando a +Z (frente del glTF).
  - La textura (1920x1080) baja a 1024x576 JPEG: se ve igual con el filtro pixel art y pesa mucho menos.
El salto se anima en el juego (src/world/Prota.js), no aquí: el FBX no trae huesos ni animaciones.
"""
import bpy, sys, os
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = argv[0], argv[1]
HEIGHT = 1.45

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=SRC)

# 1. Fuera el casco.
for o in list(bpy.data.objects):
    if o.type == 'MESH' and any(m and m.name.startswith('VITRIO') for m in o.data.materials):
        bpy.data.objects.remove(o, do_unlink=True)

def apply_all(o):
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

meshes = [o for o in bpy.data.objects if o.type == 'MESH']
for o in meshes:
    apply_all(o)

head = bpy.data.objects['toro_head']
body_parts = [o for o in meshes if o is not head]

# 2. Cuerpo + colita en una sola pieza.
bpy.ops.object.select_all(action='DESELECT')
for o in body_parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = body_parts[0]
bpy.ops.object.join()
body = bpy.context.view_layer.objects.active
body.name = 'body'
head.name = 'head'

# 3. Escala a metros y pies en el suelo.
def bounds(objs):
    lo = Vector((1e9, 1e9, 1e9)); hi = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    return lo, hi

lo, hi = bounds([body, head])
s = HEIGHT / (hi.z - lo.z)
cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
for o in (body, head):
    o.data.transform(__import__('mathutils').Matrix.Translation((-cx, -cy, -lo.z)))
    o.data.transform(__import__('mathutils').Matrix.Scale(s, 4))
    o.data.update()

# 4. Origen de la cabeza en el cuello (abajo al centro), para que "rebote" desde ahí.
hlo, hhi = bounds([head])
neck = Vector(((hlo.x + hhi.x) / 2, (hlo.y + hhi.y) / 2, hlo.z))
head.data.transform(__import__('mathutils').Matrix.Translation(-neck))
head.location = neck
head.parent = body

# 5. Material opaco: el FBX conecta el canal alfa de la textura y un "Normal Map" vacío. Con alfa, el
#    gatito se dibuja como transparente y sus caras salen en desorden (manchas oscuras). No lo necesita.
for m in bpy.data.materials:
    if not m.node_tree:
        continue
    nodes, links = m.node_tree.nodes, m.node_tree.links
    for l in list(links):
        if l.to_socket.name in ('Alpha', 'Normal'):
            links.remove(l)
    for n in list(nodes):
        if n.type == 'NORMAL_MAP' or (n.type == 'TEX_IMAGE' and not n.outputs['Color'].is_linked):
            nodes.remove(n)
    bsdf = next((n for n in nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf:
        bsdf.inputs['Alpha'].default_value = 1.0
        bsdf.inputs['Roughness'].default_value = 0.75
    if hasattr(m, 'surface_render_method'):
        m.surface_render_method = 'DITHERED'
    if hasattr(m, 'blend_method'):
        m.blend_method = 'OPAQUE'

# 6. Textura más ligera.
for img in bpy.data.images:
    if img.size[0] > 1024:
        img.scale(1024, int(img.size[1] * 1024 / img.size[0]))

os.makedirs(OUT, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT, 'prota.glb'),
    export_format='GLB',
    use_selection=True,
    export_image_format='JPEG',
    export_jpeg_quality=86,
    export_apply=True,
    export_animations=False,
)
print('[prota] listo', round(HEIGHT, 2), 'm, cuello en', tuple(round(v, 3) for v in neck))
