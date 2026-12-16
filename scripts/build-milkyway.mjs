// Builds public/textures/milkyway/ from NASA SVS Deep Star Maps 2020. Run it
// only when the source changes; the app loads the six pictures it writes.
//
//   node scripts/build-milkyway.mjs <path to milkyway_2020_4k.exr>
//
// Download: https://svs.gsfc.nasa.gov/4851 (milkyway_2020_4k.exr, 34.7 MB).
// Credit in src/data/NOTICE.md.
//
// The source is the whole sky unrolled flat in celestial coordinates: north
// up, right ascension 0h in the middle and rising to the left. It holds the
// Milky Way's glow with the bright stars taken out, so it sits under the
// app's own stars. Its values are linear light.
//
// The output is a cube map: six square faces, laid out the way WebGL looks a
// direction up in a cube texture, for a direction in equatorial coordinates
// (x toward 0h, y toward 6h, z toward the north pole). Each face gets the
// sRGB curve, so faint light keeps most of the 8-bit levels, is written as a
// PNG and then saved as WebP at quality 92 with cwebp (brew install webp):
// about 0.35 MB a face against 2 MB as PNG.

import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';

const SIZE = 1024; // a face covers 90°, so 1024 matches the 4096-wide source
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'textures', 'milkyway');

const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/build-milkyway.mjs <path to milkyway_2020_4k.exr>');
  process.exit(1);
}

const bytes = readFileSync(file);
const loader = new EXRLoader();
loader.setDataType(THREE.FloatType);
const { width: W, height: H, data } = loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const C = data.length / (W * H);
// EXRLoader stores the bottom row first, so row 0 is the south pole.

function sample(x, y, z, out) {
  const ra = Math.atan2(y, x); // radians, -π..π
  const dec = Math.asin(Math.max(-1, Math.min(1, z)));
  let u = 0.5 - ra / (2 * Math.PI); // 0h in the middle, rising to the left
  u -= Math.floor(u);
  const v = (dec + Math.PI / 2) / Math.PI;
  const fx = u * W - 0.5;
  const fy = Math.min(H - 1, Math.max(0, v * H - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const xa = (x0 + W) % W;
  const xb = (x0 + 1) % W;
  const ya = y0;
  const yb = Math.min(H - 1, y0 + 1);
  for (let c = 0; c < 3; c++) {
    const a = data[(ya * W + xa) * C + c] * (1 - tx) + data[(ya * W + xb) * C + c] * tx;
    const b = data[(yb * W + xa) * C + c] * (1 - tx) + data[(yb * W + xb) * C + c] * tx;
    out[c] = a * (1 - ty) + b * ty;
  }
}

// Face directions from WebGL's cube lookup: s across, t down, each -1..1.
const FACES = {
  px: (s, t) => [1, -t, -s],
  nx: (s, t) => [-1, -t, s],
  py: (s, t) => [s, 1, t],
  ny: (s, t) => [s, -1, -t],
  pz: (s, t) => [s, -t, 1],
  nz: (s, t) => [-s, -t, -1],
};

const toSrgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, body) {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'ascii');
  body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}
function png(rgb, size) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1);
    raw[row] = 0; // no filter
    rgb.copy(raw, row + 1, y * size * 3, (y + 1) * size * 3);
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head[8] = 8; // bits per channel
  head[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
const px = [0, 0, 0];
for (const [name, dir] of Object.entries(FACES)) {
  const rgb = Buffer.alloc(SIZE * SIZE * 3);
  for (let j = 0; j < SIZE; j++) {
    const t = ((j + 0.5) / SIZE) * 2 - 1;
    for (let i = 0; i < SIZE; i++) {
      const s = ((i + 0.5) / SIZE) * 2 - 1;
      const [x, y, z] = dir(s, t);
      const r = Math.hypot(x, y, z);
      sample(x / r, y / r, z / r, px);
      for (let c = 0; c < 3; c++) {
        rgb[(j * SIZE + i) * 3 + c] = Math.max(0, Math.min(255, Math.round(toSrgb(Math.max(0, px[c])) * 255)));
      }
    }
  }
  const tmp = join(OUT, `${name}.png`);
  const out = join(OUT, `${name}.webp`);
  writeFileSync(tmp, png(rgb, SIZE));
  execFileSync('cwebp', ['-quiet', '-q', '92', '-sharp_yuv', '-m', '6', tmp, '-o', out]);
  rmSync(tmp);
  console.log(`${name}.webp  ${(readFileSync(out).length / 1e6).toFixed(2)} MB`);
}
