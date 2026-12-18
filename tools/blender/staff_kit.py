"""
JUNO — Kit de empleados y mascotas, versión 2 (feedback 2026-12-18: "que se vean como el gatito y las referencias").

    "C:\\Program Files\\Blender Foundation\\Blender 5.1\\blender.exe" -b --factory-startup --python tools/blender/staff_kit.py -- <ruta absoluta>/public/models/characters <ruta absoluta>/docs/renders

  (Usa rutas absolutas: con relativas, Blender guarda los renders en C:\\docs.)

Dirección de arte (sacada del prota y de las referencias del equipo: mascotas japonesas estilo PS2):
  - Cabeza GRANDE (casi la mitad del cuerpo), caja redondeada un poco más ancha abajo, como el prota.
  - La cara se PINTA en la textura (ojos con brillo, boquita "ω", chapitas, manchas de la especie), no con bolitas 3D:
    se lee de lejos, se ve como las referencias y cuesta menos polígonos.
  - Colores con degradado suave (arriba con luz, abajo más profundo) y manchitas de pintura.
  - Brazos de fideo (curva con grosor) con manitas de mitón; patitas cortas; accesorio de trabajo con silueta clara.
  - Sombreado suave sobre low poly biselado: el "almohadón" de los juegos de PS2.

Textura (1024×1024, una sola para todo el kit; se guarda también en docs/renders/staff_kit_texture.png):
  - Arriba (256 px): tiras de color de 24 px con su degradado. Cada pieza mapea su altura a la tira.
  - Abajo (768 px): recuadros de 256 px con caras y frentes de ropa pintados. Se proyectan de frente; los lados y la
    espalda usan la tira del mismo color (el fondo del recuadro tiene el mismo degradado, así no se nota la unión).

Piezas (raíz = Empty con el nombre; hijos <nombre>_<pieza>, cada una con el pivote en su articulación):
  raccoon (limpieza) · bulldog (seguridad) · axolotl (domicilio) · bunny (segunda caja): body, head, armL, armR, legL, legR, tail
  pet_dog: body, head, legFL, legFR, legBL, legBR, tail · pet_parrot: perch, body, head, tail · moto: frame, wheelF, wheelB

Convención: Blender Z arriba; el frente mira a -Y (en glTF/Three queda mirando a +Z).
La animación se hace en el juego (src/story/critterAnim.js).
"""
import math
import os
import sys

import bpy
import numpy as np

# =========================================================================== Textura

TEX = 1024
STRIP_W, STRIP_H = 24, 256
TILE = 256

# Tiras: nombre → (color arriba, color abajo).
STRIPS = {
    'r_fur': (0xb4b7c3, 0x80849a), 'r_dark': (0x55576a, 0x2c2d38), 'r_light': (0xf2efe8, 0xcfcbc2), 'denim': (0x6aa0e6, 0x3a68ad),
    'b_fur': (0xf0c28e, 0xcc8a50), 'b_dark': (0xa86c3e, 0x6e4222), 'cream': (0xfff6e6, 0xe8d8bd), 'navy': (0x45609e, 0x243158),
    'pants': (0x646a7c, 0x3a3e4b), 'gold': (0xffdd6a, 0xd99c2a),
    'a_skin': (0xffc6d4, 0xf08fa9), 'a_gill': (0xff86a8, 0xd23c68), 'a_dark': (0xf59ab2, 0xd8708f),
    'red': (0xff6a58, 0xc8382e), 'yellow': (0xffdc66, 0xf0a93a), 'white': (0xffffff, 0xdde2ea),
    'c_fur': (0xfffdf9, 0xece3d6), 'c_pink': (0xffbccc, 0xf08aa6), 'c_shirt': (0xffcfdc, 0xf2a0b8), 'green': (0x7ad897, 0x3e9e5c),
    'd_fur': (0xf9ab50, 0xe0741c), 'd_white': (0xffffff, 0xf3e5d2), 'd_body': (0xf59a36, 0xfff3e4), 'd_leg': (0xf3963c, 0xfffaf2),
    'p_green': (0x6ee07a, 0x2e9c48), 'p_dark': (0x3aa055, 0x1e6a36), 'p_yellow': (0xffe680, 0xf2b23c), 'p_red': (0xff7058, 0xcf3d2c),
    'p_blue': (0x63a8ff, 0x2f67cf),
    'black': (0x40424c, 0x18191e), 'wood': (0xbb8550, 0x7a4f29), 'straw': (0xf5d784, 0xc9973e), 'metal': (0xe8edf3, 0x99a2ae),
    'tire': (0x44464d, 0x1d1e22), 'coral': (0xff7d6a, 0xd5463a), 'tongue': (0xff97a6, 0xe0586c), 'nose': (0x55474e, 0x1e1a1d),
    'c_inner': (0xffc4d2, 0xf59ab2),
}
STRIP_NAMES = list(STRIPS)
assert len(STRIP_NAMES) <= TEX // STRIP_W

# Recuadros pintados (caras y frentes de ropa), en este orden.
TILES = ['raccoon_face', 'bulldog_face', 'axolotl_face', 'bunny_face', 'dog_face', 'parrot_face',
         'raccoon_front', 'bulldog_front', 'axolotl_front', 'bunny_front', 'moto_box']
assert len(TILES) <= 12

INK = 0x1d1f2a
RNG = np.random.default_rng(11)


def rgb(h):
    return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], np.float32) / 255


def paint_noise(h, w, amp=0.035):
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
    """Lienzo para pintar caras con antialias (se pinta a 3× y se reduce). Coordenadas u,v de 0 a 1, v hacia arriba,
    tal como se ve la cara de frente."""

    SS = 3

    def __init__(self, strip):
        top, bot = STRIPS[strip]
        n = TILE * self.SS
        self.img = gradient(top, bot, n, n)
        v, u = np.mgrid[0:n, 0:n].astype(np.float32)
        self.U, self.V = (u + 0.5) / n, (v + 0.5) / n

    def fill(self, mask, color, alpha=1.0):
        m = mask.astype(np.float32)[..., None] * alpha
        self.img = self.img * (1 - m) + rgb(color)[None, None, :] * m

    def ellipse(self, cx, cy, rx, ry, color, alpha=1.0, rot=0.0):
        du, dv = self.U - cx, self.V - cy
        if rot:
            c, s = math.cos(rot), math.sin(rot)
            du, dv = du * c + dv * s, -du * s + dv * c
        self.fill((du / rx) ** 2 + (dv / ry) ** 2 <= 1, color, alpha)

    def soft(self, cx, cy, rx, ry, color, alpha=0.6):
        """Mancha difuminada (chapitas)."""
        d = np.sqrt(((self.U - cx) / rx) ** 2 + ((self.V - cy) / ry) ** 2)
        m = (np.clip(1 - d, 0, 1) ** 0.8)[..., None] * alpha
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

    def eye(self, cx, cy, rx, ry, iris=INK, sleepy=0.0, lid=None):
        """Ojo de mascota: óvalo oscuro con dos brillos; sleepy tapa la parte de arriba con un párpado (como el prota)."""
        self.ellipse(cx, cy, rx, ry, iris)
        self.ellipse(cx - rx * 0.3, cy + ry * 0.36, rx * 0.36, ry * 0.3, 0xffffff)
        self.ellipse(cx + rx * 0.35, cy - ry * 0.42, rx * 0.16, ry * 0.13, 0xffffff, 0.85)
        if sleepy:
            top = cy + ry - sleepy * 2 * ry
            self.fill((self.V > top) & (((self.U - cx) / (rx * 1.25)) ** 2 + ((self.V - cy) / (ry * 1.25)) ** 2 <= 1), lid)
            self.line([(cx - rx * 1.15, top), (cx + rx * 1.15, top)], ry * 0.16, INK)

    def mouth_w(self, cx, cy, w, color=INK, r=0.008):
        """Boquita "ω" (como la del prota)."""
        self.arc(cx - w / 2, cy, w / 2, w * 0.55, math.pi, 2 * math.pi, r, color)
        self.arc(cx + w / 2, cy, w / 2, w * 0.55, math.pi, 2 * math.pi, r, color)

    def done(self):
        n = TILE
        img = self.img.reshape(n, self.SS, n, self.SS, 3).mean(axis=(1, 3))
        return np.clip(img + paint_noise(n, n, 0.025)[..., None], 0, 1)


def star(cx, cy, r, inner=0.45):
    return [(cx + r * (1 if k % 2 == 0 else inner) * math.cos(math.pi / 2 + k * math.pi / 5),
             cy + r * (1 if k % 2 == 0 else inner) * math.sin(math.pi / 2 + k * math.pi / 5)) for k in range(10)]


def paint_tiles():
    out = {}

    # --- Mapache: antifaz oscuro, hocico claro, rayita blanca en la frente, boquita ω.
    c = Canvas('r_fur')
    c.ellipse(0.5, 0.27, 0.27, 0.17, 0xeeebe4)
    c.ellipse(0.5, 0.78, 0.05, 0.16, 0xeeebe4)
    for s in (-1, 1):
        c.ellipse(0.5 + s * 0.2, 0.5, 0.17, 0.115, 0x3a3b46, rot=s * -0.25)
    c.rect(0.4, 0.46, 0.6, 0.54, 0x3a3b46, radius=0.02)
    for s in (-1, 1):
        c.ellipse(0.5 + s * 0.2, 0.5, 0.075, 0.085, 0xf6f1e6)
        c.eye(0.5 + s * 0.194, 0.49, 0.052, 0.064)
    c.ellipse(0.5, 0.35, 0.05, 0.034, INK)
    c.ellipse(0.485, 0.36, 0.016, 0.01, 0x8a8c99)
    c.mouth_w(0.5, 0.29, 0.06)
    for s in (-1, 1):
        c.soft(0.5 + s * 0.31, 0.3, 0.07, 0.04, 0xff9fb0, 0.55)
    out['raccoon_face'] = c.done()

    # --- Bulldog: hocico claro, nariz grande, ojos de flojera (como el prota), dientitos de abajo, cejas serias.
    c = Canvas('b_fur')
    c.ellipse(0.5, 0.26, 0.33, 0.21, 0xfff3de)
    c.arc(0.5, 0.62, 0.12, 0.05, 0.3, math.pi - 0.3, 0.008, 0xb8773f)  # arrugas de la frente
    c.arc(0.5, 0.67, 0.08, 0.03, 0.3, math.pi - 0.3, 0.007, 0xb8773f)
    for s in (-1, 1):
        c.eye(0.5 + s * 0.2, 0.48, 0.07, 0.05, iris=0x3b2618, sleepy=0.45, lid=0xdca46c)
        c.line([(0.5 + s * 0.28, 0.6), (0.5 + s * 0.12, 0.565)], 0.014, 0x6e4222)  # cejas serias
    c.ellipse(0.5, 0.37, 0.095, 0.06, INK)
    c.ellipse(0.47, 0.39, 0.03, 0.015, 0x77737a)
    c.line([(0.5, 0.31), (0.5, 0.25)], 0.008, INK)
    c.arc(0.5, 0.25, 0.13, 0.05, math.pi + 0.15, 2 * math.pi - 0.15, 0.009, INK)
    for s in (-1, 1):
        c.rect(0.5 + s * 0.07 - 0.022, 0.19, 0.5 + s * 0.07 + 0.022, 0.24, 0xffffff, radius=0.008)
        c.soft(0.5 + s * 0.32, 0.31, 0.07, 0.04, 0xff8f8f, 0.4)
    out['bulldog_face'] = c.done()

    # --- Ajolote: ojitos chiquitos y separados, sonrisota, chapitas y pequitas.
    c = Canvas('a_skin')
    for s in (-1, 1):
        c.eye(0.5 + s * 0.27, 0.52, 0.045, 0.055)
        c.soft(0.5 + s * 0.27, 0.37, 0.08, 0.045, 0xff5f8a, 0.55)
    c.arc(0.5, 0.42, 0.13, 0.08, math.pi + 0.35, 2 * math.pi - 0.35, 0.011, INK)
    for x, y in ((0.42, 0.74), (0.5, 0.79), (0.58, 0.74)):
        c.ellipse(x, y, 0.018, 0.018, 0xffe1e9)
    out['axolotl_face'] = c.done()

    # --- Conejita: ojos grandes brillosos, naricita, dientitos de conejo, chapitas.
    c = Canvas('c_fur')
    for s in (-1, 1):
        c.eye(0.5 + s * 0.2, 0.5, 0.075, 0.095, iris=0x2a2c4a)
        c.line([(0.5 + s * 0.26, 0.575), (0.5 + s * 0.29, 0.6)], 0.007, INK)  # pestañita
        c.soft(0.5 + s * 0.3, 0.36, 0.08, 0.05, 0xff8fae, 0.6)
    c.poly([(0.465, 0.4), (0.535, 0.4), (0.5, 0.36)], 0xff8fae)
    c.mouth_w(0.5, 0.33, 0.05, r=0.007)
    c.rect(0.475, 0.255, 0.525, 0.31, 0xffffff, radius=0.008)
    c.line([(0.5, 0.26), (0.5, 0.305)], 0.004, 0xc9c3bb)
    out['bunny_face'] = c.done()

    # --- Perrito (shiba): cachetes y cejitas blancas, ojitos.
    c = Canvas('d_fur')
    c.ellipse(0.5, 0.18, 0.42, 0.26, 0xffffff)
    for s in (-1, 1):
        c.ellipse(0.5 + s * 0.3, 0.32, 0.16, 0.14, 0xffffff)
        c.ellipse(0.5 + s * 0.17, 0.7, 0.05, 0.03, 0xfff4e2, rot=s * 0.3)
        c.eye(0.5 + s * 0.18, 0.55, 0.05, 0.06)
    out['dog_face'] = c.done()

    # --- Perico: anillo blanco alrededor del ojo y cachete amarillo.
    c = Canvas('p_green')
    for s in (-1, 1):
        c.ellipse(0.5 + s * 0.2, 0.36, 0.13, 0.11, 0xffe680)
        c.ellipse(0.5 + s * 0.17, 0.56, 0.08, 0.09, 0xffffff)
        c.eye(0.5 + s * 0.17, 0.56, 0.05, 0.06)
    out['parrot_face'] = c.done()

    # --- Frentes de ropa.
    c = Canvas('denim')  # overol del mapache: peto con costuras, bolsillo y botones
    c.rect(0.3, 0.4, 0.7, 0.98, 0x5b90da, radius=0.03)
    for y in np.arange(0.43, 0.96, 0.045):
        c.ellipse(0.32, y, 0.005, 0.013, 0xcfe0ff)
        c.ellipse(0.68, y, 0.005, 0.013, 0xcfe0ff)
    c.rect(0.4, 0.5, 0.6, 0.66, 0x4a7ec8, radius=0.02)
    c.line([(0.4, 0.66), (0.6, 0.66)], 0.006, 0xcfe0ff)
    for s in (-1, 1):
        c.ellipse(0.5 + s * 0.15, 0.9, 0.035, 0.035, 0xffd35c)
    out['raccoon_front'] = c.done()

    c = Canvas('navy')  # camisa del guardia: cuello, botones, placa de estrella, gafete y cinturón
    c.poly([(0.34, 1.0), (0.5, 0.76), (0.66, 1.0)], 0xf3f3f3)
    for y in (0.62, 0.48, 0.34):
        c.ellipse(0.5, y, 0.018, 0.018, 0xdfe5f2)
    pts = star(0.32, 0.62, 0.085)
    for k in range(10):
        c.poly([(0.32, 0.62), pts[k], pts[(k + 1) % 10]], 0xffcf4a)
    c.ellipse(0.32, 0.62, 0.025, 0.025, 0xe8a92c)
    c.rect(0.62, 0.55, 0.74, 0.62, 0xdfe5f2, radius=0.01)
    c.rect(0.0, 0.0, 1.0, 0.12, 0x1b2443)
    c.rect(0.45, 0.02, 0.55, 0.1, 0xffcf4a, radius=0.01)
    out['bulldog_front'] = c.done()

    c = Canvas('red')  # chaleco del repartidor: cierre, franja reflejante y parche
    c.rect(0.0, 0.3, 1.0, 0.42, 0xfff27a)
    c.rect(0.0, 0.34, 1.0, 0.38, 0xd9dde6)
    c.line([(0.5, 0.0), (0.5, 1.0)], 0.008, 0x8e231c)
    c.rect(0.6, 0.56, 0.78, 0.7, 0xffffff, radius=0.02)
    c.ellipse(0.69, 0.63, 0.035, 0.035, 0xff6a58)
    out['axolotl_front'] = c.done()

    c = Canvas('c_shirt')  # blusa rosa con mandil verde, bolsillo y corazón
    c.poly([(0.27, 0.0), (0.73, 0.0), (0.66, 0.72), (0.34, 0.72)], 0x5fc47e)
    c.rect(0.34, 0.66, 0.66, 0.76, 0x5fc47e, radius=0.02)
    for x, dx in ((0.36, -0.08), (0.64, 0.08)):
        c.line([(x, 0.74), (x + dx, 1.0)], 0.014, 0x5fc47e)  # tirantes
    c.rect(0.4, 0.18, 0.6, 0.36, 0xeaf8ee, radius=0.02)
    c.ellipse(0.48, 0.3, 0.026, 0.026, 0xff6f91)
    c.ellipse(0.52, 0.3, 0.026, 0.026, 0xff6f91)
    c.poly([(0.456, 0.292), (0.5, 0.235), (0.544, 0.292)], 0xff6f91)
    out['bunny_front'] = c.done()

    c = Canvas('yellow')  # caja de pedidos: placa roja con un carrito
    c.rect(0.2, 0.28, 0.8, 0.74, 0xe5463a, radius=0.05)
    c.line([(0.3, 0.64), (0.37, 0.64), (0.44, 0.44), (0.65, 0.44), (0.7, 0.58), (0.4, 0.58)], 0.016, 0xffffff)
    c.ellipse(0.47, 0.36, 0.03, 0.03, 0xffffff)
    c.ellipse(0.63, 0.36, 0.03, 0.03, 0xffffff)
    out['moto_box'] = c.done()
    return out


def build_texture():
    img = np.ones((TEX, TEX, 3), np.float32)
    for i, name in enumerate(STRIP_NAMES):
        top, bot = STRIPS[name]
        g = gradient(top, bot, STRIP_H, STRIP_W) + paint_noise(STRIP_H, STRIP_W, 0.025)[..., None]
        img[TEX - STRIP_H:, i * STRIP_W:(i + 1) * STRIP_W] = np.clip(g, 0, 1)
    tiles = paint_tiles()
    for name in TILES:
        k = TILES.index(name)
        r, c = divmod(k, 4)
        y0 = TEX - STRIP_H - (r + 1) * TILE
        img[y0:y0 + TILE, c * TILE:(c + 1) * TILE] = tiles[name]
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
    k = TILES.index(name)
    r, c = divmod(k, 4)
    y0 = TEX - STRIP_H - (r + 1) * TILE
    p = 2 / TEX
    return c * TILE / TEX + p, y0 / TEX + p, TILE / TEX - 2 * p, TILE / TEX - 2 * p


# =========================================================================== Geometría

def _select(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def _uv(obj, color, tile=None, front=-0.35):
    """Tira de color por altura; con tile, las caras que miran al frente usan el recuadro pintado (proyección frontal)."""
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    uvl = me.uv_layers.active
    xs = [v.co.x for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    xmin, zmin = min(xs), min(zs)
    sw, sh = max(max(xs) - xmin, 1e-4), max(max(zs) - zmin, 1e-4)
    cx = (xmin + max(xs)) / 2
    cy = sum(v.co.y for v in me.vertices) / len(me.vertices)
    su0, sv0, suw, svh = strip_rect(color)
    tu0, tv0, tuw, tvh = tile_rect(tile) if tile else (0, 0, 0, 0)
    for poly in me.polygons:
        use_tile = tile and poly.normal.y < front
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            t = (co.z - zmin) / sh
            if use_tile:
                uvl.data[li].uv = (tu0 + (co.x - xmin) / sw * tuw, tv0 + t * tvh)
            else:
                a = 0.5 + 0.35 * math.sin(math.atan2(co.y - cy, co.x - cx))  # variación leve alrededor de la pieza
                uvl.data[li].uv = (su0 + a * suw, sv0 + t * svh)


def _finish(obj, color, tile=None, smooth=True, bevel=0.0, seg=3, taper=1.0, taper_y=None, front=-0.35):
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
    _uv(obj, color, tile, front)
    for p in obj.data.polygons:
        p.use_smooth = smooth
    return obj


def rbox(size, loc, color, r=0.3, seg=3, rot=(0, 0, 0), taper=1.0, taper_y=None, tile=None, smooth=True, front=-0.35):
    """Caja redondeada: la pieza base (cabezas, cuerpos, ropa). r = redondez (0 = caja, 1 = casi bola)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = size
    return _finish(o, color, tile, smooth, bevel=r * min(size) * 0.49, seg=seg, taper=taper, taper_y=taper_y, front=front)


def ball(radius, loc, color, scale=(1, 1, 1), rot=(0, 0, 0), seg=12, rings=8, tile=None, front=-0.35):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, radius=radius, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    return _finish(o, color, tile, front=front)


def cyl(radius, depth, loc, color, rot=(0, 0, 0), verts=12, scale=(1, 1, 1), bevel=0.0, r2=None, smooth=True):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=radius, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.scale = scale
    return _finish(o, color, smooth=smooth, bevel=bevel, seg=2)


def noodle(points, radius, color, taper_end=1.0):
    """Brazo/cola de fideo: curva bezier con grosor, convertida a malla (como los brazos del prota)."""
    cu = bpy.data.curves.new('noodle', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth = radius
    cu.bevel_resolution = 2
    cu.resolution_u = 4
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
    return _finish(bpy.context.active_object, color)


def part(name, pieces, pivot, parent, material):
    """Junta piezas en una malla con el origen en la articulación y la cuelga de la raíz."""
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
    obj.data.materials.clear()
    obj.data.materials.append(material)
    obj.parent = parent
    return obj


def assemble(name, P, mat, pivots):
    R = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(R)
    for key, pieces in P.items():
        if pieces:
            part(f'{name}_{key}', pieces, pivots[key], R, mat)
    return R


# =========================================================================== Bípedos

HEAD_Z = 0.62            # cuello (base de la cabeza)
SHOULDER = (0.12, 0.53)  # hombro (x, z)
PIV = {'body': (0, 0, 0.2), 'head': (0, 0, HEAD_Z), 'armL': (SHOULDER[0], 0, SHOULDER[1]), 'armR': (-SHOULDER[0], 0, SHOULDER[1]),
       'legL': (0.085, 0, 0.22), 'legR': (-0.085, 0, 0.22), 'tail': (0, 0.13, 0.28)}


def biped_base(fur, top, shorts, front_tile, sleeve, legs=None):
    """Cuerpo de cono (como el del prota), short, patitas y brazos de fideo con mitón."""
    legs = legs or fur
    P = {k: [] for k in ('body', 'head', 'armL', 'armR', 'legL', 'legR', 'tail')}
    P['body'] += [
        rbox((0.32, 0.24, 0.34), (0, 0, 0.46), top, r=0.5, taper=0.62, tile=front_tile, front=-0.3),
        rbox((0.34, 0.27, 0.14), (0, 0, 0.28), shorts, r=0.6),
    ]
    for s, key in ((1, 'legL'), (-1, 'legR')):
        P[key] += [
            rbox((0.13, 0.14, 0.14), (s * 0.085, 0, 0.16), shorts, r=0.6),
            rbox((0.1, 0.11, 0.1), (s * 0.085, 0, 0.07), legs, r=0.5),
            rbox((0.12, 0.17, 0.07), (s * 0.085, -0.03, 0.035), legs, r=0.85),  # piecito
        ]
    for s, key in ((1, 'armL'), (-1, 'armR')):
        sx, sz = SHOULDER
        P[key] += [
            noodle([(s * sx, 0, sz), (s * 0.23, -0.01, 0.47), (s * 0.28, -0.02, 0.37)], 0.036, sleeve),
            ball(0.062, (s * 0.29, -0.025, 0.33), fur, scale=(1.0, 0.85, 1.05)),
            ball(0.028, (s * 0.25, -0.045, 0.35), fur),  # pulgar del mitón
        ]
    return P


def make_raccoon(mat):
    P = biped_base('r_fur', 'denim', 'denim', 'raccoon_front', 'r_fur')
    hz = HEAD_Z
    P['head'].append(rbox((0.56, 0.42, 0.42), (0, 0, hz + 0.23), 'r_fur', r=0.55, taper=0.86, tile='raccoon_face'))
    for s in (-1, 1):
        P['head'] += [
            cyl(0.1, 0.17, (s * 0.19, 0.02, hz + 0.5), 'r_fur', rot=(0, s * -0.38, 0), r2=0.025, verts=8, scale=(1, 0.55, 1), bevel=0.02),
            cyl(0.06, 0.1, (s * 0.185, -0.03, hz + 0.49), 'r_dark', rot=(0, s * -0.38, 0), r2=0.012, verts=8, scale=(1, 0.3, 1)),
            # Mechones de los cachetes: la silueta del mapache.
            cyl(0.075, 0.11, (s * 0.29, -0.02, hz + 0.12), 'r_light', rot=(0, s * 2.0, 0), r2=0.015, verts=8, scale=(1, 0.75, 1), bevel=0.012),
            cyl(0.06, 0.09, (s * 0.28, -0.02, hz + 0.05), 'r_light', rot=(0, s * 2.4, 0), r2=0.012, verts=8, scale=(1, 0.75, 1), bevel=0.01),
        ]
    # Cola esponjada de anillos, curveada hacia arriba.
    for i, (y, z) in enumerate(((0.16, 0.27), (0.25, 0.3), (0.32, 0.37), (0.36, 0.46), (0.37, 0.56), (0.36, 0.65))):
        P['tail'].append(ball(0.1 - 0.005 * i, (0, y + 0.02, z), 'r_dark' if i % 2 else 'r_fur', scale=(1, 1, 1.1), seg=10, rings=7))
    P['tail'].append(ball(0.065, (0, 0.36, 0.73), 'r_dark', seg=8, rings=6))
    # Escoba en la mano derecha (se mueve con el brazo).
    P['armR'] += [
        cyl(0.018, 1.05, (-0.29, -0.06, 0.5), 'wood', rot=(0.18, 0, 0), verts=6),
        rbox((0.28, 0.07, 0.15), (-0.29, -0.155, 0.02), 'straw', r=0.4, rot=(0.18, 0, 0), taper=0.75),
        rbox((0.22, 0.08, 0.04), (-0.29, -0.14, 0.1), 'red', r=0.5, rot=(0.18, 0, 0)),
    ]
    return assemble('raccoon', P, mat, PIV)


def make_bulldog(mat):
    P = biped_base('b_fur', 'navy', 'pants', 'bulldog_front', 'navy')
    hz = HEAD_Z
    # Cabezota más ancha abajo (cachetes) y aplanada arriba.
    P['head'].append(rbox((0.62, 0.44, 0.4), (0, 0, hz + 0.21), 'b_fur', r=0.5, taper=0.78, tile='bulldog_face'))
    for s in (-1, 1):
        P['head'].append(rbox((0.16, 0.06, 0.13), (s * 0.27, 0.0, hz + 0.33), 'b_dark', r=0.7, rot=(0, s * -0.9, 0)))  # orejas dobladas
    # Gorra de seguridad: copa, visera y escudo.
    P['head'] += [
        cyl(0.22, 0.12, (0, 0.02, hz + 0.44), 'navy', verts=14, r2=0.25, scale=(1.08, 1, 1), bevel=0.025),
        rbox((0.3, 0.16, 0.03), (0, -0.21, hz + 0.39), 'black', r=0.4, rot=(-0.12, 0, 0)),
        rbox((0.08, 0.02, 0.07), (0, -0.215, hz + 0.47), 'gold', r=0.5),
    ]
    P['tail'].append(ball(0.05, (0, 0.15, 0.29), 'b_fur', scale=(1, 1.2, 1), seg=8, rings=6))
    return assemble('bulldog', P, mat, PIV)


def make_axolotl(mat):
    P = biped_base('a_skin', 'red', 'a_dark', 'axolotl_front', 'a_skin')
    hz = HEAD_Z
    P['head'].append(rbox((0.66, 0.42, 0.36), (0, 0, hz + 0.19), 'a_skin', r=0.6, taper=0.92, tile='axolotl_face'))
    # Branquias: tres ramitas por lado, abiertas como abanico.
    for s in (-1, 1):
        for ang in (0.55, 0.05, -0.45):
            x0, z0 = s * 0.29, hz + 0.25 + ang * 0.1
            x1, z1 = x0 + s * 0.17 * math.cos(ang), z0 + 0.17 * math.sin(ang) + 0.03
            P['head'].append(noodle([(x0, 0.02, z0), ((x0 + x1) / 2, 0.03, (z0 + z1) / 2 + 0.02), (x1, 0.04, z1)], 0.03, 'a_gill', taper_end=0.5))
    # Casco blanco con franja roja y visera.
    P['head'] += [
        ball(0.25, (0, 0.03, hz + 0.34), 'white', scale=(1.05, 0.95, 0.55), seg=14, rings=8),
        rbox((0.07, 0.44, 0.05), (0, 0.03, hz + 0.475), 'red', r=0.5),
    ]
    # Cola larga y plana con aleta.
    P['tail'] += [
        ball(0.09, (0, 0.2, 0.24), 'a_skin', scale=(0.9, 1.4, 1.0)),
        ball(0.07, (0, 0.32, 0.27), 'a_skin', scale=(0.75, 1.5, 0.95)),
        ball(0.05, (0, 0.42, 0.31), 'a_skin', scale=(0.6, 1.4, 0.9)),
        ball(0.1, (0, 0.36, 0.3), 'a_gill', scale=(0.18, 1.6, 0.9), rot=(0.3, 0, 0)),  # aleta
    ]
    return assemble('axolotl', P, mat, PIV)


def make_bunny(mat):
    P = biped_base('c_fur', 'c_shirt', 'green', 'bunny_front', 'c_shirt')
    hz = HEAD_Z
    P['body'].append(cyl(0.2, 0.14, (0, 0, 0.27), 'green', verts=14, r2=0.16, bevel=0.03))  # faldita del mandil
    P['head'].append(rbox((0.54, 0.42, 0.42), (0, 0, hz + 0.23), 'c_fur', r=0.7, taper=0.9, tile='bunny_face'))
    # Orejas largas: una parada, la otra dobladita en la punta.
    P['head'] += [
        # Orejas gorditas (ovaladas) con el interior rosa embutido, no pegado encima.
        ball(0.075, (0.1, 0.02, hz + 0.62), 'c_fur', scale=(1.0, 0.62, 2.5), rot=(0, 0.12, 0), seg=10, rings=8),
        ball(0.045, (0.096, -0.012, hz + 0.62), 'c_inner', scale=(1.0, 0.5, 2.6), rot=(0, 0.12, 0), seg=10, rings=8),
        # La otra oreja dobladita: una sola curva continua (no piezas sueltas), con su interior rosa.
        noodle([(-0.09, 0.02, hz + 0.38), (-0.11, 0.02, hz + 0.6), (-0.17, 0.02, hz + 0.72), (-0.27, 0.02, hz + 0.68)], 0.06, 'c_fur', taper_end=0.7),
        noodle([(-0.092, -0.02, hz + 0.45), (-0.11, -0.02, hz + 0.6), (-0.165, -0.02, hz + 0.7), (-0.245, -0.02, hz + 0.67)], 0.032, 'c_inner', taper_end=0.6),
    ]
    # Moño rojo al pie de la oreja.
    P['head'] += [
        ball(0.055, (0.15, -0.05, hz + 0.45), 'red', scale=(1.3, 0.5, 0.85), rot=(0, 0.5, 0)),
        ball(0.055, (0.05, -0.05, hz + 0.45), 'red', scale=(1.3, 0.5, 0.85), rot=(0, -0.5, 0)),
        ball(0.028, (0.1, -0.07, hz + 0.45), 'red'),
    ]
    P['tail'].append(ball(0.075, (0, 0.15, 0.3), 'white', seg=10, rings=7))
    return assemble('bunny', P, mat, PIV)


# =========================================================================== Mascotas y moto

def make_dog(mat):
    """Perrito callejero estilo shiba (como la referencia): naranja arriba, blanco abajo."""
    P = {k: [] for k in ('body', 'head', 'legFL', 'legFR', 'legBL', 'legBR', 'tail')}
    P['body'] += [
        rbox((0.28, 0.46, 0.26), (0, 0.02, 0.3), 'd_body', r=0.7),
        rbox((0.2, 0.12, 0.2), (0, -0.2, 0.3), 'd_white', r=0.8),  # pechito
    ]
    hy, hz = -0.24, 0.5
    P['head'] += [
        rbox((0.32, 0.26, 0.26), (0, hy, hz), 'd_fur', r=0.6, taper=0.85, tile='dog_face'),
        rbox((0.15, 0.12, 0.1), (0, hy - 0.15, hz - 0.06), 'd_white', r=0.8),  # hocico
        ball(0.026, (0, hy - 0.215, hz - 0.03), 'nose', scale=(1.3, 1, 0.9), seg=8, rings=6),
        rbox((0.05, 0.05, 0.02), (0, hy - 0.19, hz - 0.12), 'tongue', r=0.9, rot=(0.4, 0, 0)),
    ]
    for s in (-1, 1):
        P['head'] += [
            cyl(0.07, 0.12, (s * 0.1, hy + 0.02, hz + 0.18), 'd_fur', r2=0.012, verts=4, rot=(0, s * -0.2, math.pi / 4), scale=(1, 0.5, 1), bevel=0.01),
            cyl(0.04, 0.08, (s * 0.1, hy - 0.005, hz + 0.17), 'd_white', r2=0.008, verts=4, rot=(0, s * -0.2, math.pi / 4), scale=(1, 0.3, 1)),
        ]
    for key, x, y in (('legFL', 0.08, -0.13), ('legFR', -0.08, -0.13), ('legBL', 0.08, 0.15), ('legBR', -0.08, 0.15)):
        P[key].append(rbox((0.08, 0.09, 0.22), (x, y, 0.11), 'd_leg', r=0.8))
    P['tail'].append(noodle([(0, 0.22, 0.36), (0, 0.3, 0.46), (0, 0.25, 0.56), (0.03, 0.17, 0.52)], 0.045, 'd_fur', taper_end=0.6))
    piv = {'body': (0, 0, 0.18), 'head': (0, -0.16, 0.4), 'legFL': (0.08, -0.13, 0.22), 'legFR': (-0.08, -0.13, 0.22),
           'legBL': (0.08, 0.15, 0.22), 'legBR': (-0.08, 0.15, 0.22), 'tail': (0, 0.22, 0.36)}
    return assemble('pet_dog', P, mat, piv)


def make_parrot(mat):
    P = {k: [] for k in ('perch', 'body', 'head', 'tail')}
    P['perch'] += [
        cyl(0.22, 0.05, (0, 0, 0.025), 'wood', verts=14, bevel=0.012),
        cyl(0.028, 1.3, (0, 0, 0.67), 'wood', verts=8),
        cyl(0.022, 0.46, (0, 0, 1.32), 'wood', rot=(0, math.pi / 2, 0), verts=8),
        rbox((0.12, 0.08, 0.05), (0.17, 0, 1.37), 'yellow', r=0.4),
    ]
    P['body'] += [
        ball(0.09, (0, 0.01, 1.45), 'p_green', scale=(0.95, 0.9, 1.25)),
        ball(0.06, (0, -0.05, 1.43), 'p_yellow', scale=(0.95, 0.5, 1.1), seg=10, rings=7),
    ]
    for s in (-1, 1):
        P['body'] += [
            ball(0.05, (s * 0.085, 0.02, 1.45), 'p_dark', scale=(0.45, 1.0, 1.5), seg=8, rings=6),
            ball(0.028, (s * 0.085, 0.05, 1.37), 'p_blue', scale=(0.5, 0.9, 1.2), seg=8, rings=6),
            rbox((0.03, 0.05, 0.02), (s * 0.03, -0.01, 1.345), 'metal', r=0.8),
        ]
    P['head'] += [
        ball(0.085, (0, -0.01, 1.6), 'p_green', scale=(1, 0.95, 0.95), tile='parrot_face'),
        cyl(0.032, 0.07, (0, -0.1, 1.575), 'p_yellow', r2=0.004, verts=8, rot=(math.radians(115), 0, 0)),
        ball(0.025, (0, 0.03, 1.69), 'p_red', scale=(0.5, 1.3, 1.4), seg=8, rings=6),
    ]
    P['tail'] += [
        rbox((0.06, 0.03, 0.2), (0, 0.08, 1.3), 'p_red', r=0.8, rot=(0.35, 0, 0), taper=0.6),
        rbox((0.05, 0.02, 0.16), (0, 0.1, 1.28), 'p_blue', r=0.8, rot=(0.45, 0, 0), taper=0.6),
    ]
    piv = {'perch': (0, 0, 0), 'body': (0, 0, 1.35), 'head': (0, 0, 1.52), 'tail': (0, 0.05, 1.37)}
    return assemble('pet_parrot', P, mat, piv)


def make_moto(mat):
    """Motoneta tipo vespa (como la referencia), roja coral, con caja de pedidos amarilla."""
    P = {'frame': [], 'wheelF': [], 'wheelB': []}
    P['frame'] += [
        rbox((0.26, 0.48, 0.07), (0, -0.02, 0.22), 'coral', r=0.5),  # piso
        rbox((0.34, 0.1, 0.52), (0, -0.33, 0.48), 'coral', r=0.5, rot=(-0.22, 0, 0), taper=0.7),  # escudo
        rbox((0.17, 0.32, 0.12), (0, -0.45, 0.32), 'coral', r=0.7, rot=(0.25, 0, 0)),  # salpicadera
        rbox((0.4, 0.5, 0.32), (0, 0.27, 0.36), 'coral', r=0.9, taper=0.8),  # cola redondita
        rbox((0.25, 0.4, 0.08), (0, 0.18, 0.56), 'white', r=0.8, taper=0.9),  # asiento
        cyl(0.03, 0.3, (0, -0.39, 0.82), 'coral', rot=(-0.22, 0, 0), verts=8),
        rbox((0.52, 0.08, 0.07), (0, -0.36, 0.98), 'coral', r=0.8),  # manubrio
        cyl(0.06, 0.06, (0, -0.42, 0.98), 'metal', rot=(math.pi / 2, 0, 0), verts=12, bevel=0.01),  # faro
        cyl(0.045, 0.012, (0, -0.455, 0.98), 'yellow', rot=(math.pi / 2, 0, 0), verts=12),
        rbox((0.44, 0.4, 0.36), (0, 0.42, 0.79), 'yellow', r=0.25, tile='moto_box'),  # caja (placa al frente)
        rbox((0.46, 0.06, 0.06), (0, 0.42, 0.98), 'red', r=0.5),
        cyl(0.03, 0.2, (0.17, 0.5, 0.25), 'metal', rot=(math.pi / 2, 0, 0), verts=8),  # escape
    ]
    for s in (-1, 1):
        P['frame'].append(cyl(0.024, 0.1, (s * 0.3, -0.36, 0.98), 'black', rot=(0, math.pi / 2, 0), verts=8, bevel=0.008))
    for key, y in (('wheelF', -0.45), ('wheelB', 0.38)):
        P[key] += [
            cyl(0.17, 0.1, (0, y, 0.17), 'tire', rot=(0, math.pi / 2, 0), verts=16, bevel=0.03),
            cyl(0.09, 0.11, (0, y, 0.17), 'metal', rot=(0, math.pi / 2, 0), verts=10),
        ]
        for k in range(3):
            a = k * 2 * math.pi / 3
            P[key].append(rbox((0.02, 0.12, 0.03), (0.06, y + math.cos(a) * 0.05, 0.17 + math.sin(a) * 0.05), 'metal', r=0.5, rot=(a, 0, 0)))
    piv = {'frame': (0, 0, 0), 'wheelF': (0, -0.45, 0.17), 'wheelB': (0, 0.38, 0.17)}
    return assemble('moto', P, mat, piv)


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
    scene.render.resolution_x, scene.render.resolution_y = 1800, 640
    scene.view_settings.view_transform = 'Standard'  # colores como en el juego (sin el lavado de AgX)
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.78, 0.84, 0.95, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0
    scene.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = (0.9, 0.2, -0.5)
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    scene.camera = cam


def render_review(path, roots, yaw, z=2.95, scale=None):
    scene = bpy.context.scene
    step = 1.15
    for i, r in enumerate(roots):
        r.location = (i * step, 0, 0)
        r.rotation_euler = (0, 0, yaw)
    w = step * len(roots)
    cam = scene.camera
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = scale or w
    cam.location = ((len(roots) - 1) * step / 2, -12, z)
    cam.rotation_euler = (math.radians(80), 0, 0)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    out_dir = args[0] if args else os.getcwd()
    review_dir = args[1] if len(args) > 1 else None
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    image = build_texture()
    mat = material(image)
    roots = [mk(mat) for mk in (make_raccoon, make_bulldog, make_axolotl, make_bunny, make_dog, make_parrot, make_moto)]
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
            r.hide_render = True
        bpy.context.scene.render.resolution_y = 900
        render_review(os.path.join(review_dir, 'review_staff_kit_faces.png'), roots[:4], math.radians(-10), z=2.85, scale=4.6)
        image.filepath_raw = os.path.join(review_dir, 'staff_kit_texture.png')
        image.file_format = 'PNG'
        image.save()


main()
