"""Shrinks Poly Haven scans (CC0) into the small files the game ships.
Usage: python3 make_textures.py <folder with the 1k jpgs and 2k hdrs> <output folder>"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image

src, out = Path(sys.argv[1]), Path(sys.argv[2])
SETS = {'concrete': 'concrete_wall_008', 'timber': 'hinoki_planks', 'brick': 'red_brick_03', 'steel': 'metal_plate_02', 'ground': 'rocky_trail'}
# Skies: file, exposure so that each one lands at a similar brightness.
SKIES = {'golden': ('kloppenheim_06_puresky', 0.50), 'day': ('kloofendal_48d_partly_cloudy_puresky', 0.42), 'dusk': ('qwantani_dusk_2_puresky', 0.42)}
RANGE = 2.5  # sky.js multiplies this back


def load_hdr(path):
    raw = path.read_bytes()
    i = raw.index(b'\n\n') + 2
    j = raw.index(b'\n', i)
    _, h, _, w = raw[i:j].split()
    h, w, p = int(h), int(w), j + 1
    rows = np.empty((h, 4, w), np.uint8)
    for y in range(h):
        p += 4
        for c in range(4):
            row = bytearray()
            while len(row) < w:
                n = raw[p]
                if n > 128:
                    row += raw[p + 1:p + 2] * (n - 128)
                    p += 2
                else:
                    row += raw[p + 1:p + 1 + n]
                    p += 1 + n
            rows[y, c] = np.frombuffer(bytes(row), np.uint8)
    rows = rows.transpose(0, 2, 1)
    return rows[..., :3] * np.ldexp(1.0, rows[..., 3].astype(int) - 136).astype(np.float32)[..., None]


for name, asset in SETS.items():
    for kind, q in (('diff', 78), ('nor_gl', 82), ('arm', 74)):
        im = Image.open(src / f'{asset}_{kind}.jpg').convert('RGB').resize((512, 512), Image.LANCZOS)
        if name == 'ground' and kind == 'arm':
            continue
        if name == 'concrete' and kind == 'diff':  # the scan is olive and dark: neutral, pale grey instead
            a = np.asarray(im, float) / 255
            g = a.mean(2, keepdims=True)
            a = np.clip((g + (a - a.mean((0, 1)) - (g - g.mean())) * 0.4 - g.mean()) * 1.7 + 0.66, 0, 1) * [1.0, 0.985, 0.955]
            im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
        im.save(out / f'{name}_{kind.split("_")[0]}.webp', quality=q, method=6)

for name, (asset, target) in SKIES.items():
    a = load_hdr(src / f'{asset}.hdr')
    top = a[:512]
    sun = np.unravel_index(top.sum(2).argmax(), top.shape[:2])
    a = a * (target / np.median(top))
    a = np.sqrt(np.clip(a / RANGE, 0, 1))
    dither = np.random.default_rng(1).random(a.shape[:2])[..., None] - 0.5
    im = Image.fromarray(np.clip(a * 255 + dither, 0, 255).astype(np.uint8)[:576])
    im.save(out / f'sky_{name}.webp', quality=92, method=6)
    print(name, 'sun at u=%.3f v=%.3f' % (sun[1] / 2048, sun[0] / 1024), 'horizon', (a[500:512].mean((0, 1)) ** 2 * RANGE).round(3))
