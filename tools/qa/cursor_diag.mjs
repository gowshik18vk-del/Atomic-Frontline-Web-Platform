// Diagnostic: why does the virtual cursor not reach the HUD button?
import { chromium } from 'playwright';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
await page.waitForTimeout(1200);
await page.evaluate(() => { const g = window.__game; g.startMatch('tdm', 'dockyard'); g.paused = false; });
await page.waitForTimeout(800);

const diag = await page.evaluate(() => {
  const btn = document.getElementById('btnToggleMap');
  const r = btn.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const hit = document.elementFromPoint(cx, cy);
  const chain = [];
  let n = hit;
  while (n && chain.length < 8) { chain.push(`${n.tagName}#${n.id || ''}.${(n.className || '').toString().split(' ')[0]}`); n = n.parentElement; }
  // What is at the centre of the screen?
  const center = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
  const cc = [];
  let m = center;
  while (m && cc.length < 8) { cc.push(`${m.tagName}#${m.id || ''}.${(m.className || '').toString().split(' ')[0]}`); m = m.parentElement; }
  return {
    rect: { x: r.x, y: r.y, w: r.width, h: r.height },
    hitChain: chain,
    centerChain: cc,
    hudPE: getComputedStyle(document.getElementById('hud')).pointerEvents,
    btnPE: getComputedStyle(btn).pointerEvents,
    qsPE: getComputedStyle(document.querySelector('.quick-slots-bar')).pointerEvents,
  };
});
console.log(JSON.stringify(diag, null, 2));
await browser.close();
