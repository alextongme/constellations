"""Builds public/textures/ from the downloaded maps (sources in src/data/NOTICE.md).

    python3 scripts/textures.py <folder of downloads>

Each map is a whole globe unrolled flat, north up, twice as wide as tall.
They are resized and saved as WebP. The Moon's heights become a map of
slopes, which is what the shading needs. Needs Pillow and numpy.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / 'public' / 'textures'
OUT.mkdir(parents=True, exist_ok=True)

# name: (download, width)
MAPS = {
    'moon': ('lroc_color_poles_2k.tif', 2048),
    'mercury': ('2k_mercury.jpg', 2048),
    'venus': ('4k_venus_atmosphere.jpg', 2048),
    'mars': ('8k_mars.jpg', 4096),
    'jupiter': ('8k_jupiter.jpg', 4096),
    'saturn': ('8k_saturn.jpg', 4096),
    'uranus': ('2k_uranus.jpg', 1024),
    'neptune': ('2k_neptune.jpg', 2048),
    'pluto': ('pluto_color_mapmosaic.jpg', 4096),
    'charon': ('PIA19866.jpg', 4096),
    'earth': ('8k_earth_daymap.jpg', 8192),  # under the space station, seen from 400 km up
    'earth-night': ('8k_earth_nightmap.jpg', 4096),
    'earth-clouds': ('2k_earth_clouds.jpg', 2048),
}

for name, (file, width) in MAPS.items():
    im = Image.open(SRC / file).convert('RGB')
    if im.width != width:
        im = im.resize((width, width // 2), Image.LANCZOS)
    im.save(OUT / f'{name}.webp', quality=86, method=6)

# Saturn's rings: one row from the inner edge to the outer, colour and how
# much light each ringlet stops.
rings = Image.open(SRC / '8k_saturn_ring_alpha.png').convert('RGBA')
rings = rings.crop((0, rings.height // 2, rings.width, rings.height // 2 + 1)).resize((4096, 1), Image.LANCZOS)
rings.resize((4096, 4), Image.NEAREST).save(OUT / 'saturn-rings.png', optimize=True)

# The Moon's relief: NASA's heights are in half-metres, four to a degree.
# Saved as the slope of the ground toward the east (red) and the north
# (green), 128 being level and the full range a slope of 1 in 2 either way.
RADIUS = 1737400
h = np.asarray(Image.open(SRC / 'ldem_4_uint.tif'), dtype=np.float64) * 0.5
rows, cols = h.shape
step = np.pi / rows  # radians a pixel
lat = (0.5 - (np.arange(rows) + 0.5) / rows) * np.pi
east = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) / (2 * step * RADIUS * np.maximum(np.cos(lat), 0.02)[:, None])
north = np.zeros_like(h)
north[1:-1] = (h[:-2] - h[2:]) / (2 * step * RADIUS)
encode = lambda s: np.clip(np.round(128 + s * 254), 0, 255).astype(np.uint8)
slopes = np.dstack([encode(east), encode(north), np.full(h.shape, 128, np.uint8)])
Image.fromarray(slopes, 'RGB').save(OUT / 'moon-relief.webp', quality=92, method=6)

for f in sorted(OUT.iterdir()):
    print(f'{f.name:20} {f.stat().st_size / 1024:8.0f} KB')
