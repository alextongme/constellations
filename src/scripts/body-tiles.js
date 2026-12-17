import { TREKS } from './tiles.js';

// NASA's tiles over the Moon, Mercury and Mars in their close-ups (tiles.js
// fetches them, closeup.js draws them).
//
// The tiles are photographs taken under other light than the shipped maps,
// and their tones differ: the Moon's and Mercury's are darker and full of
// shadow, Viking's Mars is browner than the shipped one. Laid on as they
// are, each tile would show as a patch. So only their fine detail is used:
// each pixel of a tile over the tile blurred to the shipped map's own
// sharpness. The shipped map keeps the colour and the broad light and dark,
// and the tiles add what is finer, crater shadows included.
//
// levels: Treks's z, coarsest first. The first is twice as sharp as the
// shipped map (for the Moon, its 8192-wide brightness map, MAPS.px in
// bodies.js); the last is the sharpest the server has (the Mars and
// Mercury servers stop one level short of what the layer names promise).
// side: tiles across a level's window. The Moon's sharpest level is finer
// than a screen's pixels at the closest view, so its window is wider.
// Only the tiles' brightness is used, so each keeps one channel (a quarter
// of the memory): the Moon's and Mercury's are grey; for Mars it is the red,
// which is where the Viking mosaic's fine detail is (its colour is coarser).
const TREKS_URL = 'https://trek.nasa.gov/tiles';
export const BODY_TILES = {
  Moon: { layer: 'Moon/EQ/LRO_WAC_Mosaic_Global_303ppd_v02', levels: [5, 6, 7, 8], side: 16 },
  Mercury: { layer: 'Mercury/EQ/Mercury_MESSENGER_MDIS_Basemap_BDR_Mosaic_Global_166m', levels: [3, 4, 5, 6, 7], side: 12 },
  Mars: { layer: 'Mars/EQ/Mars_Viking_MDIM21_ClrMosaic_global_232m', levels: [4, 5, 6, 7], side: 12 },
};

export const tileUrl = (layer) => (z, row, col) => `${TREKS_URL}/${layer}/1.0.0/default/default028mm/${z}/${row}/${col}.jpg`;

// A level's pixels per radian round the body.
export const density = (z) => (TREKS.around(z) * TREKS.tile) / (2 * Math.PI);

// The levels to fetch when the screen asks for need pixels per radian at the
// point below: the coarsest level at least about that sharp, and the one
// below it, which covers twice the width while the sharper one loads and
// where its window ends. None while the shipped maps (the sharpest fromPx
// wide) are enough: the tiles' shadows were photographed, and where the
// shipped heights are sharp enough the shadows are worked out from the Sun
// instead (Open decision 7 in docs/plan/README.md).
export function wantedLevels(levels, need, fromPx) {
  if (need <= fromPx / (2 * Math.PI)) return [];
  const fine = levels.find((z) => density(z) >= need * 0.9) ?? levels[levels.length - 1];
  return levels.filter((z) => z === fine || z === fine - 1);
}

// The angle, from the body's centre, between the point below the camera and
// the furthest ground in view: the camera dist body radii from the centre,
// looking at it, its view half tanX wide and half tanY high (as tangents).
// If the corner of the view misses the body, as far as the horizon.
export function viewReach(dist, tanX, tanY) {
  const a = Math.atan(Math.hypot(tanX, tanY));
  const s = dist * Math.sin(a);
  return s >= 1 ? Math.acos(1 / dist) : Math.asin(s) - a;
}

// The shader's share: tiles over the map's colour as detail. levels as in
// BODY_TILES, mapPx the shipped map's width. tileDetail(p, sharp) gives what
// the ground's colour is multiplied by at the point p (on the round body,
// its own axes) and how far the tiles have taken over (sharp).
export function bodyTilesGlsl({ levels, side }, mapPx) {
  const f = (x) => x.toFixed(1);
  const calls = levels.map((z, i) => {
    const around = TREKS.around(z);
    const lod = Math.log2((around * TREKS.tile) / mapPx);
    if (!Number.isInteger(lod) || lod < 1 || lod > 6) throw new Error(`level ${z}: blur level ${lod}`);
    const scale = `vec2(${f(around)}, ${f(-around / 2)})`;
    return `
    l = tileLevel(tTiles[${i}], vec2(tu.x, 1.0 - tu.y) * vec2(${f(around)}, ${f(around / 2)}), vec2(uUnder.x, 1.0 - uUnder.y) * vec2(${f(around)}, ${f(around / 2)}), tdx * ${scale}, tdy * ${scale}, ${lod}, ${i * side});
    r = mix(r, l.x, l.y);
    sharp = max(sharp, l.y);`;
  }).join('');
  return /* glsl */ `
  uniform sampler2D tTiles[${levels.length}];
  uniform sampler2D tTileMask;
  uniform vec2 uUnder;     // the point below the camera, on the map: u from 180° W, v from the south pole

  // A tile's brightness, kept as sent, as light.
  float tileLight(vec4 c) {
    return c.r <= 0.04045 ? c.r / 12.92 : pow((c.r + 0.055) / 1.055, 2.4);
  }

  // One level. c: the point in tiles (columns from 180° W, rows from the
  // north); cu: the point below the camera, the same way; cdx, cdy: how fast
  // c moves across the screen; lod: the smaller copy whose pixels are the
  // shipped map's size; row: the level's first row in the mask. Gives how
  // much brighter or darker the tile is here than round about it (its
  // detail), and how much of the level shows.
  vec2 tileLevel(sampler2D t, vec2 c, vec2 cu, vec2 cdx, vec2 cdy, int lod, int row) {
    const float side = ${f(side)};
    const float tile = ${f(TREKS.tile)};
    vec2 d = abs(c - cu);
    float near = 1.0 - smoothstep(side * 0.5 - 1.05, side * 0.5 - 0.7, max(d.x, d.y));
    if (near <= 0.0) return vec2(1.0, 0.0);
    ivec2 slot = ivec2(mod(floor(c), side));
    float shown = texelFetch(tTileMask, ivec2(slot.x, slot.y + row), 0).r;
    if (shown <= 0.0) return vec2(1.0, 0.0);
    float here = tileLight(textureGrad(t, c / side, cdx / side, cdy / side));
    // Round about: the four nearest pixels of the smaller copy, blended as
    // the graphics card would, but only from tiles that have arrived (a
    // smaller copy's pixel never spans two tiles).
    float b = exp2(float(lod));
    float n = side * tile / b; // the copy's pixels across the window
    vec2 q = fract(c / side) * n - 0.5;
    vec2 k = floor(q);
    vec2 w = q - k;
    float sum = 0.0;
    float weight = 0.0;
    for (int j = 0; j < 4; j++) {
      vec2 o = vec2(float(j & 1), float(j >> 1));
      vec2 kk = mod(k + o, n);
      ivec2 tt = ivec2(floor(kk * b / tile));
      float has = step(0.002, texelFetch(tTileMask, ivec2(tt.x, tt.y + row), 0).r);
      float a = mix(1.0 - w.x, w.x, o.x) * mix(1.0 - w.y, w.y, o.y) * has;
      sum += a * tileLight(texelFetch(t, ivec2(kk), lod));
      weight += a;
    }
    float about = sum / max(weight, 1e-6);
    float lit = smoothstep(0.003, 0.012, about); // no detail out of the tiles' black, where nothing was photographed
    return vec2(clamp(here / max(about, 1e-4), 0.0, 4.0), near * shown * lit);
  }

  float tileDetail(vec3 p, out float sharp) {
    // The map's u and v here, counted round from the point below so they
    // run on smoothly across 180°.
    float du = atan(p.z, -p.x) / 6.2831853 - uUnder.x;
    float u = uUnder.x + du - floor(du + 0.5);
    vec2 tu = vec2(u, 1.0 - acos(clamp(p.y, -1.0, 1.0)) / 3.1415927);
    vec2 tdx = dFdx(tu);
    vec2 tdy = dFdy(tu);
    float r = 1.0;
    sharp = 0.0;
    vec2 l;${calls}
    return r;
  }
`;
}
