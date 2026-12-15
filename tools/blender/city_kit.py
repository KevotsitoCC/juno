"""
JUNO — Kit de la ciudad (Etapa 14): edificios de Tijuana, nubes, gaviotas y adornos de la fachada.

Dirección de arte (inspiración: el pixel art 3D de Lia's Rolling Club, pero con luz de día):
  - Nada de cajas solas: cada edificio se arma por pisos con cornisas, ventanas con marco y repisa,
    protecciones de herrería, tinacos, castillos con varilla, antenas y letreros pintados a mano.
  - Todo un poco "chueco" a propósito (tinacos ladeados, letreros torcidos, varillas dobladas): así se ve
    hecho a mano y no generado.
  - Texturas pintadas a 60 px y ampliadas ×4 sin suavizar (pixel art marcado), con tramado de 2 tonos,
    manchas y grietas. Paleta de colonia tijuanense: rosa, menta, amarillo, lila, durazno, azul cielo.
  - Nubes y gaviotas con color por cara (3 tonos: luz, sombra lila, sombra profunda), estilo cel.

Genera public/models/world/city_kit.glb con objetos por nombre:
  bldg_0 … bldg_5      edificios del fondo (base en y=0, frente a +Z)
  cloud_0 … cloud_2    nubes (color por vértice)
  gull                 gaviota: cuerpo + gull_wing_L/R (pivote en el hombro) + gull_tip_L/R (pivote en el codo)
  roof_tinaco, roof_rebar, roof_dish, wall_ac, gas_tank, store_parapet, store_mural, store_meter
                       piezas sueltas para vestir la tienda y los locales vecinos

Uso:
  blender -b --factory-startup --python tools/blender/city_kit.py -- public/models/world [carpeta_renders]

Convención: 1 unidad = 1 m, coordenadas de Three.js (Y arriba, +Z al frente).
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
import os as _os
import sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from zfight import separate_coplanar  # noqa: E402

# --------------------------------------------------------------------------- Atlas

COLS, ROWS = 4, 7
TILE = 256
GUTTER = 8
INNER = TILE - 2 * GUTTER  # 240
LOW = 60                   # resolución "de arte"; se amplía ×4
ATLAS_W, ATLAS_H = COLS * TILE, ROWS * TILE


def hexc(h):
    return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], np.float32) / 255.0


def up(img):
    """60×60 → 240×240 sin suavizar (pixel art)."""
    return np.kron(img, np.ones((4, 4, 1), np.float32))


def checker():
    y, x = np.mgrid[0:LOW, 0:LOW]
    return ((x + y) % 2 == 0)


def wall_paint(base, seed, cracks=2):
    """Pintura de pared: 2 tonos con tramado, manchas de humedad, grietas y motas claras."""
    rng = np.random.default_rng(seed)
    b = hexc(base)
    img = np.tile(b, (LOW, LOW, 1))
    n = rng.random((LOW // 6 + 1, LOW // 6 + 1))
    n = np.kron(n, np.ones((6, 6)))[:LOW, :LOW]
    dark = b * np.array([0.9, 0.88, 0.95])  # la sombra tira a lila
    m = (n > 0.62) & checker()
    img[m] = dark
    img[n > 0.82] = dark
    # Manchas de humedad (escurren hacia abajo)
    for _ in range(3):
        x, y = rng.integers(0, LOW, 2)
        for k in range(rng.integers(4, 12)):
            for dx in range(rng.integers(1, 3)):
                img[(y + k) % LOW, (x + dx) % LOW] = b * 0.8
    # Grietas en zigzag
    for _ in range(cracks):
        x, y = rng.integers(0, LOW, 2)
        for k in range(rng.integers(5, 11)):
            img[(y + k) % LOW, x % LOW] = b * 0.55
            x += rng.integers(-1, 2)
    # Motas de luz
    for _ in range(25):
        x, y = rng.integers(0, LOW, 2)
        img[y, x] = np.minimum(b * 1.12, 1)
    return up(img)


def block_wall():
    """Tabicón sin enjarrar (pisos sin terminar): bloques con junta lila."""
    rng = np.random.default_rng(6)
    img = np.tile(hexc(0xb7aebf), (LOW, LOW, 1))
    for r in range(0, LOW, 5):
        img[r] = hexc(0x8d8299)
        off = 0 if (r // 5) % 2 == 0 else 6
        for c in range(off, LOW, 12):
            img[r:r + 5, c] = hexc(0x8d8299)
        for c in range(0, LOW):
            if rng.random() < 0.12:
                img[r + 1 + rng.integers(0, 3), c] = hexc(0xc9c1d1)
    return up(img)


def trim_cream():
    rng = np.random.default_rng(7)
    b = hexc(0xf3ead8)
    img = np.tile(b, (LOW, LOW, 1))
    img[(rng.random((LOW, LOW)) > 0.8) & checker()] = b * 0.92
    return up(img)


def rust():
    rng = np.random.default_rng(8)
    img = np.tile(hexc(0x7a4232), (LOW, LOW, 1))
    m = rng.random((LOW, LOW))
    img[m > 0.6] = hexc(0x5a2e24)
    img[m > 0.92] = hexc(0xb0643e)
    return up(img)


def tinaco():
    """Plástico negro con costillas horizontales (tinaco de azotea)."""
    img = np.tile(hexc(0x2b2735), (LOW, LOW, 1))
    for r in range(4, LOW, 8):
        img[r] = hexc(0x46405a)
        img[r + 1] = hexc(0x1d1a26)
    img[:, ::13] = img[:, ::13] * 1.15
    return up(img)


GLYPHS = {
    'A': ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    'B': ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    'C': ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
    'D': ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
    'E': ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    'G': ["01111", "10000", "10000", "10011", "10001", "10001", "01111"],
    'H': ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    'Y': ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    'I': ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
    'L': ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    'M': ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    'N': ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    'O': ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    'R': ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    'S': ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    'T': ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    '$': ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
    ' ': ["00000"] * 7,
}


def text(img, s, x, y, sy, color, shadow=None):
    for ch in s:
        for r, row in enumerate(GLYPHS[ch]):
            for c, bit in enumerate(row):
                if bit == '1':
                    if shadow is not None:
                        img[y + (r + 1) * sy:y + (r + 2) * sy, x + c + 1] = shadow
                    img[y + r * sy:y + (r + 1) * sy, x + c] = color
        x += 6


def sign(label, bg, fg, sy=3):
    """Letrero pintado a mano: fondo, marco irregular, letras con sombra."""
    rng = np.random.default_rng(len(label) * 13)
    img = np.tile(hexc(bg), (LOW, LOW, 1))
    edge = hexc(bg) * 0.6
    img[:2] = edge
    img[-2:] = edge
    img[:, :2] = edge
    img[:, -2:] = edge
    w = len(label) * 6 - 1
    h = 7 * sy
    text(img, label, (LOW - w) // 2, (LOW - h) // 2, sy, hexc(fg), shadow=hexc(bg) * 0.55)
    # pintura descarapelada
    for _ in range(30):
        x, y = rng.integers(2, LOW - 2, 2)
        img[y, x] = hexc(bg) * 1.1 if rng.random() < 0.5 else hexc(0xe8e0d0)
    return up(np.clip(img, 0, 1))


def shutter():
    img = np.tile(hexc(0xa9a7b8), (LOW, LOW, 1))
    for r in range(0, LOW, 3):
        img[r] = hexc(0x7e7b92)
        img[r + 1] = hexc(0xc6c4d2)
    rng = np.random.default_rng(9)
    for _ in range(4):  # grafiti chiquito
        x, y = rng.integers(5, 50, 2)
        img[y:y + 2, x:x + rng.integers(4, 10)] = hexc([0xe2558a, 0x55c2e2, 0xf2c94c, 0x9b6bd8][rng.integers(0, 4)])
    return up(img)


def dark_metal():
    img = np.tile(hexc(0x3b3550), (LOW, LOW, 1))
    img[::4] = hexc(0x4d4666)
    return up(img)


def zigzag_band():
    """Zoclo pintado con zigzag (como las bardas pintadas a mano de las tienditas)."""
    img = np.tile(hexc(0x3a6ea5), (LOW, LOW, 1))
    for x in range(LOW):
        y = 24 + abs((x % 12) - 6) * 2
        img[y:y + 3, x] = hexc(0xf6cf5a)
        img[y + 3:y + 4, x] = hexc(0x23476f)
    img[:3] = hexc(0xf3ead8)
    img[-3:] = hexc(0x23476f)
    return up(img)


def mural():
    """Barda pintada: ABARROTES sobre franjas de color."""
    img = np.tile(hexc(0xfff3dc), (LOW, LOW, 1))
    bands = [0xe2558a, 0xf2a03d, 0xf6cf5a, 0x4fb3a5, 0x3a6ea5]
    for i, c in enumerate(bands):
        img[LOW - 10 + i * 2:LOW - 8 + i * 2] = hexc(c)
        img[i * 2:i * 2 + 2] = hexc(bands[-1 - i])
    text(img, 'ABARROTES', (LOW - 53) // 2, 16, 4, hexc(0xc0392b), shadow=hexc(0x6b1f1a))
    return up(img)


def white_plastic():
    rng = np.random.default_rng(11)
    b = hexc(0xeeeaf2)
    img = np.tile(b, (LOW, LOW, 1))
    img[(rng.random((LOW, LOW)) > 0.75) & checker()] = b * 0.9
    img[LOW - 6:] = b * 0.82  # mugre abajo
    return up(img)


def roof_concrete():
    rng = np.random.default_rng(12)
    b = hexc(0xcfc6cf)
    img = np.tile(b, (LOW, LOW, 1))
    m = rng.random((LOW, LOW))
    img[(m > 0.6) & checker()] = b * 0.9
    img[m > 0.95] = b * 0.75
    return up(img)


def canvas(base, seed):
    """Lona de toldo: tejido en tramado y una sombra en la orilla."""
    rng = np.random.default_rng(seed)
    b = hexc(base)
    img = np.tile(b, (LOW, LOW, 1))
    img[::2, ::2] = b * 0.93
    img[rng.random((LOW, LOW)) > 0.93] = b * 0.85
    return up(img)


def poster(lines, bg, fg, accent):
    """Cartel de papel pegado en el vidrio (como los de las tienditas): texto, cinta y esquina doblada."""
    img = np.tile(hexc(bg), (LOW, LOW, 1))
    img[:4] = hexc(accent)
    img[-4:] = hexc(accent)
    y = 12
    for ln in lines:
        text(img, ln, (LOW - (len(ln) * 6 - 1)) // 2, y, 2, hexc(fg), shadow=hexc(bg) * 0.7)
        y += 18
    img[0:5, 22:38] = hexc(0xf1ead2)                     # cinta
    for k in range(6):                                    # esquina doblada
        img[LOW - 1 - k, LOW - 6 + k:] = hexc(bg) * 0.75
    return up(img)


# (pintor, metros por repetición o None = la cara usa el cuadro completo)
TILES = [
    (lambda: wall_paint(0xf2a0bb, 1), 2.0),   # 0 rosa
    (lambda: wall_paint(0x8fdcbf, 2), 2.0),   # 1 menta
    (lambda: wall_paint(0xf6d36a, 3), 2.0),   # 2 amarillo
    (lambda: wall_paint(0xbfa6ec, 4), 2.0),   # 3 lila
    (lambda: wall_paint(0xf7b08a, 5), 2.0),   # 4 durazno
    (lambda: wall_paint(0x8cc0ee, 6), 2.0),   # 5 azul cielo
    (block_wall, 1.5),                        # 6 tabicón
    (trim_cream, None),                        # 7 marcos / cornisas
    (rust, None),                              # 8 varilla
    (tinaco, 1.2),                            # 9 tinaco
    (lambda: sign('DENTISTA', 0x2f7fc1, 0xffffff), None),  # 10
    (lambda: sign('CAMBIO $', 0x2e9b5e, 0xfff27a), None),  # 11
    (lambda: sign('TACOS', 0xd8433a, 0xfff3dc, 4), None),  # 12
    (lambda: sign('LLANTERA', 0xf2c230, 0x2b2735), None),  # 13
    (shutter, 2.0),                           # 14 cortina metálica
    (dark_metal, None),                        # 15 herrería
    (zigzag_band, 2.0),                       # 16 zoclo pintado
    (mural, None),                            # 17 barda ABARROTES
    (white_plastic, None),                     # 18 plástico blanco (minisplit, antena)
    (roof_concrete, 4.0),                     # 19 azotea
    (lambda: canvas(0xe0453b, 1), None),      # 20 lona roja
    (lambda: canvas(0xfff1d8, 2), None),      # 21 lona crema
    (lambda: poster(['HAY', 'HIELO'], 0xffffff, 0x2f6fc1, 0x5cc8f0), None),    # 22
    (lambda: poster(['RECARGAS'], 0xffe14d, 0xd8302a, 0xd8302a), None),        # 23
    (zigzag_band, None),                      # 24 zigzag completo por cara (zoclo de la tienda)
]
PAINTS = [0, 1, 2, 3, 4, 5]


def build_atlas():
    atlas = np.zeros((ATLAS_H, ATLAS_W, 3), np.float32)
    for i, (painter, _) in enumerate(TILES):
        inner = painter().astype(np.float32)
        tile = np.pad(inner, ((GUTTER, GUTTER), (GUTTER, GUTTER), (0, 0)), mode='wrap')
        r, c = divmod(i, COLS)
        atlas[r * TILE:(r + 1) * TILE, c * TILE:(c + 1) * TILE] = tile
    img = bpy.data.images.new('city_kit', ATLAS_W, ATLAS_H, alpha=False)
    rgba = np.ones((ATLAS_H, ATLAS_W, 4), np.float32)
    rgba[..., :3] = np.flipud(atlas)
    img.pixels.foreach_set(rgba.ravel())
    return img


def tile_uv(tile, u, v):
    r, c = divmod(tile, COLS)
    px = c * TILE + GUTTER + u * INNER
    py = r * TILE + GUTTER + (1 - v) * INNER
    return px / ATLAS_W, 1 - py / ATLAS_H


# ------------------------------------------------------------------ Geometría con atlas

FACES = {
    '+z': ((0, 0, 1), (1, 0, 0), (0, 1, 0)),
    '-z': ((0, 0, -1), (-1, 0, 0), (0, 1, 0)),
    '+x': ((1, 0, 0), (0, 0, -1), (0, 1, 0)),
    '-x': ((-1, 0, 0), (0, 0, 1), (0, 1, 0)),
    '+y': ((0, 1, 0), (1, 0, 0), (0, 0, -1)),
    '-y': ((0, -1, 0), (1, 0, 0), (0, 0, 1)),
}


def splits(a, b, step):
    if step is None:
        return [(a, b)]
    pts = [a]
    k = math.floor(a / step + 1e-6) + 1
    while k * step < b - 1e-6:
        pts.append(k * step)
        k += 1
    pts.append(b)
    return list(zip(pts[:-1], pts[1:]))


def rot_matrix(rx=0.0, ry=0.0, rz=0.0):
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    mx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    my = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    mz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return my @ mx @ mz


class Piece:
    """Cajas y cilindros con UV del atlas; mat 0 = atlas, 1 = vidrio (brilla de noche)."""

    def __init__(self, name):
        self.name = name
        self.verts, self.faces, self.uvs, self.mats = [], [], [], []
        self.groups, self._gid = [], 0  # caja a la que pertenece cada cara (anti z-fighting)

    def box(self, w, h, d, x=0, y=0, z=0, tile=7, faces=None, rot=(0, 0, 0), mat=0, skip=('-y',), pivot=None):
        self._gid += 1
        faces = faces or {}
        half = np.array([w / 2, h / 2, d / 2])
        center = np.array([x, y + h / 2, z], float)
        R = rot_matrix(*rot)
        pv = center if pivot is None else np.array(pivot, float)
        for key, (n, uax, vax) in FACES.items():
            if key in skip:
                continue
            t = faces.get(key, tile)
            n, uax, vax = np.array(n), np.array(uax), np.array(vax)
            du = abs(np.dot(np.abs(uax), half)) * 2
            dv = abs(np.dot(np.abs(vax), half)) * 2
            step = TILES[t][1]
            u0 = -du / 2 + np.dot(center, uax)
            v0 = -dv / 2 + np.dot(center, vax)
            for (a, b) in splits(u0, u0 + du, step):
                for (c, e) in splits(v0, v0 + dv, step):
                    quad, uv = [], []
                    for (uu, vv) in ((a, c), (b, c), (b, e), (a, e)):
                        local = n * np.dot(np.abs(n), half) + uax * (uu - np.dot(center, uax)) + vax * (vv - np.dot(center, vax))
                        p = pv + R @ (center + local - pv)
                        quad.append(p)
                        fu = (uu - u0) / du if step is None else uu / step - math.floor(a / step + 1e-6)
                        fv = (vv - v0) / dv if step is None else vv / step - math.floor(c / step + 1e-6)
                        uv.append(tile_uv(t, min(max(fu, 0), 1), min(max(fv, 0), 1)))
                    self._add(quad, uv, mat)

    def cyl(self, r_top, r_bot, h, seg=8, x=0, y=0, z=0, tile=9, cap_tile=None, tilt=(0, 0)):
        self._gid += 1
        R = rot_matrix(tilt[0], 0, tilt[1])
        base = np.array([x, y, z], float)
        tf = lambda p: base + R @ np.array(p, float)
        step = TILES[tile][1] or 1.0
        side = 2 * math.pi * r_bot / seg
        for i in range(seg):
            a0, a1 = 2 * math.pi * i / seg, 2 * math.pi * (i + 1) / seg
            pts = [(math.sin(a0) * r_bot, 0, math.cos(a0) * r_bot), (math.sin(a1) * r_bot, 0, math.cos(a1) * r_bot),
                   (math.sin(a1) * r_top, h, math.cos(a1) * r_top), (math.sin(a0) * r_top, h, math.cos(a0) * r_top)]
            u0 = (i * side / step) % 1
            u1 = min(1, u0 + side / step)
            v1 = min(1, h / step)
            self._add([tf(p) for p in pts], [tile_uv(tile, u0, 0), tile_uv(tile, u1, 0), tile_uv(tile, u1, v1), tile_uv(tile, u0, v1)])
        if r_top > 0:
            t = tile if cap_tile is None else cap_tile
            for i in range(seg):
                a0, a1 = 2 * math.pi * i / seg, 2 * math.pi * (i + 1) / seg
                c, p0, p1 = (0, h, 0), (math.sin(a0) * r_top, h, math.cos(a0) * r_top), (math.sin(a1) * r_top, h, math.cos(a1) * r_top)
                uvf = lambda q: tile_uv(t, 0.5 + q[0] / (2 * r_top) * 0.9, 0.5 - q[2] / (2 * r_top) * 0.9)
                self._add([tf(c), tf(p0), tf(p1)], [uvf(c), uvf(p0), uvf(p1)])

    def _add(self, pts, uvs, mat=0):
        base = len(self.verts)
        self.verts.extend([np.array(p, float) for p in pts])
        self.uvs.extend(uvs)
        self.faces.append(tuple(range(base, base + len(pts))))
        self.groups.append(self._gid)
        self.mats.append(mat)

    def build(self, materials):
        self.verts = separate_coplanar(self.verts, self.faces, self.groups, name=self.name)
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata([(p[0], -p[2], p[1]) for p in self.verts], [], self.faces)
        uvl = mesh.uv_layers.new(name='UVMap')
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                uvl.data[li].uv = self.uvs[mesh.loops[li].vertex_index]
            poly.material_index = self.mats[poly.index]
        for m in materials:
            mesh.materials.append(m)
        mesh.validate()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj


# ------------------------------------------------------------------ Piezas modulares

# Caras que no se ven (ahorran vértices): detalles pegados a la fachada, varillas y el fondo de los edificios.
FRONT = ('-y', '-z')
ROD_V = ('-y', '+y', '-z')
ROD_H = ('-y', '-x', '+x', '-z')
BACK = ('-y', '-z')

def window(P, rng, x, y, zf, w=1.0, h=1.1, bars=False, ac=False, curtain=None):
    """Ventana en la cara +Z (zf = plano de la pared): marco, vidrio hundido, repisa, herrería, minisplit."""
    f = 0.08
    P.box(w + 2 * f, f, 0.14, x, y - f, zf + 0.03)                       # repisa (sobresale)
    P.box(w + 0.36, 0.05, 0.18, x, y - f - 0.05, zf + 0.05)             # alféizar
    P.box(w + 2 * f, f, 0.12, x, y + h, zf, skip=FRONT)                              # dintel
    P.box(f, h, 0.12, x - w / 2 - f / 2, y, zf, skip=FRONT)
    P.box(f, h, 0.12, x + w / 2 + f / 2, y, zf, skip=FRONT)
    P.box(w, h, 0.01, x, y, zf + 0.02, mat=1, skip=FRONT)              # vidrio (el marco sobresale: se ve hundido)
    P.box(0.04, h, 0.04, x + rng.uniform(-0.1, 0.1), y, zf + 0.04, skip=FRONT)  # parteluz
    if curtain is not None:                                              # cortina corrida a un lado
        cw = w * rng.uniform(0.25, 0.45)
        side = rng.choice([-1, 1])
        P.box(cw, h * 0.92, 0.01, x + side * (w / 2 - cw / 2), y + h * 0.04, zf + 0.035, tile=curtain, skip=FRONT)
    if bars:                                                             # protección de herrería
        n = max(3, int(w / 0.18))
        for i in range(n + 1):
            P.box(0.025, h, 0.025, x - w / 2 + i * w / n, y, zf + 0.09, tile=15, skip=ROD_V)
        for yy in (y + 0.05, y + h / 2, y + h - 0.05):
            P.box(w, 0.03, 0.03, x, yy, zf + 0.09, tile=15, skip=ROD_H)
        P.box(w * 0.5, 0.03, 0.03, x, y + h * 0.8, zf + 0.1, tile=15, rot=(0, 0, 0.6))  # rombo decorativo
    if ac:
        ax = x + rng.uniform(-0.2, 0.2)
        P.box(0.8, 0.28, 0.22, ax, y + h + 0.18, zf + 0.12, tile=18)
        P.box(0.7, 0.04, 0.05, ax, y + h + 0.2, zf + 0.24, tile=15)
        P.box(0.03, 0.9, 0.03, ax + 0.35, y + h - 0.7, zf + 0.04, tile=18)  # escurrimiento/tubo


def tinaco_on(P, rng, x, y, z, scale=1.0):
    """Tinaco negro sobre base de block, un poco ladeado."""
    P.box(1.1 * scale, 0.35, 1.1 * scale, x, y, z, tile=6)
    t = (rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05))
    P.cyl(0.42 * scale, 0.5 * scale, 1.05 * scale, 10, x, y + 0.35, z, tile=9, tilt=t)
    P.cyl(0.18 * scale, 0.36 * scale, 0.14 * scale, 10, x, y + 0.35 + 1.05 * scale, z, tile=9, tilt=t)


def rebar(P, rng, x, y, z, n=4, height=0.8):
    """Castillo sin terminar: columna de block con varillas dobladas saliendo."""
    P.box(0.3, 0.35, 0.3, x, y, z, tile=6)
    for i in range(n):
        ox, oz = (i % 2 - 0.5) * 0.16, (i // 2 - 0.5) * 0.16
        bend = rng.uniform(-0.35, 0.35)
        P.box(0.025, height, 0.025, x + ox, y + 0.35, z + oz, tile=8,
              rot=(rng.uniform(-0.12, 0.12), 0, bend * 0.4), pivot=(x + ox, y + 0.35, z + oz))
        # gancho doblado en la punta
        P.box(0.12, 0.025, 0.025, x + ox + 0.05 * np.sign(bend + 1e-3), y + 0.35 + height - 0.04, z + oz, tile=8,
              rot=(0, 0, bend), pivot=(x + ox, y + 0.35 + height, z + oz))


def dish(P, x, y, z, ry=0.5):
    P.box(0.05, 0.5, 0.05, x, y, z, tile=15)
    P.cyl(0.32, 0.06, 0.16, 8, x, y + 0.45, z + 0.06, tile=18, tilt=(1.0, ry * 0.3))
    P.box(0.03, 0.03, 0.3, x, y + 0.6, z + 0.2, tile=15, rot=(0.5, 0, 0))


def cornice(P, w, d, y, x=0, z=0, depth=0.12, tile=7):
    """Cornisa de dos escalones: rompe la silueta de caja."""
    P.box(w + depth * 2, 0.12, d + depth * 2, x, y, z, tile=tile)
    P.box(w + depth, 0.08, d + depth, x, y - 0.08, z, tile=tile)


def floor_band(P, w, d, y, x=0, z=0):
    P.box(w + 0.1, 0.12, d + 0.1, x, y, z, tile=7)


# ------------------------------------------------------------------ Edificios

def make_building(name, seed, w, d, floors, paint, top_paint, *, ground='shop', sign_tile=None,
                  balcony=None, setback=True, unfinished=False, dish_on=True, side_windows=True):
    rng = np.random.default_rng(seed)
    P = Piece(name)
    fh = 2.9
    gh = 3.3
    H = gh + (floors - 1) * fh
    zf = d / 2
    # Planta baja y pisos (cada piso es un volumen; el de arriba a veces se remete)
    P.box(w, gh, d, 0, 0, 0, tile=paint, skip=BACK)
    P.box(w + 0.08, 0.5, d + 0.08, 0, 0, 0, tile=16 if ground == 'shop' else 6)   # zoclo
    for f in range(1, floors):
        y = gh + (f - 1) * fh
        P.box(w, fh, d, 0, y, 0, tile=paint, skip=BACK)
        floor_band(P, w, d, y - 0.06)
    # Planta baja: local con cortina, puerta y letrero, o casa con portón
    if ground == 'shop':
        sw = w * 0.55
        P.box(sw, 2.3, 0.08, -w / 2 + sw / 2 + 0.4, 0.15, zf + 0.04, tile=14)
        P.box(sw + 0.2, 0.18, 0.25, -w / 2 + sw / 2 + 0.4, 2.45, zf + 0.12, tile=15)     # caja de la cortina
        P.box(0.9, 2.2, 0.08, w / 2 - 1.0, 0, zf + 0.04, tile=15)                       # puerta
        P.box(1.2, 0.08, 0.5, w / 2 - 1.0, 2.3, zf + 0.25, tile=7)                      # tejadillo
        if sign_tile is not None:
            sw2 = min(w - 0.6, 3.4)
            P.box(sw2, 0.85, 0.08, rng.uniform(-0.3, 0.3), 2.62, zf + 0.1, tile=7,
                  faces={'+z': sign_tile}, rot=(0, 0, rng.uniform(-0.03, 0.03)))
            for sx in (-sw2 / 2 + 0.2, sw2 / 2 - 0.2):                                   # ménsulas
                P.box(0.05, 0.05, 0.2, sx, 3.0, zf + 0.04, tile=15)
    else:
        P.box(2.2, 2.3, 0.08, -w / 4, 0, zf + 0.04, tile=15)                              # portón
        for i in range(8):
            P.box(0.03, 2.2, 0.03, -w / 4 - 1.0 + i * 0.28, 0.05, zf + 0.08, tile=15, skip=ROD_V)
        window(P, rng, w / 4, 0.95, zf, 1.2, 1.1, bars=True, curtain=rng.choice(PAINTS))
    # Ventanas de los pisos
    for f in range(1, floors):
        y = gh + (f - 1) * fh + 0.85
        n = max(1, int(w / 2.4))
        for i in range(n):
            x = -w / 2 + (i + 0.5) * w / n
            window(P, rng, x, y, zf, rng.choice([0.9, 1.1, 1.3]), 1.15,
                   bars=rng.random() < 0.45, ac=rng.random() < 0.3,
                   curtain=rng.choice(PAINTS) if rng.random() < 0.6 else None)
        if side_windows:  # una ventana en el costado +X (se ve de lado)
            P.box(0.02, 1.0, 0.9, w / 2 + 0.04, y + 0.05, rng.uniform(-d / 4, d / 4), mat=1)
            P.box(0.1, 0.08, 1.1, w / 2 + 0.05, y - 0.03, 0, tile=7)
    # Balcón con barandal
    if balcony is not None and floors > 1:
        by = gh + (balcony - 1) * fh
        bw = w * 0.5
        bx = rng.uniform(-w / 4, w / 4)
        P.box(bw, 0.14, 0.8, bx, by - 0.06, zf + 0.4, tile=7)
        for i in range(int(bw / 0.2) + 1):
            P.box(0.03, 0.9, 0.03, bx - bw / 2 + i * 0.2, by + 0.08, zf + 0.78, tile=15, skip=ROD_V)
        P.box(bw, 0.05, 0.06, bx, by + 0.95, zf + 0.78, tile=15)
        P.box(0.7, 1.0, 0.3, bx + bw / 2 - 0.5, by + 0.08, zf + 0.6, tile=rng.choice(PAINTS))  # ropa tendida / maceta
    # Remate: cornisa, pretil, cuarto de azotea, castillos con varilla, tinaco, antena
    cornice(P, w, d, H)
    P.box(w, 0.4, 0.15, 0, H + 0.12, zf - 0.08, tile=paint)
    P.box(0.15, 0.4, d, -w / 2 + 0.08, H + 0.12, 0, tile=paint)
    P.box(0.15, 0.4, d, w / 2 - 0.08, H + 0.12, 0, tile=paint)
    P.box(w - 0.2, 0.02, d - 0.2, 0, H + 0.12, 0, tile=19)
    top = H + 0.12
    if setback:
        tw, td = w * rng.uniform(0.38, 0.5), d * 0.5
        tx = rng.uniform(-w / 2 + tw / 2 + 0.3, w / 2 - tw / 2 - 0.3)
        tz = -d / 4
        tile = 6 if unfinished else top_paint
        P.box(tw, 2.4, td, tx, top, tz, tile=tile)
        if unfinished:
            for cx in (tx - tw / 2, tx + tw / 2):
                rebar(P, rng, cx, top + 2.4, tz + td / 2 - 0.15)
        else:
            cornice(P, tw, td, top + 2.4, tx, tz, 0.08)
            window(P, rng, tx, top + 0.9, tz + td / 2, 0.8, 0.9, curtain=rng.choice(PAINTS))
        tinaco_on(P, rng, tx + rng.uniform(-tw / 4, tw / 4), top + 2.4 + (0.2 if not unfinished else 0), tz - td / 6,
                  rng.uniform(0.9, 1.1))
    else:
        tinaco_on(P, rng, rng.uniform(-w / 4, w / 4), top, -d / 4)
    if unfinished or rng.random() < 0.5:
        rebar(P, rng, w / 2 - 0.3, top, zf - 0.3, height=rng.uniform(0.6, 1.1))
    if dish_on:
        dish(P, -w / 2 + 0.6, top, zf - 0.8)
    # Letrero de azotea pintado (algunos)
    return P


def make_buildings():
    specs = [
        # name, seed, w, d, floors, paint, top, opts
        ('bldg_0', 21, 8.5, 7, 3, 0, 3, dict(ground='shop', sign_tile=10, balcony=2)),
        ('bldg_1', 22, 7.0, 7, 4, 5, 2, dict(ground='shop', sign_tile=11, unfinished=True)),
        ('bldg_2', 23, 6.5, 6, 2, 2, 1, dict(ground='house', balcony=2)),
        ('bldg_3', 24, 9.5, 8, 4, 3, 4, dict(ground='shop', sign_tile=12, balcony=3)),
        ('bldg_4', 25, 7.5, 7, 3, 1, 0, dict(ground='shop', sign_tile=13, unfinished=True)),
        ('bldg_5', 26, 7.0, 7, 2, 4, 5, dict(ground='house', setback=True)),
    ]
    return [make_building(n, s, w, d, f, p, t, **o) for (n, s, w, d, f, p, t, o) in specs]


# ------------------------------------------------------------------ Piezas para vestir la tienda

def awning(name, w, out, drop):
    """Toldo de lona a rayas con orilla de ondas. Base = borde de la pared (y=0, z=0); cae hacia +Z."""
    P = Piece(name)
    n = max(4, int(round(w / 0.34)))
    sw = w / n
    for i in range(n):
        x0 = -w / 2 + i * sw
        x1 = x0 + sw
        t = 20 if i % 2 == 0 else 21
        uv = [tile_uv(t, 0.1, 0.1), tile_uv(t, 0.9, 0.1), tile_uv(t, 0.9, 0.9), tile_uv(t, 0.1, 0.9)]
        # pendiente (arriba y abajo para que se vea de los dos lados)
        a, b = (x0, 0, 0), (x1, 0, 0)
        c, d = (x1, -drop, out), (x0, -drop, out)
        P._add([d, c, b, a], uv)
        P._add([a, b, c, d], uv)
        # onda de la orilla: medio hexágono colgando
        xm = (x0 + x1) / 2
        r = sw / 2
        pts = [(x0, -drop, out), (x1, -drop, out)] + [(xm + math.cos(k) * r, -drop - math.sin(k) * r * 0.9, out) for k in (0.3, 1.0, 1.57, 2.14, 2.84)][::-1]
        pts = [pts[0]] + pts[2:][::-1] + [pts[1]]
        P._add(pts[::-1], [tile_uv(t, 0.5, 0.5)] * len(pts))
        P._add(pts, [tile_uv(t, 0.5, 0.5)] * len(pts))
    # costados triangulares y tubo del armazón
    for x in (-w / 2, w / 2):
        tri = [(x, 0, 0), (x, -drop, out), (x, 0, out * 0.15)]
        P._add(tri, [tile_uv(20, 0.5, 0.5)] * 3)
        P._add(tri[::-1], [tile_uv(20, 0.5, 0.5)] * 3)
    P.box(w + 0.06, 0.04, 0.04, 0, -drop - 0.02, out - 0.02, tile=15)
    return P


def make_store_pieces():
    rng = np.random.default_rng(31)
    out = []

    P = Piece('roof_tinaco')
    tinaco_on(P, rng, 0, 0, 0)
    out.append(P)

    P = Piece('roof_rebar')
    rebar(P, rng, 0, 0, 0, height=0.9)
    out.append(P)

    P = Piece('roof_dish')
    dish(P, 0, 0, 0)
    out.append(P)

    P = Piece('wall_ac')  # minisplit en la pared (frente a +Z), con tubo y gotera
    P.box(0.95, 0.34, 0.26, 0, 0, 0.13, tile=18)
    P.box(0.85, 0.05, 0.05, 0, 0.06, 0.27, tile=15)
    P.box(0.8, 0.04, 0.04, 0, 0.2, 0.27, tile=15)
    P.box(0.05, 1.2, 0.05, 0.42, -1.2, 0.04, tile=18)
    P.box(0.05, 0.05, 0.2, 0.42, -0.02, 0.1, tile=18)
    out.append(P)

    P = Piece('gas_tank')  # cilindro de gas con regulador y su manguera
    P.box(0.55, 0.05, 0.55, 0, 0, 0, tile=6)
    P.cyl(0.16, 0.18, 1.05, 10, 0, 0.05, 0, tile=18)
    P.cyl(0.06, 0.14, 0.14, 10, 0, 1.1, 0, tile=18)
    P.box(0.04, 0.12, 0.04, 0, 1.24, 0, tile=15)
    P.box(0.04, 0.04, 0.3, 0, 1.34, -0.13, tile=15)
    out.append(P)

    P = Piece('store_meter')  # medidor de luz + tubo conduit que sube por la pared
    P.box(0.34, 0.46, 0.16, 0, 0, 0.08, tile=18)
    P.box(0.22, 0.22, 0.02, 0, 0.16, 0.17, mat=1)
    P.box(0.05, 2.0, 0.05, 0.08, 0.46, 0.04, tile=15)
    P.box(0.3, 0.05, 0.05, 0.22, 2.42, 0.04, tile=15)
    out.append(P)

    # Frontón escalonado de la fachada (detrás del letrero). Ancho 16.3 m, base en y=0, frente +Z.
    P = Piece('store_parapet')
    W = 16.3
    P.box(W, 0.45, 0.22, 0, 0, 0, tile=16)
    cornice(P, W, 0.22, 0.45, 0, 0, 0.06)
    for (sw, sh) in ((11.0, 0.95), (7.0, 1.45)):
        P.box(sw, sh - 0.45, 0.2, 0.4, 0.45, -0.02, tile=7)
        P.box(sw + 0.16, 0.1, 0.3, 0.4, sh, -0.02, tile=7)
    for sx in (-5.1, 5.9):  # remates de las esquinas del escalón
        P.box(0.3, 0.3, 0.3, sx, 0.95, 0, tile=7)
        P.cyl(0.0, 0.14, 0.22, 4, sx, 1.25, 0, tile=7)
    out.append(P)

    # Pilastra con base y capitel (rompen la fachada lisa entre ventanas y puerta)
    P = Piece('store_pilaster')
    P.box(0.42, 0.4, 0.2, 0, 0, 0.04, tile=15)
    P.box(0.34, 2.45, 0.14, 0, 0.4, 0.02, tile=7)
    P.box(0.46, 0.1, 0.22, 0, 2.85, 0.04, tile=7)
    P.box(0.4, 0.12, 0.18, 0, 2.95, 0.03, tile=7)
    out.append(P)

    # Zoclo pintado en zigzag a lo largo del frente (los tramos sin puerta; medidas de storeConfig.js)
    P = Piece('store_zoclo')
    for (x0, x1) in ((-8.12, 1.8), (4.2, 8.12)):
        n = max(1, round((x1 - x0) / 1.2))  # tramos de ~1.2 m: cada uno lleva el zigzag completo
        for k in range(n):
            sx = x0 + (x1 - x0) * k / n
            P.box((x1 - x0) / n, 0.35, 0.06, sx + (x1 - x0) / n / 2, 0, 0.03, tile=7, faces={'+z': 24}, skip=FRONT)
        P.box(x1 - x0, 0.05, 0.1, (x0 + x1) / 2, 0.35, 0.04, tile=7, skip=FRONT)
    out.append(P)

    out.append(awning('store_awning', 6.8, 0.95, 0.5))
    out.append(awning('store_awning_door', 3.3, 0.85, 0.45))

    for name, tile in (('poster_hielo', 22), ('poster_recargas', 23)):
        P = Piece(name)
        P.box(0.62, 0.62, 0.005, 0, 0, 0, tile=7, faces={'+z': tile}, skip=FRONT)
        out.append(P)

    P = Piece('store_mural')  # barda pintada "ABARROTES" (plano grueso)
    P.box(5.0, 1.5, 0.02, 0, 0, 0, tile=7, faces={'+z': 17})
    out.append(P)
    return out


# ------------------------------------------------------------------ Nubes y gaviotas (color por cara)

LIGHT = np.array([0.35, -0.45, 0.82])  # en coordenadas de Blender (Z arriba): sol arriba y al frente
LIGHT = LIGHT / np.linalg.norm(LIGHT)


def flat_object(name, bm, colorer):
    """bmesh → objeto con color por esquina (cada cara de un solo color: estilo cel)."""
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    attr = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for poly in me.polygons:
        c = colorer(poly)
        for li in poly.loop_indices:
            attr.data[li].color = (*c, 1.0)
    me.color_attributes.active_color = attr
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def srgb_to_lin(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def make_cloud(name, seed):
    rng = np.random.default_rng(seed)
    bm = bmesh.new()
    puffs = rng.integers(5, 8)
    span = 0
    for k in range(puffs):
        # Las del centro más grandes y altas: silueta de "coliflor" con base plana.
        t = k / (puffs - 1) - 0.5
        r = 2.6 * (1 - abs(t) * 0.9) + rng.uniform(0.2, 0.9)
        m = bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r)
        x = t * puffs * 2.0 + rng.uniform(-0.4, 0.4)
        y = rng.uniform(-1.0, 1.0)
        z = r * 0.55 + rng.uniform(0, 0.6)
        bmesh.ops.scale(bm, vec=(1.15, 0.9, 0.85), verts=m['verts'])
        bmesh.ops.translate(bm, vec=(x, y, z), verts=m['verts'])
        span = max(span, abs(x) + r)
    for v in bm.verts:  # base plana (las nubes de dibujo animado)
        v.co.z = max(v.co.z, 0.35 + v.co.x * 0.02)
    lit, mid, deep = srgb_to_lin([1.0, 0.98, 0.96]), srgb_to_lin([0.86, 0.82, 0.97]), srgb_to_lin([0.71, 0.66, 0.9])

    def col(poly):
        n = np.array(poly.normal)
        d = float(np.dot(n, LIGHT))
        if n[2] < -0.6:
            return deep
        return lit if d > 0.15 else (mid if d > -0.35 else deep)
    return flat_object(name, bm, col)


def make_gull():
    """Gaviota (Tijuana está junto al mar). Cuerpo + alas en 2 tramos con pivotes para animar en el juego.
    Mira a +Z de Three (= -Y de Blender); las alas abren sobre X."""
    white, grey, dark, beak = (srgb_to_lin(c) for c in ([0.98, 0.97, 1.0], [0.72, 0.72, 0.84], [0.22, 0.2, 0.3], [0.98, 0.76, 0.25]))

    def shade(base):
        def f(poly):
            d = float(np.dot(np.array(poly.normal), LIGHT))
            return base if d > -0.1 else base * 0.78
        return f

    # Cuerpo: huso de 6 lados, cabeza y pico, cola en abanico
    bm = bmesh.new()
    ring = lambda y, r, z=0.0: [bm.verts.new((math.cos(a) * r, y, z + math.sin(a) * r * 0.85)) for a in np.linspace(0, 2 * math.pi, 7)[:-1]]
    rings = [ring(-0.34, 0.03, 0.04), ring(-0.22, 0.09, 0.02), ring(0.0, 0.11), ring(0.2, 0.07, -0.01), ring(0.3, 0.02, -0.01)]
    tip_f = bm.verts.new((0, -0.4, 0.05))
    tip_b = bm.verts.new((0, 0.36, -0.01))
    for a, b in zip(rings[:-1], rings[1:]):
        for i in range(6):
            bm.faces.new((a[i], a[(i + 1) % 6], b[(i + 1) % 6], b[i]))
    for i in range(6):
        bm.faces.new((rings[0][(i + 1) % 6], rings[0][i], tip_f))
        bm.faces.new((rings[-1][i], rings[-1][(i + 1) % 6], tip_b))
    # cola (abanico)
    t = [bm.verts.new(p) for p in ((0, 0.22, 0.0), (-0.1, 0.42, 0.01), (0, 0.46, 0.01), (0.1, 0.42, 0.01))]
    bm.faces.new(t)
    body_faces = len(bm.faces)
    # pico
    b = [bm.verts.new(p) for p in ((-0.02, -0.4, 0.05), (0.02, -0.4, 0.05), (0, -0.4, 0.02), (0, -0.5, 0.035))]
    bm.faces.new((b[0], b[1], b[3]))
    bm.faces.new((b[1], b[2], b[3]))
    bm.faces.new((b[2], b[0], b[3]))
    beak_from = body_faces

    def body_col(poly):
        if poly.index >= beak_from:
            return beak
        if poly.index == body_faces - 1:
            return grey  # cola
        return shade(white)(poly)
    body = flat_object('gull', bm, body_col)

    def wing(name, side, inner):
        bm = bmesh.new()
        s = side
        if inner:  # del hombro al codo: ancho
            pts = [(0, -0.1, 0), (0.42 * s, -0.08, 0.02), (0.42 * s, 0.1, 0.0), (0, 0.14, -0.01)]
        else:      # del codo a la punta: se afila hacia atrás
            pts = [(0, -0.08, 0), (0.42 * s, 0.06, 0.04), (0.36 * s, 0.14, 0.03), (0, 0.1, 0)]
        top = [bm.verts.new((x, y, z + 0.012)) for (x, y, z) in pts]
        bot = [bm.verts.new((x, y, z - 0.012)) for (x, y, z) in pts]
        bm.faces.new(top if s > 0 else top[::-1])
        bm.faces.new(bot[::-1] if s > 0 else bot)
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new((top[i], bot[i], bot[j], top[j]) if s > 0 else (top[j], bot[j], bot[i], top[i]))
        base = grey if inner else dark
        return flat_object(name, bm, shade(base) if inner else (lambda p: dark))

    for side, tag in ((1, 'L'), (-1, 'R')):
        w = wing(f'gull_wing_{tag}', side, True)
        w.parent = body
        w.location = (0.09 * side, 0.0, 0.03)
        t = wing(f'gull_tip_{tag}', side, False)
        t.parent = w
        t.location = (0.42 * side, 0.0, 0.0)
    return body


# ------------------------------------------------------------------ Escena / exportación

def material(name, image=None, emissive=None, vcol=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.9
    if image is not None:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = image
        tex.interpolation = 'Closest'
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if vcol:
        a = nt.nodes.new('ShaderNodeVertexColor')
        a.layer_name = 'Col'
        nt.links.new(a.outputs['Color'], bsdf.inputs['Base Color'])
    if emissive is not None:
        bsdf.inputs['Base Color'].default_value = (*emissive, 1)
    return m


def layout_preview(objs):
    """Acomoda los objetos en fila para el render de revisión (el GLB se exporta antes)."""
    x = 0.0
    for o in objs:
        if o.parent is not None:
            continue
        dims = o.dimensions
        o.location.x = x + dims.x / 2
        x += dims.x + 1.5
    return x


def render_review(path, center_x, width):
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_WORKBENCH'
    scene.render.resolution_x, scene.render.resolution_y = 1600, 700
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.55, 0.72, 0.95, 1)
    scene.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = (0.9, 0.2, 0.6)
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = width * 1.02
    cam.location = (center_x, -60, 9)
    cam.rotation_euler = (math.radians(84), 0, 0)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out_dir = args[0] if args else os.getcwd()
    review_dir = args[1] if len(args) > 1 else None
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    atlas = build_atlas()
    kit = material('city_kit', atlas)
    glass = material('city_glass', emissive=(0.18, 0.2, 0.42))
    flat = material('city_flat', vcol=True)
    mats = [kit, glass]

    objs = [p.build(mats) for p in make_buildings()]
    objs += [p.build(mats) for p in make_store_pieces()]
    clouds = [make_cloud(f'cloud_{i}', 40 + i) for i in range(3)]
    gull = make_gull()
    for o in clouds + [gull] + list(gull.children_recursive):
        o.data.materials.append(flat)

    path = os.path.join(out_dir, 'city_kit.glb')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_image_format='WEBP',
        export_yup=True,
        export_apply=True,
        export_vertex_color='ACTIVE',
    )
    print('[city_kit] listo:', path)
    if review_dir:
        os.makedirs(review_dir, exist_ok=True)
        atlas.filepath_raw = os.path.join(review_dir, 'city_kit_atlas.png')
        atlas.file_format = 'PNG'
        atlas.save()
        bld = [o for o in objs if o.name.startswith('bldg_')]
        width = layout_preview(bld)
        render_review(os.path.join(review_dir, 'review_buildings.png'), width / 2, width)


main()
