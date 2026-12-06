// -------------------------------------------------------------------------------------------------
// Full-screen custom HUD editor.
//
// Opens over a realistic match backdrop with a live preview of the real HUD. Every editable element
// can be dragged, scaled, faded, hidden and reset. Positions are stored as anchor + normalised offset
// (see src/game/HudLayout.js) so the layout scales across resolutions.
//
// The editor always runs with the normal OS cursor: it exits pointer lock while open and restores the
// previous state on close.
// -------------------------------------------------------------------------------------------------

import {
  HUD_ELEMENTS, ELEMENT_BY_ID, HUD_PRESETS, resolveAnchor, createDefaultLayout,
  isFactoryPlacement, mobileElementPlacement,
} from '../game/HudLayout.js';
import { HUD_ALIGN, hudTransform } from '../game/HudLayoutApplier.js';
import { detectDevice } from '../core/Device.js';

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
// Escape text before it is interpolated into markup. Profile names and imported strings reach the DOM
// through this helper, so it must actually encode the dangerous characters.
const ESC_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC_MAP[c]);

const SAFE_MARGIN = 16;      // px kept clear at every viewport edge
const GRID = 8;              // snap grid in px
const SNAP_TOLERANCE = 6;    // px tolerance for snapping to other elements / viewport edges
const RESOLUTIONS = [
  { label: '1366 × 768', w: 1366, h: 768 },
  { label: '1920 × 1080', w: 1920, h: 1080 },
  { label: '2560 × 1440', w: 2560, h: 1440 },
  { label: '3440 × 1440 (ULTRAWIDE)', w: 3440, h: 1440 },
];

export class HudEditor {
  /**
   * @param {object} opts
   * @param {import('../game/Game.js').Game} opts.game
   * @param {import('../game/HudLayout.js').HudLayoutManager} opts.manager
   */
  constructor({ game, manager }) {
    this.game = game;
    this.manager = manager;
    this.open = false;
    this.selected = 'crosshair';
    this.previewResolution = null;   // null = use the live viewport
    this._drag = null;
    this._guides = [];
    this._suspendApply = false;

    this.root = h(`<div id="hudEditor" class="hud-editor" hidden>
      <div class="he-backdrop"></div>
      <header class="he-top">
        <div class="he-title"><b>HUD EDITOR</b><small>ATOMIC FRONTLINE · FIELD CONFIGURATION</small></div>
        <div class="he-top-actions">
          <button type="button" class="he-btn" data-he="undo" title="Undo (Ctrl+Z)">↶ UNDO</button>
          <button type="button" class="he-btn" data-he="redo" title="Redo (Ctrl+Y)">↷ REDO</button>
          <button type="button" class="he-btn he-danger" data-he="reset">RESET ALL</button>
          <button type="button" class="he-btn he-primary" data-he="close">DONE</button>
        </div>
      </header>
      <aside class="he-side">
        <div class="he-tabs">
          <button type="button" class="he-tab on" data-he-tab="elements">ELEMENTS</button>
          <button type="button" class="he-tab" data-he-tab="crosshair">CROSSHAIR</button>
          <button type="button" class="he-tab" data-he-tab="presets">PRESETS</button>
          <button type="button" class="he-tab" data-he-tab="share">SHARE</button>
        </div>
        <div class="he-panel" data-he-panel="elements"></div>
        <div class="he-panel" data-he-panel="crosshair" hidden></div>
        <div class="he-panel" data-he-panel="presets" hidden></div>
        <div class="he-panel" data-he-panel="share" hidden></div>
      </aside>
      <div class="he-stage">
        <div class="he-canvas-wrap">
          <div class="he-canvas" data-he-canvas>
            <div class="he-safe"></div>
            <div class="he-guides" data-he-guides></div>
            <div class="he-hud-preview" data-he-preview></div>
          </div>
        </div>
        <div class="he-status">
          <span data-he-info>Drag an element to move it · Arrow keys nudge 1px (Shift = 10px)</span>
          <div class="he-res">
            <label>PREVIEW</label>
            <select data-he-resolution>
              <option value="">LIVE VIEWPORT</option>
              ${RESOLUTIONS.map((r) => `<option value="${r.w}x${r.h}">${r.label}</option>`).join('')}
            </select>
          </div>
          <div class="he-global-scale">
            <label>GLOBAL HUD SCALE</label>
            <input type="range" data-he-scale min="0.6" max="1.4" step="0.05" value="1">
            <b data-he-scale-val>100%</b>
          </div>
        </div>
      </div>
    </div>`);
    document.body.appendChild(this.root);
    this.canvas = this.root.querySelector('[data-he-canvas]');
    this.preview = this.root.querySelector('[data-he-preview]');
    this.guidesEl = this.root.querySelector('[data-he-guides]');
    this.infoEl = this.root.querySelector('[data-he-info]');
    this.panels = {
      elements: this.root.querySelector('[data-he-panel="elements"]'),
      crosshair: this.root.querySelector('[data-he-panel="crosshair"]'),
      presets: this.root.querySelector('[data-he-panel="presets"]'),
      share: this.root.querySelector('[data-he-panel="share"]'),
    };

    this._bind();
    // Any committed change (from the UI, an import, a preset or the manager API) refreshes the preview.
    this.manager.onChange = () => { if (this.open) { this.applyPreview(); this.render(); } };
  }

  // ---------------------------------------------------------------------------- lifecycle

  /** Open the editor. The caller is responsible for releasing pointer lock first. */
  show() {
    this.open = true;
    this.root.hidden = false;
    this.root.classList.add('open');
    document.body.classList.add('hud-editor-open');
    this.render();
    this.applyPreview();
  }

  /** Close the editor and restore the game state. */
  hide() {
    this.open = false;
    this.root.hidden = true;
    this.root.classList.remove('open');
    document.body.classList.remove('hud-editor-open');
    this.manager.saveLocal();
    // Hand control back: the caller decides whether to resume the match or return to the lobby.
    this.onClose?.();
  }

  toggle() { this.open ? this.hide() : this.show(); }

  // ---------------------------------------------------------------------------- rendering

  render() {
    this.renderElementList();
    this.renderCrosshairPanel();
    this.renderPresetsPanel();
    this.renderSharePanel();
    const scaleInput = this.root.querySelector('[data-he-scale]');
    if (scaleInput) {
      scaleInput.value = String(this.manager.layout.scale);
      scaleInput.style.setProperty('--p', `${((scaleInput.value - scaleInput.min) / (scaleInput.max - scaleInput.min)) * 100}%`);
    }
    const scaleVal = this.root.querySelector('[data-he-scale-val]');
    if (scaleVal) scaleVal.textContent = `${Math.round(this.manager.layout.scale * 100)}%`;
    this.root.querySelector('[data-he="undo"]').disabled = !this.manager.canUndo();
    this.root.querySelector('[data-he="redo"]').disabled = !this.manager.canRedo();
  }

  renderElementList() {
    const groups = {};
    for (const def of HUD_ELEMENTS) (groups[def.group] ||= []).push(def);
    const layout = this.manager.layout;
    this.panels.elements.innerHTML = Object.entries(groups).map(([group, defs]) => `
      <div class="he-group"><h4>${esc(group.toUpperCase())}</h4>
        ${defs.map((d) => {
          const el = layout.elements[d.id] || d.default;
          const on = el.visible !== false;
          return `<div class="he-item ${this.selected === d.id ? 'sel' : ''}" data-he-select="${d.id}">
            <button type="button" class="he-eye ${on ? 'on' : ''}" data-he-toggle="${d.id}" title="Show / hide">${on ? '👁' : '🚫'}</button>
            <span class="he-item-label">${esc(d.label)}</span>
            <span class="he-item-val">${Math.round((el.scale ?? 1) * 100)}%</span>
          </div>`;
        }).join('')}
      </div>`).join('') + `<div class="he-hint">Select an element in the preview to edit its position, scale, opacity and visibility.</div>`;

    const el = layout.elements[this.selected];
    const def = ELEMENT_BY_ID[this.selected];
    if (!el || !def) return;
    this.panels.elements.insertAdjacentHTML('beforeend', `
      <div class="he-group he-props">
        <h4>${esc(def.label.toUpperCase())}</h4>
        <label>POSITION</label>
        <div class="he-anchor-row">${['top-left', 'top-center', 'top-right', 'middle-left', 'center', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right']
          .map((a) => `<button type="button" class="he-anchor ${el.anchor === a ? 'on' : ''}" data-he-anchor="${a}" title="${a}"></button>`).join('')}</div>
        <label>SCALE <b data-he-prop="scale-val">${Math.round(el.scale * 100)}%</b></label>
        <input type="range" data-he-prop="scale" min="0.4" max="2.5" step="0.01" value="${el.scale}">
        <label>OPACITY <b data-he-prop="opacity-val">${Math.round(el.opacity * 100)}%</b></label>
        <input type="range" data-he-prop="opacity" min="0" max="1" step="0.01" value="${el.opacity}">
        <label>HORIZONTAL OFFSET <b data-he-prop="x-val">${(el.x * 100).toFixed(1)}%</b></label>
        <input type="range" data-he-prop="x" min="-0.35" max="0.35" step="0.001" value="${el.x}">
        <label>VERTICAL OFFSET <b data-he-prop="y-val">${(el.y * 100).toFixed(1)}%</b></label>
        <input type="range" data-he-prop="y" min="-0.35" max="0.35" step="0.001" value="${el.y}">
        <div class="he-prop-actions">
          <button type="button" class="he-btn" data-he-reset-element>RESET THIS</button>
          <button type="button" class="he-btn he-danger" data-he-hide-element>HIDE</button>
        </div>
      </div>`);
  }

  renderCrosshairPanel() {
    const c = this.manager.layout.crosshair;
    const styles = [['cross', 'CROSS'], ['dot', 'DOT'], ['circle', 'CIRCLE'], ['tshape', 'T-SHAPE']];
    this.panels.crosshair.innerHTML = `
      <div class="he-group">
        <h4>RETICLE STYLE</h4>
        <div class="he-style-row">${styles.map(([v, t]) => `<button type="button" class="he-style ${c.style === v ? 'on' : ''}" data-he-x="style" data-v="${v}"><span class="he-style-prev he-style-${v}"></span>${t}</button>`).join('')}</div>
        <label>COLOR</label><div class="he-color-row">${['#ffffff', '#7dff6a', '#3fe0ff', '#ffd23f', '#ff4df0', '#ff4d4d'].map((col) => `<button type="button" class="he-color ${c.color === col ? 'on' : ''}" data-he-x="color" data-v="${col}" style="--c:${col}"></button>`).join('')}</div>
        <label>THICKNESS <b data-he-xv="thickness">${c.thickness}px</b></label>
        <input type="range" data-he-x="thickness" min="1" max="8" step="1" value="${c.thickness}">
        <label>LENGTH <b data-he-xv="length">${c.length}px</b></label>
        <input type="range" data-he-x="length" min="2" max="30" step="1" value="${c.length}">
        <label>GAP <b data-he-xv="gap">${c.gap}px</b></label>
        <input type="range" data-he-x="gap" min="0" max="30" step="1" value="${c.gap}">
        <label>OPACITY <b data-he-xv="opacity">${Math.round(c.opacity * 100)}%</b></label>
        <input type="range" data-he-x="opacity" min="0" max="1" step="0.01" value="${c.opacity}">
        <div class="he-checks">
          <label class="he-check"><input type="checkbox" data-he-x="outline" ${c.outline ? 'checked' : ''}> OUTLINE</label>
          <label class="he-check"><input type="checkbox" data-he-x="centerDot" ${c.centerDot ? 'checked' : ''}> CENTER DOT</label>
          <label class="he-check"><input type="checkbox" data-he-x="dynamicSpread" ${c.dynamicSpread ? 'checked' : ''}> DYNAMIC SPREAD</label>
        </div>
      </div>
      <div class="he-group">
        <h4>ADS / SCOPE RETICLE</h4>
        <label>ADS STYLE</label>
        <div class="he-style-row">${styles.map(([v, t]) => `<button type="button" class="he-style ${c.adsStyle === v ? 'on' : ''}" data-he-x="adsStyle" data-v="${v}"><span class="he-style-prev he-style-${v}"></span>${t}</button>`).join('')}</div>
        <label>ADS COLOR</label><div class="he-color-row">${['#ffd23f', '#ffffff', '#00ff88', '#3fe0ff'].map((col) => `<button type="button" class="he-color ${c.adsColor === col ? 'on' : ''}" data-he-x="adsColor" data-v="${col}" style="--c:${col}"></button>`).join('')}</div>
        <label>SCOPE STYLE</label>
        <div class="he-style-row">${styles.map(([v, t]) => `<button type="button" class="he-style ${c.scopeStyle === v ? 'on' : ''}" data-he-x="scopeStyle" data-v="${v}"><span class="he-style-prev he-style-${v}"></span>${t}</button>`).join('')}</div>
        <label>SCOPE COLOR</label><div class="he-color-row">${['#00ff88', '#ffffff', '#ffd23f'].map((col) => `<button type="button" class="he-color ${c.scopeColor === col ? 'on' : ''}" data-he-x="scopeColor" data-v="${col}" style="--c:${col}"></button>`).join('')}</div>
      </div>
      <div class="he-group">
        <h4>HIT MARKER</h4>
        <label>STYLE</label>
        <div class="he-style-row">${[['classic', 'CLASSIC'], ['dot', 'DOT'], ['x', 'X']].map(([v, t]) => `<button type="button" class="he-style ${c.hitMarkerStyle === v ? 'on' : ''}" data-he-x="hitMarkerStyle" data-v="${v}">${t}</button>`).join('')}</div>
        <label>COLOR</label><div class="he-color-row">${['#ffffff', '#ffc83d', '#ff4d4d', '#7dff6a'].map((col) => `<button type="button" class="he-color ${c.hitMarkerColor === col ? 'on' : ''}" data-he-x="hitMarkerColor" data-v="${col}" style="--c:${col}"></button>`).join('')}</div>
      </div>
      <div class="he-group">
        <h4>MINIMAP</h4>
        <label>SHAPE</label>
        <div class="he-style-row">${[['circle', 'CIRCLE'], ['square', 'SQUARE']].map(([v, t]) => `<button type="button" class="he-style ${this.manager.layout.minimap.shape === v ? 'on' : ''}" data-he-mm="shape" data-v="${v}">${t}</button>`).join('')}</div>
        <label>ZOOM <b data-he-mmv="zoom">${this.manager.layout.minimap.zoom.toFixed(2)}×</b></label>
        <input type="range" data-he-mm="zoom" min="0.6" max="1.6" step="0.05" value="${this.manager.layout.minimap.zoom}">
      </div>`;
  }

  renderPresetsPanel() {
    const profiles = this.manager.layout.profiles || {};
    this.panels.presets.innerHTML = `
      <div class="he-group">
        <h4>BUILT-IN PRESETS</h4>
        ${HUD_PRESETS.map((p) => `<button type="button" class="he-preset" data-he-preset="${esc(p.name)}">${esc(p.name.toUpperCase())}</button>`).join('')}
      </div>
      <div class="he-group">
        <h4>SAVED PROFILES (${Object.keys(profiles).length}/12)</h4>
        <div class="he-save-row">
          <input type="text" data-he-profile-name placeholder="Profile name" maxlength="32">
          <button type="button" class="he-btn" data-he-save-profile>SAVE</button>
        </div>
        <div class="he-profile-list">${Object.keys(profiles).length
          ? Object.keys(profiles).map((name) => `<div class="he-profile"><span>${esc(name)}</span>
              <button type="button" class="he-btn" data-he-apply-profile="${esc(name)}">LOAD</button>
              <button type="button" class="he-btn he-danger" data-he-delete-profile="${esc(name)}">✕</button></div>`).join('')
          : '<div class="he-empty">No saved profiles yet.</div>'}</div>
      </div>`;
  }

  renderSharePanel() {
    const code = this.manager.exportLayout();
    this.panels.share.innerHTML = `
      <div class="he-group">
        <h4>EXPORT</h4>
        <p class="he-note">Copy this code to share your layout. Importing validates the data; malformed or hostile payloads are rejected and the current layout is kept.</p>
        <textarea data-he-export readonly rows="5">${esc(code)}</textarea>
        <div class="he-btn-row">
          <button type="button" class="he-btn" data-he-copy>COPY CODE</button>
          <button type="button" class="he-btn" data-he-download>DOWNLOAD JSON</button>
        </div>
      </div>
      <div class="he-group">
        <h4>IMPORT</h4>
        <textarea data-he-import rows="5" placeholder="Paste a share code or JSON layout here"></textarea>
        <div class="he-btn-row">
          <button type="button" class="he-btn he-primary" data-he-do-import>IMPORT</button>
        </div>
        <div class="he-import-status" data-he-import-status></div>
      </div>`;
  }

  // ---------------------------------------------------------------------------- preview

  /**
   * Rebuild the live preview. A lightweight clone of the HUD markup is rendered inside the editor so the
   * player sees exactly what the layout looks like in a match.
   */
  applyPreview() {
    if (!this.open) return;
    const layout = this.manager.layout;
    const rect = this.canvas.getBoundingClientRect();
    const vw = rect.width || window.innerWidth;
    const vh = rect.height || window.innerHeight;

    this.preview.innerHTML = '';
    this.preview.style.width = `${vw}px`;
    this.preview.style.height = `${vh}px`;
    this.preview.style.setProperty('--he-scale', String(layout.scale));

    const mobile = detectDevice().mobile;
    for (const def of HUD_ELEMENTS) {
      const el = layout.elements[def.id] || def.default;
      const node = h(`<div class="he-el he-el-${def.id} ${el.visible === false ? 'hidden-el' : ''}" data-he-el="${def.id}"></div>`);
      node.innerHTML = this.previewMarkup(def.id);
      // Touch devices place factory-default elements in the free strips (see mobileElementPlacement),
      // so the preview must do the same or the editor lies about where the HUD is.
      const factory = mobile && isFactoryPlacement(def.id, el) ? mobileElementPlacement(def.id, vw, vh) : null;
      const anchor = factory?.anchor || el.anchor;
      const nx = factory ? factory.x : el.x;
      const ny = factory ? factory.y : el.y;
      const { x, y } = resolveAnchor(anchor, nx, ny, vw, vh);
      // Mirror the runtime geometry exactly (see HudLayoutApplier) so the preview matches the game.
      const align = HUD_ALIGN[def.id] || 'corner';
      const scale = (Number(el.scale) || 1) * (Number(layout.scale) || 1);
      const { transform, origin } = hudTransform(anchor, align, scale);
      node.style.left = `${x}px`;
      node.style.top = `${y}px`;
      node.style.transform = transform;
      node.style.transformOrigin = origin;
      node.style.opacity = String(el.opacity ?? 1);
      node.style.setProperty('--el-scale', String(el.scale ?? 1));
      node.style.zIndex = String(10 + HUD_ELEMENTS.findIndex((d) => d.id === def.id));
      if (this.selected === def.id) node.classList.add('selected');
      this.preview.appendChild(node);
    }
    this.applyCrosshairPreview();
  }

  /** Static markup that mirrors the real HUD for a given element. */
  previewMarkup(id) {
    switch (id) {
      case 'crosshair': return '<div class="he-cross"></div>';
      case 'hitmarker': return '<div class="he-hit"><i></i><i></i><i></i><i></i></div>';
      case 'health': return '<div class="he-health"><b>200</b><div class="he-bar"><i style="width:100%"></i></div><div class="he-stam"><i style="width:78%"></i></div></div>';
      case 'ammo': return '<div class="he-ammo"><span class="name">M4A1</span><b>30</b><small>/120</small></div>';
      case 'quickSlots': return '<div class="he-qs"><span>🩹+ <b>1</b></span><span>🩹 <b>3</b></span><span>🛡️ <b>1</b></span><span>🗺️ MAP</span></div>';
      case 'minimap': return '<div class="he-minimap"><span class="n">N</span><i class="you"></i></div>';
      case 'compass': return '<div class="he-compass"><span>270</span><b>W</b><span>300</span><b>330</b></div>';
      case 'score': return '<div class="he-score"><span class="a">FRIENDLY <b>12</b></span><span class="mid">08:42</span><span class="b"><b>9</b> ENEMY</span></div>';
      case 'killfeed': return '<div class="he-feed"><div><b class="ally">YOU</b> M4A1 <b class="enemy">BOT_7</b></div><div><b class="ally">RAVEN</b> AWM <b class="enemy">VULTURE</b></div></div>';
      case 'tally': return '<div class="he-tally"><b>+100</b><span>ENEMY KILLED</span></div>';
      case 'brStatus': return '<div class="he-brstatus"><span>SURVIVORS <b>14</b></span><span>WAVE <b>03</b></span><span>SAFE ZONE <b>0:45</b></span></div>';
      case 'damage': return '<div class="he-damage"><svg viewBox="-160 -160 320 320" width="220" height="220"><path d="M -64 -128 A 143 143 0 0 1 64 -128 L 52 -104 A 116 116 0 0 0 -52 -104 Z" fill="rgba(255,59,48,.7)"/></svg></div>';
      case 'prompt': return '<div class="he-prompt">HOLD <kbd>F</kbd> TO PICK UP M4A1</div>';
      case 'medals': return '<div class="he-medals"><div>✦<span>HEADSHOT</span></div></div>';
      case 'voiceComms': return '<div class="he-voice">🎙️ VOICE COMMS</div>';
      case 'fps': return '<div class="he-fps">144 FPS · 6.9 ms · 100% res · 212 draws</div>';
      case 'stormAlert': return '<div class="he-storm">⚠️ OUTSIDE SAFE ZONE · RETURN IMMEDIATELY <b>35M</b></div>';
      case 'healingBar': return '<div class="he-heal"><span>USING FIELD MEDKIT</span><div><i style="width:45%"></i></div></div>';
      default: return '';
    }
  }

  /** Render the crosshair using the studio settings. */
  applyCrosshairPreview() {
    const c = this.manager.layout.crosshair;
    const node = this.preview.querySelector('.he-cross');
    if (!node) return;
    node.style.setProperty('--ch-color', c.color);
    node.style.setProperty('--ch-thickness', `${c.thickness}px`);
    node.style.setProperty('--ch-length', `${c.length}px`);
    node.style.setProperty('--ch-gap', `${c.gap}px`);
    node.style.setProperty('--ch-opacity', String(c.opacity));
    node.dataset.style = c.style;
    node.dataset.outline = c.outline ? '1' : '0';
    node.dataset.dot = c.centerDot ? '1' : '0';
  }

  // ---------------------------------------------------------------------------- interaction

  _bind() {
    // Top bar.
    this.root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-he]');
      if (!btn) return;
      const act = btn.dataset.he;
      if (act === 'undo') { this.manager.undo(); this.render(); this.applyPreview(); }
      else if (act === 'redo') { this.manager.redo(); this.render(); this.applyPreview(); }
      else if (act === 'reset') { this.manager.resetAll(); this.render(); this.applyPreview(); }
      else if (act === 'close') this.hide();
    });

    // Tabs.
    this.root.querySelectorAll('[data-he-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        this.root.querySelectorAll('[data-he-tab]').forEach((t) => t.classList.toggle('on', t === tab));
        for (const [name, panel] of Object.entries(this.panels)) panel.hidden = name !== tab.dataset.heTab;
      });
    });

    // Element list selection + visibility toggles.
    this.panels.elements.addEventListener('click', (e) => {
      const toggle = e.target.closest('[data-he-toggle]');
      if (toggle) {
        const id = toggle.dataset.heToggle;
        const cur = this.manager.layout.elements[id];
        this.manager.updateElement(id, { visible: !(cur?.visible !== false) });
        this.render(); this.applyPreview();
        return;
      }
      const reset = e.target.closest('[data-he-reset-element]');
      if (reset) { this.manager.resetElement(this.selected); this.render(); this.applyPreview(); return; }
      const hide = e.target.closest('[data-he-hide-element]');
      if (hide) { this.manager.updateElement(this.selected, { visible: false }); this.render(); this.applyPreview(); return; }
      const anchor = e.target.closest('[data-he-anchor]');
      if (anchor) { this.manager.updateElement(this.selected, { anchor: anchor.dataset.heAnchor }); this.render(); this.applyPreview(); return; }
      const item = e.target.closest('[data-he-select]');
      if (item) { this.selected = item.dataset.heSelect; this.render(); this.applyPreview(); }
    });

    // Property sliders.
    this.panels.elements.addEventListener('input', (e) => {
      const input = e.target.closest('[data-he-prop]');
      if (!input) return;
      const key = input.dataset.heProp;
      const value = parseFloat(input.value);
      if (!Number.isFinite(value)) return;
      const patch = { [key]: value };
      // Live-dragging a slider creates a single undo entry; the manager coalesces by flagging history off
      // after the first change of a gesture.
      if (!this._propGesture) { this.manager.pushHistory(); this._propGesture = true; }
      this.manager.updateElement(this.selected, patch, { history: false });
      const label = this.panels.elements.querySelector(`[data-he-prop="${key}-val"]`);
      if (label) {
        label.textContent = key === 'scale' || key === 'opacity' ? `${Math.round(value * 100)}%`
          : key === 'x' || key === 'y' ? `${(value * 100).toFixed(1)}%` : value;
      }
      this.applyPreview();
    });
    this.panels.elements.addEventListener('change', () => { this._propGesture = false; });

    // Crosshair studio.
    this.panels.crosshair.addEventListener('input', (e) => {
      const input = e.target.closest('[data-he-x]');
      if (!input) return;
      const key = input.dataset.heX;
      let value = input.type === 'checkbox' ? input.checked : input.type === 'range' ? parseFloat(input.value) : input.dataset.v;
      if (!this._xGesture) { this.manager.pushHistory(); this._xGesture = true; }
      this.manager.updateCrosshair({ [key]: value }, { history: false });
      const label = this.panels.crosshair.querySelector(`[data-he-xv="${key}"]`);
      if (label) {
        label.textContent = key === 'thickness' || key === 'length' || key === 'gap' ? `${value}px`
          : key === 'opacity' ? `${Math.round(value * 100)}%` : value;
      }
      this.applyCrosshairPreview();
    });
    this.panels.crosshair.addEventListener('change', (e) => {
      const input = e.target.closest('[data-he-x]');
      if (input && input.type === 'checkbox') {
        this.manager.updateCrosshair({ [input.dataset.heX]: input.checked });
      }
      this._xGesture = false;
      this.renderCrosshairPanel();
      this.applyCrosshairPreview();
    });
    this.panels.crosshair.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-he-x]');
      if (!btn || btn.tagName === 'INPUT') return;
      this.manager.updateCrosshair({ [btn.dataset.heX]: btn.dataset.v });
      this.renderCrosshairPanel();
      this.applyCrosshairPreview();
      const mm = e.target.closest('[data-he-mm]');
      if (mm) {
        this.manager.updateMinimap({ [mm.dataset.heMm]: mm.dataset.v });
        this.renderCrosshairPanel();
      }
    });
    this.panels.crosshair.addEventListener('input', (e) => {
      const input = e.target.closest('[data-he-mm]');
      if (!input) return;
      const value = input.type === 'range' ? parseFloat(input.value) : input.dataset.v;
      this.manager.updateMinimap({ [input.dataset.heMm]: value });
      const label = this.panels.crosshair.querySelector(`[data-he-mmv="${input.dataset.heMm}"]`);
      if (label) label.textContent = `${value.toFixed(2)}×`;
    });

    // Presets / profiles.
    this.panels.presets.addEventListener('click', (e) => {
      const preset = e.target.closest('[data-he-preset]');
      if (preset) { this.manager.applyPreset(preset.dataset.hePreset); this.render(); this.applyPreview(); return; }
      const apply = e.target.closest('[data-he-apply-profile]');
      if (apply) { this.manager.applyProfile(apply.dataset.heApplyProfile); this.render(); this.applyPreview(); return; }
      const del = e.target.closest('[data-he-delete-profile]');
      if (del) { this.manager.deleteProfile(del.dataset.heDeleteProfile); this.render(); this.applyPreview(); return; }
      if (e.target.closest('[data-he-save-profile]')) {
        const input = this.panels.presets.querySelector('[data-he-profile-name]');
        if (!input?.value.trim()) { this._flashStatus('NAME YOUR PROFILE FIRST'); return; }
        this.manager.saveProfile(input.value.trim());
        this.render(); this.applyPreview();
        return;
      }
    });

    // Share / import.
    this.panels.share.addEventListener('click', async (e) => {
      if (e.target.closest('[data-he-copy]')) {
        const code = this.manager.exportLayout();
        try { await navigator.clipboard.writeText(code); this._flashStatus('CODE COPIED'); }
        catch { this._flashStatus('COPY FAILED — SELECT THE TEXT MANUALLY'); }
        return;
      }
      if (e.target.closest('[data-he-download]')) {
        this._downloadJson();
        return;
      }
      if (e.target.closest('[data-he-do-import]')) {
        const input = this.panels.share.querySelector('[data-he-import]');
        const result = this.manager.importLayout(input?.value || '');
        if (!result.ok) { this._flashStatus(`IMPORT REJECTED — ${result.error}`); return; }
        this._flashStatus('LAYOUT IMPORTED');
        this.render(); this.applyPreview();
      }
    });

    // Global scale.
    const scaleInput = this.root.querySelector('[data-he-scale]');
    scaleInput.addEventListener('input', () => {
      const value = parseFloat(scaleInput.value);
      scaleInput.style.setProperty('--p', `${((value - scaleInput.min) / (scaleInput.max - scaleInput.min)) * 100}%`);
      this.root.querySelector('[data-he-scale-val]').textContent = `${Math.round(value * 100)}%`;
      if (!this._scaleGesture) { this.manager.pushHistory(); this._scaleGesture = true; }
      this.manager.setGlobalScale(value, { history: false });
      this.applyPreview();
    });
    scaleInput.addEventListener('change', () => { this._scaleGesture = false; });

    // Resolution preview.
    this.root.querySelector('[data-he-resolution]').addEventListener('change', (e) => {
      const value = e.target.value;
      this.previewResolution = value ? (() => { const [w, hh] = value.split('x').map(Number); return { w, h: hh }; })() : null;
      this._applyPreviewSize();
      this.applyPreview();
    });

    // Dragging elements in the preview.
    this.preview.addEventListener('pointerdown', (e) => {
      const node = e.target.closest('[data-he-el]');
      if (!node) return;
      e.preventDefault();
      e.stopPropagation();
      this.selected = node.dataset.heEl;
      this.render();
      const rect = this.canvas.getBoundingClientRect();
      const el = this.manager.layout.elements[this.selected] || ELEMENT_BY_ID[this.selected].default;
      const anchorPoint = resolveAnchor(el.anchor, el.x, el.y, rect.width, rect.height);
      this._drag = {
        id: this.selected,
        startX: e.clientX,
        startY: e.clientY,
        originX: el.x,
        originY: el.y,
        anchor: el.anchor,
        rect,
        anchorPoint,
        moved: false,
      };
      this.manager.pushHistory();
      node.classList.add('dragging');
      node.setPointerCapture?.(e.pointerId);
    });

    this.preview.addEventListener('pointermove', (e) => {
      if (!this._drag) return;
      const d = this._drag;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) d.moved = true;

      // Convert the pixel delta into a normalised delta relative to the anchor's own axis.
      const horizontal = d.anchor.includes('left') ? 0 : d.anchor.includes('right') ? 1 : 0.5;
      const vertical = d.anchor.includes('top') ? 0 : d.anchor.includes('bottom') ? 1 : 0.5;
      let nx = d.originX + (horizontal === 0.5 ? dx / d.rect.width : dx / d.rect.width);
      let ny = d.originY + dy / d.rect.height;

      // Snap to the grid and to other elements' centres / edges.
      const snapped = this._snap(nx, ny, d);
      nx = snapped.x; ny = snapped.y;

      // Keep the element inside the safe area.
      nx = Math.max(-0.45, Math.min(0.45, nx));
      ny = Math.max(-0.45, Math.min(0.45, ny));

      this.manager.updateElement(d.id, { x: nx, y: ny }, { history: false });
      this.applyPreview();
    });

    const endDrag = (e) => {
      if (!this._drag) return;
      const d = this._drag;
      this._drag = null;
      this.preview.querySelectorAll('.dragging').forEach((n) => n.classList.remove('dragging'));
      this._clearGuides();
      if (!d.moved) {
        // A click without movement should not leave a useless undo entry.
        this.manager._undo.pop();
      }
      this.render();
      this.applyPreview();
    };
    this.preview.addEventListener('pointerup', endDrag);
    this.preview.addEventListener('pointercancel', endDrag);

    // Keyboard: nudge, undo/redo.
    this.root.addEventListener('keydown', (e) => {
      const inField = e.target.matches('input, textarea, select');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault(); this.manager.undo(); this.render(); this.applyPreview(); return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault(); this.manager.redo(); this.render(); this.applyPreview(); return;
      }
      if (inField) return;
      const step = e.shiftKey ? 10 : 1;
      const el = this.manager.layout.elements[this.selected];
      if (!el) return;
      let dx = 0, dy = 0;
      if (e.key === 'ArrowLeft') dx = -step;
      else if (e.key === 'ArrowRight') dx = step;
      else if (e.key === 'ArrowUp') dy = -step;
      else if (e.key === 'ArrowDown') dy = step;
      else return;
      e.preventDefault();
      this.manager.updateElement(this.selected, {
        x: Math.max(-0.45, Math.min(0.45, el.x + dx / this.canvas.clientWidth)),
        y: Math.max(-0.45, Math.min(0.45, el.y + dy / this.canvas.clientHeight)),
      });
      this.render(); this.applyPreview();
    });
    this.root.tabIndex = -1;
  }

  /**
   * Snap the dragged position to the grid and to nearby elements' alignment lines.
   * @returns {{x:number, y:number}} snapped normalised coordinates
   */
  _snap(nx, ny, drag) {
    const rect = drag.rect;
    const px = drag.anchorPoint.x + (nx - drag.originX) * rect.width;
    const py = drag.anchorPoint.y + (ny - drag.originY) * rect.height;

    // Grid snap (in pixels, converted back to normalised).
    let gx = Math.round(px / GRID) * GRID;
    let gy = Math.round(py / GRID) * GRID;

    const guides = [];
    let bestX = null, bestY = null;
    const node = this.preview.querySelector(`[data-he-el="${drag.id}"]`);
    const w = node?.offsetWidth || 0;
    const hgt = node?.offsetHeight || 0;

    for (const other of HUD_ELEMENTS) {
      if (other.id === drag.id) continue;
      const el = this.manager.layout.elements[other.id];
      if (!el || el.visible === false) continue;
      const p = resolveAnchor(el.anchor, el.x, el.y, rect.width, rect.height);
      // Edge and centre alignment candidates.
      const xs = [p.x, p.x - 60, p.x + 60];
      const ys = [p.y, p.y - 40, p.y + 40];
      for (const cx of xs) {
        const d = Math.abs(gx - cx);
        if (d < SNAP_TOLERANCE && (!bestX || d < bestX.d)) bestX = { d, value: cx, kind: 'x' };
      }
      for (const cy of ys) {
        const d = Math.abs(gy - cy);
        if (d < SNAP_TOLERANCE && (!bestY || d < bestY.d)) bestY = { d, value: cy, kind: 'y' };
      }
    }
    if (bestX) { gx = bestX.value; guides.push({ axis: 'x', pos: bestX.value }); }
    if (bestY) { gy = bestY.value; guides.push({ axis: 'y', pos: bestY.value }); }
    this._showGuides(guides, rect);

    return {
      x: drag.originX + (gx - drag.anchorPoint.x) / rect.width,
      y: drag.originY + (gy - drag.anchorPoint.y) / rect.height,
    };
  }

  _showGuides(guides, rect) {
    this.guidesEl.innerHTML = guides.map((g) => g.axis === 'x'
      ? `<i class="he-guide v" style="left:${g.pos}px"></i>`
      : `<i class="he-guide h" style="top:${g.pos}px"></i>`).join('');
  }

  _clearGuides() { this.guidesEl.innerHTML = ''; }

  /** Apply the chosen preview resolution to the canvas element. */
  _applyPreviewSize() {
    const res = this.previewResolution;
    const wrap = this.root.querySelector('.he-canvas-wrap');
    if (!res) {
      this.canvas.style.width = '';
      this.canvas.style.height = '';
      wrap?.classList.remove('fixed-res');
      return;
    }
    const maxW = wrap.clientWidth - 32;
    const maxH = wrap.clientHeight - 32;
    const factor = Math.min(1, maxW / res.w, maxH / res.h);
    this.canvas.style.width = `${Math.round(res.w * factor)}px`;
    this.canvas.style.height = `${Math.round(res.h * factor)}px`;
    wrap?.classList.add('fixed-res');
  }

  _flashStatus(message) {
    const status = this.panels.share.querySelector('[data-he-import-status]');
    if (status) { status.textContent = message; status.className = 'he-import-status'; return; }
    if (this.infoEl) this.infoEl.textContent = message;
  }

  _downloadJson() {
    const json = this.manager.exportLayout({ json: true });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'atomic-frontline-hud.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}
