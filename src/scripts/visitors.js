import * as THREE from 'three';

// Now and then in YOLO mode something crosses the sky, too small and faint
// to be sure of: a spacecraft, or one of the strangest things people have
// reported seeing. Nothing labels them and no card mentions them. They are
// drawn in the sky, so a planet or the Earth in a close-up passes in front.
//
// Each strange one follows a sighting that was reported in public or caught
// on released film, and is drawn the way a camera would catch it at night:
// dark, soft and hard to make out, more lights than shape. A dark body still
// blots out the stars behind it, as witnesses said.
//
// Each is drawn once, flying right, on a small canvas: px is how wide it
// shows, peak how solid it gets, secs how long it takes to cross, and
// motion how it moves (see moving below).
const S = 128;
const TAU = Math.PI * 2;

// Blur for the shapes drawn next; lights are soft already. Browsers without
// canvas filters draw them sharp, which the shrinking to px mostly hides.
const soft = (g, px) => {
  g.filter = px ? `blur(${px}px)` : 'none';
};
// A light seen through air: a hot core and a halo of rgb ("r, g, b").
const light = (g, x, y, r, rgb, a = 1) => {
  for (const [radius, alpha] of [[r, a * 0.35], [r * 0.32, a]]) {
    const fade = g.createRadialGradient(x, y, 0, x, y, radius);
    fade.addColorStop(0, `rgba(${rgb}, ${alpha})`);
    fade.addColorStop(0.35, `rgba(${rgb}, ${alpha * 0.45})`);
    fade.addColorStop(1, `rgba(${rgb}, 0)`);
    g.fillStyle = fade;
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }
};
const oval = (g, x, y, rx, ry, fill) => {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fill();
};
// Lit from above: pale on top, near black underneath.
const shade = (g, y0, y1, top, bottom) => {
  const fade = g.createLinearGradient(0, y0, 0, y1);
  fade.addColorStop(0, top);
  fade.addColorStop(1, bottom);
  return fade;
};

export const SIGHTINGS = [
  // Kenneth Arnold, flying past Mount Rainier on 24 June 1947, saw nine flat
  // objects in a long diagonal chain, flashing in the sun like mirrors and
  // moving "like a saucer if you skip it across the water". His later
  // drawing shows a crescent, round in front. The first flying saucers.
  { px: 40, peak: 0.55, secs: 10, motion: 'skip', draw(g) {
    soft(g, 1.2);
    for (let i = 0; i < 9; i++) {
      const x = -52 + i * 12 + (i > 4 ? 6 : 0), y = -20 + i * 4.6;
      g.fillStyle = '#7d8087';
      g.beginPath();
      g.arc(x, y, 5.5, -0.62 * Math.PI, 0.62 * Math.PI);
      g.arc(x - 3.5, y, 4.6, 0.6 * Math.PI, -0.6 * Math.PI, true);
      g.fill();
    }
    soft(g, 0);
    for (const i of [1, 4, 7]) light(g, -52 + i * 12 + (i > 4 ? 6 : 0) + 2, -20 + i * 4.6, 9, '235, 238, 245', 0.8);
  } },
  // Belgium, 1989 to 1990: thousands, two police officers among them, saw a
  // silent dark triangle with a white light at each corner and a red one in
  // the middle, hovering low and then moving off slowly. (The one famous
  // photograph was later admitted to be faked; the reports stand.)
  { px: 36, peak: 0.65, secs: 20, motion: 'glide', draw(g) {
    soft(g, 2.5);
    g.fillStyle = 'rgba(9, 10, 13, 0.92)';
    g.beginPath();
    g.moveTo(46, 0); g.lineTo(-32, -40); g.lineTo(-32, 40); g.closePath();
    g.fill();
    soft(g, 0);
    for (const [x, y] of [[38, 0], [-25, -32], [-25, 32]]) light(g, x, y, 14, '240, 242, 236', 0.85);
    light(g, -6, 0, 12, '255, 70, 50', 0.7);
  } },
  // Phoenix, 13 March 1997, about 8 pm: a vast V of amber lights crossed the
  // city slowly and without a sound, and people under it said the dark shape
  // between the lights blotted out the stars.
  { px: 70, peak: 0.45, secs: 24, motion: 'glide', draw(g) {
    soft(g, 4);
    g.fillStyle = 'rgba(5, 6, 8, 0.55)';
    g.beginPath();
    g.moveTo(48, 0); g.lineTo(-38, -54); g.lineTo(-24, -54); g.lineTo(30, 0);
    g.lineTo(-24, 54); g.lineTo(-38, 54); g.closePath();
    g.fill();
    soft(g, 0);
    for (let i = -3; i <= 3; i++) light(g, 42 - Math.abs(i) * 23, i * 16, 9, '255, 176, 90', 0.8);
  } },
  // Off San Diego, November 2004: Navy pilots from the Nimitz chased a smooth
  // white "Tic Tac" with no wings that stopped dead and shot off. The FLIR
  // film the Pentagon released shows a soft pale blur.
  { px: 20, peak: 0.6, secs: 10, motion: 'dart', draw(g) {
    soft(g, 3);
    g.fillStyle = 'rgba(214, 217, 216, 0.9)';
    g.beginPath();
    g.roundRect(-38, -13, 76, 26, 13);
    g.fill();
    soft(g, 0);
    light(g, 0, 0, 50, '220, 224, 224', 0.25);
  } },
  // US Navy pilots off the East Coast, 2014 to 2015: a dark cube held inside
  // a clear sphere, hanging still against the wind.
  { px: 26, peak: 0.55, secs: 16, motion: 'dart', draw(g) {
    const rim = g.createRadialGradient(0, 0, 26, 0, 0, 44);
    rim.addColorStop(0, 'rgba(190, 200, 210, 0.04)');
    rim.addColorStop(0.75, 'rgba(190, 200, 210, 0.2)');
    rim.addColorStop(1, 'rgba(190, 200, 210, 0)');
    g.fillStyle = rim;
    g.fillRect(-44, -44, 88, 88);
    soft(g, 1.5);
    g.fillStyle = 'rgba(12, 12, 15, 0.9)';
    g.rotate(0.5);
    g.fillRect(-15, -15, 30, 30);
  } },
  // The "Gimbal" film, Navy F/A-18, January 2015: a dark saucer with bumps
  // above and below, inside a glowing aura, that slowly rolls over.
  { px: 28, peak: 0.55, secs: 16, motion: 'tumble', draw(g) {
    g.save();
    g.scale(1, 0.55);
    const aura = g.createRadialGradient(0, 0, 10, 0, 0, 60);
    aura.addColorStop(0, 'rgba(215, 220, 226, 0.85)');
    aura.addColorStop(0.45, 'rgba(215, 220, 226, 0.4)');
    aura.addColorStop(1, 'rgba(215, 220, 226, 0)');
    g.fillStyle = aura;
    g.fillRect(-60, -60, 120, 120);
    g.restore();
    soft(g, 2);
    oval(g, 0, 0, 34, 9, 'rgba(18, 20, 24, 0.95)');
    oval(g, 0, -8, 11, 6, 'rgba(18, 20, 24, 0.95)');
    oval(g, 0, 8, 11, 6, 'rgba(18, 20, 24, 0.95)');
  } },
  // McMinnville, Oregon, 11 May 1950: Paul and Evelyn Trent's two photographs
  // of a flat grey disc, lit from above, with a short mast off centre.
  { px: 32, peak: 0.6, secs: 14, motion: 'glide', draw(g) {
    g.rotate(-0.18);
    soft(g, 1.2);
    oval(g, 0, 0, 46, 9, shade(g, -9, 9, '#8a8883', '#2f2e2b'));
    oval(g, 0, -6, 30, 6, shade(g, -12, 0, '#9d9a94', '#5a5853'));
    g.fillStyle = '#4a4844';
    g.fillRect(9, -20, 3, 12);
  } },
  // Rendlesham Forest, Suffolk, December 1980: the deputy base commander,
  // Lt Col Halt, recorded "a red sun-like light" in the trees that moved
  // and pulsed, "like an eye winking", with a dark centre, and that threw
  // off glowing bits and broke into five white objects (his memo, released
  // in 1983).
  { px: 26, peak: 0.6, secs: 18, motion: 'wink', draw(g) {
    light(g, 0, 0, 44, '255, 80, 40', 0.8);
    soft(g, 3);
    oval(g, 0, 0, 7, 9, 'rgba(25, 6, 4, 0.75)');
    soft(g, 0);
    for (const [x, y] of [[-34, -10], [-44, 6], [-52, -4], [-58, 12], [-40, 18]]) light(g, x, y, 5, '245, 240, 235', 0.7);
  } },
  // Foo fighters: the orange balls of light that paced American night
  // fighters over the Rhine in late 1944, reported by the 415th Night
  // Fighter Squadron.
  { px: 26, peak: 0.5, secs: 12, motion: 'skip', draw(g) {
    light(g, -18, -8, 24, '255, 140, 60', 0.8);
    light(g, 16, 10, 22, '255, 140, 60', 0.7);
  } },
  // The airship wave of 1896 to 1897, starting over Sacramento: a bright
  // light with a long dark body behind it, moving slowly against the wind,
  // sweeping a beam, before anyone could build an airship that did.
  { px: 38, peak: 0.5, secs: 22, motion: 'glide', draw(g) {
    soft(g, 6);
    g.fillStyle = 'rgba(255, 244, 214, 0.1)';
    g.beginPath();
    g.moveTo(36, -2); g.lineTo(64, 40); g.lineTo(40, 52); g.closePath();
    g.fill();
    soft(g, 3);
    oval(g, -6, -6, 42, 11, 'rgba(24, 23, 21, 0.85)');
    soft(g, 0);
    light(g, 36, -4, 16, '255, 246, 220', 0.9);
  } },
  // Ours. Starman's red roadster, sent off on a Falcon Heavy in February
  // 2018 and still going round the Sun: a red glint, turning over.
  { px: 18, peak: 0.6, secs: 12, motion: 'tumble', draw(g) {
    soft(g, 1);
    g.fillStyle = shade(g, -10, 14, '#a3282c', '#2a0a0b');
    g.beginPath();
    g.roundRect(-42, -6, 84, 20, 7);
    g.fill();
    oval(g, -24, 14, 8, 7, '#111');
    oval(g, 26, 14, 8, 7, '#111');
    oval(g, -4, -9, 4, 5, '#8f8f8a');
  } },
  // A probe in the way of the Voyagers: a big dish and its booms, still
  // calling home from beyond the planets.
  { px: 24, peak: 0.55, secs: 26, motion: 'glide', draw(g) {
    soft(g, 0.8);
    g.strokeStyle = 'rgba(140, 136, 126, 0.8)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(4, 0); g.lineTo(56, -30); g.moveTo(4, 0); g.lineTo(-40, 34); g.moveTo(4, 6); g.lineTo(30, 44);
    g.stroke();
    g.fillStyle = '#3f3b33';
    g.fillRect(4, -8, 14, 16);
    const dish = g.createLinearGradient(-10, 0, 10, 0);
    dish.addColorStop(0, '#d6d3c9');
    dish.addColorStop(1, '#4d4a43');
    oval(g, 0, 0, 10, 34, dish);
  } },
  // A crew capsule on its way somewhere, sunlit on top, with a faint puff
  // from a thruster.
  { px: 20, peak: 0.6, secs: 11, motion: 'glide', draw(g) {
    soft(g, 1);
    g.fillStyle = shade(g, -28, 28, '#e4e3de', '#3e3d39');
    g.beginPath();
    g.moveTo(-28, -28); g.lineTo(-28, 28); g.lineTo(26, 13); g.lineTo(26, -13); g.closePath();
    g.fill();
    oval(g, -29, 0, 4, 28, '#2e2620');
    soft(g, 0);
    light(g, 38, -18, 12, '255, 255, 255', 0.25);
  } },
];

// Progress along the way (0 to 1), a nudge off it in pixels, a turn, and a
// brightness, by motion.
function moving(motion, p, secs) {
  const t = p * secs;
  if (motion === 'skip') return { p, dy: Math.sin(t * 7) * 2.5, spin: 0, a: 0.75 + 0.25 * Math.sin(t * 11) };
  if (motion === 'wink') return { p, spin: 0, a: 0.5 + 0.5 * Math.abs(Math.sin(t * 1.3)) };
  if (motion === 'tumble') return { p, spin: t * 0.45 };
  if (motion === 'dart') {
    // In, a dead stop, a hop, another stop, then gone in a blink.
    const k = DART.findIndex(([at]) => at >= p);
    const [t0, p0] = DART[k - 1] || DART[0];
    const [t1, p1] = DART[k] || DART[DART.length - 1];
    return { p: t1 > t0 ? p0 + ((p - t0) / (t1 - t0)) * (p1 - p0) : p1, spin: 0 };
  }
  return { p, spin: 0 };
}
// For dart: [share of the time, share of the way]. Both stops are on screen.
const DART = [[0, 0], [0.25, 0.3], [0.45, 0.3], [0.5, 0.55], [0.85, 0.55], [0.92, 1], [1, 1]];

export function createVisitors(scene, reduceMotion) {
  const material = new THREE.SpriteMaterial({ transparent: true, depthTest: false, depthWrite: false, opacity: 0 });
  const sprite = new THREE.Sprite(material);
  sprite.renderOrder = 20;
  sprite.visible = false;
  scene.add(sprite);
  const textures = new Map();
  let on = false;
  let next = 0;
  let bag = [];
  let flight = null; // { look, from, to, start }
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const right = new THREE.Vector3();
  const upward = new THREE.Vector3();

  function texture(i) {
    if (!textures.has(i)) {
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      g.translate(S / 2, S / 2);
      SIGHTINGS[i].draw(g);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      textures.set(i, t);
    }
    return textures.get(i);
  }

  // Each once before any comes again, in a shuffled order.
  function pick() {
    if (!bag.length) bag = SIGHTINGS.map((_, i) => i).sort(() => Math.random() - 0.5);
    return bag.pop();
  }

  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  // A direction through a point of the screen, -1 to 1 each way.
  const through = (camera, x, y, out) => out.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize();

  function launch(now, camera) {
    const i = pick();
    const left = Math.random() < 0.5;
    const y0 = rand(0.15, 0.8);
    flight = {
      look: SIGHTINGS[i],
      from: through(camera, left ? -1.2 : 1.2, y0, new THREE.Vector3()),
      to: through(camera, left ? 1.2 : -1.2, Math.min(0.9, Math.max(0.05, y0 + rand(-0.3, 0.3))), new THREE.Vector3()),
      start: now,
    };
    material.map = texture(i);
    material.needsUpdate = true;
  }

  // Returns true while one is crossing, so the frame gets drawn.
  function update(now, camera, height, calm) {
    if (!on || reduceMotion.matches) return false;
    if (!flight) {
      if (now < next || !calm) return false;
      launch(now, camera);
    }
    const { look, from, to, start } = flight;
    const p = (now - start) / (look.secs * 1000);
    if (p >= 1) {
      flight = null;
      sprite.visible = false;
      next = now + rand(35000, 60000);
      return false;
    }
    const m = moving(look.motion, p, look.secs);
    const dir = a.copy(from).lerp(to, m.p).normalize();
    const D = 100;
    const perPixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / height;
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    upward.setFromMatrixColumn(camera.matrixWorld, 1);
    sprite.position.copy(camera.position).addScaledVector(dir, D)
      .addScaledVector(right, (m.dx || 0) * perPixel * D)
      .addScaledVector(upward, (m.dy || 0) * perPixel * D);
    // Which way it heads on screen; drawn flying right, so mirrored if going left.
    const here = a.copy(sprite.position).project(camera);
    const ahead = b.copy(to).multiplyScalar(D).add(camera.position).project(camera);
    let heading = Math.atan2(ahead.y - here.y, ahead.x - here.x);
    const flip = Math.cos(heading) < 0 ? -1 : 1;
    if (flip < 0) heading += Math.PI;
    material.rotation = heading + m.spin;
    const size = look.px * perPixel * D;
    sprite.scale.set(size * flip, size, 1);
    material.opacity = look.peak * (m.a ?? 1) * Math.min(1, p / 0.15, (1 - p) / 0.15);
    sprite.visible = true;
    return true;
  }

  return {
    update,
    set on(value) {
      on = value;
      flight = null;
      sprite.visible = false;
      next = performance.now() + rand(20000, 35000);
    },
  };
}
