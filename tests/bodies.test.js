import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BODIES, MOONS, axes, moonAt, tiltDeg, turnDays } from '../src/scripts/bodies.js';
import { sunOn } from '../src/scripts/planets.js';

// Published axial tilts in degrees (NASA planetary fact sheets): a typo in a
// pole's RA or Dec shows up here as a wrong tilt.
const TILT = { Sun: 7.25, Moon: 1.54, Mercury: 0.034, Venus: 177.36, Mars: 25.19, Jupiter: 3.13, Saturn: 26.73, Uranus: 97.77, Neptune: 28.32 };

// Published rotation periods in hours.
const DAY_HOURS = { Mercury: 1407.6, Venus: 5832.5, Moon: 655.7, Mars: 24.62, Jupiter: 9.925, Saturn: 10.656, Uranus: 17.24 };

describe('the close-up bodies', () => {
  for (const [name, tilt] of Object.entries(TILT)) {
    it(`tilts ${name} by ${tilt}°`, () => {
      assert.ok(Math.abs(tiltDeg(name, 9800) - tilt) < 0.1, `${tiltDeg(name, 9800).toFixed(2)}°`);
    });
  }

  for (const [name, hours] of Object.entries(DAY_HOURS)) {
    it(`turns ${name} once in ${hours} hours`, () => {
      assert.ok(Math.abs(turnDays(name) * 24 - hours) / hours < 0.002);
    });
  }

  it('gives each body right-handed axes of unit length', () => {
    for (const name of Object.getOwnPropertyNames(BODIES)) {
      const { x, y, z } = axes(name, 1234.5);
      for (const a of [x, y, z]) assert.ok(Math.abs(Math.hypot(...a) - 1) < 1e-9);
      const zx = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      assert.ok(zx.every((c, k) => Math.abs(c - y[k]) < 1e-9));
    }
  });

  it('brings each moon back to its start after one orbit', () => {
    for (const m of Object.values(MOONS).flat()) {
      const start = moonAt(m, Date.UTC(2026, 11, 10));
      const later = moonAt(m, Date.UTC(2026, 11, 10) + m.days * 86400000);
      assert.ok(Math.hypot(...start.map((c, k) => c - later[k])) < 1, m.name);
      assert.ok(Math.abs(Math.hypot(...start) - Math.hypot(...m.r)) < 1e-6, m.name);
    }
  });
});

describe('sunOn', () => {
  // At the December solstice the Sun is at its farthest south, Dec −23.44°,
  // and on the 270° line of RA of the date, about 269.6° in J2000 axes by 2026.
  it('puts the Sun at the solstice point on 21 Dec 2026', () => {
    const s = sunOn(new Date('2026-12-21T20:50:00Z'));
    assert.ok(Math.abs(s.dec + 23.44) < 0.05, `Dec ${s.dec.toFixed(3)}`);
    assert.ok(Math.abs(s.ra - 269.63) < 0.1, `RA ${s.ra.toFixed(3)}`);
  });

  it('is about half a degree wide', () => {
    const s = sunOn(new Date('2026-12-21T20:50:00Z'));
    assert.ok(Math.abs(s.widthDeg - 0.542) < 0.005, `${s.widthDeg.toFixed(3)}°`);
  });
});
