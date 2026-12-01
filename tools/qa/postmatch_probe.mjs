// Post-match flow probe: reproduce match end and inspect DOM/render state.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = 'tools/qa/shots/postmatch';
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
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + (e.stack || e.message).slice(0, 800)));

await page.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { value: false, configurable: true }); });
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 300000 });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 }).catch(() => {});
await page.waitForTimeout(1500);

const snap = (label) => page.evaluate((label) => {
  const g = window.__game;
  const canvas = document.querySelector('canvas');
  const gl = g.renderer?.renderer?.getContext?.();
  const px = new Uint8Array(4);
  try { gl.readPixels(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } catch {}
  return {
    label,
    menuOpen: g.menu?.isOpen,
    menuClass: g.menu?.el?.className,
    menuPage: g.menu?.page,
    started: g.started,
    paused: g.paused,
    matchState: g.match?.state,
    hudVisible: g.hud?.root?.classList?.contains('on') ?? null,
    endCard: !!document.querySelector('.match-end-overlay'),
    endCardText: document.querySelector('.match-end-overlay')?.innerText?.slice(0, 200) || null,
    canvasSize: [canvas?.width, canvas?.height],
    centerPixel: [...px],
    cameraPos: g.renderer?.camera?.position?.toArray?.().map((v) => +v.toFixed(2)),
    levelVisible: g.level?.group?.visible,
    lobbyVisible: g.lobby?.group?.visible,
    bodyChildren: [...document.body.children].map((c) => `${c.tagName.toLowerCase()}#${c.id || ''}.${(c.className || '').toString().split(' ').slice(0,2).join('.')}`).slice(-15),
  };
}, label);

console.log('INITIAL', JSON.stringify(await snap('initial'), null, 2));

// Start a TDM match
await page.evaluate(() => {
  const g = window.__game;
  try { g.renderer.autoQuality?.(); } catch {}
  g.selectedMap = 'dockyard';
  g.menu.action('tdm');
});
await page.waitForTimeout(2000);
console.log('IN MATCH', JSON.stringify(await snap('in-match'), null, 2));
await page.screenshot({ path: `${OUT}/1-in-match.png` });

// Force match end
await page.evaluate(() => { window.__game.match.end('VICTORY'); });
await page.waitForTimeout(600);
console.log('END +600ms', JSON.stringify(await snap('end-600'), null, 2));
await page.screenshot({ path: `${OUT}/2-end-banner.png` });

await page.waitForTimeout(3000);
console.log('END +3.6s', JSON.stringify(await snap('end-3600'), null, 2));
await page.screenshot({ path: `${OUT}/3-end-card.png` });

// Click return to lobby if present
const btn = page.locator('.match-end-overlay [data-act="home"]');
if (await btn.count()) {
  // Click via the DOM handler (the canvas currently covers it, so a real click cannot land).
  await page.evaluate(() => document.querySelector('.match-end-overlay [data-act="home"]').click());
  await page.waitForTimeout(1200);
  console.log('AFTER LOBBY', JSON.stringify(await snap('after-lobby'), null, 2));
  await page.screenshot({ path: `${OUT}/4-after-lobby.png` });
}

console.log('ERRORS', JSON.stringify(errors, null, 2));
writeFileSync(`${OUT}/probe.json`, JSON.stringify({ errors }, null, 2));
await browser.close();
