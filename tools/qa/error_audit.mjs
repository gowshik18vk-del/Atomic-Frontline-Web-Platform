// Clean-load console/network audit.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'tools/qa/shots/errors';
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion']});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();
const consoleErrors = [];
const warnings = [];
const failed = [];
const badResponses = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 500));
  else if (m.type() === 'warning') warnings.push(m.text().slice(0, 300));
});
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + (e.stack || e.message).slice(0, 900)));
page.on('requestfailed', (r) => failed.push({ url: r.url(), err: r.failure()?.errorText }));
page.on('response', (r) => { if (r.status() >= 400) badResponses.push({ url: r.url(), status: r.status() }); });

await page.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true }); });
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 300000 });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 }).catch(() => {});
await page.waitForTimeout(3000);

// Start match, fire a bit, then end match.
await page.evaluate(() => { const g = window.__game; try { g.renderer.autoQuality?.(); } catch {} g.selectedMap = 'dockyard'; g.menu.action('tdm'); });
await page.waitForTimeout(2500);
await page.evaluate(() => { const g = window.__game; const p = g.player; p.pitch = 0; p.yaw = 0; });
await page.mouse.move(640, 400);
await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up();
await page.waitForTimeout(500);
await page.evaluate(() => { window.__game.match.end('VICTORY'); });
await page.waitForTimeout(4000);
await page.screenshot({ path: `${OUT}/post-end.png` });

const summary = { consoleErrors, warnings: [...new Set(warnings)].slice(0, 40), failed, badResponses };
writeFileSync(`${OUT}/audit.json`, JSON.stringify(summary, null, 2));
console.log(JSON.stringify({
  consoleErrorCount: consoleErrors.length,
  consoleErrors: [...new Set(consoleErrors)].slice(0, 30),
  warningCount: new Set(warnings).size,
  warnings: [...new Set(warnings)].slice(0, 30),
  failedCount: failed.length, failed: failed.slice(0, 30),
  badResponses,
}, null, 2));
await browser.close();
