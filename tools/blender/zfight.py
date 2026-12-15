"""
Anti z-fighting para las piezas hechas con cajas (store_kit.py y city_kit.py).

Problema: al armar un mueble con cajas, dos caras pueden quedar en el MISMO plano y mirando al mismo lado
(p. ej. una franja vertical y una horizontal del frente del mostrador que se cruzan). La tarjeta de video no sabe
cuál va adelante y al mover la cámara "parpadean" a rayas.

Solución: se buscan caras coplanares que se enciman (mismo plano, misma normal, área en común) de cajas distintas
y se empuja la caja MÁS CHICA unos milímetros hacia afuera (toda la caja, para que no se abra). Así el detalle
queda apenas sobre la pieza base, que es como se construiría en la vida real.
"""
import numpy as np


def _basis(n):
    a = np.array([1.0, 0, 0]) if abs(n[0]) < 0.9 else np.array([0, 1.0, 0])
    u = np.cross(n, a)
    u /= np.linalg.norm(u)
    return u, np.cross(n, u)


def separate_coplanar(verts, faces, groups, gap=0.003, name=''):
    """Devuelve una copia de verts con las cajas encimadas separadas `gap` metros. groups[i] = caja de la cara i."""
    V = np.array(verts, float)
    info = []
    area = {}
    for fi, f in enumerate(faces):
        P = V[list(f)]
        n = np.cross(P[1] - P[0], P[2] - P[0])
        ln = np.linalg.norm(n)
        if ln < 1e-10:
            info.append(None)
            continue
        n = n / ln
        info.append((n, float(np.dot(n, P[0]))))
        g = groups[fi]
        area[g] = area.get(g, 0.0) + ln * (0.5 if len(f) == 3 else 1.0)
    buckets = {}
    for fi, it in enumerate(info):
        if it is None:
            continue
        n, d = it
        key = (round(n[0], 2), round(n[1], 2), round(n[2], 2), round(d / 0.002))
        buckets.setdefault(key, []).append(fi)

    moved = set()
    count = 0
    for key, fis in buckets.items():
        if len(fis) < 2:
            continue
        n = info[fis[0]][0]
        u, v = _basis(n)
        rects = []
        for fi in fis:
            P = V[list(faces[fi])]
            pu, pv = P @ u, P @ v
            rects.append((fi, pu.min(), pu.max(), pv.min(), pv.max()))
        for i in range(len(rects)):
            for j in range(i + 1, len(rects)):
                a, b = rects[i], rects[j]
                ga, gb = groups[a[0]], groups[b[0]]
                if ga == gb:
                    continue
                ou = min(a[2], b[2]) - max(a[1], b[1])
                ov = min(a[4], b[4]) - max(a[3], b[3])
                if ou <= 1e-4 or ov <= 1e-4:
                    continue  # solo se tocan en una orilla
                g = ga if area.get(ga, 0) <= area.get(gb, 0) else gb
                axis = (g, key[:3])
                if axis in moved:
                    continue
                moved.add(axis)
                idx = sorted({vi for fi, f in enumerate(faces) if groups[fi] == g for vi in f})
                V[idx] += n * gap
                count += 1
    if count:
        print(f'[zfight] {name}: {count} cajas separadas')
    return [V[i] for i in range(len(V))]
