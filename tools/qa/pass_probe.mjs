// Elite Pass probe: season track rendering, XP/tiering, claim gating, premium upgrade, season reset.
// Run: node tools/qa/pass_probe.mjs   (needs `vite preview` on :5173)
import { chromium } from 'file:///C:/Users/Akshaya-Gowshik/Documents/Codex/2026-11-14/manus-plugin-app-694e289261b08191b244259e30ce0836-openai-curated/outputs/AtomicFrontline/node_modules/playwright/index.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const SHOTS = 'tools/qa/shots/pass';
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
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 400)));

try {
  await page.goto('http://127.0.0.1:5173/', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__game?.menu && window.__game?.renderer, null, { timeout: 180000 });
  await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 60000 });
  await page.waitForTimeout(1500);

  // Reset to a clean guest wallet so the probe is deterministic.
  await page.evaluate(() => {
    const p = window.__game.menu.progression;
    p.data.ruby = 1000;
    p.data.passTier = 0;
    p.data.passXp = 0;
    p.data.passPremium = false;
    p.data.passClaimed = [];
    p._save();
  });

  // ---------------------------------------------------------------- lobby tile + page render
  await page.evaluate(() => window.__game.menu.action('home'));
  await page.waitForTimeout(600);
  const tile = await page.evaluate(() => {
    const el = document.querySelector('#menu [data-act="pass"]');
    return { found: !!el, label: el?.querySelector('.ff-tile-label')?.textContent?.trim() || null };
  });
  tile.found && /ELITE PASS/i.test(tile.label || '')
    ? pass('lobby has an ELITE PASS nav tile', JSON.stringify(tile))
    : fail('lobby has an ELITE PASS nav tile', JSON.stringify(tile));

  await page.evaluate(() => window.__game.menu.action('pass'));
  await page.waitForTimeout(700);
  const rendered = await page.evaluate(() => ({
    page: window.__game.menu.page,
    tiers: document.querySelectorAll('.pass-tier').length,
    cells: document.querySelectorAll('.pass-cell').length,
    hero: !!document.querySelector('.pass-hero'),
    countdown: document.querySelector('[data-event-countdown]')?.textContent || '',
    earnGrid: document.querySelectorAll('.pass-earn-grid > div').length,
    buyBtn: !!document.querySelector('[data-pass-buy]'),
  }));
  rendered.page === 'pass' && rendered.tiers === 30 && rendered.cells === 60 && rendered.hero && rendered.earnGrid === 3 && rendered.buyBtn
    ? pass('pass page renders 30 tiers / 60 cells with hero + earn card', JSON.stringify(rendered))
    : fail('pass page renders', JSON.stringify(rendered));
  await page.waitForTimeout(1400);
  const countdown = await page.evaluate(() => document.querySelector('[data-event-countdown]')?.textContent || '');
  /\d/.test(countdown)
    ? pass('season countdown is ticking', countdown)
    : fail('season countdown is ticking', countdown);
  await page.screenshot({ path: `${SHOTS}/01-pass-page.png` });

  // ---------------------------------------------------------------- XP + tiering (model)
  const xp = await page.evaluate(() => {
    const p = window.__game.menu.progression;
    const m = p.recordMatch({ kills: 3, score: 300, won: false }); // 10 + 0 + 6 = 16 XP, still tier 0
    const afterMatch = { tier: p.data.passTier, xp: p.data.passXp, returned: m.passXp };
    p.addPassXp(40); // 16 + 40 = 56 >= 50 -> tier 1, xp 6
    return { afterMatch, tierAfter: p.data.passTier, xpAfter: p.data.passXp };
  });
  xp.afterMatch.tier === 0 && xp.afterMatch.xp === 16 && xp.tierAfter === 1 && xp.xpAfter === 6
    ? pass('recordMatch grants pass XP and addPassXp tiers up with carry-over', JSON.stringify(xp))
    : fail('pass XP tiering', JSON.stringify(xp));

  // ---------------------------------------------------------------- claim gating (model)
  const gating = await page.evaluate(() => {
    const p = window.__game.menu.progression;
    const out = {};
    const rubyBefore = p.data.ruby;
    out.free1 = p.claimPassReward(1, 'free');           // +25 ruby
    out.rubyAfterFree = p.data.ruby - rubyBefore;
    out.dup = p.claimPassReward(1, 'free');             // already claimed
    out.premiumLocked = p.claimPassReward(1, 'premium'); // no premium yet
    out.future = p.claimPassReward(5, 'free');           // tier not reached
    return out;
  });
  gating.free1.prize?.type === 'ruby' && gating.free1.prize.amount === 25 && gating.rubyAfterFree === 25
    ? pass('tier-1 free reward claims and credits 25 Ruby', JSON.stringify(gating.free1))
    : fail('tier-1 free claim', JSON.stringify(gating));
  gating.dup?.error === 'Already claimed.'
    ? pass('double claim is rejected', gating.dup.error)
    : fail('double claim is rejected', JSON.stringify(gating.dup));
  gating.premiumLocked?.error === 'Upgrade to the Premium Elite Pass first.'
    ? pass('premium cell is locked before the upgrade', gating.premiumLocked.error)
    : fail('premium cell is locked before the upgrade', JSON.stringify(gating.premiumLocked));
  gating.future?.error === 'Reach that pass tier first.'
    ? pass('future-tier claim is rejected', gating.future.error)
    : fail('future-tier claim is rejected', JSON.stringify(gating.future));

  // ---------------------------------------------------------------- premium upgrade (model)
  const premium = await page.evaluate(() => {
    const p = window.__game.menu.progression;
    const out = {};
    p.data.ruby = 200; // too poor
    out.poor = p.buyPremiumPass();
    p.data.ruby = 1000;
    out.buy = p.buyPremiumPass();
    out.rubyAfter = p.data.ruby;
    out.again = p.buyPremiumPass();
    p.addPassXp(50); // tier 1 -> 2 so the tier-2 premium cell is claimable
    const before = p.data.eventTokens;
    out.premiumClaim = p.claimPassReward(2, 'premium'); // +2 tokens
    out.tokensDelta = p.data.eventTokens - before;
    return out;
  });
  premium.poor?.error && /500/.test(premium.poor.error) && premium.buy?.premium === true
    && premium.rubyAfter === 500 && premium.again?.error && premium.tokensDelta === 2
    ? pass('premium upgrade charges 500 Ruby once and unlocks premium cells', JSON.stringify(premium))
    : fail('premium upgrade', JSON.stringify(premium));

  // ---------------------------------------------------------------- cosmetic reward + dupe conversion (model)
  const cosmetic = await page.evaluate(() => {
    const p = window.__game.menu.progression;
    const saved = JSON.parse(JSON.stringify(p.data));
    p.data.passTier = 10;
    const first = p.claimPassReward(10, 'premium'); // ironveil_ak skin
    const owned = p.data.ownedSkins.includes('ironveil_ak');
    // Simulate a duplicate grant through the same helper the pass uses.
    const dupe = p._grantSkin('ironveil_ak');
    const out = { first, owned, dupeType: dupe.type, dupeRuby: dupe.amount };
    p.data = saved;
    p._save();
    return out;
  });
  cosmetic.owned && cosmetic.first.prize?.type === 'skin' && cosmetic.dupeType === 'ruby'
    ? pass('tier-20 premium skin is granted; duplicates convert to Ruby', JSON.stringify(cosmetic))
    : fail('cosmetic reward + dupe conversion', JSON.stringify(cosmetic));

  // ---------------------------------------------------------------- season rollover resets the pass (model)
  const rollover = await page.evaluate(() => {
    const p = window.__game.menu.progression;
    const saved = JSON.parse(JSON.stringify(p.data));
    p.data.ruby = 1000;
    p.buyPremiumPass();
    p.addPassXp(50 * 3);
    p.claimPassReward(1, 'free');
    const before = { tier: p.data.passTier, premium: p.data.passPremium, claimed: p.data.passClaimed.length };
    // Pretend the season started 15 days ago -> refreshEventPeriods rolls the season.
    p.data.eventSeasonStart = Date.now() - (14 * 24 * 60 * 60 * 1000) - 1000;
    p.refreshEventPeriods(Date.now());
    const after = { tier: p.data.passTier, xp: p.data.passXp, premium: p.data.passPremium, claimed: p.data.passClaimed.length };
    p.data = saved;
    p._save();
    return { before, after };
  });
  rollover.before.tier >= 3 && rollover.after.tier === 0 && rollover.after.premium === false && rollover.after.claimed === 0
    ? pass('season rollover resets tier, XP, premium and claims', JSON.stringify(rollover))
    : fail('season rollover reset', JSON.stringify(rollover));

  // ---------------------------------------------------------------- UI claim flow
  await page.evaluate(() => {
    const menu = window.__game.menu;
    const p = menu.progression;
    p.data.ruby = 1000;
    p.data.passTier = 0; p.data.passXp = 0; p.data.passPremium = false; p.data.passClaimed = [];
    p.addPassXp(120); // tiers 1+2, xp 20
    // action('pass') TOGGLES: when the pass page is already open it navigates home. Navigate
    // page-aware so the probe always lands on the pass page.
    if (menu.page !== 'pass') menu.action('pass');
    else menu.renderPage();
  });
  await page.waitForTimeout(700);
  const claimable = await page.evaluate(() => ({
    tier: window.__game.menu.progression.data.passTier,
    buttons: [...document.querySelectorAll('[data-pass-claim]')].map((b) => b.dataset.passClaim),
  }));
  claimable.tier === 2 && claimable.buttons.includes('1:free') && claimable.buttons.includes('2:free')
    ? pass('reached tiers expose claimable cells in the UI', JSON.stringify(claimable))
    : fail('claimable cells in the UI', JSON.stringify(claimable));

  const uiClaim = await page.evaluate(async () => {
    const menu = window.__game.menu;
    const rubyBefore = menu.progression.data.ruby;
    document.querySelector('[data-pass-claim="1:free"]').click();
    await new Promise((r) => setTimeout(r, 400));
    const toast = document.getElementById('progressionToast');
    return {
      rubyDelta: menu.progression.data.ruby - rubyBefore,
      claimedKey: menu.progression.data.passClaimed.includes('1:free'),
      toastText: toast?.classList.contains('visible') ? toast.textContent.trim() : '',
      cellState: document.querySelector('.pass-tier .pass-cell.free')?.className || '',
    };
  });
  uiClaim.rubyDelta === 25 && uiClaim.claimedKey && /RUBY/i.test(uiClaim.toastText) && /claimed/.test(uiClaim.cellState)
    ? pass('clicking a claimable cell credits Ruby, toasts and flips the cell to claimed', JSON.stringify(uiClaim))
    : fail('UI claim flow', JSON.stringify(uiClaim));
  await page.screenshot({ path: `${SHOTS}/02-after-claim.png` });

  // ---------------------------------------------------------------- UI premium upgrade flow
  const uiBuy = await page.evaluate(async () => {
    const menu = window.__game.menu;
    const p = menu.progression;
    p.data.ruby = 1000;
    if (menu.page !== 'pass') menu.action('pass');
    else menu.renderPage();
    await new Promise((r) => setTimeout(r, 400));
    document.querySelector('[data-pass-buy]').click();
    await new Promise((r) => setTimeout(r, 400));
    return {
      premium: p.data.passPremium,
      ruby: p.data.ruby,
      activeBadge: !!document.querySelector('.pass-premium-active'),
      premiumCells: document.querySelectorAll('.pass-cell.premium.claimable, .pass-cell.premium.premium-locked').length,
    };
  });
  uiBuy.premium && uiBuy.ruby === 500 && uiBuy.activeBadge
    ? pass('the upgrade button activates premium and swaps the CTA for the active badge', JSON.stringify(uiBuy))
    : fail('UI premium upgrade', JSON.stringify(uiBuy));
  await page.screenshot({ path: `${SHOTS}/03-premium-active.png` });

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
