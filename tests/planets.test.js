import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lambertPhase, moonOn, planetsOn } from '../src/scripts/planets.js';

// RA, Dec and magnitude from JPL Horizons (astrometric, J2000, geocentric) at 00:00 UT.
const HORIZONS = {
  '2026-12-10': {
    Mercury: [243.32744, -20.69303, -0.689],
    Venus: [212.15471, -10.4024, -4.801],
    Mars: [157.45368, 12.19684, 0.257],
    Jupiter: [149.14801, 13.42654, -2.255],
    Saturn: [7.94086, 0.65309, 0.649],
    Uranus: [60.67981, 20.55556, 5.603],
    Neptune: [1.68711, -0.78676, 7.735],
  },
  // Mars at its closest in 60,000 years.
  '2003-08-28': { Mars: [339.5151, -15.77948, -2.862] },
};

const RAD = Math.PI / 180;
const arcminApart = (ra1, dec1, ra2, dec2) => Math.acos(Math.min(1,
  Math.sin(dec1 * RAD) * Math.sin(dec2 * RAD) + Math.cos(dec1 * RAD) * Math.cos(dec2 * RAD) * Math.cos((ra1 - ra2) * RAD))) / RAD * 60;

describe('planetsOn', () => {
  for (const [day, planets] of Object.entries(HORIZONS)) {
    it(`matches JPL Horizons on ${day}`, () => {
      const computed = planetsOn(new Date(`${day}T00:00:00Z`));
      for (const [name, [ra, dec, mag]] of Object.entries(planets)) {
        const p = computed.find((x) => x.name === name);
        assert.ok(arcminApart(p.ra, p.dec, ra, dec) < 8, `${name} is ${arcminApart(p.ra, p.dec, ra, dec).toFixed(1)}′ off`);
        assert.ok(Math.abs(p.mag - mag) < 0.25, `${name} magnitude ${p.mag.toFixed(2)}, JPL ${mag}`);
      }
    });
  }

  it('gives every planet but Earth, then the five dwarf planets', () => {
    assert.deepEqual(planetsOn(new Date()).map((p) => p.name),
      ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Ceres', 'Pluto', 'Haumea', 'Makemake', 'Eris']);
  });

  it('puts Jupiter and Saturn together at the 2020 great conjunction', () => {
    const [jupiter, saturn] = ['Jupiter', 'Saturn'].map((n) => planetsOn(new Date('2020-12-21T18:00:00Z')).find((p) => p.name === n));
    assert.ok(arcminApart(jupiter.ra, jupiter.dec, saturn.ra, saturn.dec) < 15);
  });
});

// The dwarf planets: RA, Dec and magnitude from JPL Horizons (astrometric,
// J2000, geocentric) at 00:00 UT, at both ends of the clock's range and now.
// Their orbits are a straight-line fit to Horizons' every 5 years, so they
// drift: on these days at most 10′ (Haumea in 2050), a third of the Moon's width.
const DWARFS = {
  '1900-01-01': {
    Ceres: [272.65544, -24.441037, 8.851],
    Pluto: [76.47963, 13.05072, 15.698],
    Haumea: [89.908103, 7.296122, 16.288],
    Makemake: [50.786724, 2.686503, 15.796],
    Eris: [8.32952, -32.63548, 18.491],
  },
  '2026-12-10': {
    Ceres: [115.24526, 26.902642, 7.431],
    Pluto: [306.76221, -23.530559, 14.609],
    Haumea: [221.42963, 13.25797, 17.275],
    Makemake: [202.82829, 19.549317, 17.139],
    Eris: [26.569215, -0.198953, 18.621],
  },
  '2050-01-01': {
    Ceres: [108.19598, 29.34652, 6.845],
    Pluto: [343.55287, -20.744191, 15.248],
    Haumea: [242.91464, 4.478898, 17.013],
    Makemake: [219.17053, 7.536016, 17.12],
    Eris: [29.487616, 6.040664, 18.521],
  },
};

describe('planetsOn, dwarf planets', () => {
  for (const [day, bodies] of Object.entries(DWARFS)) {
    it(`matches JPL Horizons on ${day}`, () => {
      const computed = planetsOn(new Date(`${day}T00:00:00Z`));
      for (const [name, [ra, dec, mag]] of Object.entries(bodies)) {
        const p = computed.find((x) => x.name === name);
        assert.ok(arcminApart(p.ra, p.dec, ra, dec) < 10, `${name} is ${arcminApart(p.ra, p.dec, ra, dec).toFixed(1)}′ off`);
        assert.ok(Math.abs(p.mag - mag) < 0.05, `${name} magnitude ${p.mag.toFixed(2)}, JPL ${mag}`);
      }
    });
  }
});

// RA, Dec, percent lit and width in arcseconds, from JPL Horizons at 00:00 UT.
const MOON = {
  '2026-12-10': [267.8298, -27.51444, 0.97159, 1766.055],
  '2020-12-21': [351.27467, -9.51045, 40.58905, 1806.727],
  '2003-08-28': [161.32867, 13.15991, 0.27715, 1912.399],
  '2045-06-01': [264.21205, -27.69167, 98.26146, 1805.8],
  '2026-12-24': [91.02067, 27.37755, 99.87621, 2008.895],
};

describe('moonOn', () => {
  for (const [day, [ra, dec, lit, width]] of Object.entries(MOON)) {
    it(`matches JPL Horizons on ${day}`, () => {
      const m = moonOn(new Date(`${day}T00:00:00Z`));
      assert.ok(arcminApart(m.ra, m.dec, ra, dec) < 5, `${arcminApart(m.ra, m.dec, ra, dec).toFixed(1)}′ off`);
      assert.ok(Math.abs(m.lit * 100 - lit) < 1, `${(m.lit * 100).toFixed(1)}% lit, JPL ${lit}%`);
      assert.ok(Math.abs(m.widthDeg * 3600 - width) < 10, `${(m.widthDeg * 3600).toFixed(0)}″ wide, JPL ${width}″`);
    });
  }
});

describe('the light of an evenly scattering ball (earthshine)', () => {
  it('is 1 when full, 1/π at half and none when new', () => {
    assert.ok(Math.abs(lambertPhase(0) - 1) < 1e-12);
    assert.ok(Math.abs(lambertPhase(Math.PI / 2) - 1 / Math.PI) < 1e-12);
    assert.ok(Math.abs(lambertPhase(Math.PI)) < 1e-12);
  });
});
