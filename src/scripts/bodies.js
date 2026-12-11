// Shape, spin and moons of the Sun, the Moon and the planets, for the
// close-up view. No Three.js here, so the tests run it in Node.
//
// Poles, prime meridians and spin: the IAU Working Group on Cartographic
// Coordinates and Rotational Elements, 2015 report (Archinal et al. 2018).
// pole is the RA and Dec in degrees that the north pole points at. The prime
// meridian sits at W = w0 + rate × days from J2000, in degrees, measured
// along the equator; a negative rate is a backward spin (Venus, Uranus).
// Radii in km at the equator and at the pole, from the same report.
import { orbitDays, orbitPole, seenFrom } from './planets.js';

const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const J2000 = Date.UTC(2000, 0, 1, 12);

export const BODIES = {
  Sun: { kind: 'Star', eq: 695700, polar: 695700, pole: [286.13, 63.87], w0: 84.176, rate: 14.1844 },
  Moon: { kind: 'Moon', eq: 1737.4, polar: 1737.4, pole: [269.9949, 66.5392], w0: 38.3213, rate: 13.17635815 },
  Mercury: { kind: 'Planet', eq: 2440.53, polar: 2438.26, pole: [281.0103, 61.4155], w0: 329.5988, rate: 6.1385108 },
  Venus: { kind: 'Planet', eq: 6051.8, polar: 6051.8, pole: [272.76, 67.16], w0: 160.2, rate: -1.4813688 },
  // Mars from the 2009 report: the 2015 one gives the same pole only with its
  // long-period terms added.
  Mars: { kind: 'Planet', eq: 3396.19, polar: 3376.2, pole: [317.68143, 52.8865], w0: 176.63, rate: 350.89198226 },
  Jupiter: { kind: 'Planet', eq: 71492, polar: 66854, pole: [268.056595, 64.495303], w0: 284.95, rate: 870.536 },
  // Rings: the inner edge of the C ring to the outer edge of the A ring.
  Saturn: { kind: 'Planet', eq: 60268, polar: 54364, pole: [40.589, 83.537], w0: 38.9, rate: 810.7939024, rings: [74658, 136775] },
  Uranus: { kind: 'Planet', eq: 25559, polar: 24973, pole: [257.311, -15.175], w0: 203.81, rate: -501.1600928 },
  Neptune: { kind: 'Planet', eq: 24764, polar: 24341, pole: [299.36, 43.46], w0: 249.978, rate: 541.1397757 },
};

// Moons, each from its position and velocity relative to its planet in JPL
// Horizons (ICRF, km and km/s) at EPOCH. Each is moved along a circle in the
// plane those two give, at its real period, so it is where it really is near
// that date and drifts slowly along its orbit far from it.
const EPOCH = Date.UTC(2026, 11, 10);
export const MOONS = {
  Mars: [
    { name: 'Phobos', radius: 11.08, days: 0.31891023,
      r: [445.2525354520849, 8406.18271872309, 3948.861223465489],
      v: [-1.940775532536114, -0.2865154618696062, 0.8927024823411638] },
    { name: 'Deimos', radius: 6.2, days: 1.26244,
      r: [13838.3767362285, -13167.2569597122, -13624.1978138452],
      v: [0.94454748111529, 0.9654884474731708, 0.02639640664692354] },
  ],
  Saturn: [
    { name: 'Titan', radius: 2574.7, days: 15.945421,
      r: [-1207609.212212574, 338087.3661696607, 84326.07524348302],
      v: [-1.434462678675249, -5.199911040674555, 0.4758295648916689] },
  ],
  Neptune: [
    { name: 'Triton', radius: 1353.4, days: 5.876854,
      r: [262693.3998289346, 220772.0197327649, 89977.01442789058],
      v: [1.824481318775828, -0.5587020995670933, -3.953734359661561] },
  ],
};

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => {
  const len = Math.hypot(...v);
  return v.map((c) => c / len);
};

export const daysFromJ2000 = (ms) => (ms - J2000) / DAY_MS;

// The pole's RA and Dec and the prime meridian on the day. The Moon's pole
// circles the ecliptic's every 18.6 years and Neptune's wobbles too: these
// are the largest terms of each, from the same report.
function orientation(name, days) {
  const b = BODIES[name];
  let [ra, dec] = b.pole;
  let w = b.w0 + b.rate * days;
  if (name === 'Moon') {
    const e1 = (125.045 - 0.0529921 * days) * RAD;
    ra -= 3.8787 * Math.sin(e1);
    dec += 1.5419 * Math.cos(e1);
    w += 3.561 * Math.sin(e1);
  }
  if (name === 'Neptune') {
    const n = (357.85 + 52.316 * (days / 36525)) * RAD;
    ra += 0.7 * Math.sin(n);
    dec -= 0.51 * Math.cos(n);
    w -= 0.48 * Math.sin(n);
  }
  return { ra: ra * RAD, dec: dec * RAD, w: w * RAD };
}

function poleOf(name, days) {
  const { ra, dec } = orientation(name, days);
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
}

// The body's own axes in J2000 equatorial: x through the prime meridian on
// the equator, z the north pole, y = z × x (90° east).
export function axes(name, days) {
  const { ra, w } = orientation(name, days);
  const z = poleOf(name, days);
  const node = [-Math.sin(ra), Math.cos(ra), 0]; // where the equator crosses Earth's, going north
  const east = cross(z, node);
  const x = node.map((c, k) => Math.cos(w) * c + Math.sin(w) * east[k]);
  return { x, y: cross(z, x), z };
}

// Axial tilt in degrees: the angle between the orbit's pole and the pole the
// body turns anticlockwise around. For a backward spinner that is the IAU's
// south pole, so Venus comes out at 177°, nearly upside down.
export function tiltDeg(name, days = 0) {
  const spin = poleOf(name, days).map((c) => (BODIES[name].rate < 0 ? -c : c));
  return Math.acos(Math.max(-1, Math.min(1, dot(spin, orbitPole(name))))) / RAD;
}

export const turnDays = (name) => 360 / Math.abs(BODIES[name].rate);

// A moon's position relative to its planet, km, J2000 equatorial.
export function moonAt(moon, ms) {
  const n = unit(cross(moon.r, moon.v));
  const across = cross(n, moon.r);
  const a = ((2 * Math.PI) / moon.days) * ((ms - EPOCH) / DAY_MS);
  return moon.r.map((c, k) => Math.cos(a) * c + Math.sin(a) * across[k]);
}

// ── Words for the panel ──
const number = (n) => Math.round(n).toLocaleString('en-US');

function duration(days) {
  if (days < 2) {
    const minutes = Math.round(days * 1440);
    return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
  }
  if (days < 1000) return `${days < 100 ? days.toFixed(1) : number(days)} days`;
  return `${(days / 365.25).toFixed(1)} years`;
}

function distance(km) {
  const seconds = km / 299792.458;
  const light = seconds < 120 ? `${seconds.toFixed(1)} light-seconds`
    : seconds < 7200 ? `${Math.round(seconds / 60)} light-minutes`
      : `${(seconds / 3600).toFixed(1)} light-hours`;
  const size = km < 1e7 ? `${number(km)} km` : km < 1e9 ? `${number(km / 1e6)} million km` : `${(km / 1e9).toFixed(2)} billion km`;
  return `${size} · ${light}`;
}

// The close-up spins every body at one turn per SPIN_SECONDS, whatever its real day.
export const SPIN_SECONDS = 24;
export const speedUp = (name) => (turnDays(name) * 86400) / SPIN_SECONDS;

export function bodyFacts(name, ms) {
  const b = BODIES[name];
  const tilt = tiltDeg(name, daysFromJ2000(ms));
  const backward = tilt > 90;
  const moons = MOONS[name] || [];
  const faster = speedUp(name);
  const sped = faster < 1e4 ? number(Math.round(faster / 10) * 10) : `${number(Math.round(faster / 1000))},000`;
  return {
    kind: b.kind,
    day: `${duration(turnDays(name))}${name === 'Sun' ? ' at its equator' : ''}${backward ? ', backwards' : ''}`,
    year: name === 'Sun' ? null : duration(orbitDays(name)),
    tilt: `${tilt < 10 ? tilt.toFixed(1) : Math.round(tilt)}°${tilt > 150 ? ', upside down' : tilt > 80 ? ', on its side' : ''}`,
    width: `${number(2 * b.eq)} km`,
    distance: distance(seenFrom(name, new Date(ms)).km),
    moons: moons.map((m) => m.name),
    sped,
  };
}
