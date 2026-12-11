import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BODIES } from '../src/scripts/bodies.js';
import { constellationFacts } from '../src/scripts/sky.js';
import { TOUR_STOPS, VOICE_FILES, cardFor, dwellMs } from '../src/scripts/tour-stops.js';

const sky = JSON.parse(readFileSync(new URL('../src/data/sky.json', import.meta.url), 'utf8'));

// The show looks each stop up by name, so a renamed body or constellation
// would leave it flying nowhere. These checks catch that.
describe('YOLO mode stops', () => {
  it('names only bodies and constellations the sky has', () => {
    for (const stop of TOUR_STOPS) {
      if (stop.body) assert.ok(BODIES[stop.body], `no body called ${stop.body}`);
      if (stop.constellation) assert.ok(sky.constellations.some((c) => c.name === stop.constellation), `no constellation called ${stop.constellation}`);
      if (stop.mode) assert.ok(['sky', '3d'].includes(stop.mode), `unknown mode ${stop.mode}`);
    }
  });

  it('gives every stop a full card and a readable time on screen', () => {
    for (const stop of TOUR_STOPS) {
      const c = stop.constellation && sky.constellations.find((x) => x.name === stop.constellation);
      const card = cardFor(stop, c ? constellationFacts(sky, c) : null);
      assert.ok(card.kicker && card.title && card.text, `${stop.title} is missing words`);
      assert.doesNotMatch(`${card.text} ${card.stat}`, /undefined|NaN/, `${stop.title} has a hole in it`);
      const ms = dwellMs(card);
      assert.ok(ms >= 6500 && ms <= 12000, `${stop.title} stays up ${ms} ms`);
    }
  });

  it('has one narration file for the title card and one per stop, in order', () => {
    assert.equal(VOICE_FILES.length, TOUR_STOPS.length + 1);
    VOICE_FILES.forEach((name, i) => assert.ok(name.startsWith(`${String(i).padStart(2, '0')}-`), `${name} is out of order`));
  });

  it('starts and ends facing the centre of the galaxy', () => {
    assert.ok(TOUR_STOPS[0].home);
    assert.ok(TOUR_STOPS.at(-1).home);
  });
});
