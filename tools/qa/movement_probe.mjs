// End-to-end movement/sprint probe through the REAL input path:
// menu start action -> DOM keydown/keyup -> Game.update -> Player.update.
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';

const URL = 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message).slice(0, 500)));

await page.addInitScript(() => {
  Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true });
  window.__qaFixedDt = 1 / 60; // deterministic at 60 Hz; real loop still owns rAF
});

await page.goto(URL, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 300000 });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 }).catch(() => {});
await page.waitForTimeout(1500);

// Headless reports webdriver=true at construction time, so auto quality never applied. Re-apply now.
await page.evaluate(() => {
  const g = window.__game;
  try { g.renderer.autoQuality?.(); } catch (e) { console.warn('autoQuality', e); }
  try { g.applySettings?.(g.settings); } catch (e) { console.warn('applySettings', e); }
});

const readState = () => page.evaluate(() => {
  const g = window.__game, p = g.player;
  return {
    started: g.started, paused: g.paused, live: g.match.state,
    mode: g.mode.key, map: g.selectedMap,
    pos: { x: +p.position.x.toFixed(3), y: +p.position.y.toFixed(3), z: +p.position.z.toFixed(3) },
    speed: +Math.hypot(p.velocity.x, p.velocity.z).toFixed(3),
    sprinting: p.sprinting, alive: p.alive, grounded: p.grounded,
    locked: g.input.locked, menuOpen: g.menu.isOpen,
    down: [...g.input.down],
  };
});

const startVia = async (act, map) => {
  await page.evaluate(({ act, map }) => {
    const g = window.__game;
    g.selectedMap = map;
    g.menu.action(act);
  }, { act, map });
  await page.waitForTimeout(1200);
};

const drive = async (keys, ms) => {
  for (const k of keys) await page.keyboard.down(k);
  await page.waitForTimeout(ms);
  const mid = await readState();
  for (const k of keys) await page.keyboard.up(k);
  await page.waitForTimeout(150);
  const end = await readState();
  return { mid, end };
};

const results = {};

// --- 1. Real menu path: Team Deathmatch on Dockyard -------------------------
await startVia('tdm', 'dockyard');
const base = await readState();
const walk = await drive(['w'], 1000);
results.tdm = {
  before: base,
  afterWalk: walk.mid,
  walkDelta: +Math.hypot(walk.mid.pos.x - base.pos.x, walk.mid.pos.z - base.pos.z).toFixed(2),
  afterRelease: walk.end,
};

// --- 2. Sprint via real Shift+W --------------------------------------------
const preSprint = await readState();
const sprint = await drive(['w', 'Shift'], 1200);
results.sprint = {
  after: sprint.mid,
  sprintDelta: +Math.hypot(sprint.mid.pos.x - preSprint.pos.x, sprint.mid.pos.z - preSprint.pos.z).toFixed(2),
  speed: sprint.mid.speed,
  sprinting: sprint.mid.sprinting,
  afterRelease: sprint.end,
};

// --- 3. Pointer lock + mouse look via a real canvas click ------------------
await page.evaluate(() => { window.__game.paused = false; });
await page.locator('canvas').first().click({ position: { x: 640, y: 400 } }).catch(() => {});
await page.waitForTimeout(350);
const preLook = await page.evaluate(() => ({ yaw: window.__game.player.yaw, pitch: window.__game.player.pitch, locked: window.__game.input.locked }));
await page.mouse.move(740, 400);
await page.waitForTimeout(250);
const postLook = await page.evaluate(() => ({ yaw: window.__game.player.yaw, pitch: window.__game.player.pitch, locked: window.__game.input.locked }));
results.look = { preLook, postLook, yawDelta: +(postLook.yaw - preLook.yaw).toFixed(4) };

// --- 4. Strike Squad / Clash Squad start path (reported broken mode) -------
results.strikeSquad = await page.evaluate(() => {
  const g = window.__game;
  // Reproduce a fresh deploy into the Strike Squad (Clash Squad) mode key.
  g.started = false; g.paused = true; g.match.state = 'idle'; g.input.clear();
  let err = null;
  try { g.startMatch('strike-squad', 'dockyard'); }
  catch (e) { err = e.message; }
  return { err, started: g.started, paused: g.paused, state: g.match.state, mode: g.mode.key, alive: g.player.alive };
});
await page.waitForTimeout(1200);
const ssBase = await readState();
const ssWalk = await drive(['w'], 900);
results.strikeSquad.before = ssBase;
results.strikeSquad.afterWalk = ssWalk.mid;
results.strikeSquad.walkDelta = +Math.hypot(ssWalk.mid.pos.x - ssBase.pos.x, ssWalk.mid.pos.z - ssBase.pos.z).toFixed(2);
const ssPreSprint = await readState();
const ssSprint = await drive(['w', 'Shift'], 1100);
results.strikeSquad.sprint = {
  speed: ssSprint.mid.speed,
  sprinting: ssSprint.mid.sprinting,
  delta: +Math.hypot(ssSprint.mid.pos.x - ssPreSprint.pos.x, ssSprint.mid.pos.z - ssPreSprint.pos.z).toFixed(2),
};

console.log(JSON.stringify(results, null, 2));
console.log('CONSOLE_ERRORS', JSON.stringify(errors.slice(0, 15)));

const checks = {
  walkMoves: results.tdm.walkDelta > 0.5 && results.tdm.afterWalk.speed > 2,
  sprintFaster: results.sprint.sprinting && results.sprint.speed > results.tdm.afterWalk.speed * 1.08,
  mouseLook: Math.abs(results.look.yawDelta) > 1e-4 && results.look.postLook.locked,
  strikeSquadDeploys: results.strikeSquad.err === null && results.strikeSquad.started && !results.strikeSquad.paused && results.strikeSquad.state === 'live',
  strikeSquadMoves: results.strikeSquad.walkDelta > 0.5 && results.strikeSquad.afterWalk.speed > 2,
  strikeSquadSprints: results.strikeSquad.sprint.sprinting && results.strikeSquad.sprint.speed > results.strikeSquad.afterWalk.speed * 1.08,
};
console.log('CHECKS', JSON.stringify(checks));
const pass = Object.values(checks).every(Boolean) && errors.length === 0;
console.log(pass ? 'MOVEMENT PASS' : 'MOVEMENT FAIL');
await browser.close();
process.exit(pass ? 0 : 1);
