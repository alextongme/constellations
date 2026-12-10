import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

import { randomRange } from '../src/scripts/scene.js';

// randomRange(spread) places every star and asteroid: it should return a
// value in [-spread, spread), centered on zero.
describe('randomRange', () => {
  afterEach(() => mock.restoreAll());

  const withRandom = (value) => mock.method(Math, 'random', () => value);

  it('returns -spread when Math.random() is 0', () => {
    withRandom(0);
    assert.equal(randomRange(150), -150);
  });

  it('returns 0 at the midpoint', () => {
    withRandom(0.5);
    assert.equal(randomRange(150), 0);
  });

  it('stays below +spread at the top of the random range', () => {
    withRandom(1 - Number.EPSILON);
    const value = randomRange(150);
    assert.ok(value < 150, `${value} should be below 150`);
    assert.ok(value > 149.99, `${value} should be close to 150`);
  });

  it('scales linearly with the spread', () => {
    withRandom(0.75);
    assert.equal(randomRange(150), 75);
    assert.equal(randomRange(600), 300);
    assert.equal(randomRange(3000), 1500);
  });

  it('keeps 10,000 real draws in range and on both sides of zero', () => {
    const draws = Array.from({ length: 10_000 }, () => randomRange(200));
    assert.ok(draws.every((v) => v >= -200 && v < 200));
    assert.ok(draws.some((v) => v < 0));
    assert.ok(draws.some((v) => v > 0));
  });
});
