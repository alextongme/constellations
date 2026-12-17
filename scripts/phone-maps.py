"""Makes the phones' lighter maps from the shipped ones (src/scripts/phone.js).

    python3 scripts/phone-maps.py

Each <name>-phone.webp sits beside its <name>.webp in public/textures:
Earth's day, clouds and water at 4096 wide, the Moon's and Mars's relief at
half size, the Moon's horizons at half size. Photographs are resized with
Lanczos, data (water mask, relief, horizons) by averaging each 2x2 block,
which never overshoots. Run it again after textures.py remakes any of them.
Needs Pillow.
"""
from pathlib import Path

from PIL import Image

Image.MAX_IMAGE_PIXELS = None
DIR = Path(__file__).resolve().parent.parent / 'public' / 'textures'
SIDES = ('east', 'north', 'west', 'south')

# name: (width, grey, data, quality); quality as textures.py saves the original
PHONE = {
    'earth': (4096, False, False, 86),
    'earth-clouds': (4096, True, False, 86),
    'earth-water': (4096, True, True, 86),
    **{f'moon-tilt-{s}': (2880, True, True, 92) for s in SIDES[:2]},
    **{f'mars-tilt-{s}': (2880, True, True, 92) for s in SIDES[:2]},
    **{f'moon-horizon-{s}': (1440, True, True, 92) for s in SIDES},
}

for name, (width, grey, data, quality) in PHONE.items():
    im = Image.open(DIR / f'{name}.webp').convert('RGB')
    if grey:
        im = im.getchannel(0)  # the channel the shaders read
    im = im.resize((width, width // 2), Image.BOX if data else Image.LANCZOS)
    out = DIR / f'{name}-phone.webp'
    im.save(out, quality=quality, method=6)
    print(f'{out.name}: {im.width}x{im.height}, {out.stat().st_size // 1024} KB')
