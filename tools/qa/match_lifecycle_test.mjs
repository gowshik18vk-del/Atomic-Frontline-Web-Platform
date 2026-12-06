// End-to-end match lifecycle regression: lobby start -> pause -> resume -> match end ->
// return to lobby -> start again -> abort. Catches stuck pause states, dead end-card
// buttons, missing lobby return and audio loss across the whole flow.
// Run with the dev server on :5173: node tools/qa/match_lifecycle_test.mjs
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

const state = () => page.evaluate(() => {
  const g = window.__game;
  return {
    started: g.started,
    paused: g.paused,
    matchState: g.match.state,
    menuOpen: g.menu.isOpen,
    menuPage: g.menu.page,
    menuPaused: g.menu.paused,
    hudVisible: !!g.hud?.root && !g.hud.root.classList.contains('hidden'),
    lobbyVisible: !!g.lobby?.group?.visible,
    audio: g.audio.ctx?.state || 'none',
  };
});

try {
  await page.goto(URL, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 240000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 240000 });
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const m = window.__game.menu;
    if (m.authState !== 'authenticated') m.activateGuest('QA_LIFECYCLE');
    m.open(false, 'home');
  });
  await page.waitForSelector('#menu [data-party-start-btn]', { timeout: 30000 });

  // ---- 1. lobby -> live match via the rendered START control
  await page.click('#menu [data-party-start-btn]');
  await page.waitForFunction(() => window.__game.started && window.__game.match.state === 'live' && !window.__game.menu.isOpen, null, { timeout: 60000 });
  const live = await state();
  check('START launches a live match', live.started && !live.paused && live.matchState === 'live' && !live.menuOpen, JSON.stringify(live));
  check('HUD is visible in the match', live.hudVisible);

  // ---- 2. pause -> Resume
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__game.menu.isOpen && window.__game.paused, null, { timeout: 10000 });
  await page.waitForSelector('#menu .pause-screen [data-act="resume"]', { timeout: 10000 });
  await page.click('#menu .pause-screen [data-act="resume"]');
  await page.waitForFunction(() => !window.__game.menu.isOpen && !window.__game.paused, null, { timeout: 10000 });
  check('Escape pause + Resume resumes the match', true);

  // ---- 3. real match end (Match.end -> onMatchEnd -> 2.5 s death animation -> end card)
  await page.evaluate(() => window.__game.match.end('VICTORY'));
  const endedImmediately = await state();
  check('match end waits for the death animation instead of freezing instantly', endedImmediately.matchState === 'ended' && endedImmediately.started, JSON.stringify(endedImmediately));
  await page.waitForSelector('.match-end-overlay [data-act="home"]', { timeout: 15000 });
  const endState = await state();
  check('end card appears after the match ends', true);
  check('simulation is fully stopped on the end card', !endState.started && !endState.hudVisible, JSON.stringify(endState));
  check('audio is still running on the end card', endState.audio === 'running', endState.audio);

  // ---- 4. RETURN TO LOBBY must restore the interactive lobby
  await page.click('.match-end-overlay [data-act="home"]');
  await page.waitForFunction(() => !document.querySelector('.match-end-overlay') && window.__game.menu.isOpen && window.__game.menu.page === 'home', null, { timeout: 10000 });
  await page.waitForSelector('#menu [data-party-start-btn]', { timeout: 10000 });
  const lobby = await state();
  check('RETURN TO LOBBY restores the lobby menu', lobby.menuOpen && lobby.menuPage === 'home' && !lobby.menuPaused, JSON.stringify(lobby));
  check('lobby scene is visible after returning', lobby.lobbyVisible, JSON.stringify(lobby));
  check('game is not left paused in the lobby', !lobby.paused, JSON.stringify(lobby));

  // ---- 5. a second match must start cleanly from the same lobby
  await page.click('#menu [data-party-start-btn]');
  await page.waitForFunction(() => window.__game.started && window.__game.match.state === 'live' && !window.__game.menu.isOpen, null, { timeout: 60000 });
  const restart = await state();
  check('a second match starts from the returned lobby', restart.started && !restart.paused && restart.matchState === 'live', JSON.stringify(restart));

  const advance = await page.evaluate(() => {
    const g = window.__game;
    const render = g.renderer.render;
    g.renderer.render = () => {};
    const start = g.frame;
    try { for (let i = 0; i < 120; i++) g.update(1 / 30); } finally { g.renderer.render = render; }
    return { advanced: g.frame - start, live: g.match.state, alive: g.player.alive };
  });
  check('second match keeps simulating', advance.advanced === 120 && advance.live === 'live', JSON.stringify(advance));

  // ---- 6. abort from pause -> lobby, then audio + buttons still usable
  await page.keyboard.press('Escape');
  await page.waitForSelector('#menu .pause-screen [data-act="leave"]', { timeout: 10000 });
  await page.click('#menu .pause-screen [data-act="leave"]');
  await page.waitForFunction(() => !window.__game.started && window.__game.menu.isOpen && window.__game.menu.page === 'home', null, { timeout: 10000 });
  const abort = await state();
  check('ABORT & RETURN TO LOBBY returns to an unpaused lobby', abort.menuPage === 'home' && !abort.paused && !abort.started, JSON.stringify(abort));
  await page.click('#menu [data-act="settings"]');
  await page.waitForSelector('input[data-set="volume"]', { timeout: 10000 });
  check('lobby buttons still work after a full match cycle', (await page.evaluate(() => window.__game.menu.page)) === 'settings');
  check('audio still running after the full cycle', (await page.evaluate(() => window.__game.audio.ctx?.state)) === 'running');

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
