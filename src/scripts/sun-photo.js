import { axes, daysFromJ2000 } from './bodies.js';
import { seenFrom, sunOn } from './planets.js';

// The Sun's Earth-facing side is a photograph: NASA's Solar Dynamics
// Observatory (SDO), its HMI camera in white light, the newest one there is
// (closeup.js fetches it through the site's own address, vercel.json, as
// NASA's server does not let other sites read its pictures). If that fails,
// the copy shipped in public/textures (scripts/sun-photo.py) stands in.
//
// The picture: solar north up, east on the left, the disc in the middle.
// HMIIF has the edge's darkening taken out and is coloured: red is full on
// all of the quiet Sun, and green goes from about 15 in a sunspot's core to
// QUIET on the quiet Sun, so green alone is kept, as brightness.
// SDO goes round Earth, so it sees the Sun from Earth's direction, and the
// disc is DISC_AT_1AU of the picture's width when the Sun is 1 AU away.
export const QUIET = 197; // the median green inside the disc, out of 255
export const DISC_AT_1AU = 0.46432;
const AU_KM = 149597870.7;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => v.map((c) => c / Math.hypot(...v));

// Where the photograph taken at ms lies on the Sun, in the close-up mesh's
// own axes (x through the prime meridian, y the north pole, z 90° west), so
// it stays on the same ground as the Sun turns: toward the camera (e), the
// picture's right (r) and up (u), and the disc's radius over the picture's
// width. A point p on the Sun is at (0.5, 0.5) + radius × (p·r, p·u) in the
// picture, measured from its bottom left.
export function photoFrame(ms) {
  const date = new Date(ms);
  const ax = axes('Sun', daysFromJ2000(ms));
  const e = unit(seenFrom('Sun', date).earth);
  const u = unit(ax.z.map((c, k) => c - dot(ax.z, e) * e[k]));
  const r = cross(u, e);
  const local = (v) => [dot(v, ax.x), dot(v, ax.z), -dot(v, ax.y)];
  return { e: local(e), r: local(r), u: local(u), radius: DISC_AT_1AU / (sunOn(date).km / AU_KM) };
}
