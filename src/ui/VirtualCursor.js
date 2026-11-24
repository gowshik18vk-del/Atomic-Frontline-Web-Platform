// -------------------------------------------------------------------------------------------------
// Virtual cursor for pointer-locked gameplay.
//
// The OS arrow stays hidden the whole time (the game keeps pointer lock, so camera look never breaks).
// Instead a DOM cursor is drawn at a virtual (x, y) that is driven by the raw mouse deltas, and the
// module forwards real mouse input to whatever UI element sits under that point.
//
// Why this exists: while pointer lock is active the browser hides the arrow and routes every mouse
// event to the locked element, so HUD buttons cannot be reached at all. Exiting pointer lock to get
// the arrow back is unreliable (browsers refuse an immediate re-lock after Esc), so we keep the lock
// and synthesise the interaction ourselves.
//
// Limitations are documented in the class header of `docs/HUD_EDITOR.md`.
// -------------------------------------------------------------------------------------------------

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Cursor visual states. */
export const CURSOR_STATE = {
  DEFAULT: 'default',
  HOVER: 'hover',
  PRESSED: 'pressed',
  DISABLED: 'disabled',
};

export class VirtualCursor {
  /**
   * @param {object} opts
   * @param {HTMLElement} opts.element the pointer-locked canvas (the element that owns pointer lock)
   * @param {object} opts.settings shared settings object (cursorSensitivity / cursorSize)
   */
  constructor({ element, settings }) {
    this.element = element;
    this.settings = settings;
    this.active = false;
    this.x = window.innerWidth / 2;
    this.y = window.innerHeight / 2;
    this.state = CURSOR_STATE.DEFAULT;
    this.pressed = false;
    /** Element currently under the virtual cursor (the hover target). */
    this.hoverTarget = null;
    /** Element the primary button went down on (the drag origin). */
    this._dragTarget = null;
    this._dragOrigin = null;
    this._lastMoveEvent = null;
    /** When true, the real cursor is used instead (fallback mode: pointer lock has been released). */
    this.fallback = false;

    this.root = document.createElement('div');
    this.root.id = 'virtualCursor';
    this.root.className = 'vcursor';
    this.root.setAttribute('aria-hidden', 'true');
    this.root.innerHTML = `
      <svg viewBox="0 0 32 32" width="32" height="32" class="vcursor-svg">
        <g class="vcursor-shape">
          <path d="M4 2 L4 25 L10.5 19.2 L14.6 29 L19.4 27 L15.3 17.4 L24 17 Z"
                fill="rgba(8,10,12,0.85)" stroke="#ffc83d" stroke-width="1.6" stroke-linejoin="round"/>
          <path d="M4 2 L4 25 L10.5 19.2 L14.6 29 L19.4 27 L15.3 17.4 L24 17 Z"
                fill="none" stroke="rgba(255,255,255,0.9)" stroke-width="0.7" stroke-linejoin="round"
                transform="translate(0.55 0.55)"/>
        </g>
      </svg>`;
    this.root.style.display = 'none';
    document.body.appendChild(this.root);
    this.svg = this.root.querySelector('.vcursor-svg');

    this._bind();
  }

  // ---------------------------------------------------------------------------- lifecycle

  _bind() {
    // Mouse movement is captured at the document level so it keeps working even when the pointer is over
    // a HUD element (the locked element does not change, but some overlays sit above the canvas).
    this._onMouseMove = (e) => {
      if (!this.active || this.fallback) return;
      // Ignore the huge synthetic spike browsers emit right after a pointer-lock (re)acquire.
      if (Math.abs(e.movementX) > 600 || Math.abs(e.movementY) > 600) return;
      this._lastMoveEvent = e;
      const sens = Number(this.settings?.cursorSensitivity ?? 1) || 1;
      this.x = clamp(this.x + e.movementX * sens, 0, Math.max(0, window.innerWidth - 1));
      this.y = clamp(this.y + e.movementY * sens, 0, Math.max(0, window.innerHeight - 1));
      this._render();
      this._updateHover();
    };

    this._onMouseDown = (e) => {
      if (!this.active || this.fallback) return;
      // Synthetic events we dispatched ourselves must not re-enter the handler (that would recurse).
      if (e.__vcSynthetic) return;
      // Only the primary button drives the virtual cursor; the right button is reserved for the game.
      if (e.button !== 0) return;
      this.pressed = true;
      this._setState(CURSOR_STATE.PRESSED);
      const target = this._hitTest();
      this._dragTarget = target;
      this._dragOrigin = { x: this.x, y: this.y, target };
      this._dispatch(target, 'mousedown', e);
    };

    this._onMouseUp = (e) => {
      if (!this.active || this.fallback) return;
      if (e.__vcSynthetic) return;
      if (e.button !== 0) return;
      this.pressed = false;
      const target = this._hitTest();
      const dragTarget = this._dragTarget;
      const moved = this._dragOrigin ? Math.hypot(this.x - this._dragOrigin.x, this.y - this._dragOrigin.y) : 0;
      this._dragTarget = null;
      this._dragOrigin = null;
      if (target) this._dispatch(target, 'mouseup', e);
      // A drag that ended on a different element still releases the drag origin (native semantics).
      if (dragTarget && dragTarget !== target) this._dispatch(dragTarget, 'mouseup', e);
      // A click only fires when the press and release happened on the same element and barely moved.
      if (target && target === dragTarget && moved < 6) this._dispatch(target, 'click', e);
      this._setState(this.hoverTarget ? CURSOR_STATE.HOVER : CURSOR_STATE.DEFAULT);
    };

    this._onWheel = (e) => {
      if (!this.active || this.fallback) return;
      if (e.__vcSynthetic) return;
      const target = this._hitTest();
      if (!target) return;
      e.preventDefault();
      this._dispatch(target, 'wheel', e, { deltaY: e.deltaY, deltaMode: e.deltaMode });
    };

    this._onContext = (e) => { if (this.active && !this.fallback) e.preventDefault(); };
    this._onResize = () => {
      this.x = clamp(this.x, 0, Math.max(0, window.innerWidth - 1));
      this.y = clamp(this.y, 0, Math.max(0, window.innerHeight - 1));
      this._render();
    };

    document.addEventListener('mousemove', this._onMouseMove, true);
    document.addEventListener('mousedown', this._onMouseDown, true);
    document.addEventListener('mouseup', this._onMouseUp, true);
    document.addEventListener('wheel', this._onWheel, { capture: true, passive: false });
    document.addEventListener('contextmenu', this._onContext, true);
    window.addEventListener('resize', this._onResize);
  }

  /** Show the cursor. Safe to call repeatedly. */
  show() {
    if (this.active) return;
    this.active = true;
    this.fallback = false;
    this.x = window.innerWidth / 2;
    this.y = window.innerHeight / 2;
    this.root.style.display = '';
    this.root.classList.remove('vcursor-hidden');
    this._applySize();
    this._render();
    this._updateHover();
  }

  /** Hide the cursor and release any hover/pressed state. */
  hide() {
    if (!this.active) return;
    this.active = false;
    this.pressed = false;
    this._dragTarget = null;
    this._dragOrigin = null;
    this.root.style.display = 'none';
    this._clearHover();
    this._setState(CURSOR_STATE.DEFAULT);
  }

  /** Re-apply the size setting (called when the player changes it live). */
  _applySize() {
    const size = clamp(Number(this.settings?.cursorSize ?? 1) || 1, 0.5, 2);
    this.root.style.setProperty('--vc-size', String(size));
  }

  _render() {
    this.root.style.transform = `translate3d(${this.x}px, ${this.y}px, 0)`;
  }

  // ---------------------------------------------------------------------------- hit testing

  /** The top-most element under the virtual cursor, excluding the cursor itself and HUD-only layers. */
  _hitTest() {
    const el = document.elementFromPoint(Math.round(this.x), Math.round(this.y));
    if (!el) return null;
    // The cursor element must never be its own hit target.
    if (el === this.root || this.root.contains(el)) return null;
    return el;
  }

  /** True when the element is genuinely interactive (a button, link, input, or explicitly marked). */
  _isInteractive(el) {
    if (!el || !el.isConnected) return false;
    if (el.closest('#virtualCursor')) return false;
    if (el.matches('button, a, input, select, textarea, [role=button], [data-vc-interactive]')) return true;
    // Any element explicitly marked as HUD-interactive (or inside one) counts.
    if (el.closest('[data-vc-interactive]')) return true;
    return false;
  }

  _updateHover() {
    const target = this._hitTest();
    const interactive = this._isInteractive(target);
    if (target === this.hoverTarget) {
      this._setState(interactive ? CURSOR_STATE.HOVER : CURSOR_STATE.DEFAULT);
      return;
    }
    this._clearHover();
    this.hoverTarget = target;
    if (target) {
      // Mirror the native hover so :hover styling still lights up.
      target.dispatchEvent(new MouseEvent('pointerover', { bubbles: true, cancelable: true, clientX: this.x, clientY: this.y }));
      target.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, cancelable: true, clientX: this.x, clientY: this.y }));
    }
    this._setState(interactive ? CURSOR_STATE.HOVER : CURSOR_STATE.DEFAULT);
  }

  _clearHover() {
    if (!this.hoverTarget || !this.hoverTarget.isConnected) { this.hoverTarget = null; return; }
    const t = this.hoverTarget;
    t.dispatchEvent(new MouseEvent('pointerout', { bubbles: true, cancelable: true, clientX: this.x, clientY: this.y }));
    t.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, cancelable: true, clientX: this.x, clientY: this.y }));
    this.hoverTarget = null;
  }

  _setState(state) {
    if (this.state === state) return;
    this.state = state;
    this.root.dataset.state = state;
  }

  // ---------------------------------------------------------------------------- event dispatch

  /**
   * Dispatch a synthetic mouse event on `target`. The event carries the virtual coordinates so UI code
   * that reads clientX/clientY (sliders, drag handlers) behaves exactly as with a real pointer.
   */
  _dispatch(target, type, native, extra = {}) {
    if (!target || !target.isConnected) return;
    const base = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
      clientX: this.x,
      clientY: this.y,
      screenX: this.x,
      screenY: this.y,
      button: type === 'mousedown' || type === 'mouseup' ? 0 : 0,
      buttons: type === 'mousedown' ? 1 : type === 'mouseup' ? 0 : 0,
      detail: type === 'click' ? 1 : 0,
      ...extra,
    };
    // Pointer events first so pointerover/pointerdown listeners (used by the HUD editor) see them.
    if (type === 'mousedown') {
      const ev = new PointerEvent('pointerdown', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, pressure: 0.5 });
      ev.__vcSynthetic = true;
      target.dispatchEvent(ev);
    } else if (type === 'mouseup') {
      const ev = new PointerEvent('pointerup', { ...base, pointerId: 1, pointerType: 'mouse', isPrimary: true, pressure: 0 });
      ev.__vcSynthetic = true;
      target.dispatchEvent(ev);
    } else if (type === 'wheel') {
      const ev = new WheelEvent('wheel', { ...base, deltaX: 0, deltaZ: 0 });
      ev.__vcSynthetic = true;
      target.dispatchEvent(ev);
      return;
    }
    const ev = new MouseEvent(type, base);
    // The marker stops the document-level capture listener from re-entering this module.
    ev.__vcSynthetic = true;
    target.dispatchEvent(ev);
    if (type === 'mousedown') {
      const up = new PointerEvent('pointerup', { ...base, buttons: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true });
      up.__vcSynthetic = true;
      target.dispatchEvent(up);
    }
  }

  /** Test helper: move the cursor to an absolute point and refresh the hover target. */
  moveTo(x, y) {
    this.x = clamp(x, 0, Math.max(0, window.innerWidth - 1));
    this.y = clamp(y, 0, Math.max(0, window.innerHeight - 1));
    this._render();
    this._updateHover();
  }

  dispose() {
    document.removeEventListener('mousemove', this._onMouseMove, true);
    document.removeEventListener('mousedown', this._onMouseDown, true);
    document.removeEventListener('mouseup', this._onMouseUp, true);
    document.removeEventListener('wheel', this._onWheel, { capture: true });
    document.removeEventListener('contextmenu', this._onContext, true);
    window.removeEventListener('resize', this._onResize);
    this.root.remove();
  }
}
