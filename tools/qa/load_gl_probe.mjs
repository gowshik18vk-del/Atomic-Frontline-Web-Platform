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
  window.__glStats = {};
  window.__glSlow = [];
  window.__glTimeline = [];
  const NAMES = ['linkProgram', 'getProgramParameter', 'getShaderParameter', 'getProgramInfoLog', 'getShaderInfoLog',
    'getActiveUniform', 'getUniformLocation', 'getActiveAttrib', 'getAttribLocation', 'shaderSource',
    'texImage2D', 'texSubImage2D', 'compressedTexImage2D', 'texParameteri', 'generateMipmap',
    'bufferData', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced',
    'readPixels', 'finish', 'getError', 'checkFramebufferStatus'];
  const proto = WebGL2RenderingContext.prototype;
  for (const name of NAMES) {
    const orig = proto[name];
    if (typeof orig !== 'function') continue;
    proto[name] = function (...a) {
      const t0 = performance.now();
      let r;
      try { r = orig.apply(this, a); } finally {
        const d = performance.now() - t0;
        const s = (window.__glStats[name] ||= { n: 0, ms: 0 });
        s.n++; s.ms += d;
        if (d >= 15) window.__glSlow.push({ name, ms: Math.round(d), at: Math.round(t0) });
        const bucket = Math.floor(t0 / 1000);
        const tl = window.__glTimeline[bucket] ||= {};
        tl[name] = (tl[name] || 0) + d;
      }
      return r;
    };
  }
  window.__menuMounted = null;
  const poll = () => {
    if (document.querySelector('#menu') && window.__menuMounted == null) window.__menuMounted = Math.round(performance.now());
    if (window.__menuMounted == null) setTimeout(poll, 10);
  };
  setTimeout(poll, 10);
});

await page.goto(URL, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__menuMounted != null && window.__game?.menu, null, { timeout: 300000 });
await page.waitForTimeout(6000);

const out = await page.evaluate(() => {
  const stats = Object.entries(window.__glStats).map(([k, v]) => ({ call: k, n: v.n, ms: Math.round(v.ms) }))
    .sort((a, b) => b.ms - a.ms);
  return {
    marks: window.__perf?.marks ?? null,
    programs: window.__game?.renderer?.renderer?.info?.programs?.length ?? null,
    stats: stats.slice(0, 16),
    slow: (window.__glSlow || []).sort((a, b) => b.ms - a.ms).slice(0, 14),
    timeline: window.__glTimeline.map((b, i) => {
      if (!b) return null;
      const top = Object.entries(b).sort((x, y) => y[1] - x[1]).slice(0, 4)
        .map(([k, v]) => `${k}:${Math.round(v)}`).join(' ');
      return `${i}s ${top}`;
    }).filter(Boolean),
  };
});
console.log(JSON.stringify(out, null, 2));
console.log('ERRORS', JSON.stringify(errors));
await browser.close();
