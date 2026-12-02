// Regression test for the settings range-slider handler.
//
// December 2026 audit: `src/ui/Menu.js` computed the slider fill with bare `max` / `min`
// identifiers instead of the input element's own `el.max` / `el.min`. Those are not
// globals, so every `input` event on a range slider threw `ReferenceError: max is not
// defined`. The exception aborted the handler *before* the label update, the volume
// apply, the renderer apply, and `saveSettings()` — so every slider in the Settings
// screen was dead and nothing was ever persisted.
//
// Run: node tools/qa/settings_slider_test.mjs (needs `vite preview` on :5173).
import { chromium } from 'playwright';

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
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 300)));

await page.goto(URL, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });

// Enter the lobby as a guest (the game boots on the operator login screen), then open Settings.
await page.evaluate(() => {
  const m = window.__game.menu;
  if (m.authState !== 'authenticated') m.activateGuest('QA_SLIDER');
});
await page.waitForFunction(() => !!window.__game?.menu?.s, null, { timeout: 30000 });
await page.evaluate(() => {
  const m = window.__game.menu;
  m.open(false, 'home');
  m.action('settings');
});
await page.waitForFunction(() => !!document.querySelector('input[data-set="volume"]'), null, { timeout: 30000 });

const results = await page.evaluate(() => {
  const m = window.__game.menu;
  const out = {};

  const drive = (key, value) => {
    const el = document.querySelector(`input[data-set="${key}"]`);
    if (!el) return { missing: true };
    const before = { min: el.min, max: el.max, value: el.value };
    const label = document.querySelector(`[data-val="${key}"]`);
    const fillBefore = el.style.getPropertyValue('--p');
    const labelBefore = label ? label.textContent : null;
    el.value = String(value);
    let thrown = null;
    try {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (e) {
      thrown = String(e && e.message || e);
    }
    let stored = null;
    try { stored = JSON.parse(localStorage.getItem('atomicfrontline.settings') || 'null'); } catch { /* ignore */ }
    return {
      thrown,
      before,
      after: el.value,
      fill: el.style.getPropertyValue('--p'),
      fillBefore,
      label: label ? label.textContent : null,
      labelBefore,
      stateValue: m.s[key],
      storedValue: stored ? stored[key] : null,
      min: el.min,
      max: el.max,
    };
  };

  out.volume = drive('volume', 0.42);
  out.sensitivity = drive('sensitivity', 2.5);
  out.renderScale = drive('renderScale', 0.75);
  out.botCount = drive('botCount', 5);
  return out;
});

let fail = 0;
const check = (name, cond, detail) => { if (cond) console.log('PASS', name, detail ?? ''); else { fail++; console.log('FAIL', name, detail ?? ''); } };

for (const [key, r] of Object.entries(results)) {
  check(`${key}: slider handler does not throw`, r && !r.thrown && !r.missing, JSON.stringify(r));
  check(`${key}: state updated`, r && typeof r.stateValue === 'number', JSON.stringify(r?.stateValue));
  check(`${key}: fill percentage recomputed`, r && typeof r.fill === 'string' && /%$/.test(r.fill) && r.fill !== r.fillBefore, JSON.stringify({ before: r?.fillBefore, after: r?.fill }));
  check(`${key}: label updated`, r && r.label !== null && String(r.label).length > 0 && r.label !== r.labelBefore, JSON.stringify({ before: r?.labelBefore, after: r?.label }));
  check(`${key}: persisted to localStorage`, r && typeof r.storedValue === 'number' && Math.abs(r.storedValue - r.stateValue) < 1e-6, JSON.stringify(r?.storedValue));
}

const realErrors = errors.filter((e) => !/favicon|autoplay|AudioContext|WebGL|GL_INVALID|deprecat|net::|Failed to load resource/i.test(e));
check('no real console errors', realErrors.length === 0, JSON.stringify(realErrors.slice(0, 6)));

console.log(fail === 0 ? '\nALL SETTINGS SLIDER TESTS PASS' : `\n${fail} FAILURES`);
await browser.close();
process.exit(fail === 0 ? 0 : 1);
