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

async function boot() {
  if (errorBoxEl) errorBoxEl.style.display = 'none';
  if (loading) loading.classList.remove('is-finishing');

  try {
    await game.init((p, stage, detail) => {
      const value = Math.max(0, Math.min(100, Math.round(p * 100)));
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

  // Smooth cinematic transition into the game
  await new Promise((r) => setTimeout(r, 140));
  if (loading) {
    loading.classList.add('is-finishing');
    await new Promise((r) => setTimeout(r, 200));
    loading.style.transition = 'opacity 0.55s cubic-bezier(0.16, 1, 0.3, 1)';
    loading.style.opacity = '0';
    await new Promise((r) => setTimeout(r, 560));
    loading.remove();
  }

  game.multiplayer = new Multiplayer(game);
  game.touchControls = new TouchControls(game);
  const menu = new Menu(game);
  game.menu = menu;
  menu.open(false);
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
  game.input.onLockChange = (locked) => {
    menu.clickToPlay.style.display = 'none';
    if (!locked && game.started && game.match.state === 'live' && !menu.isOpen) {
      if (game.input.touchActive) return;
      game.paused = true;
      menu.open(true);
    }
  };

  canvas.addEventListener('click', () => {
    if (game.input.touchActive) return;
    if (game.started && !game.paused && !game.input.locked) game.input.lock();
  });

  addEventListener('beforeunload', () => saveSettings(settings));

  let last = performance.now();
  const FRAME_BUDGET = 1000 / 60;
  // Cap at 60 Hz without quantising to every Nth rAF. Comparing `now - last` against the exact budget dropped
  // frames on 60 Hz panels (16.6 ms timestamps) and on irregular compositor cadences; this deadline tolerates
  // 0.5 ms of vsync jitter, accepts every frame up to 60 Hz, and spends leftover time on high-refresh displays.
  let nextFrame = 0; // accept the first rAF immediately: its timestamp may predate a long init
  const frameErrors = new Set();
  const frame = (now) => {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    if (!window.__qaFixedDt) {
      if (now + 0.5 < nextFrame) return;
      nextFrame = Math.max(nextFrame + FRAME_BUDGET, now - 0.5);
    }
    const raw = Math.max(0, (now - last) / 1000);
    const dt = window.__qaFixedDt ?? Math.min(0.1, raw);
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
}

boot();
