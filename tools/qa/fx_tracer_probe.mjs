// Quick tracer verification: fire sustained and read tracer count WHILE firing.
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';

const OUT = 'tools/qa/shots';
mkdirSync(OUT, { recursive: true });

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
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 300000 });
await page.waitForTimeout(1200);
await page.evaluate(() => {
  const g = window.__game;
  try { g.renderer.autoQuality?.(); } catch {}
  try { g.applySettings?.(g.settings); } catch {}
});
await page.evaluate(() => { const g = window.__game; g.selectedMap = 'dockyard'; g.menu.action('tdm'); });
await page.waitForTimeout(1500);

// Aim at nearest wall.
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
await page.waitForTimeout(300);

// Hold fire for ~400ms and capture tracer count mid-fire + a screenshot.
await page.mouse.move(640, 400);
await page.mouse.down();
await page.waitForTimeout(400);
await page.screenshot({ path: `${OUT}/tracer-midfire.png` });
const mid = await page.evaluate(() => {
  const g = window.__game;
  return { shots: g.matchStats?.shots, tracers: g.effects?.tracers?.count ?? null, tracersMax: g.effects?.tracers?.maxActive ?? null, fx: g.effects?.stats?.() };
});
await page.mouse.up();
await page.waitForTimeout(250);
await page.screenshot({ path: `${OUT}/tracer-after.png` });
const after = await page.evaluate(() => {
  const g = window.__game;
  return { shots: g.matchStats?.shots, tracers: g.effects?.tracers?.count ?? null, fx: g.effects?.stats?.() };
});
console.log('MIDFIRE', JSON.stringify(mid));
console.log('AFTER', JSON.stringify(after));
console.log('CONSOLE_ERRORS', JSON.stringify(errors.slice(0, 10)));
await browser.close();
