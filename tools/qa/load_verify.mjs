import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';

const URL = 'http://127.0.0.1:5173/';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await ctx.newPage();

const consoleErrors = [];
const consoleWarns = [];
page.on('console', (m) => {
  const txt = m.text().slice(0, 400);
  if (m.type() === 'error') consoleErrors.push(txt);
  else if (m.type() === 'warning') consoleWarns.push(txt);
});
page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));

await page.addInitScript(() => {
  window.__loaderEvents = [];
  const ev = (k, d) => window.__loaderEvents.push({ k, t: Math.round(performance.now()), d });
  const tick = () => {
    const pct = document.getElementById('loaderPercent')?.textContent ?? null;
    const stage = document.getElementById('loaderStageText')?.textContent ?? null;
    const gone = !document.getElementById('loading');
    const menu = !!document.querySelector('#menu');
    if (pct !== window.__lastPct || stage !== window.__lastStage || gone !== window.__lastGone || menu !== window.__lastMenu) {
      window.__loaderEvents.push({ k: 'state', t: Math.round(performance.now()), pct, stage, gone, menu });
      window.__lastPct = pct; window.__lastStage = stage; window.__lastGone = gone; window.__lastMenu = menu;
    }
    if (!gone) setTimeout(tick, 15);
  };
  setTimeout(tick, 15);
});

await page.goto(URL, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu, null, { timeout: 300000 });
// Wait for loader to fully dismiss or a max of 60 more seconds.
await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(2000);

const events = await page.evaluate(() => window.__loaderEvents || []);
const final = events[events.length - 1] || {};
console.log('CONSOLE_ERRORS', JSON.stringify(consoleErrors));
console.log('CONSOLE_WARNS', JSON.stringify(consoleWarns));
console.log('FINAL_STATE', JSON.stringify(final));
console.log('ALL_EVENTS_COUNT', events.length);

// Did we ever see 100%? (the DOM renders "100%", not "100")
const saw100 = events.some((e) => parseInt(e.pct, 10) === 100);
console.log('MAX_PERCENT', Math.max(...events.map((e) => parseInt(e.pct, 10) || 0)));
console.log('SAW_100_PERCENT', saw100);
// Did loader go away?
console.log('LOADER_GONE', final.gone);
// Did menu appear?
console.log('MENU_APPEARED', final.menu);
// Any TIPS error?
const tipsErr = consoleErrors.some((e) => /TIPS/.test(e));
console.log('TIPS_ERROR', tipsErr);

await browser.close();
