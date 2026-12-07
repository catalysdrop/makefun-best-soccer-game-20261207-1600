// Keyboard and pointer input. Held keys steer and sprint; one-shot presses (pass,
// shoot, switch, start, pause, mute, restart) are queued as bit flags and taken once
// by the loop, so a press between two frames is never lost and never counted twice.
// A mouse click on the pitch is a through pass toward that spot.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_PASS = 4;
export const ACTION_SHOOT = 8;
export const ACTION_SWITCH = 16;
export const ACTION_MUTE = 32;
export const ACTION_RESTART = 64;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);
const PASS = new Set(['Space']);
const SHOOT = new Set(['KeyX', 'KeyK']);
const SWITCH = new Set(['KeyC']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const MUTE = new Set(['KeyM']);
const RESTART = new Set(['KeyR']);

export function createInput(target) {
  let up = false;
  let down = false;
  let left = false;
  let right = false;
  let sprint = false;
  let actions = 0;
  let clicks = [];

  function press(code, event) {
    if (UP.has(code)) up = true;
    else if (DOWN.has(code)) down = true;
    else if (LEFT.has(code)) left = true;
    else if (RIGHT.has(code)) right = true;
    else if (SPRINT.has(code)) sprint = true;
    else if (PASS.has(code)) { if (!event.repeat) actions |= ACTION_PASS; }
    else if (SHOOT.has(code)) { if (!event.repeat) actions |= ACTION_SHOOT; }
    else if (SWITCH.has(code)) { if (!event.repeat) actions |= ACTION_SWITCH; }
    else if (CONFIRM.has(code)) { if (!event.repeat) actions |= ACTION_CONFIRM; }
    else if (PAUSE.has(code)) { if (!event.repeat) actions |= ACTION_PAUSE; }
    else if (MUTE.has(code)) { if (!event.repeat) actions |= ACTION_MUTE; }
    else if (RESTART.has(code)) { if (!event.repeat) actions |= ACTION_RESTART; }
    else return false;
    return true;
  }

  window.addEventListener('keydown', (event) => {
    if (press(event.code, event)) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (SPRINT.has(event.code)) sprint = false;
  });
  // A key released while the tab is hidden never sends keyup: let go on blur.
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    left = false;
    right = false;
    sprint = false;
  });
  target.addEventListener('pointerdown', (event) => {
    const rect = target.getBoundingClientRect();
    clicks.push({ x: event.clientX - rect.left, y: event.clientY - rect.top, width: rect.width, height: rect.height });
    actions |= ACTION_CONFIRM;
  });

  return {
    /** Steering: mx, my each in -1..1. */
    direction() {
      return { mx: (right ? 1 : 0) - (left ? 1 : 0), my: (down ? 1 : 0) - (up ? 1 : 0) };
    },
    /** -1 (up) .. 1 (down): where a shot is aimed inside the goal mouth. */
    aimY() {
      return (down ? 1 : 0) - (up ? 1 : 0);
    },
    sprinting() {
      return sprint;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** Clicks since the last call, in canvas CSS pixels with the canvas size. */
    takeClicks() {
      const taken = clicks;
      clicks = [];
      return taken;
    },
  };
}
