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
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', e => errors.push('pageerror: ' + e.message));

await page.addInitScript(() => {
  window.__stalls = [];
  window.__rafGaps = [];
  let lastRaf = 0;
  const origRaf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => origRaf((t) => {
    if (lastRaf && t - lastRaf > 150) window.__rafGaps.push({ from: Math.round(lastRaf), to: Math.round(t), gap: Math.round(t - lastRaf) });
    lastRaf = t;
    return cb(t);
  });
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) window.__stalls.push({ start: Math.round(e.startTime), dur: Math.round(e.duration), name: e.name });
    }).observe({ entryTypes: ['longtask'] });
  } catch (_) {}

  window.__events = [];
  const t0 = performance.now();
  const ev = (k) => window.__events.push({ k, t: Math.round(performance.now() - t0) });

  // Watch #loading removal and #menu presence/visibility.
  const mo = new MutationObserver(() => {
    if (document.getElementById('loading')) return;
    if (!window.__loadingGone) { window.__loadingGone = Math.round(performance.now() - t0); ev('loading removed'); }
  });
  const startWatch = () => {
    if (document.body) mo.observe(document.body, { childList: true, subtree: true });
    else origRaf(startWatch);
  };
  startWatch();

  // Poll for the menu element appearing and being actually rendered.
  const poll = () => {
    const m = document.querySelector('.menu, #menu, [data-menu]');
    if (m && !window.__menuMounted) {
      window.__menuMounted = Math.round(performance.now() - t0);
      ev('menu mounted');
      origRaf(() => { window.__menuPainted = Math.round(performance.now() - t0); ev('first raf after menu'); });
    }
    if (!window.__menuMounted) setTimeout(poll, 10);
  };
  setTimeout(poll, 10);
});

await page.goto(URL, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__menuPainted, null, { timeout: 300000 });
await page.waitForTimeout(3000);

const result = await page.evaluate(() => ({
  events: window.__events,
  loadingGone: window.__loadingGone,
  menuMounted: window.__menuMounted,
  menuPainted: window.__menuPainted,
  marks: window.__perf?.marks ?? null,
  stalls: (window.__stalls || []).sort((a, b) => b.dur - a.dur).slice(0, 12),
  rafGaps: (window.__rafGaps || []).sort((a, b) => b.gap - a.gap).slice(0, 12),
  clearColor: (() => { try { return window.__game.renderer.renderer.getClearColor(new (window.__game.renderer.scene.background?.constructor || Object)()); } catch (_) { return null; } })(),
}));
console.log('RESULT', JSON.stringify(result, null, 2));
console.log('ERRORS', JSON.stringify(errors));
await browser.close();
