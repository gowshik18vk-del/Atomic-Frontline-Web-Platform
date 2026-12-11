import { DEG } from '../core/MathUtil.js';
import { ASHFALL_LANDMARKS, ASHFALL_REGIONS, ASHFALL_ROADS, BR_LANDMARKS } from '../world/Level.js';

const REGION_AT = (x, z) => {
  let best = null, d = Infinity;
  for (const r of ASHFALL_REGIONS) {
    const dd = Math.hypot(x - r.x, z - r.z);
    if (dd < d) { d = dd; best = r; }
  }
  return best && d < (best.r || 55) ? best.name : 'OPEN FIELD';
};

const $ = (sel, root = document) => root.querySelector(sel);
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------------------------------------------------------------- medal art
// Every medal shares one badge silhouette (a clipped shield) so they read as a set; tier sets the
// colour, the glyph tells you what happened.
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const GLYPH = {
  crosshair: '<circle cx="32" cy="31" r="10" fill="none" stroke="currentColor" stroke-width="3.2"/><path d="M32 15v8M32 39v8M16 31h8M40 31h8" stroke="currentColor" stroke-width="3.2"/><circle cx="32" cy="31" r="2.6" fill="currentColor"/>',
  x2: '<text x="32" y="40" text-anchor="middle" font-size="24" font-weight="700" fill="currentColor" font-family="Barlow Condensed, Rajdhani, sans-serif">2×</text>',
  x3: '<text x="32" y="40" text-anchor="middle" font-size="24" font-weight="700" fill="currentColor" font-family="Barlow Condensed, Rajdhani, sans-serif">3×</text>',
  x4: '<text x="32" y="40" text-anchor="middle" font-size="22" font-weight="700" fill="currentColor" font-family="Barlow Condensed, Rajdhani, sans-serif">4×+</text>',
  long: '<path d="M14 40 L46 22" stroke="currentColor" stroke-width="3" stroke-dasharray="4 3"/><circle cx="46" cy="22" r="6" fill="none" stroke="currentColor" stroke-width="3"/>',
  knife: '<path d="M18 44 L40 20 L46 18 L44 24 L22 46 Z" fill="currentColor"/><path d="M16 42 l6 6" stroke="currentColor" stroke-width="4"/>',
  frag: '<circle cx="31" cy="35" r="10" fill="currentColor"/><rect x="27" y="20" width="8" height="6" fill="currentColor"/><path d="M35 22 q8 -2 8 8" stroke="currentColor" stroke-width="2.6" fill="none"/>',
  cross: '<path d="M21 20 L43 42 M43 20 L21 42" stroke="currentColor" stroke-width="5"/>',
  drop: '<path d="M32 16 C 40 28 43 33 43 37 a11 11 0 0 1 -22 0 c0 -4 3 -9 11 -21z" fill="currentColor"/>',
  revenge: '<path d="M20 28 a12 12 0 1 1 3 12" stroke="currentColor" stroke-width="3.4" fill="none"/><path d="M14 26 l7 4 l3 -8" fill="currentColor"/>',
  chev3: '<path d="M20 22 l12 7 l12 -7 M20 30 l12 7 l12 -7 M20 38 l12 7 l12 -7" stroke="currentColor" stroke-width="3.4" fill="none"/>',
  chev5: '<path d="M20 18 l12 7 l12 -7 M20 26 l12 7 l12 -7 M20 34 l12 7 l12 -7 M20 42 l12 7 l12 -7" stroke="currentColor" stroke-width="3" fill="none"/><circle cx="32" cy="13" r="2.5" fill="currentColor"/>',
  star: '<path d="M32 15 l4.7 10 l11 1.2 l-8.2 7.4 l2.3 10.8 l-9.8 -5.6 l-9.8 5.6 l2.3 -10.8 l-8.2 -7.4 l11 -1.2z" fill="currentColor"/>',
};
const MEDALS = {
  headshot: { title: 'HEADSHOT', glyph: 'crosshair', tier: 1 },
  double: { title: 'DOUBLE KILL', glyph: 'x2', tier: 1 },
  triple: { title: 'TRIPLE KILL', glyph: 'x3', tier: 2 },
  multi: { title: 'MULTI KILL', glyph: 'x4', tier: 3 },
  longshot: { title: 'LONGSHOT', glyph: 'long', tier: 1 },
  melee: { title: 'HUMILIATION', glyph: 'knife', tier: 2 },
  frag: { title: 'FRAG OUT', glyph: 'frag', tier: 1 },
  buzzkill: { title: 'BUZZKILL', glyph: 'cross', tier: 2 },
  firstblood: { title: 'FIRST BLOOD', glyph: 'drop', tier: 2 },
  revenge: { title: 'REVENGE', glyph: 'revenge', tier: 1 },
  streak3: { title: 'KILLSTREAK ×3', glyph: 'chev3', tier: 1 },
  streak5: { title: 'MERCILESS ×5', glyph: 'chev5', tier: 2 },
  streak10: { title: 'UNSTOPPABLE ×10', glyph: 'star', tier: 3 },
};
export { MEDALS };
export function medalSvg(key, size = 64) {
  const m = MEDALS[key] || MEDALS.headshot;
  return `<svg class="medal-svg t${m.tier}" width="${size}" height="${size}" viewBox="0 0 64 64">
    <path class="rim" d="M32 2 L58 12 L58 36 C58 49 46 58 32 62 C18 58 6 49 6 36 L6 12 Z"/>
    <path class="face" d="M32 7 L53 15 L53 36 C53 46 44 53 32 57 C20 53 11 46 11 36 L11 15 Z"/>
    <g class="glyph">${GLYPH[m.glyph]}</g></svg>`;
}

const STREAK_UAV = 4;

export class HUD {
  constructor(game) {
    this.game = game;
    this.root = h(`<div id="hud">
      <div id="bloodVignette"></div>
      <div id="deathfx"></div>
      <div id="flashbang"></div>
      <div id="scope"><div class="lens"></div><div class="h"></div><div class="v"></div><div class="mils"></div><div class="center"></div><div class="zoomlbl"></div><div class="breath"><i></i></div></div>
      <div id="damage"></div>
      <div id="minimap"><canvas width="360" height="360"></canvas><div class="ring"></div><div class="north"></div><div class="uav">UAV</div></div>
      <div id="top">
        <div id="compass"><div class="strip"></div><div class="pings"></div><div class="caret"></div><div class="hdg">000</div></div>
        <div id="score">
          <div class="side a"><div class="lbl">FRIENDLY</div><div class="num">0</div><div class="prog"><i></i></div></div>
          <div class="mid"><div class="timer">10:00</div><div class="goal"></div></div>
          <div class="side b"><div class="lbl">ENEMY</div><div class="num">0</div><div class="prog"><i></i></div></div>
        </div>
      </div>
      <div id="killfeed"></div>
      <div id="crosshair"><div class="l t"></div><div class="l b"></div><div class="l lf"></div><div class="l r"></div><div class="l dot"></div></div>
      <div id="hitmarker"><i class="a"></i><i class="b"></i><i class="c"></i><i class="d"></i></div>
      <div id="ammoWarn"></div>
      <div id="tally"><div class="head"><span class="name"></span></div><div class="total"></div><div class="lines"></div></div>
      <div id="medals"></div>
      <div id="prompt"></div>
      <div id="banner"></div>
      <div id="health">
        <div class="streak"><span class="lbl">STREAK</span><span class="pips"></span><span class="uavtag">UAV</span></div>
        <div class="row"><div class="hp">200</div><div class="bars"><div class="bar"><i class="ghost"></i><i class="fill"></i><div class="ticks"></div></div><div class="stamina"><i></i></div></div></div>
      </div>
      <div id="quickSlots" class="quick-slots-bar">
        <button type="button" class="qs-item" data-use-item="medkit" title="Field Medkit [4 / H]"><span class="qs-key">4</span><span class="qs-icon">🩹+</span><span class="qs-count" id="qsMedkit">1</span></button>
        <button type="button" class="qs-item" data-use-item="bandage" title="Tactical Bandage [5 / J]"><span class="qs-key">5</span><span class="qs-icon">🩹</span><span class="qs-count" id="qsBandage">3</span></button>
        <button type="button" class="qs-item" data-use-item="armor" title="Armor Plate [6]"><span class="qs-key">6</span><span class="qs-icon">🛡️</span><span class="qs-count" id="qsArmor">1</span></button>
        <button type="button" class="qs-item qs-map" id="btnToggleMap" title="Tactical Map [M]"><span class="qs-key">M</span><span class="qs-icon">🗺️</span><span class="qs-count">MAP</span></button>
      </div>
      <div id="healingBar" class="healing-channel-bar" style="display:none">
        <div class="hb-lbl"><span class="hb-title">USING FIELD MEDKIT</span><span class="hb-time">3.2s</span></div>
        <div class="hb-track"><i class="hb-fill" style="width:0%"></i></div>
        <small>MOVE SLOWLY · SPRINTING CANCELS HEALING</small>
      </div>
      <div id="brStatus" class="br-status-box" style="display:none">
        <div class="br-stat-pill"><span class="br-lbl">ALIVE</span><b id="brSurvivors">30</b></div>
        <div class="br-stat-pill"><span class="br-lbl">ELIMINATED</span><b id="brWave">00</b></div>
        <div class="br-stat-pill zone" id="brZoneBox"><span class="br-lbl">SAFE ZONE</span><b id="brZoneTimer">0:45</b></div>
      </div>
      <section id="clashShop" class="clash-buy-panel" aria-label="Clash Squad weapon shop" hidden>
        <header><div><small>CLASH SQUAD · ROUND <b data-clash-round>1</b></small><h2>FIELD ARMORY</h2></div><div class="clash-credits"><span>ROUND CREDITS</span><b data-clash-credits>500</b></div></header>
        <div class="clash-buy-grid">
          <button type="button" data-clash-buy="m4">AR-7 RANGER <b>200</b></button>
          <button type="button" data-clash-buy="ak">KR-47 REDLINE <b>250</b></button>
          <button type="button" data-clash-buy="mp5">MP-5 <b>200</b></button>
          <button type="button" data-clash-buy="m870">M870 BREACHER <b>220</b></button>
          <button type="button" data-clash-buy="m24">M24 MARKSMAN <b>300</b></button>
          <button type="button" data-clash-buy="awm">AWM LONGWATCH <b>400</b></button>
          <button type="button" data-clash-buy="armor">ARMOR +50 <b>250</b></button>
          <button type="button" data-clash-buy="medkit">FIELD MEDKIT <b>150</b></button>
        </div>
        <footer><span>COMBAT BEGINS IN <b data-clash-timer>18</b>s · MATCH <b data-clash-score>0 — 0</b></span><button type="button" data-clash-start>START ROUND</button></footer>
      </section>
      <div id="stormAlert" class="storm-alert-overlay" style="display:none">
        <div class="sa-box"><span class="sa-icon">⚠️</span><span>OUTSIDE SAFE ZONE · RETURN IMMEDIATELY</span><b id="saDist">35M</b></div>
      </div>
      <div id="lootDrawer" class="loot-drawer-modal" style="display:none">
        <div class="ld-panel">
          <div class="ld-head">
            <span class="ld-title">📦 ENEMY SUPPLY CRATE</span>
            <button type="button" class="ld-close" id="btnLootClose">×</button>
          </div>
          <div class="ld-items" id="ldItemsList"></div>
          <div class="ld-foot">
            <button type="button" class="ld-btn-takeall" id="btnLootTakeAll">TAKE ALL [SPACE]</button>
          </div>
        </div>
      </div>
      <div id="tacticalMapModal" class="tactical-map-modal" style="display:none">
        <div class="tm-container">
          <div class="tm-head">
            <div class="tm-title">
              <b>WARZONE TACTICAL MAP</b>
              <small>AIRDROP SATELLITE TELEMETRY // SECTOR OVERVIEW</small>
            </div>
            <div class="tm-legend">
              <span><i class="tm-dot white"></i> SAFE ZONE</span>
              <span><i class="tm-dot cyan"></i> STORM WALL</span>
              <span><i class="tm-dot yellow"></i> YOUR POSITION</span>
            </div>
            <button type="button" class="tm-close" id="btnTacticalMapClose">CLOSE [M / ESC]</button>
          </div>
          <div class="tm-body">
            <canvas id="tacticalMapCanvas" width="680" height="680"></canvas>
          </div>
        </div>
      </div>
      <div id="ammo"><div class="weapon"><span class="name"></span><span class="mode"></span></div><div class="count"><span class="mag">30</span><span class="reserve">120</span></div><div class="bullets"></div><div class="equip"></div></div>
      <div id="death">
        <div class="by">ELIMINATED BY</div>
        <div class="killer"></div>
        <div class="info"></div>
        <div class="khp"><span>KILLER HEALTH</span><div class="kbar"><i></i></div><b></b></div>
        <div class="deploy"><div class="dbar"><i></i></div><div class="dtxt"></div></div>
      </div>
      <!-- Ultra Clash Squad: knocked-down operator overlay. -->
      <div id="downed" hidden>
        <div class="dn-vignette"></div>
        <div class="dn-panel">
          <div class="dn-tag">CRITICAL STATE</div>
          <h2 class="dn-title">YOU ARE DOWN</h2>
          <div class="dn-timer"><span class="dn-seconds">30</span><small>SECONDS TO BLEED OUT</small></div>
          <div class="dn-bar"><i></i></div>
          <div class="dn-revive"><span class="dn-revive-label">REVIVE IN PROGRESS</span><div class="dn-rbar"><i></i></div></div>
          <div class="dn-hint">A SQUADMATE MUST REACH YOU AND HOLD THE REVIVE</div>
        </div>
      </div>
      <div id="spawnfade"></div>
      <div id="scoreboard"><div class="sbhead"><div class="mname"></div><div class="mtime"></div></div><div class="cols"></div><div class="sbfoot"></div></div>
      <div id="voiceComms" class="voice-comms-indicator" style="display:none">
        <span class="vc-icon">🎙️</span>
        <span class="vc-name">VOICE COMMS</span>
        <div class="vc-bars"><i></i><i></i><i></i><i></i></div>
      </div>
      <div id="airdropHud" class="airdrop-hud" style="display:none">
        <div class="ad-plane-banner"><span id="adPhase">C-130 INGRESS</span> · <span id="adRemaining">51</span> ALIVE</div>
        <div class="ad-alt-box">
          <span class="ad-alt-lbl">ALTITUDE AGL</span>
          <strong class="ad-alt-num" id="adAltNum">— M</strong>
        </div>
        <div class="ad-target" id="adTarget">DROP ZONE: NOT SELECTED · OPEN MAP [M]</div>
        <div class="ad-actions">
          <button type="button" id="btnJump" class="btn-deploy-chute ad-jump">
            <span class="ad-icon">⤓</span>
            <div class="ad-btn-copy"><strong>JUMP</strong><small>EXIT AIRCRAFT [SPACE]</small></div>
          </button>
          <button type="button" id="btnDeployChute" class="btn-deploy-chute">
            <span class="ad-icon">⌁</span>
            <div class="ad-btn-copy"><strong>DEPLOY PARACHUTE</strong><small>SPACE · GLIDE TO DROP ZONE</small></div>
          </button>
        </div>
      </div>
      <div id="fps"></div>
      <div id="whiz"></div>
      <div id="fxDebug" hidden></div>
      <div id="cursorHint" class="cursor-hint" style="display:none"><span class="ch-key">HOLD ALT</span><span class="ch-text">FOR CURSOR</span></div>
      <div id="resumePrompt" class="resume-prompt" style="display:none">CLICK TO RESUME</div>
    </div>`);
    document.body.appendChild(this.root);
    const r = this.root;
    this.el = {
      cross: $('#crosshair', r), hit: $('#hitmarker', r), mag: $('#ammo .mag', r), reserve: $('#ammo .reserve', r),
      wname: $('#ammo .weapon .name', r), mode: $('#ammo .weapon .mode', r), bullets: $('#ammo .bullets', r), equip: $('#ammo .equip', r),
      hp: $('#health .hp', r), hfill: $('#health .fill', r), hghost: $('#health .ghost', r), health: $('#health', r),
      qsMedkit: $('#qsMedkit', r), qsBandage: $('#qsBandage', r), qsArmor: $('#qsArmor', r),
      healingBar: $('#healingBar', r), hbFill: $('#healingBar .hb-fill', r), hbTime: $('#healingBar .hb-time', r), hbTitle: $('#healingBar .hb-title', r),
      brStatus: $('#brStatus', r), brSurvivors: $('#brSurvivors', r), brWave: $('#brWave', r), brZoneTimer: $('#brZoneTimer', r), brZoneBox: $('#brZoneBox', r),
      clashShop: $('#clashShop', r),
      stormAlert: $('#stormAlert', r), saDist: $('#saDist', r),
      lootDrawer: $('#lootDrawer', r), ldItemsList: $('#ldItemsList', r), btnLootTakeAll: $('#btnLootTakeAll', r), btnLootClose: $('#btnLootClose', r),
      tacticalMapModal: $('#tacticalMapModal', r), tacticalMapCanvas: $('#tacticalMapCanvas', r), btnTacticalMapClose: $('#btnTacticalMapClose', r), btnToggleMap: $('#btnToggleMap', r),
      stamina: $('#health .stamina i', r), streak: $('#health .streak', r), streakPips: $('#health .streak .pips', r),
      feed: $('#killfeed', r), prompt: $('#prompt', r), banner: $('#banner', r),
      damage: $('#damage', r), blood: $('#bloodVignette', r), flash: $('#flashbang', r), deathfx: $('#deathfx', r), spawnfade: $('#spawnfade', r),
      scope: $('#scope', r), scopeZoom: $('#scope .zoomlbl', r), breath: $('#scope .breath i', r),
      scoreA: $('#score .a .num', r), scoreB: $('#score .b .num', r), lblA: $('#score .a .lbl', r), lblB: $('#score .b .lbl', r),
      progA: $('#score .a .prog i', r), progB: $('#score .b .prog i', r), timer: $('#score .timer', r), goal: $('#score .goal', r),
      sb: $('#scoreboard', r), death: $('#death', r), fps: $('#fps', r),
      downed: $('#downed', r),
      dnSeconds: $('#downed .dn-seconds', r), dnBar: $('#downed .dn-bar i', r),
      dnRevive: $('#downed .dn-revive', r), dnRBar: $('#downed .dn-rbar i', r),
      whiz: $('#whiz', r), fxDebug: $('#fxDebug', r),
      compass: $('#compass .strip', r), pings: $('#compass .pings', r), hdg: $('#compass .hdg', r),
      minimap: $('#minimap canvas', r), mmWrap: $('#minimap', r), north: $('#minimap .north', r),
      tally: $('#tally', r), tallyTotal: $('#tally .total', r), tallyLines: $('#tally .lines', r), tallyName: $('#tally .name', r),
      medals: $('#medals', r), ammoWarn: $('#ammoWarn', r), voiceComms: $('#voiceComms', r),
      airdropHud: $('#airdropHud', r), altNum: $('#adAltNum', r), btnDeployChute: $('#btnDeployChute', r),
      adPhase: $('#adPhase', r), adRemaining: $('#adRemaining', r), adTarget: $('#adTarget', r), btnJump: $('#btnJump', r),
    };

    this.el.btnDeployChute?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.game.airdrop?.deployParachute();
    });
    this.el.btnJump?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.game.airdrop?.jump();
    });

    // Quick consumable slots click handlers
    r.querySelectorAll('[data-use-item]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const type = btn.dataset.useItem;
        this.game.inventorySystem?.startUse(type);
      });
    });

    this.el.btnToggleMap?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleTacticalMap();
    });
    this.el.mmWrap?.addEventListener('click', (e) => {
      if (!this.game.input?.touchActive) return;
      e.stopPropagation();
      this.toggleTacticalMap();
    });
    r.querySelector('#ammo')?.addEventListener('click', (e) => {
      if (!this.game.input?.touchActive) return;
      e.stopPropagation();
      this.game.touchControls?._tap('KeyR');
    });
    this.el.btnTacticalMapClose?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleTacticalMap(false);
    });

    // Interactive tactical map: wheel zoom, drag pan, click to set the landing destination.
    this.tacticalView = { zoom: 1, panX: 0, panY: 0, dragging: false, dragX: 0, dragY: 0, clicked: false };
    const cv = this.el.tacticalMapCanvas;
    if (cv) {
      cv.addEventListener('wheel', (e) => {
        e.preventDefault(); e.stopPropagation();
        const v = this.tacticalView;
        v.zoom = Math.max(1, Math.min(6, v.zoom * (e.deltaY > 0 ? 0.85 : 1.18)));
        if (v.zoom <= 1) { v.panX = 0; v.panY = 0; }
        this.drawTacticalMap();
      }, { passive: false });
      cv.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        const v = this.tacticalView;
        v.dragging = true; v.clicked = false;
        v.dragX = e.clientX - v.panX; v.dragY = e.clientY - v.panY;
        cv.setPointerCapture?.(e.pointerId);
      });
      cv.addEventListener('pointermove', (e) => {
        const v = this.tacticalView;
        if (!v.dragging) return;
        v.panX = e.clientX - v.dragX;
        v.panY = e.clientY - v.dragY;
        if (Math.abs(v.panX) + Math.abs(v.panY) > 4) v.clicked = true;
        this.drawTacticalMap();
      });
      cv.addEventListener('pointerup', (e) => {
        const v = this.tacticalView;
        if (!v.dragging) return;
        v.dragging = false;
        cv.releasePointerCapture?.(e.pointerId);
        if (!v.clicked) {
          const rect = cv.getBoundingClientRect();
          const w = this._tacticalPick((e.clientX - rect.left) * (cv.width / rect.width), (e.clientY - rect.top) * (cv.height / rect.height));
          if (w && this.game.airdrop?.active) {
            this.game.airdrop.setLandingTarget(w.x, w.z);
            this.game.audio?.ui('streak');
          } else if (w) {
            this.waypoint = w;
          }
        }
        this.drawTacticalMap();
      });
      cv.addEventListener('contextmenu', (e) => {
        e.preventDefault(); e.stopPropagation();
        this.game.airdrop?.clearLandingTarget?.();
        this.waypoint = null;
        this.tacticalView.zoom = 1; this.tacticalView.panX = 0; this.tacticalView.panY = 0;
        this.drawTacticalMap();
      });
    }
    this.el.btnLootClose?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeLootDrawer();
    });
    this.el.btnLootTakeAll?.addEventListener('click', (e) => {
      e.stopPropagation();
      this._onLootAction?.('take_all');
    });
    r.querySelectorAll('[data-clash-buy]').forEach((button) => button.addEventListener('click', () => this.game.match.buy(button.dataset.clashBuy)));
    r.querySelector('[data-clash-start]')?.addEventListener('click', () => this.game.match.startClashFight());
    // Health bar ticks (every 25 hp).
    $('#health .ticks', r).innerHTML = '<i></i><i></i><i></i>';
    // Hitmarker arms.
    // Mil-dots.
    const mils = $('#scope .mils', r);
    for (let i = -4; i <= 4; i++) if (i) {
      mils.appendChild(h(`<i style="left:${i * 4.5}vh;top:0"></i>`));
      mils.appendChild(h(`<i style="top:${i * 4.5}vh;left:0"></i>`));
    }
    // Compass strip: numbers every 15°, cardinals bold; minor ticks drawn by CSS gradient.
    const dirs = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    this.compassPxPerDeg = 3.2;
    this.compassW = 440;
    addEventListener('resize', () => (this._cwOk = false));
    let strip = '';
    for (let d = -360; d <= 720; d += 15) {
      const nd = ((d % 360) + 360) % 360;
      strip += dirs[nd] !== undefined
        ? `<span class="cd${nd % 90 === 0 ? ' major' : ''}" style="left:${d * this.compassPxPerDeg}px">${dirs[nd]}</span>`
        : `<span class="deg" style="left:${d * this.compassPxPerDeg}px">${nd}</span>`;
    }
    this.el.compass.innerHTML = strip;
    this.el.compass.style.setProperty('--tick', `${this.compassPxPerDeg * 5}px`);
    this.mm = this.el.minimap.getContext('2d');
    this.hitT = 0;
    this.wedges = new Map();
    this.lastAmmoKey = '';
    this.fpsAcc = 0; this.fpsFrames = 0;
    this.flashV = 0;
    this.ghostHp = 100;
    this.tallyT = 0; this.tallySum = 0;
    this.medalQueue = []; this.medalT = 0;
    this.feedRows = []; this.bannerT = 0;
    this._cache = {};
    this._crossGap = -1;
    this._mmFrame = 0;
    this.streak(0);
    this.fxDebugOn = false;
    this._fxDebugT = 0;
    this._whizT = 0;
    addEventListener('keydown', (e) => {
      if (e.code !== 'F3') return;
      e.preventDefault();
      this.toggleFxDebug();
    }, { capture: true });
  }

  show(v) { this.root.classList.toggle('hidden', !v); }

  /** Show the "hold ALT for cursor" hint (first few matches only). */
  showCursorHint(keyLabel = 'ALT', duration = 4500) {
    const el = this.root.querySelector('#cursorHint');
    if (!el) return;
    const key = el.querySelector('.ch-key');
    if (key) key.textContent = `HOLD ${keyLabel}`;
    el.style.display = 'flex';
    clearTimeout(this._cursorHintTimer);
    this._cursorHintTimer = setTimeout(() => { el.style.display = 'none'; }, duration);
  }

  /** Show / hide the "click to resume" prompt shown when the browser refuses a pointer re-lock. */
  setResumePrompt(show) {
    const el = this.root.querySelector('#resumePrompt');
    if (el) el.style.display = show ? 'block' : 'none';
  }

  /**
   * Ultra Clash Squad: show / hide the knocked-down overlay.
   * The standard edition never calls this, so the overlay stays hidden there.
   */
  setDowned(show) {
    const el = this.el.downed;
    if (!el) return;
    el.hidden = !show;
    el.classList.toggle('on', !!show);
    this.root.classList.toggle('downed', !!show);
    if (show) {
      this.el.dnRevive?.classList.remove('active');
      if (this.el.dnRBar) this.el.dnRBar.style.transform = 'scaleX(0)';
    }
  }

  /** Clear transient state at match start. */
  reset() {
    this.el.feed.innerHTML = ''; this.feedRows.length = 0;
    this.el.tallyLines.innerHTML = ''; this.tallyT = 0; this.tallySum = 0; this.el.tally.classList.remove('on');
    this.medalQueue.length = 0; this.el.medals.innerHTML = ''; this.medalT = 0;
    for (const [, w] of this.wedges) w.el.remove();
    this.wedges.clear();
    this.streak(0);
    this.ghostHp = 100;
  }

  toggleFxDebug(force) {
    this.fxDebugOn = force ?? !this.fxDebugOn;
    this.el.fxDebug.hidden = !this.fxDebugOn;
    if (this.fxDebugOn) { this._fxDebugT = 0; this.updateFxDebug(true); }
  }

  /** F3 panel: live counts for the effects pools and renderer. */
  updateFxDebug(force = false) {
    const now = performance.now();
    if (!force && now - (this._fxDebugT || 0) < 250) return;
    this._fxDebugT = now;
    const g = this.game;
    const fx = g.effects?.stats?.() ?? { tracers: 0, particles: 0, decals: 0, casings: 0, lights: 0, quality: '—' };
    const info = g.renderer?.renderer?.info;
    const mem = info?.memory;
    this.el.fxDebug.innerHTML = [
      '<b>VISUAL EFFECTS · F3</b>',
      `quality   ${fx.quality}  (${g.settings?.fxQuality ?? 2})`,
      `tracers   ${fx.tracers} / ${g.effects?.tracers?.maxActive ?? 0}`,
      `particles ${fx.particles}`,
      `decals    ${fx.decals}`,
      `casings   ${fx.casings} / ${g.effects?.shells?.maxActive ?? 0}`,
      `lights    ${fx.lights}`,
      `draws     ${info?.render?.calls ?? 0}`,
      `tris      ${info?.render?.triangles ?? 0}`,
      `progs     ${info?.programs?.length ?? 0}  geo ${mem?.geometries ?? 0}`,
    ].join('<br>');
  }

  /** Faint directional edge flash for a near-miss bullet. side: -1 left, +1 right, 0 centre. */
  whiz(side = 0, strength = 0.5) {
    const s = Math.max(0, Math.min(1, strength));
    this.el.whiz.className = side < -0.25 ? 'left' : side > 0.25 ? 'right' : 'top';
    this.el.whiz.style.opacity = (0.25 + s * 0.75).toFixed(2);
    this._whizT = 0.18;
  }

  // Write a style/text only when it changes (keeps per-frame DOM churn near zero).
  _set(el, key, prop, val) {
    const k = key + prop;
    if (this._cache[k] === val) return;
    this._cache[k] = val;
    if (prop === 'text') el.textContent = val;
    else if (prop === 'html') el.innerHTML = val;
    else if (prop[0] === '-') el.style.setProperty(prop, val);
    else el.style[prop] = val;
  }

  // ---------------------------------------------------------------- feedback
  hitmarker(kind = 'hit') {
    const el = this.el.hit;
    el.className = '';
    void el.offsetWidth; // restart animation
    el.className = `on ${kind}`;
    this.hitT = kind === 'kill' ? 0.42 : 0.2;
  }

  /** Apply the crosshair studio settings to the live reticle. */
  _applyCrosshairStyle(ch) {
    const el = this.el.cross;
    if (!el) return;
    if (el.dataset.chStyle !== ch.style) {
      el.dataset.chStyle = ch.style;
      el.classList.toggle('ch-dot', ch.style === 'dot');
      el.classList.toggle('ch-circle', ch.style === 'circle');
      el.classList.toggle('ch-tshape', ch.style === 'tshape');
    }
    el.style.setProperty('--ch-thickness', `${ch.thickness}px`);
    el.style.setProperty('--ch-length', `${ch.length}px`);
    el.style.setProperty('--ch-outline', ch.outline ? '1' : '0');
    el.classList.toggle('ch-nodot', !ch.centerDot);
  }

  /** Directional damage arc. `src` is a live position (attacker) or a fixed one (explosion). */
  damageFrom(src, amount = 20) {
    let w = this.wedges.get(src);
    if (!w) {
      const el = h('<div class="wedge"><svg viewBox="-160 -160 320 320" width="320" height="320"><defs><linearGradient id="dg" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff2b2b" stop-opacity="0"/><stop offset="1" stop-color="#ff3b30" stop-opacity="0.95"/></linearGradient></defs><path d="M -64 -128 A 143 143 0 0 1 64 -128 L 52 -104 A 116 116 0 0 0 -52 -104 Z" fill="url(#dg)"/><path d="M -60 -131 A 146 146 0 0 1 60 -131" stroke="#ffd2cc" stroke-opacity=".8" stroke-width="2" fill="none"/></svg></div>');
      this.el.damage.appendChild(el);
      w = { el, pos: src, t: 0 };
      this.wedges.set(src, w);
    }
    w.t = 1.6;
    w.k = Math.min(1, 0.55 + amount / 60);
  }

  killfeed(killer, victim, weapon, headshot, mine, type) {
    const g = this.game;
    const team = (a) => (g.mode.teams ? (a?.team === g.player.team ? 'ally' : 'enemy') : a === g.player ? 'ally' : 'enemy');
    const nm = (a) => `<span class="${team(a)}${a === g.player ? ' you' : ''}">${esc(a.name)}</span>`;
    const icon = type === 'grenade' ? '<b class="ic frag"></b>' : type === 'melee' ? '<b class="ic knife"></b>' : type === 'knock' ? '<b class="ic knock" title="Knocked down"></b>' : '';
    const row = h(`<div class="row ${mine ? 'mine' : ''}">
      ${killer ? nm(killer) : ''}
      <span class="wpn">${icon}${esc(weapon)}</span>${headshot ? '<span class="hs" title="Headshot"></span>' : ''}
      ${nm(victim)}</div>`);
    this.el.feed.prepend(row);
    this.feedRows.push({ el: row, t: 7 });
    while (this.el.feed.children.length > 5) this.el.feed.lastChild.remove();
  }

  /** Score tally line ("+100 ENEMY KILLED"); totals accumulate while lines keep coming. */
  score(text, pts) {
    if (this.tallyT <= 0) { this.tallySum = 0; this.el.tallyLines.innerHTML = ''; this.el.tallyName.textContent = ''; }
    this.tallySum += pts;
    this.tallyT = 2.6;
    this.game.matchStats.xp += pts;
    const line = h(`<div class="ln"><b>+${pts}</b><span>${esc(text)}</span></div>`);
    this.el.tallyLines.prepend(line);
    while (this.el.tallyLines.children.length > 4) this.el.tallyLines.lastChild.remove();
    const t = this.el.tallyTotal;
    t.textContent = `+${this.tallySum}`;
    t.classList.remove('bump'); void t.offsetWidth; t.classList.add('bump');
    this.el.tally.classList.add('on');
  }

  killConfirm(victim, headshot) {
    this.el.tallyName.innerHTML = `<i class="sk"></i>${esc(victim.name)}${headshot ? '<em>HEADSHOT</em>' : ''}`;
  }

  medal(key) {
    if (!MEDALS[key]) return;
    this.medalQueue.push(key);
  }

  _showMedal(key) {
    const m = MEDALS[key];
    const el = h(`<div class="medal t${m.tier}">${medalSvg(key, 72)}<div class="mt">${m.title}</div></div>`);
    this.el.medals.innerHTML = '';
    this.el.medals.appendChild(el);
    this.game.audio.ui('medal');
    this._medalEl = el; this._medalAge = 0;
  }

  streak(n) {
    this._streakN = n;
    const pips = [];
    const shown = Math.max(STREAK_UAV, n);
    for (let i = 0; i < Math.min(shown, 10); i++) pips.push(`<i class="${i < n ? 'on' : ''}${i === STREAK_UAV - 1 ? ' uav' : ''}"></i>`);
    this.el.streakPips.innerHTML = pips.join('');
    this.el.streak.classList.toggle('hot', n >= STREAK_UAV);
  }

  setVoiceIndicator(active, name = 'YOU') {
    const el = this.el.voiceComms;
    if (!el) return;
    el.style.display = active ? 'flex' : 'none';
    if (active) {
      const nameEl = el.querySelector('.vc-name');
      if (nameEl) nameEl.textContent = `VOICE: ${name}`;
    }
  }

  banner(big, small = '', dur = 2.5, cls = '') {
    const b = this.el.banner;
    this.bannerT = 0;
    if (!big) { b.innerHTML = ''; b.className = ''; return; }
    b.className = '';
    b.innerHTML = `<div class="big">${esc(big)}</div>${small ? `<div class="small">${esc(small)}</div>` : ''}`;
    void b.offsetWidth;
    b.className = `on ${cls}`;
    this.bannerT = dur > 0 ? dur + 0.45 : 0;
  }

  prompt(html) { if (this._prompt !== html) { this.el.prompt.innerHTML = html || ''; this._prompt = html; } }

  /** White-out from a nearby explosion (0..1), decays in update(). */
  flash(a) { this.flashV = Math.max(this.flashV, a); }
  flashbang(a) { this.flash(a); }

  onSpawn() {
    const f = this.el.spawnfade;
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    this.ghostHp = 100;
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const g = this.game, p = g.player, w = g.currentWeapon;
    // FPS counter.
    // Wall-clock based so it reports the real frame rate even when the sim step is clamped.
    const nowMs = performance.now();
    this.fpsT0 ??= nowMs; this.fpsFrames++;
    if (nowMs - this.fpsT0 > 500) {
      const info = g.renderer.renderer.info, secs = (nowMs - this.fpsT0) / 1000;
      const fps = this.fpsFrames / secs, scale = g.renderer.internalSize?.scale ?? g.renderer.dynScale ?? 1; // internal / output (FSR + dynamic res)
      this.el.fps.textContent = g.settings.fpsCounter
        ? `${Math.round(fps)} FPS · ${(1000 / fps).toFixed(1)} ms · ${Math.round(scale * 100)}% res · ${info.render.calls} draws` : '';
      this.el.fps.style.color = fps < 30 ? 'rgba(255,110,110,0.85)' : fps < 50 ? 'rgba(255,210,120,0.8)' : '';
      this.fpsT0 = nowMs; this.fpsFrames = 0;
    }
    if (this._whizT > 0) {
      this._whizT -= dt;
      if (this._whizT <= 0) this.el.whiz.style.opacity = '0';
    }
    if (this.fxDebugOn) this.updateFxDebug();

    // Health with a trailing "ghost" chunk that shows the damage just taken.
    const hpv = Math.max(0, p.health);
    this.ghostHp = hpv >= this.ghostHp ? hpv : Math.max(hpv, this.ghostHp - dt * (g.time - p.lastDamageTime > 0.5 ? 60 : 0));
    this._set(this.el.hp, 'hp', 'text', String(Math.ceil(hpv)));
    // Supply counts are drawn by the quick-slot widgets (updateInventory); there is no separate supplies label.
    this._set(this.el.hfill, 'hf', 'transform', `scaleX(${(hpv / p.maxHealth).toFixed(3)})`);
    this._set(this.el.hghost, 'hg', 'transform', `scaleX(${(this.ghostHp / p.maxHealth).toFixed(3)})`);
    const lowCls = p.health < 65 ? 'crit' : p.health < 100 ? 'low' : '';
    if (this._cache.hcls !== lowCls) { this._cache.hcls = lowCls; this.el.health.classList.toggle('low', lowCls === 'low'); this.el.health.classList.toggle('crit', lowCls === 'crit'); }
    this._set(this.el.stamina, 'st', 'transform', `scaleX(${(p.tacSprintTime / 4).toFixed(2)})`);
    const low = p.alive ? Math.max(0, 1 - p.health / 90) : 0;
    this._set(this.el.blood, 'bv', 'opacity', Math.max(low * 0.9, g.renderer.damagePulse * 0.6).toFixed(2));
    if (this.flashV > 0.001) this.flashV *= Math.exp(-dt * 2.2); else this.flashV = 0;
    this._set(this.el.flash, 'fl', 'opacity', this.flashV.toFixed(3));
    // UAV tag.
    this.el.streak.classList.toggle('uavon', g.uavTime > 0);
    this.el.mmWrap.classList.toggle('uavon', g.uavTime > 0);

    // Ammo.
    if (w) {
      const key = `${w.id}|${w.ammo}|${w.reserve}|${w.modeIndex}|${g.grenades}`;
      if (key !== this.lastAmmoKey) {
        const prevAmmo = this._prevAmmo;
        this.lastAmmoKey = key;
        this.el.wname.textContent = w.stats.name;
        this.el.mag.textContent = w.stats.meleeOnly ? '—' : w.ammo;
        this.el.reserve.textContent = w.stats.meleeOnly ? 'MELEE' : w.reserve;
        const ratio = w.stats.mag > 0 ? w.ammo / w.stats.mag : 1;
        this.el.mag.className = 'mag' + (w.stats.meleeOnly ? '' : w.ammo === 0 ? ' empty' : ratio <= 0.25 ? ' low' : '');
        if (!w.stats.meleeOnly && prevAmmo !== undefined && this._prevWid === w.id && w.ammo > prevAmmo + 1) { void this.el.mag.offsetWidth; this.el.mag.classList.add('refill'); }
        this._prevAmmo = w.ammo; this._prevWid = w.id;
        const m = w.mode;
        const pips = m === 'auto' ? 3 : m === 'burst' ? 2 : 1;
        this.el.mode.innerHTML = `${m.toUpperCase()}<span class="pips">${'<b></b>'.repeat(pips)}</span>`;
        const cap = Math.min(w.stats.mag, 60);
        let bh = '';
        if (!w.stats.meleeOnly && w.stats.mag <= 60) for (let i = 0; i < cap; i++) bh += `<b class="${i < w.ammo ? '' : 'spent'}"></b>`;
        this.el.bullets.innerHTML = bh;
        this.el.bullets.classList.toggle('thin', cap > 30);
        this.el.equip.innerHTML = `<span class="gr">${'<b class="ic frag"></b>'.repeat(g.grenades)}${'<b class="ic frag spent"></b>'.repeat(Math.max(0, 2 - g.grenades))}</span><kbd>G</kbd>`;
      }
      // Low ammo / reload hint under the crosshair.
      let warn = '';
      if (p.alive && w.state !== 'reload' && !w.stats.meleeOnly) {
        if (w.ammo === 0) warn = w.reserve > 0 ? 'RELOAD' : 'NO AMMO';
        else if (w.ammo / w.stats.mag <= 0.25 && w.stats.mag > 4) warn = w.reserve > 0 ? 'LOW AMMO' : 'LAST MAG';
      }
      if (this._cache.warn !== warn) {
        this._cache.warn = warn;
        this.el.ammoWarn.innerHTML = warn ? (warn === 'RELOAD' ? '<kbd>R</kbd>RELOAD' : warn) : '';
        this.el.ammoWarn.className = warn === 'RELOAD' || warn === 'NO AMMO' ? 'hot' : '';
      }
    }

    // Crosshair: spread to pixels.
    const cam = g.renderer.camera;
    if (w && p.alive) {
      const ch = g.hudLayout?.layout?.crosshair;
      const spread = g.currentSpread ?? 2;
      const px = (Math.tan(spread * DEG) / Math.tan((cam.fov * DEG) / 2)) * (innerHeight / 2);
      // Dynamic spread can be disabled in the crosshair studio; otherwise the gap tracks the real spread.
      const gap = ch?.dynamicSpread === false
        ? Math.round(Math.max(4, ch?.gap ?? 4))
        : Math.round(Math.max(4, px) * 2) / 2;
      if (gap !== this._crossGap) {
        this._crossGap = gap;
        this.el.cross.style.setProperty('--gap', `${gap}px`);
      }
      let op = 1 - Math.min(1, w.adsT * 2.2);
      if (p.sprinting || w.state === 'reload' || p.mantle) op *= 0.2;
      if (w.stats.cls === 'Sniper Rifle' && w.adsT < 0.5) op *= 0.6;
      if (ch) op *= clamp01(ch.opacity ?? 1);
      this._set(this.el.cross, 'xo', 'opacity', op.toFixed(2));
      // The crosshair studio owns the colour and the reticle style; the plain setting is the fallback.
      const color = ch?.color || g.settings.crosshairColor;
      this._set(this.el.cross, 'xc', '--xh', color);
      if (ch) this._applyCrosshairStyle(ch);
      const hm = ch?.hitMarkerColor;
      if (hm) this.el.hit.style.setProperty('--hm-color', hm);
      if (ch?.hitMarkerStyle && this.el.hit.dataset.style !== ch.hitMarkerStyle) {
        this.el.hit.dataset.style = ch.hitMarkerStyle;
        this.el.hit.classList.toggle('hm-x', ch.hitMarkerStyle === 'x');
        this.el.hit.classList.toggle('hm-dot', ch.hitMarkerStyle === 'dot');
      }
    } else this._set(this.el.cross, 'xo', 'opacity', '0');

    // Hitmarker fade.
    if (this.hitT > 0) {
      this.hitT -= dt;
      if (this.hitT <= 0) this.el.hit.classList.remove('on');
    }

    // Score tally + medals.
    if (this.tallyT > 0) {
      this.tallyT -= dt;
      if (this.tallyT <= 0) this.el.tally.classList.remove('on');
    }
    this.medalT -= dt;
    if (this._medalEl) {
      this._medalAge += dt;
      if (this._medalAge > 1.1) this._medalEl.classList.add('out');
      if (this._medalAge > 1.5) { this._medalEl.remove(); this._medalEl = null; }
    }
    // Kill feed + banner lifetimes run on game time (pausing freezes them).
    for (let i = this.feedRows.length - 1; i >= 0; i--) {
      const r = this.feedRows[i];
      r.t -= dt;
      if (r.t < 0.5) r.el.classList.add('out');
      if (r.t <= 0 || !r.el.isConnected) { r.el.remove(); this.feedRows.splice(i, 1); }
    }
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0.45) this.el.banner.classList.add('out');
      if (this.bannerT <= 0) { this.el.banner.innerHTML = ''; this.el.banner.className = ''; }
    }
    if (this.medalT <= 0 && this.medalQueue.length) { this._showMedal(this.medalQueue.shift()); this.medalT = 1.15; }

    // Damage arcs (relative to current yaw).
    for (const [k, wd] of this.wedges) {
      wd.t -= dt;
      if (wd.t <= 0 || !wd.pos) { wd.el.remove(); this.wedges.delete(k); continue; }
      const dx = wd.pos.x - p.position.x, dz = wd.pos.z - p.position.z;
      const ang = Math.atan2(dx, -dz);
      const rel = ang + p.yaw;
      wd.el.style.transform = `rotate(${rel.toFixed(3)}rad)`;
      wd.el.style.opacity = (Math.min(1, wd.t / 0.6) * wd.k).toFixed(2);
    }

    // Scope overlay.
    const scoped = w && w.stats.overlay && w.adsT > 0.85;
    this.el.scope.classList.toggle('on', !!scoped);
    if (scoped) {
      this.el.scope.style.opacity = Math.min(1, (w.adsT - 0.85) / 0.15);
      this._set(this.el.scopeZoom, 'zl', 'text', `${w.zoom()}×`);
      this.el.breath.style.width = `${(g.breath ?? 1) * 100}%`;
    }

    // Compass + heading.
    if (!this._cwOk) { const cw = $('#compass', this.root).clientWidth; if (cw) { this.compassW = cw; this._cwOk = true; } }
    const yawDeg = ((-p.yaw / DEG) % 360 + 360) % 360;
    this.el.compass.style.transform = `translateX(${(this.compassW / 2 - yawDeg * this.compassPxPerDeg).toFixed(1)}px)`;
    this._set(this.el.hdg, 'hd', 'text', String(Math.round(yawDeg) % 360).padStart(3, '0'));
    this.el.north.style.transform = `rotate(${p.yaw.toFixed(3)}rad)`;

    // Score + timer.
    const mode = g.mode;
    let a, b;
    if (mode.battleRoyale) {
      a = g.actors.filter((actor) => actor.alive).length;
      b = g.actors.filter((actor) => !actor.alive).length;
      this._set(this.el.lblA, 'la', 'text', 'ALIVE'); this._set(this.el.lblB, 'lb', 'text', 'ELIMINATED');
    } else if (mode.teams) {
      a = mode.score[p.team]; b = mode.score[1 - p.team];
      this._set(this.el.lblA, 'la', 'text', 'FRIENDLY'); this._set(this.el.lblB, 'lb', 'text', 'ENEMY');
    } else {
      let lead = null;
      for (const x of g.actors) if (x !== p && (!lead || x.stats.kills > lead.stats.kills)) lead = x;
      a = p.stats.kills; b = lead?.stats.kills ?? 0;
      this._set(this.el.lblA, 'la', 'text', 'YOU'); this._set(this.el.lblB, 'lb', 'text', lead ? lead.name.toUpperCase() : 'LEADER');
    }
    this._set(this.el.scoreA, 'sa', 'text', String(a));
    this._set(this.el.scoreB, 'sb', 'text', String(b));
    const scoreLimit = Math.max(1, mode.scoreLimit);
    this._set(this.el.progA, 'pa', 'transform', `scaleX(${Math.min(1, a / scoreLimit).toFixed(3)})`);
    this._set(this.el.progB, 'pb', 'transform', `scaleX(${Math.min(1, b / scoreLimit).toFixed(3)})`);
    const tl = Math.max(0, mode.timeLeft);
    this._set(this.el.timer, 'tm', 'text', `${Math.floor(tl / 60)}:${String(Math.floor(tl % 60)).padStart(2, '0')}`);
    this._set(this.el.timer, 'tc', 'color', tl < 60 ? 'var(--enemy)' : '');
    this._set(this.el.goal, 'gl', 'text', mode.battleRoyale ? `${mode.key.replace('br-', '').toUpperCase()} · ${mode.players || 51} OPERATORS` : mode.clashSquad ? `ROUND ${mode.round || 1} · FIRST TO 4` : `${mode.teams ? 'TDM' : 'FFA'} · ${mode.scoreLimit}`);

    // Death screen.
    const dead = !p.alive && g.deathInfo;
    if (dead) {
      const di = g.deathInfo;
      const d = this.el.death;
      if (!d.classList.contains('on')) {
        d.classList.add('on');
        this.el.deathfx.classList.add('on');
        const k = di.killer;
        const self = !k || k === p;
        d.querySelector('.by').textContent = self ? 'YOU DIED' : 'ELIMINATED BY';
        d.querySelector('.killer').textContent = self ? di.weapon : k.name;
        d.querySelector('.killer').className = 'killer' + (self ? ' self' : '');
        d.querySelector('.info').innerHTML = self ? '' : `<span>${esc(di.weapon)}</span>${di.headshot ? '<span class="hs">HEADSHOT</span>' : ''}<span>${Math.round(di.distance)} m</span>`;
        const khp = d.querySelector('.khp');
        khp.style.display = self ? 'none' : '';
        khp.querySelector('i').style.transform = `scaleX(${(di.killerHp || 0) / 100})`;
        khp.querySelector('b').textContent = di.killerHp || 0;
      }
      const total = g.constructor.RESPAWN_AUTO ?? 4.5, min = g.constructor.RESPAWN_MIN ?? 1.6;
      const elapsed = g.time - (g.deathTime ?? g.time);
      const isBrFinalDeath = g.mode.battleRoyale && !g.match?._brRedeployPending;
      d.querySelector('.dbar i').style.transform = `scaleX(${isBrFinalDeath ? 1 : Math.min(1, elapsed / total).toFixed(3)})`;
      d.querySelector('.dbar').classList.toggle('ready', !isBrFinalDeath && elapsed >= min);
      const dmsg = isBrFinalDeath
        ? 'ELIMINATED · NO RESPAWNS LEFT · RETURNING TO LOBBY…'
        : g.mode.battleRoyale
          ? (elapsed < min ? 'SECOND CHANCE REDEPLOYING…' : `<kbd>SPACE</kbd> PARACHUTE REDEPLOY (FINAL LIFE) · AUTO ${Math.max(0, total - elapsed).toFixed(0)}s`)
          : (elapsed < min ? 'DEPLOYING…' : `<kbd>SPACE</kbd> DEPLOY NOW · AUTO ${Math.max(0, total - elapsed).toFixed(0)}s`);
      this._set(d.querySelector('.dtxt'), 'dt', 'html', dmsg);
    } else if (this.el.death.classList.contains('on')) {
      this.el.death.classList.remove('on');
      this.el.deathfx.classList.remove('on');
    }
    this.root.classList.toggle('dead', !p.alive);

    // Ultra Clash Squad: knocked-down operator overlay (bleed-out clock + revive channel).
    const revive = g.ultraRevive;
    if (revive && revive.playerDowned) {
      const left = revive.timeLeft(p);
      const prog = revive.progressOf(p);
      this._set(this.el.dnSeconds, 'dns', 'text', String(Math.ceil(left)));
      if (this.el.dnBar) this.el.dnBar.style.transform = `scaleX(${(left / 30).toFixed(3)})`;
      const rescuer = revive.rescuerOf(p);
      this.el.dnRevive?.classList.toggle('active', prog > 0);
      if (this.el.dnRBar) this.el.dnRBar.style.transform = `scaleX(${prog.toFixed(3)})`;
      const label = this.el.dnRevive?.querySelector('.dn-revive-label');
      if (label) label.textContent = rescuer ? `${rescuer.name || 'SQUADMATE'} IS REVIVING YOU` : 'WAITING FOR A SQUADMATE';
      this.el.downed?.classList.toggle('urgent', left <= 10);
    } else if (this.el.downed && !this.el.downed.hidden) {
      this.setDowned(false);
    }

    // Keep the scoreboard live while held.
    if (this.el.sb.classList.contains('on') && (this._sbT = (this._sbT || 0) - dt) <= 0) { this._sbT = 0.5; this.scoreboard(true); }

    // Minimap at ~15 Hz wall-clock (it's a 2D canvas redraw; perf, docs/PERF.md).
    if (nowMs - (this._mmT ?? -1e9) >= 66) { this._mmT = nowMs; this.drawMinimap(); }
    // The tactical map is live while open: aircraft, squad and storm all track the real world.
    if (this.el.tacticalMapModal?.style.display === 'flex' && nowMs - (this._tmT ?? -1e9) >= 100) {
      this._tmT = nowMs; this.drawTacticalMap();
    }
  }

  drawMinimap() {
    const g = this.game, p = g.player, ctx = this.mm;
    const S = 360, R = 45; // metres radius
    const k = S / 2 / R;
    ctx.clearRect(0, 0, S, S);
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.rotate(p.yaw);
    ctx.translate(-p.position.x * k, -p.position.z * k);
    // Grid (10 m).
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1;
    ctx.beginPath();
    const gx0 = Math.floor((p.position.x - 70) / 10) * 10, gz0 = Math.floor((p.position.z - 70) / 10) * 10;
    for (let x = gx0; x < gx0 + 140; x += 10) { ctx.moveTo(x * k, (gz0) * k); ctx.lineTo(x * k, (gz0 + 140) * k); }
    for (let z = gz0; z < gz0 + 140; z += 10) { ctx.moveTo(gx0 * k, z * k); ctx.lineTo((gx0 + 140) * k, z * k); }
    ctx.stroke();
    // Level footprint.
    if (g.level?.minimapShapes) {
      for (const s of g.level.minimapShapes) {
        ctx.fillStyle = s.fill;
        ctx.save();
        ctx.translate(s.x * k, s.z * k);
        ctx.rotate(-s.rot || 0);
        ctx.fillRect(-s.w / 2 * k, -s.d / 2 * k, s.w * k, s.d * k);
        ctx.restore();
      }
    }
    // Actors.
    const uav = g.uavTime > 0;
    for (const a of g.actors) {
      if (!a.alive || a === p) continue;
      const ally = g.mode.teams && a.team === p.team;
      const firing = a.lastFiredTime !== undefined && g.time - a.lastFiredTime < 1.5 && !a.weapon?.stats.suppressed;
      if (!(ally || firing || uav)) continue;
      const x = a.position.x * k, z = a.position.z * k;
      if (ally) {
        ctx.save(); ctx.translate(x, z); ctx.rotate(-a.yaw);
        ctx.fillStyle = '#4cb5ff';
        ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = '#ff4d5a';
        ctx.beginPath(); ctx.arc(x, z, firing ? 7 : 6, 0, Math.PI * 2); ctx.fill();
        if (firing) { ctx.strokeStyle = 'rgba(255,77,90,0.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, z, 7 + (((g.time * 20) % 10 + 10) % 10), 0, Math.PI * 2); ctx.stroke(); }
      }
    }
    // Safe Zone & Shrinking Storm Ring on minimap
    if (g.zoneCircle?.active) {
      const zc = g.zoneCircle;
      // White designated safe zone
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc((zc.targetRadius ? zc.nextCenter.x : zc.center.x) * k, (zc.targetRadius ? zc.nextCenter.y : zc.center.y) * k, (zc.targetRadius || zc.currentRadius) * k, 0, Math.PI * 2);
      ctx.stroke();

      // Current collapsing storm wall
      ctx.strokeStyle = zc.isShrinking ? 'rgba(255, 120, 0, 0.95)' : 'rgba(0, 220, 255, 0.85)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(zc.center.x * k, zc.center.y * k, zc.currentRadius * k, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    // UAV sweep.
    if (uav) {
      const a = (g.time * 2.2) % (Math.PI * 2);
      const grd = ctx.createConicGradient ? ctx.createConicGradient(a - 0.6, S / 2, S / 2) : null;
      if (grd) {
        grd.addColorStop(0, 'rgba(255,77,90,0)'); grd.addColorStop(0.095, 'rgba(255,77,90,0.18)'); grd.addColorStop(0.1, 'rgba(255,77,90,0)'); grd.addColorStop(1, 'rgba(255,77,90,0)');
        ctx.fillStyle = grd; ctx.fillRect(0, 0, S, S);
      }
    }
    // FOV cone.
    const fov = 2 * Math.atan(Math.tan((g.renderer.camera.fov * DEG) / 2) * g.renderer.camera.aspect);
    const grd = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,255,255,0.16)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.moveTo(S / 2, S / 2);
    ctx.arc(S / 2, S / 2, S / 2, -Math.PI / 2 - fov / 2, -Math.PI / 2 + fov / 2); ctx.closePath(); ctx.fill();
    // Player arrow (always up).
    ctx.fillStyle = '#ffc83d';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(S / 2, S / 2 - 13); ctx.lineTo(S / 2 + 9, S / 2 + 10); ctx.lineTo(S / 2, S / 2 + 5); ctx.lineTo(S / 2 - 9, S / 2 + 10);
    ctx.closePath(); ctx.stroke(); ctx.fill();
  }

  scoreboard(on) {
    const sb = this.el.sb;
    sb.classList.toggle('on', on);
    this.root.classList.toggle('sbon', on);
    if (!on) return;
    const g = this.game, mode = g.mode, ms = g.matchStats;
    sb.classList.toggle('ffa', !mode.teams);
    sb.querySelector('.mname').innerHTML = `${esc(mode.name)}<span>${esc(g.level.name || '')}</span>`;
    sb.querySelector('.mtime').textContent = this.el.timer.textContent;
    const row = (a, i) => `<tr class="${a === g.player ? 'me' : ''} ${a.alive ? '' : 'dead'}"><td class="rk">${i + 1}</td><td class="nm">${esc(a.name)}${a.alive ? '' : '<i class="sk"></i>'}</td><td class="n">${a.stats.score}</td><td class="n">${a.stats.kills}</td><td class="n">${a.stats.deaths}</td><td class="n">${a.stats.assists}</td><td class="n">${(a.stats.kills / Math.max(1, a.stats.deaths)).toFixed(2)}</td><td class="n dim">${a.isPlayer ? '—' : a.ping}</td></tr>`;
    const head = '<tr><th></th><th>OPERATOR</th><th class="n">SCORE</th><th class="n">K</th><th class="n">D</th><th class="n">A</th><th class="n">K/D</th><th class="n">PING</th></tr>';
    const sorted = [...g.actors].sort((x, y) => y.stats.score - x.stats.score);
    let html;
    if (mode.teams) {
      const t = (team, cls, label) => `<div class="${cls}"><h3><span>${label}</span><b>${mode.score[team]}</b></h3><table>${head}${sorted.filter((a) => a.team === team).map(row).join('')}</table></div>`;
      html = t(g.player.team, 'ta', 'FRIENDLY') + t(1 - g.player.team, 'tb', 'ENEMY');
    } else html = `<div class="tf"><table>${head}${sorted.map(row).join('')}</table></div>`;
    sb.querySelector('.cols').innerHTML = html;
    const acc = ms.shots ? Math.round((ms.hits / ms.shots) * 100) : 0;
    sb.querySelector('.sbfoot').innerHTML = `<span>ACCURACY <b>${acc}%</b></span><span>HEADSHOTS <b>${ms.headshots}</b></span><span>BEST STREAK <b>${ms.bestStreak}</b></span><span>DAMAGE <b>${Math.round(ms.damage)}</b></span>`;
  }

  setAirdrop(active, altitude = 0, info = null) {
    if (!this.el.airdropHud) return;
    this.el.airdropHud.style.display = active ? 'flex' : 'none';
    if (!active) return;
    if (this.el.altNum) this.el.altNum.textContent = `${Math.max(0, Math.round(altitude))} M`;
    const phase = info?.phase || 'aircraft';
    let label = {
      aircraft: info?.pilotMode ? 'PILOT CONTROL · [P] AUTOPILOT' : 'C-130 INGRESS · [P] PILOT · [SPACE] JUMP',
      freefall: 'FREE FALL · STEER',
      chute: 'PARACHUTE · GLIDING',
      landing: 'TOUCHDOWN',
    }[phase] || 'AIRDROP';
    if (phase === 'aircraft' && info?.pilotMode) {
      const stallTxt = info.stalling ? ' · ⚠ STALL' : '';
      label = `IAS ${info.airspeed ?? 0} KT · THR ${info.throttle ?? 0}% · GEAR ${info.gear ? 'DN' : 'UP'}${info.flaps ? ' · FLAPS' : ''}${stallTxt}`;
    }
    if (this.el.adPhase) this.el.adPhase.textContent = label;
    if (this.el.adRemaining) this.el.adRemaining.textContent = info?.remaining ?? 0;
    if (this.el.btnJump) this.el.btnJump.style.display = (phase === 'aircraft' && !info?.pilotMode) ? '' : 'none';
    if (this.el.btnDeployChute) this.el.btnDeployChute.style.display = phase === 'freefall' ? '' : 'none';
    if (this.el.adTarget) {
      const t = info?.target;
      this.el.adTarget.textContent = t
        ? `DROP ZONE ${REGION_AT(t.x, t.z)} · ${Math.round(info.distance || 0)} M · RIGHT-CLICK MAP TO CLEAR`
        : (info?.pilotMode ? 'WASD PITCH/ROLL · Q/E RUDDER · SHIFT/C THROTTLE · G GEAR · B FLAPS · V CAM' : 'DROP ZONE: NOT SELECTED · OPEN MAP [M] AND CLICK A LOCATION');
    }
  }

  // ---------------- Tactical BR & Supplies System ----------------
  setChanneling(active, name = '', progress = 0, remaining = 0) {
    if (!this.el.healingBar) return;
    this.el.healingBar.style.display = active ? 'flex' : 'none';
    if (active) {
      if (this.el.hbTitle) this.el.hbTitle.textContent = name;
      if (this.el.hbTime) this.el.hbTime.textContent = `${remaining.toFixed(1)}s`;
      if (this.el.hbFill) this.el.hbFill.style.width = `${Math.round(progress * 100)}%`;
    }
  }

  updateInventory(supplies = {}) {
    if (this.el.qsMedkit) this.el.qsMedkit.textContent = supplies.medkit ?? 0;
    if (this.el.qsBandage) this.el.qsBandage.textContent = supplies.bandage ?? 0;
    if (this.el.qsArmor) this.el.qsArmor.textContent = supplies.armor ?? 0;
  }

  setWaveInfo(wave = 1, remaining = 0) {
    if (!this.el.brStatus) return;
    this.el.brStatus.style.display = 'flex';
    if (this.el.brWave) this.el.brWave.textContent = String(wave).padStart(2, '0');
    if (this.el.brSurvivors) this.el.brSurvivors.textContent = String(remaining);
  }

  setBRStats(alive = 0, eliminated = 0) {
    if (!this.el.brStatus) return;
    if (alive == null) { this.el.brStatus.style.display = 'none'; return; }
    this.el.brStatus.style.display = 'flex';
    if (this.el.brSurvivors) this.el.brSurvivors.textContent = String(alive);
    if (this.el.brWave) this.el.brWave.textContent = String(eliminated).padStart(2, '0');
  }

  setClashShop(active, credits = 0, seconds = 0, round = 1, score = [0, 0]) {
    const shop = this.el.clashShop;
    if (!shop) return;
    shop.hidden = !active;
    // Desktop: summon the in-match cursor so the shop is clickable without Alt. Mobile: the touch layer
    // must stand down or its joystick zone sits over the panel and eats every tap.
    this._syncModalInput();
    if (!active) return;
    shop.querySelector('[data-clash-credits]').textContent = String(Math.max(0, Math.floor(credits)));
    shop.querySelector('[data-clash-timer]').textContent = String(Math.max(0, Math.ceil(seconds)));
    shop.querySelector('[data-clash-round]').textContent = String(round);
    shop.querySelector('[data-clash-score]').textContent = `${score[0] || 0} — ${score[1] || 0}`;
  }

  /** True while a full-screen HUD panel owns the pointer (Clash shop, loot drawer, tactical map). */
  modalOpen() {
    const loot = this.el.lootDrawer;
    const map = this.el.tacticalMapModal;
    return !!(
      (this.el.clashShop && !this.el.clashShop.hidden)
      || (loot && loot.style.display === 'flex')
      || (map && map.style.display === 'flex')
    );
  }

  /** Route input to the panel: show the desktop cursor, hide the mobile touch layer. */
  _syncModalInput() {
    const open = this.modalOpen();
    this.game.input?.setUICursor?.(open, 'hud-modal');
    this.game.touchControls?.setSuppressed?.(open);
  }

  setZoneState(zoneData) {
    if (!this.el.brStatus || !zoneData) return;
    this.el.brStatus.style.display = 'flex';
    if (this.el.brZoneTimer) {
      const m = Math.floor(zoneData.timer / 60);
      const s = String(zoneData.timer % 60).padStart(2, '0');
      this.el.brZoneTimer.textContent = zoneData.isShrinking ? `COLLAPSE ${m}:${s}` : `${m}:${s}`;
    }
    if (this.el.brZoneBox) {
      this.el.brZoneBox.classList.toggle('shrinking', !!zoneData.isShrinking);
    }
  }

  setStormAlert(active, dist = 0) {
    if (!this.el.stormAlert) return;
    this.el.stormAlert.style.display = active ? 'flex' : 'none';
    if (active && this.el.saDist) {
      this.el.saDist.textContent = `${Math.max(1, dist)}M TO SAFETY`;
    }
  }

  showLootDrawer(contents = {}, onAction) {
    if (!this.el.lootDrawer) return;
    this._onLootAction = onAction;
    this.el.lootDrawer.style.display = 'flex';
    this.updateLootDrawer(contents);
    this._syncModalInput();
  }

  updateLootDrawer(contents = {}) {
    if (!this.el.ldItemsList) return;
    const items = [];
    // Weapon pickup is not implemented (lootSingle has no 'weapon' branch), so show the crate's weapon as
    // information only. A TAKE button here was a silent no-op that deleted contents.weapon but left a dead row.
    if (contents.weaponName) items.push({ key: 'weapon', label: contents.weaponName, icon: '🔫', count: 1, takeable: true });
    if (contents.medkit > 0) items.push({ key: 'medkit', label: 'Field Medkit', icon: '🩹+', count: contents.medkit });
    if (contents.bandage > 0) items.push({ key: 'bandage', label: 'Tactical Bandage', icon: '🩹', count: contents.bandage });
    if (contents.armor > 0) items.push({ key: 'armor', label: 'Armor Plate', icon: '🛡️', count: contents.armor });
    if (contents.ammo > 0) items.push({ key: 'ammo', label: 'Combat Rounds', icon: '📦', count: contents.ammo });
    if (contents.grenade > 0) items.push({ key: 'grenade', label: 'Frag Grenade', icon: '💣', count: contents.grenade });

    if (items.length === 0) {
      this.el.ldItemsList.innerHTML = '<p class="ld-empty">CRATE EMPTIED</p>';
      return;
    }

    this.el.ldItemsList.innerHTML = items.map((it) => `
      <div class="ld-item-row" data-loot-key="${it.key}">
        <span class="ld-icon">${it.icon}</span>
        <div class="ld-meta">
          <strong>${esc(it.label)}</strong>
          <small>QUANTITY: ${it.count}</small>
        </div>
        ${it.takeable === false ? '' : `<button type="button" class="btn-loot-take" data-take="${it.key}">TAKE</button>`}
      </div>
    `).join('');

    this.el.ldItemsList.querySelectorAll('[data-take]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this._onLootAction?.('take_item', b.dataset.take);
      });
    });
  }

  closeLootDrawer() {
    if (this.el.lootDrawer) this.el.lootDrawer.style.display = 'none';
    this._onLootAction = null;
    this._syncModalInput();
  }

  toggleTacticalMap(force) {
    if (!this.el.tacticalMapModal) return;
    const isVisible = this.el.tacticalMapModal.style.display === 'flex';
    const next = force !== undefined ? force : !isVisible;
    this.el.tacticalMapModal.style.display = next ? 'flex' : 'none';
    if (next) {
      this.drawTacticalMap();
    }
    this._syncModalInput();
  }

  _tacticalMapFrame() {
    const cv = this.el.tacticalMapCanvas;
    const W = cv.width, H = cv.height;
    const v = this.tacticalView;
    const b = this.game.level?.getMapBounds?.(this.game.selectedMap) || { minX: -60, maxX: 280, minZ: -160, maxZ: 160 };
    const minX = b.minX, maxX = b.maxX, minZ = b.minZ, maxZ = b.maxZ;
    const base = Math.min((W - 80) / (maxX - minX), (H - 80) / (maxZ - minZ));
    const s = base * v.zoom;
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    return {
      cv, W, H, minX, maxX, minZ, maxZ, base, s, v,
      toX: (wx) => W / 2 + (wx - cx) * s + v.panX,
      toY: (wz) => H / 2 + (wz - cz) * s + v.panY,
      from: (px, py) => ({ x: cx + (px - W / 2 - v.panX) / s, z: cz + (py - H / 2 - v.panY) / s }),
    };
  }

  _tacticalPick(px, py) {
    const f = this._tacticalMapFrame();
    const w = f.from(px, py);
    if (w.x < f.minX || w.x > f.maxX || w.z < f.minZ || w.z > f.maxZ) return null;
    return w;
  }

  drawTacticalMap() {
    const f = this._tacticalMapFrame();
    const { cv, W, H, base, s, toX, toY } = f;
    const ctx = cv.getContext('2d');
    const g = this.game, p = g.player, ad = g.airdrop;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0b1114'; ctx.fillRect(0, 0, W, H);

    // Island landmass + surrounding water. Extents match the playable BR ground exactly.
    const lx = toX(f.minX), ly = toY(f.minZ), lw = (f.maxX - f.minX) * s, lh = (f.maxZ - f.minZ) * s;
    ctx.fillStyle = '#10202a'; ctx.fillRect(lx - 22, ly - 22, lw + 44, lh + 44);
    const topo = g.selectedMap === 'ashfall' ? g.level?.ashfallWorld?.getTacticalMapCanvas?.() : null;
    if (topo) {
      ctx.drawImage(topo, lx, ly, lw, lh);
    } else {
      ctx.fillStyle = '#1a211e'; ctx.fillRect(lx, ly, lw, lh);
    }
    ctx.strokeStyle = 'rgba(122,158,166,0.55)'; ctx.lineWidth = 2; ctx.strokeRect(lx, ly, lw, lh);

    // Grid: adaptive cell size (240m on 2.4km Ashfall, 120m on 720m Airdrop Warzone)
    const step = (f.maxX - f.minX) > 1600 ? 240 : (f.maxX - f.minX) > 600 ? 120 : 40;
    ctx.lineWidth = 1;
    let col = 0;
    for (let x = f.minX; x <= f.maxX; x += step, col++) {
      const px = toX(x);
      ctx.strokeStyle = 'rgba(214,164,61,0.13)';
      ctx.beginPath(); ctx.moveTo(px, ly); ctx.lineTo(px, ly + lh); ctx.stroke();
      ctx.fillStyle = 'rgba(214,164,61,0.45)'; ctx.font = '700 12px Barlow Condensed, sans-serif';
      ctx.fillText(String.fromCharCode(65 + col), px + 4, ly - 8);
    }
    let row = 0;
    for (let z = f.minZ; z <= f.maxZ; z += step, row++) {
      const py = toY(z);
      ctx.strokeStyle = 'rgba(214,164,61,0.13)';
      ctx.beginPath(); ctx.moveTo(lx, py); ctx.lineTo(lx + lw, py); ctx.stroke();
      ctx.fillStyle = 'rgba(214,164,61,0.45)'; ctx.font = '700 12px Barlow Condensed, sans-serif';
      ctx.fillText(String(row + 1), lx - 18, py + 4);
    }

    // Roads: the same authored network that exists as asphalt in the playable world.
    ctx.strokeStyle = '#2d3a3c'; ctx.lineWidth = Math.max(2, 7 * s / base); ctx.lineCap = 'round';
    for (const [a, b] of ASHFALL_ROADS) {
      ctx.beginPath(); ctx.moveTo(toX(a[0]), toY(a[1])); ctx.lineTo(toX(b[0]), toY(b[1])); ctx.stroke();
    }

    // Region footprints (the ten named, explorable regions of Ashfall Island).
    for (const r of ASHFALL_REGIONS) {
      ctx.beginPath();
      ctx.ellipse(toX(r.x), toY(r.z), r.r * s, r.r * s * 0.82, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(112,126,94,0.13)'; ctx.fill();
      ctx.strokeStyle = 'rgba(214,164,61,0.32)'; ctx.lineWidth = 1; ctx.stroke();
    }

    // Building footprints from the live level data.
    if (g.level?.minimapShapes) {
      ctx.fillStyle = 'rgba(186,197,203,0.38)';
      for (const sh of g.level.minimapShapes) {
        ctx.save();
        ctx.translate(toX(sh.x), toY(sh.z));
        ctx.rotate(-sh.rot || 0);
        ctx.fillRect(-sh.w * s / 2, -sh.d * s / 2, sh.w * s, sh.d * s);
        ctx.restore();
      }
    }

    // Named locations.
    ctx.textAlign = 'center';
    if (g.selectedMap === 'ashfall') {
      for (const r of ASHFALL_REGIONS) {
        ctx.font = '700 13px Barlow Condensed, sans-serif';
        ctx.fillStyle = '#efc766';
        ctx.fillText(r.name, toX(r.x), toY(r.z) - 9);
      }
      ctx.font = '600 10px Barlow Condensed, sans-serif';
      ctx.fillStyle = 'rgba(220,228,224,0.65)';
      for (const lm of ASHFALL_LANDMARKS) ctx.fillText(lm.name, toX(lm.x), toY(lm.z) + 11);
    } else {
      for (const lm of BR_LANDMARKS) {
        ctx.font = '700 12px Barlow Condensed, sans-serif';
        ctx.fillStyle = '#efc766';
        ctx.fillText(`${lm.icon} ${lm.name}`, toX(lm.x), toY(lm.z) - 7);
      }
    }

    // Aircraft flight corridor + live aircraft marker: identical data to the 3D world.
    const path = ad?.getFlightPath?.() || [];
    if (path.length > 1) {
      ctx.setLineDash([9, 7]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(140,205,255,0.85)';
      ctx.beginPath(); ctx.moveTo(toX(path[0].x), toY(path[0].z));
      for (let i = 1; i < path.length; i++) ctx.lineTo(toX(path[i].x), toY(path[i].z));
      ctx.stroke(); ctx.setLineDash([]);
      const mid = path[Math.floor(path.length / 2)];
      ctx.fillStyle = 'rgba(170,215,255,0.9)'; ctx.font = '700 10px Barlow Condensed, sans-serif';
      ctx.fillText('FLIGHT ROUTE', toX(mid.x), toY(mid.z) - 8);
    }
    const plane = ad?.planePos;
    if (plane && ad.active) {
      const ax = toX(plane.x), ay = toY(plane.z);
      ctx.save(); ctx.translate(ax, ay);
      ctx.fillStyle = '#bfe4ff'; ctx.strokeStyle = '#0a1115'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(5, 8); ctx.lineTo(0, 4); ctx.lineTo(-5, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#bfe4ff'; ctx.font = '700 10px Barlow Condensed, sans-serif'; ctx.fillText('C-130', ax, ay - 15);
    }

    // Selected landing destination + waypoint line from the player.
    const target = ad?.landingTarget || this.waypoint;
    if (target) {
      const tx = toX(target.x), ty = toY(target.z);
      if (p?.alive) {
        ctx.setLineDash([4, 6]); ctx.lineWidth = 1.6; ctx.strokeStyle = 'rgba(255,200,61,0.65)';
        ctx.beginPath(); ctx.moveTo(toX(p.position.x), toY(p.position.z)); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.strokeStyle = '#ffc83d'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(tx, ty, 10, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(tx - 15, ty); ctx.lineTo(tx + 15, ty); ctx.moveTo(tx, ty - 15); ctx.lineTo(tx, ty + 15); ctx.stroke();
      ctx.fillStyle = '#ffc83d'; ctx.font = '700 11px Barlow Condensed, sans-serif';
      ctx.fillText(ad?.landingTarget ? `DROP · ${REGION_AT(target.x, target.z)}` : 'WAYPOINT', tx, ty - 18);
    }

    // Safe zone + collapsing storm wall.
    if (g.zoneCircle?.active) {
      const zc = g.zoneCircle;
      const nx = zc.targetRadius ? zc.nextCenter.x : zc.center.x;
      const nz = zc.targetRadius ? zc.nextCenter.y : zc.center.y;
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.arc(toX(nx), toY(nz), (zc.targetRadius || zc.currentRadius) * s, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = zc.isShrinking ? '#ff7700' : '#00d4ff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(toX(zc.center.x), toY(zc.center.y), zc.currentRadius * s, 0, Math.PI * 2); ctx.stroke();
    }

    // Care Packages & Ground Vehicles on tactical map
    if (g.mapLoot?.carePackages) {
      for (const cp of g.mapLoot.carePackages) {
        if (cp.opened) continue;
        const cx = toX(cp.x), cy = toY(cp.z);
        ctx.fillStyle = cp.landed ? '#ff4c24' : '#ffc83d';
        ctx.fillRect(cx - 5, cy - 5, 10, 10);
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.strokeRect(cx - 5, cy - 5, 10, 10);
      }
    }
    if (g.vehicles?.vehicles) {
      for (const v of g.vehicles.vehicles) {
        if (!v.root?.visible) continue;
        const vx = toX(v.position.x), vy = toY(v.position.z);
        ctx.fillStyle = 'rgba(130, 230, 190, 0.85)';
        ctx.fillRect(vx - 3, vy - 3, 6, 6);
      }
    }

    // Squad (blue) and firing / UAV-revealed hostiles (red) in the real world.
    const uav = g.uavTime > 0;
    for (const a of g.actors) {
      if (!a.alive || a === p) continue;
      if (a.brState === 'aircraft') continue;
      const ax = toX(a.position.x), ay = toY(a.position.z);
      const ally = g.mode.teams && a.team === p.team;
      if (ally) {
        ctx.save(); ctx.translate(ax, ay); ctx.rotate(-a.yaw);
        ctx.fillStyle = '#4cb5ff'; ctx.strokeStyle = '#07131c'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      } else {
        const firing = a.lastFiredTime !== undefined && g.time - a.lastFiredTime < 2.2 && !a.weapon?.stats?.suppressed;
        if (uav || firing) {
          ctx.fillStyle = '#ff4d5a';
          ctx.beginPath(); ctx.arc(ax, ay, 4.5, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // Player.
    if (p?.alive) {
      const px = toX(p.position.x), py = toY(p.position.z);
      ctx.save(); ctx.translate(px, py); ctx.rotate(-p.yaw);
      ctx.fillStyle = '#ffc83d'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(8, 8); ctx.lineTo(0, 4); ctx.lineTo(-8, 8); ctx.closePath(); ctx.stroke(); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#fff'; ctx.font = '700 11px Barlow Condensed, sans-serif'; ctx.fillText('YOU', px, py + 19);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(226,232,228,0.8)'; ctx.font = '600 11px Barlow Condensed, sans-serif';
    ctx.fillText(`ZOOM ${f.v.zoom.toFixed(1)}× · CLICK: SET DROP ZONE · DRAG: PAN · WHEEL: ZOOM · RIGHT-CLICK: RESET`, 14, H - 12);
  }
}
