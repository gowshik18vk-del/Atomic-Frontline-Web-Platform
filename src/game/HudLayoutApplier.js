// -------------------------------------------------------------------------------------------------
// Runtime applier for the custom HUD layout.
//
// Takes a layout (see src/game/HudLayout.js) and positions the real HUD DOM elements accordingly.
//
// Positions are stored as an anchor (screen corner/edge) plus a normalised offset, so a layout made at
// 1920x1080 lands in the same relative spot at 1366x768 or 2560x1440.
//
// Implementation: every managed element is switched to `position: fixed` with explicit `left`/`top` and a
// transform that carries the scale plus the anchor alignment. The CSS offsets (`right`, `bottom`,
// `left`, `top`) are neutralised so nothing fights the layout.
// -------------------------------------------------------------------------------------------------

import { HUD_ELEMENTS, resolveAnchor, isFactoryPlacement, mobileElementPlacement } from './HudLayout.js';
import { detectDevice, getEffectiveDevice } from '../core/Device.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Map a layout element id to the DOM id used by HUD.js. */
const DOM_ID = {
  crosshair: 'crosshair',
  hitmarker: 'hitmarker',
  health: 'health',
  ammo: 'ammo',
  quickSlots: 'quickSlots',
  minimap: 'minimap',
  compass: 'compass',
  score: 'score',
  killfeed: 'killfeed',
  tally: 'tally',
  brStatus: 'brStatus',
  damage: 'damage',
  prompt: 'prompt',
  medals: 'medals',
  voiceComms: 'voiceComms',
  fps: 'fps',
  stormAlert: 'stormAlert',
  healingBar: 'healingBar',
};

/**
 * How each element is aligned relative to its anchor point.
 *  'corner'  → the anchor point is the element's matching corner (left/top edges for 'left'/'top' anchors)
 *  'center'  → the anchor point is the element's centre
 *  'edge-x'  → horizontally centred on the anchor, vertically pinned to the matching edge
 */
export const HUD_ALIGN = {
  crosshair: 'center', hitmarker: 'center', damage: 'center', tally: 'center', prompt: 'center',
  medals: 'center', compass: 'edge-x', score: 'edge-x',
  health: 'corner', ammo: 'corner', minimap: 'corner', killfeed: 'corner', brStatus: 'corner',
  fps: 'corner', voiceComms: 'corner', quickSlots: 'corner', healingBar: 'edge-x', stormAlert: 'edge-x',
};

/**
 * Compute the CSS transform + transform-origin for an element at a given anchor.
 * Shared by the runtime applier and the editor preview so both look identical.
 *
 * @param {string} anchor  e.g. 'top-left'
 * @param {string} align   one of 'corner' | 'center' | 'edge-x'
 * @param {number} scale   the combined (per-element × global) scale
 * @returns {{transform:string, origin:string}}
 */
export function hudTransform(anchor, align, scale = 1) {
  let tx = '0%';
  let ty = '0%';
  // The transform origin follows the alignment: it is the point that stays pinned to the anchor
  // while the element is scaled.
  let originX = 'center';
  let originY = 'center';
  if (align === 'center') { tx = '-50%'; ty = '-50%'; }
  else if (align === 'edge-x') {
    tx = '-50%';
    originX = 'center';
    if (anchor.includes('top')) { ty = '0%'; originY = 'top'; }
    else if (anchor.includes('bottom')) { ty = '-100%'; originY = 'bottom'; }
    else { ty = '-50%'; originY = 'center'; }
  } else {
    if (anchor.includes('left')) { tx = '0%'; originX = 'left'; }
    else if (anchor.includes('right')) { tx = '-100%'; originX = 'right'; }
    else { tx = '-50%'; originX = 'center'; }
    if (anchor.includes('top')) { ty = '0%'; originY = 'top'; }
    else if (anchor.includes('bottom')) { ty = '-100%'; originY = 'bottom'; }
    else { ty = '-50%'; originY = 'center'; }
  }
  return { transform: `translate(${tx}, ${ty}) scale(${scale})`, origin: `${originX} ${originY}` };
}

export class HudLayoutApplier {
  constructor(hudRoot) {
    this.root = hudRoot;
    this.layout = null;
    this._nodes = new Map();
    this._raf = 0;
    this._onResize = () => this.schedule();
    window.addEventListener('resize', this._onResize);
  }
  /**
   * Attach to the HUD root and resolve all element nodes.
   *
   * Managed elements are re-parented to the HUD root so they are positioned against the viewport.
   * Several of them live inside `#top`, which carries a `transform` — and a transformed ancestor becomes
   * the containing block for `position: fixed` descendants, which would otherwise pin them to the wrong box.
   */
  attach() {
    for (const def of HUD_ELEMENTS) {
      const domId = DOM_ID[def.id];
      if (!domId) continue;
      const node = this.root.querySelector(`#${domId}`);
      if (!node) continue;
      this._nodes.set(def.id, node);
      // Re-parent to the HUD root (keeping the original parent for reference).
      if (node.parentElement !== this.root) {
        this._origParent ||= new Map();
        if (!this._origParent.has(def.id)) this._origParent.set(def.id, node.parentElement);
        this.root.appendChild(node);
      }
    }
  }

  /** Apply a layout and schedule a re-position on the next frame. */
  apply(layout) {
    this.layout = layout;
    this.attach();
    this.schedule();
  }

  schedule() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this.position(); });
  }

  /** Position every visible element according to the layout. */
  position() {
    if (!this.layout) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const globalScale = clamp(Number(this.layout.scale) || 1, 0.5, 1.6);
    // Cached: the device never changes at runtime, and this runs on every resize.
    this._mobile = getEffectiveDevice(detectDevice()).mobile;

    for (const def of HUD_ELEMENTS) {
      const node = this._nodes.get(def.id);
      if (!node) continue;
      const el = this.layout.elements?.[def.id];
      if (!el) continue;

      const visible = el.visible !== false;
      // `hidden` (the display:none class on the root) is handled by the HUD itself, so only toggle the
      // element when the player explicitly hid it in the editor.
      //
      // IMPORTANT: several managed widgets (healingBar, brStatus, stormAlert, ...) are hidden by the HUD
      // with an INLINE `display:none` that it toggles at runtime. Clearing `display` here to reveal an
      // editor-hidden element also cleared those functional states — the healing bar then appeared on
      // every match, frozen at "USING FIELD MEDKIT 3.2s", because the stylesheet's `display:flex` took
      // over. Remember the HUD's own inline value and restore exactly it instead of forcing visibility.
      if (!visible) {
        if (node.dataset.hudHidden !== '1') {
          node.dataset.hudPrevDisplay = node.style.display;
          node.dataset.hudHidden = '1';
        }
        node.style.display = 'none';
        continue;
      }
      if (node.dataset.hudHidden === '1') {
        node.style.display = node.dataset.hudPrevDisplay || '';
        delete node.dataset.hudPrevDisplay;
        delete node.dataset.hudHidden;
      }

      // Touch devices move factory-default elements out of the joystick / FIRE / pause strips.
      const mobilePlacement = this._mobile && isFactoryPlacement(def.id, el) ? mobileElementPlacement(def.id, vw, vh) : null;
      const anchor = mobilePlacement?.anchor || el.anchor;
      const nx = mobilePlacement ? mobilePlacement.x : el.x;
      const ny = mobilePlacement ? mobilePlacement.y : el.y;
      let { x, y } = resolveAnchor(anchor, nx, ny, vw, vh);

      // The element's own size is needed to clamp it inside the viewport.
      // `offsetWidth/Height` are the *untransformed* layout size, which is what the clamp maths needs
      // (getBoundingClientRect would already include the scale we are about to apply).
      const w = node.offsetWidth || 0;
      const h = node.offsetHeight || 0;
      const align = HUD_ALIGN[def.id] || 'corner';

      // Neutralise the stylesheet offsets so the layout is the single source of truth.
      node.style.position = 'fixed';
      node.style.right = 'auto';
      node.style.bottom = 'auto';
      node.style.marginLeft = '0';
      node.style.marginTop = '0';

      // Clamp so the element can never leave the viewport (a 4 px safe margin).
      const scale = clamp(Number(el.scale) || 1, 0.2, 4) * globalScale;
      const scaledW = w * scale;
      const scaledH = h * scale;
      const { transform, origin } = hudTransform(anchor, align, scale);
      // How far the element extends from the anchor point, per axis.
      const leftExt = align === 'center' ? scaledW / 2 : origin.startsWith('left') ? 0 : origin.startsWith('right') ? scaledW : scaledW / 2;
      const topExt = align === 'center' ? scaledH / 2 : origin.endsWith('top') ? 0 : origin.endsWith('bottom') ? scaledH : scaledH / 2;
      x = clamp(x, leftExt + 4, Math.max(leftExt + 4, vw - leftExt - 4));
      y = clamp(y, topExt + 4, Math.max(topExt + 4, vh - topExt - 4));

      node.style.left = `${x}px`;
      node.style.top = `${y}px`;
      node.style.transform = transform;
      // The scale must grow *inward* from the anchored corner, otherwise a corner-anchored element
      // expands past the clamp and lands off-screen (the clamp above assumes an inward growth).
      node.style.transformOrigin = origin;
      node.style.opacity = String(clamp(Number(el.opacity ?? 1), 0, 1));
      node.style.zIndex = String(10 + HUD_ELEMENTS.findIndex((d) => d.id === def.id));
    }
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    if (this._raf) cancelAnimationFrame(this._raf);
  }
}
