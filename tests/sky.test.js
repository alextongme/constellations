import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CI, MAG, NO_DIST, constellationFacts, galactic, lightYears, starColor, unitFromRaDec,
} from '../src/scripts/sky.js';

const sky = JSON.parse(readFileSync(new URL('../src/data/sky.json', import.meta.url), 'utf8'));

describe('sky.json', () => {
  it('has the 88 IAU constellations, each once, each with lines', () => {
    assert.equal(sky.constellations.length, 88);
    assert.equal(new Set(sky.constellations.map((c) => c.id)).size, 88);
    for (const c of sky.constellations) assert.ok(c.pairs.length > 0, `${c.name} has no lines`);
  });

  it('points every line at a real star', () => {
    for (const c of sky.constellations) {
      for (const [a, b] of c.pairs) {
        for (const i of [a, b]) {
          assert.ok(Number.isInteger(i) && i >= 0 && i < sky.stars.length, `${c.name} has a bad index ${i}`);
        }
        assert.notEqual(a, b, `${c.name} has a line from a star to itself`);
      }
    }
  });

  it('holds only naked-eye stars', () => {
    for (const star of sky.stars) assert.ok(star[MAG] <= sky.magLimit);
  });
});

describe('the numbers the page quotes', () => {
  it('Orion runs from 26 to nearly 2,000 light-years, brightest Rigel', () => {
    const facts = constellationFacts(sky, sky.constellations.find((c) => c.id === 'Ori'));
    assert.equal(Math.round(facts.nearestLy), 26);
    assert.ok(facts.farthestLy > 1900 && facts.farthestLy < 2000);
    assert.equal(facts.brightest.name, 'Rigel');
  });

  it('the nearest star is Alpha Centauri at 4.3 light-years, the farthest about 3,200', () => {
    const distances = sky.stars.filter((s) => !s[NO_DIST]).map(lightYears).sort((a, b) => a - b);
    assert.equal(distances[0].toFixed(1), '4.3');
    assert.ok(Math.abs(distances.at(-1) - 3200) < 100);
    const median = distances[Math.floor(distances.length / 2)];
    assert.ok(median > 350 && median < 450, `median ${median}`);
  });
});

describe('sky maths', () => {
  it('puts the galactic centre at galactic longitude 0, latitude 0', () => {
    const { l, b } = galactic(unitFromRaDec(266.405, -28.936)); // Sagittarius A*
    assert.ok(Math.abs(l) < 0.05 && Math.abs(b) < 0.05, `l=${l} b=${b}`);
  });

  it('puts the north galactic pole at latitude +90', () => {
    const { b } = galactic(unitFromRaDec(192.859, 27.128));
    assert.ok(b > 89.9, `b=${b}`);
  });

  it('gives every star a colour in range, bluer when hotter', () => {
    for (const star of sky.stars) {
      for (const c of starColor(star[CI])) assert.ok(c >= 0 && c <= 1, `colour ${c} for B-V ${star[CI]}`);
    }
    const [hotR, , hotB] = starColor(-0.3);
    const [coolR, , coolB] = starColor(1.6);
    assert.ok(hotB > hotR && coolR > coolB);
  });
});
