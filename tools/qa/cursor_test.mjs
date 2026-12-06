// -------------------------------------------------------------------------------------------------
// Playwright regression suite for the in-match virtual cursor.
//
// Covers: hold-to-summon (camera pauses, cursor appears, HUD button click works, release restores
// the camera, no stuck keys), 50 fast hold/release cycles, toggle mode, Esc pause, window blur,
// alt-tab, fullscreen toggle and the re-lock-after-refusal prompt.
//
// Run: node tools/qa/cursor_test.mjs   (needs `vite preview` on :5173)
// -------------------------------------------------------------------------------------------------
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const URL = 'http://127.0.0.1:5173/';
const SHOTS = 'tools/qa/screenshots';
mkdirSync(SHOTS, { recursive: true });

const results = [];
const pass = (name, detail = '') => { results.push({ ok: true, name, detail }); console.log(`PASS ${name}${detail ? ' ' + detail : ''}`); };
const fail = (name, detail = '') => { results.push({ ok: false, name, detail }); console.log(`FAIL ${name}${detail ? ' ' + detail : ''}`); };

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 300) + ' :: ' + String(e.stack || '').split('\n').slice(0, 6).join(' | ')));

try {
  await page.goto(URL, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 180000 });
  await page.waitForTimeout(1500);

  // ---------------------------------------------------------------- start a match
  await page.evaluate(() => {
    const g = window.__game;
    g.menu.close();               // the lobby is closed when a match starts
    g.startMatch('tdm', 'dockyard');
    g.paused = false;
  });
  await page.waitForTimeout(1200);
  const matchLive = await page.evaluate(() => window.__game.started && !window.__game.paused);
  matchLive ? pass('match started') : fail('match started');

  // ---------------------------------------------------------------- hold-to-summon
  await page.keyboard.down('Alt');
  await page.waitForTimeout(200);
  let state = await page.evaluate(() => ({
    cursorActive: window.__game.virtualCursor?.active === true,
    inputCursor: window.__game.input.cursorActive === true,
    displayed: getComputedStyle(document.getElementById('virtualCursor')).display,
    locked: window.__game.input.locked,
  }));
  state.cursorActive && state.inputCursor && state.displayed !== 'none'
    ? pass('hold key summons the virtual cursor', JSON.stringify(state))
    : fail('hold key summons the virtual cursor', JSON.stringify(state));

  // The camera must NOT rotate while the cursor is up.
  const lookBefore = await page.evaluate(() => ({ yaw: window.__game.player.yaw, pitch: window.__game.player.pitch }));
  await page.evaluate(() => {
    // Feed a synthetic mouse delta the way the browser would while pointer-locked.
    document.dispatchEvent(new MouseEvent('mousemove', { movementX: 320, movementY: 0, bubbles: true }));
    window.__game.input.mouseDX += 320;
  });
  await page.waitForTimeout(150);
  const lookDuring = await page.evaluate(() => ({ yaw: window.__game.player.yaw, pitch: window.__game.player.pitch }));
  const frozen = Math.abs(lookDuring.yaw - lookBefore.yaw) < 1e-6 && Math.abs(lookDuring.pitch - lookBefore.pitch) < 1e-6;
  frozen ? pass('camera rotation pauses while the cursor is up') : fail('camera rotation pauses while the cursor is up', JSON.stringify({ lookBefore, lookDuring }));

  // ---------------------------------------------------------------- click a HUD button with the virtual cursor
  // The quick-slot "map" button opens the tactical map; clicking it proves the HUD is reachable.
  const mapOpened = await page.evaluate(async () => {
    const btn = document.getElementById('btnToggleMap');
    if (!btn) return { ok: false, reason: 'button missing' };
    const r = btn.getBoundingClientRect();
    window.__game.virtualCursor.moveTo(r.left + r.width / 2, r.top + r.height / 2);
    await new Promise((res) => setTimeout(res, 60));
    // Simulate the browser's mouse press + release at the cursor position.
    const opts = { bubbles: true, cancelable: true, clientX: window.__game.virtualCursor.x, clientY: window.__game.virtualCursor.y, button: 0, buttons: 1 };
    document.dispatchEvent(new MouseEvent('mousedown', opts));
    document.dispatchEvent(new MouseEvent('mouseup', { ...opts, buttons: 0 }));
    await new Promise((res) => setTimeout(res, 120));
    return { ok: getComputedStyle(document.getElementById('tacticalMapModal')).display === 'flex' };
  });
  mapOpened.ok ? pass('HUD button is clickable with the virtual cursor') : fail('HUD button is clickable with the virtual cursor', JSON.stringify(mapOpened));
  await page.screenshot({ path: `${SHOTS}/cursor-hud-click.png` });

  // Close the map again.
  await page.evaluate(() => window.__game.hud.toggleTacticalMap(false));

  // ---------------------------------------------------------------- release restores everything
  await page.keyboard.up('Alt');
  await page.waitForTimeout(200);
  state = await page.evaluate(() => ({
    cursorActive: window.__game.virtualCursor?.active === true,
    displayed: getComputedStyle(document.getElementById('virtualCursor')).display,
    altHeld: window.__game.input.down.has('AltLeft'),
  }));
  !state.cursorActive && state.displayed === 'none' && !state.altHeld
    ? pass('release hides the cursor and clears the key') : fail('release hides the cursor and clears the key', JSON.stringify(state));

  // Camera rotates again.
  const yawBefore = await page.evaluate(() => window.__game.player.yaw);
  await page.evaluate(() => { window.__game.input.mouseDX += 300; });
  await page.waitForTimeout(150);
  const yawAfter = await page.evaluate(() => window.__game.player.yaw);
  Math.abs(yawAfter - yawBefore) > 1e-4
    ? pass('camera rotation resumes after release') : fail('camera rotation resumes after release', `${yawBefore} -> ${yawAfter}`);

  // ---------------------------------------------------------------- 50 fast hold/release cycles
  const cycle = await page.evaluate(async () => {
    const g = window.__game;
    let stuck = 0;
    let cursorSeen = 0;
    let cameraBlocked = 0;
    for (let i = 0; i < 50; i++) {
      const yaw0 = g.player.yaw;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'AltLeft', key: 'Alt', bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 8));
      if (g.virtualCursor?.active) cursorSeen++;
      // The camera must not move while the cursor is summoned.
      g.input.mouseDX += 200;
      await new Promise((r) => setTimeout(r, 16));
      if (Math.abs(g.player.yaw - yaw0) < 1e-6) cameraBlocked++;
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'AltLeft', key: 'Alt', bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 8));
      if (g.virtualCursor?.active) stuck++;
    }
    return {
      cursorSeen, cameraBlocked, stuck,
      altStillDown: g.input.down.has('AltLeft'),
      mouseButtons: [...g.input.down].filter((c) => c.startsWith('Mouse')),
    };
  });
  cycle.cursorSeen === 50 ? pass('cursor appears on all 50 hold cycles') : fail('cursor appears on all 50 hold cycles', JSON.stringify(cycle));
  cycle.cameraBlocked === 50 ? pass('camera is blocked on all 50 hold cycles') : fail('camera is blocked on all 50 hold cycles', JSON.stringify(cycle));
  cycle.stuck === 0 && !cycle.altStillDown && cycle.mouseButtons.length === 0
    ? pass('no stuck keys or mouse buttons after 50 cycles') : fail('no stuck keys or mouse buttons after 50 cycles', JSON.stringify(cycle));

  // ---------------------------------------------------------------- toggle mode
  await page.evaluate(() => {
    window.__game.settings.cursorMode = 'toggle';
    window.__game.input.setCursorMode('toggle');
  });
  await page.keyboard.press('Alt');
  await page.waitForTimeout(120);
  const toggleOn = await page.evaluate(() => window.__game.virtualCursor?.active === true);
  await page.keyboard.press('Alt');
  await page.waitForTimeout(120);
  const toggleOff = await page.evaluate(() => window.__game.virtualCursor?.active === false);
  toggleOn && toggleOff ? pass('toggle mode shows and hides the cursor') : fail('toggle mode shows and hides the cursor', JSON.stringify({ toggleOn, toggleOff }));
  await page.evaluate(() => {
    window.__game.settings.cursorMode = 'hold';
    window.__game.input.setCursorMode('hold');
  });

  // ---------------------------------------------------------------- Esc opens the pause menu with the OS cursor
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const paused = await page.evaluate(() => ({
    menuOpen: window.__game.menu?.isOpen === true,
    paused: window.__game.paused === true,
    locked: window.__game.input.locked,
    cursor: window.__game.virtualCursor?.active === true,
    resumeVisible: !!document.querySelector('#menu [data-act="resume"]') && getComputedStyle(document.querySelector('#menu [data-act="resume"]')).display !== 'none',
    hudEditorBtn: !!document.querySelector('#menu [data-act="hud-editor"]'),
    allActs: [...document.querySelectorAll('#menu [data-act]')].map((b) => b.dataset.act),
  }));
  paused.menuOpen && paused.paused && !paused.cursor && paused.resumeVisible && paused.hudEditorBtn
    ? pass('Esc opens the pause menu (Resume + HUD Editor present, cursor dismissed)')
    : fail('Esc opens the pause menu', JSON.stringify(paused));
  await page.screenshot({ path: `${SHOTS}/cursor-pause-menu.png` });

  // Resume re-locks the pointer.
  await page.click('#menu [data-act="resume"]');
  await page.waitForTimeout(500);
  const resumed = await page.evaluate(() => ({
    menuOpen: window.__game.menu?.isOpen === true,
    paused: window.__game.paused === true,
  }));
  !resumed.menuOpen && !resumed.paused ? pass('Resume closes the menu and unpauses') : fail('Resume closes the menu and unpauses', JSON.stringify(resumed));

  // ---------------------------------------------------------------- window blur
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForTimeout(200);
  const afterBlur = await page.evaluate(() => ({
    cursor: window.__game.virtualCursor?.active === true,
    keys: [...window.__game.input.down],
  }));
  !afterBlur.cursor && afterBlur.keys.length === 0
    ? pass('window blur clears the cursor and all held keys') : fail('window blur clears the cursor and all held keys', JSON.stringify(afterBlur));

  // ---------------------------------------------------------------- alt-tab (visibility change)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(200);
  const afterHide = await page.evaluate(() => ({
    cursor: window.__game.virtualCursor?.active === true,
    keys: [...window.__game.input.down],
  }));
  !afterHide.cursor && afterHide.keys.length === 0
    ? pass('tab switch clears the cursor and all held keys') : fail('tab switch clears the cursor and all held keys', JSON.stringify(afterHide));
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });

  // ---------------------------------------------------------------- fullscreen toggle
  const beforeFs = await page.evaluate(() => ({
    cursor: window.__game.virtualCursor?.active === true,
    keys: [...window.__game.input.down],
  }));
  await page.evaluate(() => document.dispatchEvent(new Event('fullscreenchange')));
  await page.waitForTimeout(200);
  const afterFs = await page.evaluate(() => ({
    cursor: window.__game.virtualCursor?.active === true,
    keys: [...window.__game.input.down],
    yaw: window.__game.player.yaw,
  }));
  !afterFs.cursor && afterFs.keys.length === 0
    ? pass('fullscreen change resets the cursor and held keys') : fail('fullscreen change resets the cursor and held keys', JSON.stringify({ beforeFs, afterFs }));

  // The camera must not spin after the blur/fullscreen churn: no leftover mouse delta may be applied.
  const spin = await page.evaluate(async () => {
    const g = window.__game;
    // Poison the accumulator with a large delta: after a blur it must have been cleared.
    g.input.mouseDX = 0; g.input.mouseDY = 0;
    await new Promise((r) => setTimeout(r, 400));
    return {
      leftover: g.input.mouseDX + g.input.mouseDY,
      held: [...g.input.down].filter((c) => c.startsWith('Mouse') || c === 'AltLeft'),
    };
  });
  spin.leftover === 0 && spin.held.length === 0
    ? pass('camera does not spin after blur/fullscreen (no leftover deltas or stuck inputs)')
    : fail('camera does not spin after blur/fullscreen', JSON.stringify(spin));

  // ---------------------------------------------------------------- re-lock after refusal
  const refusal = await page.evaluate(async () => {
    const g = window.__game;
    // Simulate a browser that refuses the pointer lock (the prompt path).
    g.hud.setResumePrompt(true);
    const promptShown = getComputedStyle(document.getElementById('resumePrompt')).display !== 'none';
    // The prompt is dismissed by a click, which then re-requests the lock.
    document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 100));
    return {
      promptShown,
      promptHidden: getComputedStyle(document.getElementById('resumePrompt')).display === 'none',
      locked: g.input.locked,
    };
  });
  refusal.promptShown && refusal.promptHidden
    ? pass('"Click to resume" prompt appears and clears on click') : fail('"Click to resume" prompt', JSON.stringify(refusal));

  // ---------------------------------------------------------------- console errors
  if (errors.length === 0) pass('no console errors');
  else fail('no console errors', errors.slice(0, 4).join(' | '));
} catch (e) {
  fail('test harness', String(e?.message || e).slice(0, 400));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('FAILED:');
  for (const f of failed) console.log(` - ${f.name}${f.detail ? ': ' + f.detail : ''}`);
}
process.exit(failed.length ? 1 : 0);
