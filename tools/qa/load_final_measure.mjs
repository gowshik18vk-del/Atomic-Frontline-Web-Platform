import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { rmSync, mkdirSync } from 'node:fs';

const URL = 'http://127.0.0.1:5173/';
const PROFILE = 'C:/Users/Akshaya-Gowshik/AppData/Local/Temp/opencode/af-profile';

async function run(label) {
  const ctx = await chromium.launchPersistentContext(PROFILE, {
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: true,
    viewport: { width: 1280, height: 800 },
    args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
      '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
  });
  const page = ctx.pages()[0] || await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

  await page.addInitScript(() => {
    window.__t = {};
    window.__stalls = [];
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__stalls.push({ s: Math.round(e.startTime), d: Math.round(e.duration) }); })
        .observe({ entryTypes: ['longtask'] });
    } catch (_) {}
    const tick = () => {
      const m = document.querySelector('#menu');
      if (m && !window.__t.menu) window.__t.menu = Math.round(performance.now());
      if (!document.getElementById('loading') && !window.__t.gone) window.__t.gone = Math.round(performance.now());
      if (!window.__t.gone) setTimeout(tick, 10);
    };
    setTimeout(tick, 10);
  });

  await page.goto(URL, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__t.gone, null, { timeout: 300000 });
  await page.waitForTimeout(2500);

  const out = await page.evaluate(() => ({
    marks: window.__perf?.marks ?? null,
    menuVisibleAt: window.__t.menu,
    loaderGoneAt: window.__t.gone,
    longestStalls: (window.__stalls || []).sort((a, b) => b.d - a.d).slice(0, 4),
    programs: window.__game?.renderer?.renderer?.info?.programs?.length ?? null,
  }));
  const fps = await page.evaluate(async () => {
    let n = 0; const t0 = performance.now();
    await new Promise((res) => {
      const f = () => { n++; if (performance.now() - t0 > 3000) res(); else requestAnimationFrame(f); };
      requestAnimationFrame(f);
    });
    return +(n / ((performance.now() - t0) / 1000)).toFixed(1);
  });
  console.log(label, JSON.stringify({ ...out, menuFps: fps, errors: errors.slice(0, 4) }, null, 2));
  await ctx.close();
}

try { rmSync(PROFILE, { recursive: true, force: true }); } catch (_) { /* ignore */ }
mkdirSync(PROFILE, { recursive: true });
await run('COLD_PROFILE');
await run('WARM_PROFILE');
