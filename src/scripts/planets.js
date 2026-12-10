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
};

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
};

// Approximate B−V colour of each planet's reflected sunlight, so it is tinted
// the same way as the stars: Mars orange, Uranus pale blue-white.
const COLOUR_INDEX = { Mercury: 0.93, Venus: 0.82, Mars: 1.36, Jupiter: 0.83, Saturn: 1.04, Uranus: 0.56 };

// The naked-eye planets, Uranus included at about magnitude 5.7. Neptune,
// never brighter than about 7.8, is left out like the stars too faint to see.
export const PLANETS = Object.keys(MAGNITUDE);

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

// Each planet as seen from Earth on the date: a unit vector in J2000
// equatorial axes (the same frame as the stars), RA and Dec in degrees, and
// its magnitude and colour index.
export function planetsOn(date) {
  const T = julianCenturies(date);
  const earth = heliocentric('Earth', T);
  const R = Math.hypot(...earth);
  return PLANETS.map((name) => {
    const helio = heliocentric(name, T);
    const geo = helio.map((c, k) => c - earth[k]);
    const r = Math.hypot(...helio);
    const delta = Math.hypot(...geo);
    const phase = Math.acos(Math.max(-1, Math.min(1, (r * r + delta * delta - R * R) / (2 * r * delta)))) / RAD;
    let mag = MAGNITUDE[name](phase) + 5 * Math.log10(r * delta);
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
