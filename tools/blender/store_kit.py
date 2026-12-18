"""
JUNO — Kit de muebles de la tienda (estilo low poly con texturas gastadas).

Genera public/models/furniture/store_kit.glb con:
  - Una sola textura compartida (atlas 2048 px, 16 cuadros de 512 px) pintada con numpy:
    pintura gastada, metal, tablero perforado, esmalte, cartón con cinta, cubierta moteada,
    teclado, pantalla, rejilla, letrero, tira de precios y madera.
  - Un objeto por mueble (nombre = tipo del juego): shelf, fridge, counter, supplier_crates, carton.

Uso (no abre la ventana de Blender):
  blender -b --factory-startup --python tools/blender/store_kit.py -- public/models/furniture [public/textures]

  Además de los muebles exporta texturas sueltas que se repiten (piso, yeso, pintura, concreto, asfalto, pasto)
  en public/textures/: las usa src/world/surfaces.js para el local y la calle.

Convención (la misma de src/world/models/placeholders.js):
  1 unidad = 1 m, base en y = 0, centrado en su huella, frente a +Z (coordenadas de Three.js).
  Las medidas de repisas coinciden con las del código para que los productos caigan en su lugar.

Sin dependencias: solo Blender 5.x (trae numpy).
"""
import math
import os
import sys

import bpy
import numpy as np
import os as _os
import sys as _sys
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from zfight import separate_coplanar  # noqa: E402

# --------------------------------------------------------------------------- Atlas

ATLAS = 2048      # ancho
ROWS = 8          # filas de 4 cuadros → alto 4096 (el máximo seguro en celulares). Etapa 21.2: +1 fila (decoración)
ATLAS_H = ROWS * 512
TILE = 512
GUTTER = 16  # orilla repetida alrededor de cada cuadro (evita costuras con mipmaps)
INNER = TILE - 2 * GUTTER
RNG = np.random.default_rng(14)


def hexc(h):
    return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], dtype=np.float32) / 255.0


def periodic_noise(res, cx, cy=None, seed=None):
    """Ruido de valor periódico (se repite sin costura) en [0, 1]. cx, cy = celdas por eje."""
    cy = cx if cy is None else cy
    rng = np.random.default_rng(seed) if seed is not None else RNG
    grid = rng.random((cy, cx)).astype(np.float32)

    def axis(cells):
        t = np.arange(res, dtype=np.float32) * cells / res
        i0 = np.floor(t).astype(int) % cells
        f = t - np.floor(t)
        return i0, (i0 + 1) % cells, f * f * (3 - 2 * f)

    x0, x1, fx = axis(cx)
    y0, y1, fy = axis(cy)
    top = grid[y0][:, x0] * (1 - fx)[None, :] + grid[y0][:, x1] * fx[None, :]
    bot = grid[y1][:, x0] * (1 - fx)[None, :] + grid[y1][:, x1] * fx[None, :]
    return top * (1 - fy)[:, None] + bot * fy[:, None]


def fbm(res, base=4, octaves=4, seed=None, stretch=(1, 1)):
    """Ruido fractal periódico. stretch=(sx, sy): más celdas en un eje = vetas en el otro."""
    out = np.zeros((res, res), np.float32)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        cx = max(1, int(base * stretch[0])) * 2 ** o
        cy = max(1, int(base * stretch[1])) * 2 ** o
        out += periodic_noise(res, cx, cy, None if seed is None else seed + o) * amp
        total += amp
        amp *= 0.5
    return out / total


def colorize(base, noise, amount):
    return np.clip(base[None, None, :] * (1 + (noise[..., None] - 0.5) * amount), 0, 1)


def scratches(img, count, color, length=(20, 90), seed=None, horizontal_bias=0.0):
    rng = np.random.default_rng(seed)
    h, w, _ = img.shape
    for _ in range(count):
        x, y = rng.integers(0, w), rng.integers(0, h)
        ang = rng.uniform(-math.pi, math.pi) * (1 - horizontal_bias)
        ln = rng.integers(*length)
        alpha = rng.uniform(0.25, 0.6)
        for s in range(ln):
            px = int(x + math.cos(ang) * s) % w
            py = int(y + math.sin(ang) * s) % h
            img[py, px] = img[py, px] * (1 - alpha) + color * alpha
    return img


def spots(img, noise, threshold, color, soft=0.05):
    m = np.clip((noise - threshold) / soft, 0, 1)[..., None]
    return img * (1 - m) + color[None, None, :] * m


# Fuente de 5×7 píxeles para letreros (solo las letras que se usan).
GLYPHS = {
    'A': ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    'B': ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    'D': ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
    'E': ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    'F': ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    'I': ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
    'O': ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    'R': ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    'S': ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    'T': ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    'N': ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    'U': ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    'V': ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    'Y': ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    'H': ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    'M': ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    'Ñ': ["01101", "10110", "10001", "11001", "10101", "10011", "10001"],
    ',': ["00000", "00000", "00000", "00000", "00110", "00100", "01000"],
    ' ': ["00000"] * 7,
}


def draw_text(img, text, x, y, sx, sy, color):
    """Texto de píxeles; sx/sy = tamaño de cada píxel (distintos si la cara se estira)."""
    for ch in text:
        g = GLYPHS[ch]
        for r, row in enumerate(g):
            for c, bit in enumerate(row):
                if bit == '1':
                    img[y + r * sy:y + (r + 1) * sy, x + c * sx:x + (c + 1) * sx] = color
        x += 6 * sx
    return img


def text_width(text, sx):
    return len(text) * 6 * sx - sx


# --- Pintores de cada cuadro (devuelven INNER×INNER×3, fila 0 = arriba) -------------

def paint_teal_paint():
    n = fbm(INNER, 6, 4, seed=1)
    img = colorize(hexc(0x2f8f86), n, 0.35)
    chips = fbm(INNER, 10, 3, seed=2)
    img = spots(img, chips, 0.8, hexc(0x8d969a), soft=0.03)  # poca pintura saltada: metal
    return scratches(img, 30, hexc(0x7fc4bc), length=(10, 45), seed=3)


def paint_metal_light():
    n = fbm(INNER, 3, 5, seed=4, stretch=(1, 8))
    img = colorize(hexc(0xd8d6cf), n, 0.22)
    img = scratches(img, 90, hexc(0xf2f1ec), length=(30, 140), seed=5, horizontal_bias=0.92)
    rust = fbm(INNER, 8, 3, seed=6)
    return spots(img, rust, 0.8, hexc(0x9b7a5a), soft=0.08)


def paint_pegboard():
    n = fbm(INNER, 5, 4, seed=7)
    img = colorize(hexc(0xe7dfcb), n, 0.18)
    step = INNER // 16
    yy, xx = np.mgrid[0:INNER, 0:INNER]
    d = np.hypot((xx % step) - step / 2, (yy % step) - step / 2)
    hole = np.clip((step * 0.2 - d) / 1.5, 0, 1)[..., None]
    return img * (1 - hole) + hexc(0x3a332a)[None, None, :] * hole


def paint_dark_paint():
    n = fbm(INNER, 6, 4, seed=8)
    img = colorize(hexc(0x3b4045), n, 0.3)
    img = scratches(img, 120, hexc(0x8d9296), length=(8, 40), seed=9, horizontal_bias=0.7)
    return img


def paint_enamel():
    n = fbm(INNER, 4, 4, seed=10)
    img = colorize(hexc(0xeceee8), n, 0.08)
    stains = fbm(INNER, 6, 3, seed=11)
    return spots(img, stains, 0.78, hexc(0xe0dccd), soft=0.1)


def paint_frame_dark():
    n = fbm(INNER, 5, 3, seed=12)
    img = colorize(hexc(0x2b3137), n, 0.25)
    return scratches(img, 60, hexc(0x9aa2a8), length=(6, 30), seed=13)


def paint_cardboard():
    n = fbm(INNER, 6, 5, seed=14)
    img = colorize(hexc(0xc39a64), n, 0.25)
    xx = np.arange(INNER)
    corr = (np.sin(xx / INNER * 2 * math.pi * 48) * 0.5 + 0.5) * 0.05
    img = img * (1 - corr[None, :, None])
    dirt = fbm(INNER, 4, 3, seed=15)
    return spots(img, dirt, 0.68, hexc(0x8f6a40), soft=0.2)


def paint_cardboard_top():
    img = paint_cardboard()
    a, b = int(INNER * 0.4), int(INNER * 0.6)
    tape = hexc(0xe2cf9c)
    img[a:b] = img[a:b] * 0.35 + tape * 0.65
    img[a:a + 3] *= 0.8
    img[b - 3:b] *= 0.8
    # Marcas impresas: flechas "este lado arriba" y una etiqueta blanca.
    ink = hexc(0x3a2a1c)
    for k, x0 in enumerate((30, 80)):
        img[60:110, x0 + 10:x0 + 20] = ink
        for s in range(18):
            img[60 + s, x0 + 15 - s:x0 + 15 + s] = ink
    img[300:360, 300:440] = hexc(0xf1ece0)
    for r in range(310, 350, 12):
        img[r:r + 4, 312:428] = hexc(0x8a8478)
    return img


def paint_counter_top():
    n = fbm(INNER, 4, 4, seed=16)
    img = colorize(hexc(0xd9d3c4), n, 0.1)
    rng = np.random.default_rng(17)
    cols = [hexc(0x8a8378), hexc(0xb3ab9d), hexc(0x6f8a92), hexc(0xc08a6c)]
    for _ in range(1100):
        x, y = rng.integers(0, INNER - 3), rng.integers(0, INNER - 3)
        s = rng.integers(1, 4)
        img[y:y + s, x:x + s] = cols[rng.integers(0, len(cols))]
    return scratches(img, 40, hexc(0xefebe2), seed=18)


def paint_red_panel():
    n = fbm(INNER, 5, 4, seed=19)
    img = colorize(hexc(0xb5452f), n, 0.3)
    chips = fbm(INNER, 9, 3, seed=20)
    img = spots(img, chips, 0.74, hexc(0x6b2a1f))
    return scratches(img, 70, hexc(0xd9a08c), seed=21)


def paint_keypad():
    img = colorize(hexc(0x30353b), fbm(INNER, 5, 3, seed=22), 0.2)
    cols, rows = 5, 4
    kw, kh = INNER // cols, INNER // rows
    for r in range(rows):
        for c in range(cols):
            col = hexc(0xd9d4c8) if c < 3 else hexc(0xc9783e if r == 3 else 0x8d949a)
            img[r * kh + 10:(r + 1) * kh - 10, c * kw + 10:(c + 1) * kw - 10] = col
    return img


def paint_lcd():
    img = colorize(hexc(0x3f6e55), fbm(INNER, 4, 3, seed=23), 0.15)
    img[:24] = img[-24:] = hexc(0x1d2226)
    img[:, :24] = img[:, -24:] = hexc(0x1d2226)
    rng = np.random.default_rng(24)
    for r in range(70, INNER - 60, 56):
        w = rng.integers(140, 380)
        img[r:r + 22, 60:60 + w] = hexc(0xa7e8b9)
    return img


def paint_grille():
    img = colorize(hexc(0x26292c), fbm(INNER, 5, 3, seed=25), 0.25)
    for r in range(0, INNER, 32):
        img[r + 8:r + 22] = hexc(0x0f1113)
    return img


def paint_sign():
    img = np.zeros((INNER, INNER, 3), np.float32)
    v = np.linspace(0, 1, INNER, dtype=np.float32)[:, None, None]
    img[:] = hexc(0x2f78c0) * (1 - v * 0.35) + hexc(0x1f4f86) * v * 0.35
    img[int(INNER * 0.82):] = hexc(0xf2efe6)
    # La cara mide 1.9 × 0.26 m y ocupa todo el cuadro: cada píxel de letra se dibuja
    # 7.3 veces más alto que ancho para que en el juego se vea cuadrado.
    txt = 'BEBIDAS FRIAS'
    sx = 5
    sy = int(sx * (1.9 / 0.26))
    x = (INNER - text_width(txt, sx)) // 2
    y = (int(INNER * 0.82) - 7 * sy) // 2
    draw_text(img, txt, x, y, sx, sy, hexc(0xffffff))
    n = fbm(INNER, 6, 3, seed=26)
    return np.clip(img * (0.92 + n[..., None] * 0.12), 0, 1)


def paint_price_strip():
    img = colorize(hexc(0xf0c23a), fbm(INNER, 6, 3, seed=27), 0.15)
    tw = int(INNER * 0.22)
    x0 = (INNER - tw) // 2
    img[:, x0:x0 + tw] = hexc(0xfbf8ef)
    img[int(INNER * 0.3):int(INNER * 0.7), x0 + 20:x0 + tw - 20] = hexc(0x30353b)
    return img


def paint_wood():
    n = fbm(INNER, 3, 4, seed=28, stretch=(1, 10))
    yy = np.arange(INNER, dtype=np.float32)[:, None]
    grain = np.sin(yy / INNER * 2 * math.pi * 14 + n * 9) * 0.5 + 0.5
    img = colorize(hexc(0xa8794a), grain * 0.6 + n * 0.4, 0.45)
    return scratches(img, 40, hexc(0x6f4b2c), length=(40, 160), seed=29, horizontal_bias=0.95)


def paint_wall_tile():
    """Azulejo de cocina 4×4 (15 cm) verde menta con junta clara y algo de cochambre."""
    img = np.zeros((INNER, INNER, 3), np.float32)
    step = INNER // 4
    rng = np.random.default_rng(30)
    for r in range(4):
        for c in range(4):
            base = hexc(0x7cc2ad) * rng.uniform(0.95, 1.04)
            n = fbm(step, 2, 3, seed=31 + r * 4 + c)
            cell = colorize(base, n, 0.1)
            cell[:6] = np.minimum(cell[:6] * 1.12, 1)  # brillo en el borde de arriba
            img[r * step:(r + 1) * step, c * step:(c + 1) * step] = cell
    g = 7
    for k in range(0, INNER, step):
        img[k:k + g // 2] = hexc(0xe8e2d2)
        img[(k - g // 2) % INNER:(k - g // 2) % INNER + g // 2] = hexc(0xe8e2d2)
        img[:, k:k + g // 2] = hexc(0xe8e2d2)
        img[:, (k - g // 2) % INNER:(k - g // 2) % INNER + g // 2] = hexc(0xe8e2d2)
    grease = fbm(INNER, 4, 3, seed=48)
    return spots(img, grease, 0.74, hexc(0xb8a77a), soft=0.25) * 0.97 + img * 0.03


def paint_blue_paint():
    n = fbm(INNER, 6, 4, seed=33)
    img = colorize(hexc(0x3f78b5), n, 0.22)
    chips = fbm(INNER, 12, 3, seed=34)
    img = spots(img, chips, 0.86, hexc(0x8496a8), soft=0.05)
    return scratches(img, 25, hexc(0x6f98c4), length=(8, 40), seed=35)


def paint_green_paint():
    n = fbm(INNER, 6, 4, seed=36)
    img = colorize(hexc(0x4f9a52), n, 0.22)
    chips = fbm(INNER, 12, 3, seed=37)
    img = spots(img, chips, 0.8, hexc(0x8f9690), soft=0.03)
    return scratches(img, 40, hexc(0x9fd09a), length=(8, 40), seed=38)


def paint_snack_sign():
    """Letrero BOTANAS (cara de 1.76 × 0.35 m): rojo con franja amarilla."""
    img = colorize(hexc(0xc8432f), fbm(INNER, 6, 3, seed=42), 0.15)
    img[int(INNER * 0.84):] = hexc(0xf0c23a)
    txt = 'BOTANAS'
    sx = 9
    sy = int(sx * (1.76 / 0.35))
    x = (INNER - text_width(txt, sx)) // 2
    y = (int(INNER * 0.84) - 7 * sy) // 2
    draw_text(img, txt, x, y, sx, sy, hexc(0xfff3d6))
    return img


def paint_wicker():
    """Mimbre tejido (canastas): tiras cruzadas con sombras entre ellas."""
    yy, xx = np.mgrid[0:INNER, 0:INNER].astype(np.float32)
    step = INNER / 12
    u = (xx % step) / step
    v = (yy % step) / step
    cell = ((xx // step) + (yy // step)) % 2
    horiz = np.where(cell == 0, np.sin(v * np.pi), np.sin(u * np.pi))
    base = colorize(hexc(0xc49255), fbm(INNER, 6, 3, seed=43), 0.2)
    img = base * (0.62 + 0.45 * horiz[..., None])
    return np.clip(img, 0, 1)


def paint_produce_sign():
    """Pizarrón FRUTAS Y VERDURAS (cara de 1.9 × 0.3 m) con marco de madera."""
    img = colorize(hexc(0x2f4a3a), fbm(INNER, 5, 3, seed=44), 0.2)
    txt = 'FRUTAS Y VERDURAS'
    sx = 4
    sy = int(sx * (1.9 / 0.3))
    x = (INNER - text_width(txt, sx)) // 2
    y = (INNER - 7 * sy) // 2
    draw_text(img, txt, x, y, sx, sy, hexc(0xf3ecd6))
    smear = fbm(INNER, 4, 3, seed=45)
    return spots(img, smear, 0.7, hexc(0x4d6656), soft=0.25)


def paint_cream_plastic():
    n = fbm(INNER, 4, 3, seed=39)
    img = colorize(hexc(0xf3ecda), n, 0.06)
    return scratches(img, 25, hexc(0xd9d0bb), length=(6, 30), seed=40)


def paint_gingham():
    """Tela de cuadritos azul y blanco (mandil de Don Chuy), con hilo y un poco de mugre."""
    yy, xx = np.mgrid[0:INNER, 0:INNER].astype(np.float32)
    step = INNER / 8
    a = ((xx // step) % 2).astype(np.float32)
    b = ((yy // step) % 2).astype(np.float32)
    k = (a + b)[..., None]  # 0 blanco, 1 azul claro (mezcla), 2 azul
    white, mid, blue = hexc(0xf4f1e8), hexc(0x8fb2dd), hexc(0x3f6fb5)
    img = np.where(k == 0, white, np.where(k == 1, mid, blue))
    weave = (np.sin(xx * 1.7) * np.sin(yy * 1.7))[..., None] * 0.04
    img = np.clip((img + weave) * (1 + (fbm(INNER, 5, 3, seed=61)[..., None] - 0.5) * 0.08), 0, 1)
    return spots(img, fbm(INNER, 3, 3, seed=62), 0.78, hexc(0xb8a98a), soft=0.2)


def paint_suit():
    """Lana azul marino con raya de gis (saco del agente)."""
    yy, xx = np.mgrid[0:INNER, 0:INNER].astype(np.float32)
    img = colorize(hexc(0x2c3550), fbm(INNER, 8, 3, seed=63), 0.12)
    stripe = (np.abs((xx % (INNER / 6)) - 2) < 1.6)[..., None]
    img = np.where(stripe, img * 0.6 + hexc(0x8a93ad) * 0.4, img)
    twill = (np.sin((xx + yy) * 0.9) * 0.035)[..., None]
    return np.clip(img + twill, 0, 1)


def paint_tie():
    """Corbata roja con rayas diagonales doradas."""
    yy, xx = np.mgrid[0:INNER, 0:INNER].astype(np.float32)
    img = colorize(hexc(0xc0392b), fbm(INNER, 6, 3, seed=64), 0.1)
    d = ((xx + yy) % (INNER / 5)) < INNER / 26
    return np.where(d[..., None], hexc(0xf2c14e), img)


def paint_leather():
    """Piel café del portafolio: poros, brillo gastado y orilla más oscura."""
    img = colorize(hexc(0x7a4a2a), fbm(INNER, 16, 3, seed=65), 0.22)
    img = spots(img, fbm(INNER, 5, 3, seed=66), 0.72, hexc(0x9c6a42), soft=0.3)
    return scratches(img, 18, hexc(0x5a341c), length=(10, 50), seed=67)


# --- Decoración (Etapa 21.2) ------------------------------------------------------
def paint_terracotta():
    """Barro cocido: naranja tostado con manchas de quemado y rayitas del torno."""
    n = fbm(INNER, 5, 4, seed=60)
    img = colorize(hexc(0xc0673a), n, 0.4)
    yy = np.arange(INNER, dtype=np.float32)[:, None]
    rings = (np.sin(yy / INNER * 2 * math.pi * 22) * 0.5 + 0.5)[..., None]
    img = img * (0.93 + rings * 0.07)
    img = spots(img, fbm(INNER, 9, 3, seed=61), 0.74, hexc(0x8a4426), soft=0.06)  # quemado del horno
    return scratches(img, 20, hexc(0xe0905c), length=(8, 30), seed=62, horizontal_bias=0.9)


def paint_talavera():
    """Talavera poblana: fondo crema esmaltado, florecitas azul cobalto con centro amarillo y cenefas."""
    img = colorize(hexc(0xf4efe0), fbm(INNER, 6, 3, seed=63), 0.08)
    yy, xx = np.mgrid[0:INNER, 0:INNER].astype(np.float32)
    cell = INNER / 2
    cx = (xx % cell) - cell / 2
    cy = (yy % cell) - cell / 2
    r = np.sqrt(cx ** 2 + cy ** 2) / (cell / 2)
    ang = np.arctan2(cy, cx)
    petal = r < 0.55 + 0.25 * np.cos(ang * 6)
    blue = hexc(0x1f3f9a)
    img[petal] = blue
    img[(r < 0.22)] = hexc(0xf2b632)  # centro amarillo
    img[(r < 0.1)] = hexc(0x1f3f9a)
    band = (yy % cell) < cell * 0.06
    img[band] = hexc(0x2f5fc0)  # cenefa
    # El esmalte escurre un poquito: puntitos azules sueltos
    img = spots(img, fbm(INNER, 14, 2, seed=64), 0.86, hexc(0x5a7ad0), soft=0.02)
    return np.clip(img, 0, 1)


def paint_leaf():
    """Hoja: verde con nervadura central clara, venitas diagonales y orilla más oscura."""
    yy, xx = np.mgrid[0:INNER, 0:INNER].astype(np.float32) / INNER
    n = fbm(INNER, 5, 3, seed=65)
    img = colorize(hexc(0x3f8f3a), n, 0.3)
    mid = np.abs(xx - 0.5)
    img[mid < 0.012] = hexc(0xa8d67a)
    veins = np.abs(((yy - mid * 0.9) * 9) % 1 - 0.5) < 0.04
    img[veins & (mid > 0.02)] = img[veins & (mid > 0.02)] * 0.6 + hexc(0x8cc864) * 0.4
    edge = np.clip((mid - 0.42) / 0.08, 0, 1)[..., None]
    return np.clip(img * (1 - edge * 0.35), 0, 1)


def paint_arch_painting():
    """Cuadro pintado a mano: atardecer de Tijuana con el Arco, edificios y el sol. Pinceladas con ruido."""
    yy, xx = np.mgrid[0:INNER, 0:INNER].astype(np.float32) / INNER
    sky = hexc(0xf6b04a) * (1 - yy[..., None]) + hexc(0xe0587a) * yy[..., None] * 0.9
    img = sky.copy()
    sun = (xx - 0.72) ** 2 + (yy - 0.42) ** 2 < 0.012
    img[sun] = hexc(0xffe08a)
    # Cerros morados
    hill = yy > 0.62 + 0.06 * np.sin(xx * 7.0)
    img[hill] = hexc(0x7a4a8a)
    # Edificios
    for x0, w, h in ((0.05, 0.12, 0.22), (0.18, 0.08, 0.3), (0.62, 0.1, 0.18), (0.8, 0.14, 0.26)):
        m = (xx > x0) & (xx < x0 + w) & (yy > 0.86 - h)
        img[m] = hexc(0x3a3550)
    # El Arco: parábola dorada de dos patas
    t = (xx - 0.42) / 0.2
    arch_y = 0.22 + 0.6 * t ** 2
    ring = (np.abs(yy - arch_y) < 0.035) & (np.abs(t) < 1.05) & (yy < 0.9)
    img[ring] = hexc(0xe8c04a)
    img[(np.abs(yy - arch_y) < 0.012) & (np.abs(t) < 1.05) & (yy < 0.9)] = hexc(0xfff0b0)
    img[yy > 0.86] = hexc(0x2a2438)  # calle
    strokes = fbm(INNER, 4, 3, seed=66, stretch=(6, 1))
    return np.clip(img * (0.88 + strokes[..., None] * 0.2), 0, 1)


def paint_fio_sign():
    """Letrero clásico de tiendita: tabla amarilla pintada a mano, HOY NO FIO / MAÑANA SI en rojo y negro."""
    img = colorize(hexc(0xf2cf4a), fbm(INNER, 5, 3, seed=67), 0.18)
    img = scratches(img, 25, hexc(0xc99a2a), length=(20, 80), seed=68, horizontal_bias=0.95)
    # La cara mide 0.95 × 0.4 m y ocupa todo el cuadro: cada píxel de letra es 2.4 veces más alto.
    sx = 6
    sy = int(round(sx * 0.95 / 0.4))
    for txt, y, col in (('HOY NO FIO', 70, 0xc8261e), ('MAÑANA SI', 70 + 7 * sy + 60, 0x22262c)):
        x = (INNER - text_width(txt, sx)) // 2
        draw_text(img, txt, x + 3, y + 4, sx, sy, hexc(0x8a6a1a))  # sombrita
        draw_text(img, txt, x, y, sx, sy, hexc(col))
    img[:14] = hexc(0x6f4b2c)
    img[-14:] = hexc(0x6f4b2c)
    return np.clip(img, 0, 1)


# Índice: (pintor, metros por repetición (u, v) o None = se ajusta a la cara)
TILES = [
    (paint_teal_paint, (0.5, 0.5)),    # 0  pintura turquesa gastada (postes)
    (paint_metal_light, (1.0, 1.0)),   # 1  metal claro cepillado (repisas)
    (paint_pegboard, (0.5, 0.5)),      # 2  tablero perforado
    (paint_dark_paint, (0.6, 0.6)),    # 3  pintura oscura raspada (bases, caja)
    (paint_enamel, (1.0, 1.0)),        # 4  esmalte blanco (refrigerador)
    (paint_frame_dark, (0.6, 0.6)),    # 5  marco oscuro
    (paint_cardboard, (0.6, 0.45)),    # 6  cartón
    (paint_cardboard_top, None),       # 7  cartón con cinta (tapa)
    (paint_counter_top, (0.6, 0.6)),   # 8  cubierta moteada
    (paint_red_panel, (1.0, 1.0)),     # 9  panel rojo gastado (mostrador)
    (paint_keypad, None),              # 10 teclado de la caja
    (paint_lcd, None),                 # 11 pantalla
    (paint_grille, (0.5, 0.5)),        # 12 rejilla negra
    (paint_sign, None),                # 13 letrero BEBIDAS FRIAS
    (paint_price_strip, (0.45, None)), # 14 tira de precios (se repite a lo ancho)
    (paint_wood, (1.0, 0.5)),          # 15 madera de tarima
    (paint_wall_tile, (0.6, 0.6)),     # 16 azulejo de cocina
    (paint_blue_paint, (0.5, 0.5)),    # 17 pintura azul gastada (gabinete)
    (paint_green_paint, (0.5, 0.5)),   # 18 pintura verde gastada (bote)
    (paint_cream_plastic, (0.5, 0.5)), # 19 plástico crema (aparatos)
    (paint_snack_sign, None),          # 20 letrero BOTANAS
    (paint_wicker, (0.3, 0.3)),        # 21 mimbre (canastas)
    (paint_produce_sign, None),        # 22 pizarrón FRUTAS Y VERDURAS
    (paint_terracotta, (0.4, 0.4)),    # 23 barro cocido (macetas) — Etapa 21.2
    (paint_gingham, (0.22, 0.22)),     # 24 tela de cuadritos (mandil)
    (paint_suit, (0.4, 0.4)),          # 25 lana con raya de gis (saco)
    (paint_tie, (0.12, 0.12)),         # 26 corbata
    (paint_leather, (0.4, 0.4)),       # 27 piel (portafolio)
    (paint_talavera, (0.3, 0.3)),      # 28 talavera poblana — Etapa 21.2
    (paint_leaf, None),                # 29 hoja (cada caja de hoja muestra la hoja completa)
    (paint_arch_painting, None),       # 30 cuadro del Arco de Tijuana
    (paint_fio_sign, None),            # 31 letrero HOY NO FIO, MAÑANA SI
]


def build_atlas():
    atlas = np.zeros((ATLAS_H, ATLAS, 3), np.float32)
    for i, (painter, _) in enumerate(TILES):
        inner = painter().astype(np.float32)
        tile = np.pad(inner, ((GUTTER, GUTTER), (GUTTER, GUTTER), (0, 0)), mode='wrap')
        r, c = divmod(i, 4)
        atlas[r * TILE:(r + 1) * TILE, c * TILE:(c + 1) * TILE] = tile
    img = bpy.data.images.new('store_kit', ATLAS, ATLAS_H, alpha=False)
    rgba = np.ones((ATLAS_H, ATLAS, 4), np.float32)
    rgba[..., :3] = np.flipud(atlas)  # Blender guarda las filas de abajo hacia arriba
    img.pixels.foreach_set(rgba.ravel())
    img.file_format = 'JPEG'
    return img


def tile_uv(tile, u, v):
    """(u, v) en [0,1] dentro del cuadro → UV del atlas (v hacia arriba)."""
    r, c = divmod(tile, 4)
    px = c * TILE + GUTTER + u * INNER
    py = r * TILE + GUTTER + (1 - v) * INNER
    return px / ATLAS, 1 - py / ATLAS_H


# ------------------------------------------------------------------------ Geometría

# Cara → (normal, eje u, eje v) en coordenadas de Three.js (Y arriba, +Z al frente).
FACES = {
    '+z': ((0, 0, 1), (1, 0, 0), (0, 1, 0)),
    '-z': ((0, 0, -1), (-1, 0, 0), (0, 1, 0)),
    '+x': ((1, 0, 0), (0, 0, -1), (0, 1, 0)),
    '-x': ((-1, 0, 0), (0, 0, 1), (0, 1, 0)),
    '+y': ((0, 1, 0), (1, 0, 0), (0, 0, -1)),
    '-y': ((0, -1, 0), (1, 0, 0), (0, 0, 1)),
}


def splits(a, b, step):
    """Corta [a, b] en las líneas múltiplo de step (para repetir la textura sin estirarla)."""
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
    """Acumula cajas (con UV del atlas) y al final crea una malla de Blender."""

    def __init__(self, name):
        self.name = name
        self.verts, self.faces, self.uvs, self.mats = [], [], [], []
        self.groups, self._gid = [], 0  # caja a la que pertenece cada cara (anti z-fighting)

    def box(self, w, h, d, x=0, y=0, z=0, tile=3, faces=None, rot=(0, 0, 0), mat=0, xform=None, skip=()):
        """Caja con la base en y (como meshUtils.box). faces: {'+z': cuadro} por cara."""
        self._gid += 1
        faces = faces or {}
        half = np.array([w / 2, h / 2, d / 2])
        center = np.array([x, y + h / 2, z])
        R = rot_matrix(*rot)
        for key, (n, uax, vax) in FACES.items():
            if key in skip:
                continue
            t = faces.get(key, tile)
            n, uax, vax = np.array(n), np.array(uax), np.array(vax)
            du = abs(np.dot(np.abs(uax), half)) * 2
            dv = abs(np.dot(np.abs(vax), half)) * 2
            meters = TILES[t][1]
            su = meters[0] if meters else None
            sv = meters[1] if meters else None
            # Coordenadas del rectángulo de la cara sobre sus ejes (con signo, para que la textura siga).
            u0 = -du / 2 + np.dot(center, uax)
            v0 = -dv / 2 + np.dot(center, vax)
            for (a, b) in splits(u0, u0 + du, su):
                for (c, e) in splits(v0, v0 + dv, sv):
                    quad = []
                    uv = []
                    for (uu, vv) in ((a, c), (b, c), (b, e), (a, e)):
                        local = n * (np.dot(np.abs(n), half)) + uax * (uu - np.dot(center, uax)) + vax * (vv - np.dot(center, vax))
                        p = center + R @ local
                        if xform is not None:
                            p = xform(p)
                        quad.append(p)
                        if su is None:
                            fu = (uu - u0) / du
                        else:
                            fu = uu / su - math.floor(a / su + 1e-6)
                        if sv is None:
                            fv = (vv - v0) / dv
                        else:
                            fv = vv / sv - math.floor(c / sv + 1e-6)
                        uv.append(tile_uv(t, min(max(fu, 0), 1), min(max(fv, 0), 1)))
                    base = len(self.verts)
                    self.verts.extend(quad)
                    self.faces.append((base, base + 1, base + 2, base + 3))
                    self.groups.append(self._gid)
                    self.uvs.extend(uv)
                    self.mats.append(mat)

    def prism(self, r_top, r_bottom, h, seg=8, x=0, y=0, z=0, tile=0, cap=None, open_top=False):
        """Cilindro low poly con la base en y. Cada lado toma un pedazo del cuadro (sin estirar)."""
        self._gid += 1
        su, sv = TILES[tile][1] or (1.0, 1.0)
        side = 2 * math.pi * r_bottom / seg
        for i in range(seg):
            a0, a1 = 2 * math.pi * i / seg, 2 * math.pi * (i + 1) / seg
            pts = [
                (x + math.sin(a0) * r_bottom, y, z + math.cos(a0) * r_bottom),
                (x + math.sin(a1) * r_bottom, y, z + math.cos(a1) * r_bottom),
                (x + math.sin(a1) * r_top, y + h, z + math.cos(a1) * r_top),
                (x + math.sin(a0) * r_top, y + h, z + math.cos(a0) * r_top),
            ]
            u0 = (i * side / su) % 1
            u1 = min(1, u0 + side / su)
            v1 = min(1, h / sv)
            self._quad(pts, [tile_uv(tile, u0, 0), tile_uv(tile, u1, 0), tile_uv(tile, u1, v1), tile_uv(tile, u0, v1)])
        if not open_top:
            t = tile if cap is None else cap
            for i in range(seg):
                a0, a1 = 2 * math.pi * i / seg, 2 * math.pi * (i + 1) / seg
                c = (x, y + h, z)
                p0 = (x + math.sin(a0) * r_top, y + h, z + math.cos(a0) * r_top)
                p1 = (x + math.sin(a1) * r_top, y + h, z + math.cos(a1) * r_top)
                uv = lambda q: tile_uv(t, 0.5 + (q[0] - x) / (2 * r_top) * 0.9, 0.5 - (q[2] - z) / (2 * r_top) * 0.9)
                self._quad([c, p0, p1, c], [uv(c), uv(p0), uv(p1), uv(c)], tri=True)

    def _quad(self, pts, uvs, mat=0, tri=False):
        base = len(self.verts)
        if tri:
            self.verts.extend([np.array(q, float) for q in pts[:3]])
            self.uvs.extend(uvs[:3])
            self.faces.append((base, base + 1, base + 2))
            self.groups.append(self._gid)
        else:
            self.verts.extend([np.array(q, float) for q in pts])
            self.uvs.extend(uvs)
            self.faces.append((base, base + 1, base + 2, base + 3))
            self.groups.append(self._gid)
        self.mats.append(mat)

    def build(self, materials):
        self.verts = separate_coplanar(self.verts, self.faces, self.groups, name=self.name)
        mesh = bpy.data.meshes.new(self.name)
        # Three (X, Y, Z) → Blender (X, -Z, Y); el exportador glTF lo regresa a Y arriba.
        verts = [(p[0], -p[2], p[1]) for p in self.verts]
        mesh.from_pydata(verts, [], self.faces)
        uvl = mesh.uv_layers.new(name='UVMap')
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                vi = mesh.loops[li].vertex_index
                uvl.data[li].uv = self.uvs[vi]
            poly.material_index = self.mats[poly.index]
            poly.use_smooth = False
        for m in materials:
            mesh.materials.append(m)
        mesh.validate()
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj


# ---------------------------------------------------------------------- Muebles

def make_shelf():
    """Góndola doble (4×1 celdas). Repisas: y = 0.15, 0.6, 1.05; z = ±0.264 (igual que createShelf)."""
    p = Piece('shelf')
    p.box(3.7, 0.15, 0.8, tile=3, faces={'+y': 1})
    inner = 3.64
    for i in range(4):  # tablero perforado en 4 paneles
        x = -inner / 2 + inner / 8 + i * inner / 4
        p.box(inner / 4 - 0.006, 1.55, 0.04, x=x, y=0.15, tile=0, faces={'+z': 2, '-z': 2})
    for sx in (-1.82, 1.82):
        p.box(0.06, 1.74, 0.82, x=sx, tile=0)
    p.box(3.7, 0.05, 0.1, y=1.72, tile=0)
    for y in (0.15, 0.6, 1.05):
        for s in (-1, 1):
            p.box(3.58, 0.04, 0.36, y=y, z=s * 0.264, tile=1)
            lip = '+z' if s > 0 else '-z'
            p.box(3.58, 0.055, 0.012, y=y - 0.012, z=s * (0.264 + 0.186), tile=1, faces={lip: 14})
    return p


def make_wall_shelf():
    """Repisa de pared (2×1, Etapa 20.2): el mueble chico de arranque, de UN solo lado.
    Va con la espalda contra la pared; frente hacia +Z. Repisas: y = 0.15, 0.6, 1.05; z = 0.04
    (igual que createWallShelf). Piezas: zoclo oscuro, tablero perforado atrás, costados de lámina
    verde despintada, tres repisas de metal con su tira de precios y un copete de madera arriba."""
    p = Piece('wall_shelf')
    p.box(1.9, 0.15, 0.46, z=0.0, tile=3, faces={'+y': 1})  # zoclo
    p.box(1.84, 1.55, 0.04, y=0.15, z=-0.2, tile=0, faces={'+z': 2})  # tablero perforado (solo de frente)
    for sx in (-0.93, 0.93):
        p.box(0.05, 1.62, 0.46, x=sx, tile=0)  # costados
    for y in (0.15, 0.6, 1.05):
        p.box(1.8, 0.04, 0.36, y=y, z=0.04, tile=1)
        p.box(1.8, 0.055, 0.012, y=y - 0.012, z=0.04 + 0.186, tile=1, faces={'+z': 14})  # tira de precios
    p.box(1.9, 0.16, 0.05, y=1.62, z=-0.19, tile=15)  # copete de madera
    p.box(1.94, 0.03, 0.08, y=1.78, z=-0.18, tile=5)  # moldura de arriba
    return p


def make_rep_dolly():
    """Diablito del agente de productos (Etapa 20.2). Frente hacia +Z (la calle).
    Dos largueros de metal, pala abajo, dos ruedas atrás (octágono de dos cajas), manija arriba
    y tres cajas de cartón de distinto tamaño (la de arriba un poco chueca). El letrero es de código."""
    p = Piece('rep_dolly')
    for x in (-0.22, 0.22):
        p.box(0.04, 1.25, 0.04, x=x, y=0.06, z=-0.18, tile=1, rot=(-0.12, 0, 0))  # largueros (un poco inclinados)
    p.box(0.5, 0.025, 0.28, y=0.04, z=-0.02, tile=1)  # pala
    p.box(0.5, 0.04, 0.04, y=0.62, z=-0.24, tile=1)  # travesaño
    p.box(0.52, 0.05, 0.05, y=1.27, z=-0.33, tile=5)  # manija
    for x in (-0.3, 0.3):
        for a in (0.0, math.pi / 4):
            p.box(0.22, 0.22, 0.05, x=x, y=0.0, z=-0.2, tile=3, rot=(0, 0, a))
        p.box(0.06, 0.06, 0.07, x=x, y=0.08, z=-0.2, tile=1)
    carton(p, 0.46, 0.3, 0.3, 0, 0.065, 0.0, 0.0)
    carton(p, 0.42, 0.26, 0.28, 0.01, 0.365, -0.01, 0.06)
    carton(p, 0.34, 0.2, 0.24, -0.02, 0.625, 0.0, -0.12)
    return p


def make_cleaning_cart():
    """Carrito de limpieza junto a la compu (feedback 2026-12-17). 1×1, frente hacia +Z (el cajero).
    Al darle clic se entra a limpiar. Izquierda: cubeta roja con exprimidor y trapeador; derecha: caja azul
    de plástico con dos repisas (trapos de cuadritos, botes con atomizador, rollos de papel) y una bolsa verde
    enrollada arriba. Base de metal con cuatro rueditas y manija atrás. La escoba va recargada a un lado."""
    p = Piece('cleaning_cart')
    # Base de metal y rueditas (octágono de dos cajas, como el diablito)
    p.box(0.74, 0.035, 0.46, y=0.075, tile=1)
    for x in (-0.31, 0.31):
        for z in (-0.17, 0.17):
            for a in (0.0, math.pi / 4):
                p.box(0.075, 0.075, 0.035, x=x, y=0.0, z=z, tile=3, rot=(0, math.pi / 2, a))
            p.box(0.03, 0.05, 0.03, x=x, y=0.05, z=z, tile=1)  # horquilla
    # Caja azul de plástico (derecha), abierta al frente
    cx, cw, cd = 0.17, 0.38, 0.42
    p.box(cw, 0.03, cd, x=cx, y=0.11, tile=17)  # piso
    p.box(cw, 0.74, 0.03, x=cx, y=0.11, z=-cd / 2 + 0.015, tile=17)  # espalda
    for sx in (-1, 1):
        p.box(0.03, 0.74, cd, x=cx + sx * (cw / 2 - 0.015), y=0.11, tile=17)  # costados
    p.box(cw, 0.03, cd, x=cx, y=0.45, tile=17)  # repisa de en medio
    p.box(cw + 0.02, 0.035, cd + 0.02, x=cx, y=0.85, tile=17)  # tapa
    p.box(cw + 0.02, 0.03, 0.02, x=cx, y=0.45, z=cd / 2, tile=1)  # orilla de metal de la repisa
    # Abajo: trapos de cuadritos doblados y un rollo de papel
    p.box(0.16, 0.05, 0.2, x=cx - 0.08, y=0.14, z=0.02, tile=24)
    p.box(0.16, 0.05, 0.2, x=cx - 0.07, y=0.19, z=0.01, tile=24, rot=(0, 0.12, 0))
    p.prism(0.055, 0.055, 0.16, seg=8, x=cx + 0.1, y=0.14, z=0.03, tile=19)
    # En medio: dos botes con atomizador (cuerpo verde y crema, gatillo rojo)
    for (bx, t) in ((cx - 0.08, 18), (cx + 0.08, 19)):
        p.prism(0.045, 0.05, 0.2, seg=8, x=bx, y=0.48, z=0.03, tile=t)
        p.box(0.05, 0.05, 0.06, x=bx, y=0.68, z=0.04, tile=9)
        p.box(0.02, 0.03, 0.04, x=bx, y=0.66, z=0.085, tile=9)
    # Arriba: bolsa de basura verde enrollada y un trapo colgando del borde
    p.box(0.28, 0.09, 0.14, x=cx - 0.02, y=0.885, z=-0.06, tile=18, rot=(0, 0.1, 0))
    p.box(0.1, 0.2, 0.012, x=cx - cw / 2 + 0.06, y=0.66, z=cd / 2 + 0.012, tile=24, rot=(0.05, 0, 0.06))
    # Manija de metal atrás (U)
    for x in (-0.3, 0.33):
        p.box(0.03, 0.88, 0.03, x=x, y=0.11, z=-0.23, tile=1)
    p.box(0.66, 0.035, 0.035, x=0.015, y=0.99, z=-0.23, tile=5)
    # Cubeta roja (izquierda) con agua y exprimidor
    bx, bz = -0.19, 0.04
    p.prism(0.16, 0.135, 0.3, seg=10, x=bx, y=0.11, z=bz, tile=9, open_top=True)
    p.prism(0.15, 0.15, 0.005, seg=10, x=bx, y=0.36, z=bz, tile=17)  # agua (azul)
    p.box(0.3, 0.025, 0.025, x=bx, y=0.4, z=bz - 0.12, tile=3)  # asa
    p.box(0.16, 0.13, 0.13, x=bx, y=0.36, z=bz - 0.06, tile=3)  # exprimidor
    p.box(0.03, 0.26, 0.03, x=bx + 0.07, y=0.45, z=bz - 0.12, tile=1, rot=(-0.35, 0, 0))  # palanca
    p.box(0.07, 0.03, 0.03, x=bx + 0.07, y=0.69, z=bz - 0.2, tile=5)
    # Trapeador: palo de madera recargado en la manija, mechudo dentro de la cubeta
    p.box(0.028, 1.1, 0.028, x=bx - 0.02, y=0.32, z=bz + 0.02, tile=15, rot=(-0.16, 0, 0.1))
    p.prism(0.09, 0.07, 0.08, seg=8, x=bx - 0.02, y=0.3, z=bz + 0.02, tile=19)
    # Escoba recargada en el costado derecho
    ex = cx + cw / 2 + 0.03
    p.box(0.025, 1.05, 0.025, x=ex, y=0.2, z=0.08, tile=15, rot=(0.0, 0, -0.08))
    p.box(0.05, 0.16, 0.2, x=ex + 0.01, y=0.04, z=0.08, tile=21)  # cerdas de mimbre
    p.box(0.05, 0.04, 0.2, x=ex + 0.01, y=0.2, z=0.08, tile=9)  # amarre rojo
    return p


# ------------------------------------------------------------- Ropa de los vendedores (Etapa 20.2)
# Los vendedores usan el MISMO frijolito que los clientes (characters/customer.glb), con ropa encima.
# Medidas del personaje ya escalado a 1.5 m, parado en el origen y mirando a +Z (las toma de su malla):
BODY_CY, BODY_RY, BODY_R = 0.7225, 0.4176, 0.259  # cuerpo: elipsoide (centro y, radio alto, radio)
HEAD_CY, HEAD_R = 1.328, 0.171                    # cabeza: esfera
# En el juego cada pieza se pega a un hueso (cabeza o espalda) y se mueve con la animación.


def ellipsoid_band(p, y0, y1, a0, a1, off, tile, cy=BODY_CY, ry=BODY_RY, rr=BODY_R, seg=18, rows=4):
    """Tira de tela pegada a un elipsoide: alturas y0..y1, ángulos a0..a1 (0 = frente, +X a la derecha).
    off = separación de la piel (que no se encime). Es una "cáscara" de una cara, como una prenda."""
    p._gid += 1
    su, sv = TILES[tile][1] or (1.0, 1.0)

    def r_at(y):
        t = (y - cy) / ry
        return rr * math.sqrt(max(0.0, 1 - t * t)) + off

    na = max(1, round(seg * (a1 - a0) / (2 * math.pi)))
    ys = [y0 + (y1 - y0) * k / rows for k in range(rows + 1)]
    for j in range(rows):
        ya, yb = ys[j], ys[j + 1]
        ra, rb = r_at(ya), r_at(yb)
        v0 = (ya / sv) % 1
        v1 = min(1, v0 + (yb - ya) / sv)
        for i in range(na):
            b0 = a0 + (a1 - a0) * i / na
            b1 = a0 + (a1 - a0) * (i + 1) / na
            pts = [
                (math.sin(b0) * ra, ya, math.cos(b0) * ra),
                (math.sin(b1) * ra, ya, math.cos(b1) * ra),
                (math.sin(b1) * rb, yb, math.cos(b1) * rb),
                (math.sin(b0) * rb, yb, math.cos(b0) * rb),
            ]
            u0 = ((b0 - a0) * rr / su) % 1
            u1 = min(1, u0 + (b1 - b0) * max(ra, rb) / su)
            p._quad(pts, [tile_uv(tile, u0, v0), tile_uv(tile, u1, v0), tile_uv(tile, u1, v1), tile_uv(tile, u0, v1)])


def head_band(p, y0, y1, a0, a1, off, tile, rows=3):
    ellipsoid_band(p, y0, y1, a0, a1, off, tile, cy=HEAD_CY, ry=HEAD_R, rr=HEAD_R, seg=16, rows=rows)


def body_z(y, x=0.0, off=0.0):
    """Qué tan adelante está la panza (z) a esa altura y, para pegar cosas al frente."""
    t = (y - BODY_CY) / BODY_RY
    r = BODY_R * math.sqrt(max(0.0, 1 - t * t)) + off
    return math.sqrt(max(0.0, r * r - x * x))


def make_chuy_head():
    """Don Chuy, cabeza: sombrero de palma (ala ancha con la orilla levantada, copa y listón rojo)
    y un bigotote de cepillo con las puntas caídas. Origen = pies del personaje; se pega al hueso Head."""
    p = Piece('chuy_head')
    top = HEAD_CY + HEAD_R  # coronilla (1.499)
    brim_y = top - 0.075
    p.prism(0.31, 0.3, 0.022, seg=14, y=brim_y, tile=21)                    # ala
    p.prism(0.335, 0.31, 0.04, seg=14, y=brim_y + 0.022, tile=21, open_top=True)  # orilla levantada
    p.prism(0.115, 0.15, 0.14, seg=10, y=brim_y + 0.02, tile=21, cap=21)     # copa
    p.prism(0.142, 0.152, 0.035, seg=10, y=brim_y + 0.025, tile=9, open_top=True)  # listón rojo
    # Bigote: tres bloques que siguen la curva de la cara + dos puntas caídas.
    my = HEAD_CY - 0.05
    zf = math.sqrt(HEAD_R ** 2 - 0.05 ** 2)
    p.box(0.07, 0.034, 0.03, y=my, z=zf + 0.004, tile=5)
    for sx in (-1, 1):
        p.box(0.05, 0.03, 0.03, x=sx * 0.05, y=my - 0.004, z=zf - 0.012, tile=5, rot=(0, sx * 0.5, sx * -0.25))
        p.box(0.022, 0.05, 0.022, x=sx * 0.078, y=my - 0.045, z=zf - 0.03, tile=5, rot=(0, sx * 0.7, sx * 0.15))
    return p


def make_chuy_body():
    """Don Chuy, cuerpo: mandil de cuadritos (falda + peto con bolsa), cintas a la cintura
    y paliacate rojo al cuello con su nudo al frente. Se pega al hueso Espalda."""
    p = Piece('chuy_body')
    ellipsoid_band(p, 0.36, 0.74, -1.25, 1.25, 0.012, 24, rows=5)   # falda del mandil
    ellipsoid_band(p, 0.74, 0.98, -0.55, 0.55, 0.014, 24, rows=3)   # peto
    ellipsoid_band(p, 0.735, 0.765, 0, 2 * math.pi, 0.02, 19, rows=1)  # cinta de la cintura (crema)
    ellipsoid_band(p, 0.36, 0.375, -1.25, 1.25, 0.016, 19, rows=1)  # dobladillo
    # Bolsa del mandil (con un lápiz asomado: vende y apunta).
    zb = body_z(0.55, off=0.022)
    p.box(0.16, 0.1, 0.012, x=0.04, y=0.5, z=zb, tile=24, rot=(-0.33, 0, 0))
    p.box(0.012, 0.07, 0.012, x=0.09, y=0.56, z=zb - 0.006, tile=14, rot=(-0.33, 0, 0.2))
    # Paliacate al cuello y su nudo.
    ellipsoid_band(p, 1.0, 1.085, 0, 2 * math.pi, 0.022, 9, rows=2)
    zn = body_z(1.0, off=0.03)
    p.box(0.09, 0.09, 0.02, y=0.94, z=zn, tile=9, rot=(-0.6, 0, math.pi / 4))
    p.box(0.035, 0.035, 0.03, y=1.0, z=zn + 0.005, tile=9)
    return p


def make_rep_head():
    """Agente, cabeza: copete engominado (casquete + mechón al frente) y lentes de armazón grueso."""
    p = Piece('rep_head')
    head_band(p, HEAD_CY + 0.06, HEAD_CY + HEAD_R, 0, 2 * math.pi, 0.012, 5, rows=3)  # casquete de pelo
    head_band(p, HEAD_CY - 0.02, HEAD_CY + 0.06, 1.2, 2 * math.pi - 1.2, 0.012, 5, rows=2)  # nuca y patillas
    # Copete: dos bloques encimados que salen hacia la frente (ladeado, como recién peinado con gel).
    p.box(0.17, 0.05, 0.1, x=-0.015, y=HEAD_CY + 0.1, z=0.11, tile=5, rot=(0.55, 0.1, 0.1))
    p.box(0.12, 0.04, 0.07, x=-0.03, y=HEAD_CY + 0.125, z=0.145, tile=5, rot=(0.8, 0.15, 0.15))
    # Lentes: dos marcos cuadrados (4 barritas c/u), puente y patitas hacia las orejas.
    ly = HEAD_CY + 0.005
    for sx in (-1, 1):
        cx = sx * 0.058
        zf = math.sqrt(max(0.0, HEAD_R ** 2 - cx * cx)) + 0.006
        ry = sx * -0.34
        for (w, h, x, y) in ((0.075, 0.012, cx, ly + 0.025), (0.075, 0.012, cx, ly - 0.037), (0.012, 0.062, cx - 0.032, ly - 0.031), (0.012, 0.062, cx + 0.032, ly - 0.031)):
            p.box(w, h, 0.012, x=x, y=y, z=zf, tile=5, rot=(0, ry, 0))
        p.box(0.012, 0.012, 0.15, x=sx * 0.155, y=ly + 0.02, z=0.04, tile=5, rot=(0, sx * 0.25, 0))  # patita
    p.box(0.03, 0.01, 0.012, y=ly + 0.012, z=HEAD_R + 0.006, tile=5)  # puente
    return p


def make_rep_body():
    """Agente, cuerpo: saco de raya de gis abotonado abajo y abierto en V arriba (se ve la camisa),
    corbata roja, dos botones, solapas y gafete con listón. Se pega al hueso Espalda."""
    p = Piece('rep_body')
    v = 0.42  # medio ancho de la V del cuello (radianes)
    ellipsoid_band(p, 0.40, 0.80, 0, 2 * math.pi, 0.014, 25, rows=5)          # saco abajo (cerrado)
    ellipsoid_band(p, 0.80, 1.08, v, 2 * math.pi - v, 0.014, 25, rows=4)      # saco arriba (abierto en V)
    ellipsoid_band(p, 0.80, 1.08, -v, v, 0.008, 19, rows=4)                   # camisa
    ellipsoid_band(p, 0.40, 0.42, 0, 2 * math.pi, 0.018, 3, rows=1)           # dobladillo oscuro
    # Solapas: dos tiras inclinadas sobre la orilla de la V.
    for sx in (-1, 1):
        x = sx * 0.075
        p.box(0.03, 0.26, 0.012, x=x, y=0.8, z=body_z(0.93, x, 0.024), tile=3, rot=(-0.32, sx * 0.3, sx * -0.28))
    # Corbata: nudo + cuerpo que baja pegado a la camisa y se mete al saco.
    p.box(0.045, 0.04, 0.03, y=1.03, z=body_z(1.05, off=0.012), tile=26)
    p.box(0.055, 0.2, 0.012, y=0.82, z=body_z(0.92, off=0.02), tile=26, rot=(-0.3, 0, 0))
    for y in (0.6, 0.7):
        p.box(0.025, 0.025, 0.012, y=y, z=body_z(y + 0.012, off=0.022), tile=5)  # botones
    # Gafete en el pecho izquierdo (del personaje) con su listón.
    gx = -0.11
    gz = body_z(0.92, gx, 0.026)
    p.box(0.07, 0.05, 0.008, x=gx, y=0.86, z=gz, tile=19, rot=(-0.3, -0.45, 0))
    p.box(0.07, 0.012, 0.009, x=gx, y=0.9, z=gz + 0.002, tile=9, rot=(-0.3, -0.45, 0))
    return p


def make_rep_briefcase():
    """Portafolio de piel parado junto al agente: caja, orilla cosida, broches de metal y asa."""
    p = Piece('rep_briefcase')
    p.box(0.36, 0.27, 0.1, tile=27)
    p.box(0.37, 0.02, 0.105, y=0.17, tile=3)  # costura / tapa
    for sx in (-1, 1):
        p.box(0.035, 0.03, 0.012, x=sx * 0.1, y=0.165, z=0.055, tile=1)  # broches
        p.box(0.02, 0.06, 0.03, x=sx * 0.06, y=0.27, tile=3)  # postes del asa
    p.box(0.14, 0.022, 0.032, y=0.32, tile=3)  # asa
    return p


def make_fridge():
    """Refrigerador de puertas de vidrio (2×1). Repisas: y = 0.25…1.45 (+0.03), z ≈ 0.36."""
    p = Piece('fridge')
    for sx in (-0.92, 0.92):
        p.box(0.06, 2.1, 1.05, x=sx, z=0.1, tile=4)
    p.box(1.78, 2.1, 0.05, z=-0.4, tile=4)
    p.box(1.78, 0.18, 1.0, z=0.1, tile=3, faces={'+z': 12})
    p.box(1.78, 0.02, 0.95, y=0.18, z=0.07, tile=5)
    p.box(1.9, 0.26, 1.07, y=1.84, z=0.1, tile=4, faces={'+z': 13})
    p.box(1.74, 1.62, 0.02, y=0.2, z=-0.37, mat=1, tile=4)  # panel de luz (material brillante)
    for y in (0.25, 0.65, 1.05, 1.45):
        p.box(1.78, 0.03, 0.5, y=y, z=0.3, tile=1)
    # Etapa 16: las puertas de vidrio son piezas aparte (fridge_door_l / _r) para abrirlas al reponer.
    return p


def make_fridge_door(side):
    """Puerta de vidrio del refri con la bisagra en el origen (x = 0, z = 0).
    side = -1: puerta izquierda (crece hacia +x); +1: derecha (crece hacia -x).
    En el juego la bisagra va en (side * 0.89, 0, 0.6) del refri; el vidrio se agrega en código."""
    p = Piece('fridge_door_l' if side < 0 else 'fridge_door_r')
    s = -side  # hacia dónde crece la puerta
    for ex in (0.025, 0.865):  # largueros (el de la bisagra y el de la manija)
        p.box(0.05, 1.66, 0.05, x=s * ex, y=0.17, tile=5)
    p.box(0.89, 0.05, 0.05, x=s * 0.445, y=0.17, tile=5)
    p.box(0.89, 0.05, 0.05, x=s * 0.445, y=1.78, tile=5)
    p.box(0.035, 0.45, 0.05, x=s * 0.80, y=0.8, z=0.04, tile=1)  # manija junto a la orilla libre
    return p


def make_computer_desk():
    """Escritorio de la computadora (1×1, frente a +Z, cubierta en y = 0.95) junto a la caja.
    Monitor de bulbo, teclado, mouse, CPU abajo y un vaso con lápices. La pantalla (que se prende)
    la pone el juego: centro (-0.08, 1.185, 0.082), 0.33 × 0.245 m (ver Computer.js)."""
    p = Piece('computer_desk')
    # Mueble de madera
    p.box(0.9, 0.06, 0.56, tile=3)
    for sx in (-0.46, 0.46):
        p.box(0.04, 0.84, 0.6, x=sx, y=0.06, tile=15)
    p.box(0.88, 0.84, 0.03, y=0.06, z=-0.285, tile=15)
    p.box(0.42, 0.03, 0.55, x=-0.22, y=0.45, tile=15)  # repisa izquierda
    p.box(0.03, 0.84, 0.55, y=0.06, tile=15)  # división al centro
    p.box(0.98, 0.05, 0.64, y=0.9, tile=8)  # cubierta
    # Hueco de los cajones a la derecha (Etapa 17): los cajones son piezas aparte (desk_drawer) que el juego
    # mete aquí y abre con clic. Aquí solo van las repisas donde se apoyan.
    for y in (0.6, 0.32):
        p.box(0.42, 0.02, 0.55, x=0.235, y=y, tile=15)
    # CPU (torre) abajo a la izquierda, con su rejilla y la ranura del disquete
    p.box(0.2, 0.36, 0.46, x=-0.23, y=0.06, z=0.02, tile=19, faces={'+z': 12})
    p.box(0.12, 0.012, 0.01, x=-0.23, y=0.35, z=0.255, tile=3)
    # Monitor de bulbo
    mx = -0.08
    p.box(0.22, 0.025, 0.2, x=mx, y=0.95, z=-0.04, tile=19)  # base
    p.box(0.08, 0.05, 0.08, x=mx, y=0.975, z=-0.04, tile=19)  # cuello
    p.box(0.3, 0.27, 0.22, x=mx, y=1.04, z=-0.2, tile=19)  # bulbo (atrás)
    p.box(0.44, 0.36, 0.16, x=mx, y=1.01, z=0.0, tile=19)  # carcasa del frente (cara en z = 0.08)
    p.box(0.36, 0.275, 0.004, x=mx, y=1.0475, z=0.081, tile=3)  # marco oscuro de la pantalla
    p.box(0.1, 0.014, 0.004, x=mx - 0.12, y=1.022, z=0.081, tile=1)  # placa de la marca
    # Teclado inclinado y mouse
    p.box(0.4, 0.025, 0.14, x=mx, y=0.95, z=0.2, rot=(0.06, 0, 0), tile=19, faces={'+y': 10})
    p.box(0.19, 0.006, 0.16, x=0.27, y=0.95, z=0.18, tile=3)  # tapete
    p.box(0.05, 0.026, 0.08, x=0.27, y=0.956, z=0.19, tile=19)
    # Vaso con lápices (feedback 2026-12-17: se pasa a la izquierda; a la derecha va la radio, pieza desk_radio)
    p.prism(0.04, 0.036, 0.1, seg=8, x=-0.4, y=0.95, z=-0.15, tile=9, open_top=True)
    for (dx, dz, rz, t) in ((-0.012, 0.0, 0.12, 18), (0.012, 0.01, -0.1, 17), (0.0, -0.014, 0.04, 15)):
        p.box(0.012, 0.17, 0.012, x=-0.4 + dx, y=0.96, z=-0.15 + dz, rot=(0, 0, rz), tile=t)
    return p


def make_desk_radio():
    """Radio de mesa sobre el escritorio de la compu (feedback 2026-12-17). Origen al centro de la base,
    frente hacia +Z. Caja de madera gastada con frente crema, bocina de rejilla a la izquierda, carátula con
    aguja roja y dos perillas a la derecha, asa de metal y antena inclinada. La lucecita de encendido y el
    rebote al ritmo los pone el juego (Radio.js)."""
    p = Piece('desk_radio')
    w, h, d = 0.27, 0.15, 0.11
    # Caja de madera con la tapa un poco más angosta (orilla redondeada low poly) y dos patitas
    p.box(w, h, d, y=0.012, tile=15)
    p.box(w - 0.02, 0.014, d - 0.016, y=0.012 + h, tile=15)
    for fx in (-0.1, 0.1):
        p.box(0.04, 0.012, d - 0.02, x=fx, y=0.0, tile=3)
    # Frente crema
    fz = d / 2
    p.box(w - 0.024, h - 0.026, 0.006, y=0.025, z=fz, tile=19)
    # Bocina: rejilla oscura con cuatro tablitas de madera
    gx = -0.062
    p.box(0.108, 0.098, 0.006, x=gx, y=0.036, z=fz + 0.004, tile=12)
    for i in range(4):
        p.box(0.104, 0.01, 0.006, x=gx, y=0.046 + i * 0.022, z=fz + 0.008, tile=15)
    # Carátula: marco, papel crema con rayitas y aguja roja
    dx = 0.065
    p.box(0.106, 0.048, 0.006, x=dx, y=0.09, z=fz + 0.004, tile=5)
    p.box(0.094, 0.036, 0.006, x=dx, y=0.096, z=fz + 0.007, tile=19)
    for i in range(7):  # rayitas de las estaciones
        p.box(0.003, 0.012 if i % 2 else 0.007, 0.003, x=dx - 0.036 + i * 0.012, y=0.112, z=fz + 0.011, tile=3)
    p.box(0.004, 0.034, 0.004, x=dx + 0.012, y=0.097, z=fz + 0.011, tile=9)
    # Dos perillas octagonales (dos cajas giradas)
    for kx in (dx - 0.026, dx + 0.026):
        for a in (0.0, math.pi / 4):
            p.box(0.03, 0.03, 0.018, x=kx, y=0.038, z=fz + 0.004, rot=(0, 0, a), tile=3)
        p.box(0.004, 0.012, 0.004, x=kx, y=0.058, z=fz + 0.014, tile=19)  # marquita
    # Asa de metal arriba
    for hx in (-0.085, 0.085):
        p.box(0.012, 0.04, 0.012, x=hx, y=0.012 + h + 0.014, tile=1)
    p.box(0.182, 0.012, 0.014, x=0.0, y=0.012 + h + 0.05, tile=1)
    # Antena inclinada atrás a la derecha, con bolita en la punta
    p.box(0.008, 0.24, 0.008, x=0.11, y=0.012 + h, z=-0.035, rot=(0, 0, -0.45), tile=1)
    p.box(0.016, 0.016, 0.016, x=0.11 + 0.12 * math.sin(0.45), y=0.012 + h + 0.12 + 0.12 * math.cos(0.45) - 0.008, z=-0.035, tile=9)
    return p


def make_desk_drawer():
    """Cajón del escritorio (Etapa 17). Origen: abajo al centro de la caja; el frente queda en z = +0.25.
    Es una caja de verdad (fondo, lados, espalda) para que al abrirlo se vea lo que tiene adentro."""
    p = Piece('desk_drawer')
    p.box(0.36, 0.015, 0.47, y=0.0, z=0.0, tile=15)  # fondo
    for sx in (-0.18, 0.18):
        p.box(0.015, 0.16, 0.47, x=sx, y=0.0, tile=15)  # lados
    p.box(0.36, 0.16, 0.015, y=0.0, z=-0.235, tile=15)  # espalda
    p.box(0.4, 0.24, 0.02, y=-0.02, z=0.25, tile=17)  # frente azul gastado
    p.box(0.12, 0.025, 0.03, y=0.14, z=0.27, tile=1)  # jaladera de metal
    return p


def make_notebook_prop():
    """Libreta de espiral sobre el mostrador. Origen: abajo al centro; lomo con espiral hacia -X.
    Etapa 18 ("que sea una libreta tal cual"): se arma como una de verdad —
      · pastas rojas y, entre ellas, el canto de las hojas en capas crema/blanco (se ven las hojitas);
      · espiral de alambre: cada aro abraza la orilla (arriba, por fuera y por abajo) y entra en un hoyito;
      · etiqueta con renglones, liga negra para cerrarla, separador verde que cuelga y lápiz con goma.
    Al darle clic el juego abre la libreta de papel (Notebook.js)."""
    p = Piece('notebook_prop')
    W, D = 0.22, 0.29
    p.box(W, 0.005, D, tile=9)  # pasta de atrás
    y = 0.005
    for i in range(6):  # hojas: capas un poquito más angostas que la pasta, alternando tono
        p.box(W - 0.012, 0.0028, D - 0.01, x=0.004, y=y, tile=19 if i % 2 else 4)
        y += 0.0028
    top = y + 0.005
    p.box(W, 0.005, D, y=y, tile=9)  # pasta de enfrente
    # Etiqueta crema con renglones azules
    p.box(0.12, 0.0015, 0.075, x=0.02, y=top, z=-0.06, tile=19)
    for k in range(3):
        p.box(0.095, 0.0008, 0.003, x=0.022, y=top + 0.0015, z=-0.08 + k * 0.02, tile=17)
    # Liga negra a lo largo (y su vuelta por las orillas)
    p.box(0.01, 0.0018, D + 0.004, x=0.08, y=top, tile=3)
    for sz in (-1, 1):
        p.box(0.01, top + 0.003, 0.0025, x=0.08, y=-0.0015, z=sz * (D / 2 + 0.0012), tile=3)
    # Separador de listón verde que se asoma y cuelga por abajo
    p.box(0.012, 0.0012, 0.05, x=-0.03, y=y - 0.001, z=D / 2 + 0.02, tile=18)
    # Espiral: 12 aros de alambre que abrazan el lomo
    edge = -W / 2
    for i in range(12):
        z = -D / 2 + 0.022 + i * (D - 0.044) / 11
        p.box(0.006, 0.0012, 0.006, x=edge + 0.016, y=top, z=z, tile=3)  # hoyito en la pasta
        p.box(0.02, 0.003, 0.004, x=edge + 0.006, y=top, z=z, tile=1)  # pasa por arriba
        p.box(0.004, top + 0.006, 0.004, x=edge - 0.004, y=-0.003, z=z, tile=1)  # por fuera
        p.box(0.016, 0.003, 0.004, x=edge + 0.004, y=-0.003, z=z, tile=1)  # por abajo
    # Lápiz (cuerpo verde, casquillo de metal, goma roja, punta de madera y grafito), en diagonal encima
    R = rot_matrix(0, 0.55, 0)
    origin = np.array([0.035, top, 0.04])

    def pen(pt):
        return R @ pt + origin

    p.box(0.012, 0.011, 0.15, z=0.0, tile=18, xform=pen)
    p.box(0.0125, 0.0115, 0.016, z=-0.083, tile=1, xform=pen)
    p.box(0.011, 0.01, 0.018, z=-0.1, tile=9, xform=pen)
    p.box(0.009, 0.008, 0.016, y=0.0015, z=0.083, tile=15, xform=pen)
    p.box(0.004, 0.004, 0.008, y=0.0035, z=0.095, tile=3, xform=pen)
    return p


def make_counter():
    """Mostrador (3×1) con caja registradora. Cubierta en y = 1.01 (igual que createCounter)."""
    p = Piece('counter')
    p.box(2.84, 0.08, 0.74, tile=3)
    p.box(2.9, 0.87, 0.8, y=0.08, tile=9)
    for x in (-1.43, -0.48, 0.48, 1.43):
        p.box(0.05, 0.87, 0.02, x=x, y=0.08, z=0.41, tile=5)
    p.box(2.9, 0.05, 0.02, y=0.55, z=0.41, tile=4)
    p.box(3.0, 0.06, 0.92, y=0.95, tile=8)
    p.box(0.32, 0.06, 0.22, x=-1.18, y=1.01, z=-0.2, tile=6)  # bolsas de papel

    # Caja registradora: se arma con el teclado hacia +Z y se gira 180° (queda hacia el cajero, −Z).
    # Etapa 14: más cerca del centro y girada hacia el cajero, para que la pantalla se vea desde la vista del mostrador.
    R = rot_matrix(0, math.pi + 0.6, 0)
    origin = np.array([0.68, 1.01, -0.2])

    def reg(pt):
        return R @ pt + origin

    p.box(0.5, 0.14, 0.42, tile=3, xform=reg)
    p.box(0.44, 0.012, 0.005, y=0.05, z=0.212, tile=5, xform=reg)
    p.box(0.36, 0.05, 0.2, y=0.14, z=0.05, tile=3, faces={'+y': 10}, xform=reg)
    # Pantalla en un brazo elevado (como las cajas de hoy): se ve desde la vista del mostrador sin tapar la charola.
    # Centro de la pantalla en (0.16, 0.42, -0.12) local, girada (-0.12, 0.25) — igual que RegisterScreen.js.
    p.box(0.07, 0.025, 0.07, x=0.16, y=0.14, z=-0.16, tile=3, xform=reg)
    p.box(0.035, 0.19, 0.035, x=0.16, y=0.16, z=-0.16, tile=3, xform=reg)
    p.box(0.36, 0.24, 0.04, x=0.16, y=0.30, z=-0.12, rot=(-0.12, 0.25, 0), tile=3, faces={'+z': 11}, xform=reg)
    return p


def carton(p, w, h, d, x, y, z, ry=0.0):
    rot = (0, ry, 0)
    p.box(w, h, d, x=x, y=y, z=z, rot=rot, tile=6, faces={'+y': 7})


def make_supplier_crates():
    """Tarima con cajas de cartón (decoración de afuera)."""
    p = Piece('supplier_crates')
    for z in (-0.4, 0, 0.4):
        p.box(1.2, 0.02, 0.12, z=z, tile=15)
    for x in (-0.5, 0, 0.5):
        for z in (-0.4, 0, 0.4):
            p.box(0.12, 0.07, 0.12, x=x, y=0.02, z=z, tile=15)
    for z in (-0.42, -0.21, 0, 0.21, 0.42):
        p.box(1.2, 0.025, 0.15, y=0.09, z=z, tile=15)
    top = 0.115
    carton(p, 0.55, 0.43, 0.42, -0.3, top, -0.2, 0.03)
    carton(p, 0.55, 0.43, 0.42, 0.3, top, -0.2, -0.05)
    carton(p, 0.55, 0.43, 0.42, -0.3, top, 0.25, 0.06)
    carton(p, 0.55, 0.43, 0.42, 0.3, top, 0.25, -0.02)
    carton(p, 0.5, 0.36, 0.4, 0.02, top + 0.43, 0.02, 0.22)
    return p


def make_carton():
    """Caja de cartón suelta (1 × 0.75 × 0.9 relativo; el juego la escala)."""
    p = Piece('carton')
    carton(p, 0.2, 0.15, 0.18, 0, -0.075, 0)  # centrada en el origen
    return p


def make_snack_rack():
    """Estante de papitas (2×1). Repisas planas: y = 0.2…1.25 (+0.03), z = 0.02 (igual que createSnackRack)."""
    p = Piece('snack_rack')
    for sx in (-0.85, 0.85):
        p.box(0.06, 1.6, 0.6, x=sx, tile=9)
    p.box(1.64, 0.1, 0.56, tile=3)
    p.box(1.64, 1.25, 0.02, y=0.15, z=-0.27, tile=12)
    p.box(1.76, 0.35, 0.04, y=1.55, z=-0.28, tile=9, faces={'+z': 20, '-z': 20})
    for y in (0.2, 0.55, 0.9, 1.25):
        p.box(1.64, 0.03, 0.5, y=y, z=0.02, tile=1)
        p.box(1.64, 0.05, 0.012, y=y - 0.01, z=0.27, tile=1, faces={'+z': 14})
    return p


def make_produce_stand():
    """
    Puesto de frutas y verduras (2×1): dos escalones de madera con 3 canastas de mimbre cada uno.
    Canastas: escalón de enfrente y = 0.55, z = 0.2 · de atrás y = 0.95, z = -0.22 (igual que createProduceStand).
    """
    p = Piece('produce_stand')
    W = 1.9
    # Costados de tablas (escalonados)
    for sx in (-0.93, 0.93):
        p.box(0.05, 0.55, 0.46, x=sx, z=0.2, tile=15)
        p.box(0.05, 0.95, 0.44, x=sx, z=-0.22, tile=15)
        p.box(0.06, 1.62, 0.06, x=sx, z=-0.41, tile=5)  # poste del pizarrón
    # Frentes de tablas
    for y in (0.04, 0.2, 0.36):
        p.box(W - 0.06, 0.14, 0.03, y=y, z=0.43, tile=15)
    for y in (0.6, 0.76):
        p.box(W - 0.06, 0.14, 0.03, y=y, z=0.0, tile=15)
    # Escalones
    p.box(W - 0.06, 0.03, 0.46, y=0.52, z=0.2, tile=15)
    p.box(W - 0.06, 0.03, 0.44, y=0.92, z=-0.22, tile=15)
    p.box(W - 0.06, 0.9, 0.02, y=0.02, z=-0.43, tile=15)  # fondo
    # Canastas de mimbre
    for (y, z) in ((0.55, 0.2), (0.95, -0.22)):
        for x in (-0.6, 0.0, 0.6):
            p.box(0.56, 0.02, 0.38, x=x, y=y, z=z, tile=21)
            p.box(0.56, 0.13, 0.02, x=x, y=y, z=z + 0.18, tile=21)
            p.box(0.56, 0.13, 0.02, x=x, y=y, z=z - 0.18, tile=21)
            p.box(0.02, 0.13, 0.36, x=x - 0.27, y=y, z=z, tile=21)
            p.box(0.02, 0.13, 0.36, x=x + 0.27, y=y, z=z, tile=21)
    # Pizarrón arriba
    p.box(W, 0.3, 0.03, y=1.32, z=-0.41, tile=15, faces={'+z': 22})
    return p


def make_trash_bin():
    """Bote de basura (1×1): cuerpo octagonal de lámina pintada y tapa oscura."""
    p = Piece('trash_bin')
    p.prism(0.24, 0.2, 0.6, seg=8, tile=18, cap=12)
    p.prism(0.26, 0.26, 0.05, seg=8, y=0.6, tile=5, cap=5)
    p.box(0.14, 0.03, 0.03, y=0.66, tile=1)
    return p


def make_bench():
    """Banca (2×1): tablas de madera y patas de metal. Respaldo en -Z (frente a +Z)."""
    p = Piece('bench')
    for z in (-0.15, 0, 0.15):
        p.box(1.6, 0.05, 0.13, y=0.42, z=z, tile=15)
    for y in (0.58, 0.74):
        p.box(1.6, 0.12, 0.04, y=y, z=-0.21, tile=15)
    for x in (-0.7, 0.7):
        p.box(0.07, 0.42, 0.06, x=x, z=0.16, tile=5)
        p.box(0.07, 0.86, 0.06, x=x, z=-0.18, tile=5)
        p.box(0.07, 0.05, 0.42, x=x, y=0.37, tile=5)
    return p


def make_vendor_cart():
    """Carrito del vendedor ambulante (Etapa 20). Frente hacia +Z (la calle); el vendedor se para atrás.
    Piezas: caja-hielera de lámina blanca con franja roja, tapa de metal, dos ruedas (octágono de dos
    cajas giradas), pata delantera, manubrio, sombrilla roja con fleco crema y cajitas de mercancía.
    El letrero de precios es de código (se dibuja en un canvas)."""
    p = Piece('vendor_cart')
    # Caja-hielera
    p.box(1.2, 0.62, 0.62, y=0.36, tile=4)
    p.box(1.21, 0.12, 0.63, y=0.62, tile=9)  # franja roja
    p.box(1.24, 0.05, 0.66, y=0.98, tile=1)  # tapa de metal
    p.box(0.5, 0.03, 0.3, x=-0.25, y=1.03, z=0.08, tile=1)  # tapa abatible (un poco chueca)
    p.box(0.08, 0.03, 0.04, x=-0.25, y=1.03, z=0.25, tile=5)  # jaladera
    p.box(1.24, 0.04, 0.66, y=0.34, tile=5)  # marco de abajo (tallado y despintado)
    # Ruedas a los lados: dos cajas giradas = octágono; eje de metal
    for x in (-0.64, 0.64):
        for a in (0.0, math.pi / 4):
            p.box(0.36, 0.36, 0.05, x=x, y=0.0, z=-0.08, tile=3, rot=(0, 0, a))
        p.box(0.1, 0.1, 0.07, x=x, y=0.13, z=-0.08, tile=1)  # tapón del eje
    p.box(1.3, 0.035, 0.035, y=0.165, z=-0.08, tile=1)  # eje
    # Pata delantera con su hule
    p.box(0.05, 0.36, 0.05, z=0.24, tile=1)
    p.box(0.09, 0.03, 0.09, z=0.24, tile=3)
    # Manubrio atrás (para empujarlo)
    for x in (-0.45, 0.45):
        p.box(0.04, 0.04, 0.32, x=x, y=0.86, z=-0.45, tile=1)
    p.box(0.94, 0.045, 0.045, y=0.86, z=-0.62, tile=5)
    # Sombrilla: poste, cono rojo y fleco crema
    p.box(0.04, 1.3, 0.04, x=0.48, y=0.98, z=-0.22, tile=1)
    p.prism(0.04, 0.95, 0.32, seg=8, x=0.48, y=2.1, z=-0.22, tile=9)
    p.prism(0.95, 0.97, 0.07, seg=8, x=0.48, y=2.06, z=-0.22, tile=19, open_top=True)
    # Mercancía encima: cajitas de cartón y un garrafón de agua fresca (crema)
    p.box(0.26, 0.16, 0.2, x=0.25, y=1.03, z=-0.12, tile=6)
    p.box(0.22, 0.12, 0.18, x=0.27, y=1.19, z=-0.1, tile=7)
    p.prism(0.1, 0.11, 0.26, seg=8, x=-0.4, y=1.03, z=-0.18, tile=19)
    return p


def make_planter():
    """Maceta (1×1) de tablas de madera; el arbusto se agrega en el juego."""
    p = Piece('planter')
    p.box(0.6, 0.06, 0.6, tile=3)
    for (w, d, x, z) in ((0.6, 0.05, 0, 0.275), (0.6, 0.05, 0, -0.275), (0.05, 0.5, 0.275, 0), (0.05, 0.5, -0.275, 0)):
        for i, y in enumerate((0.04, 0.18, 0.32)):
            p.box(w, 0.13, d, x=x, y=y, z=z, tile=15)
    p.box(0.52, 0.02, 0.52, y=0.4, tile=3)
    for (x, z) in ((0.28, 0.28), (-0.28, 0.28), (0.28, -0.28), (-0.28, -0.28)):
        p.box(0.06, 0.48, 0.06, x=x, z=z, tile=5)
    return p


# ----------------------------------------------------------- Decoración (Etapa 21.2)
# Piso: piezas de 1×1 sobre el Grid (centradas, frente a +Z). Pared: el origen es el CENTRO de la celda pegada
# a la pared; la pared queda en z = -0.75 (orilla de la celda + grosor del muro), así que la pieza se arma
# con la espalda en WALL_Z y a la altura de los ojos.
WALL_Z = -0.74


def clay_pot(p, r_top, r_bottom, h, tile=23, seg=10, y=0.0):
    """Maceta de barro: cuerpo, labio más ancho arriba y tierra adentro."""
    p.prism(r_top, r_bottom, h, seg=seg, y=y, tile=tile, cap=3)
    p.prism(r_top + 0.03, r_top + 0.03, 0.06, seg=seg, y=y + h - 0.06, tile=tile, cap=3)


def leaf(p, length, width, x, y, z, ry, tilt):
    """Hoja de dos cajitas en V (más ancha en medio, punta afilada) inclinada hacia afuera."""
    for i, (w, off) in enumerate(((width, 0.0), (width * 0.55, length * 0.45))):
        dz = math.cos(tilt) * (length * 0.25 + off)
        dy = math.sin(tilt) * (length * 0.25 + off)
        p.box(w, 0.02, length * (0.55 if i == 0 else 0.4), x=x + math.sin(ry) * dz, y=y + dy, z=z + math.cos(ry) * dz,
              tile=29, rot=(-tilt, ry, 0))


def make_deco_monstera():
    """Planta grande (1×1): maceta de barro y hojas grandes que se abren en abanico a distintas alturas.
    Las hojas se inclinan más mientras más abajo están (como una planta de verdad que busca la luz)."""
    p = Piece('deco_monstera')
    clay_pot(p, 0.31, 0.22, 0.5)
    p.box(0.04, 0.95, 0.04, y=0.48, tile=29)  # tallo
    for i in range(10):
        a = i * 2.39  # ángulo dorado: no se enciman
        h = 0.62 + (i % 5) * 0.17
        leaf(p, 0.82 - (i % 5) * 0.07, 0.4, 0, h, 0, a, 0.25 + (4 - i % 5) * 0.11)
    return p


def make_deco_nopal():
    """Nopal en maceta de barro (1×1, Don Chuy): pencas planas una sobre otra, espinitas y tunas rojas."""
    p = Piece('deco_nopal')
    clay_pot(p, 0.24, 0.19, 0.3)
    pads = [  # (ancho, alto, x, y, giro en z, giro en y)
        (0.34, 0.42, 0.0, 0.28, 0.0, 0.0),
        (0.28, 0.34, -0.16, 0.62, 0.5, 0.3),
        (0.28, 0.34, 0.17, 0.6, -0.45, -0.25),
        (0.22, 0.28, -0.25, 0.9, 0.15, 0.5),
        (0.22, 0.27, 0.2, 0.88, -0.2, -0.4),
    ]
    for (w, h, x, y, rz, ry) in pads:
        p.box(w, h, 0.07, x=x, y=y, tile=29, rot=(0, ry, rz))
        p.box(w * 0.7, h * 0.8, 0.075, x=x, y=y + h * 0.1, tile=29, rot=(0, ry, rz + 0.785))  # penca redondeada
    for (x, y, z) in ((-0.06, 0.4, 0.05), (0.08, 0.5, 0.05), (-0.18, 0.75, 0.05), (0.2, 0.72, 0.05), (0.0, 0.62, -0.05)):
        p.box(0.012, 0.012, 0.05, x=x, y=y, z=z, tile=19)  # espinitas
    for (x, y) in ((-0.3, 1.17), (-0.2, 1.19), (0.15, 1.14), (0.27, 1.13)):
        p.box(0.07, 0.09, 0.07, x=x, y=y, tile=9)  # tunas
    return p


def make_deco_catrina():
    """Catrina de barro (1×1, Don Chuy) sobre un banquito de madera: vestido largo rojo con olanes,
    calaverita blanca con ojos hundidos, sombrero ancho azul con flores y bracitos huesudos."""
    p = Piece('deco_catrina')
    p.box(0.5, 0.36, 0.5, tile=15)                       # pedestal de madera
    p.box(0.54, 0.04, 0.54, y=0.36, tile=5)              # tapa del pedestal
    p.prism(0.12, 0.24, 0.62, seg=10, y=0.4, tile=9)     # vestido
    for i, y in enumerate((0.42, 0.56)):
        p.prism(0.26 - i * 0.04, 0.27 - i * 0.04, 0.05, seg=10, y=y, tile=19, open_top=True)  # olanes
    p.box(0.2, 0.18, 0.14, y=0.98, tile=9)               # torso
    p.box(0.07, 0.06, 0.06, y=1.16, tile=19)             # cuello
    p.box(0.17, 0.18, 0.16, y=1.2, tile=19)              # calavera
    for x in (-0.04, 0.04):
        p.box(0.045, 0.05, 0.01, x=x, y=1.29, z=0.081, tile=12)  # ojos
    p.box(0.02, 0.025, 0.01, y=1.25, z=0.081, tile=12)          # nariz
    p.box(0.09, 0.012, 0.01, y=1.22, z=0.081, tile=12)          # dientes
    p.prism(0.26, 0.26, 0.03, seg=12, y=1.37, tile=17)   # ala del sombrero
    p.prism(0.1, 0.11, 0.1, seg=10, y=1.39, tile=17)     # copa
    for (x, z, t) in ((0.1, 0.06, 9), (0.05, 0.1, 18), (-0.08, 0.08, 0), (0.12, -0.03, 18)):
        p.box(0.06, 0.05, 0.06, x=x, y=1.41, z=z, tile=t)  # flores
    for sx in (-1, 1):
        p.box(0.03, 0.22, 0.03, x=sx * 0.13, y=0.86, z=0.03, tile=19, rot=(0.3, 0, sx * 0.25))  # brazos
    return p


def make_deco_frame_arch():
    """Cuadro (pared): pintura del Arco de Tijuana al atardecer, marco de madera con esquinas más gruesas."""
    p = Piece('deco_frame_arch')
    w, h, y = 0.92, 0.66, 1.42
    p.box(w - 0.08, h - 0.08, 0.02, y=y + 0.04, z=WALL_Z + 0.02, tile=3, faces={'+z': 30})  # lienzo
    for (bw, bh, x, yy) in ((w, 0.07, 0, y), (w, 0.07, 0, y + h - 0.07), (0.07, h, -w / 2 + 0.035, y), (0.07, h, w / 2 - 0.035, y)):
        p.box(bw, bh, 0.05, x=x, y=yy, z=WALL_Z + 0.025, tile=15)
    p.box(0.02, 0.02, 0.03, y=y + h + 0.06, z=WALL_Z + 0.015, tile=1)  # clavo
    return p


def make_deco_sign_fio():
    """Letrero (pared) HOY NO FIO / MAÑANA SI: tabla colgada de un clavo con su mecatito en V."""
    p = Piece('deco_sign_fio')
    w, h, y = 0.95, 0.4, 1.5
    p.box(w, h, 0.03, y=y, z=WALL_Z + 0.03, tile=15, faces={'+z': 31}, rot=(0, 0, 0.03))
    p.box(0.025, 0.025, 0.04, y=y + h + 0.24, z=WALL_Z + 0.02, tile=1)  # clavo
    for sx in (-1, 1):
        p.box(0.012, 0.36, 0.012, x=sx * 0.2, y=y + h - 0.04, z=WALL_Z + 0.04, tile=6, rot=(0, 0, sx * 1.0))
    return p


def make_deco_papel_picado():
    """Papel picado (pared, Don Chuy): mecate con banderitas de colores que cuelga en curva."""
    p = Piece('deco_papel_picado')
    y0 = 2.6
    span = 2.1
    n = 7
    colors = (9, 17, 18, 0, 19, 9, 17)
    for i in range(n):
        t = (i + 0.5) / n
        x = -span / 2 + t * span
        sag = 0.12 * (1 - (2 * t - 1) ** 2)  # el mecate cuelga más en medio
        y = y0 - sag
        p.box(0.24, 0.32, 0.008, x=x, y=y - 0.32, z=WALL_Z + 0.06, tile=colors[i], rot=(0.06, 0, (i % 2 - 0.5) * 0.12))
        for k in range(3):  # cortes del papel (rombitos claros, como el papel recortado)
            p.box(0.04, 0.04, 0.01, x=x + (k - 1) * 0.06, y=y - 0.17, z=WALL_Z + 0.066, tile=19, rot=(0, 0, 0.785))
        p.box(0.14, 0.02, 0.01, x=x, y=y - 0.27, z=WALL_Z + 0.066, tile=19)
    for i in range(4):  # mecate en 4 tramos
        t0, t1 = i / 4, (i + 1) / 4
        xa, xb = -span / 2 + t0 * span, -span / 2 + t1 * span
        ya = y0 - 0.12 * (1 - (2 * t0 - 1) ** 2)
        yb = y0 - 0.12 * (1 - (2 * t1 - 1) ** 2)
        L = math.hypot(xb - xa, yb - ya)
        p.box(L, 0.012, 0.012, x=(xa + xb) / 2, y=(ya + yb) / 2, z=WALL_Z + 0.06, tile=6, rot=(0, 0, math.atan2(yb - ya, xb - xa)))
    return p


def make_deco_talavera():
    """Maceta de talavera (banqueta, Don Chuy): tibor azul y blanco con un agave chiquito."""
    p = Piece('deco_talavera')
    p.prism(0.2, 0.18, 0.12, seg=12, tile=28, cap=3)
    p.prism(0.26, 0.2, 0.3, seg=12, y=0.12, tile=28, cap=3)
    p.prism(0.22, 0.26, 0.12, seg=12, y=0.42, tile=28, cap=3)
    p.prism(0.25, 0.25, 0.04, seg=12, y=0.52, tile=17, cap=3)  # labio azul
    for i in range(9):  # agave: pencas puntiagudas
        a = i * 2.39
        p.box(0.07, 0.02, 0.42, x=math.sin(a) * 0.1, y=0.62 + (i % 3) * 0.04, z=math.cos(a) * 0.1, tile=29, rot=(-0.9 + (i % 3) * 0.2, a, 0))
    return p


def make_back_counter():
    """Mueble de preparación (3×1): gabinete, cubierta (y = 0.96) y pared de azulejo.
    Etapa 19 (documento "Vista de servicio"): la pared sube más y lleva arriba a la izquierda la REPISA DE SOPAS
    (las sopas son de código para poder agarrarlas). Los aparatos son piezas aparte (prep_*), que el juego
    coloca encima; sus partes que se mueven (puerta, botones, switch, chorros) también son de código."""
    p = Piece('back_counter')
    W = 2.9
    T = 0.96
    p.box(W, 0.08, 0.6, z=-0.05, tile=3)
    p.box(W, 0.82, 0.65, y=0.08, z=-0.03, tile=3)
    for x in (-0.97, 0, 0.97):
        p.box(0.92, 0.72, 0.02, x=x, y=0.12, z=0.305, tile=17)
        p.box(0.2, 0.04, 0.04, x=x, y=0.72, z=0.33, tile=1)
    p.box(W + 0.05, 0.06, 0.75, y=0.9, tile=8)
    p.box(W, 1.18, 0.04, y=T, z=-0.35, tile=16)  # azulejo hasta arriba de la repisa
    p.box(W + 0.04, 0.04, 0.06, y=T + 1.18, z=-0.34, tile=15)  # remate de madera
    # Repisa de sopas: tabla de madera con su ceja, sobre dos ménsulas de metal
    sx = -0.62
    p.box(1.6, 0.03, 0.22, x=sx, y=T + 0.66, z=-0.22, tile=15)
    p.box(1.6, 0.035, 0.015, x=sx, y=T + 0.66, z=-0.105, tile=15)  # ceja para que no se caigan
    for bx in (-1.3, 0.06):
        p.box(0.025, 0.16, 0.02, x=bx, y=T + 0.5, z=-0.32, tile=1)
        p.box(0.025, 0.02, 0.18, x=bx, y=T + 0.64, z=-0.24, tile=1)
    # Contactos en la pared (donde se conectan los aparatos), con su placa sucia
    for cx in (-0.2, 0.42, 1.0):
        p.box(0.07, 0.11, 0.012, x=cx, y=T + 0.36, z=-0.33, tile=19)
        p.box(0.012, 0.022, 0.004, x=cx - 0.012, y=T + 0.4, z=-0.322, tile=3)
        p.box(0.012, 0.022, 0.004, x=cx + 0.012, y=T + 0.4, z=-0.322, tile=3)
    return p


def make_prep_microwave():
    """Microondas (origen: su centro sobre la cubierta). El interior que brilla, la puerta, el plato,
    los botones y la pantalla son de código (cashier/PrepStation.js y ServiceStation.js)."""
    p = Piece('prep_microwave')
    p.box(0.66, 0.03, 0.44, z=-0.05, tile=19)  # piso
    p.box(0.66, 0.05, 0.44, y=0.35, z=-0.05, tile=19)  # techo
    p.box(0.03, 0.32, 0.44, x=-0.315, y=0.03, z=-0.05, tile=19)  # lado izquierdo
    p.box(0.66, 0.4, 0.02, y=0.0, z=-0.28, tile=19)  # espalda
    p.box(0.17, 0.32, 0.44, x=0.245, y=0.03, z=-0.05, tile=19)  # bloque de controles
    p.box(0.15, 0.3, 0.01, x=0.245, y=0.04, z=0.171, tile=3)  # panel oscuro (los botones van encima)
    # Rejillas de ventilación (lado derecho y arriba) y patitas de hule
    p.box(0.005, 0.12, 0.26, x=0.332, y=0.14, z=-0.06, tile=12)
    p.box(0.3, 0.004, 0.12, x=-0.12, y=0.4, z=-0.16, tile=12)
    for fx in (-0.29, 0.29):
        for fz in (-0.24, 0.13):
            p.box(0.05, 0.012, 0.05, x=fx, y=-0.012, z=fz, tile=3)
    # Cable a la pared (sale por atrás y sube al contacto)
    p.box(0.014, 0.014, 0.07, x=0.2, y=0.08, z=-0.32, tile=3)
    p.box(0.014, 0.3, 0.014, x=0.2, y=0.08, z=-0.355, tile=3)
    # Placa de la marca y una calcomanía vieja
    p.box(0.09, 0.02, 0.004, x=-0.07, y=0.372, z=0.172, tile=1)
    return p


def make_prep_coffee():
    """Cafetera de dos boquillas (NEGRO y LECHE). Origen: su centro sobre la cubierta."""
    p = Piece('prep_coffee')
    p.box(0.36, 0.04, 0.34, z=-0.05, tile=3)  # base
    p.box(0.36, 0.5, 0.16, z=-0.14, tile=3)  # columna
    p.box(0.36, 0.12, 0.34, y=0.38, z=-0.05, tile=3)  # cabezal
    p.box(0.37, 0.012, 0.35, y=0.5, z=-0.05, tile=1)  # tapa de metal (calienta-tazas)
    p.box(0.3, 0.004, 0.28, y=0.512, z=-0.05, tile=12)
    p.box(0.24, 0.012, 0.15, y=0.04, z=0.045, tile=1)  # charola de goteo
    p.box(0.22, 0.004, 0.13, y=0.052, z=0.045, tile=12)  # rejilla
    for nx in (-0.022, 0.022):  # dos boquillas (NEGRO y LECHE), juntas sobre el vaso
        p.box(0.024, 0.035, 0.03, x=nx, y=0.345, z=0.05, tile=1)
        p.box(0.012, 0.012, 0.014, x=nx, y=0.333, z=0.05, tile=3)
    p.box(0.3, 0.012, 0.02, y=0.37, z=0.122, tile=1)  # moldura del panel
    # Tanque de agua atrás (azul gastado) y rejillas a los lados
    p.box(0.26, 0.36, 0.09, y=0.06, z=-0.265, tile=17)
    for side in (-1, 1):
        p.box(0.004, 0.18, 0.1, x=side * 0.182, y=0.14, z=-0.12, tile=12)
    p.box(0.014, 0.014, 0.08, x=0.12, y=0.08, z=-0.345, tile=3)  # cable
    p.box(0.014, 0.3, 0.014, x=0.12, y=0.08, z=-0.38, tile=3)
    return p


def make_prep_stand():
    """Objetos para el café: base con charolitas (tapas, palitos, protectores) y un tubo para los vasos.
    Origen: centro de la base sobre la cubierta."""
    p = Piece('prep_stand')
    p.box(0.3, 0.02, 0.24, z=0.02, tile=1)  # base
    p.box(0.3, 0.012, 0.015, y=0.02, z=0.135, tile=1)  # ceja de enfrente
    p.box(0.035, 0.5, 0.035, x=0.0, y=0.02, z=-0.1, tile=1)  # poste
    p.box(0.035, 0.03, 0.1, x=0.0, y=0.46, z=-0.06, tile=1)  # brazo
    # Tubo de vasos (cuatro paredes delgadas de plástico crema, abierto abajo)
    for dx, dz, w, d in ((-0.05, 0, 0.008, 0.1), (0.05, 0, 0.008, 0.1), (0, -0.05, 0.1, 0.008), (0, 0.05, 0.1, 0.008)):
        p.box(w, 0.2, d, x=dx, y=0.3, z=-0.02 + dz, tile=19)
    p.box(0.11, 0.02, 0.11, y=0.49, z=-0.02, tile=19)  # tapa del tubo
    # Divisiones de las charolitas
    for dx in (-0.05, 0.05):
        p.box(0.006, 0.025, 0.12, x=dx, y=0.02, z=0.07, tile=1)
    return p


def make_prep_water():
    """Dispensador de agua caliente para las sopas (garrafón de código). Origen: centro sobre la cubierta."""
    p = Piece('prep_water')
    p.box(0.3, 0.46, 0.3, z=-0.08, tile=19)  # cuerpo
    p.box(0.22, 0.24, 0.012, y=0.03, z=0.075, tile=3)  # nicho oscuro donde va la sopa
    p.box(0.24, 0.02, 0.13, y=0.0, z=0.12, tile=1)  # charola
    p.box(0.22, 0.004, 0.11, y=0.02, z=0.12, tile=12)  # rejilla de la charola
    p.box(0.1, 0.05, 0.08, y=0.27, z=0.1, tile=19)  # llave
    p.box(0.02, 0.025, 0.02, y=0.255, z=0.12, tile=1)  # boquilla
    p.box(0.18, 0.04, 0.18, y=0.46, z=-0.08, tile=19)  # collar del garrafón
    p.box(0.004, 0.12, 0.16, x=0.152, y=0.06, z=-0.1, tile=12)  # rejilla lateral
    p.box(0.08, 0.05, 0.006, x=0.0, y=0.36, z=0.071, tile=9)  # letrero rojo "CALIENTE"
    p.box(0.014, 0.014, 0.06, x=-0.1, y=0.06, z=-0.26, tile=3)  # cable
    p.box(0.014, 0.32, 0.014, x=-0.1, y=0.06, z=-0.3, tile=3)
    return p


# ------------------------------------------------------- Superficies del local
# Texturas sueltas que se repiten (RepeatWrapping) para piso, paredes, techo y calle.
# Las "neutras" (yeso, pintura, concreto) son casi blancas: el juego las tiñe con el color de PALETTE.
# Nombre → (pintor, resolución, metros que cubre una repetición; el juego usa el mismo número).

def surf_floor(res):
    """Azulejo 2×2 de 1 m (crema y beige), juntas sucias, rayones de carritos."""
    img = np.zeros((res, res, 3), np.float32)
    half = res // 2
    rng = np.random.default_rng(40)
    for r in range(2):
        for c in range(2):
            base = hexc(0xf1e7d2) if (r + c) % 2 == 0 else hexc(0xdccbab)
            base = base * rng.uniform(0.97, 1.02)
            n = fbm(half, 3, 4, seed=41 + r * 2 + c)
            img[r * half:(r + 1) * half, c * half:(c + 1) * half] = colorize(base, n, 0.12)
    stains = fbm(res, 4, 4, seed=45)
    img = spots(img, stains, 0.68, hexc(0xc2b394), soft=0.25)
    img = scratches(img, 70, hexc(0xb9aa8c), length=(40, 200), seed=46, horizontal_bias=0.8)
    g = max(3, res // 128)
    grout = hexc(0x9c8f78)
    for k in (0, half):
        img[k:k + g] = grout
        img[:, k:k + g] = grout
        img[(k - g) % res:(k - g) % res + g] = grout * 1.08
        img[:, (k - g) % res:(k - g) % res + g] = grout * 1.08
    return img


def surf_plaster(res):
    n = fbm(res, 5, 5, seed=50)
    img = colorize(np.array([0.97, 0.97, 0.96], np.float32), n, 0.09)
    blotch = fbm(res, 3, 3, seed=51)
    img = spots(img, blotch, 0.72, np.array([0.93, 0.92, 0.9], np.float32), soft=0.3)
    return scratches(img, 25, np.array([0.86, 0.85, 0.82], np.float32), length=(5, 25), seed=52)


def surf_paint(res):
    n = fbm(res, 6, 4, seed=55)
    img = colorize(np.array([0.95, 0.95, 0.95], np.float32), n, 0.12)
    chips = fbm(res, 12, 3, seed=56)
    img = spots(img, chips, 0.8, np.array([0.62, 0.62, 0.64], np.float32), soft=0.03)
    return scratches(img, 80, np.array([0.75, 0.75, 0.76], np.float32), length=(8, 50), seed=57)


def surf_concrete(res):
    n = fbm(res, 6, 5, seed=60)
    img = colorize(np.array([0.93, 0.93, 0.92], np.float32), n, 0.16)
    rng = np.random.default_rng(61)
    for _ in range(res * 4):
        x, y = rng.integers(0, res - 2), rng.integers(0, res - 2)
        img[y:y + 2, x:x + 2] *= rng.uniform(0.82, 1.06)
    stains = fbm(res, 3, 3, seed=62)
    img = spots(img, stains, 0.7, np.array([0.8, 0.79, 0.76], np.float32), soft=0.3)
    # Juntas cada 1 m (la textura cubre 2 m).
    half, g = res // 2, max(2, res // 256)
    for k in (0, half):
        img[k:k + g] *= 0.7
        img[:, k:k + g] *= 0.7
    return np.clip(img, 0, 1)


def surf_asphalt(res):
    n = fbm(res, 8, 5, seed=65)
    img = colorize(hexc(0x50565e), n, 0.25)
    rng = np.random.default_rng(66)
    for _ in range(res * 6):
        x, y = rng.integers(0, res - 2), rng.integers(0, res - 2)
        img[y:y + 2, x:x + 2] *= rng.uniform(0.75, 1.3)
    patch = fbm(res, 2, 3, seed=67)
    img = spots(img, patch, 0.7, hexc(0x3f444b), soft=0.1)  # parches de bacheo
    return np.clip(scratches(img, 20, hexc(0x2c3036), length=(40, 160), seed=68), 0, 1)


def surf_grass(res):
    n = fbm(res, 5, 5, seed=70)
    img = colorize(hexc(0x86c466), n, 0.3)
    dry = fbm(res, 3, 3, seed=71)
    img = spots(img, dry, 0.68, hexc(0xb7c372), soft=0.2)
    rng = np.random.default_rng(72)
    for _ in range(res * 10):
        x, y = rng.integers(0, res), rng.integers(0, res - 4)
        img[y:y + 4, x] *= rng.uniform(0.8, 1.15)
    return np.clip(img, 0, 1)


def surf_plastic(res):
    """Plástico o lámina de aparato: casi liso, con raspones finos (neutra, se tiñe)."""
    n = fbm(res, 4, 4, seed=75)
    img = colorize(np.array([0.96, 0.96, 0.95], np.float32), n, 0.06)
    img = scratches(img, 45, np.array([0.84, 0.84, 0.83], np.float32), length=(6, 30), seed=76)
    grime = fbm(res, 3, 3, seed=77)
    return spots(img, grime, 0.76, np.array([0.86, 0.85, 0.82], np.float32), soft=0.2)


def surf_paper(res):
    """Papel kraft con arrugas y pliegues."""
    n = fbm(res, 6, 5, seed=80)
    img = colorize(hexc(0xd2ac78), n, 0.18)
    wr = fbm(res, 3, 4, seed=81, stretch=(1, 3))
    img = img * (0.9 + wr[..., None] * 0.18)
    for k in range(0, res, res // 4):
        img[:, k:k + 2] *= 0.86
    return np.clip(scratches(img, 30, hexc(0xb58f5d), length=(20, 80), seed=82), 0, 1)


SURFACES = {
    'plastic': (surf_plastic, 512),
    'paper': (surf_paper, 512),
    'floor': (surf_floor, 1024),
    'plaster': (surf_plaster, 512),
    'paint': (surf_paint, 512),
    'concrete': (surf_concrete, 512),
    'asphalt': (surf_asphalt, 512),
    'grass': (surf_grass, 512),
}


def export_surfaces(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    for name, (painter, res) in SURFACES.items():
        img = painter(res).astype(np.float32)
        b = bpy.data.images.new('surf_' + name, res, res, alpha=False)
        rgba = np.ones((res, res, 4), np.float32)
        rgba[..., :3] = np.flipud(np.clip(img, 0, 1))
        b.pixels.foreach_set(rgba.ravel())
        b.file_format = 'JPEG'
        b.filepath_raw = os.path.join(out_dir, name + '.jpg')
        bpy.context.scene.render.image_settings.quality = 85
        b.save()
    print('[store_kit] superficies:', out_dir)


# ---------------------------------------------------------------------- Escena

def material(name, image, emissive=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.85
    if image is not None:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = image
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    if emissive is not None:
        bsdf.inputs['Base Color'].default_value = (*emissive, 1)
        bsdf.inputs['Emission Color'].default_value = (*emissive, 1)
        bsdf.inputs['Emission Strength'].default_value = 1.0
    return m


def main():
    out_dir = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.getcwd()
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    atlas = build_atlas()
    kit = material('store_kit', atlas)
    glow = material('store_kit_glow', None, emissive=(0.86, 0.94, 1.0))
    mats = [kit, glow]

    for make in (make_shelf, make_fridge, make_counter, make_supplier_crates, make_carton,
                 make_snack_rack, make_trash_bin, make_bench, make_planter, make_back_counter, make_produce_stand, make_computer_desk):
        make().build(mats)  # cada uno en su origen; el juego los toma por nombre
    for side in (-1, 1):
        make_fridge_door(side).build(mats)  # puertas del refri (se abren al reponer)
    make_desk_drawer().build(mats)  # cajones del escritorio (se abren con clic)
    make_notebook_prop().build(mats)  # libreta 3D del mostrador
    make_vendor_cart().build(mats)  # carrito del vendedor ambulante (Etapa 20)
    make_wall_shelf().build(mats)  # repisa de pared de arranque (Etapa 20.2)
    make_rep_dolly().build(mats)  # diablito del agente de productos nuevos (Etapa 20.2)
    make_cleaning_cart().build(mats)
    make_desk_radio().build(mats)  # radio de la compu (feedback 2026-12-17)  # carrito de limpieza junto a la compu (feedback 2026-12-17)
    for make in (make_deco_monstera, make_deco_nopal, make_deco_catrina, make_deco_frame_arch, make_deco_sign_fio,
                 make_deco_papel_picado, make_deco_talavera):
        make().build(mats)  # decoración (Etapa 21.2)
    for make in (make_chuy_head, make_chuy_body, make_rep_head, make_rep_body, make_rep_briefcase):
        make().build(mats)  # ropa de los vendedores (Etapa 20.2): se pega a los huesos del cliente
    for make in (make_prep_microwave, make_prep_coffee, make_prep_stand, make_prep_water):
        make().build(mats)  # aparatos de la vista de servicio (Etapa 19)
    path = os.path.join(out_dir, 'store_kit.glb')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_image_format='JPEG',
        export_jpeg_quality=88,
        export_yup=True,
        export_apply=True,
    )
    atlas_png = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'store_kit_atlas.jpg')  # vista previa para el equipo
    atlas.filepath_raw = atlas_png
    atlas.save()
    print('[store_kit] listo:', path)
    # Segunda carpeta opcional; por defecto public/textures junto a public/models.
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    surf_dir = args[1] if len(args) > 1 else os.path.join(out_dir, '..', '..', 'textures')
    export_surfaces(os.path.abspath(surf_dir))


if __name__ == '__main__':  # al importarlo (p. ej. delivery_truck.py) solo se toman sus herramientas
    main()
