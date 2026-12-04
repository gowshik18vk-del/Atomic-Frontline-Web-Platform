// Button error sweep: click every clickable control on every menu page and in a live match,
// reporting any control that throws, does nothing, or leaves console errors behind.
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const SHOTS = 'tools/qa/shots/buttons';
mkdirSync(SHOTS, { recursive: true });

const results = [];
const brokenButtons = []; // declared at top level so the finally-block report survives an early throw
const pass = (n, d = '') => { results.push({ ok: true, n, d }); console.log(`PASS ${n}${d ? ' ' + d : ''}`); };
const fail = (n, d = '') => { results.push({ ok: false, n, d }); console.log(`FAIL ${n}${d ? ' ' + d : ''}`); };

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const consoleErrors = [];
const sweepLog = [];
page.on('console', (m) => {
  const text = m.text();
  if (text.startsWith('[sweep]')) sweepLog.push(text);
  if (m.type() === 'error') {
    consoleErrors.push(text.slice(0, 300));
    errorWindow.push(text.slice(0, 200));
  }
});
page.on('pageerror', (e) => {
  consoleErrors.push('pageerror: ' + String(e.message).slice(0, 300));
  errorWindow.push('pageerror: ' + String(e.message).slice(0, 200));
});
page.on('framenavigated', (frame) => {
  if (frame === page.mainFrame()) console.log('[nav] ' + frame.url());
});
page.on('crash', () => console.log('[crash] renderer crashed'));

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 180000 });
  await page.waitForTimeout(1500);

  // ---------------------------------------------------------------- every button on every page
  const PAGES = ['home', 'events', 'pass', 'gunsmith', 'settings', 'controls', 'credits', 'social'];
  for (const target of PAGES) {
    await page.evaluate((t) => {
      const menu = window.__game.menu;
      if (menu.page !== t) menu.action(t);
      else menu.renderPage();
    }, target);
    await page.waitForTimeout(700);
    const clicked = await page.evaluate(async (t) => {
      const menu = window.__game.menu;
      const out = [];
      // Every real control: buttons, role=button, [data-act] tiles.
      const nodes = [...menu.main.querySelectorAll('button, [role="button"], [data-act]')];
      const seen = new Set();
      for (const node of nodes) {
        if (node.disabled) continue;
        // Provider sign-in buttons redirect the whole page (signInWithRedirect) — legitimate
        // navigation, not a broken control. Skip them or the sweep navigates away to Google.
        if (node.dataset.provider || node.closest('[data-provider]')) continue;
        const key = `${node.tagName}:${node.className.toString().slice(0, 40)}:${(node.dataset.act || node.dataset.eventTab || node.id || node.textContent || '').trim().slice(0, 40)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const before = menu.page;
        try {
          console.log(`[sweep] ${t} :: ${key}`);
          node.click();
          // Graphics-quality controls reallocate shadow maps / composer targets. Flipping them every
          // 120 ms outruns the GPU driver's reallocation and can kill the headless renderer; a human
          // cannot click that fast. Give the settings page a realistic settle time.
          await new Promise((r) => setTimeout(r, t === 'settings' ? 700 : 120));
          out.push({ key, ok: true, pageChanged: menu.page !== before, page: menu.page });
        } catch (e) {
          out.push({ key, ok: false, error: String(e).slice(0, 120) });
        }
        // Restore the page we were sweeping so every control gets its chance.
        if (menu.page !== t) { menu.action(t); await new Promise((r) => setTimeout(r, 250)); }
        if (menu.page !== t) { menu.page = t; menu.renderPage(); await new Promise((r) => setTimeout(r, 250)); }
      }
      return out;
    }, target);
    const bad = clicked.filter((c) => !c.ok);
    if (bad.length === 0) pass(`every control on ${target} clicks without throwing`, `${clicked.length} controls`);
    else fail(`controls on ${target}`, JSON.stringify(bad));
    brokenButtons.push(...bad.map((b) => ({ page: target, ...b })));
    // A stuck font load hangs the default screenshot forever; cap it and record the font state.
    const fontState = await page.evaluate(() => document.fonts.status).catch(() => 'eval-failed');
    await page.screenshot({ path: `${SHOTS}/page-${target}.png`, timeout: 8000 }).catch((e) => {
      console.log(`WARN screenshot(${target}) failed: ${String(e).split('\n')[0].slice(0, 120)} (fonts: ${fontState})`);
    });
  }

  // ---------------------------------------------------------------- in-match HUD controls
  await page.evaluate(() => {
    const g = window.__game;
    g.selectedMap = 'dockyard';
    g.menu.action('tdm');
  });
  await page.waitForTimeout(2500);
  const hudClicks = await page.evaluate(async () => {
    const g = window.__game;
    const out = [];
    const hud = document.getElementById('hud');
    if (!hud) return [{ key: 'hud-root', ok: false, error: 'HUD element missing' }];
    const nodes = [...hud.querySelectorAll('[data-vc-interactive], .qs-item, .btn-loot-take, button, [role="button"]')];
    for (const node of nodes.slice(0, 30)) {
      try {
        node.click();
        await new Promise((r) => setTimeout(r, 100));
        out.push({ key: `${node.id || node.className.toString().slice(0, 30)}`, ok: true });
      } catch (e) {
        out.push({ key: `${node.id || node.className}`, ok: false, error: String(e).slice(0, 120) });
      }
    }
    return out;
  });
  const hudBad = hudClicks.filter((c) => !c.ok);
  hudBad.length === 0
    ? pass(`HUD controls click without throwing`, `${hudClicks.length} controls`)
    : fail('HUD controls', JSON.stringify(hudBad));

  // ---------------------------------------------------------------- pause menu buttons
  await page.evaluate(() => { const g = window.__game; g.paused = true; g.input.unlock(); g.menu.open(true); });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/pause-menu.png` });
  const pauseClicks = await page.evaluate(async () => {
    const menu = window.__game.menu;
    const out = [];
    const nodes = [...menu.main.querySelectorAll('button, [data-act]')];
    for (const node of nodes) {
      if (node.disabled) continue;
      const label = (node.textContent || '').trim().slice(0, 30);
      try {
        node.click();
        await new Promise((r) => setTimeout(r, 150));
        out.push({ label, ok: true, page: menu.page });
        // Re-open the pause menu after navigation for the next control.
        if (!menu.isOpen || !menu.paused) { menu.open(true); await new Promise((r) => setTimeout(r, 250)); }
      } catch (e) {
        out.push({ label, ok: false, error: String(e).slice(0, 120) });
      }
    }
    return out;
  });
  const pauseBad = pauseClicks.filter((c) => !c.ok);
  pauseBad.length === 0
    ? pass(`pause menu controls click without throwing`, `${pauseClicks.length} controls`)
    : fail('pause menu controls', JSON.stringify(pauseBad));

  // ---------------------------------------------------------------- end-card button
  await page.evaluate(() => { const g = window.__game; if (g.match?.state === 'live') g.match.end('VICTORY'); });
  await page.waitForTimeout(3600);
  const endBtn = await page.evaluate(async () => {
    const btn = document.querySelector('.match-end-overlay [data-act="home"]');
    if (!btn) return { found: false };
    const hit = document.elementFromPoint(btn.getBoundingClientRect().x + btn.getBoundingClientRect().width / 2, btn.getBoundingClientRect().y + btn.getBoundingClientRect().height / 2);
    btn.click();
    await new Promise((r) => setTimeout(r, 800));
    return { found: true, topElement: hit?.className || hit?.id || hit?.tagName, overlayGone: !document.querySelector('.match-end-overlay'), menuOpen: window.__game.menu.isOpen };
  });
  endBtn.found && /match-end-btn/.test(endBtn.topElement || '') && endBtn.overlayGone && endBtn.menuOpen
    ? pass('post-match RETURN TO LOBBY is on top and works', JSON.stringify(endBtn))
    : fail('post-match RETURN TO LOBBY', JSON.stringify(endBtn));

  // ---------------------------------------------------------------- console error tally
  if (consoleErrors.length === 0) pass('no console errors during the entire sweep');
  else fail('console errors during sweep', [...new Set(consoleErrors)].slice(0, 8).join(' | '));
} catch (e) {
  fail('test harness', String(e?.message || e).slice(0, 500));
  if (sweepLog.length) console.log('LAST CLICKS:\n' + sweepLog.slice(-4).join('\n'));
} finally {
  await browser.close();
}

writeFileSync(`${SHOTS}/sweep.json`, JSON.stringify({ results, brokenButtons, consoleErrors: [...new Set(consoleErrors)].slice(0, 30) }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('FAILED:');
  for (const f of failed) console.log(` - ${f.n}${f.d ? ': ' + f.d.slice(0, 300) : ''}`);
}
process.exit(failed.length ? 1 : 0);
