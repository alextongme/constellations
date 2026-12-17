"""Saves the Sun's stand-in photograph, for when NASA's newest one will not load.

    python3 scripts/sun-photo.py

Takes the newest 2048-wide HMIIF picture from the Solar Dynamics Observatory
(https://sdo.gsfc.nasa.gov/assets/img/browse/), keeps its green channel (see
src/scripts/sun-photo.js), blacks out everything past the disc (the caption
included) and saves public/textures/sun-photo.webp. Its time goes into
src/scripts/sun-photo-shipped.js. Run it again now and then: sunspots last
days to weeks. Needs Pillow.
"""
import io
import re
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BROWSE = 'https://sdo.gsfc.nasa.gov/assets/img/browse/'
NAME = re.compile(r'(\d{8}_\d{6})_2048_HMIIF\.jpg')


def fetch(url):
    request = urllib.request.Request(url, headers={'User-Agent': 'constellations-sun-photo'})
    with urllib.request.urlopen(request, timeout=60) as answer:
        return answer.read()


def newest():
    day = datetime.now(timezone.utc)
    for _ in range(4):
        folder = f'{BROWSE}{day:%Y/%m/%d}/'
        names = sorted(set(NAME.findall(fetch(folder).decode('utf-8', 'replace'))))
        if names:
            return folder, names[-1]
        day -= timedelta(days=1)
    raise SystemExit('no HMIIF picture in the last four days')


folder, stamp = newest()
url = f'{folder}{stamp}_2048_HMIIF.jpg'
green = Image.open(io.BytesIO(fetch(url))).convert('RGB').getchannel('G')
width = green.width
# The disc is never more than 0.4722 of the width across (January); past
# 0.48 there is only sky and the caption.
mask = Image.new('L', green.size, 0)
ImageDraw.Draw(mask).ellipse([width * 0.02, width * 0.02, width * 0.98, width * 0.98], fill=255)
green = ImageChops.multiply(green, mask)
green.save(ROOT / 'public' / 'textures' / 'sun-photo.webp', quality=90, method=6)
taken = datetime.strptime(stamp, '%Y%m%d_%H%M%S').replace(tzinfo=timezone.utc)
(ROOT / 'src' / 'scripts' / 'sun-photo-shipped.js').write_text(
    '// Written by scripts/sun-photo.py: when the shipped photograph of the Sun\n'
    '// (public/textures/sun-photo.webp) was taken, and where it came from.\n'
    f"export const SHIPPED = {{ file: 'sun-photo.webp', time: '{taken:%Y-%m-%dT%H:%M:%SZ}', from: '{url}' }};\n"
)
print(url, taken.isoformat())
