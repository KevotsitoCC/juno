"""
JUNO — Maquinitas de la banqueta (rep 25) y gorra del niño -> public/models/world/arcade_kit.glb

    blender -b --factory-startup --python tools/blender/arcade_kit.py -- public/models/world [carpeta_de_revisión]

Dos maquinitas de arcade de tiendita, como las que había afuera de cualquier abarrotes:
  - arcade_lucha: gabinete rojo gastado, marquesina "LUCHA" con foquitos, pantalla con dos luchadores en el
    ring, palanca y tres botones, puerta de monedas. Costados con rayo amarillo y máscara de luchador.
  - arcade_turbo: gabinete azul, marquesina "TURBO" con cuadros de meta, pantalla de carretera con un carrito,
    volante con su columna y palanca de velocidades. Costados con franja de cuadros y flamas.
  - desk_phone / desk_phone_handset (rep 40, domicilio): teléfono de mesa rojo de los de antes, con teclas de
    metal, cordón enroscado y la bocina aparte (el juego la hace brincar cuando suena y la levanta al contestar).
    Va en la esquina izquierda del escritorio de la compu. Origen = al pie, al centro; mira a +Z.
  - kid_cap: gorra roja con visera para el niño (es el mismo frijolito de los clientes, más chico).
    Se mide como la ropa de los vendedores (store_kit.py: HEAD_CY, HEAD_R) y en el juego se pega al hueso Head.

Estilo de los muebles: low poly con pintura gastada (rayones y manchas en la textura). Pantalla y marquesina
brillan (material emisivo con la misma textura), así se ven de noche.
Origen = al pie del gabinete, al centro; mira a +Z (la calle). Mide 0.74 × 1.78 × 0.72 m.
Reusa las herramientas de store_kit.py con SU PROPIA textura de 1024 px (como el camión).
"""
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import store_kit as sk  # noqa: E402  (no corre su main: solo sus herramientas)

sk.TILE, sk.GUTTER = 256, 8
sk.INNER = sk.TILE - 2 * sk.GUTTER
sk.ATLAS = sk.ATLAS_H = 1024
N = sk.INNER
hexc, fbm, colorize, scratches, spots = sk.hexc, sk.fbm, sk.colorize, sk.scratches, sk.spots

sk.GLYPHS['L'] = ["10000", "10000", "10000", "10000", "10000", "10000", "11111"]
sk.GLYPHS['C'] = ["01111", "10000", "10000", "10000", "10000", "10000", "01111"]
sk.GLYPHS['P'] = ["11110", "10001", "10001", "11110", "10000", "10000", "10000"]
sk.GLYPHS['1'] = ["00100", "01100", "00100", "00100", "00100", "00100", "01110"]
sk.GLYPHS['0'] = ["01110", "10001", "10011", "10101", "11001", "10001", "01110"]
sk.GLYPHS['5'] = ["11111", "10000", "11110", "00001", "00001", "10001", "01110"]

RED, RED_D, BLUE, BLUE_D = 0xd8402e, 0x8f2219, 0x2f63c8, 0x1b3a7a
YEL, CREAM, INK = 0xffcf3a, 0xfff2d6, 0x1c1e24
YY, XX = np.mgrid[0:N, 0:N].astype(np.float32) / N  # fila 0 = arriba


def worn(base, seed, amount=0.2, chips=0x9a8f86):
    """Pintura gastada: ruido, rayones y pintura saltada en las orillas."""
    img = colorize(hexc(base), fbm(N, 6, 4, seed=seed), amount)
    img = spots(img, fbm(N, 14, 3, seed=seed + 1), 0.86, hexc(chips), soft=0.04)
    return scratches(img, 26, np.clip(hexc(base) * 1.35, 0, 1), length=(6, 28), seed=seed + 2)


def put(img, mask, color, alpha=1.0):
    img[mask] = img[mask] * (1 - alpha) + hexc(color) * alpha
    return img


def ell(cx, cy, rx, ry):
    return ((XX - cx) / rx) ** 2 + ((YY - cy) / ry) ** 2 <= 1


def poly(pts):
    """Máscara de un polígono convexo o no (regla par-impar), coordenadas 0..1 con y hacia abajo."""
    inside = np.zeros((N, N), bool)
    n = len(pts)
    for i in range(n):
        (x0, y0), (x1, y1) = pts[i], pts[(i + 1) % n]
        cond = (y0 > YY) != (y1 > YY)
        xint = (x1 - x0) * (YY - y0) / ((y1 - y0) + 1e-9) + x0
        inside ^= cond & (XX < xint)
    return inside


def text(img, t, cy, sx, sy, color, shadow=None):
    x = (N - sk.text_width(t, sx)) // 2
    y = int(cy * N - 7 * sy / 2)
    if shadow is not None:
        sk.draw_text(img, t, x + max(2, sx // 2), y + max(2, sy // 3), sx, sy, hexc(shadow))
    sk.draw_text(img, t, x, y, sx, sy, hexc(color))
    return img


# --------------------------------------------------------------------------- Pintores

def paint_cab_red():
    return worn(RED, 301)


def paint_cab_blue():
    return worn(BLUE, 311, chips=0x8f96a6)


def paint_side_lucha():
    """Costado rojo: rayo amarillo en diagonal y máscara de luchador (azul con orillas blancas)."""
    img = worn(RED, 321)
    put(img, poly([(0.62, 0.0), (0.82, 0.0), (0.6, 0.42), (0.74, 0.42), (0.38, 1.0), (0.5, 0.52), (0.36, 0.52)]), YEL)
    put(img, ell(0.42, 0.3, 0.2, 0.24), CREAM)                       # orilla de la máscara
    put(img, ell(0.42, 0.3, 0.17, 0.21), BLUE)
    put(img, poly([(0.42, 0.1), (0.47, 0.24), (0.42, 0.28), (0.37, 0.24)]), CREAM)  # pico de la frente
    for s in (-1, 1):
        put(img, poly([(0.42 + s * 0.03, 0.27), (0.42 + s * 0.13, 0.24), (0.42 + s * 0.12, 0.33), (0.42 + s * 0.04, 0.33)]), CREAM)
        put(img, ell(0.42 + s * 0.075, 0.3, 0.035, 0.022), INK)      # ojos
    put(img, ell(0.42, 0.42, 0.05, 0.03), INK)                       # boca
    return np.clip(img, 0, 1)


def paint_side_turbo():
    """Costado azul: franja de cuadros de meta y flamas naranjas que suben desde abajo."""
    img = worn(BLUE, 331, chips=0x8f96a6)
    band = (YY > 0.2) & (YY < 0.32)
    chk = ((np.floor(XX * 12) + np.floor((YY - 0.2) * 16.7)) % 2) == 0
    put(img, band & chk, CREAM)
    put(img, band & ~chk, INK)
    for k, x in enumerate((0.18, 0.4, 0.62, 0.84)):
        h = 0.38 + 0.08 * (k % 2)
        put(img, poly([(x - 0.12, 1.0), (x + 0.12, 1.0), (x + 0.05, 1 - h * 0.6), (x + 0.02, 1 - h), (x - 0.06, 1 - h * 0.55)]), 0xff7a2a)
        put(img, poly([(x - 0.06, 1.0), (x + 0.07, 1.0), (x + 0.03, 1 - h * 0.45), (x - 0.02, 1 - h * 0.6)]), YEL)
    return np.clip(img, 0, 1)


def marquee(bg, word, edge, seed):
    img = colorize(hexc(bg), fbm(N, 5, 3, seed=seed), 0.12)
    img[:14] = img[-14:] = hexc(edge)
    for x in np.linspace(0.06, 0.94, 9):  # foquitos arriba y abajo
        put(img, ell(x, 0.1, 0.016, 0.05), 0xfff6c0)
        put(img, ell(x, 0.9, 0.016, 0.05), 0xfff6c0)
    # La cara mide 0.72 × 0.22 m: para que la letra se vea cuadrada, cada píxel es ~3 veces más alto.
    return text(img, word, 0.5, 6, 18, YEL, shadow=edge)


def paint_marquee_lucha():
    return np.clip(marquee(RED_D, 'LUCHA', 0x5a120c, 341), 0, 1)


def paint_marquee_turbo():
    img = marquee(BLUE_D, 'TURBO', 0x0e1f45, 351)
    for x0 in (0.0, 0.9):  # cuadros de meta en las puntas
        m = (XX >= x0) & (XX < x0 + 0.1) & (YY > 0.2) & (YY < 0.8)
        chk = ((np.floor(XX * 40) + np.floor(YY * 13)) % 2) == 0
        put(img, m & chk, CREAM)
        put(img, m & ~chk, INK)
    return np.clip(img, 0, 1)


def scanlines(img):
    img[::4] *= 0.82
    return img


def paint_screen_lucha():
    """Pantalla: el ring (lona, cuerdas y postes) con dos luchadores de píxeles y la marca de puntos."""
    img = np.zeros((N, N, 3), np.float32) + hexc(0x16124a)
    put(img, poly([(0.08, 0.95), (0.92, 0.95), (0.8, 0.62), (0.2, 0.62)]), 0x3fa0e0)  # lona
    for k, y in enumerate((0.5, 0.42, 0.34)):  # cuerdas
        put(img, (np.abs(YY - y) < 0.012) & (XX > 0.16) & (XX < 0.84), (0xff4a4a, 0xffffff, 0x4a7bff)[k])
    for x in (0.16, 0.84):
        put(img, (np.abs(XX - x) < 0.02) & (YY > 0.3) & (YY < 0.7), 0xd8d8d8)  # postes
    # Luchadores: cuerpo, máscara, calzón y botas (bloquecitos de píxeles).
    for cx, mask, trunks, flip in ((0.36, 0xffd23a, 0x2f63c8, 1), (0.64, 0x2fd06a, 0xd8402e, -1)):
        put(img, (np.abs(XX - cx) < 0.06) & (YY > 0.5) & (YY < 0.66), 0xf0b080)
        put(img, (np.abs(XX - cx) < 0.045) & (YY > 0.4) & (YY < 0.5), mask)
        put(img, (np.abs(XX - cx - flip * 0.015) < 0.012) & (YY > 0.44) & (YY < 0.46), INK)
        put(img, (np.abs(XX - cx) < 0.06) & (YY > 0.66) & (YY < 0.71), trunks)
        put(img, (np.abs(XX - cx) < 0.055) & (YY > 0.71) & (YY < 0.8), 0xf0b080)
        put(img, (np.abs(XX - cx) < 0.06) & (YY > 0.8) & (YY < 0.84), mask)
        put(img, (np.abs(YY - 0.55) < 0.02) & (XX > cx + flip * 0.05 - 0.04) & (XX < cx + flip * 0.05 + 0.04) & ((XX - cx) * flip > 0), 0xf0b080)  # brazo
    text(img, 'VS', 0.2, 6, 6, YEL, shadow=0xc8261e)
    text(img, '1P 00500', 0.07, 3, 3, 0xffffff)
    return np.clip(scanlines(img), 0, 1)


def paint_screen_turbo():
    """Pantalla: carretera en perspectiva al atardecer, rayas que se pierden y el carrito rojo del jugador."""
    img = np.zeros((N, N, 3), np.float32)
    sky = np.clip(YY / 0.42, 0, 1)[..., None]
    img[:] = hexc(0xff9a5a) * sky + hexc(0x5a3aa0) * (1 - sky)
    put(img, ell(0.5, 0.42, 0.14, 0.14) & (YY < 0.42), 0xffe066)  # sol
    for k in range(3):
        put(img, (np.abs(YY - (0.3 + k * 0.035)) < 0.006) & ell(0.5, 0.42, 0.14, 0.14), 0xff9a5a)
    put(img, YY >= 0.42, 0x3fbf5a)  # pasto
    road = poly([(0.47, 0.42), (0.53, 0.42), (0.98, 1.0), (0.02, 1.0)])
    put(img, road, 0x4a4a55)
    for y0 in (0.46, 0.55, 0.68, 0.85):  # rayas del centro
        h = (y0 - 0.42) * 0.35
        put(img, road & (np.abs(XX - 0.5) < 0.004 + (y0 - 0.42) * 0.02) & (YY > y0) & (YY < y0 + h), 0xfff2a0)
    # Carrito (visto de atrás).
    put(img, (np.abs(XX - 0.5) < 0.11) & (YY > 0.78) & (YY < 0.88), 0xe8302a)
    put(img, (np.abs(XX - 0.5) < 0.07) & (YY > 0.72) & (YY < 0.79), 0xc02020)
    put(img, (np.abs(XX - 0.5) < 0.055) & (YY > 0.735) & (YY < 0.775), 0x9ad8ff)
    for s in (-1, 1):
        put(img, (np.abs(XX - 0.5 - s * 0.1) < 0.025) & (YY > 0.86) & (YY < 0.93), INK)
        put(img, (np.abs(XX - 0.5 - s * 0.075) < 0.02) & (YY > 0.8) & (YY < 0.82), 0xffe066)
    text(img, '1P 00500', 0.07, 3, 3, 0xffffff)
    return np.clip(scanlines(img), 0, 1)


def paint_panel():
    """Tablero de controles: negro con un poco de brillo gastado y el esquema de botones pintado."""
    img = colorize(hexc(0x26282e), fbm(N, 6, 3, seed=361), 0.25)
    return scratches(img, 30, hexc(0x4a4d56), length=(6, 30), seed=362)


def paint_black():
    return colorize(hexc(0x1d1f24), fbm(N, 5, 3, seed=371), 0.2)


def paint_coin():
    """Puerta de monedas: lámina de metal, dos ranuras rojas iluminadas y la etiqueta "1P"."""
    img = colorize(hexc(0x9aa1a8), fbm(N, 6, 3, seed=381), 0.18)
    img[:10] = img[-10:] = hexc(0x55595e)
    img[:, :10] = img[:, -10:] = hexc(0x55595e)
    for x in (0.32, 0.68):
        put(img, (np.abs(XX - x) < 0.09) & (YY > 0.16) & (YY < 0.46), 0xc8261e)
        put(img, (np.abs(XX - x) < 0.012) & (YY > 0.22) & (YY < 0.4), 0xffe066)
    put(img, (np.abs(XX - 0.5) < 0.14) & (YY > 0.62) & (YY < 0.68), 0x55595e)  # cerradura
    return scratches(img, 20, hexc(0xc8cdd2), length=(5, 18), seed=382)


def paint_metal():
    return colorize(hexc(0xc4c9cf), fbm(N, 8, 3, seed=391, stretch=(1, 6)), 0.15)


def paint_cap():
    """Tela de la gorra: roja con tejido fino."""
    img = colorize(hexc(0xd8302a), fbm(N, 12, 3, seed=401), 0.12)
    img[::6] *= 0.92
    return img


def paint_cap_front():
    """Frente de la gorra: roja con una estrella blanca bordada."""
    img = paint_cap()
    c, r1, r2 = (0.5, 0.52), 0.3, 0.13
    pts = []
    for k in range(10):
        a = -math.pi / 2 + k * math.pi / 5
        r = r1 if k % 2 == 0 else r2
        pts.append((c[0] + math.cos(a) * r, c[1] + math.sin(a) * r))
    return put(img, poly(pts), 0xfff6e6)


def paint_yellow():
    return colorize(hexc(YEL), fbm(N, 5, 3, seed=411), 0.1)


def paint_green():
    return colorize(hexc(0x3fcf6a), fbm(N, 5, 3, seed=421), 0.1)


def paint_trim():
    """Canto de plástico (T-molding) amarillo, un poco sucio."""
    return colorize(hexc(0xf2b62a), fbm(N, 6, 3, seed=431), 0.18)


sk.TILES = [
    (paint_cab_red, (0.5, 0.5)),       # 0  gabinete rojo
    (paint_cab_blue, (0.5, 0.5)),      # 1  gabinete azul
    (paint_side_lucha, None),          # 2  costado LUCHA
    (paint_side_turbo, None),          # 3  costado TURBO
    (paint_marquee_lucha, None),       # 4  marquesina LUCHA
    (paint_marquee_turbo, None),       # 5  marquesina TURBO
    (paint_screen_lucha, None),        # 6  pantalla del ring
    (paint_screen_turbo, None),        # 7  pantalla de la carretera
    (paint_panel, (0.4, 0.4)),         # 8  tablero de controles
    (paint_black, (0.4, 0.4)),         # 9  plástico negro
    (paint_coin, None),                # 10 puerta de monedas
    (paint_metal, (0.3, 0.3)),         # 11 metal
    (paint_cap, (0.2, 0.2)),           # 12 tela de la gorra
    (paint_cap_front, None),           # 13 frente de la gorra
    (paint_yellow, (0.3, 0.3)),        # 14 amarillo (botones, canto)
    (paint_green, (0.3, 0.3)),         # 15 verde (botones)
]
CAB_R, CAB_B, SIDE_L, SIDE_T, MQ_L, MQ_T, SC_L, SC_T, PANEL, BLACK, COIN, METAL, CAP, CAP_F, YELLOW, GREEN = range(16)
GLOW = 1  # material emisivo (pantalla y marquesina)

W, D = 0.74, 0.66  # ancho y fondo del gabinete


def cabinet(p, cab, side, mq, screen):
    """El gabinete clásico: costados con el perfil escalonado, frente con la puerta de monedas, tablero,
    pantalla inclinada hacia atrás con su bisel, marquesina iluminada y tapa."""
    hx = W / 2 - 0.02
    for s in (-1, 1):
        # Costado en dos piezas (abajo completo, arriba más angosto: el "escalón" de las maquinitas).
        p.box(0.04, 0.9, D, x=s * hx, y=0.04, faces={'+x' if s > 0 else '-x': side}, tile=cab)
        p.box(0.04, 0.84, 0.5, x=s * hx, y=0.94, z=-0.08, faces={'+x' if s > 0 else '-x': side}, tile=cab)
        p.box(0.045, 0.9, 0.02, x=s * hx, y=0.04, z=D / 2 + 0.005, tile=YELLOW)  # canto amarillo
        p.box(0.045, 0.84, 0.02, x=s * hx, y=0.94, z=0.175, tile=YELLOW)
        p.box(0.06, 0.04, 0.06, x=s * (hx - 0.02), y=0.0, z=D / 2 - 0.05, tile=BLACK)  # patitas
        p.box(0.06, 0.04, 0.06, x=s * (hx - 0.02), y=0.0, z=-D / 2 + 0.05, tile=BLACK)
    inner = W - 0.1
    p.box(inner, 0.86, 0.03, y=0.04, z=D / 2 - 0.03, tile=cab)                         # frente de abajo
    p.box(0.3, 0.34, 0.02, y=0.24, z=D / 2 - 0.005, tile=COIN)                           # puerta de monedas
    p.box(inner, 1.7, 0.03, y=0.04, z=-D / 2 + 0.02, tile=cab)                          # espalda
    p.box(inner, 0.04, D - 0.06, y=0.04, tile=BLACK)                                     # piso del gabinete
    # Tablero (sobresale hacia el jugador) y su orilla.
    p.box(W + 0.02, 0.06, 0.34, y=0.9, z=D / 2 + 0.03, tile=PANEL, faces={'+z': cab})
    p.box(W + 0.02, 0.1, 0.03, y=0.84, z=D / 2 + 0.2, tile=YELLOW)
    # Caja de la pantalla, bisel inclinado y pantalla brillante.
    p.box(inner, 0.6, 0.4, y=0.96, z=-0.12, tile=cab)
    tilt = (-0.2, 0, 0)
    p.box(inner, 0.54, 0.04, y=0.96, z=0.1, tile=BLACK, rot=tilt)
    p.box(0.5, 0.4, 0.012, y=1.03, z=0.125, tile=BLACK, faces={'+z': screen}, rot=tilt, mat=GLOW)
    # Marquesina con foquitos (brilla) y tapa.
    p.box(W, 0.22, 0.24, y=1.53, z=0.0, tile=cab, faces={'+z': mq}, mat=0)
    p.box(W - 0.04, 0.18, 0.01, y=1.55, z=0.125, tile=BLACK, faces={'+z': mq}, mat=GLOW)
    p.box(inner, 0.06, 0.03, y=1.47, z=0.1, tile=BLACK)  # bocina debajo de la marquesina
    p.box(W + 0.02, 0.04, 0.58, y=1.75, z=-0.05, tile=BLACK)


def button(p, x, z, tile, r=0.026, y=0.96):
    p.prism(r, r, 0.012, seg=10, x=x, y=y, z=z, tile=BLACK, cap=BLACK)  # aro
    p.prism(r * 0.78, r * 0.85, 0.02, seg=10, x=x, y=y + 0.012, z=z, tile=tile)


def make_lucha():
    p = sk.Piece('arcade_lucha')
    cabinet(p, CAB_R, SIDE_L, MQ_L, SC_L)
    z = D / 2 + 0.06
    # Palanca: base, varilla y bola roja.
    p.prism(0.04, 0.045, 0.012, seg=10, x=-0.17, y=0.96, z=z, tile=BLACK, cap=BLACK)
    p.prism(0.009, 0.009, 0.09, seg=6, x=-0.17, y=0.97, z=z, tile=METAL)
    p.prism(0.025, 0.034, 0.028, seg=10, x=-0.17, y=1.055, z=z, tile=CAB_R)
    p.prism(0.006, 0.025, 0.016, seg=10, x=-0.17, y=1.083, z=z, tile=CAB_R)
    for k, (x, t) in enumerate(((0.02, CAB_R), (0.1, YELLOW), (0.18, GREEN))):
        button(p, x, z + (0.02 if k == 1 else 0.0), t)
    button(p, 0.28, z - 0.08, CAB_B, r=0.018)  # botón de "1P"
    return p


def make_turbo():
    p = sk.Piece('arcade_turbo')
    cabinet(p, CAB_B, SIDE_T, MQ_T, SC_T)
    # Volante: se arma en su propio plano (XY, mirando a +Z) y luego se inclina hacia atrás y se lleva
    # a su lugar con xform, como en las maquinitas de carreras: aro de 12 segmentos, 3 rayos y el centro.
    cy, cz, r = 1.07, D / 2 + 0.07, 0.12
    R = sk.rot_matrix(-0.45, 0, 0)
    place = lambda q: R @ q + np.array([0.0, cy, cz])
    for k in range(12):
        a = 2 * math.pi * k / 12
        p.box(2 * math.pi * r / 12 + 0.012, 0.026, 0.03, x=math.sin(a) * r, y=math.cos(a) * r - 0.013,
              tile=BLACK, rot=(0, 0, -a), xform=place)
    for a in (math.pi / 2, -math.pi / 2, math.pi):
        p.box(0.02, r, 0.016, x=math.sin(a) * r / 2, y=math.cos(a) * r / 2 - r / 2, tile=METAL, rot=(0, 0, -a), xform=place)
    p.box(0.07, 0.07, 0.045, y=-0.035, z=0.005, tile=CAB_B, xform=place)  # centro
    p.box(0.045, 0.16, 0.045, y=0.92, z=cz - 0.06, tile=BLACK, rot=(-0.45, 0, 0))  # columna
    # Palanca de velocidades a la derecha.
    p.box(0.07, 0.02, 0.1, x=0.27, y=0.96, z=D / 2 + 0.06, tile=BLACK)
    p.prism(0.008, 0.008, 0.08, seg=6, x=0.27, y=0.98, z=D / 2 + 0.06, tile=METAL)
    p.prism(0.022, 0.022, 0.03, seg=8, x=0.27, y=1.06, z=D / 2 + 0.06, tile=YELLOW)
    button(p, -0.27, D / 2 + 0.06, CAB_R, r=0.02)  # arranque
    return p


def make_kid_cap():
    """Gorra roja con visera y botón. Medidas del cliente a 1.5 m (store_kit.HEAD_CY / HEAD_R).
    Se pega al hueso Head; el niño se escala completo después (gorra incluida)."""
    p = sk.Piece('kid_cap')
    hy, hr = sk.HEAD_CY, sk.HEAD_R
    sk.head_band(p, hy + 0.035, hy + hr, -math.pi, math.pi, 0.012, CAP, rows=4)  # casco de la gorra
    zf = math.sqrt(max(0.0, hr ** 2 - 0.07 ** 2))
    p.box(0.15, 0.07, 0.012, y=hy + 0.04, z=zf + 0.006, tile=CAP, faces={'+z': CAP_F}, rot=(-0.35, 0, 0))  # frente
    p.box(0.25, 0.014, 0.17, y=hy + 0.03, z=hr + 0.07, tile=CAP, rot=(0.12, 0, 0))  # visera
    p.prism(0.016, 0.018, 0.014, seg=8, y=hy + hr + 0.008, tile=YELLOW)  # botón de arriba
    return p


def make_phone():
    """Base del teléfono: cuerpo con el frente inclinado, 12 teclas de metal, horquilla y cordón."""
    p = sk.Piece('desk_phone')
    p.box(0.15, 0.04, 0.17, tile=CAB_R)                                         # cuerpo
    p.box(0.14, 0.035, 0.1, y=0.03, z=0.025, tile=CAB_R, rot=(0.28, 0, 0))    # frente inclinado
    p.box(0.1, 0.006, 0.075, y=0.062, z=0.03, tile=PANEL, rot=(0.28, 0, 0))   # placa de las teclas
    for r in range(4):
        for c in range(3):
            z = 0.058 - r * 0.018
            p.box(0.018, 0.008, 0.012, x=(c - 1) * 0.026, y=0.066 + (0.03 - z) * 0.29, z=z, tile=METAL, rot=(0.28, 0, 0))
    for sx in (-1, 1):
        p.box(0.03, 0.04, 0.035, x=sx * 0.055, y=0.04, z=-0.055, tile=CAB_R)  # horquilla
    p.box(0.012, 0.004, 0.025, x=-0.035, y=0.04, z=-0.03, tile=YELLOW)        # foquito de "llamada"
    for k in range(7):  # cordón enroscado que sale por un lado
        p.box(0.016, 0.016, 0.016, x=-0.085 - k * 0.012, y=0.008 + (k % 2) * 0.01, z=-0.02 - k * 0.01, tile=BLACK)
    p.box(0.06, 0.004, 0.06, y=-0.004, tile=BLACK)  # patitas de hule (una placa abajo)
    return p


def make_handset():
    """Bocina: mango con auricular y micrófono abajo. Origen = centro del mango (descansa en la horquilla)."""
    p = sk.Piece('desk_phone_handset')
    p.box(0.17, 0.026, 0.036, y=-0.013, tile=CAB_R)
    for sx in (-1, 1):
        p.box(0.048, 0.035, 0.055, x=sx * 0.072, y=-0.03, tile=CAB_R)
        p.box(0.032, 0.004, 0.04, x=sx * 0.072, y=-0.034, tile=BLACK)  # rejillita
    return p


def glow_material(name, image, strength=0.9):
    """Material con la textura del atlas que además brilla con esa misma textura (pantallas y foquitos)."""
    m = sk.material(name, image)
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    tex = [n for n in nt.nodes if n.type == 'TEX_IMAGE'][0]
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = strength
    return m


def review(out_png):
    """Render de revisión: las dos maquinitas y la gorra, de 3/4."""
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = 1100, 820
    world = bpy.data.worlds.new('rev')
    world.color = (0.75, 0.78, 0.84)
    scene.world = world
    objs = {o.name: o for o in scene.objects}
    objs['arcade_lucha'].location = (-0.5, 0, 0)
    objs['arcade_turbo'].location = (0.5, 0, 0)
    objs['kid_cap'].location = (1.25, 0.2, -1.0)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 3.0
    cam.location = (1.9, -3.4, 2.6)
    cam.rotation_euler = (math.radians(72), 0, math.radians(30))
    scene.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), 0, math.radians(20))
    scene.collection.objects.link(sun)
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out_dir = args[0] if args else os.getcwd()
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    atlas = sk.build_atlas()
    atlas.name = 'arcade_kit'
    mats = [sk.material('arcade', atlas), glow_material('arcade_glow', atlas)]
    for make in (make_lucha, make_turbo, make_kid_cap, make_phone, make_handset):
        make().build(mats)
    path = os.path.join(out_dir, 'arcade_kit.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_image_format='JPEG',
                              export_jpeg_quality=88, export_yup=True, export_apply=True)
    print('[arcade] listo:', path, os.path.getsize(path) // 1024, 'KB')
    if len(args) > 1:
        review(os.path.join(args[1], 'review_arcade_kit.png'))


if __name__ == '__main__':
    main()
