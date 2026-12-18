"""
JUNO — Kit de empleados y mascotas, versión 3 (feedback 2026-12-18: "iguales a la imagen que te mandé").

    "C:\\Program Files\\Blender Foundation\\Blender 5.1\\blender.exe" -b --factory-startup --python tools/blender/staff_kit.py -- <ruta absoluta>/public/models/characters <ruta absoluta>/docs/renders

  (Usa rutas absolutas: con relativas, Blender guarda los renders en C:\\docs.)

Dirección de arte (la imagen guía del equipo + el prota):
  - Low poly FACETADO (sombreado plano, biseles de 2 segmentos): se ven las caritas de cada polígono, como en la imagen.
  - Cabeza grande de trapecio (más ancha abajo), igual que el gatito.
  - Cara PINTADA en la textura con la expresión del prota: ojos de flojera (párpado recto arriba, iris en media luna
    con brillito), boquita ":3" (ω), chapitas. Cada especie con sus marcas (antifaz, hocico, bigotitos, rayas).
  - Manos GRANDES de mitón con deditos (como el prota), brazos de fideo abiertos hacia los lados.
  - Colores con degradado suave y manchitas de pintura; ropa con costuras, bolsillos y placas pintadas.

Textura (1024×1024, una sola para todo el kit; copia en docs/renders/staff_kit_texture.png):
  - Arriba (256 px): tiras de color de 20 px con su degradado. Cada pieza mapea su altura a la tira.
  - Abajo (768 px): recuadros de 256 px pintados (caras, frentes de ropa, costado del gato, caja de la moto).
    Se proyectan de frente (o de lado); el resto usa la tira del mismo color, con el mismo degradado de fondo.
  - Material aparte, transparente, para el vidrio y el agua de la pecera.

Piezas (raíz = Empty con el nombre; hijos <nombre>_<pieza>, cada una con el pivote en su articulación):
  raccoon (limpieza) · bulldog (seguridad) · axolotl (domicilio) · bunny (segunda caja): body, head, armL, armR, legL, legR, tail
  pet_dog / pet_cat: body, head, legFL, legFR, legBL, legBR, tail · pet_parrot: perch, body, head, tail
  pet_fishbowl: stand, fish · moto: frame, wheelF, wheelB

Convención: Blender Z arriba; el frente mira a -Y (en glTF/Three queda mirando a +Z).
La animación se hace en el juego (src/story/critterAnim.js).
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

# =========================================================================== Textura

TEX = 1024
STRIP_W, STRIP_H = 20, 256
TILE = 256

# Tiras: nombre → (color arriba, color abajo).
STRIPS = {
    'r_fur': (0x9a9eae, 0x6c7184), 'r_dark': (0x4d4f60, 0x2a2b35), 'r_light': (0xf4f1ea, 0xd3cfc6), 'denim': (0x5f9cec, 0x3d6fc0), 'denim_l': (0x8cc0ff, 0x6aa0e8),
    'b_fur': (0xf3b779, 0xd08442), 'b_dark': (0x8a5430, 0x5e3519), 'navy': (0x3f5596, 0x222e5a), 'pants': (0x3a4260, 0x22283c),
    'gold': (0xffdd6a, 0xd99c2a),
    'a_skin': (0xff9fc0, 0xf0789f), 'a_gill': (0xff6f9e, 0xd23a6c), 'red': (0xff5f4e, 0xd2342a), 'yellow': (0xffdc5a, 0xf2a733),
    'white': (0xffffff, 0xdfe4ec),
    'c_fur': (0xfffefb, 0xefe8de), 'c_inner': (0xffb3c8, 0xf28aa8), 'c_shirt': (0xffb6cf, 0xf290b2), 'green': (0x5fd47c, 0x2f9e4e), 'green_l': (0x9cefb2, 0x6fd48b), 'c_hand': (0xfbd3d3, 0xeeb2b6),
    'd_fur': (0xf8a64a, 0xe0741c), 'd_white': (0xffffff, 0xf3e5d2), 'd_body': (0xf29634, 0xfff3e4), 'd_leg': (0xf3963c, 0xfffaf2),
    'k_fur': (0xf7b062, 0xe08436), 'k_white': (0xfffcf6, 0xf2e6d6), 'k_tail': (0xf3a556, 0xe08436),
    'p_green': (0x5fd86c, 0x2e9c48), 'p_dark': (0x3aa055, 0x1e6a36), 'p_yellow': (0xffe680, 0xf2b23c), 'p_red': (0xff6650, 0xcf3d2c),
    'p_blue': (0x63a8ff, 0x2f67cf),
    'black': (0x40424c, 0x18191e), 'wood': (0xbb8550, 0x7a4f29), 'straw': (0xffd95e, 0xe0a531), 'metal': (0xe8edf3, 0x99a2ae),
    'tire': (0x44464d, 0x1d1e22), 'tongue': (0xff8da0, 0xe0586c), 'nose': (0x4d4046, 0x1e1a1d),
    'fish': (0xffa040, 0xf06418), 'glass_rim': (0xd6f2ff, 0x9fd6f0), 'gravel': (0xe8cf9a, 0xb99a62), 'plant': (0x6fdc7a, 0x2f9a48),
}
STRIP_NAMES = list(STRIPS)
assert len(STRIP_NAMES) <= TEX // STRIP_W

TILES = ['raccoon_face', 'bulldog_face', 'axolotl_face', 'bunny_face', 'dog_face', 'parrot_face',
         'raccoon_front', 'bulldog_front', 'axolotl_front', 'bunny_front', 'cat_face', 'cat_side']
TILES_EXTRA = ['moto_box']  # se pinta encima de una tira libre (ver build_texture)
assert len(TILES) <= 12

INK = 0x22202a
RNG = np.random.default_rng(11)


def rgb(h):
    return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], np.float32) / 255


def paint_noise(h, w, amp=0.03):
    """Manchitas suaves de pintura (ruido grande interpolado) + grano fino."""
    coarse = RNG.uniform(-1, 1, (6, 6)).astype(np.float32)
    ys, xs = np.linspace(0, 5, h), np.linspace(0, 5, w)
    y0 = np.floor(ys).astype(int).clip(0, 4)
    x0 = np.floor(xs).astype(int).clip(0, 4)
    fy, fx = (ys - y0)[:, None], (xs - x0)[None, :]
    c = (coarse[y0][:, x0] * (1 - fy) * (1 - fx) + coarse[y0 + 1][:, x0] * fy * (1 - fx)
         + coarse[y0][:, x0 + 1] * (1 - fy) * fx + coarse[y0 + 1][:, x0 + 1] * fy * fx)
    return c * amp + RNG.uniform(-1, 1, (h, w)) * amp * 0.35


def gradient(top, bot, h, w):
    t = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]  # fila 0 = abajo (v=0)
    g = rgb(bot)[None, None, :] * (1 - t) + rgb(top)[None, None, :] * t
    return np.broadcast_to(g, (h, w, 3)).copy()


class Canvas:
    """Lienzo para pintar caras con antialias (se pinta a 3× y se reduce). u,v de 0 a 1, v hacia arriba, visto de frente."""

    SS = 3

    def __init__(self, strip, size=TILE):
        top, bot = STRIPS[strip]
        self.n = size
        n = size * self.SS
        self.img = gradient(top, bot, n, n)
        v, u = np.mgrid[0:n, 0:n].astype(np.float32)
        self.U, self.V = (u + 0.5) / n, (v + 0.5) / n

    def fill(self, mask, color, alpha=1.0):
        m = mask.astype(np.float32)[..., None] * alpha
        self.img = self.img * (1 - m) + rgb(color)[None, None, :] * m

    def _ell(self, cx, cy, rx, ry, rot=0.0):
        du, dv = self.U - cx, self.V - cy
        if rot:
            c, s = math.cos(rot), math.sin(rot)
            du, dv = du * c + dv * s, -du * s + dv * c
        return (du / rx) ** 2 + (dv / ry) ** 2 <= 1

    def ellipse(self, cx, cy, rx, ry, color, alpha=1.0, rot=0.0):
        self.fill(self._ell(cx, cy, rx, ry, rot), color, alpha)

    def soft(self, cx, cy, rx, ry, color, alpha=0.6):
        d = np.sqrt(((self.U - cx) / rx) ** 2 + ((self.V - cy) / ry) ** 2)
        m = (np.clip(1 - d, 0, 1) ** 0.7)[..., None] * alpha
        self.img = self.img * (1 - m) + rgb(color)[None, None, :] * m

    def line(self, pts, r, color, alpha=1.0):
        mask = np.zeros(self.U.shape, bool)
        for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
            dx, dy = x1 - x0, y1 - y0
            ll = dx * dx + dy * dy or 1e-9
            t = np.clip(((self.U - x0) * dx + (self.V - y0) * dy) / ll, 0, 1)
            mask |= (self.U - (x0 + t * dx)) ** 2 + (self.V - (y0 + t * dy)) ** 2 <= r * r
        self.fill(mask, color, alpha)

    def arc(self, cx, cy, rx, ry, a0, a1, r, color, n=20):
        self.line([(cx + rx * math.cos(a), cy + ry * math.sin(a)) for a in np.linspace(a0, a1, n)], r, color)

    def rect(self, x0, y0, x1, y1, color, alpha=1.0, radius=0.0):
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        hx, hy = (x1 - x0) / 2 - radius, (y1 - y0) / 2 - radius
        qx = np.maximum(np.abs(self.U - cx) - hx, 0)
        qy = np.maximum(np.abs(self.V - cy) - hy, 0)
        self.fill(qx * qx + qy * qy <= radius * radius + 1e-12, color, alpha)

    def poly(self, pts, color, alpha=1.0):
        """Polígono convexo (cualquier sentido)."""
        area = sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]))
        if area < 0:
            pts = pts[::-1]
        mask = np.ones(self.U.shape, bool)
        for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]):
            mask &= (x1 - x0) * (self.V - y0) - (y1 - y0) * (self.U - x0) >= 0
        self.fill(mask, color, alpha)

    def dashes(self, x0, y0, x1, y1, color, r=0.005, n=10):
        for k in range(n):
            a, b = k / n, (k + 0.55) / n
            self.line([(x0 + (x1 - x0) * a, y0 + (y1 - y0) * a), (x0 + (x1 - x0) * b, y0 + (y1 - y0) * b)], r, color)

    def sleepy_eye(self, cx, cy, w, h, iris=0x2a2230, tilt=0.0):
        """Ojo de flojera como el del prota: párpado grueso recto arriba e iris en media luna con brillito."""
        lid = cy + h * 0.05
        self.fill(self._ell(cx, cy, w, h) & (self.V <= lid + (self.U - cx) * tilt), iris)
        self.ellipse(cx + w * 0.35, cy - h * 0.45, w * 0.2, h * 0.18, 0xffffff, 0.9)
        self.line([(cx - w * 1.12, lid - w * 1.12 * tilt), (cx + w * 1.12, lid + w * 1.12 * tilt)], h * 0.22, INK)

    def guide_eye(self, cx, cy, w, h, iris=0x2a2230, sclera=None, slant=0.0, lid_r=0.016, lashes=0, shadow=None):
        """Ojo de la imagen guía: media luna con la parte de arriba PLANA (párpado), iris oscuro con brillito,
        párpado grueso un poco más ancho que el ojo e inclinado hacia afuera (slant > 0 baja la orilla de afuera)."""
        side = 1 if cx > 0.5 else -1
        top = cy + (self.U - cx) * (-slant * side)  # línea del párpado
        if shadow is not None:  # sombra de ojos (conejita)
            self.fill(self._ell(cx, cy + h * 0.15, w * 1.05, h * 0.95) & (self.V > top), shadow)
        if sclera is not None:
            self.fill(self._ell(cx, cy, w, h) & (self.V <= top), sclera)
            self.fill(self._ell(cx + side * w * 0.05, cy - h * 0.05, w * 0.6, h * 0.95) & (self.V <= top), iris)
        else:
            self.fill(self._ell(cx, cy, w, h) & (self.V <= top), iris)
        self.ellipse(cx - side * w * 0.12, cy - h * 0.3, w * 0.16, h * 0.16, 0xffffff, 0.95)
        x0, x1 = cx - w * 1.12, cx + w * 1.12
        self.line([(x0, cy + (x0 - cx) * (-slant * side)), (x1, cy + (x1 - cx) * (-slant * side))], lid_r, INK)
        xo = cx + side * w * 1.12
        yo = cy + (xo - cx) * (-slant * side)
        for k in range(lashes):  # pestañitas en la orilla de afuera
            self.line([(xo, yo), (xo + side * 0.035, yo + 0.02 + k * 0.025)], lid_r * 0.6, INK)

    def lid_eye(self, cx, cy, w, h, iris=0x2a2230, sclera=None, iris_w=0.62, lid=0.02, ext=1.18, droop=0.0,
                shadow=None, lashes=0, shine=True):
        """Ojo de la imagen guía (v5). Párpado = barra gruesa y recta en cy (droop baja la punta de afuera);
        abajo media luna: blanca con iris oscuro en medio (sclera) o toda de color; shadow = sombra en arco arriba."""
        side = 1 if cx > 0.5 else -1
        lid_y = lambda x: cy - droop * max(0.0, (x - cx) * side) / (w * ext)
        if shadow is not None:
            self.fill(self._ell(cx, cy, w * 1.02, h * 1.05) & (self.V > cy), shadow)
        below = self.V <= cy + 0.003
        if sclera is not None:
            self.fill(self._ell(cx, cy, w, h) & below, sclera)
            self.fill(self._ell(cx, cy, w * iris_w, h * 0.92) & below, iris)
        else:
            self.fill(self._ell(cx, cy, w, h) & below, iris)
        if shine:
            self.ellipse(cx + side * w * 0.18, cy - h * 0.38, w * 0.13, h * 0.13, 0xffffff, 0.95)
        x0, x1 = cx - side * w * ext * 0.95, cx + side * w * ext
        self.line([(x0, lid_y(x0)), (cx, cy), (x1, lid_y(x1))], lid, INK)
        for k in range(lashes):  # pestañitas que se enroscan hacia arriba en la orilla de afuera
            yo = lid_y(x1)
            self.arc(x1 - side * 0.005, yo + 0.022 + k * 0.022, 0.025, 0.022, -math.pi / 2 if side > 0 else -math.pi / 2,
                     0.3 if side > 0 else -math.pi - 0.3, lid * 0.55, INK, n=10)

    def mouth_flat(self, cx, cy, w, depth, color=INK, r=0.01, curl=0.0):
        """Boca ω ancha y plana (ajolote) o con las puntas hacia arriba (curl)."""
        hw = w / 4
        self.arc(cx - hw, cy, hw, depth, math.pi, 2 * math.pi, r, color)
        self.arc(cx + hw, cy, hw, depth, math.pi, 2 * math.pi, r, color)
        if curl:
            for sx in (-1, 1):
                ex = cx + sx * w / 2
                self.line([(ex, cy), (ex + sx * curl * 0.5, cy + curl)], r, color)

    def round_eye(self, cx, cy, rx, ry, iris=0x2a2230):
        """Ojo redondo grande (gato, perrito) con dos brillos."""
        self.ellipse(cx, cy, rx, ry, iris)
        self.ellipse(cx - rx * 0.3, cy + ry * 0.35, rx * 0.38, ry * 0.32, 0xffffff)
        self.ellipse(cx + rx * 0.35, cy - ry * 0.4, rx * 0.17, ry * 0.14, 0xffffff, 0.85)

    def mouth_w(self, cx, cy, w, color=INK, r=0.009):
        """Boquita ":3" / "ω" (como la del prota)."""
        self.arc(cx - w / 2, cy, w / 2, w * 0.6, math.pi, 2 * math.pi, r, color)
        self.arc(cx + w / 2, cy, w / 2, w * 0.6, math.pi, 2 * math.pi, r, color)

    def done(self):
        n = self.n
        img = self.img.reshape(n, self.SS, n, self.SS, 3).mean(axis=(1, 3))
        return np.clip(img + paint_noise(n, n, 0.022)[..., None], 0, 1)


def star(cx, cy, r, inner=0.45):
    return [(cx + r * (1 if k % 2 == 0 else inner) * math.cos(math.pi / 2 + k * math.pi / 5),
             cy + r * (1 if k % 2 == 0 else inner) * math.sin(math.pi / 2 + k * math.pi / 5)) for k in range(10)]


def paint_star(c, cx, cy, r, color, center):
    pts = star(cx, cy, r)
    for k in range(10):
        c.poly([(cx, cy), pts[k], pts[(k + 1) % 10]], color)
    c.ellipse(cx, cy, r * 0.3, r * 0.3, center)


def paint_tiles():
    out = {}

    # --- Mapache (v5, imagen guía): antifaz de dos lóbulos unidos con muesca sobre la nariz, cejas blancas que
    #     abrazan el antifaz, ojos grandes de media luna (blanco + iris oscuro) con párpado grueso un poco caído,
    #     hocico blanco que sube hasta la muesca, nariz de trapecio con brillo y boquita ω chiquita.
    c = Canvas('r_fur')
    for s in (-1, 1):
        c.ellipse(0.5 + s * 0.175, 0.6, 0.165, 0.11, 0xf3f0ea, rot=s * 0.12)  # cejas blancas (se ven arriba del antifaz)
    for s in (-1, 1):
        c.ellipse(0.5 + s * 0.18, 0.5, 0.2, 0.135, 0x3b3c48, rot=s * -0.08)  # lóbulos del antifaz
    c.rect(0.38, 0.45, 0.62, 0.58, 0x3b3c48, radius=0.04)
    c.ellipse(0.5, 0.25, 0.25, 0.17, 0xf3f0ea)  # hocico
    c.ellipse(0.5, 0.36, 0.09, 0.09, 0xf3f0ea)  # sube a la muesca del antifaz
    for s in (-1, 1):
        c.lid_eye(0.5 + s * 0.175, 0.53, 0.1, 0.1, sclera=0xfbf8f1, iris=0x2b2733, iris_w=0.58, lid=0.022, droop=0.025)
    c.poly([(0.455, 0.375), (0.545, 0.375), (0.522, 0.335), (0.478, 0.335)], INK)  # nariz
    c.ellipse(0.5, 0.372, 0.047, 0.016, INK)
    c.ellipse(0.484, 0.372, 0.016, 0.007, 0x8a8c99)
    c.line([(0.5, 0.335), (0.5, 0.31)], 0.009, INK)
    c.mouth_w(0.5, 0.31, 0.06, r=0.01)
    out['raccoon_face'] = c.done()

    # --- Bulldog (v5): párpados como barras negras GRUESAS y rectas, ojo verde limón sin pupila (media luna), hocico
    #     crema cuadrado-redondeado, nariz ovalada grande con brillo y boca ω ancha con las puntas arriba.
    c = Canvas('b_fur')
    c.rect(0.29, 0.06, 0.71, 0.4, 0xfbe7c6, radius=0.11)
    for s in (-1, 1):
        c.fill(c._ell(0.5 + s * 0.2, 0.57, 0.122, 0.122) & (c.V <= 0.57), 0x4f6b26)  # orilla oscura: que el ojo se note
        c.lid_eye(0.5 + s * 0.2, 0.57, 0.108, 0.105, iris=0xc4ee7e, lid=0.026, ext=1.12, shine=False)
        c.fill(c._ell(0.5 + s * 0.2, 0.57, 0.108, 0.105) & (c.V <= 0.57) & (c.V > 0.57 - 0.03), 0x8fc04f)  # sombra del párpado
        c.line([(0.5 + s * 0.2 - 0.118, 0.575), (0.5 + s * 0.2 + 0.118, 0.575)], 0.026, INK)
    c.ellipse(0.5, 0.37, 0.07, 0.042, INK)  # nariz
    c.ellipse(0.48, 0.382, 0.022, 0.011, 0x8a8c99)
    c.line([(0.5, 0.33), (0.5, 0.285)], 0.011, INK)
    c.mouth_flat(0.5, 0.285, 0.2, 0.045, r=0.012, curl=0.025)
    out['bulldog_face'] = c.done()

    # --- Ajolote (v5): ojitos muy separados de "-_-": párpado corto y grueso con media lunita oscura, chapitas rosas
    #     y boca ω ancha y plana.
    c = Canvas('a_skin')
    for s in (-1, 1):
        c.lid_eye(0.5 + s * 0.24, 0.53, 0.07, 0.11, iris=0x2a1f26, lid=0.022, ext=1.2, droop=0.0, shine=False)
        c.ellipse(0.5 + s * 0.33, 0.37, 0.06, 0.038, 0xff7aa2, alpha=0.75)
    c.mouth_flat(0.5, 0.45, 0.22, 0.05, r=0.013)
    out['axolotl_face'] = c.done()

    # --- Conejita (v5): sombra rosa en arco sobre el ojo, ojo café de media luna con dos pestañitas que se enroscan,
    #     naricita rosa, ω chiquita y dos rayitas rosas en diagonal en cada cachete.
    c = Canvas('c_fur')
    for s in (-1, 1):
        c.lid_eye(0.5 + s * 0.18, 0.52, 0.085, 0.08, iris=0x4a2f2f, lid=0.013, ext=1.2, shadow=0xf6b8c8, lashes=2, shine=False)
        for k, (dx, dy) in enumerate(((0.33, 0.43), (0.32, 0.38))):
            x, y = 0.5 + s * dx, dy
            c.line([(x - 0.03, y + s * 0.0), (x + 0.03, y - 0.012)] if s > 0 else [(x + 0.03, y), (x - 0.03, y - 0.012)], 0.012, 0xf3a0b6)
    c.poly([(0.47, 0.42), (0.53, 0.42), (0.5, 0.39)], 0xf58aa8)
    c.ellipse(0.5, 0.415, 0.032, 0.012, 0xf58aa8)
    c.line([(0.5, 0.39), (0.5, 0.37)], 0.008, INK)
    c.mouth_w(0.5, 0.37, 0.065, r=0.01)
    out['bunny_face'] = c.done()

    # --- Perrito (shiba): cachetes y cejitas blancas, ojos redondos.
    c = Canvas('d_fur')
    c.ellipse(0.5, 0.18, 0.42, 0.26, 0xffffff)
    for s in (-1, 1):
        c.ellipse(0.5 + s * 0.3, 0.32, 0.16, 0.14, 0xffffff)
        c.ellipse(0.5 + s * 0.17, 0.72, 0.06, 0.035, 0xfff1dc, rot=s * 0.25)  # cejitas cremita
        c.arc(0.5 + s * 0.18, 0.52, 0.065, 0.06, 0.25, math.pi - 0.25, 0.017, INK)  # ojitos cerrados de gusto ^ ^
    out['dog_face'] = c.done()

    # --- Perico: ojos de flojera con anillo blanco y cachete amarillo.
    c = Canvas('p_green')
    for s in (-1, 1):
        c.ellipse(0.5 + s * 0.2, 0.34, 0.13, 0.1, 0xffe680)
        c.ellipse(0.5 + s * 0.18, 0.55, 0.11, 0.1, 0xffffff)
        c.arc(0.5 + s * 0.18, 0.5, 0.07, 0.065, 0.25, math.pi - 0.25, 0.018, INK)  # ojitos cerrados de gusto
    out['parrot_face'] = c.done()

    # --- Gato atigrado: rayas en la frente, hocico blanco, ojos redondos y ω.
    c = Canvas('k_fur')
    for k, (x, h) in enumerate(((0.43, 0.13), (0.5, 0.17), (0.57, 0.13))):
        c.poly([(x - 0.025, 1.0), (x + 0.025, 1.0), (x, 1.0 - h)], 0xd0702a)
    c.ellipse(0.5, 0.24, 0.26, 0.17, 0xfffcf6)
    for s in (-1, 1):
        c.line([(0.5 + s * 0.42, 0.62), (0.5 + s * 0.34, 0.6)], 0.012, 0xd0702a)
        c.line([(0.5 + s * 0.43, 0.52), (0.5 + s * 0.35, 0.53)], 0.012, 0xd0702a)
        c.round_eye(0.5 + s * 0.19, 0.5, 0.085, 0.105, iris=0x3a2418)
        c.soft(0.5 + s * 0.31, 0.33, 0.07, 0.045, 0xff8fa8, 0.5)
        for dy, ang in ((0.32, 0.12), (0.28, -0.05)):  # bigotes
            c.line([(0.5 + s * 0.3, dy), (0.5 + s * 0.48, dy + ang * 0.2)], 0.007, 0x4a3a32)
    c.poly([(0.47, 0.36), (0.53, 0.36), (0.5, 0.325)], 0xff8fa8)
    c.mouth_w(0.5, 0.305, 0.05)
    out['cat_face'] = c.done()

    # --- Costado del gato: rayas de tigre arriba, panza blanca abajo.
    c = Canvas('k_fur')
    c.rect(0.0, 0.0, 1.0, 0.33, 0xfffcf6)
    for x in np.linspace(0.15, 0.85, 5):
        c.poly([(x - 0.05, 1.0), (x + 0.05, 1.0), (x + 0.015, 0.5), (x - 0.015, 0.5)], 0xd0702a)
    out['cat_side'] = c.done()

    # --- Frentes de ropa.
    c = Canvas('r_fur')  # mapache: pecho gris con el peto del overol, tirantes, botones de estrella y bolsillo punteado
    c.rect(0.2, 0.0, 0.8, 0.86, 0x4f8fe0, radius=0.04)
    for x, dx in ((0.27, -0.06), (0.73, 0.06)):
        c.line([(x, 0.84), (x + dx, 1.0)], 0.045, 0x4f8fe0)  # tirantes
    for sx in (-1, 1):
        paint_star(c, 0.5 + sx * 0.21, 0.78, 0.045, 0xffd24a, 0xf0b62e)
    c.dashes(0.38, 0.62, 0.62, 0.62, 0xd6e6ff, r=0.006, n=6)
    c.dashes(0.38, 0.44, 0.62, 0.44, 0xd6e6ff, r=0.006, n=6)
    c.dashes(0.38, 0.44, 0.38, 0.62, 0xd6e6ff, r=0.006, n=4)
    c.dashes(0.62, 0.44, 0.62, 0.62, 0xd6e6ff, r=0.006, n=4)
    out['raccoon_front'] = c.done()

    c = Canvas('navy')  # camisa del guardia: cuello, botones claros, estrella dorada
    c.poly([(0.32, 1.0), (0.5, 0.83), (0.5, 0.75), (0.4, 0.88)], 0x2c3c78)
    c.poly([(0.68, 1.0), (0.5, 0.83), (0.5, 0.75), (0.6, 0.88)], 0x2c3c78)
    c.poly([(0.44, 1.0), (0.5, 0.86), (0.56, 1.0)], 0xeef1f8)
    for y in (0.66, 0.5, 0.34, 0.18):
        c.ellipse(0.5, y, 0.027, 0.027, 0x9fb4e8)
    paint_star(c, 0.7, 0.6, 0.1, 0xffcf4a, 0xe8a92c)
    out['bulldog_front'] = c.done()

    c = Canvas('red')  # chaleco del repartidor: franja amarilla, parche y cierre
    c.rect(0.0, 0.18, 1.0, 0.3, 0xffe58a)
    c.line([(0.5, 0.0), (0.5, 1.0)], 0.008, 0xa8281e)
    c.rect(0.6, 0.55, 0.8, 0.75, 0xffe58a, radius=0.02)
    c.rect(0.65, 0.6, 0.75, 0.66, 0xd2342a, radius=0.01)
    out['axolotl_front'] = c.done()

    c = Canvas('c_shirt')  # blusa rosa con peto verde, tirantes y bolsillo
    c.rect(0.24, 0.0, 0.76, 0.66, 0x4fcf76, radius=0.04)
    for x, dx in ((0.31, -0.05), (0.69, 0.05)):
        c.line([(x, 0.64), (x + dx, 1.0)], 0.04, 0x4fcf76)
    c.rect(0.4, 0.3, 0.6, 0.48, 0x9be8b0, radius=0.03)
    c.ellipse(0.5, 0.42, 0.035, 0.022, 0x3fb562)
    out['bunny_front'] = c.done()

    c = Canvas('yellow', size=128)  # caja de pedidos: placa roja con carrito
    c.rect(0.16, 0.24, 0.84, 0.76, 0xe5372c, radius=0.06)
    c.line([(0.28, 0.66), (0.36, 0.66), (0.43, 0.44), (0.66, 0.44), (0.72, 0.6), (0.4, 0.6)], 0.022, 0xffffff)
    c.ellipse(0.47, 0.35, 0.035, 0.035, 0xffffff)
    c.ellipse(0.63, 0.35, 0.035, 0.035, 0xffffff)
    out['moto_box'] = c.done()
    return out


# El recuadro de la caja de la moto (128 px) va en la zona de tiras, a la derecha de las tiras usadas.
def _extra_rect_px():
    x0 = (len(STRIP_NAMES) * STRIP_W + 7) // 8 * 8
    return x0, TEX - 128


def build_texture():
    img = np.ones((TEX, TEX, 3), np.float32)
    for i, name in enumerate(STRIP_NAMES):
        top, bot = STRIPS[name]
        g = gradient(top, bot, STRIP_H, STRIP_W) + paint_noise(STRIP_H, STRIP_W, 0.025)[..., None]
        img[TEX - STRIP_H:, i * STRIP_W:(i + 1) * STRIP_W] = np.clip(g, 0, 1)
    tiles = paint_tiles()
    for k, name in enumerate(TILES):
        r, c = divmod(k, 4)
        y0 = TEX - STRIP_H - (r + 1) * TILE
        img[y0:y0 + TILE, c * TILE:(c + 1) * TILE] = tiles[name]
    x0, y0 = _extra_rect_px()
    assert x0 + 128 <= TEX
    img[y0:y0 + 128, x0:x0 + 128] = tiles['moto_box']
    image = bpy.data.images.new('staff_kit', TEX, TEX, alpha=False)
    rgba = np.ones((TEX, TEX, 4), np.float32)
    rgba[..., :3] = img
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    return image


def strip_rect(name):
    i = STRIP_NAMES.index(name)
    p = 3 / TEX
    return i * STRIP_W / TEX + p, (TEX - STRIP_H) / TEX + p, STRIP_W / TEX - 2 * p, STRIP_H / TEX - 2 * p


def tile_rect(name):
    p = 2 / TEX
    if name in TILES_EXTRA:
        x0, y0 = _extra_rect_px()
        return x0 / TEX + p, y0 / TEX + p, 128 / TEX - 2 * p, 128 / TEX - 2 * p
    k = TILES.index(name)
    r, c = divmod(k, 4)
    y0 = TEX - STRIP_H - (r + 1) * TILE
    return c * TILE / TEX + p, y0 / TEX + p, TILE / TEX - 2 * p, TILE / TEX - 2 * p


# =========================================================================== Geometría

FLAT = False  # v4: sombreado suave + normales ponderadas (caras planas, orillas suaves), como la imagen guía


def _select(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def _uv(obj, color, tile=None, front=-0.35, side=False, square=False):
    """Tira de color por altura. Con tile: las caras que miran al frente (o a los lados, con side) usan el recuadro
    pintado con proyección plana; las demás, la tira del mismo color."""
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uvl = me.uv_layers.active
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    xmin, ymin, zmin = min(xs), min(ys), min(zs)
    sw, sd, sh = max(max(xs) - xmin, 1e-4), max(max(ys) - ymin, 1e-4), max(max(zs) - zmin, 1e-4)
    cx, cy = (xmin + max(xs)) / 2, (ymin + max(ys)) / 2
    su0, sv0, suw, svh = strip_rect(color)
    tu0, tv0, tuw, tvh = tile_rect(tile) if tile else (0, 0, 0, 0)
    for poly in me.polygons:
        n = poly.normal
        use_tile = tile and ((abs(n.x) > 0.5) if side else (n.y < front))
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            t = (co.z - zmin) / sh
            if use_tile:
                u = ((co.y - ymin) / sd if n.x > 0 else 1 - (co.y - ymin) / sd) if side else (co.x - xmin) / sw
                if square:  # misma escala en u y v: la cara pintada no se aplasta aunque la cabeza sea más ancha que alta
                    t = 0.5 + (co.z - (zmin + sh / 2)) / sw
                uvl.data[li].uv = (tu0 + u * tuw, tv0 + t * tvh)
            else:
                a = 0.5 + 0.35 * math.sin(math.atan2(co.y - cy, co.x - cx))
                uvl.data[li].uv = (su0 + a * suw, sv0 + t * svh)


def _finish(obj, color, tile=None, smooth=None, bevel=0.0, seg=2, taper=1.0, taper_y=None, front=-0.35, side=False):
    _select(obj)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new('bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = seg
        mod.limit_method = 'NONE'
        bpy.ops.object.modifier_apply(modifier=mod.name)
    if taper != 1.0 or taper_y is not None:
        zs = [v.co.z for v in obj.data.vertices]
        zmin, zmax = min(zs), max(zs)
        ty = taper if taper_y is None else taper_y
        for v in obj.data.vertices:
            t = (v.co.z - zmin) / max(zmax - zmin, 1e-4)
            v.co.x *= 1 + (taper - 1) * t
            v.co.y *= 1 + (ty - 1) * t
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.data.update()
    _uv(obj, color, tile, front, side)
    sm = (not FLAT) if smooth is None else smooth
    for p in obj.data.polygons:
        p.use_smooth = sm
    if sm and bevel > 0:
        # Normales ponderadas: las caras grandes quedan planas y los biseles redondean la orilla (look "juguete").
        _select(obj)
        wn = obj.modifiers.new('wn', 'WEIGHTED_NORMAL')
        wn.keep_sharp = False
        wn.weight = 100
        bpy.ops.object.modifier_apply(modifier=wn.name)
    return obj


def rbox(size, loc, color, r=0.3, seg=2, rot=(0, 0, 0), taper=1.0, taper_y=None, tile=None, front=-0.35, side=False, smooth=None):
    """Caja biselada: la pieza base. r = redondez (0 = caja, 1 = casi bola)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = size
    return _finish(o, color, tile, smooth, bevel=r * min(size) * 0.49, seg=seg, taper=taper, taper_y=taper_y, front=front, side=side)


def ball(radius, loc, color, scale=(1, 1, 1), rot=(0, 0, 0), seg=10, rings=7, tile=None, front=-0.35, smooth=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=radius, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    return _finish(o, color, tile, smooth, front=front)


def cyl(radius, depth, loc, color, rot=(0, 0, 0), verts=10, scale=(1, 1, 1), bevel=0.0, r2=None, smooth=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=radius, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    return _finish(o, color, smooth=smooth, bevel=bevel, seg=1)


def noodle(points, radius, color, taper_end=1.0, smooth=True):
    """Brazo/cola de fideo: curva bezier con grosor (los fideos se ven mejor suaves, como en la imagen)."""
    cu = bpy.data.curves.new('noodle', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = 1
    cu.resolution_u = 3
    cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(points) - 1)
    for bp, co in zip(sp.bezier_points, points):
        bp.co = co
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
    sp.bezier_points[-1].radius = taper_end
    o = bpy.data.objects.new('noodle', cu)
    bpy.context.scene.collection.objects.link(o)
    _select(o)
    bpy.ops.object.convert(target='MESH')
    return _finish(bpy.context.active_object, color, smooth=smooth)


def floor(obj):
    """Pieza que se queda en el piso aunque el cuerpo suba por LEG_EXT (la escoba)."""
    obj['noshift'] = 1
    return obj


def keep(obj):
    """Marca una pieza fina (escoba, copete, escudo...) para que no se funda: conserva su forma nítida."""
    obj['nofuse'] = 1
    return obj


def _join(pieces):
    bpy.ops.object.select_all(action='DESELECT')
    for p in pieces:
        p.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    if len(pieces) > 1:
        bpy.ops.object.join()
    return bpy.context.active_object


def fuse(pieces, voxel=0.009, smooth=6, faces=600):
    """Funde las piezas en UNA sola malla orgánica (como el prota): remallado por vóxeles, suavizado que redondea
    uniones y esquinas, y reducción de polígonos para el navegador. Los UV (colores y caras pintadas) se copian de las
    piezas originales: cada cara nueva toma la proyección de la cara original más cercana, así no se embarran colores."""
    obj = _join(pieces)
    src = obj.copy()
    src.data = obj.data.copy()
    bpy.context.scene.collection.objects.link(src)
    _select(obj)
    m = obj.modifiers.new('remesh', 'REMESH')
    m.mode = 'VOXEL'
    m.voxel_size = voxel
    m.adaptivity = 0.0
    bpy.ops.object.modifier_apply(modifier=m.name)
    if smooth:
        m = obj.modifiers.new('smooth', 'LAPLACIANSMOOTH')
        m.iterations = smooth
        m.lambda_factor = 0.8
        m.use_volume_preserve = True
        bpy.ops.object.modifier_apply(modifier=m.name)
    # UV por la cara original más cercana (triangulada para interpolar con baricéntricas).
    bm = bmesh.new()
    bm.from_mesh(src.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    # Fuera las caras enterradas (la cabeza dentro de la oreja, etc.): solo cuentan las que quedan en la superficie.
    surf = BVHTree.FromPolygons([v.co.copy() for v in obj.data.vertices], [tuple(p.vertices) for p in obj.data.polygons])
    buried = [f for f in bm.faces if surf.find_nearest(f.calc_center_median())[3] > voxel * 2.5]
    if len(buried) < len(bm.faces):
        bmesh.ops.delete(bm, geom=buried, context='FACES')
    bm.faces.ensure_lookup_table()
    suv = bm.loops.layers.uv.active
    tree = BVHTree.FromBMesh(bm)
    strip_v = (TEX - STRIP_H) / TEX

    def region(center):
        _, _, fi, _ = tree.find_nearest(center)
        tri = bm.faces[fi]
        uvs = [l[suv].uv.copy() for l in tri.loops]
        cu, cv = sum(u.x for u in uvs) / 3, sum(u.y for u in uvs) / 3
        key = ('s', int(cu * TEX // STRIP_W)) if cv >= strip_v else ('t', int(cu * TEX // TILE), int((TEX - STRIP_H - cv * TEX) // TILE))
        return key, tri, uvs, cu, cv

    # 1) Región de color por cara (en la malla densa), con filtro de mayoría para quitar picos sueltos.
    me = obj.data
    keys, key_id = [], {}
    reg = []
    for p in me.polygons:
        k = region(p.center)[0]
        if k not in key_id:
            key_id[k] = len(keys)
            keys.append(k)
        reg.append(key_id[k])
    edge_faces = {}
    for p in me.polygons:
        for ek in p.edge_keys:
            edge_faces.setdefault(ek, []).append(p.index)
    nbrs = [[] for _ in me.polygons]
    for fl in edge_faces.values():
        if len(fl) == 2:
            nbrs[fl[0]].append(fl[1])
            nbrs[fl[1]].append(fl[0])
    for _ in range(3):
        new = reg[:]
        for i, nb in enumerate(nbrs):
            cnt = {}
            for j in nb:
                cnt[reg[j]] = cnt.get(reg[j], 0) + 1
            best = max(cnt, key=cnt.get) if cnt else reg[i]
            if best != reg[i] and cnt[best] >= 3:
                new[i] = best
        reg = new
    # 2) Orilla entre colores en línea suave (no en escalerita): se alisan los vértices de la orilla a lo largo de
    #    ella y se regresan a la superficie.
    surf2 = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
    bnb = {}
    for (va, vb), fl in edge_faces.items():
        if len(fl) == 2 and reg[fl[0]] != reg[fl[1]]:
            bnb.setdefault(va, []).append(vb)
            bnb.setdefault(vb, []).append(va)
    for _ in range(6):
        pos = {vi: me.vertices[vi].co.copy() for vi in bnb}
        for vi, nb in bnb.items():
            if len(nb) == 2:
                tgt = pos[vi] * 0.5 + (pos[nb[0]] + pos[nb[1]]) * 0.25
                me.vertices[vi].co = surf2.find_nearest(tgt)[0]
    for p, r in zip(me.polygons, reg):
        p.material_index = r
    # 3) Reducción de polígonos protegiendo la orilla (la región viaja en material_index).
    n = len(me.polygons)
    if n > faces:
        vg = obj.vertex_groups.new(name='free')
        vg.add([v.index for v in me.vertices if v.index not in bnb], 1.0, 'REPLACE')
        m = obj.modifiers.new('dec', 'DECIMATE')
        m.ratio = faces / n
        m.vertex_group = 'free'
        m.vertex_group_factor = 10.0
        bpy.ops.object.modifier_apply(modifier=m.name)
        obj.vertex_groups.clear()
    # 4) UV por región: tiras con degradado por altura; recuadros pintados proyectados desde las caras originales
    #    de ESA región (así la cara pintada no se cruza con la del cuerpo).
    by_key = {}
    for fc in bm.faces:
        uvs = [l[suv].uv for l in fc.loops]
        cu, cv = sum(u.x for u in uvs) / 3, sum(u.y for u in uvs) / 3
        k = ('s', int(cu * TEX // STRIP_W)) if cv >= strip_v else ('t', int(cu * TEX // TILE), int((TEX - STRIP_H - cv * TEX) // TILE))
        by_key.setdefault(k, []).append(fc)
    trees = {}
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uvl = me.uv_layers.active
    zs = [v.co.z for v in me.vertices]
    zmin, zh = min(zs), max(max(zs) - min(zs), 1e-4)
    for poly in me.polygons:
        k = keys[min(poly.material_index, len(keys) - 1)]
        if k[0] == 's':
            pad = 3 / TEX
            u0, v0, uw, vh = k[1] * STRIP_W / TEX + pad, strip_v + pad, STRIP_W / TEX - 2 * pad, STRIP_H / TEX - 2 * pad
            for li in poly.loop_indices:
                t = (me.vertices[me.loops[li].vertex_index].co.z - zmin) / zh
                uvl.data[li].uv = (u0 + 0.5 * uw, v0 + t * vh)
        else:
            if k not in trees:
                fl = by_key[k]
                vs = [v.co.copy() for fc in fl for v in fc.verts]
                trees[k] = (BVHTree.FromPolygons(vs, [(3 * i, 3 * i + 1, 3 * i + 2) for i in range(len(fl))]), fl)
            tr, fl = trees[k]
            _, _, fi, _ = tr.find_nearest(poly.center)
            tri = fl[fi]
            col, row = k[1], k[2]
            pad = 2 / TEX
            x0, y0 = col * TILE / TEX + pad, (TEX - STRIP_H - (row + 1) * TILE) / TEX + pad
            x1, y1 = x0 + TILE / TEX - 2 * pad, y0 + TILE / TEX - 2 * pad
            a, b, c = (l.vert.co for l in tri.loops)
            ua, ub, uc = (Vector((l[suv].uv.x, l[suv].uv.y, 0)) for l in tri.loops)
            for li in poly.loop_indices:
                uv = barycentric_transform(me.vertices[me.loops[li].vertex_index].co, a, b, c, ua, ub, uc)
                uvl.data[li].uv = (min(max(uv.x, x0), x1), min(max(uv.y, y0), y1))
        poly.material_index = 0
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    bpy.data.objects.remove(src, do_unlink=True)
    return obj


FUSE_SMOOTH = {'armL': 2, 'armR': 2, 'legL': 3, 'legR': 3}  # menos suavizado: manos y pies conservan sus chichones
FUSE_FACES = {'head': 750, 'body': 480, 'armL': 240, 'armR': 240, 'legL': 200, 'legR': 200, 'tail': 160}


def part(name, pieces, pivot, parent, materials, fuse_key=None):
    """Junta piezas en una malla con el origen en la articulación y la cuelga de la raíz.
    Con fuse_key, las piezas normales se funden en una sola malla orgánica y las marcadas con keep() se pegan aparte."""
    if fuse_key:
        soft_p = [p for p in pieces if not p.get('nofuse')]
        hard_p = [p for p in pieces if p.get('nofuse')]
        pieces = ([fuse(soft_p, faces=FUSE_FACES.get(fuse_key, 400), smooth=FUSE_SMOOTH.get(fuse_key, 6))] if soft_p else []) + hard_p
    bpy.ops.object.select_all(action='DESELECT')
    for p in pieces:
        p.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    if len(pieces) > 1:
        bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = obj.data.name = name
    bpy.context.scene.cursor.location = pivot
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    if not obj.data.materials or obj.data.materials[0] is None:
        obj.data.materials.clear()
        obj.data.materials.append(materials)
    obj.parent = parent
    return obj


HEAD_S = 0.86   # personal animalito: cabeza un poco más chica que el cuerpo, como en la imagen guía
LEG_EXT = 0.08  # y piernas más largas: todo lo de arriba de la rodilla sube esto y la pierna se estira


def assemble(name, P, mat, pivots, fused=False, head_s=None):
    if fused:  # escala la cabeza (y todo lo que trae encima) desde el cuello
        from mathutils import Matrix
        bpy.context.view_layer.update()  # matrix_world al día antes de hornear las transformaciones
        n = Vector(pivots['head'])
        M = Matrix.Translation(n) @ Matrix.Scale(head_s or HEAD_S, 4) @ Matrix.Translation(-n)
        for o in P['head']:
            o.data.transform(o.matrix_world)
            o.matrix_world = Matrix.Identity(4)
            o.data.transform(M)
        up = Matrix.Translation((0, 0, LEG_EXT))
        for key, pieces in P.items():
            for o in pieces:
                o.data.transform(o.matrix_world)
                o.matrix_world = Matrix.Identity(4)
                if o.get('noshift'):
                    continue
                if key.startswith('leg'):  # pie y dobladillo se quedan en el piso; el resto de la pierna se estira
                    for v in o.data.vertices:
                        if v.co.z > 0.115:
                            v.co.z += LEG_EXT
                else:
                    o.data.transform(up)
        pivots = {k: (p[0], p[1], p[2] + LEG_EXT) for k, p in pivots.items()}
    R = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(R)
    for key, pieces in P.items():
        if pieces:
            part(f'{name}_{key}', pieces, pivots[key], R, mat, fuse_key=key if fused else None)
    return R


def mitten(s, x, z, color, size=1.0):
    """Mano grande de mitón con deditos (como las del prota), con la palma hacia el frente y un poco abierta."""
    k = size
    out = [rbox((0.12 * k, 0.07 * k, 0.11 * k), (x, -0.02, z), color, r=0.8, rot=(0, s * 0.35, 0))]
    for j, (dx, dz) in enumerate(((0.05, -0.05), (0.068, -0.005), (0.06, 0.04))):  # tres deditos hacia afuera/abajo
        out.append(ball(0.032 * k, (x + s * dx * k, -0.02, z + dz * k), color, scale=(1.15, 0.9, 1.0), seg=8, rings=6))
    out.append(ball(0.03 * k, (x - s * 0.045 * k, -0.04, z + 0.05 * k), color, scale=(1, 0.9, 1.2), seg=8, rings=6))  # pulgar
    return out


# =========================================================================== Bípedos

HEAD_Z = 0.6             # cuello (base de la cabeza)
SHOULDER = (0.12, 0.52)  # hombro (x, z)
PIV = {'body': (0, 0, 0.2), 'head': (0, 0, HEAD_Z), 'armL': (SHOULDER[0], 0, SHOULDER[1]), 'armR': (-SHOULDER[0], 0, SHOULDER[1]),
       'legL': (0.085, 0, 0.22), 'legR': (-0.085, 0, 0.22), 'tail': (0, 0.13, 0.28)}


def biped_base(fur, top, shorts, front_tile, sleeve, legs=None, feet=None):
    """Torso de trapecio, short, patitas cuadradas, brazos de fideo abiertos con manos grandes."""
    legs = legs or shorts
    feet = feet or fur
    P = {k: [] for k in ('body', 'head', 'armL', 'armR', 'legL', 'legR', 'tail')}
    P['body'] += [
        rbox((0.32, 0.24, 0.32), (0, 0, 0.45), top, r=0.35, taper=0.7, tile=front_tile, front=-0.3),
        rbox((0.34, 0.27, 0.13), (0, 0, 0.28), shorts, r=0.4),
    ]
    for s, key in ((1, 'legL'), (-1, 'legR')):
        P[key] += [
            rbox((0.12, 0.13, 0.16), (s * 0.085, 0, 0.15), legs, r=0.35),
            rbox((0.13, 0.17, 0.07), (s * 0.085, -0.025, 0.035), feet, r=0.8, seg=3),  # piecito
        ]
    for s, key in ((1, 'armL'), (-1, 'armR')):
        sx, sz = SHOULDER
        P[key] += [noodle([(s * sx, 0, sz), (s * 0.23, -0.01, 0.48), (s * 0.3, -0.02, 0.41)], 0.034, sleeve)]
        P[key] += mitten(s, s * 0.34, 0.37, fur)
    return P


# ----------------------------------------------------------------- v4 (imagen guía)

H_NECK = 0.55            # cuello
SHOULDER4 = (0.15, 0.5)  # hombro (x, z)
PIV4 = {'body': (0, 0, 0.2), 'head': (0, 0, H_NECK), 'armL': (SHOULDER4[0], 0, SHOULDER4[1]), 'armR': (-SHOULDER4[0], 0, SHOULDER4[1]),
        'legL': (0.09, 0, 0.24), 'legR': (-0.09, 0, 0.24), 'tail': (0, 0.14, 0.3)}


def soft(size, loc, color, bevel, seg=2, rot=(0, 0, 0), taper=1.0, taper_y=None, tile=None, front=-0.35, side=False):
    """Caja de juguete: orillas biseladas (ancho absoluto) y caras planas con normales ponderadas."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = size
    return _finish(o, color, tile, True, bevel=min(bevel, min(size) * 0.49), seg=seg, taper=taper, taper_y=taper_y, front=front, side=side)


def head4(size, loc, color, tile, bevel, taper=0.9, cheek=0.0, cheek_z=0.3, top=0.0, snout=0.0, snout_z=0.3, snout_w=0.35, snout_h=0.16):
    """Cabeza esculpida (estilo imagen guía): caja muy redondeada y subdividida que se deforma antes de pintarla:
    cheek = cachetes que se abren a los lados a la altura cheek_z (0 abajo, 1 arriba), top = domo más ancho arriba,
    snout = hocico que sale al frente donde está pintado. La cara pintada se proyecta DESPUÉS, así sigue la forma."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.scale = size
    _select(o)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    m = o.modifiers.new('bevel', 'BEVEL')
    m.width = min(bevel, min(size) * 0.49)
    m.segments = 4
    m.limit_method = 'NONE'
    bpy.ops.object.modifier_apply(modifier=m.name)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=3, use_grid_fill=True)
    bm.to_mesh(o.data)
    bm.free()
    sx, sy, sz = size
    for v in o.data.vertices:
        x, y, z = v.co  # local, centrado
        w = z / sz + 0.5
        u = x / (sx / 2)
        g = math.exp(-((w - cheek_z) / 0.25) ** 2)
        k = (1 + cheek * g) * (1 + (taper - 1) * w) * (1 + top * max(0.0, w - 0.5) * 2)
        x *= k
        front = max(0.0, -y / (sy / 2))  # 0 atrás, 1 cara de enfrente
        y -= snout * front ** 2 * math.exp(-(u / snout_w) ** 2 - ((w - snout_z) / snout_h) ** 2)
        v.co = (x, y, z)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.data.update()
    _uv(o, color, tile)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def bent(size, base, color, bend_t=0.0, bend=0.0, lean=0.0, bevel=0.04, taper=1.0):
    """Tabla (oreja) de UNA sola pieza que nace en base (centro de abajo), se inclina lean y, desde bend_t de su
    altura, se dobla bend radianes hacia un lado, como una oreja de conejo caída en la punta."""
    w, d, h = size
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0))  # en el origen: los vértices ya traen la posición
    o = bpy.context.active_object
    o.scale = (w, d, h)
    _select(o)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    m = o.modifiers.new('bevel', 'BEVEL')
    m.width = min(bevel, min(size) * 0.49)
    m.segments = 2
    m.limit_method = 'NONE'
    bpy.ops.object.modifier_apply(modifier=m.name)
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > h * 0.3], cuts=8, use_grid_fill=True)
    bm.to_mesh(o.data)
    bm.free()
    hz = bend_t * h
    for v in o.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z + h / 2  # z desde la base
        x *= 1 + (taper - 1) * (z / h)
        if bend and z > hz:  # doblez: gira alrededor de la bisagra
            dz = z - hz
            x, z = x * math.cos(bend) + dz * math.sin(bend), hz + dz * math.cos(bend) - x * math.sin(bend)
        x, z = x * math.cos(lean) + z * math.sin(lean), z * math.cos(lean) - x * math.sin(lean)
        v.co = (x + base[0], y + base[1], z + base[2])
    o.data.update()
    _uv(o, color)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def _rot_y(p, c, a):
    """Gira el punto p alrededor de c sobre el eje Y (para inclinar la mano completa)."""
    x, z = p[0] - c[0], p[2] - c[2]
    return (c[0] + x * math.cos(a) + z * math.sin(a), p[1], c[2] - x * math.sin(a) + z * math.cos(a))


def mitten4(s, c, color, tilt=0.9, k=1.0):
    """Mano del prota: UN bulto de mitón (sin dedos sueltos). Palma ancha y aplanada, tres chichoncitos al borde que se
    funden en ondulaciones y un pulgar corto; al fundirse queda una sola forma "de plastilina"."""
    a = s * tilt
    pcs = [soft((0.17 * k, 0.1 * k, 0.14 * k), c, color, 0.05 * k, rot=(0, a, 0))]
    for j, dz in enumerate((-0.05, 0.0, 0.05)):  # chichones de los dedos (se funden, no se separan)
        p = _rot_y((c[0] + s * 0.085 * k, c[1] - 0.005, c[2] + dz * k), c, a)
        pcs.append(ball(0.045 * k, p, color, scale=(1.2, 1.0, 0.9), seg=8, rings=6))
    p = (c[0] - s * 0.06 * k, c[1] - 0.045 * k, c[2] + 0.005)
    pcs.append(ball(0.04 * k, p, color, scale=(1.1, 0.9, 1.0), seg=10, rings=7))  # pulgar hacia adentro, al frente
    return pcs


def paw(x, color, z=0.0):
    """Pie: una pieza redonda con tres chichones al frente (al fundirse quedan como ranuritas de deditos)."""
    pcs = [soft((0.15, 0.17, 0.07), (x, -0.005, z + 0.035), color, 0.03)]
    for dx in (-0.045, 0.0, 0.045):
        pcs.append(ball(0.032, (x + dx, -0.075, z + 0.03), color, scale=(1.0, 1.1, 0.95), seg=10, rings=7))
    return pcs


def biped4(fur, torso, front_tile, shorts, legs, cuff, sleeve=None, feet=None, hand=None, belly=False, slim=1.0):
    """Cuerpo de la imagen guía: torso de caja suave, banda ancha del short, piernas de pilar con dobladillo,
    pies con deditos y brazos gruesos que bajan hacia los lados."""
    sleeve = sleeve or fur
    feet = feet or fur
    P = {k: [] for k in ('body', 'head', 'armL', 'armR', 'legL', 'legR', 'tail')}
    P['body'] += [
        soft((0.35 * slim, 0.26 * slim, 0.33), (0, 0, 0.41), torso, 0.08, seg=3, taper=0.85, tile=front_tile, front=-0.3),  # pecho alto (la mitad del cuerpo)
    ]
    if belly:  # pancita redonda en lugar de la banda del short (ajolote)
        P['body'].append(soft((0.32, 0.24, 0.13), (0, 0.0, 0.24), shorts, 0.06, seg=3))
    else:
        P['body'].append(soft((0.38 * slim, 0.29 * slim, 0.115), (0, 0, 0.24), shorts, 0.04, seg=3))  # short de caja: banda delgada como en la imagen
    for s, key in ((1, 'legL'), (-1, 'legR')):
        x = s * 0.09 * slim
        P[key] += [soft((0.13 * slim, 0.15, 0.19), (x, 0, 0.13), legs, 0.03)]  # baja hasta meterse en el pie
        if cuff:
            P[key].append(soft((0.145 * slim, 0.165, 0.04), (x, 0, 0.09), cuff, 0.015))
        P[key] += paw(x, feet)
    for s, key in ((1, 'armL'), (-1, 'armR')):
        # Brazo recto y corto que va de delgado (hombro) a ancho (muñeca), abierto hacia afuera; la mano queda a la
        # altura de la cintura, como en la imagen guía.
        sx = 0.13 * slim
        P[key].append(noodle([(s * sx, 0, 0.51), (s * (sx + 0.075), -0.01, 0.435), (s * (sx + 0.15), -0.02, 0.36)], 0.036, sleeve, taper_end=1.75))
        P[key] += mitten4(s, (s * (sx + 0.175), -0.03, 0.33), hand or fur, k=0.82)  # manos más chicas
    return P


def make_raccoon(mat):
    P = biped4('r_fur', 'r_fur', 'raccoon_front', 'denim', 'denim', 'denim_l', feet='r_fur')
    hz = H_NECK
    P['head'].append(head4((0.6, 0.52, 0.48), (0, 0, hz + 0.25), 'r_fur', 'raccoon_face', 0.19, taper=0.92, cheek=0.12, cheek_z=0.35, snout=0.06, snout_z=0.27, snout_w=0.42, snout_h=0.2))
    for s in (-1, 1):
        P['head'] += [
            # Oreja que nace de la cabeza (se funde) y su interior oscuro encima, nítido.
            # Oreja de tabla cuadrada girada hacia afuera (como en la imagen), con el interior oscuro de rombo.
            keep(soft((0.22, 0.05, 0.23), (s * 0.21, 0.03, hz + 0.5), 'r_fur', 0.02, rot=(0, s * -0.42, 0), taper=0.9)),
            keep(soft((0.14, 0.02, 0.14), (s * 0.215, 0.0, hz + 0.515), 'r_dark', 0.01, rot=(0, s * -0.42, 0), taper=0.85)),
            # Mechones blancos de los cachetes, saliendo hacia los lados.
            # Mechones blancos de los cachetes: salen de la cara (se funden) con puntas hacia afuera.
            cyl(0.065, 0.16, (s * 0.35, 0.0, hz + 0.21), 'r_light', rot=(0, s * 1.75, 0), r2=0.012, verts=6, scale=(1, 0.7, 1)),
            cyl(0.055, 0.13, (s * 0.34, 0.0, hz + 0.12), 'r_light', rot=(0, s * 2.15, 0), r2=0.012, verts=6, scale=(1, 0.7, 1)),
        ]
    for x, a in ((-0.03, 0.22), (0.035, -0.12)):  # pelitos: dos varitas delgadas, separadas en V
        P['head'].append(keep(cyl(0.011, 0.13, (x, 0.0, hz + 0.52), 'r_fur', verts=6, rot=(0, a, 0))))
    for i, (y, z) in enumerate(((0.16, 0.25), (0.24, 0.29), (0.3, 0.35), (0.33, 0.42), (0.34, 0.49))):  # cola de anillos
        P['tail'].append(ball(0.1 - 0.004 * i, (0.06 + 0.045 * i, y, z), 'r_dark' if i % 2 else 'r_fur', scale=(1, 1, 1.1), seg=10, rings=7))
    P['tail'].append(ball(0.07, (0.3, 0.33, 0.56), 'r_dark', seg=10, rings=7))
    # Escoba en la mano derecha (lado -X), parada junto a la pierna.
    P['armR'] += [
        floor(keep(cyl(0.02, 1.0 + LEG_EXT, (-0.34, -0.05, 0.47 + LEG_EXT / 2), 'wood', verts=8))),
        floor(keep(soft((0.2, 0.08, 0.05), (-0.34, -0.05, 0.16), 'red', 0.015))),
    ]
    # Cerdas de la escoba en mechones abiertos en abanico (en lugar de un bloque liso).
    for i in range(7):
        t = (i - 3) / 3
        P['armR'].append(floor(keep(soft((0.05, 0.035, 0.17), (-0.34 + t * 0.1, -0.05, 0.065), 'straw', 0.01, rot=(0, -t * 0.28, 0), taper=0.7))))  # se abren hacia el piso
    return assemble('raccoon', P, mat, PIV4, fused=True)


def make_bulldog(mat):
    P = biped4('b_fur', 'navy', 'bulldog_front', 'pants', 'pants', None, sleeve='navy', feet='b_fur')
    hz = H_NECK
    P['body'] += [
        soft((0.37, 0.28, 0.05), (0, 0, 0.29), 'black', 0.015),  # cinturón
        keep(soft((0.075, 0.025, 0.045), (0, -0.145, 0.29), 'metal', 0.008)),  # hebilla
    ]
    for s in (-1, 1):  # picos del cuello de la camisa
        P['body'].append(keep(soft((0.09, 0.02, 0.06), (s * 0.05, -0.115, 0.55), 'navy', 0.01, rot=(0.25, 0, s * 0.55), taper=0.4)))
    P['head'].append(head4((0.64, 0.52, 0.46), (0, 0, hz + 0.23), 'b_fur', 'bulldog_face', 0.17, taper=0.86, cheek=0.14, cheek_z=0.22, snout=0.08, snout_z=0.25, snout_w=0.42, snout_h=0.15))
    for s in (-1, 1):  # orejas dobladas hacia afuera
        P['head'].append(soft((0.16, 0.08, 0.22), (s * 0.31, 0.02, hz + 0.36), 'b_dark', 0.035, rot=(0, s * -0.7, 0), taper=1.25))  # oreja caída que nace bajo la gorra
    # Gorra: copa ancha, banda, visera y escudo dorado.
    P['head'] += [
        # Gorra encajada en la cabeza: copa que se abre hacia arriba, banda oscura, visera al frente y escudo dorado.
        # Gorra de policía (imagen guía): copa redonda que se abre hacia arriba como pastel, ladeada hacia atrás,
        # banda oscura, visera negra al frente y escudo dorado en la copa.
        keep(cyl(0.255, 0.11, (0, 0.01, hz + 0.56), 'navy', verts=24, r2=0.34, scale=(1, 0.86, 1), bevel=0.02, rot=(-0.12, 0, 0))),
        keep(cyl(0.272, 0.07, (0, 0.0, hz + 0.48), 'pants', verts=24, scale=(1, 0.86, 1), bevel=0.01)),
        keep(cyl(0.23, 0.03, (0, -0.16, hz + 0.45), 'pants', verts=20, scale=(1, 0.7, 1), bevel=0.01, rot=(0.12, 0, 0))),  # visera
        keep(soft((0.13, 0.025, 0.085), (0, -0.278, hz + 0.585), 'gold', 0.018, taper=1.1, rot=(-0.45, 0, 0))),  # escudo: ancho arriba
        keep(soft((0.1, 0.025, 0.05), (0, -0.26, hz + 0.53), 'gold', 0.015, taper=0.3, rot=(-0.45, 0, 0))),     # punta del escudo
    ]
    P['tail'].append(soft((0.26, 0.08, 0.07), (0.24, 0.1, 0.25), 'b_fur', 0.025, rot=(0, -0.3, 0)))  # colita que asoma de lado
    P['tail'].append(soft((0.07, 0.07, 0.1), (0.29, 0.12, 0.29), 'b_fur', 0.025, rot=(0, -0.35, 0)))
    return assemble('bulldog', P, mat, PIV4, fused=True)


def make_axolotl(mat):
    P = biped4('a_skin', 'red', 'axolotl_front', 'a_skin', 'a_skin', None, sleeve='a_skin', feet='a_skin', belly=True)
    hz = H_NECK
    P['head'].append(head4((0.64, 0.52, 0.5), (0, 0, hz + 0.25), 'a_skin', 'axolotl_face', 0.22, taper=1.0, cheek=0.05, cheek_z=0.3, top=0.08))
    for s in (-1, 1):  # branquias: tres varitas gruesas por lado, en abanico
        for k, ang in enumerate((0.85, 0.4, 0.02)):  # tablitas gruesas en abanico, desde la parte alta del costado
            x0, z0 = s * 0.27, hz + 0.46 - k * 0.095
            ln = 0.25
            cx, cz = x0 + s * math.cos(ang) * ln / 2, z0 + math.sin(ang) * ln / 2
            P['head'].append(keep(soft((ln, 0.07, 0.085), (cx, 0.04, cz), 'a_gill', 0.025, seg=3, rot=(0, -s * ang, 0))))
    P['tail'] += [
        # Cola que asoma por un lado, entre la pierna y la mano (como en la imagen guía).
        soft((0.12, 0.34, 0.15), (0.13, 0.24, 0.17), 'a_skin', 0.055, taper=0.6, rot=(0.1, 0, 0.6)),
        soft((0.035, 0.36, 0.17), (0.15, 0.27, 0.2), 'a_skin', 0.015, rot=(0.12, 0, 0.6), taper=0.5),
    ]
    return assemble('axolotl', P, mat, PIV4, fused=True, head_s=0.95)  # el ajolote es el cabezón del grupo


def make_bunny(mat):
    P = biped4('c_fur', 'c_shirt', 'bunny_front', 'green', 'green', 'green_l', sleeve='c_shirt', feet='c_fur', hand='c_hand', slim=0.84)
    hz = H_NECK
    P['head'].append(head4((0.58, 0.52, 0.5), (0, 0, hz + 0.26), 'c_fur', 'bunny_face', 0.2, taper=0.9, cheek=0.13, cheek_z=0.25, snout=0.025, snout_z=0.36, snout_w=0.2, snout_h=0.1))
    # Orejas largas de tabla con el interior rosa; la izquierda (de quien la ve) dobladita en la punta.
    # Orejas largas de una sola pieza (se funden con la cabeza) con el interior rosa encima; la izquierda
    # (de quien la ve) se dobla hacia afuera en el último tercio.
    for s in (-1, 1):
        x = s * 0.13
        bend = -0.7 if s < 0 else 0.0
        P['head'] += [
            bent((0.16, 0.08, 0.4), (x, 0.02, hz + 0.42), 'c_fur', bend_t=0.78, bend=bend, lean=s * 0.06, taper=0.9),
            keep(bent((0.085, 0.02, 0.31), (x, -0.032, hz + 0.47), 'c_inner', bend_t=0.74, bend=bend, lean=s * 0.06, bevel=0.01, taper=0.85)),
        ]
    # Moño rojo esponjado ENCIMA de la cabeza, al frente y a la derecha (de quien la ve), delante de la oreja.
    bx, by, bz = 0.12, -0.13, hz + 0.53
    for sx in (-1, 1):  # lazos de moño: angostos en el nudo y anchos afuera, con esquinas suaves (no bolas)
        P['head'].append(keep(soft((0.06, 0.05, 0.115), (bx + sx * 0.068, by, bz), 'red', 0.022, seg=3, rot=(0, sx * math.pi / 2, 0), taper=1.9)))
    P['head'].append(keep(soft((0.042, 0.06, 0.05), (bx, by - 0.008, bz), 'red', 0.016, seg=2)))  # nudo
    for dx, dz in ((0, 0), (0.03, 0.03), (-0.03, 0.025), (0.0, -0.03)):  # colita esponjada
        P['tail'].append(ball(0.05, (dx, 0.17, 0.3 + dz), 'white', seg=10, rings=7))
    return assemble('bunny', P, mat, PIV4, fused=True)


# =========================================================================== Mascotas

def quad_pivots(hy, hz):
    return {'body': (0, 0, 0.18), 'head': (0, hy + 0.08, hz - 0.1), 'legFL': (0.08, -0.13, 0.22), 'legFR': (-0.08, -0.13, 0.22),
            'legBL': (0.08, 0.15, 0.22), 'legBR': (-0.08, 0.15, 0.22), 'tail': (0, 0.22, 0.36)}


def make_dog(mat):
    """Perrito estilo shiba (como la imagen): naranja arriba, blanco abajo, lengüita de fuera."""
    P = {k: [] for k in ('body', 'head', 'legFL', 'legFR', 'legBL', 'legBR', 'tail')}
    P['body'] += [
        rbox((0.29, 0.44, 0.27), (0, 0.02, 0.3), 'd_body', r=0.5),
        rbox((0.22, 0.13, 0.22), (0, -0.2, 0.3), 'd_white', r=0.6),  # pechera blanca
    ]
    hy, hz = -0.24, 0.52
    P['head'] += [  # cabezota cuadradita como la imagen guía
        rbox((0.37, 0.3, 0.3), (0, hy, hz), 'd_fur', r=0.6, seg=3, taper=0.85, tile='dog_face'),
        rbox((0.18, 0.13, 0.11), (0, hy - 0.16, hz - 0.07), 'd_white', r=0.6),
        ball(0.03, (0, hy - 0.235, hz - 0.035), 'nose', scale=(1.3, 1, 0.9), seg=8, rings=5),
        rbox((0.055, 0.05, 0.02), (0, hy - 0.21, hz - 0.135), 'tongue', r=0.8, rot=(0.4, 0, 0)),
    ]
    for s in (-1, 1):
        P['head'] += [
            cyl(0.085, 0.14, (s * 0.12, hy + 0.02, hz + 0.2), 'd_fur', r2=0.012, verts=4, rot=(0, s * -0.2, math.pi / 4), scale=(1, 0.5, 1)),
            cyl(0.05, 0.09, (s * 0.12, hy - 0.01, hz + 0.19), 'd_white', r2=0.008, verts=4, rot=(0, s * -0.2, math.pi / 4), scale=(1, 0.3, 1)),
        ]
    for key, x, y in (('legFL', 0.08, -0.13), ('legFR', -0.08, -0.13), ('legBL', 0.08, 0.15), ('legBR', -0.08, 0.15)):
        P[key].append(rbox((0.08, 0.09, 0.22), (x, y, 0.11), 'd_leg', r=0.5))
    # Cola enroscada de shiba: un rollo gordito arriba del lomo, con la parte de abajo cremita.
    P['tail'] += [
        noodle([(0.05, 0.2, 0.4), (0.14, 0.27, 0.5), (0.22, 0.24, 0.63), (0.28, 0.14, 0.62), (0.26, 0.09, 0.52)], 0.065, 'd_fur', taper_end=0.75),
        ball(0.052, (0.21, 0.18, 0.56), 'd_white', seg=10, rings=7),  # rollo que sale por un lado de la cabeza  # se asoma por un lado, como en la imagen
    ]
    return assemble('pet_dog', P, mat, quad_pivots(hy, hz))


def make_cat(mat):
    """Gatito atigrado (como la imagen): cabezota con orejas grandes, rayas, pechito blanco y cola parada."""
    P = {k: [] for k in ('body', 'head', 'legFL', 'legFR', 'legBL', 'legBR', 'tail')}
    P['body'] += [
        rbox((0.22, 0.36, 0.2), (0, 0.03, 0.24), 'k_fur', r=0.5, tile='cat_side', side=True),
        rbox((0.16, 0.1, 0.16), (0, -0.13, 0.24), 'k_white', r=0.6),
    ]
    hy, hz = -0.17, 0.45
    P['head'] += [rbox((0.37, 0.29, 0.29), (0, hy, hz), 'k_fur', r=0.6, seg=3, taper=0.85, tile='cat_face')]  # cabezota
    for s in (-1, 1):
        P['head'] += [
            cyl(0.09, 0.14, (s * 0.115, hy + 0.01, hz + 0.19), 'k_fur', r2=0.01, verts=4, rot=(0, s * -0.3, math.pi / 4), scale=(1, 0.55, 1)),
            cyl(0.055, 0.09, (s * 0.113, hy - 0.025, hz + 0.18), 'c_inner', r2=0.008, verts=4, rot=(0, s * -0.3, math.pi / 4), scale=(1, 0.3, 1)),
        ]
    for key, x, y in (('legFL', 0.065, -0.09), ('legFR', -0.065, -0.09), ('legBL', 0.065, 0.13), ('legBR', -0.065, 0.13)):
        P[key] += [
            rbox((0.065, 0.07, 0.16), (x, y, 0.09), 'k_fur', r=0.5),
            rbox((0.07, 0.08, 0.04), (x, y - 0.005, 0.02), 'k_white', r=0.6),  # calcetín blanco
        ]
    # Cola parada que se va hacia un lado (se ve junto al cuerpo, no detrás de la cabeza) con la puntita blanca.
    P['tail'] += [
        noodle([(0.03, 0.2, 0.28), (0.12, 0.25, 0.33), (0.2, 0.25, 0.42), (0.23, 0.22, 0.52)], 0.032, 'k_tail', taper_end=0.9),
        ball(0.033, (0.235, 0.215, 0.54), 'k_white', seg=10, rings=7),
    ]
    piv = {'body': (0, 0, 0.15), 'head': (0, hy + 0.06, hz - 0.08), 'legFL': (0.065, -0.09, 0.17), 'legFR': (-0.065, -0.09, 0.17),
           'legBL': (0.065, 0.13, 0.17), 'legBR': (-0.065, 0.13, 0.17), 'tail': (0, 0.2, 0.28)}
    return assemble('pet_cat', P, mat, piv)


def make_parrot(mat):
    P = {k: [] for k in ('perch', 'body', 'head', 'tail')}
    P['perch'] += [
        cyl(0.27, 0.06, (0, 0, 0.03), 'wood', verts=16, bevel=0.015),
        cyl(0.04, 1.3, (0, 0, 0.67), 'wood', verts=10),
        rbox((0.6, 0.07, 0.07), (0, 0, 1.32), 'wood', r=0.4),
        rbox((0.15, 0.1, 0.06), (0.2, 0, 1.38), 'yellow', r=0.3),  # comedero
    ]
    P['body'] += [
        ball(0.09, (0, 0.01, 1.45), 'p_green', scale=(0.95, 0.9, 1.25)),
        ball(0.062, (0, -0.05, 1.43), 'p_yellow', scale=(0.95, 0.5, 1.1), seg=8, rings=6),
    ]
    for s in (-1, 1):
        P['body'] += [
            ball(0.05, (s * 0.085, 0.02, 1.45), 'p_dark', scale=(0.45, 1.0, 1.5), seg=8, rings=5),
            ball(0.028, (s * 0.085, 0.05, 1.37), 'p_blue', scale=(0.5, 0.9, 1.2), seg=8, rings=5),
            rbox((0.03, 0.05, 0.02), (s * 0.03, -0.01, 1.345), 'metal', r=0.6),
        ]
    P['head'] += [
        ball(0.09, (0, -0.01, 1.6), 'p_green', scale=(1, 0.95, 0.95), tile='parrot_face'),
        cyl(0.034, 0.075, (0, -0.105, 1.575), 'p_yellow', r2=0.004, verts=6, rot=(math.radians(115), 0, 0)),
        cyl(0.02, 0.06, (0, 0.03, 1.7), 'p_red', r2=0.004, verts=4, rot=(-0.3, 0, 0)),
        cyl(0.016, 0.05, (0, 0.06, 1.69), 'p_red', r2=0.003, verts=4, rot=(-0.6, 0, 0)),
    ]
    P['tail'] += [
        rbox((0.07, 0.03, 0.24), (0, 0.075, 1.24), 'p_red', r=0.6, rot=(0.12, 0, 0), taper=0.6),  # cola que cuelga
        rbox((0.05, 0.02, 0.17), (0.03, 0.09, 1.25), 'p_blue', r=0.6, rot=(0.15, 0.2, 0), taper=0.6),
    ]
    from mathutils import Matrix  # perico más grande (como la imagen), escalado desde la percha
    bpy.context.view_layer.update()
    base = Vector((0, 0, 1.345))
    M = Matrix.Translation(base) @ Matrix.Scale(1.4, 4) @ Matrix.Translation(-base)
    for key in ('body', 'head', 'tail'):
        for o in P[key]:
            o.data.transform(o.matrix_world)
            o.matrix_world = Matrix.Identity(4)
            o.data.transform(M)
    piv = {'perch': (0, 0, 0), 'body': (0, 0, 1.35), 'head': (0, 0, 1.345 + 0.175 * 1.4), 'tail': (0, 0.07, 1.37)}
    return assemble('pet_parrot', P, mat, piv)


def glass_material(name, color, alpha):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = color
    bsdf.inputs['Alpha'].default_value = alpha
    bsdf.inputs['Roughness'].default_value = 0.1
    try:
        m.surface_render_method = 'BLENDED'
    except AttributeError:
        m.blend_method = 'BLEND'
    return m


def bowl(radius, cut, color_mat, segs=14, rings=9):
    """Esfera abierta arriba (pecera o agua): se borran los vértices sobre `cut` (fracción del radio)."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius)
    o = bpy.context.active_object
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > radius * cut], context='VERTS')
    bm.to_mesh(o.data)
    bm.free()
    o.data.materials.append(color_mat)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def make_fishbowl(mat):
    """Pecera redonda en su banquito de madera, con grava, plantita y un pez dorado (pieza 'fish' para nadar)."""
    glass = glass_material('fishbowl_glass', (0.8, 0.95, 1.0, 1), 0.16)
    water = glass_material('fishbowl_water', (0.62, 0.9, 1.0, 1), 0.2)  # clarita: el pez se ve naranja a través
    P = {'stand': [], 'fish': []}
    # Banquito bajito y ancho, pecera grande con boca angosta (como la imagen guía).
    P['stand'] += [rbox((0.44, 0.36, 0.05), (0, 0, 0.2), 'wood', r=0.3)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            P['stand'].append(rbox((0.05, 0.05, 0.18), (sx * 0.17, sy * 0.13, 0.09), 'wood', r=0.3))
    P['stand'].append(rbox((0.36, 0.035, 0.035), (0, 0.13, 0.07), 'wood', r=0.3))
    bz = 0.225 + 0.2
    P['stand'] += [
        cyl(0.16, 0.05, (0, 0, 0.25), 'gravel', verts=14),
        cyl(0.022, 0.12, (0.08, 0.05, 0.33), 'plant', r2=0.003, verts=4, rot=(0, 0.2, 0)),
        cyl(0.022, 0.16, (0.1, 0.02, 0.35), 'plant', r2=0.003, verts=4, rot=(0, -0.15, 0)),
        cyl(0.018, 0.1, (0.06, 0.0, 0.32), 'plant', r2=0.003, verts=4, rot=(0, 0.4, 0)),
    ]
    g = bowl(0.23, 0.72, glass, segs=18, rings=12)
    g.location = (0, 0, bz)
    w = bowl(0.218, 0.45, water, segs=18, rings=12)
    w.location = (0, 0, bz)
    for o in (g, w):
        _select(o)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # El pez: cuerpo, cola y aletita; mira hacia -X (nada en círculos en el juego).
    P['fish'] += [
        ball(0.058, (0, 0, bz), 'fish', scale=(1.35, 0.7, 1.0), seg=10, rings=7),
        cyl(0.05, 0.06, (0.095, 0, bz), 'fish', r2=0.005, verts=4, rot=(0, -math.pi / 2, 0), scale=(1, 0.3, 1)),
        cyl(0.026, 0.045, (0, 0, bz + 0.065), 'fish', r2=0.004, verts=4, scale=(1.4, 0.4, 1)),
    ]
    # Orilla de vidrio gruesita en la boca de la pecera (como la imagen guía).
    rz = 0.23 * 0.72
    bpy.ops.mesh.primitive_torus_add(major_radius=math.sqrt(0.23 ** 2 - rz ** 2) + 0.004, minor_radius=0.018,
                                     major_segments=20, minor_segments=6, location=(0, 0, bz + rz))
    P['stand'].append(_finish(bpy.context.active_object, 'glass_rim', smooth=True))
    R = assemble('pet_fishbowl', P, mat, {'stand': (0, 0, 0), 'fish': (0, 0, bz)})
    for o in (g, w):
        o.parent = R
    g.name, w.name = 'pet_fishbowl_glass', 'pet_fishbowl_water'
    return R


# =========================================================================== Moto

def make_moto(mat):
    """Motoneta tipo vespa roja con caja de pedidos amarilla de tapa roja (como la imagen)."""
    P = {'frame': [], 'wheelF': [], 'wheelB': []}
    P['frame'] += [
        rbox((0.26, 0.48, 0.07), (0, -0.02, 0.22), 'red', r=0.4),  # piso
        rbox((0.34, 0.1, 0.56), (0, -0.33, 0.5), 'red', r=0.4, rot=(-0.2, 0, 0), taper=0.7),  # escudo alto
        rbox((0.17, 0.32, 0.12), (0, -0.45, 0.32), 'red', r=0.6, rot=(0.25, 0, 0)),  # salpicadera
        rbox((0.4, 0.5, 0.32), (0, 0.27, 0.36), 'red', r=0.7, taper=0.8),  # cola redondita
        rbox((0.25, 0.4, 0.08), (0, 0.18, 0.56), 'white', r=0.6, taper=0.9),  # asiento
        cyl(0.035, 0.26, (0, -0.25, 0.86), 'red', rot=(-0.55, 0, 0), verts=10),  # columna: del escudo al manubrio
        rbox((0.5, 0.08, 0.07), (0, -0.19, 0.97), 'red', r=0.6),  # manubrio (cerca del conductor)
        cyl(0.065, 0.07, (0, -0.25, 0.97), 'metal', rot=(math.pi / 2, 0, 0), verts=12),  # faro
        cyl(0.05, 0.014, (0, -0.287, 0.97), 'yellow', rot=(math.pi / 2, 0, 0), verts=12),
        rbox((0.44, 0.4, 0.34), (0, 0.42, 0.78), 'yellow', r=0.2, tile='moto_box'),  # caja (placa al frente)
        rbox((0.47, 0.43, 0.06), (0, 0.42, 0.97), 'red', r=0.4),  # tapa roja
        cyl(0.03, 0.2, (0.17, 0.5, 0.25), 'metal', rot=(math.pi / 2, 0, 0), verts=8),  # escape
    ]
    for s in (-1, 1):
        P['frame'].append(cyl(0.028, 0.12, (s * 0.29, -0.19, 0.97), 'black', rot=(0, math.pi / 2, 0), verts=10))  # puños
    for key, y in (('wheelF', -0.45), ('wheelB', 0.38)):
        P[key] += [
            cyl(0.17, 0.1, (0, y, 0.17), 'tire', rot=(0, math.pi / 2, 0), verts=14, bevel=0.025),
            cyl(0.09, 0.11, (0, y, 0.17), 'metal', rot=(0, math.pi / 2, 0), verts=10),
        ]
        for k in range(3):
            a = k * 2 * math.pi / 3
            P[key].append(rbox((0.02, 0.12, 0.03), (0.06, y + math.cos(a) * 0.05, 0.17 + math.sin(a) * 0.05), 'metal', r=0.4, rot=(a, 0, 0)))
    return assemble('moto', P, mat, {'frame': (0, 0, 0), 'wheelF': (0, -0.45, 0.17), 'wheelB': (0, 0.38, 0.17)})


# =========================================================================== Exportar y revisar

def material(image):
    m = bpy.data.materials.new('staff_kit')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.8
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = image
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    return m


def setup_render():
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = 1900, 640
    scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.8, 0.82, 0.86, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    scene.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = (0.9, 0.2, -0.5)
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam


SPACING = {'pet_dog': 0.7, 'pet_cat': 0.55, 'pet_parrot': 0.7, 'pet_fishbowl': 0.6}


def render_review(path, roots, yaw, z=2.95, scale=None):
    scene = bpy.context.scene
    x = 0.0
    xs = []
    for r in roots:
        w = SPACING.get(r.name, 1.1)
        x += w / 2
        r.location = (x, 0, 0)
        r.rotation_euler = (0, 0, yaw)
        xs.append(x)
        x += w / 2
    cam = scene.camera
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = scale or x + 0.1
    cam.location = ((xs[0] + xs[-1]) / 2, -12, z)
    cam.rotation_euler = (math.radians(80), 0, 0)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


# Pose del ajolote en la moto, en ángulos de three.js (Euler XYZ), igual que Staff.js. Los brazos se resolvieron para
# que el centro de la mano caiga en el puño del manubrio.
RIDE_POSE = {'legL': (-1.2, 0, 0), 'legR': (-1.2, 0, 0), 'armL': (-1.76, 0.04, -0.1), 'armR': (-1.76, -0.04, 0.1)}
RIDE_AT3 = (0, 0.32, 0.02)  # posición en three (x, y arriba, z al frente de la moto = -y de Blender)


def review_group(which, mat, review_dir):
    """Revisión de mascotas y moto como en la imagen guía ('pets'), o del ajolote montado en la moto ('ride')."""
    setup_render()
    scene = bpy.context.scene
    cam = scene.camera
    cam.data.type = 'ORTHO'
    if which == 'pets':
        lay = ((make_dog, -1.55, 0.25), (make_cat, -0.85, 0.3), (make_parrot, 0.0, 0.0), (make_fishbowl, 0.72, 0.0), (make_moto, 1.55, -0.45))
        for mk, x, rz in lay:
            r = mk(mat)
            r.location = (x, 0, 0)
            r.rotation_euler = (0, 0, rz)
        scene.render.resolution_x, scene.render.resolution_y = 1014, 630
        cam.data.ortho_scale = 3.9
        cam.location = (0.0, -9, 0.95 + 9 * math.tan(math.radians(8)))
        cam.rotation_euler = (math.radians(82), 0, 0)
        scene.render.filepath = os.path.join(review_dir, 'only_pets.png')
        bpy.ops.render.render(write_still=True)
        return
    moto = make_moto(mat)
    rider = make_axolotl(mat)
    rider.parent = moto
    rider.location = (RIDE_AT3[0], -RIDE_AT3[2], RIDE_AT3[1])
    for c in rider.children:
        key = c.name.split('_', 1)[1]
        if key in RIDE_POSE:  # three XYZ (a, b, c) = Blender 'YZX' con (a, -c, b)
            a, b, cc = RIDE_POSE[key]
            c.rotation_mode = 'YZX'
            c.rotation_euler = (a, -cc, b)
    scene.render.resolution_x, scene.render.resolution_y = 900, 700
    cam.data.ortho_scale = 2.0
    for tag, az in (('side', 90), ('front', 35)):
        a = math.radians(az)
        cam.location = (9 * math.sin(a), -9 * math.cos(a), 0.7 + 9 * math.tan(math.radians(10)))
        cam.rotation_euler = (math.radians(80), 0, a)
        scene.render.filepath = os.path.join(review_dir, f'ride_{tag}.png')
        bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out_dir = args[0] if args else os.getcwd()
    review_dir = args[1] if len(args) > 1 else None
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    image = build_texture()
    mat = material(image)
    makers = (make_raccoon, make_bulldog, make_axolotl, make_bunny, make_dog, make_cat, make_parrot, make_fishbowl, make_moto)
    only = args[2] if len(args) > 2 else None
    if only in ('pets', 'ride'):
        review_group(only, mat, review_dir)
        return
    if only:  # modo revisión de un solo personaje: render de frente como la imagen guía, sin exportar
        root_obj = [mk for mk in makers if mk.__name__ == 'make_' + only][0](mat)
        setup_render()
        scene = bpy.context.scene
        scene.render.resolution_x, scene.render.resolution_y = 720, 860
        cam = scene.camera
        cam.data.type = 'ORTHO'
        cam.data.ortho_scale = 1.42
        if len(args) > 3 and args[3] == 'face':  # primer plano de la cabeza
            scene.render.resolution_x, scene.render.resolution_y = 720, 600
            cam.data.ortho_scale = 0.66
            cam.location = (0, -8, 0.85 + 8 * math.tan(math.radians(14)))
            cam.rotation_euler = (math.radians(76), 0, 0)
            scene.render.filepath = os.path.join(review_dir, f'face_{only}.png')
            bpy.ops.render.render(write_still=True)
            return
        cam.location = (0, -8, 0.64 + 8 * math.tan(math.radians(14)))
        cam.rotation_euler = (math.radians(76), 0, 0)
        scene.render.filepath = os.path.join(review_dir, f'only_{only}.png')
        bpy.ops.render.render(write_still=True)
        return
    roots = [mk(mat) for mk in makers]
    path = os.path.join(out_dir, 'staff_kit.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_image_format='WEBP', export_yup=True, export_apply=True)
    faces = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print('[staff_kit] listo:', path, 'caras:', faces)
    if review_dir:
        os.makedirs(review_dir, exist_ok=True)
        setup_render()
        render_review(os.path.join(review_dir, 'review_staff_kit.png'), roots, math.radians(-15))
        render_review(os.path.join(review_dir, 'review_staff_kit_back.png'), roots, math.radians(160))
        for r in roots[4:]:
            for o in [r, *r.children]:
                o.hide_render = True
        bpy.context.scene.render.resolution_y = 900
        render_review(os.path.join(review_dir, 'review_staff_kit_faces.png'), roots[:4], math.radians(-10), z=2.85, scale=4.6)
        image.filepath_raw = os.path.join(review_dir, 'staff_kit_texture.png')
        image.file_format = 'PNG'
        image.save()


main()
