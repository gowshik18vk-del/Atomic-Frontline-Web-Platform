// Lobby mode-selection probe: proves the dock "STRIKE SQUAD" pill and the mode-modal cards are
// really clickable (top-most at their centre, and their click changes the selected map/mode).
// Run: node tools/qa/lobby_mode_probe.mjs   (needs `vite preview` on :5173)
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const SHOTS = 'tools/qa/shots/modes';
mkdirSync(SHOTS, { recursive: true });

const results = [];
const pass = (n, d = '') => { results.push({ ok: true, n, d }); console.log(`PASS ${n}${d ? ' ' + d : ''}`); };
const fail = (n, d = '') => { results.push({ ok: false, n, d }); console.log(`FAIL ${n}${d ? ' ' + d : ''}`); };

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 300)));

// Returns what is actually painted at the element's centre + a readable description.
const hitTest = (selector, text) => page.evaluate(({ selector, text }) => {
  const nodes = [...document.querySelectorAll(selector)];
  const el = text ? nodes.find((n) => n.textContent.includes(text)) : nodes[0];
  if (!el) return { found: false };
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const hit = document.elementFromPoint(x, y);
  return {
    found: true,
    rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
    top: hit ? `${hit.tagName}.${String(hit.className).slice(0, 50)}` : null,
    hitInside: !!hit && (hit === el || el.contains(hit)),
    disabled: el.disabled === true,
    pointerEvents: getComputedStyle(el).pointerEvents,
  };
}, { selector, text });

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 180000 });
  await page.waitForTimeout(1200);
  // Make sure the lobby (home) is showing and the dock exists.
  await page.evaluate(() => { const g = window.__game; g.renderer.autoQuality?.(); if (g.menu.page !== 'home') g.menu.action('home'); });
  await page.waitForTimeout(600);

  // ---------------------------------------------------------------- dock pill
  // The dock pill was renamed from the old TDM key to the real mode key (`strike-squad`) and its label
  // from "STRIKE SQUAD" to "CLASH SQUAD"; the probe still pointed at the pre-rename selector.
  const dockHit = await hitTest('[data-party-mode="strike-squad"]', 'CLASH SQUAD');
  dockHit.found && dockHit.hitInside && !dockHit.disabled
    ? pass('lobby CLASH SQUAD pill is clickable (top-most at centre)', JSON.stringify(dockHit))
    : fail('lobby CLASH SQUAD pill hit test', JSON.stringify(dockHit));

  if (dockHit.found && dockHit.hitInside) {
    await page.locator('[data-party-mode="strike-squad"]').click();
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => ({ map: window.__game.selectedMap, party: window.__game.multiplayer?.currentParty?.mode }));
    after.map === 'dockyard' && after.party === 'strike-squad'
      ? pass('clicking the CLASH SQUAD pill selects Dockyard + Clash Squad', JSON.stringify(after))
      : fail('CLASH SQUAD pill selection', JSON.stringify(after));
    const active = await page.evaluate(() => ({
      clash: document.querySelector('[data-party-mode="strike-squad"]')?.classList.contains('active') === true,
      br: document.querySelector('[data-party-mode="br"]')?.classList.contains('active') === true,
    }));
    active.clash && !active.br
      ? pass('the CLASH SQUAD pill highlight actually moves', JSON.stringify(active))
      : fail('CLASH SQUAD pill active state', JSON.stringify(active));
  }
  await page.screenshot({ path: `${SHOTS}/lobby-dock.png` });

  // ---------------------------------------------------------------- mode modal cards
  await page.evaluate(() => { const g = window.__game; g.selectedMap = 'ashfall'; g.menu.activeDrawer = 'mode'; g.menu.renderPage(); });
  await page.waitForTimeout(500);
  const ssHit = await hitTest('.ff-mode-card', 'STRIKE SQUAD');
  ssHit.found && ssHit.hitInside
    ? pass('Strike Squad card is visible and unobstructed', JSON.stringify(ssHit))
    : fail('Strike Squad card hit test', JSON.stringify(ssHit));

  // Click the card BODY (its title), not the nested map button — this is the user's report.
  const bodyClick = await page.evaluate(() => {
    const card = [...document.querySelectorAll('.ff-mode-card')].find((n) => n.textContent.includes('STRIKE SQUAD'));
    if (!card) return { found: false };
    const title = card.querySelector('.ff-mode-card-header strong');
    const r = title.getBoundingClientRect();
    return { found: true, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  if (bodyClick.found) {
    await page.mouse.click(bodyClick.x, bodyClick.y);
    await page.waitForTimeout(500);
    const after = await page.evaluate(() => ({ map: window.__game.selectedMap, drawer: window.__game.menu.activeDrawer }));
    after.map === 'dockyard' && after.drawer === null
      ? pass('clicking the Strike Squad card body selects the mode and closes the modal', JSON.stringify(after))
      : fail('Strike Squad card body click', JSON.stringify(after));
    const cardActive = await page.evaluate(() => {
      const g = window.__game;
      g.menu.activeDrawer = 'mode';
      g.menu.renderPage();
      const card = [...document.querySelectorAll('.ff-mode-card')].find((n) => n.textContent.includes('STRIKE SQUAD'));
      return { active: card?.classList.contains('active') === true };
    });
    cardActive.active
      ? pass('the Strike Squad card shows as selected when the modal reopens', JSON.stringify(cardActive))
      : fail('Strike Squad card active state', JSON.stringify(cardActive));
  }
  await page.screenshot({ path: `${SHOTS}/mode-modal.png` });

  // Nested Dockyard map button must still work on its own.
  await page.evaluate(() => { const g = window.__game; g.selectedMap = 'ashfall'; g.menu.activeDrawer = 'mode'; g.menu.renderPage(); });
  await page.waitForTimeout(400);
  await page.locator('[data-choose-map="dockyard"]').click();
  await page.waitForTimeout(400);
  const mapBtn = await page.evaluate(() => ({ map: window.__game.selectedMap, drawer: window.__game.menu.activeDrawer }));
  mapBtn.map === 'dockyard' && mapBtn.drawer === null
    ? pass('the Dockyard map button inside the card still works', JSON.stringify(mapBtn))
    : fail('Dockyard map button', JSON.stringify(mapBtn));

  if (errors.length === 0) pass('no console errors');
  else fail('console errors', [...new Set(errors)].slice(0, 5).join(' | '));
} catch (e) {
  fail('test harness', String(e?.message || e).slice(0, 400));
} finally {
  await browser.close();
}

writeFileSync(`${SHOTS}/mode-card-results.json`, JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) for (const f of failed) console.log(` - ${f.n}${f.d ? ': ' + f.d.slice(0, 300) : ''}`);
process.exit(failed.length ? 1 : 0);
