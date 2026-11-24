// Keyboard / mouse input with pointer lock, rebindable actions and per-frame edge detection.

export const DEFAULT_BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  sprint: ['ShiftLeft'],
  crouch: ['KeyC', 'ControlLeft'],
  reload: ['KeyR'],
  interact: ['KeyF'],
  medkit: ['Digit4', 'KeyH'],
  bandage: ['Digit5', 'KeyJ'],
  armor: ['Digit6'],
  map: ['KeyM'],
  fireMode: ['KeyB'],
  melee: ['KeyV'],
  grenade: ['KeyG'],
  leanLeft: ['KeyQ'],
  leanRight: ['KeyE'],
  slot1: ['Digit1'],
  slot2: ['Digit2'],
  slot3: ['Digit3'],
  inspect: ['KeyI'],
  scoreboard: ['Tab'],
  gunsmith: ['KeyT'],
  laser: ['KeyL'],
  fire: ['Mouse0'],
  aim: ['Mouse2'],
};

export class Input {
  constructor(element) {
    this.element = element;
    this.bindings = structuredClone(DEFAULT_BINDINGS);
    this.down = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.locked = false;
    this.enabled = true;
    this.touchActive = false;
    this.onLockChange = null;

    // Capture before menu/UI handlers so focused controls cannot swallow gameplay keys.
    addEventListener('keydown', (e) => {
      // Only hijack Tab/Space during gameplay (pointer locked). In menus Tab must keep normal focus navigation;
      // the old code blocked Tab globally, breaking keyboard access to the UI.
      if (this.locked && (e.code === 'Tab' || e.code === 'Space')) e.preventDefault();
      if (!this.enabled || e.repeat) return;
      this._press(e.code);
    }, { capture: true });
    addEventListener('keyup', (e) => this._release(e.code));
    element.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      // Keep trigger input responsive when pointer lock is denied or still being acquired.
      this._press('Mouse' + e.button);
    });
    addEventListener('mouseup', (e) => this._release('Mouse' + e.button));
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      // Guard against the occasional huge spike some browsers report on lock.
      if (Math.abs(e.movementX) > 600 || Math.abs(e.movementY) > 600) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === element;
      if (!this.locked && !this.touchActive) this.clear();
      this.onLockChange?.(this.locked);
    });
    addEventListener('blur', () => {
      if (!this.touchActive) this.clear();
    });
  }

  lock() {
    let p = null;
    try { p = this.element.requestPointerLock?.({ unadjustedMovement: true }); }
    catch { return; } // no user gesture / document not eligible
    // Fall back when raw input isn't supported. The retry can also be rejected (e.g. an embedded/iframe document
    // where pointer lock is not allowed); swallow it so it never surfaces as an uncaught promise rejection.
    // Keyboard movement does not depend on pointer lock, so the match stays playable.
    if (p && p.catch) {
      p.catch(() => {
        try {
          const retry = this.element.requestPointerLock?.();
          if (retry && retry.catch) retry.catch(() => {});
        } catch { /* pointer lock unavailable in this document */ }
      });
    }
  }

  unlock() { document.exitPointerLock?.(); }

  press(code) { this._press(code); }
  release(code) { this._release(code); }

  _press(code) {
    if (!this.down.has(code)) this.pressed.add(code);
    this.down.add(code);
  }

  _release(code) {
    if (this.down.has(code)) this.released.add(code);
    this.down.delete(code);
  }

  clear() {
    for (const c of this.down) this.released.add(c);
    this.down.clear();
  }

  is(action) { return this.bindings[action]?.some((c) => this.down.has(c)) ?? false; }
  justPressed(action) { return this.bindings[action]?.some((c) => this.pressed.has(c)) ?? false; }
  justReleased(action) { return this.bindings[action]?.some((c) => this.released.has(c)) ?? false; }

  consumeMouse() {
    const d = { x: this.mouseDX, y: this.mouseDY, wheel: this.wheel };
    this.mouseDX = this.mouseDY = this.wheel = 0;
    return d;
  }

  endFrame() {
    this.pressed.clear();
    this.released.clear();
  }
}
