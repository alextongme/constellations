// Keys that turn the view.
export const lookKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

// True when a key press belongs to the control that has focus instead of the
// view: arrow keys in the constellation list move through it, and every key
// in a field someone types in is theirs.
export function keyBelongsToControl(target) {
  const tag = target && target.tagName;
  return tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA';
}
