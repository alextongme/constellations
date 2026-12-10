import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { absoluteOgImage } from '../vite-plugins/absolute-og-image.js';

const origin = 'https://alextongme.github.io';

describe('absoluteOgImage', () => {
  it('puts the site origin in front of the path the build wrote', () => {
    const built = '<meta property="og:image" content="/constellations/assets/constellations-abc123.png" />';
    assert.equal(
      absoluteOgImage(built, origin),
      '<meta property="og:image" content="https://alextongme.github.io/constellations/assets/constellations-abc123.png" />',
    );
  });

  it('leaves a full address and every other tag alone', () => {
    const html = [
      '<meta property="og:image" content="https://example.com/a.png" />',
      '<meta property="og:title" content="/constellations/" />',
      '<link rel="icon" href="/favicon.ico" />',
    ].join('\n');
    assert.equal(absoluteOgImage(html, origin), html);
  });

  it('matches the og:image tag index.html actually has', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    assert.match(html, /<meta property="og:image" content="[^"]+" \/>/);
  });
});
