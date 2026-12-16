import * as THREE from 'three';
import { EARTH_KM } from './station-data.js';
import { SIDE, tilesAround } from './tiles.js';

// Earth as drawn up close: under the space station (station.js) and as a
// body of its own (closeup.js). The two share one shader and one copy of the
// maps, which are too big to hold twice.
export const AIR_KM = 60; // the top of the glow drawn round Earth's edge
const AIR_TOP = 1 + AIR_KM / EARTH_KM; // the same from Earth's centre, in Earth radii
// The ball the shader is drawn on, in Earth radii: a little past the glow.
export const EARTH_SHELL = 1 + (1.3 * AIR_KM) / EARTH_KM;

// Earth, worked out per pixel, so its edge stays round however close: each
// pixel's ray is met with the ground, or passes through the glow of air at
// the edge, or misses and lets the stars through. BLACK draws only the
// shape, for hiding the glow of stars behind it (bloom.js).
export const earthVertex = /* glsl */ `
  varying vec3 vPosW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPosW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// The levels of NASA's tiles (z, coarsest first) the shader has room for.
// Only the station fetches any; without them the shipped maps show.
export const LEVELS = [4, 5, 6, 7];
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
export const earthFragment = /* glsl */ `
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
  uniform float uRadius;   // Earth's radius, in the scene's lengths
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
    vec3 ro = (cameraPosition - uCentre) / uRadius;
    vec3 rd = normalize(vPosW - cameraPosition);
    float top = ${AIR_TOP.toFixed(6)};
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
      float height = (closest - 1.0) * ${EARTH_KM.toFixed(1)};
      vec3 through = exp(-TAU * 76.0 * exp(-height / 8.0));
      float fade = smoothstep(1.0, 0.7, (closest - 1.0) / (top - 1.0));
      vec3 glow = airLit * sunlight(mu, 0.6) * (1.0 - through);
      gl_FragColor = vec4(toDisplay(glow), 1.0 - through.g) * fade;
    }
#endif
  }
`;

// The shipped maps, one copy for the page: each is a flat colour until its
// picture has loaded, so Earth is there from the first frame and sharpens as
// they arrive. maps holds a uniform for each; blank stands in for tiles.
let shared = null;
export function earthMaps(renderer) {
  if (shared) return shared;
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
  const maps = {};
  for (const [uniform, [, colour, stand]] of Object.entries(MAPS)) maps[uniform] = { value: flat(...stand, colour) };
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
        maps[uniform].value.dispose();
        maps[uniform].value = texture;
        resolve();
      }, undefined, resolve);
    })));
    return loading;
  }
  shared = { maps, blank: flat(0, 0, 0, true), preload };
  return shared;
}
