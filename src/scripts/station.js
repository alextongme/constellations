import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { equatorialToScene } from './sky.js';
import { sunOn } from './planets.js';
import { EARTH_KM, STATION_KM, earthTurn, stationAt, stationOrbit } from './station-data.js';
import { IN_MS, OUT_MS } from './closeup.js';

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

const earthFragment = /* glsl */ `
  uniform sampler2D tDay;
  uniform sampler2D tNight;
  uniform sampler2D tClouds;
  uniform float uMaps;     // 1 once the maps have loaded
  uniform vec3 uCentre;    // Earth's centre
  uniform vec3 uSun;       // toward the Sun
  uniform mat3 uToEarth;   // a direction in the scene to one fixed to the ground
  varying vec3 vPosW;

  vec3 toDisplay(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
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
    vec3 airBlue = vec3(0.32, 0.56, 1.0);
    vec3 dusk = vec3(1.0, 0.45, 0.18);
    if (ground) {
      vec3 n = normalize(ro + rd * t);
      vec3 e = uToEarth * n;
      vec2 uv = vec2(0.5 + atan(e.y, e.x) / 6.2831853, 0.5 + asin(clamp(e.z, -1.0, 1.0)) / 3.1415927);
      float mu = dot(n, uSun);
      vec3 day = uMaps > 0.5 ? texture2D(tDay, uv).rgb : vec3(0.02, 0.05, 0.12);
      float cloud = uMaps > 0.5 ? texture2D(tClouds, uv).r : 0.0;
      vec3 lights = uMaps > 0.5 ? texture2D(tNight, uv).rgb : vec3(0.0);
      float lit = smoothstep(-0.02, 0.12, mu) * max(mu, 0.0) + 0.02 * smoothstep(-0.1, 0.05, mu);
      vec3 colour = mix(day, vec3(0.92), cloud) * lit * 1.15;
      colour += lights * (1.0 - smoothstep(-0.12, 0.04, mu)) * (1.0 - 0.85 * cloud) * 0.7;
      // Air between the eye and the ground: thicker toward the edge.
      float slant = 1.0 - max(dot(n, -rd), 0.0);
      float haze = pow(slant, 3.0);
      vec3 tint = mix(dusk, airBlue, smoothstep(-0.05, 0.3, mu));
      colour = mix(colour, tint * smoothstep(-0.15, 0.2, mu) * 0.6, haze * 0.7);
      gl_FragColor = vec4(toDisplay(colour), 1.0);
    } else {
      // The glow at the edge: brightest low down, lit where the Sun is up.
      vec3 p = normalize(ro + rd * max(-b, 0.0));
      float mu = dot(p, uSun);
      float height = (closest - 1.0) / (top - 1.0);
      float glow = exp(-height * 4.0) * smoothstep(1.0, 0.75, height);
      vec3 tint = mix(dusk, airBlue, smoothstep(-0.05, 0.3, mu));
      float a = glow * smoothstep(-0.18, 0.12, mu) * 0.9;
      gl_FragColor = vec4(toDisplay(tint * 0.8), clamp(a, 0.0, 1.0));
    }
#endif
  }
`;

// The station, after its real layout (NASA's assembly drawings): x is the
// way it flies, y away from Earth, z along the truss. Sizes in metres.
function buildStation() {
  const group = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xd8d5cc, roughness: 0.65, metalness: 0.1 });
  const grey = new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.5, metalness: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a3a3c, roughness: 0.6, metalness: 0.3 });
  const gold = new THREE.MeshStandardMaterial({ color: 0x8a5a26, roughness: 0.32, metalness: 0.55, side: THREE.DoubleSide });
  const blue = new THREE.MeshStandardMaterial({ color: 0x23324f, roughness: 0.35, metalness: 0.5, side: THREE.DoubleSide });
  const radiator = new THREE.MeshStandardMaterial({ color: 0xf2f1ec, roughness: 0.8, side: THREE.DoubleSide });

  const add = (geometry, material, at, turn = null, parent = group) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...at);
    if (turn === 'x') mesh.rotation.z = Math.PI / 2;
    if (turn === 'z') mesh.rotation.x = Math.PI / 2;
    parent.add(mesh);
    return mesh;
  };
  const tube = (length, width, at, along, material = white) => add(new THREE.CylinderGeometry(width / 2, width / 2, length, 28), material, at, along);

  // The pressurised modules, front to back, then those off to the sides.
  tube(7.2, 4.4, [10, 0, 0], 'x'); // Harmony
  tube(8.5, 4.3, [2.2, 0, 0], 'x'); // Destiny, the US lab
  tube(5.5, 4.6, [-4.8, 0, 0], 'x'); // Unity
  tube(1.6, 2.6, [-8.4, 0, 0], 'x', grey); // the adapter to the Russian side
  tube(12.6, 4.1, [-15.2, 0, 0], 'x'); // Zarya
  tube(13.1, 4.15, [-28.1, 0, 0], 'x'); // Zvezda
  tube(6.9, 4.5, [10, 0, 5.6], 'z'); // Columbus
  tube(11.2, 4.4, [10, 0, -7.8], 'z'); // Kibo
  tube(4.2, 4.4, [10, 3.4, -9], null); // Kibo's store, on top
  add(new THREE.BoxGeometry(5, 1.2, 5.6), grey, [10, -0.6, -16.3]); // Kibo's open-air porch
  tube(6.7, 4.5, [-4.8, 0, -5.6], 'z'); // Tranquility
  tube(1.5, 3, [-4.8, -2.9, -6.2], null, grey); // the Cupola, its windows to Earth
  tube(13, 4.25, [-23.4, -8.6, 0], null); // Nauka, below Zvezda
  add(new THREE.SphereGeometry(1.7, 20, 14), white, [-23.4, -16.2, 0]); // Prichal

  // A Crew Dragon at the front port: the capsule, then its trunk.
  add(new THREE.CylinderGeometry(1.1, 2, 3.6, 28), white, [15.6, 0, 0], 'x'); // nose to the station
  tube(3.7, 3.7, [19.3, 0, 0], 'x', dark);
  // A Soyuz at the back of Zvezda, with its two small wings.
  add(new THREE.SphereGeometry(1.15, 18, 12), grey, [-35.8, 0, 0]);
  tube(2.4, 2.2, [-38.1, 0, 0], 'x', grey);
  tube(2.6, 2.7, [-40.5, 0, 0], 'x', dark);
  add(new THREE.BoxGeometry(1.4, 0.06, 10.6), blue, [-40.5, 0, 0]);
  // Zvezda's own wings.
  add(new THREE.BoxGeometry(3.3, 0.06, 29.7), blue, [-31.5, 0, 0]);

  // The truss, on posts over Destiny, carrying the radiators and the eight
  // solar wings. Its two outer parts turn to follow the Sun.
  add(new THREE.BoxGeometry(3.2, 1.6, 3.2), grey, [2.2, 2.9, 0]);
  add(new THREE.BoxGeometry(4.6, 3.2, 90), grey, [2.2, 5.3, 0]);
  for (const side of [-1, 1]) {
    // Three white radiators each side, hanging back and down.
    for (let i = 0; i < 3; i++) {
      const panel = add(new THREE.BoxGeometry(23, 0.12, 3.3), radiator, [-9.5, 0, side * (11 + i * 3.6)]);
      panel.position.applyAxisAngle(new THREE.Vector3(0, 0, 1), 0.45).add(new THREE.Vector3(2.2, 5.3, 0));
      panel.rotation.z = 0.45;
    }
  }

  // The eight wings: two to each of four masts near the truss's ends, each a
  // pair of blankets 34 m long. Built facing up (y); turned to the Sun.
  const wings = [];
  const wingShape = new THREE.Group();
  for (const half of [-1, 1]) {
    for (const blanket of [-1, 1]) {
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(33, 0.05, 4.8), gold);
      sheet.position.set(half * 18.2, 0, blanket * 3.0);
      wingShape.add(sheet);
    }
    const mast = new THREE.Mesh(new THREE.BoxGeometry(33, 0.25, 0.25), grey);
    mast.position.set(half * 18.2, 0, 0);
    wingShape.add(mast);
  }
  for (const z of [-48.5, -35, 35, 48.5]) {
    const wing = wingShape.clone();
    wing.position.set(2.2, 5.3, z);
    group.add(wing);
    wings.push(wing);
  }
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

  const sunLight = new THREE.DirectionalLight(0xfff6ea, 3.2);
  const earthLight = new THREE.HemisphereLight(0x000000, 0x5b7aa6, 0.6); // sunlight thrown back up by Earth
  const fill = new THREE.AmbientLight(0xffffff, 0.04);
  scene.add(sunLight, sunLight.target, earthLight, fill);

  const frame = new THREE.Quaternion(); // the station's frame in the scene
  const frameBack = new THREE.Quaternion();
  const basis = new THREE.Matrix4();
  const up = new THREE.Vector3();
  const sun = new THREE.Vector3();
  const sunHere = new THREE.Vector3();
  const toEarth = new THREE.Matrix3();
  const v = new THREE.Vector3();

  const earthUniforms = {
    tDay: { value: null },
    tNight: { value: null },
    tClouds: { value: null },
    uMaps: { value: 0 },
    uCentre: { value: new THREE.Vector3() },
    uSun: { value: sun },
    uToEarth: { value: toEarth },
  };
  let loading = null;
  function preload() {
    if (loading) return loading;
    const loader = new THREE.TextureLoader();
    const get = (file, colour) => new Promise((resolve) => {
      loader.load(`${import.meta.env.BASE_URL}textures/${file}`, (texture) => {
        if (colour) texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        resolve(texture);
      }, undefined, () => resolve(null));
    });
    loading = Promise.all([get('earth.webp', true), get('earth-night.webp', true), get('earth-clouds.webp', false)]).then(([day, night, clouds]) => {
      if (!day || !night || !clouds) return;
      earthUniforms.tDay.value = day;
      earthUniforms.tNight.value = night;
      earthUniforms.tClouds.value = clouds;
      earthUniforms.uMaps.value = 1;
    });
    return loading;
  }

  let built = null; // { station, wings, earth }
  let orbit = null;
  let startMs = 0;
  let startReal = 0;
  let phase = 'off';
  let move = null;
  let skyFov = FOV;
  let lastUpdate = 0;
  const nowMs = () => startMs + (performance.now() - startReal);

  function build() {
    const { group, wings } = buildStation();
    scene.add(group);
    const shell = new THREE.SphereGeometry(R + AIR * 1.3, 256, 128);
    const earth = new THREE.Mesh(shell, new THREE.ShaderMaterial({
      uniforms: earthUniforms, vertexShader: earthVertex, fragmentShader: earthFragment, transparent: true,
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
    for (const o of [built.station, built.earth]) {
      o.traverse((c) => {
        if (c.geometry) c.geometry.dispose();
        if (c.material) c.material.dispose();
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

    // In Earth's shadow the Sun goes out.
    const p = v.copy(up).multiplyScalar(R + H);
    const along = p.dot(sun);
    const fromAxis = p.clone().addScaledVector(sun, -along).length();
    const day = along > 0 ? 1 : THREE.MathUtils.smoothstep(fromAxis, R - 20000, R + 20000);
    sunLight.intensity = 3.2 * day;
    sunLight.position.copy(sun);
    earthLight.intensity = 0.6 * Math.max(0, up.dot(sun) + 0.2) / 1.2;
    earthLight.position.copy(up);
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

  function fade(now) {
    if (phase === 'off') return 0;
    if (!move) return 1;
    const t = move.ms === 0 ? 1 : Math.min(1, (now - move.start) / move.ms);
    return phase === 'in' ? t : 1 - t;
  }

  function update(now, size, inset) {
    if (!built) return;
    const dt = lastUpdate ? Math.min(0.1, (now - lastUpdate) / 1000) : 0;
    lastUpdate = now;
    place(nowMs());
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
