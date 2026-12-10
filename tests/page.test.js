import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const html = read('index.html');
const sources = {
  'src/main.js': read('src/main.js'),
  'src/scripts/scene.js': read('src/scripts/scene.js'),
};

const htmlIds = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);

// The scripts look elements up by id and skip the feature when one is
// missing, so a renamed id fails silently. These checks catch that.
describe('index.html and the scripts agree', () => {
  it('has an element for every id the scripts look up', () => {
    let lookups = 0;
    for (const [file, source] of Object.entries(sources)) {
      for (const [, id] of source.matchAll(/getElementById\('([^']+)'\)/g)) {
        lookups += 1;
        assert.ok(htmlIds.includes(id), `${file} looks up #${id}, which index.html does not have`);
      }
    }
    assert.ok(lookups > 0, 'no getElementById(...) calls matched');
  });

  it('uses each id once', () => {
    assert.deepEqual(htmlIds, [...new Set(htmlIds)]);
  });

  it('starts the speed slider at the default fly speed', () => {
    const slider = html.match(/<input[^>]*id="speed-slider"[^>]*>/)?.[0];
    assert.ok(slider, 'speed slider not found in index.html');
    const attr = (name) => Number(slider.match(new RegExp(`\\s${name}="([^"]+)"`))?.[1]);

    const defaultSpeed = Number(sources['src/scripts/scene.js'].match(/let flySpeed = ([\d.]+);/)?.[1]);
    assert.ok(defaultSpeed > 0, 'default flySpeed not found in scene.js');

    // scene.js reads the slider as value / 100.
    assert.equal(attr('value') / 100, defaultSpeed);
    assert.ok(attr('min') > 0, 'a minimum of 0 would stop the camera');
    assert.ok(attr('min') <= attr('value') && attr('value') <= attr('max'));
  });
});
