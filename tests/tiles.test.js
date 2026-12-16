import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SIDE, slotTile, tileAt, tilesAround, windowOrigin } from '../src/scripts/tiles.js';

// A place as the maps count it: u from 180° W, v from the south pole.
const spot = (lon, lat) => [(lon + 180) / 360, (lat + 90) / 180];

describe('the tile grid', () => {
  it('has 160 tiles round the world at level 7, and 20 at level 4', () => {
    assert.equal(tilesAround(7), 160);
    assert.equal(tilesAround(4), 20);
  });

  it('puts Andros Island in the tile NASA serves it in (level 7, row 29, column 45)', () => {
    const [col, row] = tileAt(...spot(-78.0, 24.4), 7);
    assert.deepEqual([Math.floor(col), Math.floor(row)], [45, 29]);
  });

  it('keeps the point at least a tile and a half inside its window', () => {
    for (const z of [4, 5, 6, 7]) {
      for (let lon = -180; lon < 180; lon += 7.3) {
        for (let lat = -52; lat <= 52; lat += 6.1) {
          const [col, row] = tileAt(...spot(lon, lat), z);
          const [col0, row0] = windowOrigin(...spot(lon, lat), z);
          for (const [at, from] of [[col, col0], [row, row0]]) {
            assert.ok(at - from >= 1.5 && from + SIDE - at >= 1.5, `level ${z} at ${lon}, ${lat}`);
          }
        }
      }
    }
  });

  it('never asks for a row off the map under a 51.6° orbit', () => {
    for (const z of [4, 5, 6, 7]) {
      for (const lat of [-51.6, 51.6]) {
        const [, row0] = windowOrigin(...spot(0, lat), z);
        assert.ok(row0 >= 0 && row0 + SIDE <= tilesAround(z) / 2);
      }
    }
  });
});

describe('a tile\'s slot', () => {
  it('holds each tile of a window once, and a tile keeps its slot as the window moves', () => {
    for (const origin of [-6, -1, 0, 3, 157]) {
      const held = Array.from({ length: SIDE }, (_, s) => slotTile(origin, s));
      assert.deepEqual([...held].sort((a, b) => a - b), Array.from({ length: SIDE }, (_, k) => origin + k));
      const next = Array.from({ length: SIDE }, (_, s) => slotTile(origin + 1, s));
      assert.equal(held.filter((tile, s) => next[s] === tile).length, SIDE - 1);
    }
  });

  it('is the same on both sides of 180°, where the columns start again', () => {
    for (const z of [4, 5, 6, 7]) assert.equal(tilesAround(z) % SIDE, 0);
  });
});
