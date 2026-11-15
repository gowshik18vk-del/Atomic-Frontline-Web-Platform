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
const bar = loading.querySelector('.bar i');
const progressBar = loading.querySelector('.bar');
const percent = loading.querySelector('.percent');
const msg = loading.querySelector('.msg');
const loadingVideo = loading.querySelector('.loader-film');
const loaderStartedAt = performance.now();
const TIPS = [
  'Double-tap Shift to tactical sprint, then press C to slide.',
  'Press Space at a waist-high wall to vault without losing speed.',
  'Wood, plaster and thin metal can be shot through. Concrete cannot.',
  'Four kills without dying calls in a UAV.',
  'Tactical reloads keep a round chambered and are faster.',
  'Bots hear footsteps and gunfire. Walk with Alt or crouch to move quietly.',
  'Switch between First-Person [1P] and Over-The-Shoulder [2P] anytime with [P] or [X].',
];
loading.querySelector('.tip').textContent = 'TIP · ' + TIPS[(Math.random() * TIPS.length) | 0];
loadingVideo?.play().catch(() => {});

const game = new Game(canvas, settings);
window.__game = game; // debugging / automated playtests

async function boot() {
  try {
    await game.init((p, label) => {
      const value = Math.max(0, Math.min(100, Math.round(p * 100)));
      bar.style.width = `${value}%`;
      percent.textContent = String(value).padStart(2, '0');
      progressBar.setAttribute('aria-valuenow', String(value));
      if (label) msg.textContent = String(label).split('/').pop().replace(/\.(glb|gltf|jpg|hdr|ogg)$/, '');
    });
  } catch (e) {
    console.error(e);
    msg.textContent = 'Failed to load: ' + e.message;
    return;
  }

  // Assets are loaded — immediate, fast transition to main menu
  loading.classList.add('fading');
  await new Promise((r) => setTimeout(r, 40));
  loading.remove();
  game.multiplayer = new Multiplayer(game);
  game.touchControls = new TouchControls(game);
  const menu = new Menu(game);
  game.menu = menu;
  menu.open(false);
  game.finishStartup();

  game.onMatchEnd = (result) => {
    game.paused = true;
    game.input.unlock();
    game.hud.banner(result, game.mode.teams ? `${game.mode.score[game.player.team]} — ${game.mode.score[1 - game.player.team]}` : '', 4, result === 'VICTORY' ? 'ally' : result === 'DEFEAT' ? 'enemy' : '');
    game.audio.ui(result === 'VICTORY' ? 'streak' : 'medal');
    setTimeout(() => { game.started = false; game.hud.show(false); menu.showEnd(result); }, 2500);
  };

  // Pointer lock handling: losing lock pauses (Esc on desktop; touch uses dedicated pause button).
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
  // Gunsmith selections are pre-match only; live matches keep the locked loadout.
  addEventListener('beforeunload', () => saveSettings(settings));

  let last = performance.now();
  const FRAME_BUDGET = 1000 / 60; // keep uncapped high-refresh displays from running the GPU flat out
  const frameErrors = new Set();
  const frame = (now) => {
    // QA harness hook: fixed simulation step so headless tests are deterministic and fast.
    requestAnimationFrame(frame);
    if (document.hidden || (now - last < FRAME_BUDGET && !window.__qaFixedDt)) return;
    const raw = Math.max(0, (now - last) / 1000);
    // Real-time down to 10 fps (below that the game slows rather than tunnelling); no slow-mo at 20–60 fps.
    const dt = window.__qaFixedDt ?? Math.min(0.1, raw);
    last = now;
    // Never let one bad frame kill the loop; report each distinct error once.
    try {
      game.touchControls?.update();
      game.update(dt);
    } catch (e) {
      const key = e?.message;
      if (!frameErrors.has(key)) { frameErrors.add(key); console.error(e); }
      game.input.endFrame();
    }
  };
  requestAnimationFrame(frame);
}
boot();
