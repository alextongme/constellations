"""Builds public/textures/ from the downloaded maps (sources in src/data/NOTICE.md).

    python3 scripts/textures.py <folder of downloads> [name ...]

Each map is a whole globe unrolled flat, north up, twice as wide as tall.
They are resized and saved as WebP. The Moon's heights become a map of
slopes, which is what the shading needs. Give names (earth-clouds, moon ...)
to build only those. Needs Pillow and numpy.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
SRC = Path(sys.argv[1])
ONLY = set(sys.argv[2:])
wanted = lambda name: not ONLY or name in ONLY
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
}

for name, (file, width) in MAPS.items():
    if not wanted(name):
        continue
    im = Image.open(SRC / file).convert('RGB')
    if im.width != width:
        im = im.resize((width, width // 2), Image.LANCZOS)
    im.save(OUT / f'{name}.webp', quality=86, method=6)

# Maps of one number a pixel, saved in grey. WebP keeps grey at full detail
# but colour at half, so two numbers packed into one picture's colours would
# blur each other: the ground's tilt is two pictures, not one.
# name: (download, channel, quality)
GREY = {
    'earth-clouds': ('8k_earth_clouds.jpg', 0, 86),
    'earth-water': ('8k_earth_specular_map.tif', 0, 86),  # white is water
    'earth-tilt-east': ('8k_earth_normal_map.tif', 0, 90),  # how far the ground leans east, 128 being level
    'earth-tilt-south': ('8k_earth_normal_map.tif', 1, 90),
}

for name, (file, channel, quality) in GREY.items():
    if not wanted(name):
        continue
    Image.open(SRC / file).convert('RGB').getchannel(channel).save(OUT / f'{name}.webp', quality=quality, method=6)

# Saturn's rings: one row from the inner edge to the outer, colour and how
# much light each ringlet stops.
if wanted('saturn-rings'):
    rings = Image.open(SRC / '8k_saturn_ring_alpha.png').convert('RGBA')
    rings = rings.crop((0, rings.height // 2, rings.width, rings.height // 2 + 1)).resize((4096, 1), Image.LANCZOS)
    rings.resize((4096, 4), Image.NEAREST).save(OUT / 'saturn-rings.png', optimize=True)

# Heights, in metres, as rows from the north pole down and columns from
# 180° W east, longitude 0 in the middle like the colour maps.
def moon_heights():
    # NASA's are in half-metres from a sphere of 1727.4 km, 16 to a degree.
    return np.asarray(Image.open(SRC / 'ldem_16_uint.tif'), dtype=np.float64) * 0.5


def mars_heights():
    # MOLA's are whole metres from Mars's areoid, big-endian, 16 to a degree,
    # starting at longitude 0 (its label, megt90n000eb.lbl): turned half way
    # round so longitude 0 is in the middle.
    h = np.fromfile(SRC / 'megt90n000eb.img', dtype='>i2').reshape(2880, 5760).astype(np.float64)
    return np.roll(h, 2880, axis=1)


# The ground's slope toward the east and toward the north, one grey picture
# each. Most ground is nearly level and a few crater walls are steep, so the
# slope is stored as its signed square root: 128 is level, the ends a slope
# of 1 (45°), and level ground gets the finest steps (the shader squares it
# back). Toward the poles the columns crowd together, so the east slope is
# taken across as many columns as make one row's width.
def tilt(name, heights, radius):
    h = heights()
    rows, cols = h.shape
    step = np.pi / rows  # radians a pixel
    lat = (0.5 - (np.arange(rows) + 0.5) / rows) * np.pi
    east = np.empty_like(h)
    for i in range(rows):
        k = max(1, int(round(1 / np.cos(lat[i]))))
        east[i] = (np.roll(h[i], -k) - np.roll(h[i], k)) / (2 * k * step * radius * np.cos(lat[i]))
    north = np.zeros_like(h)
    north[1:-1] = (h[:-2] - h[2:]) / (2 * step * radius)
    encode = lambda s: np.round(128 + 127 * np.sign(s) * np.sqrt(np.minimum(np.abs(s), 1))).astype(np.uint8)
    for side, s in (('east', east), ('north', north)):
        Image.fromarray(encode(s), 'L').save(OUT / f'{name}-tilt-{side}.webp', quality=92, method=6)


if wanted('moon-tilt'):
    tilt('moon', moon_heights, 1737400)
if wanted('mars-tilt'):
    tilt('mars', mars_heights, 3396190)

# The Moon's horizons, so crater walls and mountains cast their shadows:
# from each point, how high the skyline stands toward the east, the north,
# the west and the south, as an angle above level. A low Sun behind a higher
# skyline is hidden. Half as fine as the heights (8 a degree), found by
# walking out along the ground up to 10° of arc (about 300 km, past which a
# 20 km rise sinks under the Moon's curve), and stored as the square root of
# (angle + 4°) / 48°, finest near level, where the low Sun is.
HORIZON_STEPS = (1 / 16) * 1.07 ** np.arange(76)  # degrees of arc
if wanted('moon-horizon'):
    RADIUS = 1737400
    h = moon_heights()
    rows, cols = h.shape
    def at(r, c):
        # Heights between pixels, r rows down and c columns east (fractions),
        # the columns wrapping round.
        r = np.clip(r, 0, rows - 1.001)
        r0 = np.floor(r).astype(np.int64)
        c0 = np.floor(c).astype(np.int64)
        fr, fc = r - r0, c - c0
        c0 %= cols
        c1 = (c0 + 1) % cols
        return (h[r0, c0] * (1 - fr) + h[r0 + 1, c0] * fr) * (1 - fc) + (h[r0, c1] * (1 - fr) + h[r0 + 1, c1] * fr) * fc
    # Each horizon point sits where four height pixels meet.
    R2, C2 = np.meshgrid(np.arange(rows // 2) * 2 + 0.5, np.arange(cols // 2) * 2 + 0.5, indexing='ij')
    lat = (0.5 - (R2 + 0.5) / rows) * np.pi
    here = RADIUS + at(R2, C2)
    to_row = lambda la: (0.5 - la / np.pi) * rows - 0.5
    for side in ('east', 'north', 'west', 'south'):
        best = np.full(R2.shape, -4.0)
        for deg in HORIZON_STEPS:
            t = np.radians(deg)
            if side in ('east', 'west'):
                # Along the great circle that sets off due east (or west).
                la = np.arcsin(np.sin(lat) * np.cos(t))
                dl = np.arctan2(np.sin(t), np.cos(lat) * np.cos(t))
                c = C2 + (dl if side == 'east' else -dl) / (2 * np.pi) * cols
            else:
                la = lat + (t if side == 'north' else -t)
                over = np.abs(la) > np.pi / 2  # over the pole and down the far side
                la = np.where(over, np.sign(la) * np.pi - la, la)
                c = np.where(over, C2 + cols / 2, C2)
            there = RADIUS + at(to_row(la), c)
            up = np.degrees(np.arctan2(there * np.cos(t) - here, there * np.sin(t)))
            np.maximum(best, up, out=best)
        v = np.sqrt(np.clip((best + 4) / 48, 0, 1))
        Image.fromarray(np.round(v * 255).astype(np.uint8), 'L').save(OUT / f'moon-horizon-{side}.webp', quality=92, method=6)
        print(side, 'horizon degrees, 50/90/99%:', np.percentile(best, [50, 90, 99]).round(2))

# The Moon's brightness, four times as fine as its colour: the shader takes
# the colour from moon.webp and the light and dark from this (a colour map
# this size would take four times the graphics memory). Rec. 709 weights on
# the light, turned back to the sRGB curve to be stored.
if wanted('moon-luma'):
    c = np.asarray(Image.open(SRC / 'lroc_color_poles_8k.tif').convert('RGB'), dtype=np.float32) / 255
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    y = lin @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    srgb = np.where(y <= 0.0031308, y * 12.92, 1.055 * y ** (1 / 2.4) - 0.055)
    Image.fromarray(np.round(srgb * 255).astype(np.uint8), 'L').save(OUT / 'moon-luma.webp', quality=88, method=6)

for f in sorted(OUT.iterdir()):
    print(f'{f.name:20} {f.stat().st_size / 1024:8.0f} KB')
