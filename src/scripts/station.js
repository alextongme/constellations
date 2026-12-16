import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { equatorialToScene } from './sky.js';
import { sunOn } from './planets.js';
import { EARTH_KM, STATION_KM, earthTurn, stationAt, stationOrbit } from './station-data.js';
import { IN_MS, OUT_MS } from './bodies.js';
import { closeFade } from './close-fade.js';
import { SIDE, createTileMask, createTiles, tilesAround } from './tiles.js';

// The space station's close-up: the station with Earth below, drawn over the
// sky like the bodies' close-ups (closeup.js), and opened and left the same
// way. Lengths are in metres. The station is at the middle and flies the way
// the real one does: one side always to Earth, its long truss across its
// path, its solar wings turned to the Sun. The camera keeps Earth below
// while the stars wheel past, four degrees a minute, as they do outside the
// real windows.
const FOV = 40;
const RAD = Math.PI / 180;
const R = EARTH_KM * 1000;
const H = STATION_KM * 1000;
const AIR = 60000; // the top of the glow drawn round Earth's edge, m
const NEAR = 150; // the distance it lands at, m
const LAND = new THREE.Vector3(Math.cos(14 * RAD) * Math.cos(40 * RAD), Math.sin(14 * RAD), Math.cos(14 * RAD) * Math.sin(40 * RAD));
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const toScene = (eq) => new THREE.Vector3(...equatorialToScene(eq));

// Earth, worked out per pixel, so its edge stays round however close: each
// pixel's ray is met with the ground, or passes through the glow of air at
// the edge, or misses and lets the stars through. BLACK draws only the
// shape, for hiding the glow of stars behind it (bloom.js).
const earthVertex = /* glsl */ `
  varying vec3 vPosW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPosW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// NASA's maps of the ground under the station, fetched as tiles (tiles.js):
// the land and sea by day (Blue Marble, cloud-free) and the lights by night
// (Black Marble, 2016), four levels of each, the sharpest 500 m a pixel.
const LEVELS = [4, 5, 6, 7];
const GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg4326/best';
const dayTile = (z, row, col) => `${GIBS}/BlueMarble_NextGeneration/default/500m/${z}/${row}/${col}.jpeg`;
const nightTile = (z, row, col) => `${GIBS}/VIIRS_Black_Marble/default/2016-01-01/500m/${z}/${row}/${col}.png`;
// The tiles laid over a map's colour, coarsest first: name is the colour,
// set the tiles' channel in the mask.
const tiled = (name, sampler, set) => LEVELS.map((z, i) => {
  const around = tilesAround(z);
  const scale = (around / SIDE).toFixed(1);
  return `
        w = tileShare(uv, vec2(${around.toFixed(1)}, ${(around / 2).toFixed(1)}), ${i * SIDE}, ${set});
        if (w > 0.0) ${name} = mix(${name}, textureGrad(${sampler}[${i}], tuv * ${scale}, tdx * ${scale}, tdy * ${scale}).rgb, w);${i > 0 && set === 0 ? `
        sharp = max(sharp, w);` : ''}`;
}).join('');

// The ground is the maps as far as they go: the shipped ones (a pixel of
// them is 5 km) and, over them near the point below, NASA's tiles. Below the
// shipped maps it is modelled: grain in the land and the clouds' edges that
// keeps coming as the view closes in, fading out before it is smaller than a
// pixel or two so it never shimmers. The land's grain gives way to the tiles.
const earthFragment = /* glsl */ `
  uniform sampler2D tDay;
  uniform sampler2D tNight;
  uniform sampler2D tDayTiles[${LEVELS.length}];
  uniform sampler2D tNightTiles[${LEVELS.length}];
  uniform sampler2D tTileMask;
  uniform vec2 uUnder;     // the point under the station, on the maps
  uniform sampler2D tClouds;
  uniform sampler2D tWater;      // 1 on water
  uniform sampler2D tTiltEast;   // how far the ground leans east, and south:
  uniform sampler2D tTiltSouth;  // 0.5 is level
  uniform vec3 uCentre;    // Earth's centre
  uniform vec3 uSun;       // toward the Sun
  uniform mat3 uToEarth;   // a direction in the scene to one fixed to the ground
  varying vec3 vPosW;

  const float RELIEF = 0.5;   // how strongly the mountains are shaded
  const float SEA = 0.028;    // how rough the sea is: its waves' mean square slope in a steady breeze (Cox and Munk, 1954)
  const float CLOUD_TOP = 0.0008; // the clouds' height, in Earth radii (5 km)
  // How much light one atmosphere, straight down, scatters out of a beam:
  // Rayleigh's blue, and a little dust that scatters every colour.
  const vec3 TAU = vec3(0.07, 0.12, 0.24);

  vec3 toDisplay(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }

  // The air a ray crosses, in atmospheres, by the cosine of its angle from
  // straight up: 1 overhead, 40 along the ground (Rozenberg, 1966).
  float airMass(float c) {
    c = max(c, 0.0);
    return 1.0 / (c + 0.025 * exp(-11.0 * c));
  }
  // Sunlight left after the air it crossed to get there: white at noon, red
  // at sunset, and gone a little past it.
  vec3 sunlight(float mu, float share) {
    return exp(-TAU * share * (airMass(mu) - 1.0)) * smoothstep(-0.14, 0.06, mu);
  }

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  // Smooth noise, 0 to 1, and its slope each way.
  vec4 noised(vec3 x) {
    vec3 i = floor(x);
    vec3 w = fract(x);
    vec3 u = w * w * (3.0 - 2.0 * w);
    vec3 du = 6.0 * w * (1.0 - w);
    float a = hash(i), b = hash(i + vec3(1, 0, 0)), c = hash(i + vec3(0, 1, 0)), d = hash(i + vec3(1, 1, 0));
    float e = hash(i + vec3(0, 0, 1)), f = hash(i + vec3(1, 0, 1)), g = hash(i + vec3(0, 1, 1)), h = hash(i + vec3(1, 1, 1));
    float k1 = b - a, k2 = c - a, k3 = e - a;
    float k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f, k7 = -a + b + c - d + e - f - g + h;
    return vec4(
      a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
      du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
  }
  // Grain finer than the maps: octaves from frequency f up, each fading out
  // before it is smaller than a few pixels (px: how far p moves across one
  // pixel). x is the grain, about -0.5 to 0.5; yzw its slope each way.
  vec4 grain(vec3 p, float f, float px) {
    vec4 v = vec4(0.0);
    float a = 0.5;
    float s = 0.5;
    for (int i = 0; i < 6; i++) {
      float fade = 1.0 - smoothstep(0.18, 0.45, f * px);
      if (fade <= 0.0) break;
      vec4 n = noised(p * f);
      v += fade * vec4(a * (n.x - 0.5), s * n.yzw);
      f *= 2.07;
      a *= 0.6;
      s *= 0.85;
    }
    return v * 1.6;
  }

  // How much of one level of tiles shows here: all of it near the point under
  // the station, none past the edge of what is loaded there, and none where a
  // tile has not arrived. across: its tiles round the world and pole to pole.
  float tileShare(vec2 uv, vec2 across, int row, int set) {
    vec2 d = uv - uUnder;
    d.x -= floor(d.x + 0.5);
    d = abs(d) * across;
    float near = 1.0 - smoothstep(0.95, 1.3, max(d.x, d.y));
    if (near <= 0.0) return 0.0;
    ivec2 slot = ivec2(mod(floor(vec2(uv.x, 1.0 - uv.y) * across), ${SIDE}.0));
    return near * texelFetch(tTileMask, ivec2(slot.x, slot.y + row), 0)[set];
  }

  void main() {
    // In Earth radii, about Earth's centre.
    vec3 ro = (cameraPosition - uCentre) / ${R.toFixed(1)};
    vec3 rd = normalize(vPosW - cameraPosition);
    float top = ${(1 + AIR / R).toFixed(6)};
    float b = dot(ro, rd);
    float h = b * b - (dot(ro, ro) - 1.0);
    float t = -b - sqrt(max(h, 0.0));
    bool ground = h > 0.0 && t > 0.0;
    float closest = length(ro + rd * max(-b, 0.0));
    if (!ground && closest > top) discard;
#ifdef BLACK
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
#else
    // Where the ray meets the ground, or passes nearest it. Worked out for
    // every pixel, on or off the ground, so that how fast the map moves
    // across the screen is known right up to the edge.
    vec3 n = normalize(ro + rd * max(t, 0.0));
    vec3 e = uToEarth * n;
    float px = length(fwidth(e));
    vec2 uv = vec2(0.5 + atan(e.y, e.x) / 6.2831853, 0.5 + asin(clamp(e.z, -1.0, 1.0)) / 3.1415927);
    vec2 dx = dFdx(uv);
    vec2 dy = dFdy(uv);
    dx.x -= floor(dx.x + 0.5); // no jump where the map's two ends meet
    dy.x -= floor(dy.x + 0.5);
    // The same for a picture of tiles: four of them a side, the first row at the top.
    vec2 tuv = vec2(uv.x, 0.5 - 0.5 * uv.y);
    vec2 tdx = vec2(dx.x, -0.5 * dx.y);
    vec2 tdy = vec2(dy.x, -0.5 * dy.y);
    float w;
    // Air scatters least at right angles to the Sun's light (Rayleigh).
    float toSun = dot(rd, uSun);
    vec3 airLit = vec3(0.2 * (1.0 + toSun * toSun));
    if (ground) {
      float mu = dot(n, uSun);
      vec3 sunE = uToEarth * uSun;
      vec3 east = normalize(vec3(-e.y, e.x, 0.0));
      vec3 north = cross(e, east);
      float up = smoothstep(-0.02, 0.12, mu);
      float night = 1.0 - smoothstep(-0.12, 0.04, mu);
      vec3 colour = vec3(0.0);

      float cloud = textureGrad(tClouds, uv, dx, dy).r;
      float cover = cloud;
      if (night < 1.0) {
        float water = smoothstep(0.3, 0.7, textureGrad(tWater, uv, dx, dy).r);
        float land = 1.0 - water;
        vec3 day = textureGrad(tDay, uv, dx, dy).rgb;
        float sharp = 0.0; // how far the tiles have taken over from the map
${tiled('day', 'tDayTiles', 0)}

        // The land: mountains from the map of its tilt, and finer ground,
        // rougher where the map is, from the grain.
        vec2 tilt = (vec2(textureGrad(tTiltEast, uv, dx, dy).r, textureGrad(tTiltSouth, uv, dx, dy).r) - 0.50196) * 2.0078;
        float rough = smoothstep(0.01, 0.25, length(tilt));
        vec4 g = grain(e, 1300.0, px);
        vec3 fine = g.yzw - e * dot(g.yzw, e);
        vec3 ne = normalize(e + land * (RELIEF * (tilt.x * east - tilt.y * north) - (0.015 + 0.12 * rough) * fine));
        float muR = dot(ne, sunE);
        day *= 1.0 + land * (0.12 + 0.2 * rough) * g.x * (1.0 - sharp);

        // The clouds: toward the Sun along the ground, in the map's
        // coordinates, to find the cloud that shades this spot and whether
        // the cloud here is the sunny or the shaded side of a bank.
        vec3 st = sunE - e * mu;
        float sinZ = length(st);
        vec2 sunward = vec2(dot(st, east) / (6.2831853 * max(length(e.xy), 0.05)), dot(st, north) / 3.1415927) / max(sinZ, 1e-4);
        float reach = min(CLOUD_TOP * sinZ / max(mu, 0.06), 0.012);
        float shade = 1.0 - 0.75 * textureGrad(tClouds, uv + sunward * reach, dx, dy).r * up;
        float puff = clamp(1.0 + 2.2 * (cloud - textureGrad(tClouds, uv + sunward * 0.0012, dx, dy).r) * sinZ, 0.55, 1.2);
        // Their edges, broken up finer than the map.
        cover = clamp(cloud + 4.0 * cloud * (1.0 - cloud) * 0.35 * grain(e + 3.7, 1600.0, px).x, 0.0, 1.0);

        vec3 sun = sunlight(mu, 1.0) * 1.15;
        float lit = up * max(muR, 0.0) * shade;
        // Lit by the Sun, and by the blue sky where the Sun does not reach.
        colour = day * (sun * lit + vec3(0.05, 0.07, 0.1) * up + 0.02 * smoothstep(-0.1, 0.05, mu));

        // The Sun's glint on water: its mirror image, smeared out by the waves.
        vec3 v = -rd;
        vec3 hv = normalize(uSun + v);
        float nh = max(dot(n, hv), 1e-3);
        float sea = SEA * (0.6 + 0.8 * noised(e * 260.0).x);
        float spread = exp(-(1.0 - nh * nh) / (nh * nh * sea)) / (3.1415927 * sea * nh * nh * nh * nh);
        float mirror = 0.02 + 0.98 * pow(1.0 - max(dot(v, hv), 0.0), 5.0);
        colour += sun * 3.1415927 * spread * mirror / (4.0 * max(dot(n, v), 0.05)) * water * shade * up;

        colour = mix(colour, vec3(0.94) * puff * sun * up * max(mu, 0.0), cover);
      }
      if (night > 0.0) {
        vec3 lights = textureGrad(tNight, uv, dx, dy).rgb;
${tiled('lights', 'tNightTiles', 1)}
        colour += lights * night * (1.0 - 0.85 * cover) * 0.7;
      }

      // The air between the eye and the ground: it dims what is behind it
      // and adds its own light, most toward the edge, where there is most.
      vec3 through = exp(-TAU * airMass(dot(n, -rd)));
      colour = colour * through + airLit * sunlight(mu, 0.6) * (1.0 - through);
      gl_FragColor = vec4(toDisplay(colour), 1.0);
    } else {
      // The air past the edge: the ray crosses 76 atmospheres of it where it
      // skims the ground, and less by half every 5.5 km higher.
      float mu = dot(n, uSun);
      float height = (closest - 1.0) * ${(R / 1000).toFixed(1)};
      vec3 through = exp(-TAU * 76.0 * exp(-height / 8.0));
      float fade = smoothstep(1.0, 0.7, (closest - 1.0) / (top - 1.0));
      vec3 glow = airLit * sunlight(mu, 0.6) * (1.0 - through);
      gl_FragColor = vec4(toDisplay(glow), 1.0 - through.g) * fade;
    }
#endif
  }
`;

// ── The station's surfaces, painted once on canvases: its solar cells, seams
// and panels are far too fine to model, so they are drawn on. A fixed seed
// paints the same station every visit.
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function painted(renderer, w, h, draw, colour = true) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  if (colour) texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return texture;
}

const rgb = (r, g, b, k = 1) => `rgb(${Math.round(r * k)}, ${Math.round(g * k)}, ${Math.round(b * k)})`;

// One of the first solar blankets, lit side (33 m by 4.8 m): 82 folding
// panels along it, each a grid of cells, copper-gold under their glass.
function oldCells(ctx, w, h) {
  const rnd = seeded(7);
  const pw = w / 82;
  for (let i = 0; i < 82; i++) {
    const x = i * pw;
    ctx.fillStyle = rgb(172, 116, 60, 0.9 + rnd() * 0.18);
    ctx.fillRect(x, 0, pw, h);
    ctx.fillStyle = 'rgba(64, 36, 16, 0.5)';
    for (let c = 1; c < 4; c++) ctx.fillRect(x + (c * pw) / 4, 0, 1, h);
    for (let y = 4; y < h; y += 8) ctx.fillRect(x, y, pw, 1);
    ctx.fillStyle = 'rgba(232, 220, 196, 0.85)'; // the hinge between panels
    ctx.fillRect(x, 0, 1.5, h);
  }
  ctx.fillStyle = 'rgb(214, 206, 190)'; // the blanket's edges and the wiring down its middle
  ctx.fillRect(0, 0, w, 7);
  ctx.fillRect(0, h - 7, w, 7);
  ctx.fillRect(0, h / 2 - 4, w, 8);
}

// The back of a blanket: pale film over the panels' frames.
function blanketBack(ctx, w, h) {
  ctx.fillStyle = rgb(206, 200, 186);
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(120, 112, 96, 0.35)';
  for (let x = 0; x < w; x += w / 82) ctx.fillRect(x, 0, 1, h);
  ctx.fillRect(0, h / 2 - 2, w, 4);
}

// The newer roll-out wings laid over six of the old ones since 2021, and the
// Russian wings: dark blue cells with silver lines between them.
function darkCells(ctx, w, h) {
  const rnd = seeded(11);
  ctx.fillStyle = rgb(26, 32, 50);
  ctx.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 16) {
    for (let y = 0; y < h; y += 16) {
      ctx.fillStyle = rgb(30, 38, 62, 0.85 + rnd() * 0.3);
      ctx.fillRect(x + 1, y + 1, 14, 14);
    }
  }
  ctx.fillStyle = 'rgba(170, 178, 196, 0.55)';
  for (let x = 0; x < w; x += 64) ctx.fillRect(x, 0, 2, h);
  ctx.fillRect(0, 0, w, 3);
  ctx.fillRect(0, h - 3, w, 3);
}

// A radiator wing (23 m by 3.3 m): eight white panels, the coolant pipes
// showing as faint lines along them.
function radiatorPanels(ctx, w, h) {
  ctx.fillStyle = rgb(236, 236, 230);
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(150, 150, 140, 0.25)';
  for (let y = 6; y < h; y += 10) ctx.fillRect(0, y, w, 1);
  ctx.fillStyle = 'rgba(90, 90, 84, 0.8)';
  for (let x = 0; x <= w; x += w / 8) ctx.fillRect(x - 1.5, 0, 3, h);
}

// The modules' outer blanket (BLANKET metres square of it): shields in
// staggered rows, each quilted a little, with seams and fasteners. Drawn
// twice: as colour, and as height for the bumps.
function hullBlanket(height) {
  return (ctx, w, h) => {
    const rnd = seeded(3);
    const cols = 3, rows = 3;
    const cw = w / cols, rh = h / rows;
    ctx.fillStyle = height ? '#000' : rgb(168, 165, 156);
    ctx.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) {
      const shift = r % 2 ? cw / 2 : 0;
      for (let c = -1; c < cols; c++) {
        const x = c * cw + shift + 1.5, y = r * rh + 1.5, pw = cw - 3, ph = rh - 3;
        const g = ctx.createRadialGradient(x + pw / 2, y + ph / 2, 0, x + pw / 2, y + ph / 2, Math.max(pw, ph) * 0.7);
        if (height) {
          g.addColorStop(0, '#fff');
          g.addColorStop(1, '#d0d0d0');
        } else {
          const k = 0.94 + rnd() * 0.06;
          g.addColorStop(0, rgb(244, 242, 236, k));
          g.addColorStop(1, rgb(234, 231, 223, k));
        }
        ctx.fillStyle = g;
        ctx.fillRect(x, y, pw, ph);
        ctx.fillStyle = height ? '#888' : rgb(150, 148, 140);
        for (const [fx, fy] of [[x + 6, y + 6], [x + pw - 8, y + 6], [x + 6, y + ph - 8], [x + pw - 8, y + ph - 8]]) ctx.fillRect(fx, fy, 3, 3);
      }
    }
  };
}

// The station's materials, made the first time it is visited and kept, so a
// second visit needs nothing painted or compiled again.
let kit = null;
function materials(renderer) {
  if (kit) return kit;
  const paint = (w, h, draw, colour) => painted(renderer, w, h, draw, colour);
  const hullMap = paint(512, 512, hullBlanket(false));
  const hullBump = paint(512, 512, hullBlanket(true), false);
  kit = {
    hull: new THREE.MeshStandardMaterial({ map: hullMap, bumpMap: hullBump, bumpScale: 0.5, roughness: 0.85, metalness: 0 }),
    hullRu: new THREE.MeshStandardMaterial({ color: 0xdedbd0, map: hullMap, bumpMap: hullBump, bumpScale: 0.5, roughness: 0.85, metalness: 0 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xb8b5ac, roughness: 0.45, metalness: 0.5 }),
    grey: new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.5, metalness: 0.4 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2c2c2e, roughness: 0.55, metalness: 0.3 }),
    oldCells: new THREE.MeshStandardMaterial({ map: paint(2048, 512, oldCells), roughness: 0.32, metalness: 0.25 }),
    darkCells: new THREE.MeshStandardMaterial({ map: paint(1024, 512, darkCells), roughness: 0.25, metalness: 0.45 }),
    back: new THREE.MeshStandardMaterial({ map: paint(1024, 128, blanketBack), roughness: 0.7, metalness: 0.05 }),
    radiator: new THREE.MeshStandardMaterial({ map: paint(1024, 128, radiatorPanels), roughness: 0.75, metalness: 0 }),
  };
  return kit;
}

// What the station's metal and glass reflect, in its own frame: Earth filling
// everything more than 20° below level (from 415 km up), brighter and bluer
// toward its edge where the air is seen edge-on, a thin bright limb, and black
// sky above. Turned with the station as it flies (scene.environmentRotation).
let reflections = null;
function space(renderer) {
  if (reflections) return reflections;
  const edge = (-Math.sin(Math.acos(R / (R + H)))).toFixed(4);
  const room = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        float y = normalize(vDir).y;
        float earth = smoothstep(${edge} + 0.01, ${edge} - 0.01, y);
        vec3 ground = mix(vec3(0.3, 0.4, 0.55), vec3(0.1, 0.17, 0.32), smoothstep(${edge}, -1.0, y));
        float limb = exp(-pow((y - ${edge}) / 0.015, 2.0));
        gl_FragColor = vec4(ground * earth + vec3(0.4, 0.6, 1.0) * limb * 0.5, 1.0);
      }
    `,
  }));
  room.add(dome);
  const pmrem = new THREE.PMREMGenerator(renderer);
  reflections = pmrem.fromScene(room, 0, 0.1, 100).texture;
  pmrem.dispose();
  dome.geometry.dispose();
  dome.material.dispose();
  return reflections;
}

// A module's hull: a cylinder whose ends taper to the hatch rings, with the
// blanket laid on evenly (one copy of it to BLANKET metres each way).
const BLANKET = 3.6;
function hull(length, width) {
  const r = width / 2, h = length / 2, e = Math.min(0.9, length / 4);
  const outline = [[0, -h], [r * 0.55, -h], [r * 0.9, -h + e * 0.5], [r, -h + e], [r, h - e], [r * 0.9, h - e * 0.5], [r * 0.55, h], [0, h]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const around = 40;
  const geometry = new THREE.LatheGeometry(outline, around);
  const run = [0];
  for (let j = 1; j < outline.length; j++) run.push(run[j - 1] + outline[j].distanceTo(outline[j - 1]));
  const uv = geometry.attributes.uv;
  for (let i = 0; i <= around; i++) {
    for (let j = 0; j < outline.length; j++) uv.setXY(i * outline.length + j, ((i / around) * 2 * Math.PI * r) / BLANKET, run[j] / BLANKET);
  }
  return geometry;
}

// The truss: an open frame of struts, bay after bay, braced across each face
// in a zigzag as the real one is. One instanced mesh, so one draw.
function truss(material, length, width, height) {
  const bays = Math.round(length / 4.5);
  const bay = length / bays;
  const strut = 0.22;
  const zAxis = new THREE.Vector3(0, 0, 1);
  const parts = [];
  const bar = (a, b) => {
    const d = new THREE.Vector3().subVectors(b, a);
    const at = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    const turn = new THREE.Quaternion().setFromUnitVectors(zAxis, d.clone().normalize());
    parts.push(new THREE.Matrix4().compose(at, turn, new THREE.Vector3(strut, strut, d.length())));
  };
  const hx = width / 2, hy = height / 2, z0 = -length / 2;
  const corners = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, hy]];
  const point = ([x, y], z) => new THREE.Vector3(x, y, z);
  for (const c of corners) bar(point(c, z0), point(c, -z0));
  for (let i = 0; i <= bays; i++) {
    const z = z0 + i * bay;
    for (let c = 0; c < 4; c++) bar(point(corners[c], z), point(corners[(c + 1) % 4], z));
    if (i === bays) break;
    for (let c = 0; c < 4; c++) {
      const flip = (i + c) % 2 ? bay : 0;
      bar(point(corners[c], z + flip), point(corners[(c + 1) % 4], z + bay - flip));
    }
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, parts.length);
  parts.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
  return mesh;
}

// The station, after its real layout (NASA's assembly drawings): x is the
// way it flies, y away from Earth, z along the truss (starboard is +z).
// Sizes in metres.
function buildStation(renderer) {
  const m = materials(renderer);
  const group = new THREE.Group();

  const add = (geometry, material, at, turn = null, parent = group) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...at);
    if (turn === 'x') mesh.rotation.z = Math.PI / 2;
    if (turn === 'z') mesh.rotation.x = Math.PI / 2;
    parent.add(mesh);
    return mesh;
  };
  const module = (length, width, at, along, material = m.hull) => add(hull(length, width), material, at, along);
  const tube = (length, width, at, along, material) => add(new THREE.CylinderGeometry(width / 2, width / 2, length, 32), material, at, along);
  // A thin sheet with one material on top (+y), another on every other face.
  const sheet = (size, top, under, at, parent = group) => add(new THREE.BoxGeometry(...size), [under, under, top, under, under, under], at, null, parent);

  // The pressurised modules, front to back, then those off to the sides.
  module(7.2, 4.4, [10, 0, 0], 'x'); // Harmony
  module(8.5, 4.3, [2.2, 0, 0], 'x'); // Destiny, the US lab
  module(5.5, 4.6, [-4.8, 0, 0], 'x'); // Unity
  tube(1.6, 2.6, [-8.4, 0, 0], 'x', m.grey); // the adapter to the Russian side
  module(12.6, 4.1, [-15.2, 0, 0], 'x', m.hullRu); // Zarya
  module(13.1, 4.15, [-28.1, 0, 0], 'x', m.hullRu); // Zvezda
  module(6.9, 4.5, [10, 0, 5.6], 'z'); // Columbus
  module(11.2, 4.4, [10, 0, -7.8], 'z'); // Kibo
  module(4.2, 4.4, [10, 3.4, -9], null); // Kibo's store, on top
  add(new THREE.BoxGeometry(5, 1.2, 5.6), m.grey, [10, -0.6, -16.3]); // Kibo's open-air porch
  module(6.7, 4.5, [-4.8, 0, -5.6], 'z'); // Tranquility
  add(new THREE.CylinderGeometry(1.5, 0.95, 1.5, 6), m.dark, [-4.8, -2.9, -6.2]); // the Cupola, its windows to Earth
  module(13, 4.25, [-23.4, -8.6, 0], null, m.hullRu); // Nauka, below Zvezda
  add(new THREE.SphereGeometry(1.7, 24, 16), m.hullRu, [-23.4, -16.2, 0]); // Prichal

  // A Crew Dragon at the front port: the capsule, then its trunk.
  add(new THREE.CylinderGeometry(1.1, 2, 3.6, 40), m.hull, [15.6, 0, 0], 'x');
  tube(3.7, 3.7, [19.3, 0, 0], 'x', m.dark);
  // A Soyuz at the back of Zvezda, with its two small wings.
  add(new THREE.SphereGeometry(1.15, 24, 16), m.grey, [-35.8, 0, 0]);
  tube(2.4, 2.2, [-38.1, 0, 0], 'x', m.grey);
  tube(2.6, 2.7, [-40.5, 0, 0], 'x', m.dark);
  sheet([1.4, 0.06, 10.6], m.darkCells, m.back, [-40.5, 0, 0]);
  // Zvezda's own wings.
  sheet([3.3, 0.06, 29.7], m.darkCells, m.back, [-31.5, 0, 0]);

  // The truss, on posts over Destiny: an open frame with its gear inside,
  // carrying the radiators and the eight solar wings. Its two big joints turn
  // the outer parts to follow the Sun.
  const T = [2.2, 5.3, 0];
  add(new THREE.BoxGeometry(3.2, 1.6, 3.2), m.grey, [2.2, 2.9, 0]);
  const frame = truss(m.metal, 102, 4.6, 3.2);
  frame.position.set(...T);
  group.add(frame);
  add(new THREE.BoxGeometry(2.2, 1.4, 100), m.dark, T); // cables, pumps and boxes inside
  const rnd = seeded(5);
  for (let z = -46; z < 46; z += 4.5 + rnd() * 3) {
    const size = [1 + rnd() * 1.6, 0.6 + rnd() * 0.6, 1.4 + rnd() * 2];
    add(new THREE.BoxGeometry(...size), rnd() > 0.5 ? m.hull : m.grey, [2.2 + (rnd() - 0.5) * 2, 5.3 + (rnd() > 0.5 ? 0.9 : -0.9), z]);
  }
  for (const z of [-29, 29]) add(new THREE.CylinderGeometry(3, 3, 1.4, 48), m.metal, [2.2, 5.3, z], 'z'); // the joints
  for (const side of [-1, 1]) {
    // Three white radiators each side, hanging back and down.
    for (let i = 0; i < 3; i++) {
      const panel = add(new THREE.BoxGeometry(23, 0.12, 3.3), m.radiator, [-9.5, 0, side * (11 + i * 3.6)]);
      panel.position.applyAxisAngle(new THREE.Vector3(0, 0, 1), 0.45).add(new THREE.Vector3(2.2, 5.3, 0));
      panel.rotation.z = 0.45;
    }
  }

  // The eight wings: two to each of four masts near the truss's ends, each a
  // pair of blankets 34 m long, with a box at each end they fold into. Six
  // carry one of the newer roll-out wings (added 2021-23) over their inner
  // half, tilted 10° up. Built facing up (y); turned to the Sun.
  const tilt = 10 * RAD;
  const wings = [];
  for (const [z, newer] of [[-48.5, [true, false]], [-35, [true, true]], [35, [true, true]], [48.5, [false, true]]]) {
    const wing = new THREE.Group();
    add(new THREE.CylinderGeometry(0.9, 0.9, 1.6, 24), m.grey, [0, 0, 0], null, wing); // the joint that tilts it
    for (const half of [-1, 1]) {
      for (const blanket of [-1, 1]) sheet([33, 0.05, 4.8], m.oldCells, m.back, [half * 18.2, 0, blanket * 3.0], wing);
      add(new THREE.BoxGeometry(33, 0.3, 0.3), m.grey, [half * 18.2, 0, 0], null, wing); // the mast
      add(new THREE.BoxGeometry(0.8, 0.5, 10.8), m.hull, [half * 1.3, 0, 0], null, wing);
      add(new THREE.BoxGeometry(0.5, 0.35, 10.8), m.grey, [half * 35, 0, 0], null, wing);
      if (!newer[half > 0 ? 1 : 0]) continue;
      const out = new THREE.Vector3(half * Math.cos(tilt), Math.sin(tilt), 0);
      const middle = new THREE.Vector3(half * 2.2, 0.9, 0).addScaledVector(out, 9.15);
      sheet([18.3, 0.04, 6], m.darkCells, m.back, [middle.x, middle.y, 0], wing).rotation.z = half * tilt;
      for (const edge of [-3.05, 3.05]) add(new THREE.BoxGeometry(18.3, 0.14, 0.14), m.metal, [middle.x, middle.y, edge], null, wing).rotation.z = half * tilt;
      add(new THREE.BoxGeometry(0.4, 0.9, 0.4), m.grey, [half * 2.2, 0.45, 0], null, wing);
    }
    wing.position.set(T[0], T[1], z);
    group.add(wing);
    wings.push(wing);
  }

  group.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  return { group, wings };
}

export function createStation(renderer, reduceMotion) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 4e6); // in the scene: what is drawn, and what the sky follows
  const local = new THREE.PerspectiveCamera(FOV, 1, 0.5, 4e6); // the same camera in the station's own frame, for dragging
  const controls = new OrbitControls(local, renderer.domElement);
  controls.enabled = false;
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.5;
  controls.zoomSpeed = 1.2;
  controls.minDistance = 70;
  controls.maxDistance = 3000;
  controls.autoRotateSpeed = 0.2;

  // Sunlight, casting the station's shadows on itself: the truss's on the
  // modules, the wings' on each other. Earth's light thrown back up comes from
  // the reflections (space()), which turn with the station.
  const sunLight = new THREE.DirectionalLight(0xfff6ea, 3.2);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  Object.assign(sunLight.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 260 });
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.05;
  const fill = new THREE.AmbientLight(0xffffff, 0.04);
  scene.add(sunLight, sunLight.target, fill);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // redrawn once a frame in update(), not again for the glow
  scene.environment = space(renderer);
  const turned = new THREE.Euler();

  const frame = new THREE.Quaternion(); // the station's frame in the scene
  const frameBack = new THREE.Quaternion();
  const basis = new THREE.Matrix4();
  const up = new THREE.Vector3();
  const sun = new THREE.Vector3();
  const sunHere = new THREE.Vector3();
  const toEarth = new THREE.Matrix3();
  const v = new THREE.Vector3();

  // Each map is a flat colour until its picture has loaded, so Earth is
  // there from the first frame and sharpens as they arrive.
  const flat = (r, g, b, colour) => {
    const texture = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
    if (colour) texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  };
  // uniform: [file, in colour, what stands in for it]
  const MAPS = {
    tDay: ['earth.webp', true, [39, 63, 97]],
    tClouds: ['earth-clouds.webp', false, [0, 0, 0]],
    tNight: ['earth-night.webp', true, [0, 0, 0]],
    tWater: ['earth-water.webp', false, [0, 0, 0]],
    tTiltEast: ['earth-tilt-east.webp', false, [128, 128, 128]],
    tTiltSouth: ['earth-tilt-south.webp', false, [128, 128, 128]],
  };
  // The tiles: a set by day and a set by night, each there only while its
  // side of Earth is in view, with a blank standing in for a set that is not.
  const blank = flat(0, 0, 0, true);
  const tileMask = createTileMask(LEVELS.length);
  const under = new THREE.Vector2(); // the point under the station, on the maps
  const tileSets = { tDayTiles: null, tNightTiles: null };
  const earthUniforms = {
    uCentre: { value: new THREE.Vector3() },
    uSun: { value: sun },
    uToEarth: { value: toEarth },
    uUnder: { value: under },
    tTileMask: { value: tileMask },
    tDayTiles: { value: LEVELS.map(() => blank) },
    tNightTiles: { value: LEVELS.map(() => blank) },
  };
  // Phones, with less memory to spare, go without them (?tiles tries them).
  const tilesOn = window.matchMedia('(pointer: fine)').matches || new URLSearchParams(window.location.search).has('tiles');
  function tileSet(uniform, on, url) {
    if (!!tileSets[uniform] === on) return;
    if (on) {
      tileSets[uniform] = createTiles(renderer, { levels: LEVELS, url, mask: tileMask, channel: uniform === 'tDayTiles' ? 0 : 1 });
      earthUniforms[uniform].value = tileSets[uniform].textures;
    } else {
      tileSets[uniform].dispose();
      tileSets[uniform] = null;
      earthUniforms[uniform].value = LEVELS.map(() => blank);
    }
  }
  // Each set comes and goes a little past the edge of night, so it is ready
  // before its side is seen: the ground in view reaches 20° from the point below.
  function tiles(now) {
    const height = up.dot(sun); // the Sun's, at the point below
    const { tDayTiles: day, tNightTiles: night } = tileSets;
    tileSet('tDayTiles', tilesOn && height > (day ? -0.4 : -0.3), dayTile);
    tileSet('tNightTiles', tilesOn && height < (night ? 0.35 : 0.25), nightTile);
    for (const set of Object.values(tileSets)) if (set) set.update(under.x, under.y, now);
  }
  for (const [uniform, [, colour, stand]] of Object.entries(MAPS)) earthUniforms[uniform] = { value: flat(...stand, colour) };
  let loading = null;
  function preload() {
    if (loading) return loading;
    const loader = new THREE.TextureLoader();
    // The ground's tilt is two more big pictures, for a faint effect: phones,
    // with less memory to spare, go without (as they do without the glow).
    const roomy = window.matchMedia('(pointer: fine)').matches;
    const wanted = Object.entries(MAPS).filter(([uniform]) => roomy || !uniform.startsWith('tTilt'));
    loading = Promise.all(wanted.map(([uniform, [file, colour]]) => new Promise((resolve) => {
      loader.load(`${import.meta.env.BASE_URL}textures/${file}`, (texture) => {
        if (colour) texture.colorSpace = THREE.SRGBColorSpace;
        else texture.format = THREE.RedFormat; // one number a pixel: a quarter of the memory
        texture.wrapS = THREE.RepeatWrapping;
        texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        earthUniforms[uniform].value.dispose();
        earthUniforms[uniform].value = texture;
        resolve();
      }, undefined, resolve);
    })));
    return loading;
  }

  let built = null; // { station, wings, earth }
  let orbit = null;
  let startMs = 0;
  let startReal = 0;
  let phase = 'off';
  let move = null;
  let fadeFrom = 1; // where the sky's fade stood when the flight out began
  let skyFov = FOV;
  let lastUpdate = 0;
  const nowMs = () => startMs + (performance.now() - startReal);

  function build() {
    const { group, wings } = buildStation(renderer);
    scene.add(group);
    const shell = new THREE.SphereGeometry(R + AIR * 1.3, 256, 128);
    const earth = new THREE.Mesh(shell, new THREE.ShaderMaterial({
      uniforms: earthUniforms, vertexShader: earthVertex, fragmentShader: earthFragment, transparent: true, premultipliedAlpha: true,
    }));
    const black = new THREE.Mesh(shell, new THREE.ShaderMaterial({
      defines: { BLACK: 1 }, uniforms: earthUniforms, vertexShader: earthVertex, fragmentShader: earthFragment,
    }));
    black.layers.set(1);
    earth.add(black);
    scene.add(earth);
    built = { station: group, wings, earth };
  }

  function dispose() {
    if (!built) return;
    // The station's materials are kept for the next visit (materials()).
    tileSet('tDayTiles', false);
    tileSet('tNightTiles', false);
    for (const o of [built.station, built.earth]) {
      o.traverse((c) => {
        if (c.isInstancedMesh) c.dispose();
        if (c.geometry) c.geometry.dispose();
        if (c.material && o === built.earth) c.material.dispose();
      });
      o.removeFromParent();
    }
    built = null;
  }

  // Where everything is at ms: the station's frame, Earth below it, the Sun,
  // and the wings turned to face it.
  function place(ms) {
    const at = stationAt(orbit, ms);
    up.copy(toScene(at.up));
    const ahead = toScene(at.along);
    basis.makeBasis(ahead, up, v.crossVectors(ahead, up));
    frame.setFromRotationMatrix(basis);
    frameBack.copy(frame).invert();
    built.station.quaternion.copy(frame);
    built.earth.position.copy(up).multiplyScalar(-(R + H));
    earthUniforms.uCentre.value.copy(built.earth.position);

    sun.copy(toScene(sunOn(new Date(ms)).eq)).normalize();
    // Scene to equatorial (sky.js's turn, undone), then round with the Earth.
    const g = earthTurn(ms);
    const c = Math.cos(g), s = Math.sin(g);
    toEarth.set(c, s, 0, -s, c, 0, 0, 0, 1).multiply(new THREE.Matrix3().set(1, 0, 0, 0, 0, -1, 0, 1, 0));
    v.copy(up).applyMatrix3(toEarth);
    under.set(0.5 + Math.atan2(v.y, v.x) / (2 * Math.PI), 0.5 + Math.asin(THREE.MathUtils.clamp(v.z, -1, 1)) / Math.PI);

    // In Earth's shadow the Sun goes out.
    const p = v.copy(up).multiplyScalar(R + H);
    const along = p.dot(sun);
    const fromAxis = p.clone().addScaledVector(sun, -along).length();
    const day = along > 0 ? 1 : THREE.MathUtils.smoothstep(fromAxis, R - 20000, R + 20000);
    sunLight.intensity = 3.2 * day;
    sunLight.position.copy(sun).multiplyScalar(130);
    // Earth's light, by how much of the ground below is in daylight. The
    // reflections are drawn in the station's frame, so they turn with it:
    // three.js applies environmentRotation inverted, angle by angle, so the
    // angles are taken in the reverse order.
    scene.environmentIntensity = 0.03 + Math.max(0, up.dot(sun) + 0.2) / 1.2;
    turned.setFromQuaternion(frame, 'ZYX');
    scene.environmentRotation.set(turned.x, turned.y, turned.z, 'XYZ');
    if (day > 0.01) {
      sunHere.copy(sun).applyQuaternion(frameBack);
      const truss = new THREE.Vector3(0, 0, 1);
      const long = new THREE.Vector3().crossVectors(truss, sunHere);
      if (long.lengthSq() > 1e-6) {
        long.normalize();
        const across = new THREE.Vector3().crossVectors(long, sunHere);
        const turn = new THREE.Matrix4().makeBasis(long, sunHere, across);
        for (const wing of built.wings) wing.quaternion.setFromRotationMatrix(turn);
      }
    }
  }

  function fly(to, ms, done) {
    move = {
      from: { dir: camera.position.clone().normalize(), dist: camera.position.length(), up: camera.up.clone(), fov: camera.fov },
      to, start: performance.now(), ms: reduceMotion.matches ? 0 : ms, done,
    };
  }

  // to: { dir, dist, up, fov }, or a function giving one (the landing spot
  // turns with the station).
  const slerp = new THREE.Quaternion();
  function stepFlight(now) {
    const { from, start, ms, done } = move;
    const to = typeof move.to === 'function' ? move.to() : move.to;
    const t = ms === 0 ? 1 : Math.min(1, (now - start) / ms);
    const e = easeInOut(t);
    slerp.setFromUnitVectors(from.dir, to.dir);
    const dir = from.dir.clone().applyQuaternion(new THREE.Quaternion().slerp(slerp, e));
    const dist = Math.exp(Math.log(from.dist) + (Math.log(to.dist) - Math.log(from.dist)) * e);
    slerp.setFromUnitVectors(from.up, to.up);
    camera.up.copy(from.up).applyQuaternion(new THREE.Quaternion().slerp(slerp, e));
    camera.position.copy(dir).multiplyScalar(dist);
    camera.fov = from.fov + (to.fov - from.fov) * e;
    camera.lookAt(0, 0, 0);
    if (t === 1) {
      move = null;
      done();
    }
  }

  // How far off the station has to be to look a few pixels wide, as a dot in the sky view.
  const dotDistance = (fov, height) => 55 / Math.tan((2.5 / height) * fov * RAD);

  // Pick the orbit for a visit from ms, and give the way to it from Earth's centre.
  function aim(ms) {
    orbit = stationOrbit(ms);
    return toScene(orbit.up);
  }

  function open(name, skyMs, fov, height) {
    dispose();
    preload();
    if (!orbit) aim(skyMs);
    build();
    startMs = skyMs;
    startReal = performance.now();
    skyFov = fov;
    lastUpdate = 0;
    place(skyMs);
    controls.enabled = false;
    // Start as the sky view leaves off: below the station, looking out at it.
    camera.up.set(0, 1, 0);
    camera.position.copy(up).multiplyScalar(-dotDistance(fov, height));
    camera.fov = fov;
    camera.lookAt(0, 0, 0);
    phase = 'in';
    const landing = () => ({ dir: LAND.clone().applyQuaternion(frame), dist: NEAR, up: up.clone(), fov: FOV });
    fly(landing, IN_MS, () => {
      phase = 'on';
      local.position.copy(camera.position).applyQuaternion(frameBack);
      local.up.set(0, 1, 0);
      local.lookAt(0, 0, 0);
      controls.target.set(0, 0, 0);
      controls.enabled = true;
      controls.update();
    });
  }

  function leave(height, done) {
    if (!built || phase === 'out') return;
    controls.enabled = false;
    fadeFrom = fade(performance.now());
    phase = 'out';
    fly({ dir: up.clone().negate(), dist: dotDistance(skyFov, height), up: new THREE.Vector3(0, 1, 0), fov: skyFov }, OUT_MS, () => {
      const facing = camera.getWorldDirection(new THREE.Vector3());
      const fov = camera.fov;
      phase = 'off';
      orbit = null;
      dispose();
      camera.up.set(0, 1, 0);
      done(facing, fov);
    });
  }

  const fade = (now) => closeFade(phase, move, now, fadeFrom);

  function update(now, size, inset) {
    if (!built) return;
    const dt = lastUpdate ? Math.min(0.1, (now - lastUpdate) / 1000) : 0;
    lastUpdate = now;
    place(nowMs());
    tiles(now);
    renderer.shadowMap.needsUpdate = true;
    if (move) stepFlight(now);
    else if (phase === 'on') {
      controls.update(dt);
      // The camera rides in the station's frame, so Earth stays below.
      camera.position.copy(local.position).applyQuaternion(frame);
      camera.quaternion.copy(frame).multiply(local.quaternion);
      camera.up.copy(up);
    }
    if (!built) return; // the flight out just ended

    const dist = camera.position.length();
    camera.near = Math.max(0.5, dist * 0.004);
    camera.far = 4e6;
    camera.aspect = size.w / size.h;
    if (inset.x || inset.y) camera.setViewOffset(size.w, size.h, -inset.x, inset.y, size.w, size.h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  return {
    scene,
    camera,
    open,
    leave,
    update,
    fade,
    aim,
    drift(on) { controls.autoRotate = on; },
    preload() { preload(); },
    set sunlit(on) {}, // it is put in daylight anyway
    get name() { return built ? 'ISS' : null; },
    get active() { return phase !== 'off'; },
    get phase() { return phase; },
  };
}
