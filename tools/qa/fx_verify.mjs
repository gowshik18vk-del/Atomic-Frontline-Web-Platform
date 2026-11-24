// Practical VFX verification probe - runs essential checks in ~3 minutes.
// 1. Starts Battle Royale (ffa) and Strike Squad (strike-squad) with different loadouts
// 2. Fires each weapon class (using loadout primary/secondary)
// 3. Captures screenshots of tracer/muzzle flash/impacts
// 4. Checks no console errors
// 5. Quick FPS test at each quality level (10s sustained fire with 10 bots)
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'tools/qa/shots/final';
mkdirSync(OUT, { recursive: true });

// Weapon loadouts to test - each pair covers a primary + secondary
const LOADOUTS = [
  { primary: 'm4', secondary: 'p226', name: 'AR + Pistol' },
  { primary: 'mp5', secondary: 'm1911', name: 'SMG + Pistol' },
  { primary: 'rpk', secondary: 'p226', name: 'LMG + Pistol' },
  { primary: 'm24', secondary: 'm1911', name: 'Marksman + Pistol' },
  { primary: 'awm', secondary: 'p226', name: 'Sniper + Pistol' },
  { primary: 'm870', secondary: 'm1911', name: 'Shotgun + Pistol' },
];

const MODES = [
  { key: 'ffa', name: 'Battle Royale', map: 'airdrop' },
  { key: 'strike-squad', name: 'Strike Squad', map: 'dockyard' },
];

const QUALITIES = [0, 1, 2, 3]; // Low, Medium, High, Ultra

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

async function startMatchWithLoadout(page, modeKey, map, primary, secondary) {
  await page.evaluate(([modeKey, map, primary, secondary]) => {
    const g = window.__game;
    g.selectedMap = map;
    g.settings.loadout.primary = primary;
    g.settings.loadout.secondary = secondary;
    g.menu.action(modeKey);
  }, [modeKey, map, primary, secondary]);
  await page.waitForTimeout(1500);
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

// ------ PART 1: Visual verification for each mode and loadout ------
const visualResults = [];

for (const mode of MODES) {
  console.log(`=== ${mode.name} (${mode.key}) ===`);
  
  for (const lo of LOADOUTS) {
    console.log(`  Loadout: ${lo.name} (primary=${lo.primary}, secondary=${lo.secondary})`);
    await startMatchWithLoadout(page, mode.key, mode.map, lo.primary, lo.secondary);
    await aimAtWall(page);

    await page.screenshot({ path: `${OUT}/${mode.key}-${lo.primary}-idle.png` });

    // Fire primary (usually auto)
    const primaryAuto = ['m4', 'ak', 'scar', 'mp5', 'vss', 'rpk'].includes(lo.primary);
    await fireSustained(page, 500, primaryAuto);
    await page.screenshot({ path: `${OUT}/${mode.key}-${lo.primary}-firing.png` });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}/${mode.key}-${lo.primary}-impact.png` });

    const state = await getState(page);
    visualResults.push({ mode: mode.key, weapon: lo.primary, ...state });
    console.log(`    Primary: Shots=${state.shots}, Draws=${state.draws}, Tracers=${state.fx?.tracers}, Particles=${state.fx?.particles}, Decals=${state.fx?.decals}, Casings=${state.fx?.casings}`);

    // Fire secondary (pistol - semi)
    await page.waitForTimeout(300);
    await page.evaluate(() => { window.__game.slot = 1; window.__game.currentWeapon = window.__game.inventory[1]; window.__game.viewmodel.setWeapon(window.__game.inventory[1]); window.__game.currentWeapon.equip(); });
    await page.waitForTimeout(300);
    await aimAtWall(page);
    
    await fireSustained(page, 500, false);
    await page.screenshot({ path: `${OUT}/${mode.key}-${lo.secondary}-firing.png` });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${OUT}/${mode.key}-${lo.secondary}-impact.png` });

    const state2 = await getState(page);
    visualResults.push({ mode: mode.key, weapon: lo.secondary, ...state2 });
    console.log(`    Secondary: Shots=${state2.shots}, Draws=${state2.draws}, Tracers=${state2.fx?.tracers}, Particles=${state2.fx?.particles}, Decals=${state2.fx?.decals}, Casings=${state2.fx?.casings}`);
  }
}

// ------ PART 2: Quick quality level FPS test (10s each with 10 bots) ------
console.log('=== QUALITY FPS TEST (10 bots, 10s auto fire each) ===');
await setBotCount(page, 10);
await page.evaluate(() => { window.__game.settings.botDifficulty = 'regular'; });

const fpsResults = [];

for (const q of QUALITIES) {
  console.log(`  Quality: ${['Low','Medium','High','Ultra'][q]}`);
  await setFXQuality(page, q);
  await startMatchWithLoadout(page, 'tdm', 'dockyard', 'm4', 'p226');
  await aimAtWall(page);

  const startTime = Date.now();
  let frames = [];

  await page.mouse.move(640, 400);
  await page.mouse.down();

  while (Date.now() - startTime < 10000) {
    await page.waitForTimeout(1000);
    const state = await getState(page);
    const elapsed = (Date.now() - startTime) / 1000;
    frames.push({ t: elapsed, ...state });
  }

  await page.mouse.up();
  await page.waitForTimeout(500);

  const avgFps = frames.length ? frames.reduce((a, f) => a + (f.fps || 0), 0) / frames.length : 0;
  const minFps = frames.length ? Math.min(...frames.map(f => f.fps || 0)) : 0;
  const maxDraws = frames.length ? Math.max(...frames.map(f => f.draws || 0)) : 0;

  fpsResults.push({
    quality: ['Low','Medium','High','Ultra'][q],
    avgFps: Math.round(avgFps * 10) / 10,
    minFps: Math.round(minFps * 10) / 10,
    maxDraws,
    passed: minFps >= 55,
  });
  console.log(`    RESULT: avg=${fpsResults[fpsResults.length-1].avgFps} min=${fpsResults[fpsResults.length-1].minFps} draws=${maxDraws} ${fpsResults[fpsResults.length-1].passed ? 'PASS' : 'FAIL'}`);
}

// ------ PART 3: Quick memory check (30s firing) ------
console.log('=== MEMORY CHECK (30s) ===');
await setFXQuality(page, 2); // High
await startMatchWithLoadout(page, 'tdm', 'dockyard', 'm4', 'p226');
await aimAtWall(page);

const memCheckFrames = [];
await page.mouse.move(640, 400);
await page.mouse.down();
const memStartTime = Date.now();
let memStartSnap = null;

while (Date.now() - memStartTime < 30000) {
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
    duration: 30,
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