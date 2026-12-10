import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { flyKeys, keyBelongsToControl } from '../src/scripts/fly-keys.js';

const slider = { tagName: 'INPUT', type: 'range' };
const textField = { tagName: 'INPUT', type: 'text' };
const button = { tagName: 'BUTTON' };
const link = { tagName: 'A' };
const page = { tagName: 'BODY' };

describe('keyBelongsToControl', () => {
  it('leaves the arrow keys to the speed slider, and still flies on WASD and Space', () => {
    for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      assert.equal(keyBelongsToControl(code, slider), true, code);
    }
    for (const code of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']) {
      assert.equal(keyBelongsToControl(code, slider), false, code);
    }
  });

  it('leaves Space to a focused button or link, and still flies on the other keys', () => {
    assert.equal(keyBelongsToControl('Space', button), true);
    assert.equal(keyBelongsToControl('Space', link), true);
    assert.equal(keyBelongsToControl('ArrowUp', button), false);
    assert.equal(keyBelongsToControl('KeyW', link), false);
  });

  it('leaves every key to a field someone types in', () => {
    for (const code of flyKeys) {
      assert.equal(keyBelongsToControl(code, textField), true, code);
    }
  });

  it('flies on every fly key when nothing in particular has focus', () => {
    for (const code of flyKeys) {
      assert.equal(keyBelongsToControl(code, page), false, code);
      assert.equal(keyBelongsToControl(code, null), false, code);
    }
  });
});
