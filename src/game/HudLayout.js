// -------------------------------------------------------------------------------------------------
// HUD layout model.
//
// Every HUD element is stored as an *anchor* (a screen corner/edge) plus a *normalised offset* from
// that anchor, expressed as a fraction of the viewport. That keeps a layout stable across 1366x768,
// 1920x1080, 2560x1440 and ultrawide without re-authoring the numbers.
//
// The module owns:
//   * the schema + validation (never trust imported data),
//   * the built-in presets,
//   * undo/redo history,
//   * localStorage persistence and optional Firestore sync.
// -------------------------------------------------------------------------------------------------

export const HUD_LAYOUT_VERSION = 3;
export const HUD_STORAGE_KEY = 'atomicfrontline.hudLayout';

/** Anchors a HUD element can be attached to. */
export const ANCHORS = ['top-left', 'top-center', 'top-right', 'middle-left', 'center', 'middle-right', 'bottom-left', 'bottom-center', 'bottom-right'];

/**
 * The editable HUD elements. `id` matches the DOM id used by HUD.js, `default` describes the factory
 * placement and `group` drives the editor's sidebar grouping.
 */
export const HUD_ELEMENTS = [
  { id: 'crosshair', label: 'Crosshair', group: 'Combat', default: { anchor: 'center', x: 0, y: 0, scale: 1, opacity: 1, visible: true } },
  { id: 'hitmarker', label: 'Hit Markers', group: 'Combat', default: { anchor: 'center', x: 0, y: 0, scale: 1, opacity: 1, visible: true } },
  { id: 'health', label: 'Health / Stamina', group: 'Vitals', default: { anchor: 'bottom-left', x: 0.0278, y: 0.046, scale: 1, opacity: 1, visible: true } },
  { id: 'ammo', label: 'Ammo Counter', group: 'Weapons', default: { anchor: 'bottom-right', x: -0.0278, y: 0.044, scale: 1, opacity: 1, visible: true } },
  { id: 'quickSlots', label: 'Weapon / Item Slots', group: 'Weapons', default: { anchor: 'bottom-left', x: 0.014, y: 0.137, scale: 1, opacity: 1, visible: true } },
  { id: 'minimap', label: 'Minimap', group: 'Navigation', default: { anchor: 'top-left', x: 0.022, y: 0.039, scale: 1, opacity: 1, visible: true } },
  { id: 'compass', label: 'Compass', group: 'Navigation', default: { anchor: 'top-center', x: 0, y: 0.018, scale: 1, opacity: 1, visible: true } },
  { id: 'score', label: 'Score / Timer', group: 'Status', default: { anchor: 'top-center', x: 0, y: 0.072, scale: 1, opacity: 1, visible: true } },
  { id: 'killfeed', label: 'Kill Feed', group: 'Status', default: { anchor: 'top-right', x: -0.022, y: 0.039, scale: 1, opacity: 1, visible: true } },
  { id: 'tally', label: 'Score Tally', group: 'Status', default: { anchor: 'center', x: 0.042, y: 0.047, scale: 1, opacity: 1, visible: true } },
  { id: 'brStatus', label: 'Survivors / Zone Timer', group: 'Status', default: { anchor: 'top-right', x: -0.022, y: 0.19, scale: 1, opacity: 1, visible: true } },
  { id: 'damage', label: 'Damage Direction', group: 'Combat', default: { anchor: 'center', x: 0, y: 0, scale: 1, opacity: 1, visible: true } },
  { id: 'prompt', label: 'Loot / Context Prompt', group: 'Feedback', default: { anchor: 'center', x: 0, y: 0.19, scale: 1, opacity: 1, visible: true } },
  { id: 'medals', label: 'Medals', group: 'Feedback', default: { anchor: 'center', x: 0, y: 0.21, scale: 1, opacity: 1, visible: true } },
  { id: 'voiceComms', label: 'Mic / Voice Icon', group: 'Feedback', default: { anchor: 'bottom-left', x: 0.014, y: -0.115, scale: 1, opacity: 1, visible: true } },
  { id: 'fps', label: 'FPS / Ping Counter', group: 'Feedback', default: { anchor: 'top-right', x: -0.022, y: 0.245, scale: 1, opacity: 1, visible: true } },
  { id: 'stormAlert', label: 'Storm Warning', group: 'Status', default: { anchor: 'top-center', x: 0, y: 0.13, scale: 1, opacity: 1, visible: true } },
  { id: 'healingBar', label: 'Healing Channel Bar', group: 'Vitals', default: { anchor: 'bottom-center', x: 0, y: -0.11, scale: 1, opacity: 1, visible: true } },
];

export const ELEMENT_BY_ID = Object.fromEntries(HUD_ELEMENTS.map((e) => [e.id, e]));

/** Crosshair studio defaults. */
export const DEFAULT_CROSSHAIR = {
  style: 'cross',            // cross | dot | circle | tshape
  color: '#ffffff',
  thickness: 2,
  length: 9,
  gap: 6,
  outline: true,
  centerDot: false,
  opacity: 1,
  dynamicSpread: true,
  adsColor: '#ffd23f',
  adsStyle: 'dot',
  scopeColor: '#00ff88',
  scopeStyle: 'cross',
  hitMarkerColor: '#ffffff',
  hitMarkerStyle: 'classic', // classic | dot | x
};

// -------------------------------------------------------------------------------------------------
// Validation
// -------------------------------------------------------------------------------------------------

const num = (v, lo, hi, fallback) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
};

const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);
const str = (v, maxLen, fallback = '') => (typeof v === 'string' ? v.slice(0, maxLen) : fallback);

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Validate + sanitise an arbitrary object into a legal layout. Returns null when the data is not a
 * layout at all, so the caller can fall back to Default.
 */
export function sanitizeLayout(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const version = num(raw.version, 1, HUD_LAYOUT_VERSION, 1);
  const src = raw.elements && typeof raw.elements === 'object' && !Array.isArray(raw.elements) ? raw.elements : null;
  if (!src) return null;

  const elements = {};
  for (const def of HUD_ELEMENTS) {
    const e = src[def.id];
    const base = def.default;
    if (!e || typeof e !== 'object') { elements[def.id] = { ...base }; continue; }
    elements[def.id] = {
      anchor: ANCHORS.includes(e.anchor) ? e.anchor : base.anchor,
      // Normalised offsets are clamped generously so a bad import can never push an element off-screen
      // by more than half a viewport; the applier clamps again at runtime.
      x: num(e.x, -0.5, 0.5, base.x),
      y: num(e.y, -0.5, 0.5, base.y),
      scale: num(e.scale, 0.3, 3, base.scale),
      opacity: num(e.opacity, 0, 1, base.opacity),
      visible: bool(e.visible, base.visible),
    };
  }

  const crosshair = sanitizeCrosshair(raw.crosshair);
  const scale = num(raw.scale, 0.5, 1.6, 1);

  const profiles = {};
  if (raw.profiles && typeof raw.profiles === 'object' && !Array.isArray(raw.profiles)) {
    let count = 0;
    for (const [name, value] of Object.entries(raw.profiles)) {
      if (count >= 12) break;
      const clean = str(name, 32).trim();
      if (!clean) continue;
      const sanitized = sanitizeLayout(value);
      if (!sanitized) continue;
      profiles[clean] = sanitized;
      count++;
    }
  }

  return {
    version: HUD_LAYOUT_VERSION,
    migratedFrom: version,
    scale,
    elements,
    crosshair,
    profiles,
    minimap: sanitizeMinimap(raw.minimap),
    updatedAt: num(raw.updatedAt, 0, Number.MAX_SAFE_INTEGER, Date.now()),
  };
}

export function sanitizeCrosshair(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const styles = ['cross', 'dot', 'circle', 'tshape'];
  const hmStyles = ['classic', 'dot', 'x'];
  return {
    style: styles.includes(src.style) ? src.style : DEFAULT_CROSSHAIR.style,
    color: HEX.test(src.color || '') ? src.color : DEFAULT_CROSSHAIR.color,
    thickness: num(src.thickness, 1, 8, DEFAULT_CROSSHAIR.thickness),
    length: num(src.length, 2, 30, DEFAULT_CROSSHAIR.length),
    gap: num(src.gap, 0, 30, DEFAULT_CROSSHAIR.gap),
    outline: bool(src.outline, DEFAULT_CROSSHAIR.outline),
    centerDot: bool(src.centerDot, DEFAULT_CROSSHAIR.centerDot),
    opacity: num(src.opacity, 0, 1, DEFAULT_CROSSHAIR.opacity),
    dynamicSpread: bool(src.dynamicSpread, DEFAULT_CROSSHAIR.dynamicSpread),
    adsColor: HEX.test(src.adsColor || '') ? src.adsColor : DEFAULT_CROSSHAIR.adsColor,
    adsStyle: styles.includes(src.adsStyle) ? src.adsStyle : DEFAULT_CROSSHAIR.adsStyle,
    scopeColor: HEX.test(src.scopeColor || '') ? src.scopeColor : DEFAULT_CROSSHAIR.scopeColor,
    scopeStyle: styles.includes(src.scopeStyle) ? src.scopeStyle : DEFAULT_CROSSHAIR.scopeStyle,
    hitMarkerColor: HEX.test(src.hitMarkerColor || '') ? src.hitMarkerColor : DEFAULT_CROSSHAIR.hitMarkerColor,
    hitMarkerStyle: hmStyles.includes(src.hitMarkerStyle) ? src.hitMarkerStyle : DEFAULT_CROSSHAIR.hitMarkerStyle,
  };
}

export function sanitizeMinimap(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    shape: src.shape === 'square' ? 'square' : 'circle',
    zoom: num(src.zoom, 0.5, 2, 1),
  };
}

// -------------------------------------------------------------------------------------------------
// Factory / presets
// -------------------------------------------------------------------------------------------------

export function createDefaultLayout() {
  const elements = {};
  for (const def of HUD_ELEMENTS) elements[def.id] = { ...def.default };
  return {
    version: HUD_LAYOUT_VERSION,
    migratedFrom: HUD_LAYOUT_VERSION,
    scale: 1,
    elements,
    crosshair: { ...DEFAULT_CROSSHAIR },
    profiles: {},
    minimap: { shape: 'circle', zoom: 1 },
    updatedAt: Date.now(),
  };
}

function cloneLayout(layout) {
  return JSON.parse(JSON.stringify(layout));
}

/** Build a preset from the default layout by applying a patch function. */
function makePreset(name, patch) {
  const layout = createDefaultLayout();
  patch(layout);
  layout.updatedAt = Date.now();
  return { name, layout };
}

export const HUD_PRESETS = [
  makePreset('Default', () => {}),
  makePreset('Minimal', (l) => {
    // Essentials only: crosshair, vitals, ammo, compass.
    for (const def of HUD_ELEMENTS) {
      if (!['crosshair', 'health', 'ammo', 'compass'].includes(def.id)) l.elements[def.id].visible = false;
    }
    l.elements.crosshair.opacity = 1;
  }),
  makePreset('Competitive', (l) => {
    // Bigger information, smaller minimap, tighter margins.
    l.elements.minimap.scale = 0.72;
    l.elements.health.scale = 1.22;
    l.elements.ammo.scale = 1.22;
    l.elements.quickSlots.scale = 0.9;
    l.elements.compass.scale = 1.08;
    l.elements.score.scale = 1.12;
    l.elements.killfeed.scale = 0.92;
    l.elements.fps.visible = false;
    l.elements.tally.visible = false;
    l.elements.medals.visible = false;
  }),
  makePreset('Streamer', (l) => {
    // Clean centre, status pushed to the edges, nothing over the crosshair.
    l.elements.tally.visible = false;
    l.elements.medals.visible = false;
    l.elements.health.opacity = 0.85;
    l.elements.ammo.opacity = 0.85;
    l.elements.minimap.scale = 0.82;
    l.elements.killfeed.x = -0.016;
    l.elements.brStatus.x = -0.016;
    l.elements.fps.visible = true;
    l.elements.fps.x = -0.016;
  }),
];

// -------------------------------------------------------------------------------------------------
// Layout manager
// -------------------------------------------------------------------------------------------------

export class HudLayoutManager {
  /**
   * @param {object} opts
   * @param {object} opts.settings shared settings object (holds hudScale etc.)
   * @param {function} opts.onApply called with the layout whenever it changes
   * @param {function} opts.onChange called after every committed change (used by the editor to refresh)
   */
  constructor({ settings, onApply, onChange } = {}) {
    this.settings = settings;
    this.onApply = onApply;
    this.onChange = onChange;
    this.layout = createDefaultLayout();
    this._undo = [];
    this._redo = [];
    this._maxHistory = 60;
    this._saveTimer = null;
    this._cloudTimer = null;
    this.uid = null;
    this._cloud = null;
  }

  // ---------------------------------------------------------------------------- history

  /** Snapshot the current layout before a mutation so it can be undone. */
  pushHistory() {
    this._undo.push(cloneLayout(this.layout));
    if (this._undo.length > this._maxHistory) this._undo.shift();
    this._redo.length = 0;
  }

  canUndo() { return this._undo.length > 0; }
  canRedo() { return this._redo.length > 0; }

  undo() {
    if (!this._undo.length) return false;
    this._redo.push(cloneLayout(this.layout));
    this.layout = this._undo.pop();
    this.commit();
    return true;
  }

  redo() {
    if (!this._redo.length) return false;
    this._undo.push(cloneLayout(this.layout));
    this.layout = this._redo.pop();
    this.commit();
    return true;
  }

  // ---------------------------------------------------------------------------- mutation

  /** Apply a partial change to one element. */
  updateElement(id, patch, { history = true } = {}) {
    const def = ELEMENT_BY_ID[id];
    if (!def) return;
    if (history) this.pushHistory();
    const current = this.layout.elements[id] || { ...def.default };
    this.layout.elements[id] = { ...current, ...patch };
    this.commit();
  }

  updateCrosshair(patch, { history = true } = {}) {
    if (history) this.pushHistory();
    this.layout.crosshair = { ...this.layout.crosshair, ...patch };
    this.commit();
  }

  updateMinimap(patch, { history = true } = {}) {
    if (history) this.pushHistory();
    this.layout.minimap = { ...this.layout.minimap, ...patch };
    this.commit();
  }

  setGlobalScale(scale, { history = true } = {}) {
    if (history) this.pushHistory();
    this.layout.scale = Math.min(1.6, Math.max(0.5, Number(scale) || 1));
    this.commit();
  }

  /** Reset a single element to its factory placement. */
  resetElement(id) {
    const def = ELEMENT_BY_ID[id];
    if (!def) return;
    this.pushHistory();
    this.layout.elements[id] = { ...def.default };
    this.commit();
  }

  /** Reset everything back to Default (profiles are kept). */
  resetAll() {
    this.pushHistory();
    const profiles = this.layout.profiles;
    this.layout = createDefaultLayout();
    this.layout.profiles = profiles;
    this.commit();
  }

  /** Apply a built-in preset by name. */
  applyPreset(name) {
    const preset = HUD_PRESETS.find((p) => p.name.toLowerCase() === String(name || '').toLowerCase());
    if (!preset) return false;
    this.pushHistory();
    const profiles = this.layout.profiles;
    this.layout = cloneLayout(preset.layout);
    this.layout.profiles = profiles;
    this.commit();
    return true;
  }

  /** Save the current layout as a named profile (max 12). */
  saveProfile(name) {
    const clean = String(name || '').trim().slice(0, 32);
    if (!clean) return false;
    this.pushHistory();
    const existing = Object.keys(this.layout.profiles);
    if (!this.layout.profiles[clean] && existing.length >= 12) {
      delete this.layout.profiles[existing[0]];
    }
    const snapshot = cloneLayout(this.layout);
    snapshot.profiles = {};
    this.layout.profiles[clean] = snapshot;
    this.commit();
    return true;
  }

  deleteProfile(name) {
    if (!this.layout.profiles[name]) return false;
    this.pushHistory();
    delete this.layout.profiles[name];
    this.commit();
    return true;
  }

  /** Apply a stored profile. */
  applyProfile(name) {
    const profile = this.layout.profiles[name];
    if (!profile) return false;
    const sanitized = sanitizeLayout(profile);
    if (!sanitized) return false;
    this.pushHistory();
    const profiles = this.layout.profiles;
    this.layout = sanitized;
    this.layout.profiles = profiles;
    this.commit();
    return true;
  }

  /** Import an exported layout (string code or JSON object). Returns { ok, error }. */
  importLayout(input) {
    let parsed = input;
    if (typeof input === 'string') {
      const text = input.trim();
      if (!text) return { ok: false, error: 'EMPTY IMPORT' };
      // Accept a short code (AF1.<base64url>) or raw JSON.
      try {
        if (text.startsWith('AF1.')) {
          const payload = text.slice(4).replace(/-/g, '+').replace(/_/g, '/');
          const json = decodeURIComponent(escape(atob(payload)));
          parsed = JSON.parse(json);
        } else {
          parsed = JSON.parse(text);
        }
      } catch {
        return { ok: false, error: 'IMPORT CODE COULD NOT BE DECODED' };
      }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, error: 'INVALID LAYOUT DATA' };
    const sanitized = sanitizeLayout(parsed);
    if (!sanitized) return { ok: false, error: 'INVALID LAYOUT DATA' };
    this.pushHistory();
    const profiles = this.layout.profiles;
    this.layout = sanitized;
    this.layout.profiles = { ...sanitized.profiles, ...profiles };
    this.commit();
    return { ok: true };
  }

  /** Export the current layout as a compact share code (or plain JSON when requested). */
  exportLayout({ json = false } = {}) {
    const payload = { ...cloneLayout(this.layout), profiles: {} };
    if (json) return JSON.stringify(payload, null, 2);
    const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(payload))))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `AF1.${encoded}`;
  }

  // ---------------------------------------------------------------------------- persistence

  /** Notify listeners + persist. */
  commit() {
    this.layout.updatedAt = Date.now();
    this.onApply?.(this.layout);
    this.onChange?.(this.layout);
    this.saveLocal();
    this.scheduleCloud();
  }

  saveLocal() {
    try {
      localStorage.setItem(HUD_STORAGE_KEY, JSON.stringify(this.layout));
    } catch { /* storage may be unavailable (private mode); the layout still works in memory */ }
  }

  /** Load from localStorage. Falls back to Default when the stored data is invalid. */
  loadLocal() {
    try {
      const raw = localStorage.getItem(HUD_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      const sanitized = sanitizeLayout(parsed);
      if (!sanitized) { this.layout = createDefaultLayout(); this.saveLocal(); return false; }
      this.layout = sanitized;
      this.onApply?.(this.layout);
      return true;
    } catch {
      this.layout = createDefaultLayout();
      return false;
    }
  }

  /** Attach a Firestore-backed sync target (see src/services/hudLayoutService.js). */
  attachCloud(service, uid) {
    this._cloud = service;
    this.uid = uid;
  }

  /** Pull the cloud layout (if any) and apply it. Never throws. */
  async loadCloud(uid) {
    if (!this._cloud || !uid) return false;
    try {
      const data = await this._cloud.load(uid);
      if (!data) return false;
      const sanitized = sanitizeLayout(data);
      if (!sanitized) return false;
      this.layout = sanitized;
      this.onApply?.(this.layout);
      this.saveLocal();
      return true;
    } catch (error) {
      console.warn('HUD layout cloud load failed:', error?.message || error);
      return false;
    }
  }

  /** Push the layout to the cloud (debounced by the caller). */
  async saveCloud(uid) {
    if (!this._cloud || !uid) return false;
    try {
      await this._cloud.save(uid, cloneLayout(this.layout));
      return true;
    } catch (error) {
      console.warn('HUD layout cloud save failed:', error?.message || error);
      return false;
    }
  }

  scheduleCloud() {
    if (!this._cloud || !this.uid) return;
    clearTimeout(this._cloudTimer);
    this._cloudTimer = setTimeout(() => { this.saveCloud(this.uid); }, 1200);
  }
}

// -------------------------------------------------------------------------------------------------
// Geometry helpers (shared by the editor and the runtime applier)
// -------------------------------------------------------------------------------------------------

/**
 * Resolve an anchored + normalised position into pixels for a given viewport.
 * @returns {{x:number, y:number}} the anchor point in pixels.
 */
export function resolveAnchor(anchor, nx, ny, vw, vh) {
  const horizontal = anchor.includes('left') ? 0 : anchor.includes('right') ? 1 : 0.5;
  const vertical = anchor.includes('top') ? 0 : anchor.includes('bottom') ? 1 : 0.5;
  const x = (horizontal + nx) * vw;
  const y = (vertical + ny) * vh;
  return { x, y };
}

/** True when an element still sits exactly where the factory layout puts it. */
export function isFactoryPlacement(id, el) {
  const def = ELEMENT_BY_ID[id]?.default;
  if (!def || !el) return false;
  return el.anchor === def.anchor && Math.abs(el.x - def.x) < 1e-4 && Math.abs(el.y - def.y) < 1e-4;
}

/**
 * Factory placement for a managed element on a touch device.
 *
 * The desktop factory layout puts health, ammo, the quick-slot bar and the minimap in the four
 * corners — exactly where the virtual joystick, the FIRE cluster and the pause buttons sit. On a
 * phone the ammo count ends up behind FIRE, health behind the joystick, and the quick-slot items are
 * under the look zone (so they look tappable but are not). This returns the same anchor/normalised
 * offset schema, moved into the strips the touch layer leaves free.
 *
 * Only applied while the element is still at its factory placement (`isFactoryPlacement`), so a
 * player's custom layout always wins, and it is evaluated per resize, so rotating the phone works.
 *
 * The button size maths mirrors the touch-grid CSS in hud.css (`--tb` / `--tb-fire`); the mobile QA
 * suite asserts the result never intersects a button at both orientations.
 */
export function mobileElementPlacement(id, vw, vh) {
  if (!(vw > 0 && vh > 0)) return null;
  const landscape = vw > vh;
  const compact = landscape && vh <= 440;
  const vmin = Math.min(vw, vh);
  const tb = compact
    ? Math.min(48, Math.max(42, 0.116 * vmin))
    : Math.min(54, Math.max(46, 0.122 * vmin));
  const tbFire = compact
    ? Math.min(76, Math.max(66, 0.185 * vmin))
    : Math.min(86, Math.max(72, 0.195 * vmin));
  const minimapW = compact ? 96 : 108;
  switch (id) {
    case 'minimap':
      return { anchor: 'top-left', x: 10 / vw, y: (landscape ? (compact ? 56 : 60) : 120) / vh };
    case 'quickSlots':
      // Landscape: beside the minimap, clear of the left survival rail below it. Portrait: under minimap.
      return landscape
        ? { anchor: 'top-left', x: (10 + minimapW + 12) / vw, y: (compact ? 84 : 90) / vh }
        : { anchor: 'top-left', x: 10 / vw, y: (120 + minimapW + 6) / vh };
    case 'health':
      return { anchor: 'bottom-left', x: 10 / vw, y: -8 / vh };
    case 'ammo':
      // Left of the Free Fire combat arc in landscape, above it in portrait.
      return landscape
        ? { anchor: 'bottom-right', x: -(24 + tbFire + 2 * tb + 40) / vw, y: -8 / vh }
        : { anchor: 'bottom-right', x: -10 / vw, y: -(38 + tbFire + 2 * tb + 28) / vh };
    default:
      return null;
  }
}

/** The transform that places an element at its anchor + normalised offset. */
export function elementTransform(el, vw, vh, scale = 1) {
  const { x, y } = resolveAnchor(el.anchor, el.x, el.y, vw, vh);
  return `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${el.scale * scale})`;
}
