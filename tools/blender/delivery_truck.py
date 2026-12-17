"""
JUNO — Camión de reparto del proveedor (Mayorista del Centro) -> public/models/world/delivery_truck.glb

    blender -b --factory-startup --python tools/blender/delivery_truck.py -- public/models/world

Camioncito "cab-over" de reparto, como los que surten las tienditas en Tijuana: cabina turquesa gastada,
caja de carga crema con el letrero pintado a mano "MAYORISTA / DEL CENTRO" y una franja roja.
Detalles: rejilla, defensa cromada, faros (brillan de noche), calaveras rojas, espejos, loderas, puertas
traseras con bisagras, escalón de la cabina y mugre de camino en la parte de abajo.

Reusa las herramientas de store_kit.py (cajas con UV, pintores con ruido, letras de píxeles, anti z-fighting),
pero con SU PROPIA textura de 1024 px: el atlas de los muebles ya está lleno.

Objetos del GLB:
  - truck_body:  todo el camión menos las llantas. Mira a +Z, ruedas en el suelo (y = 0), centrado.
  - truck_wheel: una llanta (eje en Y, centrada en el origen). El juego la clona 4 veces y la gira al rodar.
Las posiciones de los ejes están en WHEELS (las mismas que usa src/world/DeliveryTruck.js).
"""
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import store_kit as sk  # noqa: E402  (no corre su main: solo sus herramientas)

# Atlas propio: 4×4 cuadros de 256 px.
sk.TILE, sk.GUTTER = 256, 8
sk.INNER = sk.TILE - 2 * sk.GUTTER
sk.ATLAS = sk.ATLAS_H = 1024
N = sk.INNER
hexc, fbm, colorize, scratches, spots = sk.hexc, sk.fbm, sk.colorize, sk.scratches, sk.spots

sk.GLYPHS['L'] = ["10000", "10000", "10000", "10000", "10000", "10000", "11111"]
sk.GLYPHS['C'] = ["01111", "10000", "10000", "10000", "10000", "10000", "01111"]

TEAL, CREAM, RED, DARK = 0x2f8f86, 0xf1e6cc, 0xc8423a, 0x23282c
R_WHEEL = 0.42
# (x, z) de cada llanta. x 0.91 con 0.26 de ancho: la cara de afuera (1.04) sale un poco de la cabina
# (1.0) y de la caja (1.05 queda atrás, más alta). Antes coincidía con el costado de la cabina y parpadeaba.
WHEELS = [(0.91, 1.55), (-0.91, 1.55), (0.91, -1.45), (-0.91, -1.45)]


def road_grime(img, height=0.28, amount=0.45):
    """Mugre de camino: oscurece la parte de abajo con manchas."""
    n = fbm(N, 6, 3, seed=91)
    rows = np.linspace(0, 1, N, dtype=np.float32)
    m = np.clip((rows - (1 - height)) / height, 0, 1)[:, None] * (0.6 + n * 0.8) * amount
    return img * (1 - m[..., None]) + hexc(0x4a3f33)[None, None, :] * m[..., None]


def paint_cab():
    img = colorize(hexc(TEAL), fbm(N, 6, 4, seed=81), 0.24)
    img = spots(img, fbm(N, 14, 3, seed=82), 0.84, hexc(0x9aa6a4), soft=0.05)  # pintura saltada
    img = scratches(img, 30, hexc(0x7fc2ba), length=(6, 30), seed=83)
    return road_grime(img, 0.22, 0.35)


def paint_cargo_side():
    img = colorize(hexc(CREAM), fbm(N, 5, 4, seed=84), 0.12)
    img[0:14] = hexc(TEAL)
    img[N - 16:] = hexc(TEAL)
    img[168:182] = hexc(RED)  # franja roja
    img[186:190] = hexc(RED)
    # Letrero pintado a mano (los píxeles salen "cuadrados" en la cara de 3.4 × 2.2 m: sx/sy ≈ 0.65).
    big, small = (3, 5), (2, 3)
    t1, t2 = 'MAYORISTA', 'DEL CENTRO'
    x1 = (N - sk.text_width(t1, big[0])) // 2
    x2 = (N - sk.text_width(t2, small[0])) // 2
    sk.draw_text(img, t1, x1 + 2, 62 + 3, *big, hexc(0x6b2a24) * 0.8)  # sombrita
    sk.draw_text(img, t1, x1, 62, *big, hexc(RED))
    sk.draw_text(img, t2, x2, 116, *small, hexc(0x1f5f59))
    img = scratches(img, 22, hexc(0xd9ccb0), length=(10, 50), seed=85, horizontal_bias=0.8)
    return road_grime(img, 0.25, 0.4)


def paint_cargo_plain():
    img = colorize(hexc(CREAM), fbm(N, 5, 4, seed=86), 0.12)
    for c in range(0, N, 40):  # costillas del panel
        img[:, c:c + 3] = hexc(0xcfc2a4)
    img = scratches(img, 18, hexc(0xb8ab8e), length=(10, 40), seed=87)
    return road_grime(img, 0.25, 0.4)


def paint_glass():
    img = colorize(hexc(0x2c3e4c), fbm(N, 4, 3, seed=88), 0.15)
    for i in range(N):  # brillo diagonal
        a, b = int(i * 0.6) + 30, int(i * 0.6) + 62
        img[i, max(0, a):min(N, b)] = img[i, max(0, a):min(N, b)] * 0.55 + hexc(0xb6d3e3) * 0.45
    return img


def paint_dark_metal():
    img = colorize(hexc(DARK), fbm(N, 6, 3, seed=89), 0.3)
    return scratches(img, 20, hexc(0x5a6066), length=(5, 25), seed=90)


def paint_chrome():
    rows = np.linspace(0, 1, N, dtype=np.float32)
    band = 0.55 + 0.35 * np.cos(rows * 9)[:, None]  # reflejo en franjas, como cromo viejo
    img = np.clip(hexc(0x9aa3ab)[None, None, :] * (0.7 + 0.5 * band[..., None]), 0, 1) * np.ones((N, N, 1), np.float32)
    return spots(img, fbm(N, 10, 3, seed=92), 0.8, hexc(0x6d5a45), soft=0.06)  # óxido


def paint_tire():
    img = colorize(hexc(0x1d1f21), fbm(N, 8, 3, seed=93), 0.35)
    for c in range(0, N, 20):  # dibujo de la llanta
        img[:, c:c + 7] = hexc(0x111213)
    return img


def paint_hubcap():
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    r = np.hypot(x - N / 2, y - N / 2) / (N / 2)
    img = np.ones((N, N, 3), np.float32) * hexc(0x1d1f21)
    img[r < 0.72] = hexc(0x8f969c)  # rin
    img[r < 0.32] = hexc(0xc9ced2)  # tapón
    ang = np.arctan2(y - N / 2, x - N / 2)
    bolts = (np.abs(np.sin(ang * 3)) > 0.97) & (r > 0.4) & (r < 0.5)
    img[bolts] = hexc(0x3a3f44)
    return img


def paint_headlight():
    return np.ones((N, N, 3), np.float32) * hexc(0xfff2c4)


def paint_taillight():
    return colorize(hexc(0xd2221c), fbm(N, 4, 2, seed=94), 0.2)


def paint_grille_truck():
    img = paint_dark_metal()
    for r in range(0, N, 24):
        img[r + 6:r + 16] = hexc(0x0c0d0e)
    return img


sk.TILES = [
    (paint_cab, (0.6, 0.6)),          # 0  cabina turquesa
    (paint_cargo_side, None),         # 1  costado de la caja con letrero
    (paint_cargo_plain, (0.8, 0.8)),  # 2  caja de carga lisa
    (paint_glass, None),              # 3  vidrios
    (paint_dark_metal, (0.5, 0.5)),   # 4  chasis, espejos, loderas
    (paint_chrome, None),             # 5  defensa
    (paint_tire, (0.4, 0.3)),         # 6  llanta (lado)
    (paint_hubcap, None),             # 7  rin
    (paint_headlight, None),          # 8  faro
    (paint_taillight, None),          # 9  calavera
    (paint_grille_truck, None),       # 10 rejilla
] + [(paint_dark_metal, (0.5, 0.5))] * 5  # 11-15 libres
CAB, SIGN, CARGO, GLASS, METAL, CHROME, TIRE, HUB, HEAD, TAIL, GRILLE = range(11)


def make_body():
    p = sk.Piece('truck_body')
    # Chasis.
    p.box(1.5, 0.22, 5.0, y=0.48, z=-0.05, tile=METAL)
    # Caja de carga (z -2.55 … 0.85).
    p.box(2.1, 2.2, 3.4, y=0.8, z=-0.85, tile=CARGO, faces={'+x': SIGN, '-x': SIGN})
    p.box(2.16, 0.08, 3.46, y=2.98, z=-0.85, tile=METAL)  # remate del techo
    p.box(0.035, 2.05, 0.03, y=0.86, z=-2.565, tile=METAL)  # junta de las puertas traseras
    for x in (-0.98, 0.98):
        for y in (1.1, 2.4):
            p.box(0.14, 0.12, 0.03, x=x, y=y, z=-2.565, tile=CHROME)  # bisagras
    p.box(0.08, 0.5, 0.04, x=0.12, y=1.4, z=-2.575, tile=CHROME)  # manija
    # Cabina (z 0.95 … 2.55).
    p.box(2.0, 1.05, 1.6, y=0.62, z=1.75, tile=CAB)
    p.box(1.92, 0.98, 1.32, y=1.67, z=1.64, tile=CAB)
    p.box(1.96, 0.07, 1.38, y=2.65, z=1.64, tile=METAL)  # techo
    p.box(1.66, 0.74, 0.02, y=1.78, z=2.31, tile=GLASS)  # parabrisas
    for s in (-1, 1):
        p.box(0.02, 0.6, 0.82, x=s * 0.965, y=1.84, z=1.74, tile=GLASS)  # ventanillas
        p.box(0.02, 0.06, 1.5, x=s * 1.005, y=1.2, z=1.75, tile=CHROME)  # moldura
        p.box(0.03, 0.04, 0.22, x=s * 1.01, y=1.5, z=1.45, tile=METAL)  # manija de la puerta
        p.box(0.34, 0.08, 0.2, x=s * 0.86, y=0.42, z=0.99, tile=METAL)  # escalón (detrás de la llanta, no adentro)
        # Espejo: brazo y espejo.
        p.box(0.28, 0.04, 0.04, x=s * 1.1, y=2.0, z=2.25, tile=METAL)
        p.box(0.06, 0.34, 0.2, x=s * 1.26, y=1.82, z=2.25, tile=METAL)
        # Faros y calaveras.
        p.box(0.3, 0.2, 0.03, x=s * 0.72, y=0.98, z=2.56, tile=HEAD, mat=1)
        p.box(0.16, 0.3, 0.03, x=s * 0.95, y=0.92, z=-2.565, tile=TAIL, mat=2)
        # Loderas detrás de las llantas traseras y salpicaderas.
        p.box(0.34, 0.42, 0.03, x=s * 0.91, y=0.12, z=-2.0, tile=METAL)
        p.box(0.4, 0.1, 1.05, x=s * 0.91, y=0.9, z=-1.45, tile=METAL)
    p.box(1.2, 0.34, 0.03, y=0.82, z=2.56, tile=GRILLE)  # rejilla
    p.box(2.14, 0.2, 0.18, y=0.4, z=2.6, tile=CHROME)  # defensa
    p.box(2.0, 0.12, 0.1, y=0.5, z=-2.6, tile=METAL)  # defensa trasera
    # Ejes (se ven entre las llantas).
    for _, z in WHEELS[::2]:
        p.box(1.62, 0.1, 0.1, y=R_WHEEL - 0.05, z=z, tile=METAL)
    return p


def make_wheel():
    p = sk.Piece('truck_wheel')
    p.prism(R_WHEEL, R_WHEEL, 0.26, seg=12, y=-0.13, tile=TIRE, cap=HUB)
    return p


def main():
    out_dir = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    atlas = sk.build_atlas()
    atlas.name = 'delivery_truck'
    mats = [
        sk.material('truck', atlas),
        sk.material('truck_headlight', None, emissive=(1.0, 0.93, 0.7)),
        sk.material('truck_taillight', None, emissive=(0.85, 0.08, 0.06)),
    ]
    make_body().build(mats)
    make_wheel().build(mats)
    path = os.path.join(out_dir, 'delivery_truck.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_image_format='JPEG',
                              export_jpeg_quality=86, export_yup=True, export_apply=True)
    print('[truck] listo:', path, os.path.getsize(path) // 1024, 'KB')


if __name__ == '__main__':
    main()
