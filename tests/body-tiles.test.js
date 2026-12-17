import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TREKS, slotTile, tileAt, windowOrigin } from '../src/scripts/tiles.js';
import { BODY_TILES, bodyTilesGlsl, density, viewReach, wantedLevels } from '../src/scripts/body-tiles.js';
import { MAPS } from '../src/scripts/bodies.js';

// A shipped map's width, read from its WebP header.
function mapWidth(name) {
  const b = readFileSync(new URL(`../public/textures/${name.toLowerCase().replace(/(\.webp)?$/, '.webp')}`, import.meta.url));
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8X') return 1 + b.readUIntLE(24, 3);
  if (kind === 'VP8 ') return b.readUInt16LE(26) & 0x3fff;
  return (b.readUInt32LE(21) & 0x3fff) + 1; // VP8L
}

// A screen 900 px high at twice the pixels, the close-up's 30° view.
const need = (height) => 1800 / (2 * Math.tan((15 * Math.PI) / 180) * height);

describe('the Treks grid', () => {
  it('has 2 tiles round at level 0 and 512 at level 8', () => {
    assert.equal(TREKS.around(0), 2);
    assert.equal(TREKS.around(8), 512);
  });

  it('puts a point the way Treks counts: column from 180° W, row from the north', () => {
    const [col, row] = tileAt(0.75, 0.75, 1, TREKS.around); // 90° E, 45° N
    assert.deepEqual([col, row], [3, 0.5]);
  });
});

describe('each body\'s tiles', () => {
  for (const [name, t] of Object.entries(BODY_TILES)) {
    it(`${name}: starts twice as sharp as the shipped maps, and every level fits its window`, () => {
      const spec = MAPS[name];
      const px = spec.px || mapWidth(name);
      assert.equal(mapWidth(spec.luma || spec.map), px);
      assert.equal(TREKS.around(t.levels[0]) * TREKS.tile, 2 * px);
      for (const z of t.levels) assert.ok(TREKS.around(z) >= t.side);
      assert.doesNotThrow(() => bodyTilesGlsl(t, px));
    });
  }

  for (const [name, spec] of Object.entries(MAPS).filter(([, s]) => s.tilt)) {
    it(`${name}: its slopes and skylines are the widths given`, () => {
      for (const side of ['east', 'north']) assert.equal(mapWidth(`${spec.tilt}-${side}`), spec.tiltPx);
      if (spec.horizon) for (const side of ['east', 'north', 'west', 'south']) assert.equal(mapWidth(`${spec.horizon}-${side}`), spec.tiltPx / 2);
    });
  }
});

describe('the levels fetched', () => {
  const { levels } = BODY_TILES.Moon;
  const fromPx = Math.max(MAPS.Moon.px, MAPS.Moon.tiltPx);

  it('are none while the shipped maps are sharp enough', () => {
    assert.deepEqual(wantedLevels(levels, fromPx / (2 * Math.PI), fromPx), []);
    assert.deepEqual(wantedLevels(levels, need(5.4), fromPx), []); // where the close-up lands: its own heights cast the shadows
  });

  it('are the coarsest at least as sharp as the screen, and the one below', () => {
    assert.deepEqual(wantedLevels(levels, need(0.25), fromPx), [7, 8]); // the Moon's closest view
    for (const h of [0.3, 0.6, 1.2, 2.5]) {
      const want = wantedLevels(levels, need(h), fromPx);
      assert.ok(density(want[want.length - 1]) >= 0.9 * need(h));
    }
  });

  it('stop at the sharpest the server has', () => {
    assert.deepEqual(wantedLevels(BODY_TILES.Mars.levels, 1e9, 4096), [6, 7]);
  });
});

describe('the reach of the view', () => {
  it('is the ground under the view\'s corner when it meets the body', () => {
    const t = Math.tan((15 * Math.PI) / 180);
    const reach = viewReach(1.25, t * 1.556, t);
    assert.ok(reach > 0.12 && reach < 0.14, `${reach}`); // about 7.6°
  });

  it('is the horizon when the corner misses', () => {
    assert.equal(viewReach(6.4, 1, 1), Math.acos(1 / 6.4));
  });
});

describe('a wide window', () => {
  it('keeps the point side / 2 - 0.5 tiles inside it, past the shader\'s fade', () => {
    for (const { levels, side } of Object.values(BODY_TILES)) {
      for (const z of levels) {
        for (let u = 0.0005; u < 1; u += 0.0371) {
          for (let v = 0.02; v < 1; v += 0.053) {
            const [col, row] = tileAt(u, v, z, TREKS.around);
            const [col0, row0] = windowOrigin(u, v, z, side, TREKS.around);
            for (const [at, from] of [[col, col0], [row, row0]]) {
              assert.ok(at - from >= side / 2 - 0.5 && from + side - at >= side / 2 - 0.5);
            }
          }
        }
      }
    }
  });

  it('holds a tile in the slot the shader looks in, across 180° too', () => {
    for (const side of [12, 16]) {
      for (const origin of [-7, -1, 0, 5, 250]) {
        for (let s = 0; s < side; s++) {
          const col = slotTile(origin, s, side);
          assert.equal(((col % side) + side) % side, s);
        }
      }
    }
  });
});
