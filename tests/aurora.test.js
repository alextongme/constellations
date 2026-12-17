import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { AURORA_H, AURORA_W, auroraGrid, auroraLive } from '../src/scripts/aurora-data.js';

// A forecast shaped like NOAA's: [longitude, latitude, chance] for every whole degree.
function forecast(chance = () => 0) {
  const coordinates = [];
  for (let lon = 0; lon < 360; lon++) for (let lat = -90; lat <= 90; lat++) coordinates.push([lon, lat, chance(lon, lat)]);
  return { 'Observation Time': '2026-12-16T06:48:00Z', 'Forecast Time': '2026-12-16T07:50:00Z', coordinates };
}

describe('auroraGrid', () => {
  it('puts each value at its longitude and latitude, south pole first, 0-100 as 0-255', () => {
    const { grid, observed, forecast: ahead } = auroraGrid(forecast((lon, lat) => (lon === 137 && lat === -65 ? 40 : lon === 0 && lat === 90 ? 100 : 0)));
    assert.equal(grid.length, AURORA_W * AURORA_H);
    assert.equal(grid[(-65 + 90) * AURORA_W + 137], 102);
    assert.equal(grid[180 * AURORA_W + 0], 255);
    assert.equal(grid.reduce((a, b) => a + b, 0), 357);
    assert.equal(observed, Date.parse('2026-12-16T06:48:00Z'));
    assert.equal(ahead, Date.parse('2026-12-16T07:50:00Z'));
  });

  it('turns down a file that is not the forecast', () => {
    assert.equal(auroraGrid(null), null);
    assert.equal(auroraGrid({ coordinates: [] }), null);
    assert.equal(auroraGrid({ ...forecast(), 'Observation Time': 'soon' }), null);
    assert.equal(auroraGrid({ ...forecast(), coordinates: forecast().coordinates.slice(0, 1000) }), null);
  });
});

describe('auroraLive', () => {
  const data = { observed: Date.parse('2026-12-16T06:48:00Z') };
  const now = Date.parse('2026-12-16T07:00:00Z');
  it('is on for the present', () => assert.ok(auroraLive(now + 60e3, now, data)));
  it('is off when the time shown is not now', () => {
    assert.ok(!auroraLive(now - 3600e3, now, data));
    assert.ok(!auroraLive(now + 86400e3, now, data));
  });
  it('is off without a forecast, or with a stale one', () => {
    assert.ok(!auroraLive(now, now, null));
    assert.ok(!auroraLive(now + 6 * 3600e3, now + 6 * 3600e3, data));
  });
});
