// Focused FPS measurement during sustained fire with 10 bots
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'tools/qa/shots/final';
mkdirSync(OUT, { recursive: true });

const QUALITIES = [0, 1, 2, 3];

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

async function startMatch(page, primary, secondary) {
  await page.evaluate(([primary, secondary]) => {
    const g = window.__game;
    g.selectedMap = 'dockyard';
    g.settings.loadout.primary = primary;
    g.settings.loadout.secondary = secondary;
    g.menu.action('tdm');
  }, [primary, secondary]);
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

async function getFPSAndStats(page) {
  return await page.evaluate(() => {
    const g = window.__game;
    const info = g.renderer?.renderer?.info;
    const hud = g.hud;
    let fps = 0, frameMs = 0;
    if (hud && hud.fpsT0 && hud.fpsFrames) {
      const nowMs = performance.now();
      const secs = (nowMs - hud.fpsT0) / 1000;
      if (secs > 0) {
        fps = hud.fpsFrames / secs;
        frameMs = 1000 / fps;
      }
    }
    return {
      fps: Math.round(fps),
      frameMs: Math.round(frameMs),
      draws: info?.render?.calls ?? 0,
      tris: info?.render?.triangles ?? 0,
      tracers: g.effects?.tracers?.count ?? 0,
      particles: (g.effects?.smoke?.count || 0) + (g.effects?.dust?.count || 0) + (g.effects?.sparks?.count || 0) + (g.effects?.flashes?.count || 0),
      decals: g.effects?.decals?.concrete?.mesh?.count || 0,
      casings: g.effects?.shells?.activeCount || 0,
      quality: g.effects?.q?.name || 'High',
    };
  });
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

await setBotCount(page, 10);
await page.evaluate(() => { window.__game.settings.botDifficulty = 'regular'; });

const fpsResults = [];

for (const q of QUALITIES) {
  console.log(`=== Quality: ${['Low','Medium','High','Ultra'][q]} ===`);
  await setFXQuality(page, q);
  await startMatch(page, 'm4', 'p226');
  await aimAtWall(page);

  const startTime = Date.now();
  const frames = [];

  await page.mouse.move(640, 400);
  await page.mouse.down();

  // 30 seconds sustained fire per quality level
  while (Date.now() - startTime < 30000) {
    await page.waitForTimeout(1000);
    const state = await getFPSAndStats(page);
    const elapsed = (Date.now() - startTime) / 1000;
    frames.push({ t: elapsed, ...state });
    
    if (frames.length % 10 === 0) {
      console.log(`  ${elapsed.toFixed(1)}s: fps=${state.fps} draws=${state.draws} tracers=${state.tracers} particles=${state.particles} decals=${state.decals} casings=${state.casings}`);
    }
  }

  await page.mouse.up();
  await page.waitForTimeout(500);

  const validFrames = frames.filter(f => f.fps > 0);
  const avgFps = validFrames.length ? validFrames.reduce((a, f) => a + f.fps, 0) / validFrames.length : 0;
  const minFps = validFrames.length ? Math.min(...validFrames.map(f => f.fps)) : 0;
  const maxDraws = frames.length ? Math.max(...frames.map(f => f.draws)) : 0;

  fpsResults.push({
    quality: ['Low','Medium','High','Ultra'][q],
    avgFps: Math.round(avgFps * 10) / 10,
    minFps: Math.round(minFps * 10) / 10,
    maxDraws,
    passed: minFps >= 55,
    frameCount: validFrames.length,
  });
  console.log(`  RESULT: avg=${fpsResults[fpsResults.length-1].avgFps} min=${fpsResults[fpsResults.length-1].minFps} draws=${maxDraws} frames=${validFrames.length} ${fpsResults[fpsResults.length-1].passed ? 'PASS' : 'FAIL'}`);
}

const summary = {
  timestamp: new Date().toISOString(),
  fpsResults,
  consoleErrors: errors.slice(0, 20),
  overallPass: fpsResults.every(r => r.passed) && errors.length === 0,
};

writeFileSync(`${OUT}/fps-summary.json`, JSON.stringify(summary, null, 2));
console.log('=== FPS SUMMARY ===');
console.log(JSON.stringify(summary, null, 2));

await browser.close();