"""
Recorta y aligera los efectos de sonido descargados de Pixabay -> public/audio/sfx/*.ogg (mono, Vorbis).
Usa el motor de audio que trae Blender (aud + numpy): sin instalar ffmpeg.

    blender -b --factory-startup --python tools/blender/sfx_prep.py -- "<carpeta con los mp3>" public/audio/sfx

Cada entrada de CUTS: archivo de origen, inicio y fin (s), fundido de entrada/salida (s), pico final y si es loop.
Los loops se hacen "sin costura": el final se funde sobre el principio (crossfade), así no truena al repetir.
Créditos y licencias: CREDITS.md.
"""
import aud, sys, os
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = argv[0], argv[1]
RATE = 44100

#        salida           origen               inicio  fin   fade_in fade_out  pico  loop
CUTS = [
    ('sale_kaching',     'sale_kaching.mp3',   0.35,  2.10, 0.005,  0.25,     0.8,  False),
    ('sale_purchase',    'sale_purchase.mp3',  0.00,  1.60, 0.005,  0.30,     0.8,  False),
    ('door_bell',        'door.mp3',           0.22,  2.40, 0.005,  0.45,     0.8,  False),
    ('box_drop',         'box.mp3',            0.12,  1.05, 0.004,  0.15,     0.8,  False),
    ('splash',           'splash.mp3',         0.12,  1.00, 0.004,  0.20,     0.7,  False),
    ('flies_loop',       'flies.mp3',          0.10,  5.00, 0.00,   0.00,     0.6,  True),
    ('clock_chime',      'clock.mp3',          0.00,  4.50, 0.003,  0.80,     0.8,  False),
    ('truck_rev',        'truck_start.mp3',    0.05,  2.30, 0.01,   0.50,     0.8,  False),
    ('truck_idle_loop',  'truck_start.mp3',    2.60,  5.60, 0.00,   0.00,     0.7,  True),
    ('truck_brake',      'truck_brake.mp3',    0.00,  3.00, 0.005,  0.90,     0.7,  False),
    # Segunda tanda (2026-12-16): libreta, cajones, gallo, Don Chuy, compu, avisos y salto del prota.
    ('page_a',           'page_a.mp3',         0.05,  0.95, 0.004,  0.15,     0.7,  False),
    ('page_b',           'page_b.mp3',         0.00,  0.74, 0.004,  0.15,     0.7,  False),
    ('drawer_open',      'drawer_oc.mp3',      0.90,  2.10, 0.01,   0.25,     0.75, False),
    ('drawer_close',     'drawer_close.mp3',   0.15,  1.06, 0.004,  0.20,     0.8,  False),
    ('rooster',          'rooster.mp3',        0.00,  2.12, 0.004,  0.30,     0.75, False),
    ('chuy_bell',        'icebell.mp3',        0.00,  2.06, 0.003,  0.30,     0.75, False),
    ('pc_startup',       'pc.mp3',             0.30,  2.20, 0.004,  0.50,     0.7,  False),
    ('notice',           'notif.mp3',          0.00,  1.20, 0.003,  0.30,     0.6,  False),
    ('prota_jump',       'jump.mp3',           0.00,  0.60, 0.003,  0.20,     0.6,  False),
]
XFADE = 0.35  # s de crossfade en los loops


def load_mono(path):
    s = aud.Sound(path).resample(RATE, False)
    a = s.data()
    return (a.mean(axis=1) if a.ndim > 1 else a).astype(np.float32)


os.makedirs(OUT, exist_ok=True)
for name, src, t0, t1, fin, fout, peak, loop in CUTS:
    x = load_mono(os.path.join(SRC, src))
    x = x[int(t0 * RATE):int(t1 * RATE)].copy()
    if loop:
        n = int(XFADE * RATE)
        ramp = np.linspace(0, 1, n, dtype=np.float32)
        head, tail = x[:n].copy(), x[-n:]
        x = x[:-n]
        x[:n] = head * ramp + tail * (1 - ramp)  # el final entra suave sobre el principio
    else:
        if fin > 0:
            n = int(fin * RATE); x[:n] *= np.linspace(0, 1, n, dtype=np.float32)
        if fout > 0:
            n = int(fout * RATE); x[-n:] *= np.linspace(1, 0, n, dtype=np.float32)
    x *= peak / max(1e-6, float(np.abs(x).max()))
    snd = aud.Sound.buffer(x.reshape(-1, 1), RATE)
    path = os.path.join(OUT, name + '.ogg')
    snd.write(path, RATE, aud.CHANNELS_MONO, aud.FORMAT_FLOAT32, aud.CONTAINER_OGG, aud.CODEC_VORBIS, 96000)
    print('[sfx]', name, f'{len(x) / RATE:.2f}s', os.path.getsize(path) // 1024, 'KB')
