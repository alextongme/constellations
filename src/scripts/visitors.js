import * as THREE from 'three';

// Now and then in YOLO mode a spacecraft crosses the sky: small, but plain
// to see. Nothing labels them and no card mentions them. They are drawn by
// the program, not at any real craft's position, and they are drawn in the
// sky, so a planet or the Earth in a close-up passes in front.
//
// Each is drawn once, flying right, on a small canvas: px is how wide it
// shows, peak how solid it gets, secs how long it takes to cross, and
// tumble whether it turns over as it goes.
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

export const CRAFT = [
  // Starman's red roadster, sent off on a Falcon Heavy in February
  // 2018 and still going round the Sun: a red glint, turning over.
  { px: 48, peak: 0.95, secs: 12, tumble: true, draw(g) {
    soft(g, 1);
    g.fillStyle = shade(g, -10, 14, '#e0443f', '#7a1a1c');
    g.beginPath();
    g.roundRect(-42, -6, 84, 20, 7);
    g.fill();
    oval(g, -24, 14, 8, 7, '#111');
    oval(g, 26, 14, 8, 7, '#111');
    oval(g, -4, -9, 4, 5, '#8f8f8a');
  } },
  // A probe in the way of the Voyagers: a big dish and its booms, still
  // calling home from beyond the planets.
  { px: 52, peak: 0.95, secs: 26, draw(g) {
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
  { px: 40, peak: 0.95, secs: 11, draw(g) {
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

  function texture(i) {
    if (!textures.has(i)) {
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      g.translate(S / 2, S / 2);
      CRAFT[i].draw(g);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      textures.set(i, t);
    }
    return textures.get(i);
  }

  // Each once before any comes again, in a shuffled order.
  function pick() {
    if (!bag.length) bag = CRAFT.map((_, i) => i).sort(() => Math.random() - 0.5);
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
      look: CRAFT[i],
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
      next = now + rand(15000, 30000);
      return false;
    }
    const dir = a.copy(from).lerp(to, p).normalize();
    const D = 100;
    const perPixel = (2 * Math.tan((camera.fov * Math.PI) / 360)) / height;
    sprite.position.copy(camera.position).addScaledVector(dir, D);
    // Which way it heads on screen; drawn flying right, so mirrored if going left.
    const here = a.copy(sprite.position).project(camera);
    const ahead = b.copy(to).multiplyScalar(D).add(camera.position).project(camera);
    let heading = Math.atan2(ahead.y - here.y, ahead.x - here.x);
    const flip = Math.cos(heading) < 0 ? -1 : 1;
    if (flip < 0) heading += Math.PI;
    material.rotation = heading + (look.tumble ? p * look.secs * 0.45 : 0);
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
      next = performance.now() + rand(22000, 28000);
    },
  };
}
