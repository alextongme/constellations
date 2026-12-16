import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { closeFade } from '../src/scripts/close-fade.js';
import { IN_MS, OUT_MS, STEP_MS, flightTime, speedUp } from '../src/scripts/bodies.js';
import { moonOn, planetsOn, seenFrom, sunOn } from '../src/scripts/planets.js';

const RAD = Math.PI / 180;
const degApart = (a, b) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) / RAD;

// Runs a flight's clock frame by frame, 16 ms apart, up to until ms after it
// began, the way the render loop does.
function run(move, until) {
  for (let now = move.start; now <= move.start + until; now += 16) flightTime(move, now);
  flightTime(move, move.start + until);
  return move;
}

describe('the sky fading as a close-up opens and closes', () => {
  it('is 0 with no close-up and 1 once the camera has landed', () => {
    assert.equal(closeFade('off', null), 0);
    assert.equal(closeFade('on', null), 1);
  });

  it('rises with the flight in', () => {
    assert.equal(closeFade('in', run({ start: 1000, ms: IN_MS }, 0)), 0);
    assert.equal(closeFade('in', run({ start: 1000, ms: IN_MS }, IN_MS / 2)), 0.5);
    assert.equal(closeFade('in', run({ start: 1000, ms: IN_MS }, IN_MS * 3)), 1);
  });

  it('falls from 1 to 0 on the flight out of a landed close-up', () => {
    assert.equal(closeFade('out', run({ start: 1000, ms: OUT_MS }, 0)), 1);
    assert.equal(closeFade('out', run({ start: 1000, ms: OUT_MS }, OUT_MS / 2)), 0.5);
    assert.equal(closeFade('out', run({ start: 1000, ms: OUT_MS }, OUT_MS)), 0);
  });

  it('carries on from where it was when a dive is turned round', () => {
    const turnedAt = 1000 + IN_MS * 0.4;
    const from = closeFade('in', run({ start: 1000, ms: IN_MS }, IN_MS * 0.4));
    const out = { start: turnedAt, ms: OUT_MS };
    assert.equal(closeFade('out', out, from), from, 'no jump on the frame it turns');
    let last = from;
    for (let now = turnedAt; now <= turnedAt + OUT_MS; now += 16) {
      flightTime(out, now);
      const f = closeFade('out', out, from);
      assert.ok(f <= last && last - f < 0.01, `a step of ${(last - f).toFixed(3)} at ${now - turnedAt} ms`);
      last = f;
    }
    flightTime(out, turnedAt + OUT_MS);
    assert.equal(closeFade('out', out, from), 0);
  });

  it('cuts straight to the end when the flight takes no time (reduced motion)', () => {
    assert.equal(closeFade('in', { start: 1000, ms: 0 }), 1);
    assert.equal(closeFade('out', { start: 1000, ms: 0 }, 1), 0);
  });
});

// A phone that stalls on a frame (uploading a big map) must still show the
// fly-in: the stall pauses the flight, it does not use it up.
describe('a flight\'s clock', () => {
  it('keeps time while frames come steadily', () => {
    assert.equal(run({ start: 0 }, 1000).elapsed, 1000);
  });

  it('counts a stalled frame as one short step, not the whole stall', () => {
    const move = run({ start: 0 }, 200);
    flightTime(move, 200 + 1700);
    assert.equal(move.elapsed, 200 + STEP_MS);
    assert.ok(move.elapsed / IN_MS < 0.1, 'the fly-in is still to come');
  });
});

// The flight out of a close-up ends looking along the way from Earth to the
// body at the sky's time (closeup.js, leave). That is only the right place
// if it is where the sky draws the body.
describe('where the flight out of a close-up lands', () => {
  const date = new Date('2026-12-15T12:00:00Z');
  const sky = { Sun: sunOn(date).eq, Moon: moonOn(date).eq };
  for (const p of planetsOn(date)) sky[p.name] = p.eq;

  for (const [name, eq] of Object.entries(sky)) {
    it(`is where the sky shows ${name}`, () => {
      const fromEarth = seenFrom(name, date).earth.map((c) => -c);
      assert.ok(degApart(fromEarth, eq) < 1e-4, `${degApart(fromEarth, eq)}° apart`);
    });
  }

  // Why it cannot use the close-up's own clock, which runs fast so the body
  // is seen to turn: in the shortest visit, straight in and out, that clock
  // moves the Moon many times its own width across the sky.
  it('is not where the close-up\'s fast clock puts the Moon', () => {
    const later = new Date(date.getTime() + (IN_MS + OUT_MS) * speedUp('Moon'));
    assert.ok(degApart(moonOn(date).eq, moonOn(later).eq) > 5);
  });
});
