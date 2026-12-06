// Social page diagnostic: what hangs / errors on the profile (social) page?
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync } from 'node:fs';

const SHOTS = 'tools/qa/shots/buttons';
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text().slice(0, 250)}`));
page.on('pageerror', (e) => logs.push(`PAGEERROR ${String(e.stack || e.message).slice(0, 500)}`));
page.on('requestfailed', (r) => logs.push(`REQFAIL ${r.url().slice(0, 160)} ${r.failure()?.errorText}`));
page.on('response', (r) => { if (r.status() >= 400) logs.push(`HTTP ${r.status()} ${r.url().slice(0, 160)}`); });

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 90000 }).catch(() => {});
await page.waitForTimeout(1200);

// Click the profile avatar button exactly like a player would.
const profileBtn = await page.evaluate(() => {
  const el = document.querySelector('.ff-profile-card[data-act="social"]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, found: true };
});
console.log('PROFILE BUTTON', JSON.stringify(profileBtn));
if (profileBtn?.found) {
  await page.mouse.click(profileBtn.x, profileBtn.y);
  await page.waitForTimeout(1500);
}
const state = await page.evaluate(() => ({
  page: window.__game.menu.page,
  menuOpen: window.__game.menu.isOpen,
  fontsStatus: document.fonts.status,
  fontsSize: document.fonts.size,
  socialHtmlLen: document.querySelector('.social-page, .operations-page, #menuMain')?.innerHTML.length,
}));
console.log('STATE', JSON.stringify(state, null, 2));

// Wait on fonts explicitly with a cap and list stuck faces.
const fonts = await page.evaluate(async () => {
  const pending = [];
  document.fonts.forEach((f) => { if (f.status === 'loading' || f.status === 'unloaded') pending.push(`${f.family} ${f.weight} ${f.status}`); });
  const winner = await Promise.race([
    document.fonts.ready.then(() => 'ready'),
    new Promise((r) => setTimeout(() => r('TIMEOUT'), 5000)),
  ]);
  return { winner, pending: pending.slice(0, 20) };
});
console.log('FONTS', JSON.stringify(fonts, null, 2));

await page.screenshot({ path: `${SHOTS}/social-diag.png`, timeout: 8000 }).catch((e) => console.log('SCREENSHOT FAIL', String(e).slice(0, 120)));

console.log('--- LOGS ---');
for (const l of logs.slice(0, 30)) console.log(l);
await browser.close();
