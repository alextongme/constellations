// Shape, spin and moons of the Sun, the Moon and the planets, for the
// close-up view. No Three.js here, so the tests run it in Node.
//
// Poles, prime meridians and spin: the IAU Working Group on Cartographic
// Coordinates and Rotational Elements, 2015 report (Archinal et al. 2018).
// pole is the RA and Dec in degrees that the north pole points at. The prime
// meridian sits at W = w0 + rate × days from J2000, in degrees, measured
// along the equator; a negative rate is a backward spin (Venus, Uranus).
// Radii in km at the equator and at the pole, from the same report.
import { moonOn, orbitDays, orbitPole, seenFrom } from './planets.js';

const RAD = Math.PI / 180;
const DAY_MS = 86400000;
const J2000 = Date.UTC(2000, 0, 1, 12);

export const BODIES = {
  Sun: { kind: 'Star', eq: 695700, polar: 695700, pole: [286.13, 63.87], w0: 84.176, rate: 14.1844 },
  Moon: { kind: 'Moon', eq: 1737.4, polar: 1737.4, pole: [269.9949, 66.5392], w0: 38.3213, rate: 13.17635815 },
  Mercury: { kind: 'Planet', eq: 2440.53, polar: 2438.26, pole: [281.0103, 61.4155], w0: 329.5988, rate: 6.1385108 },
  Venus: { kind: 'Planet', eq: 6051.8, polar: 6051.8, pole: [272.76, 67.16], w0: 160.2, rate: -1.4813688 },
  // Earth: the pole of J2000, and the prime meridian from the IAU's mean
  // sidereal time, so the ground is turned as it is under the space station
  // (earthTurn in station-data.js): Greenwich 280.46061837° from the March
  // equinox at J2000, which is 90° on from where w0 is measured.
  Earth: { kind: 'Planet', eq: 6378.137, polar: 6356.752, pole: [0, 90], w0: 190.46061837, rate: 360.98564736629 },
  // Mars from the 2009 report: the 2015 one gives the same pole only with its
  // long-period terms added.
  Mars: { kind: 'Planet', eq: 3396.19, polar: 3376.2, pole: [317.68143, 52.8865], w0: 176.63, rate: 350.89198226 },
  Jupiter: { kind: 'Planet', eq: 71492, polar: 66854, pole: [268.056595, 64.495303], w0: 284.95, rate: 870.536 },
  // Rings: the inner edge of the C ring to the outer edge of the A ring.
  Saturn: { kind: 'Planet', eq: 60268, polar: 54364, pole: [40.589, 83.537], w0: 38.9, rate: 810.7939024, rings: [74658, 136775] },
  Uranus: { kind: 'Planet', eq: 25559, polar: 24973, pole: [257.311, -15.175], w0: 203.81, rate: -501.1600928 },
  Neptune: { kind: 'Planet', eq: 24764, polar: 24341, pole: [299.36, 43.46], w0: 249.978, rate: 541.1397757 },
  // Ceres: pole and spin from the IAU 2015 report, shape from Dawn (Park et
  // al. 2016, via JPL's Small-Body Database).
  Ceres: { kind: 'Dwarf planet', eq: 482.2, polar: 445.9, pole: [291.418, 66.764], w0: 170.65, rate: 952.1532 },
  // Pluto from the IAU 2015 report, which gives the dwarf planets the pole
  // they turn anticlockwise around. Charon has 0.122 of its mass (JPL
  // Horizons), enough that both go round a point outside Pluto.
  Pluto: { kind: 'Dwarf planet', eq: 1188.3, polar: 1188.3, pole: [132.993, -6.163], w0: 302.695, rate: 56.3625225, massRatio: 0.122 },
  // Haumea is an egg, 2,322 × 1,704 × 1,026 km, the longest axis set along
  // its prime meridian. Its equator is taken to be the plane of its ring,
  // whose pole is from the 2017 occultation (Ortiz et al., Nature 550, 219);
  // spin from JPL's Small-Body Database. No prime meridian is defined.
  Haumea: { kind: 'Dwarf planet', eq: 1161, eq2: 852, polar: 513, pole: [285.1, -10.6], w0: 0, rate: 360 / (3.9154 / 24) },
  // No one has measured the poles of Makemake and Eris: they are drawn
  // upright to their orbits (pole: null). Makemake's size is Brown's 2013
  // reading of its occultation, its spin from JPL's Small-Body Database.
  // Eris's width is from its 2010 occultation (Sicardy et al. 2011), and it
  // keeps one face to its moon Dysnomia (Szakáts et al. 2023), so it turns
  // once in Dysnomia's 15.785899 days (Holler et al. 2021).
  Makemake: { kind: 'Dwarf planet', eq: 717, polar: 710, pole: null, w0: 0, rate: 360 / (22.8266 / 24) },
  Eris: { kind: 'Dwarf planet', eq: 1163, polar: 1163, pole: null, w0: 0, rate: 360 / 15.785899 },
};

// The photographs: a map of each body a spacecraft has been to, the whole
// globe unrolled flat (public/textures, made by scripts/textures.py; sources
// in src/data/NOTICE.md). Longitude 0 is at the middle of each map, 180 at
// Pluto's (centre). Ceres and the small moons are still drawn, and so are
// Haumea, Makemake and Eris, which nothing has ever flown past. The Sun's
// Earth-facing side is NASA's newest photograph (sun-photo.js); its far side
// is drawn.
// luma: the body's brightness, sharper than its colour map: the colour
// comes from map, the light and dark from luma.
// px: the width of the sharper of the two.
// tilt: the slope of the ground toward the east and the north (two grey
// pictures, <tilt>-east.webp and <tilt>-north.webp, tiltPx wide), so the
// Sun shades real mountains. Measured heights: the Moon's from LRO's laser
// altimeter (LOLA), Mars's from Mars Global Surveyor's (MOLA).
// horizon: how high the skyline stands toward the east, north, west and
// south of each point (<horizon>-east.webp and so on), so crater walls and
// mountains cast their shadows.
// surge: how dusty ground brightens as the Sun comes round behind you, the
// opposition surge: Hapke's B0 and h, and the phase angle in degrees at
// which the map was photographed (or normalised), where the surge adds
// nothing to it. The Moon's from Helfenstein and Veverka's fit to the whole
// Moon (1987, NASA NTRS 19870013999): h 0.07, and B0 = S(0) / (w (1 + b +
// c)) = 0.71 / (0.21 × 1.68) = 2.01, as their abstract gives it; LROC's
// mosaic is normalised to a phase angle of 60°.
// shine: Earth lights the night side (earthshine).
// NASA's tiles (body-tiles.js) take over only where the screen needs more
// than px and tiltPx.
// k: how clouds dim toward the edge of the disc (Minnaert's law: 1 dims
// like a matt ball). Without it the body is bare dusty ground, which is as
// bright at the edge as in the middle, like the full Moon.
// rings: one row across the rings from RING_SPAN_KM[0] out to RING_SPAN_KM[1]
// from Saturn's centre, with their colour and how much light they stop.
export const MAPS = {
  Moon: {
    map: 'moon.webp', luma: 'moon-luma.webp', px: 8192, tilt: 'moon-tilt', tiltPx: 5760, horizon: 'moon-horizon',
    surge: [2.01, 0.07, 60], shine: true,
  },
  Mercury: { map: 'mercury.webp' },
  Venus: { map: 'venus.webp', k: 0.9 },
  Mars: { map: 'mars.webp', px: 4096, k: 0.7, tilt: 'mars-tilt', tiltPx: 5760 },
  Jupiter: { map: 'jupiter.webp', k: 0.95 },
  Saturn: { map: 'saturn.webp', k: 0.95, rings: 'saturn-rings.png' },
  Uranus: { map: 'uranus.webp', k: 1 },
  Neptune: { map: 'neptune.webp', k: 1 },
  Pluto: { map: 'pluto.webp', centre: 180 },
  Charon: { map: 'charon.webp' },
};
export const RING_SPAN_KM = [70000, 141000];

// Moons, each from its position and velocity relative to its planet in JPL
// Horizons (ICRF, km and km/s) at EPOCH. Each is moved along a circle in the
// plane those two give, at its real period, so it is where it really is near
// that date and drifts slowly along its orbit far from it. Radii are JPL's
// mean radii.
const EPOCH = Date.UTC(2026, 11, 10);
// Earth's Moon is the one the sky view draws (moonOn in planets.js), from
// Earth's centre in km, so it is in the same place in both.
const moonKm = (ms) => {
  const m = moonOn(new Date(ms));
  return m.eq.map((c) => c * m.km);
};
export const MOONS = {
  // at: where it is at any time, in place of the circle the others move on.
  // r and v, its place and the way it is heading at EPOCH, give its pole.
  Earth: [
    { name: 'Moon', radius: 1737.4, days: 27.321661, at: moonKm,
      r: moonKm(EPOCH), v: moonKm(EPOCH + 1000).map((c, k) => c - moonKm(EPOCH)[k]) },
  ],
  Jupiter: [
    { name: 'Io', radius: 1821.49, days: 1.769137786,
      r: [126210.9266383654, -362753.9570950677, -171125.3229675843],
      v: [16.57117085496168, 4.651991276843661, 2.484129328188972] },
    { name: 'Europa', radius: 1560.8, days: 3.551181041,
      r: [-418276.7046778915, 471803.7233136855, 212313.1132011052],
      v: [-10.74470745371882, -7.830443497841512, -3.914078548776275] },
    { name: 'Ganymede', radius: 2631.2, days: 7.15455296,
      r: [818260.2713728803, -623497.8183776587, -285830.7510646315],
      v: [7.001020341522231, 7.497456428111779, 3.710443591727155] },
    { name: 'Callisto', radius: 2410.3, days: 16.6890184,
      r: [547786.853976429, -1631129.218515637, -760574.177165516],
      v: [7.83772955294034, 2.170235235434038, 1.139254169428375] },
  ],
  Uranus: [
    { name: 'Ariel', radius: 578.9, days: 2.520379,
      r: [183124.3060013993, -28417.42750187559, -45845.35139406974],
      v: [-1.03377661546637, 1.664437884826151, -5.149625252107025] },
    { name: 'Umbriel', radius: 584.7, days: 4.144177,
      r: [-258053.2548329384, 61332.00129870578, -12968.83463404845],
      v: [-0.480966882968376, -1.14610977361069, 4.506635198867596] },
    { name: 'Titania', radius: 788.9, days: 8.705869,
      r: [-425459.8902460419, 97999.92115999501, -7977.517282562916],
      v: [-0.2801488746106583, -0.9111412220728184, 3.513924220258293] },
    { name: 'Oberon', radius: 761.4, days: 13.463237,
      r: [-217985.9192282232, 188022.0306592618, -507286.145873951],
      v: [-2.848728707245976, 0.2742325623544252, 1.322469783796211] },
  ],
  Pluto: [
    { name: 'Charon', radius: 606, days: 6.387222,
      r: [6636.14043887491, 8627.652908392507, 16291.56061777767],
      v: [0.1455491903163468, 0.1175802680863493, -0.1215782579031938] },
  ],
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
const raDecOf = ([x, y, z]) => [Math.atan2(y, x) / RAD, Math.asin(z) / RAD];

// The pole's RA and Dec and the prime meridian on the day. The Moon's pole
// circles the ecliptic's every 18.6 years and Neptune's wobbles too: these
// are the largest terms of each, from the same report.
function orientation(name, days) {
  const b = BODIES[name];
  let [ra, dec] = b.pole || raDecOf(orbitPole(name));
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
  if (moon.at) return moon.at(ms);
  const n = unit(cross(moon.r, moon.v));
  const across = cross(n, moon.r);
  const a = ((2 * Math.PI) / moon.days) * ((ms - EPOCH) / DAY_MS);
  return moon.r.map((c, k) => Math.cos(a) * c + Math.sin(a) * across[k]);
}

// The body and its moons, km, J2000 equatorial, from the point they all go
// round. That is the body's centre, except for Pluto: Charon, with massRatio
// of its mass, swings it round a point 2,100 km from its centre, above its surface.
export function systemAt(name, ms) {
  const moons = (MOONS[name] || []).map((m) => moonAt(m, ms));
  const q = BODIES[name].massRatio || 0;
  const body = q ? moons[0].map((c) => (-q / (1 + q)) * c) : [0, 0, 0];
  return { body, moons: moons.map((p) => p.map((c, k) => c + body[k])) };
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

// How long a close-up's flight in and out takes. Here rather than in
// closeup.js, so the sky can time the flight without loading the close-up.
export const IN_MS = 2600;
export const OUT_MS = 1600;

// A flight's own clock: time since it began, except that no frame counts for
// more than STEP_MS. A frame the browser stalls on (a phone uploading a big
// map) then pauses the flight for that moment instead of skipping it, so the
// fly-in is still seen. move needs a start; elapsed and last are kept on it.
export const STEP_MS = 50;
export function flightTime(move, now) {
  const step = Math.min(STEP_MS, Math.max(0, now - (move.last ?? move.start)));
  move.elapsed = (move.elapsed || 0) + step;
  move.last = now;
  return move.elapsed;
}

// The close-up spins every body at one turn per SPIN_SECONDS, whatever its real day.
export const SPIN_SECONDS = 120; // two minutes: slow enough to watch, quick enough to see turning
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
    tilt: !b.pole ? 'not measured'
      : `${tilt < 10 ? tilt.toFixed(1) : Math.round(tilt)}°${tilt > 150 ? ', upside down' : tilt > 80 ? ', on its side' : ''}`,
    width: b.eq2 ? `${number(2 * b.eq)} × ${number(2 * b.eq2)} × ${number(2 * b.polar)} km` : `${number(2 * b.eq)} km`,
    // Earth's is from the Sun: it is no distance from itself.
    distance: distance(name === 'Earth' ? seenFrom(name, new Date(ms)).sunKm : seenFrom(name, new Date(ms)).km),
    distanceFrom: name === 'Earth' ? 'the Sun' : 'Earth',
    moons: moons.map((m) => m.name),
    sped,
    poleKnown: Boolean(b.pole),
    mapped: Boolean(MAPS[name]),
  };
}
