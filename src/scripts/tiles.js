import * as THREE from 'three';

// Sharp ground up close, the way a maps app does it. NASA serves its maps cut
// into tiles at several levels of detail, each level twice as sharp as the
// one before, and only the tiles round the point below the camera are
// fetched: a window of tiles at every level, so the sharpest level covers a
// small patch and the coarsest a wide one.
//
// Each level is one picture, a window of side by side tiles, that wraps
// round. A tile's place in it is its column and row, each counted round in
// sides, so as the window moves a tile already loaded stays where it is and
// only the new edge is fetched. A small mask says which tiles have arrived;
// the shader shows a level only where its mask says so and falls back to the
// level below.
//
// Two servers, two grids. A set names its grid, its window's side, and
// whether to keep one channel of its tiles (grey: the first, red, channel;
// a quarter of the memory).

// NASA GIBS's grid for its 500 m maps of Earth: 512 px tiles, at level z
// 288° / 2^z square, counted from 180° W, 90° N, eastward and southward.
export const GIBS = { tile: 512, around: (z) => 1.25 * 2 ** z };
// NASA Solar System Treks: 256 px tiles, 2 across and 1 down at level 0.
export const TREKS = { tile: 256, around: (z) => 2 ** (z + 1) };

// Earth's set under the station, and the names earth.js reads.
export const TILE = GIBS.tile;
export const SIDE = 4; // tiles across a level's window
export const tilesAround = GIBS.around; // round the world; pole to pole is half

const FETCHES = 6; // tiles on their way at once (a browser opens six to one server)
const UPLOADS = 4; // tiles handed to the graphics card in one frame
const FADE_MS = 400; // a tile fades in over this long
const RETRY_MS = 15000; // after a tile fails, nothing is asked for this long
const KEEP_MS = 3000; // a level no longer wanted keeps its picture this long

const mod = (a, n) => ((a % n) + n) % n;

// A point on a map (u: 0 at 180° W to 1; v: 0 at the south pole to 1) as a
// column and row at level z, with fractions.
export function tileAt(u, v, z, around = tilesAround) {
  const n = around(z);
  return [u * n, (1 - v) * n / 2];
}

// The first column and row of the window round that point. The point is
// always at least side / 2 - 0.5 tiles inside it.
export function windowOrigin(u, v, z, side = SIDE, around = tilesAround) {
  const [col, row] = tileAt(u, v, z, around);
  return [Math.round(col - side / 2), Math.round(row - side / 2)];
}

// Which column (or row) of a window starting at origin belongs in slot s.
export const slotTile = (origin, s, side = SIDE) => origin + mod(s - origin, side);

// The mask shared by up to four sets of tiles, one to a colour channel: for
// each set's level i, rows side * i to side * i + side - 1 hold a number for
// each of its tiles, 0 (not there) to 255 (fully shown).
export function createTileMask(levels, side = SIDE) {
  const mask = new THREE.DataTexture(new Uint8Array(side * side * levels * 4), side, side * levels);
  mask.needsUpdate = true;
  return mask;
}

const NONE = 0, WANTED = 1, LOADING = 2, READY = 3, LIVE = 4, MISSING = 5;

// One set of tiles: levels (the server's z, coarsest first), url(z, row,
// col), the mask and channel it reports to, its grid, its window's side, and
// grey for one-channel tiles. textures holds a picture for each level, or a
// blank until the level is first wanted; it is the same array for the set's
// life, so a uniform can hold it.
export function createTiles(renderer, { levels, url, mask, channel, grid = GIBS, side = SIDE, grey = false }) {
  for (const z of levels) if (grid.around(z) < side) throw new Error(`level ${z} has fewer than ${side} tiles round`);
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const empty = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  empty.needsUpdate = true;
  const textures = levels.map(() => empty);
  const alive = levels.map(() => false);
  const wantedAt = levels.map(() => 0); // when each level was last wanted
  const slots = levels.map(() => Array.from({ length: side * side }, () => ({ col: null, row: null, state: NONE, shown: 0, bitmap: null, abort: null })));
  let flying = 0;
  let asked = 0;
  let pausedUntil = 0;
  let last = 0;

  // Room for a level's picture on the graphics card, made when it is first
  // wanted. The tiles fill it in.
  function allocate(i) {
    const texture = new THREE.DataTexture(null, side * grid.tile, side * grid.tile);
    if (grey) texture.format = THREE.RedFormat; // stored as sent: the shader turns it to light
    else texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = anisotropy;
    texture.source.dataReady = false; // room is made for it, and the tiles fill it in
    texture.needsUpdate = true;
    renderer.initTexture(texture);
    textures[i] = texture;
    alive[i] = true;
  }

  function release(i) {
    slots[i].forEach((slot, s) => {
      drop(i, s);
      slot.col = slot.row = null;
    });
    textures[i].dispose();
    textures[i] = empty;
    alive[i] = false;
  }

  const mark = (i, s, shown) => {
    mask.image.data[(i * side * side + s) * 4 + channel] = Math.round(shown * 255);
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
    asked++;
    fetch(url(z, slot.row, mod(slot.col, grid.around(z))), { signal: abort.signal })
      .then((answer) => {
        if (answer.status === 404) return null; // the server has no tile there
        if (!answer.ok) throw new Error(`tile ${answer.status}`);
        return answer.blob();
      })
      .then((blob) => blob && createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
      .then((bitmap) => {
        if (!mine()) return bitmap && bitmap.close();
        if (!bitmap) slot.state = MISSING;
        else {
          slot.bitmap = bitmap;
          slot.state = READY;
        }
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

  // A tile into its place in the level's picture. three.js leaves its own
  // flip and premultiply switched on, and WebKit obeys them for a decoded
  // picture, so they are switched off first (as in picture.js).
  function upload(i, s, bitmap) {
    const gl = renderer.getContext();
    renderer.state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(textures[i]).__webglTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, (s % side) * grid.tile, Math.floor(s / side) * grid.tile, grey ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, bitmap);
  }

  // Once a frame, with the point below the camera on the map (u, v as in
  // tileAt): move each level's window, show what has arrived and ask for
  // what is missing, coarsest and nearest first. view, if given, narrows it:
  // { want: the levels (z) to fetch; sees(u, v, half): whether a tile whose
  // middle is at u, v on the map, half its diagonal wide (as an angle from
  // the body's centre), is in view; moving: true while the view moves too
  // fast for a tile to arrive before it has passed, when none is asked for }.
  // Without it every level is fetched across its whole window.
  function update(u, v, now, view = null) {
    const dt = last ? now - last : 0;
    last = now;
    const wanted = [];
    let uploads = 0;
    const touched = new Set();
    levels.forEach((z, i) => {
      const want = !view || view.want.includes(z);
      if (want) wantedAt[i] = now;
      if (!alive[i]) {
        if (!want) return;
        allocate(i);
      } else if (!want && now - wantedAt[i] > KEEP_MS) {
        release(i);
        return;
      }
      const n = grid.around(z);
      const rows = n / 2;
      const [col0, row0] = windowOrigin(u, v, z, side, grid.around);
      const [colAt, rowAt] = tileAt(u, v, z, grid.around);
      const corner = Math.PI / rows / Math.SQRT2; // from a tile's middle to its corner, at most
      slots[i].forEach((slot, s) => {
        const col = slotTile(col0, s % side, side);
        const row = slotTile(row0, Math.floor(s / side), side);
        if (slot.col !== col || slot.row !== row || (!want && slot.state === LOADING)) {
          drop(i, s); // moved on, or zoomed past it
          slot.col = col;
          slot.row = row;
          if (row >= 0 && row < rows) slot.state = WANTED;
        }
        if (slot.state === READY && uploads < UPLOADS) {
          upload(i, s, slot.bitmap);
          slot.bitmap.close();
          slot.bitmap = null;
          slot.state = LIVE;
          uploads++;
          touched.add(i);
        } else if (slot.state === LIVE && slot.shown < 1) {
          slot.shown = Math.min(1, slot.shown + dt / FADE_MS);
          mark(i, s, slot.shown);
        } else if (slot.state === WANTED && want) {
          if (view && !view.sees(mod(col + 0.5, n) / n, 1 - (row + 0.5) / rows, corner)) return;
          wanted.push({ z, slot, order: i * 1000 + Math.hypot(col + 0.5 - colAt, row + 0.5 - rowAt) });
        }
      });
    });
    // The smaller copies (mipmaps): once a level a frame, not once a tile.
    if (touched.size) {
      const gl = renderer.getContext();
      for (const i of touched) {
        renderer.state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(textures[i]).__webglTexture);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
    }
    if (flying >= FETCHES || now < pausedUntil || (view && view.moving)) return;
    wanted.sort((a, b) => a.order - b.order);
    for (const { z, slot } of wanted.slice(0, FETCHES - flying)) fetchTile(z, slot);
  }

  function dispose() {
    levels.forEach((_, i) => {
      if (alive[i]) release(i);
    });
    empty.dispose();
  }

  // For measuring: tiles asked for so far, on their way now, shown, and the
  // levels that hold a picture.
  function count() {
    let live = 0;
    for (const level of slots) for (const slot of level) if (slot.state === LIVE) live++;
    return { asked, flying, live, levels: alive.filter(Boolean).length };
  }

  return { textures, update, dispose, count };
}
