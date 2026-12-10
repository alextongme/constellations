// Pure helpers for the sky. No Three.js here, so the tests run them in Node.

export const SKY_RADIUS = 1000; // the sphere the stars sit on in the sky view
export const SPACE_SCALE = 3; // scene units per parsec in the 3D view
export const LY_PER_PC = 3.26156;

// Columns of a row in sky.json's stars array.
export const X = 0, Y = 1, Z = 2, MAG = 3, ABSMAG = 4, CI = 5, NO_DIST = 6;

// Equatorial axes (+x toward the vernal equinox, +z toward the north celestial
// pole) to scene axes (y up). It is a rotation, not a reflection, so the sky
// seen from inside is the right way round, not mirrored.
export function equatorialToScene([x, y, z]) {
  return [x, z, -y];
}

export function unitFromRaDec(raDeg, decDeg) {
  const ra = (raDeg * Math.PI) / 180;
  const dec = (decDeg * Math.PI) / 180;
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
}

export function normalize(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

// Equatorial (J2000) to galactic, from the Hipparcos catalogue. Each row is a
// galactic axis written in equatorial terms: the galactic centre, the l = 90°
// direction, the north galactic pole.
export const EQ_TO_GAL = [
  [-0.0548755604, -0.873437090, -0.4838350155],
  [0.4941094279, -0.4448296300, 0.7469822445],
  [-0.8676661490, -0.1980763734, 0.4559837762],
];

export function galactic(eqUnit) {
  const [gx, gy, gz] = EQ_TO_GAL.map((r) => r[0] * eqUnit[0] + r[1] * eqUnit[1] + r[2] * eqUnit[2]);
  return {
    l: (Math.atan2(gy, gx) * 180) / Math.PI,
    b: (Math.asin(Math.max(-1, Math.min(1, gz))) * 180) / Math.PI,
  };
}

// B-V colour index to surface temperature (Ballesteros 2012).
export function bvToTemperature(bv) {
  return 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62));
}

// Temperature to an RGB tint, from a fit to blackbody colours (Tanner
// Helland). Scaled so the strongest channel is 1: brightness is shown by size.
export function temperatureToRgb(kelvin) {
  const t = kelvin / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const rgb = [r, g, b].map((c) => Math.max(0, Math.min(255, c)));
  const max = Math.max(...rgb) || 1;
  return rgb.map((c) => c / max);
}

// The tint a star is drawn with: its blackbody colour, eased a little toward
// white, because to the eye even a red giant looks orange, not red.
export function starColor(bv) {
  const rgb = temperatureToRgb(bvToTemperature(Math.max(-0.4, Math.min(2, bv))));
  return rgb.map((c) => 0.2 + 0.8 * c);
}

// Where each star and label sits in both views, in scene units.
export function starPositions(star) {
  const space = equatorialToScene([star[X], star[Y], star[Z]]);
  const dir = normalize(space);
  return {
    sky: dir.map((c) => c * SKY_RADIUS),
    space: space.map((c) => c * SPACE_SCALE),
  };
}

export function lightYears(star) {
  return Math.hypot(star[X], star[Y], star[Z]) * LY_PER_PC;
}

// The facts shown on a constellation's card, all read from the catalog.
export function constellationFacts(sky, constellation) {
  const indices = [...new Set(constellation.pairs.flat())];
  const brightest = indices.reduce((best, i) => (sky.stars[i][MAG] < sky.stars[best][MAG] ? i : best), indices[0]);
  const distances = indices.filter((i) => !sky.stars[i][NO_DIST]).map((i) => lightYears(sky.stars[i]));
  return {
    starCount: indices.length,
    brightest: { index: brightest, name: sky.names[brightest] || null, mag: sky.stars[brightest][MAG] },
    nearestLy: Math.min(...distances),
    farthestLy: Math.max(...distances),
    distancesLy: distances,
  };
}

// Where a distance sits on the card's strip, from 0 to 1: a log scale from 1
// to 10,000 light-years, so 10, 100 and 1,000 fall at a quarter, a half and
// three quarters. The same scale for every constellation, so they compare.
export function stripPosition(ly) {
  return Math.max(0, Math.min(1, Math.log10(ly) / 4));
}
