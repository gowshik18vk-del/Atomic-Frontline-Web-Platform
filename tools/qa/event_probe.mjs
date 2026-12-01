// Runtime bug probe for the Lucky Royale / event economy and the bot-filled modes.
// Run: node tools/qa/event_probe.mjs   (needs `vite preview` on :5173)
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';

const SHOTS = 'tools/qa/shots/events';
mkdirSync(SHOTS, { recursive: true });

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
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 300)));

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
  await page.waitForTimeout(1500);

  // ---------------------------------------------------------------- events page renders
  await page.evaluate(() => window.__game.menu.action('events'));
  await page.waitForTimeout(900);
  const eventsPage = await page.evaluate(() => ({
    page: window.__game.menu.page,
    wheel: !!document.querySelector('.lucky-royale-wheel-svg'),
    sectors: document.querySelectorAll('.wheel-sectors-group path').length,
    spinBtn: !!document.querySelector('[data-action-spin]'),
    missions: document.querySelectorAll('[data-claim-mission]').length,
    tokens: window.__game.menu.progression?.data?.eventTokens,
  }));
  eventsPage.page === 'events' && eventsPage.wheel && eventsPage.sectors > 0 && eventsPage.spinBtn
    ? pass('events page renders with wheel + spin button', JSON.stringify(eventsPage))
    : fail('events page renders', JSON.stringify(eventsPage));
  await page.screenshot({ path: `${SHOTS}/01-events-page.png` });

  // ---------------------------------------------------------------- BUG: token balance is refilled on reload
  const tokenFloor = await page.evaluate(async () => {
    const menu = window.__game.menu;
    const p = menu.progression;
    // Make sure there is a balance to spend (the probe never activates a guest profile).
    p.data.eventTokens = 300;
    p._save();
    const before = p.data.eventTokens;
    // Burn tokens through the real spin path (bypassing the 4.8 s animation by calling the model).
    for (let i = 0; i < 40; i++) p.spin(() => 0.999999);
    const afterSpin = p.data.eventTokens;
    const stored = JSON.parse(localStorage.getItem(`atomicfrontline.progression.v1.${p.accountId}`) || 'null');
    return {
      before, afterSpin,
      storedBalance: stored?.eventTokens,
      storedKey: `atomicfrontline.progression.v1.${p.accountId}`,
      localKeys: Object.keys(localStorage).filter((k) => k.includes('progression')),
    };
  });
  const burned = tokenFloor.afterSpin < tokenFloor.before;
  const storedBalance = tokenFloor.storedBalance;
  burned && storedBalance != null && storedBalance === tokenFloor.afterSpin
    ? pass('token balance persists the spent amount to storage', JSON.stringify(tokenFloor))
    : fail('token balance persists the spent amount to storage', JSON.stringify(tokenFloor));

  // Now reload and see whether the balance is refilled.
  await page.reload({ waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
  await page.waitForTimeout(1200);
  const afterReload = await page.evaluate(() => ({
    tokens: window.__game.menu.progression?.data?.eventTokens,
    ruby: window.__game.menu.progression?.data?.ruby,
  }));
  // The in-memory balance before reload was `afterSpin`; after reload it must be the SAME.
  if (afterReload.tokens === tokenFloor.afterSpin) {
    pass('token balance survives a reload unchanged', JSON.stringify(afterReload));
  } else {
    fail('token balance survives a reload unchanged',
      `spent down to ${tokenFloor.afterSpin}, reload restored ${afterReload.tokens} (floor is 200) — tokens are refilled for free`);
  }
  if (afterReload.ruby === undefined) fail('ruby readable');
  else pass('ruby readable after reload', String(afterReload.ruby));

  // ---------------------------------------------------------------- spin cannot be double-spent
  const doubleSpend = await page.evaluate(async () => {
    const menu = window.__game.menu;
    const p = menu.progression;
    const before = p.data.eventTokens;
    // Fire the real UI handler 5 times in the same tick (rapid double-click).
    menu._triggerLuckySpin();
    menu._triggerLuckySpin();
    menu._triggerLuckySpin();
    menu._triggerLuckySpin();
    menu._triggerLuckySpin();
    await new Promise((r) => setTimeout(r, 300));
    const after = p.data.eventTokens;
    return { before, after, spent: before - after, isSpinning: menu._isSpinning };
  });
  doubleSpend.spent === 3
    ? pass('rapid clicks spend exactly one spin (3 tokens)', JSON.stringify(doubleSpend))
    : fail('rapid clicks spend exactly one spin (3 tokens)', JSON.stringify(doubleSpend));

  // ---------------------------------------------------------------- spin while navigating away
  const navAway = await page.evaluate(async () => {
    const menu = window.__game.menu;
    // Wait for any in-flight spin to finish first.
    for (let i = 0; i < 40 && menu._isSpinning; i++) await new Promise((r) => setTimeout(r, 200));
    const before = menu.progression.data.eventTokens;
    menu._triggerLuckySpin();
    await new Promise((r) => setTimeout(r, 200));
    const midSpin = menu.progression.data.eventTokens;
    // User leaves the events page while the wheel is still spinning.
    menu.action('home');
    await new Promise((r) => setTimeout(r, 5400));
    return {
      spent: before - midSpin,
      page: menu.page,
      modalPresent: !!document.getElementById('luckyRewardModal'),
      modalParent: document.getElementById('luckyRewardModal')?.parentElement?.tagName || null,
      isSpinning: menu._isSpinning,
    };
  });
  navAway.spent === 3 && !navAway.isSpinning
    ? pass('spinning then navigating away consumes exactly one spin and clears the flag', JSON.stringify(navAway))
    : fail('spinning then navigating away', JSON.stringify(navAway));
  await page.screenshot({ path: `${SHOTS}/02-after-nav-away.png` });

  // ---------------------------------------------------------------- daily login double claim
  const daily = await page.evaluate(() => {
    const p = window.__game.menu.progression;
    const rubyBefore = p.data.ruby;
    const streakBefore = p.data.loginStreak;
    const a = p.claimDailyLogin();
    const b = p.claimDailyLogin();
    return { a, b, rubyDelta: p.data.ruby - rubyBefore, streakBefore, streakAfter: p.data.loginStreak };
  });
  !daily.b?.error ? fail('second daily login claim is rejected', JSON.stringify(daily))
    : pass('second daily login claim is rejected', daily.b.error);

  // ---------------------------------------------------------------- mission double claim
  const mission = await page.evaluate(() => {
    const p = window.__game.menu.progression;
    const id = Object.keys(p.data.eventMissions)[0];
    const m = p.data.eventMissions[id];
    p.data.eventMissions[id].progress = p.data.eventMissions[id].progress; // keep as-is
    const target = window.__game.menu.progression.data.eventMissions[id];
    const before = p.data.eventTokens;
    const first = p.claimMission(id);
    const second = p.claimMission(id);
    return { id, claimed: target.claimed, first, second, tokenDelta: p.data.eventTokens - before };
  });
  // Claiming a mission that is not complete must fail, and claiming twice must not double-grant.
  if (mission.first?.error) {
    mission.second?.error
      ? pass('incomplete mission cannot be claimed (and cannot be double-claimed)', JSON.stringify({ first: mission.first.error, second: mission.second.error }))
      : fail('incomplete mission cannot be double-claimed', JSON.stringify(mission));
  } else {
    mission.tokenDelta === 0 || !mission.second?.error
      ? fail('completed mission can be claimed twice (double reward)', JSON.stringify(mission))
      : pass('completed mission cannot be claimed twice', JSON.stringify(mission));
  }

  // ---------------------------------------------------------------- bot-filled modes
  for (const mode of ['br-solo', 'br-squad', 'strike-squad']) {
    const modeName = await page.evaluate((m) => {
      const acts = [...document.querySelectorAll('#menu [data-act]')].map((b) => b.dataset.act);
      return acts.includes(m) ? m : null;
    }, mode);
    if (!modeName) { console.log(`SKIP mode ${mode} (no menu entry)`); continue; }
    const res = await page.evaluate(async (m) => {
      const g = window.__game;
      g.selectedMap = m === 'strike-squad' ? 'dockyard' : 'ashfall';
      g.menu.action(m);
      await new Promise((r) => setTimeout(r, 4000));
      return {
        started: g.started, state: g.match?.state,
        playerCount: g.match?.players?.length ?? null,
        alive: g.match?.alive?.length ?? g.match?.aliveCount ?? null,
        round: g.match?.round ?? null,
        teams: g.match?.teams ? Object.keys(g.match.teams).length : null,
      };
    }, modeName);
    await page.waitForTimeout(3000);
    const live = await page.evaluate(() => {
      const g = window.__game;
      return {
        started: g.started,
        state: g.match?.state,
        hp: g.player?.health,
        alive: g.match?.alive?.length ?? g.match?.aliveCount ?? null,
        round: g.match?.round ?? null,
        playerCount: g.match?.players?.length ?? null,
        scoreKeys: g.match?.scores ? Object.keys(g.match.scores).length : null,
      };
    });
    res.started && live.started
      ? pass(`mode ${modeName} starts and stays live`, JSON.stringify({ res, live }))
      : fail(`mode ${modeName} starts and stays live`, JSON.stringify({ res, live }));
    await page.screenshot({ path: `${SHOTS}/03-mode-${modeName}.png` });

    // End the round and make sure the game returns to a clean state.
    const ended = await page.evaluate(async () => {
      const g = window.__game;
      try { g.match?.end?.('VICTORY'); } catch (e) { return { error: String(e) }; }
      await new Promise((r) => setTimeout(r, 3000));
      return {
        state: g.match?.state,
        started: g.started,
        endCard: !!document.querySelector('.match-end-overlay'),
      };
    });
    ended.error ? fail(`mode ${modeName} match end throws`, ended.error)
      : pass(`mode ${modeName} match ends cleanly`, JSON.stringify(ended));
    await page.screenshot({ path: `${SHOTS}/04-mode-${modeName}-end.png` });
    // leave the match
    await page.evaluate(() => {
      const g = window.__game;
      document.querySelector('.match-end-overlay [data-act="home"]')?.click();
      g.menu.action('leave');
    });
    await page.waitForTimeout(1400);
  }

  // ---------------------------------------------------------------- 10x reward grid
  // The 10-spin grid branch used to render "+undefined Ruby" for cosmetic prizes, because
  // cosmetics have no `amount`. Drive the modal directly with a mixed 10x result set.
  const grid10 = await page.evaluate(() => {
    const menu = window.__game.menu;
    const cosmetics = menu.progression.constructor;
    const results = [
      { prize: { type: 'cosmetic', id: 'steelwall_banner' } },
      { prize: { type: 'cosmetic', id: 'lastlight_emote' } },
      { prize: { type: 'ruby', amount: 250 } },
      { prize: { type: 'ruby', amount: 1500 } },
      { prize: { type: 'skin', id: 'redline_ak' } },
      { prize: { type: 'outfit', id: 'nightglass_recon' } },
      { prize: { type: 'ruby', amount: 500 } },
      { prize: { type: 'ruby', amount: 900 } },
      { prize: { type: 'ruby', amount: 300 } },
      { prize: { type: 'ruby', amount: 700 } },
    ];
    menu._showLuckyRewardModal({ results, bestPrize: results[0].prize });
    const grid = document.querySelector('.reward-grid-10');
    const items = [...(grid?.querySelectorAll('.reward-grid-item span') || [])].map((n) => n.textContent.trim());
    const highlights = [...(grid?.querySelectorAll('.reward-grid-item.highlight') || [])].length;
    document.querySelector('.reward-modal .modal-close, .reward-modal [data-modal-close]')?.click();
    document.querySelectorAll('.modal-backdrop, .modal').forEach((n) => n.remove());
    void cosmetics;
    return { count: items.length, items, highlights, hasUndefined: items.some((t) => t.includes('undefined')) };
  });
  grid10.count === 10 && !grid10.hasUndefined
    ? pass('10x reward grid renders every prize without "undefined"', JSON.stringify(grid10.items))
    : fail('10x reward grid renders every prize without "undefined"', JSON.stringify(grid10));

  // ---------------------------------------------------------------- console errors
  if (errors.length === 0) pass('no console errors');
  else fail('no console errors', errors.slice(0, 5).join(' | '));
} catch (e) {
  fail('test harness', String(e?.message || e).slice(0, 500));
} finally {
  await browser.close();
}

writeFileSync(`${SHOTS}/probe.json`, JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('FAILED:');
  for (const f of failed) console.log(` - ${f.n}${f.d ? ': ' + f.d : ''}`);
}
process.exit(failed.length ? 1 : 0);
