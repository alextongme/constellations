// Keys that fly the camera.
export const flyKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']);

// True when a key press should be left to the control that has focus instead
// of flying the camera: arrow keys on a slider (they move it), Space on a
// button or link (it presses it), and every key in a field someone types in.
export function keyBelongsToControl(code, target) {
  const tag = target && target.tagName;
  if (tag === 'INPUT' && target.type === 'range') {
    return code.startsWith('Arrow');
  }
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (tag === 'BUTTON' || tag === 'A') {
    return code === 'Space';
  }
  return false;
}
