import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lookKeys, keyBelongsToControl } from '../src/scripts/look-keys.js';

describe('look keys', () => {
  it('turns the view with the four arrow keys', () => {
    assert.deepEqual([...lookKeys].sort(), ['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp']);
  });

  it('leaves the keys to the constellation list and to text fields', () => {
    assert.equal(keyBelongsToControl({ tagName: 'SELECT' }), true);
    assert.equal(keyBelongsToControl({ tagName: 'INPUT', type: 'text' }), true);
    assert.equal(keyBelongsToControl({ tagName: 'TEXTAREA' }), true);
  });

  it('turns the view when a button or nothing in particular has focus', () => {
    assert.equal(keyBelongsToControl({ tagName: 'BUTTON' }), false);
    assert.equal(keyBelongsToControl({ tagName: 'BODY' }), false);
    assert.equal(keyBelongsToControl(null), false);
  });
});
