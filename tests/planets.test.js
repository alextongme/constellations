import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { moonOn, planetsOn } from '../src/scripts/planets.js';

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

  it('gives every planet but Earth', () => {
    assert.equal(planetsOn(new Date()).length, 7);
  });

  it('puts Jupiter and Saturn together at the 2020 great conjunction', () => {
    const [jupiter, saturn] = ['Jupiter', 'Saturn'].map((n) => planetsOn(new Date('2020-12-21T18:00:00Z')).find((p) => p.name === n));
    assert.ok(arcminApart(jupiter.ra, jupiter.dec, saturn.ra, saturn.dec) < 15);
  });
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
