// Builds src/data/sky.json from two public catalogs. Run it only when the
// sources change; the app reads the JSON it writes.
//
//   node scripts/build-sky.mjs <folder holding the downloads>
//
// The folder needs:
//   hygdata_v41.csv            HYG star catalog v4.1, CC BY-SA 4.0
//                              github.com/astronexus/HYG-Database (hyg/CURRENT)
//   constellations.lines.json  d3-celestial, BSD-3-Clause, © Olaf Frohn
//   constellations.json        github.com/ofrohn/d3-celestial (data/)

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const MAG_LIMIT = 6.5; // about the faintest star a person sees on a dark night
const MATCH_DEG = 0.5; // a line vertex must sit this close to a catalog star
const NO_DISTANCE = 100000; // HYG's value for a star without a usable parallax

const dir = process.argv[2];
if (!dir) {
  console.error('usage: node scripts/build-sky.mjs <folder with the catalog downloads>');
  process.exit(1);
}

// ── Stars ──
function parseCsvLine(line) {
  const out = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(field); field = ''; }
    else field += c;
  }
  out.push(field);
  return out;
}

const lines = readFileSync(join(dir, 'hygdata_v41.csv'), 'utf8').split('\n');
const header = parseCsvLine(lines[0]);
const col = Object.fromEntries(header.map((name, i) => [name, i]));

const catalog = [];
for (const line of lines.slice(1)) {
  if (!line.trim()) continue;
  const f = parseCsvLine(line);
  if (f[col.proper] === 'Sol') continue;
  const mag = Number(f[col.mag]);
  if (!(mag <= MAG_LIMIT)) continue;
  catalog.push({
    ra: Number(f[col.ra]) * 15, // hours to degrees
    dec: Number(f[col.dec]),
    dist: Number(f[col.dist]),
    x: Number(f[col.x]),
    y: Number(f[col.y]),
    z: Number(f[col.z]),
    mag,
    absmag: Number(f[col.absmag]),
    ci: f[col.ci] === '' ? 0.6 : Number(f[col.ci]), // B-V colour; 0.6 is Sun-like
    name: f[col.proper],
  });
}

// ── Constellation lines: each vertex is matched to its catalog star ──
const toRad = Math.PI / 180;
function unitVector(raDeg, decDeg) {
  const ra = raDeg * toRad;
  const dec = decDeg * toRad;
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
}
for (const s of catalog) s.u = unitVector(s.ra, s.dec);

const cosLimit = Math.cos(MATCH_DEG * toRad);
const unmatched = [];
function nearestStar(lon, lat) {
  const v = unitVector(lon < 0 ? lon + 360 : lon, lat);
  let best = -1;
  let bestDot = cosLimit;
  for (let i = 0; i < catalog.length; i++) {
    const u = catalog[i].u;
    const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    if (dot > bestDot) { bestDot = dot; best = i; }
  }
  return best;
}

const names = JSON.parse(readFileSync(join(dir, 'constellations.json'), 'utf8'));
const lineFeatures = JSON.parse(readFileSync(join(dir, 'constellations.lines.json'), 'utf8')).features;
// Serpens is one IAU constellation in two pieces (head and tail), so both
// files list it twice. Its strokes are merged and it is listed once: 88 in all.
const linesById = {};
for (const f of lineFeatures) (linesById[f.id] ??= []).push(...f.geometry.coordinates);

const used = new Set();
const constellations = [];
for (const feature of names.features) {
  const id = feature.properties.desig;
  const strokes = linesById[id];
  if (!strokes || constellations.some((c) => c.id === id)) continue;
  const pairs = [];
  for (const stroke of strokes) {
    const idx = stroke.map(([lon, lat]) => {
      const i = nearestStar(lon, lat);
      if (i < 0) unmatched.push(`${id} ${lon},${lat}`);
      return i;
    });
    for (let k = 0; k < idx.length - 1; k++) {
      const a = idx[k];
      const b = idx[k + 1];
      if (a < 0 || b < 0 || a === b) continue;
      pairs.push([a, b]);
      used.add(a);
      used.add(b);
    }
  }
  const [lon, lat] = feature.geometry.coordinates;
  constellations.push({
    id,
    name: id === 'Ser' ? 'Serpens' : feature.properties.name,
    label: [lon < 0 ? lon + 360 : lon, lat],
    pairs,
  });
}

// A star with no usable parallax stays in the sky view but can't be placed
// in 3D, so it is dropped unless a constellation line needs it.
const keep = catalog.map((s, i) => s.dist < NO_DISTANCE || used.has(i));
const newIndex = [];
const stars = [];
catalog.forEach((s, i) => {
  if (!keep[i]) return;
  newIndex[i] = stars.length;
  stars.push(s);
});
for (const c of constellations) c.pairs = c.pairs.map(([a, b]) => [newIndex[a], newIndex[b]]);

const round = (n, places) => Number(n.toFixed(places));
const out = {
  source: 'HYG v4.1 (CC BY-SA 4.0, astronexus) and d3-celestial (BSD-3-Clause, Olaf Frohn)',
  magLimit: MAG_LIMIT,
  // One row per star: x, y, z in parsecs (equatorial, J2000: +x toward the
  // vernal equinox, +z toward the north celestial pole), apparent magnitude,
  // absolute magnitude, B-V colour index, and 1 when the distance is unknown.
  stars: stars.map((s) => [
    round(s.x, 3), round(s.y, 3), round(s.z, 3),
    round(s.mag, 2), round(s.absmag, 2), round(s.ci, 2),
    s.dist < NO_DISTANCE ? 0 : 1,
  ]),
  names: Object.fromEntries(stars.map((s, i) => [i, s.name]).filter(([, name]) => name)),
  constellations,
};

mkdirSync(new URL('../src/data/', import.meta.url), { recursive: true });
const target = new URL('../src/data/sky.json', import.meta.url);
writeFileSync(target, JSON.stringify(out));

const noDistance = stars.filter((s) => !(s.dist < NO_DISTANCE)).length;
console.log(`${stars.length} stars to magnitude ${MAG_LIMIT}, ${noDistance} without a distance`);
console.log(`${constellations.length} constellations, ${constellations.reduce((n, c) => n + c.pairs.length, 0)} line segments`);
console.log(`${unmatched.length} line vertices without a star within ${MATCH_DEG} degrees`);
if (unmatched.length) console.log(unmatched.slice(0, 20).join('\n'));
