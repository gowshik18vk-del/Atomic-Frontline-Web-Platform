import { detectDevice, isTouchPrimary } from '../core/Device.js';

/**
 * Mobile touch controls for phones & tablets in browser:
 * - Left thumbstick: dynamic/fixed virtual joystick for movement (analogue) + sprint threshold
 * - Right screen swipe: responsive camera look / aim (yaw & pitch)
 * - Touch action buttons: Fire, Aim (ADS), Jump/Vault, Crouch/Slide, Reload, Weapon Swap,
 *   Interact/Loot, Map, Medkit, Grenade, Pause
 */
export class TouchControls {
  constructor(game) {
    this.game = game;
    this.input = game.input;
    this.active = false;
    this.device = detectDevice();
    this.isTouchDevice = isTouchPrimary(this.device);
    /** Set by the HUD while a modal (Clash shop / loot drawer / map) owns the screen. */
    this.suppressed = false;
    this.lookTouchId = null;
    this.lastLookX = 0;
    this.lastLookY = 0;
    this.touchSensitivity = 1.85;

    // Joystick state
    this.stickTouchId = null;
    this.stickOriginX = 0;
    this.stickOriginY = 0;
    this.stickMaxDist = 48; // max radius in px

    this.el = null;
    this._initDom();
    this._bindEvents();

    if (this.isTouchDevice) {
      this.input.touchActive = true;
    }
  }

  _initDom() {
    const wrap = document.createElement('div');
    wrap.id = 'touchControls';
    wrap.style.display = 'none';
    wrap.innerHTML = `
      <div class="touch-zone-left" id="touchJoyZone">
        <div class="touch-joy-base" id="touchJoyBase">
          <div class="touch-joy-knob" id="touchJoyKnob"></div>
        </div>
      </div>
      <div class="touch-zone-right" id="touchLookZone"></div>
      <div class="touch-btns">
        <button class="touch-btn pause" id="touchPause" aria-label="Pause Menu"><span>II</span></button>
        <button class="touch-btn mic-toggle" id="touchMic" aria-label="Toggle Voice Mic"><span>MIC</span></button>
        <div class="touch-actions" role="group" aria-label="Combat controls">
          <button class="touch-btn map" id="touchMap" aria-label="Tactical Map"><span>MAP</span></button>
          <button class="touch-btn swap" id="touchSwap" aria-label="Switch Weapon"><span>SWAP</span></button>
          <button class="touch-btn jump" id="touchJump" aria-label="Jump / Vault"><span>JUMP</span></button>
          <button class="touch-btn grenade" id="touchGrenade" aria-label="Cook Grenade"><span>FRAG</span></button>
          <button class="touch-btn aim" id="touchAim" aria-label="Aim Down Sights"><span>AIM</span></button>
          <button class="touch-btn fire" id="touchFire" aria-label="Fire Weapon"><span>FIRE</span></button>
          <button class="touch-btn medkit" id="touchMedkit" aria-label="Use Medkit"><span>MED</span></button>
          <button class="touch-btn reload" id="touchReload" aria-label="Reload"><span>RELOAD</span></button>
          <button class="touch-btn interact" id="touchInteract" aria-label="Interact / Loot"><span>LOOT</span></button>
          <button class="touch-btn crouch" id="touchCrouch" aria-label="Crouch / Slide"><span>CROUCH</span></button>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    this.el = wrap;
    this.joyBase = wrap.querySelector('#touchJoyBase');
    this.joyKnob = wrap.querySelector('#touchJoyKnob');
    this.joyZone = wrap.querySelector('#touchJoyZone');
    this.lookZone = wrap.querySelector('#touchLookZone');
  }

  _bindEvents() {
    const input = this.input;
    const game = this.game;

    // Detect first touch anywhere to enable mobile mode
    window.addEventListener('touchstart', () => {
      this.input.touchActive = true;
      this.isTouchDevice = true;
    }, { passive: true, once: true });

    // Prevent gestures like double-tap zoom or pinch
    this.el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    this.el.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

    // --- Left joystick (Movement) ---
    this.joyZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this.stickTouchId !== null) return;
      const t = e.changedTouches[0];
      this.stickTouchId = t.identifier;
      const rect = this.joyZone.getBoundingClientRect();
      this.stickOriginX = t.clientX;
      this.stickOriginY = t.clientY;
      this.joyBase.style.left = `${t.clientX - rect.left}px`;
      this.joyBase.style.top = `${t.clientY - rect.top}px`;
      this.joyBase.classList.add('active');
      this.joyKnob.style.transform = 'translate(-50%, -50%)';
    }, { passive: false });

    const handleJoyMove = (e) => {
      if (this.stickTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.stickTouchId) {
          e.preventDefault();
          let dx = t.clientX - this.stickOriginX;
          let dy = t.clientY - this.stickOriginY;
          const dist = Math.hypot(dx, dy);
          if (dist > this.stickMaxDist) {
            dx = (dx / dist) * this.stickMaxDist;
            dy = (dy / dist) * this.stickMaxDist;
          }
          this.joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;

          const normX = dx / this.stickMaxDist;
          const normY = dy / this.stickMaxDist;

          // Analogue vector for the player controller (forward = -dy).
          const mag = Math.min(1, Math.hypot(normX, normY));
          const dead = mag < 0.12 ? 0 : mag;
          if (dead > 0) {
            this.input.touchMove.x = (normX / mag) * dead;
            this.input.touchMove.y = (-normY / mag) * dead;
          } else {
            this.input.touchMove.x = 0;
            this.input.touchMove.y = 0;
          }

          // Virtual keys kept for sprint + anything that still reads digital movement.
          this._setKey('KeyW', normY < -0.28);
          this._setKey('KeyS', normY > 0.28);
          this._setKey('KeyA', normX < -0.28);
          this._setKey('KeyD', normX > 0.28);
          // Push forward past 70% threshold automatically triggers sprint
          this._setKey('ShiftLeft', normY < -0.72);
          break;
        }
      }
    };

    const handleJoyEnd = (e) => {
      if (this.stickTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.stickTouchId) {
          this.stickTouchId = null;
          this.joyBase.classList.remove('active');
          this.joyKnob.style.transform = 'translate(-50%, -50%)';
          this._setKey('KeyW', false);
          this._setKey('KeyS', false);
          this._setKey('KeyA', false);
          this._setKey('KeyD', false);
          this._setKey('ShiftLeft', false);
          this.input.touchMove.x = 0;
          this.input.touchMove.y = 0;
          break;
        }
      }
    };

    this.joyZone.addEventListener('touchmove', handleJoyMove, { passive: false });
    this.joyZone.addEventListener('touchend', handleJoyEnd, { passive: false });
    this.joyZone.addEventListener('touchcancel', handleJoyEnd, { passive: false });

    // --- Right zone (Swipe to Look / Aim) ---
    this.lookZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this.lookTouchId !== null) return;
      const t = e.changedTouches[0];
      this.lookTouchId = t.identifier;
      this.lastLookX = t.clientX;
      this.lastLookY = t.clientY;
    }, { passive: false });

    this.lookZone.addEventListener('touchmove', (e) => {
      if (this.lookTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.lookTouchId) {
          e.preventDefault();
          const dx = (t.clientX - this.lastLookX) * this.touchSensitivity;
          const dy = (t.clientY - this.lastLookY) * this.touchSensitivity;
          this.lastLookX = t.clientX;
          this.lastLookY = t.clientY;

          input.mouseDX += dx;
          input.mouseDY += dy;
          break;
        }
      }
    }, { passive: false });

    const handleLookEnd = (e) => {
      if (this.lookTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.lookTouchId) {
          this.lookTouchId = null;
          break;
        }
      }
    };
    this.lookZone.addEventListener('touchend', handleLookEnd, { passive: false });
    this.lookZone.addEventListener('touchcancel', handleLookEnd, { passive: false });

    // --- Action buttons helper ---
    const bindBtn = (id, onDown, onUp) => {
      const btn = this.el.querySelector(id);
      if (!btn) return;
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.add('pressed');
        onDown();
      }, { passive: false });
      const up = (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.remove('pressed');
        onUp?.();
      };
      btn.addEventListener('touchend', up, { passive: false });
      btn.addEventListener('touchcancel', up, { passive: false });
    };

    // Fire button (hold to auto-fire + drag to aim while firing)
    let fireTouchId = null;
    let lastFireX = 0, lastFireY = 0;
    const fireBtn = this.el.querySelector('#touchFire');
    if (fireBtn) {
      fireBtn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fireBtn.classList.add('pressed');
        const t = e.changedTouches[0];
        fireTouchId = t.identifier;
        lastFireX = t.clientX;
        lastFireY = t.clientY;
        input._press('Mouse0');
      }, { passive: false });
      fireBtn.addEventListener('touchmove', (e) => {
        if (fireTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === fireTouchId) {
            e.preventDefault();
            const dx = (t.clientX - lastFireX) * this.touchSensitivity;
            const dy = (t.clientY - lastFireY) * this.touchSensitivity;
            lastFireX = t.clientX;
            lastFireY = t.clientY;
            input.mouseDX += dx;
            input.mouseDY += dy;
            break;
          }
        }
      }, { passive: false });
      const fireUp = (e) => {
        if (fireTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === fireTouchId) {
            e.preventDefault();
            e.stopPropagation();
            fireBtn.classList.remove('pressed');
            input._release('Mouse0');
            fireTouchId = null;
            break;
          }
        }
      };
      fireBtn.addEventListener('touchend', fireUp, { passive: false });
      fireBtn.addEventListener('touchcancel', fireUp, { passive: false });
    }

    // Aim / ADS button (toggle ADS)
    let adsActive = false;
    bindBtn('#touchAim', () => {
      adsActive = !adsActive;
      if (adsActive) {
        input._press('Mouse2');
        this.el.querySelector('#touchAim')?.classList.add('active');
      } else {
        input._release('Mouse2');
        this.el.querySelector('#touchAim')?.classList.remove('active');
      }
    });

    // Jump / Vault
    bindBtn('#touchJump', () => {
      input._press('Space');
    }, () => {
      input._release('Space');
    });

    // Crouch / Slide
    bindBtn('#touchCrouch', () => {
      input._press('KeyC');
    }, () => {
      input._release('KeyC');
    });

    // Reload
    bindBtn('#touchReload', () => {
      input._press('KeyR');
    }, () => {
      input._release('KeyR');
    });

    // Weapon swap
    bindBtn('#touchSwap', () => {
      if (game.slot === 0) {
        game.switchSlot(1);
      } else {
        game.switchSlot(0);
      }
    });

    // Interact / loot (F). Without this a phone player could not pick up weapons, ammo or open crates.
    bindBtn('#touchInteract', () => this._tap('KeyF'));

    // Field medkit (H)
    bindBtn('#touchMedkit', () => this._tap('KeyH'));

    // Tactical map (M) — call the HUD directly so it opens even between frames.
    bindBtn('#touchMap', () => game.hud?.toggleTacticalMap?.());

    // Frag grenade: press cooks, release throws (matches the keyboard binding).
    bindBtn('#touchGrenade', () => {
      input._press('KeyG');
    }, () => {
      input._release('KeyG');
    });

    // Pause menu button
    bindBtn('#touchPause', () => {
      if (game.started && !game.menu?.isOpen) {
        game.paused = true;
        game.menu?.open(true);
      }
    });

    // Microphone toggle button
    bindBtn('#touchMic', () => {
      game.multiplayer?.voice?.();
      setTimeout(() => {
        const on = !!game.multiplayer?.mic;
        this.el.querySelector('#touchMic')?.classList.toggle('active', on);
      }, 300);
    });
  }

  /** Press + release in one frame: `justPressed` still sees the edge, `is` does not stay stuck. */
  _tap(code) {
    this.input._press(code);
    this.input._release(code);
  }

  /** Called by the HUD when a modal owns the screen (shop / loot / map). Hides and releases touches. */
  setSuppressed(on) {
    const next = !!on;
    if (this.suppressed === next) return;
    this.suppressed = next;
    if (next) this._resetTouches();
    this.update();
  }

  _resetTouches() {
    this.stickTouchId = null;
    this.lookTouchId = null;
    this.joyBase?.classList.remove('active');
    if (this.joyKnob) this.joyKnob.style.transform = 'translate(-50%, -50%)';
    this._setKey('KeyW', false);
    this._setKey('KeyS', false);
    this._setKey('KeyA', false);
    this._setKey('KeyD', false);
    this._setKey('ShiftLeft', false);
    this._setKey('Mouse0', false);
    this._setKey('Mouse2', false);
    if (this.input.touchMove) { this.input.touchMove.x = 0; this.input.touchMove.y = 0; }
  }

  _setKey(code, active) {
    if (active) {
      if (!this.input.down.has(code)) this.input._press(code);
    } else {
      if (this.input.down.has(code)) this.input._release(code);
    }
  }

  update() {
    const modal = !!this.game.hud?.modalOpen?.();
    const shouldShow = this.isTouchDevice && this.game.started && !this.game.paused
      && !this.game.menu?.isOpen && !this.suppressed && !modal;
    if (this.active !== shouldShow) {
      this.active = shouldShow;
      this.el.style.display = shouldShow ? 'block' : 'none';
      if (!shouldShow) this._resetTouches();
    }
  }
}
