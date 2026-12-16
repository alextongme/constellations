import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BODIES, MOONS, axes, bodyFacts, moonAt, systemAt, tiltDeg, turnDays } from '../src/scripts/bodies.js';
import { moonOn, seenFrom, sunOn } from '../src/scripts/planets.js';
import { earthTurn } from '../src/scripts/station-data.js';

// Published axial tilts in degrees (NASA planetary fact sheets; Ceres from
// NASA's Dawn mission pages): a typo in a pole's RA or Dec shows up here as a
// wrong tilt.
const TILT = {
  Sun: 7.25, Moon: 1.54, Mercury: 0.034, Venus: 177.36, Earth: 23.44, Mars: 25.19, Jupiter: 3.13, Saturn: 26.73, Uranus: 97.77, Neptune: 28.32,
  Ceres: 4, Pluto: 119.51,
};

// Published rotation periods in hours.
const DAY_HOURS = { Mercury: 1407.6, Venus: 5832.5, Earth: 23.9345, Moon: 655.7, Mars: 24.62, Jupiter: 9.925, Saturn: 10.656, Uranus: 17.24 };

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

  // Haumea has no published tilt. Its pole here is its ring's, from the 2017
  // occultation; a 2024 reading of its gravity field put it at RA 282.9°,
  // Dec −9.7°, within 3°.
  it("points Haumea's pole near its gravity-field pole", () => {
    const { z } = axes('Haumea', 9800);
    const other = [282.9, -9.7].map((d) => (d * Math.PI) / 180);
    const along = Math.cos(other[1]) * Math.cos(other[0]) * z[0] + Math.cos(other[1]) * Math.sin(other[0]) * z[1] + Math.sin(other[1]) * z[2];
    assert.ok(Math.acos(along) * (180 / Math.PI) < 3);
  });

  it('draws Makemake and Eris upright and says their poles are not measured', () => {
    for (const name of ['Makemake', 'Eris']) {
      assert.ok(tiltDeg(name, 9800) < 1e-6, name);
      assert.equal(bodyFacts(name, Date.UTC(2026, 11, 10)).tilt, 'not measured');
    }
  });

  it('turns Eris once per orbit of Dysnomia, and Haumea in under 4 hours', () => {
    assert.ok(Math.abs(turnDays('Eris') - 15.785899) < 1e-6);
    assert.ok(Math.abs(turnDays('Haumea') * 24 - 3.9154) < 1e-6);
  });

  // Charon has 0.122 of Pluto's mass, so the point they go round is 0.122 /
  // 1.122 of the way from Pluto to Charon: about 2,100 km out, above Pluto's surface.
  it('swings Pluto and Charon round the point between them', () => {
    const ms = Date.UTC(2027, 3, 1);
    const { body, moons } = systemAt('Pluto', ms);
    const pluto = Math.hypot(...body);
    assert.ok(pluto > BODIES.Pluto.eq && Math.abs(pluto - 2130) < 30, `${pluto.toFixed(0)} km`);
    assert.ok(body.every((c, k) => Math.abs(c + 0.122 * moons[0][k]) < 1e-6));
    assert.deepEqual(systemAt('Jupiter', ms).body, [0, 0, 0]);
  });

  // Earth's Moon is left out: it follows the sky's Moon, not a circle.
  it('brings each moon back to its start after one orbit', () => {
    for (const m of Object.values(MOONS).flat().filter((x) => !x.at)) {
      const start = moonAt(m, Date.UTC(2026, 11, 10));
      const later = moonAt(m, Date.UTC(2026, 11, 10) + m.days * 86400000);
      assert.ok(Math.hypot(...start.map((c, k) => c - later[k])) < 1, m.name);
      assert.ok(Math.abs(Math.hypot(...start) - Math.hypot(...m.r)) < 1e-6, m.name);
    }
  });
});

describe('Earth as a body', () => {
  const TIMES = [Date.UTC(2000, 0, 1, 12), Date.UTC(2026, 11, 15, 20, 20), Date.UTC(2049, 5, 21, 3)];
  const RAD = Math.PI / 180;

  // The same ground must face the same way under the space station and in
  // Earth's own close-up: Greenwich earthTurn round from the March equinox.
  it('turns Greenwich as the space station view does', () => {
    for (const ms of TIMES) {
      const { x, z } = axes('Earth', (ms - Date.UTC(2000, 0, 1, 12)) / 86400000);
      const g = earthTurn(ms);
      assert.ok(Math.hypot(x[0] - Math.cos(g), x[1] - Math.sin(g), x[2]) < 1e-6, new Date(ms).toISOString());
      assert.deepEqual(z.map((c) => Math.round(c * 1e9) / 1e9), [0, 0, 1]);
    }
  });

  it('starts its view on the day side, 40° west of the Sun, and is no distance from itself', () => {
    for (const ms of TIMES) {
      const seen = seenFrom('Earth', new Date(ms));
      const sun = sunOn(new Date(ms));
      assert.deepEqual(seen.sun, sun.eq);
      assert.ok(Math.abs(Math.hypot(...seen.earth) - 1) < 1e-12);
      assert.ok(Math.abs(seen.earth[2] - sun.eq[2]) < 1e-12, 'as far north as the Sun');
      const west = (Math.atan2(sun.eq[1], sun.eq[0]) - Math.atan2(seen.earth[1], seen.earth[0])) / RAD;
      assert.ok(Math.abs(((west % 360) + 360) % 360 - 40) < 1e-9, `${west.toFixed(3)}° west`);
      assert.equal(seen.km, 0);
      assert.equal(seen.sunKm, sun.km);
    }
  });

  it("puts its Moon where the sky's Moon is", () => {
    for (const ms of TIMES) {
      const m = moonOn(new Date(ms));
      const { body, moons } = systemAt('Earth', ms);
      assert.deepEqual(body, [0, 0, 0]);
      assert.equal(moons.length, 1);
      assert.ok(moons[0].every((c, k) => Math.abs(c - m.eq[k] * m.km) < 1e-6));
      assert.ok(Math.hypot(...moons[0]) > 356000 && Math.hypot(...moons[0]) < 407000, 'between perigee and apogee');
    }
  });

  it('gives its distance from the Sun, not from itself', () => {
    const f = bodyFacts('Earth', Date.UTC(2026, 11, 15));
    assert.equal(f.distanceFrom, 'the Sun');
    assert.match(f.distance, /^147 million km · 8 light-minutes$/);
    assert.equal(f.day, '23 h 56 min');
    assert.deepEqual(f.moons, ['Moon']);
    assert.equal(bodyFacts('Mars', Date.UTC(2026, 11, 15)).distanceFrom, 'Earth');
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
