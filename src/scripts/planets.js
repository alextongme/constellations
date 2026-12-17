// Where the planets are on a given date. No Three.js here, so the tests run it in Node.
//
// Orbits: JPL's "Approximate Positions of the Planets", Table 1 (Standish),
// good to a few arcminutes between 1800 and 2050. Each row is a, e, I, L,
// longitude of perihelion, longitude of the node at J2000, then the rate of
// each per Julian century. Angles in degrees, a in AU, in the J2000 ecliptic.
const ELEMENTS = {
  Mercury: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593,
    0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  Venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255,
    0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
  Earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0,
    0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  Mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891,
    0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  Jupiter: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909,
    -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  Saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448,
    -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
  Uranus: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503,
    -0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
  Neptune: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574,
    0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
  // The dwarf planets, in the same form: a straight-line fit, made here, to
  // JPL Horizons' osculating elements every 5 years from 1800 to 2050.
  // Seen from the Sun, the fit strays from those at most 9′ for Pluto, 12′ for
  // Haumea, 9′ for Makemake and 3′ for Eris, but 33′ for Ceres, which
  // Jupiter tugs back and forth around its average orbit.
  Ceres: [2.767593876, 0.07781471606, 10.5948022, 160.79327, 153.0698829, 80.55962322,
    0.00034940972, -0.00043634698, -0.017040805, 7819.542, 1.7297142, -1.4877735],
  Pluto: [39.55351307, 0.2499692157, 17.1585999, 238.900231, 224.0398737, 110.3793962,
    0.023968775, 0.0012961978, 0.024069443, 145.16583, -0.034864254, 0.07756846],
  Haumea: [43.14257514, 0.1941974936, 28.2053744, 192.3171487, 1.9648023, 121.944765,
    -0.031068462, -0.0014095289, 0.001711571, 127.31046, 0.022387282, -0.014006578],
  Makemake: [45.55240648, 0.159957001, 29.0028495, 155.6127403, 15.8066039, 79.43939448,
    -0.010784193, -0.00074494724, -0.0010959362, 117.38571, 0.28387035, -0.011573389],
  Eris: [67.87666014, 0.4376648264, 43.9912983, 21.0558556, 187.1741634, 35.97697847,
    -0.0052267827, -0.00026592158, -0.00079588118, 64.500149, -0.07902804, -0.0007326523],
};

// The years the orbits above are good for.
export const VALID_FROM = Date.UTC(1800, 0, 1);
export const VALID_TO = Date.UTC(2050, 11, 31);

// Brightness (Meeus, Astronomical Algorithms ch. 41): the magnitude at 1 AU
// from both Sun and Earth, then 5 log10(r Δ), then a term for the phase angle
// i in degrees. Saturn's rings are added separately.
const MAGNITUDE = {
  Mercury: (i) => -0.42 + 0.038 * i - 0.000273 * i ** 2 + 0.000002 * i ** 3,
  Venus: (i) => -4.4 + 0.0009 * i + 0.000239 * i ** 2 - 0.00000065 * i ** 3,
  Mars: (i) => -1.52 + 0.016 * i,
  Jupiter: (i) => -9.4 + 0.005 * i,
  Saturn: (i) => -8.88 + 0.044 * i,
  Uranus: () => -7.19,
  Neptune: () => -6.87,
};

// The dwarf planets the way JPL Horizons works them out: the H, G system for
// small bodies, with H and G from JPL's Small-Body Database (G = 0.15 where
// it gives none), and for Pluto the planet-style line Horizons' figures fit.
const hg = (H, G) => (i) => {
  const t = Math.tan((i * RAD) / 2);
  return H - 2.5 * Math.log10((1 - G) * Math.exp(-3.33 * t ** 0.63) + G * Math.exp(-1.87 * t ** 1.22));
};
const DWARF_MAGNITUDE = {
  Ceres: hg(3.34, 0.12),
  Pluto: (i) => -1.01 + 0.041 * i,
  Haumea: hg(0.14, 0.15),
  Makemake: hg(-0.25, 0.15),
  Eris: hg(-1.26, 0.15),
};

// Approximate B−V colour of each planet's reflected sunlight, so it is tinted
// the same way as the stars: Mars orange, Neptune pale blue-white.
const COLOUR_INDEX = {
  Mercury: 0.93, Venus: 0.82, Mars: 1.36, Jupiter: 0.83, Saturn: 1.04, Uranus: 0.56, Neptune: 0.41,
  Ceres: 0.71, Pluto: 0.87, Haumea: 0.64, Makemake: 0.83, Eris: 0.78,
};

// All eight planets besides Earth. Neptune, about magnitude 7.8, is too faint
// for the eye, unlike every star here, but is shown so the set is whole.
export const PLANETS = Object.keys(MAGNITUDE);

// The five dwarf planets, out from the Sun. All need a telescope: Ceres at
// its brightest is about magnitude 7, Eris about 19.
export const DWARF_PLANETS = Object.keys(DWARF_MAGNITUDE);
const ALL_MAGNITUDE = { ...MAGNITUDE, ...DWARF_MAGNITUDE };

const RAD = Math.PI / 180;
const OBLIQUITY = 23.43928 * RAD; // J2000

export function julianCenturies(date) {
  return (date.getTime() / 86400000 + 2440587.5 - 2451545) / 36525;
}

// Heliocentric position in AU, J2000 ecliptic axes.
export function heliocentric(name, T) {
  const el = ELEMENTS[name];
  const [a, e, inc, L, peri, node] = el.slice(0, 6).map((v, k) => v + el[k + 6] * T);
  const w = (peri - node) * RAD;
  const O = node * RAD;
  const I = inc * RAD;
  const M = ((((L - peri) % 360) + 540) % 360 - 180) * RAD;
  let E = M + e * Math.sin(M);
  for (let k = 0; k < 8; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const xp = a * (Math.cos(E) - e);
  const yp = a * Math.sqrt(1 - e * e) * Math.sin(E);
  return [
    (Math.cos(w) * Math.cos(O) - Math.sin(w) * Math.sin(O) * Math.cos(I)) * xp
      + (-Math.sin(w) * Math.cos(O) - Math.cos(w) * Math.sin(O) * Math.cos(I)) * yp,
    (Math.cos(w) * Math.sin(O) + Math.sin(w) * Math.cos(O) * Math.cos(I)) * xp
      + (-Math.sin(w) * Math.sin(O) + Math.cos(w) * Math.cos(O) * Math.cos(I)) * yp,
    Math.sin(w) * Math.sin(I) * xp + Math.cos(w) * Math.sin(I) * yp,
  ];
}

// Saturn's rings add light as they open toward us: B is their tilt to the
// line of sight, from the ring plane's inclination and node (Meeus ch. 45).
function saturnRingTilt(lon, lat, T) {
  const i = (28.075216 - 0.012998 * T) * RAD;
  const node = (169.50847 + 1.394681 * T) * RAD;
  return Math.asin(Math.sin(i) * Math.cos(lat) * Math.sin(lon - node) - Math.cos(i) * Math.sin(lat));
}

const sin = Math.sin;
const cos = Math.cos;

// J2000 ecliptic to J2000 equatorial, the frame the stars are in.
function eclipticToEquatorial([x, y, z]) {
  return [x, cos(OBLIQUITY) * y - sin(OBLIQUITY) * z, sin(OBLIQUITY) * y + cos(OBLIQUITY) * z];
}

const unit = (v) => {
  const len = Math.hypot(...v);
  return v.map((c) => c / len);
};

// The Moon as seen from the centre of the Earth (Paul Schlyter's method: a
// Kepler orbit plus the 17 largest perturbations from the Sun's pull), good
// to a few arcminutes. From the Earth's surface it sits up to a degree off
// that, depending on where you stand. Also the Sun's direction, which lights
// it, the fraction of it lit and its width in degrees.
export function moonOn(date) {
  const d = date.getTime() / 86400000 + 2440587.5 - 2451543.5; // days from 1999 Dec 31, 0h
  const N = (125.1228 - 0.0529538083 * d) * RAD;
  const i = 5.1454 * RAD;
  const w = (318.0634 + 0.1643573223 * d) * RAD;
  const e = 0.0549;
  const M = (115.3654 + 13.0649929509 * d) * RAD;
  let E = M + e * sin(M);
  for (let k = 0; k < 8; k++) E -= (E - e * sin(E) - M) / (1 - e * cos(E));
  const xv = 60.2666 * (cos(E) - e);
  const yv = 60.2666 * Math.sqrt(1 - e * e) * sin(E);
  const v = Math.atan2(yv, xv);
  const r = Math.hypot(xv, yv);
  const xh = r * (cos(N) * cos(v + w) - sin(N) * sin(v + w) * cos(i));
  const yh = r * (sin(N) * cos(v + w) + cos(N) * sin(v + w) * cos(i));
  const zh = r * sin(v + w) * sin(i);

  const Ms = (356.047 + 0.9856002585 * d) * RAD;
  const Ls = Ms + (282.9404 + 4.70935e-5 * d) * RAD;
  const Lm = M + w + N;
  const D = Lm - Ls;
  const F = Lm - N;
  const lon = Math.atan2(yh, xh) + RAD * (
    -1.274 * sin(M - 2 * D) + 0.658 * sin(2 * D) - 0.186 * sin(Ms) - 0.059 * sin(2 * M - 2 * D)
    - 0.057 * sin(M - 2 * D + Ms) + 0.053 * sin(M + 2 * D) + 0.046 * sin(2 * D - Ms) + 0.041 * sin(M - Ms)
    - 0.035 * sin(D) - 0.031 * sin(M + Ms) - 0.015 * sin(2 * F - 2 * D) + 0.011 * sin(M - 4 * D)
    - 3.82394e-5 * d); // the last term undoes precession: of date back to J2000
  const lat = Math.atan2(zh, Math.hypot(xh, yh)) + RAD * (
    -0.173 * sin(F - 2 * D) - 0.055 * sin(M - F - 2 * D) - 0.046 * sin(M + F - 2 * D)
    + 0.033 * sin(F + 2 * D) + 0.017 * sin(2 * M + F));
  const earthRadii = r - 0.58 * cos(M - 2 * D) - 0.46 * cos(2 * D);

  const eq = eclipticToEquatorial([cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)]);
  const earth = heliocentric('Earth', julianCenturies(date));
  const sunEq = unit(eclipticToEquatorial(earth.map((c) => -c)));
  // Phase angle at the Moon, from its angle to the Sun seen from Earth.
  const sunRadii = Math.hypot(...earth) * 23454.8;
  const elongation = Math.acos(Math.max(-1, Math.min(1, eq[0] * sunEq[0] + eq[1] * sunEq[1] + eq[2] * sunEq[2])));
  const phase = Math.atan2(sunRadii * sin(elongation), earthRadii - sunRadii * cos(elongation));
  return {
    eq,
    sunEq,
    ra: ((Math.atan2(eq[1], eq[0]) / RAD) + 360) % 360,
    dec: Math.asin(eq[2]) / RAD,
    lit: (1 + cos(phase)) / 2,
    widthDeg: (2 * Math.asin(1737.4 / (earthRadii * 6378.14))) / RAD,
    km: earthRadii * 6378.14,
  };
}

const AU_KM = 149597870.7;
const EARTH_VIEW = 40 * RAD;
export const SUN_RADIUS_KM = 695700;

// A ball that scatters light evenly (Lambert): how bright it is at phase
// angle a (radians), 1 when full. For Earth seen from the Moon, whose light
// is the Moon's earthshine.
export const lambertPhase = (a) => (Math.sin(a) + (Math.PI - a) * Math.cos(a)) / Math.PI;

// The Sun as seen from Earth: direction, RA and Dec, width and distance.
export function sunOn(date) {
  const earth = heliocentric('Earth', julianCenturies(date));
  const eq = unit(eclipticToEquatorial(earth.map((c) => -c)));
  const km = Math.hypot(...earth) * AU_KM;
  return {
    eq,
    ra: ((Math.atan2(eq[1], eq[0]) / RAD) + 360) % 360,
    dec: Math.asin(eq[2]) / RAD,
    widthDeg: (2 * Math.asin(SUN_RADIUS_KM / km)) / RAD,
    km,
  };
}

// For the close-up: from the body, the direction to the Sun (which lights it)
// and to the Earth (where the view starts), as unit vectors in J2000
// equatorial axes, and its distance from Earth and from the Sun in km. The
// Sun has no light direction, being the light. Earth is a body here too.
export function seenFrom(name, date) {
  if (name === 'Earth') {
    // Earth is nowhere in its own sky, so its view starts on the day side,
    // EARTH_VIEW round its axis to the west of the Sun: the morning's edge
    // of night shows down one side. km is 0: it is no distance from itself.
    const s = sunOn(date);
    const c = cos(-EARTH_VIEW), t = sin(-EARTH_VIEW);
    return { sun: s.eq, earth: [c * s.eq[0] - t * s.eq[1], t * s.eq[0] + c * s.eq[1], s.eq[2]], km: 0, sunKm: s.km };
  }
  if (name === 'Sun') {
    const s = sunOn(date);
    return { sun: null, earth: s.eq.map((c) => -c), km: s.km };
  }
  if (name === 'Moon') {
    const m = moonOn(date);
    return { sun: m.sunEq, earth: m.eq.map((c) => -c), km: m.km, sunKm: sunOn(date).km };
  }
  const T = julianCenturies(date);
  const earth = heliocentric('Earth', T);
  const helio = heliocentric(name, T);
  const toEarth = earth.map((c, k) => c - helio[k]);
  return {
    sun: unit(eclipticToEquatorial(helio.map((c) => -c))),
    earth: unit(eclipticToEquatorial(toEarth)),
    km: Math.hypot(...toEarth) * AU_KM,
    sunKm: Math.hypot(...helio) * AU_KM,
  };
}

// The pole of a body's orbit, J2000 equatorial: the ecliptic's for the Sun
// and the Moon, so their tilts come out against Earth's orbit, as usually given.
export function orbitPole(name) {
  const el = ELEMENTS[name];
  if (!el) return eclipticToEquatorial([0, 0, 1]);
  const i = el[2] * RAD;
  const node = el[5] * RAD;
  return eclipticToEquatorial([Math.sin(i) * Math.sin(node), -Math.sin(i) * Math.cos(node), Math.cos(i)]);
}

// How long one orbit takes, in days, from Kepler's third law.
export function orbitDays(name) {
  return name === 'Moon' ? 27.321661 : Math.pow(ELEMENTS[name][0], 1.5) * 365.25636;
}

// Each planet, then each dwarf planet, as seen from Earth on the date: a unit
// vector in J2000 equatorial axes (the same frame as the stars), RA and Dec
// in degrees, and its magnitude and colour index.
export function planetsOn(date) {
  const T = julianCenturies(date);
  const earth = heliocentric('Earth', T);
  const R = Math.hypot(...earth);
  return [...PLANETS, ...DWARF_PLANETS].map((name) => {
    const helio = heliocentric(name, T);
    const geo = helio.map((c, k) => c - earth[k]);
    const r = Math.hypot(...helio);
    const delta = Math.hypot(...geo);
    const phase = Math.acos(Math.max(-1, Math.min(1, (r * r + delta * delta - R * R) / (2 * r * delta)))) / RAD;
    let mag = ALL_MAGNITUDE[name](phase) + 5 * Math.log10(r * delta);
    if (name === 'Saturn') {
      const sinB = Math.sin(Math.abs(saturnRingTilt(Math.atan2(geo[1], geo[0]), Math.asin(geo[2] / delta), T)));
      mag += -2.6 * sinB + 1.25 * sinB * sinB;
    }
    const [x, y, z] = [
      geo[0],
      Math.cos(OBLIQUITY) * geo[1] - Math.sin(OBLIQUITY) * geo[2],
      Math.sin(OBLIQUITY) * geo[1] + Math.cos(OBLIQUITY) * geo[2],
    ].map((c) => c / delta);
    return {
      name,
      eq: [x, y, z],
      ra: ((Math.atan2(y, x) / RAD) + 360) % 360,
      dec: Math.asin(z) / RAD,
      mag,
      bv: COLOUR_INDEX[name],
      au: delta,
    };
  });
}
