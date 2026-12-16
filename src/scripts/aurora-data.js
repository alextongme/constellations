// NOAA's live aurora forecast (the OVATION model, from its Space Weather
// Prediction Center): a value for each whole degree of longitude and
// latitude, how likely the aurora is overhead there in the next half hour
// or so, 0 to 100. Refreshed every minute; open to any website. No Three.js
// here, so the tests check it in Node.
export const AURORA_URL = 'https://services.swpc.noaa.gov/json/ovation_aurora_latest.json';
export const AURORA_W = 360; // longitude 0 to 359° east
export const AURORA_H = 181; // latitude -90 to 90°

// The file as a grid of bytes, a row a degree of latitude from the south
// pole up, a column a degree of longitude east from Greenwich, each value
// scaled from 0-100 to 0-255. Null if the file is not what it should be.
export function auroraGrid(json) {
  const points = json && json.coordinates;
  const observed = Date.parse(json && json['Observation Time']);
  if (!Array.isArray(points) || !Number.isFinite(observed)) return null;
  const grid = new Uint8Array(AURORA_W * AURORA_H);
  let filled = 0;
  for (const p of points) {
    const lon = Math.round(p[0]), lat = Math.round(p[1]);
    if (!(lon >= 0 && lon < AURORA_W && lat >= -90 && lat <= 90)) continue;
    grid[(lat + 90) * AURORA_W + lon] = Math.round(Math.max(0, Math.min(100, p[2])) * 2.55);
    filled++;
  }
  if (filled < AURORA_W * AURORA_H * 0.9) return null;
  return { grid, observed, forecast: Date.parse(json['Forecast Time']) || observed };
}

// The aurora is drawn only for the present: the time shown within a few
// minutes of the real one, and a forecast made in the last few hours.
const NEAR_NOW_MS = 10 * 60e3;
const FRESH_MS = 3 * 3600e3;
export function auroraLive(shownMs, nowMs, data) {
  if (!data) return false;
  return Math.abs(shownMs - nowMs) < NEAR_NOW_MS && nowMs - data.observed < FRESH_MS;
}
