// input.js — keyboard and mouse for PASAR GRAND PRIX. Held keys become the
// per-step drive input (throttle / steer / drift); discrete presses (item,
// pause, restart, sound, autopilot, start) queue up for main.js to consume.
// Mouse clicks are reported in logical 1280x800 coordinates so panel buttons
// and the road area can be hit-tested regardless of window size.

export function createInput(canvas, onClick) {
  const held = new Set();
  const pressedQueue = [];
  const PREVENT = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
  ]);
  const DISCRETE = new Set([
    'KeyE', 'Enter', 'KeyP', 'KeyR', 'KeyM', 'KeyT', 'Escape',
  ]);

  window.addEventListener('keydown', (event) => {
    if (PREVENT.has(event.code)) event.preventDefault();
    if (!event.repeat) {
      held.add(event.code);
      if (DISCRETE.has(event.code)) pressedQueue.push(event.code);
    }
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 1280,
      y: ((event.clientY - rect.top) / rect.height) * 800,
    };
  }
  canvas.addEventListener('pointerdown', (event) => {
    const point = toLogical(event);
    onClick(point.x, point.y);
  });

  return {
    // Current drive input from held keys: arrows or WASD, Shift/Space drift.
    driveInput() {
      const up = held.has('ArrowUp') || held.has('KeyW');
      const down = held.has('ArrowDown') || held.has('KeyS');
      const left = held.has('ArrowLeft') || held.has('KeyA');
      const right = held.has('ArrowRight') || held.has('KeyD');
      return {
        throttle: up ? 1 : down ? -1 : 0,
        steer: (right ? 1 : 0) - (left ? 1 : 0),
        drift: held.has('ShiftLeft') || held.has('ShiftRight') || held.has('Space'),
        useItem: false,
      };
    },
    // Drain discrete key presses since the last frame.
    consumePressed() {
      return pressedQueue.splice(0, pressedQueue.length);
    },
  };
}
