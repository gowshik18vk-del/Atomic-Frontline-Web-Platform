// Baseline capture of the pre-upgrade shooting visuals (tracer / muzzle flash / impacts).
// Real path: menu start -> pointer lock click -> mouse trigger -> Game.update -> Effects.
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';

const OUT = 'tools/qa/shots';
mkdirSync(OUT, { recursive: true });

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
  window.__qaFixedDt = 1 / 60;
});
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 300000 });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 }).catch(() => {});
await page.waitForTimeout(1200);
await page.evaluate(() => {
  const g = window.__game;
  try { g.renderer.autoQuality?.(); } catch { /* ignore */ }
  try { g.applySettings?.(g.settings); } catch { /* ignore */ }
});
await page.evaluate(() => { const g = window.__game; g.selectedMap = 'dockyard'; g.menu.action('tdm'); });
await page.waitForTimeout(1500);

// Point at the nearest wall within 40 m so impacts and tracers land in view.
const aim = await page.evaluate(() => {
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
  return { aim: best, pos: { x: p.position.x, y: p.position.y, z: p.position.z } };
});
await page.waitForTimeout(400);
await page.locator('canvas').first().click({ position: { x: 640, y: 400 } }).catch(() => {});
await page.waitForTimeout(300);

await page.screenshot({ path: `${OUT}/before-idle.png` });
await page.mouse.move(640, 400);
await page.mouse.down();
await page.waitForTimeout(320);
await page.screenshot({ path: `${OUT}/before-firing-1.png` });
await page.waitForTimeout(120);
await page.screenshot({ path: `${OUT}/before-firing-2.png` });
await page.mouse.up();
await page.waitForTimeout(250);
await page.screenshot({ path: `${OUT}/before-impact.png` });

const state = await page.evaluate(() => {
  const g = window.__game;
  return {
    started: g.started, paused: g.paused, mode: g.mode.key,
    shots: g.matchStats?.shots, fps: g.hud?.el?.fps?.textContent,
    activeTracers: g.effects?.tracers?.length ?? null,
    draws: g.renderer?.renderer?.info?.render?.calls ?? null,
  };
});
console.log('AIM', JSON.stringify(aim));
console.log('STATE', JSON.stringify(state));
console.log('CONSOLE_ERRORS', JSON.stringify(errors.slice(0, 10)));
await browser.close();
