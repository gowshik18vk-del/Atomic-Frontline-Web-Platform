// Regression coverage for pause-menu navigation, cursor ownership and audio recovery.
// Run with the dev server on :5173: node tools/qa/runtime_menu_audio_test.mjs
import { chromium } from 'playwright';

const URL = 'http://127.0.0.1:5173/';
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' ' + detail : ''}`);
};

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 300)));

try {
  await page.goto(URL, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 240000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 240000 });
  await page.waitForTimeout(500);

  await page.evaluate(() => {
    const m = window.__game.menu;
    if (m.authState !== 'authenticated') m.activateGuest('QA_RUNTIME');
    m.open(false, 'home');
  });
  await page.waitForFunction(() => document.querySelector('#menu [data-act="settings"]'), null, { timeout: 30000 });

  // A real click on the lobby Settings button must initialise audio and render Settings.
  await page.click('#menu [data-act="settings"]');
  await page.waitForSelector('input[data-set="volume"]', { timeout: 10000 });
  const lobbySettings = await page.evaluate(() => ({
    page: window.__game.menu.page,
    audio: window.__game.audio.ctx?.state || 'none',
  }));
  check('lobby Settings renders its page', lobbySettings.page === 'settings');
  check('audio context starts running after a UI click', lobbySettings.audio === 'running', lobbySettings.audio);

  // Pause -> Settings / Controls used to redraw the pause card, so both buttons looked dead.
  await page.evaluate(() => {
    const g = window.__game;
    g.menu.close();
    g.startMatch('tdm', 'dockyard');
    g.paused = true;
    g.input.unlock();
    g.menu.open(true);
  });
  await page.waitForSelector('#menu [data-act="settings"]', { timeout: 30000 });
  await page.click('#menu [data-act="settings"]');
  await page.waitForSelector('input[data-set="volume"]', { timeout: 10000 });
  const pausedSettings = await page.evaluate(() => ({
    page: window.__game.menu.page,
    pauseCards: document.querySelectorAll('#menu .pause-screen').length,
    heading: document.querySelector('#menu .screen-subpage h2')?.textContent || '',
  }));
  check('pause Settings actually opens Settings', pausedSettings.page === 'settings' && pausedSettings.pauseCards === 0 && pausedSettings.heading === 'SETTINGS', JSON.stringify(pausedSettings));

  await page.click('#menu .screen-back-bar [data-act="home"]');
  await page.waitForSelector('#menu .pause-screen', { timeout: 10000 });
  await page.click('#menu [data-act="controls"]');
  await page.waitForSelector('#menu .screen-subpage', { timeout: 10000 });
  const pausedControls = await page.evaluate(() => ({
    page: window.__game.menu.page,
    pauseCards: document.querySelectorAll('#menu .pause-screen').length,
    heading: document.querySelector('#menu .screen-subpage h2')?.textContent || '',
  }));
  check('pause Controls actually opens Controls', pausedControls.page === 'controls' && pausedControls.pauseCards === 0 && pausedControls.heading.includes('CONTROLS'), JSON.stringify(pausedControls));

  await page.click('#menu .screen-back-bar [data-act="home"]');
  await page.waitForSelector('#menu [data-act="resume"]', { timeout: 10000 });

  // The summon key must not create a cursor above the menu (it would swallow button clicks).
  const menuCursor = await page.evaluate(() => {
    const g = window.__game;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'AltLeft', key: 'Alt', bubbles: true, cancelable: true }));
    const state = {
      logical: g.input.cursorActive,
      visible: g.virtualCursor.active,
      menuOpen: g.menu.isOpen,
    };
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'AltLeft', key: 'Alt', bubbles: true, cancelable: true }));
    return state;
  });
  check('gameplay cursor cannot activate over the menu', !menuCursor.logical && !menuCursor.visible && menuCursor.menuOpen, JSON.stringify(menuCursor));

  await page.click('#menu [data-act="resume"]');
  await page.waitForFunction(() => !window.__game.menu.isOpen && !window.__game.paused, null, { timeout: 10000 });
  check('Resume still closes the pause menu', true);

  // Suspended WebAudio must resume from a real user gesture without visiting the menu.
  const suspended = await page.evaluate(async () => {
    const ctx = window.__game.audio.ctx;
    await ctx.suspend();
    return ctx.state;
  });
  await page.mouse.click(20, 20);
  await page.waitForFunction(() => window.__game.audio.ctx.state === 'running', null, { timeout: 10000 }).catch(() => {});
  const resumedState = await page.evaluate(() => window.__game.audio.ctx.state);
  check('suspended audio resumes on canvas input', suspended === 'suspended' && resumedState === 'running', `${suspended} -> ${resumedState}`);

  // OS/device interruptions report "interrupted"; the same recovery path must handle it and consume rejections.
  const interrupted = await page.evaluate(async () => {
    const ctx = window.__game.audio.ctx;
    await ctx.suspend();
    const originalResume = ctx.resume;
    let calls = 0;
    Object.defineProperty(ctx, 'state', { configurable: true, get: () => 'interrupted' });
    ctx.resume = () => { calls++; return originalResume.call(ctx).catch(() => {}); };
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    // Restore the real accessors right after the gesture. Poll instead of assuming a fixed delay:
    // the first live match frames can block the main thread for ~1 s while programs link.
    delete ctx.state;
    ctx.resume = originalResume;
    for (let i = 0; i < 60 && ctx.state !== 'running'; i++) await new Promise((r) => setTimeout(r, 50));
    return { calls, state: ctx.state };
  });
  check('interrupted audio resumes on a pointer gesture', interrupted.calls === 1 && interrupted.state === 'running', JSON.stringify(interrupted));

  const rejectedResume = await page.evaluate(async () => {
    const ctx = window.__game.audio.ctx;
    await ctx.suspend();
    const originalResume = ctx.resume;
    ctx.resume = () => Promise.reject(new Error('QA simulated resume rejection'));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }));
    await new Promise((r) => setTimeout(r, 100));
    ctx.resume = originalResume;
    await ctx.resume();
    return ctx.state;
  });
  check('a rejected audio resume is handled and can recover later', rejectedResume === 'running', rejectedResume);

  // Ten seconds of live simulation must continue to advance after menu/audio churn.
  const simulation = await page.evaluate(() => {
    const g = window.__game;
    const render = g.renderer.render;
    const paused = g.paused;
    g.renderer.render = () => {};
    g.paused = false;
    const startFrame = g.frame;
    try {
      for (let i = 0; i < 300; i++) g.update(1 / 30);
    } finally {
      g.renderer.render = render;
      g.paused = paused;
    }
    return { frames: g.frame - startFrame, started: g.started, live: g.match.state, alive: g.player.alive };
  });
  check('live simulation keeps advancing after the fixes', simulation.frames === 300 && simulation.started && simulation.live === 'live', JSON.stringify(simulation));

  const realErrors = errors.filter((e) => !/favicon|autoplay|AudioContext|WebGL|GL_INVALID|deprecat|net::|Failed to load resource|DB_TIMEOUT|Firebase Auth/i.test(e));
  check('no real console errors', realErrors.length === 0, JSON.stringify(realErrors.slice(0, 6)));
} catch (error) {
  check('test harness', false, String(error?.message || error).slice(0, 500));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('FAILED:');
  for (const failure of failed) console.log(` - ${failure.name}`);
}
process.exit(failed.length ? 1 : 0);
