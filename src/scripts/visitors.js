import * as THREE from 'three';

// Now and then in YOLO mode something crosses the sky, too small and faint
// to be sure of: a spacecraft, or one of the strangest things people have
// reported seeing. Nothing labels them and no card mentions them. They are
// drawn in the sky, so a planet or the Earth in a close-up passes in front.
//
// Each is drawn once, flying right, on a small canvas: px is how wide it
// shows, peak how solid it gets, secs how long it takes to cross, and
// motion how it moves (see moving below).
const S = 128;
const TAU = Math.PI * 2;

const dot = (g, x, y, r, colour) => {
  g.fillStyle = colour;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
};
const lit = (g, colour, blur) => {
  g.shadowColor = colour;
  g.shadowBlur = blur;
};
const oval = (g, x, y, rx, ry, colour) => {
  g.fillStyle = colour;
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  g.fill();
};

export const SIGHTINGS = [
  // Kenneth Arnold, flying past Mount Rainier in 1947, saw nine bright
  // crescents skipping "like a saucer skipped across water": the first
  // flying saucers.
  { px: 34, peak: 0.7, secs: 9, motion: 'skip', draw(g) {
    lit(g, '#fff', 4);
    for (let i = 0; i < 9; i++) {
      const x = -48 + i * 11, y = -18 + i * 4.5 + (i % 2) * 3;
      g.fillStyle = '#e8e6df';
      g.beginPath();
      g.arc(x, y, 5, 0.2 * Math.PI, 1.8 * Math.PI);
      g.arc(x - 3, y, 4, 1.8 * Math.PI, 0.2 * Math.PI, true);
      g.fill();
    }
  } },
  // Nuremberg, 14 April 1561: a broadsheet told of red, blue and black balls,
  // crosses and great tubes fighting in the dawn sky.
  { px: 30, peak: 0.6, secs: 14, motion: 'jitter', draw(g) {
    const colours = ['#b5482e', '#3d5f9c', '#1a1a1a', '#b5482e', '#3d5f9c', '#d9c9a3'];
    for (let i = 0; i < 11; i++) dot(g, Math.cos(i * 2.4) * (12 + i * 3), Math.sin(i * 2.4) * (8 + i * 2), 4, colours[i % colours.length]);
    g.strokeStyle = '#d9c9a3';
    g.lineWidth = 3;
    for (const [x, y] of [[-30, 22], [26, -24]]) {
      g.beginPath();
      g.moveTo(x - 6, y); g.lineTo(x + 6, y); g.moveTo(x, y - 6); g.lineTo(x, y + 6);
      g.stroke();
    }
    g.fillStyle = '#6b5a45';
    g.fillRect(-44, -36, 30, 8);
  } },
  // Ezekiel 1: "their rings were full of eyes", "a wheel in the middle of a wheel".
  { px: 26, peak: 0.65, secs: 16, motion: 'spin', draw(g) {
    lit(g, '#ffd98a', 10);
    g.strokeStyle = '#e9c46a';
    g.lineWidth = 3;
    for (const turn of [0, Math.PI / 2]) {
      g.save();
      g.rotate(turn);
      g.beginPath();
      g.ellipse(0, 0, 40, 16, 0, 0, TAU);
      g.stroke();
      for (let i = 0; i < 10; i++) dot(g, Math.cos((i / 10) * TAU) * 40, Math.sin((i / 10) * TAU) * 16, 2.4, '#fff8e1');
      g.restore();
    }
  } },
  // Belgium, 1989 to 1990: a silent black triangle with a light at each
  // corner and a red one in the middle, seen by thousands.
  { px: 26, peak: 0.75, secs: 18, motion: 'glide', draw(g) {
    g.fillStyle = '#15161a';
    g.strokeStyle = '#3a3c44';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(44, 0); g.lineTo(-30, -38); g.lineTo(-30, 38); g.closePath();
    g.fill(); g.stroke();
    lit(g, '#fff', 8);
    for (const [x, y] of [[38, 0], [-25, -31], [-25, 31]]) dot(g, x, y, 4, '#fdfdf5');
    lit(g, '#ff3b2f', 10);
    dot(g, -4, 0, 4, '#ff5a47');
  } },
  // Phoenix, 13 March 1997: a vast V of amber lights crossing the city, slowly
  // and without a sound.
  { px: 64, peak: 0.45, secs: 22, motion: 'glide', draw(g) {
    lit(g, '#ffb347', 8);
    for (let i = -3; i <= 3; i++) dot(g, 40 - Math.abs(i) * 18, i * 15, 3.2, '#ffcf87');
  } },
  // Off San Diego, 2004: Navy pilots from the Nimitz chased a white, smooth
  // "Tic Tac" with no wings that stopped dead and shot off.
  { px: 14, peak: 0.8, secs: 10, motion: 'dart', draw(g) {
    lit(g, '#fff', 6);
    g.fillStyle = '#f4f3ee';
    g.beginPath();
    g.roundRect(-40, -15, 80, 30, 15);
    g.fill();
  } },
  // Betty and Barney Hill, New Hampshire, 1961: a pancake-shaped craft with a
  // row of lit windows.
  { px: 26, peak: 0.7, secs: 14, motion: 'glide', draw(g) {
    oval(g, 0, 0, 52, 13, '#8f9096');
    oval(g, 0, -6, 30, 9, '#a9aab0');
    lit(g, '#bfe6ff', 6);
    for (let i = -4; i <= 4; i++) dot(g, i * 10, 2, 2.6, '#d8f1ff');
  } },
  // The airship wave of 1896 to 1897: a cigar-shaped airship with a gondola
  // and a sweeping searchlight, reported across America before anyone could
  // build one.
  { px: 34, peak: 0.6, secs: 20, motion: 'glide', draw(g) {
    oval(g, 0, -10, 44, 14, '#9a8f7c');
    g.fillStyle = '#5e5546';
    g.fillRect(-12, 6, 24, 7);
    g.fillStyle = 'rgba(255, 244, 200, 0.28)';
    g.beginPath();
    g.moveTo(12, 10); g.lineTo(60, 52); g.lineTo(36, 60); g.closePath();
    g.fill();
    lit(g, '#fff4c8', 6);
    dot(g, 12, 10, 3, '#fff8dc');
  } },
  // Foo fighters: the glowing balls that paced Allied bombers at night over
  // Europe in 1944 and 1945.
  { px: 22, peak: 0.7, secs: 12, motion: 'skip', draw(g) {
    lit(g, '#ff8a3d', 18);
    dot(g, -16, -8, 9, '#ffb36b');
    dot(g, 18, 10, 9, '#ffb36b');
  } },
  // US Navy pilots off the East Coast, 2014 to 2015: a dark cube held inside
  // a clear sphere, hanging still against the wind.
  { px: 18, peak: 0.7, secs: 16, motion: 'dart', draw(g) {
    g.strokeStyle = 'rgba(220, 230, 240, 0.7)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, 40, 0, TAU);
    g.stroke();
    g.fillStyle = 'rgba(220, 230, 240, 0.12)';
    g.fill();
    g.fillStyle = '#18191d';
    g.save();
    g.rotate(0.5);
    g.fillRect(-18, -18, 36, 36);
    g.restore();
  } },
  // The "Gimbal" video, 2015: a saucer in a glowing haze that slowly rolls
  // over as it goes.
  { px: 20, peak: 0.6, secs: 15, motion: 'tumble', draw(g) {
    lit(g, '#dfe7ef', 22);
    oval(g, 0, 0, 40, 14, '#cfd7df');
    oval(g, 0, -10, 16, 10, '#cfd7df');
  } },
  // McMinnville, Oregon, 1950: the Trents' two photographs of a flat disc with
  // a short mast on top, off centre.
  { px: 24, peak: 0.7, secs: 13, motion: 'glide', draw(g) {
    g.rotate(-0.18);
    oval(g, 0, 0, 46, 10, '#7f7d78');
    oval(g, 0, -6, 34, 7, '#a19e97');
    g.fillStyle = '#7f7d78';
    g.fillRect(8, -22, 4, 14);
  } },
  // Ours. Starman's red roadster, launched on a Falcon Heavy in February
  // 2018 and still going round the Sun.
  { px: 14, peak: 0.8, secs: 12, motion: 'tumble', draw(g) {
    g.fillStyle = '#c1272d';
    g.beginPath();
    g.roundRect(-44, -6, 88, 22, 8);
    g.fill();
    g.fillRect(-16, -16, 30, 12);
    dot(g, -26, 18, 9, '#1b1b1b');
    dot(g, 28, 18, 9, '#1b1b1b');
    dot(g, 0, -22, 7, '#f2f2f2');
  } },
  // A probe in the way of the Voyagers: a big dish and its booms, still
  // calling home from beyond the planets.
  { px: 18, peak: 0.7, secs: 24, motion: 'glide', draw(g) {
    oval(g, 0, 0, 10, 34, '#e3e1da');
    g.strokeStyle = '#b8b5ad';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(4, 0); g.lineTo(56, -30); g.moveTo(4, 0); g.lineTo(-40, 34); g.moveTo(4, 6); g.lineTo(30, 44);
    g.stroke();
    g.fillStyle = '#6f6a5e';
    g.fillRect(4, -8, 14, 16);
  } },
  // A crew capsule on its way somewhere, with a puff from a thruster.
  { px: 14, peak: 0.75, secs: 11, motion: 'glide', draw(g) {
    g.fillStyle = '#e8e7e2';
    g.beginPath();
    g.moveTo(-30, -28); g.lineTo(-30, 28); g.lineTo(26, 14); g.lineTo(26, -14); g.closePath();
    g.fill();
    dot(g, 40, -18, 7, 'rgba(255, 255, 255, 0.3)');
  } },
];

// Progress along the way (0 to 1) and a nudge off it in pixels, by motion.
function moving(motion, p, secs) {
  const t = p * secs;
  if (motion === 'skip') return { p, dy: Math.sin(t * 7) * 2.5, spin: 0 };
  if (motion === 'jitter') return { p, dx: Math.sin(t * 13.1) * 1.2, dy: Math.cos(t * 9.7) * 1.2, spin: 0 };
  if (motion === 'spin') return { p, spin: t * 0.9 };
  if (motion === 'tumble') return { p, spin: t * 0.45 };
  if (motion === 'dart') {
    // Three dead stops, then gone in a blink.
    const step = p * 3;
    const k = Math.floor(step);
    const f = step - k;
    return { p: (k + (f < 0.75 ? 0 : (f - 0.75) / 0.25)) / 3, spin: 0 };
  }
  return { p, spin: 0 };
}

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
    material.opacity = look.peak * Math.min(1, p / 0.15, (1 - p) / 0.15);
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
