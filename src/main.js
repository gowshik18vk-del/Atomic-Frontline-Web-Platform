import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/barlow-condensed/600.css';
import './ui/hud.css';
import { Game } from './game/Game.js';
import { Multiplayer } from './game/Multiplayer.js';
import { Menu, loadSettings, saveSettings } from './ui/Menu.js';
import { TouchControls } from './ui/TouchControls.js';

const settings = loadSettings();
const canvas = document.getElementById('game');
const loading = document.getElementById('loading');

// UI references for AAA loading screen
const barFill = document.getElementById('loaderBarFill');
const progressTrack = document.getElementById('loaderProgressTrack');
const percentEl = document.getElementById('loaderPercent');
const stageTextEl = document.getElementById('loaderStageText');
const stageDetailEl = document.getElementById('loaderStageDetail');
const tipTextEl = document.getElementById('loaderTipText');
const errorBoxEl = document.getElementById('loaderErrorBox');
const errorMsgEl = document.getElementById('loaderErrorMsg');
const btnRetryEl = document.getElementById('btnRetryInit');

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

  try {
    await game.init((p, stage, detail) => {
      const value = Math.max(0, Math.min(100, Math.round(p * 100)));
      if (barFill) barFill.style.width = `${value}%`;
      if (percentEl) percentEl.textContent = String(value);
      if (progressTrack) progressTrack.setAttribute('aria-valuenow', String(value));
      if (stageTextEl && stage) stageTextEl.textContent = stage;
      if (stageDetailEl && detail) stageDetailEl.textContent = detail;
    });
  } catch (e) {
    console.error('Game initialization failed:', e);
    stopTipRotation();
    if (stageTextEl) stageTextEl.textContent = 'INITIALIZATION ERROR';
    if (stageDetailEl) stageDetailEl.textContent = e.message || 'Check network connection or graphics drivers.';
    if (errorBoxEl) {
      errorBoxEl.style.display = 'flex';
      if (errorMsgEl) errorMsgEl.textContent = e.message || 'INITIALIZATION ENCOUNTERED A PROBLEM';
    }
    if (btnRetryEl) {
      btnRetryEl.onclick = () => {
        errorBoxEl.style.display = 'none';
        if (barFill) barFill.style.width = '0%';
        if (percentEl) percentEl.textContent = '0';
        if (stageTextEl) stageTextEl.textContent = 'INITIALIZING GAME ENGINE';
        if (stageDetailEl) stageDetailEl.textContent = 'Retrying engine initialization...';
        startTipRotation();
        boot();
      };
    }
    return;
  }

  // Ensure full 100% completion is shown smoothly
  if (barFill) barFill.style.width = '100%';
  if (percentEl) percentEl.textContent = '100%';
  if (stageTextEl) stageTextEl.textContent = 'FINALIZING';
  if (stageDetailEl) stageDetailEl.textContent = 'Deployment ready. Welcome to Atomic Frontline.';

  stopTipRotation();

  // Smooth cinematic transition to the game lobby
  await new Promise((r) => setTimeout(r, 120));
  if (loading) {
    loading.style.transition = 'opacity 0.4s cubic-bezier(0.16, 1, 0.3, 1)';
    loading.style.opacity = '0';
    await new Promise((r) => setTimeout(r, 400));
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
