import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/barlow-condensed/600.css';
import './ui/hud.css';
import { Game } from './game/Game.js';
import { Multiplayer } from './game/Multiplayer.js';
import { Menu, loadSettings, saveSettings } from './ui/Menu.js';
import { TouchControls } from './ui/TouchControls.js';
import pkg from '../package.json';

const settings = loadSettings();
const canvas = document.getElementById('game');
const loading = document.getElementById('loading');

// Loading screen UI references
const barFill = document.getElementById('loaderBarFill');
const progressTrack = document.getElementById('loaderProgressTrack');
const percentEl = document.getElementById('loaderPercent');
const stageTextEl = document.getElementById('loaderStageText');
const stageDetailEl = document.getElementById('loaderStageDetail');
const tipTextEl = document.getElementById('loaderTipText');
const errorBoxEl = document.getElementById('loaderErrorBox');
const errorMsgEl = document.getElementById('loaderErrorMsg');
const btnRetryEl = document.getElementById('btnRetryInit');
const categoryEl = document.getElementById('loaderCategory');
const connEl = document.getElementById('loaderConn');
const connTextEl = document.getElementById('loaderConnText');
const versionEl = document.getElementById('loaderVersion');
const buildEl = document.getElementById('loaderBuild');
const techEl = document.getElementById('loaderTechInfo');
const serverEl = document.getElementById('loaderServerStatus');
const cineImg = document.getElementById('cineImg');

// Build identity from the actual package manifest.
if (versionEl) versionEl.textContent = `VER ${pkg.version}`;
if (buildEl) buildEl.textContent = pkg.version;

// Cinematic key art: fade in when decoded; fall back to the dark grade if absent.
if (cineImg && loading) {
  if (cineImg.complete && cineImg.naturalWidth > 0) cineImg.classList.add('ready');
  else cineImg.addEventListener('load', () => cineImg.classList.add('ready'), { once: true });
  cineImg.addEventListener('error', () => loading.classList.add('no-art'), { once: true });
}

// Connection status: honest navigator state, kept live during the whole load.
function updateConnStatus() {
  const online = navigator.onLine;
  if (connEl) connEl.classList.toggle('offline', !online);
  if (connTextEl) connTextEl.textContent = online ? 'ONLINE' : 'OFFLINE';
  if (serverEl) serverEl.textContent = online ? 'SERVICES · STANDBY' : 'SERVICES · OFFLINE';
}
updateConnStatus();
addEventListener('online', updateConnStatus);
addEventListener('offline', updateConnStatus);

// Technical status: real GPU/WebGL capability, probed once and released immediately.
(function probeTechInfo() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) {
      if (techEl) techEl.textContent = 'WEBGL UNAVAILABLE';
      return;
    }
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    let name = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    if (typeof name === 'string') {
      name = name.replace(/ANGLE \((.+?)\).*/, '$1').replace(/(Direct3D.*?)( vs .*)?$/i, '$1');
      if (name.length > 40) name = name.slice(0, 39) + '…';
    } else {
      name = 'GPU';
    }
    if (techEl) techEl.textContent = `${gl instanceof WebGL2RenderingContext ? 'WEBGL 2' : 'WEBGL 1'} · ${name}`;
    gl.getExtension('WEBGL_lose_context')?.loseContext(); // release the probe context
  } catch (_) {
    if (techEl) techEl.textContent = 'WEBGL 2';
  }
})();

// Category label derived from the real initialization stage reported by Game.init().
const STAGE_CATEGORY = [
  [/^INITIALIZING GAME ENGINE/, 'ENGINE'],
  [/^LOADING GAME ASSETS/, 'ASSETS'],
  [/^LOADING PLAYER DATA/, 'PROFILE'],
  [/^PREPARING ENVIRONMENT/, 'WORLD'],
  [/^INITIALIZING GAME SYSTEMS/, 'SYSTEMS'],
  [/^FINALIZING/, 'DEPLOYMENT'],
];
function setCategory(stage) {
  if (!categoryEl) return;
  categoryEl.textContent = STAGE_CATEGORY.find(([re]) => re.test(stage || ''))?.[1] || 'SYSTEM BOOT';
}

const TIPS = [
  'Explore the battlefield before engaging.',
  'Stay aware of your surroundings at all times.',
  'Teamwork improves your chances of victory.',
  'Learn the map and discover high-ground strategic locations.',
  'Switch between First-Person [1P] and Over-The-Shoulder [2P] anytime with [P] or [X].',
  'Double-tap Shift to tactical sprint, then press C to slide behind cover.',
  'Wood, plaster, and thin sheet metal can be penetrated by rifle rounds.',
  'Four kills without dying calls in a tactical UAV scanner.',
  'Tactical reloads keep a live round chambered and are faster than dry reloads.',
  'Bots listen for footsteps and gunfire. Walk with Alt or crouch to remain silent.',
  'In 2P shooting mode, your character equips the Hero Operative armor and custom rifle.',
];

let tipIndex = Math.floor(Math.random() * TIPS.length);
if (tipTextEl) tipTextEl.textContent = TIPS[tipIndex];

let tipTimer = null;
function startTipRotation() {
  if (tipTimer) clearInterval(tipTimer);
  tipTimer = setInterval(() => {
    if (!tipTextEl) return;
    tipTextEl.classList.add('fading');
    setTimeout(() => {
      tipIndex = (tipIndex + 1) % TIPS.length;
      tipTextEl.textContent = TIPS[tipIndex];
      tipTextEl.classList.remove('fading');
    }, 350);
  }, 4200);
}

function stopTipRotation() {
  if (tipTimer) {
    clearInterval(tipTimer);
    tipTimer = null;
  }
}

startTipRotation();

let game = new Game(canvas, settings);
window.__game = game;

/**
 * Single short cross-fade for the loader. The previous path waited 140 + 200 + 560 ms *after* init had already
 * reported 100%, with the opaque loader still covering a canvas that had not drawn a frame yet.
 */
async function dismissLoader() {
  if (!loading) return;
  loading.classList.add('is-finishing');
  loading.style.transition = 'opacity 0.4s cubic-bezier(0.16, 1, 0.3, 1)';
  // rAF is the honest "a frame is on screen" signal, but it never fires in a hidden tab, so always fall back.
  const nextFrame = (fallbackMs) => new Promise((resolve) => {
    let done = false;
    const go = () => { if (!done) { done = true; resolve(); } };
    requestAnimationFrame(() => requestAnimationFrame(go));
    setTimeout(go, fallbackMs);
  });
  await nextFrame(400);
  loading.style.opacity = '0';
  await Promise.race([
    new Promise((r) => loading.addEventListener('transitionend', r, { once: true })),
    new Promise((r) => setTimeout(r, 500)),
  ]);
  loading.remove();
  window.__perf?.mark('loader dismissed');
}

async function boot() {
  if (errorBoxEl) errorBoxEl.style.display = 'none';
  if (loading) loading.classList.remove('is-finishing');

  try {
    await game.init((p, stage, detail) => {
      // The last 4% is the device warm-up in boot() (see below): engine init reports 1.0, but the loader is not
      // actually done until the shaders are compiled.
      const value = Math.max(0, Math.min(96, Math.round(p * 100)));
      if (barFill) barFill.style.width = `${value}%`;
      if (percentEl) percentEl.textContent = String(value);
      if (progressTrack) progressTrack.setAttribute('aria-valuenow', String(value));
      if (stageTextEl && stage) stageTextEl.textContent = stage;
      if (stageDetailEl && detail) stageDetailEl.textContent = detail;
      setCategory(stage);
    });
  } catch (e) {
    console.error('Game initialization failed:', e);
    stopTipRotation();
    if (stageTextEl) stageTextEl.textContent = 'INITIALIZATION ERROR';
    if (stageDetailEl) stageDetailEl.textContent = e.message || 'Check network connection or graphics drivers.';
    setCategory('FAULT');
    if (errorBoxEl) {
      errorBoxEl.style.display = 'flex';
      if (errorMsgEl) errorMsgEl.textContent = e.message || 'Initialization encountered a problem.';
    }
    if (btnRetryEl) {
      btnRetryEl.onclick = () => {
        errorBoxEl.style.display = 'none';
        if (barFill) barFill.style.width = '0%';
        if (percentEl) percentEl.textContent = '0';
        if (progressTrack) progressTrack.setAttribute('aria-valuenow', '0');
        if (stageTextEl) stageTextEl.textContent = 'INITIALIZING GAME ENGINE';
        if (stageDetailEl) stageDetailEl.textContent = 'Retrying engine initialization...';
        setCategory('SYSTEM BOOT');
        startTipRotation();
        boot();
      };
    }
    return;
  }

  // Ensure full 100% completion is shown smoothly
  if (barFill) barFill.style.width = '100%';
  if (percentEl) percentEl.textContent = '100';
  if (progressTrack) progressTrack.setAttribute('aria-valuenow', '100');
  if (stageTextEl) stageTextEl.textContent = 'FINALIZING';
  if (stageDetailEl) stageDetailEl.textContent = 'Deployment ready. Welcome to Atomic Frontline.';
  setCategory('DEPLOYMENT');

  stopTipRotation();

  // Everything the first interactive frame needs is built now, BEFORE the loader is dismissed: previously the
  // loader was removed first and Multiplayer/TouchControls/Menu (plus their DOM) were created afterwards, so the
  // screen stayed blank until all of that had run.
  game.multiplayer = new Multiplayer(game);
  game.touchControls = new TouchControls(game);
  const menu = new Menu(game);
  game.menu = menu;
  menu.open(false);
  game.perf?.mark('menu ready');

  // Device warm-up. The first drawn frame compiles every shader the menu camera can see; on this ANGLE/D3D11
  // iGPU that was 95 programs ≈ 28–34 s, and it used to happen *after* the loader was gone, so the screen simply
  // froze. Paying it here keeps the bar and the stage text moving and lets the menu appear the instant the loader
  // fades. (It must run after menu.open(): the menu positions the camera, and anything outside that frustum is not
  // compiled by these draws.)
  await game.warmShaders((ratio) => {
    const pct = 96 + Math.round(ratio * 4);
    if (barFill) barFill.style.width = `${pct}%`;
    if (percentEl) percentEl.textContent = String(pct);
    if (progressTrack) progressTrack.setAttribute('aria-valuenow', String(pct));
    if (stageTextEl) stageTextEl.textContent = 'FINALIZING';
    if (stageDetailEl) stageDetailEl.textContent = `Compiling shaders for this device… ${Math.round(ratio * 100)}%`;
    setCategory('DEPLOYMENT');
  });

  if (barFill) barFill.style.width = '100%';
  if (percentEl) percentEl.textContent = '100';
  if (progressTrack) progressTrack.setAttribute('aria-valuenow', '100');
  if (stageDetailEl) stageDetailEl.textContent = 'Deployment ready. Welcome to Atomic Frontline.';

  game.finishStartup();

  game.onMatchEnd = (result) => {
    game.paused = true;
    game.input.unlock();
    game.hud.banner(
      result,
      game.mode.teams ? `${game.mode.score[game.player.team]} — ${game.mode.score[1 - game.player.team]}` : '',
      4,
      result === 'VICTORY' ? 'ally' : result === 'DEFEAT' ? 'enemy' : ''
    );
    game.audio.ui(result === 'VICTORY' ? 'streak' : 'medal');
    setTimeout(() => {
      game.started = false;
      game.hud.show(false);
      menu.showEnd(result);
    }, 2500);
  };

  // Pointer lock handling
  let hadActiveLock = false;
  game.input.onLockChange = (locked) => {
    menu.clickToPlay.style.display = 'none';
    if (locked) {
      hadActiveLock = true;
      if (game.started && game.paused && !menu.isOpen) {
        game.paused = false;
      }
    } else if (hadActiveLock && game.started && game.match.state === 'live' && !menu.isOpen) {
      if (game.input.touchActive) return;
      hadActiveLock = false;
      game.paused = true;
      menu.open(true);
    }
  };

  canvas.addEventListener('click', () => {
    if (game.input.touchActive) return;
    if (game.started) {
      if (game.paused && !menu.isOpen) game.paused = false;
      if (!game.input.locked) game.input.lock();
    }
  });

  addEventListener('beforeunload', () => saveSettings(settings));

  let last = performance.now();
  const frameErrors = new Set();
  const frame = (now) => {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const raw = Math.max(0, (now - last) / 1000);
    const dt = window.__qaFixedDt ?? Math.min(0.05, Math.max(0.001, raw));
    last = now;
    try {
      game.touchControls?.update();
      game.update(dt);
    } catch (e) {
      const key = e?.message;
      if (!frameErrors.has(key)) {
        frameErrors.add(key);
        console.error(e);
      }
      game.input.endFrame();
    }
  };
  requestAnimationFrame(frame);

  // Dismiss only after a real frame has been drawn underneath the loader, so the reveal is never a black gap.
  dismissLoader();
}

boot();
