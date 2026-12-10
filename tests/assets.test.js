import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

import { modelPaths } from '../src/scripts/scene.js';

const sceneUrl = new URL('../src/scripts/scene.js', import.meta.url);
const sceneSource = readFileSync(sceneUrl, 'utf8');

// The loadModel() calls live inside createScene(), which needs WebGL, so they
// are read from the source: loadModel('key', scale, [x, y, z]);
const loadCalls = [...sceneSource.matchAll(/loadModel\('(\w+)',\s*([^,]+),\s*\[([^\]]*)\]\)/g)].map(
  ([, key, scale, position]) => ({
    key,
    scale: Number(scale),
    position: position.split(',').map((n) => Number(n)),
  }),
);

describe('model manifest', () => {
  it('points every entry at a .glb file that exists and is not empty', () => {
    for (const [key, href] of Object.entries(modelPaths)) {
      const file = fileURLToPath(href);
      assert.match(file, /\.glb$/, `${key} should be a .glb`);
      assert.ok(existsSync(file), `${key} -> ${basename(file)} is missing`);
      assert.ok(statSync(file).size > 0, `${key} -> ${basename(file)} is empty`);
    }
  });

  it('references every .glb in src/models (no unused model ships)', () => {
    const onDisk = readdirSync(new URL('../src/models/', import.meta.url))
      .filter((name) => name.endsWith('.glb'))
      .sort();
    const referenced = Object.values(modelPaths)
      .map((href) => basename(fileURLToPath(href)))
      .sort();
    assert.deepEqual(referenced, onDisk);
  });
});

describe('models placed in the scene', () => {
  it('only loads keys that exist in the manifest', () => {
    for (const { key } of loadCalls) {
      assert.ok(key in modelPaths, `loadModel('${key}') has no manifest entry`);
    }
  });

  it('loads every manifest entry exactly once', () => {
    const loaded = loadCalls.map(({ key }) => key).sort();
    assert.deepEqual(loaded, Object.keys(modelPaths).sort());
  });

  it('gives every model a positive scale and a finite [x, y, z] position', () => {
    for (const { key, scale, position } of loadCalls) {
      assert.ok(Number.isFinite(scale) && scale > 0, `${key} scale: ${scale}`);
      assert.equal(position.length, 3, `${key} position needs 3 numbers`);
      assert.ok(position.every(Number.isFinite), `${key} position: ${position}`);
    }
  });

  it('only animates models that were loaded', () => {
    const loaded = new Set(loadCalls.map(({ key }) => key));
    const animated = new Set([...sceneSource.matchAll(/glbModels\.(\w+)/g)].map(([, key]) => key));
    assert.ok(animated.size > 0, 'no glbModels.<key> references matched');
    for (const key of animated) {
      assert.ok(loaded.has(key), `glbModels.${key} is animated but never loaded`);
    }
  });
});

describe('textures', () => {
  it('points every texture URL at an image that exists', () => {
    const textures = [...sceneSource.matchAll(/new URL\('(\.\.\/images\/[^']+)'/g)].map(([, rel]) => rel);
    assert.ok(textures.length > 0, 'no texture URLs matched');
    for (const rel of textures) {
      assert.ok(existsSync(new URL(rel, sceneUrl)), `${rel} is missing`);
    }
  });
});
