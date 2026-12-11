// The International Space Station: its numbers for the card, and the orbit
// it is drawn on. No Three.js here, so the tests check it in Node.
//
// Its real place is not tracked (that needs fresh orbit data every few days,
// since drag and engine burns move it), so the close-up puts it over the day
// side on a real ISS orbit: 51.6° to the equator, about 415 km up, at the
// speed that height gives. The Earth under it turns and is lit as it really
// is at the time shown. Figures from NASA's ISS facts and figures.
import { sunOn } from './planets.js';

export const STATION = 'ISS';
export const EARTH_KM = 6371;
export const STATION_KM = 415; // its height over the ground, which drifts between about 400 and 420
const INCLINATION = 51.6 * (Math.PI / 180);
const MU = 398600.4418; // Earth's gravity, km³/s²
const A = EARTH_KM + STATION_KM;
export const STATION_PERIOD_S = 2 * Math.PI * Math.sqrt((A * A * A) / MU);
const SUN_AWAY = 60 * (Math.PI / 180); // how far round from the point under the Sun it is put

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = Math.hypot(...a);
  return a.map((c) => c / l);
};

// The orbit for a visit starting at ms: where the station is then (up, from
// Earth's centre, J2000 equatorial) and its orbit's pole. It sits 60° round
// from the point under the Sun, so the Sun is 30° up there, and heads toward
// the Sun, so it keeps its daylight for half an hour or so.
export function stationOrbit(ms) {
  const sun = sunOn(new Date(ms)).eq;
  const turn = -SUN_AWAY; // round Earth's axis, to the west of the point under the Sun: morning there
  const c = Math.cos(turn), s = Math.sin(turn);
  const up = unit([c * sun[0] - s * sun[1], s * sun[0] + c * sun[1], sun[2]]);
  // A pole at 51.6° from Earth's, at right angles to up: two choose themselves.
  const rho = Math.hypot(up[0], up[1]);
  const phi = Math.atan2(up[1], up[0]);
  const off = Math.acos(Math.max(-1, Math.min(1, (-Math.cos(INCLINATION) * up[2]) / (rho * Math.sin(INCLINATION)))));
  const poles = [phi + off, phi - off].map((node) => [
    Math.sin(INCLINATION) * Math.cos(node), Math.sin(INCLINATION) * Math.sin(node), Math.cos(INCLINATION),
  ]);
  const ahead = (pole) => dot(cross(pole, up), sun);
  const pole = ahead(poles[0]) >= ahead(poles[1]) ? poles[0] : poles[1];
  return { ms, up, pole };
}

// Where the station is at ms on that orbit: up from Earth's centre, and the
// way it is heading.
export function stationAt(orbit, ms) {
  const angle = (((ms - orbit.ms) / 1000) / STATION_PERIOD_S) * 2 * Math.PI;
  const along = cross(orbit.pole, orbit.up);
  const c = Math.cos(angle), s = Math.sin(angle);
  return {
    up: orbit.up.map((u, k) => u * c + along[k] * s),
    along: along.map((a, k) => a * c - orbit.up[k] * s),
  };
}

// How far Earth has turned: Greenwich's angle from the March equinox, in
// radians (the IAU's mean sidereal time, good to a second over centuries).
export function earthTurn(ms) {
  const days = ms / 86400000 + 2440587.5 - 2451545.0;
  return ((280.46061837 + 360.98564736629 * days) % 360) * (Math.PI / 180);
}

export function stationFacts() {
  const minutes = Math.round(STATION_PERIOD_S / 60);
  return {
    kind: 'Space station',
    title: 'International Space Station',
    day: `${minutes} min, belly to Earth`,
    year: `${minutes} min`,
    tilt: '51.6°, its orbit to the equator',
    width: '109 m',
    distance: `about ${STATION_KM} km up`,
    note: `Lived in since 2 November 2000. At 28,000 km/h it goes round Earth every ${minutes} minutes, so the crew see about 16 sunrises a day. It is due to be steered down into the Pacific around 2030. Drag to go round it. Earth turns and is lit as it really is now; the station is put over the day side rather than where it really is, and is drawn simply.`,
  };
}
