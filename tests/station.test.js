import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { STATION_PERIOD_S, earthTurn, stationAt, stationOrbit } from '../src/scripts/station-data.js';
import { sunOn } from '../src/scripts/planets.js';

const RAD = Math.PI / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a) => Math.hypot(...a);

// Solstices, equinoxes and a day in between, so the Sun is north, south and
// on the equator.
const DAYS = ['2026-03-20T12:00Z', '2026-06-21T03:00Z', '2026-09-23T00:00Z', '2026-12-10T18:30Z', '2026-12-21T15:00Z'];

describe('stationOrbit', () => {
  for (const day of DAYS) {
    const ms = Date.parse(day);
    const orbit = stationOrbit(ms);
    const sun = sunOn(new Date(ms)).eq;

    it(`is tilted 51.6° to the equator on ${day}`, () => {
      assert.ok(Math.abs(Math.acos(orbit.pole[2]) / RAD - 51.6) < 1e-9);
    });

    it(`starts on its own orbit on ${day}`, () => {
      assert.ok(Math.abs(dot(orbit.up, orbit.pole)) < 1e-9);
      assert.ok(Math.abs(length(orbit.up) - 1) < 1e-12);
      assert.ok(Math.abs(length(orbit.pole) - 1) < 1e-12);
    });

    it(`starts in sunlight, heading sunward, on ${day}`, () => {
      assert.ok(dot(orbit.up, sun) > 0.4, 'the Sun is well up');
      assert.ok(dot(stationAt(orbit, ms).along, sun) > 0, 'it flies toward the Sun');
    });
  }
});

describe('stationAt', () => {
  const ms = Date.parse('2026-12-10T18:30Z');
  const orbit = stationOrbit(ms);

  it('keeps unit vectors at right angles, on the orbit', () => {
    for (let minutes = 0; minutes <= 600; minutes += 7) {
      const { up, along } = stationAt(orbit, ms + minutes * 60000);
      assert.ok(Math.abs(length(up) - 1) < 1e-12);
      assert.ok(Math.abs(length(along) - 1) < 1e-12);
      assert.ok(Math.abs(dot(up, along)) < 1e-12);
      assert.ok(Math.abs(dot(up, orbit.pole)) < 1e-9);
    }
  });

  it('starts where the orbit says and is opposite half a period later', () => {
    assert.deepEqual(stationAt(orbit, ms).up, orbit.up);
    const half = stationAt(orbit, ms + (STATION_PERIOD_S / 2) * 1000).up;
    orbit.up.forEach((u, k) => assert.ok(Math.abs(half[k] + u) < 1e-9));
  });

  it('goes round in about 93 minutes, as the ISS does at 415 km', () => {
    assert.ok(STATION_PERIOD_S / 60 > 92 && STATION_PERIOD_S / 60 < 94);
  });
});

describe('earthTurn', () => {
  it("gives Greenwich's sidereal angle at J2000", () => {
    assert.ok(Math.abs(earthTurn(Date.UTC(2000, 0, 1, 12)) / RAD - 280.46061837) < 1e-6);
  });

  it('turns once a sidereal day', () => {
    const t = Date.UTC(2026, 11, 10);
    const later = earthTurn(t + 86164090.5);
    const diff = (((later - earthTurn(t)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    assert.ok(Math.min(diff, 2 * Math.PI - diff) < 1e-4);
  });
});
