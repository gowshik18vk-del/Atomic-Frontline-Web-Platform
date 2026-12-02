// Boot smoke test for a FRESH CLONE of the GitHub repository.
// Proves the published branch actually loads and reaches the lobby, not just that it parses.
//
// Run: node tools/qa/clone_boot_test.mjs [url]
import { chromium } from 'playwright';

const URL = process.argv[2] || 'http://127.0.0.1:5199/';

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist',
    '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();

const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });

let ok = true;
const report = (name, pass, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ' ' + detail : ''}`);
  if (!pass) ok = false;
};

try {
  await page.goto(URL, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 120000 });
  await page.waitForTimeout(1500);

  const state = await page.evaluate(() => {
    const g = window.__game;
    return {
      hasMenu: !!g.menu,
      hasRenderer: !!g.renderer,
      loaderGone: !document.getElementById('loading'),
      hudEditor: !!g.hudEditor,
      virtualCursor: !!g.virtualCursor,
      hudLayout: !!g.hudLayout,
      multiplayer: !!g.multiplayer,
      page: g.menu?.page,
    };
  });
  report('game boots from the cloned repository', state.hasMenu && state.hasRenderer && state.loaderGone, JSON.stringify(state));
  report('custom HUD editor is present', state.hudEditor && state.hudLayout);
  report('virtual cursor is present', state.virtualCursor);
  report('multiplayer relay client is present', state.multiplayer);

  // Start a Battle Royale and a Clash Squad round from the cloned build.
  for (const key of ['br-solo', 'strike-squad']) {
    const r = await page.evaluate(async ([key]) => {
      const g = window.__game;
      g.menu.close();
      g.startMatch(key, key === 'strike-squad' ? 'dockyard' : 'ashfall');
      await new Promise((res) => setTimeout(res, 2200));
      return {
        modeKey: g.mode.key,
        battleRoyale: !!g.mode.battleRoyale,
        clashSquad: !!g.mode.clashSquad,
        actors: g.actors.length,
        state: g.match.state,
        round: g.match.clashRound,
        modeRound: g.mode.round,
      };
    }, [key]);
    const expected = key === 'br-solo'
      ? r.battleRoyale === true && r.clashSquad === false && r.actors === 30
      : r.clashSquad === true && r.battleRoyale === false && r.actors === 8 && r.round === 1 && r.modeRound === 1;
    report(`mode "${key}" starts with the correct rules`, expected, JSON.stringify(r));
  }

  // Event economy: the token floor must not refill the balance.
  const tokens = await page.evaluate(() => {
    const p = window.__game.menu.progression;
    p.data.eventTokens = 300;
    p._save();
    for (let i = 0; i < 40; i++) p.spin(() => 0.999999);
    const after = p.data.eventTokens;
    const stored = JSON.parse(localStorage.getItem(`atomicfrontline.progression.v1.${p.accountId}`) || 'null');
    return { after, stored: stored?.eventTokens };
  });
  report('event tokens are spent, not refilled', tokens.after < 300 && tokens.stored === tokens.after, JSON.stringify(tokens));

  const realErrors = errors.filter((e) => !/ERR_CONNECTION_REFUSED|Failed to fetch|net::ERR_/i.test(e));
  report('no console errors', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));
} catch (e) {
  report('test harness', false, String(e?.message || e).slice(0, 500));
} finally {
  await browser.close();
}

console.log(ok ? '\nCLONE BOOT TEST PASS' : '\nCLONE BOOT TEST FAIL');
process.exit(ok ? 0 : 1);
