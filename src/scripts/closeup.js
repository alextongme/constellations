import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { equatorialToScene } from './sky.js';
import { SUN_RADIUS_KM, lambertPhase, seenFrom } from './planets.js';
import { BODIES, IN_MS, MAPS, MOONS, OUT_MS, RING_SPAN_KM, axes, daysFromJ2000, flightTime, speedUp, systemAt } from './bodies.js';
import { closeFade } from './close-fade.js';
import { EARTH_SHELL, LEVELS, earthFragment, earthMaps, earthVertex } from './earth.js';
import { finish, toLinear } from './finish.js';
import { loadPicture } from './picture.js';
import { PHONE, phoneFile } from './phone.js';
import { QUIET, photoFrame } from './sun-photo.js';
import { SHIPPED } from './sun-photo-shipped.js';
import { TREKS, createTileMask, createTiles } from './tiles.js';
import { BODY_TILES, bodyTilesGlsl, tileUrl, viewReach, wantedLevels } from './body-tiles.js';

// The close-up: one body at the middle of its own small scene, drawn over
// the sky. Lengths are in the body's equator radius. The camera arrives from
// Earth's side, so the first view is lit the way it is from here; then drag
// goes round it. The sky behind is the real one: the stars are so far away
// that they sit in the same places seen from any planet.
const FOV = 30;
const DRIFT_TURN = 0.2; // YOLO mode's slow circle round the body, about a degree a second
const DRIFT_IN = 0.006; // and its slow push in: the share of the distance closed each second
const MOON_MIN_PX = 4; // small moons are drawn at least this wide, so they show
const RAD = Math.PI / 180;
// YOLO mode keeps to the day side: it arrives this far round from the Sun, so
// the edge of night shows down one side, and never drifts further than the limit.
const LIT_ARRIVE = 40 * RAD;
const LIT_LIMIT = 65 * RAD;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const toScene = (eq) => new THREE.Vector3(...equatorialToScene(eq));

const STAR = 0, ROCK = 1, CLOUD = 2, MARS = 3, BANDS = 4, ICE = 5;

// The surfaces as drawn: colours and patterns in the style of each body, so
// its spin shows. Shape, tilt, spin and light are real. A body that has a
// photographed map (MAPS in bodies.js) wears this only until the map loads,
// or if it never does; its air is drawn either way. Earth is not here: it
// wears the maps and the air it has under the space station (earth.js).
// craters: the chance that each cell of the crater grid holds one, 0 to 1.
// rays: how many young craters throw out bright rays. smooth: how much the
// dark lowlands (seas of lava on the Moon) have fewer craters.
// air: the atmosphere. Its colour; its height over the radius, drawn many
// times thicker than true so it shows; how much light it scatters; how much
// it throws forward (0 the same every way, near 1 nearly all forward, as
// haze does); and how far past the terminator it softens the light.
const LOOKS = {
  Sun: { style: STAR },
  Moon: { style: ROCK, a: [0.25, 0.25, 0.26], b: [0.68, 0.67, 0.64], craters: 1, rays: 3, smooth: 0.65 },
  Mercury: { style: ROCK, a: [0.42, 0.39, 0.36], b: [0.62, 0.58, 0.54], craters: 1, rays: 3, smooth: 0.3 },
  Venus: {
    style: CLOUD, a: [0.82, 0.74, 0.55], b: [0.97, 0.93, 0.8],
    air: { colour: [1.0, 0.95, 0.82], height: 0.03, tau: 0.22, g: 0.6, soft: 0.22 },
  },
  Mars: {
    style: MARS, a: [0.42, 0.2, 0.11], b: [0.78, 0.43, 0.24], craters: 0.15,
    air: { colour: [0.9, 0.84, 0.8], height: 0.012, tau: 0.05, g: 0.55, soft: 0.04 },
  },
  Jupiter: {
    style: BANDS, a: [0.6, 0.44, 0.33], b: [0.95, 0.9, 0.82], band: 22, spot: true,
    air: { colour: [0.95, 0.88, 0.78], height: 0.014, tau: 0.08, g: 0.3, soft: 0.08 },
  },
  Saturn: {
    style: BANDS, a: [0.78, 0.66, 0.46], b: [0.94, 0.87, 0.7], band: 16,
    air: { colour: [0.94, 0.87, 0.7], height: 0.016, tau: 0.08, g: 0.3, soft: 0.08 },
  },
  Uranus: {
    style: ICE, a: [0.55, 0.8, 0.84], b: [0.68, 0.9, 0.92], clouds: 0.2,
    air: { colour: [0.68, 0.9, 0.92], height: 0.018, tau: 0.1, g: 0.2, soft: 0.08 },
  },
  Neptune: {
    style: ICE, a: [0.2, 0.35, 0.8], b: [0.36, 0.52, 0.94], clouds: 0.75,
    air: { colour: [0.42, 0.58, 1.0], height: 0.018, tau: 0.1, g: 0.2, soft: 0.08 },
  },
  // Ceres is evenly dark and crowded with craters (Dawn, 2015-18), with
  // bright salt in Occator crater (faculae).
  Ceres: { style: ROCK, a: [0.3, 0.3, 0.29], b: [0.37, 0.365, 0.36], craters: 1, faculae: true },
  Pluto: {
    style: ROCK, a: [0.42, 0.24, 0.16], b: [0.9, 0.84, 0.74], craters: 0.25,
    air: { colour: [0.45, 0.62, 1.0], height: 0.03, tau: 0.07, g: 0.65, soft: 0.02 },
  },
  Haumea: { style: ROCK, a: [0.74, 0.75, 0.78], b: [0.93, 0.94, 0.96], craters: 0.25 },
  Makemake: { style: ROCK, a: [0.66, 0.5, 0.4], b: [0.9, 0.8, 0.7], craters: 0.25 },
  Eris: { style: ROCK, a: [0.84, 0.84, 0.85], b: [0.97, 0.97, 0.97], craters: 0.25 },
};
const MOON_COLOURS = {
  Phobos: [0.36, 0.33, 0.3], Deimos: [0.48, 0.44, 0.4], Titan: [0.86, 0.62, 0.32], Triton: [0.86, 0.8, 0.78],
  Io: [0.9, 0.8, 0.42], Europa: [0.86, 0.8, 0.7], Ganymede: [0.6, 0.56, 0.5], Callisto: [0.42, 0.38, 0.33],
  Ariel: [0.72, 0.71, 0.7], Umbriel: [0.42, 0.41, 0.4], Titania: [0.62, 0.6, 0.58], Oberon: [0.56, 0.52, 0.5],
  Charon: [0.62, 0.6, 0.58], Moon: [0.5, 0.5, 0.5],
};
// Small moons are cratered too, lightly, except the young surfaces: Io's
// volcanoes, Europa's ice, Titan under its haze, and Triton.
const MOON_CRATERS = { Io: 0, Europa: 0.08, Titan: 0, Triton: 0.1 };

const noise = /* glsl */ `
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
    return v;
  }
  // Fine detail that keeps coming as the view closes in: octaves from
  // frequency f up, each fading out before it is smaller than a few pixels
  // (px: how far p moves across one pixel), so it never shimmers. About -0.5
  // to 0.5.
  float detail(vec3 p, float f, float px) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 6; i++) {
      float fade = 1.0 - smoothstep(0.12, 0.3, f * px);
      if (fade <= 0.0) break;
      v += a * fade * (noise(p * f) - 0.5);
      f *= 2.07;
      a *= 0.6;
    }
    return v * 1.6;
  }
`;

// Craters: bowls with raised rims. Their centres sit on grids of cells at
// five sizes; each size has about four times as many as the one twice as
// big, near the counts on real old ground. Most are old and worn shallow; a
// few are fresh, deep and bright. Each crater adds its slope to g, which tilts
// the normal so the Sun shades it; light to bright where it is fresh; and the
// shadow its rim casts when the Sun is low. Lengths are in cells, except that
// p is the unit normal; sunT is the Sun's way along the ground and tanE how
// high it stands.
const craterGlsl = /* glsl */ `
  const float DEPTH = 0.35; // the steepness of the walls
  void crater(vec3 d, float r, float fade, float fresh, vec3 p, vec3 sunT, float tanE,
              inout vec3 g, inout float bright, inout float shade) {
    float dist = length(d);
    float t = dist / r;
    if (t > 1.7) return;
    float depth = DEPTH * mix(0.15, 1.0, fresh);
    // The bowl is t² − 1, flat below three quarters of its depth; the rim a
    // ridge a quarter as high, centred on the edge.
    float rim = exp(-pow((t - 1.0) / 0.25, 2.0));
    float slope = (t > 0.5 && t < 1.0 ? 2.0 * t : 0.0) - 8.0 * rim * (t - 1.0);
    g += fade * depth * slope * d / max(dist, 1e-5);
    bright += fade * fresh * 0.35 * exp(-pow((t - 1.05) / 0.45, 2.0));
    if (t < 1.0 && tanE > 0.0) {
      vec3 flat_ = d - p * dot(d, p);
      float b = dot(flat_, sunT);
      float run = -b + sqrt(max(b * b - dot(flat_, flat_) + r * r, 0.0)); // to the rim, toward the Sun
      float below = depth * r * (1.25 - max(t * t, 0.25));                // under the top of the rim
      shade *= 1.0 - fade * smoothstep(-0.05, 0.05, (below - run * tanE) / r);
    }
  }

  void craters(vec3 p, float px, float density, float seed, int sizes, vec3 sunT, float tanE,
               inout vec3 g, inout float bright, inout float shade) {
    float s = 2.5;
    for (int o = 0; o < 5; o++) {
      // Stop once even the biggest at this size would be under a pixel or two.
      if (o >= sizes || 0.33 / s < 1.5 * px) break;
      float k = seed + float(o) * 17.31;
      vec3 x = p * s;
      vec3 base = floor(x - 0.5); // the eight cells nearest
      for (int c = 0; c < 8; c++) {
        vec3 cell = base + vec3(float(c & 1), float((c >> 1) & 1), float((c >> 2) & 1));
        if (hash(cell + k) > density) continue;
        vec3 q = cell + 0.25 + 0.5 * vec3(hash(cell + k + 1.7), hash(cell + k + 2.9), hash(cell + k + 4.3));
        // Moved onto the surface. The further it moves, the smaller it must
        // be, so that it stays inside the eight cells looked at.
        float lq = length(q);
        float h = abs(lq - s);
        if (h > 0.5) continue;
        q *= s / lq;
        float size = hash(cell + k + 6.1);
        float r = min(mix(0.1, 0.33, size * size), (0.72 - h) / 1.7);
        float fade = smoothstep(1.5, 4.0, r / s / px);
        float age = hash(cell + k + 8.3);
        crater(x - q, r, fade, age * age * age, p, sunT, tanE, g, bright, shade);
      }
      s *= 2.0;
    }
  }

  // Rays: bright streaks thrown out by a few young craters, as from Tycho
  // and Copernicus on the Moon.
  void rays(vec3 p, float px, float count, float seed, vec3 sunT, float tanE,
            inout vec3 g, inout float bright, inout float shade) {
    for (int i = 0; i < 3; i++) {
      if (float(i) >= count) break;
      float f = seed + float(i) * 13.7 + 5.0;
      vec3 c = normalize(vec3(hash(vec3(f, 1.0, 2.0)), hash(vec3(f, 3.0, 5.0)), hash(vec3(f, 7.0, 11.0))) * 2.0 - 1.0);
      float a = acos(clamp(dot(p, c), -1.0, 1.0)); // the angle from the crater
      if (a > 1.3) continue;
      vec3 u = normalize(cross(c, abs(c.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
      vec2 way = normalize(vec2(dot(p, u), dot(p, cross(c, u))) + 1e-6);
      float streak = smoothstep(0.4, 0.8, noise(vec3(way * 7.0, f))) * (0.35 + 0.65 * noise(vec3(way * 29.0, f + 3.0)));
      float reach = 0.3 + 0.7 * noise(vec3(way * 3.0, f + 9.0));
      float ray = streak * (1.0 - smoothstep(0.0, reach, a)) * smoothstep(0.035, 0.07, a);
      bright += 0.9 * ray * (0.6 + 0.4 * noise(p * 40.0)) + 0.6 * exp(-pow(a / 0.12, 2.0));
      float r = 0.03 + 0.012 * hash(vec3(f));
      crater(p - c, r, smoothstep(1.5, 4.0, r / px), 1.0, p, sunT, tanE, g, bright, shade);
    }
  }
`;

// Saturn's rings by distance from the centre, in equator radii: the faint C
// ring, the bright B ring, the Cassini division, the A ring with the Encke gap.
const rings = /* glsl */ `
  float ringDensity(float r) {
    float d = 0.12 * step(1.239, r) * step(r, 1.527);
    d += mix(0.55, 0.95, smoothstep(1.527, 1.75, r)) * step(1.527, r) * step(r, 1.951);
    d += 0.04 * step(1.951, r) * step(r, 2.027);
    d += 0.6 * step(2.027, r) * step(r, 2.269) * (1.0 - step(2.2135, r) * step(r, 2.2195));
    return d * (0.86 + 0.14 * sin(r * 61.0) * sin(r * 23.0));
  }
`;

// The Sun's drawn surface, where the photograph does not reach. Sizes are
// in radians on the Sun (1 is its radius, 696,000 km), as is px.
const sunGlsl = /* glsl */ `
  float wrapAngle(float a) { return a - 6.2831853 * floor((a + 3.1415927) / 6.2831853); }

  // One sunspot, q from its centre (x west, y north), r its outer radius: a
  // dark core (the umbra, about 10% of the quiet Sun's light, as in the
  // photograph) inside a paler fringe (the penumbra, about 75%) of thin
  // streaks pointing outward. The smallest, pores, are core alone. Returns
  // the light left.
  float sunspot(vec2 q, float r, float seed, float px) {
    float d = length(q);
    if (d > 1.5 * r + px) return 1.0;
    vec2 dir = q / max(d, 1e-7);
    float pore = step(r, 0.0024);
    float outer = r * (1.0 + 0.3 * (noise(vec3(dir * 1.6, seed)) - 0.5));
    float inner = mix(r * (0.42 + 0.16 * (noise(vec3(dir * 2.2, seed + 4.0)) - 0.5)), outer, pore);
    float soft = max(px, 0.05 * r);
    float spot = 1.0 - smoothstep(outer - soft, outer + soft, d);
    float core = 1.0 - smoothstep(inner - soft, inner + soft, d);
    // Streaks about 0.0011 apart with finer ones among them, each smoothed
    // to its average before it is too fine to draw; a little darker inside.
    float coarse = noise(vec3(dir * (r / 0.0011), d / r * 1.2 + seed)) - 0.5;
    float fine = noise(vec3(dir * (r / 0.0005), d / r * 2.0 + seed + 9.0)) - 0.5;
    float fringe = 0.8 + 0.5 * coarse * smoothstep(2.0, 4.0, 0.0011 / px) + 0.3 * fine * smoothstep(2.0, 4.0, 0.0005 / px);
    fringe *= mix(0.88, 1.0, smoothstep(inner, outer, d));
    return mix(1.0, mix(fringe, 0.1, core), spot);
  }

  // Sunspot groups in belts 4 to 24 degrees either side of the equator, as
  // late in a cycle, each in its own cell 15 degrees of longitude by 10 of
  // latitude, and few: a leading spot toward the way the Sun turns, a
  // little nearer the equator (Joy's law), often a following one, and small
  // spots and pores between. Most groups are small. Returns the light left
  // and the faculae: bright patches round each group, which show toward the
  // edge.
  vec2 sunspots(vec3 p, float px) {
    float lat = asin(clamp(p.y, -1.0, 1.0));
    float band = floor((abs(lat) - 0.0698) / 0.17453);
    if (band < 0.0 || band > 1.0) return vec2(1.0, 0.0);
    float north = lat < 0.0 ? -1.0 : 1.0;
    float lon = atan(p.z, p.x);
    const float W = 0.2617994;
    float i0 = floor((lon + 3.1415927) / W);
    float light = 1.0;
    float fac = 0.0;
    // A group reaches at most 10 degrees from its cell's middle, so its own
    // cell and the two beside it are all that need looking at.
    for (int k = -1; k <= 1; k++) {
      float i = mod(i0 + float(k), 24.0);
      vec3 cell = vec3(i, band, north);
      if (hash(cell + 0.5) > 0.09) continue;
      float size = hash(cell + 3.7);
      size *= size * size;
      float lon0 = -3.1415927 + (i + 0.5 + 0.4 * (hash(cell + 5.1) - 0.5)) * W;
      float lat0 = north * (0.0698 + (band + 0.5) * 0.17453 + 0.05 * (hash(cell + 7.3) - 0.5));
      vec2 q = vec2(wrapAngle(lon - lon0) * cos(lat0), lat - lat0);
      float span = mix(0.02, 0.13, size);
      if (abs(q.x) > 0.5 * span + 0.06 || abs(q.y) > 0.062) continue;
      float seed = i * 7.0 + band * 3.0 + north;
      float big = mix(0.0025, 0.016, size) * mix(0.75, 1.15, hash(cell + 9.2));
      light = min(light, sunspot(q - vec2(0.5 * span, -north * 0.1 * span), big, seed, px));
      if (hash(cell + 11.4) > 0.35) {
        float r = big * mix(0.35, 0.8, hash(cell + 13.6));
        light = min(light, sunspot(q - vec2(-0.45 * span, north * 0.08 * span), r, seed + 20.0, px));
      }
      float small = 1.0 + 5.0 * size + 2.0 * hash(cell + 15.0);
      for (int j = 0; j < 8; j++) {
        float fj = float(j);
        if (fj >= small) break;
        vec3 c = cell + fj * 3.1 + 17.0;
        vec2 at = vec2(hash(c) - 0.5, 0.35 * (hash(c + 1.3) - 0.5)) * span;
        float h = hash(c + 2.7);
        light = min(light, sunspot(q - at, mix(0.0007, 0.0024, h * h), seed + 40.0 + fj, px));
      }
      vec2 e = q / vec2(0.6 * span + 0.02, 0.025);
      float mottle = smoothstep(0.45, 0.65, noise(p * 260.0 + cell));
      fac = max(fac, exp(-dot(e, e)) * mix(0.4, mottle, smoothstep(2.0, 4.0, 0.0038 / px)));
    }
    return vec2(light, fac * smoothstep(0.7, 1.0, light));
  }

  // Granules: the tops of rising cells of hot gas, about 1,300 km across,
  // bright in the middle with dark lanes between, about 10% either way and
  // fainter toward the edge. Drawn only once they span a few pixels;
  // farther out the surface is smooth, as in the photograph.
  float granules(vec3 p, float px, float m) {
    const float K = 530.0;
    float fade = 1.0 - smoothstep(0.15, 0.3, K * px);
    if (fade <= 0.0) return 0.0;
    vec3 x = p * K;
    // Bent, so the cells come out rounded rather than as straight-sided tiles.
    x += 0.45 * (vec3(noise(x * 0.4), noise(x * 0.4 + 19.1), noise(x * 0.4 + 41.7)) - 0.5);
    vec3 i = floor(x);
    vec3 f = x - i;
    float d1 = 9.0;
    float d2 = 9.0;
    float tone = 0.0;
    for (int a = -1; a <= 1; a++) {
      for (int b = -1; b <= 1; b++) {
        for (int c = -1; c <= 1; c++) {
          vec3 g = vec3(float(a), float(b), float(c));
          vec3 o = vec3(hash(i + g), hash(i + g + 17.3), hash(i + g + 31.9));
          vec3 r = g + o - f;
          float d = dot(r, r);
          if (d < d1) { d2 = d1; d1 = d; tone = o.x; } else if (d < d2) { d2 = d; }
        }
      }
    }
    d1 = sqrt(d1);
    d2 = sqrt(d2);
    // d2 - d1 is 0 on a lane and about 0.5 in a granule's middle: each
    // granule brightens from its edge to its middle, and the lanes, at least
    // a pixel wide, are darker in some places than others.
    float edge = d2 - d1;
    float rise = smoothstep(0.0, 0.4 + K * px, edge);
    float depth = 0.7 + 0.6 * noise(x * 1.7 + 5.0);
    float v = 0.13 * (rise - 0.65) * mix(depth, 1.0, rise) + 0.04 * (tone - 0.5);
    return v * fade * (0.4 + 0.6 * m);
  }
`;

const bodyVertex = /* glsl */ `
  uniform vec3 uInvScale2;
  varying vec3 vLocal;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vLocal = position;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPosW = w.xyz;
    vNormalW = normalize(mat3(modelMatrix) * (normal * uInvScale2));
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const bodyFragment = /* glsl */ `
  uniform vec3 uSun;       // toward the Sun, scene axes
  uniform vec3 uSunLocal;  // the same in the body's own axes
  uniform mat3 uTurn;      // the body's own axes to the scene's
  uniform vec3 uInvScale2;
  uniform vec3 uA;
  uniform vec3 uB;
  uniform float uBand;
  uniform float uClouds;
  uniform float uPolar;    // pole radius over equator radius
  uniform float uRinged;
  uniform float uCraters;
  uniform float uRays;
  uniform float uSmooth;
  uniform float uSeed;
  uniform float uSoft;     // how far the air carries light past the terminator
#if STYLE == ${STAR}
  // The Sun's photograph (sun-photo.js): on or not, where it lies (the way
  // it faces, its right and up, in the Sun's own axes), the disc's radius
  // over its width.
  uniform sampler2D tPhoto;
  uniform float uPhoto;
  uniform vec3 uPhotoE;
  uniform vec3 uPhotoR;
  uniform vec3 uPhotoU;
  uniform float uPhotoRadius;
#endif
  varying vec3 vLocal;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  ${noise}
  ${rings}
  ${craterGlsl}
  ${toLinear}
  ${finish}
#if STYLE == ${STAR}
  ${sunGlsl}
#endif

  void main() {
    vec3 p = normalize(vLocal);
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vPosW);
    float mu = max(dot(n, v), 0.0);
    float lat = asin(clamp(p.y, -1.0, 1.0));
    float px = length(fwidth(p));
    float mare = 0.0;
    vec3 col;

  #if STYLE == ${STAR}
    // The edge is seen through higher, cooler gas, so it is dimmer and
    // redder, blue fading most (limb darkening, by the linear law).
    float m = max(mu, 0.0);
    col = vec3(1.0, 0.95, 0.9) * (1.0 - vec3(0.45, 0.6, 0.78) * (1.0 - m));
    // The photograph covers the side that faced SDO, fading out where it
    // was seen too slantwise to show much; the rest is drawn.
    // (Read everywhere, not only where it shows: a picture read in a branch
    // that neighbouring pixels skip has no sure way to pick its sharpness.)
    float shown = uPhoto * smoothstep(0.1, 0.25, dot(p, uPhotoE));
    vec2 at = 0.5 + uPhotoRadius * vec2(dot(p, uPhotoR), dot(p, uPhotoU));
    float shot = texture2D(tPhoto, at).r * ${(255 / QUIET).toFixed(4)};
    col *= mix(1.0, shot, shown);
    // Off the photograph: sunspot groups and the faculae round them.
    vec2 s = vec2(1.0, 0.0);
    if (shown < 1.0) {
      s = sunspots(p, px);
      col *= mix(1.0, s.x, 1.0 - shown);
      col += vec3(1.0, 0.9, 0.75) * 0.25 * s.y * (1.0 - m) * (1.0 - m) * (1.0 - shown);
    }
    // Granules everywhere once they are big enough to see (the photograph
    // is too coarse to show them), but not in a spot, where they stop.
    col *= 1.0 + granules(p, px, m) * smoothstep(0.7, 1.0, mix(s.x, shot, shown));
    // Its colours were set by eye as a screen's, so they are kept as they are.
    gl_FragColor = vec4(finish(toLinear(col)), 1.0);
    return;
  #endif

  #if STYLE == ${ROCK}
    mare = smoothstep(0.47, 0.58, fbm(p * 1.8 + 3.0));
    col = mix(uB, uA, mare) * (0.72 + 0.5 * fbm(p * 14.0)) + 0.1 * smoothstep(0.62, 0.74, fbm(p * 7.0 + 31.0));
    col *= 1.0 + 0.22 * detail(p + 7.0, 60.0, px);
  #elif STYLE == ${CLOUD}
    col = mix(uA, uB, fbm(vec3(p.x * 2.0, p.y * 6.0, p.z * 2.0) + fbm(p * 3.0)));
  #elif STYLE == ${MARS}
    float dark = smoothstep(0.45, 0.62, fbm(p * 2.4 + 5.0) + 0.06 * detail(p, 24.0, px));
    col = mix(uB, uA, dark) * (0.84 + 0.32 * fbm(p * 12.0)) * (1.0 + 0.2 * detail(p + 3.0, 40.0, px));
    col = mix(col, vec3(0.93, 0.92, 0.9), smoothstep(0.9, 0.94, abs(p.y) + 0.05 * (fbm(p * 9.0) - 0.5)));
  #elif STYLE == ${BANDS}
    // The bands' edges stirred into eddies, and fine streaks along them.
    vec3 stretched = vec3(p.x * 4.0, p.y * 40.0, p.z * 4.0);
    float eddies = detail(stretched * 0.5 + 2.0, 1.0, length(fwidth(stretched)) * 0.5);
    float b = sin(lat * uBand + (fbm(p * 3.0 + 9.0) - 0.5) * 2.5 + 0.9 * eddies);
    float fine = fbm(stretched) + 0.35 * detail(stretched, 4.0, length(fwidth(stretched)));
    col = mix(uA, uB, clamp(0.5 + 0.42 * b + 0.3 * (fine - 0.5), 0.0, 1.0));
    #ifdef SPOT
      // A great red oval near 22° south.
      const float sLat = -0.384;
      const float sLon = 1.0;
      vec3 c = vec3(cos(sLat) * cos(sLon), sin(sLat), -cos(sLat) * sin(sLon));
      vec3 east = vec3(-sin(sLon), 0.0, -cos(sLon));
      vec3 north = vec3(-sin(sLat) * cos(sLon), cos(sLat), sin(sLat) * sin(sLon));
      vec3 q = p - c;
      float e = pow(dot(q, east) / 0.11, 2.0) + pow(dot(q, north) / 0.07, 2.0);
      col = mix(col, vec3(0.76, 0.42, 0.3), 0.85 * (1.0 - smoothstep(0.55, 1.0, e)) * step(0.0, dot(p, c)));
    #endif
  #elif STYLE == ${ICE}
    col = mix(uA, uB, 0.5 + 0.2 * sin(lat * 9.0 + (fbm(p * 2.5) - 0.5) * 1.5));
    col = mix(col, vec3(0.95), uClouds * smoothstep(0.66, 0.74, fbm(vec3(p.x * 3.0, p.y * 18.0, p.z * 3.0) + 4.0)));
  #endif

  #ifdef CRATERS
    // Craters, in the round body's own axes (p), then tilted into the scene
    // the way the body's normals are. The Sun is taken into the same axes,
    // so the terminator stays where the real shape puts it.
    vec3 invS = sqrt(uInvScale2);
    vec3 sunP = normalize(uSunLocal * invS);
    float e = dot(p, sunP);
    vec3 sunT = sunP - p * e;
    float tanE = e / max(length(sunT), 1e-4);
    sunT /= max(length(sunT), 1e-4);
    vec3 g = vec3(0.0);
    float bright = 0.0;
    float shade = 1.0;
    craters(p, px, uCraters * (1.0 - uSmooth * mare), uSeed, 5, sunT, tanE, g, bright, shade);
    rays(p, px, uRays, uSeed, sunT, tanE, g, bright, shade);
    col = mix(col, max(col, uB) * 1.4, clamp(bright, 0.0, 1.0)); // fresh ground is bright
    // Past the terminator the ground is in the night, whatever way a wall
    // faces; only rims right at the edge still catch the Sun.
    shade *= smoothstep(-0.03 - uSoft, 0.01, e);
    n = normalize(uTurn * (normalize(p - (g - p * dot(g, p))) * invS));
  #endif

  #ifdef FACULAE
    // Ceres's bright spots: salt left on the floor of Occator crater (20° N,
    // 239° E) as brine seeped up and dried, the brightest ground on Ceres.
    const float oLat = 0.3459;
    const float oLon = 4.177;
    vec3 oc = vec3(cos(oLat) * cos(oLon), sin(oLat), -cos(oLat) * sin(oLon));
    vec3 oEast = normalize(cross(vec3(0.0, 1.0, 0.0), oc));
    float salt = 1.0 - smoothstep(0.006, 0.016, distance(p, oc));
    salt = max(salt, 0.7 * (1.0 - smoothstep(0.003, 0.009, distance(p, normalize(oc + oEast * 0.03 + vec3(0.0, 0.012, 0.0))))));
    col = mix(col, vec3(0.92, 0.92, 0.9), salt);
  #endif

    float mu0 = dot(n, uSun);
    // Air carries a little light past the terminator; without it the edge is sharp.
    float m0 = clamp((mu0 + uSoft) / (1.0 + uSoft), 0.0, 1.0);
  #if STYLE == ${ROCK}
    // Dusty ground (Lommel-Seeliger), as for the Moon in the sky.
    float light = clamp(1.6 * m0 / (m0 + mu + 0.001), 0.0, 1.0);
  #else
    float light = pow(m0, 0.8) * (0.62 + 0.38 * mu);
  #endif
  #ifdef CRATERS
    light *= shade;
  #endif

    // The rings' shadow on the planet: where the line to the Sun crosses them.
    if (uRinged > 0.5 && abs(uSunLocal.y) > 0.0001) {
      vec3 P = vec3(p.x, p.y * uPolar, p.z);
      float t = -P.y / uSunLocal.y;
      if (t > 0.0) light *= 1.0 - 0.8 * ringDensity(length((P + t * uSunLocal).xz));
    }
    gl_FragColor = vec4(finish(toLinear(col) * (light + 0.002)), 1.0);
  }
`;

const ringVertex = /* glsl */ `
  varying vec3 vH;
  varying vec3 vPosW;
  void main() {
    vH = vec3(position.x, 0.0, -position.y); // the ring's plane is the body's equator
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPosW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const ringFragment = /* glsl */ `
  uniform vec3 uSun;
  uniform vec3 uSunLocal;
  uniform vec3 uPole;     // the ring plane's normal, scene axes
  uniform float uPolar;
  varying vec3 vH;
  varying vec3 vPosW;
  ${rings}
  ${toLinear}
  ${finish}

  void main() {
    float r = length(vH.xz);
    float d = ringDensity(r);
    if (d < 0.01) discard;
    vec3 colour = r < 1.527 ? vec3(0.55, 0.52, 0.48) : r < 1.951 ? vec3(0.86, 0.79, 0.66) : vec3(0.78, 0.73, 0.64);
    // The planet's shadow across the rings.
    vec3 q = vec3(vH.x, 0.0, vH.z);
    vec3 l = vec3(uSunLocal.x, uSunLocal.y / uPolar, uSunLocal.z);
    float b = dot(q, l);
    float disc = b * b - dot(l, l) * (dot(q, q) - 1.0);
    float shadow = disc > 0.0 && b < 0.0 ? 1.0 : 0.0;
    // Lit face, or the dark face with only sunlight that leaks through.
    float sunUp = dot(uPole, uSun);
    float camUp = dot(uPole, cameraPosition - vPosW);
    float lit = sunUp * camUp > 0.0 ? 0.55 + 0.45 * sqrt(abs(sunUp)) : 0.06 + 0.4 * (1.0 - d);
    gl_FragColor = vec4(finish(toLinear(colour) * lit * (1.0 - 0.92 * shadow)), d);
  }
`;

const glowVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// The Sun's glow, faked: soft light past its edge, rising from the edge
// rather than starting bright on it, so the disc keeps a clean, darkened rim.
const glowFragment = /* glsl */ `
  varying vec2 vUv;
  void main() {
    float r = length(vUv * 2.0 - 1.0) * 4.0; // 1 at the Sun's edge
    float glow = 0.32 * smoothstep(1.0, 1.1, r) * exp(-2.0 * (r - 1.0)) * (1.0 - smoothstep(3.0, 4.0, r));
    gl_FragColor = vec4(vec3(1.0, 0.75, 0.45) * glow, 1.0);
  }
`;

// The Sun's light for the glow (layer 1, see bloom.js): only a ring at its
// edge, so the glow spills outward and the drawn surface stays readable.
const glowSourceFragment = /* glsl */ `
  varying vec2 vUv;
  void main() {
    float r = length(vUv * 2.0 - 1.0) * 4.0;
    float ring = smoothstep(1.0, 1.03, r) * (1.0 - smoothstep(1.03, 1.12, r)); // just outside, so the edge itself stays dark
    gl_FragColor = vec4(vec3(1.0, 0.86, 0.66) * 0.15 * ring, 1.0);
  }
`;

// Small moons: plain colour, lightly cratered when they are big enough on
// screen. They are not turned, so their own axes are the scene's.
const moonFragment = /* glsl */ `
  uniform vec3 uSun;
  uniform vec3 uColour;
  uniform float uCraters;
  uniform float uSeed;
  uniform vec3 uPlanet;    // the planet's centre
  uniform float uSunSize;
  varying vec3 vLocal;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  ${noise}
  ${craterGlsl}
  ${toLinear}
  ${finish}
  void main() {
    vec3 n = normalize(vNormalW);
    vec3 col = uColour;
    float shade = 1.0;
    // An eclipse: the moon goes dark while the planet (taken as round) hides the Sun.
    vec3 c = uPlanet - vPosW;
    float t = dot(c, uSun);
    if (t > 0.0) shade *= smoothstep(1.0 - t * uSunSize, 1.0 + t * uSunSize, length(c - t * uSun));
    vec3 p = normalize(vLocal);
    float px = length(fwidth(p));
    if (uCraters > 0.0 && px < 0.05) {
      float e = dot(p, uSun);
      vec3 sunT = uSun - p * e;
      float tanE = e / max(length(sunT), 1e-4);
      sunT /= max(length(sunT), 1e-4);
      vec3 g = vec3(0.0);
      float bright = 0.0;
      craters(p, px, uCraters, uSeed, 3, sunT, tanE, g, bright, shade);
      col *= (0.82 + 0.36 * fbm(p * 3.0 + uSeed)) * (1.0 + 0.6 * bright);
      n = normalize(p - (g - p * dot(g, p)));
    }
    gl_FragColor = vec4(finish(toLinear(col) * (max(dot(n, uSun), 0.0) * shade + 0.002)), 1.0);
  }
`;

// The atmosphere: a shell a little bigger than the body, drawn over it and
// past its edge. Worked in the round body's own axes (where the body is the
// unit sphere) from where the camera's ray passes: air thins exponentially
// with height, so a ray that grazes the edge crosses far more of it than one
// that looks straight down, and the limb glows. The air is lit where the
// Sun is up below it, fading past the terminator; haze throws more light
// forward, so a body seen against the Sun gets a bright ring.
const airVertex = /* glsl */ `
  uniform float uTop;
  varying vec3 vP;
  void main() {
    vP = position * uTop;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const airFragment = /* glsl */ `
  uniform vec3 uCamP;     // the camera, in the body's own round axes
  uniform vec3 uSunP;     // toward the Sun, the same
  uniform vec3 uColour;
  uniform float uH;       // how fast it thins: height over the radius
  uniform float uTau;     // how much it scatters straight up
  uniform float uG;       // how much it throws forward
  uniform float uSoft;
  varying vec3 vP;
  ${toLinear}
  ${finish}

  void main() {
    vec3 d = normalize(vP - uCamP);
    float along = -dot(uCamP, d);
    vec3 nearest = uCamP + d * along; // where the ray passes the centre closest
    float b = length(nearest);
    float column;                      // air on the ray, in columns straight up
    vec3 at;                           // where that air mostly is
    if (b < 1.0 && along > 0.0) {      // the ray reaches the ground
      at = uCamP + d * (along - sqrt(1.0 - b * b));
      column = min(1.0 / max(dot(at, -d), 1e-3), sqrt(1.5708 / uH));
    } else {
      at = nearest / b;
      column = exp(-(b - 1.0) / uH) * sqrt(6.2832 * b / uH);
    }
    float sunUp = dot(at, uSunP);
    float lit = smoothstep(-uSoft - 0.1, uSoft + 0.1, sunUp);
    float c = dot(d, uSunP);
    float phase = (1.0 - uG * uG) / pow(1.0 + uG * uG - 2.0 * uG * c, 1.5);
    // Added over the ground already on screen, where a screen's colour is the
    // nearer guess at what adding light does; as light, it hazed the disc.
    gl_FragColor = vec4(finish(toLinear(uColour * (1.0 - exp(-uTau * column)) * lit * min(phase, 6.0) * 0.6)), 1.0);
  }
`;

// ── Photographed surfaces ──
// The maps hold the colours a screen shows; light is worked out on the true
// amounts and turned back at the end (finish.js), which keeps the edge of
// night as sharp as it is in a photograph.

const mapVertex = /* glsl */ `
  uniform vec3 uInvScale2;
  varying vec2 vUv;
  varying vec3 vLocal;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vUv = uv;
    vLocal = position;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPosW = w.xyz;
    vNormalW = normalize(mat3(modelMatrix) * (normal * uInvScale2));
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const mapFragment = /* glsl */ `
  uniform sampler2D tMap;
  uniform float uShift;    // how far round the map starts: half way when longitude 180 is at its middle
  uniform vec3 uSun;
  uniform vec3 uSunLocal;
  uniform mat3 uTurn;
  uniform vec3 uInvScale2;
  uniform float uPolar;
  uniform float uSoft;
  uniform float uK;
  uniform float uSunSize;  // the Sun's radius as an angle from here, in radians
  uniform vec4 uMoons[4];  // each moon's centre and its radius; radius 0 for none
  #ifdef LUMA
    uniform sampler2D tLuma;
    uniform float uLuma;     // 1 once the brightness map has come, 0 before
  #endif
  #ifdef RELIEF
    uniform sampler2D tTiltEast;
    uniform sampler2D tTiltNorth;
  #endif
  #ifdef HORIZON
    uniform sampler2D tSkyEast;
    uniform sampler2D tSkyNorth;
    uniform sampler2D tSkyWest;
    uniform sampler2D tSkySouth;
  #endif
  #ifdef SURGE
    uniform vec3 uSurge;     // Hapke's B0 and h, and what the surge is divided by (set in update())
  #endif
  #ifdef SHINE
    uniform vec3 uEarth;     // the way to Earth
    uniform float uShine;    // the light Earth sends, as a share of the Sun's
  #endif
  #ifdef RINGED
    uniform sampler2D tRings;
    uniform vec2 uSpan;    // the ring map's inner edge and its width, in equator radii
  #endif
  varying vec2 vUv;
  varying vec3 vLocal;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  ${toLinear}
  ${finish}

  #ifdef SURGE
    // The opposition surge (Hapke): with the lamp behind you, the shadows
    // between the grains hide behind the grains, and dusty ground brightens
    // sharply. c: the cosine of the angle between the lamp and the eye, seen
    // from the ground.
    float surge(float c) {
      float t = sqrt(max(1.0 - c, 0.0) / max(1.0 + c, 1e-4)); // the tangent of half the angle
      return (1.0 + uSurge.x / (1.0 + t / uSurge.y)) / uSurge.z;
    }
  #endif

  void main() {
    vec3 p = normalize(vLocal);
    vec3 level = normalize(vNormalW);
    vec3 n = level;
    vec3 v = normalize(cameraPosition - vPosW);
    vec2 uv = vec2(vUv.x + uShift, vUv.y);
    vec3 ground = texture2D(tMap, uv).rgb;
  #ifdef LUMA
    // The light and dark from the sharper brightness map, the colour from
    // the map: the map's colour times how much brighter or darker the
    // brightness map is than the map here.
    float y = toLinear(vec3(texture2D(tLuma, uv).r)).r;
    ground *= mix(1.0, clamp(y / max(dot(ground, vec3(0.2126, 0.7152, 0.0722)), 1e-4), 0.0, 4.0), uLuma);
  #endif
    float sharp = 0.0; // how far NASA's tiles have taken over from the map
  #ifdef TILES
    ground *= tileDetail(p, sharp); // body-tiles.js
  #endif
    vec3 east = normalize(vec3(p.z, 0.0, -p.x) + 1e-6);
    vec3 north = cross(p, east);

  #ifdef RELIEF
    // Real mountains and crater walls: the ground's slope to the east and
    // the north tilts the normal, so the low Sun shades them. Each slope is
    // stored as its signed square root (scripts/textures.py). Where the
    // tiles show, their photographed shadows stand in (open decision 7).
    vec2 e = vec2(texture2D(tTiltEast, uv).r, texture2D(tTiltNorth, uv).r) * (255.0 / 127.0) - 128.0 / 127.0;
    vec2 slope = e * abs(e) * float(RELIEF) * (1.0 - sharp);
    n = normalize(uTurn * (normalize(p - slope.x * east - slope.y * north) * sqrt(uInvScale2)));
  #endif

    float mu = max(dot(n, v), 0.0);
    // Air carries a little light past the terminator; without it the edge is sharp.
    float m0 = clamp((dot(n, uSun) + uSoft) / (1.0 + uSoft), 0.0, 1.0);
  #ifdef DUSTY
    // Bare dusty ground (Lommel-Seeliger): no dimmer at the edge than in the middle.
    float light = min(2.0 * m0 / (m0 + mu + 0.001), 1.15);
  #else
    // Cloud tops and hazy air (Minnaert): dimmer toward the edge.
    float light = pow(m0, uK) * pow(max(mu, 0.05), uK - 1.0);
  #endif
  #ifdef SURGE
    light *= surge(dot(v, uSun));
  #endif
  #ifdef RELIEF
    light *= smoothstep(-0.03 - uSoft, 0.01, dot(level, uSun)); // night, whatever way a slope faces
  #endif
  #ifdef HORIZON
    // Cast shadows: the Sun is hidden while it is lower than the skyline
    // in its own direction (the skylines toward the east, north, west and
    // south, blended by its bearing). The Sun's width softens the edge, so
    // a shadow's tip creeps as the Sun climbs. Like the relief, it gives
    // way to the tiles' photographed shadows.
    vec3 s = normalize(uSunLocal);
    vec4 w = vec4(max(dot(s, east), 0.0), max(dot(s, north), 0.0), max(-dot(s, east), 0.0), max(-dot(s, north), 0.0));
    w *= w;
    vec4 k = vec4(texture2D(tSkyEast, uv).r, texture2D(tSkyNorth, uv).r, texture2D(tSkyWest, uv).r, texture2D(tSkySouth, uv).r);
    float skyline = radians(dot(k * k * 48.0 - 4.0, w) / max(w.x + w.y + w.z + w.w, 1e-6));
    float sunUp = asin(clamp(dot(s, p), -1.0, 1.0));
    light *= mix(smoothstep(skyline - uSunSize, skyline + uSunSize, sunUp), 1.0, sharp);
  #endif

  #ifdef RINGED
    // The rings' shadow on the planet: where the line to the Sun crosses them.
    vec3 P = vec3(p.x, p.y * uPolar, p.z);
    float t = -P.y / (abs(uSunLocal.y) < 1e-4 ? 1e-4 : uSunLocal.y);
    float x = (length((P + t * uSunLocal).xz) - uSpan.x) / uSpan.y;
    light *= 1.0 - 0.9 * texture2D(tRings, vec2(x, 0.5)).a * step(0.0, t) * step(0.0, x) * step(x, 1.0);
  #endif

    // The moons' shadows: where a moon stands between the ground and the
    // Sun. The Sun's width blurs the edge, and a moon that looks smaller
    // than the Sun from the ground only dims it.
    for (int i = 0; i < 4; i++) {
      float r = uMoons[i].w;
      vec3 c = uMoons[i].xyz - vPosW;
      float along = dot(c, uSun);
      if (r <= 0.0 || along <= 0.0) continue;
      float blur = max(along * uSunSize, 1e-5);
      float cover = min(1.0, (r * r) / (blur * blur));
      light *= 1.0 - cover * (1.0 - smoothstep(r - blur, r + blur, length(c - along * uSun)));
    }
  #ifdef SHINE
    // Earthshine: sunlight off Earth on the ground, the same law with Earth
    // as the lamp (and its own surge, which is why the night side seen
    // from Earth glows as it does).
    float e0 = max(dot(n, uEarth), 0.0);
    float glow = uShine * min(2.0 * e0 / (e0 + mu + 0.001), 1.15);
    #ifdef SURGE
      glow *= surge(dot(v, uEarth));
    #endif
    light += glow;
  #endif
    gl_FragColor = vec4(finish(ground * light), 1.0);
  }
`;

// Saturn's rings from their photographed row: the same light and shadow as
// the drawn ones.
const ringMapFragment = /* glsl */ `
  uniform sampler2D tRings;
  uniform vec2 uSpan;
  uniform vec3 uSun;
  uniform vec3 uSunLocal;
  uniform vec3 uPole;
  uniform float uPolar;
  varying vec3 vH;
  varying vec3 vPosW;
  ${finish}

  void main() {
    vec4 ring = texture2D(tRings, vec2((length(vH.xz) - uSpan.x) / uSpan.y, 0.5));
    float d = ring.a;
    if (d < 0.01) discard;
    vec3 q = vec3(vH.x, 0.0, vH.z);
    vec3 l = vec3(uSunLocal.x, uSunLocal.y / uPolar, uSunLocal.z);
    float b = dot(q, l);
    float disc = b * b - dot(l, l) * (dot(q, q) - 1.0);
    float shadow = disc > 0.0 && b < 0.0 ? 1.0 : 0.0;
    float sunUp = dot(uPole, uSun);
    float camUp = dot(uPole, cameraPosition - vPosW);
    float lit = sunUp * camUp > 0.0 ? 0.55 + 0.45 * sqrt(abs(sunUp)) : 0.06 + 0.4 * (1.0 - d);
    gl_FragColor = vec4(finish(ring.rgb * RING_GAIN * lit * (1.0 - 0.92 * shadow)), d);
  }
`;
// How much steeper than true the Moon's slopes are drawn.
const RELIEF_STEEP = 1;
// Earthshine. Earth's geometric albedo, as NASA's Earth Fact Sheet gives it
// (read from a table citing it, not from the sheet), and its mean radius in
// km. Its light on the Moon is that share of the Sun's times (radius /
// distance)² and its phase: about 1/8,400 of sunlight at full Earth, far too
// faint for a screen beside the sunlit ground, though the eye sees it plainly
// beside a crescent. It is drawn EARTHSHINE_GAIN times as bright, so a
// crescent's night side comes out about as faint as the sky's own Moon draws
// it (scene.js), so how bright it is is modelled; where it falls and how it
// waxes and wanes with Earth's phase are worked out.
const EARTH_ALBEDO = 0.434;
const EARTH_RADIUS_KM = 6371;
const EARTHSHINE_GAIN = 500;
// The opposition surge (MAPS.surge in bodies.js) at phase angle g: how much
// brighter the ground is than with no surge at all.
const surgeAt = ([b0, h], g) => 1 + b0 / (1 + Math.tan(g / 2) / h);
// The ring map is darker than the planet's; this evens them.
const RING_GAIN = 1;

export function createCloseup(renderer, labelLayer, reduceMotion) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.01, 1000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enabled = false;
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.5;
  controls.zoomSpeed = 1.2;
  controls.autoRotateSpeed = DRIFT_TURN;
  let drifting = false;
  let sunlit = false;
  let lastUpdate = 0;

  const sunW = new THREE.Vector3(1, 0, 0);
  const sunLocal = new THREE.Vector3();
  const turnBack = new THREE.Quaternion();
  const basis = new THREE.Matrix4();
  const v = new THREE.Vector3();

  let prepared = null; // the body built during the turn before a dive, not yet opened
  let body = null; // { name, R, mesh, uniforms, moons, extras, earth, clockMs, clockReal, speed, openDist, frame }
  let move = null; // the camera's flight in or out
  let phase = 'off';
  let fadeFrom = 1; // where the sky's fade stood when the flight out began

  const camP = new THREE.Vector3();
  const sunP = new THREE.Vector3();
  const turn = new THREE.Matrix3();
  const seedOf = (name) => Object.keys(BODIES).indexOf(name) * 7.3;

  // For shadows: the Sun's radius as an angle from the body, the body's
  // centre, and each moon's centre and true radius.
  const sunSize = { value: 0 };
  const planetAt = new THREE.Vector3();
  const shadowers = Array.from({ length: 4 }, () => new THREE.Vector4());
  const noMoons = Array.from({ length: 4 }, () => new THREE.Vector4());
  // Earthshine: the way to Earth, and how much light it sends.
  const earthW = new THREE.Vector3();
  const shine = { value: 0 };

  // Stand-ins, one pixel, for a body's finer maps until each comes: level
  // ground, and a skyline below any Sun that is up.
  const flat = (v) => {
    const t = new THREE.DataTexture(new Uint8Array([v]), 1, 1, THREE.RedFormat);
    t.needsUpdate = true;
    return t;
  };

  // Earth as it is drawn under the space station, without the tiles: the
  // maps are the page's one copy (earth.js), so they outlast a visit.
  const toEarth = new THREE.Matrix3(); // a direction in the scene to one fixed to the ground
  let earthSkin = null;
  function earthMaterial(defines) {
    if (!earthSkin) {
      const { maps, blank } = earthMaps(renderer);
      earthSkin = {
        ...maps,
        uCentre: { value: planetAt },
        uRadius: { value: 1 },
        uSun: { value: sunW },
        uToEarth: { value: toEarth },
        uUnder: { value: new THREE.Vector2() },
        tTileMask: { value: createTileMask(LEVELS.length) },
        tDayTiles: { value: LEVELS.map(() => blank) },
        tNightTiles: { value: LEVELS.map(() => blank) },
      };
    }
    return new THREE.ShaderMaterial({
      ...(defines ? { defines } : { transparent: true, premultipliedAlpha: true }),
      uniforms: earthSkin, vertexShader: earthVertex, fragmentShader: earthFragment, userData: { kept: true },
    });
  }

  // The photographs of a body and of its moons, fetched when it is first
  // wanted: { map, rings, Charon }, each a texture, or null if it would not
  // load. Whatever is missing stays drawn.
  let pending = null; // { name, promise }
  const load = (file, kind) => loadPicture(renderer, `${import.meta.env.BASE_URL}textures/${file}`, {
    colour: kind !== 'grey',
    alpha: kind === 'rings',
    setup(texture) {
      if (kind !== 'rings') texture.wrapS = THREE.RepeatWrapping;
      if (kind === 'grey') texture.format = THREE.RedFormat; // one byte a pixel
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    },
  });
  // The Sun's photograph (sun-photo.js): NASA's newest, 4096 wide (2048 on
  // phones), timed by when its file was made, some 25 minutes after the
  // picture (the Sun turns a quarter of a degree meanwhile); or the shipped
  // copy. { texture, ms }, or null.
  const photoSetup = (texture) => {
    texture.format = THREE.RedFormat; // green alone, one byte a pixel
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  };
  function sunPhoto() {
    const base = import.meta.env.BASE_URL;
    const shipped = () => loadPicture(renderer, `${base}textures/${SHIPPED.file}`, { colour: false, setup: photoSetup })
      .then((texture) => texture && { texture, ms: Date.parse(SHIPPED.time) });
    return loadPicture(renderer, `${base}sun/hmi-${PHONE ? 2048 : 4096}.jpg`, { colour: false, channel: 1, setup: photoSetup }).then((texture) => {
      const ms = texture && Date.parse(texture.userData.modified);
      if (ms) return { texture, ms };
      if (texture) texture.dispose();
      return shipped();
    });
  }

  function pictures(name) {
    if (pending && pending.name === name) return pending.promise;
    const spec = MAPS[name] || {};
    const files = [['map', spec.map], ['rings', spec.rings]];
    for (const m of MOONS[name] || []) files.push([m.name, MAPS[m.name] && MAPS[m.name].map]);
    const wanted = files.filter(([, file]) => file).map(([kind, file]) => load(file, kind).then((texture) => [kind, texture]));
    if (name === 'Sun') wanted.push(sunPhoto().then((photo) => ['photo', photo]));
    const promise = Promise.all(wanted).then(Object.fromEntries);
    pending = { name, promise };
    return promise;
  }

  // A body's finer maps (MAPS in bodies.js: luma, tilt, horizon), fetched
  // once its photograph is on, so it shows without waiting for them (the
  // Moon's come to some 20 MB). Each goes into the material as it comes, in
  // place of its stand-in: nothing is rebuilt or compiled. Phones go without
  // luma and take the tilt and horizon at half size (phone.js).
  function finer(made) {
    const spec = MAPS[made.name] || {};
    const files = [];
    if (spec.luma && !PHONE) files.push(['tLuma', spec.luma]);
    if (spec.tilt) files.push(['tTiltEast', phoneFile(`${spec.tilt}-east.webp`)], ['tTiltNorth', phoneFile(`${spec.tilt}-north.webp`)]);
    if (spec.horizon) for (const side of ['East', 'North', 'West', 'South']) files.push([`tSky${side}`, phoneFile(`${spec.horizon}-${side.toLowerCase()}.webp`)]);
    for (const [uniform, file] of files) {
      load(file, 'grey').then((texture) => {
        if (!texture) return;
        const u = made.mesh.material.uniforms;
        if (body !== made || !u[uniform]) return texture.dispose(); // left already
        u[uniform].value.dispose();
        u[uniform].value = texture;
        if (uniform === 'tLuma') u.uLuma.value = 1;
      });
    }
  }

  // k and j: the squash at the pole and along the equator. rings: the ring
  // map and its span, for the shadow they cast.
  // tiles: NASA's tiles over the map (body-tiles.js), or null.
  // finer: this is the body itself, its finer maps to come (finer()), not
  // one of its moons.
  function mapMaterial(spec, pics, { k = 1, j = 1, soft = 0, rings = null, span = null, moons = noMoons, tiles = null, finer = false } = {}) {
    const more = finer ? spec : {};
    const surge = more.surge;
    return new THREE.ShaderMaterial({
      defines: {
        ...(spec.k ? {} : { DUSTY: 1 }),
        ...(more.luma ? { LUMA: 1 } : {}),
        ...(more.tilt ? { RELIEF: RELIEF_STEEP } : {}),
        ...(more.horizon ? { HORIZON: 1 } : {}),
        ...(surge ? { SURGE: 1 } : {}),
        ...(more.shine ? { SHINE: 1 } : {}),
        ...(rings ? { RINGED: 1 } : {}),
        ...(tiles ? { TILES: 1 } : {}),
      },
      uniforms: {
        ...(tiles ? { tTiles: { value: tiles.set.textures }, tTileMask: { value: tiles.mask }, uUnder: { value: tiles.under } } : {}),
        ...(more.luma ? { tLuma: { value: flat(0) }, uLuma: { value: 0 } } : {}),
        ...(more.tilt ? { tTiltEast: { value: flat(128) }, tTiltNorth: { value: flat(128) } } : {}),
        ...(more.horizon ? { tSkyEast: { value: flat(0) }, tSkyNorth: { value: flat(0) }, tSkyWest: { value: flat(0) }, tSkySouth: { value: flat(0) } } : {}),
        ...(surge ? { uSurge: { value: new THREE.Vector3(surge[0], surge[1], surgeAt(surge, surge[2] * RAD)) } } : {}),
        ...(more.shine ? { uEarth: { value: earthW }, uShine: shine } : {}),
        tMap: { value: pics.map },
        uShift: { value: (spec.centre || 0) / 360 },
        tRings: { value: rings },
        uSpan: { value: span },
        uSun: { value: sunW },
        uSunLocal: { value: sunLocal },
        uTurn: { value: turn },
        uPolar: { value: k },
        uInvScale2: { value: new THREE.Vector3(1, 1 / (k * k), 1 / (j * j)) },
        uSoft: { value: soft },
        uK: { value: spec.k || 0 },
        uSunSize: sunSize,
        uMoons: { value: moons },
      },
      vertexShader: mapVertex,
      fragmentShader: tiles ? mapFragment.replace('void main() {', `${tiles.glsl}\n  void main() {`) : mapFragment,
    });
  }

  // NASA's tiles for a body that has them, once its map has loaded. They add
  // detail finer than its own maps (mapPx wide), and are fetched only where
  // the screen needs more than its maps and heights give (fromPx). Not on
  // phones (phone.js).
  function bodyTiles(name, map) {
    const t = BODY_TILES[name];
    if (!t || PHONE) return null;
    const spec = MAPS[name] || {};
    const mapPx = spec.px || map.image.width;
    const mask = createTileMask(t.levels.length, t.side);
    const set = createTiles(renderer, { levels: t.levels, url: tileUrl(t.layer), mask, channel: 0, grid: TREKS, side: t.side, grey: true });
    return { set, mask, under: new THREE.Vector2(), levels: t.levels, fromPx: Math.max(mapPx, spec.tiltPx || 0), glsl: bodyTilesGlsl(t, mapPx) };
  }

  // Swap the drawn surfaces for the photographs that loaded.
  function dress(made, pics) {
    const b = BODIES[made.name];
    const swap = (object, material) => {
      object.material.dispose();
      object.material = material;
    };
    const span = new THREE.Vector2(RING_SPAN_KM[0] / b.eq, (RING_SPAN_KM[1] - RING_SPAN_KM[0]) / b.eq);
    if (pics.photo) {
      // Into the Sun's own material: nothing is rebuilt or compiled.
      const u = made.mesh.material.uniforms;
      const { e, r, u: up, radius } = photoFrame(pics.photo.ms);
      u.tPhoto.value.dispose();
      u.tPhoto.value = pics.photo.texture;
      u.uPhotoE.value.set(...e);
      u.uPhotoR.value.set(...r);
      u.uPhotoU.value.set(...up);
      u.uPhotoRadius.value = radius;
      u.uPhoto.value = 1;
    }
    if (pics.map) {
      const air = LOOKS[made.name].air;
      made.tiles = bodyTiles(made.name, pics.map);
      swap(made.mesh, mapMaterial(MAPS[made.name], pics, {
        k: b.polar / b.eq, j: (b.eq2 || b.eq) / b.eq, soft: air ? air.soft : 0, rings: pics.rings, span, moons: shadowers, tiles: made.tiles, finer: true,
      }));
      finer(made);
    }
    if (pics.rings && made.ring) {
      const u = made.ring.material.uniforms;
      swap(made.ring, new THREE.ShaderMaterial({
        defines: { RING_GAIN: RING_GAIN.toFixed(2) },
        uniforms: { tRings: { value: pics.rings }, uSpan: { value: span }, uSun: u.uSun, uSunLocal: u.uSunLocal, uPole: u.uPole, uPolar: u.uPolar },
        vertexShader: ringVertex,
        fragmentShader: ringMapFragment,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
    }
    for (const moon of made.moons) {
      if (!pics[moon.m.name]) continue;
      swap(moon.sphere, mapMaterial(MAPS[moon.m.name], { map: pics[moon.m.name] }));
      moon.faces = true; // it keeps longitude 0 toward its planet, as locked moons do
    }
  }

  function sphereMaterial(name, look, b) {
    const k = b.polar / b.eq;
    const j = (b.eq2 || b.eq) / b.eq;
    return new THREE.ShaderMaterial({
      defines: { STYLE: look.style, ...(look.spot ? { SPOT: 1 } : {}), ...(look.craters ? { CRATERS: 1 } : {}), ...(look.faculae ? { FACULAE: 1 } : {}) },
      uniforms: {
        uSun: { value: sunW },
        uSunLocal: { value: sunLocal },
        uTurn: { value: turn },
        uA: { value: new THREE.Vector3(...(look.a || [1, 1, 1])) },
        uB: { value: new THREE.Vector3(...(look.b || [1, 1, 1])) },
        uBand: { value: look.band || 0 },
        uClouds: { value: look.clouds || 0 },
        uPolar: { value: k },
        uRinged: { value: b.rings ? 1 : 0 },
        uInvScale2: { value: new THREE.Vector3(1, 1 / (k * k), 1 / (j * j)) },
        uCraters: { value: look.craters || 0 },
        uRays: { value: look.rays || 0 },
        uSmooth: { value: look.smooth || 0 },
        uSeed: { value: seedOf(name) },
        uSoft: { value: look.air ? look.air.soft : 0 },
        ...(look.style === STAR ? {
          tPhoto: { value: flat(0) },
          uPhoto: { value: 0 },
          uPhotoE: { value: new THREE.Vector3() },
          uPhotoR: { value: new THREE.Vector3() },
          uPhotoU: { value: new THREE.Vector3() },
          uPhotoRadius: { value: 0 },
        } : {}),
      },
      vertexShader: bodyVertex,
      fragmentShader: bodyFragment,
    });
  }

  // What hides the bright things behind it from the glow (layer 1, see
  // bloom.js): a black copy that moves with the object.
  function blocker(object, black) {
    const copy = new THREE.Mesh(object.geometry, black);
    copy.layers.set(1);
    object.add(copy);
  }

  // ms: the time the visit starts, where the moons' paths are drawn from.
  function build(name, ms) {
    const b = BODIES[name];
    const look = LOOKS[name] || {};
    const k = b.polar / b.eq;
    const j = (b.eq2 || b.eq) / b.eq;
    const black = new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide });
    const earth = name === 'Earth';
    // Earth's shader works out its own round edge and its air on a ball a
    // little bigger than it, and takes Earth as round: it is squashed by a
    // third of one percent, too little to see.
    const mesh = earth
      ? new THREE.Mesh(new THREE.SphereGeometry(EARTH_SHELL, 128, 64), earthMaterial())
      : new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), sphereMaterial(name, look, b));
    // x is the prime meridian, y the pole, z the other way along the
    // equator: Haumea's long axis lies along x.
    if (!earth) mesh.scale.set(1, k, j);
    scene.add(mesh);
    if (earth) {
      const copy = new THREE.Mesh(mesh.geometry, earthMaterial({ BLACK: 1 }));
      copy.layers.set(1);
      mesh.add(copy);
    } else if (name !== 'Sun') blocker(mesh, black);
    const extras = [];

    if (look.air) {
      const top = 1 + 7 * look.air.height;
      const air = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), new THREE.ShaderMaterial({
        uniforms: {
          uCamP: { value: camP },
          uSunP: { value: sunP },
          uColour: { value: new THREE.Vector3(...look.air.colour) },
          uH: { value: look.air.height },
          uTau: { value: look.air.tau },
          uG: { value: look.air.g },
          uSoft: { value: look.air.soft },
          uTop: { value: top },
        },
        vertexShader: airVertex,
        fragmentShader: airFragment,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }));
      air.scale.setScalar(top);
      air.renderOrder = 0.5; // over the body, under the rings
      mesh.add(air);
    }

    // The spin axis, poking out at both poles.
    const tip = 1 + 0.4 / k;
    const axis = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -tip, 0), new THREE.Vector3(0, tip, 0)]),
      new THREE.LineBasicMaterial({ color: 0xece8df, transparent: true, opacity: 0.35 }),
    );
    mesh.add(axis);

    let frame = 1;
    let ringMesh = null;
    if (b.rings) {
      const [inner, outer] = b.rings.map((r) => r / b.eq);
      const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 256, 1), new THREE.ShaderMaterial({
        uniforms: { uSun: { value: sunW }, uSunLocal: { value: sunLocal }, uPole: { value: new THREE.Vector3() }, uPolar: { value: k } },
        vertexShader: ringVertex,
        fragmentShader: ringFragment,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
      ring.rotation.x = -Math.PI / 2; // into the equator, which the body's squash leaves alone
      ring.renderOrder = 1;
      mesh.add(ring);
      blocker(ring, black);
      extras.push(ring);
      ringMesh = ring;
      frame = outer * 1.05;
    }

    if (name === 'Sun') {
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShaderMaterial({
        vertexShader: glowVertex, fragmentShader: glowFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      glow.renderOrder = 2;
      const source = new THREE.Mesh(glow.geometry, new THREE.ShaderMaterial({
        vertexShader: glowVertex, fragmentShader: glowSourceFragment, transparent: true, depthTest: false, blending: THREE.AdditiveBlending,
      }));
      source.layers.set(1);
      glow.add(source);
      scene.add(glow);
      extras.push(glow);
    }

    // One full turn of each moon, and of Pluto round the point it and
    // Charon share, drawn as faint lines.
    const turn = (m, pick) => {
      const points = [];
      for (let s = 0; s <= 256; s++) points.push(toScene(pick(systemAt(name, (s / 256) * m.days * 86400000 + ms))).divideScalar(b.eq));
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({
        color: 0xece8df, transparent: true, opacity: 0.16, depthWrite: false,
      }));
      scene.add(line);
      return line;
    };
    const offset = Math.hypot(...systemAt(name, Date.UTC(2026, 11, 10)).body) / b.eq;
    if (offset) {
      extras.push(turn(MOONS[name][0], (sys) => sys.body));
      frame = Math.max(frame, offset + 1.1);
    }

    const moons = (MOONS[name] || []).map((m, i) => {
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), new THREE.ShaderMaterial({
        uniforms: {
          uSun: { value: sunW },
          uColour: { value: new THREE.Vector3(...MOON_COLOURS[m.name]) },
          uInvScale2: { value: new THREE.Vector3(1, 1, 1) },
          uCraters: { value: MOON_CRATERS[m.name] ?? 0.6 },
          uSeed: { value: 31.7 + Object.keys(MOON_COLOURS).indexOf(m.name) * 5.9 },
          uPlanet: { value: planetAt },
          uSunSize: sunSize,
        },
        vertexShader: bodyVertex,
        fragmentShader: moonFragment,
      }));
      scene.add(sphere);
      blocker(sphere, black);
      const orbit = turn(m, (sys) => sys.moons[i]);
      const el = document.createElement('span');
      el.className = 'label label--planet';
      el.textContent = m.name;
      labelLayer.appendChild(el);
      // The pole it turns round: its orbit's.
      const [rx, ry, rz] = m.r;
      const [vx, vy, vz] = m.v;
      const pole = toScene([ry * vz - rz * vy, rz * vx - rx * vz, rx * vy - ry * vx]).normalize();
      return { m, sphere, orbit, el, pole, faces: false };
    });
    const reach = Math.max(frame, ...moons.map(({ m }) => Math.hypot(...m.r) / b.eq));
    return { name, R: b.eq, mesh, ring: ringMesh, moons, extras, frame, reach, offset, invS: new THREE.Vector3(1, 1 / k, 1 / j) };
  }

  function dispose() {
    if (!body) return;
    const gone = [body.mesh, ...body.extras, ...body.moons.flatMap((x) => [x.sphere, x.orbit])];
    for (const o of gone) {
      o.traverse((c) => {
        if (c.geometry) c.geometry.dispose();
        if (!c.material) return;
        if (!c.material.userData.kept) for (const u of Object.values(c.material.uniforms || {})) if (u.value && u.value.isTexture) u.value.dispose();
        c.material.dispose();
      });
      o.removeFromParent();
    }
    for (const { el } of body.moons) el.remove();
    if (body.tiles) {
      body.tiles.set.dispose();
      body.tiles.mask.dispose();
    }
    for (const s of shadowers) s.set(0, 0, 0, 0);
    if (pending && pending.name === body.name) pending = null;
    body = null;
    prepared = null;
  }

  // The distance at which the body looks the size it does in the sky view: its
  // true size, or a dot a few pixels across if that is smaller.
  function skyDistance(ms, fov, height) {
    const { km } = seenFrom(body.name, new Date(ms));
    const truly = km ? body.R / km : 0; // Earth, no distance from itself, starts as a dot
    const dot = (2.5 / height) * fov * RAD;
    return 1 / Math.tan(Math.max(truly, dot));
  }

  const nowMs = () => (body ? body.clockMs : 0);
  const earthDir = (ms) => toScene(seenFrom(body.name, new Date(ms)).earth).normalize();

  // The way to come in so the day side faces the camera: Earth's side if that
  // is lit enough, otherwise round toward the Sun until it is.
  const axis = new THREE.Vector3();
  function litSide(dir, ms) {
    const s = seenFrom(body.name, new Date(ms)).sun;
    if (!s) return dir;
    const sun = toScene(s).normalize();
    if (sun.angleTo(dir) <= LIT_ARRIVE) return dir;
    axis.crossVectors(sun, dir);
    if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0).cross(sun);
    return sun.applyAxisAngle(axis.normalize(), LIT_ARRIVE);
  }
  // How far round from the Sun the camera is, seen from the body.
  const sunAngle = () => v.copy(camera.position).sub(body.mesh.position).angleTo(sunW);

  function fly(to, ms, done) {
    const from = { dir: camera.position.clone().normalize(), dist: camera.position.length(), fov: camera.fov };
    move = { from, to, start: performance.now(), ms: reduceMotion.matches ? 0 : ms, done };
  }

  // Fly in from where the body sits in the sky, on Earth's side of it.
  // During the turn before a dive: fetch the pictures, build the body, its
  // moons and their orbits, and compile their shaders off the main thread
  // where the browser can (compileAsync), so the dive's first frame has
  // nothing to build or compile.
  function prepare(name, skyMs) {
    dispose();
    if (name === 'Earth') earthMaps(renderer).preload();
    body = build(name, skyMs);
    const made = body;
    const pics = pictures(name);
    const compiled = renderer.compileAsync(scene, camera).catch(() => {});
    // Not dressed while the compile is still under way: three.js checks on
    // each material it is compiling, and one swapped out and thrown away
    // meanwhile makes that check fail.
    Promise.all([pics, compiled]).then(([loaded]) => {
      if (body === made) dress(made, loaded);
    });
    prepared = name;
    return compiled;
  }

  function open(name, skyMs, fov, height) {
    if (prepared !== name) prepare(name, skyMs);
    prepared = null;
    body.clockMs = skyMs;
    body.clockReal = performance.now();
    body.speed = reduceMotion.matches ? 0 : speedUp(name);
    body.skyFov = fov;
    controls.enabled = false;
    controls.minDistance = (name === 'Sun' ? 1.6 : 1.25) + body.offset;
    const near = body.frame / Math.sin(FOV * 0.3 * RAD);
    body.openDist = near;
    controls.maxDistance = Math.max(near * 4, body.reach * 4);
    const dir = earthDir(skyMs);
    camera.position.copy(dir).multiplyScalar(skyDistance(skyMs, fov, height));
    camera.fov = fov;
    camera.lookAt(0, 0, 0);
    phase = 'in';
    controls.autoRotateSpeed = DRIFT_TURN;
    // The clock runs fast up close, so the Sun has moved on by the time the
    // camera lands: aim for where it will be then.
    const landing = skyMs + (reduceMotion.matches ? 0 : IN_MS) * body.speed;
    fly({ dir: sunlit ? litSide(dir, landing) : dir, dist: near, fov: FOV }, IN_MS, () => {
      phase = 'on';
      controls.target.set(0, 0, 0);
      controls.enabled = true;
      controls.update();
    });
  }

  // Back out to the sky: swing round to Earth's side and shrink to a dot.
  // done gets the way the camera faces and the field of view at the end.
  // skyTime gives the sky's own time, and the flight ends where the sky shows
  // the body then. The clock in here is no guide: it runs fast (the Moon's
  // about 19,700 times), and the sky's may be playing.
  function leave(height, done, skyTime) {
    if (!body || phase === 'out') return;
    controls.enabled = false;
    fadeFrom = fade();
    phase = 'out';
    const fov = body.skyFov;
    const landing = () => {
      const ms = skyTime();
      return { dir: earthDir(ms), dist: skyDistance(ms, fov, height), fov };
    };
    fly(landing, OUT_MS, () => {
      const facing = camera.getWorldDirection(new THREE.Vector3());
      const fov = camera.fov;
      phase = 'off';
      dispose();
      done(facing, fov);
    });
  }

  // to: { dir, dist, fov }, or a function giving one (the landing spot in the
  // sky moves while the sky's time plays).
  const slerp = new THREE.Quaternion();
  function stepFlight(now) {
    const { from, ms, done } = move;
    const to = typeof move.to === 'function' ? move.to() : move.to;
    const t = ms === 0 ? 1 : Math.min(1, flightTime(move, now) / ms);
    const e = easeInOut(t);
    slerp.setFromUnitVectors(from.dir, to.dir);
    const dir = from.dir.clone().applyQuaternion(new THREE.Quaternion().slerp(slerp, e));
    const dist = Math.exp(Math.log(from.dist) + (Math.log(to.dist) - Math.log(from.dist)) * e);
    camera.position.copy(dir).multiplyScalar(dist);
    camera.fov = from.fov + (to.fov - from.fov) * e;
    camera.lookAt(0, 0, 0);
    if (t === 1) {
      move = null;
      done();
    }
  }

  // NASA's tiles round the point below the camera: the levels as sharp as
  // the screen asks for there, out to the edge of the view and a little past
  // it. None on the way out, and none new while a drag, its glide or a zoom
  // carries the view on faster than a tile could arrive.
  const toUnder = new THREE.Vector3();
  const onBody = new THREE.Vector3();
  // Whether a tile is on screen, or nearly: its middle (u, v on the map) on
  // the side facing the camera, and within the view once a margin for half
  // the tile (half, as an angle from the centre) and a little more is added.
  function tileSeen(u, v, half, horizon, tanY, aspect, height) {
    const phi = u * 2 * Math.PI;
    const theta = (1 - v) * Math.PI;
    onBody.set(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
    if (onBody.dot(toUnder) < Math.cos(Math.min(Math.PI, horizon + half))) return false;
    onBody.applyMatrix4(body.mesh.matrixWorld).project(camera);
    const across = half / (height * tanY); // half the tile, as a share of half the view's height
    return Math.abs(onBody.x) < 1.1 + across / aspect && Math.abs(onBody.y) < 1.1 + across;
  }
  function tilesNow(now, size, inset) {
    const { tiles } = body;
    const dist = camP.length();
    const height = Math.max(dist - 1, 1e-4);
    const was = tiles.was || { at: now, under: camP.clone().normalize(), height, pace: 0 };
    toUnder.copy(camP).divideScalar(dist);
    tiles.under.set(((Math.atan2(toUnder.z, -toUnder.x) / (2 * Math.PI)) % 1 + 1) % 1, 1 - Math.acos(THREE.MathUtils.clamp(toUnder.y, -1, 1)) / Math.PI);
    const tanY = Math.tan((camera.fov * RAD) / 2);
    const need = (size.h * renderer.getPixelRatio()) / (2 * tanY * height); // pixels per radian
    const want = phase === 'out' ? [] : wantedLevels(tiles.levels, need, tiles.fromPx);
    const aspect = size.w / size.h;
    const reach = viewReach(dist, tanY * aspect, tanY);
    const horizon = Math.acos(1 / dist);
    body.mesh.updateMatrixWorld();
    // How fast the view moves: across the ground, in reaches (about half
    // the view) a second, or in or out, in halvings of the height a second;
    // smoothed.
    const dt = Math.max(1e-3, (now - was.at) / 1000);
    const pace = Math.max(toUnder.angleTo(was.under) / reach, Math.abs(Math.log2(height / was.height))) / dt;
    was.pace += (pace - was.pace) * Math.min(1, dt / 0.15);
    was.at = now;
    was.under.copy(toUnder);
    was.height = height;
    tiles.was = was;
    const sees = (u, v, half) => tileSeen(u, v, half, horizon, tanY, aspect, height);
    tiles.set.update(tiles.under.x, tiles.under.y, now, { want, sees, moving: was.pace > 1 });
  }

  // How far into the close-up the view is, 0 to 1: the sky's labels and
  // lines fade as it grows.
  const fade = () => closeFade(phase, move, fadeFrom);

  function update(now, size, inset) {
    if (!body) return;
    const dt = lastUpdate ? Math.min(0.1, (now - lastUpdate) / 1000) : 0;
    lastUpdate = now;
    if (move) stepFlight(now);
    else if (phase === 'on') {
      if (drifting) {
        const dist = Math.max(controls.minDistance, camera.position.length() * Math.exp(-DRIFT_IN * dt));
        camera.position.setLength(dist);
      }
      const before = sunAngle();
      controls.update(dt);
      // At the edge of the day side the slow circle turns back the other way.
      if (drifting && sunlit && body.name !== 'Sun' && sunAngle() > LIT_LIMIT && sunAngle() > before) controls.autoRotateSpeed *= -1;
    }
    if (!body) return; // the flight out just ended

    // The clock runs fast, and slower the closer the camera is than where it
    // lands, so the ground crosses the screen at the same pace at any height
    // (and NASA's tiles can keep up with it).
    const real = performance.now();
    const height = Math.max(0, camera.position.distanceTo(body.mesh.position) - 1);
    body.clockMs += (real - body.clockReal) * body.speed * Math.min(1, height / (body.openDist - 1));
    body.clockReal = real;
    const ms = nowMs();
    const ax = axes(body.name, daysFromJ2000(ms));
    basis.makeBasis(toScene(ax.x), toScene(ax.z), toScene(ax.y).negate());
    body.mesh.quaternion.setFromRotationMatrix(basis);
    const sys = systemAt(body.name, ms);
    body.mesh.position.copy(toScene(sys.body)).divideScalar(body.R);
    const seen = seenFrom(body.name, new Date(ms));
    if (seen.sun) sunW.copy(toScene(seen.sun)).normalize();
    sunSize.value = seen.sunKm ? SUN_RADIUS_KM / seen.sunKm : 0;
    if (MAPS[body.name] && MAPS[body.name].shine && seen.km) {
      // Earth's phase seen from here: the angle at Earth between the Sun and
      // here (the Sun is far enough off to lie the same way from both).
      earthW.copy(toScene(seen.earth)).normalize();
      const a = Math.acos(THREE.MathUtils.clamp(-earthW.dot(sunW), -1, 1));
      shine.value = EARTH_ALBEDO * (EARTH_RADIUS_KM / seen.km) ** 2 * lambertPhase(a) * EARTHSHINE_GAIN;
    }
    planetAt.copy(body.mesh.position);
    sunLocal.copy(sunW).applyQuaternion(turnBack.copy(body.mesh.quaternion).invert());
    turn.setFromMatrix4(basis);
    if (body.name === 'Earth') {
      const x = toScene(ax.x), y = toScene(ax.y), z = toScene(ax.z); // through Greenwich, 90° east, north
      toEarth.set(x.x, x.y, x.z, y.x, y.y, y.z, z.x, z.y, z.z);
    }
    sunP.copy(sunLocal).multiply(body.invS).normalize();
    // The clock runs fast, so the Sun goes round the body as it turns (round
    // Venus, once in 22 seconds). In YOLO mode the camera goes with it.
    if (sunlit && phase === 'on' && seen.sun) {
      const over = sunAngle() - LIT_LIMIT;
      if (over > 0) {
        axis.crossVectors(v, sunW);
        if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0);
        camera.position.applyAxisAngle(axis.normalize(), over);
        camera.lookAt(controls.target);
      }
    }
    for (const ring of body.extras) {
      if (ring.material.uniforms && ring.material.uniforms.uPole) ring.material.uniforms.uPole.value.copy(toScene(ax.z));
      if (body.name === 'Sun') ring.quaternion.copy(camera.quaternion);
    }

    const dist = camera.position.length();
    camera.near = Math.max(0.0005, dist * 0.002);
    camera.far = dist * 4 + body.reach * 2 + 10;
    camera.aspect = size.w / size.h;
    if (inset.x || inset.y) camera.setViewOffset(size.w, size.h, -inset.x, inset.y, size.w, size.h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    camP.copy(camera.position).sub(body.mesh.position).applyQuaternion(turnBack).multiply(body.invS);
    if (body.tiles) tilesNow(now, size, inset);
    const { uSurge } = body.mesh.material.uniforms || {};
    if (uSurge) {
      // The surge makes the full Moon two and a half times as bright as the
      // map shows it; drawn so, its highlands turn white. The view meets it
      // half way, as an eye adapts: it is divided by the square root of the
      // surge at the middle of the disc. Within the disc the surge shows in
      // full, so the full Moon still brightens toward the point opposite
      // the Sun.
      const s = MAPS[body.name].surge;
      uSurge.value.z = Math.sqrt(surgeAt(s, s[2] * RAD) * surgeAt(s, sunAngle()));
    }

    const perPixel = (2 * Math.tan((camera.fov * RAD) / 2)) / size.h;
    const show = fade();
    const centre = body.mesh.position;
    body.moons.forEach(({ m, sphere, el, pole, faces }, i) => {
      sphere.position.copy(toScene(sys.moons[i])).divideScalar(body.R);
      shadowers[i].set(sphere.position.x, sphere.position.y, sphere.position.z, m.radius / body.R);
      if (faces) {
        v.copy(centre).sub(sphere.position).normalize();
        sphere.quaternion.setFromRotationMatrix(basis.makeBasis(v, pole, axis.crossVectors(v, pole)));
      }
      const d = camera.position.distanceTo(sphere.position);
      sphere.scale.setScalar(Math.max(m.radius / body.R, (MOON_MIN_PX / 2) * perPixel * d));
      // The label, unless the moon is behind the planet.
      v.copy(sphere.position).sub(camera.position).normalize();
      const along = centre.clone().sub(camera.position).dot(v);
      const behind = along > 0 && along < d && camera.position.clone().addScaledVector(v, along).distanceTo(centre) < 1;
      v.copy(sphere.position).applyMatrix4(camera.matrixWorldInverse);
      if (behind || v.z >= 0) { el.style.opacity = '0'; return; }
      v.applyMatrix4(camera.projectionMatrix);
      el.style.opacity = String(show);
      el.style.transform = `translate(${((v.x + 1) / 2) * size.w}px, ${((1 - v.y) / 2) * size.h}px) translate(10px, -50%)`;
    });
  }

  return {
    scene,
    camera,
    open,
    leave,
    update,
    fade,
    drift(on) {
      drifting = on;
      controls.autoRotate = on;
    },
    prepare,
    // Keep to the day side of each body (YOLO mode).
    set sunlit(on) { sunlit = on; },
    get name() { return body ? body.name : null; },
    // What lights the view, for the sky's exposure (scene.js).
    get glare() { return body && { centre: body.mesh.position, radius: 1, sun: sunW, star: body.name === 'Sun' }; },
    get active() { return phase !== 'off'; },
    get phase() { return phase; },
  };
}
