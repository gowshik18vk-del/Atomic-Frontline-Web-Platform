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
  const PNAME = { 0x8B86: 'ACTIVE_UNIFORMS', 0x8B89: 'ACTIVE_ATTRIBUTES', 0x8B82: 'LINK_STATUS', 0x91B1: 'COMPLETION_KHR', 0x8B83: 'VALIDATE_STATUS' };
  window.__pByName = {};
  window.__pStacks = {};
  window.__pSlow = [];
  const proto = WebGL2RenderingContext.prototype;
  const orig = proto.getProgramParameter;
  proto.getProgramParameter = function (program, pname) {
    const t0 = performance.now();
    let r;
    try { r = orig.call(this, program, pname); } finally {
      const d = performance.now() - t0;
      const key = PNAME[pname] || ('0x' + pname.toString(16));
      const b = (window.__pByName[key] ||= { n: 0, ms: 0 });
      b.n++; b.ms += d;
      if (d >= 20) {
        window.__pSlow.push({ pname: key, ms: Math.round(d), at: Math.round(t0) });
        if (!window.__pStacks[key]) {
          const th = new Error().stack.split('\n').slice(1, 4).map(s => s.trim().replace(/https?:\/\/[^/]+/, '')).join(' | ');
          window.__pStacks[key] = th;
        }
      }
    }
    return r;
  };
  window.__menuMounted = null;
  window.__loaderGone = null;
  const poll = () => {
    if (document.querySelector('#menu') && window.__menuMounted == null) window.__menuMounted = Math.round(performance.now());
    if (!document.getElementById('loading') && window.__loaderGone == null) window.__loaderGone = Math.round(performance.now());
    setTimeout(poll, 10);
  };
  setTimeout(poll, 10);
});

await page.goto(URL, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__menuMounted != null && window.__game?.menu, null, { timeout: 300000 });
await page.waitForTimeout(4000);

const out = await page.evaluate(() => {
  const r = window.__game?.renderer?.renderer;
  const gl = r?.getContext?.();
  return {
    marks: window.__perf?.marks ?? null,
    menuMounted: window.__menuMounted,
    loaderGone: window.__loaderGone,
    programs: r?.info?.programs?.length ?? null,
    exts: gl ? gl.getSupportedExtensions().filter((e) => /parallel|shader/i.test(e)) : null,
    byName: Object.fromEntries(Object.entries(window.__pByName).map(([k, v]) => [k, { n: v.n, ms: Math.round(v.ms) }])),
    stacks: window.__pStacks,
    slow: (window.__pSlow || []).sort((a, b) => b.ms - a.ms).slice(0, 10),
  };
});
console.log(JSON.stringify(out, null, 2));
console.log('ERRORS', JSON.stringify(errors));
await browser.close();
