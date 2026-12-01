// Probe: stale mode flags leaking between consecutive matches (Match.start uses Object.assign
// over `def`, which does NOT clear flags that the next mode does not define).
import { chromium } from 'playwright';

const results = [];
const pass = (n, d = '') => { results.push({ ok: true, n, d }); console.log(`PASS ${n}${d ? ' ' + d : ''}`); };
const fail = (n, d = '') => { results.push({ ok: false, n, d }); console.log(`FAIL ${n}${d ? ' ' + d : ''}`); };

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

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
  await page.waitForTimeout(1500);

  // Sequential matches, reading the live mode flags after each start.
  const sequence = ['br-solo', 'strike-squad', 'tdm', 'ffa', 'strike-squad', 'tdm'];
  const seen = [];
  for (const key of sequence) {
    const st = await page.evaluate(async ([key]) => {
      const g = window.__game;
      g.menu.close();
      g.startMatch(key, key === 'strike-squad' ? 'dockyard' : key === 'tdm' ? 'dockyard' : 'ashfall');
      await new Promise((r) => setTimeout(r, 1800));
      return {
        requested: key,
        modeKey: g.mode.key,
        battleRoyale: !!g.mode.battleRoyale,
        clashSquad: !!g.mode.clashSquad,
        players: g.mode.players ?? null,
        rounds: g.mode.rounds ?? null,
        wins: g.mode.wins ?? null,
        buyPhaseSeconds: g.mode.buyPhaseSeconds ?? null,
        startingCoins: g.mode.startingCoins ?? null,
        teamSize: g.mode.teamSize,
        actors: g.actors.length,
        state: g.match.state,
        clashPhase: g.match.clashPhase,
      };
    }, [key]);
    seen.push(st);
    console.log(`  ${JSON.stringify(st)}`);
  }

  // Expected: each mode must carry ONLY its own flags.
  const expected = {
    'br-solo': { battleRoyale: true, clashSquad: false },
    'strike-squad': { battleRoyale: false, clashSquad: true },
    'tdm': { battleRoyale: false, clashSquad: false },
    'ffa': { battleRoyale: false, clashSquad: false },
  };
  const stale = seen.filter((s) => s.battleRoyale !== expected[s.requested].battleRoyale
    || s.clashSquad !== expected[s.requested].clashSquad);
  stale.length === 0
    ? pass('mode flags never leak between consecutive matches')
    : fail('mode flags leak between consecutive matches',
      stale.map((s) => `${s.requested} -> battleRoyale=${s.battleRoyale} clashSquad=${s.clashSquad}`).join('; '));

  // Concretely: a Clash Squad match started right after a BR match must use the clash rules.
  const brThenClash = seen[1];
  brThenClash.clashSquad === true && brThenClash.battleRoyale === false && brThenClash.clashPhase === 'buy'
    ? pass('Clash Squad after Battle Royale uses clash round rules')
    : fail('Clash Squad after Battle Royale uses clash round rules', JSON.stringify(brThenClash));

  // A TDM match started right after a Clash Squad match must use the score limit, not clash rounds.
  const clashThenTdm = seen[2];
  clashThenTdm.clashSquad === false && clashThenTdm.battleRoyale === false
    ? pass('TDM after Clash Squad uses TDM rules')
    : fail('TDM after Clash Squad uses TDM rules', JSON.stringify(clashThenTdm));

  // TDM after BR must not run the BR "last team alive" branch.
  const brThenTdm = await page.evaluate(async () => {
    const g = window.__game;
    g.startMatch('br-solo', 'ashfall');
    await new Promise((r) => setTimeout(r, 1500));
    g.startMatch('tdm', 'dockyard');
    await new Promise((r) => setTimeout(r, 1500));
    return { battleRoyale: !!g.mode.battleRoyale, clashSquad: !!g.mode.clashSquad, modeKey: g.mode.key };
  });
  brThenTdm.battleRoyale === false
    ? pass('TDM after Battle Royale clears battleRoyale')
    : fail('TDM after Battle Royale clears battleRoyale', JSON.stringify(brThenTdm));

  if (errors.length === 0) pass('no console errors');
  else fail('no console errors', errors.slice(0, 4).join(' | '));
} catch (e) {
  fail('test harness', String(e?.message || e).slice(0, 500));
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) { console.log('FAILED:'); for (const f of failed) console.log(` - ${f.n}${f.d ? ': ' + f.d : ''}`); }
process.exit(failed.length ? 1 : 0);
