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

  // ---------------------------------------------------------------- BUG: sign-in wiped the wallet
  // The cloud profile only ever holds the defaults written at profile creation (ruby: 1000,
  // pity: 0, no equippedOutfit). Copying those fields over the local state erased every Ruby the
  // player had earned, reset the Lucky Meter and unequipped the outfit on every sign-in.
  const wallet = await page.evaluate(() => {
    const p = window.__game.menu.progression;
    const saved = JSON.parse(JSON.stringify(p.data));
    const result = {};

    // 1. A signed-in player keeps the wallet they earned locally.
    p.data.ruby = 4321;
    p.data.pity = 5;
    p.data.walletSeeded = true;
    p.data.ownedOutfits = ['nightglass_recon'];
    p.data.equippedOutfit = 'nightglass_recon';
    p.adoptCloudWallet({ ruby: 1000, pity: 0 });
    result.afterSignIn = { ruby: p.data.ruby, pity: p.data.pity, outfit: p.data.equippedOutfit };

    // 2. A brand-new account is seeded from the cloud profile exactly once.
    p.data.walletSeeded = false;
    p.data.ruby = 0;
    p.adoptCloudWallet({ ruby: 1000, pity: 0 });
    result.seededRuby = p.data.ruby;
    p.data.ruby = 5000;
    p.adoptCloudWallet({ ruby: 1000, pity: 0 });
    result.rubyAfterSecondSignIn = p.data.ruby;

    // 3. A cloud outfit the player does not own must not be equipped.
    p.data.ownedOutfits = [];
    p.data.equippedOutfit = null;
    p.adoptCloudWallet({ ruby: 1000, pity: 0, equippedOutfit: 'nightglass_recon' });
    result.unownedCloudOutfit = p.data.equippedOutfit;

    p.data = saved;
    p._save();
    return result;
  });
  wallet.afterSignIn?.ruby === 4321 && wallet.afterSignIn?.pity === 5 && wallet.afterSignIn?.outfit === 'nightglass_recon'
    ? pass('signing in keeps the locally earned wallet (ruby / pity / outfit)', JSON.stringify(wallet.afterSignIn))
    : fail('signing in keeps the locally earned wallet', JSON.stringify(wallet));
  wallet.seededRuby === 1000 && wallet.rubyAfterSecondSignIn === 5000
    ? pass('cloud wallet seeds a new account once and never clobbers it afterwards', JSON.stringify(wallet))
    : fail('cloud wallet seeds a new account once', JSON.stringify(wallet));
  wallet.unownedCloudOutfit === null
    ? pass('cloud outfit that is not owned is not equipped', JSON.stringify({ outfit: wallet.unownedCloudOutfit }))
    : fail('cloud outfit that is not owned is not equipped', JSON.stringify(wallet));

  // ---------------------------------------------------------------- BUG: daily requisition unclaimable
  // setAccount() used to call recordDailyLogin(), which set lastLogin = today. The Events tab's
  // CLAIM button is driven by canClaimDailyLogin(), so it was permanently disabled and the reward
  // was granted silently (with no toast) instead of being announced.
  const claimable = await page.evaluate(() => {
    const p = window.__game.menu.progression;
    const original = p.accountId;
    const temp = `probe_claim_${Date.now()}`;
    const returned = p.setAccount(temp);
    const canClaim = p.canClaimDailyLogin();
    const lastLogin = p.data.lastLogin;
    p.setAccount(original);
    localStorage.removeItem(`atomicfrontline.progression.v1.${temp}`);
    return { returned, canClaim, lastLogin, restored: p.accountId };
  });
  claimable.canClaim === true && claimable.returned === null
    ? pass('a fresh account can claim the daily requisition', JSON.stringify(claimable))
    : fail('a fresh account can claim the daily requisition', JSON.stringify(claimable));

  // The CLAIM button in the Events tab must be enabled for a fresh account.
  const claimUi = await page.evaluate(async () => {
    const menu = window.__game.menu;
    const p = menu.progression;
    const original = p.accountId;
    const temp = `probe_claimui_${Date.now()}`;
    p.setAccount(temp);
    menu.action('home');
    menu.eventsTab = 'requisition';
    menu.action('events');
    await new Promise((r) => setTimeout(r, 700));
    const btn = document.querySelector('[data-claim-daily]');
    const state = { found: !!btn, disabled: btn ? btn.disabled : null, label: btn ? btn.textContent.trim() : null };
    p.setAccount(original);
    localStorage.removeItem(`atomicfrontline.progression.v1.${temp}`);
    menu.eventsTab = 'draw';
    return state;
  });
  claimUi.found && claimUi.disabled === false
    ? pass('the Events tab CLAIM button is enabled for a fresh account', JSON.stringify(claimUi))
    : fail('the Events tab CLAIM button is enabled for a fresh account', JSON.stringify(claimUi));

  // ---------------------------------------------------------------- BUG: rollover destroyed an unclaimed objective
  // refreshEventPeriods() reset every objective at the period boundary, so a mission that was
  // finished but not yet claimed lost its progress (and its token) overnight.
  const rollover = await page.evaluate(() => {
    const p = window.__game.menu.progression;
    const saved = JSON.parse(JSON.stringify(p.data));
    // 999 is above every objective target (the highest is 15), so `progress >= target` holds.
    p.data.eventMissions['daily-contact'].progress = 999;
    p.data.eventMissions['daily-contact'].claimed = false;
    p.data.eventMissions['weekly-victories'].progress = 999;
    p.data.eventMissions['weekly-victories'].claimed = false;
    // Pretend the last refresh happened in the previous period -> the next call is a rollover.
    p.data.eventDailyKey = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const d = new Date();
    const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    monday.setUTCDate(monday.getUTCDate() - 7);
    p.data.eventWeeklyKey = monday.toISOString().slice(0, 10);
    p.refreshEventPeriods(Date.now());
    const after = {
      daily: { ...p.data.eventMissions['daily-contact'] },
      weekly: { ...p.data.eventMissions['weekly-victories'] },
    };
    p.data = saved;
    p._save();
    return after;
  });
  rollover.daily?.progress >= 3 && !rollover.daily?.claimed
    && rollover.weekly?.progress >= 2 && !rollover.weekly?.claimed
    ? pass('a completed-but-unclaimed objective survives the period rollover', JSON.stringify(rollover))
    : fail('a completed-but-unclaimed objective survives the period rollover', JSON.stringify(rollover));

  // ---------------------------------------------------------------- BUG: Lucky Meter stuck at 7/7
  // Once every cosmetic is owned the guarantee can never be honoured, but the meter stayed
  // pinned at 7/7 and the UI kept advertising a guarantee.
  const pity = await page.evaluate(() => {
    const p = window.__game.menu.progression;
    const saved = JSON.parse(JSON.stringify(p.data));
    p.data.ownedSkins = ['ironveil_ak', 'redline_ak', 'longwatch_awm'];
    p.data.ownedOutfits = ['nightglass_recon'];
    p.data.ownedCosmetics = ['steelwall_banner', 'lastlight_emote'];
    const remaining = p.cosmeticsRemaining();
    p.data.pity = 7;
    p.data.eventTokens = 30;
    const res = p.spin(() => 0);
    const pityAfter = p.data.pity;
    p.data = saved;
    p._save();
    return { remaining, pityAfter, prizeType: res?.prize?.type, error: res?.error || null };
  });
  pity.remaining === false && pity.pityAfter === 0 && !pity.error
    ? pass('the Lucky Meter retires when the cosmetic pool is exhausted', JSON.stringify(pity))
    : fail('the Lucky Meter retires when the cosmetic pool is exhausted', JSON.stringify(pity));

  // ---------------------------------------------------------------- BUG: a bad RNG voided the spin
  // spin() indexed past the end of `eligible` with a NaN roll and threw AFTER deducting the
  // tokens but BEFORE saving: the player lost 3 tokens, got no prize and no feedback.
  const nanRoll = await page.evaluate(() => {
    const p = window.__game.menu.progression;
    const saved = JSON.parse(JSON.stringify(p.data));
    p.data.eventTokens = 30;
    let err = null;
    let res = null;
    try { res = p.spin(() => NaN); } catch (e) { err = String(e); }
    const out = {
      err,
      tokens: p.data.eventTokens,
      hasPrize: !!(res && res.prize),
      sectorIndex: res?.sectorIndex ?? null,
      spins: p.data.totalSpins,
    };
    p.data = saved;
    p._save();
    return out;
  });
  !nanRoll.err && nanRoll.hasPrize && nanRoll.tokens === 27
    ? pass('a NaN roll awards a prize and charges exactly one spin', JSON.stringify(nanRoll))
    : fail('a NaN roll awards a prize and charges exactly one spin', JSON.stringify(nanRoll));

  // The same thing through the real button handler: no unhandled rejection, flag cleared.
  const nanUi = await page.evaluate(async () => {
    const menu = window.__game.menu;
    const p = menu.progression;
    const saved = JSON.parse(JSON.stringify(p.data));
    p.data.eventTokens = 30;
    const originalRandom = Math.random;
    Math.random = () => NaN;
    let err = null;
    try { await menu._triggerLuckySpin(); } catch (e) { err = String(e); }
    Math.random = originalRandom;
    const out = { err, isSpinning: menu._isSpinning, tokens: p.data.eventTokens };
    p.data = saved;
    p._save();
    return out;
  });
  !nanUi.err && nanUi.isSpinning === false && nanUi.tokens === 27
    ? pass('the spin button survives a NaN roll (no crash, no lost tokens)', JSON.stringify(nanUi))
    : fail('the spin button survives a NaN roll', JSON.stringify(nanUi));

  // ---------------------------------------------------------------- BUG: the match reward was credited 2.5 s late
  // main.js credited the reward from the 2.5 s death-animation timer, so reloading the page
  // inside that window lost the reward entirely and a new match started inside the window was
  // credited with the previous match's result.
  const rewardTiming = await page.evaluate(async () => {
    const menu = window.__game.menu;
    const p = menu.progression;
    const saved = JSON.parse(JSON.stringify(p.data));
    const before = p.data.ruby;
    menu.creditMatchReward({ won: 'VICTORY', kills: 2, score: 400 });
    const immediate = p.data.ruby - before;
    // Crediting the same result a second time must be impossible: creditMatchReward is called
    // once per match end, but the card must never add the reward on top of it.
    const cardBefore = p.data.ruby;
    menu.showEnd({ won: 'VICTORY', kills: 2, score: 400 }, { ruby: immediate });
    const afterCard = p.data.ruby - cardBefore;
    document.querySelectorAll('.match-end-overlay').forEach((n) => n.remove());
    p.data = saved;
    p._save();
    return { immediate, afterCard };
  });
  rewardTiming.immediate > 0 && rewardTiming.afterCard === 0
    ? pass('the match reward is credited immediately and only once', JSON.stringify(rewardTiming))
    : fail('the match reward is credited immediately and only once', JSON.stringify(rewardTiming));

  // ---------------------------------------------------------------- BUG: the wheel snapped back to 0° on re-render
  const wheelRotation = await page.evaluate(async () => {
    const menu = window.__game.menu;
    menu._wheelCurrentRotation = 6 * 360 + 144;
    menu.eventsTab = 'draw';
    menu.page = 'events';
    // renderPage() re-renders the current page. action('events') would toggle back to 'home'
    // because the page is already 'events'.
    menu.renderPage();
    await new Promise((r) => setTimeout(r, 700));
    const wheel = document.querySelector('.lucky-royale-wheel-svg');
    const transform = wheel?.style.transform || '';
    // Re-render once more and make sure the rotation survives.
    menu.renderPage();
    await new Promise((r) => setTimeout(r, 400));
    const wheel2 = document.querySelector('.lucky-royale-wheel-svg');
    const transform2 = wheel2?.style.transform || '';
    const out = { found: !!wheel2, transform, transform2 };
    menu._wheelCurrentRotation = 0;
    return out;
  });
  wheelRotation.found && /rotate\(\s*2304deg\s*\)/.test(wheelRotation.transform2) && wheelRotation.transform2 === wheelRotation.transform
    ? pass('the wheel keeps its rotation when the page is re-rendered', JSON.stringify(wheelRotation))
    : fail('the wheel keeps its rotation when the page is re-rendered', JSON.stringify(wheelRotation));

  // ---------------------------------------------------------------- BUG: the lobby event tiles fired twice
  // The lobby's MISSIONS / EVENTS shortcuts carry both data-act and data-event-tab, so they were
  // handled by the delegated #menu listener AND by bindPage(): the click sound played twice and
  // the page was rendered twice per click.
  const tileBinding = await page.evaluate(async () => {
    const menu = window.__game.menu;
    menu.action('home');
    await new Promise((r) => setTimeout(r, 600));
    const tile = document.querySelector('#menu [data-act="events"][data-event-tab]');
    if (!tile) return { found: false };
    let sounds = 0;
    const original = menu.game.audio.ui;
    menu.game.audio.ui = (name) => { if (name === 'click') sounds++; return original?.call(menu.game.audio, name); };
    tile.click();
    await new Promise((r) => setTimeout(r, 500));
    menu.game.audio.ui = original;
    return { found: true, sounds, page: menu.page, tab: menu.eventsTab };
  });
  tileBinding.found && tileBinding.sounds === 1
    ? pass('a lobby event tile plays the click sound exactly once', JSON.stringify(tileBinding))
    : fail('a lobby event tile plays the click sound exactly once', JSON.stringify(tileBinding));

  // ---------------------------------------------------------------- bot-filled modes
  // The checks above navigate to the Events tab; the mode entries live on the home screen.
  await page.evaluate(() => window.__game.menu.action('home'));
  await page.waitForTimeout(600);
  for (const mode of ['br-solo', 'br-squad', 'strike-squad']) {
    const modeName = mode;
    const res = await page.evaluate(async (m) => {
      const g = window.__game;
      // The mode buttons are not exposed as [data-act] tiles, so the probe used to skip every
      // mode with "no menu entry" and this whole section never ran. Start the match through the
      // same entry point the lobby uses instead.
      g.startMatch(m, m === 'strike-squad' ? 'dockyard' : 'ashfall');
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
