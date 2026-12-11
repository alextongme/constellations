import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { equatorialToScene } from './sky.js';
import { seenFrom } from './planets.js';
import { BODIES, MOONS, axes, daysFromJ2000, speedUp, systemAt } from './bodies.js';

// The close-up: one body at the middle of its own small scene, drawn over
// the sky. Lengths are in the body's equator radius. The camera arrives from
// Earth's side, so the first view is lit the way it is from here; then drag
// goes round it. The sky behind is the real one: the stars are so far away
// that they sit in the same places seen from any planet.
const FOV = 30;
const IN_MS = 2600;
const OUT_MS = 1600;
const MOON_MIN_PX = 4; // small moons are drawn at least this wide, so they show
const RAD = Math.PI / 180;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const toScene = (eq) => new THREE.Vector3(...equatorialToScene(eq));

const STAR = 0, ROCK = 1, CLOUD = 2, MARS = 3, BANDS = 4, ICE = 5;

// The surfaces are drawn, not photographed: colours and patterns in the
// style of each body, so its spin shows. Shape, tilt, spin and light are real.
const LOOKS = {
  Sun: { style: STAR },
  Moon: { style: ROCK, a: [0.25, 0.25, 0.26], b: [0.68, 0.67, 0.64] },
  Mercury: { style: ROCK, a: [0.42, 0.39, 0.36], b: [0.62, 0.58, 0.54] },
  Venus: { style: CLOUD, a: [0.82, 0.74, 0.55], b: [0.97, 0.93, 0.8], rim: [0.9, 0.85, 0.7] },
  Mars: { style: MARS, a: [0.42, 0.2, 0.11], b: [0.78, 0.43, 0.24], rim: [0.75, 0.55, 0.45] },
  Jupiter: { style: BANDS, a: [0.6, 0.44, 0.33], b: [0.95, 0.9, 0.82], band: 22, spot: true, rim: [0.7, 0.75, 0.9] },
  Saturn: { style: BANDS, a: [0.78, 0.66, 0.46], b: [0.94, 0.87, 0.7], band: 16, rim: [0.85, 0.8, 0.65] },
  Uranus: { style: ICE, a: [0.55, 0.8, 0.84], b: [0.68, 0.9, 0.92], clouds: 0.2, rim: [0.7, 0.9, 0.95] },
  Neptune: { style: ICE, a: [0.2, 0.35, 0.8], b: [0.36, 0.52, 0.94], clouds: 0.75, rim: [0.5, 0.65, 1.0] },
  Ceres: { style: ROCK, a: [0.2, 0.2, 0.2], b: [0.42, 0.41, 0.4] },
  Pluto: { style: ROCK, a: [0.42, 0.24, 0.16], b: [0.9, 0.84, 0.74] },
  Haumea: { style: ROCK, a: [0.74, 0.75, 0.78], b: [0.93, 0.94, 0.96] },
  Makemake: { style: ROCK, a: [0.66, 0.5, 0.4], b: [0.9, 0.8, 0.7] },
  Eris: { style: ROCK, a: [0.84, 0.84, 0.85], b: [0.97, 0.97, 0.97] },
};
const MOON_COLOURS = {
  Phobos: [0.36, 0.33, 0.3], Deimos: [0.48, 0.44, 0.4], Titan: [0.86, 0.62, 0.32], Triton: [0.86, 0.8, 0.78],
  Io: [0.9, 0.8, 0.42], Europa: [0.86, 0.8, 0.7], Ganymede: [0.6, 0.56, 0.5], Callisto: [0.42, 0.38, 0.33],
  Ariel: [0.72, 0.71, 0.7], Umbriel: [0.42, 0.41, 0.4], Titania: [0.62, 0.6, 0.58], Oberon: [0.56, 0.52, 0.5],
  Charon: [0.62, 0.6, 0.58],
};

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
  uniform vec3 uA;
  uniform vec3 uB;
  uniform vec3 uRim;
  uniform float uBand;
  uniform float uClouds;
  uniform float uPolar;    // pole radius over equator radius
  uniform float uRinged;
  varying vec3 vLocal;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  ${noise}
  ${rings}

  void main() {
    vec3 p = normalize(vLocal);
    vec3 n = normalize(vNormalW);
    vec3 v = normalize(cameraPosition - vPosW);
    float mu = max(dot(n, v), 0.0);
    float lat = asin(clamp(p.y, -1.0, 1.0));
    vec3 col;

  #if STYLE == ${STAR}
    // Granules, and sunspots in the two belts where they form.
    float spots = smoothstep(0.64, 0.7, fbm(p * 4.0 + 17.0)) * smoothstep(0.08, 0.14, abs(p.y)) * (1.0 - smoothstep(0.5, 0.58, abs(p.y)));
    col = vec3(1.0, 0.84, 0.58) * (0.45 + 0.55 * mu) * (0.86 + 0.28 * fbm(p * 46.0));
    col = mix(col, vec3(1.0, 0.97, 0.9), 0.5 * mu * mu);
    col *= 1.0 - 0.85 * spots;
    gl_FragColor = vec4(col, 1.0);
    return;
  #endif

  #if STYLE == ${ROCK}
    float maria = smoothstep(0.47, 0.58, fbm(p * 1.8 + 3.0));
    col = mix(uB, uA, maria) * (0.72 + 0.5 * fbm(p * 14.0)) + 0.1 * smoothstep(0.62, 0.74, fbm(p * 7.0 + 31.0));
  #elif STYLE == ${CLOUD}
    col = mix(uA, uB, fbm(vec3(p.x * 2.0, p.y * 6.0, p.z * 2.0) + fbm(p * 3.0)));
  #elif STYLE == ${MARS}
    col = mix(uB, uA, smoothstep(0.45, 0.62, fbm(p * 2.4 + 5.0))) * (0.84 + 0.32 * fbm(p * 12.0));
    col = mix(col, vec3(0.93, 0.92, 0.9), smoothstep(0.9, 0.94, abs(p.y) + 0.05 * (fbm(p * 9.0) - 0.5)));
  #elif STYLE == ${BANDS}
    float b = sin(lat * uBand + (fbm(p * 3.0 + 9.0) - 0.5) * 2.5);
    float fine = fbm(vec3(p.x * 4.0, p.y * 40.0, p.z * 4.0));
    col = mix(uA, uB, clamp(0.5 + 0.35 * b + 0.3 * (fine - 0.5), 0.0, 1.0));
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

    float mu0 = dot(n, uSun);
  #if STYLE == ${ROCK}
    // Dusty ground (Lommel-Seeliger), as for the Moon in the sky.
    float m0 = max(mu0, 0.0);
    float light = clamp(1.6 * m0 / (m0 + mu + 0.001), 0.0, 1.0);
  #else
    float light = pow(max(mu0, 0.0), 0.8) * (0.62 + 0.38 * mu);
    col += uRim * pow(1.0 - mu, 4.0) * clamp(mu0 + 0.25, 0.0, 1.0) * 0.5;
  #endif

    // The rings' shadow on the planet: where the line to the Sun crosses them.
    if (uRinged > 0.5 && abs(uSunLocal.y) > 0.0001) {
      vec3 P = vec3(p.x, p.y * uPolar, p.z);
      float t = -P.y / uSunLocal.y;
      if (t > 0.0) light *= 1.0 - 0.8 * ringDensity(length((P + t * uSunLocal).xz));
    }
    gl_FragColor = vec4(col * light + col * 0.012, 1.0);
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
    gl_FragColor = vec4(colour * lit * (1.0 - 0.92 * shadow), d);
  }
`;

const glowVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// The Sun's glow, faked: a soft ring of light just past its edge.
const glowFragment = /* glsl */ `
  varying vec2 vUv;
  void main() {
    float r = length(vUv * 2.0 - 1.0) * 4.0; // 1 at the Sun's edge
    float glow = r < 1.0 ? 0.0 : 0.5 * exp(-2.4 * (r - 1.0)) * (1.0 - smoothstep(3.0, 4.0, r));
    gl_FragColor = vec4(vec3(1.0, 0.75, 0.45) * glow, 1.0);
  }
`;

const moonFragment = /* glsl */ `
  uniform vec3 uSun;
  uniform vec3 uColour;
  varying vec3 vNormalW;
  void main() {
    gl_FragColor = vec4(uColour * (max(dot(normalize(vNormalW), uSun), 0.0) + 0.015), 1.0);
  }
`;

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

  const sunW = new THREE.Vector3(1, 0, 0);
  const sunLocal = new THREE.Vector3();
  const turnBack = new THREE.Quaternion();
  const basis = new THREE.Matrix4();
  const v = new THREE.Vector3();

  let body = null; // { name, R, mesh, uniforms, moons, extras, earth, startMs, startReal, speed, frame }
  let move = null; // the camera's flight in or out
  let phase = 'off';

  function sphereMaterial(look, b) {
    const k = b.polar / b.eq;
    const j = (b.eq2 || b.eq) / b.eq;
    return new THREE.ShaderMaterial({
      defines: { STYLE: look.style, ...(look.spot ? { SPOT: 1 } : {}) },
      uniforms: {
        uSun: { value: sunW },
        uSunLocal: { value: sunLocal },
        uA: { value: new THREE.Vector3(...(look.a || [1, 1, 1])) },
        uB: { value: new THREE.Vector3(...(look.b || [1, 1, 1])) },
        uRim: { value: new THREE.Vector3(...(look.rim || [0, 0, 0])) },
        uBand: { value: look.band || 0 },
        uClouds: { value: look.clouds || 0 },
        uPolar: { value: k },
        uRinged: { value: b.rings ? 1 : 0 },
        uInvScale2: { value: new THREE.Vector3(1, 1 / (k * k), 1 / (j * j)) },
      },
      vertexShader: bodyVertex,
      fragmentShader: bodyFragment,
    });
  }

  function build(name) {
    const b = BODIES[name];
    const k = b.polar / b.eq;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64), sphereMaterial(LOOKS[name], b));
    // x is the prime meridian, y the pole, z the other way along the
    // equator: Haumea's long axis lies along x.
    mesh.scale.set(1, k, (b.eq2 || b.eq) / b.eq);
    scene.add(mesh);
    const extras = [];

    // The spin axis, poking out at both poles.
    const tip = 1 + 0.4 / k;
    const axis = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -tip, 0), new THREE.Vector3(0, tip, 0)]),
      new THREE.LineBasicMaterial({ color: 0xece8df, transparent: true, opacity: 0.35 }),
    );
    mesh.add(axis);

    let frame = 1;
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
      extras.push(ring);
      frame = outer * 1.05;
    }

    if (name === 'Sun') {
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShaderMaterial({
        vertexShader: glowVertex, fragmentShader: glowFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      glow.renderOrder = 2;
      scene.add(glow);
      extras.push(glow);
    }

    // One full turn of each moon, and of Pluto round the point it and
    // Charon share, drawn as faint lines.
    const turn = (m, pick) => {
      const points = [];
      for (let s = 0; s <= 256; s++) points.push(toScene(pick(systemAt(name, (s / 256) * m.days * 86400000 + Date.UTC(2026, 11, 10)))).divideScalar(b.eq));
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
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
        uniforms: { uSun: { value: sunW }, uColour: { value: new THREE.Vector3(...MOON_COLOURS[m.name]) }, uInvScale2: { value: new THREE.Vector3(1, 1, 1) } },
        vertexShader: bodyVertex,
        fragmentShader: moonFragment,
      }));
      scene.add(sphere);
      const orbit = turn(m, (sys) => sys.moons[i]);
      const el = document.createElement('span');
      el.className = 'label label--planet';
      el.textContent = m.name;
      labelLayer.appendChild(el);
      return { m, sphere, orbit, el };
    });
    const reach = Math.max(frame, ...moons.map(({ m }) => Math.hypot(...m.r) / b.eq));
    return { name, R: b.eq, mesh, moons, extras, frame, reach, offset };
  }

  function dispose() {
    if (!body) return;
    const gone = [body.mesh, ...body.extras, ...body.moons.flatMap((x) => [x.sphere, x.orbit])];
    for (const o of gone) {
      o.traverse((c) => {
        if (c.geometry) c.geometry.dispose();
        if (c.material) c.material.dispose();
      });
      o.removeFromParent();
    }
    for (const { el } of body.moons) el.remove();
    body = null;
  }

  // The distance at which the body looks the size it does in the sky view: its
  // true size, or a dot a few pixels across if that is smaller.
  function skyDistance(ms, fov, height) {
    const truly = body.R / seenFrom(body.name, new Date(ms)).km;
    const dot = (2.5 / height) * fov * RAD;
    return 1 / Math.tan(Math.max(truly, dot));
  }

  const nowMs = () => (body ? body.startMs + (performance.now() - body.startReal) * body.speed : 0);
  const earthDir = (ms) => toScene(seenFrom(body.name, new Date(ms)).earth).normalize();

  function fly(to, ms, done) {
    const from = { dir: camera.position.clone().normalize(), dist: camera.position.length(), fov: camera.fov };
    move = { from, to, start: performance.now(), ms: reduceMotion.matches ? 0 : ms, done };
  }

  // Fly in from where the body sits in the sky, on Earth's side of it.
  function open(name, skyMs, fov, height) {
    dispose();
    body = build(name);
    body.startMs = skyMs;
    body.startReal = performance.now();
    body.speed = reduceMotion.matches ? 0 : speedUp(name);
    body.skyFov = fov;
    controls.enabled = false;
    controls.minDistance = (name === 'Sun' ? 1.6 : 1.25) + body.offset;
    const near = body.frame / Math.sin(FOV * 0.3 * RAD);
    controls.maxDistance = Math.max(near * 4, body.reach * 4);
    const dir = earthDir(skyMs);
    camera.position.copy(dir).multiplyScalar(skyDistance(skyMs, fov, height));
    camera.fov = fov;
    camera.lookAt(0, 0, 0);
    phase = 'in';
    fly({ dir, dist: near, fov: FOV }, IN_MS, () => {
      phase = 'on';
      controls.target.set(0, 0, 0);
      controls.enabled = true;
      controls.update();
    });
  }

  // Back out to the sky: swing round to Earth's side and shrink to a dot.
  // done gets the way the camera faces and the field of view at the end.
  function leave(height, done) {
    if (!body || phase === 'out') return;
    controls.enabled = false;
    phase = 'out';
    const ms = nowMs();
    fly({ dir: earthDir(ms), dist: skyDistance(ms, body.skyFov, height), fov: body.skyFov }, OUT_MS, () => {
      const facing = camera.getWorldDirection(new THREE.Vector3());
      const fov = camera.fov;
      phase = 'off';
      dispose();
      done(facing, fov);
    });
  }

  const slerp = new THREE.Quaternion();
  function stepFlight(now) {
    const { from, to, start, ms, done } = move;
    const t = ms === 0 ? 1 : Math.min(1, (now - start) / ms);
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

  // How far into the close-up the view is, 0 to 1: the sky's labels and
  // lines fade as it grows.
  function fade(now) {
    if (phase === 'off') return 0;
    if (!move) return 1;
    const t = move.ms === 0 ? 1 : Math.min(1, (now - move.start) / move.ms);
    return phase === 'in' ? t : 1 - t;
  }

  function update(now, size, inset) {
    if (!body) return;
    if (move) stepFlight(now);
    else if (phase === 'on') controls.update();
    if (!body) return; // the flight out just ended

    const ms = nowMs();
    const ax = axes(body.name, daysFromJ2000(ms));
    basis.makeBasis(toScene(ax.x), toScene(ax.z), toScene(ax.y).negate());
    body.mesh.quaternion.setFromRotationMatrix(basis);
    const sys = systemAt(body.name, ms);
    body.mesh.position.copy(toScene(sys.body)).divideScalar(body.R);
    const seen = seenFrom(body.name, new Date(ms));
    if (seen.sun) sunW.copy(toScene(seen.sun)).normalize();
    sunLocal.copy(sunW).applyQuaternion(turnBack.copy(body.mesh.quaternion).invert());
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

    const perPixel = (2 * Math.tan((camera.fov * RAD) / 2)) / size.h;
    const show = fade(now);
    const centre = body.mesh.position;
    body.moons.forEach(({ m, sphere, el }, i) => {
      sphere.position.copy(toScene(sys.moons[i])).divideScalar(body.R);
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
    get name() { return body ? body.name : null; },
    get active() { return phase !== 'off'; },
    get phase() { return phase; },
  };
}
