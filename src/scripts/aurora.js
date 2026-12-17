import * as THREE from 'three';
import { EARTH_KM } from './station-data.js';
import { AURORA_H, AURORA_W, auroraLive } from './aurora-data.js';

// The aurora under the space station, as it is right now: NOAA's live
// forecast (aurora-data.js) drawn as light in the air from about 100 km up,
// round both poles. Only for the present: when the time shown is not now,
// or the forecast could not be fetched, nothing is drawn.
//
// The light is added, never painted over, so it shows as the real thing does:
// plain against the dark and washed out over sunlit ground. It is worked out
// per pixel along each ray through the layer, so seen edge-on, toward Earth's
// edge, it is brightest, as from the real station.
const BOTTOM_KM = 90;
const TOP_KM = 320;
const STEPS = 32;
const REFRESH_MS = 5 * 60e3;
const FADE_MS = 2000;

// The forecast, one copy for the page, kept between visits.
let data = null; // { grid, observed, forecast }
let texture = null;
let asked = 0;
let worker = null;
function request() {
  const now = Date.now();
  if (now - asked < REFRESH_MS) return;
  asked = now;
  try {
    worker ??= new Worker(new URL('./aurora-worker.js', import.meta.url), { type: 'module' });
  } catch {
    return; // no workers: no aurora
  }
  worker.onmessage = ({ data: got }) => {
    if (got.error) return; // keep what there was; auroraLive() drops it once stale
    data = got;
    if (!texture) {
      texture = new THREE.DataTexture(got.grid, AURORA_W, AURORA_H, THREE.RedFormat, THREE.UnsignedByteType);
      texture.wrapS = THREE.RepeatWrapping;
      texture.magFilter = texture.minFilter = THREE.LinearFilter;
    } else texture.image.data = got.grid;
    texture.needsUpdate = true;
  };
  worker.onerror = () => {};
  worker.postMessage(null);
}

const auroraFragment = /* glsl */ `
  uniform sampler2D tAurora;
  uniform vec3 uCentre;
  uniform float uRadius;
  uniform mat3 uToEarth;
  uniform float uStrength;
  varying vec3 vPosW;

  vec3 toDisplay(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  }

  // Where a ray meets a sphere about Earth's centre, near and far, or none.
  vec2 meet(vec3 ro, vec3 rd, float r) {
    float b = dot(ro, rd);
    float h = b * b - (dot(ro, ro) - r * r);
    if (h < 0.0) return vec2(1e9, -1e9);
    h = sqrt(h);
    return vec2(-b - h, -b + h);
  }

  void main() {
    vec3 ro = (cameraPosition - uCentre) / uRadius;
    vec3 rd = normalize(vPosW - cameraPosition);
    vec2 outer = meet(ro, rd, ${(1 + TOP_KM / EARTH_KM).toFixed(6)});
    vec2 ground = meet(ro, rd, 1.0);
    float t0 = max(outer.x, 0.0);
    float t1 = ground.x > 0.0 ? min(outer.y, ground.x) : outer.y;
    if (t1 <= t0) discard;
    float dt = (t1 - t0) / ${STEPS}.0;
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 light = vec3(0.0);
    for (int i = 0; i < ${STEPS}; i++) {
      vec3 p = ro + rd * (t0 + (float(i) + jitter) * dt);
      float r = length(p);
      float h = (r - 1.0) * ${EARTH_KM.toFixed(1)};
      if (h < ${BOTTOM_KM}.0) continue;
      vec3 e = uToEarth * (p / r);
      vec2 uv = vec2(
        (degrees(atan(e.y, e.x)) + 0.5) / ${AURORA_W}.0,
        (degrees(asin(clamp(e.z, -1.0, 1.0))) + 90.5) / ${AURORA_H}.0);
      float chance = texture2D(tAurora, uv).r; // 0 to 1
      if (chance <= 0.0) continue;
      chance *= sqrt(chance); // a likely aurora is a bright one: weak ovals stay faint
      // Oxygen's green line, brightest near 110 km with a sharp lower edge,
      // and its fainter red one, high above it.
      float green = exp(-0.5 * pow((h - 110.0) / (h < 110.0 ? 7.0 : 32.0), 2.0));
      float red = 0.08 * exp(-0.5 * pow((h - 240.0) / 45.0, 2.0));
      light += chance * (green * vec3(0.18, 1.0, 0.42) + red * vec3(1.0, 0.12, 0.2));
    }
    // dt is in Earth radii; the light is per km of path.
    light *= dt * ${EARTH_KM.toFixed(1)} * 0.004 * uStrength;
    gl_FragColor = vec4(toDisplay(light), 1.0);
  }
`;

// The glow for one visit: a shell round Earth, its child, sharing Earth's
// placing (earthUniforms from station.js). update() each frame.
export function createAurora(earthUniforms, vertexShader) {
  request();
  const uniforms = {
    tAurora: { value: texture },
    uCentre: earthUniforms.uCentre,
    uRadius: earthUniforms.uRadius,
    uToEarth: earthUniforms.uToEarth,
    uStrength: { value: 0 },
  };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(earthUniforms.uRadius.value * (1 + (TOP_KM + 20) / EARTH_KM), 96, 48),
    new THREE.ShaderMaterial({
      uniforms, vertexShader, fragmentShader: auroraFragment,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }),
  );
  mesh.renderOrder = 1; // over Earth
  // Left visible until the first update(), so the dive's shader compiling
  // (station.js prepare()) takes it in too, rather than the frame it first shows.
  let last = 0;
  return {
    mesh,
    update(shownMs, now) {
      request();
      const dt = last ? now - last : 0;
      last = now;
      const on = !!texture && auroraLive(shownMs, Date.now(), data);
      uniforms.tAurora.value = texture;
      const s = uniforms.uStrength;
      s.value = THREE.MathUtils.clamp(s.value + (on ? dt : -dt) / FADE_MS, 0, 1);
      mesh.visible = s.value > 0;
    },
  };
}
