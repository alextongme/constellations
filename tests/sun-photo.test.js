import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { photoFrame } from '../src/scripts/sun-photo.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const deg = (x) => (x * 180) / Math.PI;

describe("the Sun's photograph", () => {
  it('lies on three square axes, with solar north up', () => {
    const { e, r, u } = photoFrame(Date.UTC(2026, 11, 17, 3, 15));
    for (const v of [e, r, u]) assert.ok(Math.abs(dot(v, v) - 1) < 1e-9);
    for (const [a, b] of [[e, r], [e, u], [r, u]]) assert.ok(Math.abs(dot(a, b)) < 1e-9);
    assert.ok(u[1] > 0.99, 'up is toward the north pole (the mesh y)');
  });

  // The Sun's pole leans toward Earth by up to 7.25°: most in early
  // September, least (-7.25°) in early March, none in early June and early
  // December (B0, as in any solar ephemeris).
  for (const [date, b0] of [[Date.UTC(2026, 2, 6), -7.25], [Date.UTC(2026, 5, 6), 0], [Date.UTC(2026, 8, 8), 7.25], [Date.UTC(2026, 11, 8), 0]]) {
    it(`sees the pole lean ${b0}° on ${new Date(date).toISOString().slice(0, 10)}`, () => {
      assert.ok(Math.abs(deg(Math.asin(photoFrame(date).e[1])) - b0) < 0.15);
    });
  }

  it('draws the disc bigger in January than in July, as Earth is nearer', () => {
    const jan = photoFrame(Date.UTC(2026, 0, 3)).radius;
    const jul = photoFrame(Date.UTC(2026, 6, 5)).radius;
    assert.ok(Math.abs(jan - 0.4722) < 0.0005 && Math.abs(jul - 0.4567) < 0.0005, `${jan} ${jul}`);
  });
});
