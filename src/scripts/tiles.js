import * as THREE from 'three';

// Sharp ground under a close-up, the way a maps app does it. NASA serves its
// maps cut into tiles at several levels of detail, each level twice as sharp
// as the one before, and only the tiles round the point below the camera are
// fetched: a window of 4 by 4 tiles at every level, so the sharpest level
// covers a small patch and the coarsest a wide one.
//
// Each level is one picture, four tiles a side, that wraps round. A tile's
// place in it is its column and row, each counted round in fours, so as the
// window moves a tile already loaded stays where it is and only the new edge
// is fetched. A small mask says which tiles have arrived; the shader shows a
// level only where its mask says so and falls back to the level below.

export const TILE = 512; // a tile's width, in pixels
export const SIDE = 4; // tiles across a level's window
const FETCHES = 6; // tiles on their way at once
const UPLOADS = 2; // tiles handed to the graphics card in one frame
const FADE_MS = 400; // a tile fades in over this long
const RETRY_MS = 15000; // after a tile fails, nothing is asked for this long

const mod = (a, n) => ((a % n) + n) % n;

// NASA GIBS's grid for its 500 m maps: at level z a tile is 288° / 2^z
// square, counted from 180° W, 90° N, eastward and southward.
export const tilesAround = (z) => 1.25 * 2 ** z; // round the world; pole to pole is half

// A point on a map (u: 0 at 180° W to 1; v: 0 at the south pole to 1) as a
// column and row at level z, with fractions.
export function tileAt(u, v, z) {
  const around = tilesAround(z);
  return [u * around, (1 - v) * around / 2];
}

// The first column and row of the window round that point. The point is
// always at least a tile and a half inside it.
export function windowOrigin(u, v, z) {
  const [col, row] = tileAt(u, v, z);
  return [Math.round(col - SIDE / 2), Math.round(row - SIDE / 2)];
}

// Which column (or row) of a window starting at origin belongs in slot s.
export const slotTile = (origin, s) => origin + mod(s - origin, SIDE);

// The mask shared by up to four sets of tiles, one to a colour channel: for
// each set's level i, rows 4i to 4i + 3 hold a number for each of its tiles,
// 0 (not there) to 255 (fully shown).
export function createTileMask(levels) {
  const mask = new THREE.DataTexture(new Uint8Array(SIDE * SIDE * levels * 4), SIDE, SIDE * levels);
  mask.needsUpdate = true;
  return mask;
}

const NONE = 0, WANTED = 1, LOADING = 2, READY = 3, LIVE = 4;

// One set of tiles: levels (NASA's z, coarsest first), url(z, row, col), and
// the mask and channel it reports to. textures holds a picture for each level.
export function createTiles(renderer, { levels, url, mask, channel }) {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textures = levels.map(() => {
    const texture = new THREE.DataTexture(null, SIDE * TILE, SIDE * TILE);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = anisotropy;
    texture.source.dataReady = false; // room is made for it, and the tiles fill it in
    texture.needsUpdate = true;
    return texture;
  });
  const slots = levels.map(() => Array.from({ length: SIDE * SIDE }, () => ({ col: null, row: null, state: NONE, shown: 0, bitmap: null, abort: null })));
  const carrier = new THREE.Texture();
  const corner = new THREE.Vector2();
  let flying = 0;
  let pausedUntil = 0;
  let last = 0;

  const mark = (i, s, shown) => {
    mask.image.data[(i * SIDE * SIDE + s) * 4 + channel] = Math.round(shown * 255);
    mask.needsUpdate = true;
  };

  function drop(i, s) {
    const slot = slots[i][s];
    if (slot.abort) slot.abort.abort();
    if (slot.bitmap) slot.bitmap.close();
    slot.abort = slot.bitmap = null;
    slot.state = NONE;
    if (slot.shown > 0) mark(i, s, 0);
    slot.shown = 0;
  }

  function fetchTile(z, slot) {
    const abort = new AbortController();
    const mine = () => slot.abort === abort; // the slot has not moved on to another tile
    slot.abort = abort;
    slot.state = LOADING;
    flying++;
    fetch(url(z, slot.row, mod(slot.col, tilesAround(z))), { signal: abort.signal })
      .then((answer) => {
        if (!answer.ok) throw new Error(`tile ${answer.status}`);
        return answer.blob();
      })
      .then((blob) => createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
      .then((bitmap) => {
        if (!mine()) return bitmap.close();
        slot.bitmap = bitmap;
        slot.state = READY;
      }, () => {
        if (!mine()) return;
        slot.state = WANTED;
        pausedUntil = performance.now() + RETRY_MS;
      })
      .finally(() => {
        flying--;
        if (mine()) slot.abort = null;
      });
  }

  // Once a frame, with the point below the camera on the map (u, v as in
  // tileAt): move each level's window, show what has arrived and ask for
  // what is missing, coarsest and nearest first.
  function update(u, v, now) {
    const dt = last ? now - last : 0;
    last = now;
    const wanted = [];
    let uploads = 0;
    levels.forEach((z, i) => {
      const rows = tilesAround(z) / 2;
      const [col0, row0] = windowOrigin(u, v, z);
      const [colAt, rowAt] = tileAt(u, v, z);
      slots[i].forEach((slot, s) => {
        const col = slotTile(col0, s % SIDE);
        const row = slotTile(row0, Math.floor(s / SIDE));
        if (slot.col !== col || slot.row !== row) {
          drop(i, s);
          slot.col = col;
          slot.row = row;
          if (row >= 0 && row < rows) slot.state = WANTED;
        }
        if (slot.state === READY && uploads < UPLOADS) {
          carrier.image = slot.bitmap;
          renderer.copyTextureToTexture(carrier, textures[i], null, corner.set((s % SIDE) * TILE, Math.floor(s / SIDE) * TILE));
          slot.bitmap.close();
          slot.bitmap = null;
          slot.state = LIVE;
          uploads++;
        } else if (slot.state === LIVE && slot.shown < 1) {
          slot.shown = Math.min(1, slot.shown + dt / FADE_MS);
          mark(i, s, slot.shown);
        } else if (slot.state === WANTED) {
          wanted.push({ z, slot, order: i * 100 + Math.hypot(col + 0.5 - colAt, row + 0.5 - rowAt) });
        }
      });
    });
    carrier.image = null;
    if (flying >= FETCHES || now < pausedUntil) return;
    wanted.sort((a, b) => a.order - b.order);
    for (const { z, slot } of wanted.slice(0, FETCHES - flying)) fetchTile(z, slot);
  }

  function dispose() {
    slots.forEach((level, i) => level.forEach((slot, s) => {
      drop(i, s);
      slot.col = slot.row = null;
    }));
    for (const texture of textures) texture.dispose();
  }

  return { textures, update, dispose };
}
