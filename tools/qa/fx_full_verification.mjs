// Comprehensive VFX verification probe - runs all required checks.
// 1. Starts Battle Royale (ffa) and Strike Squad (strike-squad)
// 2. Fires each weapon class (AR, SMG, LMG, Sniper, Shotgun, Pistol)
// 3. Captures screenshots/frame sequences of tracer/muzzle flash/impacts
// 4. Checks no console errors, no memory leaks
// 5. 60s sustained auto fire with 10 bots at every quality level
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'tools/qa/shots/final';
mkdirSync(OUT, { recursive: true });

const WEAPONS = [
  { id: 'm4', cls: 'Assault Rifle', auto: true },
  { id: 'ak', cls: 'Assault Rifle', auto: true },
  { id: 'mp5', cls: 'SMG', auto: true },
  { id: 'rpk', cls: 'LMG', auto: true },
  { id: 'm24', cls: 'Marksman Rifle', auto: false },
  { id: 'awm', cls: 'Sniper Rifle', auto: false },
  { id: 'm870', cls: 'Shotgun', auto: false },
  { id: 'p226', cls: 'Pistol', auto: false },
  { id: 'm1911', cls: 'Pistol', auto: false },
];

const MODES = [
  { key: 'ffa', name: 'Battle Royale', map: 'airdrop' },
  { key: 'strike-squad', name: 'Strike Squad', map: 'dockyard' },
];

const QUALITIES = [0, 1, 2, 3]; // Low, Medium, High, Ultra

async function startServer() {
  // Server already running
}

async function waitForGame(page) {
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 300000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    const g = window.__game;
    try { g.renderer.autoQuality?.(); } catch {}
    try { g.applySettings?.(g.settings); } catch {}
  });
}

async function startMatch(page, modeKey, map) {
  await page.evaluate(([modeKey, map]) => {
    const g = window.__game;
    g.selectedMap = map;
    g.menu.action(modeKey);
  }, [modeKey, map]);
  await page.waitForTimeout(1500);
}

async function switchWeapon(page, weaponId) {
  await page.evaluate((id) => {
    const g = window.__game;
    const wdef = g.WEAPONS[id];
    if (!wdef) return false;
    const newW = new g.Weapon(id, {}, g.player);
    g.slot = 0;
    g.currentWeapon = newW;
    g.player.weapon = newW;
    g.viewmodel.setWeapon(newW);
    newW.equip();
    return true;
  }, weaponId);
  await page.waitForTimeout(300);
}

async function aimAtWall(page) {
  await page.evaluate(() => {
    const g = window.__game, p = g.player, cam = g.renderer.camera;
    const origin = cam.position.clone();
    let best = null;
    for (let i = 0; i < 16; i++) {
      const yaw = (i / 16) * Math.PI * 2;
      const dir = { x: -Math.sin(yaw), y: 0, z: -Math.cos(yaw) };
      const hit = g.physics.raycast(origin, dir, 45, 0x00020001);
      if (hit && (!best || hit.distance < best.distance)) best = { yaw, distance: hit.distance };
    }
    if (best) { p.yaw = best.yaw; p.pitch = 0; }
  });
  await page.waitForTimeout(300);
  await page.locator('canvas').first().click({ position: { x: 640, y: 400 } }).catch(() => {});
  await page.waitForTimeout(200);
}

async function fireSustained(page, durationMs, auto) {
  await page.mouse.move(640, 400);
  if (auto) {
    await page.mouse.down();
    await page.waitForTimeout(durationMs);
    await page.mouse.up();
  } else {
    // Semi-auto: click repeatedly
    const interval = 250;
    const shots = Math.floor(durationMs / interval);
    for (let i = 0; i < shots; i++) {
      await page.mouse.down();
      await page.waitForTimeout(30);
      await page.mouse.up();
      await page.waitForTimeout(interval - 30);
    }
  }
}

async function captureScreenshot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

async function getState(page) {
  return await page.evaluate(() => {
    const g = window.__game;
    return {
      shots: g.matchStats?.shots,
      fx: g.effects?.stats?.(),
      draws: g.renderer?.renderer?.info?.render?.calls ?? null,
      tris: g.renderer?.renderer?.info?.render?.triangles ?? null,
      memJS: g.renderer?.renderer?.info?.memory ? {
        geometries: g.renderer.renderer.info.memory.geometries,
        textures: g.renderer.renderer.info.memory.textures,
      } : null,
    };
  });
}

async function setFXQuality(page, q) {
  await page.evaluate((q) => {
    const g = window.__game;
    g.settings.fxQuality = q;
    g.effects?.applySettings();
  }, q);
  await page.waitForTimeout(300);
}

async function setBotCount(page, count) {
  await page.evaluate((count) => {
    const g = window.__game;
    g.settings.botCount = count;
    g.settings.botCountAuto = false;
  }, count);
}

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion']});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message).slice(0, 500)));

await page.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true }); });
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
await waitForGame(page);

// ------ PART 1: Visual verification for each mode and weapon ------
const visualResults = [];

for (const mode of MODES) {
  console.log(`=== ${mode.name} (${mode.key}) ===`);
  await startMatch(page, mode.key, mode.map);
  await aimAtWall(page);

  for (const w of WEAPONS) {
    console.log(`  Weapon: ${w.id} (${w.cls})`);
    await switchWeapon(page, w.id);
    await aimAtWall(page);

    await page.screenshot({ path: `${OUT}/${mode.key}-${w.id}-idle.png` });

    // Fire
    await fireSustained(page, 500, w.auto);
    await page.screenshot({ path: `${OUT}/${mode.key}-${w.id}-firing.png` });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}/${mode.key}-${w.id}-impact.png` });

    const state = await getState(page);
    visualResults.push({ mode: mode.key, weapon: w.id, ...state });
    console.log(`    Shots: ${state.shots}, Draws: ${state.draws}, Tracers: ${state.fx?.tracers}`);
  }
}

// ------ PART 2: Quality level FPS test with 10 bots, 60s sustained fire ------
console.log('=== QUALITY FPS TEST (10 bots, 60s auto fire) ===');
await setBotCount(page, 10);
await page.evaluate(() => { window.__game.settings.botDifficulty = 'regular'; });

const fpsResults = [];

for (const q of QUALITIES) {
  console.log(`  Quality: ${['Low','Medium','High','Ultra'][q]}`);
  await setFXQuality(page, q);
  await startMatch(page, 'tdm', 'dockyard'); // TDM for consistent bot spawning
  await aimAtWall(page);

  const startTime = Date.now();
  let frames = [];
  let lastLog = Date.now();
  let memStart = null;

  // Start auto fire and monitor for 60s
  await page.mouse.move(640, 400);
  await page.mouse.down();

  while (Date.now() - startTime < 60000) {
    await page.waitForTimeout(1000);
    const state = await getState(page);
    const elapsed = (Date.now() - startTime) / 1000;
    const info = page.evaluate(() => window.__game?.renderer?.renderer?.info);
    frames.push({ t: elapsed, ...state });

    // Log every 10s
    if (Date.now() - lastLog > 10000) {
      console.log(`    ${elapsed.toFixed(1)}s: fps=${state.fx?.quality} draws=${state.draws} tris=${state.tris} tracers=${state.fx?.tracers} particles=${state.fx?.particles}`);
      lastLog = Date.now();
    }

    if (memStart === null) memStart = state.memJS;
  }

  await page.mouse.up();
  await page.waitForTimeout(500);

  const memEnd = await getState(page).then(s => s.memJS);
  const avgFps = frames.length ? frames.reduce((a, f) => a + (f.fps || 0), 0) / frames.length : 0;
  const minFps = frames.length ? Math.min(...frames.map(f => f.fps || 0)) : 0;
  const maxDraws = frames.length ? Math.max(...frames.map(f => f.draws || 0)) : 0;

  fpsResults.push({
    quality: ['Low','Medium','High','Ultra'][q],
    avgFps: Math.round(avgFps * 10) / 10,
    minFps: Math.round(minFps * 10) / 10,
    maxDraws,
    memStart,
    memEnd,
    passed: minFps >= 55,
  });
  console.log(`    RESULT: avg=${fpsResults[fpsResults.length-1].avgFps} min=${fpsResults[fpsResults.length-1].minFps} draws=${maxDraws} ${fpsResults[fpsResults.length-1].passed ? 'PASS' : 'FAIL'}`);
}

// ------ PART 3: Memory leak check (5 min firing) ------
console.log('=== MEMORY LEAK CHECK (5 min) ===');
await setFXQuality(page, 2); // High
await startMatch(page, 'tdm', 'dockyard');
await aimAtWall(page);

const memCheckFrames = [];
await page.mouse.move(640, 400);
await page.mouse.down();
const memStartTime = Date.now();
let memStartSnap = null;

while (Date.now() - memStartTime < 300000) { // 5 minutes
  await page.waitForTimeout(5000);
  const state = await getState(page);
  memCheckFrames.push({ t: (Date.now() - memStartTime)/1000, ...state });
  if (memStartSnap === null) memStartSnap = state.memJS;
}
await page.mouse.up();
await page.waitForTimeout(500);
const memEndSnap = await getState(page).then(s => s.memJS);

// ------ SUMMARY ------
const summary = {
  timestamp: new Date().toISOString(),
  visualResults,
  fpsResults,
  memoryCheck: {
    duration: 300,
    start: memStartSnap,
    end: memEndSnap,
    flat: memStartSnap && memEndSnap && Math.abs((memEndSnap.geometries || 0) - (memStartSnap.geometries || 0)) < 5 && Math.abs((memEndSnap.textures || 0) - (memStartSnap.textures || 0)) < 5,
  },
  consoleErrors: errors.slice(0, 20),
  overallPass: fpsResults.every(r => r.passed) && errors.length === 0,
};

writeFileSync(`${OUT}/verification-summary.json`, JSON.stringify(summary, null, 2));
console.log('=== SUMMARY ===');
console.log(JSON.stringify(summary, null, 2));

await browser.close();