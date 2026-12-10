import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { planetsOn } from '../src/scripts/planets.js';

// RA, Dec and magnitude from JPL Horizons (astrometric, J2000, geocentric) at 00:00 UT.
const HORIZONS = {
  '2026-12-10': {
    Mercury: [243.32744, -20.69303, -0.689],
    Venus: [212.15471, -10.4024, -4.801],
    Mars: [157.45368, 12.19684, 0.257],
    Jupiter: [149.14801, 13.42654, -2.255],
    Saturn: [7.94086, 0.65309, 0.649],
    Uranus: [60.67981, 20.55556, 5.603],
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

  it('puts Jupiter and Saturn together at the 2020 great conjunction', () => {
    const [jupiter, saturn] = ['Jupiter', 'Saturn'].map((n) => planetsOn(new Date('2020-12-21T18:00:00Z')).find((p) => p.name === n));
    assert.ok(arcminApart(jupiter.ra, jupiter.dec, saturn.ra, saturn.dec) < 15);
  });
});
