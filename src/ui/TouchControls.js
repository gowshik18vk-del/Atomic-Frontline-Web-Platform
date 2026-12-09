import { detectDevice, getEffectiveDevice, isTouchPrimary } from '../core/Device.js';

/**
 * Free Fire-style mobile touch controls for phones & tablets:
 * - Left thumb zone: dynamic floating virtual joystick with Auto-Sprint Lock (push up past threshold
 *   or tap Sprint Lock to auto-run while aiming freely)
 * - Left edge survival slots: Medkit (with count badge) & Frag Grenade (with count badge)
 * - Top-left compact utility bar: Pause, Voice Mic, Tactical Map
 * - Full-screen look zone (outside left stick & action buttons) with precision speed-weighted drag curve
 * - Right thumb Free Fire combat arc: large circular Fire trigger (drag-to-aim while shooting),
 *   Scope/ADS, Jump/Vault, Crouch/Slide, Reload, Weapon Swap, and contextual Interact/Loot/Vehicle
 */
export class TouchControls {
  constructor(game) {
    this.game = game;
    this.input = game.input;
    this.active = false;
    this.device = getEffectiveDevice(detectDevice());
    this.isTouchDevice = isTouchPrimary(this.device);
    /** Set by the HUD while a modal (Clash shop / loot drawer / map) owns the screen. */
    this.suppressed = false;
    this.lookTouchId = null;
    this.lastLookX = 0;
    this.lastLookY = 0;
    this.touchSensitivity = 1.65;

    // Joystick & Free Fire auto-sprint state
    this.stickTouchId = null;
    this.stickOriginX = 0;
    this.stickOriginY = 0;
    this.stickMaxDist = 48;
    this.autoSprint = false;
    this._sprintLockHoldMs = 0;
    this._lastStickTick = 0;

    // Synced ADS state
    this.adsActive = false;

    this.el = null;
    this._initDom();
    this._bindEvents();

    if (this.isTouchDevice) {
      this.input.touchActive = true;
    }
  }

  refreshDeviceProfile() {
    this.device = getEffectiveDevice(detectDevice());
    this.isTouchDevice = isTouchPrimary(this.device);
    this.input.touchActive = this.isTouchDevice;
    if (this.el && !this.isTouchDevice) {
      this.el.style.display = 'none';
      this.active = false;
    } else if (this.el && this.isTouchDevice && this.game?.started && !this.game?.paused && !this.suppressed) {
      this.el.style.display = 'block';
      this.active = true;
    }
  }

  _initDom() {
    const wrap = document.createElement('div');
    wrap.id = 'touchControls';
    wrap.style.display = 'none';
    const ICONS = {
      fire: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.4" fill="currentColor" stroke="none"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="7.5"/></svg>',
      crouch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="5.5" r="2"/><path d="M5 13.5c1.2-2.2 3-3.4 5-3.4 1.4 0 2.6.5 3.5 1.4l3 2.8 3.2-1.8"/><path d="M9.5 21l2.6-4.2 3.4 1.4 2.6 2.8"/><path d="M4.5 21l2.4-4.2"/></svg>',
      jump: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="4.6" r="2"/><path d="M12 8v6"/><path d="M8.5 11.5 12 7.5l3.5 4"/><path d="M7.5 14.5c1.5 1 3 1.4 4.5 1.4s3-.4 4.5-1.4"/><path d="M8.5 20l3.5-3 3.5 3"/></svg>',
      aim: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="1.8" fill="currentColor" stroke="none"/><path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22"/></svg>',
      reload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 3v5h-5"/></svg>',
      grenade: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="14" r="6.2"/><path d="M9.5 7.8V5h5v2.8"/><path d="M12 5V2.6l2.6.8"/></svg>',
      medkit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6.5" width="18" height="13" rx="2"/><path d="M9 6.5V4.8A1.3 1.3 0 0 1 10.3 3.5h3.4A1.3 1.3 0 0 1 15 4.8v1.7"/><path d="M12 10.2v5.6M9.2 13h5.6"/></svg>',
      loot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7.5 11.5V5.2a1.4 1.4 0 0 1 2.8 0v4.6"/><path d="M10.3 9.4V4a1.4 1.4 0 0 1 2.8 0v5.4"/><path d="M13.1 9.6V5.4a1.4 1.4 0 0 1 2.8 0V13"/><path d="M15.9 11.4c.6-1 1.8-1.2 2.5-.5.6.6.5 1.4.2 2.2l-2.2 5A4.6 4.6 0 0 1 12.1 21h-1.8a4.5 4.5 0 0 1-3.9-2.3L4 14.4c-.5-.9-.2-1.9.7-2.3.8-.4 1.7-.1 2.2.7l.6 1"/></svg>',
      map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3.8 6v14L9 18l6 2 5.2-2V4L15 6 9 4Z"/><path d="M9 4v14M15 6v14"/></svg>',
      swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M16.5 3.5 20 7l-3.5 3.5"/><path d="M20 7H8.5A4.5 4.5 0 0 0 4 11.5"/><path d="M7.5 20.5 4 17l3.5-3.5"/><path d="M4 17h11.5A4.5 4.5 0 0 0 20 12.5"/></svg>',
      sprint: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="15" cy="4.5" r="2"/><path d="M9 9.5l3.5-1.5 2.8 2.5 3.2-.8"/><path d="M12.5 8l-2 5.5 4 2.5-1.5 5"/><path d="M10.5 13.5l-4 3.5-2.5-.5"/></svg>',
      pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="5" width="3.4" height="14" rx="1"/><rect x="13.6" y="5" width="3.4" height="14" rx="1"/></svg>',
      mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/></svg>',
    };
    const btn = (cls, id, icon, label, tag = '', badgeId = '') => `
      <button class="touch-btn ${cls}" id="${id}" aria-label="${label}">
        <span class="touch-ico">${icon}</span>
        ${tag ? `<span class="touch-lbl">${tag}</span>` : ''}
        ${badgeId ? `<span class="touch-badge" id="${badgeId}">0</span>` : ''}
      </button>`;
    wrap.innerHTML = `
      <div class="touch-zone-right" id="touchLookZone"></div>
      <div class="touch-zone-left" id="touchJoyZone">
        <div class="touch-joy-base" id="touchJoyBase">
          <div class="touch-joy-sprint-cue" id="touchSprintCue">SPRINT</div>
          <div class="touch-joy-knob" id="touchJoyKnob"></div>
        </div>
      </div>
      <div class="touch-btns">
        <div class="touch-top-bar" role="group" aria-label="Match utility controls">
          ${btn('pause', 'touchPause', ICONS.pause, 'Pause Menu')}
          ${btn('mic-toggle', 'touchMic', ICONS.mic, 'Toggle Voice Mic')}
          ${btn('map', 'touchMap', ICONS.map, 'Tactical Map')}
        </div>
        <div class="touch-left-rail" role="group" aria-label="Movement and survival controls">
          ${btn('medkit', 'touchMedkit', ICONS.medkit, 'Use Medkit', 'MED', 'touchMedCount')}
          ${btn('grenade', 'touchGrenade', ICONS.grenade, 'Cook Grenade', 'FRAG', 'touchFragCount')}
          ${btn('sprint-lock', 'touchSprint', ICONS.sprint, 'Toggle Auto-Sprint', 'RUN')}
        </div>
        <div class="touch-actions" role="group" aria-label="Combat controls">
          ${btn('swap', 'touchSwap', ICONS.swap, 'Switch Weapon', 'SWAP')}
          ${btn('reload', 'touchReload', ICONS.reload, 'Reload', 'RELOAD')}
          ${btn('jump', 'touchJump', ICONS.jump, 'Jump / Vault', 'JUMP')}
          ${btn('aim', 'touchAim', ICONS.aim, 'Aim Down Sights', 'SCOPE')}
          ${btn('interact', 'touchInteract', ICONS.loot, 'Interact / Loot', 'LOOT')}
          ${btn('crouch', 'touchCrouch', ICONS.crouch, 'Crouch / Slide', 'CROUCH')}
          ${btn('fire', 'touchFire', ICONS.fire, 'Fire Weapon')}
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
    this.el = wrap;
    this.joyBase = wrap.querySelector('#touchJoyBase');
    this.joyKnob = wrap.querySelector('#touchJoyKnob');
    this.joyZone = wrap.querySelector('#touchJoyZone');
    this.lookZone = wrap.querySelector('#touchLookZone');
    this.sprintCue = wrap.querySelector('#touchSprintCue');
    this.sprintBtn = wrap.querySelector('#touchSprint');
    this.aimBtn = wrap.querySelector('#touchAim');
    this.interactBtn = wrap.querySelector('#touchInteract');
    this.reloadBtn = wrap.querySelector('#touchReload');
    this.jumpBtn = wrap.querySelector('#touchJump');
    this.medCountEl = wrap.querySelector('#touchMedCount');
    this.fragCountEl = wrap.querySelector('#touchFragCount');
  }

  /** Speed-weighted Free Fire look curve: steady precision for small aim tweaks, snappy flicks for turns. */
  _applyLookDelta(rawDx, rawDy) {
    const speed = Math.hypot(rawDx, rawDy);
    const curve = 0.86 + Math.min(0.95, speed * 0.032);
    const mult = this.touchSensitivity * curve;
    this.input.mouseDX += rawDx * mult;
    this.input.mouseDY += rawDy * mult;
  }

  _bindEvents() {
    const input = this.input;
    const game = this.game;

    window.addEventListener('touchstart', () => {
      this.input.touchActive = true;
      this.isTouchDevice = true;
    }, { passive: true, once: true });

    // Prevent gestures like double-tap zoom or pinch while touch HUD is active
    this.el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    this.el.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

    // --- Left joystick (Analogue movement + Free Fire auto-sprint lock) ---
    this.joyZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (this.stickTouchId !== null) return;
      const t = e.changedTouches[0];
      this.stickTouchId = t.identifier;
      const rect = this.joyZone.getBoundingClientRect();
      this.stickOriginX = t.clientX;
      this.stickOriginY = t.clientY;
      this._sprintLockHoldMs = 0;
      this._lastStickTick = performance.now();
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
          const now = performance.now();
          const dtMs = Math.min(100, now - (this._lastStickTick || now));
          this._lastStickTick = now;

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

          // Pulling backward cancels auto-sprint just like Free Fire.
          if (normY > 0.25 && this.autoSprint) {
            this.autoSprint = false;
            this._syncSprintVisual();
          }

          // Pushing straight up to the sprint cue locks auto-sprint after a short hold.
          if (normY < -0.92 && Math.abs(normX) < 0.4) {
            this._sprintLockHoldMs += dtMs;
            this.joyBase.classList.add('sprint-cue');
            if (this._sprintLockHoldMs >= 260 && !this.autoSprint) {
              this.autoSprint = true;
              this._syncSprintVisual();
            }
          } else {
            this._sprintLockHoldMs = 0;
            this.joyBase.classList.remove('sprint-cue');
          }

          const mag = Math.min(1, Math.hypot(normX, normY));
          const dead = mag < 0.12 ? 0 : mag;
          if (dead > 0) {
            this.input.touchMove.x = (normX / mag) * dead;
            this.input.touchMove.y = (-normY / mag) * dead;
          } else if (this.autoSprint) {
            this.input.touchMove.x = 0;
            this.input.touchMove.y = 1;
          } else {
            this.input.touchMove.x = 0;
            this.input.touchMove.y = 0;
          }

          const sprintOn = this.autoSprint || normY < -0.72;
          this._setKey('KeyW', this.autoSprint || normY < -0.28);
          this._setKey('KeyS', !this.autoSprint && normY > 0.28);
          this._setKey('KeyA', normX < -0.28);
          this._setKey('KeyD', normX > 0.28);
          this._setKey('ShiftLeft', sprintOn);
          break;
        }
      }
    };

    const handleJoyEnd = (e) => {
      if (this.stickTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.stickTouchId) {
          this.stickTouchId = null;
          this._sprintLockHoldMs = 0;
          this.joyBase.classList.remove('active', 'sprint-cue');
          this.joyKnob.style.transform = 'translate(-50%, -50%)';
          if (this.autoSprint) {
            this._setKey('KeyW', true);
            this._setKey('KeyS', false);
            this._setKey('KeyA', false);
            this._setKey('KeyD', false);
            this._setKey('ShiftLeft', true);
            this.input.touchMove.x = 0;
            this.input.touchMove.y = 1;
          } else {
            this._setKey('KeyW', false);
            this._setKey('KeyS', false);
            this._setKey('KeyA', false);
            this._setKey('KeyD', false);
            this._setKey('ShiftLeft', false);
            this.input.touchMove.x = 0;
            this.input.touchMove.y = 0;
          }
          break;
        }
      }
    };

    this.joyZone.addEventListener('touchmove', handleJoyMove, { passive: false });
    this.joyZone.addEventListener('touchend', handleJoyEnd, { passive: false });
    this.joyZone.addEventListener('touchcancel', handleJoyEnd, { passive: false });

    // --- Look zone (Full screen behind stick & buttons) ---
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
          const dx = t.clientX - this.lastLookX;
          const dy = t.clientY - this.lastLookY;
          this.lastLookX = t.clientX;
          this.lastLookY = t.clientY;
          this._applyLookDelta(dx, dy);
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

    // --- Multitouch-safe action button helper (tracks touch.identifier per button) ---
    const bindBtn = (id, onDown, onUp) => {
      const btn = this.el.querySelector(id);
      if (!btn) return;
      let activeTouchId = null;
      btn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (activeTouchId !== null) return;
        activeTouchId = e.changedTouches[0].identifier;
        btn.classList.add('pressed');
        onDown();
      }, { passive: false });
      const up = (e) => {
        if (activeTouchId === null) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === activeTouchId) {
            e.preventDefault();
            e.stopPropagation();
            activeTouchId = null;
            btn.classList.remove('pressed');
            onUp?.();
            break;
          }
        }
      };
      btn.addEventListener('touchend', up, { passive: false });
      btn.addEventListener('touchcancel', up, { passive: false });
    };

    // Fire button (hold to auto-fire + drag thumb to track targets while firing)
    let fireTouchId = null;
    let lastFireX = 0, lastFireY = 0;
    const fireBtn = this.el.querySelector('#touchFire');
    if (fireBtn) {
      fireBtn.addEventListener('touchstart', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (fireTouchId !== null) return;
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
            const dx = t.clientX - lastFireX;
            const dy = t.clientY - lastFireY;
            lastFireX = t.clientX;
            lastFireY = t.clientY;
            this._applyLookDelta(dx, dy);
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

    // Scope / ADS toggle (synced with player / weapon state)
    bindBtn('#touchAim', () => {
      this.adsActive = !this.adsActive;
      if (this.adsActive) {
        input._press('Mouse2');
        this.aimBtn?.classList.add('active');
      } else {
        input._release('Mouse2');
        this.aimBtn?.classList.remove('active');
      }
    });

    // Auto-sprint lock toggle
    bindBtn('#touchSprint', () => {
      this.autoSprint = !this.autoSprint;
      this._syncSprintVisual();
      if (this.stickTouchId === null) {
        this._setKey('KeyW', this.autoSprint);
        this._setKey('ShiftLeft', this.autoSprint);
        this.input.touchMove.x = 0;
        this.input.touchMove.y = this.autoSprint ? 1 : 0;
      }
    });

    // Jump / Vault / Parachute
    bindBtn('#touchJump', () => input._press('Space'), () => input._release('Space'));

    // Crouch / Slide
    bindBtn('#touchCrouch', () => input._press('KeyC'), () => input._release('KeyC'));

    // Reload
    bindBtn('#touchReload', () => input._press('KeyR'), () => input._release('KeyR'));

    // Weapon swap
    bindBtn('#touchSwap', () => {
      game.switchSlot(game.slot === 0 ? 1 : 0);
    });

    // Interact / Loot / Enter-Exit Vehicle
    bindBtn('#touchInteract', () => this._tap('KeyF'));

    // Field medkit
    bindBtn('#touchMedkit', () => this._tap('KeyH'));

    // Tactical map
    bindBtn('#touchMap', () => game.hud?.toggleTacticalMap?.());

    // Frag grenade (press cooks, release throws)
    bindBtn('#touchGrenade', () => input._press('KeyG'), () => input._release('KeyG'));

    // Pause menu
    bindBtn('#touchPause', () => {
      if (game.started && !game.menu?.isOpen) {
        game.paused = true;
        game.menu?.open(true);
      }
    });

    // Microphone toggle
    bindBtn('#touchMic', () => {
      game.multiplayer?.voice?.();
      setTimeout(() => {
        const on = !!game.multiplayer?.mic;
        this.el.querySelector('#touchMic')?.classList.toggle('active', on);
      }, 300);
    });
  }

  _syncSprintVisual() {
    this.sprintBtn?.classList.toggle('active', this.autoSprint);
    this.joyBase?.classList.toggle('auto-sprint', this.autoSprint);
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
    this.adsActive = false;
    this.autoSprint = false;
    this._sprintLockHoldMs = 0;
    this.joyBase?.classList.remove('active', 'sprint-cue', 'auto-sprint');
    this.aimBtn?.classList.remove('active');
    this.sprintBtn?.classList.remove('active');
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
    if (!shouldShow) return;

    const g = this.game;
    const p = g.player;
    const w = g.currentWeapon;

    // Reset ADS if player died or is mid-airdrop so Scope never stays stuck active on respawn
    if (this.adsActive && (!p?.alive || g.airdrop?.active)) {
      this.adsActive = false;
      this._setKey('Mouse2', false);
      this.aimBtn?.classList.remove('active');
    }

    // Live item count badges
    const meds = g.inventorySystem?.get?.('medkit') ?? 0;
    const frags = g.grenades ?? 0;
    if (this.medCountEl && this.medCountEl.textContent !== String(meds)) {
      this.medCountEl.textContent = String(meds);
      this.el.querySelector('#touchMedkit')?.classList.toggle('empty', meds <= 0);
    }
    if (this.fragCountEl && this.fragCountEl.textContent !== String(frags)) {
      this.fragCountEl.textContent = String(frags);
      this.el.querySelector('#touchGrenade')?.classList.toggle('empty', frags <= 0);
    }

    // Contextual highlights (Loot / Vehicle / Empty Mag / Airdrop Jump)
    const inVeh = !!g.vehicles?.activeVehicle;
    const nearVeh = !inVeh && (g.vehicles?.vehicles || []).some((v) => v.root?.visible && p?.position && p.position.distanceTo(v.position) < 4.5);
    const nearLoot = !!(g.mapLoot?._promptActive || g.lootDrops?._nearest);
    this.interactBtn?.classList.toggle('ctx-hot', nearLoot || nearVeh || inVeh);
    const interactLbl = this.interactBtn?.querySelector('.touch-lbl');
    if (interactLbl) {
      const wantLbl = inVeh ? 'EXIT' : nearVeh ? 'DRIVE' : 'LOOT';
      if (interactLbl.textContent !== wantLbl) interactLbl.textContent = wantLbl;
    }

    const needReload = !!(w && !w.stats?.meleeOnly && w.ammo === 0 && w.reserve > 0);
    this.reloadBtn?.classList.toggle('ctx-hot', needReload);

    const adPhase = g.airdrop?.active ? g.airdrop.phase : null;
    this.jumpBtn?.classList.toggle('ctx-hot', adPhase === 'aircraft' || adPhase === 'freefall');
  }
}
