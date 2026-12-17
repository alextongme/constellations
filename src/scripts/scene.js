import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { lookKeys, keyBelongsToControl } from './look-keys.js';
import {
  EQ_TO_GAL, MAG, ABSMAG, CI, NO_DIST, SPACE_SCALE,
  equatorialToScene, starColor, starPositions, unitFromRaDec, SKY_RADIUS,
} from './sky.js';
import { DWARF_PLANETS, PLANETS, VALID_FROM, VALID_TO, lambertPhase, moonOn, planetsOn, seenFrom, sunOn } from './planets.js';
import { IN_MS, OUT_MS, flightTime } from './bodies.js';
import { STATION } from './station-data.js';
import { createVisitors } from './visitors.js';
import { createBloom } from './bloom.js';
import { everyFrame } from './frames.js';
import { finish, toLinear } from './finish.js';

// In the sky view the camera sits beside the Sun and its distance from it is
// the zoom: closer means a narrower field of view. The stars are 1000 units
// away, so moving a few units changes nothing else.
const SKY_DIST = { min: 0.2, max: 8, start: 2 };
const SPACE_DIST = { min: 40, max: 9000, start: 2600 };
const SPACE_FOV = 60;
const MODE_MS = 2600;
// YOLO mode's drift while a card is up: a slow turn (OrbitControls'
// autoRotateSpeed, about half a degree a second) and a slow push in (the share
// of the distance closed each second).
const DRIFT_TURN = 0.08;
const DRIFT_IN = 0.008;
const TURN_MS = 1200;
const DAY_MS = 86400000;
const TRAIL_DAYS = 90; // each planet's trail: where it was over this many days
const TRAIL_STEPS = 60;
// The sky's exposure, the way an eye or a camera adapts: when a lit body fills
// the view, the stars and the Milky Way behind it dim, down to the floor once
// FULL of the view is lit ground. The Sun's disc counts SUN times as much. Eyes
// adjust to brightness in about a second and to the dark more slowly; these
// are the time constants of each, in seconds, sped up from the eye's.
const EXPOSURE = { floor: 0.35, full: 0.6, sun: 3, down: 0.4, up: 1.6 };
const MOON_MIN_PX = 10; // the Moon's true width is about 7px fully zoomed out
const SUN_MIN_PX = 12;

function skyFov(distance) {
  const t = Math.log(distance / SKY_DIST.min) / Math.log(SKY_DIST.max / SKY_DIST.min);
  return 15 + 85 * Math.min(1, Math.max(0, t));
}

const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const toVec3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);

const starCommon = /* glsl */ `
  attribute vec3 aSky;
  attribute vec3 aSpace;
  attribute vec3 aColor;
  attribute float aMag;
  attribute float aAbsMag;
  attribute float aKnown;
  uniform float uMix;
  uniform float uPixelRatio;
  uniform float uZoom;
  uniform float uScale;

  // In 3D a star's brightness comes from its true luminosity and how far
  // the camera is from it: m = M + 5 log10(d / 10 parsecs). The view is
  // then exposed 4 magnitudes longer, like a camera, so that stars seen
  // from hundreds of parsecs away still show; their order is unchanged.
  float magnitude(vec4 mv) {
    float parsecs = max(length(mv.xyz) / uScale, 0.01);
    float fromHere = aAbsMag + 5.0 * (log2(parsecs) / log2(10.0) - 1.0) - 4.0;
    return mix(aMag, fromHere, uMix);
  }
  float pointSize(float m) {
    return clamp(2.6 * pow(10.0, -0.15 * (m - 6.5)) * uZoom, 1.5, 28.0);
  }
`;

// Each star is its true brightness spread by the eye's own blur (a point-spread
// shape): a tight core holding its light, and a faint wide wing that falls as
// the cube of the distance, as the light a lens or an eye scatters does. A
// star's light is the same whatever the screen, so a faint star is a small
// soft dot that no longer flickers as it drifts across the pixels, and a
// bright one burns white at its core, its colour showing in the wing.
// Lengths are in CSS pixels, grown with the zoom.
const PSF = {
  core: 0.35,     // the core's spread (a Gaussian's sigma), or more on a 1x screen (psfCore)
  wingShare: 0.5, // the share of a star's light in the wing
  wingR: 1.2,     // the wing's width
  faint: 0.0015,  // light too faint to show: where a dot is cut off
  minR: 1.5,      // a dot's radius, at least
  maxR: 22,       // and at most
  flux: 0.15,     // all the light of a star of magnitude 6.5, the faintest kept
  space: 0.4,     // the exposure in 3D, against the 4 magnitudes longer it is lengthened by (magnitude)
};
// The wing's height for each unit of a star's light: this wing holds 2 pi
// wingR^2 times its height.
const WING = PSF.wingShare / (2 * Math.PI * PSF.wingR ** 2);
// The core never narrower than 0.6 of a screen pixel, or it falls between
// them and flickers.
const psfCore = (pixelRatio) => Math.max(PSF.core, 0.6 / pixelRatio);
const glslFloat = (x) => x.toPrecision(6);

const starVertex = /* glsl */ `
  ${starCommon}
  ${toLinear}
  uniform float uExposure;
  uniform float uCore;
  varying vec3 vLight;    // the star's light, by colour
  varying float vRadius;  // the dot's radius

  void main() {
    vec3 pos = mix(aSky, aSpace, uMix);
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    // Nothing is drawn brighter than Venus at its brightest.
    float m = max(magnitude(mv), -5.0);
    float light = ${glslFloat(PSF.flux)} * pow(10.0, -0.4 * (m - 6.5)) * uExposure * mix(1.0, aKnown * ${glslFloat(PSF.space)}, uMix);
    // The colour as light, scaled so that the magnitude alone says how bright.
    vec3 c = toLinear(aColor);
    c /= dot(c, vec3(0.2126, 0.7152, 0.0722));
    vLight = c * light;
    // Out to where both the core and the wing have fallen under faint.
    float top = light * max(c.r, max(c.g, c.b));
    float core = uCore * sqrt(2.0 * log(max(top * ${glslFloat(1 - PSF.wingShare)} / (6.2831853 * uCore * uCore * ${glslFloat(PSF.faint)}), 1.0)));
    float wing = ${glslFloat(PSF.wingR)} * sqrt(max(pow(top * ${glslFloat(WING / PSF.faint)}, 2.0 / 3.0) - 1.0, 0.0));
    vRadius = clamp(max(core, wing), ${glslFloat(PSF.minR)}, ${glslFloat(PSF.maxR)});
    gl_PointSize = 2.0 * vRadius * uZoom * uPixelRatio;
    gl_Position = projectionMatrix * mv;
  }
`;

// The same stars and planets for the glow (bloom.js): only what is brighter
// than magnitude 1.5 glows, more the brighter, which is the twenty or so
// brightest stars and the bright planets. Not in 3D, where brightness is
// made up to show far stars. The rest are moved off screen.
const glowStarVertex = /* glsl */ `
  ${starCommon}
  uniform float uGlowScale; // the glow picture's size over the screen's
  uniform float uExposure;
  varying vec3 vColor;
  varying float vGlow;

  void main() {
    vec4 mv = modelViewMatrix * vec4(mix(aSky, aSpace, uMix), 1.0);
    float m = magnitude(mv);
    vGlow = clamp(0.9 * (1.5 - m), 0.0, 4.0) * (1.0 - uMix) * uExposure;
    vColor = aColor;
    gl_PointSize = max(0.3 * pointSize(m) * uPixelRatio * uGlowScale, 2.0);
    gl_Position = vGlow > 0.0 ? projectionMatrix * mv : vec4(0.0, 0.0, 2.0, 1.0);
  }
`;

const glowStarFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vGlow;

  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(vColor * vGlow * exp(-4.0 * d * d), 1.0);
  }
`;

const starFragment = /* glsl */ `
  ${finish}
  uniform float uCore;
  varying vec3 vLight;
  varying float vRadius;

  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0 * vRadius;
    if (r > vRadius) discard;
    float r2 = r * r;
    float shape = ${glslFloat(1 - PSF.wingShare)} * exp(-0.5 * r2 / (uCore * uCore)) / (6.2831853 * uCore * uCore)
      + ${glslFloat(WING)} * pow(1.0 + r2 / ${glslFloat(PSF.wingR ** 2)}, -1.5);
    shape *= 1.0 - smoothstep(0.7, 1.0, r / vRadius); // to nothing at the dot's edge
    gl_FragColor = vec4(finish(vLight * shape), 1.0);
  }
`;

const lineVertex = /* glsl */ `
  attribute vec3 aSkyA;
  attribute vec3 aSpaceA;
  attribute vec3 aSkyB;
  attribute vec3 aSpaceB;
  attribute float aEnd;
  attribute float aSeg;
  attribute float aKnown;
  uniform float uMix;
  uniform float uProgress;
  varying float vKnown;

  void main() {
    vec3 a = mix(aSkyA, aSpaceA, uMix);
    vec3 b = mix(aSkyB, aSpaceB, uMix);
    // Segment n grows from its first star to its second while uProgress
    // runs from n to n + 1, so the figure draws itself in order.
    float grow = clamp(uProgress - aSeg, 0.0, 1.0);
    vKnown = mix(1.0, aKnown, uMix);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(mix(a, b, aEnd * grow), 1.0);
  }
`;

const lineFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vKnown;

  void main() {
    gl_FragColor = vec4(uColor, uOpacity * vKnown);
  }
`;

const moonVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// The Moon: a disc facing the camera, shaded as a sphere lit from the Sun's
// direction, so its phase comes out right by itself. Lommel-Seeliger
// shading, the law for dusty ground like the Moon's, makes the full Moon
// evenly bright rather than shaded like a ball.
const moonFragment = /* glsl */ `
  uniform vec3 uSun; // the Sun's direction, in the disc's own axes
  uniform float uFade;
  uniform float uShine; // Earth's light on the night side: 1 at full Earth (new Moon), none at full Moon
  varying vec2 vUv;
  ${toLinear}
  ${finish}

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float edge = 1.0 - smoothstep(1.0 - 1.5 * fwidth(r), 1.0, r);
    if (edge <= 0.0) discard;
    vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r * r)));
    float mu0 = max(dot(n, uSun), 0.0);
    float lit = clamp(2.0 * mu0 / (mu0 + n.z + 0.001), 0.0, 1.0);
    vec3 colour = mix(toLinear(vec3(0.03, 0.035, 0.05)) * uShine, toLinear(vec3(0.95, 0.93, 0.88)), lit);
    gl_FragColor = vec4(finish(colour), edge * uFade);
  }
`;

// The Sun in the sky view: a disc darkening toward its edge, in a soft glow.
// The sky stays dark around it, so the stars it hides by day still show.
const sunFragment = /* glsl */ `
  uniform float uFade;
  varying vec2 vUv;

  void main() {
    float d = length(vUv * 2.0 - 1.0);
    float r = d * 3.0; // the plane is three Sun widths across, so 1 at the Sun's edge
    float edge = 1.0 - smoothstep(1.0 - 1.5 * fwidth(r), 1.0, r);
    vec3 disc = vec3(1.0, 0.93, 0.8) * (0.6 + 0.4 * sqrt(max(0.0, 1.0 - r * r)));
    float glow = 0.45 * exp(-2.5 * max(r - 1.0, 0.0)) * (1.0 - smoothstep(0.6, 1.0, d));
    gl_FragColor = vec4(mix(vec3(1.0, 0.78, 0.5), disc, edge), max(edge, glow) * uFade);
  }
`;

// For the glow (bloom.js): the Sun's disc, far brighter than anything else,
// and the Moon's as a black disc, so it hides what is behind it.
const sunGlowFragment = /* glsl */ `
  uniform float uFade;
  varying vec2 vUv;
  void main() {
    float r = length(vUv * 2.0 - 1.0) * 3.0;
    gl_FragColor = vec4(vec3(1.0, 0.88, 0.7) * 4.0 * (1.0 - smoothstep(0.9, 1.0, r)) * uFade, 1.0);
  }
`;

const moonBlockFragment = /* glsl */ `
  varying vec2 vUv;
  void main() {
    if (length(vUv * 2.0 - 1.0) > 1.0) discard;
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
  }
`;

const MILKY_WAY_GAIN = 2.2; // the map's brightness against the modelled band's
const MILKY_WAY_FADE_MS = 1500;
const g = EQ_TO_GAL.map((row) => `vec3(${row.map((n) => n.toFixed(10)).join(', ')})`);
const milkyWayVertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// The Milky Way. The real one is NASA's map of it from Gaia star counts
// (scripts/build-milkyway.mjs), a cube map looked up by direction. Until it
// has loaded, or if it never does, a modelled band stands in: a disk seen from
// inside, laid out in galactic coordinates so it falls where the real one does.
// uReal cross-fades from the model to the map.
const milkyWayFragment = /* glsl */ `
  varying vec3 vDir;
  uniform float uStrength;
  uniform float uReal;
  uniform float uGain;
  uniform float uExposure;
  uniform samplerCube uSky;
  ${toLinear}
  ${finish}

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

  vec3 modelled(vec3 eq) {
    vec3 gal = vec3(dot(${g[0]}, eq), dot(${g[1]}, eq), dot(${g[2]}, eq));
    float b = degrees(asin(clamp(gal.z, -1.0, 1.0))); // galactic latitude
    float l = degrees(atan(gal.y, gal.x)); // galactic longitude, 0 = the centre, in Sagittarius

    float bulge = exp(-pow(l / 30.0, 2.0));
    float width = 5.0 + 9.0 * bulge; // the band thickens toward the centre
    float band = exp(-pow(b / width, 2.0)) * (0.35 + 0.65 * exp(-pow(l / 70.0, 2.0)));
    band += 0.35 * bulge * exp(-pow(b / 10.0, 2.0));
    band *= 0.45 + 0.9 * fbm(vDir * 9.0);

    // The Great Rift: dust that splits the band from Cygnus down to Sagittarius.
    float rift = exp(-pow((b - 1.0) / 3.0, 2.0)) * smoothstep(-25.0, -5.0, l) * (1.0 - smoothstep(60.0, 85.0, l));
    band *= 1.0 - 0.7 * rift * smoothstep(0.35, 0.65, fbm(vDir * 14.0 + 3.0));

    vec3 colour = mix(vec3(0.72, 0.78, 1.0), vec3(1.0, 0.86, 0.68), bulge);
    return colour * band;
  }

  void main() {
    vec3 eq = vec3(vDir.x, -vDir.z, vDir.y); // scene axes back to equatorial
    vec3 colour = vec3(0.0);
    if (uReal < 1.0) colour = modelled(eq) * (1.0 - uReal);
    if (uReal > 0.0) colour += textureCube(uSky, eq).rgb * uGain * uReal;
    // Its brightness was set by eye as a screen's colour (step 5a), so it is
    // turned into light before the exposure: the look is unchanged at 1.
    gl_FragColor = vec4(finish(toLinear(colour * uStrength) * uExposure), 1.0);
  }
`;

export function createScene(container, labelLayer, sky, { onSelect, onTime, onBody, onLost } = {}) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(skyFov(SKY_DIST.start), window.innerWidth / window.innerHeight, 0.05, 80000);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setClearColor(0x05060a);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  // The picture itself says nothing to a screen reader; the panel carries the facts.
  renderer.domElement.setAttribute('role', 'img');
  renderer.domElement.setAttribute('aria-label', 'The night sky. Drag or use the arrow keys to look around; pick a constellation, planet or the space station from the panel.');
  container.appendChild(renderer.domElement);

  // ── Star positions in both views ──
  const count = sky.stars.length;
  const skyPos = new Float32Array(count * 3);
  const spacePos = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  const mags = new Float32Array(count);
  const absMags = new Float32Array(count);
  const known = new Float32Array(count);
  sky.stars.forEach((star, i) => {
    const { sky: s, space: p } = starPositions(star);
    skyPos.set(s, i * 3);
    spacePos.set(p, i * 3);
    colours.set(starColor(star[CI]), i * 3);
    mags[i] = star[MAG];
    absMags[i] = star[ABSMAG];
    known[i] = star[NO_DIST] ? 0 : 1;
  });

  const starGeom = new THREE.BufferGeometry();
  starGeom.setAttribute('position', new THREE.BufferAttribute(skyPos, 3));
  starGeom.setAttribute('aSky', new THREE.BufferAttribute(skyPos, 3));
  starGeom.setAttribute('aSpace', new THREE.BufferAttribute(spacePos, 3));
  starGeom.setAttribute('aColor', new THREE.BufferAttribute(colours, 3));
  starGeom.setAttribute('aMag', new THREE.BufferAttribute(mags, 1));
  starGeom.setAttribute('aAbsMag', new THREE.BufferAttribute(absMags, 1));
  starGeom.setAttribute('aKnown', new THREE.BufferAttribute(known, 1));
  const starUniforms = {
    uMix: { value: 0 },
    uPixelRatio: { value: renderer.getPixelRatio() },
    uCore: { value: psfCore(renderer.getPixelRatio()) },
    uZoom: { value: 1 },
    uScale: { value: SPACE_SCALE },
    uExposure: { value: 1 }, // the sky's exposure (see adapt below), shared with the Milky Way
  };
  const stars = new THREE.Points(starGeom, new THREE.ShaderMaterial({
    uniforms: starUniforms,
    vertexShader: starVertex,
    fragmentShader: starFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  }));
  stars.frustumCulled = false;
  scene.add(stars);

  // ── Planets, dwarf planets and the Moon, at the time shown: now, until
  // time is played. Planets share the stars' shader, so the dwarf planets,
  // all far too faint to see, are its faintest dots. In 3D they collapse
  // onto the Sun, since their orbits are far too small to see at that scale,
  // and fade out the way stars with no distance do. ──
  const skyPoint = (eq) => equatorialToScene(eq).map((c) => c * SKY_RADIUS);
  const wanderers = [...PLANETS, ...DWARF_PLANETS]; // the order planetsOn gives
  const n = wanderers.length;
  const planetColours = planetsOn(new Date()).map((p) => starColor(p.bv));
  const planetSky = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
  const planetMag = new THREE.BufferAttribute(new Float32Array(n), 1);
  const planetGeom = new THREE.BufferGeometry();
  planetGeom.setAttribute('position', planetSky);
  planetGeom.setAttribute('aSky', planetSky);
  planetGeom.setAttribute('aSpace', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  planetGeom.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(planetColours.flat()), 3));
  planetGeom.setAttribute('aMag', planetMag);
  planetGeom.setAttribute('aAbsMag', new THREE.BufferAttribute(new Float32Array(n), 1));
  planetGeom.setAttribute('aKnown', new THREE.BufferAttribute(new Float32Array(n), 1));
  const planetPoints = new THREE.Points(planetGeom, stars.material);
  planetPoints.frustumCulled = false;
  scene.add(planetPoints);

  // Trails: where each planet was over the last TRAIL_DAYS, fading with age,
  // so the movement shows even with time stopped, loops included. The points
  // are at fixed times a step apart and kept from frame to frame, so a
  // running clock works out only the new ones; the two ends are exact.
  const STEP_MS = (TRAIL_DAYS * DAY_MS) / TRAIL_STEPS;
  const SEGMENTS = TRAIL_STEPS + 1;
  const trailPos = new THREE.BufferAttribute(new Float32Array(n * SEGMENTS * 6), 3);
  const trailCol = new THREE.BufferAttribute(new Float32Array(n * SEGMENTS * 8), 4);
  for (let p = 0; p < n; p++) {
    for (let v = 0; v < SEGMENTS * 2; v++) trailCol.array.set(planetColours[p], ((p * SEGMENTS * 2) + v) * 4);
  }
  const trailGeom = new THREE.BufferGeometry();
  trailGeom.setAttribute('position', trailPos);
  trailGeom.setAttribute('color', trailCol);
  const steps = new Map(); // step number → where every planet was then
  const pointsAt = (ms) => planetsOn(new Date(ms)).map((p) => skyPoint(p.eq));
  function stepPoints(k) {
    if (!steps.has(k)) steps.set(k, pointsAt(k * STEP_MS));
    return steps.get(k);
  }
  const trails = new THREE.LineSegments(trailGeom, new THREE.LineBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  trails.frustumCulled = false;
  scene.add(trails);

  const moonUniforms = { uSun: { value: new THREE.Vector3() }, uFade: { value: 1 }, uShine: { value: 1 } };
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: moonUniforms,
    vertexShader: moonVertex,
    fragmentShader: moonFragment,
    transparent: true,
    depthWrite: false,
  }));
  moon.renderOrder = 1; // after the stars, so it hides the ones behind it
  moon.frustumCulled = false;
  scene.add(moon);
  const moonSky = new THREE.Vector3();
  const sunDir = new THREE.Vector3();
  let moonWidth = 0;
  let moonPx = 0;

  const sunUniforms = { uFade: { value: 1 } };
  const sun = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: sunUniforms,
    vertexShader: moonVertex,
    fragmentShader: sunFragment,
    transparent: true,
    depthWrite: false,
  }));
  sun.renderOrder = 1;
  sun.frustumCulled = false;
  scene.add(sun);
  const sunSky = new THREE.Vector3();
  let sunWidth = 0;
  let sunPx = 0;

  // ── The glow's own copies, on layer 1 (bloom.js): the bright stars and
  // planets, the Sun's disc, and the Moon as a black disc in front. Each is a
  // child of what it copies, so it moves and hides with it. ──
  const glowStars = new THREE.ShaderMaterial({
    uniforms: { ...starUniforms, uGlowScale: { value: 0.5 } },
    vertexShader: glowStarVertex,
    fragmentShader: glowStarFragment,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const glowCopy = (parent, copy, order) => {
    copy.layers.set(1);
    copy.frustumCulled = false;
    copy.renderOrder = order;
    parent.add(copy);
  };
  glowCopy(stars, new THREE.Points(starGeom, glowStars), 0);
  glowCopy(planetPoints, new THREE.Points(planetGeom, glowStars), 0);
  glowCopy(sun, new THREE.Mesh(sun.geometry, new THREE.ShaderMaterial({
    uniforms: sunUniforms, vertexShader: moonVertex, fragmentShader: sunGlowFragment,
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
  })), 1);
  glowCopy(moon, new THREE.Mesh(moon.geometry, new THREE.ShaderMaterial({
    vertexShader: moonVertex, fragmentShader: moonBlockFragment, transparent: true, depthTest: false, depthWrite: false,
  })), 2);
  // The bloom around bright things (bloom.js), on computers only: on a phone
  // it added more than a quarter to each frame, and doubled the Sun's close-up.
  const glow = window.matchMedia('(pointer: fine)').matches && Math.min(window.innerWidth, window.innerHeight) >= 500;
  const bloom = glow ? createBloom(renderer) : null;

  const bodyLabel = (name) => {
    const el = document.createElement('span');
    el.className = 'label label--planet';
    el.textContent = name;
    labelLayer.appendChild(el);
    return { el, at: new THREE.Vector3() };
  };
  const planetLabels = wanderers.map(bodyLabel);
  const moonLabel = bodyLabel('Moon');
  const sunSkyLabel = bodyLabel('Sun');
  const bodyLabels = { Sun: sunSkyLabel, Moon: moonLabel, ...Object.fromEntries(wanderers.map((name, i) => [name, planetLabels[i]])) };

  let time = 0;
  let dirty = true; // something changed that a moved camera would not show

  // The graphics card can drop the WebGL context (a driver reset, or too many
  // pages using it). Three.js asks for it back and rebuilds what it drew; the
  // page says what happened meanwhile, and the first frame back is drawn even
  // if nothing has moved.
  renderer.domElement.addEventListener('webglcontextlost', () => { if (onLost) onLost(true); });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    dirty = true;
    if (onLost) onLost(false);
  });
  function setTime(ms) {
    time = Math.min(VALID_TO, Math.max(VALID_FROM, ms));
    dirty = true;
    const head = planetsOn(new Date(time)).map((p, i) => {
      const at = skyPoint(p.eq);
      planetSky.array.set(at, i * 3);
      planetMag.array[i] = p.mag;
      planetLabels[i].at.fromArray(at);
      return at;
    });
    planetSky.needsUpdate = true;
    planetMag.needsUpdate = true;

    // The trail's times: its exact start, the fixed steps inside, now.
    const from = time - TRAIL_DAYS * DAY_MS;
    const first = Math.floor(from / STEP_MS) + 1;
    const last = Math.ceil(time / STEP_MS) - 1;
    for (const k of steps.keys()) if (k < first || k > last) steps.delete(k);
    const times = [from];
    const points = [pointsAt(from)];
    for (let k = first; k <= last; k++) {
      times.push(k * STEP_MS);
      points.push(stepPoints(k));
    }
    times.push(time);
    points.push(head);
    for (let p = 0; p < n; p++) {
      for (let s = 0; s < SEGMENTS; s++) {
        const v = (p * SEGMENTS + s) * 2;
        const a = Math.min(s, times.length - 2); // spare segments sit on the last point, unseen
        const b = Math.min(s + 1, times.length - 1);
        trailPos.array.set(points[a][p], v * 3);
        trailPos.array.set(points[b][p], v * 3 + 3);
        const fade = (t) => (s < times.length - 1 ? 0.4 * (1 - (time - t) / (TRAIL_DAYS * DAY_MS)) ** 1.5 : 0);
        trailCol.array[v * 4 + 3] = fade(times[a]);
        trailCol.array[v * 4 + 7] = fade(times[b]);
      }
    }
    trailPos.needsUpdate = true;
    trailCol.needsUpdate = true;

    const m = moonOn(new Date(time));
    moonSky.fromArray(skyPoint(m.eq));
    moonLabel.at.copy(moonSky);
    sunDir.fromArray(equatorialToScene(m.sunEq));
    moonWidth = THREE.MathUtils.degToRad(m.widthDeg);
    // Earthshine: Earth seen from the Moon is in the opposite phase.
    moonUniforms.uShine.value = lambertPhase(Math.PI - Math.acos(THREE.MathUtils.clamp(2 * m.lit - 1, -1, 1)));

    const s = sunOn(new Date(time));
    sunSky.fromArray(skyPoint(s.eq));
    sunSkyLabel.at.copy(sunSky);
    sunWidth = THREE.MathUtils.degToRad(s.widthDeg);
  }
  setTime(Date.now());

  // ── Constellation figures ──
  const at = (arr, i) => [arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]];
  const figures = sky.constellations.map((c) => {
    const ids = [...new Set(c.pairs.flat())].filter((i) => known[i]);
    const centroid = ids.reduce((sum, i) => sum.add(toVec3(at(spacePos, i))), new THREE.Vector3()).divideScalar(ids.length || 1);
    const labelSky = toVec3(equatorialToScene(unitFromRaDec(c.label[0], c.label[1]))).multiplyScalar(SKY_RADIUS);
    // The middle of the figure as seen from Earth: where the sky view looks.
    const skyCentre = [...new Set(c.pairs.flat())].reduce((sum, i) => sum.add(toVec3(at(skyPos, i))), new THREE.Vector3()).normalize();
    const spread = ids.map((i) => toVec3(at(spacePos, i)).length());
    return { ...c, centroid, labelSky, skyCentre, depth: Math.max(...spread) - Math.min(...spread) };
  });

  function lineGeometry(pairs) {
    const n = pairs.length * 2;
    const attrs = { aSkyA: 3, aSpaceA: 3, aSkyB: 3, aSpaceB: 3, aEnd: 1, aSeg: 1, aKnown: 1 };
    const data = Object.fromEntries(Object.entries(attrs).map(([k, size]) => [k, new Float32Array(n * size)]));
    pairs.forEach(([a, b], seg) => {
      for (let end = 0; end < 2; end++) {
        const v = seg * 2 + end;
        data.aSkyA.set(at(skyPos, a), v * 3);
        data.aSpaceA.set(at(spacePos, a), v * 3);
        data.aSkyB.set(at(skyPos, b), v * 3);
        data.aSpaceB.set(at(spacePos, b), v * 3);
        data.aEnd[v] = end;
        data.aSeg[v] = seg;
        data.aKnown[v] = known[a] * known[b];
      }
    });
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(data.aSkyA, 3));
    for (const [k, size] of Object.entries(attrs)) geom.setAttribute(k, new THREE.BufferAttribute(data[k], size));
    return geom;
  }

  function lineMaterial(colour, opacity) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uMix: starUniforms.uMix,
        uProgress: { value: 1e6 },
        uColor: { value: new THREE.Color(colour) },
        uOpacity: { value: opacity },
      },
      vertexShader: lineVertex,
      fragmentShader: lineFragment,
      transparent: true,
      depthWrite: false,
    });
  }

  const allLines = new THREE.LineSegments(lineGeometry(sky.constellations.flatMap((c) => c.pairs)), lineMaterial(0xece8df, 0.13));
  allLines.frustumCulled = false;
  scene.add(allLines);

  const hoverLines = new THREE.LineSegments(new THREE.BufferGeometry(), lineMaterial(0xece8df, 0.55));
  const pickedLines = new THREE.LineSegments(new THREE.BufferGeometry(), lineMaterial(0xffb547, 0.95));
  for (const l of [hoverLines, pickedLines]) {
    l.frustumCulled = false;
    l.visible = false;
    scene.add(l);
  }

  // ── Milky Way backdrop: always centred on the camera, so it stays at infinity ──
  const milkyWay = new THREE.Mesh(
    new THREE.SphereGeometry(30000, 64, 32),
    new THREE.ShaderMaterial({
      uniforms: { uStrength: { value: 0.2 }, uReal: { value: 0 }, uGain: { value: MILKY_WAY_GAIN }, uSky: { value: null }, uExposure: starUniforms.uExposure },
      vertexShader: milkyWayVertex,
      fragmentShader: milkyWayFragment,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      transparent: true,
    }),
  );
  milkyWay.renderOrder = -1;
  milkyWay.frustumCulled = false;
  scene.add(milkyWay);
  // The real map: six faces, about 2 MB. The model shows until they are in.
  let realSince = null;
  new THREE.CubeTextureLoader()
    .setPath(`${import.meta.env.BASE_URL}textures/milkyway/`)
    .load(['px', 'nx', 'py', 'ny', 'pz', 'nz'].map((f) => `${f}.webp`), (texture) => {
      milkyWay.material.uniforms.uSky.value = texture;
      realSince = performance.now();
    }, undefined, () => {}); // on failure the modelled band stays

  // ── Labels ──
  const labels = figures.map((f) => {
    const el = document.createElement('span');
    el.className = 'label';
    el.textContent = f.name;
    labelLayer.appendChild(el);
    return el;
  });
  const sunLabel = document.createElement('span');
  sunLabel.className = 'label label--sun';
  sunLabel.textContent = 'Sun · Earth is here too';
  labelLayer.appendChild(sunLabel);

  // ── Camera and controls ──
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  let mode = 'sky'; // or '3d', or 'close' while a body is up close
  // The close-ups are modules of their own (closeup.js for a body,
  // station.js for the space station), fetched the first time one is picked,
  // so the page starts without them. Until then nothing is up close.
  const NONE = { active: false, phase: 'off', name: null, fade: () => 0 };
  const closeups = {}; // 'body' and 'station': each a promise that its close-up is made
  let bodyClose = null;
  let station = null;
  let close = NONE; // the close-up up now: a body's, or the space station's
  let pendingBody = null; // picked, waiting for its close-up's module
  let afterLeave = null; // what to do when the flight out of a close-up lands
  let sunlit = false;
  const visitors = createVisitors(scene, reduceMotion);
  let drifting = false;
  controls.autoRotateSpeed = DRIFT_TURN;

  function loadCloseup(name) {
    const kind = name === STATION ? 'station' : 'body';
    if (closeups[kind]) return closeups[kind];
    const made = kind === 'station'
      ? import('./station.js').then(({ createStation }) => { station = createStation(renderer, reduceMotion); })
      : import('./closeup.js').then(({ createCloseup }) => {
        bodyClose = createCloseup(renderer, labelLayer, reduceMotion);
        bodyClose.sunlit = sunlit;
      });
    closeups[kind] = made.then(() => drift(drifting), (error) => {
      closeups[kind] = null; // the next pick tries again
      throw error;
    });
    return closeups[kind];
  }

  function drift(on) {
    drifting = on && !reduceMotion.matches;
    controls.autoRotate = drifting;
    if (bodyClose) bodyClose.drift(drifting);
    if (station) station.drift(drifting);
  }

  function applyLimits() {
    const limits = mode === 'sky' ? SKY_DIST : SPACE_DIST;
    controls.minDistance = limits.min;
    controls.maxDistance = limits.max;
    controls.zoomSpeed = mode === 'sky' ? 2.5 : 1.5;
  }

  // Start facing the centre of the galaxy, between Scorpius and Sagittarius.
  const galacticCentre = toVec3(equatorialToScene(unitFromRaDec(266.4, -28.9)));
  camera.position.copy(galacticCentre).multiplyScalar(-SKY_DIST.start);
  controls.target.set(0, 0, 0);
  applyLimits();

  // ── Tweens between views ──
  let tween = null;
  // Told of each camera move as it sets off, for YOLO mode's sound effects:
  // turn, in or out of a close-up, out to 3D (space) or back to the sky.
  let onMove = null;
  function moved(kind, ms) {
    if (onMove && ms > 0) onMove(kind, ms);
  }
  function currentState() {
    const offset = camera.position.clone().sub(controls.target);
    return {
      target: controls.target.clone(),
      dir: offset.clone().normalize(),
      dist: offset.length(),
      mix: starUniforms.uMix.value,
      fov: camera.fov,
    };
  }

  function animateTo(to, ms, then) {
    const from = currentState();
    if (reduceMotion.matches) ms = 0;
    tween = { from, to, start: performance.now(), ms, turn: new THREE.Quaternion().setFromUnitVectors(from.dir, to.dir), then };
    controls.enabled = false;
    moved(to.mix > from.mix + 0.01 ? 'space' : to.mix < from.mix - 0.01 ? 'sky' : 'turn', ms);
  }

  function stepTween(now) {
    const { from, to, ms, turn } = tween;
    const t = ms === 0 ? 1 : Math.min(1, flightTime(tween, now) / ms);
    const e = easeInOut(t);
    const dir = from.dir.clone().applyQuaternion(new THREE.Quaternion().slerp(turn, e));
    const dist = Math.exp(Math.log(from.dist) + (Math.log(to.dist) - Math.log(from.dist)) * e);
    controls.target.lerpVectors(from.target, to.target, e);
    camera.position.copy(controls.target).addScaledVector(dir, dist);
    camera.fov = from.fov + (to.fov - from.fov) * e;
    starUniforms.uMix.value = from.mix + (to.mix - from.mix) * e;
    camera.lookAt(controls.target);
    if (t === 1) {
      const { then } = tween;
      tween = null;
      applyLimits();
      controls.enabled = true;
      controls.update();
      if (then) then();
    }
  }

  // Where to look at a figure from: in the sky view, from the Sun toward it,
  // keeping the zoom when already in the sky; in 3D, from the side, so its
  // depth reads straight away.
  function viewOf(figure, keepZoom) {
    if (mode === 'sky') {
      const dist = keepZoom ? THREE.MathUtils.clamp(currentState().dist, SKY_DIST.min, SKY_DIST.max) : SKY_DIST.start;
      return { target: new THREE.Vector3(), dir: figure.skyCentre.clone().negate(), dist, mix: 0, fov: skyFov(dist) };
    }
    const out = figure.centroid.clone().normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const side = Math.abs(out.dot(up)) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3().crossVectors(up, out).normalize();
    const dir = side.multiplyScalar(0.94).addScaledVector(out, -0.35).normalize();
    const dist = THREE.MathUtils.clamp(figure.depth * 1.3, 300, 6000);
    return { target: figure.centroid.clone(), dir, dist, mix: 1, fov: SPACE_FOV };
  }

  // ── Picking: the figure with a line nearest the pointer ──
  const v = new THREE.Vector3();
  function toScreen(arrSky, arrSpace, i, mix, rect) {
    v.set(
      arrSky[i * 3] + (arrSpace[i * 3] - arrSky[i * 3]) * mix,
      arrSky[i * 3 + 1] + (arrSpace[i * 3 + 1] - arrSky[i * 3 + 1]) * mix,
      arrSky[i * 3 + 2] + (arrSpace[i * 3 + 2] - arrSky[i * 3 + 2]) * mix,
    ).applyMatrix4(camera.matrixWorldInverse);
    if (v.z >= 0) return null; // behind the camera
    v.applyMatrix4(camera.projectionMatrix);
    return [(v.x + 1) / 2 * rect.width, (1 - v.y) / 2 * rect.height];
  }

  function segmentDistance(p, a, b) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }

  function pickAt(x, y, threshold) {
    const rect = renderer.domElement.getBoundingClientRect();
    const mix = starUniforms.uMix.value;
    let best = -1;
    let bestDist = threshold;
    figures.forEach((f, fi) => {
      for (const [a, b] of f.pairs) {
        if (mix > 0.5 && !(known[a] && known[b])) continue;
        const pa = toScreen(skyPos, spacePos, a, mix, rect);
        const pb = toScreen(skyPos, spacePos, b, mix, rect);
        if (!pa || !pb) continue;
        const d = segmentDistance([x - rect.left, y - rect.top], pa, pb);
        if (d < bestDist) { bestDist = d; best = fi; }
      }
    });
    return best;
  }

  // ── Selection ──
  let selected = -1;
  let hovered = -1;
  let drawStart = 0;

  function showFigure(lines, index) {
    dirty = true;
    lines.geometry.dispose();
    lines.visible = index >= 0;
    lines.geometry = index >= 0 ? lineGeometry(figures[index].pairs) : new THREE.BufferGeometry();
  }

  function select(index, { turn = true } = {}) {
    pendingBody = null;
    selected = index;
    markBody(null);
    showFigure(pickedLines, index);
    drawStart = performance.now();
    labels.forEach((el, i) => el.classList.toggle('is-selected', i === index));
    if (index >= 0 && turn) animateTo(viewOf(figures[index], true), mode === 'sky' ? TURN_MS : MODE_MS);
  }

  // Planets and the Moon, picked from the list: turn the sky view to where
  // the body is at the time shown, switching out of 3D first if need be,
  // where they sit on the Sun.
  function markBody(name) {
    for (const [body, l] of Object.entries(bodyLabels)) l.el.classList.toggle('is-selected', body === name);
  }

  // Picked from the list: turn to the body, then fly up close to it. The
  // first pick of a body or the station fetches its close-up first; picking
  // anything else meanwhile drops this one.
  function goTo(name) {
    if (mode === 'close') {
      leaveClose(() => goTo(name));
      return;
    }
    const closeup = name === STATION ? station : bodyClose;
    if (!closeup) {
      pendingBody = name;
      loadCloseup(name).then(() => {
        if (pendingBody !== name) return;
        pendingBody = null;
        goTo(name);
      }, (error) => {
        if (pendingBody === name) pendingBody = null;
        console.error(error);
      });
      return;
    }
    select(-1);
    markBody(name);
    close = closeup;
    close.prepare(name, time); // built and compiled during the turn, so the dive's first frame is light
    const from3d = mode === '3d';
    mode = 'sky';
    if (onBody) onBody(name);
    // Earth is nowhere in its own sky: turn the way its view starts from.
    const at = name === STATION ? station.aim(time)
      : name === 'Earth' ? toVec3(equatorialToScene(seenFrom('Earth', new Date(time)).earth)).negate()
        : bodyLabels[name].at;
    const dist = from3d ? SKY_DIST.start : THREE.MathUtils.clamp(currentState().dist, SKY_DIST.min, SKY_DIST.max);
    animateTo({ target: new THREE.Vector3(), dir: at.clone().normalize().negate(), dist, mix: 0, fov: skyFov(dist) }, from3d ? MODE_MS : TURN_MS, () => {
      mode = 'close';
      controls.enabled = false;
      close.open(name, time, camera.fov, size.h);
      moved('in', reduceMotion.matches ? 0 : IN_MS);
    });
    tween.dive = true; // the turn before a dive: leaveClose can still call the dive off
  }

  // Out of the close-up, back to the sky facing the body, then whatever next is.
  function leaveClose(next) {
    if (mode !== 'close') {
      // Still turning toward the body: finish the turn, but stay in the sky.
      if (!tween || !tween.dive) return;
      tween.then = null;
      tween.dive = false;
      markBody(null);
      if (onBody) onBody(null);
      if (next) next();
      return;
    }
    // Already flying out: the latest ask is the one that runs on landing.
    if (close.phase === 'out') {
      if (!next && afterLeave && onBody) onBody(null); // a queued pick is called off: clear it from the list
      afterLeave = next || null;
      return;
    }
    afterLeave = next || null;
    if (onBody) onBody(null);
    close.leave(size.h, (facing, fov) => {
      const t = (fov - 15) / 85;
      const dist = SKY_DIST.min * Math.pow(SKY_DIST.max / SKY_DIST.min, THREE.MathUtils.clamp(t, 0, 1));
      controls.target.set(0, 0, 0);
      camera.position.copy(facing).multiplyScalar(-dist);
      camera.fov = skyFov(dist);
      camera.lookAt(controls.target);
      mode = 'sky';
      applyLimits();
      controls.enabled = true;
      controls.update();
      markBody(null);
      dirty = true;
      const then = afterLeave;
      afterLeave = null;
      if (then) then();
    }, () => time);
    moved('out', reduceMotion.matches ? 0 : OUT_MS);
  }

  // Back to where the page opens: the sky view, facing the centre of the galaxy.
  function home() {
    pendingBody = null;
    if (mode === 'close') {
      leaveClose(home);
      return;
    }
    select(-1);
    mode = 'sky';
    const dist = SKY_DIST.start;
    animateTo({ target: new THREE.Vector3(), dir: galacticCentre.clone().negate(), dist, mix: 0, fov: skyFov(dist) }, MODE_MS);
  }

  function setMode(next) {
    pendingBody = null;
    if (mode === 'close') {
      leaveClose(next === '3d' ? () => setMode('3d') : null);
      return;
    }
    if (next === mode) return;
    // 3D picked during the turn before a dive: the turn is about to be
    // replaced, so call the dive off first, as Back does, and its card goes.
    if (tween && tween.dive) leaveClose();
    mode = next;
    if (selected >= 0) {
      animateTo(viewOf(figures[selected], false), MODE_MS);
    } else if (mode === '3d') {
      const s = currentState();
      animateTo({ target: new THREE.Vector3(), dir: s.dir, dist: SPACE_DIST.start, mix: 1, fov: SPACE_FOV }, MODE_MS);
    } else {
      const dir = camera.position.clone().normalize();
      animateTo({ target: new THREE.Vector3(), dir, dist: SKY_DIST.start, mix: 0, fov: skyFov(SKY_DIST.start) }, MODE_MS);
    }
  }

  // A tap or click that didn't drag picks a figure. Touch gets a bigger target.
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || tween || mode === 'close') return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moved < 6 && performance.now() - down.t < 500) {
      const index = pickAt(e.clientX, e.clientY, e.pointerType === 'mouse' ? 18 : 32);
      if (index >= 0) {
        select(index, { turn: false });
        if (onSelect) onSelect(index);
      }
    }
    down = null;
  });

  let pointer = null;
  let pointerMoved = false;
  renderer.domElement.addEventListener('pointermove', (e) => {
    pointer = e.pointerType === 'mouse' && e.buttons === 0 ? { x: e.clientX, y: e.clientY } : null;
    pointerMoved = true;
  });
  renderer.domElement.addEventListener('pointerleave', () => { pointer = null; });

  // Arrow keys look around, unless a control such as the list wants them.
  const spherical = new THREE.Spherical();
  window.addEventListener('keydown', (e) => {
    if (!lookKeys.has(e.code) || keyBelongsToControl(e.target) || tween || mode === 'close') return;
    e.preventDefault();
    const step = (camera.fov / 70) * 0.06;
    const offset = camera.position.clone().sub(controls.target);
    spherical.setFromVector3(offset);
    if (e.code === 'ArrowLeft') spherical.theta += step;
    if (e.code === 'ArrowRight') spherical.theta -= step;
    if (e.code === 'ArrowUp') spherical.phi += step;
    if (e.code === 'ArrowDown') spherical.phi -= step;
    spherical.makeSafe();
    camera.position.copy(controls.target).add(offset.setFromSpherical(spherical));
  });

  // ── The open sky: the panel covers part of the screen, so the view is
  // centred in what is left beside or above it. The projection is shifted
  // rather than the camera turned, so labels and picking follow for free.
  const inset = { x: 0, y: 0 };
  const insetTarget = { x: 0, y: 0 };
  function setInset(left, bottom) {
    insetTarget.x = left / 2;
    insetTarget.y = bottom / 2;
    if (reduceMotion.matches) Object.assign(inset, insetTarget);
  }
  function applyInset() {
    inset.x += (insetTarget.x - inset.x) * 0.15;
    inset.y += (insetTarget.y - inset.y) * 0.15;
    if (Math.abs(inset.x - insetTarget.x) < 0.5) inset.x = insetTarget.x;
    if (Math.abs(inset.y - insetTarget.y) < 0.5) inset.y = insetTarget.y;
    if (inset.x || inset.y) camera.setViewOffset(size.w, size.h, -inset.x, inset.y, size.w, size.h);
    else camera.clearViewOffset();
  }

  // ── Frame loop ──
  const size = { w: window.innerWidth, h: window.innerHeight };
  // Style writes make the browser restyle the page, so a label is only
  // touched when its value changes.
  function put(el, opacity, transform) {
    if (el.shownOpacity !== opacity) el.style.opacity = el.shownOpacity = opacity;
    if (transform && el.shownTransform !== transform) el.style.transform = el.shownTransform = transform;
  }
  function placeLabels(now) {
    const mix = starUniforms.uMix.value;
    const sky = 1 - close.fade(); // the sky's labels fade out in a close-up
    figures.forEach((f, i) => {
      const el = labels[i];
      const show = (i === selected ? 1 : 1 - mix) * sky;
      v.copy(f.labelSky).lerp(f.centroid, mix).applyMatrix4(camera.matrixWorldInverse);
      if (show < 0.02 || v.z >= 0) { put(el, '0'); return; }
      v.applyMatrix4(camera.projectionMatrix);
      put(el, String(show), `translate(${((v.x + 1) / 2) * size.w}px, ${((1 - v.y) / 2) * size.h}px) translate(-50%, -50%)`);
    });
    for (const { el, at: p } of Object.values(bodyLabels)) {
      v.copy(p).applyMatrix4(camera.matrixWorldInverse);
      if (mix > 0.98 || v.z >= 0) { put(el, '0'); continue; }
      v.applyMatrix4(camera.projectionMatrix);
      const gap = el === moonLabel.el ? moonPx / 2 + 6 : el === sunSkyLabel.el ? sunPx / 2 + 6 : 12;
      put(el, String((1 - mix) * sky), `translate(${((v.x + 1) / 2) * size.w}px, ${((1 - v.y) / 2) * size.h}px) translate(${gap}px, -50%)`);
    }
    v.set(0, 0, 0).applyMatrix4(camera.matrixWorldInverse);
    if (mix < 0.5 || v.z >= 0) {
      put(sunLabel, '0');
    } else {
      v.applyMatrix4(camera.projectionMatrix);
      put(sunLabel, String((mix - 0.5) * 2 * sky), `translate(${((v.x + 1) / 2) * size.w}px, ${((1 - v.y) / 2) * size.h}px) translate(-50%, -50%)`);
    }
  }

  // ── Time: stopped at now until played, in days of sky per second ──
  let playing = false;
  let rate = 7;
  let lastFrame = performance.now();

  // The Moon faces the camera at its true width, or MOON_MIN_PX if that is smaller.
  const turnBack = new THREE.Quaternion();
  function placeMoon() {
    const mix = starUniforms.uMix.value;
    moon.visible = mix < 0.98 && !close.active;
    moon.position.copy(moonSky).multiplyScalar(1 - mix);
    moon.lookAt(camera.position);
    const d = camera.position.distanceTo(moon.position);
    const perPixel = (2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / size.h;
    const width = Math.max(d * moonWidth, MOON_MIN_PX * perPixel);
    moon.scale.set(width, width, 1);
    moonPx = width / perPixel;
    moonUniforms.uSun.value.copy(sunDir).applyQuaternion(turnBack.copy(moon.quaternion).invert());
    moonUniforms.uFade.value = 1 - mix;
  }

  // The Sun the same way, in a glow three times its width.
  function placeSun() {
    const mix = starUniforms.uMix.value;
    sun.visible = mix < 0.98 && !close.active;
    sun.position.copy(sunSky).multiplyScalar(1 - mix);
    sun.lookAt(camera.position);
    const d = camera.position.distanceTo(sun.position);
    const perPixel = (2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / size.h;
    const width = Math.max(d * sunWidth, SUN_MIN_PX * perPixel);
    sun.scale.set(width * 3, width * 3, 1);
    sunPx = width / perPixel;
    sunUniforms.uFade.value = 1 - mix;
  }

  const lastView = new THREE.Matrix4();
  const lastProjection = new THREE.Matrix4();

  // How much of the close-up's view is lit ground, 0 to 1: a grid of rays
  // through the view, each tested against the body's ball. The close-up says
  // where the body is, how big, and where the Sun is (its glare).
  const GRID = [12, 8];
  const ray = new THREE.Vector3();
  const fromBody = new THREE.Vector3();
  const ground = new THREE.Vector3();
  function litShare() {
    const glare = close.active ? close.glare : null;
    if (!glare) return 0;
    const cam = close.camera;
    fromBody.copy(cam.position).sub(glare.centre);
    const c = fromBody.lengthSq() - glare.radius * glare.radius;
    let lit = 0;
    for (let i = 0; i < GRID[0]; i++) {
      for (let j = 0; j < GRID[1]; j++) {
        ray.set(((i + 0.5) / GRID[0]) * 2 - 1, ((j + 0.5) / GRID[1]) * 2 - 1, 0.5).unproject(cam).sub(cam.position).normalize();
        const b = fromBody.dot(ray);
        const d = b * b - c;
        if (d <= 0 || -b - Math.sqrt(d) <= 0) continue;
        if (glare.star) { lit += EXPOSURE.sun; continue; }
        ground.copy(fromBody).addScaledVector(ray, -b - Math.sqrt(d)).divideScalar(glare.radius);
        lit += THREE.MathUtils.smoothstep(ground.dot(glare.sun), -0.02, 0.15);
      }
    }
    return lit / (GRID[0] * GRID[1]);
  }
  // Eases the exposure toward what the view calls for; true while it moves.
  function adapt(dt) {
    const exposure = starUniforms.uExposure;
    const goal = 1 - (1 - EXPOSURE.floor) * Math.min(1, litShare() / EXPOSURE.full);
    if (reduceMotion.matches) exposure.value = goal;
    else exposure.value += (goal - exposure.value) * (1 - Math.exp(-dt / (goal < exposure.value ? EXPOSURE.down : EXPOSURE.up)));
    if (Math.abs(goal - exposure.value) < 0.002) exposure.value = goal;
    return exposure.value !== goal;
  }

  function frame(now) {
    // A hidden page's frames come a second apart at worst, so it may take a
    // bigger step; a visible one never jumps more than a tenth of a second.
    const dt = Math.min(document.hidden ? 1 : 0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    if (playing) {
      setTime(time + dt * rate * DAY_MS);
      if (time >= VALID_TO) playing = false;
      if (onTime) onTime(time, playing);
    }
    if (tween) {
      stepTween(now);
    } else if (mode !== 'close') {
      controls.rotateSpeed = mode === 'sky' ? -0.4 * (camera.fov / 70) : 0.5;
      if (drifting) {
        const offset = camera.position.clone().sub(controls.target);
        const dist = Math.max(controls.minDistance, offset.length() * Math.exp(-DRIFT_IN * dt));
        camera.position.copy(controls.target).addScaledVector(offset.normalize(), dist);
      }
      controls.update(dt);
      if (mode === 'sky') camera.fov = skyFov(camera.position.distanceTo(controls.target));
    }
    applyInset();
    // In a close-up the sky turns and zooms with the close-up's camera.
    if (close.active) close.update(now, size, inset);
    if (close.active) {
      camera.quaternion.copy(close.camera.quaternion);
      camera.fov = close.camera.fov;
    }
    camera.updateProjectionMatrix();
    starUniforms.uZoom.value = Math.sqrt(Math.min(2, Math.max(0.8, 60 / camera.fov)));
    milkyWay.position.copy(camera.position);
    if (realSince !== null) {
      const t = reduceMotion.matches ? 1 : Math.min(1, (performance.now() - realSince) / MILKY_WAY_FADE_MS);
      milkyWay.material.uniforms.uReal.value = t * t * (3 - 2 * t);
    }
    // The Milky Way and the figures fade a little in 3D, where the stars are the subject.
    milkyWay.material.uniforms.uStrength.value = 0.2 - 0.08 * starUniforms.uMix.value;
    allLines.material.uniforms.uOpacity.value = (0.13 - 0.06 * starUniforms.uMix.value) * (1 - close.fade());
    // Trails sit on the sky sphere, which means nothing in 3D: gone by halfway.
    trails.material.opacity = Math.max(0, 1 - 2 * starUniforms.uMix.value);
    trails.visible = trails.material.opacity > 0 && !close.active;
    planetPoints.visible = !close.active;

    let drawing = false; // the picked figure still drawing itself
    if (selected >= 0) {
      const segments = figures[selected].pairs.length;
      const perSecond = Math.max(segments / 1.6, 8);
      const progress = reduceMotion.matches ? 1e6 : ((now - drawStart) / 1000) * perSecond;
      pickedLines.material.uniforms.uProgress.value = progress;
      drawing = progress < segments + 1;
    }

    camera.updateMatrixWorld();
    const adapting = adapt(dt);
    const visiting = visitors.update(now, camera, size.h, !tween && (close.phase === 'off' || close.phase === 'on'));
    const moved = !camera.matrixWorld.equals(lastView) || !camera.projectionMatrix.equals(lastProjection);

    // The figure under the pointer, worked out again only when the pointer
    // or the view has moved.
    let next = hovered;
    if (!pointer || tween || mode === 'close') next = -1;
    else if (pointerMoved || moved) next = pickAt(pointer.x, pointer.y, 18);
    pointerMoved = false;
    if (next !== hovered) {
      hovered = next;
      showFigure(hoverLines, hovered === selected ? -1 : hovered);
      renderer.domElement.style.cursor = hovered >= 0 ? 'pointer' : '';
      labels.forEach((el, i) => el.classList.toggle('is-hover', i === hovered));
    }

    // When nothing moves or changes, the last frame still stands: skip it.
    // Out of sight nothing is drawn either; the first frame back catches up.
    if (document.hidden || !(moved || dirty || tween || playing || close.active || drawing || visiting || adapting)) return;
    dirty = false;
    lastView.copy(camera.matrixWorld);
    lastProjection.copy(camera.projectionMatrix);

    placeMoon();
    placeSun();
    placeLabels(now);
    renderer.render(scene, camera);
    if (close.active) {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(close.scene, close.camera);
      renderer.autoClear = true;
    }
    // The glow: in the sky view, and in the Sun's close-up.
    if (bloom && (starUniforms.uMix.value < 0.999 || close.name === 'Sun')) {
      bloom.begin();
      camera.layers.set(1);
      renderer.render(scene, camera);
      camera.layers.set(0);
      if (close.active) {
        close.camera.layers.set(1);
        renderer.render(close.scene, close.camera);
        close.camera.layers.set(0);
      }
      bloom.end();
    }
  }
  everyFrame(frame);

  window.addEventListener('resize', () => {
    size.w = window.innerWidth;
    size.h = window.innerHeight;
    camera.aspect = size.w / size.h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    starUniforms.uPixelRatio.value = renderer.getPixelRatio();
    starUniforms.uCore.value = psfCore(renderer.getPixelRatio());
    renderer.setSize(size.w, size.h);
    if (bloom) bloom.setSize();
    dirty = true;
  });

  return {
    select,
    goTo,
    leaveClose,
    setMode,
    drift,
    set sunlit(on) {
      sunlit = on;
      if (bodyClose) bodyClose.sunlit = on;
    },
    // Now and then something crosses the sky (YOLO mode).
    set visitors(on) { visitors.on = on; },
    setInset,
    home,
    set onMove(fn) { onMove = fn; },
    get mode() { return mode; },
    // Nothing on its way anywhere: no turn under way, no close-up flying in or out.
    get settled() { return !pendingBody && !tween && (close.phase === 'off' || close.phase === 'on'); },
    get time() { return time; },
    get playing() { return playing; },
    play(on) {
      playing = on && time < VALID_TO;
      if (onTime) onTime(time, playing);
    },
    setRate(days) { rate = days; },
    resetTime() {
      setTime(Date.now());
      if (onTime) onTime(time, playing);
    },
  };
}
