import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const html = read('index.html');
const sources = {
  'src/main.js': read('src/main.js'),
  'src/scripts/scene.js': read('src/scripts/scene.js'),
  'src/scripts/tour.js': read('src/scripts/tour.js'),
};

const htmlIds = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);

// The scripts look elements up by id and skip the feature when one is
// missing, so a renamed id fails silently. These checks catch that.
describe('index.html and the scripts agree', () => {
  it('has an element for every id the scripts look up', () => {
    let lookups = 0;
    for (const [file, source] of Object.entries(sources)) {
      for (const [, id] of source.matchAll(/(?:getElementById|\$)\('([^']+)'\)/g)) {
        lookups += 1;
        assert.ok(htmlIds.includes(id), `${file} looks up #${id}, which index.html does not have`);
      }
    }
    assert.ok(lookups > 0, 'no getElementById(...) calls matched');
  });

  it('uses each id once', () => {
    assert.deepEqual(htmlIds, [...new Set(htmlIds)]);
  });
});
