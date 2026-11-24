// Diagnostic: capture the stack overflow trace.
import { chromium } from 'playwright';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
page.on('pageerror', (e) => {
  console.log('PAGEERROR:', e.message);
  console.log((e.stack || '').split('\n').slice(0, 18).join('\n'));
});
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
await page.waitForTimeout(1500);

await page.evaluate(() => {
  const g = window.__game;
  g.menu.close();
  g.startMatch('tdm', 'dockyard');
  g.paused = false;
});
await page.waitForTimeout(1000);
console.log('--- match started ---');

await page.keyboard.down('Alt');
await page.waitForTimeout(300);
console.log('--- alt down ---');
await page.keyboard.up('Alt');
await page.waitForTimeout(300);
console.log('--- alt up ---');

await page.keyboard.press('Escape');
await page.waitForTimeout(600);
console.log('--- escape ---');

await page.evaluate(() => window.__game.menu.action('resume'));
await page.waitForTimeout(400);

console.log('--- 50 cycles ---');
await page.evaluate(async () => {
  const g = window.__game;
  for (let i = 0; i < 50; i++) {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'AltLeft', key: 'Alt', bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 8));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'AltLeft', key: 'Alt', bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 8));
  }
});
await page.waitForTimeout(500);
console.log('--- cycles done ---');

await page.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  document.dispatchEvent(new Event('visibilitychange'));
});
await page.waitForTimeout(400);
console.log('--- visibility done ---');

await browser.close();
